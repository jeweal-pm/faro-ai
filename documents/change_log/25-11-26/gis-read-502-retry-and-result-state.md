# GIS read failures and truthful result state

- **Date:** 25 November 2026 (Asia/Bangkok)
- **Scope:** FaroAI read-only MCP routing and GIS chat-proxy error classification.

## Changes

- Added a single bounded retry for transient connection, timeout, and known temporary MCP tool failures on an explicit allow-list of read-only tools. Write tools are never replayed.
- Kept GIS results unavailable when MCP fails or returns inconsistent counts. Error responses now use `search: null` instead of a fabricated `resultCount: 0`; a zero count is reserved for a successful GIS response that confirms an empty result.
- Added safe terminal error codes and structured logs containing the tool and error class, without returning or logging raw MCP error text.
- Updated the GIS chat proxy to distinguish body-level `503` availability failures from body-level `502` upstream/protocol failures, while preserving its HTTP-200 transport envelope for compatibility. Added correlation IDs and safe upstream classification.
- Documented the GIS proxy response contract in `jw-gis-backend/docs/api/faroai-chat.md` and the GIS backend change in `jw-gis-backend/docs/changelog/2026-11-25-faroai-chat-upstream-failure-classification.md`.

## Verification

- Python syntax compilation passed for `ai-service/faroai/routing.py` and `ai-service/faroai/app.py`.
- Seven focused MCP retry/result tests passed in an ephemeral container using the current source tree.
- Seven GIS upstream failure-classification cases passed.
- Rebuilt and restarted only the `ai-service` Compose service. The service is running and `http://127.0.0.1:3001/` returns HTTP 200.
- Attempted read-only UI verification at GIS FARO. Login returned `Invalid email address!`, so no prompts were sent and no current GIS record counts were observed. The previous 243 body-502 rows remain historical evidence, not a post-fix live pass count.
- No PO, supplier, inventory, or customer records were created or modified. No environment files were changed. Nothing was pushed or deployed remotely.

## Interpretation

The code now retries brief failures for read-only GIS calls and no longer labels a failed lookup as an empty result. A persistent 502 still indicates an upstream/MCP/tool failure, not proof that records do or do not exist. Live verification of those historical prompts needs a working GIS test login and the exact correlation IDs/tool errors from a failed request.
