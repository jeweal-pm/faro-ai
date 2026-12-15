# Cross-module mobile prompt resolution V1 design

- Added proposed ADR-0075 and a development specification for iOS prompt candidate resolution across all currently registered read-only FaroAI/GIS modules.
- Defined a two-stage API: return up to ten ranked prompt candidates first; execute one selected read-only candidate afterward. Candidate responses do not claim result availability.
- Defined `accuracy` as an uncalibrated 0–1 ranking score, with evidence sources including module/action cues, period/slot validation, tenant-scoped entity evidence, and optional iOS ASR alternatives.
- Specified period-before-module and module-before-period coverage, per-tool date fields, entity/name ambiguity handling, safe normalized result DTOs, and distinct empty/denied/unsupported/unavailable outcomes.
- Recorded that GIS's current Sales report tool exposes 11 families including Sales by Location while the FaroAI result-name map currently renders ten; reconcile that parity before enabling every Sales candidate.
- Coordinated a read-only review with the GIS MCP engineering role; findings are recorded in `chat_log/team_agent_qa/2026-12-14T16-14-04+07-00-gis-mobile-prompt-resolution-v1.md`.
- Based on the user's clarification that iOS users log in to GIS, the identity path uses authenticated GIS proxy routes; GIS derives user/organization and forwards signed actor context. The requests require AI-processing consent; learning/training consent remains off.
- Supplier/location entity-only evidence may be checked before selection when needed; full transaction results are fetched only for the selected candidate. No code or GIS backend files were changed.
- Documentation only. No tests or live GIS searches were run.
