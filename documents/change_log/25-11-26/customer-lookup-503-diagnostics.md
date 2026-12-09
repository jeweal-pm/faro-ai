# Customer lookup 503 diagnostics — 25-11-26

- Traced `The customer lookup service is temporarily unavailable.` to the GIS customer-birthday proxy's generic handling of an upstream HTTP 503.
- Recent FaroAI AI-service logs show `/internal/v1/customers/birthday-lookup` returning 503 after GIS MCP requests. The customer lookup code returns this status when the signed-in GIS user's `Customer` module View authorization cannot be verified; this is not an empty customer result.
- Added a safe structured FaroAI log event for this failed Customer permission preflight, limited to tenant ID, correlation ID, and module name; no prompt or customer data is logged.
- Changed the gateway's safe error message for `gis_module_authorization_unavailable` to tell the user that GIS could not verify Customer View permission. GIS MCP remains fail-closed.
- GIS-side diagnostic logging and preservation of safe error codes are being handled separately in the GIS backend changelog.
- No customer records, permissions, credentials, or MCP settings were changed. No live customer lookup or automated test was run in this change.
