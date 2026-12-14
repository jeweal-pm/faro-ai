import unittest
import calendar
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from faroai.pos_menu_prompts import match_pos_menu_prompt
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

    def test_cadence_periods_route_in_either_word_order_for_every_date_filtered_menu(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        monday = today - timedelta(days=today.weekday())
        quarter_start = today.replace(month=((today.month - 1) // 3) * 3 + 1, day=1)
        modules = (
            ("POS transactions", "POS", "transaction_date"),
            ("custom orders", "Custom", "created_at"),
            ("exchange transactions", "Exchange", "transaction_date"),
            ("refund transactions", "Refund", "transaction_date"),
            ("reservations", "Reserve", "created_at"),
            ("inventory receipts", "Receive", "created_at"),
            ("repair orders", "Repair", "created_at"),
            ("wishlists", "Wishlist", "created_at"),
            ("customer transactions", "Customer", "transaction_date"),
            ("quotations", "Quotation", "created_at"),
            ("gift cards", "Gift Card", "created_at"),
            ("appointments", "Appointment", "appointment_date"),
            ("location zones", "Zone", "created_at"),
        )
        for cadence in ("daily", "weekly", "monthly", "quarterly", "yearly"):
            for module_prompt, expected_module, expected_field in modules:
                for prompt in (f"{cadence} {module_prompt}", f"{module_prompt} {cadence}"):
                    with self.subTest(prompt=prompt):
                        match = match_pos_menu_prompt(prompt)
                        self.assertIsNotNone(match)
                        self.assertEqual(match["module"], expected_module)
                        filters = match["arguments"]["filters"]
                        self.assertEqual(filters["date_field"], expected_field)
                        self.assertEqual(match["arguments"]["query"], "")
                        route = self.route(prompt, match["tool"])
                        self.assertEqual(route["intent"], "live")
                        self.assertEqual(route["tool"], match["tool"])
                        self.assertEqual(route["tool_arguments"]["filters"]["date_field"], expected_field)
                        future_facing = expected_field == "appointment_date"
                        if cadence == "daily":
                            expected_start = expected_end = today
                        elif cadence == "weekly":
                            expected_start = monday
                            expected_end = monday + timedelta(days=6) if future_facing else today
                        elif cadence == "monthly":
                            expected_start = today.replace(day=1)
                            expected_end = (
                                expected_start.replace(day=calendar.monthrange(today.year, today.month)[1])
                                if future_facing else today
                            )
                        elif cadence == "quarterly":
                            expected_start = quarter_start
                            last_month = quarter_start.month + 2
                            expected_end = quarter_start.replace(
                                month=last_month,
                                day=calendar.monthrange(today.year, last_month)[1],
                            ) if future_facing else today
                        else:
                            expected_start = today.replace(month=1, day=1)
                            expected_end = today.replace(month=12, day=31) if future_facing else today
                        self.assertEqual(filters["start_date"], expected_start.isoformat())
                        self.assertEqual(filters["end_date"], expected_end.isoformat())

    def test_future_date_field_cadence_periods_include_the_full_calendar_window(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        cases = {
            "custom orders due monthly": ("Custom", "due_date", today.replace(day=1),
                                          today.replace(day=calendar.monthrange(today.year, today.month)[1])),
            "reservations delivery weekly": ("Reserve", "delivery_date",
                                              today - timedelta(days=today.weekday()),
                                              today - timedelta(days=today.weekday()) + timedelta(days=6)),
            "gift cards expiring yearly": ("Gift Card", "expiry_date", today.replace(month=1, day=1),
                                            today.replace(month=12, day=31)),
            "quotations due quarterly": ("Quotation", "due_date",
                                          today.replace(month=((today.month - 1) // 3) * 3 + 1, day=1),
                                          today.replace(month=((today.month - 1) // 3) * 3 + 3,
                                                        day=calendar.monthrange(today.year, ((today.month - 1) // 3) * 3 + 3)[1])),
        }
        for prompt, (module, field, expected_start, expected_end) in cases.items():
            with self.subTest(prompt=prompt):
                match = match_pos_menu_prompt(prompt)
                self.assertIsNotNone(match)
                self.assertEqual(match["module"], module)
                filters = match["arguments"]["filters"]
                self.assertEqual(filters["date_field"], field)
                self.assertEqual(filters["start_date"], expected_start.isoformat())
                self.assertEqual(filters["end_date"], expected_end.isoformat())



if __name__ == "__main__":
    unittest.main()
