# Product image reindex must use each tenant's GIS MCP

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: FaroAI product-image indexing specification; read-only GIS MCP contract review

## Findings

- Confirmed the intended reindex source is the GIS MCP connection configured for
  the tenant that started the job, with tenant organization and Product View
  authorization enforced by GIS MCP.
- The current GIS MCP `search_products` tool is not a bulk export: it requires
  a query, returns at most 10 results, has no pagination contract, and uses a
  candidate query capped at 100 with search/display filters. It is not safe or
  complete to loop it for reindexing.
- The existing search result does carry a stable product ID and an image
  reference for returned matches. Full reindex still needs a dedicated,
  read-only cursor-paginated catalog-image tool with version markers and clear
  inclusion/missing/deleted rules, plus an authenticated safe image retrieval
  path.
- GIS MCP already resolves the tenant organization from the signed assertion and
  checks the active GIS actor's Product View permission. The FaroAI worker must
  preserve that boundary and must not query GIS databases directly or fetch
  arbitrary image URLs.

## FaroAI document changes

- Updated product-image-search SPEC, ADR-0070 and the image-embedding discovery
  document to make tenant MCP the mandatory catalog source and mark the current
  MCP bulk-listing gap as a prerequisite.
- No code was changed in `jw-gis-backend`; the GIS MCP role was unavailable in
  this runtime, so the review used the instructed default-agent fallback.
- Q&A and source evidence: `chat_log/team_agent_qa/2026-12-07-11-52-gis-mcp-product-image-index-source.md`.

## Verification

- Read-only review of GIS MCP tool schemas, controller/model result limits,
  actor authorization and product image storage contract.
- Automated tests and builds were not run.
