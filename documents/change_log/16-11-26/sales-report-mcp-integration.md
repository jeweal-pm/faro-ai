# FaroAI GIS Sales Reports integration

- **Date:** 16-11-2026 (Asia/Bangkok)
- **Status:** Code and UI implementation complete; deployment, MCP allow-list activation, and live tenant verification remain pending.
- **Decision record:** [ADR-0064](../../adr/0064-tenant-scoped-gis-sales-reports.md)
- **Implementation contract:** [Tenant-scoped GIS sales reports spec](../../spec/tenant-scoped-gis-sales-reports.md)

## Request

Expose the ten read-only GIS Admin Reports menus through FaroAI MCP, add compact Thai/English prompts alongside the provided bilingual prompt library, and keep a handoff checkpoint for another AI.

## Menu/API discovery

The `jw-gis-frontend` report menu maps to the existing tenant-scoped GIS report handlers:

| UI menu | Existing API handler | MCP report type |
|---|---|---|
| Sales by SKU | `Inventory/reports/salesBySKU` | `sales_by_sku` |
| Sales by Metal | `salesByMetal` | `sales_by_metal` |
| Sales by Metal & Stone | `salesByMetalStone` | `sales_by_metal_and_stone` |
| Sales by Stone | `salesByStone` | `sales_by_stone` |
| Sales by Size | `salesBySize` | `sales_by_size` |
| Sales by Collection | `salesByCollection` | `sales_by_collection` |
| Sales by Style | `salesByStyle` | `sales_by_style` |
| Sales by Salesperson | `salesBySalesperson` | `sales_by_salesperson` |
| Sales by Item | `salesByItem` | `sales_by_item` |
| Sales by Stock Aging | `salesByStockAging` | `sales_by_stock_aging` |

The GIS report UI is gated by `Analytical_reports`, but the HTTP handlers do not perform that per-user permission check. The MCP service runs as a tenant-scoped service identity, so current controls are FaroAI tenant scope `gis:sales_reports:read` plus the tenant's saved MCP `allowed_tools` entry. Do not describe this as equivalent to each GIS user's Analytical Reports role.

## FaroAI changes

- Added `ai-service/faroai/sales_reports.py` for bilingual report intent aliases, Thai/English report-period parsing, a bounded default page of 25, and explicit/low-ambiguity single-axis filters. Report-name words are not treated as filter values.
- Fixed parser behavior discovered during smoke verification: “Sales by SKU this month” had parsed `this month` as a SKU; “Metal & Stone” had parsed “and stone” as a metal; unlabelled `for <value>` filters could include dates. The parser now keeps those arguments separate and recognizes today/current and prior month, week, year-to-date, quarter, and ISO date-range inputs.
- Routed eligible report requests to the approved `get_sales_report` tool. Jev may select an available report tool, but cannot grant scope or bypass per-tenant `allowed_tools`.
- Added `gis:sales_reports:read` to tenant app-credential scope validation and the Backoffice credentials UI. Authenticated FaroAI browser sessions include the read scope; external app keys must explicitly request it.
- Bounded MCP report rows/fields in Python and again in Backoffice server actions. Added a responsive table renderer for structured report rows, totals, pagination and the empty state; product cards remain unchanged.
- Added compact Thai and English examples for each of the ten menus to `example-prompt/sales-report-promt.md`.

### FaroAI files changed

- `ai-service/faroai/sales_reports.py` (new)
- `ai-service/faroai/app.py`
- `ai-service/faroai/routing.py`
- `gateway/src/index.ts`
- `gateway/src/admin.ts`
- `backoffice/app/actions.ts`
- `backoffice/app/discovery-page.tsx`
- `backoffice/app/globals.css`
- `backoffice/app/tenant/FaroAIApiCredentials.tsx`
- `example-prompt/sales-report-promt.md`
- `chat_log/2026-11-16-sales-report-mcp-handoff.md`
- `chat_log/team_agent_qa/2026-11-16-0931-gis-sales-report-tool-contract.md`

