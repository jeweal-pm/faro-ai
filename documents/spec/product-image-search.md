# SPEC: Tenant product image indexing and visual search

- **Status:** Local implementation includes generated visual tags, exact normalized-tag lookup, and image embeddings. Migrations 030 and 031 are applied locally; focused exact-tag tests, Python compilation, and local AI-service health passed. A local demo3 exact-tag lookup found 3 `faceted` products in about 17–22 ms at the database lookup stage. Live GIS end-to-end latency and production behavior have not been verified; the broader AI-service suite still has failing tests.
- **Date:** 2026-12-08
- **Decisions:** [ADR-0070](../adr/0070-product-image-reindex-credit-accounting.md), [ADR-0071](../adr/0071-cross-modal-text-search-over-product-image-vectors.md), [ADR-0072](../adr/0072-separate-product-embedding-price-caps.md), [ADR-0073](../adr/0073-product-image-visual-tags.md)

## Purpose

Let a tenant index product catalog images into a versioned Qdrant image-vector
collection, then search its own catalog with either a reference image or a typed
product query. A typed product query is embedded into the same model-specific
multimodal space as the indexed images. Existing GIS text search stays active as
a parallel source and fallback. Qdrant is a retrieval index; current product
facts must still be read from GIS.

## Search routing and Qdrant collections

The selected module and tool determine which search path runs; Jev does not
choose a Qdrant collection from free-form prose.

| Request route | Search source | When it runs |
| --- | --- | --- |
| Product lookup | Tenant's approved GIS `search_products` tool | First, for every routed product lookup |
| Exact visual-tag match | Tenant/model-filtered normalized tag terms in PostgreSQL, then authorized GIS hydration | First for an unfiltered text product query that exactly matches a complete stored visual tag |
| Product text/image semantics | Model-specific `faroai_product_images_v1_<model>` collection | Only when there is no exact tag match and unfiltered GIS text results do not directly match requested product terms, or the user supplied a reference image |
| Approved knowledge question | `approved_knowledge_v1` and `base.knowledge-answer` | Only after routing to the knowledge-answer workflow |
| Existing product text-vector reranking | Configured `faroai_products_v1` product-text collection | Only for a product request that lacks a strong direct GIS match and has no explicit filters; it is separate from both knowledge and image collections |
| PO, inventory, customer, exchange, sales or other GIS module | Its approved GIS MCP tool | Never query product-image Qdrant for these modules |

Every Qdrant query applies the authenticated `tenant_id` filter. Product-image
search also applies the active `embedding_model` and `tag_model_id` filters. Knowledge, legacy
product text, and product image vectors stay in separate collections and use
separate skills or service paths.

## Typed text-to-image product search

- Run only after FaroAI has routed the request to the tenant's approved GIS
  `search_products` tool and completed the existing Product View check. Never
  send PO, customer, sales, knowledge or other non-product prompts to either
  product-image search path.
- For an unfiltered text query, compare its entire NFKC-normalized,
  case-insensitive phrase with active indexed visual tags before broad GIS
  lookup. On an exact tag hit, return only those matching products; hydrate
  each candidate through the approved GIS tool and display only exact GIS
  product-ID matches. Do not append generic GIS or semantic-neighbor results.
  This path does not call Jev for a compact catalog probe, OpenRouter query
  embedding, or Qdrant. For example, `faceted` returns only the products whose
  active stored tags contain the complete term `faceted`.
- If there is no exact full-tag hit, run the ordinary GIS product search. For a
  request with no explicit filters, if a returned GIS record contains every
  meaningful requested term or the exact normalized query phrase, use that
  direct result and skip multimodal text embedding and product-vector
  reranking. This is the fast path for simple product names, SKUs, metals,
  stones and item lookups.
- Only if the direct GIS result is empty or does not match the requested terms,
  and the request has no explicit filters, may FaroAI embed the bounded query
  with the active image model and search its same 1024-dimensional multimodal
  space. User-supplied reference images continue to use the image-query path.
  Models and dimensions must match; a mismatched or stale index is not queried.
