"""Deterministic routing for read-only prompts in the GIS POS menu catalog.

The catalog phrases are examples, not a tenant permission grant. The returned
tool still has to be tenant-approved and GIS independently checks the signed
actor's module View permission.
"""

from __future__ import annotations

import re
import calendar
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo


_MUTATING_ACTION = re.compile(
    r"\b(?:approve|create|add|redeem|cancel|void|delete|remove|edit|update|submit|process|receive|refund\s+now)\b|"
    r"\bissue\s+(?:a|an|the|new|gift\s+card|refund)\b|"
    r"\breserve\s+(?:a|an|the|item|product|sku)\b|"
    r"\b(?:book|schedule|reschedule|cancel|confirm)\s+(?:an?\s+)?appointments?\b",
    re.IGNORECASE,
)

_MENU_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("POS", re.compile(
        r"\b(?:pos\s+(?:receipts?|transactions?|tenders?|registers?|settlements?)|"
        r"receipt\s+(?:lines|payment\s+split|tender|customer|cashier|item\s+quantities|discount\s+details|tax\s+details|refunds\s+linked|item\s+price|timestamp|subtotal|tax\s+total|transaction\s+channel)|"
        r"transactions\s+by\s+(?:terminal|channel)|discounted\s+receipts|voided\s+receipts|cancelled\s+receipts|"
        r"cash\s+drawer\s+totals|payment\s+split\s+summary|receipts\s+by\s+(?:cashier|payment\s+type|register|status)|"
        r"receipts\s+with\s+(?:tax|customer)|sales\s+receipt\s+search|^pos$)\b", re.I)),
    ("Custom", re.compile(r"\bcustom\s+(?:orders?|order|delivery|design|production|workshop)\b", re.I)),
    ("Exchange", re.compile(r"\b(?:exchange|exchanges)\b|\brecent\s+exchanges\b", re.I)),
    ("Refund", re.compile(r"\brefunds?\b", re.I)),
    ("Reserve", re.compile(r"\b(?:reservations?|reserve)\b", re.I)),
    ("Receive", re.compile(
        r"\b(?:receipts?\b|receipt\b|receipts?\s+(?:today|this\s+month|from|at|status|items|quantities|date|for|awaiting|totals|summary|count|linked|supplier|delivery|line|short|overages|pending|inspection|lot|batch|by|exception|posted)|"
        r"receipt\s+(?:for\s+supplier|status|items|quantities|date|for\s+sku|awaiting|totals|summary|count|linked\s+po|supplier\s+reference|delivery\s+note|line|short|overages|pending|inspection|lot|batch|by\s+purchase|exception|posted|#?[A-Z0-9][A-Z0-9_-]*)|"
        r"received\s+stock|inventory\s+received|stock\s+receiving)\b", re.I)),
    # Match the module phrase before looking at a user-supplied service value.
    # A service itself may legitimately be named "repair".
    ("Appointment", re.compile(r"\bappointments?\b|\bappointment\s+", re.I)),
    ("Repair", re.compile(r"\brepairs?\b|\brepair\s+order\b", re.I)),
    ("Wishlist", re.compile(r"\bwishlists?\b|\bmost\s+wished\b", re.I)),
    ("Customer", re.compile(
        r"\bcustomer(?:s)?\s+(?:purchase|last\s+purchase|spend|sales|open\s+balance|payment|partial\s+payment|credit\s+note|purchase\s+count|preferred|transaction|first\s+purchase|latest\s+transaction|account|loyalty|returns|quotation|payment\s+status|spending|order|outstanding|repeat|purchase\s+frequency)|"
        r"\bcustomers\s+(?:by\s+spend|with\s+open\s+balance|with\s+recent|with\s+unpaid|by\s+purchase|with\s+credit|repeat)\b", re.I)),
    ("Quotation", re.compile(r"\bquotations?\b", re.I)),
    ("Catalog", re.compile(
        r"\b(?:catalog(?:ue)?|products?\s+(?:matching|by|with(?!\s+(?:stock|low\s+stock|available\s+stock))|for|in)|items?\s+in\s+collection|"
        r"jewelry\s+type\s+catalog|show\s+matching\s+catalog\s+items|product\s+master\s+values)\b|"
        r"\b(?:classic|modern|minimal|alluring)\s+with\s+[\w-]+|\b[\w-]+(?:\s+[\w-]+){0,3}\s+rings\b|"
        r"^(?:\d{1,2}\s*k\s+)?(?:(?:white|yellow|rose)\s+)?(?:gold|silver|platinum|titanium)\s+(?:rings?|necklaces?|earrings?|bracelets?|pendants?)$", re.I)),
    ("Gift Card", re.compile(r"\bgift\s+cards?\b", re.I)),
    ("Zone", re.compile(r"\bzones?\b|\blocation\s+zones?\b", re.I)),
    ("Quickview", re.compile(
        r"\b(?:stock|inventory|quick\s+stock\s+check|stock\s+(?:on\s+hand|at|for|by|status|summary|count|aging\s+for|below|changes|available|reserved|movement)|"
        r"inventory\s+(?:at|by|quantity|discrepancy)|available\s+stock|reserved\s+stock|low\s+stock|out\s+of\s+stock|products\s+with\s+stock)\b", re.I)),
)

