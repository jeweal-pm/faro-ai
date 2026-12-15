# Mobile cross-module prompt resolution V1

- **Status:** V1 local backend implementation complete; iOS/GIS/FaroAI integration verification remains before release
- **Date:** 2026-12-14
- **Decision:** [ADR-0075](../adr/0075-cross-module-mobile-prompt-resolution.md)
- **Related:** [GIS user authorization](faroai-gis-user-mcp-authorization.md), [tenant context](faroai-gis-mcp-tenant-context.md), [module capability descriptors](module-capability-descriptors-and-intent-mapping.md), [prompt alias templates](prompt-alias-templates.md), [short-form prompts](short-form-read-prompts.md), [period-aware prompts](../adr/0074-period-aware-module-prompts.md)

## 1. Goal

Let a logged-in GIS user send iOS FaroAI text, including a speech transcript, and receive up to ten ranked prompt interpretations from **all currently supported read-only FaroAI/GIS modules**. The app lets the user select one interpretation; FaroAI then runs that one lookup and returns verified, renderable data.

V1 covers module and action recognition, period placement, common spelling/word-order variants, optional speech-recognition alternatives, tenant-specific entity names, and safe selected-prompt execution. It does not perform speech-to-text, search every candidate's records, or create/update/approve/delete/receive GIS records.

## 2. Contract terms

| Term | Definition |
|---|---|
| Transcript | Text recognized by iOS, preserved as supplied. FaroAI does not claim it is the exact spoken phrase. |
| Transcript alternative | Optional iOS-provided N-best transcription candidate and its rank/confidence, if the selected speech API exposes it. It is untrusted ranking evidence. |
| Candidate | A canonical, supported, read-only FaroAI prompt that the user can select. |
| `accuracy` | V1 ranking score in `[0,1]`, computed from available matching evidence. It is **not** a calibrated probability and is not Siri confidence. |
| Entity evidence | A name/code/SKU match from a tenant-scoped and permission-checked reference index or a bounded read-only entity lookup. It is not a transaction result. |
| Selected result | GIS/Qdrant/tenant-knowledge data returned after the user selects a candidate and all execution checks pass. |

## 3. End-to-end flow

```mermaid
sequenceDiagram
  participant iOS
  participant GIS as GIS backend proxy
  participant Faro as FaroAI API
  participant MCP as GIS MCP / tenant search
  iOS->>GIS: POST transcript (GIS user session)
  GIS->>GIS: Verify active GIS user, role, organization
  GIS->>Faro: Resolve candidates + signed tenant/actor context
  Faro-->>GIS: Up to 10 candidate prompts; no transaction result sets
  GIS-->>iOS: Candidates
  iOS->>GIS: Select candidate_id
  GIS->>GIS: Re-verify GIS session and organization
  GIS->>Faro: Execute selected candidate + fresh actor context
  Faro->>MCP: One allowlisted read tool, scoped filters
  MCP-->>Faro: Tenant/location/permission-checked GIS rows
  Faro-->>GIS: Normalized result + honest lookup status
  GIS-->>iOS: Selected result
```

### Identity boundary

- The user signs in to GIS before using the iOS app. iOS calls authenticated GIS backend proxy endpoints; it does not call GIS MCP with a shared service key.
- The GIS proxy derives user, role, organization, and active session from the GIS token/session. It does not trust client-supplied actor, role, organization, tenant, or database identifiers.
- The proxy resolves the linked FaroAI tenant/integration server-side and forwards a fresh signed GIS actor assertion through the established FaroAI path. The GIS organization and FaroAI tenant association must match.
- FaroAI rechecks the tenant's enabled GIS source, per-tool tenant approval, credential scope, signed tenant context, and actor context. GIS MCP rechecks current GIS View permission and active assigned-location scope at tool execution.
- Candidate IDs are opaque, short-lived, tenant/user-bound, and cannot be used by another account. They do not encode a GIS ID, tool name, permission, or tenant selector.
- Never ship MCP API keys, FaroAI client secrets, or long-lived integration credentials in the iOS app. Do not log signed context or customer data.

The GIS proxy routes below are implemented locally in `jw-gis-backend`; they use the authenticated GIS session and route conventions described here.

