# Read-only MCP retry hardening

Date: 2026-11-25 (Asia/Bangkok)

## Reason

The live prompt sweep showed intermittent MCP connection failures while the same endpoint succeeded on neighboring requests. These failures surfaced as FaroAI upstream 502/503 responses even though the underlying operation was read-only.

## Change

- Increased the bounded retry budget for allow-listed read-only MCP tools from two attempts to four.
- Added a short exponential backoff (350 ms, 800 ms, 1.5 s) to give transient tunnel/socket failures a recovery window.
- Applied the same retry policy to the GIS module-view authorization check and the read-only GIS lookup path.
- Kept all write operations at one attempt; no create/update/approve/receive operation is replayed.
- Added tests covering multiple transient failures before recovery and confirming retry delays.
- Added a local-only Docker host-gateway mapping for API and AI service so local test tenants can use the GIS MCP running on the host without depending on an ngrok tunnel. The production Compose file remains unchanged.

## Verification

- Targeted AI service test results are recorded with this change.
- UI live retest is being rerun against the GIS `demo3` test tenant. Transport failures and genuine empty results are reported separately.

## Limitations

Retries can recover intermittent transport errors, but cannot repair a persistently unavailable MCP tunnel or a GIS authorization denial. A persistent failure remains visible as an error and should not be reported as “no records found.”