# Prefer the leading subject phrase over words inside user-supplied values.
# Without this pass, e.g. a service named "repair" could turn
# "appointments by service repair" into a Repair lookup. An optional read verb
# is removed only for module detection; the original text is still bounded and
# passed to the module-specific argument parser.
_READ_VERB = re.compile(r"^(?:please\s+)?(?:show|list|find|search|get|display|view|open|look\s+up)(?:\s+me)?\s+", re.I)
_LEADING_MODULE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("POS", re.compile(
        r"^(?:pos\b|sales\s+receipt\s+search\b|transactions\s+by\s+(?:terminal|channel)\b|"
        r"discounted\s+receipts\b|voided\s+receipts\b|cancelled\s+receipts\b|cash\s+drawer\s+totals\b|"
        r"payment\s+split\s+summary\b|receipts\s+by\s+(?:cashier|payment\s+type|register|status)\b|"
        r"receipts\s+with\s+(?:tax|customer)\b|receipt\s+(?:lines|payment\s+split|tender|customer|cashier|"
        r"item\s+quantities|discount\s+details|tax\s+details|refunds\s+linked|item\s+price|timestamp|"
        r"subtotal|tax\s+total|transaction\s+channel)\b)", re.I)),
    ("Wishlist", re.compile(r"^(?:wishlists?\b|most\s+wished\s+products\b|customer\b.+\bwishlist\b)", re.I)),
    ("Appointment", re.compile(r"^appointments?\b", re.I)),
    ("Repair", re.compile(r"^repairs?\b", re.I)),
    ("Custom", re.compile(r"^custom\b", re.I)),
    ("Exchange", re.compile(r"^(?:exchanges?\b|recent\s+exchanges\b)", re.I)),
    ("Refund", re.compile(r"^refunds?\b", re.I)),
    ("Reserve", re.compile(r"^(?:reservations?\b|reserve\b)", re.I)),
    ("Receive", re.compile(r"^(?:receipts?\b|received\s+stock\b|inventory\s+received\b|stock\s+receiving\b)", re.I)),
    ("Customer", re.compile(r"^customers?\b", re.I)),
    ("Quotation", re.compile(r"^quotations?\b", re.I)),
    ("Gift Card", re.compile(r"^gift\s+cards?\b", re.I)),
    ("Zone", re.compile(r"^(?:zones?\b|location\s+zones?\b|list\s+(?:store|warehouse)\s+zones?\b|all\s+location\s+zones?\b)", re.I)),
    ("Quickview", re.compile(r"^(?:stock\b|inventory\b|quick\s+stock\s+check\b|products\s+with\s+stock\b)", re.I)),
    ("Catalog", re.compile(
        r"^(?:catalog(?:ue)?\b|products?\b|items?\s+in\s+collection\b|jewelry\s+type\s+catalog\b|"
        r"show\s+matching\s+catalog\s+items\b|product\s+master\s+values\b|"
        r"(?:classic|modern|minimal|alluring)\s+with\s+[\w-]+\b|[\w-]+(?:\s+[\w-]+){0,3}\s+rings\b|"
        r"(?:\d{1,2}\s*k\s+)?(?:(?:white|yellow|rose)\s+)?(?:gold|silver|platinum|titanium)\s+"
        r"(?:rings?|necklaces?|earrings?|bracelets?|pendants?)$)", re.I)),
)

