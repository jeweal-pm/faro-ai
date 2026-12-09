from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo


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
    ("sales_by_location", ("sales by location", "by location", "ตามสาขา", "ตามสถานที่")),
    ("sales_by_metal_and_stone", ("sales by metal and stone", "metal & stone", "metal and stone", "โลหะและอัญมณี", "โลหะกับอัญมณี")),
    ("sales_by_salesperson", ("sales by salesperson", "salesperson", "sales by sales person", "พนักงานขาย", "เซลส์")),
    ("sales_by_stock_aging", ("sales by stock aging", "stock aging", "inventory aging", "อายุสต็อก", "อายุสินค้าในสต็อก", "สินค้าค้างสต็อก")),
    ("sales_by_collection", ("sales by collection", "collection", "คอลเลกชัน", "คอลเล็คชั่น", "ตามคอลเลกชัน")),
    ("sales_by_style", ("sales by style", "style", "สไตล์", "รูปแบบสินค้า", "ตามแบบ")),
    ("sales_by_size", ("sales by size", "size", "ไซซ์", "ขนาด", "ตามขนาด")),
    ("sales_by_stone", ("sales by stone", "by gemstone", "by gem", "stone", "อัญมณี", "พลอย")),
    ("sales_by_metal", ("sales by metal", "by metal", "metal", "โลหะ", "ตามโลหะ", "ทองคำขาว", "ทองคำ", "โรสโกลด์")),
    ("sales_by_sku", ("sales by sku", "by sku", "sku", "รหัสสินค้า")),
    ("sales_by_item", ("sales by item", "by item", "item", "รายการสินค้า", "ชื่อสินค้า", "ตามสินค้า")),
)

_MONTHS = {
    "january": 1, "jan": 1, "มกราคม": 1, "ม.ค.": 1,
    "february": 2, "feb": 2, "กุมภาพันธ์": 2, "ก.พ.": 2,
    "march": 3, "mar": 3, "มีนาคม": 3, "มี.ค.": 3,
    "april": 4, "apr": 4, "เมษายน": 4, "เม.ย.": 4,
    "may": 5, "พฤษภาคม": 5, "พ.ค.": 5,
    "june": 6, "jun": 6, "มิถุนายน": 6, "มิ.ย.": 6,
    "july": 7, "jul": 7, "กรกฎาคม": 7, "ก.ค.": 7,
    "august": 8, "aug": 8, "สิงหาคม": 8, "ส.ค.": 8,
    "september": 9, "sep": 9, "กันยายน": 9, "ก.ย.": 9,
    "october": 10, "oct": 10, "ตุลาคม": 10, "ต.ค.": 10,
    "november": 11, "nov": 11, "พฤศจิกายน": 11, "พ.ย.": 11,
    "december": 12, "dec": 12, "ธันวาคม": 12, "ธ.ค.": 12,
}


def detect_sales_report_type(message: str) -> str | None:
    """Recognize report intent from menu names and their common Thai/English labels."""
    text = message.casefold()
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
    """Match a bare sales-menu request and optional simple period modifiers."""
    text = re.sub(r"\s+", " ", message.casefold()).strip(" \t\r\n?.!,;:")
    if not text or detect_sales_report_type(text):
        return False
    base = r"(?:sales?|sales reports?|ยอดขาย|รายงานยอดขาย)"
    period = (
        r"(?:this month|current month|last month|previous month|today|this week|last week|previous week|"
        r"this year|current year|last year|previous year|year to date|ytd|q[1-4](?:\s+20\d{2})?|"
        r"20\d{2}-\d{2}-\d{2}|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|"
        r"august|aug|september|sep|october|oct|november|nov|december|dec|เดือนนี้|เดือนปัจจุบัน|"
        r"เดือนก่อน|เดือนที่แล้ว|วันนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน|ปีนี้|ปีก่อน|ปีที่แล้ว)"
    )
    return re.fullmatch(rf"{base}(?:\s+{period})*", text, re.I) is not None


