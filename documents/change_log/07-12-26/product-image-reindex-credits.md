# Product image reindex credits and image-search planning

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: FaroAI only

## Changes

- Added migration `024_tenant_reindex_credits.sql` with a tenant-scoped account
  for available/reserved/consumed reindex units and an append-only event ledger.
- Added platform-admin API routes for reading a tenant's reindex ledger and
  granting/correcting its balance. Changes carry a required reason, actor,
  correlation ID, audit event and idempotency key; negative available balances
  are rejected.
- Added per-tenant account fields and a separate Product image reindex credits
  table/form to the platform tenant-management screen. New tenant creation paths
  initialize the account.
- Defined the unit as one credit per catalog image submitted to an embedding
  inference, for local or paid models and independent of provider batching. The
  ADR/SPEC define atomic reservations, release before inference, charge on
  dispatch (including timeout), per-attempt idempotency and no charge for an
  unchanged current vector.
- Added an ADR and implementation SPEC for the gated product-image pilot.
- Added a deferred plan for physical Qdrant tenant isolation. No per-tenant
  collection, shard, credential or instance topology was implemented.

## Not implemented / gated

- No image embedding provider call, image fetch, image-index job, reservation
  settlement, tenant self-service UI or image search was enabled.
- Catalog image source/access method, provider/model/region, data handling,
  budget, query-image credits and jewelry relevance still need approval.
- The migration must be applied by the deployment's normal Postgres migration
  service before platform admins can use the reindex-credit controls.

## Verification

- Reviewed existing tenant credit routes, account creation paths, migration
  runner, Qdrant tenant filter requirements and product-search boundaries.
- Automated tests/builds were not run.
