"""Shared, deterministic calendar-period parsing for read-only GIS requests.

Date values are calendar dates in Asia/Bangkok. Each GIS module still chooses
its own allowed date field; this module only turns an unambiguous period phrase
into inclusive date bounds.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo


_MONTHS: dict[str, int] = {
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3,
    "april": 4, "apr": 4, "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7,
    "august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10, "november": 11, "nov": 11,
    "december": 12, "dec": 12,
    "มกราคม": 1, "ม.ค.": 1, "กุมภาพันธ์": 2, "ก.พ.": 2, "มีนาคม": 3, "มี.ค.": 3,
    "เมษายน": 4, "เม.ย.": 4, "พฤษภาคม": 5, "พ.ค.": 5, "มิถุนายน": 6, "มิ.ย.": 6,
    "กรกฎาคม": 7, "ก.ค.": 7, "สิงหาคม": 8, "ส.ค.": 8, "กันยายน": 9, "ก.ย.": 9,
    "ตุลาคม": 10, "ต.ค.": 10, "พฤศจิกายน": 11, "พ.ย.": 11, "ธันวาคม": 12, "ธ.ค.": 12,
}
_MONTH_PATTERN = "|".join(
    re.escape(value) for value in sorted(_MONTHS, key=len, reverse=True)
)
_ISO = r"\d{4}-\d{2}-\d{2}"
_MAX_PERIOD_DAYS = 366
_MODULE_WORDS = frozenset({
    "pos", "sale", "sales", "receipt", "receipts", "transaction", "transactions",
    "custom", "order", "orders", "exchange", "exchanges", "refund", "refunds",
    "reserve", "reserved", "reservation", "reservations", "receive", "received", "stock", "inventory",
    "repair", "repairs", "wishlist", "wishlists", "customer", "customers", "purchase", "purchases",
    "quotation", "quotations", "quote", "quotes", "gift", "card", "cards", "appointment", "appointments",
    "booking", "bookings", "zone", "zones", "location", "locations", "store", "warehouse",
    "po", "purchase order", "purchase orders",
    "ยอดขาย", "ขาย", "ใบเสร็จ", "รายการขาย", "งานสั่งทำ", "สั่งทำ", "แลกเปลี่ยน", "คืนเงิน", "คืนสินค้า",
    "จอง", "การจอง", "ซ่อม", "งานซ่อม", "ลูกค้า", "รายการที่ต้องการ", "สิ่งที่อยากได้", "รับสินค้า",
    "รับสต็อก", "ใบรับสินค้า", "ใบเสนอราคา", "บัตรของขวัญ", "นัดหมาย", "โซน", "พื้นที่",
})
_MONTH_CONTEXT_WORDS = frozenset({
    "please", "show", "list", "find", "search", "get", "display", "view", "open", "look", "up", "me",
    "all", "by", "for", "at", "from", "of", "with", "in", "on", "during", "and", "to", "the", "a", "an",
    "this", "current", "last", "previous", "next", "today", "yesterday", "tomorrow", "pending", "approved",
    "complete", "completed", "cancelled", "canceled", "created", "creation", "updated", "update", "due", "overdue",
    "delivery", "promised", "pickup", "expiry", "expire", "expired", "expires", "expiring", "schedule", "transaction",
    "date", "dated", "status", "recent", "latest", "total", "count", "summary", "report", "reports", "sku", "metal",
    "stone", "gemstone", "size", "collection", "style", "location", "branch", "supplier", "vendor", "customer", "number",
    "no", "id", "item", "items",
    "ใน", "ช่วง", "เดือน", "ปี", "ไตรมาส", "รายการ", "ดู", "แสดง", "ค้น", "ค้นหา", "ข้อมูล",
    "ทั้งหมด", "ตาม", "วันที่", "สร้าง", "อัปเดต", "ครบกำหนด", "ส่งมอบ", "หมดอายุ", "ของ",
})
_RANGE_RE = re.compile(
    rf"(?<!\d)(?:(?:from|between|ตั้งแต่)\s+)?(?P<start>{_ISO})\s*(?:to|through|until|and|ถึง|[–—])\s*(?P<end>{_ISO})(?!\d)",
    re.IGNORECASE,
)
_MONTH_RANGE_RE = re.compile(
    rf"(?<![A-Za-z0-9])(?:(?:from|between)\s+)?"
    rf"(?P<start_month>{_MONTH_PATTERN})(?:\s+(?P<start_year>20\d{{2}}))?\s*"
    rf"(?:to|through|until|and|[–—])\s*"
    rf"(?P<end_month>{_MONTH_PATTERN})(?:\s+(?P<end_year>20\d{{2}}))?"
    rf"(?![A-Za-z0-9])",
    re.IGNORECASE,
)
_PERIOD_RE = re.compile(
    rf"(?<![A-Za-z0-9])(?:"
    rf"(?:from\s+|between\s+)?(?:{_MONTH_PATTERN})(?:\s+20\d{{2}})?\s+(?:to|through|until|and|[–—])\s+(?:{_MONTH_PATTERN})(?:\s+20\d{{2}})?|"
    rf"daily|weekly|monthly|quarterly|yearly|annual(?:ly)?|รายวัน|รายสัปดาห์|รายเดือน|รายไตรมาส|รายปี|"
    rf"today|yesterday|tomorrow|this\s+day|"
    rf"(?:this|current|last|previous|next)\s+(?:calendar\s+)?(?:week|month|quarter|year)|"
    rf"(?:week|month|quarter|year)\s+to\s+date|wtd|mtd|qtd|ytd|"
    rf"(?:last|past)\s+\d{{1,3}}\s+(?:days?|weeks?|months?|quarters?|years?)|"
    rf"q[1-4](?:\s*[/ -]?\s*20\d{{2}})?|20\d{{2}}\s*q[1-4]|"
    rf"{_ISO}|"
    rf"(?:first|second|third|fourth)\s+quarter(?:\s+of)?(?:\s+20\d{{2}})?|"
    rf"(?:{_MONTH_PATTERN})(?:\s+(?:of\s+)?20\d{{2}})?|"
    rf"(?:in\s+|during\s+|year\s+)(?:20\d{{2}})|"
    rf"วันนี้|เมื่อวาน|พรุ่งนี้|วันนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน|สัปดาห์หน้า|อาทิตย์หน้า|"
    rf"เดือนนี้|เดือนปัจจุบัน|เดือนก่อน|เดือนที่แล้ว|เดือนหน้า|ไตรมาสนี้|ไตรมาสก่อน|ไตรมาสที่แล้ว|ไตรมาสหน้า|"
    rf"ปีนี้|ปีก่อน|ปีที่แล้ว|ปีหน้า|ตั้งแต่ต้นสัปดาห์|ตั้งแต่ต้นเดือน|ตั้งแต่ต้นไตรมาส|ตั้งแต่ต้นปี|สะสมทั้งปี|"
    rf"ตั้งแต่\s+{_ISO}\s+ถึง\s+{_ISO}"
    rf")(?![A-Za-z0-9])",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class DatePeriod:
    start: date
    end: date
    phrase: str
    kind: str

    def as_iso(self) -> tuple[str, str]:
        return self.start.isoformat(), self.end.isoformat()


def period_matches(text: str) -> list[re.Match[str]]:
    """Find distinct period clauses, treating dates inside a range as one clause."""
    if not isinstance(text, str) or not text.strip():
        return []
    ranges = list(_RANGE_RE.finditer(text))
    ranges.extend(_MONTH_RANGE_RE.finditer(text))
    ranges.sort(key=lambda item: item.start())
    occupied = [(item.start(), item.end()) for item in ranges]
    candidates: list[re.Match[str]] = list(ranges)
    for match in _PERIOD_RE.finditer(text):
        if any(start <= match.start() and match.end() <= end for start, end in occupied):
            continue
        candidates.append(match)
    candidates.sort(key=lambda item: (item.start(), -(item.end() - item.start())))
    distinct: list[re.Match[str]] = []
    for candidate in candidates:
        if distinct and candidate.start() < distinct[-1].end():
            # A wider expression wins if two grammar branches overlap.
            if candidate.end() - candidate.start() > distinct[-1].end() - distinct[-1].start():
                distinct[-1] = candidate
            continue
        distinct.append(candidate)
    return distinct


def has_conflicting_periods(text: str) -> bool:
    """Return true when multiple date clauses would otherwise be silently reduced."""
    return len(period_matches(text)) > 1


def _month_context(text: str, match: re.Match[str]) -> str:
    """Classify a bare month as a date, an entity value, or an ambiguity.

    A month name is a period when it is explicitly marked ("in May") or when
    the remaining query consists of a supported module plus ordinary prompt
    words ("May sales", "appointments for May"). Other nearby names are kept
    out of the date filter and surfaced for clarification when a module is clear.
    """
    phrase = match.group(0).strip()
    if not re.fullmatch(rf"(?:{_MONTH_PATTERN})(?:\s+(?:of\s+)?20\d{{2}})?", phrase, re.I):
        return "not_month"
    prefix = text[max(0, match.start() - 64):match.start()].casefold()
    suffix = text[match.end():].casefold()
    if re.search(r"\b(?:in|during|on)\s*$", prefix):
        return "date"
    if re.search(r"\b(?:from|by|customer|supplier|vendor|salesperson|employee|person|with)\s*$", prefix) or re.search(r"(?:จาก|โดย|กับ)\s*$", prefix):
        return "entity"
    module_pattern = r"\b(?:" + "|".join(map(re.escape, sorted(_MODULE_WORDS, key=len, reverse=True))) + r")\b"
    has_module = re.search(module_pattern, f"{prefix} {suffix}") is not None
    if re.search(r"\bfor\s*$", prefix):
        before_for = re.sub(r"\bfor\s*$", "", prefix).strip()
        if re.search(r"(?:^|\b)(?:" + "|".join(map(re.escape, sorted(_MODULE_WORDS, key=len, reverse=True))) + r")$", before_for):
            return "date"
        return "ambiguous" if has_module else "entity"
    if not has_module:
        return "none"
    remainder = re.sub(module_pattern, " ", f"{prefix} {suffix}", flags=re.I)
    remainder = re.sub(
        r"[A-Za-z][A-Za-z'-]*",
        lambda item: " " if item.group(0).casefold() in _MONTH_CONTEXT_WORDS else item.group(0),
        remainder,
    )
    # Python's ASCII word matcher above cannot remove Thai context words.
    # Strip all known Thai module/context tokens on Unicode word boundaries so
    # prompts such as "รายการ ใบเสร็จ พฤษภาคม" resolve as month + module.
    for word in sorted(_MODULE_WORDS | _MONTH_CONTEXT_WORDS, key=len, reverse=True):
        if not word.isascii():
            remainder = re.sub(
                rf"(?<!\w){re.escape(word)}(?!\w)",
                " ",
                remainder,
                flags=re.IGNORECASE,
            )
    remainder = re.sub(r"\b20\d{2}\b|[^\w]+", " ", remainder, flags=re.UNICODE).strip()
    return "ambiguous" if remainder else "date"


def requires_period_clarification(
    text: str,
    *,
    month_after_for_is_period: bool = False,
) -> bool:
    """Detect multiple periods or unsupported open-ended date operators."""
    matches = period_matches(text)
    if len(matches) > 1:
        return True
    if not matches:
        return False
    match = matches[0]
    prefix = text[max(0, match.start() - 32):match.start()].casefold()
    if re.search(r"\b(?:before|after|since|until)\s*$", prefix):
        return True
    phrase = match.group(0)
    month_only = bool(re.fullmatch(rf"(?:{_MONTH_PATTERN})(?:\s+(?:of\s+)?20\d{{2}})?", phrase, re.I))
    if re.search(r"(?:\bfrom|จาก)\s*$", prefix) and (
        re.fullmatch(_ISO, phrase.strip(), re.I)
        or phrase.casefold() in {"today", "this day", "yesterday", "tomorrow", "วันนี้", "เมื่อวาน", "พรุ่งนี้"}
    ):
        return True
    if month_only:
        context = _month_context(text, match)
        if context == "ambiguous":
            return True
        if context in {"entity", "none"}:
            # In a Sales report, an open "from/by <month>" clause can be a
            # person/company filter or an incomplete period. Never let the
            # report default silently turn it into the current-month query.
            if (
                month_after_for_is_period
                and context == "entity"
                and re.search(r"\b(?:sales?)\b|ยอดขาย|รายงานยอดขาย|รายงานขาย", text, re.I)
                and re.search(r"(?:\b(?:from|by)|(?:จาก|โดย))\s*$", prefix, re.I)
            ):
                return True
            return False
        if re.search(r"\bfrom\s*$", prefix) and re.search(r"\b20\d{2}\s*$", phrase):
            return True
    if re.search(r"(?:\bfrom|จาก)\s*$", prefix) and re.fullmatch(_ISO, phrase.strip(), re.I):
        return True
    return parse_period(text, month_after_for_is_period=month_after_for_is_period) is None


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _quarter_bounds(year: int, quarter: int) -> tuple[date, date]:
    first_month = (quarter - 1) * 3 + 1
    start = date(year, first_month, 1)
    end_month = first_month + 2
    return start, date(year, end_month, calendar.monthrange(year, end_month)[1])


def _previous_month(today: date) -> tuple[int, int]:
    if today.month == 1:
        return today.year - 1, 12
    return today.year, today.month - 1


def _next_month(today: date) -> tuple[int, int]:
    if today.month == 12:
        return today.year + 1, 1
    return today.year, today.month + 1


def _subtract_months(value: date, months: int) -> date:
    """Subtract calendar months and clamp the day to the target month's end."""
    month_index = value.year * 12 + value.month - 1 - months
    year, zero_month = divmod(month_index, 12)
    month = zero_month + 1
    return date(year, month, min(value.day, calendar.monthrange(year, month)[1]))


