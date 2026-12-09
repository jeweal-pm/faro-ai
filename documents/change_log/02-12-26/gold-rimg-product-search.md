# Gold and `rimg` catalog search — 2 December 2026

- GIS MCP product search now includes verified metal and stone names so `gold` can match catalog products by metal.
- FaroAI corrects a close standalone jewelry category typo, including `rimg` → `ring`, before routing to verified catalog search. The rule derives corrections from canonical categories rather than storing each typo separately; product names and SKUs are left intact.
- FaroAI skips a redundant MCP `tools/list` round trip for plain catalog queries; structured filters still inspect the tool schema.
- Focused GIS MCP search tests passed. FaroAI routing tests passed (28 tests).
- The browser smoke test reached the GIS login page, but the supplied local test login did not establish a session, so end-to-end catalog results could not be verified in that browser session.

## Follow-up: bare `ring` still returned no match

- Runtime logs showed Jev could classify an explicit catalog query as knowledge, causing a slow Qdrant knowledge search and no GIS product lookup. FaroAI now validates that explicit jewelry requests use `search_products` after the Jev decision; the decision is still recorded.
- Added a regression test for `ring`, `gold`, and `diamond` when Jev returns `knowledge`.
- The GIS MCP engineer verified live product data and measured direct controller searches across two mapped organizations; GIS returned matching products in 9–116 ms.
- GIS frontend no longer carries chip filters into manually edited prompts. The dev server at `localhost:5003` serves the updated code; JSX parsing passed. Its repository changelog is `docs/changelog/02-12-26-faro-manual-search-facets.md`.
- GIS MCP now searches a bounded, approved set of product attributes using the same field list for lookup and ranking. Nine focused tests passed. The live backend process restarted after the change.
- General typo tolerance still needs a tenant-scoped fuzzy catalog index; an unindexed vocabulary scan was deliberately avoided because it would increase search time.