## 4. API contracts

### 4.1 Resolve candidates

Proposed GIS-facing route:

```http
POST /api/v1/App/applicationkey/faroai-prompt-candidates
Authorization: <GIS user session/token>
Content-Type: application/json
```

GIS proxy forwards to the authenticated FaroAI tenant API after resolving identity server-side.

Request:

```json
{
  "text": "boon po",
  "transcript_alternatives": [
    { "text": "born po", "asr_confidence": 0.42 }
  ],
  "locale": "en-US",
  "ai_chat_consent": true,
  "request_id": "client-generated-uuid"
}
```

Rules:

- `text`: required UTF-8 string, trimmed, maximum 500 characters.
- `transcript_alternatives`: optional; at most five, each at most 500 characters. Do not send audio or assume Siri provides alternatives. Values/confidences are advisory and are never authorization evidence.
- `locale`: optional supported locale (`en`, `en-*`, `th`, `th-*` in V1); fallback to the user's configured locale. Locale does not set the GIS business timezone.
- `ai_chat_consent`: required and exactly `true` for each request. GIS proxy rejects a missing/false value before forwarding and sends the established FaroAI AI-processing consent signal. Knowledge-review and model-training consent remain false; this API does not learn from prompts or answers.
- `request_id`: optional client UUID echoed in the candidate envelope; the GIS proxy/gateway correlation ID remains server-generated. Do not use prompt text as a log correlation value.
- No `tenant_id`, database, GIS user ID, role, permission, MCP tool, arbitrary GIS filter, or arbitrary URL is accepted from request body.

Proposed FaroAI server-to-server routes behind the GIS proxy:

```http
POST /v1/mobile/prompt-candidates
POST /v1/mobile/prompt-execute
Authorization: Bearer <short-lived tenant token with existing chat:write scope>
X-FaroAI-AI-Chat-Consent: true
<signed GIS actor context forwarded by the authenticated GIS proxy>
```

The proxy uses the existing verified FaroAI integration and server-side token flow. It does not expose the client ID/secret or access token to iOS. FaroAI verifies tenant scope and signed actor context before any protected GIS tool call. These routes are implemented locally in the FaroAI gateway.

Response:

```json
{
  "request_id": "server-generated-uuid",
  "resolution_status": "matched",
  "candidates": [
    {
      "candidate_id": "opaque-short-lived-token",
      "prompt": "Purchase orders from supplier Born",
      "accuracy": 0.88,
      "related_module": "purchase_orders"
    },
    {
      "candidate_id": "another-opaque-token",
      "prompt": "Purchase orders from supplier Boon",
      "accuracy": 0.81,
      "related_module": "purchase_orders"
    }
  ],
  "expires_at": "2026-12-14T09:30:00Z"
}
```

`resolution_status` is `matched`, `ambiguous`, or `no_confident_match`. `candidates` contains zero to ten entries, sorted descending by `accuracy`. Do not pad the list. Candidate responses intentionally have no `has_result` or `result`: GIS record searches have not run yet.

### 4.2 Execute one selected candidate

Proposed GIS-facing route:

```http
POST /api/v1/App/applicationkey/faroai-prompt-execute
Authorization: <GIS user session/token>
Content-Type: application/json
```

Request:

```json
{
  "candidate_id": "opaque-short-lived-token",
  "page": 1,
  "page_size": 25
}
```

The token resolves server-side to the canonical descriptor, module, intent, validated filters, entity references and original transcript. The client cannot replace them with a tool name, GIS ID, tenant ID, or different filters. Candidate tokens expire after ten minutes and are bound to the same tenant, GIS actor and tenant API credential. The same candidate token can request later pages during its lifetime; every page rechecks current GIS permission and reruns only that selected read. Repeating a page is an idempotent read, not a mutation.

Successful result:

```json
{
  "prompt": "Purchase orders from supplier Born",
  "accuracy": 0.88,
  "has_result": true,
  "result": [
    {
      "id": "safe-display-id",
      "title": "PO-21",
      "subtitle": "Born · approved",
      "status": "approved",
      "image_url": null,
      "fields": [
        { "key": "date", "label": "Date", "value": "2026-11-04" }
      ]
    }
  ],
  "related_module": "purchase_orders",
  "lookup_status": "found",
  "result_count": 1,
  "pagination": { "page": 1, "page_size": 25, "has_more": false }
}
```

