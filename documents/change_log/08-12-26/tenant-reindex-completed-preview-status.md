# Tenant reindex status after a no-change preview

- Date: 2026-12-08 (Asia/Bangkok)
- Scope: local FaroAI Tenant portal copy and presentation only.
- Diagnosis: the latest tenant preview completed successfully with 63 products scanned, 62 images already current, 1 product without an image, and 0 new eligible images. The selected Titan model's OpenRouter image approval and verified price were valid, and the tenant had 938 available reindex credits. The UI treated any completed job as `Setup required` because it only recognized the `ready` state; this was misleading and made persisted settings appear lost.
- Change: display a no-new-images result for completed zero-eligible previews, with current/missing/invalid counts and a clear note that existing setup and credits remain saved. Preserve existing blocker messages for real configuration problems. Completed and failed jobs also now have their own status copy rather than falling through to `Setup required`.
- Build: the first Next build caught a BigInt literal incompatible with the project's TypeScript target; changed it to `BigInt(0)`. The subsequent `docker compose ... build backoffice` completed successfully.
- Restart: recreated only the local `backoffice` container with `--no-deps`; all data volumes and other containers were preserved.
- Outcome: `/tenant` returned HTTP 200, the new status copy is present in the built Next output, the container is running, and post-restart logs contained no errors.
- Not performed: no tests, live OpenRouter/GIS query, cache cleanup, production push or deployment.
