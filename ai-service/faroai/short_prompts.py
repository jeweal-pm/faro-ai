"""Deterministic, read-only short prompt recognition.

This is a small intent adapter in front of the existing GIS/MCP workflows. It
does not grant tools, resolve tenant identity, or authorize writes.
"""

from __future__ import annotations

import re

from .periods import parse_period, remove_period_phrases, requires_period_clarification


_WRITE_INTENT = re.compile(
    r"\b(?:approve|create|add|delete|remove|cancel|receive|activate|update|edit|submit|save)\b|"
    r"อนุมัติ|สร้าง|เพิ่ม|ลบ|ยกเลิก|รับสินค้า|เปิดใช้งาน|แก้ไข",
    re.IGNORECASE,
)


def is_bare_po_module_prompt(message: str) -> bool:
    """Recognize only an exact PO module name as a default read-only list request."""
    text = " ".join(message.strip().split()).casefold().strip(" .?!")
    return text in {"po", "pos", "purchase order", "purchase orders"}


def is_bare_approve_po_request(message: str) -> bool:
    """The exact ``approve po`` shortcut means list approved POs, without writes."""
    text = " ".join(message.strip().casefold().split()).strip(" .?!")
    return text in {
        "approve po", "approve pos", "approve purchase order", "approve purchase orders",
        "please approve po", "please approve pos",
        "please approve purchase order", "please approve purchase orders",
        "อนุมัติ po", "อนุมัติ pos", "อนุมัติ purchase order", "อนุมัติ purchase orders",
        "po ที่อนุมัติแล้ว", "รายการ po ที่อนุมัติแล้ว",
    }


def parse_compact_po_list_status(message: str) -> tuple[bool, int | None]:
    """Recognize the common standalone PO list/status prompts deterministically.

    ``True, None`` means an unfiltered PO list. A numeric status uses GIS's
    established status codes. ``False, None`` means this is not one of these
    standalone module requests and should continue through the regular parser.
    """
    text = " ".join(message.strip().casefold().split()).strip(" .?!")
    text = re.sub(r"[-_]+", " ", text)
    aliases = {
        "pending": 2, "pending approval": 2, "awaiting": 2,
        "awaiting approval": 2, "unapproved": 2,
        "approve": 3, "approved": 3, "completed": 1, "complete": 1,
        "cancelled": 0, "canceled": 0,
    }
    all_po_forms = {
        "po", "pos", "purchase order", "purchase orders",
        "po list", "pos list", "purchase order list", "purchase orders list",
        "list po", "list pos", "list purchase order", "list purchase orders",
        "show po", "show pos", "show purchase order", "show purchase orders",
        "recent po", "recent pos", "latest po", "latest pos",
    }
    if text in all_po_forms:
        return True, None
    for alias, status in aliases.items():
        forms = {
            f"{alias} po", f"{alias} pos", f"{alias} purchase order", f"{alias} purchase orders",
            f"po {alias}", f"pos {alias}", f"purchase order {alias}", f"purchase orders {alias}",
        }
        if text in forms:
            return True, status
    return False, None


def expand_short_po_prompt(message: str) -> str | None:
    """Expand compact, read-only PO prompts to the existing procurement grammar."""
    text = " ".join(message.strip().split())
    if is_bare_approve_po_request(text):
        return "Show approved purchase orders"
    if not text or _WRITE_INTENT.search(text):
        return None
    folded = text.casefold().strip(" .?!")

    # Outstanding POs use a dedicated GIS route and are handled before this
    # generic PO prompt expander. Never reinterpret them as approval statuses.
    if re.search(r"\b(?:out\s+stand(?:ing)?|outstanding)\b", folded):
        return None

    # Parse only a compact phrase with an explicit PO token. A leading name is
    # kept as an untrusted search query; GIS still resolves it within the tenant.
    status_aliases = {
        "pending": "pending approval", "awaiting": "pending approval", "unapproved": "pending approval",
        "approved": "approved", "completed": "completed", "complete": "completed",
        "cancelled": "cancelled", "canceled": "cancelled",
    }
    status_words = "pending|awaiting|unapproved|approved|completed|complete|cancelled|canceled"
    subject = ""
    status = None
    if folded in {"po", "pos", "purchase order", "purchase orders"}:
        pass
    elif re.fullmatch(r"(?:po(?:s)?|purchase\s+orders?)\s+(?:list|status|details|totals|lines|summary|numbers|recent|latest)", folded):
        # Keep these common read labels inside a bounded, first-page search.
        if not re.search(r"\b(?:list|status|details|totals|lines|summary|numbers|recent|latest)\b", folded):
            return None
    elif (
        re.fullmatch(r"(?:show|list|recent|latest)\s+po(?:s)?", folded)
        or re.fullmatch(r"(?:show|list)\s+(?:recent|latest)\s+po(?:s)?", folded)
    ):
        pass
    elif re.fullmatch(rf"(?:{status_words})\s+po(?:s)?", folded):
        status = status_aliases[folded.split()[0]]
    elif re.fullmatch(rf"po(?:s)?\s+(?:{status_words})", folded):
        status = status_aliases[folded.split()[-1]]
    else:
        status_named_first = re.fullmatch(rf"({status_words})\s+(.+?)\s+po(?:s)?", folded)
        named_status = re.fullmatch(rf"(.+?)\s+({status_words})\s+po(?:s)?", folded)
        named_po = re.fullmatch(r"(.+?)\s+po(?:s)?", folded)
        if status_named_first:
            status = status_aliases[status_named_first.group(1)]
            subject = status_named_first.group(2).strip()
        elif named_status:
            subject = named_status.group(1).strip()
            status = status_aliases[named_status.group(2)]
        elif named_po:
            subject = named_po.group(1).strip()
        else:
            return None
    detail = f" for {subject}" if subject and subject not in {"pending", "approved", "completed", "cancelled", "canceled"} else ""
    state = f" {status}" if status else ""
    return f"Show{state} purchase orders{detail}"