`result` is always a bounded array of normalized, allowlisted mobile rows; raw Mongo documents and arbitrary MCP payloads are never returned. The row `fields` are module-specific but have the same typed shape. Product rows may use a validated HTTPS `image_url`. General customer-name lookup returns names only; the explicit birthday lookup returns the approved birthday fields without contact or address data. For GIS-backed modules, `result_count` is the verified total supplied by GIS and is never inferred by summing a page. A grounded tenant-knowledge answer is returned as one answer row (`result_count: 1`); knowledge retrieval with no matching source is `no_data`.

Lookup status contract:

| `lookup_status` | `has_result` | Meaning |
|---|---:|---|
| `found` | `true` | The selected authorized lookup completed and returned one or more verified records. |
| `no_data` | `false` | The selected authorized lookup completed successfully and returned zero records. |
| `unavailable` | `false` | GIS/MCP/tenant source could not verify or complete the lookup. Never describe this as no records. |
| `denied` | `false` | Current user/module permission or tenant tool approval blocks the selected lookup. |
| `unsupported` | `false` | The selected intent/filter is not supported by the current module schema. Do not drop the filter. |

Transport and safe error envelopes must preserve a correlation ID and stable error code. An upstream failure, invalid response, missing tenant context, or permission check failure must never be rewritten as `empty`.

## 5. V1 module coverage

The following registry is the complete launch checklist for modules currently represented in FaroAI prompts or discussed as direct GIS read capabilities. This expands the current 18-key Prompt Mapping module enum with explicit supplier/location lookups and gives customer transactions their own stable result module. The exact supported slots and tool schema must be verified from the current gateway allow-list and GIS MCP `tools/list` when implemented. A row is not enabled merely because a prompt example exists.

**Known parity gap to resolve before enabling all Sales candidates:** the GIS MCP review found 11 report types including Sales by Location, while the current FaroAI discovery result-name map contains ten report names and does not render `sales_by_location`. The mobile adapter must reconcile the end-to-end contract first; it must not offer a report the current FaroAI response validator/renderer cannot preserve.