_TOOLS = {
    "POS": "search_pos_transactions",
    "Custom": "search_custom_orders",
    "Exchange": "search_exchange_transactions",
    "Refund": "search_refunds",
    "Reserve": "search_reservations",
    "Receive": "search_receipts",
    "Repair": "search_repair_orders",
    "Wishlist": "search_wishlists",
    "Customer": "search_customer_transactions",
    "Quotation": "search_quotations",
    "Catalog": "search_products",
    "Gift Card": "search_gift_cards",
    "Appointment": "search_appointments",
    "Zone": "search_location_zones",
    "Quickview": "get_inventory_stock",
}

_VIEW_MODULES = {
    "Catalog": "Product",
    # GIS gates the Quickview menu using the Point of sale category's POS.View.
    "Quickview": "Quickview",
    # GIS has no child View key for POS Appointment or Zone; their routes are
    # gated by the outer Point_of_sale module permission. MCP resolves the
    # Appointment/Zone modules to that same effective GIS gate.
}

_PAGE_NUMBER = re.compile(r"\b(?:page|pg)\s*(\d{1,4})\b|หน้า\s*(\d{1,4})", re.I)
_PAGE_SIZE = re.compile(r"\b(?:show|first|top)\s+(\d{1,3})\b", re.I)

_FILTER_KEYS: dict[str, frozenset[str]] = {
    "POS": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Custom": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Exchange": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Refund": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Reserve": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Receive": frozenset({"number", "supplier_name", "location_name", "status", "start_date", "end_date", "date_field"}),
    "Repair": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Wishlist": frozenset({"sku", "location_name", "start_date", "end_date", "date_field"}),
    "Customer": frozenset({"number", "customer_name", "sku", "location_name", "start_date", "end_date", "date_field"}),
    "Quotation": frozenset({"number", "customer_name", "location_name", "start_date", "end_date", "date_field"}),
    "Gift Card": frozenset({"number", "location_name", "start_date", "end_date", "date_field"}),
    "Appointment": frozenset({"number", "customer_name", "location_name", "status", "start_date", "end_date", "date_field"}),
    "Zone": frozenset({"zone_name", "zone_type", "location_name", "start_date", "end_date", "date_field"}),
}

_DATE_FIELDS: dict[str, frozenset[str]] = {
    "POS": frozenset({"created_at", "transaction_date"}),
    "Custom": frozenset({"created_at", "due_date", "delivery_date"}),
    "Exchange": frozenset({"created_at", "transaction_date"}),
    "Refund": frozenset({"created_at", "transaction_date"}),
    "Reserve": frozenset({"created_at", "delivery_date"}),
    "Receive": frozenset({"created_at", "delivery_date"}),
    "Repair": frozenset({"created_at", "delivery_date"}),
    "Wishlist": frozenset({"created_at", "updated_at"}),
    "Customer": frozenset({"created_at", "transaction_date"}),
    "Quotation": frozenset({"created_at", "transaction_date", "due_date"}),
    "Gift Card": frozenset({"created_at", "expiry_date"}),
    "Appointment": frozenset({"created_at", "appointment_date"}),
    "Zone": frozenset({"created_at", "updated_at"}),
}

