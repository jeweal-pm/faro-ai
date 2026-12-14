import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from faroai.sales_reports import REPORT_TYPES, detect_sales_report_type, is_sales_overview_prompt, sales_report_arguments
from faroai.routing import choose_route, is_product_discovery_query, normalize_compact_product_query
from faroai.prompt_matching import (
    is_compact_catalog_probe,
    suggest_empty_product_searches,
    suggest_product_empty_result_prompts,
    suggest_prompts,
)
from faroai.periods import requires_period_clarification
from faroai.app import _resolve_short_po_supplier
from faroai.short_prompts import (
    expand_short_birthday_prompt,
    expand_short_po_prompt,
    is_bare_po_module_prompt,
    is_explicit_po_approval_request,
    is_po_outstanding_request,
    parse_approve_po_target,
    parse_po_outstanding_supplier,
    parse_short_po_supplier_query,
    parse_short_product_price,
    parse_po_period_prompt,
)


PATTERN_FILE = Path(__file__).parents[2] / "example-prompt" / "short-form-prompt-patterns.json"


class ShortPromptPatternTests(unittest.TestCase):
    def test_unknown_single_catalog_term_is_checked_in_gis_before_suggestions(self):
        self.assertTrue(is_compact_catalog_probe("blueberry"))
        self.assertFalse(is_compact_catalog_probe("op"))
        self.assertFalse(is_compact_catalog_probe("sales"))
        source = {"id": "gis", "integration_key": "gis", "allowed_tools": ["search_products"]}
        with patch("faroai.routing._route_from_jev", return_value=None):
            route = choose_route("tenant", "blueberry", [source], [], "", catalog_probe=True)
        self.assertEqual(route["tool"], "search_products")

    def test_standalone_rimg_typo_reaches_verified_ring_search(self):
        self.assertEqual(normalize_compact_product_query("rimg"), "ring")
        self.assertEqual(normalize_compact_product_query("RIMG"), "ring")
        self.assertEqual(normalize_compact_product_query("golb"), "gold")
        self.assertEqual(normalize_compact_product_query("braclet"), "bracelet")
        self.assertEqual(normalize_compact_product_query("RIMG-001"), "RIMG-001")
        self.assertEqual(normalize_compact_product_query("Blue Rimg Ring"), "Blue Rimg Ring")

    def test_bare_gemstone_word_is_product_discovery(self):
        for query in ("diamond", "ruby", "sapphire", "emerald", "amethyst", "pearl", "platinum", "bangle", "ทับทิม"):
            with self.subTest(query=query):
                self.assertTrue(is_product_discovery_query(query))
        self.assertFalse(is_product_discovery_query("what is diamond"))
        source = {"id": "gis", "integration_key": "gis", "allowed_tools": ["search_products"]}
        with patch("faroai.routing._route_from_jev", return_value=None):
            route = choose_route("tenant", "diamond", [source], [], "")
        self.assertEqual(route["tool"], "search_products")

    def test_empty_known_product_search_shows_refinements_after_gis_zero(self):
        cases = {
            "gold": "Find gold rings",
            "diamond": "Find diamond rings",
            "ruby": "Find ruby rings",
            "rimg": "Find rings",
        }
        for prompt, expected in cases.items():
            with self.subTest(prompt=prompt):
                self.assertIn(expected, suggest_empty_product_searches(prompt))

    def test_ambiguous_gemstone_zero_result_keeps_product_and_entity_choices(self):
        source = {
            "id": "gis-1", "integration_key": "gis",
            "allowed_tools": ["search_products", "search_suppliers", "search_purchase_orders", "search_customers"],
        }
        suggestions = suggest_product_empty_result_prompts(
            "ruby", [source], ["gis:procurement:read", "gis:customers:read"],
        )
        self.assertEqual(suggestions, [
            "Find ruby rings", "Find ruby necklaces", "ruby PO", "ruby birthday",
        ])

    def test_corrected_product_typo_does_not_offer_unrelated_entity_routes(self):
        source = {
            "id": "gis-1", "integration_key": "gis",
            "allowed_tools": ["search_suppliers", "search_purchase_orders", "search_customers"],
        }
        self.assertEqual(
            suggest_product_empty_result_prompts(
                "rimg", [source], ["gis:procurement:read", "gis:customers:read"],
            ),
            ["Find rings"],
        )

    def test_jev_cannot_divert_explicit_product_lookup_to_knowledge(self):
        source = {"id": "gis", "integration_key": "gis", "allowed_tools": ["search_products"]}
        wrong_decision = {"intent": "knowledge", "source_id": None, "tool": None,
                          "candidate_id": None, "decision_used": True}
        for query in ("ring", "gold", "diamond", "ruby", "sapphire", "platinum"):
            with self.subTest(query=query), patch("faroai.routing._route_from_jev", return_value=wrong_decision):
                route = choose_route("tenant", query, [source], [], "test-key")
            self.assertEqual(route["tool"], "search_products")
            self.assertTrue(route["decision_used"])

    def test_all_300_documented_prompts_route_to_expected_read_path(self):
        patterns = json.loads(PATTERN_FILE.read_text(encoding="utf-8"))
        self.assertEqual(len(patterns), 300)
        self.assertEqual(len({row["prompt"].casefold() for row in patterns}), 300)
        for row in patterns:
            prompt = row["prompt"]
            with self.subTest(prompt=prompt):
                self.assertGreaterEqual(len(prompt.split()), 2)
                self.assertLessEqual(len(prompt.split()), 5)
                route = row["route"]
                if route == "po_read":
                    self.assertIsNotNone(expand_short_po_prompt(prompt))
                elif route == "product_price":
                    self.assertEqual(parse_short_product_price(prompt), row["meaning"].split(" for ", 1)[-1])
                elif route == "birthday_read":
                    self.assertIsNotNone(expand_short_birthday_prompt(prompt))
                elif route == "sales_report":
                    self.assertEqual(detect_sales_report_type(prompt), row["meaning"])
                elif route == "po_outstanding":
                    self.assertTrue(is_po_outstanding_request(prompt))
                else:
                    self.fail(f"Unknown route in pattern catalog: {route}")

    def test_bare_po_and_supplier_shortcuts_are_read_only(self):
        self.assertEqual(expand_short_po_prompt("po"), "Show purchase orders")
        for prompt in ("po", "POS", "purchase order", "purchase orders"):
            with self.subTest(prompt=prompt):
                self.assertTrue(is_bare_po_module_prompt(prompt))
        self.assertFalse(is_bare_po_module_prompt("po outstanding"))
        self.assertFalse(is_bare_po_module_prompt("approve po"))
        self.assertEqual(expand_short_po_prompt("Ham po"), "Show purchase orders for ham")
        self.assertEqual(expand_short_po_prompt("Ham pending po"), "Show pending approval purchase orders for ham")
        self.assertEqual(expand_short_po_prompt("pending Ham po"), "Show pending approval purchase orders for ham")
        self.assertEqual(parse_short_po_supplier_query("born po"), "born")
        self.assertEqual(parse_short_po_supplier_query("Born pending PO"), "born")
        self.assertIsNone(parse_short_po_supplier_query("po outstanding"))

    def test_po_period_filters_support_both_orders_and_keep_date_field_semantics(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        cases = {
            "monthly PO": ("transaction_date", today.replace(day=1), today),
            "PO yearly": ("transaction_date", today.replace(month=1, day=1), today),
            "annual PO delivery": ("delivery_date", today.replace(month=1, day=1), today.replace(month=12, day=31)),
            "PO created monthly": ("created_at", today.replace(day=1), today),
        }
        for prompt, (field, start, end) in cases.items():
            with self.subTest(prompt=prompt):
                parsed = parse_po_period_prompt(prompt)
                self.assertFalse(parsed["ambiguous"])
                self.assertEqual(parsed["date_field"], field)
                self.assertEqual(parsed["start_date"], start.isoformat())
                self.assertEqual(parsed["end_date"], end.isoformat())
        self.assertTrue(parse_po_period_prompt("Born May PO")["ambiguous"])
        self.assertIsNone(parse_po_period_prompt("PO"))

    def test_po_period_prompts_route_to_the_date_filtered_gis_tools(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        source = {
            "id": "gis-1", "integration_key": "gis",
            "allowed_tools": ["search_purchase_orders", "search_outstanding_purchase_orders", "search_suppliers"],
        }
        cases = {
            "monthly PO": ("search_purchase_orders", "transaction_date", today.replace(day=1), today),
            "PO yearly": ("search_purchase_orders", "transaction_date", today.replace(month=1, day=1), today),
            "annual PO delivery": ("search_purchase_orders", "delivery_date", today.replace(month=1, day=1), today.replace(month=12, day=31)),
            "yearly outstanding PO": ("search_outstanding_purchase_orders", "transaction_date",
                                       today.replace(month=1, day=1), today),
        }
        for prompt, (tool, field, start, end) in cases.items():
            with self.subTest(prompt=prompt):
                route = choose_route("tenant", prompt, [source], [], "")
                self.assertEqual(route["intent"], "live")
                self.assertEqual(route["tool"], tool)
                arguments = route["tool_arguments"]
                self.assertEqual(arguments["date_field"], field)
                self.assertEqual(arguments["start_date"], start.isoformat())
                self.assertEqual(arguments["end_date"], end.isoformat())

        supplier_route = choose_route("tenant", "monthly Born PO", [source], [], "")
        self.assertEqual(supplier_route["intent"], "po_supplier_read")
        self.assertEqual(supplier_route["supplier_query"], "born")
        self.assertEqual(supplier_route["supplier_period_filters"]["date_field"], "transaction_date")

        pending_route = choose_route("tenant", "yearly pending PO", [source], [], "")
        self.assertEqual(pending_route["tool_arguments"]["status"], 2)

    def test_approval_and_ambiguous_outstanding_are_not_shortcut_routed(self):
        for prompt in ("cancel po", "receive po", "po out stand", "po outstanding"):
            with self.subTest(prompt=prompt):
                self.assertIsNone(expand_short_po_prompt(prompt))
        self.assertEqual(expand_short_po_prompt("approve po"), "Show approved purchase orders")
        for prompt in ("approve po", "approve purchase order"):
            with self.subTest(read_only_approved_list=prompt):
                self.assertFalse(is_explicit_po_approval_request(prompt))
                self.assertIsNone(parse_approve_po_target(prompt))
        for prompt in ("approve PO-42", "approve PO PO-42", "อนุมัติ PO-42"):
            with self.subTest(approval_prompt=prompt):
                self.assertTrue(is_explicit_po_approval_request(prompt))
        self.assertFalse(is_explicit_po_approval_request("Show PO-42, do not approve it"))
        for prompt in ("po out stand", "po outstanding", "outstanding po", "Ham po outstanding"):
            with self.subTest(outstanding_prompt=prompt):
                self.assertTrue(is_po_outstanding_request(prompt))
                self.assertIsNone(expand_short_po_prompt(prompt))

    def test_outstanding_po_shortcuts_use_dedicated_read_tool_and_never_fallback_to_products(self):
        source = {"id": "gis-1", "allowed_tools": ["search_outstanding_purchase_orders", "search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Jev must not route this deterministic module query")):
            route = choose_route("tenant", "po outstanding", [source], [], "")
            self.assertEqual(route["intent"], "live")
            self.assertEqual(route["tool"], "search_outstanding_purchase_orders")
            self.assertEqual(route["tool_arguments"], {"limit": 20, "offset": 0})
            supplier_route = choose_route("tenant", "Ham po out stand", [source], [], "")
            self.assertEqual(supplier_route["tool_arguments"]["supplier_query"], "ham")
            self.assertEqual(parse_po_outstanding_supplier("outstanding Ham purchase order"), "ham")

    def test_bare_outstanding_routes_to_po_outstanding_results_without_did_you_mean(self):
        source = {"id": "gis-1", "allowed_tools": ["search_outstanding_purchase_orders", "search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("a known module alias must route directly")):
            for prompt in ("outstanding", "out stand"):
                with self.subTest(prompt=prompt):
                    route = choose_route("tenant", prompt, [source], [], "")
                    self.assertEqual(route["intent"], "live")
                    self.assertEqual(route["tool"], "search_outstanding_purchase_orders")
                    self.assertEqual(route["tool_arguments"], {"limit": 20, "offset": 0})

    def test_ambiguous_short_typo_still_has_clickable_module_suggestions(self):
        source = {"id": "gis-1", "allowed_tools": ["search_outstanding_purchase_orders", "search_purchase_orders"]}
        suggestions = suggest_prompts("op", [source], ["gis:procurement:read"])
        self.assertTrue(suggestions)
        self.assertIn("PO outstanding", suggestions)

    def test_sales_report_menu_prompts_route_before_jev(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["get_sales_report"]}
        prompts = {
            "sales by sku": "sales_by_sku",
            "sku sales": "sales_by_sku",
            "sales by metal": "sales_by_metal",
            "sales by stone": "sales_by_stone",
            "sales by collection": "sales_by_collection",
        }
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Jev must not divert a known GIS report")):
            for prompt, expected in prompts.items():
                with self.subTest(prompt=prompt):
                    route = choose_route("tenant", prompt, [source], [], "")
                    self.assertEqual(route["intent"], "live")
                    self.assertEqual(route["tool"], "get_sales_report")
                    self.assertEqual(route["report_type"], expected)

    def test_period_sales_overviews_route_before_jev_in_both_word_orders(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["get_sales_report"]}
        prompts = (
            "today sales", "sales today", "today sale", "daily sales", "sales daily",
            "weekly sales", "sales weekly", "monthly sales", "sales monthly",
            "quarterly sales", "sales quarterly", "yearly sales", "sales yearly",
            "annual sales", "sales annually", "ยอดขายรายเดือน", "ยอดขายรายปี",
            "sales last month", "this year sales",
            "sales in May", "sales May 2026", "sales พ.ย. 2026", "show all sales in May",
            "latest sales in May", "sales for 2026-12-01 to 2026-12-12", "sales last 10 days",
            "sales from May to June",
            "sales from last month", "sales by last 10 days",
            "ยอดขายวันนี้", "สรุปยอดขายเดือนนี้", "ดูยอดขายวันนี้", "แสดงยอดขายเดือนนี้",
            "May sales", "sales for May",
        )
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("supported Sales prompts must route before Jev")):
            for prompt in prompts:
                with self.subTest(prompt=prompt):
                    self.assertTrue(is_sales_overview_prompt(prompt))
                    route = choose_route("tenant", prompt, [source], [], "")
                    self.assertEqual(route["intent"], "live")
                    self.assertEqual(route["tool"], "get_sales_report")
                    self.assertIn("report_types", route)

    def test_ambiguous_or_invalid_period_sales_prompts_do_not_route_to_sales_reports(self):
        for prompt in (
            "Born May sales", "May necklace sales", "sales last 400 days", "sales from May",
            "sales by May", "by May sales", "sales from today", "sales from 2026-12-12",
            "sales from วันนี้", "sales จาก วันนี้", "sales จาก 2026-12-12",
            "ยอดขายจากพฤษภาคม", "ยอดขายโดยพฤษภาคม",
        ):
            with self.subTest(prompt=prompt):
                self.assertFalse(is_sales_overview_prompt(prompt))
                self.assertIsNone(detect_sales_report_type(prompt))
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["get_sales_report"]}
        for prompt in (
            "sales from May", "sales by May", "by May sales", "sales from today",
            "sales from 2026-12-12", "ยอดขายจากพฤษภาคม", "ยอดขายโดยพฤษภาคม",
            "sales from วันนี้", "sales จาก วันนี้", "sales จาก 2026-12-12",
        ):
            with self.subTest(ambiguous_month_entity=prompt):
                self.assertTrue(requires_period_clarification(prompt, month_after_for_is_period=True))
                route = choose_route("tenant", prompt, [source], [], "")
                self.assertNotEqual(route.get("tool"), "get_sales_report")
                self.assertNotEqual(route["intent"], "live")

    def test_period_sales_prompts_pass_the_expected_date_range_to_gis(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        yesterday = today - timedelta(days=1)
        start_of_month = today.replace(day=1)
        end_of_last_month = start_of_month - timedelta(days=1)
        start_of_last_month = end_of_last_month.replace(day=1)
        cases = {
            "today sales": (today, today),
            "sales today": (today, today),
            "today sale": (today, today),
            "sales yesterday": (yesterday, yesterday),
            "daily sales": (today, today),
            "weekly sales": (today - timedelta(days=today.weekday()), today),
            "monthly sales": (start_of_month, today),
            "sales monthly": (start_of_month, today),
            "quarterly sales": (today.replace(month=((today.month - 1) // 3) * 3 + 1, day=1), today),
            "sales quarterly": (today.replace(month=((today.month - 1) // 3) * 3 + 1, day=1), today),
            "yearly sales": (today.replace(month=1, day=1), today),
            "sales yearly": (today.replace(month=1, day=1), today),
            "annual sales": (today.replace(month=1, day=1), today),
            "sales annually": (today.replace(month=1, day=1), today),
            "sales last month": (start_of_last_month, end_of_last_month),
            "this year sales": (today.replace(month=1, day=1), today),
        }
        for prompt, (start, end) in cases.items():
            with self.subTest(prompt=prompt):
                arguments = sales_report_arguments(prompt, "sales_by_sku")
                self.assertEqual(arguments["start_date"], start.isoformat())
                self.assertEqual(arguments["end_date"], end.isoformat())

        may = sales_report_arguments("sales in May", "sales_by_sku")
        self.assertEqual(may["start_date"], f"{today.year}-05-01")
        self.assertEqual(may["end_date"], f"{today.year}-05-31")
        may_after_for = sales_report_arguments("sales for May", "sales_by_sku")
        self.assertEqual((may_after_for["start_date"], may_after_for["end_date"]),
                         (f"{today.year}-05-01", f"{today.year}-05-31"))
        self.assertNotIn("sku", may_after_for)
        year_month = sales_report_arguments(f"sales May {today.year}", "sales_by_sku")
        self.assertEqual((year_month["start_date"], year_month["end_date"]),
                         (f"{today.year}-05-01", f"{today.year}-05-31"))
        date_range = sales_report_arguments(
            f"sales {today.year}-01-01 to {today.year}-01-10", "sales_by_sku",
        )
        self.assertEqual((date_range["start_date"], date_range["end_date"]),
                         (f"{today.year}-01-01", f"{today.year}-01-10"))

    def test_yearly_period_is_attached_to_every_sales_report_type(self):
        today = datetime.now(ZoneInfo("Asia/Bangkok")).date()
        for report_type in REPORT_TYPES:
            with self.subTest(report_type=report_type):
                arguments = sales_report_arguments("yearly sales", report_type)
                self.assertEqual(arguments["start_date"], today.replace(month=1, day=1).isoformat())
                self.assertEqual(arguments["end_date"], today.isoformat())

    def test_sales_report_shortcut_explains_missing_tool_instead_of_routing_to_chat(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("missing tool must not be hidden by chat")):
            route = choose_route("tenant", "sales by sku", [source], [], "")
        self.assertEqual(route["intent"], "sales_report_unavailable")
        self.assertEqual(route["report_type"], "sales_by_sku")

    def test_outstanding_po_without_mcp_tool_stops_instead_of_searching_jewelry(self):
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Jev must not route unsupported outstanding data")):
            route = choose_route("tenant", "po outstanding", [{"id": "gis-1", "allowed_tools": ["search_products"]}], [], "")
        self.assertEqual(route["intent"], "po_outstanding_unavailable")
        self.assertIsNone(route["tool"])

    def test_bare_po_routes_to_tenant_gis_read_tool_without_jev(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_purchase_orders", "search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("bare module must not call Jev")):
            route = choose_route("tenant", "po", [source], [], "")
        self.assertEqual(route["intent"], "live")
        self.assertEqual(route["tool"], "search_purchase_orders")
        self.assertEqual(route["source_id"], "gis-1")
        self.assertEqual(route["tool_arguments"], {"limit": 20, "offset": 0, "include_lines": True})
        self.assertFalse(route["decision_used"])

    def test_bare_po_without_approved_read_tool_stops_safely(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("do not route to products or Jev")):
            route = choose_route("tenant", "po", [source], [], "")
        self.assertEqual(route["intent"], "po_read_unavailable")
        self.assertIsNone(route["tool"])

    def test_bare_po_requires_a_unique_gis_source(self):
        sources = [
            {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_purchase_orders"]},
            {"id": "gis-2", "integration_key": "gis", "allowed_tools": ["search_purchase_orders"]},
        ]
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("do not guess a tenant source")):
            route = choose_route("tenant", "po", sources, [], "")
        self.assertEqual(route["intent"], "po_read_unavailable")

    def test_named_short_po_routes_to_tenant_supplier_resolution_not_birthday_or_jev(self):
        source = {"id": "gis-1", "integration_key": "gis",
                  "allowed_tools": ["search_suppliers", "search_purchase_orders", "search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("explicit PO prompt must not use Jev")):
            route = choose_route("tenant", "born po", [source], [], "")
        self.assertEqual(route["intent"], "po_supplier_read")
        self.assertEqual(route["supplier_query"], "born")
        self.assertEqual(route["source_id"], "gis-1")
        self.assertIsNone(route["supplier_status"])
        pending = choose_route("tenant", "Born pending PO", [source], [], "")
        self.assertEqual(pending["supplier_query"], "born")
        self.assertEqual(pending["supplier_status"], 2)

    def test_named_short_po_stops_if_required_supplier_search_tool_is_missing(self):
        source = {"id": "gis-1", "integration_key": "gis", "allowed_tools": ["search_purchase_orders"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("do not guess supplier or route to birthday")):
            route = choose_route("tenant", "born po", [source], [], "")
        self.assertEqual(route["intent"], "po_supplier_read_unavailable")

    def test_po_anchor_wins_over_birthday_classifier(self):
        from faroai.gis_permissions import gis_view_module_for_prompt
        self.assertEqual(gis_view_module_for_prompt("born po"), "Inventory")

    def test_short_supplier_resolver_requires_one_gis_identity(self):
        born = {"id": "0123456789abcdef01234567", "name": "Born Jewellery"}
        other = {"id": "1123456789abcdef01234567", "name": "Born & Co."}
        resolved, status = _resolve_short_po_supplier("born", [born])
        self.assertEqual(status, "resolved")
        self.assertEqual(resolved["id"], born["id"])
        resolved, status = _resolve_short_po_supplier("born", [born, other])
        self.assertIsNone(resolved)
        self.assertEqual(status, "ambiguous")
        resolved, status = _resolve_short_po_supplier("born", [])
        self.assertIsNone(resolved)
        self.assertEqual(status, "not_found")

    def test_short_supplier_resolver_accepts_only_unique_name_prefixes(self):
        hamilton = {"id": "0123456789abcdef01234567", "name": "Hamilton Jewelry MFG"}
        other_hamilton = {"id": "1123456789abcdef01234567", "name": "Hamilton Jewelers"}
        resolved, status = _resolve_short_po_supplier("ham", [hamilton])
        self.assertEqual(status, "resolved")
        self.assertEqual(resolved["id"], hamilton["id"])
        resolved, status = _resolve_short_po_supplier("ham jew", [hamilton])
        self.assertEqual(status, "resolved")
        self.assertEqual(resolved["id"], hamilton["id"])
        resolved, status = _resolve_short_po_supplier("ham", [hamilton, other_hamilton])
        self.assertIsNone(resolved)
        self.assertEqual(status, "ambiguous")
        resolved, status = _resolve_short_po_supplier("ha", [hamilton])
        self.assertIsNone(resolved)
        self.assertEqual(status, "not_found")

    def test_birthday_name_collision_and_month_aliases_are_preserved(self):
        self.assertEqual(expand_short_birthday_prompt("Born birthday"), "birthday of Born")
        self.assertEqual(expand_short_birthday_prompt("birthday Born"), "birthday of Born")
        self.assertEqual(expand_short_birthday_prompt("birthday feb"), "Show customers with birthdays in feb")
        self.assertEqual(expand_short_birthday_prompt("born September"), "Show customers with birthdays in September")

    def test_product_price_requires_a_product_name(self):
        self.assertEqual(parse_short_product_price("Bouquet White Gold price"), "Bouquet White Gold")
        self.assertEqual(parse_short_product_price("price of Bouquet White Gold"), "Bouquet White Gold")
        self.assertIsNone(parse_short_product_price("product price"))


if __name__ == "__main__":
    unittest.main()
