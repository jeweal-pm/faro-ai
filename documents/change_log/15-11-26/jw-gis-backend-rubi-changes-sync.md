# jw-gis-backend: sync `rubi-changes` into `mcp-server`

- Date: 2026-11-15 (Asia/Bangkok)
- Repository: `/home/joke/dev/jw-gis-backend`
- Starting commit: `2087aae7f6983bf2fbb9d809313e52b19800c2ce`
- Resulting commit: `9a0bd08c7c632ee5d3f9015d0c40f2bd8bad9eed`

## Work completed

- Fetched `origin/rubi-changes` and confirmed it was three commits ahead with a shared base.
- Reviewed incoming paths against the existing working tree; no path overlap was found.
- Fast-forwarded the current `mcp-server` branch to the fetched tip.
- Left the local `rubi-changes` branch untouched. No commit or push was performed.
- Preserved existing modified and untracked work, including `.env`; no secret values were read or recorded.

## Incoming files

- `src/app/V1/Customer/models/CustomerModel.js`
- `src/app/V1/Mobile/controllers/Customer.js`
- `src/app/V1/Mobile/routes/mobileRoutes.js`
- `src/app/V1/POS/controllers/dailySalesPrint.js`
- `src/app/V1/POS/controllers/posSalesImportNew.js`
- `src/app/V1/POS/helpers/posSalesImportProgress.js` (new)
- `src/app/V1/POS/routes/posRoutes.js`

## Verification

- `mcp-server` HEAD equals `origin/rubi-changes` at `9a0bd08c`.
- `git diff --check` passed after integration.
- Existing working-tree changes remain. No tests were run for this branch sync.

## Push to `mcp-server`

- Committed the reviewed FaroAI/MCP implementation and pnpm dependency files as `07b61e63` and pushed to the newly created `origin/mcp-server` branch.
- Set local `mcp-server` to track `origin/mcp-server`; local and remote are aligned.
- Excluded `.env`, `constant/sessionData.json`, `.claude`, `.codex`, archives, backup copies, and unrelated test files. `.env` and session data remain local and unstaged.
- The branch retains the three commits fetched from `rubi-changes` beneath the new commit.

## Align dependency lockfile with existing CI

- Confirmed `origin/rubi-changes` and `.github/workflows/main.yml` use npm (`package-lock.json`, npm cache/install, and deployment sync).
- Restored the npm lockfile and updated it for the MCP SDK and Zod; removed the pnpm lock/workspace files and `.npmrc` from the branch.
- Commit `826f4903` was pushed to `origin/mcp-server`; local and remote refs match.
- No workflow edits were needed. Existing dirty local files remain uncommitted.