_MODULE_QUERY_WORDS = frozenset({
    "pos", "receipt", "receipts", "transaction", "transactions", "custom", "order", "orders",
    "exchange", "exchanges", "refund", "refunds", "reservation", "reservations", "reserve",
    "receive", "receives", "received", "stock", "inventory", "repair", "repairs", "wishlist",
    "wishlists", "customer", "customers", "quotation", "quotations", "catalog", "catalogue",
    "gift", "gifts", "card", "cards", "appointment", "appointments", "zone", "zones", "location",
})
_CONNECTOR_WORDS = frozenset({
    "please", "show", "list", "find", "search", "get", "display", "view", "open", "look", "up",
    "me", "all", "by", "for", "at", "from", "of", "with", "in", "on", "and", "to", "the", "a", "an",
})
_RELATIVE_DATE = re.compile(
    r"\b(?:today|yesterday|tomorrow|this\s+week|last\s+week|next\s+week|this\s+month|last\s+month|"
    r"next\s+month|this\s+year|last\s+year|year\s+to\s+date|ytd)\b", re.I,
)
_ISO_DATE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
_YEAR = re.compile(r"\b(20\d{2})\b")
_STATUS = re.compile(r"\b(in\s+transit|transit|received|completed|pending|confirmed|cancelled|canceled|open|closed)\b", re.I)
_IDENTIFIER = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{1,80}$")


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _date_range(query: str) -> tuple[str, str] | None:
    """Resolve explicit ISO dates and common relative ranges in Bangkok time."""
    explicit = _ISO_DATE.search(query)
    if explicit:
        try:
            value = date.fromisoformat(explicit.group(1))
            return value.isoformat(), value.isoformat()
        except ValueError:
            return None

    today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
    lowered = query.casefold()
    if "today" in lowered:
        return today.isoformat(), today.isoformat()
    if "yesterday" in lowered:
        value = today - timedelta(days=1)
        return value.isoformat(), value.isoformat()
    if "tomorrow" in lowered:
        value = today + timedelta(days=1)
        return value.isoformat(), value.isoformat()
    if "this week" in lowered or "last week" in lowered or "next week" in lowered:
        monday = today - timedelta(days=today.weekday())
        if "last week" in lowered:
            monday -= timedelta(days=7)
        elif "next week" in lowered:
            monday += timedelta(days=7)
        return monday.isoformat(), (monday + timedelta(days=6)).isoformat()
    if "this month" in lowered or "last month" in lowered or "next month" in lowered:
        year, month = today.year, today.month
        if "last month" in lowered:
            month -= 1
            if month == 0:
                month, year = 12, year - 1
        elif "next month" in lowered:
            month += 1
            if month == 13:
                month, year = 1, year + 1
        start, end = _month_bounds(year, month)
        return start.isoformat(), end.isoformat()
    if "last year" in lowered:
        year = today.year - 1
        return date(year, 1, 1).isoformat(), date(year, 12, 31).isoformat()
    if "this year" in lowered or "year to date" in lowered or re.search(r"\bytd\b", lowered):
        return date(today.year, 1, 1).isoformat(), today.isoformat()
    year = _YEAR.search(query)
    if year:
        value = int(year.group(1))
        return date(value, 1, 1).isoformat(), date(value, 12, 31).isoformat()
    return None


def _date_field_for(module: str, query: str) -> str | None:
    lowered = query.casefold()
    if module == "Quotation" and re.search(r"\b(?:expiry|expire|expires|expiring|expired)\b", lowered):
        requested = "due_date"
    elif re.search(r"\b(?:expiry|expire|expires|expiring|expired)\b", lowered):
        requested = "expiry_date"
    elif re.search(r"\b(?:due|overdue)\b", lowered):
        requested = "due_date"
    elif re.search(r"\b(?:delivery|promised|pickup)\b", lowered):
        requested = "delivery_date"
    elif re.search(r"\b(?:updated|update)\b", lowered):
        requested = "updated_at"
    elif module == "Appointment" or re.search(r"\b(?:appointment|schedule)\b", lowered):
        requested = "appointment_date"
    elif module in {"POS", "Exchange", "Refund", "Customer"}:
        requested = "transaction_date"
    elif module == "Quotation" and re.search(r"\b(?:date|dated|issued)\b", lowered):
        requested = "transaction_date"
    else:
        requested = "created_at"
    return requested if requested in _DATE_FIELDS.get(module, frozenset()) else None


