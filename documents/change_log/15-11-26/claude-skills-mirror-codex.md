# Claude skills and agents mirror the Codex ones

## 2026-11-15 — Make Claude Code discover the shared project workflow

- Added the repository-root `CLAUDE.md` as Claude Code's entry point. It directs Claude to the shared `AGENTS.md`, explains when to use `.claude/skills/` and `.claude/agents/`, and states FaroAI/GIS repository ownership and change-log requirements.
- Confirmed this checkout contains all eight FaroAI Codex skills and all twelve Codex agent roles as Claude counterparts. Kept host-specific metadata and small neutral-wording differences rather than copying Codex-only configuration.
- `.codex/` remains the reference role set; future role updates must be mirrored to Claude Code to prevent workflow drift.

Added Claude Code counterparts of the Codex skills and agents so both hosts can work together in FaroAI, `jw-gis-backend` and `jw-gis-frontend`. `.codex/` stays the source of truth.

## FaroAI (`.claude/`)

- `.claude/skills/`: all eight skills and their `reference(s)/` files copied from `.codex/skills/`. Left out the Codex-only `infra/agents/openai.yaml`. Neutral wording replaces "Codex agent/skill" in `gis-frontend` and `gis-mcp-engineer`.
- `.claude/agents/`: the 12 `.codex/agents/*.toml` roles converted to Claude subagents (`bd`, `po`, `infra`, `lead-developer`, `senior-nestjs-developer`, `senior-react-developer`, `gis-frontend`, `gis-mcp-engineer`, `manual-tester`, `tester`, `security-auditor`, `compliance-auditor`). Name, description and instructions are unchanged; `skills` is kept; `.codex/skills/` paths point to `.claude/skills/`. No `model` or `tools` is set, so they inherit the session's.

## jw-gis-backend

- Reference docs of `audit-pack`, `db-migration-pack` and `migration-pack` in `.claude/skills/` now have the Codex content. Some of the previous Claude text was richer (extra examples such as Admin Login, Auth API, Cron; fuller bullet lists and the trace table) and was replaced. The old copy is in the session scratchpad backup.
- New `.claude/agents/audit-pack-qa.md` and `audit-pack-worker.md` converted from the Codex agents (`model: sonnet`).

## jw-gis-frontend

- `.claude/skills/barcode-preview/SKILL.md` replaced with the fuller Codex version (the old Claude copy only pointed at the Codex skill file).

## Intentionally different

- `reverse_sa` skill and agent: already maintained as separate Claude/Codex versions with different dispatch mechanisms.
- Codex `skill.toml` files stay Codex-only.
- Claude-only skills and agents (`api-fix-check`, `api-regression-check`, `flow-update-sync`, `miro-diagram-sync`, `property-summary`, `api-fix-agent`, `miro-diagram-worker`, `property-summary-agent`) were not copied to `.codex/`.