- Query Qdrant with mandatory `tenant_id` and `embedding_model` filters. The
  user query is not stored in Qdrant or persistent logs. A bounded five-minute
  process-local cache may reuse a successful text vector, keyed by a digest of
  tenant, model, and normalized query; it stores neither the raw query nor
  product results.
- Hydrate a small bounded number of Qdrant candidates through the same
  authorized GIS tool. Accept a row only if its GIS product ID exactly matches
  the Qdrant ID and its SKU agrees when GIS returns one. Merge only verified
  GIS records, deduplicate by product ID, and rank verified image matches
  before remaining lexical results. Candidate SKU lookups run only for Qdrant
  matches missing from the ordinary GIS result, with at most four parallel
  lookups and a ten-second wait cap. Never show a Qdrant payload as a product
  record.
- GIS currently has no exact product-ID/SKU input filter and each `search_products`
  call returns at most ten lexical results. Candidate hydration is therefore
  bounded and best-effort: a candidate absent from GIS's result for its SKU is
  not shown. A future exact batch lookup can improve recall without changing
  the tenant/model filters.
- Keep existing user filters authoritative. Do not supplement a search with
  image candidates when the request has filters that would not be confirmed by
  GIS. The normal product search continues to determine whether a requested
  filter is supported and applied.
- A text provider call is allowed only when a model-request credit is reserved
  and the enabled OpenRouter connection has a recently verified text input
  price within its separate product-embedding input cap. This cap does not
  affect chat-model eligibility. A dispatched text embedding uses the ordinary
  model-request credit, not the reindex-credit balance. Cache hits,
  absent indexes, missing approval, and pre-dispatch provider failures do not
  incur a provider call. The configured OpenRouter data-collection policy
  applies to the query text.
- A failed or unavailable image-vector lookup must not fail the ordinary GIS
  text search. When the embedding call was dispatched but retrieval fails, the
  request credit is still settled because the provider call may have incurred
  cost.

## Metadata embedded with each product image

- GIS MCP returns an allowlisted `catalog_metadata` object containing only
  product/item name, product type, collection, metal, stone names and
  shape/cut/setting/group, color, style, size, tags, occasion and lifestage.
  All strings and lists are bounded and cleaned in GIS before leaving the
  tenant catalog tool. Price, cost, stock, certificates and customer data are
  excluded.
- FaroAI builds a deterministic text segment, at most 240 characters and 70
  whitespace-separated pieces, from those fields. It sends that text and the
  image together in one request to the selected multimodal model; it does not
  ask Jev to invent tags. The vector captures the visual image and the metadata
  text in the model's shared space. The raw text is stored only with the
  resumable job item until processing finishes; it is not written into the
  Qdrant payload.
- During an explicitly started reindex, a separate allowlisted OpenRouter
  vision model inspects that same image and returns bounded JSON visual tags:
  item type, visible color, visible stone shape, design features and search
  phrases. It must describe only visible appearance and must not claim
  gemstone identity, metal composition or purity, brand, SKU, price, stock or
  certification. Empty tag arrays are valid when nothing is clear.
- Store generated tags separately from GIS metadata in tenant-scoped PostgreSQL
  job-item and index rows. Append a short, bounded rendering of those tags to
  the metadata text sent with the image to the multimodal embedding model. This
  lets typed searches use image-derived descriptors without treating them as
  verified product facts. Also store a normalized exact-match `image_tag_terms`
  array beside the JSON tags and index it with PostgreSQL GIN; a B-tree scope
  index covers tenant and active model versions. Qdrant stores the resulting
  vector and tag-model version needed for retrieval/recovery, not the tag
  strings themselves.
- The visual-tag model is selected platform-wide and recorded on each reindex
  job and index row. A change to either the embedding model or tag model makes
  prior vectors ineligible for active visual search until reindexed. Search
  filters both model IDs as well as tenant ID.
