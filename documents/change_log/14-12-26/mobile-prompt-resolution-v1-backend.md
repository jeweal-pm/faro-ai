# Cross-module mobile prompt resolution V1

## Implemented locally

- Added two-stage prompt resolution: return up to ten ranked, supported read-only candidates, then execute only the candidate selected by the signed-in GIS user.
- Added FaroAI internal candidate and execution handlers, deterministic period/module variants, module-only typo handling, tenant-scoped supplier-name evidence for PO prompts, safe result normalization, result counts, and paging.
- Added Gateway endpoints backed by short-lived, opaque Redis candidate records bound to tenant, GIS actor, and tenant API credential. Execution rechecks permission and approval. Candidate generation does not fan out into transaction searches.
- Added direct, read-only supplier, location, customer-name, and birthday result adapters. Customer-name mobile responses contain names only; birthday responses omit contact and address data.
- Added grounded tenant-knowledge answer rows. Knowledge requests reserve model credit; ordinary structured GIS lookups skip unnecessary model-candidate loading and credit reservation.
- Rejected product, supplier, location, and customer candidates that do not map to an enabled, supported GIS read tool. Fixed the candidate expiry serialization bug.
- Added GIS proxy routes and the GIS backend's dated changelog at `jw-gis-backend/docs/changelog/2026-12-14-mobile-prompt-resolution-proxy.md`.
- Updated ADR-0075 and the V1 specification to record the implementation state and result-count semantics.

## Verification and limits

- Follow-up static verification and the final local implementation state are recorded in [the dated follow-up](../15-12-26/mobile-prompt-resolution-v1-follow-up.md).
- No live GIS/iOS integration call, build, test suite, deploy, or push was run for this change.
- This implements local backend contracts; iOS client wiring and end-to-end behavior still require integration verification before release.
