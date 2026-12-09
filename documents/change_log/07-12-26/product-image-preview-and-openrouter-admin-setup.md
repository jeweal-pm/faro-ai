# Product image preview error and OpenRouter setup guidance

- Date: 2026-12-07 (Asia/Bangkok)
- Scope: local FaroAI only. No production deployment, push, or live OpenRouter embedding was performed.
- Fixed Preview's `ReferenceError`: `gateway/src/admin.ts` called `randomUUID()` without importing it, so the request returned HTTP 500 before creating a job.
- Made `/admin/settings` clearer: API key and image price cap belong under **AI providers**; the embedding model is selected under **Runtime settings**. Admin settings now show safe readiness flags for the selected model/provider, without returning credentials. The tenant portal clarifies that Preview reads GIS metadata and OpenRouter is called only after Start.
- Read-only local `demo3` state: GIS is connected and approves `list_catalog_product_images`; an OpenRouter credential exists, but the selected model is absent from that connection's discovered catalog/price records and is not approved; image reindex credits are 0; no preview job exists. No paid inference was triggered.
- Verification: Gateway TypeScript build and Backoffice typecheck passed; local Docker images for `api` and `backoffice` built; local API readiness, `/admin/settings`, and `/tenant` returned HTTP 200.
- Credential hygiene: a diagnostic command accidentally printed two local worker database URLs. Rotated both local worker role passwords, updated the ignored `.env` without printing the new values, set `.env` permissions to `0600`, and recreated both local workers. No production credentials were involved.
