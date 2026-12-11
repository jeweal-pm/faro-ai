# GIS Faro test zero-result states — 11 December 2026

- Request: make successful zero-result POS-menu and Exchange lookups visibly report that no matching records were found, while keeping failed requests in the error state.
- Changed `jw-gis-frontend/src/pos/catalog/faroTest/FaroTestPage.js` to show an explicit zero-result message for valid `pos_menu_records.total === 0` and Exchange results with total 0. Empty pages with a positive reported total now say that no records are displayed on the current page and show the total, avoiding a false “no matches” claim.
- Added status semantics and distinct empty-state styling so the successful lookup outcome is visible and announced to assistive technology.
- Added focused UI tests for POS-menu zero, Exchange zero, positive-total empty page, and upstream error behavior.
- Scope: local GIS frontend only. No backend changes, production activity, or deployment.
- Validation: focused zero-result UI tests passed (4/4); targeted ESLint passed; `pnpm run build` passed. The repository build emitted existing ESLint warnings in unrelated modules and the existing bundle-size notice.
