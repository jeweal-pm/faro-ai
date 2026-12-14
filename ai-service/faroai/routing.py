from __future__ import annotations

import asyncio
import difflib
import hashlib
import hmac
import json
import logging
import re
import time
import uuid
from contextlib import closing
from datetime import timedelta
from typing import Any
from urllib.parse import urlparse

import httpx
import psycopg
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from psycopg.rows import dict_row

from .mcp_products import parse_mcp_product_result_details
from .sales_reports import (
    REPORT_TYPES,
    SALES_OVERVIEW_REPORT_TYPES,
    detect_sales_report_type,
    is_sales_overview_prompt,
)
from .short_prompts import (
    expand_short_po_prompt,
    is_bare_po_module_prompt,
    is_po_outstanding_request,
    parse_compact_po_list_status,
    parse_po_outstanding_supplier,
    parse_short_po_supplier_query,
    parse_short_product_price,
    parse_po_period_prompt,
)
from .exchange_prompts import parse_exchange_prompt
from .pos_menu_prompts import match_pos_menu_prompt
from .periods import requires_period_clarification
from .base_skills import SkillRegistryError, get_base_skills
from .settings import settings

logger = logging.getLogger("faroai.routing")


class McpToolReturnedError(RuntimeError):
    """An MCP tool returned isError=true (distinct from a transport failure)."""


# These operations are explicitly read-only. Only these may be retried after a
# connection/timeout failure; write tools must never be replayed automatically.
READ_ONLY_MCP_TOOLS = frozenset({
    "authorize_gis_module_view", "search_products", "get_sales_report",
    "get_inventory_stock", "search_purchase_orders", "search_outstanding_purchase_orders",
    "get_purchase_order", "search_suppliers", "get_supplier", "search_customers",
    "get_product_master_data", "search_locations", "get_location", "search_po_products",
    "preview_purchase_order", "preview_inventory_receipt", "get_mcp_bulk_job_status",
    "search_exchange_transactions",
    "search_pos_transactions", "get_pos_transaction", "search_custom_orders", "get_custom_order",
    "get_exchange", "search_refunds", "get_refund", "search_reservations", "get_reservation",
    "search_receipts", "get_inventory_receipt", "search_repair_orders", "get_repair_order",
    "search_wishlists", "get_customer_wishlist", "search_customer_transactions",
    "search_quotations", "get_quotation", "search_gift_cards", "get_gift_card",
    "search_appointments", "get_appointment", "search_location_zones",
})

# Read-only GIS calls can be retried safely when the MCP transport fails before
# returning a tool result. A bounded backoff lets transient socket/tunnel resets
# recover without replaying any write operation.
READ_ONLY_MCP_ATTEMPTS = 4
READ_ONLY_MCP_RETRY_DELAYS = (0.35, 0.8, 1.5)
_POS_MENU_TOOL_MODULES = {
    "search_pos_transactions": "pos", "get_pos_transaction": "pos",
    "search_custom_orders": "custom", "get_custom_order": "custom",
    "search_exchange_transactions": "exchange", "get_exchange": "exchange",
    "search_refunds": "refund", "get_refund": "refund",
    "search_reservations": "reserve", "get_reservation": "reserve",
    "search_receipts": "receive", "get_inventory_receipt": "receive",
    "search_repair_orders": "repair", "get_repair_order": "repair",
    "search_wishlists": "wishlist", "get_customer_wishlist": "wishlist",
    "search_customer_transactions": "customer",
    "search_quotations": "quotation", "get_quotation": "quotation",
    "search_gift_cards": "gift_card", "get_gift_card": "gift_card",
    "search_appointments": "appointment", "get_appointment": "appointment",
    "search_location_zones": "zone", "get_inventory_stock": "quickview",
}
_POS_MENU_TITLES = {
    "pos": "POS receipts", "custom": "Custom orders", "exchange": "Exchange transactions",
    "refund": "Refunds", "reserve": "Reservations", "receive": "Inventory receipts",
    "repair": "Repair orders", "wishlist": "Wishlists", "customer": "Customer history",
    "quotation": "Quotations", "gift_card": "Gift cards", "appointment": "Appointments",
    "zone": "Location zones", "quickview": "Inventory stock",
}
_POS_MENU_FIELDS = frozenset({
    "id", "reference", "number", "transaction_number", "order_number", "order_no", "date",
    "transaction_date", "due_date", "delivery_date", "expiry_date", "status", "type", "sku",
    "product_name", "item_name", "quantity", "unit_price", "amount", "total", "balance",
    "location", "location_name", "staff_name", "cashier", "customer_name", "payment_method",
    "discount", "tax", "currency", "created_at", "updated_at", "line_count", "item_count",
    "deposit", "remaining_amount", "available_quantity", "on_hand", "serial_number",
    "location_id", "stock_id", "item_summary", "cashier_name", "register_name", "terminal_name",
    "channel", "tender_type", "tender_amount", "subtotal", "tax_total", "discount_total", "total_amount",
    "production_stage", "workshop", "linked_reference", "refund_reason_code", "pickup_date", "hold_until",
    "expected_quantity", "quantity_difference", "supplier_reference", "delivery_note",
    "lot_number", "batch_number", "inspection_status", "warranty_status", "parts_summary", "labor_amount",
    "purchase_count", "last_purchase_date", "lifetime_spend", "open_balance", "loyalty_balance",
    "credit_note_amount", "average_order_value", "salesperson_name", "revision_count", "acceptance_status",
    "redemption_count", "masked_card_number", "appointment_date", "start_time", "end_time",
    "duration_minutes", "arrival_status", "zone_name", "zone_capacity", "occupied_quantity", "occupancy_percent",
    "service", "count", "result_count", "purchase_status", "payment_status", "transaction_type",
    "card_balance", "deposit_amount", "remaining_quantity", "quantity_on_hand", "reserved_quantity",
    "supplier_name", "zone_type",
})
_POS_MENU_ERROR_CODES = frozenset({
    "unsupported_filter",
    "gis_read_unavailable",
    "gis_module_view_required",
    "gis_module_authorization_unavailable",
    "location_filter_not_authorized",
    "ambiguous_location",
})


def _pos_menu_error(tool: str, value: Any) -> dict[str, Any] | None:
    module = _POS_MENU_TOOL_MODULES.get(tool)
    if not module or not isinstance(value, dict):
        return None
    error_code = value.get("error_code")
    if error_code not in _POS_MENU_ERROR_CODES:
        return None
    raw_unsupported = value.get("unsupported_filters")
    unsupported = [
        _clean_text(str(item), 80)
        for item in raw_unsupported[:12]
        if isinstance(item, str)
    ] if isinstance(raw_unsupported, list) else []
    return {
        "module": module,
        "title": _clean_text(str(value.get("title") or _POS_MENU_TITLES[module]), 120),
        "error_code": error_code,
        "unsupported_filters": unsupported,
    }


def _pos_menu_result(tool: str, value: Any) -> dict[str, Any] | None:
    module = _POS_MENU_TOOL_MODULES.get(tool)
    if not module or not isinstance(value, dict):
        return None
    error = _pos_menu_error(tool, value)
    if error:
        return error
    raw_rows = next((value.get(key) for key in (
        "rows", "records", "transactions", "purchase_orders", "appointments", "products",
        "stock", "items", "results", "data",
    )
                     if isinstance(value.get(key), list)), None)
    if not isinstance(raw_rows, list):
        return None
    pagination = value.get("pagination") if isinstance(value.get("pagination"), dict) else {}
    total = next((value.get(key) for key in ("total", "total_records", "total_transactions", "count")
                  if isinstance(value.get(key), int) and not isinstance(value.get(key), bool)), None)
    if total is None:
        total = next((pagination.get(key) for key in ("total", "total_records", "total_transactions")
                      if isinstance(pagination.get(key), int) and not isinstance(pagination.get(key), bool)), len(raw_rows))
    offset = value.get("offset", pagination.get("offset", 0))
    limit = value.get("limit", pagination.get("limit", 20))
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        offset = 0
    if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
        limit = 20
    rows: list[dict[str, Any]] = []
    for row in raw_rows[:100]:
        if not isinstance(row, dict):
            continue
        safe: dict[str, Any] = {}
        for key, item in row.items():
            if not isinstance(key, str) or key not in _POS_MENU_FIELDS:
                continue
            if item is None or isinstance(item, (bool, int, float)):
                safe[key] = item
            elif isinstance(item, str):
                safe[key] = _clean_text(item, 200)
        if not safe:
            return None
        rows.append(safe)
    return {
        "module": module,
        "title": _clean_text(str(value.get("title") or _POS_MENU_TITLES[module]), 120),
        "total": min(max(total, 0), 2**53 - 1),
        "offset": offset,
        "limit": min(limit, 100),
        "rows": rows,
    }


def _wait_before_read_retry(attempt: int) -> None:
    delay_index = min(max(attempt, 0), len(READ_ONLY_MCP_RETRY_DELAYS) - 1)
    time.sleep(READ_ONLY_MCP_RETRY_DELAYS[delay_index])

_TRANSIENT_MCP_MESSAGE_PARTS = (
    "temporarily unavailable", "database connection is unavailable", "could not be read",
    "connection reset", "connection refused", "timed out", "timeout",
)


def _mcp_error_payload(result: Any) -> dict[str, Any] | None:
    """Read an MCP error envelope for classification only; never return its text."""
    structured = getattr(result, "structuredContent", None)
    if isinstance(structured, dict):
        return structured
    for item in getattr(result, "content", []):
        if getattr(item, "type", None) != "text":
            continue
        raw = getattr(item, "text", None)
        if not isinstance(raw, str) or len(raw) > 4000:
            continue
        try:
            value = json.loads(raw)
        except (TypeError, json.JSONDecodeError):
            continue
        if isinstance(value, dict):
            return value
    return None


def _safe_mcp_result_shape(result: Any) -> dict[str, Any]:
    """Return bounded structural metadata only; never include GIS row values."""
    structured = getattr(result, "structuredContent", None)
    text_payload: Any = None
    for item in getattr(result, "content", []):
        if getattr(item, "type", None) != "text":
            continue
        raw = getattr(item, "text", None)
        if not isinstance(raw, str) or len(raw) > 100_000:
            continue
        try:
            text_payload = json.loads(raw)
        except (TypeError, json.JSONDecodeError):
            continue
        break

    def describe(value: Any) -> dict[str, Any]:
        if not isinstance(value, dict):
            return {"type": type(value).__name__}
        shape: dict[str, Any] = {"keys": sorted(str(key)[:80] for key in value.keys())[:40]}
        if isinstance(value.get("error_code"), str):
            shape["error_code"] = value["error_code"][:80]
        failure_code = value.get("failure_code")
        if isinstance(failure_code, str) and re.fullmatch(r"[A-Z][A-Z0-9_]{0,63}", failure_code):
            shape["failure_code"] = failure_code
        arrays = {}
        for key, item in value.items():
            if isinstance(item, list):
                first = next((row for row in item if isinstance(row, dict)), None)
                arrays[str(key)[:80]] = {
                    "length": len(item),
                    "first_row_keys": sorted(str(field)[:80] for field in first.keys())[:40] if first else [],
                }
            elif isinstance(item, dict) and key in {"data", "result", "payload", "records"}:
                nested = {str(nested_key)[:80]: len(nested_value)
                          for nested_key, nested_value in item.items() if isinstance(nested_value, list)}
                if nested:
                    arrays[f"{str(key)[:60]}_arrays"] = nested
        if arrays:
            shape["arrays"] = arrays
        return shape

    return {"structured": describe(structured), "text_json": describe(text_payload)}


