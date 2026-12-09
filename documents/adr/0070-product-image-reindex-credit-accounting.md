# ADR-0070: Tenant-scoped product image indexing and reindex credits

- **Status:** Accepted; local implementation is present. Live GIS/OpenRouter verification and pilot approval remain pending.
- **Date:** 2026-12-07
- **Decision owners:** FaroAI product and engineering
- **Related:** [ADR-0002 Qdrant](0002-use-qdrant-for-embed-db.md), [ADR-0003 tenant isolation](0003-use-tenant-id-for-design.md), [ADR-0033 semantic product search](0033-tenant-scoped-semantic-product-search.md), [ADR-0073 visual tags](0073-product-image-visual-tags.md), [product image search SPEC](../spec/product-image-search.md), [Qdrant tenant separation plan](../infra/qdrant-tenant-physical-isolation-plan.md)

## Context

FaroAI currently indexes product text in Qdrant. It does not create persistent
product-image vectors. A reference image in the existing search flow is used
temporarily to derive text; that is not visual similarity search. The requested
feature is for a tenant administrator to start indexing the tenant's already
synced catalog images, then let users search that tenant's catalog using an
uploaded reference image.

OpenRouter image inference has a variable external cost and a reindex may
process many images. Reindexing must use a separate tenant allowance. A
reference-image search uses the tenant's ordinary model-request credit when its
OpenRouter image query embedding is dispatched.

The catalog source is the tenant's configured GIS MCP service credential. The
search tool is not a bulk export; the coordinated GIS workspace now has a
dedicated cursor-paginated image-listing tool. Local FaroAI code has the worker,
credit accounting, OpenRouter adapter, and Qdrant retrieval path. Local builds
pass, but no live catalog preview, provider inference, end-to-end visual search,
or production deployment has been verified in this change.

## Decision

1. Product image vectors use a **model-specific Qdrant collection**, separate
   from the existing product-text collection. Each model collection is shared
   across tenants with mandatory server-side `tenant_id` and `embedding_model`
   filters. Do not create a physical collection per tenant in this implementation.
2. PostgreSQL remains authoritative for tenant, product, image-version, job,
   credit and audit state. Qdrant stores only the rebuildable vector and the
   minimum tenant/product/version metadata required for retrieval.
3. Only a tenant administrator may request an image reindex for that tenant's
   already-synced catalog. The request must show the eligible image count and
   required reindex credits before it is queued. The browser never accesses
   Qdrant or submits a trusted tenant identity.
4. Reindex credits are a **dedicated quota**, separate from ordinary model
   request credits. A platform administrator grants or adjusts the balance per
   tenant. Grants, adjustments, reservations, charges and releases are recorded
   in an append-only ledger with actor, reason, correlation ID, timestamp and
   idempotency key. Tenant administrators cannot grant credits or inspect
   another tenant's balance.
5. The meter is **one reindex credit per catalog image when its first paid
   visual-tagging or embedding request is dispatched**. The same credit covers
   both model calls in that reindex attempt. Local image embedding is not used.
   It is a product quota unit, not a USD or token conversion.
6. A compatible current vector and visual tags for an unchanged image consume
   zero credits. A changed image or incompatible embedding/tag model requires a
   new processing attempt and consumes one credit when its first paid model call
   is dispatched. A later reindex attempt consumes another credit.
7. Before a job starts, reserve the estimated eligible image count atomically.
   For each image, convert its reservation to consumed credit immediately before
   the first paid visual-tagging or embedding request is dispatched. Release
   credits for validation, fetch, provider-configuration or other failures that
   happen before any provider request. Once the first request is dispatched,
   consume the credit even if either model call times out or returns unusable
   output. A later reindex attempt consumes another credit; preserve the
   per-attempt idempotency key so worker redelivery cannot charge twice.
8. Image-query embedding does not use reindex credits. It consumes one ordinary
   model-request credit for an uploaded reference-image request when the
   OpenRouter query embedding is dispatched. A request without indexed vectors
   does not call the image-embedding provider.
9. Keep the existing GIS text product search active as a parallel source and
   fallback. The cross-modal text-to-image retrieval path is defined by
   [ADR-0071](0071-cross-modal-text-search-over-product-image-vectors.md).
   Hydrate current names, prices and stock from GIS after vector retrieval.
10. Treat physical per-tenant Qdrant separation as a deferred security and
    operations plan. Shared collection filtering remains mandatory and is an
    application authorization control, not a Qdrant API-key boundary.
11. Pin one image embedding model preference platform-wide. A platform
    administrator may choose from the allowlisted candidates in the Backoffice;
    Jev must not choose a different model for each request or tenant. The
    allowlist is Voyage `voyageai/voyage-multimodal-3.5-20260727`, Amazon
    `amazon/titan-embed-image-v1`, Perplexity
    `perplexity/pplx-embed-v2-context-0.6b`, and Google
    `google/gemini-embedding-2`. OpenRouter is the only image-embedding provider
    in this implementation. The setting alone does not approve provider use.
