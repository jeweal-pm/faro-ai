# Sales overview and report pagination

Date: 2026-12-07

## Request

When the user enters `Sales`, show the available GIS sales reports directly instead of asking a follow-up question. Include every report in the GIS menu, keep the results area compact with report navigation, and paginate each report's records while allowing horizontal table scrolling.

## Implementation

- Route a bare Sales prompt directly to all eleven GIS menu reports, including Sales by Location, without model clarification or prompt suggestions.
- Use GIS MCP's existing tenant-scoped Sales by Location handler and Analytical_reports View authorization.
- Fetch the eleven single-report MCP calls with a maximum of four concurrent requests and request ten rows per report page.
- Preserve empty-result versus unavailable-result distinctions in the response (success with an empty list versus unavailable with null data).
- Keep a single report visible at a time with report navigation, server-backed row pagination, and horizontally scrollable tables.
- Preserve each report's original date prompt when paging.
- Extend the gateway timeout for the bounded multi-report overview so the eleven report calls can complete.

## Verification

- Python compile check passed for app.py, routing.py, and sales_reports.py.
- Gateway TypeScript typecheck passed.
- GIS frontend production build passed; its output contained unrelated existing repository warnings and no warnings for the changed FaroAI test page files.
- GIS MCP syntax and mocked adapter contract checks passed, including successful empty results and validation of the location-country filter.
- No live GIS API/database report was run.
