# Cross-service database theft security review

Research date: 2026-11-13 (Asia/Bangkok). Review by: 2026-12-13.

Owner: infra; backend owns role/RLS/client changes; devops owns release automation. Status: pending implementation and staging security verification.

The detailed findings, priorities, topology, official sources and acceptance criteria are in [the updated implementation/deployment plan](../product/discovery/2026-11-12-document-po-import-implementation-plan.html#db-security).

## Evidence boundary

- Static review of all FaroAI Compose services: api, ai-service, worker, artifact-worker (artifacts profile), document-import-volume-init, document-import-worker (document-import profile), postgres, migrations, backoffice, redis and qdrant; includes local and hosted overlays and service Dockerfiles.
- Checked PostgreSQL initialization/migrations for grants and RLS, gateway DB pool configuration, and Qdrant search/ingestion call sites. Not a complete source security audit or verification of every query/filter.
- Existing controls include unpublished data ports, loopback app bindings, restricted OCR DB role and network, non-root app/parser execution, and resource/filesystem limits. Important production blockers remain in the plan.
- Repo-local skill references under document/ are absent in this checkout; used the actual documents/ tree, accepted ADRs 0002/0003/0005/0036/0056 and inspected implementation. Did not infer missing policies as already implemented.
- No live database inspection, firewall/network probes, IAM/KMS verification, image vulnerability scan, penetration test, service restart, deployment or key rotation. Syntax validation does not establish runtime isolation.

## Recheck triggers

Changed Compose/image digest, schema/grants/RLS, data topology, client TLS/secret interface, key scopes or relevant advisories invalidate matching evidence. Production rollout needs fresh image/support/advisory evidence and completed staging gates.

## Source snapshots

| File | SHA-256 |
|---|---|
| docker-compose.yml | 2e35e25719a5212c53542ebc39c56f508029b6c92d6b1c7e2c057907e5fb78b8 |
| docker-compose.local.yml | 88fec0cb8d7d037d745b45f288ba5ed423de37168428fc6b80721b9c729c9173 |
| docker-compose.hosted.yml | 2cd37ee9d1d9beb36657f8eb3242df9734312613e3e93f2af484b27acdc4fe18 |
| infra/postgres/init/000-app-role.sql | 90a0b552b2f4960d807aa2b7cfc402018cf023fff37519edd8ad17c1d45f05fc |
| infra/postgres/init/002-app-grants.sql | 731df1d5c7c94b6b87134279e70f4d8d9e5a14726d7948c83740356ac7aca612 |
| infra/postgres/migrations/021_business_document_intake.sql | 93215ef2a7bbdab382fa96c4d439836b31d54d54dbf5b63ea78d51f5965669be |
| gateway/src/index.ts | 7177ca8b5c318023feefd2a967e805a1518ab9e8676260f3338a9b9721131b58 |
| ai-service/faroai/app.py | f9ca161f2bf29b0287f3900837f1e59acd6619bd3b29d553262c1ac83af129b6 |
| ai-service/faroai/worker.py | fdb81822ee2ab85a7eb48ecff1342b966d9ae0d277554ca698dfc06cc68d8a74 |
| document-import-worker/document_import_worker.py | 99e3b7bbc061ce93bb3c3eef7409274635cd164f473a68043a6e327a837394cd |