## GIS repository changes and rollout checks

- `jw-gis-backend` branch `mcp-server`: GIS MCP agent added `get_sales_report`, restricted to the ten report types, existing tenant-scoped handlers, report-specific input fields, page max 10,000 / limit max 100, escaped search input, date/ObjectId validation, and structured output. Source files are `src/mcp/router.js` and new `src/mcp/salesReports.js`. Its repo changelog is `docs/changelog/2026-11-16-mcp-sales-reports.md` (backend `.gitignore` ignores `docs/`). No live database calls, tests, push or deploy were performed.
- Added optional `location_names` to the GIS MCP contract, separate from ObjectId-only `location`. GIS resolves exact case-insensitive active tenant `name`/`code` matches with a maximum-two query and fails closed on zero or multiple matches. FaroAI passes natural-language branch names only as `location_names`.
- The GIS `faroai-chat` API proxy was inspected and preserves the full successful FaroAI result object under `{code: 200, data: ...}`, including `data.sales_report`; no GIS backend chat-proxy bridge change was needed.
- The GIS `/app/faro-test` page is a separate React implementation, not an embed of standalone FaroAI. Scoped table support for `data.sales_report` is implemented without changing the product-card rendering.
- GIS frontend changes: `/home/joke/dev/jw-gis-frontend/src/pos/catalog/faroTest/FaroTestPage.js` and `FaroTestPage.scss`; change note: `documents/change_log/16-11-26/gis-faro-test-sales-report-ui.md`.

## Security and limits

- Report calls remain read-only and do not grant any GIS write tool.
- Tool invocation requires both tenant app scope `gis:sales_reports:read` and `get_sales_report` in that tenant MCP source's `allowed_tools`.
- Tenant selection is signed context handled by GIS MCP; no tenant/database identifier is user-selectable in the report payload.
- GIS controller still does not enforce per-user `Analytical_reports` authorization for service-identity MCP requests. This is a known authorization gap requiring GIS team decision before broad production enablement.
- The supplied 300-prompt collection includes forecasts, comparisons, causal questions and cross-report aggregations beyond a single report endpoint. This implementation does not invent or model-generate unsupported analytics; unsupported operations need explicit handling or additional GIS report capabilities.
- No real GIS MCP request / production report data was tested. End-to-end results remain unverified until the GIS backend, FaroAI, and GIS frontend changes are deployed, `get_sales_report` is enabled in the tenant MCP allow-list, and the tenant authorization includes `gis:sales_reports:read`.

## Verification performed

- `python3 -m py_compile` passed for FaroAI `app.py`, `routing.py`, `sales_reports.py`.
- Gateway `pnpm run typecheck` passed.
- GIS backend `node --check` passed for `src/mcp/router.js` and `src/mcp/salesReports.js`.
- An inline parser smoke check mapped all ten English/Thai menu prompts to the intended report type and confirmed date/filter examples; no test suite or live GIS calls were run.
- `git diff --check` passed for the changed FaroAI paths after preserving the existing mixed line endings in `gateway/src/admin.ts`.
- GIS frontend focused ESLint passed for `FaroTestPage.js`; `pnpm run build` completed with existing repository-wide ESLint warnings. The existing dirty `.env` was not modified; a repository-wide whitespace warning was limited to pre-existing content there.
- Backoffice typecheck could not run because `backoffice/node_modules/.bin/tsc` is absent. Dependencies were not installed.

## Next safe steps

1. Deploy the GIS backend MCP tool, FaroAI services, and GIS frontend changes using the approved deployment process.
2. Refresh/reconnect the tenant GIS MCP source, enable `get_sales_report` in `allowed_tools`, and grant `gis:sales_reports:read` to external app credentials that need report access.
3. Verify live data for every report type, empty results, periods, explicit filters, and missing/ambiguous location handling. Do not use production write tools.
4. Resolve the known per-user `Analytical_reports` authorization gap with the GIS team before broad production access; current scopes/allow-list are tenant-level.
5. Do not push or deploy unless the user requests it.
