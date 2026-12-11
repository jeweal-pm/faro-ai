# Product image exact-tag search — 10 December 2026

- Scope: local FaroAI text product search and product-image reindex index only; no GIS core changes, production updates, push or deploy.
- Request: a prompt such as `faceted` should show only the products whose stored image tags contain that exact term, and product lookup felt too slow.
- Changes: persist normalized lowercase tag terms in a tenant-scoped PostgreSQL array with GIN indexing; add a tenant/embedding-model/tag-model B-tree index; check exact full-tag matches before broad GIS and vector search; verify each candidate through the tenant-approved GIS `search_products` tool; route compact catalog probes without a Jev call; preserve candidate relevance order during parallel GIS hydration.
- Latency diagnostics: emit privacy-safe per-stage durations and counts for exact tag lookup, GIS hydration, query embedding and Qdrant search. Logs omit prompts and tag text.
- Documentation: update ADR-0071, ADR-0073 and the product image search specification.
- Local verification: migration 031 applied successfully and backfilled 62 active image-index rows. The exact-tag SQL lookup returned 3 local demo3 products tagged `faceted` (SKUs `1132204-RG`, `1JOA52_2FOW_F00Y3`, `CLEO-R29`); measured database lookup was about 17–22 ms. The current local data therefore has 3 matching records, even though the screenshot example showed 2.
- Tests: all 6 focused exact-tag tests pass; Python compilation and `git diff --check` pass; the rebuilt local AI service reports healthy. The full AI-service suite ran 117 tests and reports 8 failures and 8 errors in Base Skill, PO, Exchange, birthday, and GIS permission test areas. The complete suite is not green.
- Coverage boundary: the local SQL candidate lookup and isolated query behavior were verified. A full FaroAI-to-live-GIS hydration measurement was not run, so the local database time is not an end-to-end response-time claim.
- Production status: not deployed. Existing indexes require migration 031; reindex is not needed because migration backfills normalized terms from the stored visual tags.