def _period(message: str, today: date) -> tuple[date, date]:
    explicit = re.search(r"(20\d{2}-\d{2}-\d{2})\s*(?:to|through|until|ถึง|[-–])\s*(20\d{2}-\d{2}-\d{2})", message, re.I)
    if explicit:
        try:
            start, end = date.fromisoformat(explicit.group(1)), date.fromisoformat(explicit.group(2))
            if start <= end:
                return start, end
        except ValueError:
            pass
    lowered = message.casefold()
    if re.search(r"\btoday\b", lowered) or "วันนี้" in lowered:
        return today, today
    if any(term in lowered for term in ("last month", "previous month", "เดือนก่อน", "เดือนที่แล้ว")):
        first_this_month = today.replace(day=1)
        last_previous_month = first_this_month - timedelta(days=1)
        return last_previous_month.replace(day=1), last_previous_month
    if any(term in lowered for term in ("this month", "current month", "เดือนนี้", "เดือนปัจจุบัน")):
        return today.replace(day=1), today
    if re.search(r"\b(ytd|year to date)\b", lowered) or any(term in lowered for term in ("ตั้งแต่ต้นปี", "สะสมทั้งปี")):
        return today.replace(month=1, day=1), today

    if re.search(r"\bthis week\b", lowered) or "สัปดาห์นี้" in lowered or "อาทิตย์นี้" in lowered:
        start = today - timedelta(days=today.weekday())
        return start, today
    if re.search(r"\b(last week|previous week)\b", lowered) or "สัปดาห์ก่อน" in lowered or "อาทิตย์ก่อน" in lowered:
        end = today - timedelta(days=today.weekday() + 1)
        return end - timedelta(days=6), end
    quarter = re.search(r"\bq([1-4])\s*[/ -]?\s*(20\d{2})\b|\b(20\d{2})\s*q([1-4])\b", lowered)
    if quarter:
        q = int(quarter.group(1) or quarter.group(4))
        year = int(quarter.group(2) or quarter.group(3))
        first_month = (q - 1) * 3 + 1
        last_month = first_month + 2
        start = date(year, first_month, 1)
        end = date(year + (last_month == 12), (last_month % 12) + 1, 1) - timedelta(days=1)
        if start > today and year == today.year:
            return start, end
        return start, min(end, today) if year == today.year else end
    if re.search(r"\b(this year|current year)\b", lowered) or "ปีนี้" in lowered:
        return date(today.year, 1, 1), today
    if re.search(r"\b(last year|previous year)\b", lowered) or "ปีก่อน" in lowered or "ปีที่แล้ว" in lowered:
        return date(today.year - 1, 1, 1), date(today.year - 1, 12, 31)

    for name, month in _MONTHS.items():
        if name.casefold() in lowered:
            year_match = re.search(rf"\b{re.escape(name)}\s+(20\d{{2}})\b|\b(20\d{{2}})\s+{re.escape(name)}\b", lowered)
            year = int(next(value for value in year_match.groups() if value)) if year_match else today.year
            if 1 <= year <= 9998:
                if month == 12:
                    return date(year, 12, 1), date(year, 12, 31)
                return date(year, month, 1), date(year, month + 1, 1) - timedelta(days=1)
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
    today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
    start, end = _period(message, today)
    args: dict[str, object] = {
        "report_type": report_type,
        "page": page,
        "limit": limit,
    }
    has_explicit_period = bool(re.search(
        r"20\d{2}-\d{2}-\d{2}|\b(?:today|this month|current month|last month|previous month|this week|last week|previous week|this year|current year|last year|previous year|ytd|year to date|q[1-4]|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec)(?:\s*[/ -]?\s*20\d{2})?\b|วันนี้|เดือนนี้|เดือนปัจจุบัน|เดือนก่อน|เดือนที่แล้ว|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน|ปีนี้|ปีก่อน|ปีที่แล้ว|ตั้งแต่ต้นปี|สะสมทั้งปี|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม",
        message, re.I,
    ))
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
    for field in filter_fields:
        match = re.search(
            rf"(?:\bfilter(?:ed)?\s+(?:to|by)\s+{names[field]}|{names[field]}\s*(?:is|:|=|เป็น|คือ))\s*([\wก-๙][\wก-๙ .&/-]{{0,79}}?)(?={stop}|$|[?.!,;])",
            message, re.I,
        )
        if not match and single_axis == field and generic_for:
            match = generic_for
        if not match:
            continue
        value = match.group(1).strip(" .,:;!?-")
        if not value:
            continue
        args[field] = [value] if field in {"sku", "metals", "stones", "collections", "styles", "salesperson", "items", "aging", "location_countries"} else value
    return args
