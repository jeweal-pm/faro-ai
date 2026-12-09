# Module capability descriptor spec

- Date: 2026-11-30 (Asia/Bangkok)
- Added a proposed specification for module-level descriptive taglines and semantic prompt-to-module matching.
- Clarified that a tagline is user-facing descriptive metadata, while routing must also validate the supported intent, filters, tenant source, tool grants, scopes, and actor permissions.
- Refined the proposal so unanchored discovery terms such as `blueberry` retain product-catalog search fallback; only explicit module anchors suppress product fallback, and real GIS errors remain distinct from empty results.
- Added bounded cross-module entity resolution for ambiguous names such as a possible product/collection or company/supplier, including permission gating, disambiguation, and truthful empty/partial-result behavior.
- Added post-answer related follow-up prompt cards, separate from pre-search clarification suggestions, with module/result-grounded examples and normal authorization on selection.
- Tightened the follow-up proposal with a versioned template catalog, deterministic eligibility/ranking, same-module one-step relevance bounds, localized text, privacy-safe slots, duplicate removal, and explicit displayed-result versus fresh-GIS execution modes.
- Added Proposed ADR-0069 and aligned the contextual suggestions and short-form prompt specs; the accepted ADR-0068 behavior remains unchanged, and post-answer cards remain unimplemented.
- Added measurable release checks for unsupported suggestions, module drift, customer-PII exposure, and count-scope accuracy.
- Documentation only; no code, database, Qdrant, or live MCP changes.
