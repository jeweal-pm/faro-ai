# Product image reindex history — 8 December 2026

## Change

Add a tenant-scoped history view to the Product image reindex page so tenant administrators can see when previews and reindex runs were requested/started, which administrator initiated them, the model and product/image outcome counts, and the products associated with each job.

The API will paginate job history and product items, always filter by the authenticated tenant, and return only bounded display fields (product name, SKU, outcome and safe error code). It will not expose image paths, vectors, provider credentials or other tenants' records. Persist the email of the administrator who starts a paid reindex separately from the administrator who requested the preview.

## Scope

- FaroAI tenant API, Backoffice tenant portal, migration, product image search specification and this change log.
- Local implementation only; no production deployment or GIS workspace change.

## Implemented locally

- Added paginated tenant-only job history and per-job product-item endpoints. Responses include safe product names parsed from the bounded catalog text, SKU, item outcome, safe error code and timestamps; image paths and embedding text are not returned.
- Added `started_by_email` and records the tenant administrator who starts a reindex, separately from the administrator who requested the preview.
- Added an expandable history table to `/tenant` with requester/starter, requested/start/finish time, model, product/image counts and paginated product details.
- Applied migration 029 locally. Gateway TypeScript build and Backoffice Next build succeeded; API and Backoffice were restarted and returned HTTP 200 on their local health/page routes. No tests were run, and nothing was pushed or deployed.
