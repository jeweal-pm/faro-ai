# ADR-0071: Cross-modal text search over reindexed product images

- **Status:** Local FaroAI implementation built and running; GIS/OpenRouter relevance checks remain pending.
- **Date:** 2026-12-08
- **Decision owners:** FaroAI product and engineering
- **Related:** [ADR-0002 Qdrant](0002-use-qdrant-for-embed-db.md), [ADR-0003 tenant isolation](0003-use-tenant-id-for-design.md), [ADR-0070 image reindex and credits](0070-product-image-reindex-credit-accounting.md), [ADR-0072 product embedding price caps](0072-separate-product-embedding-price-caps.md), [ADR-0073 visual tags](0073-product-image-visual-tags.md), [product image search specification](../spec/product-image-search.md)

## Context

Tenant product images are indexed in a model-specific Qdrant collection. A
typed product query and an uploaded reference image can share that multimodal
vector space. Product vectors include bounded GIS catalog metadata and visual
tags generated from the image by a separate vision model. The tags are stored
in tenant-scoped PostgreSQL and used as embedding input, not as authoritative
product facts.

GIS remains authoritative for current product records, access control,
filters, prices, stock and availability. Product-image retrieval must not run
for unrelated modules, and descriptive text embedded with an image is only a
retrieval signal, never a factual record.

## Decision

1. Route a product request to the tenant-approved GIS `search_products` tool
   and pass the existing Product View permission check. For an unfiltered text
   query, first check whether the entire normalized query exactly matches a
   stored visual tag for the active tenant embedding and tag models. If it does,
   hydrate only those tag matches through GIS and skip the broad GIS search,
   Jev routing for compact catalog probes, query embedding and Qdrant semantic
   search. If there is no exact tag hit, run the normal GIS product search. A
   direct GIS result containing every meaningful requested product term or the
   exact normalized query is sufficient and skips multimodal embedding and
   product-vector reranking.
2. Only when the direct GIS result is empty or does not contain the requested
   terms, and the request has no explicit filters, may FaroAI embed the bounded
   product query with the same active multimodal model and 1024 dimensions used
   by that tenant's indexed images. An uploaded reference image continues to
   use the image-query path directly.
3. Query only the active embedding model's product-image collection and apply
   mandatory `tenant_id`, `embedding_model` and currently selected
   `tag_model_id` filters. If either model changed or the tenant has no
   compatible image vectors, skip this path and retain the ordinary GIS text
   result.
4. Hydrate only top Qdrant SKU candidates missing from the GIS result through
   the same approved `search_products` tool, with at most four parallel
   lookups and a ten-second wait cap. Add a candidate only when GIS returns the
   exact `product_id`; if GIS also returns a SKU, require it to match the
   indexed SKU. Deduplicate and rank verified Qdrant matches first, then
   preserve the order of the remaining GIS text matches. Never show a Qdrant
   payload as a product record.
5. The current GIS tool has no exact product-ID/SKU filter. Candidate-specific
   SKU lookups and exact ID checks are therefore bounded and best-effort. Do
   not invent product data from a Qdrant payload or relax GIS authorization to
   improve recall. A future exact batch-hydration contract requires a separate
   GIS MCP change.
6. Image-vector candidates do not override or bypass explicit filters. When a
   search has filters, the normal GIS result determines whether they are
   supported and applied; product-image candidates do not supplement it.
7. A typed text-embedding call uses one ordinary model-request credit only
   when dispatched to OpenRouter. It never consumes a reindex credit. The call
   requires a reserved model-request credit and a current verified input price
   within the separate product-embedding text-input cap. This cap does not
   change Jev/chat model eligibility. Reindex calls combine bounded catalog
   text and generated visual-tag text with the image in one multimodal request
   and require both this text input cap and the separate per-image cap. Image
   tagging is a separate OpenRouter vision request with its own input/output
   token caps. Use the configured OpenRouter
   data-collection policy. A bounded process-local cache may reuse a vector
   keyed by tenant, model and a query digest; it must not persist raw prompts
   or product result payloads.
8. Provider or Qdrant retrieval errors degrade to ordinary GIS product search.
   If OpenRouter was dispatched but the vector response is unusable, settle the
   reserved request credit because the provider may have charged for it.

## Consequences

- Exact full-tag searches such as `faceted` return only the indexed products
  carrying that tag. They avoid the query embedding provider and Qdrant semantic
  nearest-neighbor expansion; the normalized tag term has a tenant/model-scoped
  PostgreSQL index. GIS still supplies every displayed product record.
- Reindexing can improve both uploaded-image and typed-text product retrieval.
  The image, allowlisted catalog text and bounded image-derived tags share one
  multimodal embedding call after a separate tag-generation call. Tags are
  stored in PostgreSQL for tenant administrators to inspect, but are never
  returned as verified product facts.
- A strong direct GIS result avoids the extra embedding request and image
  Qdrant lookup. Other unfiltered searches may incur a text embedding call on a
  cache miss after GIS search; that latency is paid only for fallback searches.
- Candidate hydration adds bounded read-only GIS calls. Exact ID checks prevent
  lexical SKU matches from presenting an unrelated product, at the cost of
  best-effort recall under the current GIS tool.
- Approved-knowledge search uses its own Qdrant collection and `knowledge-answer`
  Base Skill. Legacy text-product vectors use the configured product-text
  collection. Product-image vectors use their own model-specific collection.
  Each path is selected by the routed module/skill and each Qdrant query must
  include the authenticated tenant filter; product-image queries also filter
  the active embedding and tag-model versions.
- No cross-tenant retrieval or learning is introduced.

## Implementation and verification status

Local code contains the GIS-first direct-match fast path, separate product
embedding and visual-tag price caps, bounded GIS metadata and generated-tag
text, tenant/embedding-model/tag-model-filtered product-image Qdrant retrieval,
exact-ID GIS hydration, request-credit settlement and a bounded in-memory
query-vector cache. Migration 031 adds normalized exact-tag lookup and indexes;
62 existing local index rows were backfilled. The local demo3 `faceted` lookup
returned three candidates in about 17–22 ms at the database lookup stage. Six
focused tests pass and the local AI service is healthy. End-to-end GIS latency,
paid provider inference and production behavior were not checked. The full
AI-service suite still has 8 failures and 8 errors in other test areas. No
production push or deployment is included.
