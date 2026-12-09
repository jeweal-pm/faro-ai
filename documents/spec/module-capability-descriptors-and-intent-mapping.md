# Module capability descriptors and prompt-to-module mapping

- **Status:** Proposed specification for review; not implemented
- **Date:** 2026-11-30
- **Related:** [Contextual prompt suggestions](contextual-prompt-suggestions.md), [ADR-0068](../adr/0068-contextual-prompt-suggestions.md), [ADR-0069](../adr/0069-post-answer-follow-up-prompts.md), [Short-form read prompts](short-form-read-prompts.md)

## 1. Purpose

FaroAI should understand which business module a user means even when the prompt does not use the exact module name or an existing prompt example. It should use a short, plain-language description for each module to improve semantic matching, then map the request to a supported action in that module.

The user-facing short description may be called a **tagline**. In the implementation and configuration, use the name **Module Capability Descriptor** because it contains routing metadata as well as display text. The tagline is one field in that descriptor; it is not the router by itself.

## 2. Problem statement

Today, FaroAI can show prompt suggestions when a phrase is unmatched, but this is separate from deciding what the prompt means. Users may type a module name, a synonym, a business term, an abbreviation, or a phrase like `exchange items`. If the phrase is not in a known pattern, it can be misrouted to product search or reported as an unsupported GIS filter even when it means a supported unfiltered list.

Adding a tagline alone will not fix routing. The matching flow must compare the prompt with structured capability metadata, identify the intended module and action, extract requested filters, and validate that the GIS tool supports those filters before execution.

## 3. Terminology

| Term | Meaning |
|---|---|
| Module | A business area such as Purchase Orders, Exchange, Sales Reports, Customer Birthdays, or Product Catalog. |
| Tagline | A short human-readable sentence describing what a module can do. It is suitable for showing in the interface and helps explain matches. |
| Module Capability Descriptor | The full, versioned module record containing the tagline, purpose, aliases, supported read intents and filters, examples, permissions, and unsupported operations. |
| Intent | The requested operation within a module, such as list, detail, count, or filter. |
| Match | A candidate relation between the user's prompt and a module/intent. A match is not authorization to access data. |

## 4. Descriptor content

Each descriptor should have a stable, reviewed schema:

```yaml
id: gis.exchange.read
module: Exchange
tagline:
  en: Review exchange transactions and their item lines by date or exchange number.
  th: ดูรายการแลกเปลี่ยนและสินค้าในรายการ โดยค้นตามวันที่หรือเลขที่ Exchange
purpose: Read-only lookup of Exchange transaction records and their returned line items.
aliases:
  en: [exchange, exchanges, exchange items, exchange transactions]
  th: [แลกเปลี่ยน, รายการแลกเปลี่ยน, สินค้าแลกเปลี่ยน]
intents:
  - id: list
    examples: [exchange items, show exchanges this month]
    supported_filters: [date_range, exchange_number]
    required_tool: search_exchange_transactions
    required_scope: gis:exchange:read
    risk: read_only
unsupported_filters: [customer, cashier, location, sku, status, reason]
```

The exact schema and permission scope names must be reconciled with the current GIS MCP `tools/list` and FaroAI authorization contract before implementation. The example above is illustrative and does not add a new GIS capability or scope.

Required descriptor fields:

- stable `id` and business `module` name;
- localized tagline and concise purpose;
- aliases and known business vocabulary in supported languages;
- supported intent names and representative prompt examples;
- supported filters/slots and their expected value formats;
- required MCP tool(s), tenant scope, and GIS actor view permission;
- explicit unsupported filters/intents and safe response behavior;
- result presentation type, such as product cards, table, chart, or text summary;
- risk class and workflow guardrails for any non-read intent.

## 5. Matching and execution flow

