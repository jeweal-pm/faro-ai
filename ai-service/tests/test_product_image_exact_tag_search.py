from __future__ import annotations

import unittest
from unittest.mock import patch

from faroai.app import _exact_product_image_tag_candidates, _normalize_product_image_tag_query
from faroai.product_image_indexing import _normalized_image_tag_terms
from faroai.prompt_matching import is_compact_catalog_probe
from faroai.routing import choose_route


class _FakeCursor:
    def __init__(self, rows):
        self.rows = rows
        self.query = ""
        self.params = ()

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params):
        self.query = query
        self.params = params

    def fetchall(self):
        return self.rows


class _FakeConnection:
    def __init__(self, rows):
        self.fake_cursor = _FakeCursor(rows)

    def cursor(self):
        return self.fake_cursor

    def close(self):
        pass


class ProductImageExactTagSearchTests(unittest.TestCase):
    def test_query_normalization_handles_unicode_case_and_whitespace(self):
        self.assertEqual(_normalize_product_image_tag_query("  ＦＡＣＥＴＥＤ\t"), "faceted")
        self.assertEqual(_normalize_product_image_tag_query("faceted."), "faceted")
        self.assertIsNone(_normalize_product_image_tag_query("x" * 65))
        self.assertIsNone(_normalize_product_image_tag_query("one two three four five six seven eight nine"))

    def test_tag_terms_are_normalized_and_deduplicated(self):
        terms = _normalized_image_tag_terms({
            "design_features": [" Faceted  ", "FACETED", "pavé setting"],
            "search_tags": ["pavé   setting", "round brilliant", 4],
        })
        self.assertEqual(terms, ["faceted", "pavé setting", "round brilliant"])

    def test_lookup_is_scoped_to_tenant_and_active_models_and_returns_exact_hits(self):
        rows = [
            {"embedding_model": "amazon/titan-embed-image-v1", "tag_model_id": "google/gemini-2.5-flash",
             "product_id": "product-1", "sku": "R2"},
            {"embedding_model": "amazon/titan-embed-image-v1", "tag_model_id": "google/gemini-2.5-flash",
             "product_id": "product-2", "sku": "CLEO-B1"},
        ]
        connection = _FakeConnection(rows)
        with patch("faroai.app.connection", return_value=connection):
            models, candidates = _exact_product_image_tag_candidates("tenant-a", " Faceted ")

        self.assertEqual(models, ("amazon/titan-embed-image-v1", "google/gemini-2.5-flash"))
        self.assertEqual([item["product_id"] for item in candidates], ["product-1", "product-2"])
        self.assertEqual(connection.fake_cursor.params, ("tenant-a", ["faceted"]))
        self.assertIn("i.tenant_id=%s", connection.fake_cursor.query)
        self.assertIn("i.embedding_model=active_models.embedding_model", connection.fake_cursor.query)
        self.assertIn("i.tag_model_id=active_models.tag_model_id", connection.fake_cursor.query)
        self.assertIn("image_tag_terms @>", connection.fake_cursor.query)

    def test_no_exact_tag_hit_returns_active_models_for_semantic_fallback(self):
        rows = [{"embedding_model": "amazon/titan-embed-image-v1",
                 "tag_model_id": "google/gemini-2.5-flash", "product_id": None, "sku": None}]
        with patch("faroai.app.connection", return_value=_FakeConnection(rows)):
            models, candidates = _exact_product_image_tag_candidates("tenant-a", "faceted")
        self.assertEqual(models, ("amazon/titan-embed-image-v1", "google/gemini-2.5-flash"))
        self.assertEqual(candidates, [])

    def test_compact_catalog_probe_skips_model_routing_round_trip(self):
        source = {"id": "gis-a", "integration_key": "gis", "allowed_tools": ["search_products"]}
        with patch("faroai.routing._route_from_jev", side_effect=AssertionError("Jev should not run")):
            route = choose_route("tenant-a", "faceted", [source], [], "", catalog_probe=True)
        self.assertEqual(route["intent"], "live")
        self.assertEqual(route["source_id"], "gis-a")
        self.assertEqual(route["tool"], "search_products")
        self.assertFalse(route["decision_used"])

    def test_module_typo_is_not_sent_to_the_product_fast_path(self):
        self.assertFalse(is_compact_catalog_probe("op"))
        self.assertTrue(is_compact_catalog_probe("faceted"))


if __name__ == "__main__":
    unittest.main()