| Stable `related_module` | V1 read intent families | GIS/tenant read capability | Period and entity constraints |
|---|---|---|---|
| `products` | Product/catalog text search, product details returned by search, product-master value lookup, price/catalog filters, indexed visual-tag and image similarity search when available | `search_products`, `get_product_master_data`; product image/vector search uses FaroAI's tenant-isolated image index, not an invented GIS MCP tool | No general product date filter. Product type, metal, stone, SKU, name and tags only when supported by the selected search path. |
| `suppliers` | Explicit read-only supplier search/detail | `search_suppliers`, `get_supplier` | No general period filter. Search only the signed tenant's supplier names/codes; create and activate are excluded from V1. |
| `locations` | Explicit read-only GIS location search/detail | `search_locations`, `get_location` | No general period filter. Respect the current actor's allowed locations; a location name is not an ID. |
| `purchase_orders` | PO list, pending/approved/completed/cancelled status lists where schema supports them, outstanding-to-receive POs, PO detail | `search_purchase_orders`, `search_outstanding_purchase_orders`, `get_purchase_order`; supplier name lookup may use `search_suppliers` as reference evidence | Dates use declared PO fields (`transaction_date` by default; `created_at`/`delivery_date` only with clear supported cues). Supplier name is tenant-scoped; never cast it to an ID. Outstanding means the dedicated GIS definition. |
| `sales_reports` | Sales overview and each exposed report family: Location, SKU, Metal, Metal & Stone, Stone, Size, Collection, Style, Salesperson, Item, Stock Aging | `get_sales_report` with one supported `report_type` | Periods are converted to bounded ISO dates in Asia/Bangkok time. `today sales`, `sales today`, `today sale`, `sale today` resolve to overview; explicit POS transaction language selects POS. Stock Aging is a current snapshot. |
| `pos` | POS transaction list/detail | `search_pos_transactions`, `get_pos_transaction` | Use the schema's transaction/created date field; filters only from the tool descriptor. |
| `custom_orders` | Custom order list/detail | `search_custom_orders`, `get_custom_order` | Created/due/delivery cues bind only to fields exposed by the tool. |
| `exchange` | Exchange transaction and item-line list/detail | `search_exchange_transactions`, `get_exchange` | Supported date range/Exchange number plus only explicitly supported filters. Unsupported SKU or other filters must not trigger another module. |
| `refunds` | Refund list/detail | `search_refunds`, `get_refund` | Date cues bind to supported created/transaction date fields; do not invent cashier/payment filters. |
| `reservations` | Reserve/reservation list/detail | `search_reservations`, `get_reservation` | Created/delivery/date fields only as declared by the GIS schema. |
| `inventory_receiving` | Inventory stock receipt list/detail | `search_receipts`, `get_inventory_receipt` | This means stock receiving, not a POS/Lay-by payment receipt. Created/delivery fields only as supported. |
| `repairs` | Repair order list/detail | `search_repair_orders`, `get_repair_order` | Created/delivery filters only as declared. |
| `wishlists` | Customer wishlist list/detail | `search_wishlists`, `get_customer_wishlist` | Created/updated filters only when supported; avoid enumerating customer records without explicit customer intent. |
| `customers` | Explicit customer lookup, birthdays, upcoming birthdays, age only where complete DOB exists | `search_customers` | Birthday is a recurring/upcoming-birthday meaning, not customer-created period. Customer name correction and PII access require explicit customer intent and current Customer View permission. |
| `customer_transactions` | Customer transaction history list | `search_customer_transactions` | Explicit transaction intent; separate from customer contacts/birthday lookup. Existing GIS response omits customer contact details. |
| `quotations` | Quotation list/detail | `search_quotations`, `get_quotation` | Created/transaction/due fields only as declared. |
| `gift_cards` | Gift card list/detail | `search_gift_cards`, `get_gift_card` | Created/expiry fields only as declared. Card/security-sensitive values must follow current GIS response redaction. |
| `appointments` | Appointment list/detail | `search_appointments`, `get_appointment` | Appointment date and created fields are distinct; default to appointment date when no explicit date field is named. Effective GIS permission is Customer View. |
| `location_zones` | Location-zone list | `search_location_zones` | Created/updated only as declared. Effective GIS permission is Inventory View. A location name is not an ID. |
| `inventory` | Quickview/current stock lookup | `get_inventory_stock` | Snapshot only; no historical period, aging, reserved, discrepancy, or low-stock filters unless GIS exposes them. Respect active actor-assigned locations. |
| `knowledge` | Search/answer from the authenticated tenant's approved knowledge base | `base.knowledge-answer` and tenant-isolated knowledge retrieval | No GIS period/entity filters unless indexed metadata explicitly supports them. Keep this separate from product-image vectors and GIS records. |

### Reference entities used for disambiguation

- When the user explicitly asks to search suppliers or locations, `suppliers` and `locations` are direct read candidates. When a name appears as a filter in another prompt, use reference evidence only for that module and its supported field.
- Product names/SKUs/tags may be used only through the product descriptor and the tenant's approved catalog/image index.
- Do not scan customer names as a generic way to interpret arbitrary words. Only explicit customer/birthday/transaction intent may invoke the customer path.
- Salesperson, collection, metal, stone, SKU, status, record number, date, and location are typed values only on modules whose descriptor lists the matching filter.
- The `pos-menu-prompts-500.md` file supplies examples grouped under 15 menus. It is not proof that all 500 phrases have an implemented GIS capability. The V1 resolver must cover all module rows above, while each candidate must map to a real read-only descriptor/tool; unsupported examples remain unsupported and must not be falsely advertised.

### GIS permissions and data boundaries

GIS checks each selected tool using its current permission mapping. Known current distinctions include Product View for product search, Inventory View for PO reads and supplier/zone reference paths, Analytical Reports View for Sales reports, Customer View for customer and Appointment paths, Exchange View for Exchange, and Quickview View plus active assigned locations for stock. POS menu tool permissions are mapped by GIS and may differ from the visible menu name. The live GIS mapping is authoritative.