```mermaid
flowchart TD
  A[User prompt] --> B[Normalize text and detect language]
  B --> C[Find candidate descriptors from aliases, examples, tagline and purpose]
  C --> D{Clear module and intent?}
  D -- No --> E[Show up to four contextual suggestions]
  D -- Yes --> F[Extract entities and requested filters]
  F --> G{Intent and filters supported?}
  G -- No --> H[Explain the unsupported filter or ask for a supported form]
  G -- Yes --> I[Check tenant source, credential scope, tool approval and GIS user permission]
  I --> J{Authorized and available?}
  J -- No --> K[Return the specific permission or connection error]
  J -- Yes --> L[Call the selected GIS MCP tool]
  L --> M[Render using descriptor result presentation]
  M --> N{No records?}
  N -- Yes --> O[Show empty result and same-module suggestions]
  N -- No --> P[Show verified results]
```

### 5.1 Candidate generation

Use a layered matcher:

1. **Exact module anchors and aliases:** recognize unambiguous phrases such as `po`, `po outstanding`, `exchange items`, `sales by sku`, and their approved Thai equivalents.
2. **Descriptor similarity:** compare normalized prompt tokens and phrase meaning against localized tagline, purpose, aliases, and examples. This layer handles synonyms and paraphrases that are absent from the exact alias list.
3. **Jev or a configured classifier when needed:** use only when the prompt is ambiguous or needs semantic interpretation beyond reliable deterministic matching. Ask it to select from known descriptor IDs and return structured intent/slots; it must not invent a module, tool, filter, permission, or GIS identifier.
4. **Validation:** validate the chosen descriptor ID, intent, and filters against the server-side registry and current MCP schema. Reject unsupported fields before calling GIS.

### 5.1.1 Bounded cross-module lookup for ambiguous names

The FaroAI discovery screen is also a product search, but an unanchored name can refer to more than a product. `blueberry`, for example, might be a product/model, collection, or company/supplier. FaroAI should consider a small set of plausible modules before saying that the term was not found, without searching every module indiscriminately.

- Generate at most **three plausible module candidates** from the prompt, screen context, and Module Capability Descriptors. In the discovery screen, product/catalog is the default candidate; a company-like term may add suppliers. Do not add transaction, customer, or other modules without a clear semantic cue.
- Before calling any candidate module, check that it is read-only for this request and that the current tenant source, tool approval, credential scope, and GIS actor permission allow the lookup. Skip modules that are not authorized; never use one module's permission to query another.
- Run bounded searches only in the authorized candidate modules, with a strict per-tool result limit and tenant isolation. Do not broaden a failed or ambiguous search into an all-record scan.
- If only one module returns verified matches, show the result with its module label. If multiple modules return matches, show grouped, clearly labeled results or ask which module the user meant; never merge unlike records into one table or claim one interpretation is certain.
- If every applicable, authorized lookup succeeds and returns no match, say that no match was found **in the searched modules**. Do not claim that the term does not exist anywhere in GIS.
- If one or more candidate lookups fail, report only confirmed matches and make clear that the lookup was incomplete; do not convert tool/permission/verification failure into zero results.
- Do not search customer records or expose customer PII for an unqualified name such as `blueberry`. Customer lookup requires an explicit customer/birthday/contact intent and its existing permission checks.
- A clear module anchor takes precedence over cross-module lookup. For example, `exchange items by SKU` stays an Exchange request and must report the unsupported filter; it must not search the jewelry catalog or supplier records for the SKU phrase.
- If a prompt includes an entity name and a module anchor but the requested intent remains ambiguous, ask a short clarification instead of silently switching modules.

The descriptor is input to matching, not an executable prompt or arbitrary code. The first implementation should remain small and measured: exact alias matching plus a similarity/classifier fallback. Do not require a Qdrant collection for this catalog unless evaluation shows the module count or language coverage makes local matching insufficient.

### 5.2 Confidence and ambiguity

