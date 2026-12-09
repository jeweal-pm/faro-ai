# Reindex credit adjustment SQL fix

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: local FaroAI only; no production deployment and no credit adjustment was applied by the agent.
- Root cause: PostgreSQL `42P08` because the tenant UUID parameter was reused as both `audit_events.tenant_id` (UUID) and `audit_events.resource_id` (text). Cast the audit resource value explicitly via `$1::uuid::text` in `gateway/src/admin.ts`.
- Read-only state check after repeated failures: `demo3` still has 0 available/reserved/consumed reindex credits and 0 new ledger entries in the preceding 20 minutes; no partial grant occurred.
- Verification: `npm run build` passed; local API image rebuilt and API readiness returned HTTP 200; PostgreSQL prepared the revised audit insert successfully without writing a row.
