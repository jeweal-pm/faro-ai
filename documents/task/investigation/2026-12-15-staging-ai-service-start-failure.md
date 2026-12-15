# Staging AI service fails during service startup

- **Owner:** infra; **status:** pending root-cause detail; **date:** 2026-12-15.
- Failed deploy: GitHub Actions run `49509702397`, commit `9941521bc52ec7b7754914cb42a2d931495ad0d1`. Compose validation, preflight, image publication, and release upload passed. SSM failed at `START_SERVICES` with exit 1.
- Safe diagnostic run `49514079165` found `faroai-ai-service` restarting with exit code 1 and unhealthy status; API remained `created` because it depends on healthy AI service. PostgreSQL and Redis were healthy. Qdrant was running. Host disk and memory were available; runtime secret presence/length checks passed.
- AST parsing passed for the changed AI service files. This does not establish successful Python imports or application startup.
- The diagnostic returned no recognized AI log class, so the exact Python startup exception remains unknown. Raw SSM and container output were deliberately kept out of workflow logs.
- Current diagnostics do not indicate a new required environment variable: required preflight checks passed, and the inspected existing secret presence/length checks passed. The correctness of every existing credential was not validated.
- Added sanitized `AI_EXCEPTION_TYPE` and `AI_APP_FRAME` output to the existing diagnostic-only workflow. YAML parsing, `git diff --check`, and a synthetic extraction check passed; this enhanced diagnostic has not yet been run against staging.
- **Next evidence needed:** run the enhanced diagnostic-only workflow and classify the exception before creating a new image or deploying.
- See [investigation record](../../change_log/15-12-26/staging-ai-service-start-failure-investigation.md).
