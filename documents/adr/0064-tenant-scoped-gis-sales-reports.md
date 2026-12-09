# ADR-0064: Tenant-scoped GIS sales report access through MCP

- **Status:** Accepted
- **Date:** 2026-11-16
- **Related:** [ADR-0052](0052-tenant-application-credentials-and-authenticated-discovery.md), [ADR-0062](0062-faroai-authenticated-tenant-context-for-gis-mcp.md), [SPEC](../spec/tenant-scoped-gis-sales-reports.md)

## Context

GIS already provides ten read-only analytics report views: Sales by SKU, Metal, Metal & Stone, Stone, Size, Collection, Style, Salesperson, Item, and Stock Aging. FaroAI needs to route natural-language requests to the tenant's approved GIS MCP connection and render the returned GIS data. The existing prompt library also includes analytics requests that may require comparisons, forecasts, or combining multiple reports; the current report handlers do not necessarily provide those operations.

The GIS report page is hidden by a per-user `Analytical_reports` permission in the frontend. Existing report HTTP handlers do not enforce that permission themselves, and a FaroAI MCP service identity does not represent an individual GIS user.

## Decision

1. Add one read-only MCP tool, `get_sales_report`, with an enum restricted to the ten existing GIS report handlers. Reuse GIS report calculations; do not copy report logic into FaroAI.
2. Jev may choose this tool for a report request, but routing is bounded by the authenticated tenant's saved MCP tool allow-list. FaroAI additionally requires the tenant credential scope `gis:sales_reports:read`. Neither Jev nor the prompt may grant or bypass these permissions.
3. Resolve tenant context through the existing signed FaroAI-to-GIS MCP context. Do not accept a user-supplied tenant ID, organization ID, or database name.
4. Keep report output read-only and return structured data for a table. FaroAI may render returned values and summarize only what GIS returned; it must not invent amounts, trends, comparisons, or forecasts that the report data does not support.
5. Pass explicit GIS location IDs only through the `location` field. Natural-language branch names/codes use a separate `location_names` field; GIS must resolve each to exactly one active location within the authenticated tenant, failing closed for missing or ambiguous matches.
6. Bound report page size and returned data. A no-match result is successful empty report data, not an MCP failure.
7. Treat the current tenant scope and MCP allow-list as the initial authorization boundary. Do not claim this enforces the GIS user's `Analytical_reports` role. Production rollout beyond explicitly authorized FaroAI tenants requires review of this known per-user authorization gap.

## Consequences

- All ten existing report menus can share a single stable MCP tool contract while keeping GIS as the source of truth.
- FaroAI standalone and GIS FaroTest UIs must preserve and render the structured `sales_report` response instead of treating it as product cards or free-form prose.
- Existing tenant MCP connections must refresh their tools and explicitly enable `get_sales_report`; external app credentials must include `gis:sales_reports:read`.
- Prompts for one report, one period, and supported filters can use the current contract. Comparisons, causal analysis, forecasts, and cross-report aggregates require additional verified GIS report capabilities and must not silently degrade to a different query.
- If GIS later supplies a trusted user-level permission assertion, the authorization decision can be refined to match `Analytical_reports` per user.

## Alternatives considered

- **Add ten independent MCP tools:** rejected for the initial implementation because it duplicates schemas and routing choices without adding capability beyond the existing report type enum.
- **Let FaroAI query the GIS database directly:** rejected because it bypasses GIS tenant resolution and existing report rules.
- **Use an LLM to recreate report calculations from arbitrary product data:** rejected because GIS already owns report semantics and authoritative results.
- **Assume the tenant scope proves a user's GIS report permission:** rejected; it is not equivalent to the existing per-user role check.

## Review triggers

Revisit when GIS adds an authenticated user-level report permission contract, report calculation changes, or the supported prompt set expands to comparisons, cross-report analysis, or forecasting.
