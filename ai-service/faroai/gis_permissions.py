"""Deterministic module classification and GIS MCP View preflight helpers."""

from __future__ import annotations

import re
from typing import Any

from .sales_reports import detect_sales_report_type
from .short_prompts import (
    expand_short_birthday_prompt,
    expand_short_po_prompt,
    is_po_outstanding_request,
    parse_short_product_price,
)
from .exchange_prompts import parse_exchange_prompt
from .pos_menu_prompts import match_pos_menu_prompt


GIS_VIEW_MODULES = frozenset({
    "Inventory", "Product", "Customer", "Analytical_reports", "Exchange", "Custom", "POS",
    "Refund", "Reserve", "Receive", "Repair", "Wishlist", "Quotation", "Gift Card", "Quickview",
    "Appointment", "Zone",
})
GIS_VIEW_MODULE_BY_PROMPT_ROUTE = {
    "po_read": "Inventory",
    "po_outstanding": "Inventory",
    "unsupported_po_outstanding": "Inventory",
    "product_price": "Product",
    "birthday_read": "Customer",
    "sales_report": "Analytical_reports",
    "exchange_read": "Exchange",
}

_PRODUCT_TERMS = re.compile(
    r"\b(?:ring|rings|necklace|necklaces|earrings?|pendants?|bracelets?|jewelry|jewellery|"
    r"diamond|gold|silver|sku|product|price)\b|แหวน|สร้อย|ต่างหู|จี้|กำไล|เครื่องประดับ|ราคา",
    re.IGNORECASE,
)
_BIRTHDAY_TERMS = re.compile(
    r"\b(?:birthday|birthdays|born|date of birth|birth date|birth year|how old|age)\b|"
    r"วันเกิด|เกิดเดือน|เกิดวันที่|เกิดปี|อายุ",
    re.IGNORECASE,
)
_PO_TERMS = re.compile(
    r"\b(?:purchase\s+orders?|pos?|supplier|awaiting approval|pending approval|unapproved|"
    r"approved|inventory receipt|receive inventory)\b|ใบสั่งซื้อ|รออนุมัติ|รับสินค้า",
    re.IGNORECASE,
)


def gis_view_module_for_prompt(message: str) -> str | None:
    """Classify only explicit GIS-facing prompts; ambiguous/general chat returns None.

    The mapping selects the permission group to ask GIS about. It never grants access;
    GIS MCP verifies the signed actor and current GIS role on its own database.
    """
    text = " ".join(message.split())
    if not text:
        return None
    # A product-price query can contain report-like words ("item") and must
    # stay in Product before broader sales-report detection.
    if parse_short_product_price(text):
        return "Product"
    # Explicit sales report phrases must outrank POS/Quickview words inside
    # report names (for example, "sales by stock aging").
    if detect_sales_report_type(text):
        return "Analytical_reports"
    menu_prompt = match_pos_menu_prompt(text)
    if menu_prompt:
        return str(menu_prompt["view_module"])
    if parse_exchange_prompt(text) is not None:
        return "Exchange"
    if re.search(r"\bSelected shopping preferences:", text, re.IGNORECASE):
        return "Product"
    # An explicit PO module token wins over overlapping words (for example,
    # ``born po`` where Born is a supplier name, not a birthday request).
    if expand_short_po_prompt(text) or is_po_outstanding_request(text) or _PO_TERMS.search(text):
        return "Inventory"
    if expand_short_birthday_prompt(text) or _BIRTHDAY_TERMS.search(text):
        return "Customer"
    if _PRODUCT_TERMS.search(text):
        return "Product"
    return None


def authorize_gis_module_view(tenant_id: str, connection: dict[str, Any], module: str) -> bool | None:
    """Preflight GIS module access when a GIS user assertion is available.

    A missing GIS actor is never itself authorization. The standalone product
    search path may skip this preflight only after it has selected the exact
    read-only ``search_products`` tool; GIS then checks the tenant service
    context and FaroAI enforces the tenant's approved-tool list. This helper
    remains strict so write routes and the explicit authorization endpoint do
    not inherit that narrow exception.
    """
    from .routing import call_approved_mcp_tool

    if module not in GIS_VIEW_MODULES or connection.get("integration_key", "gis") != "gis":
        return False
    if not connection.get("actor_context"):
        # Missing identity cannot prove either access or denial. Keep this
        # distinct from a valid GIS actor whose current role lacks View.
        return None
    preflight_tool = "authorize_gis_module_view"
    connection_with_preflight = dict(connection)
    # This non-data control operation is server-only and is never offered to Jev.
    # It does not grant tenant access to any data operation.
    approved = connection.get("allowed_tools")
    connection_with_preflight["allowed_tools"] = list(dict.fromkeys(
        [*(approved if isinstance(approved, list) else []), preflight_tool]
    ))
    result = call_approved_mcp_tool(
        tenant_id, connection_with_preflight, preflight_tool, {"module": module}, {preflight_tool},
    )
    if not result.get("success"):
        return None
    payload = result.get("result") if result.get("success") else None
    if isinstance(payload, dict) and payload.get("error") == "gis_module_authorization_unavailable":
        return None
    if isinstance(payload, dict) and payload.get("error") == "gis_module_view_required":
        return False
    return isinstance(payload, dict) and payload.get("authorized") is True and payload.get("module") == module
