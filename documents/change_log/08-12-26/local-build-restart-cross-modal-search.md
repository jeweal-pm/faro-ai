# Local build and restart: typed product image search

- Date: 2026-12-08 (Asia/Bangkok)
- Request: rebuild and restart the local changes that let typed product searches use reindexed Qdrant image vectors.
- Target: `api` and `ai-service` in the local FaroAI Compose project (`docker-compose.yml` + `docker-compose.local.yml`). The API reads the ignored, host-mounted `gateway/dist`; AI source is bind-mounted. The reindex worker, Backoffice, Postgres, Redis and Qdrant are not targets.
- Before the operation: Docker reported 39 GB host disk free and 63.34 GB build cache; no cache cleanup was requested or performed. API readiness returned HTTP 200 and AI readiness returned HTTP 200. Recent API and AI logs had no error/exception lines.
- Operation: `npm run build` in `gateway/` completed successfully. Restarted only `api` and `ai-service`; all volumes and other containers were preserved. The new `/internal/v1/product-image-search/embed-text` route is present in the compiled `gateway/dist/index.js`.
- Outcome: both containers are running and Docker reports them healthy. Gateway `/health/ready` returned success and AI `/health/ready` returned HTTP 200. Post-restart logs showed no service errors; AI emitted one non-blocking ONNX Runtime telemetry warning and continued with an in-memory identifier.
- Not performed: no tests, live OpenRouter/GIS search, cache cleanup, production push or deployment.
