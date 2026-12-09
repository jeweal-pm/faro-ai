BEGIN;

ALTER TABLE tenant_product_image_reindex_jobs
    ADD COLUMN IF NOT EXISTS started_by_email text;

INSERT INTO schema_migrations(version)
VALUES ('029_product_image_reindex_started_by')
ON CONFLICT DO NOTHING;

COMMIT;
