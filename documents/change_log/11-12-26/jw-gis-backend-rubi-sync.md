# GIS backend: sync `rubi-changes`

Date: 2026-12-11 (Asia/Bangkok)

## Planned change

Update the current `mcp-server` branch in `/home/joke/dev/jw-gis-backend` with the latest `origin/rubi-changes`, then push `mcp-server` after reviewing the diff.

At inspection time, local and remote `mcp-server` were at `1df6b687`; `origin/rubi-changes` was at `1d2bf97b`. Their histories share base `6c99f7be`, and the working tree contains local `.env`, `constant/sessionData.json`, and unrelated untracked files. The incoming `.env` adds a non-empty `GIS_FAROAI_ACTOR_CONTEXT_SECRET`. The incoming tree also lacks the newer MCP POS read-tool changes on `mcp-server`, so preserve the current `src/mcp` implementation. Keep the incoming application changes separate from `.env` and `src/mcp`.

## Completion

Integrated the latest non-`.env`, non-`src/mcp` code changes from `origin/rubi-changes` at `1d2bf97b` into `mcp-server` as commit `bcbbef15`. This includes 16 files covering billing, stock take, inventory reports, and related templates. Preserved the current POS MCP implementation from commits `1d094b2d` and `1df6b687`; the upstream tree did not include that work. Excluded the incoming non-empty `GIS_FAROAI_ACTOR_CONTEXT_SECRET` change from `.env` and kept the local `.env` intact.

Pushed `mcp-server` to `origin` and fetched to confirm both resolve to `bcbbef15`. `.env`, `constant/sessionData.json`, and unrelated untracked local files remain uncommitted. `git diff --check` passed for the outgoing changes; no tests were run. The MCP source was unchanged in this sync.

## PR conflict follow-up

PR #294 (`mcp-server` → `rubi-changes`) is closed and unmerged. GitHub reports a conflict in `src/app/V1/Inventory/controllers/ReportsPrint.js`. The current source file's functional content matches `origin/rubi-changes`; comparison shows only a trailing-whitespace difference. Align the file with the target branch and push the branch update so GitHub can recompute mergeability. Do not reopen or merge the PR as part of this follow-up.

Aligned `ReportsPrint.js` byte-for-byte with `origin/rubi-changes` and pushed commit `8d355519` to `mcp-server`. `git merge-tree HEAD origin/rubi-changes` now produces a conflict-free merge tree. PR #294 remains closed; GitHub still reports its former head `bcbbef15`, so it must be reopened or replaced before the updated branch state appears in a PR. No tests were run, and the PR was not reopened or merged.
