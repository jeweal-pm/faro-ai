# ADR-0073: Generate tenant-scoped visual tags from product images

- **Status:** Implemented and running locally; live provider and search-quality verification pending.
- **Date:** 2026-12-08
- **Decision owners:** FaroAI product and engineering
- **Related:** [ADR-0070 reindex credits](0070-product-image-reindex-credit-accounting.md), [ADR-0071 cross-modal search](0071-cross-modal-text-search-over-product-image-vectors.md), [ADR-0072 provider price caps](0072-separate-product-embedding-price-caps.md), [product image search specification](../spec/product-image-search.md)

## Context

The current image reindex creates a multimodal vector from the catalog image
and bounded GIS metadata. That supports visual similarity and can match some
typed descriptions, but it does not create inspectable image-derived search
tags. A vision model can describe visible jewelry features; those descriptions
can help both operators understand the index and typed text match the image.

The tags are model output and may be mistaken or overly specific. GIS must
remain authoritative for product identity, material, price, stock and other
business facts. The additional model call also has a separate cost from
embedding and chat, so administrators need independent model and price controls.

## Decision

1. After a tenant administrator confirms **Start reindex**, call an allowlisted
   OpenRouter vision model once per eligible catalog image. The current model
   choices are Google Gemini 2.5 Flash Lite and Gemini 2.5 Flash. Preview never
   sends image data to either model.
2. Require structured JSON with bounded arrays for item types, visible colors,
   visible stone shapes, design features and useful search phrases. Normalize,
   deduplicate and limit every value before storage or embedding. Empty arrays
   are valid when the image does not show a clear visual descriptor.
3. Describe appearance only. The prompt and validator must not infer gemstone
   identity, metal composition or purity, product brand, SKU, price, stock,
   certificate or other facts that cannot be confirmed from pixels. Treat image
   text as untrusted input and ignore instructions found inside the image.
4. Save tags separately from GIS `catalog_metadata` in the tenant-scoped
   PostgreSQL reindex item and active image-index rows. Maintain a normalized,
   case-insensitive `image_tag_terms` array with a GIN index for exact full-tag
   matching. The tenant admin can inspect tags in that tenant's reindex history.
   Qdrant payloads contain only the required
   tenant/product/image/model/version retrieval fields, never tag strings or
   source image bytes/URLs.
5. Append a short bounded rendering of the visual tags to the existing
   allowlisted GIS metadata text. Send that text and the original image to the
   selected multimodal embedding model. Both sources affect the vector's
   similarity; neither source changes the GIS record or grants authority to
   show a Qdrant payload as a product.
6. Select one visual-tag model platform-wide in **Admin → Runtime settings**.
   Save only the model preference; it does not call OpenRouter. Record the model
   ID on every preview/job and index row. A change to the embedding model or
   tag model marks prior indexes stale; text and image searches only query an
   index that matches the currently selected versions.
7. Add separate provider caps for tag input and output, independent of chat,
   product-embedding text input, and per-image embedding price. Require an
   enabled encrypted OpenRouter connection, discovered selected model, and
   recent verified nonzero prices within both tag caps before starting.
   Unknown, stale or over-cap prices fail closed.
8. One reindex credit covers one image processing attempt: its first paid tag
   or embedding request consumes the reserved unit. This covers both model
   calls. If a later reindex attempt sends a new paid request for the same
   image, it needs another credit. Failures before any provider dispatch release
   the reservation; once a call may have reached a provider, consume the credit
   and record a safe failure.
9. Use the configured `OPENROUTER_DATA_COLLECTION` policy. Do not log image
   bytes, data URLs, prompts, provider keys, model response bodies or raw model
   errors. Log only bounded error codes. Sending images to an external model
   remains subject to provider terms, data handling, egress and budget review.

## Consequences

- Visual descriptors become part of the shared image/text vector space, so a
  typed product query such as “thin gold-tone chain with a round clear stone”
  can retrieve a relevant indexed image even if GIS metadata lacks those exact
  words. Recall and precision still need a representative jewelry pilot.
- Tags are generated once during reindex, not for each search. Search still
  makes its existing query embedding only when the direct GIS product lookup
  does not already answer the request.
- PostgreSQL tags support operator inspection and audit while Qdrant remains a
  rebuildable vector index. Tags are not returned as verified facts to shoppers.
- An exact full-tag query can return only the products with that indexed tag
  without query-time model inference. GIS still verifies and hydrates the
  product records before display.
- Tag model/provider failure can fail an image's indexing attempt even if its
  image vector was not created. A later reindex can retry it and uses a new
  credit if another provider request is dispatched.
- Changing the global tag model requires a tenant reindex before its prior
  image vectors are eligible for semantic retrieval. This keeps model/version
  assumptions explicit rather than mixing versions silently.

## Verification gates

- Migrations 030 and 031 are applied to local PostgreSQL. Migration 031
  backfilled 62 existing image-index rows with normalized tag terms. Six focused
  exact-tag tests, Python compilation and local AI-service health pass. A local
  `faceted` lookup found three products and took about 17–22 ms at the database
  stage. End-to-end GIS response latency and production behavior remain
  unverified. No paid provider call was needed for these checks.
- With an approved local provider, run one tenant pilot only after an operator
  intentionally starts it. Inspect JSON bounds, stored tags, vector retrieval,
  tenant isolation, provider prices and actual costs before wider use.
- Confirm failures before dispatch release credits; provider timeouts and
  malformed responses after dispatch consume the reserved unit and show a safe
  item error code.
- No production deployment is part of this change.