def _name_value(patterns: tuple[str, ...], query: str) -> str | None:
    for pattern in patterns:
        match = re.search(pattern, query, re.I)
        if match:
            value = match.group(1).strip(" \t.,;:!?'“”\"")
            if value:
                return value[:100]
    return None


def _module_filters(module: str, query: str) -> dict[str, Any]:
    allowed = _FILTER_KEYS.get(module, frozenset())
    filters: dict[str, Any] = {}

    date_range = _date_range(query) if allowed else None
    date_field = _date_field_for(module, query) if date_range else None
    if date_range and date_field and {"start_date", "end_date", "date_field"}.issubset(allowed):
        filters.update(start_date=date_range[0], end_date=date_range[1], date_field=date_field)

    if "customer_name" in allowed:
        customer = _name_value((
            r"\bby\s+customer\s+(.+)$", r"\bfor\s+customer\s+(.+)$",
            r"^customer\s+(.+?)\s+wishlist$",
            r"^customer\s+(?:purchase\s+history|last\s+purchase|spend\s+summary|sales\s+history|open\s+balance|"
            r"payment\s+history|partial\s+payments|credit\s+notes|purchase\s+count|preferred\s+products|"
            r"purchase\s+categories|transaction\s+count|first\s+purchase|latest\s+transaction|account\s+activity|"
            r"purchase\s+summary|loyalty\s+balance|returns\s+history|quotations|payment\s+status|transaction\s+totals|"
            r"order\s+history|account\s+summary|purchase\s+frequency|outstanding\s+amount)\s+(.+)$",
            r"^(?:reservation|appointment|repair|quotation)\s+for\s+(.+)$",
        ), query)
        if customer:
            filters["customer_name"] = customer

    if "supplier_name" in allowed:
        supplier = _name_value((r"\b(?:receipt|receipts)\s+for\s+supplier\s+(.+)$",
                                r"\breceipts?\s+from\s+(.+)$",
                                r"^receipt\s+for\s+(.+)$"), query)
        if supplier:
            filters["supplier_name"] = supplier

    if "location_name" in allowed:
        location = _name_value((r"\bby\s+location\s+(.+)$", r"\b(?:at|in)\s+location\s+(.+)$",
                                r"\b(?:zones?|location\s+zones?)\s+at\s+(.+)$",
                                r"\bat\s+([A-Z][A-Za-z0-9 .'-]{1,80})$"), query)
        if location:
            filters["location_name"] = location

    if "zone_type" in allowed:
        zone_type = _name_value((r"\bzones?\s+by\s+type\s+(.+)$", r"\bzone\s+type\s+details\s+(.+)$"), query)
        if zone_type:
            filters["zone_type"] = zone_type
    if "zone_name" in allowed:
        zone_name = _name_value((
            r"^zone\s+(?:details|capacity|stock|inventory|occupancy|summary|type\s+details|active\s+status|barcode|last\s+updated)\s+(.+)$",
            r"^zone\s+(.+)$",
        ), query)
        if zone_name and not re.search(r"\b(?:count|by\s+type|by\s+location|without|with|created|updated)\b", query, re.I):
            filters["zone_name"] = zone_name

    if "sku" in allowed:
        sku = _name_value((r"\b(?:by\s+product|by\s+sku|sku|wishlist\s+item|item|products?)\s+([A-Za-z0-9][A-Za-z0-9_-]{1,80})$",
                           r"\b(?:for|linked\s+to)\s+([A-Z]{2,}[A-Z0-9_-]*\d[A-Z0-9_-]*)$"), query)
        if sku:
            filters["sku"] = sku

    if "number" in allowed:
        # Identifiers are only accepted when the prompt has a record/reference
        # cue and the tail looks identifier-like. A date/year or a person's
        # free-text name is not promoted into a record number.
        cue = re.search(
            r"\b(?:number|no\.?|reference|ref\.?|ledger|items?|details?|summary|balance|deposit|measurements?|"
            r"payment\s+history|linked\s+(?:PO|sale|order|receipt)|(?:pos\s+)?(?:receipt|transaction|order|exchange|"
            r"refund|reservation|repair|quotation|gift\s+card|appointment))\b[^\n]*$", query, re.I,
        )
        tail = re.search(r"([A-Za-z0-9][A-Za-z0-9_-]{1,80})\s*$", query)
        if (cue and tail and _IDENTIFIER.fullmatch(tail.group(1))
                and re.search(r"\d|[-_]", tail.group(1))
                and not _ISO_DATE.fullmatch(tail.group(1))
                and not re.fullmatch(r"20\d{2}", tail.group(1))):
            value = tail.group(1)
            if not any(filters.get(key) == value for key in ("sku", "customer_name", "supplier_name", "location_name")):
                filters["number"] = value

    if "status" in allowed:
        status = _STATUS.search(query)
        if status:
            value = re.sub(r"\s+", " ", status.group(1).casefold())
            if module == "Receive":
                value = {"in transit": "transit", "completed": "received", "canceled": "cancelled"}.get(value, value)
            elif module == "Appointment":
                value = {"canceled": "cancelled"}.get(value, value)
            filters["status"] = value

    return filters


