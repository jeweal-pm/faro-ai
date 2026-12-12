# Short-form read prompts

- **Status:** Active; period normalization is extended by ADR-0074
- **Date:** 2026-11-18
- **Related ADR:** [ADR-0065](../adr/0065-safe-short-form-read-prompts.md)
- **Period behavior:** [ADR-0074](../adr/0074-period-aware-module-prompts.md)
- **Related follow-up design:** [Module capability descriptors](module-capability-descriptors-and-intent-mapping.md#54-post-answer-related-follow-up-prompts)
- **Prompt catalog:** [300 tested patterns](../../example-prompt/short-form-prompt-patterns.md)
- **GIS MCP audit:** [timestamped tool/schema review](../../chat_log/team_agent_qa/2026-11-18-1626-gis-mcp-short-prompt-audit.md)

## Goal

Let users ask common read-only GIS questions in two to five whitespace-separated words, while retaining tenant isolation, explicit tool permissions, verified GIS values, and existing mutation safeguards.

## Period-aware module prompts

For a date-capable module, a recognized period can come before or after the module phrase and can coexist with the supported filters. These forms must resolve to the same request: `today sales`, `sales today`, `today sale`, and `sale today`. The same position rule applies to the date-filtered POS menu modules, for example `yesterday exchange` and `exchange yesterday`, `last month appointments` and `appointments last month`. Module singular/plural aliases are normalized where the module parser recognizes them.

The period parser uses Asia/Bangkok calendar dates and an inclusive range capped at 366 calendar days. It recognizes:

- Relative days: `today`, `yesterday`; `tomorrow` for future-facing fields.
- Calendar periods: `this/current/last/previous/next week`, `month`, `quarter`, and `year`; `calendar` may appear before the period unit.
- To-date forms: WTD, MTD, QTD, YTD and their long forms.
- Rolling periods: `last/past N days`, `weeks`, `months`, `quarters`, or `years`, only when the resolved range fits the 366-day cap.
- Named months with optional year, quarter labels such as `Q1 2026`, calendar years such as `in 2026`, exact ISO dates, ISO date ranges, and named-month ranges.
- Thai equivalents for relative days, weeks, months, quarters, years, and to-date forms.

`last month/week/quarter/year` means the previous completed calendar period; `past N ...` includes today. Historical activity in a current period ends today. Every to-date form (WTD/MTD/QTD/YTD) always ends today, including due, delivery, expiry, and appointment fields. An unqualified `this month/week/quarter/year` on those future-facing fields may include the remaining dates in that calendar period. `from today`, an open-ended date operator, conflicting periods or date-field cues, invalid dates, and ranges over 366 calendar days must ask a short clarification or return a clear unsupported-period response. They must never fall back to the default month or to an unfiltered list.

Named-month tokens require context so a person or supplier named May is not mistaken for a date. Accept clear forms such as `May sales`, `sales in May`, and `appointments for May`; keep `receipts from May` as a supplier lookup. If a module is clear but the month might also be part of a name (such as `Born May receipts`), ask which meaning is intended. Ignore month names embedded in unrelated values such as `May necklace`.

### Date-capable GIS read modules

| Module/tool family | Default date field | Supported explicit date dimensions |
|---|---|---|
| Sales reports (`get_sales_report`) | Report's sales date range | Inclusive `start_date` / `end_date`; all report menu types accept the bounded period, with Stock Aging only filtered when a period is explicit |
| POS transactions | `transaction_date` | `created_at`, `transaction_date` |
| Custom orders | `created_at` | `created_at`, `due_date`, `delivery_date` |
| Exchange transactions | `transaction_date` | `created_at`, `transaction_date` |
| Refund transactions | `transaction_date` | `created_at`, `transaction_date` |
| Reservations | `created_at` | `created_at`, `delivery_date` |
| Inventory receipts / Receive | `created_at` | `created_at`, `delivery_date` |
| Repair orders | `created_at` | `created_at`, `delivery_date` |
| Customer transactions | `transaction_date` | `created_at`, `transaction_date` |
| Wishlists | `created_at` | `created_at`, `updated_at` |
| Quotations | `created_at` | `created_at`, `transaction_date`, `due_date` (expiry is represented by GIS `due_date`) |
| Gift Cards | `created_at` | `created_at`, `expiry_date` |
| Appointments | `appointment_date` | `created_at`, `appointment_date` |
| Location Zones | `created_at` | `created_at`, `updated_at` |

Date-field cues must match the module's listed contract. For example, `delivery date exchange` and `expiry date appointment` are unsupported combinations; the server must identify the unsupported field instead of returning an apparent zero. Two different cues such as `created and delivery date today` must be clarified; never silently use the first cue. A module noun by itself is not an extra date-field cue, so `appointments created date today` uses `created_at`; the default appointment date applies only when no date dimension is stated. Date filters remain tenant scoped and the GIS service still enforces the signed user's View permission and authorized locations.

The following are not historical/date-filtered in the current MCP contract: purchase orders and PO Outstanding, catalog product/image search, physical stock quick view, supplier/location master lookups, and customer birthday recurrence. Birthday prompts keep their dedicated upcoming/annual-birthday rules. A current stock lookup is a snapshot; a historical stock report requires a separate GIS data contract.

### Adjacent modifiers and response shape

Recognize module intent first, then preserve supported modifiers that appear before or after it. If the same token could be a date or a name, resolve it using the module and nearby grammar; when ambiguity remains, ask a narrow question rather than guessing:

| Modifier | Example | Expected behavior |
|---|---|---|
| Entity/name | `Born birthday`, `appointments for Alice`, `receipts from May`, `Ham PO` | Keep as literal tenant-scoped search text; resolve identifiers only from authorized GIS results; do not reinterpret a labeled name as a month |
| Status | `pending receipts this month`, `cancelled appointments today` | Apply only module-specific status values supported by the tool |
| Product/record identifier | `refund CLEO-B1 yesterday`, `exchange EX-123 today` | Use only the declared SKU/reference filter; never infer an ObjectId |
| Location | `sales today at Central World`, `receipts at Central World last month` | Resolve inside the GIS user's allowed locations; no broader fallback if unresolved or ambiguous |
| Date dimension | `updated wishlists this month`, `delivery custom orders next week`, `created and delivery date today` | Use only one supported field; ask which field when the prompt names conflicting dimensions |
| Presentation | `list`, `count`, `summary`, `top 10`, `page 2` | Honor only if the GIS tool supplies that shape/count/page; do not fabricate aggregates from a partial page |

Successful responses state the effective period and date dimension. A true zero-result response is separate from unsupported filters, denied permissions/tool approvals, and MCP/transport failures. Unknown modifiers remain visible in an unsupported response or trigger a narrow clarification; they are not silently discarded.

## Current short-form support

| Domain | Example | Route | Behavior and limits |
|---|---|---|---|
| PO list | `po`, `recent po`, `Ham po` | `search_purchase_orders` (supplier is resolved from GIS when named) | First page is bounded. Includes the supported GIS status filters. A supplier string is never treated as an ID. |
| Approved PO list | `approve po`, `approved po`, `po approved` | `search_purchase_orders` with GIS status `3` | The exact bare phrase `approve po` is a read-only request to list already-approved POs, not an instruction to approve anything. If a PO number/name follows (`approve po PO-21`), stop and ask whether the user wants to view it or approve it in GIS. FaroAI never changes PO approval status. |
| PO outstanding | `outstanding`, `out stand`, `po outstanding`, `po out stand`, `Ham po outstanding` | `search_outstanding_purchase_orders` | A clear standalone `outstanding` alias means the GIS Purchase → PO Outstanding view. It routes directly and shows the returned PO rows in the PO table; it must not be replaced by suggestions. The GIS meaning is approved PO records with approved quantity still available to receive. This is read-only; it is not pending approval and does not receive inventory. Supplier names/codes must resolve uniquely within the signed-in GIS organization; ambiguous or missing names never broaden the search. |
| PO status | `Ham pending po`, `approved Ham po`, `po completed` | `search_purchase_orders` | Uses the known statuses: pending approval, approved, completed, cancelled. |
| Product price | `Bouquet White Gold price`, `price of Bouquet White Gold` | `search_products` | Shows GIS catalog price when returned and unambiguous; no price is invented. Product tool returns at most 10 matches. |
| Customer birthday | `birthday`, `birthdays`, `upcoming birthdays`, `Born birthday`, `birthday February`, `born September` | `search_customers` | Bare `birthday(s)`, `customer birthdays`, or `upcoming birthdays` means upcoming customer birthdays, starting today and ordered by the next occurrence through a bounded 366-day window. The result shows the next birthday date. A named month such as `birthday February` remains an exact recurring-month filter. Tenant-scoped and read-only; the PII-bearing tool must be allowed for that tenant. Customer details are not sent to Jev/model providers. |
| Sales reports | `sales sku`, `metal and stone sales`, `stock aging report` | `get_sales_report` | One of ten existing report families; defaults and time range follow the sales-report specification. Requires the tenant tool allow-list and `gis:sales_reports:read`. |

`Born` is a name in `Born birthday` and a supplier query in `Born po`; the explicit module token determines the module. For `Born po`, FaroAI searches tenant GIS suppliers first, then searches POs only with one unique GIS-returned supplier ID. Zero or ambiguous supplier matches stop safely and ask for a fuller name/code. Jev is not used to guess the module or supplier identity. No matching PO is a normal empty result.

## Audited GIS MCP read modules

| Existing read capability | MCP tool(s) | Short-form status |
|---|---|---|
| Catalog products and price | `search_products`, `preview_product` | Product name/SKU and price lookup supported by `search_products`. `preview_product` is an exact detail follow-up, not a broad price-search substitute. |
| Physical inventory stock | `get_inventory_stock` | Read tool exists. Add compact `stock {SKU}` forms after defining the desired location/default and display contract; do not confuse physical stock with catalog availability. |
| Purchase orders | `search_purchase_orders`, `get_purchase_order` | Basic list/status and exact detail supported. `search_po_products` is PO-line catalog discovery, not PO listing. |
| Suppliers | `search_suppliers`, `get_supplier` | Can support name/code/contact lookups; preserve inactive status and ambiguity handling. |
| Customer birthday/name | `search_customers` | Supported by the dedicated PII-safe path; no model provider receives returned records. |
| Locations/zones | `search_locations`, `get_location`, `list_location_zones` | Read tools exist. Support short forms only when a location or explicit zone intent is clear. |
| Product masters | `get_product_master_data` | Read tool exists for item, collection, style, category, metal, color, size, stone, stone group, shape, cut, clarity, stone color/size, setting type, location, tax, supplier and purchase voucher. Do not interpret generic words as a master lookup when they could refer to products or reports. |
| Sales analytics | `get_sales_report` | Ten report menus supported: SKU, Metal, Metal & Stone, Stone, Size, Collection, Style, Salesperson, Item, Stock Aging. Tenant-level authorization only; GIS per-user `Analytical_reports` role is not currently enforced by the MCP service identity. |
| Job status | `get_mcp_bulk_job_status` | Supports only a known job ID; it is not a general status query. |
| Backend health | `get_backend_status` | Tenant-free service health only; not business data. |

### Backend modules without matching read MCP tools

- The GIS Purchase → PO Outstanding endpoint defines the read contract: PO status 3 (approved) with approved remaining quantity >= 1. `search_outstanding_purchase_orders` exposes this through the tenant-scoped MCP path; `po outstanding` and `po out stand` route directly to it and never map to pending approval.
- PU outstanding, credit-note details, quotations, parked-cart listing, customer purchase history, partial payments, and several stock/inventory reports lack matching read MCP tools.
- No PO approval tool exists. PO approval remains a GIS workflow. The exact bare shortcut `approve po` lists records already in approved status; a target-bearing form such as `approve po PO-21` asks whether the user wants to view the PO or approve it in GIS. It never auto-approves or changes status.
- Explicit PO-approval prompts are rejected before Jev/model selection and direct the user to GIS. Outstanding search is a separate read-only intent and cannot approve a PO or receive inventory.
- Parked-order recall is not a read operation and must not be selected by `park` or `parked` shortcuts.

## Normalization rules

1. Collapse repeated whitespace and recognize a bounded list of exact compact grammars; preserve the product, supplier, customer, or location words as a search query.
2. Apply aliases such as `pending po` → pending-approval PO search, `Ham po` → PO search for supplier Ham, `Born birthday` → birthday lookup for customer Born, and `price of {product}` → catalog price search.
3. The bare one-word alias `po` is accepted separately as a bounded recent-PO query. It is excluded from the 300 two-to-five-word examples because it has one whitespace-delimited word.
4. Do not remove negative filters, guess IDs, infer missing GIS values, or change the active tenant. If supplier/location names resolve to zero or multiple GIS records, report/ask rather than broaden the search.
5. When a word could be either a name or an intent keyword, an explicit module token controls the route: `born po` is a PO lookup for supplier query `born`; `born birthday` is a customer birthday lookup for customer name Born. Resolve supplier identity only from that tenant's GIS results and stop before PO search unless exactly one identity matches.
6. Reject short mutation intent from shortcut handling. Use the existing explicit workflow where available and retain its confirmation gates.
7. Unsupported concepts such as credit note, quotation, parked cart, and PU outstanding must not fall through as if a different module answered them. `outstanding` and `po outstanding` are supported only by the dedicated GIS tool that applies the approved-with-remaining-quantity filter.
8. Resolve clear short module aliases before generating suggestions. `outstanding` must fetch and display PO Outstanding rows; bare `birthdays` must fetch the upcoming birthday list. “Did you mean?” is reserved for genuinely unknown or ambiguous prompts and must not replace a recognized module query or an ordinary empty result.

Short-form normalization does not imply that every request skips Jev. Exact product-price lookup and compact PO module/name aliases can take a deterministic route when exactly one tenant GIS source has the required approved tools. General natural-language procurement continues through the existing Jev model/skill planning path. The deterministic PO supplier shortcut is limited to a supplier-master lookup followed by a supplier-ID-bound PO lookup.

### Follow-up prompt compatibility

Post-answer cards must target a prompt shape already supported by the short-form parser or an explicitly supported natural-language intent. Do not add a card merely because an MCP tool exists: the FaroAI route, tenant grant, GIS actor permission, result contract, and table/card rendering must also exist. A displayed-result count must say it refers to the displayed rows; a request for all matching records must use a supported total/count capability or must not be suggested. Follow-up cards are read-only and are submitted as fresh requests; short-form patterns do not inherit authorization from the request that produced the cards. The follow-up card catalog is separate from the 300 short-form recognition examples and is not counted as a prompt pattern.

## Test and rollout boundary

- `ai-service/tests/test_short_prompt_patterns.py` checks all 300 entries for 2–5 words and expected deterministic parser/report routing, plus write-intent rejection and name collision cases.
- The pattern test validates prompt recognition, not whether tenant data contains a matching record.
- Before production enablement, run read-only live smoke calls for each available GIS tool with a valid signed tenant context and allowed tool. Do not run all 300 prompts against live GIS: that duplicates reads without increasing parser coverage.
- A parser/route test confirms outstanding aliases select the dedicated MCP tool and cannot fall through to product discovery. Live GIS availability still depends on the tenant allowing the tool and the signed GIS actor having Inventory View permission.
- `search_customers` must remain explicitly allowed per tenant because it returns personal data. Sales-report permission caveat remains open.
