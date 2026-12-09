# Tenant MCP product search and OpenRouter image indexing

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: FaroAI local workspace only. No production deployment, push, or GIS frontend changes.
- User decision: standalone product lookup and reindex use each tenant's configured GIS MCP service connection; they do not depend on a GIS browser login. Source review confirms GIS authenticates the MCP request with its shared `MCP_API_KEY`, then checks signed tenant context, replay protection and a unique active tenant-to-organization mapping. FaroAI, not GIS, enforces the exact tenant tool approval. If a signed GIS actor assertion is supplied, GIS Product View applies. This exception is limited to `search_products` and `list_catalog_product_images`.
- User decision: product image reindex and reference-image embedding use OpenRouter. Do not add local image embedding.

## Changes

- `ai-service/faroai/app.py`: product-only, actorless `search_products` may use the exact tenant-approved GIS MCP source. Other GIS module reads and writes keep their existing actor permission checks. GIS preflight now selects the source chosen by the route. A stale `mcp_sources` entry without runtime credentials no longer shadows the tenant's usable live GIS connection. The image-query route checks for a compatible tenant index before calling OpenRouter, searches Qdrant using mandatory tenant/model filters, and hydrates candidates using authoritative GIS product results.
- `gateway/src/admin.ts` and `gateway/src/index.ts`: add OpenRouter multimodal image embedding for the selected allowlisted model; enforce tenant index, provider/model approval, image data validation and the configured data-collection policy. Reference-image requests reserve an ordinary model-request credit; reindex calls consume separate image credits.
- `ai-service/faroai/product_image_indexing.py`: durable incremental reindex worker uses tenant MCP credentials, cursor pages, strict fixed GIS S3 host/path checks, size/type/time bounds, leases, per-image state and Qdrant tenant isolation.
- `documents/spec/faroai-gis-user-mcp-authorization.md`: added the standalone service-credential path without weakening actor checks for other modules.
- `backoffice/app/tenant/TenantMcpPortal.tsx`: show selected model, reindex credit balances, preview/start progress, and whether the tenant's image search index matches the selected model.
- Migrations `025_product_image_reindex_jobs.sql` and `026_product_image_reindex_worker_leases.sql` add durable job/item/index and lease state. Local Compose config includes the worker/service wiring.
- Updated ADR-0070, the product image search spec, and the FaroAI GIS authorization spec to document service-credential identity, OpenRouter-only image embeddings, credit policy, implemented endpoints and remaining verification gates.

## Verification

- `cd gateway && npm run build`: passed after fixing strict TypeScript narrowing on signed worker request guards.
- `cd backoffice && pnpm run typecheck`: passed.
- `python3 -m compileall -q ai-service/faroai`: passed.
- `python -m compileall` could not run because the `python` executable is not installed; `python3` was used instead.
- No tests were run. No live GIS MCP request or OpenRouter inference was made. No product catalog count or visual-search result is claimed.
- Applied local migrations `024_tenant_reindex_credits`, `025_product_image_reindex_jobs`, and `026_product_image_reindex_worker_leases`.
- Rebuilt and recreated local `api`, `ai-service`, `worker`, and `backoffice` containers. Compose also recreated the local Postgres, Qdrant and Redis dependencies; all are running and the API/AI readiness endpoints return HTTP 200.
- HTTP smoke checks: `http://127.0.0.1:3001/` 200, `/tenant` 200, and `http://localhost:5003/app/faro-test` 200.
- Read-only local readiness check: the `demo3` GIS connection is connected and approves `search_products`; it does not yet approve `list_catalog_product_images`. FaroAI's GIS tenant-context signing secret is configured locally. No image model is selected, no OpenRouter provider passes the configured model/price readiness check, and no tenant has indexed image vectors.
- GIS MCP authorization source review: [`chat_log/team_agent_qa/2026-12-07-16-10-27-mcp-tenant-product-image-read-auth-review.md`](../../../chat_log/team_agent_qa/2026-12-07-16-10-27-mcp-tenant-product-image-read-auth-review.md).
- No FaroAI tenant login session was available for an authenticated end-to-end catalog check. No authenticated product query was made and no paid OpenRouter inference was dispatched.

## Remaining checks

- Confirm on GIS MCP that `MCP_API_KEY`, `GIS_FAROAI_MCP_CONTEXT_SECRET`, replay protection and the unique active tenant-to-organization mapping are enabled for the tenant. FaroAI's per-tenant tool approval is already checked locally.
- For `demo3`, refresh/discover and approve `list_catalog_product_images`; select an allowlisted OpenRouter model in Admin and configure its provider approval and verified per-image price/cap.
- Sign in to the tenant portal, preview the actual catalog, and only then start a small OpenRouter reindex/query. Verify the provider accepts the chosen image embedding format and the 1024-dimension contract.
- Inspect local product results in the standalone root and compare the same query on the GIS FaroAI test route, including result data and tenant scope. Do not claim parity until both are exercised.
