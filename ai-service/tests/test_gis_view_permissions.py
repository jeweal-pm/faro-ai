import asyncio
import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from faroai import app as faroai_app
from faroai.gis_permissions import (
    GIS_VIEW_MODULE_BY_PROMPT_ROUTE,
    authorize_gis_module_view,
    gis_view_module_for_prompt,
)
from faroai.routing import GisTenantContextAuth
from faroai.security import verify_internal_request


PATTERN_FILE = Path(__file__).parents[2] / "example-prompt" / "short-form-prompt-patterns.json"


class GisViewPermissionTests(unittest.TestCase):
    def test_all_300_short_prompts_map_to_their_gis_view_module(self):
        rows = json.loads(PATTERN_FILE.read_text(encoding="utf-8"))
        self.assertEqual(len(rows), 300)
        for row in rows:
            with self.subTest(prompt=row["prompt"]):
                self.assertEqual(gis_view_module_for_prompt(row["prompt"]),
                                 GIS_VIEW_MODULE_BY_PROMPT_ROUTE[row["route"]])

    def test_all_supported_prompts_are_allowed_or_denied_by_the_mapped_view_grant(self):
        rows = json.loads(PATTERN_FILE.read_text(encoding="utf-8"))
        connection = {"integration_key": "gis", "actor_context": "signed.gis-assertion", "allowed_tools": []}
        for row in rows:
            module = GIS_VIEW_MODULE_BY_PROMPT_ROUTE[row["route"]]
            for has_view, expected in ((True, True), (False, False)):
                with self.subTest(prompt=row["prompt"], module=module, has_view=has_view):
                    with patch("faroai.routing.call_approved_mcp_tool", return_value={
                        "success": True,
                        "result": {"authorized": has_view, "module": module},
                    }) as call:
                        self.assertIs(authorize_gis_module_view("tenant-uuid", connection, module), expected)
                        call.assert_called_once()

    def test_preflight_fails_closed_when_assertion_or_mcp_is_missing(self):
        connection = {"integration_key": "gis", "allowed_tools": []}
        with patch("faroai.routing.call_approved_mcp_tool") as call:
            self.assertFalse(authorize_gis_module_view("tenant-uuid", connection, "Inventory"))
            call.assert_not_called()
        connection["actor_context"] = "signed.gis-assertion"
        with patch("faroai.routing.call_approved_mcp_tool", return_value={"success": False, "result": None}):
            self.assertIsNone(authorize_gis_module_view("tenant-uuid", connection, "Inventory"))
        with patch("faroai.routing.call_approved_mcp_tool", return_value={
            "success": True,
            "result": {"authorized": False, "module": "Inventory", "error": "gis_module_authorization_unavailable"},
        }):
            self.assertIsNone(authorize_gis_module_view("tenant-uuid", connection, "Inventory"))
        with patch("faroai.routing.call_approved_mcp_tool", return_value={
            "success": True,
            "result": {"authorized": False, "module": "Inventory", "error": "gis_module_view_required"},
        }):
            self.assertFalse(authorize_gis_module_view("tenant-uuid", connection, "Inventory"))

    def test_denied_chat_is_blocked_before_jev_route_selection(self):
        faroai_app.app.dependency_overrides[verify_internal_request] = lambda: None
        try:
            payload = {
                "tenant_id": "2eacbf44-65c4-4d34-89b4-36625cd7d606",
                "correlation_id": "gis-view-preflight-test",
                "consent": {"ai_chat": True, "ai_improve": False, "ai_training_local": False, "ai_training_shared": False},
                "message": "Ham pending po",
                "provider_candidates": [],
                "mcp_connections": [{
                    "source_id": "2eacbf44-65c4-4d34-89b4-36625cd7d600",
                    "integration_key": "gis",
                    "name": "GIS test",
                    "endpoint_url": "https://gis.example.test/mcp",
                    "api_key": "test-tenant-key",
                    "auth_method": "bearer",
                    "allowed_tools": ["search_purchase_orders"],
                    "actor_context": "eyJpc3MiOiJqd2dpc2JhY2tlbmQiLCJhdWQiOiJmYXJvYWktbWNwIn0.signature_segment",
                }],
            }
            with patch("faroai.app.available_mcp_sources", return_value=[]), \
                    patch("faroai.app.authorize_gis_module_view", return_value=False), \
                    patch("faroai.app.choose_route", side_effect=AssertionError("Jev/model route must not run")) as choose:
                response = TestClient(faroai_app.app).post("/internal/v1/chat", json=payload)
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.json()["detail"], "gis_module_view_required")
            choose.assert_not_called()
        finally:
            faroai_app.app.dependency_overrides.pop(verify_internal_request, None)

    def test_ambiguous_general_prompt_does_not_guess_a_gis_module(self):
        self.assertIsNone(gis_view_module_for_prompt("hello, can you help me?"))
        self.assertEqual(gis_view_module_for_prompt("Find a silver ring for my wife."), "Product")
        self.assertEqual(gis_view_module_for_prompt("Show Ham pending POs"), "Inventory")
        self.assertEqual(gis_view_module_for_prompt("Who has a birthday in February?"), "Customer")
        self.assertEqual(gis_view_module_for_prompt("Sales by SKU"), "Analytical_reports")
        self.assertEqual(gis_view_module_for_prompt("sales by stock aging"), "Analytical_reports")

    def test_pos_appointment_and_zone_use_their_actual_route_permission_modules(self):
        self.assertEqual(gis_view_module_for_prompt("appointments"), "Appointment")
        self.assertEqual(gis_view_module_for_prompt("zones"), "Zone")

    def test_gis_actor_assertion_is_relayed_as_opaque_header(self):
        tenant = "2eacbf44-65c4-4d34-89b4-36625cd7d606"
        assertion = "eyJpc3MiOiJqd2dpc2JhY2tlbmQiLCJhdWQiOiJmYXJvYWktbWNwIn0.signature_segment"
        request = httpx.Request("POST", "https://gis.example.test/mcp", content=b"{}")
        auth = GisTenantContextAuth(tenant, assertion)

        async def sign() -> httpx.Request:
            flow = auth.async_auth_flow(request)
            return await anext(flow)

        with patch("faroai.routing.settings", SimpleNamespace(gis_mcp_context_secret="x" * 48)):
            signed = asyncio.run(sign())
        self.assertEqual(signed.headers["X-FaroAI-GIS-Actor-Context"], assertion)

    def test_malformed_or_oversized_actor_context_fails_closed(self):
        tenant = "2eacbf44-65c4-4d34-89b4-36625cd7d606"
        for assertion in ("not-a-token", "a.b.c", "x" * 2049):
            with self.subTest(assertion_length=len(assertion)):
                with self.assertRaises(ValueError):
                    GisTenantContextAuth(tenant, assertion)


if __name__ == "__main__":
    unittest.main()