- A high-confidence, single candidate may continue to filter and authorization validation.
- If two or more modules are plausible, show up to four options with the module name, tagline, and example prompt; do not silently choose one.
- A low-confidence **module** match with no explicit module anchor should retain the discovery screen's product-catalog fallback, since a short term may be a valid jewelry model name. Only after a successful zero-result product search may the system offer module suggestions. A clear module anchor must never fall through to product search.
- An explicit module anchor takes precedence over words that also occur as names. For example, `Born PO` means PO search with `Born` as a supplier query; `Born birthday` means customer birthday search for `Born`.
- If a module is clear but a requested filter is unsupported, keep the module and explain the filter limitation. Do not label it as an unknown prompt or silently drop the filter.

### 5.3 Suggestions

Suggestions remain separate from route selection:

- Taglines explain the module and help contextualize suggestions.
- Suggested prompts must be examples backed by an implemented intent descriptor.
- A suggestion click submits a fresh request through the normal authorization and GIS validation path.
- A prior permission, consent, or confirmation does not transfer to a new request.
- Permission, credentials, MCP transport, and GIS verification errors must not be converted to suggestions or “no records.”

### 5.4 Post-answer related follow-up prompts

After a successful answer, FaroAI may show a small set of clickable follow-up prompt cards, similar to the related-question cards in the reference image. These cards help the user continue from the current result. They are distinct from:

- **Pre-search disambiguation:** options shown when the prompt could mean multiple modules or intents.
- **Empty-result alternatives:** same-module prompts shown after a successful search returns no records.
- **Post-answer follow-ups:** prompts shown after a successful answer with verified records or a supported summary.

Behavior and safety requirements:

- Show at most **three** cards. Each must be a complete, natural-language prompt that the user can understand before selecting it.
- Use a versioned follow-up catalog keyed by module descriptor and source intent. Each entry must declare its localized prompt template, target read-only intent, eligibility conditions, allowed slots, execution mode, and required capability. Do not generate arbitrary prompt text from the answer.
- Generate candidates in this order: (1) load templates for the successfully executed module/intent; (2) filter by the verified result metadata and supported target capabilities; (3) fill only declared slots from values already visible in that result; (4) remove duplicates and candidates that repeat the current request; (5) order the remaining candidates by a reviewed priority and take up to three. If none remain, show no cards.
- Keep every candidate one logical step from the current task and in the same module by default. A cross-module suggestion is allowed only when the user explicitly asked for that transition and a descriptor defines it; ordinary follow-ups must not jump modules or broaden into unrelated discovery.
- Prefer useful next questions that can be answered from the displayed verified result set (for example, asking for a count, or details for a listed record). Do not suggest an analysis, comparison, export, or filter unless that target operation is explicitly supported by the applicable descriptor and runtime.
- If the current response contains no usable verified records, is only a generic acknowledgement, or has an authorization, credential, transport, MCP, or GIS verification error, do not show post-answer cards. Use the separate empty-result behavior only for a successful zero-record response.
- A card click creates a **new user request** and follows normal module matching, tenant resolution, consent, credential/tool approval, GIS actor-permission, supported-filter, and response-validation checks. Prior authorization or consent is not inherited.
- Before displaying a card, confirm its target capability is implemented and enabled for the tenant. Do not perform speculative MCP calls just to populate cards. Recheck authorization when the user clicks; the prior successful request does not grant access to the target intent.
- The initial release must not offer mutation prompts such as create, edit, approve, cancel, or receive. Any future write-capable suggestions require their own explicit confirmation workflow and descriptor risk controls.
- Use the language of the user's latest prompt when a reviewed localized template exists; otherwise omit that candidate rather than returning a confusing mixed-language card.
- Do not place private customer data, secrets, hidden tool names, or unverified claims inside suggestion text. A record-specific follow-up may reference only a non-sensitive identifier already visible to that user in the verified result. Never put customer names, contact details, birthdays, or other PII into a card.
- If the system cannot produce a useful, supported next prompt, show no cards; do not fill the space with generic or misleading suggestions.

#### Candidate source and ranking