12. Store the preference in the existing `platform_runtime_settings` table and
    audit each change. Before inference is enabled, bind the active collection
    version to an exact provider, model revision, vector dimension and region.
    Different model IDs use separate Qdrant collections. Changing the selected
    model requires reindexing before image search is ready for that model; never
    mix incompatible vectors.
13. Reindex and standalone product search use the specific tenant's configured,
    approved GIS MCP service credential, signed tenant context and server-side
    tenant-to-organization mapping. They do not require the user to be signed in
    to GIS. The GIS connection must explicitly approve the relevant read tool.
    When GIS actor context is supplied, GIS also enforces that actor's Product
    View permission. Do not use a global/demo connection, read GIS databases
    directly, or use `search_products` as a bulk export. Reindex uses the
    read-only cursor-paginated `list_catalog_product_images` tool and fetches
    only the fixed, approved GIS S3 image host/path; never fetch arbitrary URLs.
14. Process reindex work incrementally: bounded MCP pages, bounded image/model
    concurrency, durable per-image outcomes and cursor checkpoints. A worker
    restart resumes unfinished items; stable idempotency keys prevent repeated
    pages from duplicate vectors or charges. A single failed image does not
    abort the whole catalog. Ambiguous dispatched inference is reconciled, not
    automatically sent again.
15. The initial pilot indexes one `main_image` per product. If alternate/gallery
    images are added later, each image asset is independently versioned and
    consumes one reindex credit when its first paid tag or embedding call is
    dispatched.
16. Image-derived tag generation, its OpenRouter model allowlist, separate
    input/output price caps, PostgreSQL storage and embedding-input policy are
    specified by [ADR-0073](0073-product-image-visual-tags.md). A tag-model
    change requires reindex before the old vectors are eligible for search.

## Remaining gates before a broader rollout

- Verify the tenant credential can call `list_catalog_product_images` without a
  GIS browser actor in the target local setup; GIS dynamic-tenant context and
  tenant-to-organization mapping must be enabled. FaroAI must have
  `FAROAI_GIS_MCP_CONTEXT_SECRET`; GIS MCP must verify the same value through
  `GIS_FAROAI_MCP_CONTEXT_SECRET` and authenticate MCP requests with its shared
  `MCP_API_KEY`. Refresh and approve the tool in the tenant's MCP settings.
- Run a local preview, then a small OpenRouter reindex and image query. Confirm
  the selected model's image input contract, returned dimension, content policy,
  price and provider cost against live responses.
- Review the fixed GIS S3 host/path allowlist, byte/time bounds, content-type
  validation, and ensure no image bytes/URLs/secrets enter logs or Qdrant payloads.
- Approve provider terms, image data handling/retention, egress, price, tenant
  budget cap and ordinary-credit image-query policy for the intended rollout.
- Bound page size and image inference concurrency; persist page/item checkpoints
  and exercise crash recovery, resume, rate limiting and idempotent settlement.
- Validate tenant filters for every Qdrant image collection read/write/delete,
  cross-tenant denial, idempotent retries, ambiguous provider timeouts, and
  rollback to the current text search.
- Run a one-tenant pilot and review retrieval quality, latency, disk use, image
  failure rate and actual cost before broad rollout.

## Consequences

- Tenants can have an explicit allowance for catalog image reindexing without
  confusing it with chat/model request usage.
- Platform administrators can audit who allocated or adjusted quota. The ledger
  and idempotency key prevent a retried allocation request from granting twice.
- The account schema tracks spendable, reserved and consumed units separately,
  allowing concurrent jobs to avoid overspending and ambiguous calls to remain
  visible for reconciliation.
- The local workspace includes credit migrations and admin allocation,
  allowlisted OpenRouter embedding and visual-tag model preferences, separate
  provider caps, tenant preview/start/status/history UI/API, durable image
  worker, bounded GIS image fetching, tenant/model-filtered Qdrant retrieval,
  and PostgreSQL tag storage. Live provider output, GIS integration and search
  relevance are not yet verified; this is not a production rollout or a promise
  of a particular search quality.

## Alternatives considered

- **Use ordinary model-request credits:** rejected because that quota describes
  model-backed requests and does not communicate catalog reindex usage.
- **Charge one credit per provider request:** rejected because batching could
  make the same number of images consume different quota.
- **Charge per image listed in the job:** rejected because unchanged indexed
  images and failures before any provider call should not consume credits.
- **Create one Qdrant collection per tenant now:** deferred; collection count,
  key/RBAC boundaries, backup/restore and operational overhead need a separate
  assessed decision. Per-tenant collection names alone do not replace tenant
  authorization when a service holds a global key.
