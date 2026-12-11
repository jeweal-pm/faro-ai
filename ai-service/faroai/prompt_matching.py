"""Suggest safe, supported read prompts for unknown or empty searches.

Suggestions are deterministic and informational. Selecting one starts a fresh
chat request, which still passes through the normal tenant, scope and GIS view
permission checks.
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Any

from .jewelry_terms import GEMS, JEWELRY_FORMS, MATERIALS


_PROMPTS: tuple[dict[str, Any], ...] = (
    {"text": "PO outstanding", "aliases": ("outstanding", "po outstanding", "po out stand", "outstanding po", "unreceived po", "open po"), "module": "po", "tools": ("search_outstanding_purchase_orders",)},
    {"text": "PO", "aliases": ("po", "po list", "purchase orders", "show purchase orders"), "module": "po", "tools": ("search_purchase_orders",)},
    {"text": "Pending PO", "aliases": ("pending po", "po pending", "awaiting po", "unapproved po"), "module": "po", "tools": ("search_purchase_orders",)},
    {"text": "Approved PO", "aliases": ("approved po", "po approved"), "module": "po", "tools": ("search_purchase_orders",)},
    {"text": "Find rings", "aliases": ("find rings", "search rings", "ring", "rings", "price", "product price", "jewelry", "jewellery", "product"), "module": "products", "tools": ("search_products",)},
    {"text": "Find necklaces", "aliases": ("find necklaces", "search necklaces", "necklace"), "module": "products", "tools": ("search_products",)},
    {"text": "Find earrings", "aliases": ("find earrings", "search earrings", "earrings"), "module": "products", "tools": ("search_products",)},
    {"text": "Find bracelets", "aliases": ("find bracelets", "search bracelets", "bracelet"), "module": "products", "tools": ("search_products",)},
    {"text": "Find pendants", "aliases": ("find pendants", "search pendants", "pendant"), "module": "products", "tools": ("search_products",)},
    {"text": "Customer birthdays in June", "aliases": ("birthday", "birthdays", "customer", "customers", "customer birthdays", "birthdays in june", "birthday june", "customers born in june"), "module": "customers", "tools": ("search_customers",)},
    {"text": "Sales by SKU", "aliases": ("sales", "report", "sales report", "sales by sku", "sku sales", "sales sku"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Metal", "aliases": ("sales by metal", "metal sales", "sales metal"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Stone", "aliases": ("sales by stone", "stone sales", "sales gemstone"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Collection", "aliases": ("sales by collection", "collection sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Style", "aliases": ("sales by style", "style sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Size", "aliases": ("sales by size", "size sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Salesperson", "aliases": ("sales by salesperson", "sales by sales person", "salesperson sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Item", "aliases": ("sales by item", "item sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Sales by Metal and Stone", "aliases": ("sales by metal and stone", "metal and stone sales"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
    {"text": "Stock aging report", "aliases": ("stock aging", "inventory aging", "stock aging report"), "module": "sales", "tools": ("get_sales_report",), "scope": "gis:sales_reports:read"},
)

_MODULE_ANCHOR_TOKENS = frozenset({
    "po", "pos", "purchase", "order", "orders", "supplier", "suppliers",
    "customer", "customers", "birthday", "birthdays", "sales", "sale",
    "exchange", "exchanges", "inventory", "stock", "report", "reports",
    "outstanding", "pending", "approved", "completed", "cancelled", "canceled",
})
_NON_SEARCH_TOKENS = frozenset({
    "what", "how", "why", "when", "where", "who", "which", "whose",
    "can", "could", "would", "should", "do", "does", "did", "is", "are",
    "was", "were", "will", "tell", "explain", "define", "meaning", "help",
    "hello", "hi", "hey", "thanks", "thank", "create", "add", "approve",
    "cancel", "delete", "remove", "edit", "update", "process", "submit",
    "refund", "receive",
})


def _normalize(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+|[ก-๙]+", text.casefold()))


def _edit_similarity(left: str, right: str) -> float:
    if left == right:
        return 1.0
    if len(left) == len(right) and len(left) >= 2:
        differences = [index for index, (a, b) in enumerate(zip(left, right)) if a != b]
        if len(differences) == 2:
            first, second = differences
            if second == first + 1 and left[first] == right[second] and left[second] == right[first]:
                return 0.82  # Common adjacent-key transposition, e.g. op → po.
    return SequenceMatcher(None, left, right).ratio()


def _score(query: str, aliases: tuple[str, ...]) -> float:
    q = _normalize(query)
    if not q:
        return 0.0
    query_tokens = q.split()
    best = 0.0
    for alias in aliases:
        normalized_alias = _normalize(alias)
        alias_tokens = normalized_alias.split()
        phrase_score = SequenceMatcher(None, q, normalized_alias).ratio()
        coverage = sum(max((_edit_similarity(token, candidate) for candidate in alias_tokens), default=0.0)
                       for token in query_tokens) / len(query_tokens)
        # Give short typos such as "op" a path to the PO choices while requiring
        # meaningful overlap for ordinary phrases.
        best = max(best, phrase_score, coverage * 0.78)
    return best


def _capability_catalog() -> list[dict[str, Any]]:
    """Return implemented prompt families, independent of tenant grants.

    This is a discovery catalog, not an authorization decision. The selected
    prompt is sent through the normal route, where GIS tool approval, tenant
    scope, actor view permission, and credentials are checked again.
    """
    return list(_PROMPTS)


def is_compact_catalog_probe(message: str) -> bool:
    """Try a compact, unanchored catalog phrase against GIS before suggesting modules.

    Exact/near-exact module shortcuts and natural-language or mutation requests
    keep their own route. Trying short phrases here lets generated visual-tag
    terms (such as ``ear cuff baguette``) reach GIS/Qdrant without maintaining
    a word-by-word product vocabulary.
    """
    query = _normalize(message)
    tokens = query.split()
    if not tokens or len(tokens) > 5:
        return False
    if any(token in _MODULE_ANCHOR_TOKENS for token in tokens):
        return False
    if any(token in _NON_SEARCH_TOKENS for token in tokens):
        return False
    if any(not re.fullmatch(r"[a-z0-9]+|[ก-๙]+", token) for token in tokens):
        return False
    # Keep short module typos such as "op" eligible for the supported-prompt
    # suggestions instead of sending them down the product-catalog fast path.
    return max((_score(query, item["aliases"]) for item in _PROMPTS
                if item["module"] != "products"), default=0.0) < 0.62


def suggest_entity_role_prompts(
    message: str,
    sources: list[dict[str, Any]],
    scopes: list[str] | None = None,
    limit: int = 3,
) -> list[str]:
    """Offer explicit role choices after a bare catalog term has no match.

    A product search is always attempted first by the caller. This helper does
    not inspect other module data; it only offers existing read prompts whose
    GIS tools are present. Customer and supplier data are fetched only after a
    user selects a role prompt and the normal authorization path runs again.
    """
    query = _normalize(message)
    if not re.fullmatch(r"[a-z0-9][a-z0-9'-]{1,79}|[ก-๙]{2,50}", query):
        return []

    # A plain product type or material is already a clear catalog request.
    # Gemstone names are intentionally not excluded: several also commonly
    # serve as names for people, businesses, or product models (for example,
    # Ruby or Pearl).
    token = query.casefold()
    if token in {term.casefold() for term in (*JEWELRY_FORMS, *MATERIALS)}:
        return []
    if token in {
        "product", "products", "item", "items", "jewelry", "jewellery",
        "gem", "gems", "gemstone", "gemstones", "stone", "stones",
        "metal", "color", "colour", "style", "size", "price",
        "po", "purchase", "purchases", "supplier", "suppliers",
        "customer", "customers", "birthday", "birthdays", "sales",
        "exchange", "exchanges", "outstanding", "pending", "approved",
    }:
        return []

    granted_scopes = set(scopes or [])
    gis_tools: set[str] = set()
    for source in sources:
        if source.get("integration_key", "gis") != "gis":
            continue
        tools = source.get("allowed_tools") or []
        if isinstance(tools, list):
            gis_tools.update(str(tool) for tool in tools)

    # Keep the prompt grammar aligned with the deterministic routes already
    # implemented; these choices do not assert that a matching record exists.
    entity = message.strip().strip(" .?!")[:80]
    choices: list[str] = []
    if (
        {"search_suppliers", "search_purchase_orders"}.issubset(gis_tools)
        and bool({"gis:procurement:read", "gis:procurement:write"} & granted_scopes)
    ):
        choices.append(f"{entity} PO")
    if "search_customers" in gis_tools and "gis:customers:read" in granted_scopes:
        choices.append(f"{entity} birthday")
    return choices[: max(0, min(limit, 3))]


def suggest_empty_product_searches(message: str, limit: int = 4) -> list[str]:
    """Suggest nearby catalog searches only after a verified product search is empty.

    A one-word material or gemstone is first searched literally in GIS. If there
    are no matches, offer useful product-type combinations. A likely typo of a
    known jewelry type points to its corrected search. This function does not
    claim that any suggested item exists.
    """
    from .routing import normalize_compact_product_query

    raw = " ".join(message.strip().split())
    if not raw or len(raw) > 120 or any(ord(character) < 32 for character in raw):
        return []

    normalized = normalize_compact_product_query(raw)
    folded = _normalize(normalized)
    if normalized.casefold() != raw.casefold():
        category = {
            "ring": "rings", "rings": "rings", "necklace": "necklaces", "necklaces": "necklaces",
            "earring": "earrings", "earrings": "earrings", "pendant": "pendants",
            "bracelet": "bracelets", "bangle": "bangles", "diamond": "diamond jewelry",
            "gold": "gold jewelry", "silver": "silver jewelry",
        }.get(folded, normalized)
        return [f"Find {category}"][: max(0, min(limit, 4))]

    # Preserve user wording, but only form these suggestions for a short,
    # unambiguous jewelry material or gemstone. Product hits were checked first.
    term = raw.casefold().strip(" .?!")
    known_terms = {item.casefold() for item in (*GEMS, *MATERIALS)}
    if term in known_terms:
        return [f"Find {term} {form}" for form in ("rings", "necklaces", "earrings", "pendants")][
            : max(0, min(limit, 4))
        ]

    # For a recognized category with no records, broaden to adjacent catalog
    # types rather than suggesting unrelated customer or supplier lookups.
    category_aliases = {
        "ring": "rings", "rings": "rings", "necklace": "necklaces", "necklaces": "necklaces",
        "earring": "earrings", "earrings": "earrings", "pendant": "pendants", "pendants": "pendants",
        "bracelet": "bracelets", "bracelets": "bracelets", "bangle": "bangles", "bangles": "bangles",
    }
    if folded in category_aliases:
        current = category_aliases[folded]
        return [f"Find {form}" for form in ("rings", "necklaces", "earrings", "bracelets", "pendants")
                if form != current][: max(0, min(limit, 4))]
    return []


def suggest_product_empty_result_prompts(
    message: str,
    sources: list[dict[str, Any]],
    scopes: list[str],
    limit: int = 4,
) -> list[str]:
    """Combine catalog refinements and plausible entity roles after a verified zero.

    A known catalog term is always searched first. Only a successful empty GIS
    result reaches this function. For dual-use gemstone/person names such as
    ``ruby``, reserve room for the tenant-scoped PO/customer alternatives so
    catalog suggestions do not crowd out the ambiguity choices. Obvious typo
    corrections stay focused on the corrected catalog search.
    """
    product_choices = suggest_empty_product_searches(message, limit=4)
    if not product_choices:
        return suggest_entity_role_prompts(message, sources, scopes, limit=limit)

    from .routing import normalize_compact_product_query

    raw = " ".join(message.strip().split())
    normalized = normalize_compact_product_query(raw)
    if normalized.casefold() != raw.casefold():
        return product_choices[: max(0, min(limit, 4))]

    entity_choices = suggest_entity_role_prompts(message, sources, scopes, limit=2)
    if not entity_choices:
        return product_choices[: max(0, min(limit, 4))]
    return [*product_choices[:2], *entity_choices[:2]][: max(0, min(limit, 4))]


def suggest_prompts(
    message: str,
    sources: list[dict[str, Any]],
    scopes: list[str],
    *,
    empty_module: str | None = None,
    limit: int = 4,
) -> list[str]:
    """Return up to four English prompt choices backed by this tenant's tools."""
    # Suggestions describe FaroAI capabilities, not which capabilities this
    # tenant is authorized to execute. Authorization remains in the execution
    # path; filtering the catalog here made it empty for users who most needed
    # help discovering a module (for example, "outstanding" without the PO
    # tool ticked yet).
    enabled = _capability_catalog()
    if empty_module:
        pool = [item for item in enabled if item["module"] == empty_module]
        # Do not suggest the same query that just returned no records.
        query_words = set(_normalize(message).split())
        pool = [item for item in pool
                if _score(message, item["aliases"]) < 0.72
                and not set(_normalize(item["text"]).split()).issubset(query_words)]
        if empty_module == "products":
            # Broaden an empty product search across common catalog types.
            current_type = next((kind for kind in ("rings?", "necklaces?", "earrings?", "bracelets?", "pendants?")
                                 if re.search(rf"\b{kind}\b", message, re.I)), None)
            if current_type:
                pool = [item for item in pool if not re.search(rf"\b{current_type}\b", item["text"], re.I)]
            return [item["text"] for item in pool[:limit]]
        return [item["text"] for item in pool[:limit]]

    query = _normalize(message)
    if len(query) < 2:
        return []
    ranked = sorted(
        ((_score(query, item["aliases"]), item["text"]) for item in enabled),
        key=lambda pair: -pair[0],
    )
    # Opaque one/two-token inputs use a lower threshold for typo correction;
    # longer unmatched prose must not be forced into an unrelated module.
    threshold = 0.62 if len(query.split()) == 1 else 0.48 if len(query.split()) == 2 else 0.52
    matches: list[str] = []
    for score, text in ranked:
        if score < threshold or text in matches:
            continue
        matches.append(text)
        if len(matches) == limit:
            break
    if matches:
        return matches
    # An opaque short typo still gets a concise capability menu instead of
    # silently falling through to product search. These are implemented
    # read-only examples; choosing one still invokes its ordinary auth checks.
    return ["PO outstanding", "Find rings", "Customer birthdays in June", "Sales by SKU"][:limit]