The first release uses reviewed templates and deterministic eligibility/ranking rules; it does not call Jev or another model to invent or rank follow-ups. This keeps latency and cost predictable and makes every card auditable. A future model may only re-order a prevalidated candidate list; it may not add, rewrite, or broaden candidates, and must not receive raw records or customer PII.

Each follow-up catalog entry should have this shape (illustrative):

```yaml
id: po.list.show_line_items
source_descriptor: gis.purchase_orders.read
source_intent: list
prompt:
  en: Show the line items for {po_number}.
  th: แสดงรายการสินค้าใน PO {po_number}
target_intent: detail
target_descriptor: gis.purchase_orders.read
execution_mode: fresh_gis_read
eligibility:
  requires_nonempty_result: true
  requires_visible_field: po_number
  requires_target_capability: true
allowed_slots: [po_number]
priority: 10
```

`execution_mode` must be one of:

- `displayed_result`: answer only from the already verified rows actually displayed, and label/count that scope accurately;
- `fresh_gis_read`: the card prompt starts a new GIS lookup for current data and must pass the normal checks again.

Do not imply that a count over the displayed page is the count of all matching records. If the user asks for a total across all pages, only suggest it when the GIS capability returns a verified total or supports a fresh complete count query.

Candidate ranking should be deterministic: first require exact descriptor/capability eligibility, then prefer (a) direct detail of a visible result, (b) a useful aggregation of the current result set, and (c) a supported narrowing/filter continuation. Resolve ties with the catalog's reviewed priority. Do not use semantic similarity as a substitute for capability validation. Remove the original query and semantically duplicate cards before selecting the top three.

Examples (subject to actual descriptor and tool support):

| Successful answer | Example follow-up cards |
|---|---|
| PO list | `Show the line items for PO-21`; `Show pending POs` (only if the status intent is supported) |
| Exchange list | `Show exchanges from this month`; `Search by exchange number` (only for supported date/number filters) |
| Product results | `Show rings only` or `Filter by yellow gold` (only if that product filter is supported) |
| Sales report | `Show sales by stone` (only if the report family is enabled and authorized) |

These are examples of candidate construction, not a promise that every module exposes those operations. The module registry is authoritative.

## 6. Security and authorization

- A module match never grants access. Tenant identity, connection, app credential scope, approved tool, and GIS actor View permission remain authoritative at execution time.
- Match against the global capability registry, but never include customer names, tenant records, private product data, or database values in the descriptors or suggestion index.
- Only show records after the selected tenant's GIS call succeeds and the response is validated.
- Customer PII remains on its existing tenant-scoped, model-provider-isolated path.
- Descriptors must explicitly distinguish read-only lookup from create, edit, approve, cancel, or receive workflows. A read tagline must never imply that a write is available.
- Unsupported filters must not be broadened into an unfiltered search. If the user asks `exchange items by SKU`, and GIS supports only date range or Exchange number, stop with a precise capability explanation.
- Do not treat matching metadata as a permission scope, MCP tool name, GIS ID, or tenant selector.

## 7. Example behavior

| Prompt | Descriptor match | Expected behavior |
|---|---|---|
| `blueberry` | No explicit module anchor; product/model and possibly company/supplier | Search only the small set of relevant, authorized read modules (normally product catalog, and supplier when company-like context supports it). Label results by module; ask if results exist in multiple modules. |
| `Blueberry price` | Product Catalog → price lookup | Search the product catalog for the named model and display GIS-returned price only. |
| `exchange items` | Exchange → list | Call the existing list tool without invented filters; show returned exchange line items. |
| `exchange transactions this month` | Exchange → list by date range | Pass the resolved date range after verifying the MCP schema. |
| `exchange items by SKU RING-01` | Exchange → list, unsupported SKU filter | Explain that GIS does not support this filter; do not call an unfiltered list. |
| `po out stand` | Purchase Orders → outstanding | Normalize to the dedicated PO-outstanding intent and validate that tool and permissions are available. |
| `born po` | Purchase Orders → supplier PO list | Resolve `born` as a supplier query in the tenant; search PO only after a unique GIS supplier match. |
| `show sales by material` | Sales Reports → candidate report | If “material” maps uniquely to a supported report alias, route there; otherwise show report options. |
| `show customer birthdays in June` | Customer Birthdays → month list | Use the dedicated read-only customer lookup and existing PII safeguards. |