def parse_po_period_prompt(message: str) -> dict[str, object] | None:
    """Extract one bounded date filter from a PO prompt in either word order."""
    text = " ".join(str(message or "").split())
    if not re.search(r"\b(?:po|purchase\s+orders?)\b", text, re.I):
        return None
    residual = remove_period_phrases(text)
    if requires_period_clarification(text):
        return {"ambiguous": True, "query_without_period": residual}
    lowered = text.casefold()
    if re.search(r"\b(?:delivery|due|promised|pickup)\b", lowered):
        date_field = "delivery_date"
    elif re.search(r"\b(?:created|creation)\b", lowered):
        date_field = "created_at"
    else:
        date_field = "transaction_date"
    period = parse_period(text, future_facing=date_field == "delivery_date")
    if not period:
        return None
    start_date, end_date = period.as_iso()
    return {
        "ambiguous": False,
        "date_field": date_field,
        "start_date": start_date,
        "end_date": end_date,
        "query_without_period": residual,
    }


def parse_short_po_supplier_query(message: str) -> str | None:
    """Extract a supplier phrase from an explicit compact PO lookup.

    The PO token is the module anchor: words such as ``born`` before it are
    supplier search text, never a birthday intent. The result remains an
    untrusted query and must be resolved against this tenant's GIS suppliers.
    """
    expanded = expand_short_po_prompt(message)
    if not expanded:
        return None
    match = re.fullmatch(r"Show(?: (?:pending approval|approved|completed|cancelled))? purchase orders for (.+)", expanded, re.I)
    if not match:
        return None
    query = match.group(1).strip()
    return query[:120] or None


def is_explicit_po_approval_request(message: str) -> bool:
    """Recognize PO approval asks; approval remains a GIS-user action."""
    text = " ".join(message.strip().split())
    if not text:
        return False
    if is_bare_approve_po_request(text):
        return False
    active = re.sub(
        r"\b(?:do\s+not|don't|never|without)\b[^.!?\n]{0,100}"
        r"\b(?:approve|approval|authorize)\b[^.!?\n]{0,60}|"
        r"(?:ห้าม|อย่า|ไม่ต้อง)\s*อนุมัติ[^.!?\n]{0,60}",
        " ", text, flags=re.IGNORECASE,
    )
    has_approval = bool(re.search(r"\b(?:approve|approval|authorize)\b|อนุมัติ", active, re.I))
    has_po = bool(re.search(r"\bpo(?:s)?\b|purchase[-\s]+orders?|ใบสั่งซื้อ", active, re.I))
    return has_approval and has_po


def parse_approve_po_target(message: str) -> str | None:
    """Extract a supplied target from ``approve po <target>`` for clarification only."""
    text = " ".join(message.strip().split()).strip(" .?!")
    if is_bare_approve_po_request(text):
        return None
    po_reference = r"PO-[A-Z0-9]+(?:-[A-Z0-9]+)*"
    patterns = (
        r"(?:please\s+)?approve\s+(?:the\s+)?(?:pos?|purchase\s+orders?)(?:\s+(.+))?",
        rf"(?:please\s+)?approve\s+(?:the\s+)?({po_reference})",
        r"(?:ช่วย)?อนุมัติ\s*(?:ใบสั่งซื้อ|pos?|purchase\s+orders?)(?:\s*(?:เลขที่|หมายเลข|เลข|#)?\s*(.+))?",
        rf"(?:ช่วย)?อนุมัติ\s*({po_reference})",
    )
    match = next((candidate for pattern in patterns
                  if (candidate := re.fullmatch(pattern, text, re.IGNORECASE))), None)
    target = match.group(1).strip(" \t.,;:!?#-") if match and match.group(1) else ""
    if target.casefold() in {"this", "that", "it", "นี้", "นั้น"}:
        target = "this PO"
    return target[:120] if target else None