- GIS includes sanitized metadata in `image_version`. If tags or product
  descriptors change, preview marks the product for reindexing even when its
  image URL is unchanged. A change in either selected model also marks it for
  reindexing.
- Metadata affects similarity only. Displayed product facts and filter
  decisions still come from the authorized current GIS result.

## Embedding-model selection

- The platform administrator selects one product-image embedding model in
  **Admin → Runtime settings**. The setting is global; Jev does not choose a
  model per request or tenant.
- The selector allowlists four OpenRouter models:
  `voyageai/voyage-multimodal-3.5-20260727`,
  `amazon/titan-embed-image-v1`, `perplexity/pplx-embed-v2-context-0.6b`, and
  `google/gemini-embedding-2`. The adapter requests 1024 dimensions. The
  Backoffice marks Titan as the lowest listed image price and Voyage as the
  recommended quality pilot; these are catalog estimates and must be checked
  against the provider's verified per-image price and configured cost cap.
- The selected model ID is stored in `platform_runtime_settings` under
  `product_image_embedding_model`, with an admin audit event. Saving it does not
  call the provider or start a job.
- Inference uses the encrypted, enabled OpenRouter provider connection that
  allowlists the selected model and has recent verified image and text-input
  prices within their separate caps. Image reindex requires both caps because
  it sends catalog text and an image together. A reference-image query requires
  the image cap; a typed text query requires the embedding input cap. Neither
  cap changes chat model eligibility. Requests follow `OPENROUTER_DATA_COLLECTION`.
  Live model/API compatibility,
  query-image support, terms, data handling, region, egress, jewelry relevance
  and cost still require verification.
- Visual tagging uses one of the separately allowlisted OpenRouter vision
  models (Gemini 2.5 Flash Lite or Gemini 2.5 Flash). Its input and output
  token prices have independent administrator-set caps; those caps do not
  change Jev/chat or embedding-model eligibility. The selected model must be
  discovered and have recent verified prices within both caps before Start.
  Preview never sends images to either provider. Reindex calls the tag model
  and then the selected embedding model for each eligible image.
- Each model uses a separate Qdrant collection. Changing the selected model
  requires reindexing; searches query only the selected model's tenant-filtered
  index. Do not mix model versions or dimensions in one collection.
- The selector starts with no model selected; no paid provider is enabled by
  default.

## Tenant MCP catalog source

- A reindex job must read products through that tenant's own configured and
  approved GIS MCP connection. Do not query the GIS database directly from
  FaroAI, use a deployment-wide/demo tenant connection, or accept a tenant ID
  or image URL supplied by the browser as authority.
- The current GIS MCP `search_products` tool is not a bulk catalog contract: it
  requires a search query, returns at most 10 results, has no cursor pagination,
  and its underlying candidate query is capped at 100 and applies search/display
  filters. It must not be looped over or treated as a complete reindex source.
- GIS MCP needs a dedicated read-only, cursor-paginated catalog-image listing
  operation (proposed name: `list_catalog_product_images`). Each page must
  return stable `product_id`/SKU, a safe image asset reference, an image content
  or version marker, and enough state to distinguish eligible, missing,
  deleted and inaccessible images. Page size and total work must be bounded.
- Every page must resolve the tenant to its GIS organization server-side and
  enforce the tenant connection's approved tool in FaroAI. Standalone FaroAI
  uses that tenant's configured GIS MCP service connection; it does not require
  a GIS browser login or actor assertion. GIS validates its shared `MCP_API_KEY`,
  signed tenant context, replay protection, and a unique active
  tenant-to-organization mapping. GIS does not receive FaroAI's per-tenant tool
  allow-list or validate a separate GIS API key for each tenant. If a GIS actor
  assertion is supplied, GIS also enforces that actor's current Product View
  permission and rejects an invalid assertion. FaroAI never accepts
  organization/database names from the browser or stores a GIS user's reusable
  token. FaroAI signs with `FAROAI_GIS_MCP_CONTEXT_SECRET`; GIS MCP verifies the
  same secret through `GIS_FAROAI_MCP_CONTEXT_SECRET`. GIS separately uses its
  shared `MCP_API_KEY` for MCP request authentication.
