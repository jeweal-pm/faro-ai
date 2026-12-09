# Post-answer follow-up cards

- Date: 2026-11-30 (Asia/Bangkok)
- Added deterministic, structured follow-up candidates for successful Exchange and sales-report results; candidates use existing read prompt routes, are deduplicated, and are capped at three.
- Added clickable cards to discovery results. Clicking submits a fresh prompt through the existing search flow; no raw result records or PII are sent to a model to generate suggestions.
- Files: `backoffice/app/post-answer-follow-ups.ts`, `backoffice/app/discovery-page.tsx`, `backoffice/app/globals.css`.
- Based on [ADR-0069](../adr/0069-post-answer-follow-up-prompts.md) and [module capability spec](../spec/module-capability-descriptors-and-intent-mapping.md).
- Verification: `pnpm --dir backoffice typecheck` could not run because workspace dependencies are absent (`tsc: not found`); no runtime/UI test was performed.