def _is_transient_mcp_result_error(result: Any) -> bool:
    payload = _mcp_error_payload(result)
    if not payload:
        return False
    # GIS currently returns a user-safe error string for some tool failures.
    # Inspect it only to identify transient failures; never log or return it.
    message = payload.get("error")
    if not isinstance(message, str):
        return False
    normalized = message.casefold()
    return any(part in normalized for part in _TRANSIENT_MCP_MESSAGE_PARTS)

from .jewelry_terms import PRODUCT_TERM_PATTERN as _PRODUCT_TERMS
_NON_SHOPPING_PRODUCT_QUESTION = re.compile(
    r"\b(how to clean|how do i clean|what is|how does|care for|repair|resize|sizing)\b",
    re.IGNORECASE,
)
_FACETS: dict[str, dict[str, str]] = {
    "product_type": {
        "ring": "ring", "necklace": "necklace", "earrings": "earrings", "bracelet": "bracelet",
        "pendant": "pendant", "other": "",
    },
    "style": {
        "classic": "classic style", "modern": "modern style", "minimal": "minimal style",
        "alluring": "alluring glamorous style", "other": "",
    },
    "recipient": {
        "girlfriend": "for girlfriend", "boyfriend": "for boyfriend", "wife": "for wife",
        "husband": "for husband", "myself": "for myself", "other": "",
    },
    "outfit": {
        "black_clothing": "to complement black clothing", "other": "",
    },
}
_STONE_SHAPES = {
    "round": ("round", "round cut", "round-cut"),
    "oval": ("oval", "oval cut", "oval-cut"),
    "princess": ("princess", "princess cut", "princess-cut"),
    "cushion": ("cushion", "cushion cut", "cushion-cut"),
    "emerald": ("emerald", "emerald cut", "emerald-cut"),
    "pear": ("pear", "pear cut", "pear-cut"),
    "marquise": ("marquise", "marquise cut", "marquise-cut"),
    "radiant": ("radiant", "radiant cut", "radiant-cut"),
    "asscher": ("asscher", "asscher cut", "asscher-cut"),
    "heart": ("heart", "heart cut", "heart-cut"),
}


def _connection() -> psycopg.Connection:
    return psycopg.connect(settings.database_url, connect_timeout=5, row_factory=dict_row)


