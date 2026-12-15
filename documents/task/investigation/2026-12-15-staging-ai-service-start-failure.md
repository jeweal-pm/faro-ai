# Staging AI service fails during service startup

- **Owner:** infra; **status:** pending root-cause detail; **date:** 2026-12-15.
- Failed deploy: GitHub Actions run `49509702397`, commit `9941521bc52ec7b7754914cb42a2d931495ad0d1`. Compose validation, preflight, image publication, and release upload passed. SSM failed at `START_SERVICES` with exit 1.
- Safe diagnostic run `49514079165` found `faroai-ai-service` restarting with exit code 1 and unhealthy status; API remained `created` because it depends on healthy AI service. PostgreSQL and Redis were healthy. Qdrant was running. Host disk and memory were available; runtime secret presence/length checks passed.
- AST parsing passed for the changed AI service files. This does not establish successful Python imports or application startup.
- The diagnostic returned no recognized AI log class, so the exact Python startup exception remains unknown. Raw SSM and container output were deliberately kept out of workflow logs.
- Current diagnostics do not indicate a new required environment variable: required preflight checks passed, and the inspected existing secret presence/length checks passed. The correctness of every existing credential was not validated.
- Added sanitized `AI_EXCEPTION_TYPE` and `AI_APP_FRAME` output to the existing diagnostic-only workflow. It reported `ImportError` at `mobile_prompt_resolution.py:16:<module>`.
- Source inspection confirms `is_compact_catalog_probe` is defined by `prompt_matching.py` but imported from `routing.py`. This bad import prevents the AI service from starting; it is the confirmed cause of the staging deployment failure. No new environment variable is required based on the evidence.
- Corrected the import in `mobile_prompt_resolution.py` to load `is_compact_catalog_probe` from `prompt_matching.py`.
- **Next:** validate and deploy a new image, then verify staging service readiness.
- See [investigation record](../../change_log/15-12-26/staging-ai-service-start-failure-investigation.md).