All module results remain tenant-isolated and location-scoped to the signed-in GIS actor's active assigned locations. Do not allow client `location_id`, tenant, database, or role values to widen that scope. A failed permission/context check is `denied`/`unavailable`, not an empty result.

## 6. Cross-module matching pipeline

1. **Preserve input.** Store the original transcript in request memory for the resolution; normalize a separate copy using Unicode normalization, whitespace/punctuation normalization, case folding, English/Thai tokenization, and safe singular/plural normalization.
2. **Use supplied ASR evidence.** If present, consider up to five iOS alternatives and their order/confidence. Never assume alternatives exist and never replace the original transcript without showing a candidate.
3. **Detect module and action cues.** Match exact aliases, abbreviations, menu names, reviewed synonyms, and prompt templates against the capability registry. Resolve module and action as a pair; `approve po` without a PO number is the read-only approved-PO list, while a specific approval target is not executed by this API.
4. **Parse periods before ranking.** Use the shared period grammar, accept period before or after module, then attach it only to the selected tool's declared date field. Detect conflicting dates/fields and reject or ask for clarification; do not silently choose one.
5. **Extract typed values.** Parse only descriptor-declared slots such as `{period}`, `{date}`, `{number}`, `{sku}`, `{customer}`, `{supplier}`, `{location}`, `{status}`, or `{query}`. Preserve a name as text until the authorized tool resolves it. No model or client can introduce arbitrary MCP arguments.
6. **Resolve possible entities when the module is plausible.** Compare only the relevant entity type against a tenant-isolated name/code index or one bounded, authorized reference lookup. Use exact/normalized, edit, token, and language-appropriate phonetic matching. Keep multiple close entities as separate candidates. Include an entity-specific candidate only when evidence exists; stale/missing indexes cannot support a verified claim.
7. **Generate and rank supported prompts.** Fill only reviewed canonical templates for implemented read actions; combine module, action, period, filter/entity, and optional ASR evidence. Do not generate every module combination or search result set. Do not let a general semantic model invent a tool, filter, permission, entity ID, or write operation.
8. **Apply conservative gates.** Return only candidates above evaluated thresholds, at most ten. Preserve near-tied entity alternatives when both have evidence. If no supported interpretation passes the threshold, return `no_confident_match` and allow the app to retain the user's original transcript for editing.
9. **Execute after selection.** Revalidate candidate token, tenant and actor, tool approval, scopes, GIS View permissions, field/filter support, location scope, and result limits. Invoke exactly one read-only target for the selected candidate. Do not fall back to another module when it returns empty/error.
10. **Normalize response.** Convert only validated returned data into the mobile row DTO. Preserve exact count/pagination metadata when supplied and distinguish empty, denied, unsupported, and unavailable.

### `Born` vs `Boon` example

If iOS sends only `boon po`, text alone cannot prove the spoken word was `Born`. The PO cue makes Purchase Orders the likely module; the name can be compared with the tenant's supplier directory. If both `Born` and `Boon` are supported supplier matches, return both PO candidates with rank scores. If only `Born` is present, a phonetic candidate may rank highly, but should not be labeled exact. If no supplier evidence is available, keep `boon` as unverified search text or omit the supplier-specific candidate; do not invent `Born`.

If iOS supplies `boon po` and `born po` as transcription alternatives, their ASR ordering/confidence may influence ranking, but the final choice still belongs to the user. Selecting a candidate causes one PO read; candidate generation does not fetch ten PO result sets.

## 7. Period grammar and module-aware binding

V1 handles period/module order both ways (`today sales` / `sales today`; `last month exchange` / `exchange last month`), common singular/plural forms (`sale` / `sales`), approved English/Thai aliases, and the period classes below:

- relative days: today, yesterday, tomorrow;
- current/previous/next calendar week, month, quarter, year;
- week/month/quarter/year-to-date forms;
- named month and year, quarter label, exact ISO date;
- explicit inclusive date ranges and named-month ranges;
- bounded rolling `last/past N` duration where the selected tool supports it.

The existing period parser's Asia/Bangkok business-date convention applies. Tool-specific maximum range and endpoint inclusivity remain in each descriptor; do not assume one global cap. Reject invalid dates, conflicting periods, conflicting date-field cues, open-ended ranges, or unsupported filters rather than dropping the period or widening the query.