def _parse_single_phrase(phrase: str, today: date, *, future_facing: bool) -> DatePeriod | None:
    text = " ".join(phrase.casefold().replace("calendar ", "").split())

    range_match = _RANGE_RE.fullmatch(text)
    if range_match:
        try:
            start = date.fromisoformat(range_match.group("start"))
            end = date.fromisoformat(range_match.group("end"))
        except ValueError:
            return None
        if start <= end and (end - start).days + 1 <= _MAX_PERIOD_DAYS:
            return DatePeriod(start, end, phrase, "explicit_range")
        return None

    month_range = _MONTH_RANGE_RE.fullmatch(text)
    if month_range:
        start_month = _MONTHS[month_range.group("start_month").casefold()]
        end_month = _MONTHS[month_range.group("end_month").casefold()]
        start_year_text = month_range.group("start_year")
        end_year_text = month_range.group("end_year")
        if start_year_text:
            start_year = int(start_year_text)
            end_year = int(end_year_text) if end_year_text else start_year + (1 if end_month < start_month else 0)
        elif end_year_text:
            end_year = int(end_year_text)
            start_year = end_year - (1 if end_month < start_month else 0)
        else:
            start_year = today.year
            end_year = start_year + (1 if end_month < start_month else 0)
        start, _ = _month_bounds(start_year, start_month)
        _, end = _month_bounds(end_year, end_month)
        if start <= end and (end - start).days + 1 <= _MAX_PERIOD_DAYS:
            return DatePeriod(start, end, phrase, "explicit_month_range")
        return None

    iso = re.fullmatch(_ISO, text)
    if iso:
        try:
            value = date.fromisoformat(text)
        except ValueError:
            return None
        return DatePeriod(value, value, phrase, "exact_day")

    cadence_aliases = {
        "daily": "daily", "รายวัน": "daily",
        "weekly": "weekly", "รายสัปดาห์": "weekly",
        "monthly": "monthly", "รายเดือน": "monthly",
        "quarterly": "quarterly", "รายไตรมาส": "quarterly",
        "yearly": "yearly", "annual": "yearly", "annually": "yearly", "รายปี": "yearly",
    }
    cadence = cadence_aliases.get(text)
    if cadence == "daily":
        return DatePeriod(today, today, phrase, "relative_day")
    if cadence:
        # For historical activity, an unqualified cadence means the current
        # period to date. For future-facing fields (appointments, due dates,
        # deliveries, and expiry dates), include the full current calendar
        # period so upcoming records are not cut off at today.
        cadence_kinds = {
            "weekly": "this week" if future_facing else "week to date",
            "monthly": "this month" if future_facing else "month to date",
            "quarterly": "this quarter" if future_facing else "quarter to date",
            "yearly": "this year" if future_facing else "year to date",
        }
        text = cadence_kinds[cadence]

    day_aliases = {
        "today": 0, "this day": 0, "วันนี้": 0,
        "yesterday": -1, "เมื่อวาน": -1,
        "tomorrow": 1, "พรุ่งนี้": 1,
    }
    if text in day_aliases:
        value = today + timedelta(days=day_aliases[text])
        return DatePeriod(value, value, phrase, "relative_day")

    rolling = re.fullmatch(r"(?:last|past)\s+(\d{1,3})\s+(days?|weeks?|months?|quarters?|years?)", text)
    if rolling:
        count = int(rolling.group(1))
        unit = rolling.group(2).rstrip("s")
        if not 1 <= count <= _MAX_PERIOD_DAYS:
            return None
        if unit == "day":
            start = today - timedelta(days=count - 1)
        elif unit == "week":
            if count > 52:
                return None
            start = today - timedelta(days=count * 7 - 1)
        else:
            months = count * {"month": 1, "quarter": 3, "year": 12}[unit]
            if months > 12:
                return None
            start = _subtract_months(today, months)
        if (today - start).days + 1 > _MAX_PERIOD_DAYS:
            return None
        return DatePeriod(start, today, phrase, f"rolling_{unit}s")

    # Fiscal years are intentionally excluded: GIS has not supplied a tenant
    # fiscal-calendar setting to resolve their boundaries.
    named_year = re.fullmatch(rf"({_MONTH_PATTERN})(?:\s+(?:of\s+)?(20\d{{2}}))?", text)
    if named_year:
        month_name, year_text = named_year.groups()
        # A month after an entity preposition is more likely a supplied name
        # (e.g. "appointments for May") than a date filter.
        month = _MONTHS[month_name.casefold()]
        year = int(year_text) if year_text else today.year
        start, end = _month_bounds(year, month)
        if (end - start).days + 1 > _MAX_PERIOD_DAYS:
            return None
        return DatePeriod(start, end, phrase, "named_month")

    year_match = re.fullmatch(r"(?:in|during|year)\s+(20\d{2})", text)
    if year_match:
        year = int(year_match.group(1))
        start, end = date(year, 1, 1), date(year, 12, 31)
        if (end - start).days + 1 > _MAX_PERIOD_DAYS:
            return None
        return DatePeriod(start, end, phrase, "calendar_year")

    quarter_numbers = {"first": 1, "second": 2, "third": 3, "fourth": 4}
    quarter_match = re.fullmatch(
        r"(?:q([1-4])(?:\s*[/ -]?\s*(20\d{2}))?|(?:(20\d{2})\s*)q([1-4])|"
        r"(first|second|third|fourth)\s+quarter(?:\s+of)?(?:\s+(20\d{2}))?)", text,
    )
    if quarter_match:
        q = int(quarter_match.group(1) or quarter_match.group(4) or quarter_numbers.get(quarter_match.group(5), 0))
        year = int(quarter_match.group(2) or quarter_match.group(3) or quarter_match.group(6) or today.year)
        start, end = _quarter_bounds(year, q)
        if (end - start).days + 1 > _MAX_PERIOD_DAYS:
            return None
        return DatePeriod(start, end, phrase, "calendar_quarter")

    current_quarter = (today.month - 1) // 3 + 1
    aliases = {
        "this week": "this_week", "current week": "this_week", "สัปดาห์นี้": "this_week", "อาทิตย์นี้": "this_week",
        "last week": "last_week", "previous week": "last_week", "สัปดาห์ก่อน": "last_week", "อาทิตย์ก่อน": "last_week",
        "next week": "next_week", "สัปดาห์หน้า": "next_week", "อาทิตย์หน้า": "next_week",
        "this month": "this_month", "current month": "this_month",
        "เดือนนี้": "this_month", "เดือนปัจจุบัน": "this_month",
        "last month": "last_month", "previous month": "last_month", "เดือนก่อน": "last_month", "เดือนที่แล้ว": "last_month",
        "next month": "next_month", "เดือนหน้า": "next_month",
        "this quarter": "this_quarter", "current quarter": "this_quarter", "ไตรมาสนี้": "this_quarter",
        "last quarter": "last_quarter", "previous quarter": "last_quarter", "ไตรมาสก่อน": "last_quarter", "ไตรมาสที่แล้ว": "last_quarter",
        "next quarter": "next_quarter", "ไตรมาสหน้า": "next_quarter",
        "this year": "this_year", "current year": "this_year", "ปีนี้": "this_year",
        "last year": "last_year", "previous year": "last_year", "ปีก่อน": "last_year", "ปีที่แล้ว": "last_year",
        "next year": "next_year", "ปีหน้า": "next_year",
        "week to date": "week_to_date", "wtd": "week_to_date", "ตั้งแต่ต้นสัปดาห์": "week_to_date",
        "month to date": "month_to_date", "mtd": "month_to_date", "ตั้งแต่ต้นเดือน": "month_to_date",
        "quarter to date": "quarter_to_date", "qtd": "quarter_to_date", "ตั้งแต่ต้นไตรมาส": "quarter_to_date",
        "year to date": "year_to_date", "ytd": "year_to_date", "ตั้งแต่ต้นปี": "year_to_date", "สะสมทั้งปี": "year_to_date",
    }
    kind = aliases.get(text)
    if not kind:
        return None

    if kind in {"this_week", "last_week", "next_week", "week_to_date"}:
        monday = today - timedelta(days=today.weekday())
        if kind == "last_week":
            start = monday - timedelta(days=7)
            return DatePeriod(start, start + timedelta(days=6), phrase, kind)
        if kind == "next_week":
            start = monday + timedelta(days=7)
            return DatePeriod(start, start + timedelta(days=6), phrase, kind)
        start = monday
        end = start + timedelta(days=6) if future_facing and kind == "this_week" else today
        return DatePeriod(start, end, phrase, kind)

    if kind in {"this_month", "last_month", "next_month", "month_to_date"}:
        if kind == "last_month":
            year, month = _previous_month(today)
        elif kind == "next_month":
            year, month = _next_month(today)
        else:
            year, month = today.year, today.month
        start, full_end = _month_bounds(year, month)
        end = today if kind == "month_to_date" or (kind == "this_month" and not future_facing) else full_end
        return DatePeriod(start, end, phrase, kind)

    if kind in {"this_quarter", "last_quarter", "next_quarter", "quarter_to_date"}:
        year, quarter = today.year, current_quarter
        if kind == "last_quarter":
            quarter -= 1
            if quarter == 0:
                year, quarter = year - 1, 4
        elif kind == "next_quarter":
            quarter += 1
            if quarter == 5:
                year, quarter = year + 1, 1
        start, full_end = _quarter_bounds(year, quarter)
        end = today if kind == "quarter_to_date" or (kind == "this_quarter" and not future_facing) else full_end
        return DatePeriod(start, end, phrase, kind)

    if kind in {"this_year", "last_year", "next_year", "year_to_date"}:
        year = today.year + (1 if kind == "next_year" else -1 if kind == "last_year" else 0)
        start, full_end = date(year, 1, 1), date(year, 12, 31)
        end = today if kind == "year_to_date" or (kind == "this_year" and not future_facing) else full_end
        if (end - start).days + 1 > _MAX_PERIOD_DAYS:
            return None
        return DatePeriod(start, end, phrase, kind)

    return None


