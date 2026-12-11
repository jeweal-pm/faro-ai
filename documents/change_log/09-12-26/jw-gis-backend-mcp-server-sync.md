# jw-gis-backend `mcp-server` sync — 2026-12-09

- Fast-forwarded `mcp-server` from `b265a765` to include the two latest `rubi-changes` commits: `74058608` and `7af1a062` (Diamond/ColorStone inventory updates).
- Committed the pending MCP isolation and FaroAI integration work as `da846165` and pushed it to `origin/mcp-server`.
- The commit adds the separated MCP controller/model/schema/shared structure, actor authorization, sales and exchange tools, and related integration fixes. It also pairs the direct `mongodb@4.17.2` dependency with the matching root lockfile entry.
- Kept `.env`, `constant/sessionData.json`, agent and documentation archives, local pnpm files, and unrelated barcode/mobile/zone changes out of the commit.
- Confirmed `origin/mcp-server` at `da846165`; `git diff --check` passed. No test/build was run.

## Follow-up sync — 2026-12-09 20:19 Asia/Bangkok

- Fetched four new commits from `origin/rubi-changes` (`6233f287`, `8ef4569d`, `12d436bb`, `faa70fa0`), covering DataHealth/POS checks, EventTheme and routes.
- Merged and pushed them to `origin/mcp-server` as merge commit `61341f8f`; remote `mcp-server` now matches the local branch.
- Preserved the existing `.env`, session data, archives, local pnpm files, and unrelated Barcode/Mobile/Zone changes outside the push. No tests/build were run.
