# PO Outstanding short prompt

Date: 2026-11-24 (Asia/Bangkok)

## User issue

On `/app/faro-test`, the compact prompt `po outstanding` was routed into product discovery and returned the generic product verification error.

## Findings and implementation

- The GIS Purchase → PO Outstanding screen means approved purchase orders with approved quantity remaining to receive (`status.po_status = 3` and `po_product_stats.approved.quantity >= 1`). It does not mean pending approval.
- Added the read-only GIS MCP tool `search_outstanding_purchase_orders`, with bounded pagination and optional PO-number, supplier, and location filters. Supplier names/codes resolve exactly inside the authenticated GIS organization; zero or ambiguous matches return no purchase orders and never broaden the query. The tool requires signed actor context and Inventory View permission and cannot approve or receive anything.
- Added deterministic FaroAI routing for `po outstanding`, `po out stand`, and supplier-qualified variants. The route calls only the GIS outstanding tool and skips Jev for this unambiguous module query. If the MCP tool is not allowed or unavailable, FaroAI reports that requirement instead of searching products.
- FaroAI displays a compact read-only summary with PO number, supplier, location, date/delivery date, outstanding quantity, and amount.
- Updated ADR-0065 and the short-form prompt specification with the correct semantics and safety boundary.

## Changed files

FaroAI:

- `ai-service/faroai/short_prompts.py`
- `ai-service/faroai/routing.py`
- `ai-service/faroai/app.py`
- `ai-service/tests/test_short_prompt_patterns.py`
- `gateway/src/admin.ts`
- `example-prompt/short-form-prompt-patterns.json`
- `example-prompt/short-form-prompt-patterns.md`
- `documents/adr/0065-safe-short-form-read-prompts.md`
- `documents/spec/short-form-read-prompts.md`

GIS backend/MCP:

- `src/mcp/purchaseOrder.js`
- `src/mcp/purchaseOrderSchema.js`
- `src/mcp/router.js`
- `src/mcp/__tests__/outstandingPurchaseOrders.test.js`
- `docs/changelog/2026-11-24-mcp-outstanding-purchase-orders.md` (repo ignores `docs/changelog/`)
- `chat_log/team_agent_qa/2026-11-24-115306-gis-mcp-outstanding-po.md`

## Verification and limits

- Python syntax checks passed for changed FaroAI Python files.
- Five isolated outstanding-prompt parser cases passed.
- GIS MCP role reported `node --check`, three focused Jest tests, and `git diff --check` passed.
- The FaroAI unittest module could not import in this host because `httpx` is not installed in the system Python. Dependencies were not installed, and no cache was downloaded.
- No live PO data query, GIS write, commit, or production deployment was performed. Only read-only MCP `tools/list` checks were made.

## Follow-up after user reported it still routed to product search

- Confirmed the running local FaroAI API/AI-service containers had been built before this routing change. Rebuilt only `api` and `ai-service` with `docker compose up -d --build api ai-service`; no volumes or cache were pruned. Compose recreated the FaroAI Postgres, Redis, and Qdrant containers with their existing volumes; all services returned healthy.
- Verified the current local GIS MCP endpoint and the configured ngrok endpoint both return HTTP 200 from `tools/list` and include `search_outstanding_purchase_orders` (36 tools on each endpoint).
- FaroAI's local tenant connection cache still had only 33 discovered/allowed tools for JOKEAI, KT, and demo3. The platform's `mcp_new_tool_default` is `all_discovered`, so a successful **Test connection** in FaroAI Backoffice will discover and enable newly added tools under the configured default. The attempted local root login was rejected, so no tenant MCP configuration was changed.
- The short prompt route was verified inside the rebuilt AI-service container: without the new tool it returns the explicit unavailable intent; with the tool it routes to `search_outstanding_purchase_orders` and does not invoke Jev or product search.
- Live PO records were not queried. The remaining activation is to open the relevant GIS connection in FAROAI Backoffice, click **Test connection**, then retry `po outstanding` at `/app/faro-test?farotest=true`.
- Disk check before rebuild showed 74 GB available. No cache/image pruning was performed.

## Activation needed

Enable `search_outstanding_purchase_orders` in the tenant's GIS MCP allowed-tool list, then refresh/reconnect the GIS MCP connection so FaroAI receives the updated tool list. The changed FAROAI and GIS MCP services must be restarted/rebuilt or deployed before the running pages can use the implementation.

## Verification scope clarification — 2026-11-24

The “300 prompt patterns” catalog was checked by offline unit tests for prompt parsing/routing and GIS module-permission mapping. Permission calls in the all-pattern permission test are mocked; these tests do not send 300 requests to GIS MCP, Jev, or tenant data, and do not prove 300 end-to-end searches return correct records. The earlier phrasing could be read as live verification and was too broad. The screenshot supplied afterward appears to show a successful GIS MCP result for the single `po outstanding` prompt; it does not validate the rest of the catalog.
