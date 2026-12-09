# Sales report role permission diagnostic

**Date:** 25 November 2026

- Confirmed from GIS MCP source that `get_sales_report` requires View permission under the GIS `Analytical reports` permission group.
- Confirmed GIS administrators do not bypass this role check; the organization’s configured role is checked too.
- The precise displayed category label is tenant catalog data and must be verified in `/app/users/rolesUser`.
- No source code, live GIS data, credentials, or environment configuration changed.
- GIS agent Q&A: [`2026-11-25-1921-gis-sales-report-role-permission.md`](../../chat_log/team_agent_qa/2026-11-25-1921-gis-sales-report-role-permission.md).

## Follow-up live UI check — 20:12 Asia/Bangkok

- Signed in to the **local** GIS demo3 workspace using the user-provided test account; no production endpoint was used.
- Opened `/app/users/roles` → `Administrator` → `/app/users/rolesUser`.
- The permission row is present: **Analytical reports → View Analytical reports**.
- On the demo3 `Administrator` role, its **View checkbox is checked**. The row also has **Print checked**; Add, Edit, Delete, and Status are unchecked/blank.
- Therefore the View permission is not missing from this local role. Do not add another checkbox or change this role to address the current error.
- This verifies only the UI role setting. It does not prove that the MCP request is resolving the same GIS user/role or that the live permission catalog lookup returns the same role permission.
- No permission was changed. The previous note that live data was not inspected referred to the initial source-only agent review; this section records the later direct UI check.

## Root cause and resolution — 20:53 Asia/Bangkok

- The GIS chat controller requested only the FaroAI token scope `chat:write` for every prompt. FaroAI's API-key authentication derives effective request scopes from that token, so the AI service removed the approved `get_sales_report` MCP tool before route selection.
- The local demo3 tenant already has `gis:sales_reports:read`, and its GIS MCP connection has `get_sales_report` approved. The Administrator role's `Analytical reports → View Analytical reports` permission was already on. The failure was the GIS-to-FaroAI chat token scope, not a missing checkbox.
- GIS backend now requests `chat:write gis:sales_reports:read` only when the prompt or recent user follow-up is a recognized sales report. Ordinary chat still requests only `chat:write`. Actor assertion, tenant tool approval, and GIS View permission checks are unchanged.
- Live test through `http://localhost:5003/app/faro-test?farotest=true`: `Sales by SKU` returned HTTP 200, a rendered sales report table with **1 row**, and no alert/error. Test used the local demo3 workspace only; no production endpoint or permission changes.
- GIS implementation changelog: `jw-gis-backend/docs/changelog/2026-11-25-faroai-sales-report-chat-scope.md` (the repository ignores `docs/`, including its existing changelogs).
- GIS agent Q&A: [`2026-11-25_2048_gis-sales-permission.md`](../../chat_log/team_agent_qa/2026-11-25_2048_gis-sales-permission.md).

