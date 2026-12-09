# OpenRouter image embedding catalog sync

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: local FaroAI only; no production deployment, API-key use outside the app, or paid embedding request.
- Diagnosis: OpenRouter's standard `/api/v1/models` catalog omits `amazon/titan-embed-image-v1`; its `/api/v1/embeddings/models` catalog returns it with prompt `$0.80/M tokens`, completion `$0/M tokens`, and image `$0.00006/image` (`$0.06/1K images`). This explains why lowering the image cap could not make the model discoverable.
- Planned fix: sync and merge both OpenRouter catalogs; evaluate product-image embedding readiness against the verified per-image price and image cap, independently of chat token-price limits and the chat `allowed_models` list; update setup guidance to name the actual blocking condition.
- No OpenRouter embedding request has been sent and no tenant data has been reindexed.
- Implemented in `gateway/src/admin.ts`: OpenRouter discovery now fetches and merges both `/models` and `/embeddings/models`; product-image readiness and provider selection validate the whitelisted image model's discovered status, current image price, saved credential, enabled connection, deployment policy and image cap without requiring it to pass Jev's chat token-price allowlist.
- Updated `backoffice/app/admin/AdminConsole.tsx`: setup guidance now identifies both catalogs and no longer tells admins to raise chat token limits for image reindex. The warning explains that image price cap is the reindex cost gate.
- Verification: gateway build, Backoffice typecheck, both local Docker image builds passed; restarted only local `api` and `backoffice` services; API `/health/live` and Backoffice `/admin/providers` returned HTTP 200. Public OpenRouter catalog GET confirmed Titan is absent from `/models` and present in `/embeddings/models` with `$0.00006/image`. No paid embedding request was sent; no reindex was started.