- The worker fetches only HTTPS product-image paths on the fixed
  `gis247.s3.amazonaws.com` host returned by the GIS listing. It rejects query
  strings and redirects, applies response size/time limits and verifies JPEG,
  PNG or WebP signatures. Never fetch arbitrary URLs or write image bytes/full
  URLs to Qdrant, job logs or credit ledgers.
- Pilot scope is one current `main_image` per product. If the scope later
  expands to alternate/product-gallery images, MCP must return a stable asset ID
  for each image and the preview/credit estimate must count each image asset
  separately.
- Preview and job execution use the same MCP catalog contract. Preview counts
  eligible/unchanged/missing/invalid assets without calling the embedding
  provider. Starting a job rechecks the source, reserves the resulting image
  count, and then embeds only changed eligible image versions.

## Incremental processing and recovery

- The reindex worker streams the catalog page by page. It never downloads or
  keeps the tenant's complete catalog or all image bytes in memory at once.
- Keep MCP page size and image inference concurrency bounded. The current worker
  processes one image at a time. Tune from provider limits, instance memory,
  latency and observed throttling. One dispatched image consumes one reindex
  credit.
- Process a bounded page, persist per-image outcomes, then persist the next MCP
  cursor/checkpoint. Use a stable idempotency key based on tenant, product,
  image version and model/collection version so a retried page cannot create
  duplicate vectors or double-charge the same inference attempt.
- Persist status and progress per image: queued, fetched, unchanged/skipped,
  inference dispatched, embedded, indexed, or failed with a safe error code.
  One bad or missing image must not stop the rest of the catalog.
- On worker restart, continue from the last durable cursor and resume unfinished
  items. Do not automatically repeat an inference with an ambiguous outcome;
  mark it for reconciliation or an explicit retry, which is a new billable
  attempt and uses a new credit.
- Continue until MCP reports the terminal cursor, then reconcile totals for
  eligible, indexed, unchanged, skipped and failed images. “Complete” means all
  eligible images observed in the scan were handled; missing or inaccessible
  images remain visible as skipped/failed, not silently counted as indexed.
- Credits are reserved for the previewed eligible count. Consume one reserved
  reindex credit when an image is dispatched to OpenRouter. Release a unit if
  fetching or validation fails before provider dispatch. Worker interruption
  keeps remaining reservations attached to the resumable job.

## Actors and permissions

- **Platform administrator:** grant or correct a tenant's reindex-credit balance;
  view the separate available, reserved and consumed balances and audit ledger.
- **Tenant administrator:** view only their tenant's image-index status and
  reindex-credit balance, request/retry an eligible catalog reindex, and view
  progress. Cannot allocate quota, change provider configuration or select a
  different tenant.
- **Tenant user:** search only the authorized tenant catalog. Normal tenant
  authentication, catalog access and result policy continue to apply.

All tenant identity is taken from the authenticated server context. A browser
parameter cannot select `tenant_id`, Qdrant collection or filter. Platform admin
access remains behind the existing admin session, CSRF and audit controls.

## Reindex-credit rules

1. Reindex credits are separate from model-request credits and are not money,
   tokens, or a promise of exact provider cost.
2. The current meter is one credit per catalog image when its first paid
   visual-tagging or image-embedding request in a reindex attempt is dispatched.
   That same credit covers tag generation and embedding; it is not a dollar or
   token conversion. Local image embedding is not part of this design.
3. A product image whose content hash and compatible active embedding version
   already exist is skipped and costs zero. A changed image or incompatible
   model/version is sent again and costs one unit per actual inference call.
4. Show the eligible image count and required credits before queueing. Reserve
   credits atomically against available balance so concurrent jobs cannot spend
   more than the tenant has. Do not queue a paid call if reservation fails.