def _clean_text(value: str, limit: int = 6000) -> str:
    value = re.sub(r"<[^>]*>", " ", value)
    value = re.sub(r"[\x00-\x1f\x7f]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()[:limit]


def available_mcp_sources(tenant_id: str) -> list[dict[str, Any]]:
    # Connections sent by the gateway are the authoritative tenant-scoped runtime set.
    # This query remains for legacy environment/database sources.
    try:
        with closing(_connection()) as conn, conn.cursor() as cur:
            cur.execute(
                """SELECT id,name,allowed_tools,allowed_resources,endpoint_secret_ref
                   FROM mcp_sources WHERE tenant_id=%s AND mode='live' AND status='active'""",
                (tenant_id,),
            )
            return [dict(row) for row in cur.fetchall()]
    except psycopg.Error:
        logger.warning(json.dumps({"event": "legacy_mcp_source_lookup_failed", "tenant_id": tenant_id}))
        return []


def _is_product_discovery_query(message: str) -> bool:
    return bool(_PRODUCT_TERMS.search(message)) and not _NON_SHOPPING_PRODUCT_QUESTION.search(message)


def is_product_discovery_query(message: str) -> bool:
    """Share the router's shopping cue check with the short-prompt gate."""
    return _is_product_discovery_query(message)


def normalize_compact_product_query(message: str) -> str:
    """Correct one-word category typos without maintaining typo aliases."""
    token = message.casefold()
    if not re.fullmatch(r"[a-z]{4,16}", token):
        return message
    categories = (
        "ring", "rings", "necklace", "necklaces", "earring", "earrings",
        "pendant", "bracelet", "diamond", "gold", "silver",
    )
    if token in categories:
        return message
    close = difflib.get_close_matches(token, categories, n=2, cutoff=0.75)
    if len(close) != 1 or abs(len(token) - len(close[0])) > 1:
        return message
    return close[0]


def is_simple_po_read_prompt(message: str) -> bool:
    """Recognize plain PO list/detail requests before the general Jev router."""
    has_po = bool(re.search(r"\b(?:po(?:s)?|purchase[-\s]+orders?)\b|ใบสั่งซื้อ", message, re.I))
    has_read = bool(re.search(
        r"\b(?:search|find|show|list|check|display|view|get|lookup|look\s*up)\b|"
        r"ค้นหา|ค้น|แสดง|ดู|ตรวจ",
        message, re.I,
    ))
    active_message = re.sub(
        r"\b(?:do\s+not|don't|dont|never|without)\b[^.!?\n]{0,180}"
        r"\b(?:create|add|approve|cancel|receive|delete|remove|update|edit)\b[^.!?\n]*|"
        r"(?:ห้าม|อย่า|ไม่ต้อง|ไม่ต้องการ)[^.!?\n]{0,120}(?:สร้าง|เพิ่ม|อนุมัติ|ยกเลิก|รับสินค้า|ลบ|แก้ไข)[^.!?\n]*",
        " ", message, flags=re.I,
    )
    has_write = bool(re.search(
        r"\b(?:create|add|approve|cancel|receive|delete|remove|update|edit)\b|"
        r"สร้าง|เพิ่ม|อนุมัติ|ยกเลิก|รับสินค้า|ลบ|แก้ไข",
        active_message, re.I,
    ))
    analytical = bool(re.search(
        r"\b(?:how\s+many|count|calculate|sum|average|filter|compare|under|below|less\s+than|"
        r"more\s+than|above|greater\s+than|sort\s+by|group\s+by)\b|"
        r"น้อยกว่า|มากกว่า|ต่ำกว่า|สูงกว่า|คำนวณ|เปรียบเทียบ|กรอง",
        message, re.I,
    ))
    return has_po and has_read and not has_write and not analytical


def _natural_po_supplier_query(message: str) -> str:
    """Extract an explicit supplier phrase from a simple read-only PO request."""
    value = re.sub(r"\bPO-[A-Z0-9]+(?:-[A-Z0-9]+)*\b", " ", message, flags=re.I)
    value = re.sub(
        r"\b(?:please|search|find|show|list|check|display|view|get|lookup|look\s*up|"
        r"pending|awaiting|unapproved|approved|approval|completed|complete|cancelled|canceled|"
        r"purchase\s+orders?|POs?|PO|status|details?|lines?|line|items?|number|date|quantities?|qty|"
        r"prices?|unit|total|amount|and|the|a|an|for|from|of|with|their|its|each|supplier|vendor|"
        r"that|are|is|was|were|be|has|have|in|on|at)\b|"
        r"ค้นหา|ค้น|แสดง|ดู|ตรวจ|รายการ|ใบสั่งซื้อ|รออนุมัติ|ยังไม่อนุมัติ|อนุมัติแล้ว|"
        r"เสร็จสิ้น|ยกเลิก|ของ|ที่|วันที่|จำนวน|ราคา|ยอดรวม|สถานะ",
        " ", value, flags=re.I,
    )
    value = re.sub(r"(?<=\w)[’']s\b", " ", value, flags=re.I)
    value = re.sub(r"[^\w\u0E00-\u0E7F&'-]+", " ", value, flags=re.UNICODE)
    return re.sub(r"\s+", " ", value).strip()[:120]


def _requires_product_recommendation(message: str) -> bool:
    """Return true when a product request includes a preference that needs reasoning."""
    explicit_recommendation = re.search(
        r"\b(recommend|recommendation|suggest|suggestion|help me choose|best|ideal)\b",
        message,
        re.IGNORECASE,
    )
    meaningful_preference = re.search(
        r"\b(girlfriend|boyfriend|wife|husband|fianc[ée]|fianc[eé]|mother|father|daughter|son|"
        r"bride|groom|black|white|red|blue|green|pink|classic|modern|minimal|vintage|"
        r"avoid|without|except|instead of|not|under \$?\d+|birthday|anniversary|engagement|"
        r"wedding|graduation|everyday|nature|heart|floral|geometric|statement|small|medium|large|"
        r"formal|work|travel|myself|client|friend|daughter|son)\b",
        message,
        re.IGNORECASE,
    )
    selected_soft_facet = re.search(
        r"Selected shopping preferences:[^\n]{0,700}\b(?:Who is it for\?|Occasion|Theme|Size|Wear/Lifestyle):",
        message,
        re.IGNORECASE,
    )
    return bool(explicit_recommendation or meaningful_preference or selected_soft_facet)


def _deterministic_shape_exclusions(message: str) -> list[str]:
    """Recognize a small set of explicit shape negations when Jev is unavailable."""
    excluded: list[str] = []
    for shape, aliases in _STONE_SHAPES.items():
        shape_pattern = "|".join(
            re.escape(alias).replace(r"\ ", r"[ -]")
            for alias in sorted(aliases, key=len, reverse=True)
        )
        if re.search(
            rf"\b(?:not|no|without|avoid|excluding|exclude|except)\s+(?:the\s+)?(?:{shape_pattern})\b",
            message,
            re.IGNORECASE,
        ):
            excluded.append(shape)
    return excluded


def _remove_excluded_shape_phrases(message: str, excluded_shapes: list[str]) -> str:
    query = message
    for shape in excluded_shapes:
        aliases = _STONE_SHAPES.get(shape, (shape,))
        shape_pattern = "|".join(
            re.escape(alias).replace(r"\ ", r"[ -]")
            for alias in sorted(aliases, key=len, reverse=True)
        )
        negative_patterns = (
            rf"\b(?:not|no|without|avoid|excluding|exclude|except)\s+(?:the\s+)?(?:{shape_pattern})\b",
            rf"\b(?:{shape_pattern})\s+(?:is\s+)?(?:not\s+(?:what\s+i\s+)?want|isn't\s+what\s+i\s+want)\b",
        )
        for pattern in negative_patterns:
            query = re.sub(pattern, " ", query, flags=re.IGNORECASE)
    query = re.sub(r"\s+", " ", query).strip(" ,;:-")
    return query or message


def _route_from_jev(
    tenant_id: str,
    message: str,
    sources: list[dict[str, Any]],
    model_candidates: list[dict[str, Any]],
    decision_api_key: str,
) -> dict[str, Any] | None:
    if not decision_api_key:
        return None


    source_by_route: dict[str, tuple[str, str]] = {}
    mcp_criteria: dict[str, str] = {"none": "No live MCP tool is required."}
    for source in sources:
        source_id = str(source.get("id") or source.get("source_id") or "")
        if not source_id:
            continue
        for tool_name in source.get("allowed_tools") or []:
            if not isinstance(tool_name, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,100}", tool_name):
                continue
            route_id = f"{source_id}:{tool_name}"
            source_by_route[route_id] = (source_id, tool_name)
            label = _clean_text(str(source.get("name") or "MCP source"), 100)
            if tool_name == "get_sales_report":
                mcp_criteria[route_id] = (
                    f"Use approved read-only GIS sales report tool get_sales_report from {label} for one of its ten report menus. "
                    "Do not use it for product catalog search or write operations."
                )
            else:
                mcp_criteria[route_id] = f"Use approved tool {tool_name} from {label}."

    candidate_ids: set[str] = set()
    candidate_criteria: dict[str, str] = {"none": "No generated response model is required."}
    for candidate in model_candidates:
        candidate_id = str(candidate.get("candidate_id") or "")
        if not candidate_id:
            continue
        candidate_ids.add(candidate_id)
        input_rate = candidate.get("input_usd_per_million_tokens")
        output_rate = candidate.get("output_usd_per_million_tokens")
        candidate_criteria[candidate_id] = (
            f"Use the approved {candidate.get('provider', 'provider')} model "
            f"{_clean_text(str(candidate.get('model', '')), 120)} to generate prose. "
            f"Its eligible rate is ${input_rate}/1M input tokens and ${output_rate}/1M output tokens."
        )
    requires_candidate = _is_product_discovery_query(message) and _requires_product_recommendation(message)
    if requires_candidate and candidate_ids:
        candidate_criteria.pop("none", None)

    questions: dict[str, Any] = {
        "intent": {
            "type": "choice",
            "instructions": "What does the user want FaroAI to do?",
            "criteria": {
                "product": "Find or recommend jewelry products from the live catalog.",
                "knowledge": "Answer from approved indexed knowledge.",
                "live": "Get current business information from an approved live MCP tool, including retrieving an existing GIS sales report. Sales report questions are read-only business data queries, not product discovery.",
                "chat": "A conversational response that does not require live catalog lookup.",
            },
        },
        "mcp_route": {
            "type": "choice",
            "instructions": "For a live product or business lookup, which single approved MCP tool should be used?",
            "criteria": mcp_criteria,
        },
        "candidate": {
            "type": "choice",
            "instructions": (
                "Select the lowest-priced eligible paid model suitable for generating a concise answer grounded "
                "only in the verified catalog or knowledge results. A model is required for this request. "
                "Never select a model outside this list."
                if requires_candidate and candidate_ids else
                "For a request that asks for a recommendation, includes meaningful preferences or exclusions, "
                "or needs an explanation, select the lowest-priced eligible paid model suitable for generating "
                "a concise answer grounded only in the verified catalog or knowledge results. Choose none only "
                "for a plain category lookup that product cards alone satisfy. Never select a model outside this list."
            ),
            "criteria": candidate_criteria,
        },
    }
    report_routes = [key for key, (_source_id, tool_name) in source_by_route.items() if tool_name == "get_sales_report"]
    if report_routes:
        questions["sales_report_type"] = {
            "type": "choice",
            "instructions": "If the user asks for one of the GIS sales report menus, choose its report type. Otherwise choose none.",
            "criteria": {"none": "This is not a request for one of the supported sales reports.", **{
                report_type: f"Use GIS report type {report_type}." for report_type in REPORT_TYPES
            }},
        }
    # Only published read-only skills enter this decision. The choice cannot
    # authorize a source, tool, model, tenant, or mutation.
    try:
        skill_choices = get_base_skills().choices("discovery.")
    except (OSError, SkillRegistryError):
        logger.warning(json.dumps({"event": "base_skill_catalog_unavailable"}))
        skill_choices = {}
    if skill_choices:
        questions["base_skill"] = {
            "type": "choice",
            "instructions": "Choose the matching read-only skill, or none when no skill is appropriate.",
            "criteria": {"none": "No base skill applies.", **skill_choices},
        }
    if _is_product_discovery_query(message) and source_by_route:
        for question, instructions in (
            ("product_type", "What jewelry product type is requested?"),
            ("style", "What jewelry style does the user describe?"),
            ("recipient", "Who is the jewelry for?"),
            ("outfit", "What clothing context should be considered, if any?"),
        ):
            choices = _FACETS[question]
            questions[question] = {
                "type": "choice", "instructions": instructions,
                "criteria": {key: (value or "No specific preference was given.") for key, value in choices.items()},
            }
        questions["excluded_stone_shape"] = {
            "type": "choice",
            "instructions": "Which gemstone shape, if any, does the user explicitly reject? Ignore shapes mentioned without a clear negative constraint.",
            "criteria": {
                "none": "No gemstone shape is explicitly rejected.",
                **{shape: f"The user explicitly rejects {shape} or a {shape}-cut gemstone." for shape in _STONE_SHAPES},
            },
        }

    try:
        # This is the fixed OpenRouter Decisions endpoint/model. No client-controlled URL.
        with httpx.Client(timeout=httpx.Timeout(12, connect=3), follow_redirects=False, trust_env=False) as client:
            response = client.post(
                settings.decision_api_url,
                headers={"authorization": f"Bearer {decision_api_key}", "content-type": "application/json"},
                json={
                    "model": settings.decision_model,
                    "state": {"request": _clean_text(message, 500), "available_sources": [
                        {"source_id": str(source.get("id") or source.get("source_id")),
                         "name": _clean_text(str(source.get("name") or "MCP source"), 100),
                         "approved_tools": source.get("allowed_tools") or []}
                        for source in sources
                    ]},
                    "questions": questions,
                },
            )
            response.raise_for_status()
            payload = response.json()
        answers = payload.get("answers")
        if not isinstance(answers, dict):
            return None
        intent_answer = answers.get("intent", {})
        intent = intent_answer.get("choice") if isinstance(intent_answer, dict) else None
        if intent not in {"product", "knowledge", "live", "chat"}:
            return None
        route_answer = answers.get("mcp_route", {})
        route_id = route_answer.get("choice") if isinstance(route_answer, dict) else None
        selected_route = source_by_route.get(route_id) if isinstance(route_id, str) else None
        candidate_answer = answers.get("candidate", {})
        candidate_id = candidate_answer.get("choice") if isinstance(candidate_answer, dict) else None
        if not isinstance(candidate_id, str) or candidate_id not in candidate_ids:
            candidate_id = None
        skill_answer = answers.get("base_skill", {})
        skill_id = skill_answer.get("choice") if isinstance(skill_answer, dict) else None
        if skill_id in (None, "none"):
            skill_id = None
        elif not isinstance(skill_id, str) or skill_id not in skill_choices:
            skill_id = "__invalid__"

        report_answer = answers.get("sales_report_type", {})
        report_type = report_answer.get("choice") if isinstance(report_answer, dict) else None
        if not isinstance(report_type, str) or report_type not in REPORT_TYPES:
            report_type = detect_sales_report_type(message)
        if selected_route and selected_route[1] == "get_sales_report" and report_type:
            return {"intent": "live", "source_id": selected_route[0], "tool": selected_route[1],
                    "candidate_id": candidate_id, "decision_used": True, "skill_id": skill_id,
                    "report_type": report_type}

        if intent == "product" and selected_route and selected_route[1] == "search_products":
            exclusion_answer = answers.get("excluded_stone_shape", {})
            selected_exclusion = exclusion_answer.get("choice") if isinstance(exclusion_answer, dict) else None
            excluded_shapes = [selected_exclusion] if selected_exclusion in _STONE_SHAPES else []
            if not excluded_shapes:
                excluded_shapes = _deterministic_shape_exclusions(message)
            phrases = [_remove_excluded_shape_phrases(message, excluded_shapes)]
            for question, mapping in _FACETS.items():
                answer = answers.get(question)
                selection = answer.get("choice") if isinstance(answer, dict) else None
                phrase = mapping.get(selection, "") if isinstance(selection, str) else ""
                if phrase and phrase not in phrases:
                    phrases.append(phrase)
            return {
                "intent": "live", "source_id": selected_route[0], "tool": selected_route[1],
                "candidate_id": candidate_id, "search_query": ", ".join(phrases),
                "search_filters": {"stone_shape_exclude": excluded_shapes}, "decision_used": True,
                "skill_id": skill_id,
            }
        if intent == "product":
            eligible = [source for source in sources if "search_products" in (source.get("allowed_tools") or [])]
            if len(eligible) == 1:
                source_id = str(eligible[0].get("id") or eligible[0].get("source_id"))
                excluded_shapes = _deterministic_shape_exclusions(message)
                return {"intent": "live", "source_id": source_id, "tool": "search_products",
                        "candidate_id": candidate_id,
                        "search_query": _remove_excluded_shape_phrases(message, excluded_shapes),
                    "search_filters": {"stone_shape_exclude": excluded_shapes}, "decision_used": True,
                    "skill_id": skill_id}
        if intent == "live" and selected_route:
            return {"intent": "live", "source_id": selected_route[0], "tool": selected_route[1],
                    "candidate_id": candidate_id, "decision_used": True, "skill_id": skill_id,
                    }
        return {"intent": intent, "source_id": None, "tool": None, "candidate_id": candidate_id,
                "decision_used": True, "skill_id": skill_id}
    except Exception as error:
        logger.warning(json.dumps({"event": "decision_model_failed", "tenant_id": tenant_id,
                                   "error_type": type(error).__name__}))
        return None


def choose_product_generation_model(tenant_id: str, prompt: str, count: int,
                                    model_candidates: list[dict[str, Any]],
                                    decision_api_key: str) -> str | None:
    """Ask Jev to choose only among server-approved eligible paid model IDs."""
    if not decision_api_key or not model_candidates:
        return None


    choices: dict[str, str] = {}
    for candidate in model_candidates:
        candidate_id = str(candidate.get("candidate_id") or "")
        if candidate_id:
            choices[candidate_id] = (
                f"Use the eligible paid {candidate.get('provider')} model "
                f"{_clean_text(str(candidate.get('model') or ''), 120)} to create exactly {count} distinct jewelry product drafts "
                f"with input price ${float(candidate.get('input_usd_per_million_tokens') or 0):.6f} and output price ${float(candidate.get('output_usd_per_million_tokens') or 0):.6f} per 1M tokens, up to {int(candidate.get('max_tokens') or 0)} output tokens. "
                "The task requires exact JSON, exact item count, 50-100 character names, and 300-500 character descriptions."
            )
    if not choices:
        return None
    try:
        with httpx.Client(timeout=httpx.Timeout(12, connect=3), follow_redirects=False, trust_env=False) as client:
            response = client.post(
                settings.decision_api_url,
                headers={"authorization": f"Bearer {decision_api_key}", "content-type": "application/json"},
                json={
                    "model": settings.decision_model,
                    "state": {"request": _clean_text(prompt, 1000), "task": "draft_new_gis_products", "count": count},
                    "questions": {"candidate": {
                        "type": "choice",
                        "instructions": "Choose the most capable eligible paid model for exact structured output and long creative copy. Follow exact counts, 50-100 character names, and distinct 300-500 character descriptions across the full batch, using up to 7,000 output tokens. Quality and constraint-following come first; use price as a tie-breaker because all candidates already satisfy the tenant's configured price limits. Choose only from the provided candidates.",
                        "criteria": choices,
                    }},
                },
            )
            response.raise_for_status()
            answers = response.json().get("answers")
        answer = answers.get("candidate") if isinstance(answers, dict) else None
        selected = answer.get("choice") if isinstance(answer, dict) else None
        return selected if isinstance(selected, str) and selected in choices else None
    except Exception as error:
        logger.warning(json.dumps({"event": "product_model_decision_failed", "tenant_id": tenant_id,
                                   "error_type": type(error).__name__}))
        return None


def choose_document_model(tenant_id: str, prompt: str, model_candidates: list[dict[str, Any]],
                          decision_api_key: str, format_name: str) -> str | None:
    """Use Jev to select an eligible model for a bounded document-layout patch."""
    if not decision_api_key or not model_candidates or format_name not in {"pdf", "docx", "xlsx"}:
        return None
    choices = {
        str(candidate.get("candidate_id")): (
            f"Eligible paid {candidate.get('provider')} model {_clean_text(str(candidate.get('model') or ''), 120)}. "
            "Interpret Thai/English document-editing instructions and return a small, exact JSON patch. "
            f"Maximum output {int(candidate.get('max_tokens') or 0)} tokens."
        )
        for candidate in model_candidates if candidate.get("candidate_id")
    }
    try:
        with httpx.Client(timeout=httpx.Timeout(12, connect=3), follow_redirects=False, trust_env=False) as client:
            response = client.post(settings.decision_api_url,
                headers={"authorization": f"Bearer {decision_api_key}", "content-type": "application/json"},
                json={"model": settings.decision_model,
                      "state": {"request": _clean_text(prompt, 1000), "task": "edit_generated_document_layout",
                                "format": format_name},
                      "questions": {
                          "base_skill": {"type": "choice",
                              "instructions": "Select the published document skill matching the requested file format.",
                              "criteria": {f"base.{format_name}": f"Create or revise a {format_name.upper()} document."}},
                          "candidate": {"type": "choice",
                              "instructions": "Choose an eligible paid model that reliably follows a strict JSON schema for a document layout patch. Prefer the lower-cost capable model; choose only from these candidates.",
                              "criteria": choices}}})
            response.raise_for_status()
            answers = response.json().get("answers")
        answer = answers.get("candidate") if isinstance(answers, dict) else None
        selected = answer.get("choice") if isinstance(answer, dict) else None
        skill_answer = answers.get("base_skill") if isinstance(answers, dict) else None
        skill = skill_answer.get("choice") if isinstance(skill_answer, dict) else None
        return selected if isinstance(selected, str) and selected in choices and skill == f"base.{format_name}" else None
    except Exception as error:
        logger.warning(json.dumps({"event": "document_model_decision_failed", "tenant_id": tenant_id,
                                   "error_type": type(error).__name__}))
        return None


def choose_procurement_plan(tenant_id: str, prompt: str,
                            model_candidates: list[dict[str, Any]],
                            decision_api_key: str,
                            skill_choices: dict[str, str]) -> dict[str, str] | None:
    """Ask Jev once to select an eligible paid model and an applicable published skill."""
    if not decision_api_key or not model_candidates:
        return None
    model_choices: dict[str, str] = {}
    for candidate in model_candidates:
        candidate_id = str(candidate.get("candidate_id") or "")
        if candidate_id:
            model_choices[candidate_id] = (
                f"Use the eligible paid {candidate.get('provider')} model "
                f"{_clean_text(str(candidate.get('model') or ''), 120)} for a Thai/English GIS purchase-order and inventory assistant. "
                "It must follow detailed instructions, use OpenAI-compatible function/tool calling reliably, "
                "track all missing required fields, reply in the user's language, and never invent GIS data. "
                "Avoid micro, instant, or lightweight models if they are likely to miss constraints in a multi-step ERP workflow."
            )
    if not model_choices:
        return None
    skill_criteria = {"none": "No published base skill applies to this task."}
    skill_criteria.update(skill_choices)
    try:
        with httpx.Client(timeout=httpx.Timeout(12, connect=3), follow_redirects=False, trust_env=False) as client:
            response = client.post(
                settings.decision_api_url,
                headers={"authorization": f"Bearer {decision_api_key}", "content-type": "application/json"},
                json={
                    "model": settings.decision_model,
                    "state": {"request": _clean_text(prompt, 1000), "task": "gis_purchase_order_and_inventory_mcp_assistant",
                              "available_base_skills": list(skill_choices)},
                    "questions": {
                        "base_skill": {
                            "type": "choice",
                            "instructions": "Select the single published base skill whose instructions best fit the user's current procurement task. Select none only when no listed skill applies. FAROAI validates the published scope and permissions before execution.",
                            "criteria": skill_criteria,
                        },
                        "candidate": {
                            "type": "choice",
                            "instructions": "Choose a model capable of accurate multi-step tool use, strict instruction following, and natural Thai/English responses for this ERP task. Do not choose a micro/lightweight model just because it is cheapest if it is likely to omit required fields. Among candidates that meet the task-quality bar, prefer the lower-cost one. Choose only from these paid, price-eligible candidates.",
                            "criteria": model_choices,
                        },
                    },
                },
            )
            response.raise_for_status()
            answers = response.json().get("answers")
        if not isinstance(answers, dict):
            return None
        model_answer = answers.get("candidate", {})
        skill_answer = answers.get("base_skill", {})
        selected_model = model_answer.get("choice") if isinstance(model_answer, dict) else None
        selected_skill = skill_answer.get("choice") if isinstance(skill_answer, dict) else None
        if not isinstance(selected_model, str) or selected_model not in model_choices:
            return None
        if selected_skill == "none":
            selected_skill = ""
        if not isinstance(selected_skill, str) or (selected_skill and selected_skill not in skill_choices):
            return None
        return {"candidate_id": selected_model, "skill_id": selected_skill}
    except Exception as error:
        logger.warning(json.dumps({"event": "procurement_plan_decision_failed", "tenant_id": tenant_id,
                                   "error_type": type(error).__name__}))
        return None


def choose_route(
    tenant_id: str,
    message: str,
    sources: list[dict[str, Any]],
    model_candidates: list[dict[str, Any]],
    decision_api_key: str,
    catalog_probe: bool = False,
    forced_sales_report_type: str | None = None,
) -> dict[str, Any]:
    if requires_period_clarification(message):
        menu_match = match_pos_menu_prompt(message)
        if menu_match:
            return {
                "intent": "period_clarification", "module": menu_match.get("module"),
                "source_id": None, "tool": None, "candidate_id": None,
                "decision_used": False,
            }
        if re.search(r"\b(?:sale|sales)\b|ยอดขาย", message, re.I):
            return {
                "intent": "period_clarification", "module": "Sales",
                "source_id": None, "tool": None, "candidate_id": None,
                "decision_used": False,
            }
        po_period = parse_po_period_prompt(message)
        if po_period and po_period.get("ambiguous"):
            return {
                "intent": "period_clarification", "module": "Purchase Orders",
                "source_id": None, "tool": None, "candidate_id": None,
                "decision_used": False,
            }
    menu_match = match_pos_menu_prompt(message)
    if menu_match and menu_match.get("period_conflict"):
        return {
            "intent": "period_clarification", "module": menu_match.get("module"),
            "source_id": None, "tool": None, "candidate_id": None,
            "decision_used": False,
        }
    if menu_match and menu_match.get("module") == "Catalog":
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_products" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) != 1:
            return {
                "intent": "pos_menu_tool_unavailable",
                "module": "Catalog",
                "required_tool": "search_products",
                "source_id": None,
                "tool": None,
                "candidate_id": None,
                "decision_used": False,
            }
        source = eligible[0]
        return {
            "intent": "live",
            "source_id": str(source.get("id") or source.get("source_id")),
            "tool": "search_products",
            "search_query": message,
            "search_filters": {},
            "candidate_id": None,
            "decision_used": False,
            "menu_module": "Catalog",
        }
    if menu_match:
        module = str(menu_match["module"])
        tool = str(menu_match["tool"])
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and tool in (source.get("allowed_tools") or [])
        ]
        if len(eligible) != 1:
            return {
                "intent": "pos_menu_tool_unavailable",
                "module": module,
                "required_tool": tool,
                "source_id": None,
                "tool": None,
                "candidate_id": None,
                "decision_used": False,
            }
        source = eligible[0]
        arguments = dict(menu_match.get("arguments") or {})
        if module == "Exchange":
            # Preserve the Exchange-specific date/number parsing while also
            # passing the shared verified filter object used by the other POS
            # menu tools. The GIS adapter rejects unsupported dimensions.
            exchange_request = parse_exchange_prompt(message)
            requested_limit = min(max(int(arguments.get("limit", 20)), 1), 100)
            requested_offset = max(int(arguments.get("offset", 0)), 0)
            shared_filters = dict(arguments.get("filters") or {})
            residual_query = str(arguments.get("query") or "")[:500]
            if exchange_request and exchange_request.get("supported"):
                legacy_filters = dict(exchange_request.get("filters") or {})
                merged_filters = dict(shared_filters)
                for key in ("start_date", "end_date"):
                    if key in legacy_filters:
                        merged_filters[key] = legacy_filters[key]
                if legacy_filters.get("search") and not merged_filters.get("number"):
                    merged_filters["number"] = legacy_filters["search"]
                arguments = {
                    "query": residual_query,
                    "limit": requested_limit,
                    "offset": requested_offset,
                    "filters": merged_filters,
                }
            else:
                arguments = {
                    "query": message[:500],
                    "limit": requested_limit,
                    "offset": requested_offset,
                    "filters": shared_filters,
                }
        elif tool == "get_inventory_stock":
            arguments = {"query": str(arguments.get("query") or message)[:150], "limit": 20, "offset": 0}
        elif tool == "search_products":
            # Catalog prompts continue through the existing product search path.
            arguments = {}
        return {
            "intent": "live",
            "source_id": str(source.get("id") or source.get("source_id")),
            "tool": tool,
            "tool_arguments": arguments or None,
            "search_query": message,
            "search_filters": {},
            "menu_module": module,
            "exchange_kind": exchange_request.get("kind", "list") if module == "Exchange" and exchange_request else "list",
            "candidate_id": None,
            "decision_used": False,
        }

    exchange_request = parse_exchange_prompt(message)
    if exchange_request is not None:
        if not exchange_request.get("supported"):
            return {
                "intent": "exchange_unsupported", "source_id": None,
                "tool": None, "exchange_reason": exchange_request.get("reason"),
                "candidate_id": None, "decision_used": False,
            }
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_exchange_transactions" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_exchange_transactions",
                "tool_arguments": exchange_request.get("filters", {"page": 1, "limit": 25}),
                "exchange_kind": exchange_request.get("kind", "list"),
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "exchange_unavailable", "source_id": None,
            "tool": None, "candidate_id": None, "decision_used": False,
        }

    # GIS's Purchase → PO Outstanding view has specific semantics (approved
    # orders with remaining receipt quantity). Never let Jev reinterpret this
    # compact module query as a jewelry search or as pending approval.
    if is_po_outstanding_request(message):
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_outstanding_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            arguments: dict[str, Any] = {"limit": 20, "offset": 0}
            po_period = parse_po_period_prompt(message)
            residual_message = str((po_period or {}).get("query_without_period") or message)
            supplier_query = parse_po_outstanding_supplier(residual_message)
            if supplier_query:
                arguments["supplier_query"] = supplier_query
            if po_period and not po_period.get("ambiguous"):
                arguments.update({
                    "start_date": po_period["start_date"],
                    "end_date": po_period["end_date"],
                    "date_field": po_period["date_field"],
                })
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_outstanding_purchase_orders",
                "tool_arguments": arguments,
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "po_outstanding_unavailable",
            "source_id": None,
            "tool": None,
            "candidate_id": None,
            "decision_used": False,
        }

    po_period = parse_po_period_prompt(message)
    if po_period and not po_period.get("ambiguous"):
        residual_message = str(po_period.get("query_without_period") or message).strip()
        compact_po_list, compact_po_status = parse_compact_po_list_status(residual_message)
        supplier_query = parse_short_po_supplier_query(residual_message)
        if supplier_query:
            status_match = re.match(
                r"Show (pending approval|approved|completed|cancelled) purchase orders for ",
                expand_short_po_prompt(residual_message) or "", re.I,
            )
            status_codes = {"pending approval": 2, "approved": 3, "completed": 1, "cancelled": 0}
            eligible = [
                source for source in sources
                if source.get("integration_key", "gis") == "gis"
                and {"search_suppliers", "search_purchase_orders"}.issubset(set(source.get("allowed_tools") or []))
            ]
            if len(eligible) == 1:
                source = eligible[0]
                return {
                    "intent": "po_supplier_read",
                    "source_id": str(source.get("id") or source.get("source_id")),
                    "supplier_query": supplier_query,
                    "supplier_status": status_codes.get(status_match.group(1).casefold()) if status_match else None,
                    "supplier_period_filters": {
                        "start_date": po_period["start_date"], "end_date": po_period["end_date"],
                        "date_field": po_period["date_field"],
                    },
                    "candidate_id": None,
                    "decision_used": False,
                }
            return {
                "intent": "po_supplier_read_unavailable", "source_id": None, "tool": None,
                "supplier_query": supplier_query, "candidate_id": None, "decision_used": False,
            }
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) != 1:
            return {
                "intent": "po_read_unavailable", "source_id": None, "tool": None,
                "candidate_id": None, "decision_used": False,
            }
        source = eligible[0]
        arguments: dict[str, Any] = {
            "limit": 20, "offset": 0, "include_lines": True,
            "start_date": po_period["start_date"], "end_date": po_period["end_date"],
            "date_field": po_period["date_field"],
        }
        if compact_po_list and compact_po_status is not None:
            arguments["status"] = compact_po_status
        po_number_match = re.search(r"\bPO-[A-Z0-9]+(?:-[A-Z0-9]+)*\b", residual_message, re.I)
        if po_number_match:
            arguments["query"] = po_number_match.group(0)
        return {
            "intent": "live",
            "source_id": str(source.get("id") or source.get("source_id")),
            "tool": "search_purchase_orders",
            "tool_arguments": arguments,
            "candidate_id": None,
            "decision_used": False,
        }

    # These compact list/status forms are common module shortcuts. Resolve
    # them before Jev or product discovery so ``po list`` and status-only PO
    # prompts always call the read-only GIS PO search with the matching filter.
    compact_po_list, compact_po_status = parse_compact_po_list_status(message)
    if compact_po_list:
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            arguments: dict[str, Any] = {"limit": 20, "offset": 0, "include_lines": True}
            if compact_po_status is not None:
                arguments["status"] = compact_po_status
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_purchase_orders",
                "tool_arguments": arguments,
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "po_read_unavailable",
            "source_id": None,
            "tool": None,
            "candidate_id": None,
            "decision_used": False,
        }

    # A module name by itself means the module's default read-only list view.
    # Keep this deterministic and tenant-scoped; it must not fall through to
    # Jev's general intent picker or the jewelry catalog.
    if is_bare_po_module_prompt(message):
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_purchase_orders",
                "tool_arguments": {"limit": 20, "offset": 0, "include_lines": True},
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "po_read_unavailable",
            "source_id": None,
            "tool": None,
            "candidate_id": None,
            "decision_used": False,
        }

    # The rest of the recognized compact PO reads (for example "PO pending",
    # "PO details", and "PO totals") also belong to the PO module. Route them
    # to GIS directly instead of asking Jev to classify them as product search
    # or chat. Supplier-qualified forms are handled below so their supplier is
    # first resolved to a GIS ID.
    expanded_po = expand_short_po_prompt(message)
    if expanded_po and not parse_short_po_supplier_query(message):
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            status_match = re.search(r"\b(pending approval|approved|completed|cancelled)\b", expanded_po, re.I)
            status_codes = {"pending approval": 2, "approved": 3, "completed": 1, "cancelled": 0}
            arguments = {"limit": 20, "offset": 0, "include_lines": True}
            if status_match:
                arguments["status"] = status_codes[status_match.group(1).casefold()]
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_purchase_orders",
                "tool_arguments": arguments,
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "po_read_unavailable",
            "source_id": None,
            "tool": None,
            "candidate_id": None,
            "decision_used": False,
        }

    # Compact named PO prompts (e.g. "Born PO") use a safe two-step GIS read:
    # resolve the supplier first, then query POs only with its GIS-returned ID.
    supplier_query = parse_short_po_supplier_query(message)
    if supplier_query:
        expanded_po = expand_short_po_prompt(message) or ""
        status_match = re.match(r"Show (pending approval|approved|completed|cancelled) purchase orders for ", expanded_po, re.I)
        status_codes = {"pending approval": 2, "approved": 3, "completed": 1, "cancelled": 0}
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and {"search_suppliers", "search_purchase_orders"}.issubset(set(source.get("allowed_tools") or []))
        ]
        if len(eligible) == 1:
            source = eligible[0]
            return {
                "intent": "po_supplier_read",
                "source_id": str(source.get("id") or source.get("source_id")),
                "supplier_query": supplier_query,
                "supplier_status": status_codes.get(status_match.group(1).casefold()) if status_match else None,
                "candidate_id": None,
                "decision_used": False,
            }
        return {
            "intent": "po_supplier_read_unavailable",
            "source_id": None,
            "tool": None,
            "supplier_query": supplier_query,
            "candidate_id": None,
            "decision_used": False,
        }

    # Natural-language, read-only PO list requests should not be classified by
    # the jewelry/product router (for example, "Show Ham's pending POs with
    # item details"). Do this before Jev so an unavailable decision provider
    # cannot turn a GIS lookup into a 502 or a catalog search.
    if is_simple_po_read_prompt(message):
        supplier_query = _natural_po_supplier_query(message)
        status_match = re.search(
            r"\b(?:pending(?:\s+approval)?|awaiting\s+approval|unapproved|approved|completed|complete|cancelled|canceled)\b",
            message, re.I,
        )
        status_codes = {
            "pending": 2, "pending approval": 2, "awaiting approval": 2, "unapproved": 2,
            "approved": 3, "completed": 1, "complete": 1, "cancelled": 0, "canceled": 0,
        }
        status = status_codes.get(re.sub(r"\s+", " ", status_match.group(0).casefold())) if status_match else None
        if supplier_query:
            eligible = [
                source for source in sources
                if source.get("integration_key", "gis") == "gis"
                and {"search_suppliers", "search_purchase_orders"}.issubset(set(source.get("allowed_tools") or []))
            ]
            if len(eligible) == 1:
                source = eligible[0]
                return {
                    "intent": "po_supplier_read",
                    "source_id": str(source.get("id") or source.get("source_id")),
                    "supplier_query": supplier_query,
                    "supplier_status": status,
                    "candidate_id": None,
                    "decision_used": False,
                }
            return {
                "intent": "po_supplier_read_unavailable", "source_id": None, "tool": None,
                "supplier_query": supplier_query, "candidate_id": None, "decision_used": False,
            }
        eligible = [
            source for source in sources
            if source.get("integration_key", "gis") == "gis"
            and "search_purchase_orders" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            arguments: dict[str, Any] = {"limit": 20, "offset": 0, "include_lines": True}
            if status is not None:
                arguments["status"] = status
            po_number_match = re.search(r"\bPO-[A-Z0-9]+(?:-[A-Z0-9]+)*\b", message, re.I)
            numeric_reference = re.search(
                r"\b(?:po|purchase\s+order)\s+(?:number\s+|no\.?\s*|#\s*)?(\d{1,18})\b",
                message,
                re.I,
            )
            if po_number_match:
                arguments["query"] = po_number_match.group(0)
            elif numeric_reference:
                arguments["query"] = numeric_reference.group(1)
            return {
                "intent": "live", "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_purchase_orders", "tool_arguments": arguments,
                "candidate_id": None, "decision_used": False,
            }
        return {
            "intent": "po_read_unavailable", "source_id": None, "tool": None,
            "candidate_id": None, "decision_used": False,
        }

    price_query = parse_short_product_price(message)
    if price_query:
        eligible = [source for source in sources if "search_products" in (source.get("allowed_tools") or [])]
        if len(eligible) == 1:
            source = eligible[0]
            return {"intent": "live", "source_id": str(source.get("id") or source.get("source_id")),
                    "tool": "search_products", "candidate_id": None, "search_query": price_query,
                    "search_filters": {}, "decision_used": False}

    # Report menu labels are already a bounded, deterministic intent set. Resolve
    # those labels before asking Jev so a generic response (e.g. "knowledge")
    # cannot divert a supported GIS report into chat or jewelry discovery.
    detected_report_type = detect_sales_report_type(message)
    report_type = (
        forced_sales_report_type
        if forced_sales_report_type in REPORT_TYPES
        and (is_sales_overview_prompt(message) or forced_sales_report_type == detected_report_type)
        else detected_report_type
    )
    eligible_reports = [
        source for source in sources
        if source.get("integration_key", "gis") == "gis"
        and "get_sales_report" in (source.get("allowed_tools") or [])
    ]
    if report_type or is_sales_overview_prompt(message):
        if len(eligible_reports) == 1:
            source = eligible_reports[0]
            route = {"intent": "live", "source_id": str(source.get("id") or source.get("source_id")),
                     "tool": "get_sales_report", "candidate_id": None, "decision_used": False}
            if report_type:
                route["report_type"] = report_type
            else:
                route["report_types"] = list(SALES_OVERVIEW_REPORT_TYPES)
            return route
        return {"intent": "sales_report_unavailable", "source_id": None, "tool": None,
                "report_type": report_type, "report_types": list(SALES_OVERVIEW_REPORT_TYPES),
                "candidate_id": None, "decision_used": False}

    # An unanchored compact catalog phrase is already classified as a product
    # probe. Send it directly to the tenant's product lookup instead of paying
    # for a Jev routing round trip before GIS/tag search.
    if catalog_probe:
        eligible = [source for source in sources if "search_products" in (source.get("allowed_tools") or [])]
        if len(eligible) == 1:
            source = eligible[0]
            excluded_shapes = _deterministic_shape_exclusions(message)
            return {
                "intent": "live",
                "source_id": str(source.get("id") or source.get("source_id")),
                "tool": "search_products",
                "candidate_id": None,
                "search_query": _remove_excluded_shape_phrases(message, excluded_shapes),
                "search_filters": {"stone_shape_exclude": excluded_shapes},
                "decision_used": False,
            }

    decision = _route_from_jev(tenant_id, message, sources, model_candidates, decision_api_key)
    if decision is not None:
        # Jev still chooses the model and facets, but an explicit jewelry
        # lookup must reach the verified catalog. A "knowledge"/"chat"
        # classification here previously returned an empty Qdrant answer
        # without asking GIS even for a plain "ring" or "gold" search.
        if (_is_product_discovery_query(message) or catalog_probe) and not (
            decision.get("intent") == "live" and decision.get("tool") == "search_products"
        ):
            eligible = [source for source in sources if "search_products" in (source.get("allowed_tools") or [])]
            if len(eligible) == 1:
                excluded_shapes = _deterministic_shape_exclusions(message)
                return {
                    "intent": "live",
                    "source_id": str(eligible[0].get("id") or eligible[0].get("source_id")),
                    "tool": "search_products",
                    "candidate_id": decision.get("candidate_id"),
                    "search_query": _remove_excluded_shape_phrases(message, excluded_shapes),
                    "search_filters": {"stone_shape_exclude": excluded_shapes},
                    "decision_used": True,
                    "skill_id": decision.get("skill_id"),
                }
        return decision

    default = next((item for item in model_candidates if item.get("is_default")), None)
    default_id = None
    if (settings.deployment_mode == "self_hosted" and settings.local_llm_enabled and default
            and default.get("provider") in {"ollama", "lmstudio"}):
        default_id = str(default.get("candidate_id"))

    if _is_product_discovery_query(message) or catalog_probe:
        eligible = [
            source for source in sources
            if "search_products" in (source.get("allowed_tools") or [])
        ]
        if len(eligible) == 1:
            source = eligible[0]
            source_id = str(source.get("id") or source.get("source_id"))
            return {"intent": "live", "source_id": source_id, "tool": "search_products",
                    "candidate_id": default_id, "search_query": _remove_excluded_shape_phrases(
                        message, _deterministic_shape_exclusions(message)),
                    "search_filters": {"stone_shape_exclude": _deterministic_shape_exclusions(message)},
                    "decision_used": False}

    lowered = message.casefold()
    intent = "product" if _PRODUCT_TERMS.search(lowered) else "knowledge"
    if re.search(r"\b(stock|availability|order status|promotion|eligible)\b|มีของ|สต็อก|สถานะคำสั่งซื้อ", lowered):
        intent = "live"
    return {"intent": intent, "source_id": None, "tool": None, "candidate_id": default_id,
            "decision_used": False}


def call_live_tool(tenant_id: str, source: dict[str, Any], tool: str, message: str, lang: str,
                   filters: dict[str, Any] | None = None,
                   legacy_message: str | None = None,
                   tool_arguments: dict[str, Any] | None = None,
                   retry_read_only: bool = True) -> dict[str, Any]:
    if not source:
        return {"success": False, "text": "", "products": [], "products_valid": False,
                "supported_filter_fields": [], "applied_filters": {}, "unmatched_filters": []}
    url = str(source.get("endpoint_url") or "")
    api_key = str(source.get("api_key") or source.get("bearer_token") or "")
    auth_method = str(source.get("auth_method") or "bearer")
    if tool not in (source.get("allowed_tools") or []):
        return {"success": False, "text": "", "products": [], "products_valid": False,
                "supported_filter_fields": [], "applied_filters": {}, "unmatched_filters": []}
    try:
        validate_mcp_endpoint(url)
        attempts = READ_ONLY_MCP_ATTEMPTS if retry_read_only and tool in READ_ONLY_MCP_TOOLS else 1
        for attempt in range(attempts):
            try:
                result, supported_filter_fields = asyncio.run(
                    _call_streamable_mcp(
                        url, api_key, auth_method, tool, message, lang, filters or {}, legacy_message,
                        tenant_id if source.get("integration_key") == "gis" else None,
                        tool_arguments,
                        str(source.get("actor_context") or "") if source.get("integration_key") == "gis" else "",
                    )
                )
                if getattr(result, "isError", False):
                    payload = _mcp_error_payload(result)
                    if (tool in _POS_MENU_TOOL_MODULES and isinstance(payload, dict)
                            and payload.get("error_code") in _POS_MENU_ERROR_CODES):
                        # GIS uses MCP isError for expected, user-actionable
                        # filter/scope results. Preserve that code so the chat
                        # layer cannot mistake it for an empty search.
                        break
                    if attempt + 1 < attempts and _is_transient_mcp_result_error(result):
                        logger.warning(json.dumps({
                            "event": "mcp_read_retry",
                            "tenant_id": tenant_id,
                            "source_id": str(source.get("id") or source.get("source_id") or ""),
                            "tool": tool,
                            "attempt": attempt + 2,
                            "error_code": "mcp_transient_tool_error",
                        }))
                        _wait_before_read_retry(attempt)
                        continue
                    raise McpToolReturnedError("mcp_tool_error")
                break
            except Exception as error:
                error_code = mcp_test_error_code(error)
                retryable = error_code in {"mcp_timeout", "mcp_connection_failed", "mcp_transport_error"}
                if attempt + 1 >= attempts or not retryable:
                    raise
                logger.warning(json.dumps({
                    "event": "mcp_read_retry",
                    "tenant_id": tenant_id,
                    "source_id": str(source.get("id") or source.get("source_id") or ""),
                    "tool": tool,
                    "attempt": attempt + 2,
                    "error_code": error_code,
                }))
                _wait_before_read_retry(attempt)
        products, products_valid, filter_metadata = (
            parse_mcp_product_result_details(result) if tool == "search_products"
            else ([], False, {"applied_filters": {}, "unmatched_filters": []})
        )
        texts = [item.text for item in getattr(result, "content", [])
                 if getattr(item, "type", None) == "text" and isinstance(getattr(item, "text", None), str)]
        report_data = None
        exchange_data = None
        outstanding_po_data = None
        purchase_order_data = None
        pos_menu_data = None
        if tool == "get_sales_report":
            structured = getattr(result, "structuredContent", None)
            if not isinstance(structured, dict) and texts:
                try:
                    structured = json.loads(texts[0])
                except (TypeError, json.JSONDecodeError):
                    structured = None
            if isinstance(structured, dict) and isinstance(structured.get("data"), list):
                report_data = _bounded_report_payload(structured)
        elif tool == "search_exchange_transactions":
            structured = getattr(result, "structuredContent", None)
            if not isinstance(structured, dict) and texts:
                try:
                    structured = json.loads("\n".join(texts))
                except (TypeError, json.JSONDecodeError):
                    structured = None
            exchange_error = _pos_menu_error(tool, structured)
            raw_transactions = None
            pagination = None
            total_transactions = None
            page_limit = 25
            page_offset = 0
            page_number = None
            total_pages = None
            if exchange_error:
                exchange_data = exchange_error
            else:
                raw_transactions = next((structured.get(key) for key in ("transactions", "rows")
                                         if isinstance(structured, dict) and isinstance(structured.get(key), list)), None)
                pagination = structured.get("pagination") if isinstance(structured, dict) else None
                total_transactions = (
                    pagination.get("total_transactions") if isinstance(pagination, dict)
                    and isinstance(pagination.get("total_transactions"), int)
                    and not isinstance(pagination.get("total_transactions"), bool)
                    else structured.get("total") if isinstance(structured, dict)
                    and isinstance(structured.get("total"), int)
                    and not isinstance(structured.get("total"), bool)
                    else None
                )
                page_limit = (
                    pagination.get("limit") if isinstance(pagination, dict) and isinstance(pagination.get("limit"), int)
                    else structured.get("limit") if isinstance(structured, dict) and isinstance(structured.get("limit"), int)
                    else 25
                )
                page_offset = (
                    pagination.get("offset") if isinstance(pagination, dict) and isinstance(pagination.get("offset"), int)
                    else structured.get("offset") if isinstance(structured, dict) and isinstance(structured.get("offset"), int)
                    else 0
                )
                page_number = pagination.get("page") if isinstance(pagination, dict) else None
                total_pages = pagination.get("total_pages") if isinstance(pagination, dict) else None
                if not isinstance(page_number, int) or isinstance(page_number, bool):
                    page_number = (page_offset // max(page_limit, 1)) + 1
                if not isinstance(total_pages, int) or isinstance(total_pages, bool):
                    total_pages = (total_transactions + max(page_limit, 1) - 1) // max(page_limit, 1) if total_transactions is not None else None
            if (isinstance(raw_transactions, list) and isinstance(total_transactions, int)
                    and not isinstance(total_transactions, bool) and total_transactions >= 0
                    and isinstance(page_number, int) and isinstance(total_pages, int)):
                rows: list[dict[str, Any]] = []
                field_aliases = {
                    "transaction_number": ("transaction_number", "number", "order_number"),
                    "date": ("date", "transaction_date"), "sku": ("sku",),
                    "stock_id": ("stock_id",), "metal": ("metal",), "stones": ("stones",),
                    "size": ("size",), "quantity": ("quantity",), "unit_price": ("unit_price",),
                    "line_amount": ("line_amount", "amount", "total_amount"),
                    "item_summary": ("item_summary",), "product_name": ("product_name", "item_name"),
                    "status": ("status",),
                    "location": ("location", "location_name"),
                    "customer": ("customer", "customer_name"), "cashier": ("cashier", "cashier_name"),
                }
                for row in raw_transactions[:100]:
                    if not isinstance(row, dict):
                        continue
                    safe_row: dict[str, Any] = {}
                    for key, aliases in field_aliases.items():
                        value = next((row.get(alias) for alias in aliases if row.get(alias) is not None), None)
                        if value is None:
                            continue
                        if isinstance(value, (bool, int, float)):
                            safe_row[key] = value
                        elif isinstance(value, str):
                            safe_row[key] = value[:200]
                        elif key == "stones" and isinstance(value, list):
                            safe_row[key] = ", ".join(
                                str(item)[:80] for item in value[:12]
                                if isinstance(item, (str, int, float))
                            )[:200]
                    rows.append(safe_row)
                exchange_data = {
                    "transaction_type": "exchange_order",
                    "filters": structured.get("filters") if isinstance(structured.get("filters"), dict) else {},
                    "transactions": rows,
                    "pagination": {
                        "page": page_number,
                        "limit": page_limit,
                        "total_transactions": total_transactions,
                        "page_transactions": len(rows),
                        "total_pages": total_pages,
                        "has_next": page_number < total_pages,
                        "has_prev": page_number > 1,
                    },
                }
        elif tool == "search_outstanding_purchase_orders":
            structured = getattr(result, "structuredContent", None)
            if not isinstance(structured, dict) and texts:
                try:
                    structured = json.loads(texts[0])
                except (TypeError, json.JSONDecodeError):
                    structured = None
            if isinstance(structured, dict) and isinstance(structured.get("purchase_orders"), list):
                rows = []
                for row in structured["purchase_orders"][:100]:
                    if not isinstance(row, dict):
                        continue
                    status = row.get("status") if isinstance(row.get("status"), dict) else {}
                    status_code = status.get("code")
                    # Do not display a result that violates the outstanding-PO
                    # contract, even if a connector accidentally returns it.
                    if str(status_code) != "3":
                        continue
                    rows.append({
                        key: row.get(key)
                        for key in (
                            "id", "po_no", "status", "supplier_id", "supplier_name",
                            "location_id", "location_name", "transaction_date", "delivery_date",
                            "created_at", "outstanding_quantity", "outstanding_amount", "line_count",
                        )
                    })
                outstanding_po_data = {
                    "scope": "configured_organization",
                    "search": structured.get("search"),
                    "supplier": structured.get("supplier") if isinstance(structured.get("supplier"), dict) else None,
                    "location_id": structured.get("location_id"),
                    "offset": structured.get("offset", 0),
                    "limit": structured.get("limit", 20),
                    "total": structured.get("total", len(rows)),
                    "result_count": len(rows),
                    "supplier_resolution": structured.get("supplier_resolution"),
                    "purchase_orders": rows,
                }
        elif tool == "search_purchase_orders":
            structured = getattr(result, "structuredContent", None)
            if not isinstance(structured, dict) and texts:
                try:
                    structured = json.loads(texts[0])
                except (TypeError, json.JSONDecodeError):
                    structured = None
            if isinstance(structured, dict) and isinstance(structured.get("purchase_orders"), list):
                rows = []
                for record in structured["purchase_orders"][:20]:
                    if not isinstance(record, dict):
                        continue
                    header = record.get("purchase_order") if isinstance(record.get("purchase_order"), dict) else record
                    status = header.get("status") if isinstance(header.get("status"), dict) else {}
                    totals = header.get("totals") if isinstance(header.get("totals"), dict) else {}
                    line_count = record.get("line_count")
                    raw_lines = record.get("lines") if isinstance(record.get("lines"), list) else []
                    lines = []
                    for line in raw_lines[:100]:
                        if not isinstance(line, dict):
                            continue
                        lines.append({
                            "name": str(line.get("name") or "")[:200] or None,
                            "SKU": str(line.get("SKU") or "")[:100] or None,
                            "ordered_quantity": line.get("ordered_quantity") if isinstance(line.get("ordered_quantity"), (int, float)) else None,
                            "unit_price": line.get("unit_price") if isinstance(line.get("unit_price"), (int, float)) else None,
                            "line_total": line.get("line_total") if isinstance(line.get("line_total"), (int, float)) else None,
                        })
                    details_complete = record.get("details_complete") is True
                    total_amount = (round(sum(line["line_total"] for line in lines if isinstance(line.get("line_total"), (int, float))), 2)
                                    if details_complete and all(isinstance(line.get("line_total"), (int, float)) for line in lines)
                                    else None)
                    rows.append({
                        "po_no": str(header.get("po_no") or record.get("po_no") or "")[:80],
                        "supplier_id": str(header.get("supplier_id") or record.get("supplier_id") or "")[:100] or None,
                        "supplier_name": str(header.get("supplier_name") or record.get("supplier_name") or "")[:160] or None,
                        "location_id": str(header.get("location_id") or record.get("location_id") or "")[:100] or None,
                        "location_name": str(header.get("location_name") or record.get("location_name") or "")[:160] or None,
                        "transaction_date": str(header.get("transaction_date") or record.get("transaction_date") or "")[:40] or None,
                        "delivery_date": str(header.get("delivery_date") or record.get("delivery_date") or "")[:40] or None,
                        "status": {
                            "code": status.get("code"),
                            "name": str(status.get("name") or "")[:60] or None,
                        },
                        "line_count": line_count if isinstance(line_count, int) and not isinstance(line_count, bool) else len(lines),
                        "total_amount": total_amount,
                        "currency": str(totals.get("currency") or header.get("currency") or "")[:12] or None,
                        "details_complete": details_complete,
                        "lines": lines,
                    })
                purchase_order_data = {
                    "total": structured.get("total") if isinstance(structured.get("total"), int) else len(rows),
                    "rows": rows,
                    "offset": structured.get("offset", 0),
                    "limit": structured.get("limit", 20),
                }
        elif tool in _POS_MENU_TOOL_MODULES and tool != "search_exchange_transactions":
            structured = getattr(result, "structuredContent", None)
            if not isinstance(structured, dict) and texts:
                try:
                    structured = json.loads("\n".join(texts))
                except (TypeError, json.JSONDecodeError):
                    structured = None
            if isinstance(structured, dict):
                pos_menu_data = _pos_menu_result(tool, structured)
        logger.info(json.dumps({"event": "mcp_tool_result_validated", "tenant_id": tenant_id,
                                "source_id": str(source.get("id") or source.get("source_id") or ""),
                                "tool": tool, "products_valid": products_valid,
                                "product_count": len(products), "has_text": bool(texts),
                                "actor_context_present": bool(source.get("actor_context")),
                                "pos_result_shape": _safe_mcp_result_shape(result) if tool in _POS_MENU_TOOL_MODULES else None,
                                "pos_result_normalized": ({
                                    "present": isinstance(pos_menu_data, dict),
                                    "row_count": len(pos_menu_data.get("rows", [])) if isinstance(pos_menu_data, dict) and isinstance(pos_menu_data.get("rows"), list) else None,
                                    "total": pos_menu_data.get("total") if isinstance(pos_menu_data, dict) else None,
                                    "error_code": pos_menu_data.get("error_code") if isinstance(pos_menu_data, dict) else None,
                                } if tool in _POS_MENU_TOOL_MODULES else None),
                                "requested_filter_fields": sorted((filters or {}).keys())[:20],
                                "supported_filter_fields": sorted(supported_filter_fields)[:20],
                                "unmatched_filter_count": len(filter_metadata["unmatched_filters"])}))
        return {"success": True, "text": _clean_text("\n".join(texts), 4000),
                "products": products, "products_valid": products_valid,
                "sales_report": report_data,
                "exchange_transactions": exchange_data,
                "outstanding_purchase_orders": outstanding_po_data,
                "purchase_orders": purchase_order_data,
                "pos_menu_records": pos_menu_data,
                "supported_filter_fields": sorted(supported_filter_fields),
                **filter_metadata}
    except Exception as error:
        error_code = mcp_test_error_code(error)
        logger.warning(json.dumps({"event": "mcp_tool_failed", "tenant_id": tenant_id,
                                   "source_id": str(source.get("id") or source.get("source_id") or ""),
                                   "tool": tool,
                                   "error_type": type(error).__name__,
                                   "error_code": error_code}))
        return {"success": False, "text": "", "products": [], "products_valid": False,
                "sales_report": None, "outstanding_purchase_orders": None,
                "purchase_orders": None,
                "pos_menu_records": None,
                "supported_filter_fields": [], "applied_filters": {}, "unmatched_filters": [],
                "error": error_code}


def _bounded_report_payload(payload: dict[str, Any]) -> dict[str, Any] | None:
    report_type = payload.get("report_type")
    rows = payload.get("data")
    if report_type not in REPORT_TYPES or not isinstance(rows, list):
        return None

    def safe(value: Any, depth: int = 0) -> Any:
        if depth > 4:
            return None
        if value is None or isinstance(value, (bool, int, float)):
            return value
        if isinstance(value, str):
            return value[:500]
        if isinstance(value, list):
            return [safe(item, depth + 1) for item in value[:100]]
        if isinstance(value, dict):
            return {str(key)[:80]: safe(item, depth + 1) for key, item in list(value.items())[:40]}
        return str(value)[:500]

    return {
        "report_type": report_type,
        "data": [safe(row) for row in rows[:100] if isinstance(row, dict)],
        "summary": safe(payload.get("summary")),
        "totals": safe(payload.get("totals")),
        "filters": safe(payload.get("filters") or {}),
        "pagination": safe(payload.get("pagination") or {}),
    }


def validate_mcp_endpoint(url: str) -> str:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().rstrip(".")
    loopback = host in {"localhost", "127.0.0.1", "::1"}
    docker_host_dev = host == "host.docker.internal" and settings.mcp_allow_docker_host_http
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not host:
        raise ValueError("unsupported_endpoint_url")
    if not loopback and not docker_host_dev and host not in settings.mcp_allowed_hosts:
        raise ValueError("endpoint_host_not_allowed")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and (loopback or docker_host_dev)):
        raise ValueError("endpoint_tls_required")
    return host


def mcp_test_error_code(error: Exception) -> str:
    if isinstance(error, McpToolReturnedError):
        return "mcp_tool_error"
    # MCP's async client can wrap the underlying HTTPX exception in an
    # ExceptionGroup. Unwrap it so logs retain a safe, useful failure class.
    while isinstance(error, BaseExceptionGroup) and error.exceptions:
        nested = next((item for item in error.exceptions if isinstance(item, Exception)), None)
        if nested is None:
            break
        error = nested
    if isinstance(error, ValueError):
        return str(error)
    if isinstance(error, httpx.TimeoutException):
        return "mcp_timeout"
    if isinstance(error, httpx.ConnectError):
        return "mcp_connection_failed"
    if isinstance(error, httpx.TransportError):
        return "mcp_transport_error"
    if isinstance(error, httpx.HTTPStatusError):
        status = error.response.status_code
        return "mcp_unauthorized" if status in {401, 403} else "mcp_http_error"
    return "mcp_protocol_error"


def test_mcp_connection(url: str, api_key: str, auth_method: str = "bearer") -> list[str]:
    validate_mcp_endpoint(url)
    return asyncio.run(_list_streamable_mcp_tools(url, api_key, auth_method))


def _auth_headers(api_key: str, auth_method: str, endpoint_url: str = "") -> dict[str, str]:
    headers: dict[str, str] = {}
    if api_key:
        if auth_method == "x-api-key":
            headers["X-API-Key"] = api_key
        elif auth_method == "bearer":
            headers["Authorization"] = f"Bearer {api_key}"
        else:
            raise ValueError("unsupported_auth_method")
    hostname = (urlparse(endpoint_url).hostname or "").lower()
    if hostname.endswith(".ngrok-free.dev"):
        headers["ngrok-skip-browser-warning"] = "true"
    return headers


class GisTenantContextAuth(httpx.Auth):
    """Sign each GIS MCP request with tenant context and opaque GIS actor context."""

    async def async_auth_flow(self, request: httpx.Request):
        secret = settings.gis_mcp_context_secret
        if len(secret) < 32:
            raise ValueError("gis_mcp_context_not_configured")
        body = await request.aread()
        timestamp = str(int(time.time()))
        request_id = str(uuid.uuid4())
        method = request.method.upper()
        path = request.url.path
        body_digest = hashlib.sha256(body).hexdigest()
        signed_context = f"{timestamp}.{self.tenant_id}.{request_id}.{method}.{path}.{body_digest}"
        signature = hmac.new(secret.encode("utf-8"), signed_context.encode("utf-8"), hashlib.sha256).hexdigest()
        request.headers["X-FaroAI-Tenant-ID"] = self.tenant_id
        request.headers["X-FaroAI-Tenant-Timestamp"] = timestamp
        request.headers["X-FaroAI-Request-ID"] = request_id
        request.headers["X-FaroAI-Tenant-Signature"] = signature
        if self.actor_context:
            request.headers["X-FaroAI-GIS-Actor-Context"] = self.actor_context
        yield request

    def __init__(self, tenant_id: str, actor_context: str = "") -> None:
        if not re.fullmatch(r"[0-9a-fA-F-]{36}", tenant_id):
            raise ValueError("invalid_faroai_tenant_id")
        if actor_context and (len(actor_context) > 2048 or not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", actor_context)):
            raise ValueError("invalid_gis_actor_context")
        self.tenant_id = tenant_id
        self.actor_context = actor_context


async def _list_streamable_mcp_tools(url: str, api_key: str, auth_method: str) -> list[str]:
    async with httpx.AsyncClient(headers=_auth_headers(api_key, auth_method, url),
                                 timeout=httpx.Timeout(8), follow_redirects=False,
                                 trust_env=False) as client:
        async with streamable_http_client(url, http_client=client, terminate_on_close=True) as (
            read_stream, write_stream, _get_session_id
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                result = await session.list_tools()
                return [tool.name for tool in result.tools
                        if isinstance(tool.name, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,100}", tool.name)][:100]


async def _list_streamable_mcp_tool_specs(url: str, api_key: str, auth_method: str) -> list[dict[str, Any]]:
    async with httpx.AsyncClient(headers=_auth_headers(api_key, auth_method, url),
                                 timeout=httpx.Timeout(8), follow_redirects=False,
                                 trust_env=False) as client:
        async with streamable_http_client(url, http_client=client, terminate_on_close=True) as (
            read_stream, write_stream, _get_session_id
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                result = await session.list_tools()
                return [
                    {"name": tool.name, "description": str(getattr(tool, "description", "") or "")[:1000],
                     "input_schema": getattr(tool, "inputSchema", {})}
                    for tool in result.tools
                    if isinstance(tool.name, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,100}", tool.name)
                ][:100]


def list_approved_mcp_tool_specs(connection: dict[str, Any], permitted: set[str]) -> list[dict[str, Any]]:
    """Fetch the actual GIS tools/list and expose only the fixed, tenant-approved procurement tools."""
    url = str(connection.get("endpoint_url") or "")
    validate_mcp_endpoint(url)
    allowed = set(connection.get("allowed_tools") or [])
    listed = asyncio.run(_list_streamable_mcp_tool_specs(
        url, str(connection.get("api_key") or ""), str(connection.get("auth_method") or "bearer"),
    ))
    return [
        item for item in listed
        if item["name"] in permitted and item["name"] in allowed and isinstance(item.get("input_schema"), dict)
    ]


async def _call_streamable_mcp(url: str, api_key: str, auth_method: str, tool: str,
                               message: str, lang: str, filters: dict[str, Any] | None = None,
                               legacy_message: str | None = None,
                               tenant_id: str | None = None,
                               arguments_override: dict[str, Any] | None = None,
                               actor_context: str = "") -> tuple[Any, set[str]]:
    client_options: dict[str, Any] = {"headers": _auth_headers(api_key, auth_method, url)}
    if tenant_id:
        client_options["auth"] = GisTenantContextAuth(tenant_id, actor_context)
    async with httpx.AsyncClient(**client_options,
                                 timeout=httpx.Timeout(15), follow_redirects=False,
                                 trust_env=False) as client:
        async with streamable_http_client(url, http_client=client, terminate_on_close=True) as (
            read_stream, write_stream, _get_session_id
        ):
            async with ClientSession(read_stream, write_stream) as session:
                arguments: dict[str, Any] = {"query": message, "language": lang}
                supported_filters: dict[str, Any] = {}
                if arguments_override is not None:
                    available = await session.list_tools()
                    selected_tool = next((item for item in available.tools if item.name == tool), None)
                    input_schema = getattr(selected_tool, "inputSchema", None) if selected_tool else None
                    properties = input_schema.get("properties", {}) if isinstance(input_schema, dict) else {}
                    required = input_schema.get("required", []) if isinstance(input_schema, dict) else []
                    if not isinstance(properties, dict) or any(key not in properties for key in arguments_override):
                        raise ValueError("mcp_tool_schema_mismatch")
                    if isinstance(required, list) and any(key not in arguments_override for key in required):
                        raise ValueError("mcp_tool_required_argument_missing")
                    arguments = dict(arguments_override)
                    return await session.call_tool(tool, arguments=arguments), set(arguments_override)
                # Plain searches use the stable query/language contract. Only
                # structured filters need a schema check; listing all tools for
                # every search adds an unnecessary remote MCP round trip.
                if filters:
                    available = await session.list_tools()
                    selected_tool = next((item for item in available.tools if item.name == tool), None)
                    input_schema = getattr(selected_tool, "inputSchema", None) if selected_tool else None
                    properties = input_schema.get("properties", {}) if isinstance(input_schema, dict) else {}
                    filter_schema = properties.get("filters") if isinstance(properties, dict) else None
                    filter_fields = filter_schema.get("properties", {}) if isinstance(filter_schema, dict) else {}
                    supports_structured_filters = isinstance(filter_schema, dict) and filter_schema.get("type") == "object"
                    if legacy_message and not supports_structured_filters:
                        arguments["query"] = legacy_message
                    if isinstance(filter_schema, dict) and filter_schema.get("type") == "object":
                        allows_extra = filter_schema.get("additionalProperties") is True
                        supported_filters = {
                            key: value for key, value in filters.items()
                            if isinstance(filter_fields, dict) and key in filter_fields or allows_extra
                        }
                    logger.info(json.dumps({
                        "event": "mcp_search_filter_schema",
                        "tool": tool,
                        "requested_filter_fields": sorted(filters.keys())[:30],
                        "sent_filter_fields": sorted(supported_filters.keys())[:30],
                        "input_fields": sorted(properties.keys())[:30] if isinstance(properties, dict) else [],
                        "required_fields": (input_schema.get("required", [])[:30]
                                            if isinstance(input_schema, dict) and isinstance(input_schema.get("required"), list)
                                            else []),
                    }))
                    if supported_filters:
                        arguments["filters"] = supported_filters
                result = await session.call_tool(tool, arguments=arguments)
                return result, set(supported_filters)


async def _call_streamable_mcp_operation(url: str, api_key: str, auth_method: str,
                                        tool: str, arguments: dict[str, Any], tenant_id: str,
                                        actor_context: str = "") -> Any:
    """Call one fixed product-management tool after verifying it is advertised by GIS."""
    async with httpx.AsyncClient(headers=_auth_headers(api_key, auth_method, url),
                                 auth=GisTenantContextAuth(tenant_id, actor_context),
                                 timeout=httpx.Timeout(20), follow_redirects=False,
                                 trust_env=False) as client:
        async with streamable_http_client(url, http_client=client, terminate_on_close=True) as (
            read_stream, write_stream, _get_session_id
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                listed = await session.list_tools()
                selected_tool = next((item for item in listed.tools if item.name == tool), None)
                if selected_tool is None:
                    raise ValueError("mcp_tool_not_discovered")
                input_schema = getattr(selected_tool, "inputSchema", None)
                if isinstance(input_schema, dict):
                    properties = input_schema.get("properties", {})
                    required = input_schema.get("required", [])
                    if isinstance(properties, dict) and any(key not in properties for key in arguments):
                        raise ValueError("mcp_tool_schema_mismatch")
                    if isinstance(required, list) and any(key not in arguments for key in required):
                        raise ValueError("mcp_tool_required_argument_missing")
                return await session.call_tool(tool, arguments=arguments)


def call_product_mcp_tool(tenant_id: str, connection: dict[str, Any], tool: str,
                          arguments: dict[str, Any]) -> dict[str, Any]:
    """Execute an allow-listed GIS product tool without exposing endpoint or key to a model."""
    return call_approved_mcp_tool(tenant_id, connection, tool, arguments,
                                  {"get_product_master_data", "preview_product", "create_product",
                                   "create_products_bulk", "get_mcp_bulk_job_status",
                                   "create_product_master", "create_product_masters_bulk"})


def call_approved_mcp_tool(tenant_id: str, connection: dict[str, Any], tool: str,
                           arguments: dict[str, Any], permitted: set[str]) -> dict[str, Any]:
    """Execute only a server-owned tool from the live GIS tools/list and tenant approval set."""
    if tool not in permitted or tool not in (connection.get("allowed_tools") or []):
        return {"success": False, "error": "tool_not_approved"}
    retryable_errors = {"mcp_timeout", "mcp_connection_failed", "mcp_transport_error"}
    attempts = READ_ONLY_MCP_ATTEMPTS if tool in READ_ONLY_MCP_TOOLS else 1
    for attempt in range(attempts):
        try:
            validate_mcp_endpoint(str(connection.get("endpoint_url") or ""))
            result = asyncio.run(_call_streamable_mcp_operation(
                str(connection["endpoint_url"]), str(connection.get("api_key") or ""),
                str(connection.get("auth_method") or "bearer"), tool, arguments, tenant_id,
                str(connection.get("actor_context") or ""),
            ))
            is_error = bool(getattr(result, "isError", False))
            structured = getattr(result, "structuredContent", None)
            texts = [item.text for item in getattr(result, "content", [])
                     if getattr(item, "type", None) == "text" and isinstance(getattr(item, "text", None), str)]
            value: Any = structured
            if value is None and texts:
                try:
                    value = json.loads("\n".join(texts))
                except json.JSONDecodeError:
                    value = None
            if tool == "authorize_gis_module_view" and is_error and isinstance(value, dict):
                # This control tool returns a structured denial/unavailable code as an
                # MCP error result. Preserve only those two fixed codes; never surface
                # arbitrary tool text to callers or logs.
                code = value.get("error")
                if code in {"gis_module_view_required", "gis_module_authorization_unavailable"}:
                    return {"success": True, "result": {
                        "authorized": False, "module": arguments.get("module"), "error": code,
                    }}
            if is_error:
                if attempt + 1 < attempts and _is_transient_mcp_result_error(result):
                    logger.warning(json.dumps({"event": "mcp_read_retry", "tenant_id": tenant_id,
                                              "source_id": str(connection.get("source_id") or ""),
                                              "tool": tool, "attempt": attempt + 2,
                                              "error_code": "mcp_transient_tool_error"}))
                    _wait_before_read_retry(attempt)
                    continue
                payload = _mcp_error_payload(result) or {}
                safe_code = payload.get("code") or payload.get("error_code")
                if safe_code not in {"gis_module_view_required", "gis_module_authorization_unavailable"}:
                    safe_code = "mcp_tool_error"
                logger.warning(json.dumps({"event": "mcp_tool_failed", "tenant_id": tenant_id,
                                          "source_id": str(connection.get("source_id") or ""),
                                          "tool": tool, "error_type": "McpToolReturnedError",
                                          "error_code": safe_code}))
                return {"success": False, "error": safe_code, "text": ""}
            if not isinstance(value, dict):
                return {"success": False, "error": "mcp_response_invalid", "text": ""}
            return {"success": True, "result": value}
        except Exception as error:
            error_code = mcp_test_error_code(error)
            if attempt + 1 < attempts and error_code in retryable_errors:
                logger.warning(json.dumps({"event": "mcp_read_retry", "tenant_id": tenant_id,
                                          "source_id": str(connection.get("source_id") or ""),
                                          "tool": tool, "attempt": attempt + 2,
                                          "error_code": error_code}))
                _wait_before_read_retry(attempt)
                continue
            logger.warning(json.dumps({"event": "mcp_tool_failed", "tenant_id": tenant_id,
                                      "source_id": str(connection.get("source_id") or ""),
                                      "tool": tool, "error_type": type(error).__name__,
                                      "error_code": error_code}))
            return {"success": False, "error": error_code, "text": ""}
    return {"success": False, "error": "mcp_operation_failed", "text": ""}
