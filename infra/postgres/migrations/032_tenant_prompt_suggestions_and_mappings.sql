BEGIN;

CREATE TABLE IF NOT EXISTS prompt_suggestion_catalog (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    module_key text NOT NULL CHECK (length(module_key) BETWEEN 1 AND 80),
    prompt text NOT NULL CHECK (length(prompt) BETWEEN 1 AND 200),
    match_terms text[] NOT NULL DEFAULT '{}',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (module_key, prompt)
);

CREATE TABLE IF NOT EXISTS tenant_prompt_suggestion_dismissals (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    suggestion_id uuid NOT NULL REFERENCES prompt_suggestion_catalog(id) ON DELETE CASCADE,
    dismissed_by_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, suggestion_id)
);

CREATE TABLE IF NOT EXISTS prompt_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_phrase text NOT NULL CHECK (length(source_phrase) BETWEEN 2 AND 120),
    normalized_source_phrase text NOT NULL UNIQUE CHECK (length(normalized_source_phrase) BETWEEN 2 AND 120),
    module_key text NOT NULL CHECK (length(module_key) BETWEEN 1 AND 80),
    target_type text NOT NULL CHECK (target_type IN ('prompt', 'mcp_tool', 'base_skill')),
    target_ref text NOT NULL DEFAULT '' CHECK (length(target_ref) <= 120),
    target_prompt text NOT NULL CHECK (length(target_prompt) BETWEEN 1 AND 300),
    parameters jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(parameters) = 'object'),
    active boolean NOT NULL DEFAULT true,
    created_by_email text NOT NULL,
    updated_by_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prompt_suggestion_catalog_active_module
    ON prompt_suggestion_catalog (module_key, prompt) WHERE active;
CREATE INDEX IF NOT EXISTS idx_prompt_mappings_active_module
    ON prompt_mappings (module_key, normalized_source_phrase) WHERE active;

INSERT INTO prompt_suggestion_catalog (module_key, prompt, match_terms) VALUES
('products', 'Find rings', ARRAY['ring','rings','find rings','search rings','jewelry','jewellery']),
('products', 'Find diamond rings', ARRAY['diamond','diamonds','diamond ring','diamond rings']),
('products', 'Find gold jewelry', ARRAY['gold','gold jewelry','gold jewellery']),
('purchase_orders', 'Purchase orders', ARRAY['po','purchase order','purchase orders','orders']),
('purchase_orders', 'PO outstanding', ARRAY['outstanding','outstanding po','open po','unreceived po']),
('purchase_orders', 'Pending PO', ARRAY['pending po','po pending','unapproved po']),
('purchase_orders', 'Approved PO', ARRAY['approved po','po approved']),
('purchase_orders', 'Completed PO', ARRAY['completed po','po completed']),
('sales', 'Sales overview', ARRAY['sales','sale','sales report','report']),
('sales', 'Sales by Location', ARRAY['location sales','sales location']),
('sales', 'Sales by SKU', ARRAY['sku sales','sales sku']),
('sales', 'Sales by Metal', ARRAY['metal sales','sales metal']),
('sales', 'Sales by Metal & Stone', ARRAY['metal stone sales','sales metal stone']),
('sales', 'Sales by Stone', ARRAY['stone sales','sales stone','gemstone sales']),
('sales', 'Sales by Size', ARRAY['size sales','sales size']),
('sales', 'Sales by Collection', ARRAY['collection sales','sales collection']),
('sales', 'Sales by Style', ARRAY['style sales','sales style']),
('sales', 'Sales by Salesperson', ARRAY['salesperson sales','sales person sales']),
('sales', 'Sales by Item', ARRAY['item sales','sales item']),
('sales', 'Sales by Stock Aging', ARRAY['stock aging','inventory aging','sales stock aging']),
('pos', 'POS transactions', ARRAY['pos','pos transaction','pos transactions','receipts']),
('custom_orders', 'Custom orders', ARRAY['custom order','custom orders','made to order']),
('exchange', 'Exchange transactions', ARRAY['exchange','exchanges','exchange transaction','exchange transactions']),
('refunds', 'Refunds', ARRAY['refund','refunds','refund transaction']),
('reservations', 'Reservations', ARRAY['reserve','reservation','reservations']),
('inventory_receiving', 'Inventory receipts', ARRAY['receive','receiving','inventory receipt','inventory receipts']),
('repairs', 'Repair orders', ARRAY['repair','repairs','repair order','repair orders']),
('wishlists', 'Wishlists', ARRAY['wishlist','wishlists','customer wishlist']),
('customers', 'Customer birthdays this month', ARRAY['birthday','birthdays','customer birthday','customer birthdays']),
('customers', 'Customer transaction history', ARRAY['customer transaction','customer transactions','customer history']),
('quotations', 'Quotations', ARRAY['quotation','quotations','quote']),
('gift_cards', 'Gift cards', ARRAY['gift card','gift cards']),
('appointments', 'Appointments', ARRAY['appointment','appointments','schedule']),
('location_zones', 'Location zones', ARRAY['zone','zones','location zone','location zones']),
('inventory', 'Inventory stock', ARRAY['inventory','stock','quickview','stock level']),
('knowledge', 'Search approved knowledge', ARRAY['knowledge','faq','policy','how to'])
ON CONFLICT (module_key, prompt) DO UPDATE
SET match_terms = EXCLUDED.match_terms, active = true, updated_at = now();

INSERT INTO schema_migrations(version)
VALUES ('032_tenant_prompt_suggestions_and_mappings')
ON CONFLICT DO NOTHING;

GRANT SELECT, INSERT, UPDATE, DELETE ON prompt_suggestion_catalog TO faroai;
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_prompt_suggestion_dismissals TO faroai;
GRANT SELECT, INSERT, UPDATE, DELETE ON prompt_mappings TO faroai;

COMMIT;