5. Before the first paid tag or embedding request for an image is dispatched,
   move its unit from reserved to consumed. A provider timeout or invalid tag or
   vector response still consumes it because the provider may have charged.
   Failures before any provider request release the unit. A later reindex
   attempt that dispatches a new paid request consumes a new unit. Idempotency
   keys distinguish worker redelivery of one attempt from a later attempt.
6. Every grant, adjustment, reservation, charge, release and reconciliation is
   an append-only ledger event. Store actor/system identity, reason, tenant,
   correlation ID, idempotency key, job, stable image/product reference and
   timestamp. Never store image bytes, secret URLs or provider credentials in
   the ledger.
7. Platform administrator grants/adjustments are transactional and idempotent.
   A negative adjustment cannot make available balance negative. The tenant
   cannot self-grant.
8. Reference-image searches use the ordinary model-request credit when the
   OpenRouter query-image embedding is dispatched. This is separate from
   reindex credits. Credit expiration, rollover, USD conversion and payment are
   not defined by this version.

## User flow

1. Tenant administrator opens **Product image indexing** in the tenant workspace.
2. FaroAI calls the dedicated read-only listing operation through this tenant's
   approved GIS MCP service credential and reports eligible,
   already-current, missing, invalid and inaccessible image counts. It does not
   use `search_products` for bulk enumeration, and no embedding provider is
   called for preview.
3. The page shows embedding and visual-tag models, region, estimated reindex credits,
   current available balance and any estimated shortfall. It also explains the
   separate policy for reference-image searches before that query feature is
   enabled.
4. The admin confirms a single-tenant job. The API validates tenant scope and
   permission, rechecks the eligible count, reserves credits in one transaction,
   then enqueues durable work.
5. The worker resumes cursor-paginated reads through the same tenant MCP
   connection, rechecks tenant/tool authorization, obtains each image through
   the approved retrieval path, checks type/size/version, asks the selected
   vision model for appearance-only tags, appends those tags to the bounded GIS
   metadata text, submits the image and text to the selected embedding model,
   writes tenant/product/model/version vectors, stores tags in PostgreSQL, and
   settles each reservation.
6. The page shows queued/processing/completed/partial/failed/reconciliation
   state, processed/total images, skipped/failure counts and safe error reasons.
   Worker restarts resume from durable page/item checkpoints. Items whose
   provider call never started can be attempted again; an ambiguous dispatched
   call is reconciled instead of repeated automatically. A later reindex attempt
   is a new metered attempt.
7. FaroAI checks for tenant vectors under the selected OpenRouter model, embeds
   an uploaded reference image, and searches that model's Qdrant collection
   with mandatory tenant/embedding-model/tag-model filters. A typed product query first searches
   GIS; exact/strong direct results bypass embeddings. Only weak or empty
   unfiltered direct results may use a text embedding and the same image
   collection. Candidate IDs must be confirmed by GIS before display. Query
   embeddings use one ordinary model-request credit when OpenRouter is
   dispatched; they never consume reindex credits. If compatible vectors or
   provider approval are absent, ordinary GIS text search remains available.

## Storage and isolation

- PostgreSQL stores the credit account and append-only ledger, catalog image
  source metadata/content hash, embedding and tag model versions, generated
  visual tags, durable job/item state, and active collection version.
- Qdrant image vectors use a model-specific collection separate from both
  approved-knowledge vectors and legacy product-text vectors. Each image
  collection is shared across tenants with tenant-scoped payload indexes and
  mandatory `tenant_id`, `embedding_model` and
  `tag_model_id` filters in every server-side operation.
- This is tenant-scoped retrieval indexing, not model training or cross-tenant
  learning. A vector from one tenant must never be returned to another tenant.
- Payload fields are limited to tenant ID, stable product ID, image identifier
  or content hash, embedding/tag model versions and required retrieval metadata. Do not store
  catalog metadata text, image bytes, full image URLs, price, stock, customer
  details, or credentials.
