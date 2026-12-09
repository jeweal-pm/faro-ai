# GIS MCP module separation

Date: 2026-11-28 (Asia/Bangkok)

## Scope

The user clarified that separation applies to every GIS module currently exposed through MCP, not only product search. The refactor is constrained to `jw-gis-backend/src/mcp/**`; existing GIS core code and MCP tool contracts must remain untouched.

## Changes in the current pass

- Added dedicated controllers and model adapters for product create/update/master data, voucher types, purchase orders, inventory/receipts, and locations/zones.
- Finished the location controller/model boundary so location DB access is behind `locationsModel`.
- Replaced the supplier module's leftover legacy implementation with its compatibility wrapper.
- Moved tool input schemas to `src/mcp/schemas/` and image validation/upload helpers to `src/mcp/services/`.
- Moved cross-cutting authorization, tenant context/mapping, request nonce, and bulk job/worker code to `src/mcp/shared/`.
- Kept original module paths as compatibility exports so router and app bootstrap imports do not need to change.
- Added `src/mcp/README.md` describing the module map and protected GIS workflow boundaries.

## Architecture caveat

The first-stage model adapters deliberately reuse existing GIS model factories. Several controllers still hold domain mapping/orchestration and call those factories through the adapter namespace. This avoids copying GIS schemas or bypassing existing workflows; deeper query extraction is a separate follow-up that needs parity review. PO creation and inventory receiving remain routed through GIS's existing workflow controller, preserving numbering, pending approval, stock, and audit behavior.

## Boundaries and verification

- No GIS core controller/model/middleware/route or `src/app.js` was edited in this isolation pass.
- MCP router/tool names, input schemas, permission mapping, and response wrappers were not edited in this pass; compatibility entry points retain their import paths.
- `git diff --check -- src/mcp` completed without whitespace errors.
- No tests or live MCP calls were run, by instruction.

## GIS MCP role review

A read-only `gis-mcp-engineer` review confirmed the declared MCP domain inventory is represented by controller/model pairs and the root compatibility exports preserve router and app worker imports. The review also confirmed this is a structural separation: several model adapters still delegate to existing GIS factories/reports/workflows, by design. Existing unrelated dirty files under `src/app/V1` were not part of this refactor and were left untouched. Review record: `chat_log/team_agent_qa/2026-11-28-184500-gis-mcp-all-module-isolation-review.md`.