def parse_po_approval_help_target(message: str) -> str | None:
    """Recognize the clarification's safe GIS help choice; this never changes PO status."""
    text = " ".join(message.strip().split()).strip(" .?!")
    match = re.fullmatch(
        r"how\s+(?:do\s+i|can\s+i|to)\s+approve\s+(?:the\s+)?(?:pos?|purchase\s+orders?)\s+(.+?)(?:\s+in\s+gis)?",
        text,
        re.IGNORECASE,
    )
    target = match.group(1).strip(" \t.,;:!?#-") if match else ""
    return target[:120] if target else None


def is_po_outstanding_request(message: str) -> bool:
    """Recognize outstanding PO asks without guessing which GIS status they mean."""
    text = " ".join(message.strip().split()).strip(" .?!").casefold()
    text = re.split(r"\.\s*(?:selected shopping preferences|a jewelry reference image)\s*:", text, maxsplit=1)[0].strip()
    if not text:
        return False
    active = re.sub(
        r"\b(?:do\s+not|don't|dont|never|without)\b[^.!?\n]{0,140}"
        r"\b(?:approve|create|cancel|receive|delete|remove|update|edit)\b[^.!?\n]*|"
        r"(?:ห้าม|อย่า|ไม่ต้อง|ไม่ต้องการ)[^.!?\n]{0,100}(?:อนุมัติ|สร้าง|ยกเลิก|รับสินค้า|ลบ|แก้ไข)[^.!?\n]*",
        " ", text, flags=re.I,
    )
    if _WRITE_INTENT.search(active):
        return False
    po = r"(?:po(?:s)?|purchase[-\s]+orders?)"
    outstanding = r"(?:out\s+stand(?:ing)?|outstanding|unreceived|not\s+received)"
    # In Faro's procurement context the bare module shorthand means the
    # dedicated PO-outstanding view. Route it directly instead of offering a
    # suggestion card for an intent that is already clear.
    if text in {"outstanding", "out stand"}:
        return True
    entity = r"[\w&'-]+(?:\s+[\w&'-]+){0,2}"
    compact = bool(
        re.fullmatch(rf"{po}\s+{outstanding}", text)
        or re.fullmatch(rf"{outstanding}\s+{po}", text)
        or re.fullmatch(rf"{entity}\s+{po}\s+{outstanding}", text)
        or re.fullmatch(rf"{outstanding}\s+{entity}\s+{po}", text)
    )
    natural_read = bool(
        re.search(rf"\b{po}\b", text)
        and re.search(rf"\b{outstanding}\b", text)
        and (re.search(r"\b(?:search|find|show|list|check|display|view|get|lookup)\b|ค้นหา|ค้น|แสดง|ดู|ตรวจ", text)
             or len(text.split()) <= 8)
    )
    return compact or natural_read


def parse_po_outstanding_supplier(message: str) -> str | None:
    """Extract an optional supplier phrase from a compact outstanding-PO read."""
    text = " ".join(message.strip().split()).strip(" .?!").casefold()
    text = re.split(r"\.\s*(?:selected shopping preferences|a jewelry reference image)\s*:", text, maxsplit=1)[0].strip()
    if not is_po_outstanding_request(text):
        return None
    po = r"(?:po(?:s)?|purchase[-\s]+orders?)"
    outstanding = r"(?:out\s+stand(?:ing)?|outstanding|unreceived|not\s+received)"
    entity = r"([\w&'-]+(?:\s+[\w&'-]+){0,2})"
    for pattern in (
        rf"{entity}\s+{po}\s+{outstanding}",
        rf"{outstanding}\s+{entity}\s+{po}",
    ):
        match = re.fullmatch(pattern, text)
        if match:
            return match.group(1).strip()
    # Also accept ordinary phrasing such as "Find Ham's outstanding POs".
    value = re.sub(r"\bPO-[A-Z0-9]+(?:-[A-Z0-9]+)*\b", " ", text, flags=re.I)
    value = re.sub(
        rf"\b(?:search|find|show|list|check|display|view|get|lookup|please|po(?:s)?|purchase[-\s]+orders?|"
        rf"out\s+stand(?:ing)?|outstanding|unreceived|not\s+received|pending|approved|approval|and|the|a|an|"
        rf"for|from|of|with|supplier|vendor|status|details?|lines?|items?|number|date|quantity|price|total|amount)\b|"
        r"ค้นหา|ค้น|แสดง|ดู|ตรวจ|รายการ|ใบสั่งซื้อ|รออนุมัติ|อนุมัติแล้ว|ของ|ที่|สถานะ|รายละเอียด|วันที่|จำนวน|ราคา|ยอดรวม",
        " ", value, flags=re.I,
    )
    value = re.sub(r"(?<=\w)[’']s\b", " ", value, flags=re.I)
    value = re.sub(r"[^\w\u0E00-\u0E7F&'-]+", " ", value, flags=re.UNICODE)
    supplier = re.sub(r"\s+", " ", value).strip()[:120]
    return supplier or None


