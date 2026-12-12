# ADR-0074: Period-aware module prompts

- **Status:** Accepted
- **Date:** 2026-12-12
- **Related:** [ADR-0065](0065-safe-short-form-read-prompts.md), [ADR-0064](0064-tenant-scoped-gis-sales-reports.md), [short-form prompt specification](../spec/short-form-read-prompts.md), [product discovery](../product/discovery/2026-12-12-period-aware-module-prompts.md)

## Context

FaroAI prompt parsers for Sales, Exchange, and POS menu searches recognize different period vocabularies and word orders. `today sales` and `today sale` are examples that users expect to work, but the Sales overview matcher currently requires the module before the period. GIS MCP schemas already support explicit dates for Sales reports and thirteen POS menu read tools, while other search tools have no general date dimension. The MCP natural-language period parser is narrower than those explicit schemas and has date-field mismatches that can produce misleading empty results.

## Decision

1. Resolve short read prompts into a deterministic module, intent, period, date field, supported filters, and presentation request before calling GIS. Period and module may appear in either order. Singular/plural aliases are normalized only when the module remains clear.
2. For the explicit examples `today sales`, `sales today`, `today sale`, and `sale today`, return today's Sales overview. A report-family modifier such as `by SKU` selects that report family regardless of period order. A bare `sale(s)` without clear report context does not silently broaden into a full overview; use the reporting context or ask a short clarification.
3. Normalize supported periods in Asia/Bangkok time: relative days, calendar week/month/quarter/year, MTD/WTD/QTD/YTD, named month and year, quarter labels, bounded rolling `last/past N` periods, an exact ISO date, an explicit inclusive ISO range, or a named-month range. The maximum is 366 calendar dates including both endpoints, matching GIS validation. “Last” periods are previous completed calendar periods; rolling durations include today. Every “to date” form ends today even when the selected field can contain future dates. An unqualified current period on a future-facing field may include the rest of that calendar period. Reject open-ended operators (including `from today`), multiple/conflicting periods, conflicting date-field cues, invalid dates, invalid ranges, or ranges outside the bound instead of silently reducing them or falling back to a default month.
4. Apply a period only to a tool's declared date fields. Current period-capable modules are Sales reports and POS, Custom, Exchange, Refund, Reserve, Receive, Repair, Wishlist, Customer transactions, Quotation, Gift Card, Appointment, and Zone. Map transaction/created/due/delivery/expiry/appointment/updated cues only to a field supported by that module. A module noun alone does not select a date dimension: `appointments created date today` means `created_at`, while the default appointment date applies when no explicit date cue exists. Explicitly reject combinations such as `delivery date` on a schema without that field.
   A named month is a date only when its position and neighboring words support a period reading (for example, `May sales`, `appointments for May`, or `sales in May`). Keep a month as an entity value when the prompt labels it as a customer/supplier/name (for example, `receipts from May`). When both readings remain plausible (for example, `Born May receipts`), ask which meaning the user intends rather than narrowing the search silently. A month embedded in unrelated text such as `May necklace` is not a date filter.
5. Keep special date meanings separate: birthday queries resolve annual birthday occurrences/upcoming birthday windows, not customer creation dates. Current stock is a snapshot. Product catalog/image search and PO/outstanding-PO search have no general date filter until GIS exposes one.
6. Support other modifiers only as typed, module-supported values: status, unique tenant-scoped customer/supplier/company, SKU or record number, accessible location, and output shape. Do not drop unsupported filters, broaden the search, or treat a natural-language name as an ID.
7. Include the resolved date range/date field in the result context. A successful empty result remains distinct from authorization, tenant-tool approval, unsupported-filter, or transport failure. Do not fabricate totals or charts from a partial page.
8. Tenant isolation, allowed MCP tools, signed GIS-user View permission, and location restrictions remain enforced on every query. This ADR adds no mutation path.
9. Validate with held-out parser cases and representative authorized live reads per tool. Prompt recognition alone is not evidence of records or business value. Measure wrong-module, date-field and boundary accuracy, silent-filter-drop rates, empty/error classification and latency before claiming outcomes.

## Consequences

- Users can put a clear period before or after a supported module and get the same bounded date filter.
- FaroAI and GIS MCP share one period grammar and module-specific date-field contract instead of silently disagreeing.
- `sale today` remains a Sales overview because this user explicitly requested that behavior; receipt/transaction-specific wording still signals a record lookup.
- Some seemingly natural date searches remain unavailable (for example, historical stock snapshots, PO dates, and product creation dates) until GIS defines the corresponding data contract.
- The customer feedback is not enough to establish latency gains, adoption, ROI, or willingness to pay.

## Alternatives considered

- **Send every short prompt to Jev:** rejected for clear module + period reads because deterministic parsing is sufficient and model routing can pick a wrong date field or report.
- **Allow every module to accept every date cue:** rejected because current GIS contracts expose different fields and some modules have no date filter.
- **Treat all `sale(s)` prompts as POS transactions:** rejected for the four examples explicitly named by the user; explicit receipt/transaction terms remain available for POS list intent.
- **Turn unsupported filters into an unfiltered read:** rejected because it can expose a broader result while falsely implying the requested filter was applied.

## Review triggers

Revisit when GIS changes date field schemas, adds dated PO/product/stock snapshot tools, changes birthday-window semantics, or the evaluation shows material misrouting, false-empty responses, or unacceptable latency.
