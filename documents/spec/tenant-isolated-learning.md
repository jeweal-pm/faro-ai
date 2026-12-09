# SPEC: Tenant-isolated learning

- **Status:** Policy accepted; shared collection and export paths disabled in source; deployment and historical artifact audit required
- **Date:** 2026-11-20
- **Decision:** [ADR-0066](../adr/0066-tenant-isolated-learning-only.md)

## Product rule

Tenant data may improve FaroAI only for the tenant that owns that data. Cross-tenant pooling and shared-model learning from tenant-originating information are prohibited, including when data has been de-identified or separately consented.

## Allowed tenant-local paths

- Approved tenant knowledge can be embedded and retrieved only within that tenant's RAG scope.
- Reviewed question/answer examples can be exported for that tenant's local fine-tuning workflow when tenant authorization and applicable customer consent are satisfied.
- A model adapter or tuned model derived from tenant data must remain assigned to that tenant and must not serve other tenants.
- Tenant-local semantic caches, retrieval evaluations, document corrections, and layout hints must carry and enforce the immutable tenant ID.

All existing safeguards in [SPEC: Consented model improvement](consented-model-improvement.md) and [SPEC: Tenant-scoped RAG Learning](tenant-scoped-rag-learning.md) continue to apply to these allowed paths.

## Prohibited paths

- No central/shared training dataset may include tenant content or derived examples.
- No tenant-originating source, correction, prompt, answer, embedding, cache entry, evaluation item, adapter, or model weight may be used to improve another tenant's results.
- No tenant consent or deployment environment variable may enable cross-tenant learning.
- No cross-tenant retrieval or search may use a shared Qdrant collection without mandatory tenant filtering and authorization.
- No data may be considered safe for shared learning solely because names or direct identifiers were removed.

## Required implementation behavior

- Shared-training feature flags must not enable collection, promotion, or export. They should be removed after migration planning or treated as permanently disabled and ignored.
- Shared-training consent headers and Backoffice controls must not grant shared use. Existing records should be retained only as required for audit, must not be exported, and should be reviewed for deletion/retention under the applicable policy.
- Shared dataset export endpoints must fail closed and return no dataset. They must not create manifests or mutate learning state.
- Every tenant-local query, candidate, document, export, vector, cache, and artifact operation must derive tenant scope from authenticated context and reject mismatched tenant IDs.
- Tenant-local artifacts must be stored and served with tenant-scoped access controls. A tenant switch or model-routing change must not expose another tenant's artifacts.
- Logs and operational metrics must not include tenant content or derived learning payloads.

## Verification checklist

Before describing the system as enforcing this policy, audit and verify:

1. Gateway consent capture and request context cannot set shared-learning eligibility.
2. Backoffice has no usable shared authorization or export action.
3. Shared export routes return a controlled unavailable response and create no records.
4. AI workers cannot write tenant data into a shared dataset, collection, cache, or model artifact.
5. Qdrant operations apply authenticated tenant filters on reads, writes, deletes, and scrolls.
6. Existing shared export manifests, downloaded datasets, and trained artifacts are inventoried and handled explicitly.
7. Automated tests cover tenant A attempting to access tenant B's candidates, documents, vectors, exports, and model artifacts.

This specification records the required behavior. Until the implementation audit and verification are complete, deployments must not be represented as proven to enforce the policy.