## 8. Governance and maintenance

- Descriptors are version-controlled FaroAI configuration, reviewed when a module or MCP capability is added or changed.
- Keep aliases/examples grounded in actual tool schemas. Never write aspirational capability text as if it were already implemented.
- Maintain localized taglines and aliases together so Thai and English prompts have equivalent coverage.
- Each descriptor change should cite the supporting MCP tool and scope contract, update the prompt catalog where relevant, and include parser/classifier evaluation examples.
- Tenant data, user prompts, and search results are not automatically used to rewrite global descriptors. Any learning process must follow the separate consent and tenant-isolation policies.
- Do not store this small, versioned module catalog in Qdrant by default. Consider vector indexing only after offline evaluation demonstrates a material improvement over deterministic aliases plus a bounded semantic matcher.

## 9. Acceptance criteria for a future implementation

1. Every implemented read module has a reviewed descriptor with tagline, aliases, examples, supported filters, required tool/scope, and empty/error behavior.
2. Prompts not using the exact module name can map to the correct module through aliases or semantic similarity without being misrouted to product search.
3. Ambiguous prompts produce up to four contextual suggestions when needed. An unanchored name may be searched in a bounded set of semantically plausible, authorized modules; suggestions are offered only after successful empty searches or when the user clearly asks for module guidance.
4. Unsupported filters remain attached to the intended module and are reported clearly; the system never drops them or broadens the search.
5. Each matched prompt still passes the existing tenant, tool-approval, credential-scope, actor-permission, and response-validation checks.
6. The router returns structured, validated intent data (descriptor ID, intent ID, extracted slots, confidence, and reason) and never accepts a model-invented tool name or GIS ID.
7. Evaluation includes Thai and English paraphrases, abbreviations, spelling errors, name/module collisions, unsupported filters, empty results, and permission/tool failures.
8. Metrics distinguish correct module match, correct intent/slot extraction, supported-filter validation, authorization outcome, and final GIS result. A module match alone is not counted as a successful search.
9. Successful responses show no more than three post-answer cards, and each card maps to a supported read-only intent; errors and unsupported capabilities never produce misleading cards.
10. Every card is traceable to a catalog entry and has passed deterministic module, capability, result-shape, language, privacy, and duplicate checks before display.
11. Display-only counts are explicitly scoped to displayed rows; any wider count or detail request is a fresh, authorized GIS read.
12. Evaluation shows zero unsupported-target cards, zero cross-module drift, and zero customer-PII disclosure. Relevance is reviewed on Thai and English examples before release.

## 10. Open decisions before implementation

- Which routing layer should supply semantic similarity in the first release: Jev's structured classification, an existing local embedding/model path, or a minimal non-model matcher?
- Should taglines appear to users only in suggestions, or also in the module picker/debug view?
- Which modules are in the first release beyond existing Product, PO, Exchange, Customer Birthday, and Sales Report flows?
- What confidence thresholds should trigger execution versus clarification? Set them from a labeled evaluation set rather than intuition.
- Should the existing global suggestion catalog remain visible even if a tenant has not enabled a module tool, consistent with ADR-0068, or should suggestion visibility become tenant-capability-aware?

## 11. Scope boundary

This proposal defines discovery, matching, validation, and suggestion behavior. It does not add GIS MCP tools, change GIS schemas, grant permissions, execute business writes, change Qdrant, or authorize prompt-based mutation shortcuts. Implementation should begin only after the open decisions and descriptor schema are reviewed.