def _quickview_query(query: str) -> str:
    """Reduce stock prompts to their item/location value without losing stock intent."""
    if re.search(
        r"\b(?:reserved|reservation|low[-\s]+stock|out[-\s]+of[-\s]+stock|zero\s+stock|no\s+stock|"
        r"stock[-\s]+aging|aging|aged|summary|count|how\s+many|category|collection|group(?:ed)?\s+by|"
        r"discrepancy|compare|average|total(?:s)?)\b",
        query,
        re.I,
    ):
        # Preserve unsupported intent so GIS can return an explicit capability
        # response instead of accidentally running a broad available-stock read.
        return query[:500]
    value = _READ_VERB.sub("", query, count=1).strip()
    value = _PAGE_NUMBER.sub("", value).strip()
    patterns = (
        r"^(?:stock|inventory)\s+(?:for|of)\s+(.+)$",
        r"^(?:stock|inventory)\s+(?:at|in)\s+(.+)$",
        r"^products?\s+with\s+stock\s+(.+)$",
        r"^(?:available|reserved)\s+stock\s+(.+)$",
        r"^(?:stock\s+on\s+hand|current\s+stock|inventory\s+quantity|stock\s+status|available\s+stock)\s+(.+)$",
    )
    for pattern in patterns:
        match = re.match(pattern, value, re.I)
        if match:
            return match.group(1).strip()[:500]
    return value[:500]


