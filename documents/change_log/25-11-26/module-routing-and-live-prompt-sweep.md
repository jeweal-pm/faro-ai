# GIS module routing and live prompt sweep

Date: 2026-11-25 (Asia/Bangkok)

## Changes

- Route recognized GIS sales report labels to the tenant's approved `get_sales_report` tool before Jev. This prevents supported report prompts from being reinterpreted as general knowledge or product discovery.
- Return a clear unavailable response when a recognized report has no single approved GIS report source, rather than silently falling through to chat.
- GIS customer birthday View preflight now maps to the narrow `Customer Report` permission category under `Point of sale`; the GIS backend change and its verification are recorded in `jw-gis-backend/docs/changelog/2026-11-25-faroai-customer-birthday-failure-diagnostics.md` and `chat_log/team_agent_qa/2026-11-25-1714-gis-customer-view-permission-mapping.md`.

## Verification

- Five sales report labels were checked against the live FaroAI AI-service route function with Jev routing stubbed to fail; all selected `get_sales_report` and the expected report type.
- Live read-only browser checks after the GIS backend reload returned customer birthday result tables for June (8 rows) and February (9 rows), and a June 12 query completed without a service error (no rows were rendered for that exact day).
- A focused read-only sweep tested 98 prompts across 19 module groups in the local GIS FARO UI. All 98 main API requests completed with HTTP 200 and no body-level 502/429. This does not mean every prompt is supported: 70 returned suggestions/knowledge without GIS lookup, 5 sales report prompts were blocked because the demo3 FaroAI app credential lacks `gis:sales_reports:read`, 2 had live intent without structured records, and one stock lookup returned a generic failure. The full per-prompt outcomes are appended to `user-check/2026-11-24-short-prompt-module-po-test-report.html`.
- The demo3 GIS MCP connection lists `get_sales_report` as discovered and tenant-allowed, but its app credential scope list excludes `gis:sales_reports:read`; `app.py` intentionally filters the tool without that scope. No scope was granted.
- The live stock tool schema requires `query`, although the GIS handler supports location-only filtering when given `location_id`. FaroAI cannot safely issue a location-only lookup until the MCP schema makes `query` optional when `location_id` is present; do not pass a location name as the product query because it can produce a false zero.
- Clarified the sales-report unavailable message to name the three separate checks: tenant app credential scope `gis:sales_reports:read`, tenant approval for `get_sales_report`, and the signed-in GIS user's `Sales Reports View` permission. The running local AI service bind-mounts this source and reloads it; no broader rebuild was needed.
- MCP contracts and the GIS sales UI adapter were reviewed; the expected `{report_type,data,summary,totals,filters,pagination}` response aligns. No GIS backend/frontend code was changed.

## Safety

- No GIS records, roles, permissions, or configuration were created or changed during live prompts. The GIS permission mapping is code-only and still checks the signed-in user's View permission.
- Read retries remain restricted to allow-listed read-only MCP tools; write operations are not retried.
