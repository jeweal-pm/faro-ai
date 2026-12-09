# GIS Mongo projection crash audit

**Date:** 2026-11-28

- Completed a read-only audit of the reported MongoDB `$toString` projection error and subsequent `check-store` connection refusal.
- Verified FaroAI MCP PO search and customer birthday search use normal inclusion projections; source does not connect those prompt paths to the reported invalid projection.
- Identified active invalid `find()` projection usage in non-MCP REST code, including customer autocomplete, inventory, stocktake, and PU detail paths. Logged exact references and the uncertainty about which request caused the backend process to stop in `chat_log/team_agent_qa/2026-11-28-175212-gis-mongodb-projection-crash-audit.md`.
- No GIS backend source files, runtime state, credentials, or database records were changed.
