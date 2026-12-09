# ADR-0065: Safe short-form read prompts

- **Status:** Accepted
- **Date:** 2026-11-18
- **Related:** [ADR-0061](0061-tenant-scoped-customer-birthday-lookup.md), [ADR-0064](0064-tenant-scoped-gis-sales-reports.md), [Specification](../spec/short-form-read-prompts.md)

## Context

Users often type compact queries such as `Ham po`, `Born birthday`, `Bouquet White Gold price`, or `sales by sku`. Requiring a full sentence for every lookup makes the assistant feel brittle. At the same time, a short phrase may omit a filter, refer to an ambiguous GIS module, or look like a write action.

At the time this decision was drafted, GIS MCP supported read-only product/catalog and price search, physical stock lookup, PO search/details, supplier search/details, customer birthday/name search, locations/zones, product masters, ten sales reports, and bulk-job status, but not PO outstanding semantics, PU outstanding, credit notes, quotations, or parked carts. This decision adds a read-only tool for the GIS-defined PO outstanding behavior. There is no PO approval MCP tool. Customer lookup contains PII, and the sales-report tool currently has a known per-user GIS authorization gap.

## Decision

1. Support a small deterministic short-form adapter for unambiguous **read-only** queries. It may normalize whitespace and known word-order aliases, but it must not infer GIS IDs, widen explicit filters, or choose a tenant. GIS remains the source of truth.
2. Cover the current compact paths for PO search, product price lookup, customer birthday lookup, and the ten existing GIS sales report families. Route them to existing scoped MCP handlers; do not add database access in FaroAI.
3. Treat a bare `po` as a bounded first-page PO search. A supplier name in a compact PO phrase remains a search string until it is uniquely resolved against the current tenant's GIS suppliers.
4. Never shortcut a mutation. Explicit PO-approval requests are rejected before Jev/model selection because approval belongs in GIS. Create/add/delete/cancel/receive/update requests must use the existing explicit workflow or be declined; a compact phrase must not invoke a write tool or bypass confirmation.
5. Route `po outstanding`, `po out stand`, and supplier-qualified forms to the dedicated read-only GIS MCP tool `search_outstanding_purchase_orders`. Its meaning follows the GIS Purchase → PO Outstanding screen: approved PO status with approved remaining quantity of at least one. It must not include pending-approval POs, approve orders, or receive inventory. Resolve an optional supplier name/code only within the authenticated GIS organization; on zero or multiple matches, report that outcome without widening the search. If the tool is absent or not allowed, return a clear MCP capability message and never fall back to product search.
6. Keep customer birthday lookups in the dedicated tenant-scoped `search_customers` path. Do not send customer records to Jev or another model provider. The tenant must explicitly allow this PII-bearing tool.
7. Keep sales-report access subject to the tenant allow-list and `gis:sales_reports:read` scope. Do not claim that the GIS user's `Analytical_reports` permission is enforced by the MCP service identity.
8. Maintain a catalog of 300 two-to-five-word examples and run the same deterministic parser/route selection against every example in tests. Live MCP tests use representative read-only queries per tool; they do not need to repeat 300 equivalent GIS reads.
9. For a compact named PO prompt such as `Born PO`, the explicit PO token determines the module and preceding text is an untrusted supplier query, even when it overlaps another intent word such as `born`. Resolve that text through tenant-scoped `search_suppliers`; call `search_purchase_orders` only with one GIS-returned supplier ID. On no unique match, stop and ask for the full supplier name/code; never broaden to an unfiltered PO search or defer the module choice to Jev.

## Consequences

- Exact product-price queries, bare PO module aliases, and compact named PO aliases can avoid a Jev intent-selection round trip when their required tenant GIS tools and source are unambiguous. Natural-language procurement workflows continue to use Jev's existing model/skill planning path.
- A known supplier/product/customer name is still a query, never an ID or authority to access another tenant.
- Missing MCP capabilities remain visibly unsupported instead of returning misleading results. PO outstanding has an explicit tenant-scoped MCP read contract, so its prompt cannot be mistaken for product discovery or pending approval.
- Customer and sales data continue to require separate authorization controls.
- The 300-pattern catalog is a prompt coverage aid, not a guarantee that every tenant has matching records or permissions.
- A name/keyword collision such as `Born PO` is handled deterministically and safely: module anchor first, supplier lookup second, PO lookup only after unique GIS identity resolution.

## Alternatives considered

- **Send every short phrase to Jev:** rejected for clear read-only aliases because it adds latency/cost and can misroute a module-only phrase.
- **Use broad fuzzy keyword matching for every MCP tool:** rejected because it can select the wrong business module or silently drop filters.
- **Map outstanding to pending approval:** rejected because GIS outstanding means approved PO quantities still available to receive, not unapproved orders.
- **Allow short approvals and writes:** rejected because compact text does not carry enough context for safe, reviewable business mutations.

## Review triggers

Revisit when GIS changes the PO-outstanding filter contract or adds read-only MCP tools for PU, credit notes, quotations, parked carts, or transaction history; when GIS provides a trusted per-user report permission assertion; or when the short-prompt catalog adds a new domain.
