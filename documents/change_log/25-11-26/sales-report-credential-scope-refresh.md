# Sales report credential scope refresh

**Date:** 25 November 2026

- Added the missing `gis:sales_reports:read` scope to the active local `demo3` FaroAI app credential.
- Revoked four previously issued tokens for that credential so the old scope set cannot continue to be used.
- Re-saved the existing FaroAI integration from the local GIS Integrated Applications page with the saved secret retained; GIS verified and saved the connection and invalidated its cached access token.
- No production environment, credentials, code, or container images were changed.
- End-to-end report retrieval was not run because the isolated test browser had not accepted FaroAI prompt-processing consent.
- GIS agent Q&A: [`2026-11-25-1907-gis-sales-report-scope-refresh.md`](../../chat_log/team_agent_qa/2026-11-25-1907-gis-sales-report-scope-refresh.md).

