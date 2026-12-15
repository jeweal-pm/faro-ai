"""Fast, deterministic prompt candidate resolution for the authenticated mobile API.

This module never executes a GIS tool. It uses the same reviewed FaroAI router
as chat to validate a candidate route, then returns the private route plan to
the gateway so the selected candidate can be executed through chat's existing
GIS permission and read-only tool checks.
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Any

from .periods import parse_period, remove_period_phrases, requires_period_clarification
from .prompt_matching import is_compact_catalog_probe
from .routing import READ_ONLY_MCP_TOOLS, choose_route, is_product_discovery_query
from .sales_reports import detect_sales_report_type, is_sales_overview_prompt
from .pos_menu_prompts import match_pos_menu_prompt
from .short_prompts import (
    expand_short_birthday_prompt,
    expand_short_po_prompt,
    is_bare_po_module_prompt,
    is_po_outstanding_request,
    parse_compact_po_list_status,
)
from .exchange_prompts import parse_exchange_prompt


MODULE_BY_TOOL: dict[str, str] = {
    "search_products": "products",
    "get_product_master_data": "products",
    "search_suppliers": "suppliers",
    "get_supplier": "suppliers",
    "search_locations": "locations",
    "get_location": "locations",
    "search_purchase_orders": "purchase_orders",
    "search_outstanding_purchase_orders": "purchase_orders",
    "get_purchase_order": "purchase_orders",
    "get_sales_report": "sales_reports",
    "search_pos_transactions": "pos",
    "get_pos_transaction": "pos",
    "search_custom_orders": "custom_orders",
    "get_custom_order": "custom_orders",
    "search_exchange_transactions": "exchange",
    "get_exchange": "exchange",
    "search_refunds": "refunds",
    "get_refund": "refunds",
    "search_reservations": "reservations",
    "get_reservation": "reservations",
    "search_receipts": "inventory_receiving",
    "get_inventory_receipt": "inventory_receiving",
    "search_repair_orders": "repairs",
    "get_repair_order": "repairs",
    "search_wishlists": "wishlists",
    "get_customer_wishlist": "wishlists",
    "search_customers": "customers",
    "search_customer_transactions": "customer_transactions",
    "search_quotations": "quotations",
    "get_quotation": "quotations",
    "search_gift_cards": "gift_cards",
    "get_gift_card": "gift_cards",
    "search_appointments": "appointments",
    "get_appointment": "appointments",
    "search_location_zones": "location_zones",
    "get_inventory_stock": "inventory",
}

_GIS_VIEW_BY_MODULE: dict[str, str] = {
    "products": "Product",
    "suppliers": "Inventory",
    "locations": "Inventory",
    "purchase_orders": "Inventory",
    "sales_reports": "Analytical_reports",
    "pos": "POS",
    "custom_orders": "Custom",
    "exchange": "Exchange",
    "refunds": "Refund",
    "reservations": "Reserve",
    "inventory_receiving": "Receive",
    "repairs": "Repair",
    "wishlists": "Wishlist",
    "customers": "Customer",
    "customer_transactions": "Customer",
    "quotations": "Quotation",
    "gift_cards": "Gift Card",
    "appointments": "Customer",
    "location_zones": "Zone",
    "inventory": "Quickview",
    "knowledge": "",
}

# Only module words are corrected. Entity values such as Born, Ruby, or a SKU
# are deliberately preserved until the selected module can verify them.
_MODULE_CUES: tuple[str, ...] = (
    "products", "product", "catalogue", "catalog", "jewellery", "jewelry",
    "suppliers", "supplier", "vendors", "vendor", "locations", "location",
    "branches", "branch", "stores", "store", "warehouses", "warehouse",
    "purchase", "orders", "order", "outstanding", "sales", "sale",
    "exchange", "exchanges", "pos", "custom", "refund", "refunds",
    "reservation", "reservations", "reserve", "receipt", "receipts",
    "receiving", "received", "stock", "inventory", "repair", "repairs",
    "wishlist", "wishlists", "customer", "customers", "birthday", "birthdays",
    "quotation", "quotations", "quote", "quotes", "giftcard", "giftcards",
    "appointment", "appointments", "zone", "zones", "knowledge", "faq",
    "month", "months", "week", "weeks", "quarter", "quarters", "year", "years",
    "today", "yesterday", "tomorrow", "monthly", "yearly", "weekly",
)
_EXPLICIT_KNOWLEDGE = re.compile(
    r"\b(?:knowledge(?:\s+base)?|faq|help\s+articles?|policies|procedures)\b|"
    r"(?:คลังความรู้|คำถามที่พบบ่อย|คู่มือ)", re.I,
)
_EXPLICIT_REFERENCE_SEARCH = re.compile(
    r"^(?:please\s+)?(?:show|list|find|search|get|display|view|lookup|look\s+up)\s+(?:all\s+)?"
    r"(?P<kind>suppliers?|vendors?|locations?|branches|stores|warehouses|customers?)"
    r"(?:\s+(?:named|called|for|with|number|#)\s+(?P<query>.+))?$|"
    r"^(?P<kind2>supplier|vendor|location|branch|store|warehouse|customer)s?\s+"
    r"(?:(?:named|called|for)\s+)?(?P<query2>.+)$|"
    r"^(?P<query3>.+?)\s+(?P<kind3>supplier|vendor|location|branch|store|warehouse|customer)s?$",
    re.I,
)


def _score_similarity(left: str, right: str) -> float:
    return SequenceMatcher(None, left.casefold(), right.casefold()).ratio()


def _normalize_period_word_order(message: str) -> list[tuple[str, float, str]]:
    """Return safe syntactic variants, preserving typed names and values."""
    variants: list[tuple[str, float, str]] = []
    text = " ".join(message.strip().split())
    if not text:
        return variants
    variants.append((text, 0.96, "exact"))
    folded = re.sub(r"\btoday['’]s\b", "today", text, flags=re.I)
    if folded.casefold() != text.casefold():
        variants.append((folded, 0.90, "normalized_period"))

    has_sales_cue = bool(re.search(r"\b(?:sale|sales)\b|ยอดขาย", text, re.I))
    if requires_period_clarification(text, month_after_for_is_period=has_sales_cue):
        return variants
    period = parse_period(text, month_after_for_is_period=has_sales_cue)
    if not period:
        return variants
    residual = re.sub(r"\s+", " ", remove_period_phrases(text).strip(" \t,.;:!?-"))
    residual = re.sub(r"^(?:in|during|for|on|by|ช่วง|ใน)\s+", "", residual, flags=re.I).strip()
    residual = re.sub(r"\s+(?:in|during|for|on|by|ช่วง|ใน)$", "", residual, flags=re.I).strip()
    if not residual:
        return variants
    if has_sales_cue:
        residual = re.sub(r"\bsale\b", "sales", residual, flags=re.I)
    phrase = str(getattr(period, "phrase", "") or "").strip()
    if not phrase:
        return variants
    variants.extend((
        (f"{residual} {phrase}", 0.91, "period_after_module"),
        (f"{phrase} {residual}", 0.91, "period_before_module"),
    ))
    return variants


def _module_typo_variants(message: str) -> list[tuple[str, float, str]]:
    """Correct one clear module-cue typo, never a free-form entity token."""
    tokens = list(re.finditer(r"[A-Za-z][A-Za-z'-]{2,30}", message))
    variants: list[tuple[str, float, str]] = []
    cues = tuple(dict.fromkeys(cue for cue in _MODULE_CUES if len(cue) >= 4))
    for match in tokens:
        token = match.group(0).casefold().strip("'-")
        if token in cues or len(token) < 4:
            continue
        ranked = sorted(((_score_similarity(token, cue), cue) for cue in cues), reverse=True)
        if not ranked:
            continue
        best_score, replacement = ranked[0]
        runner_up = ranked[1][0] if len(ranked) > 1 else 0.0
        if best_score < 0.79 or best_score - runner_up < 0.05:
            continue
        if abs(len(token) - len(replacement)) > 2:
            continue
        corrected = message[:match.start()] + replacement + message[match.end():]
        variants.append((corrected, 0.72 + (0.18 * best_score), "module_cue_typo"))
    return variants[:3]


def _module_for_route(route: dict[str, Any], message: str) -> str | None:
    tool = route.get("tool")
    if isinstance(tool, str) and tool in MODULE_BY_TOOL:
        return MODULE_BY_TOOL[tool]
    intent = route.get("intent")
    if intent == "knowledge" and _EXPLICIT_KNOWLEDGE.search(message):
        return "knowledge"
    if intent == "product" and (is_product_discovery_query(message) or is_compact_catalog_probe(message)):
        return "products"
    if (is_bare_po_module_prompt(message) or parse_compact_po_list_status(message)[0]
            or is_po_outstanding_request(message) or expand_short_po_prompt(message)):
        return "purchase_orders"
    if detect_sales_report_type(message) or is_sales_overview_prompt(message):
        return "sales_reports"
    if parse_exchange_prompt(message):
        return "exchange"
    if expand_short_birthday_prompt(message):
        return "customers"
    menu = match_pos_menu_prompt(message)
    if menu:
        tool = menu.get("tool")
        return MODULE_BY_TOOL.get(str(tool))
    return None


def _explicit_reference_route(message: str, sources: list[dict[str, Any]]) -> tuple[dict[str, Any], str] | None:
    match = _EXPLICIT_REFERENCE_SEARCH.fullmatch(" ".join(message.strip().split()).strip(" .?!"))
    if not match:
        return None
    kind = str(match.group("kind") or match.group("kind2") or match.group("kind3") or "").casefold()
    if kind in {"customer", "customers"}:
        module = "customers"
        tool = "search_customers"
    else:
        module = "suppliers" if kind in {"supplier", "suppliers", "vendor", "vendors"} else "locations"
        tool = "search_suppliers" if module == "suppliers" else "search_locations"
    source = next((item for item in sources
                   if item.get("integration_key", "gis") == "gis"
                   and tool in (item.get("allowed_tools") or [])), None)
    if source is None:
        return None
    query = str(match.group("query") or match.group("query2") or match.group("query3") or "").strip()[:150]
    if module == "customers" and not query:
        return None
    return ({
        "intent": "live",
        "source_id": str(source.get("id") or source.get("source_id")),
        "tool": tool,
        "tool_arguments": {"query": query, "limit": 25, "offset": 0},
        "decision_used": False,
    }, module)


def _route_is_supported(route: dict[str, Any], module: str, sources: list[dict[str, Any]]) -> bool:
    intent = route.get("intent")
    if intent == "mobile_customer_birthday" and module == "customers":
        source_id = route.get("source_id")
        return any(
            str(source.get("id") or source.get("source_id") or "") == str(source_id)
            and source.get("integration_key", "gis") == "gis"
            and "search_customers" in (source.get("allowed_tools") or [])
            for source in sources
        )
    if intent == "knowledge":
        return module == "knowledge"
    if module == "products" and intent == "product":
        source_id = route.get("source_id")
        return any(
            str(source.get("id") or source.get("source_id") or "") == str(source_id)
            and source.get("integration_key", "gis") == "gis"
            and "search_products" in (source.get("allowed_tools") or [])
            for source in sources
        )
    if module in {"suppliers", "locations"}:
        expected_tool = "search_suppliers" if module == "suppliers" else "search_locations"
        if intent != "live" or route.get("tool") != expected_tool:
            return False
    if module == "customers" and intent == "live":
        arguments = route.get("tool_arguments")
        if (route.get("tool") != "search_customers" or not isinstance(arguments, dict)
                or not isinstance(arguments.get("query"), str) or not arguments["query"].strip()):
            return False
    if intent == "po_supplier_read" and module == "purchase_orders":
        source_id = route.get("source_id")
        return any(
            str(source.get("id") or source.get("source_id") or "") == str(source_id)
            and source.get("integration_key", "gis") == "gis"
            and {"search_suppliers", "search_purchase_orders"}.issubset(set(source.get("allowed_tools") or []))
            for source in sources
        )
    tool = route.get("tool")
    source_id = route.get("source_id")
    if intent != "live" or not isinstance(tool, str) or tool not in READ_ONLY_MCP_TOOLS:
        return False
    if MODULE_BY_TOOL.get(tool) != module:
        return False
    return any(
        str(source.get("id") or source.get("source_id") or "") == str(source_id)
        and source.get("integration_key", "gis") == "gis"
        and tool in (source.get("allowed_tools") or [])
        for source in sources
    )


def resolve_mobile_prompt_candidates(
    message: str,
    alternatives: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    scopes: list[str],
) -> list[dict[str, Any]]:
    """Build up to ten ranked, executable read-only candidates without MCP calls."""
    inputs: list[tuple[str, float, str]] = [(message, 0.96, "transcript")]
    for alternative in alternatives[:5]:
        text = str(alternative.get("text") or "").strip()
        confidence = alternative.get("asr_confidence")
        if not text:
            continue
        score = 0.78
        if isinstance(confidence, (int, float)) and not isinstance(confidence, bool):
            score = 0.72 + (0.24 * max(0.0, min(1.0, float(confidence))))
        inputs.append((text, score, "transcript_alternative"))

    expanded: list[tuple[str, float, str]] = []
    for text, base_score, source_kind in inputs:
        for variant, variant_score, reason in _normalize_period_word_order(text):
            expanded.append((variant, min(base_score, variant_score), reason if reason != "exact" else source_kind))
        for variant, variant_score, reason in _module_typo_variants(text):
            expanded.append((variant, min(base_score, variant_score), reason))

    # Avoid redundant router work when Siri gives repeated N-best strings.
    unique_inputs: dict[str, tuple[str, float, str]] = {}
    for candidate_text, score, reason in expanded:
        key = re.sub(r"\s+", " ", candidate_text.strip()).casefold()
        if key and (key not in unique_inputs or score > unique_inputs[key][1]):
            unique_inputs[key] = (candidate_text.strip(), score, reason)

    candidate_map: dict[tuple[str, str], dict[str, Any]] = {}
    for candidate_text, base_score, reason in unique_inputs.values():
        if len(candidate_text) > 500 or requires_period_clarification(
            candidate_text,
            month_after_for_is_period=bool(re.search(r"\b(?:sale|sales)\b|ยอดขาย", candidate_text, re.I)),
        ):
            continue
        catalog_probe = is_compact_catalog_probe(candidate_text)
        explicit_reference = _explicit_reference_route(candidate_text, sources)
        if explicit_reference:
            route, module = explicit_reference
        else:
            route = choose_route(
                "00000000-0000-4000-8000-000000000000",
                candidate_text,
                sources,
                [],
                "",
                catalog_probe=catalog_probe,
            )
            module = _module_for_route(route, candidate_text)
        birthday_prompt = expand_short_birthday_prompt(candidate_text)
        if birthday_prompt:
            customer_source = next((source for source in sources
                                    if source.get("integration_key", "gis") == "gis"
                                    and "search_customers" in (source.get("allowed_tools") or [])), None)
            if customer_source:
                module = "customers"
                route = {
                    "intent": "mobile_customer_birthday",
                    "source_id": str(customer_source.get("id") or customer_source.get("source_id")),
                    "tool": "search_customers",
                    "prompt": birthday_prompt,
                    "decision_used": False,
                }
        if module in {"customers", "suppliers", "locations"} and isinstance(route, dict) and route.get("intent") == "live":
            route_arguments = route.get("tool_arguments") if isinstance(route.get("tool_arguments"), dict) else {}
            search_query = next((value for value in (
                route_arguments.get("query"), route.get("search_query"), route.get("query"),
                (route.get("search_filters") or {}).get("query") if isinstance(route.get("search_filters"), dict) else None,
            ) if isinstance(value, str) and value.strip()), "")
            route["tool_arguments"] = {**route_arguments, "query": search_query[:150]}
        if not module or not _route_is_supported(route, module, sources):
            continue
        if module == "sales_reports" and "gis:sales_reports:read" not in scopes:
            continue
        score = max(0.0, min(1.0, base_score))
        key = (candidate_text.casefold(), module)
        item = {
            "prompt": candidate_text,
            "accuracy": round(score, 3),
            "related_module": module,
            "route": route,
            "gis_view_module": _GIS_VIEW_BY_MODULE.get(module, ""),
            "reason_code": reason,
        }
        existing = candidate_map.get(key)
        if existing is None or score > float(existing["accuracy"]):
            candidate_map[key] = item

    ranked = sorted(candidate_map.values(), key=lambda item: (-float(item["accuracy"]), item["related_module"], item["prompt"]))
    # Keep candidates close enough to the best supported reading; the numeric
    # value ranks evidence and is explicitly not a calibrated probability.
    if not ranked:
        return []
    best = float(ranked[0]["accuracy"])
    ranked = [item for item in ranked if float(item["accuracy"]) >= max(0.60, best - 0.22)]
    return ranked[:10]