- Product name, price, stock, and availability are hydrated from the authoritative
  current source. Qdrant scores never become business facts.
- Per-tenant Qdrant collections/shards/instances are explicitly deferred to the
  separate [physical isolation plan](../infra/qdrant-tenant-physical-isolation-plan.md).

## Image-source security and data handling

- Use the tenant's approved GIS MCP service credential as the catalog source;
  do not read product rows directly from the GIS database. GIS MCP provides the
  cursor-paginated `list_catalog_product_images` tool for reindex enumeration;
  `search_products` is used to hydrate search results, not bulk-enumerate them.
- The worker accepts only HTTPS product-image paths from the exact
  `gis247.s3.amazonaws.com` host, rejects query strings and redirects, bounds
  bytes/time, and validates JPEG/PNG/WebP signatures. Keep the host/path rules
  narrow if GIS changes image storage.
- Avoid logging image URL query strings, image bytes, raw provider requests or
  credentials. Use bounded, redacted error categories.
- Before sending catalog images to an external model, approve provider terms,
  region, retention, training/data-use settings, network egress and budget.
- Deletion or source ownership changes must remove/supersede only the owning
  tenant's image points and close/refund only eligible outstanding reservations.

## API contract

- `GET /tenant/v1/product-image-reindex/status` — implemented; tenant-session
  protected status for that tenant's balances, GIS connection/tool approval,
  selected embedding/tag models, image-index readiness and latest job.
- `POST /tenant/v1/product-image-reindex/preview` — implemented; queues a
  paginated metadata preview without calling OpenRouter.
- `GET /tenant/v1/product-image-reindex/jobs/:jobId` — implemented; returns
  tenant-scoped progress and safe error codes.
- `GET /tenant/v1/product-image-reindex/history?limit=&offset=` — implemented;
  returns a paginated history for the authenticated tenant, including request
  and start timestamps/actors, model, status and product/image outcome counts.
- `GET /tenant/v1/product-image-reindex/jobs/:jobId/items?limit=&offset=` —
  implemented; returns bounded, paginated product names, SKUs and item outcomes
  for a job, including stored visual tags. It omits image paths, embedding text,
  vectors and credentials.
- `POST /tenant/v1/product-image-reindex/jobs/:jobId/start` — implemented;
  rechecks model/provider and credit availability, reserves credits atomically,
  records the tenant administrator who started the job, and queues it.
- Retry, cancel and a tenant credit-ledger API/UI are not implemented in the
  current local workspace.
- Platform admin: `GET /admin/v1/tenants/:tenantId/reindex-credits/ledger` and
  `POST /admin/v1/tenants/:tenantId/reindex-credits` for audited grants or
  corrections. These admin endpoints are implemented.
- Platform admin: `GET/PUT /admin/v1/system/product-image-embedding-model` to
  read/save the allowlisted global model preference. The OpenRouter embedding
  adapter and local worker are implemented.
- Platform admin: `GET/PUT /admin/v1/system/product-image-tag-model` to
  read/save the allowlisted global vision-tag model. Tag generation has
  separate input/output price caps under **AI providers** and runs only after
  a tenant starts reindex.
- GIS MCP: `search_products` and `list_catalog_product_images` support the
  actorless service path only when GIS dynamic-tenant verification, fresh signed
  tenant context/replay checks, and a unique active tenant-to-organization
  mapping are configured. GIS uses its shared `MCP_API_KEY`; FaroAI separately
  checks that the exact tenant GIS connection is enabled and approves the tool.
  The image-list tool returns organization-scoped product-image S3 paths and
  bounded `catalog_metadata` fields for product name/type/collection/metal,
  stone attributes, color/style/size, tags, occasion and lifestage. The tenant
  must refresh/discover and approve it. The GIS source change is local; its
  service has not been rebuilt or restarted yet.

Every response uses the existing safe envelope and correlation ID. No endpoint
returns Qdrant credentials or provider credentials.

## Acceptance criteria

