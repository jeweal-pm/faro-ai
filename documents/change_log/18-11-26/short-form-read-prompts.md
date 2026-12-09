# Short-form read prompts — 18-11-26

- Added deterministic, read-only short-prompt normalization for PO lookups, product price search, and birthday lookup; added direct deterministic routing for compact product-price queries.
- Added compact sales-report category aliases while preserving the existing `get_sales_report` tenant allow-list and scope checks.
- Updated the FaroAI discovery UI classifiers so compact birthday and PO read prompts reach their existing dedicated flows. Approval/write shortcuts remain excluded.
- Added a 300-pattern prompt catalog at `example-prompt/short-form-prompt-patterns.md` and machine-readable test cases at `example-prompt/short-form-prompt-patterns.json`.
- Audited current GIS MCP modules and gaps with the GIS MCP engineer fallback; details and tool schemas are in `chat_log/team_agent_qa/2026-11-18-1626-gis-mcp-short-prompt-audit.md`.
- Added [ADR-0065](../../adr/0065-safe-short-form-read-prompts.md) and [specification](../../spec/short-form-read-prompts.md).
- Tested all 300 patterns through deterministic recognition: 300 passed. Live MCP calls were not performed because this environment had no signed tenant request context; no GIS data was changed.
- Hardened PO intent handling: explicit approval requests stop before Jev/MCP, and ambiguous outstanding requests receive a clear unsupported response instead of being mistaken for pending approval. Expanded frontend read-only PO matching to include supplier names with a status before or after the name.
