# Plan: Qdrant physical isolation options for tenants

- **Status:** Deferred plan only; no per-tenant collection, shard, key or instance changes authorized
- **Date:** 2026-12-07
- **Related:** [ADR-0002](../adr/0002-use-qdrant-for-embed-db.md), [ADR-0003](../adr/0003-use-tenant-id-for-design.md), [ADR-0070](../adr/0070-product-image-reindex-credit-accounting.md)

## Current position

FaroAI currently follows the shared-collection design: tenant-owned vectors carry
`tenant_id`, and trusted backend code must add a mandatory tenant filter to each
Qdrant operation. This is an application-level isolation boundary. A Qdrant
service key that can access a collection can generally omit the filter, so the
key itself does not enforce tenant separation. Do not describe the current
design as physical per-tenant isolation.

The planned product-image feature initially follows the same shared-collection
pattern in a separate versioned image collection. It must not mix image and
product-text vector spaces. No tenant may query, mutate, count, scroll, export or
delete another tenant's points.

## Options to assess later

| Option | Isolation boundary | Operational cost | When to consider |
| --- | --- | --- | --- |
| Shared collection + mandatory tenant filters | Application-enforced | Lowest; one collection/model lifecycle | Many small or similar tenants, current default |
| Shared collection + Qdrant tier/tenant key controls, where supported | Collection/API permissions plus application filters; verify exact Qdrant feature and version | Low to medium | Limit service credentials by collection, but tenant filter remains app-enforced |
| Dedicated collection per tenant | Collection boundary only if each tenant has a credential scoped to that collection and deployment supports it; collection name alone is insufficient | Medium; more indexes, migrations, backups and monitoring | Small number of tenants needing model/schema/lifecycle separation |
| Dedicated shard or Qdrant cluster/instance per tenant | Stronger resource/admin boundary, depending on topology and credentials | Highest; capacity, upgrades, backups, alerting, cost and failover per tenant | Contractual/regulatory isolation, noisy-neighbor needs or explicit customer requirements |

## Decision inputs required before implementation

- Threat model: does the requirement mean protection from application bugs,
  compromised app credentials, platform administrators, host operators, or other
  tenants? Different boundaries address different attackers.
- Tenant count, image/vector volume, workload skew, data-region requirements,
  recovery objectives and restore testing.
- Whether the deployed Qdrant version/topology supports scoped API keys or
  tenant-aware sharding in the required way; verify official documentation for
  the exact release before relying on it.
- Per-tenant collection/cluster cost, migration/rollback design, cleanup on
  tenant deletion, observability, backup retention and on-call ownership.
- Credential storage and rotation, app-to-Qdrant network policy, and how the
  worker receives only the least-privileged credential for a job.

## Future evaluation sequence

1. Keep centralized tenant-filter enforcement and cross-tenant denial checks as
   mandatory safeguards while the current shared design remains active.
2. Collect tenant counts, vector counts, query volumes, resource utilization and
   support incidents; do not infer a need for one collection per tenant merely
   from the new image feature.
3. Map the threat model to an isolation boundary and shortlist the options above.
4. Verify available Qdrant APIs, key scopes and shard behavior for the deployed
   version and topology from official documentation.
5. Estimate ongoing cost and migration/recovery work, including a test restore.
6. Write a new ADR and rollout plan before changing existing collection names,
   keys, shards or deployment topology.

Until a separate decision is approved, do not add per-tenant collections,
per-tenant Qdrant credentials, dedicated shards or new Qdrant instances.
