# Tenant-scoped GIS sales reports through FaroAI

- **Status:** Initial implementation
- **Date:** 2026-11-16
- **Related ADR:** [ADR-0064](../adr/0064-tenant-scoped-gis-sales-reports.md)

## Goal

Allow an authenticated FaroAI tenant to request one of the ten existing GIS report menus in Thai or English, fetch verified data through that tenant's approved GIS MCP connection, and view it in a readable table.

## Supported report types

| GIS menu | MCP `report_type` | GIS handler |
|---|---|---|
| Sales by SKU | `sales_by_sku` | `salesBySKU` |
| Sales by Metal | `sales_by_metal` | `salesByMetal` |
| Sales by Metal & Stone | `sales_by_metal_and_stone` | `salesByMetalStone` |
| Sales by Stone | `sales_by_stone` | `salesByStone` |
| Sales by Size | `sales_by_size` | `salesBySize` |
| Sales by Collection | `sales_by_collection` | `salesByCollection` |
| Sales by Style | `sales_by_style` | `salesByStyle` |
| Sales by Salesperson | `sales_by_salesperson` | `salesBySalesperson` |
| Sales by Item | `sales_by_item` | `salesByItem` |
| Sales by Stock Aging | `sales_by_stock_aging` | `salesByStockAging` |

## Request and result

The GIS MCP tool is `get_sales_report`. It accepts a supported `report_type`, optional ISO dates, verified `location` ObjectIds or exact `location_names`, supported report-specific dimension filters, `search`, `page`, and `limit`. Defaults are page 1 and 25 rows; maximum limit is 100. For sales reports without a period, FaroAI sends the current month in Asia/Bangkok time. Stock Aging defaults to a current snapshot without a date range.

The response contains `report_type`, `data`, `summary`, `totals`, `filters`, and `pagination`. GIS owns all values and calculations. Empty `data` is an ordinary successful result. MCP errors, disabled tools, unauthorized scopes, invalid filters, and missing/ambiguous locations must not be presented as verified empty results.

Location labels are resolved in the current signed tenant context against active GIS locations using exact case-insensitive `name` or `code`. Exactly one result is required for each label. Raw labels are never cast to ObjectIds, and no-match/ambiguous results fail closed.

## Routing and authorization

1. Gateway authenticates the tenant application or browser session.
2. Gateway forwards the tenant scopes to the AI service over its authenticated internal request.
3. FaroAI removes `get_sales_report` from the available tools unless `gis:sales_reports:read` is present.
4. Jev may select the report tool and one supported report type. It cannot enable a tenant tool or change tenant context.
5. FaroAI invokes only a source whose saved tenant `allowed_tools` includes `get_sales_report`.
6. GIS validates the signed tenant context, resolves its own GIS organization/database, validates input, executes the existing tenant-scoped report handler, and returns structured values.
7. FaroAI bounds and renders the result as a report table. It does not ask a model to invent missing rows, metrics, or calculations.

### Authorization caveat

The GIS report controllers currently do not enforce the per-user `Analytical_reports` module permission for MCP service calls. `gis:sales_reports:read` and tenant `allowed_tools` are tenant-level controls only. This gap must be addressed before enabling broad end-user access where GIS role parity is required.

## FaroAI interfaces

- Standalone FaroAI discovery UI renders report title, row count, returned totals, table data, pagination summary, empty state, and a source note.
- GIS `/app/faro-test` must preserve `data.sales_report` from `faroai-chat` and render the same structured result as a table; product display behavior remains unchanged.
- API credential scope label: **Read GIS sales reports**. The scope is independently selectable for external applications. The authenticated FaroAI browser session receives the read scope.
- Tenant administrators must refresh/reconnect the GIS MCP source after the GIS tool is deployed, then explicitly allow `get_sales_report`.

## Prompt behavior and current limits

The prompt library `example-prompt/sales-report-promt.md` contains 300 bilingual prompts. Section C2 adds short forms for each menu. The initial implementation supports a single report type, one date interval, explicit supported dimensions, and a single exact location name/code. It does not claim support for every advanced example in the 300-prompt set.

Until GIS exposes dedicated verified capabilities, FaroAI must not silently answer cross-period comparisons, forecasts, causal explanations, cross-report aggregates, or unsupported metrics from a single report call. It should state the limitation or ask for a supported single-report query; never reinterpret an unsupported request as a broader report without telling the user.

## Limits and operational checks

- One MCP page returns at most 100 rows; the UI reports pagination metadata when available.
- All calls are read-only; no PO, inventory, product, or master write is authorized by this feature.
- Do not log report row contents, customer data, API keys, or signed tenant headers.
- Validate all ten menu routes, scope denial, allowed-tools denial, empty results, date handling, filters, location missing/ambiguous handling, and bounded output before production enablement.
- No live GIS database results or deployed endpoint are asserted by this specification. Deployment and tenant allow-list activation are required before the feature is available to users.
