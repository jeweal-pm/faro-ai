# FaroAI staging AI service start failure investigation

- Date: 2026-12-15 (Asia/Bangkok)
- Inspected failed staging workflow run `49509702397` for commit `9941521bc52ec7b7754914cb42a2d931495ad0d1` and SSM command `c7aa7ac8-8685-4efe-94f1-59cc208e22fa`.
- Compose validation, EC2 preflight, image publication, and release-source upload passed. SSM deployment failed at `START_SERVICES` with exit 1.
- Ran the workflow's diagnostic-only mode (`49514079165`); it skipped image build and deployment. It reported the AI service restarting/unhealthy (exit 1, 26 restarts), while API remained created and PostgreSQL/Redis were healthy. Secret-presence/length checks passed; host disk and memory were not exhausted.
- Python AST parsing passed for `ai-service/faroai/app.py` and `ai-service/faroai/mobile_prompt_resolution.py`. This checks syntax only, not runtime imports/startup.
- The diagnostic classifier did not identify the AI service's underlying Python exception. No raw SSM or container logs were exposed.
- A second deploy attempt (`49515741179`) reproduced the same `START_SERVICES` failure on the same immutable commit. A second diagnostic (`49516446520`) found the AI service still restarting (exit 1, 38 restarts), with the same unclassified log result.
- No new environment variable is indicated by current evidence: required preflight checks passed, and the existing runtime secret presence/length checks passed. The diagnostics do not verify every credential's correctness.
- Extended the diagnostic-only workflow to report only a Python exception class and an `app.py:line:function` frame. It does not print exception messages or raw logs. YAML parsing, `git diff --check`, and a synthetic sanitized-extraction check passed.
- The enhanced diagnostic identified `ImportError` at `mobile_prompt_resolution.py:16:<module>`. Source inspection found `is_compact_catalog_probe` imported from `.routing`, although the function is defined in `.prompt_matching`; this is the confirmed startup failure.
- Corrected the import to source `is_compact_catalog_probe` from `.prompt_matching`; other routing imports remain unchanged.
- Next: validate the changed module, deploy a new immutable commit, then verify staging readiness. No raw exception message or log was emitted.
- This iteration is authorized by the user and is in progress; the corrected code has not yet been deployed.
