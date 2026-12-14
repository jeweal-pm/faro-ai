import unittest
from datetime import date, timedelta

from faroai.periods import parse_period, requires_period_clarification


class PeriodCadenceAliasTests(unittest.TestCase):
    def test_cadence_aliases_resolve_to_current_period_to_date(self):
        today = date(2026, 12, 14)
        start_of_week = today - timedelta(days=today.weekday())
        start_of_quarter = date(2026, 10, 1)
        cases = {
            "daily": (today, today), "รายวัน": (today, today),
            "weekly": (start_of_week, today), "รายสัปดาห์": (start_of_week, today),
            "monthly": (date(2026, 12, 1), today), "รายเดือน": (date(2026, 12, 1), today),
            "quarterly": (start_of_quarter, today), "รายไตรมาส": (start_of_quarter, today),
            "yearly": (date(2026, 1, 1), today), "annual": (date(2026, 1, 1), today),
            "annually": (date(2026, 1, 1), today), "รายปี": (date(2026, 1, 1), today),
        }
        for phrase, expected in cases.items():
            with self.subTest(phrase=phrase):
                parsed = parse_period(phrase, today=today)
                self.assertIsNotNone(parsed)
                self.assertEqual((parsed.start, parsed.end), expected)
                self.assertFalse(requires_period_clarification(phrase))

    def test_future_facing_cadence_aliases_include_the_whole_current_period(self):
        today = date(2026, 12, 14)
        cases = {
            "daily": (today, today),
            "weekly": (date(2026, 12, 14), date(2026, 12, 20)),
            "monthly": (date(2026, 12, 1), date(2026, 12, 31)),
            "quarterly": (date(2026, 10, 1), date(2026, 12, 31)),
            "yearly": (date(2026, 1, 1), date(2026, 12, 31)),
        }
        for phrase, expected in cases.items():
            with self.subTest(phrase=phrase):
                parsed = parse_period(phrase, today=today, future_facing=True)
                self.assertIsNotNone(parsed)
                self.assertEqual((parsed.start, parsed.end), expected)


if __name__ == "__main__":
    unittest.main()
