BEGIN;

ALTER TABLE tenant_product_image_reindex_jobs
    DROP CONSTRAINT IF EXISTS tenant_product_image_reindex_jobs_status_check;

ALTER TABLE tenant_product_image_reindex_jobs
    ADD CONSTRAINT tenant_product_image_reindex_jobs_status_check CHECK (status IN (
        'preview_queued', 'previewing', 'ready', 'queued', 'processing',
        'completed', 'partial', 'failed', 'superseded'
    ));

INSERT INTO schema_migrations(version)
VALUES ('027_product_image_reindex_superseded_previews')
ON CONFLICT DO NOTHING;

COMMIT;
