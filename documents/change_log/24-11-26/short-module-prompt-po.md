# Bare PO module prompt routing

Date: 24-11-2026 (Asia/Bangkok)

## Change

- Make an exact `po`, `pos`, `purchase order`, or `purchase orders` prompt resolve to the tenant's read-only GIS PO list.
- Route directly to the approved `search_purchase_orders` MCP tool with a bounded first page (`limit: 20`, `offset: 0`, `include_lines: true`); skip Jev/general product search for this exact module shortcut.
- Keep Inventory View pre-authorization and the tenant's MCP tool allow-list checks in force. If the approved GIS source/tool is missing or ambiguous, return a clear unavailable response; never fall back to jewelry search.
- Normalize the bounded GIS response into structured PO rows and line data for a table. Do not invent supplier/location names absent from the MCP result or totals when returned lines are incomplete.
- User-facing GIS test page table work is coordinated separately in `jw-gis-frontend`.

## Verification status

- Python syntax compilation passed for `app.py`, `routing.py`, and `short_prompts.py`.
- `test_short_prompt_patterns.py`: 10 tests passed, including checks over all 300 documented 2–5 word patterns and the bare `po` aliases.
- `test_routing_mcp_retry.py`: 4 tests passed, including bounded PO response normalization.
- GIS frontend `npm run build` passed; repository-wide existing ESLint warnings remain. `git diff --check` passed for the PO page files.
- `http://localhost:5003/app/faro-test?farotest=true` returned HTTP 200. This only confirms the route is served; no authenticated browser session was available, so an interactive UI search and live GIS MCP acceptance test are still pending.
- Added the full 300-pattern catalog plus the one-word `po` alias to the HTML report. GIS result counts are marked “not live tested” because no authenticated GIS search was performed; no result count is fabricated.
- Detailed test scope and limitations: [Short prompt and PO test report](../../user-check/2026-11-24-short-prompt-module-po-test-report.html).
