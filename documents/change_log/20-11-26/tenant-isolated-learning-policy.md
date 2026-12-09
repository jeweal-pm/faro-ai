# Tenant-isolated learning policy

- **Date:** 20-11-2026
- **Type:** Architecture and specification update

## Decision recorded

FaroAI will not learn across tenants. Tenant-originating content and any derived representation may only support learning, retrieval, or model behavior for the tenant that owns it. A separate consent, de-identification step, deployment flag, or admin setting cannot authorize cross-tenant reuse under the current policy.

## Changes made

- Added `documents/adr/0066-tenant-isolated-learning-only.md` as the accepted policy decision.
- Added `documents/spec/tenant-isolated-learning.md` with allowed paths, prohibited paths, required behavior, and an implementation verification checklist.
- Updated ADR-0012 and ADR-0023 to point to ADR-0066 for shared-learning statements while retaining their tenant-local requirements.
- Updated the consented-improvement, tenant-scoped RAG learning, and business-document intake specs to remove shared learning as an available product path.
- FaroAI gateway ignores shared-training consent, rejects shared authorization/promotion, reports shared learning disabled, and returns a fail-closed response from shared dataset export without querying candidate data or creating a manifest.
- The AI worker hard-disables shared eligibility even if a legacy environment variable is still set. Tenant-local RAG and local-training flows remain tenant scoped.
- Backoffice no longer exposes shared-learning consent, promotion, or export controls.
- Compose no longer injects `FAROAI_SHARED_TRAINING_ENABLED`, and the local Backoffice launch script no longer forwards it.

## Scope and follow-up

Source changes are made but were not deployed or tested against a running environment in this turn. The legacy `FAROAI_SHARED_TRAINING_ENABLED` environment entry may remain in deployment configuration but no longer enables collection or export in the updated source. Existing database records, downloaded datasets, or model artifacts were not deleted; inventory and retention review remain required before claiming all historical cross-tenant material has been addressed.
