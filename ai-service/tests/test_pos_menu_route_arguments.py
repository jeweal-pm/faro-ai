import unittest
from datetime import datetime
from zoneinfo import ZoneInfo

from faroai.routing import _pos_menu_error, choose_route


class PosMenuRouteArgumentsTests(unittest.TestCase):
    def route(self, prompt, tool):
        return choose_route(
            "test-tenant",
            prompt,
            [{"id": "test-gis-source", "integration_key": "gis", "allowed_tools": [tool]}],
            [],
            "",
        )

    def test_exchange_range_uses_nested_filters_without_conflicting_legacy_args(self):
        route = self.route("exchange transactions this month", "search_exchange_transactions")
        args = route["tool_arguments"]
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        self.assertEqual(route["tool"], "search_exchange_transactions")
        self.assertEqual(set(args), {"query", "limit", "offset", "filters"})
        self.assertEqual(args["query"], "")
        self.assertEqual(args["filters"]["date_field"], "transaction_date")
        self.assertEqual(args["filters"]["start_date"], today.replace(day=1).isoformat())
        self.assertEqual(args["filters"]["end_date"], today.isoformat())

    def test_exchange_number_uses_one_search_shape(self):
        route = self.route("exchange EX-123", "search_exchange_transactions")
        args = route["tool_arguments"]
        self.assertEqual(set(args), {"query", "limit", "offset", "filters"})
        self.assertEqual(args["filters"]["number"], "EX-123")
        self.assertNotIn("search", args)
        self.assertNotIn("page", args)

    def test_exchange_arguments_use_canonical_shape_without_legacy_aliases(self):
        route = self.route("exchange transactions page 2 this month", "search_exchange_transactions")
        args = route["tool_arguments"]
        self.assertEqual(set(args), {"query", "limit", "offset", "filters"})
        self.assertEqual(args["offset"], 20)
        self.assertEqual(args["filters"]["date_field"], "transaction_date")
        self.assertFalse({"search", "page", "start_date", "end_date"}.intersection(args))

    def test_gis_permission_codes_remain_structured_pos_menu_errors(self):
        for code in ("gis_module_view_required", "gis_module_authorization_unavailable"):
            with self.subTest(code=code):
                error = _pos_menu_error("search_custom_orders", {"error_code": code})
                self.assertIsNotNone(error)
                self.assertEqual(error["error_code"], code)
                self.assertEqual(error["module"], "custom")

    def test_supplier_and_status_filters_are_passed_separately(self):
        receipt = self.route("receipts from Hamilton Jewelry MFG", "search_receipts")
        self.assertEqual(receipt["tool_arguments"]["query"], "")
        self.assertEqual(receipt["tool_arguments"]["filters"]["supplier_name"], "Hamilton Jewelry MFG")

        appointment = self.route("appointments status cancelled", "search_appointments")
        self.assertEqual(appointment["tool_arguments"]["query"], "")
        self.assertEqual(appointment["tool_arguments"]["filters"]["status"], "cancelled")


if __name__ == "__main__":
    unittest.main()
