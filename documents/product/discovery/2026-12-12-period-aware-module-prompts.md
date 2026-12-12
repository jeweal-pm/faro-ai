# Discovery: period-aware module prompts

- **Status:** Joint BD/PO recommendation; implementation is approved by the user's request, validation is still required before claiming customer outcomes.
- **Date:** 12 December 2026
- **Evidence:** customer examples `today sales` and `today sale` failed; customer described the experience as “many things not promising.” Code review found different period vocabularies in FaroAI Sales, Exchange, and POS-menu routing, while GIS MCP natural period parsing supports fewer forms than its explicit date filters. This feedback is one report; there is no usage, latency, retention, or willingness-to-pay data yet.

## Problem and users

GIS tenant staff want to retrieve a business list or report with a short phrase and expect the time period and module to be understood in either word order. Current routing depends on which parser happens to see the prompt first. A supported period can be missed, parsed differently by another module, or detached from the intended date field. A false empty result is especially damaging when the cause is actually an unsupported date field or failed MCP call.

Likely users are store managers, sales staff, and procurement/inventory operators; this is a hypothesis because the feedback did not name the affected role. The tenant business is the likely payer. There is no evidence to propose separate paid packaging.

## Joint disposition

BD and PO agree this is a core usability improvement, not a separate add-on at this stage. Normalize clear requests deterministically and pass an explicit module, intent, period, date field, and supported filters to GIS. Validate first, then expand only to modules whose MCP contract and permissions support the request. Do not claim a business benefit or ROI until actual use and quality are measured.

For this user's direct examples, all four forms resolve to the same read-only Sales overview for the current day:

- `today sales`
- `sales today`
- `today sale`
- `sale today`

The singular/plural alias is specific to the Sales overview when paired with a period. Bare `sale` or `sales` without a period or clear report context may require a short clarification. Terms such as `receipt`, `POS transaction`, a customer, or a receipt number signal a record lookup rather than an analytics overview. Do not silently widen a transaction request into eleven reports.

## Period grammar and meaning

Accept period phrases before or after one clearly recognized module. Normalize the following; explicit supported periods must always become an inclusive date range in Asia/Bangkok time.

| Prompt family | Examples | Meaning |
|---|---|---|
| Relative day | `today`, `yesterday`; `tomorrow` for future/scheduling fields | One calendar day |
| Calendar week | `this week`, `last week`, `next week`; `week to date`, `WTD` | Current/previous/next Monday-based week; historical WTD ends today |
| Calendar month | `this month`, `last month`, `next month`; `month to date`, `MTD` | Current/previous/next calendar month; MTD always ends today |
| Calendar quarter | `this quarter`, `last quarter`, `next quarter`, `Q1 2026`; `quarter to date`, `QTD` | Calendar-quarter bounds; QTD always ends today |
| Calendar year | `this year`, `last year`, `next year`; `year to date`, `YTD` | Previous/next full calendar year; YTD always ends today |
| Rolling duration | `last 7 days`, `past 30 days` | Bounded rolling window including today; maximum 366 calendar dates including both endpoints |
| Named month | `January`, `Jan 2026`, Thai month names | Full named calendar month; missing year means current year |
| Exact day/range | `2026-12-05`; `from 2026-12-01 to 2026-12-12`; `between ... and ...` | One exact day or inclusive date range; `from today` alone is incomplete |

“Last month/week/quarter/year” means the previous completed calendar period. “Past N days” means a rolling interval including today. All requests are limited to 366 calendar dates including both endpoints, matching GIS MCP validation. Current-period handling depends on the selected date field: historical activity uses period start through today; future-facing appointment, due, delivery, and expiry fields may include the rest of the current period. WTD/MTD/QTD/YTD always stop at today. Open-ended `before`/`after`/`since`/`until` or `from today` forms, conflicting period clauses or date-field cues, invalid dates, or ranges over approved bounds must be rejected or clarified rather than silently narrowed or replaced by the default month.

### Ambiguous month names

A month token must not override a possible person, supplier, or product name. Accept a month when the module and phrasing make its date role clear (`May sales`, `sales in May`, `appointments for May`). Respect a name cue (`receipts from May` means supplier May). If a module is present but leftover words make both readings plausible (`Born May receipts`), ask which one the user means. A month token in unrelated text (`May necklace`) must remain part of the value, not become a date filter. GIS MCP review identified this guardrail as necessary to prevent false empty results.

Thai aliases include วันนี้, เมื่อวาน, พรุ่งนี้, สัปดาห์นี้/ก่อน/หน้า, เดือนนี้/ก่อน/หน้า, ไตรมาสนี้/ก่อน/หน้า, ปีนี้/ก่อน/หน้า, ตั้งแต่ต้นสัปดาห์/เดือน/ไตรมาส/ปี, and explicit ISO date ranges. Ambiguous numeric forms such as `12/06` are not inferred as a range; ask for ISO dates or a named month.

## Module coverage from the current MCP contract

