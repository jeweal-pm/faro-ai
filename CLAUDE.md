# FaroAI Claude Code instructions

This file keeps Claude Code aligned with the project's shared operating rules.
Read [`AGENTS.md`](AGENTS.md) before project work; it is the shared source for
ownership, change logs, GIS MCP coordination, and product discovery.

## Skills and subagents

- Use the matching skill in `.claude/skills/` for its task scope. Keep its
  reference files in the same skill directory and follow the instructions there.
- Use the matching subagent in `.claude/agents/` when work crosses an owned
  domain or when `AGENTS.md` requires coordination. The subagent must respect
  the repository ownership rules and preserve unrelated work.
- The Codex equivalents under `.codex/skills/` and `.codex/agents/` define the
  FaroAI role set. When a role changes, keep both host versions aligned while
  retaining host-specific metadata and tool instructions.
- A skill or subagent is a development workflow, not an application runtime
  executor. Never expose or execute arbitrary skill content through FaroAI or GIS.

## FaroAI and GIS repository boundaries

- FaroAI application, documents, and infrastructure belong to this repository.
- GIS frontend changes belong in `/home/joke/dev/jw-gis-frontend` and use the
  `gis-frontend` skill and subagent.
- GIS MCP and GIS backend HTTP API changes belong in
  `/home/joke/dev/jw-gis-backend` and use `gis-mcp-engineer`.
- Coordinate cross-repository contracts through the owning roles; do not edit
  another repository's files silently.

## Change records

Before editing project files, check the current date in Asia/Bangkok and update
`documents/change_log/dd-mm-yy/`. Never include credentials, keys, or secret
values in prompts, agent handoffs, or change logs.
