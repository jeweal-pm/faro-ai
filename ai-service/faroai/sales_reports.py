from __future__ import annotations

import re
from datetime import date, datetime
from zoneinfo import ZoneInfo

from .periods import parse_period, remove_period_phrases, requires_period_clarification


REPORT_TYPES = (
    "sales_by_location",
    "sales_by_sku",
    "sales_by_metal",
    "sales_by_metal_and_stone",
    "sales_by_stone",
    "sales_by_size",
    "sales_by_collection",
    "sales_by_style",
    "sales_by_salesperson",
    "sales_by_item",
    "sales_by_stock_aging",
)

# Preserve the GIS menu order. A bare "Sales" prompt returns these bounded,
# read-only reports as a navigable overview instead of asking which report to run.
SALES_OVERVIEW_REPORT_TYPES = REPORT_TYPES

_ALIASES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("sales_by_location", ("sales by location", "sale by location", "by location", "ตามสาขา", "ตามสถานที่")),
    ("sales_by_metal_and_stone", ("sales by metal and stone", "sale by metal and stone", "metal & stone", "metal and stone", "โลหะและอัญมณี", "โลหะกับอัญมณี")),
    ("sales_by_salesperson", ("sales by salesperson", "sale by salesperson", "salesperson", "sales by sales person", "sale by sales person", "พนักงานขาย", "เซลส์")),
    ("sales_by_stock_aging", ("sales by stock aging", "sale by stock aging", "stock aging", "inventory aging", "อายุสต็อก", "อายุสินค้าในสต็อก", "สินค้าค้างสต็อก")),
    ("sales_by_collection", ("sales by collection", "sale by collection", "collection", "คอลเลกชัน", "คอลเล็คชั่น", "ตามคอลเลกชัน")),
    ("sales_by_style", ("sales by style", "sale by style", "style", "สไตล์", "รูปแบบสินค้า", "ตามแบบ")),
    ("sales_by_size", ("sales by size", "sale by size", "size", "ไซซ์", "ขนาด", "ตามขนาด")),
    ("sales_by_stone", ("sales by stone", "sale by stone", "by gemstone", "by gem", "stone", "อัญมณี", "พลอย")),
    ("sales_by_metal", ("sales by metal", "sale by metal", "by metal", "metal", "โลหะ", "ตามโลหะ", "ทองคำขาว", "ทองคำ", "โรสโกลด์")),
    ("sales_by_sku", ("sales by sku", "sale by sku", "by sku", "sku", "รหัสสินค้า")),
    ("sales_by_item", ("sales by item", "sale by item", "by item", "item", "รายการสินค้า", "ชื่อสินค้า", "ตามสินค้า")),
)

def detect_sales_report_type(message: str) -> str | None:
    """Recognize report intent from menu names and their common Thai/English labels."""
    if requires_period_clarification(message, month_after_for_is_period=True):
        return None
    text = remove_period_phrases(message).casefold()
    text = re.sub(r"\b(?:in|for|during|on)\s*$", "", text).strip()
    report_intent = any(term in text for term in (
        "sales", "sale", "ยอดขาย", "stock aging", "inventory aging", "อายุสต็อก", "สินค้าค้างสต็อก",
        "top ", "rank", "ranking", "list", "show", "report", "trend", "compare", "how many",
        "จัดอันดับ", "รายงาน", "แสดง", "สรุป", "เปรียบเทียบ", "แนวโน้ม", "แยกตาม",
    ))
    if not report_intent:
        return None
    for report_type, aliases in _ALIASES:
        if any(alias.casefold() in text for alias in aliases):
            return report_type
    return None


