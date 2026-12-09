BEGIN;

ALTER TABLE tenant_product_image_reindex_jobs
    ADD COLUMN IF NOT EXISTS lease_owner text,
    ADD COLUMN IF NOT EXISTS lease_until timestamptz;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='tenant_product_image_reindex_items' AND column_name='image_url'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='tenant_product_image_reindex_items' AND column_name='image_path'
    ) THEN
        ALTER TABLE tenant_product_image_reindex_items RENAME COLUMN image_url TO image_path;
    END IF;
END $$;

INSERT INTO schema_migrations(version)
VALUES ('026_product_image_reindex_worker_leases')
ON CONFLICT DO NOTHING;

COMMIT;
