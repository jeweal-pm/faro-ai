import re
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from faroai.exchange_prompts import parse_exchange_prompt
from faroai.routing import choose_route


CATALOG = Path(__file__).parents[2] / "example-prompt" / "pos-menu-prompts-500.md"


class ExchangePromptTests(unittest.TestCase):
    def test_this_month_is_a_deterministic_date_bounded_read(self):
        result = parse_exchange_prompt("exchange transactions this month", today=date(2026, 11, 25))
        self.assertEqual(result, {
            "supported": True,
            "kind": "list",
            "filters": {"page": 1, "limit": 100, "start_date": "2026-11-01", "end_date": "2026-11-25"},
        })

    def test_today_yesterday_and_transaction_number(self):
        today = date(2026, 11, 25)
        self.assertEqual(parse_exchange_prompt("exchange transactions today", today=today)["filters"]["start_date"], "2026-11-25")
        self.assertEqual(parse_exchange_prompt("exchange transactions yesterday", today=today)["filters"]["end_date"], "2026-11-24")
        self.assertEqual(parse_exchange_prompt("exchange 12345", today=today)["filters"]["search"], "12345")
        self.assertEqual(parse_exchange_prompt("exchange items 12345", today=today)["filters"]["search"], "12345")

    def test_cadence_periods_route_before_or_after_exchange(self):
        today = date(2026, 11, 25)
        expected = {
            "daily": ("2026-11-25", "2026-11-25"),
            "weekly": ("2026-11-23", "2026-11-25"),
            "monthly": ("2026-11-01", "2026-11-25"),
            "quarterly": ("2026-10-01", "2026-11-25"),
            "yearly": ("2026-01-01", "2026-11-25"),
            "annually": ("2026-01-01", "2026-11-25"),
        }
        for cadence, bounds in expected.items():
            for prompt in (f"{cadence} exchange transactions", f"exchange transactions {cadence}"):
                with self.subTest(prompt=prompt):
                    result = parse_exchange_prompt(prompt, today=today)
                    self.assertTrue(result["supported"])
                    self.assertEqual(
                        (result["filters"]["start_date"], result["filters"]["end_date"]),
                        bounds,
                    )

    def test_unsupported_exchange_filters_are_recognized_without_suggestion_fallback(self):
        for prompt, reason in (
            ("exchange by customer Ham", "field_filter"),
            ("exchange by cashier Jane", "field_filter"),
            ("exchange by location Central World", "field_filter"),
            ("exchange status pending", "derived_or_unavailable_field"),
            ("exchange totals this month", "derived_or_unavailable_field"),
        ):
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertIsNotNone(result)
                self.assertFalse(result["supported"])
                self.assertEqual(result["reason"], reason)

    def test_write_actions_are_not_routed_as_exchange_reads(self):
        for prompt in ("create an exchange", "approve exchange 123", "cancel exchange 123", "สร้างรายการแลกเปลี่ยน"):
            with self.subTest(prompt=prompt):
                self.assertIsNone(parse_exchange_prompt(prompt, today=date(2026, 11, 25)))

    def test_all_34_exchange_catalog_prompts_are_classified(self):
        lines = CATALOG.read_text(encoding="utf-8").splitlines()
        start = next(i for i, line in enumerate(lines) if line.startswith("### 3. Exchange"))
        prompts = []
        for line in lines[start + 1:]:
            if line.startswith("### "):
                break
            match = re.match(r"\|\s*(\d+)\s*\|\s*`(.+?)`\s*\|", line)
            if match:
                prompts.append((int(match.group(1)), match.group(2)))
        self.assertEqual(len(prompts), 34)
        supported_patterns = {1, 2, 3, 4, 5, 10, 14, 17, 19, 20}
        for number, prompt in prompts:
            prompt = (prompt.replace("{number}", "EX-12345")
                      .replace("{name}", "Alice")
                      .replace("{status}", "pending")
                      .replace("{date}", "2026-11-20")
                      .replace("{sku}", "SKU-123")
                      .replace("{period}", "this month"))
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertIsNotNone(result)
                self.assertEqual(result["supported"], number in supported_patterns)

    def test_common_and_count_requests_do_not_return_prompt_suggestions(self):
        for prompt, kind in (
            ("exchange transactions", "list"),
            ("recent exchanges", "list"),
            ("exchange count this month", "count"),
            ("exchange number EX-12345", "list"),
        ):
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertTrue(result["supported"])
                self.assertEqual(result["kind"], kind)

    def test_unfiltered_exchange_item_list_aliases(self):
        for prompt in (
            "exchange items", "exchange item", "exchange line items", "exchange item list",
            "show exchange items", "list exchange line items", "get the exchange items",
            "exchange transactions items",
        ):
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertTrue(result["supported"])
                self.assertEqual(result["kind"], "list")
                self.assertEqual(result["filters"], {"page": 1, "limit": 100})

    def test_actual_unsupported_exchange_filters_remain_blocked(self):
        for prompt in (
            "exchange items by SKU RING-01", "exchange by customer Alice",
            "exchange by location Central World", "exchange status pending",
        ):
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertFalse(result["supported"])

    def test_exchange_month_results_support_bounded_followup_pages(self):
        result = parse_exchange_prompt("exchange transactions this month page 2", today=date(2026, 11, 25))
        self.assertEqual(result["filters"]["page"], 2)
        self.assertFalse(parse_exchange_prompt("exchange transactions this month page 0", today=date(2026, 11, 25))["supported"])

    def test_receipt_and_ledger_are_not_misrepresented_as_order_number_searches(self):
        for prompt in ("exchange by receipt RCPT-123", "exchange ledger EX-123"):
            with self.subTest(prompt=prompt):
                result = parse_exchange_prompt(prompt, today=date(2026, 11, 25))
                self.assertFalse(result["supported"])

    def test_route_uses_approved_exchange_read_tool_without_jev(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_exchange_transactions"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Exchange reads must be deterministic")):
            route = choose_route(
                "tenant", "exchange transactions 2026-11-01 to 2026-11-30", [source], [], "",
            )
        self.assertEqual(route["intent"], "live")
        self.assertEqual(route["tool"], "search_exchange_transactions")
        self.assertEqual(route["tool_arguments"]["filters"], {
            "start_date": "2026-11-01", "end_date": "2026-11-30", "date_field": "transaction_date",
        })

    def test_exchange_items_route_to_unfiltered_read_tool(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_exchange_transactions"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Exchange reads must be deterministic")):
            route = choose_route("tenant", "exchange items", [source], [], "")
        self.assertEqual(route["intent"], "live")
        self.assertEqual(route["tool"], "search_exchange_transactions")
        self.assertEqual(route["tool_arguments"], {
            "query": "items", "limit": 20, "offset": 0, "filters": {},
        })

    def test_route_returns_clear_unavailable_state_when_tool_not_approved(self):
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Must not fall into Jev suggestions")):
            route = choose_route("tenant", "exchange transactions this month", [{"id": "gis-1", "allowed_tools": ["search_products"]}], [], "")
        self.assertEqual(route["intent"], "pos_menu_tool_unavailable")
        self.assertEqual(route["required_tool"], "search_exchange_transactions")


if __name__ == "__main__":
    unittest.main()
