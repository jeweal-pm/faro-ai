# Platform admin product-image embedding model selector

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: FaroAI only

## Changes

- Added an admin-only select under **Admin → Runtime settings** with a strict
  allowlist of three multimodal image embedding candidates:
  `voyage-multimodal-3.5`, `multimodalembedding@001`, and
  `amazon.titan-embed-image-v1`.
- Recommended Voyage as the first pilot candidate; marked the AWS Titan option
  as unavailable in the current `ap-southeast-7` region according to AWS's
  current regional availability documentation.
- Added protected `GET/PUT /admin/v1/system/product-image-embedding-model`
  routes. The selected ID is stored in the existing `platform_runtime_settings`
  table and each save creates a platform-admin audit event. Invalid/arbitrary
  model IDs are rejected.
- Kept the preference global to match the shared, versioned image collection.
  The UI explicitly says Jev does not choose an image model per request and
  saving the preference does not call a provider, send image data, or start a
  reindex job.
- Updated ADR-0070, the product-image-search SPEC, the platform Backoffice SPEC,
  and image-model discovery notes. Model switches after indexing require a new
  versioned collection and reindex; vectors from different models/dimensions
  must not be mixed.

## Verification

- Inspected existing `platform_runtime_settings`, root-admin middleware and
  audit transaction patterns before implementation.
- Checked current model modality/dimension, pricing and region references from
  provider documentation; see the linked references in the discovery document.
- Automated tests and builds were not run.
