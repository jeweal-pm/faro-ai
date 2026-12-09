import unittest
from types import SimpleNamespace
from unittest.mock import patch

import httpx

from faroai import routing


class McpSearchRetryTests(unittest.TestCase):
    def setUp(self):
        self.source = {
            "id": "gis-test",
            "endpoint_url": "https://gis.example.test/mcp",
            "api_key": "test-key",
            "auth_method": "x-api-key",
            "allowed_tools": ["search_products"],
        }
        self.valid_result = SimpleNamespace(
            isError=False,
            structuredContent={
                "products": [{"id": "product-1", "name": "Emerald Pendant", "sku": "P-1"}],
                "applied_filters": {},
                "unmatched_filters": [],
            },
            content=[],
        )

    def test_read_only_product_search_retries_after_connection_failure(self):
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", side_effect=[
                 httpx.ConnectError("temporary connection reset"),
                 (self.valid_result, {"item"}),
             ]) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            result = routing.call_live_tool(
                "tenant-test", self.source, "search_products", "pendant", "en", {"item": "Pendant"}
            )

        self.assertTrue(result["success"])
        self.assertTrue(result["products_valid"])
        self.assertEqual(len(result["products"]), 1)
        self.assertEqual(call_mcp.call_count, 2)
        sleep.assert_called_once_with(0.35)

    def test_read_only_product_search_uses_bounded_backoff_for_multiple_transient_failures(self):
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", side_effect=[
                 httpx.ConnectError("temporary connection reset"),
                 httpx.ConnectError("temporary connection reset"),
                 httpx.ConnectError("temporary connection reset"),
                 (self.valid_result, {"item"}),
             ]) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            result = routing.call_live_tool(
                "tenant-test", self.source, "search_products", "pendant", "en", {"item": "Pendant"}
            )

        self.assertTrue(result["success"])
        self.assertTrue(result["products_valid"])
        self.assertEqual(call_mcp.call_count, 4)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.35, 0.8, 1.5])

    def test_mcp_tool_error_is_not_retried(self):
        tool_error = SimpleNamespace(isError=True, structuredContent=None, content=[])
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", return_value=(tool_error, set())) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            result = routing.call_live_tool(
                "tenant-test", self.source, "search_products", "pendant", "en", {"item": "Pendant"}
            )

        self.assertFalse(result["success"])
        self.assertFalse(result["products_valid"])
        call_mcp.assert_called_once()
        sleep.assert_not_called()

    def test_write_tool_is_not_retried(self):
        source = {**self.source, "allowed_tools": ["create_purchase_order"]}
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", side_effect=httpx.ConnectError("offline")) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            result = routing.call_live_tool(
                "tenant-test", source, "create_purchase_order", "", "en"
            )

        self.assertFalse(result["success"])
        call_mcp.assert_called_once()
        sleep.assert_not_called()

    def test_read_only_po_search_retries_after_connection_failure(self):
        source = {**self.source, "allowed_tools": ["search_purchase_orders"]}
        payload = {
            "total": 1,
            "purchase_orders": [{
                "po_no": "PO-002", "status": {"code": 2, "name": "pending_approval"},
                "line_count": 0, "lines": [], "details_complete": True,
            }],
        }
        result_block = SimpleNamespace(type="text", text=__import__("json").dumps(payload))
        result = SimpleNamespace(isError=False, structuredContent=None, content=[result_block])
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", side_effect=[
                 httpx.ConnectError("temporary connection reset"), (result, set()),
             ]) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            output = routing.call_live_tool(
                "tenant-test", source, "search_purchase_orders", "po", "en",
                tool_arguments={"limit": 20, "offset": 0, "include_lines": True},
            )

        self.assertTrue(output["success"])
        self.assertEqual(output["purchase_orders"]["total"], 1)
        self.assertEqual(output["purchase_orders"]["rows"][0]["po_no"], "PO-002")
        self.assertEqual(call_mcp.call_count, 2)
        sleep.assert_called_once_with(0.35)

    def test_authorization_read_is_retried_with_bounded_backoff(self):
        connection = {**self.source, "allowed_tools": ["authorize_gis_module_view"]}
        success = {"authorized": True, "module": "Inventory"}
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp_operation", side_effect=[
                 httpx.ConnectError("temporary connection reset"),
                 httpx.ConnectError("temporary connection reset"),
                 (SimpleNamespace(isError=False, structuredContent=success, content=[])),
             ]) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            result = routing.call_approved_mcp_tool(
                "tenant-test", connection, "authorize_gis_module_view",
                {"module": "Inventory"}, {"authorize_gis_module_view"},
            )

        self.assertTrue(result["success"])
        self.assertEqual(result["result"], success)
        self.assertEqual(call_mcp.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.35, 0.8])

    def test_transient_read_only_tool_error_retries_but_does_not_expose_error_text(self):
        source = {**self.source, "allowed_tools": ["search_purchase_orders"]}
        transient = SimpleNamespace(
            isError=True,
            structuredContent={"error": "GIS database connection is unavailable"},
            content=[],
        )
        payload = {"total": 0, "purchase_orders": []}
        result_block = SimpleNamespace(type="text", text=__import__("json").dumps(payload))
        success = SimpleNamespace(isError=False, structuredContent=None, content=[result_block])
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", side_effect=[(transient, set()), (success, set())]) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            output = routing.call_live_tool(
                "tenant-test", source, "search_purchase_orders", "po", "en",
                tool_arguments={"limit": 20, "offset": 0, "include_lines": True},
            )

        self.assertTrue(output["success"])
        self.assertEqual(output["purchase_orders"]["total"], 0)
        self.assertEqual(call_mcp.call_count, 2)
        sleep.assert_called_once_with(0.35)

    def test_terminal_mcp_error_is_not_retried_or_returned_verbatim(self):
        source = {**self.source, "allowed_tools": ["search_purchase_orders"]}
        terminal = SimpleNamespace(
            isError=True,
            structuredContent={"error": "unexpected database detail with private data"},
            content=[],
        )
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", return_value=(terminal, set())) as call_mcp, \
             patch.object(routing.time, "sleep") as sleep:
            output = routing.call_live_tool(
                "tenant-test", source, "search_purchase_orders", "po", "en",
                tool_arguments={"limit": 20, "offset": 0, "include_lines": True},
            )

        self.assertFalse(output["success"])
        self.assertEqual(output["error"], "mcp_tool_error")
        self.assertIsNone(output["purchase_orders"])
        self.assertNotIn("private data", str(output))
        call_mcp.assert_called_once()
        sleep.assert_not_called()

    def test_purchase_order_search_returns_bounded_structured_rows(self):
        source = {**self.source, "allowed_tools": ["search_purchase_orders"]}
        payload = {
            "total": 1,
            "offset": 0,
            "limit": 20,
            "purchase_orders": [{
                "po_no": "PO-001",
                "supplier_id": "supplier-id",
                "location_id": "location-id",
                "status": {"code": 2, "name": "pending_approval"},
                "line_count": 1,
                "details_complete": True,
                "purchase_order": {
                    "po_no": "PO-001",
                    "transaction_date": "2026-11-24",
                    "delivery_date": "2026-12-01",
                    "status": {"code": 2, "name": "pending_approval"},
                    "totals": {"ordered": {"price": 1250}},
                },
                "lines": [{"name": "Gold ring", "SKU": "R-1", "ordered_quantity": 1,
                           "unit_price": 1250, "line_total": 1250}],
            }],
        }
        result_block = SimpleNamespace(type="text", text=__import__("json").dumps(payload))
        result = SimpleNamespace(isError=False, structuredContent=None, content=[result_block])
        with patch.object(routing, "validate_mcp_endpoint"), \
             patch.object(routing, "_call_streamable_mcp", return_value=(result, set())) as call_mcp:
            output = routing.call_live_tool(
                "tenant-test", source, "search_purchase_orders", "po", "en",
                tool_arguments={"limit": 20, "offset": 0, "include_lines": True},
            )

        self.assertTrue(output["success"])
        self.assertEqual(output["purchase_orders"]["total"], 1)
        row = output["purchase_orders"]["rows"][0]
        self.assertEqual(row["po_no"], "PO-001")
        self.assertEqual(row["status"]["code"], 2)
        self.assertEqual(row["total_amount"], 1250)
        self.assertEqual(row["lines"][0]["name"], "Gold ring")
        call_mcp.assert_called_once()


if __name__ == "__main__":
    unittest.main()