Module-specific rules:

- **Sales:** convert to explicit ISO `start_date`/`end_date`; apply the selected report's date semantics. For compatibility, bare `sales` and the explicitly agreed `sale(s) today` forms select Sales overview. Explicit `POS transaction(s)` remains POS.
- **PO:** default to transaction date; created/delivery/due cues bind only where supported. PO and outstanding-PO searches do not inherit product or birthday date semantics.
- **POS, Custom, Exchange, Refund, Reserve, Receive, Repair, Customer transactions, Wishlist, Quotation, Gift Card, Appointment, Zone:** use only the corresponding MCP tool's declared date fields (for example, created, transaction, due, delivery, expiry, appointment, or updated). The registry is authoritative for each exact field.
- **Customer birthdays:** use recurring birthday month/day and the existing upcoming window/sort rules, not a customer transaction-created period.
- **Product/catalog/image and inventory Quickview:** no general historical date filter. Quickview is a current stock snapshot.
- **Tenant knowledge:** only use time when the selected knowledge capability declares indexed date metadata.

Named months are ambiguous with names. `May sales` can be a period; `receipts from May` can identify a supplier. Resolve based on module, prepositions, field cues, and tenant entity evidence. When both readings remain close, show bounded candidates or request clarification; never silently erase a name or date.

## 8. Score, thresholds, and candidate diversity

- Sort by evidence-based `accuracy` ranking score in `[0,1]`; keep it as a score, not a percentage claim. The candidate endpoint may add non-user-facing diagnostic `reason_codes` for evaluation, but must not expose raw entity dictionaries or hidden permissions.
- Evidence dimensions are: module cue, action cue, supported-slot/period validity, entity match kind (exact/normalized/edit/phonetic), optional ASR alternative/rank, and relevant app surface context. Missing evidence is not silently fabricated.
- Do not hard-code a growing per-word synonym set as the only matcher. Extend reviewed module descriptors, typed aliases, reusable spelling/phonetic methods, and evaluation data. Candidate templates remain reviewed and target-bound.
- V1 thresholds and score combination must be measured on held-out Thai/English examples from every module, including ASR-like misspellings. Freeze/version the score algorithm before release. Do not claim score calibration until measured against user selections.
- Deduplicate semantically equivalent candidates. Preserve distinct entity candidates when names are close. Prefer candidates in the explicit module when it is clear; only include another module when the prompt supplies evidence for it. A selected screen/module is a relevance hint, never an authorization grant.
- The maximum is ten, not the target count. Do not pad with generic or unrelated module prompts.

## 9. Runtime constraints and performance

- Candidate resolution must not call every module's transaction search. It uses in-memory/versioned capability descriptors, shared period/slot parsers, and bounded entity evidence only for plausible modules.
- Do not make ten sequential MCP calls. If multiple entity types are genuinely plausible, bound the number of entity-only lookups and stop when evidence is sufficient; all such reads must be tenant- and actor-authorized.
- Initial performance targets for evaluation: candidate response p95 under 500 ms without an entity lookup; p95 under 1.5 s with at most one bounded entity lookup. If a target cannot be met, use a tenant-isolated entity index/cache or return lower-confidence alternatives without the name assertion. Measure on local and production-like latency before claiming achievement.
- Execute only one selected tool per selection. Reuse current bounded retries for read-only MCP transport failures only; do not retry a successful empty result or switch modules after an error.
- Apply gateway request limits, per-user/tenant rate limits, a maximum transcript size, bounded candidate/result counts, timeouts, and correlation IDs. Do not log raw transcripts, customer PII, result records, credentials, or actor assertions by default.

## 10. Error handling