def is_sales_overview_prompt(message: str) -> bool:
    """Match Sales overview in either word order with one unambiguous period."""
    if requires_period_clarification(message, month_after_for_is_period=True):
        return False
    had_period = parse_period(message, month_after_for_is_period=True) is not None
    text = re.sub(r"\s+", " ", remove_period_phrases(message).casefold()).strip(" \t\r\n?.!,;:")
    text = re.sub(r"\b(?:in|for|during|on|the)\b", " ", text)
    if had_period:
        # "by" can serve as a position-flexible period wrapper ("sales by
        # last month"). Without an explicit period, keep it to avoid treating
        # the incomplete prompt "sales by" as a report overview.
        text = re.sub(r"\bby\b", " ", text)
    # Common request wrappers and overview qualifiers do not change the Sales
    # module intent. Strip them only after report dimensions have been checked,
    # so "sales by SKU" still resolves to its specific report.
    text = re.sub(
        r"\b(?:please|show|list|find|search|get|display|view|open|look|up|me|all|a|an|current|recent|latest|total|overview|summary|report|reports)\b",
        " ", text,
    )
    text = re.sub(r"^(?:ดู|แสดง|ค้นหา|สรุป|รายงาน)(?=ยอดขาย)", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return False
    if detect_sales_report_type(text):
        return False
    # The customer's singular/plural examples are explicit period queries. A
    # standalone singular "sale" is ambiguous with one POS transaction.
    if text == "sale" and not had_period:
        return False
    base = r"(?:sales?|ยอดขาย)"
    return re.fullmatch(base, text, re.I) is not None


def _period(message: str, today: date) -> tuple[date, date]:
    parsed = parse_period(message, today=today, month_after_for_is_period=True)
    if parsed:
        return parsed.start, parsed.end
    # Sales report prompts default to the current month, as stated in the prompt guide.
    return today.replace(day=1), today


def sales_report_arguments(
    message: str,
    report_type: str,
    *,
    page: int = 1,
    limit: int = 10,
) -> dict[str, object]:
    if report_type not in REPORT_TYPES:
        raise ValueError("unsupported_sales_report")
    if isinstance(page, bool) or not isinstance(page, int) or not 1 <= page <= 10000:
        raise ValueError("invalid_sales_report_page")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 100:
        raise ValueError("invalid_sales_report_limit")
    if requires_period_clarification(message, month_after_for_is_period=True):
        raise ValueError("ambiguous_sales_report_period")
    today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
    start, end = _period(message, today)
    args: dict[str, object] = {
        "report_type": report_type,
        "page": page,
        "limit": limit,
    }
    has_explicit_period = parse_period(message, today=today, month_after_for_is_period=True) is not None
    if report_type != "sales_by_stock_aging" or has_explicit_period:
        args["start_date"] = start.isoformat()
        args["end_date"] = end.isoformat()
    stop = r"\s+(?:in|for|at\s+(?:branch|location)|this\s+month|current\s+month|last\s+month|previous\s+month|today|this\s+week|last\s+week|q[1-4]|ytd)\b|\s*(?:ที่สาขา|สาขา|เดือนนี้|เดือนปัจจุบัน|เดือนก่อน|เดือนที่แล้ว|วันนี้|ในเดือนนี้|ช่วงนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน)"
    location_match = re.search(
        rf"(?:\bat\s+branch\s+|\bat\s+location\s+|\bbranch\s*(?:is|:|=)\s*|\blocation\s*(?:is|:|=)\s*|ที่สาขา\s*|สาขา\s*(?:คือ|เป็น|:|=)\s*)([\wก-๙][\wก-๙ .&/-]{{0,79}}?)(?={stop}|$|[?.!,;])",
        message, re.I,
    )
    if location_match:
        location_name = location_match.group(1).strip(" .,:;!?-")
        if location_name:
            args["location_names"] = [location_name]
    # Explicitly labeled report filters remain literal GIS filter values. Location
    # names are separate so the tenant-scoped GIS MCP adapter can resolve them exactly;
    # FaroAI never guesses or fabricates GIS ObjectIds.
    filter_fields = {
        "sales_by_sku": ("sku",), "sales_by_metal": ("metals",),
        "sales_by_metal_and_stone": ("metals", "stones"), "sales_by_stone": ("stones",),
        "sales_by_size": ("size", "item"), "sales_by_collection": ("collections",),
        "sales_by_style": ("styles",), "sales_by_salesperson": ("salesperson",),
        "sales_by_item": ("items",), "sales_by_stock_aging": ("aging",),
        "sales_by_location": ("location_countries",),
    }[report_type]
    names = {
        "sku": r"(?:sku|รหัสสินค้า)", "metals": r"(?:metal|โลหะ)",
        "stones": r"(?:stone|gemstone|อัญมณี|พลอย)", "size": r"(?:size|ไซซ์|ขนาด)",
        "item": r"(?:item|สินค้า)", "collections": r"(?:collection|คอลเลกชัน|คอลเล็คชั่น)",
        "styles": r"(?:style|สไตล์)", "salesperson": r"(?:salesperson|sales\s+person|พนักงานขาย)",
        "items": r"(?:item|สินค้า)", "aging": r"(?:aging|อายุสต็อก|สินค้าค้างสต็อก)",
        "location_countries": r"(?:country|countries|location|ประเทศ|สถานที่|สาขา)",
    }
    # A report label alone is not a filter (e.g. "Sales by Metal"). Accept only
    # explicit label/value forms or an unambiguous "for <value>" on a single-axis report.
    single_axis = {
        "sales_by_sku": "sku", "sales_by_metal": "metals", "sales_by_stone": "stones",
        "sales_by_size": "size", "sales_by_collection": "collections", "sales_by_style": "styles",
        "sales_by_salesperson": "salesperson", "sales_by_item": "items", "sales_by_stock_aging": "aging",
        "sales_by_location": "location_countries",
    }.get(report_type)
    generic_for = re.search(rf"\bfor\s+([\w][\w .&/-]{{0,79}}?)(?={stop}|$|[?.!,;])", message, re.I)
    parsed_period = parse_period(message, today=today, month_after_for_is_period=True)
    for field in filter_fields:
        match = re.search(
            rf"(?:\bfilter(?:ed)?\s+(?:to|by)\s+{names[field]}|{names[field]}\s*(?:is|:|=|เป็น|คือ))\s*([\wก-๙][\wก-๙ .&/-]{{0,79}}?)(?={stop}|$|[?.!,;])",
            message, re.I,
        )
        if not match and single_axis == field and generic_for:
            if (
                parsed_period
                and generic_for.group(1).strip().casefold() == parsed_period.phrase.casefold()
            ):
                # "for May" is the report period, not a SKU/item filter.
                continue
            match = generic_for
        if not match:
            continue
        value = match.group(1).strip(" .,:;!?-")
        if not value:
            continue
        args[field] = [value] if field in {"sku", "metals", "stones", "collections", "styles", "salesperson", "items", "aging", "location_countries"} else value
    return args
