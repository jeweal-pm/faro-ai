import re
import unittest
from pathlib import Path

from faroai.pos_menu_prompts import _FILTER_KEYS, match_pos_menu_prompt


CATALOG = Path(__file__).parents[2] / "example-prompt" / "pos-menu-prompts-500.md"
PLACEHOLDER_VALUES = {
    "number": "PO-21", "date": "2026-11-04", "name": "Hamilton Jewelry MFG",
    "query": "diamond", "id": "000000000000000000000000", "status": "pending",
    "customer": "Exchange", "location": "Central World", "period": "this month",
    "sku": "CLEO-B1", "supplier": "Hamilton Jewelry MFG", "size": "7",
    "range": "this month", "year": "2026", "metal": "18k gold", "stone": "diamond",
    "collection": "Cleo", "style": "classic", "jewelry type": "ring", "shape": "round",
    "color": "white", "setting": "solitaire", "clarity": "VS1", "tag": "diamond",
    "theme": "classic", "occasion": "anniversary", "description": "diamond ring",
    "stone group": "diamond", "item": "ring", "cut": "round", "purity": "18k",
    "prompt": "diamond ring", "type": "ring", "grade": "excellent", "material": "gold",
    "staff": "Demo Staff", "service": "repair", "code": "TEST-001",
    "product": "diamond ring", "category": "ring",
}


class PosMenuPromptCatalogTests(unittest.TestCase):
    def test_all_catalog_rows_have_deterministic_module_routes(self):
        text = CATALOG.read_text(encoding="utf-8").split("## Prompt catalog", 1)[1]
        module = ""
        rows = []
        for line in text.splitlines():
            heading = re.match(r"^###\s+\d+\.\s+(.+?)\s+·\s+\d+ prompts", line)
            if heading:
                module = heading.group(1)
            prompt_row = re.match(r"^\|\s*(\d{1,2})?\s*\|\s*`([^`]+)`", line)
            if not prompt_row:
                continue
            original = prompt_row.group(2)
            prompt = re.sub(
                r"\{([^}]+)\}",
                lambda match: PLACEHOLDER_VALUES.get(
                    match.group(1).lower(),
                    f"test-{match.group(1).lower().replace(' ', '-')}",
                ),
                original,
            )
            rows.append((module, original, prompt))

        self.assertEqual(len(rows), 504)
        for expected_module, original, prompt in rows:
            with self.subTest(prompt=original):
                match = match_pos_menu_prompt(prompt)
                self.assertIsNotNone(match)
                self.assertEqual(match["module"], expected_module)
                self.assertTrue(match["tool"].startswith(("search_", "get_", "list_")))

    def test_user_supplied_values_do_not_override_leading_module(self):
        cases = {
            "appointments by service repair": "Appointment",
            "customer returns history Exchange": "Customer",
            "stock for diamond ring": "Quickview",
            "show matching catalog items diamond ring": "Catalog",
        }
        for prompt, module in cases.items():
            with self.subTest(prompt=prompt):
                self.assertEqual(match_pos_menu_prompt(prompt)["module"], module)

    def test_mutating_requests_are_not_routed_as_read_only_menu_searches(self):
        for prompt in ("approve exchange EX-1", "create custom order", "refund now for receipt EX-1"):
            with self.subTest(prompt=prompt):
                self.assertIsNone(match_pos_menu_prompt(prompt))

    def test_supported_filters_are_separated_from_module_query(self):
        cases = {
            "exchange transactions this month": ("Exchange", {
                "start_date", "end_date", "date_field",
            }),
            "receipts from Hamilton Jewelry MFG": ("Receive", {"supplier_name"}),
            "appointments status cancelled": ("Appointment", {"status"}),
            "zones by type storage": ("Zone", {"zone_type"}),
            "custom order balance PO-21": ("Custom", {"number"}),
        }
        for prompt, (module, expected_keys) in cases.items():
            with self.subTest(prompt=prompt):
                match = match_pos_menu_prompt(prompt)
                self.assertEqual(match["module"], module)
                filters = match["arguments"].get("filters")
                self.assertIsNotNone(filters)
                self.assertTrue(expected_keys.issubset(filters))
                self.assertTrue(set(filters).issubset(_FILTER_KEYS[module]))

    def test_filter_values_are_not_left_in_free_text_query(self):
        cases = {
            "receipts from Hamilton Jewelry MFG": "supplier_name",
            "zones by type storage": "zone_type",
            "custom order balance PO-21": "number",
        }
        for prompt, filter_key in cases.items():
            with self.subTest(prompt=prompt):
                match = match_pos_menu_prompt(prompt)
                self.assertEqual(match["arguments"]["query"], "")
                self.assertIn(filter_key, match["arguments"]["filters"])

    def test_supported_date_field_phrases_do_not_remain_as_search_terms(self):
        cases = {
            "custom orders due today": ("Custom", "due_date"),
            "gift cards expiring this month": ("Gift Card", "expiry_date"),
            "appointment schedule 2026-11-04": ("Appointment", "appointment_date"),
            "quotations expiring this week": ("Quotation", "due_date"),
        }
        for prompt, (module, date_field) in cases.items():
            with self.subTest(prompt=prompt):
                match = match_pos_menu_prompt(prompt)
                self.assertEqual(match["module"], module)
                self.assertEqual(match["arguments"]["query"], "")
                self.assertEqual(match["arguments"]["filters"]["date_field"], date_field)
                if prompt == "appointment schedule 2026-11-04":
                    self.assertNotIn("number", match["arguments"]["filters"])

    def test_module_specific_filters_do_not_leak_to_other_modules(self):
        match = match_pos_menu_prompt("appointments by service repair")
        self.assertEqual(match["module"], "Appointment")
        self.assertNotIn("service", match["arguments"].get("filters", {}))

    def test_quickview_cleans_supported_items_but_preserves_unsupported_intent(self):
        self.assertEqual(match_pos_menu_prompt("stock status CLEO-B1")["arguments"]["query"], "CLEO-B1")
        self.assertEqual(match_pos_menu_prompt("stock for CLEO-B1")["arguments"]["query"], "CLEO-B1")
        for prompt in ("reserved stock CLEO-B1", "stock summary Central World", "inventory by category ring"):
            with self.subTest(prompt=prompt):
                self.assertEqual(match_pos_menu_prompt(prompt)["arguments"]["query"], prompt)


if __name__ == "__main__":
    unittest.main()
