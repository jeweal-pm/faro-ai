# Local GIS FARO short PO test and fix

Date: 24-11-26 (Asia/Bangkok)

- Added `scripts/test-gis-faro-local.mjs` to run a read-only local GIS login and FARO prompt smoke test with system Chrome and no added browser dependencies. Credentials are entered at runtime; password is hidden, and the temporary browser profile is removed after the run.
- Tested supplier-name PO prompts in store `demo3`. `ham po` initially failed to resolve the unique `Hamilton Jewelry MFG` supplier because the FARO resolver only accepted full words. Updated the resolver to support unique prefixes of at least three characters, while returning ambiguity instead of guessing when multiple GIS supplier rows match.
- Verified live results: `ham po` 13 POs; `ham pending po` 0; `ham approved po` 4; `born po` no supplier matched in this tenant; `po out stand` 5; bare `po` 21 total with 20 displayed.
- No GIS records were written or changed. Rebuilt and restarted only `ai-service`. Removed the unused outdated `faroai-ai-service:latest` image; did not prune volumes or unrelated resources.
- Verification: Python compile passed; 15 short-prompt unit tests passed, including the 300-pattern catalog; script syntax and scoped whitespace checks passed; container healthy.
- Manual test report: `user-check/2026-11-24-gis-faro-local-short-po-test.md`.
