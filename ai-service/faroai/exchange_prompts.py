"""Deterministic, read-only Exchange prompt recognition for GIS lookups."""

from __future__ import annotations

import re
from datetime import date

from .periods import parse_period


_WRITE_INTENT = re.compile(
    r"\b(?:create|add|approve|cancel|delete|edit|update|process|submit|refund)\b|"
    r"สร้าง|เพิ่ม|อนุมัติ|ยกเลิก|ลบ|แก้ไข|ทำรายการ",
    re.IGNORECASE,
)
_EXCHANGE = re.compile(r"\bexchanges?\b|แลกเปลี่ยน", re.IGNORECASE)
_EXCHANGE_LIST_ALIASES = frozenset({
    "exchange", "exchanges", "exchange transactions", "exchanges transactions",
    "recent exchange", "recent exchanges", "exchange list",
    "exchange items", "exchange item", "exchange line items", "exchange line item",
    "exchange item list", "exchange items list", "exchange transaction items",
    "exchange transactions items",
})
_EXCHANGE_LIST_REQUEST = re.compile(
    r"^(?:show|list|find|search|get)(?:\s+me)?\s+(?:the\s+)?"
    r"(?:exchange|exchanges|exchange transactions|recent exchanges|exchange items?|"
    r"exchange line items?|exchange items? list|exchange transaction items?)$",
    re.IGNORECASE,
)


def _period(message: str, today: date) -> tuple[str, str] | None:
    """Return one shared, inclusive historical period range."""
    parsed = parse_period(message, today=today)
    return parsed.as_iso() if parsed else None


def parse_exchange_prompt(message: str, *, today: date | None = None) -> dict[str, object] | None:
    """Classify Exchange reads, without interpreting a write as a read.

    `supported` means the existing GIS MCP query can express the requested
    constraint. Unsupported forms are still recognized so they receive a
    clear capability response instead of unrelated prompt suggestions.
    """
    text = " ".join(message.strip().split())
    if not text or not _EXCHANGE.search(text) or _WRITE_INTENT.search(text):
        return None
    if today is None:
        from datetime import datetime
        from zoneinfo import ZoneInfo

        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
    folded = text.casefold().strip(" .?!")
    filters: dict[str, object] = {"page": 1, "limit": 100}
    page_match = re.search(r"\bpage\s+(\d+)\b", folded)
    if page_match:
        page = int(page_match.group(1))
        if page < 1 or page > 10000:
            return {"supported": False, "reason": "invalid_page", "filters": filters}
        filters["page"] = page
    query_text = re.sub(r"\b(?:on\s+)?page\s+\d+\b|หน้า\s*\d+", "", folded).strip()
    period = _period(text, today)
    if period:
        filters["start_date"], filters["end_date"] = period

    # The GIS report endpoint supports a literal transaction-number substring.
    number_patterns = (
        r"\bexchange\s+(?:items|summary)\s+([a-z0-9][a-z0-9/-]{1,39})\b",
        r"\bexchange\s+(?:number\s+|no\.?\s*)?([a-z0-9][a-z0-9/-]{1,39})\b",
    )
    search = None
    list_alias = query_text in _EXCHANGE_LIST_ALIASES or bool(_EXCHANGE_LIST_REQUEST.fullmatch(query_text))
    reserved = {
        "transactions", "transaction", "today", "yesterday", "this", "current", "last", "previous", "number", "no",
        "by", "date", "status", "items", "summary", "reasons", "totals", "count", "products",
        "customer", "cashier", "location", "pending", "completed", "history", "ledger", "register",
    }
    if not list_alias:
        for pattern in number_patterns:
            found = re.search(pattern, query_text)
            if found and found.group(1) not in reserved:
                search = found.group(1)
                break
    if search:
        filters["search"] = search

    if any(term in query_text for term in ("by customer", "by cashier", "by location", "by receipt", "products ", "items by sku", "customer history")):
        return {"supported": False, "reason": "field_filter", "filters": filters}
    if re.search(r"\b(?:pending|completed|status|reason|reasons|policy reason|payment adjustment|tax details|processing time|register summary|linked sale|original item|replacement item|price difference|product quantity|totals?|ledger)\b", query_text):
        return {"supported": False, "reason": "derived_or_unavailable_field", "filters": filters}

    # Do not guess an arbitrary transaction number from a bare keyword.
    if re.search(r"\bcount\b", query_text):
        if period:
            return {"supported": True, "kind": "count", "filters": filters}
        return {"supported": False, "reason": "count_requires_period", "filters": filters}
    if search or period or list_alias or query_text in {
        "exchange transactions today", "exchange transactions this month", "exchange transactions yesterday",
    }:
        return {"supported": True, "kind": "list", "filters": filters}
    return {"supported": False, "reason": "unrecognized_exchange_read", "filters": filters}
