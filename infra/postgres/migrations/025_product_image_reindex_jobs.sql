BEGIN;

CREATE TABLE IF NOT EXISTS tenant_product_image_reindex_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    status text NOT NULL CHECK (status IN (
        'preview_queued', 'previewing', 'ready', 'queued', 'processing',
        'completed', 'partial', 'failed'
    )),
    embedding_model text NOT NULL,
    vector_dimension integer NOT NULL DEFAULT 1024 CHECK (vector_dimension = 1024),
    scanned_products bigint NOT NULL DEFAULT 0 CHECK (scanned_products >= 0),
    eligible_images bigint NOT NULL DEFAULT 0 CHECK (eligible_images >= 0),
    current_images bigint NOT NULL DEFAULT 0 CHECK (current_images >= 0),
    missing_images bigint NOT NULL DEFAULT 0 CHECK (missing_images >= 0),
    invalid_images bigint NOT NULL DEFAULT 0 CHECK (invalid_images >= 0),
    completed_images bigint NOT NULL DEFAULT 0 CHECK (completed_images >= 0),
    failed_images bigint NOT NULL DEFAULT 0 CHECK (failed_images >= 0),
    reserved_credits bigint NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
    next_cursor text,
    created_by_email text NOT NULL,
    correlation_id text NOT NULL,
    error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    finished_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_image_reindex_jobs_worker
    ON tenant_product_image_reindex_jobs (status, created_at)
    WHERE status IN ('preview_queued', 'previewing', 'queued', 'processing');
CREATE INDEX IF NOT EXISTS idx_product_image_reindex_jobs_tenant_created
    ON tenant_product_image_reindex_jobs (tenant_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_image_reindex_one_active_job_per_tenant
    ON tenant_product_image_reindex_jobs (tenant_id)
    WHERE status IN ('preview_queued', 'previewing', 'ready', 'queued', 'processing');

CREATE TABLE IF NOT EXISTS tenant_product_image_reindex_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    job_id uuid NOT NULL REFERENCES tenant_product_image_reindex_jobs(id) ON DELETE CASCADE,
    product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 200),
    sku text NOT NULL DEFAULT '' CHECK (length(sku) <= 120),
    image_version text NOT NULL CHECK (length(image_version) BETWEEN 1 AND 200),
    image_url text NOT NULL CHECK (length(image_url) BETWEEN 1 AND 1000),
    status text NOT NULL CHECK (status IN ('eligible', 'current', 'queued', 'embedding', 'completed', 'failed')),
    inference_attempts integer NOT NULL DEFAULT 0 CHECK (inference_attempts >= 0),
    error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, job_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_image_reindex_items_pending
    ON tenant_product_image_reindex_items (tenant_id, job_id, status, created_at);

CREATE TABLE IF NOT EXISTS tenant_product_image_indexes (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 200),
    sku text NOT NULL DEFAULT '' CHECK (length(sku) <= 120),
    image_version text NOT NULL CHECK (length(image_version) BETWEEN 1 AND 200),
    embedding_model text NOT NULL,
    vector_collection text NOT NULL,
    vector_point_id uuid NOT NULL,
    indexed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, product_id, embedding_model)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON
    tenant_product_image_reindex_jobs,
    tenant_product_image_reindex_items,
    tenant_product_image_indexes
    TO faroai;

INSERT INTO schema_migrations(version)
VALUES ('025_product_image_reindex_jobs')
ON CONFLICT DO NOTHING;

COMMIT;
