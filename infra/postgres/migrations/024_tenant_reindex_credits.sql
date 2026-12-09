BEGIN;

-- Image reindex quota is deliberately separate from model-request credits.
CREATE TABLE IF NOT EXISTS tenant_reindex_credit_accounts (
    tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    available_credits bigint NOT NULL DEFAULT 0 CHECK (available_credits >= 0),
    reserved_credits bigint NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
    consumed_credits bigint NOT NULL DEFAULT 0 CHECK (consumed_credits >= 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO tenant_reindex_credit_accounts (tenant_id)
SELECT id FROM tenants
ON CONFLICT (tenant_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS tenant_reindex_credit_ledger (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_type text NOT NULL CHECK (entry_type IN ('grant', 'adjustment', 'reserve', 'charge', 'release', 'reconciliation')),
    available_delta bigint NOT NULL DEFAULT 0,
    reserved_delta bigint NOT NULL DEFAULT 0,
    consumed_delta bigint NOT NULL DEFAULT 0,
    reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
    actor_email text NOT NULL,
    correlation_id text NOT NULL,
    idempotency_key text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (available_delta <> 0 OR reserved_delta <> 0 OR consumed_delta <> 0),
    CHECK (idempotency_key IS NULL OR length(idempotency_key) BETWEEN 1 AND 200),
    CHECK (
        (entry_type = 'grant' AND available_delta > 0 AND reserved_delta = 0 AND consumed_delta = 0)
        OR (entry_type = 'adjustment' AND available_delta <> 0 AND reserved_delta = 0 AND consumed_delta = 0)
        OR (entry_type = 'reserve' AND available_delta < 0 AND reserved_delta = -available_delta AND consumed_delta = 0)
        OR (entry_type = 'charge' AND available_delta = 0 AND reserved_delta < 0 AND consumed_delta = -reserved_delta)
        OR (entry_type = 'release' AND available_delta > 0 AND reserved_delta = -available_delta AND consumed_delta = 0)
        OR (entry_type = 'reconciliation' AND (available_delta <> 0 OR reserved_delta <> 0 OR consumed_delta <> 0))
    ),
    UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_reindex_credit_ledger_tenant_created
    ON tenant_reindex_credit_ledger (tenant_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE
    ON tenant_reindex_credit_accounts TO faroai;
GRANT SELECT, INSERT
    ON tenant_reindex_credit_ledger TO faroai;

INSERT INTO schema_migrations(version)
VALUES ('024_tenant_reindex_credits')
ON CONFLICT DO NOTHING;

COMMIT;
