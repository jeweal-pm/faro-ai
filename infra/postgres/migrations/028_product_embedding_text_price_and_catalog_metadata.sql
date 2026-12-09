BEGIN;

-- Product image embedding text has its own provider price limit. The default is
-- fail-closed so an existing provider is not silently authorized for new spend.
ALTER TABLE provider_connections
    ADD COLUMN IF NOT EXISTS max_embedding_input_usd_per_million_tokens numeric(20,12) NOT NULL DEFAULT 0
        CHECK (max_embedding_input_usd_per_million_tokens >= 0 AND max_embedding_input_usd_per_million_tokens <= 10);

-- Persist only the bounded, approved catalog attributes needed to combine
-- product text with an image during resumable indexing. Raw MCP responses,
-- image URLs and provider secrets are not stored here.
ALTER TABLE tenant_product_image_reindex_items
    ADD COLUMN IF NOT EXISTS embedding_text text NOT NULL DEFAULT ''
        CHECK (length(embedding_text) <= 1000);

INSERT INTO schema_migrations(version)
VALUES ('028_product_embedding_text_price_and_catalog_metadata')
ON CONFLICT DO NOTHING;

COMMIT;
