BEGIN;

-- Visual tagging is a separate paid inference step from vector embedding.
-- It has independent, fail-closed token caps and a platform-selected model.
ALTER TABLE provider_connections
    ADD COLUMN IF NOT EXISTS max_product_image_tag_input_usd_per_million_tokens numeric(20,12) NOT NULL DEFAULT 0
        CHECK (max_product_image_tag_input_usd_per_million_tokens BETWEEN 0 AND 10),
    ADD COLUMN IF NOT EXISTS max_product_image_tag_output_usd_per_million_tokens numeric(20,12) NOT NULL DEFAULT 0
        CHECK (max_product_image_tag_output_usd_per_million_tokens BETWEEN 0 AND 10);

ALTER TABLE tenant_product_image_reindex_jobs
    ADD COLUMN IF NOT EXISTS tag_model_id text
        CHECK (tag_model_id IS NULL OR length(tag_model_id) BETWEEN 1 AND 160);

ALTER TABLE tenant_product_image_reindex_items
    ADD COLUMN IF NOT EXISTS image_tags jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE tenant_product_image_indexes
    ADD COLUMN IF NOT EXISTS tag_model_id text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS image_tags jsonb NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO schema_migrations(version)
VALUES ('030_product_image_visual_tags')
ON CONFLICT DO NOTHING;

COMMIT;
