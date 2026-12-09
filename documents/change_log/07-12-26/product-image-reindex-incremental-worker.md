# Incremental product-image reindex design

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: FaroAI product-image reindex SPEC and ADR

## Decisions recorded

- Reindex streams the tenant catalog in bounded MCP pages and processes a
  bounded number of images/inference requests at a time; it does not load the
  complete catalog or all image bytes into memory.
- The worker persists per-image outcomes and a durable MCP cursor checkpoint.
  On interruption it resumes unfinished items. Stable idempotency keys prevent
  a retry from creating duplicate vectors or charging the same inference twice.
- An individual missing, inaccessible or invalid image is recorded and the job
  continues. Ambiguous dispatched inference is held for reconciliation rather
  than automatically sent again. Tenant admins can cancel an active job; only
  undispatched reservations are released.
- The initial pilot covers one current `main_image` per product. If the feature
  later includes alternate/gallery images, each distinct asset is counted and
  charged independently when its model inference is dispatched.

## Files updated

- `documents/spec/product-image-search.md`
- `documents/adr/0070-product-image-reindex-credit-accounting.md`

## Verification

- Reviewed the existing page/cursor and per-image credit rules for consistency.
- Automated tests and builds were not run; this change updates documentation only.
