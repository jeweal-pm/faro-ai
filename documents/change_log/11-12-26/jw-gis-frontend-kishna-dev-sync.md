# GIS frontend: sync `kishna-dev`

Date: 2026-12-11 (Asia/Bangkok)

## Planned change

Bring the latest `origin/kishna-dev` into the current `faro-ai-setting-indegration` branch in `/home/joke/dev/jw-gis-frontend`, then push the updated branch after reviewing the incoming changes.

At inspection time, the branch was at `274809e0` and `origin/kishna-dev` was at `9613002a` (7 commits ahead; 17 incoming files). The frontend worktree also had local FaroAI test-page edits, `.env`, and unrelated untracked files. Preserve those local files and exclude unrelated files and `.env` from commits.

## Completion

Fast-forwarded `faro-ai-setting-indegration` from `274809e0` to `origin/kishna-dev` at `9613002a` (17 incoming files), then committed the existing FaroAI result-table update as `c165af37` (`feat: render GIS POS menu read results`). Pushed `faro-ai-setting-indegration` to `origin`; fetched and verified local and remote both resolve to `c165af37`.

Only `FaroTestPage.js` and `FaroTestPage.scss` were included from the existing local work. `.env`, `.claude/`, `.codex/`, other untracked files, and `FaroTestPage.emptyResults.test.js` remain local and were not pushed. `git diff --check` passed for the local UI changes and outgoing commit range. No tests were run.
