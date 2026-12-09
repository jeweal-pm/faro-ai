# GIS frontend debug prompt picker

Date: 2026-11-28 (Asia/Bangkok)

- Added the same query-gated prompt tester to the GIS FaroAI test screen, using a local static copy of the 801 prompts (301 legacy + 500 short prompt patterns).
- The floating panel is searchable and paged; selecting a prompt fills/focuses the existing input and never submits automatically.
- GIS frontend files (uncommitted): `src/pos/catalog/faroTest/FaroTestPage.js`, `DebugPromptPicker.js`, `DebugPromptPicker.scss`, `data/debugPromptCatalog.json`, and `docs/changelog/28-11-26-faro-debug-prompt-picker.md` in `/home/joke/dev/jw-gis-frontend`.
- Verification: ESLint on the changed React files, 801-row/unique-ID catalog check, and `git diff --check` passed. Build and browser verification were not run. No backend changes were needed.
- Open `/app/faro-test?farotest=true&debug=true`; the bare `/` route remains on the existing public/POS routing.