def parse_period(
    text: str,
    *,
    today: date | None = None,
    future_facing: bool = False,
    month_after_for_is_period: bool = False,
) -> DatePeriod | None:
    """Resolve exactly one supported period phrase; conflicting phrases return None."""
    matches = period_matches(text)
    if len(matches) != 1:
        return None
    match = matches[0]
    phrase = match.group(0)
    # A month-looking business/person name after an entity preposition is not
    # a date unless the user uses an explicit date cue such as "in May".
    if re.fullmatch(rf"(?:{_MONTH_PATTERN})(?:\s+(?:of\s+)?20\d{{2}})?", phrase, re.I):
        context = _month_context(text, match)
        if context in {"ambiguous", "entity", "none"}:
            return None
    # Reject open-ended operators until the GIS contract can express them.
    prefix = text[max(0, match.start() - 24):match.start()].casefold()
    if re.search(r"\b(?:before|after|since|until)\s*$", prefix):
        return None
    if re.search(r"\bfrom\s*$", prefix) and (
        re.fullmatch(_ISO, phrase.strip(), re.I)
        or phrase.casefold() in {"today", "this day", "yesterday", "tomorrow", "วันนี้", "เมื่อวาน", "พรุ่งนี้"}
        or re.fullmatch(rf"(?:{_MONTH_PATTERN})(?:\s+(?:of\s+)?20\d{{2}})?", phrase, re.I)
    ):
        return None
    current_day = today or datetime.now(ZoneInfo("Asia/Bangkok")).date()
    return _parse_single_phrase(phrase, current_day, future_facing=future_facing)


def remove_period_phrases(text: str) -> str:
    """Remove only recognized period spans from residual GIS search text."""
    matches = period_matches(text)
    if not matches:
        return text
    value = text
    for match in reversed(matches):
        value = value[:match.start()] + " " + value[match.end():]
    value = re.sub(r"\b(?:from|between|to|through|until|during|on|in|for)\b\s*$", " ", value, flags=re.I)
    value = re.sub(r"^\s*\b(?:from|between|to|through|until|during|on|in|for)\b\s+", " ", value, flags=re.I)
    return re.sub(r"\s+", " ", value).strip()