| Read module | Date fields and interpretation |
|---|---|
| POS transactions | `transaction_date` by default; explicit `created date` uses `created_at` |
| Custom orders | `created_at` by default; `due` → `due_date`; `delivery` → `delivery_date` |
| Exchange | `transaction_date` by default; explicit `created date` uses `created_at` |
| Refund | `transaction_date` by default; explicit `created date` uses `created_at` |
| Reservations | `created_at` by default; `delivery` → `delivery_date` |
| Stock receipts / Receive | `created_at` by default; `delivery` → `delivery_date` |
| Repair orders | `created_at` by default; `delivery` → `delivery_date` |
| Wishlists | `created_at` by default; `updated` → `updated_at` |
| Customer transactions | `transaction_date` by default; explicit `created date` uses `created_at` |
| Quotations | `created_at` by default; `quotation date` → `transaction_date`; `due`/`expiry` → supported `due_date` |
| Gift cards | `created_at` by default; `expiry` → `expiry_date` |
| Appointments | `appointment_date` by default; explicit `created date` uses `created_at` |
| Location zones | `created_at` by default; `updated` → `updated_at` |
| Sales reports | Explicit `start_date`/`end_date` on supported report families; date belongs to the report's sales calculation |
| Customer birthdays | Separate birthday semantics: a named month/day is an annual birthday match; bare/upcoming requests use next occurrence within the bounded upcoming window, not transaction creation dates |

Current contracts do **not** provide general date filters for product catalog/image search, physical stock snapshots (`get_inventory_stock`), purchase orders, or PO Outstanding. Do not invent a date dimension for those modules. A separate historical inventory capability would need an explicit GIS data contract. Conflicting date-field cues (for example, created date and delivery date in one request) must ask which one to apply; never choose the first cue implicitly.

The GIS audit also found that natural `delivery` can currently target unsupported date fields on POS, Exchange, Refund, and Customer transactions, and that `created date` can fall back to transaction date on some modules. Those cases must be explicitly rejected or mapped only when the module's schema supports the field; they must not return an apparent zero.

## Other valid modifiers around a module

The parser should produce a typed request rather than treat every trailing word as free text. If the same token may be a date or a name, use the module and nearby grammar; ask a narrow question when both readings remain plausible.

| Modifier | Examples | Result behavior |
|---|---|---|
| State/status | `pending receipts`, `appointments cancelled`, `approved PO` | Apply only module-specific statuses defined by the tool; preserve read-only meaning (`approved PO` lists approved records) |
| Person/company | `Ham PO`, `Born birthday`, `appointments for Alice`, `receipts from May` | Keep as an untrusted tenant-scoped name, resolve with GIS, and filter only after a unique authorized match; preserve a labeled name instead of treating it as a month |
| Product/SKU/reference | `refund CLEO-B1`, `exchange EX-123`, `sales by SKU` | Send as the exact supported literal field; never convert free text into a GIS ID |
| Location | `sales today at Central World`, `receipts this month at ...` | Resolve only within the signed GIS user's accessible locations and never broaden when missing/ambiguous |
| Date dimension | `delivery receipts next week`, `updated wishlists this month`, `created and delivery date today` | Choose one declared `date_field`; ask which field when cues conflict |
| Output shape | `list`, `count`, `summary`, `top 10`, `page 2` | Use only if the tool supports that output, total, sorting, and pagination; do not fabricate aggregates from one page |

Unknown modifiers must remain visible as unsupported or trigger a narrow clarification. Never discard `by cashier`, `by customer`, a location restriction, or a requested status and then issue a broader read.

## What “more promising” means and evaluation

The phrase “many things not promising” is not specific enough to attribute to latency, routing, missing records, or display. Improve reliability first, and measure the result rather than promising speed or adoption.

Use a read-only evaluation set covering period order, singular/plural module names, report/menu variants, date boundaries, date-field cues, status, unique and ambiguous names, locations, explicit ranges, and negative/write intent. Track:

- module/intent accuracy, date-field accuracy, and resolved-period boundary accuracy;
- wrong-module and silently dropped-filter rates;
- valid empty results separately from unsupported filters, permission denial, tool approval failure, and transport/MCP errors;
- clarification rate, p50/p95 time-to-result, repeat query and abandonment after first result.

Set numeric quality thresholds after establishing a baseline. Release guardrail: no cross-tenant/unauthorized reads and no mutation routing in this evaluation; require high correct-module/date-field routing before expanding. Successful prompt recognition is not proof of live data or a useful result. Do not issue duplicate live GIS reads for hundreds of lexical variations; test parser coverage locally and run representative authorized live reads per tool.

## Acceptance criteria

1. The four Sales examples above produce the same Sales overview and pass the same resolved period to all report requests; `today sales by SKU` and `sales by SKU today` select the same report and date range.
2. Every period/date-capable module accepts period-before-module and module-before-period with the same structured dates and date field.
3. Month names keep their person/supplier/product meaning when context labels an entity; unresolved date/name ambiguity asks a short question.
4. Unsupported module/date combinations, open-ended operators (`from today` included), invalid ranges, and conflicting periods or date fields never become an unfiltered or false zero-result request.
5. Tenant MCP allow-lists and signed GIS-user View/location permissions remain in force.
6. Results expose the resolved module, period, and date dimension; a reliable count is included only when GIS supplies it. Empty results are stated separately from operational errors.
7. Existing birthday, stock snapshot, PO, product catalog, and mutation semantics remain as specified above.

## Peer review

- **BD:** validate first; no demonstrated ROI or willingness to pay. Emphasizes result trust, accurate module/date interpretation, and pilot metrics.
- **PO:** normalize to module/intent/period/date field/filters/presentation, keep module-specific semantics, and avoid silent broadening. `sale(s)` with a period maps to Sales overview per the customer's exact examples; bare ambiguous `sale(s)` should use clear context or ask.
- **Reconciliation:** both recommend this as core usability work, validate before claiming outcomes, and expand only to verified capabilities. No unresolved sponsor decision remains for the explicitly named prompt behavior.
