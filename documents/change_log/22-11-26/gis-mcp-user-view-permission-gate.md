# GIS MCP user View permission gate — 22-11-2026

## Request

Require GIS MCP to verify the signed-in GIS user's module `View` permission before executing a FaroAI prompt's GIS read; then audit all 300 short-form prompt patterns and publish an HTML report.

## Findings

- Existing MCP tenant HMAC establishes tenant routing only; the MCP context uses a synthetic `faroai-mcp` user.
- GIS `/app/users/rolesUser` stores role-level category grants. GIS `getModulePermissions` returns module keys used by the sidebar.
- GIS `/app/faro-test` already sends its GIS session token to the GIS backend proxy. A short-lived signed assertion is needed to carry verified identity to MCP without exposing the raw GIS token or trusting browser identity claims.
- Existing automated catalog test covers 300 deterministic prompt routes, but not GIS per-user authorization.

## Files added

- `documents/adr/0067-gis-user-view-permission-gating-for-faroai-mcp.md`
- `documents/spec/faroai-gis-user-mcp-authorization.md`
- `chat_log/team_agent_qa/2026-11-22-14-03-gis-mcp-user-view-permissions.md` (coordination)
- `chat_log/team_agent_qa/2026-11-22-14-29-51-gis-mcp-user-view-authorization-implementation.md` (implementation decisions)

## Implementation completed

- GIS derives actor identity from its authenticated session, signs a short-lived assertion, and forwards it to FaroAI; FaroAI relays it only to GIS MCP.
- FaroAI checks a GIS View preflight before Jev/model route selection for explicit GIS prompt routes. The protected MCP data tools repeat the current GIS module View check before running.
- Prompt-to-module mapping: Inventory (PO), Product (price/catalog), Customer (birthdays), Analytical_reports (sales reports). Unknown/general prompts are not assigned an invented GIS module.
- Denial (`gis_module_view_required`) is distinct from inability to verify (`gis_module_authorization_unavailable`); both fail closed.
- The GIS signing secret is `GIS_FAROAI_ACTOR_CONTEXT_SECRET`, configured only in the GIS backend/MCP deployment secret store. It is not set in FaroAI and no secret value was written into source control.
- Added a full 300-row automated route and synthetic allow/deny audit, plus an HTML report at `user-check/2026-11-22-gis-300-short-prompt-view-permission-audit.html`.

## Verification

- `tests.test_short_prompt_patterns` and `tests.test_gis_view_permissions` in the existing `faroai-ai-service:latest` image — passed, 12/12 tests.
- GIS backend actor authorization Jest suite — passed, 7/7 tests; Node syntax checks passed for the changed controller/service/router files.
- `pnpm --dir gateway typecheck` — passed.
- Full prompt detail and per-module synthetic authorization outcomes: `user-check/2026-11-22-gis-300-short-prompt-view-permission-audit.html`.
- Catalog distribution: 79 PO read, 60 product/price, 60 customer birthday, 100 sales report, 1 deliberately unsupported PO-outstanding phrase.
The catalog audit uses synthetic GIS permission responses, so it verifies classification and denial behavior for every prompt but does not prove that a particular live GIS user has the role grant or that live catalog records exist. Live end-to-end verification requires provisioning the GIS-only secret and deploying/restarting GIS backend/MCP, FaroAI gateway, and AI service first.
