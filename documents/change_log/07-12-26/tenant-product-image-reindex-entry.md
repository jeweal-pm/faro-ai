# Tenant product image reindex entry

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: Add the missing tenant workspace menu and truthful readiness screen for product image reindex.

## Changes

- Added a **Product image reindex** menu to `/tenant`, alongside the existing MCP connection settings.
- Added a tenant-session-protected read-only status endpoint. It returns only the signed-in tenant's available, reserved and consumed reindex credits, GIS connection/tool approval state, selected platform model and known blockers.
- Added a tenant page showing those values and a setup checklist. Preview and start controls remain disabled because the authenticated image retrieval adapter, image embedding adapter and durable reindex worker are not implemented. The page states that it does not embed images.
- Coordinated the GIS MCP prerequisite `list_catalog_product_images`. The tool pages the active organization catalog, checks Product View, and restricts returned image paths to the organization's approved product-image folder. It lists metadata only; it does not fetch bytes or create jobs.
- Updated the product image search SPEC to record the current status and the read-only status endpoint.

## Files

- `backoffice/app/tenant/TenantMcpPortal.tsx`
- `backoffice/app/globals.css`
- `gateway/src/admin.ts`
- `documents/spec/product-image-search.md`
- `chat_log/team_agent_qa/2026-12-07-13-39-gis-mcp-product-image-catalog.md`

## Verification

- Reviewed the tenant route's session and CSRF boundary and confirmed the status query is scoped using the authenticated session's tenant ID.
- The first targeted Backoffice build found a missing reindex-credit field in the synthetic tenant object; the type error was fixed.
- Rebuilt only the Backoffice Docker image and recreated only `faroai-backoffice-1`, using the regular cached build. No caches, database, Redis or Qdrant data were removed or changed.
- The production build completed, the container started, `GET /tenant` returned HTTP 200, the product reindex text is present in the served container's compiled tenant chunks, and `GET /health/ready` returned HTTP 200.
- No dedicated tests were run. The authenticated menu was not exercised with a tenant login during this check.
- The GIS agent reported `node --check` for its changed MCP files and `git diff --check`; no live GIS call or data write was performed.

## Remaining work

- Deploy the GIS MCP change and refresh/discover then approve `list_catalog_product_images` in the tenant's GIS connection.
- Implement approved image-byte retrieval, durable image job/item records, credit reservation/settlement, provider adapter and the resumable worker before enabling preview or reindex actions.
