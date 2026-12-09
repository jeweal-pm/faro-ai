# Exchange transaction lookup

Date: 2026-11-25 (Asia/Bangkok)

## Request

Fix `exchange transactions this month` falling into “Did you mean?” and check all Exchange prompt patterns.

## Findings

- FaroAI lacked a deterministic Exchange route and a structured Exchange result table. The request fell through to generic prompt matching.
- GIS had an existing read-only Exchange report handler but no matching MCP tool. The GIS handler supports date ranges and Exchange order-number search. It does not support customer, cashier, location, SKU, status, reason, receipt, tax, payment adjustment, or register filters.
- The GIS frontend gates the Exchange module with the signed-in GIS user's `pos_exchange.View` permission. Tenant MCP tool approval is an independent authorization check.

## Changes

- Added a read-only GIS MCP tool, `search_exchange_transactions`, with paired date bounds, literal Exchange order-number search, and bounded pagination. The tool returns line rows and transaction totals. Empty results are successful empty results.
- FaroAI now recognizes Exchange requests before generic prompt suggestions, routes supported lookups directly to GIS without Jev, and returns a structured Exchange table in the product discovery UI. It requires both the tool approval and Exchange View permission.
- GIS frontend `/app/faro-test` now reads the structured `exchange_transactions` response and renders its line items in a read-only table using the existing report styling. It no longer shows only the count sentence when structured Exchange data is present. The normalizer limits the displayed page to 100 rows and allowlists bounded scalar fields and pagination values; empty structured results render a clear no-results state. This fixes the reported case where FaroAI returned “Found 4 Exchange transaction(s)” but the GIS page displayed no table.
- Supported deterministic requests include exchange list/recent list, today/yesterday/month/date ranges, a concrete Exchange number, lines/summary for a concrete Exchange number, and transaction count for a date period. Results use pages of up to 100 transactions; a follow-up such as `exchange transactions this month page 2` selects the next page.
- Requests using unsupported filters are intercepted and explained plainly; they are not sent as a different filter and do not fall into “Did you mean?”. Write intents such as create, approve, cancel, or refund are not routed as reads.
- `by receipt` and `ledger` are explicitly unsupported; GIS only searches Exchange order numbers and does not expose receipt/ledger semantics in the reused report endpoint.

## Exchange catalog audit

Checked all 34 patterns in `example-prompt/pos-menu-prompts-500.md` after substituting realistic values. **10 are supported**: patterns 01–05, 10, 14, 17, 19, and 20. **24 are intercepted as unsupported**: patterns 06–09, 11–13, 15–16, 18, 21–34. This is a GIS source capability limit, not proof that matching records do not exist. Do not report zero records for an unsupported filter.

## Verification

- `python3 -m compileall -q ai-service/faroai ai-service/tests/test_exchange_prompts.py` — passed.
- A direct parser audit substituted representative values and checked all 34 catalog patterns — 34 checked, 10 supported, 24 unsupported, 0 classification mismatches.
- Backend focused MCP tests passed: 9 tests, reported by the GIS MCP agent. JavaScript syntax checks passed.
- The full FaroAI unittest module could not run in this local environment because its Python dependencies (including `httpx`) are absent. Backoffice typecheck could not run because `tsc` is absent. No dependencies were installed.
- GIS frontend `git diff --check` passed. Its production build was started but stopped before completion because it reached about 5.3 GB RSS alongside the running dev server; build status is unverified. No browser verification was performed.
- No live GIS query or write, push, or deployment was performed. The local working changes must be deployed/restarted; then refresh the tenant MCP tool list and approve `search_exchange_transactions` before using it.

## Related paths

- FaroAI: `ai-service/faroai/exchange_prompts.py`, `ai-service/faroai/gis_permissions.py`, `ai-service/faroai/routing.py`, `ai-service/faroai/app.py`, `ai-service/tests/test_exchange_prompts.py`, `backoffice/app/actions.ts`, `backoffice/app/discovery-page.tsx`.
- GIS MCP: `jw-gis-backend/src/mcp/exchangeTransactions.js`, `src/mcp/router.js`, `src/mcp/actorAuthorization.js`, `src/mcp/__tests__/exchangeTransactions.test.js`.
- GIS ADR/changelog: `jw-gis-backend/docs/adr/ADR-2026-11-25-mcp-exchange-transaction-search.md` and `jw-gis-backend/docs/changelog/2026-11-25-mcp-exchange-transactions.md` (the GIS repository currently ignores `docs/`).
- Coordination record: `chat_log/team_agent_qa/2026-11-25_2213_gis-exchange-transactions.md`.