| Condition | Candidate endpoint | Execute endpoint |
|---|---|---|
| No confident supported match | `200`, `no_confident_match`, empty candidates | Not applicable |
| Ambiguous names/intents with evidence | `200`, `ambiguous`, ranked candidate list | Executes only selected candidate |
| Candidate expired, replayed, or belongs to another user/tenant | Not applicable | `400`/`410` safe error; no GIS call |
| Tenant source/tool disabled or unapproved | Suppress ineligible target when known from tenant config; never imply it is executable | `403`/`409` safe error; not empty |
| GIS user lacks current View permission | Candidate may still describe a capability only if configured; it must not promise access | `403`, `lookup_status=denied`; no records |
| Unsupported module filter/date field | Do not produce an executable candidate that drops it | `422`, `lookup_status=unsupported`; no broadened search |
| GIS/MCP timeout, bad response, or tenant/actor verification failure | Do not mark candidate as having no data | `502`/`503`, `lookup_status=unavailable`; preserve correlation ID |
| Successful zero rows | No record query is made at this stage | `200`, `has_result=false`, `lookup_status=no_data`, `result=[]`, `result_count=0` |

## 11. Out of scope for V1

- Speech capture/transcription, audio storage, or claims about Siri's confidence when none is supplied.
- Automatic execution on candidate selection screen or fan-out search for candidate results.
- Create/edit/delete/approve/cancel/receive GIS operations, including Base Skills with mutation behavior.
- Generic customer-directory scanning, customer PII candidate ranking, marketing, export, or learning from raw transcripts/results.
- Cross-tenant/global entity-name caches or name dictionaries built from one tenant and reused for another.
- Claiming every one of the 500 POS-menu example prompts is a working tool. Every candidate must map to an implemented and schema-supported descriptor.
- New GIS filters, date fields, permissions, report types, or MCP tools not verified in the active GIS source.

## 12. V1 acceptance criteria

1. Every registry row in Section 5 has a reviewed descriptor, actual tool/skill, supported filters, effective GIS permission, location behavior, empty/error behavior, and mobile result adapter before any module is enabled.
2. Candidate resolution accepts text-only iOS requests and optional N-best alternatives, preserves the source transcript, returns 0–10 candidates, and never pads the list.
3. Candidate `accuracy` always means a versioned rank score; tests and UI copy do not call it a measured probability.
4. The engine covers the full registry: product/catalog/master/image search, explicit supplier and location lookup, PO/outstanding PO, all current Sales report families, all 15 POS-menu families, customer birthday and transaction intents, current inventory Quickview, and tenant knowledge search.
5. Tests include all modules with module-first and period-first word order, singular/plural forms, English and Thai, named-month/name ambiguity, typo/transposition/phonetic names, optional ASR alternatives, and unsupported filters.
6. Required examples include `boon po` with tenant supplier Born/Boon variants; `today sales`, `sales today`, `today sale`, `sale today`; explicit POS transactions today; `Born birthday`; `May sales` versus a supplier/name cue; `exchange items by SKU`; `stock today`; and bare jewelry terms that must remain product-search candidates in product context.
7. No transaction/result search runs during candidate generation. Selecting one candidate triggers at most one target-module read (plus required preflight/entity resolution) and returns only that module's normalized rows.
8. GIS login context is verified, tenant and actor assertions are server-derived, every protected MCP call enforces current user View permission and assigned locations, and no client-supplied identity/tool can widen access.
9. Result states distinguish `found`, `empty`, `unavailable`, `denied`, and `unsupported`; a GIS/MCP failure never becomes zero records.
10. Candidate p95 targets, module accuracy, action/period/slot accuracy, false entity correction rate, unsupported-filter drop rate, cross-module misroute rate, and empty/error classification are measured on a held-out dataset before rollout.
11. A reviewed fallback behavior exists for a module whose entity dictionary is stale/unavailable; the system preserves the raw term and does not fabricate a correction.

## 13. GIS MCP review evidence

The GIS MCP engineer reviews are recorded in [the capability review](../../chat_log/team_agent_qa/2026-12-14T16-14-04+07-00-gis-mobile-prompt-resolution-v1.md) and [the GIS actor-binding review](../../chat_log/team_agent_qa/2026-12-15T09-18-32+07-00-gis-mobile-prompt-actor-review.md). Key constraints include separate per-module schemas, Sales date parsing owned by FaroAI, bounded pagination (generally up to 100 rows), location scoping to the authenticated GIS actor, and distinct GIS permissions for visible menu modules. The current GIS tool schema remains authoritative during implementation.