def _residual_query(module: str, query: str, filters: dict[str, Any]) -> str:
    """Keep search words that matter, removing module boilerplate and extracted values."""
    value = _READ_VERB.sub("", _PAGE_NUMBER.sub("", query), count=1)
    if {"start_date", "end_date"}.issubset(filters):
        value = _ISO_DATE.sub(" ", value)
        value = _RELATIVE_DATE.sub(" ", value)
        value = re.sub(r"\b20\d{2}\b", " ", value)
        value = re.sub(r"\b(?:date|dated|on|during|in)\b", " ", value, flags=re.I)
        date_field = filters.get("date_field")
        date_cues = {
            "due_date": r"\b(?:due|overdue|expiry|expire|expires|expiring|expired)(?:\s+date)?\b",
            "delivery_date": r"\b(?:delivery|promised|pickup)(?:\s+date)?\b",
            "expiry_date": r"\b(?:expiry|expire|expires|expiring|expired)(?:\s+date)?\b",
            "appointment_date": r"\b(?:appointment|schedule)(?:\s+date)?\b",
            "transaction_date": r"\btransaction(?:\s+date)?\b",
            "updated_at": r"\bupdated(?:\s+date)?\b",
        }
        if date_field in date_cues:
            value = re.sub(date_cues[date_field], " ", value, flags=re.I)
    filter_cues: list[str] = []
    if "number" in filters:
        filter_cues.extend((
            r"\b(?:number|no\.?|reference|ref\.?|summary|balance|deposit|measurements?|details?)\b",
        ))
    if "customer_name" in filters:
        filter_cues.append(r"\bcustomer\b")
    if "supplier_name" in filters:
        filter_cues.extend((r"\bsupplier\b", r"\breceipts?\b", r"\bfrom\b"))
    if "location_name" in filters:
        filter_cues.extend((r"\blocation\b", r"\bat\b", r"\bin\b"))
    if "zone_type" in filters:
        filter_cues.extend((r"\btype\b", r"\bzone\b", r"\bzones\b"))
    if "zone_name" in filters:
        filter_cues.extend((r"\bzone\b", r"\bzones\b"))
    if "sku" in filters:
        filter_cues.extend((r"\bsku\b", r"\bproduct\b", r"\bproducts\b"))
    if "status" in filters:
        filter_cues.append(r"\bstatus\b")
    for cue in filter_cues:
        value = re.sub(cue, " ", value, flags=re.I)
    for key, item in filters.items():
        if key in {"start_date", "end_date", "date_field"} or not isinstance(item, str):
            continue
        value = re.sub(re.escape(item), " ", value, count=1, flags=re.I)
    if "status" in filters:
        value = re.sub(r"\bstatus\b", " ", value, flags=re.I)
    tokens = re.findall(r"[A-Za-z0-9][A-Za-z0-9_'./-]*|[^\w\s]", value)
    kept = [token for token in tokens if token.casefold() not in _MODULE_QUERY_WORDS
            and token.casefold() not in _CONNECTOR_WORDS]
    return " ".join(kept).strip()[:500]


def _page_arguments(query: str) -> tuple[int, int]:
    """Keep result pages bounded while letting users ask for a later page."""
    page_match = _PAGE_NUMBER.search(query)
    page_text = next((group for group in page_match.groups() if group), None) if page_match else None
    page = min(max(int(page_text), 1), 1000) if page_text else 1
    size_match = _PAGE_SIZE.search(query)
    limit = min(max(int(size_match.group(1)), 1), 100) if size_match else 20
    return limit, (page - 1) * limit


def match_pos_menu_prompt(message: str) -> dict[str, Any] | None:
    """Identify a read-only menu prompt and produce a bounded tool request.

    Module names are checked in priority order to disambiguate e.g. POS receipt
    searches from inventory receiving. Mutating requests never become reads.
    """
    query = " ".join(str(message or "").split()).strip()
    if not query or len(query) > 500 or _MUTATING_ACTION.search(query):
        return None
    limit, offset = _page_arguments(query)
    subject = _READ_VERB.sub("", query, count=1).strip()
    module_hint = next((name for name, pattern in _LEADING_MODULE_PATTERNS if pattern.search(subject)), None)
    candidates = [(module_hint, None)] if module_hint else list(_MENU_PATTERNS)
    for module, pattern in candidates:
        if module is None or (pattern is not None and not pattern.search(query)):
            continue
        # “Stock by zone” is a stock lookup. “Zone stock” is a zone-detail lookup.
        if module == "Zone" and re.search(r"\bstock\s+by\s+zone\b", query, re.I):
            continue
        filters = _module_filters(module, query)
        if module == "Quickview":
            parsed_query = _quickview_query(query)
        else:
            parsed_query = _residual_query(module, query, filters)
        arguments: dict[str, Any] = {
            "query": parsed_query,
            "limit": limit,
            "offset": offset,
        }
        if filters and module in _FILTER_KEYS:
            arguments["filters"] = filters
        return {
            "module": module,
            "view_module": _VIEW_MODULES.get(module, module),
            "tool": _TOOLS[module],
            "arguments": arguments,
        }
    return None