- [ ] Admin can grant/adjust reindex credits per tenant, with required reason,
  idempotency and audit entry; this is separate from model-request credits.
- [x] Platform admin can select only allowlisted embedding and visual-tag
  models; saving preferences does not call a provider. Reindex records both
  versions, and search only uses vectors created with the selected versions.
- [ ] Available, reserved and consumed balances reconcile exactly with ledger
  deltas and cannot become negative under concurrent job reservations.
- [ ] Reindex scans via bounded MCP pages and one-image worker steps; progress is
  durable per image, worker restart resumes from checkpoints, and a failure on
  one image does not stop the remaining eligible catalog. Implementation exists;
  crash/recovery behavior has not yet been exercised locally.
- [ ] One credit covers one image's first paid visual-tagging and embedding
  attempt; unchanged current vectors consume none. Implementation exists;
  settlement has not yet been exercised with a live provider.
- [x] Visual tags are generated from the image, validated and bounded, stored
  separately from GIS metadata in PostgreSQL, and appended to the embedding
  text. They are not treated as authoritative product facts.
- [ ] Failures before any provider request release reserved units; dispatched
  attempts consume their unit even on timeout or invalid output. A later
  reindex attempt uses a new reservation and idempotency key.
- [ ] Tenant admin can inspect only its own preview, balance and job. A tenant
  paginated reindex history and per-job product list are implemented locally;
  a tenant credit-ledger API/UI is still pending.
- [ ] Image source retrieval accepts only the fixed GIS S3 image host/path,
  rejects redirects, and enforces bounded type, size and timeout.
- [ ] Qdrant image vectors use a separate model-specific collection from text
  vectors, and every retrieval operation enforces tenant, embedding-model and
  visual-tag-model filters.
- [x] Strong direct GIS matches avoid provider embedding and image Qdrant lookup.
  Weak or empty unfiltered product results can use a same-model text embedding;
  GIS confirms every displayed record.
- [ ] Exact visual-tag matches return only matching products, use the
  tenant/active-model tag index, skip query embedding and Qdrant, and hydrate
  current records through GIS. Local implementation and six focused tests pass;
  production latency remains unmeasured.
- [x] Image-derived visual tags and bounded GIS catalog metadata are embedded
  together. Tag values stay in tenant-scoped PostgreSQL; a metadata change
  updates the GIS image version and makes the product eligible to reindex.
- [x] Product-embedding input price has an independent provider cap and does
  not alter Jev/chat model eligibility. Reindex requires both text and image
  caps; each query checks the cap for its actual input modality.
- [x] Knowledge questions, product-text ranking, and product-image retrieval
  use explicitly separate Qdrant collections and route according to the
  selected module/skill, with tenant filters on every query.
- [ ] Image-vector retrieval never bypasses GIS permissions or user filters;
  tenant/model filters are mandatory on every Qdrant operation.
- [ ] A provider-dispatched typed query consumes one ordinary model-request
  credit; reindex credits cover the first paid tag or embedding call per image.
- [ ] Pilot reports relevance, latency, image failure rates, resource usage and
  actual provider cost before broad enablement.

## Current implementation boundary

The local workspace contains the reindex-credit ledger, admin allocation,
embedding and visual-tag model selectors, separate provider price caps, tenant
preview/start/history UI and API, OpenRouter tagging and embedding calls, the
worker, and tenant/model-filtered Qdrant image search. This change adds
image-derived tags to the embedding input and item history. The standalone
FaroAI product-search route uses the tenant's own GIS MCP credential and signed
tenant context; it does not require a GIS browser login. If GIS actor context is
supplied, GIS Product View is checked. Migration 030 adds tag model and tag data
columns; migration 031 adds exact tag lookup support and backfills existing tag
terms locally. Six focused tag tests pass; Python compilation and local AI-service
health passed. A local lookup found three exact `faceted` tag matches. No provider
inference, live GIS hydration timing, production deployment or push is included.
The full test suite is not green yet; see the 2026-12-10 change log for results.
