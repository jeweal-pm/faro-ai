BEGIN;

-- Keep a normalized exact-match tag index so short product tag lookups do not
-- need a paid query embedding or a scan through Qdrant's semantic neighbors.
ALTER TABLE tenant_product_image_indexes
    ADD COLUMN IF NOT EXISTS image_tag_terms text[] NOT NULL DEFAULT ARRAY[]::text[];

UPDATE tenant_product_image_indexes AS indexed
SET image_tag_terms = COALESCE((
    SELECT array_agg(DISTINCT normalized.tag)
    FROM (
        SELECT lower(regexp_replace(btrim(tag.value), '[[:space:]]+', ' ', 'g')) AS tag
        FROM jsonb_each(
            CASE WHEN jsonb_typeof(indexed.image_tags) = 'object'
                 THEN indexed.image_tags ELSE '{}'::jsonb END
        ) AS tag_group(key, value)
        CROSS JOIN LATERAL jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(tag_group.value) = 'array'
                 THEN tag_group.value ELSE '[]'::jsonb END
        ) AS tag(value)
        WHERE btrim(tag.value) <> ''
    ) AS normalized
), ARRAY[]::text[]);

CREATE INDEX IF NOT EXISTS idx_product_image_indexes_tag_scope
    ON tenant_product_image_indexes (tenant_id, embedding_model, tag_model_id, indexed_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_image_indexes_tag_terms
    ON tenant_product_image_indexes USING GIN (image_tag_terms);

INSERT INTO schema_migrations(version)
VALUES ('031_product_image_exact_tag_search')
ON CONFLICT DO NOTHING;

COMMIT;
