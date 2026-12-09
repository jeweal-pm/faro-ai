# GIS MCP skill: isolation and safe branch sync

Updated `.codex/skills/gis-mcp-engineer/SKILL.md` with practices established during the `mcp-server` / `rubi-changes` review:

- Keep MCP tools, schemas, auth, tenant mapping, and adapters in `jw-gis-backend/src/mcp/**`.
- Limit legacy-file changes to required bootstrap seams or additive adapters whose defaults preserve existing GIS behavior; classify required seams separately from unrelated FaroAI or GIS work.
- Inspect branch, upstream, dirty tracked/untracked files, incoming commits, and conflicts before syncing. Preserve local work path-by-path, keep credentials out of stash/logs, and verify branch alignment, conflict markers, and `git diff --check` after integration.
- Do not commit or push unless the user asks.

Validated the skill frontmatter and structure with the skill-creator validator. No GIS backend source code was changed as part of this skill update.