def parse_short_product_price(message: str) -> str | None:
    """Return a product-name query only for explicit compact price lookups."""
    text = " ".join(message.strip().split()).strip(" .?!")
    if not text or _WRITE_INTENT.search(text):
        return None
    match = re.fullmatch(r"(?:price\s+(?:of|for)\s+)?(.+?)\s+price", text, re.IGNORECASE)
    if not match:
        match = re.fullmatch(r"price\s+(?:of|for)\s+(.+)", text, re.IGNORECASE)
    if not match:
        return None
    product = match.group(1).strip()
    product = re.sub(r"^item\s+", "", product, flags=re.IGNORECASE)
    if not product or product.casefold() in {"product", "products", "item", "items"}:
        return None
    return product[:180]


def expand_short_birthday_prompt(message: str) -> str | None:
    """Expand compact birthday query shapes, preserving names and date filters."""
    text = " ".join(message.strip().split()).strip(" .?!")
    folded = text.casefold()
    if not text or _WRITE_INTENT.search(text):
        return None
    if folded in {"birthday", "birthdays", "customer birthday", "customer birthdays", "upcoming birthday", "upcoming birthdays", "วันเกิด", "วันเกิดลูกค้า"}:
        return "Show customers with upcoming birthdays"
    if re.fullmatch(r"(?:show\s+)?(?:customer\s+)?birthdays?\s+(?:coming\s+up|upcoming)", folded):
        return "Show customers with upcoming birthdays"
    if re.fullmatch(r"(?:show\s+)?(?:customer\s+)?birthdays?\s+(?:from\s+)?this\s+month\s+(?:onward|onwards|and\s+up)", folded):
        return "Show customers with upcoming birthdays"
    if re.fullmatch(r"วันเกิด(?:ของ)?(?:ลูกค้า)?ตั้งแต่เดือนนี้(?:เป็นต้นไป|ไป)?", folded):
        return "Show customers with upcoming birthdays"
    if re.fullmatch(r"ลูกค้าที่มีวันเกิดตั้งแต่เดือนนี้(?:เป็นต้นไป|ไป)?", folded):
        return "Show customers with upcoming birthdays"
    months = (
        "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|"
        "august|aug|september|sept|sep|october|oct|november|nov|december|dec|"
        "มกราคม|ม.ค.|กุมภาพันธ์|ก.พ.|มีนาคม|มี.ค.|เมษายน|เม.ย.|พฤษภาคม|พ.ค.|"
        "มิถุนายน|มิ.ย.|กรกฎาคม|ก.ค.|สิงหาคม|ส.ค.|กันยายน|ก.ย.|ตุลาคม|ต.ค.|พฤศจิกายน|พ.ย.|ธันวาคม|ธ.ค."
    )
    month_pattern = rf"(?:{months})"
    if re.fullmatch(rf"(?:birthday|birthdays|born)\s+{month_pattern}(?:\s+\d{{1,4}})?", folded, re.IGNORECASE):
        return f"Show customers with birthdays in {text.split(maxsplit=1)[1]}"
    if re.fullmatch(r"born\s+birthday", folded):
        # Here “Born” is the customer's name, not the verb.
        return "birthday of Born"
    if re.fullmatch(r"[\w'-]+(?:\s+[\w'-]+){0,2}\s+birthday", text, re.IGNORECASE):
        name = text.rsplit(None, 1)[0]
        return f"birthday of {name}"
    name_first = re.fullmatch(r"birthday\s+([A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2})", text, re.IGNORECASE)
    if name_first:
        return f"birthday of {name_first.group(1)}"
    if re.fullmatch(r"birthday\s+today", folded):
        return "Show customers with birthdays today"
    if re.fullmatch(r"birthday\s+tomorrow", folded):
        return "Show customers with birthdays tomorrow"
    if re.fullmatch(r"birthday\s+yesterday", folded):
        return "Show customers with birthdays yesterday"
    if re.fullmatch(r"(?:ลูกค้า)?วันเกิด(?:ที่)?กำลังจะมาถึง", folded):
        return "Show customers with upcoming birthdays"
    return None
