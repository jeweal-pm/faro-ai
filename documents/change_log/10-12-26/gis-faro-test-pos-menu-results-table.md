# GIS FARO POS menu results table — 10 December 2026

- Request: make the local GIS `/app/faro-test` page show read-only POS menu lookup records returned in the FaroAI `pos_menu_records` response field.
- Live observation: approved read-only MCP prompts returned HTTP 200 and the API payload exposed `pos_menu_records`, but the current page had no POS result table in its rendered state. That observation proves the field was returned; it does not establish the record count.
- Implemented UI contract: preserve and normalize the bounded `{ module, title, total, offset, limit, rows }` structure, allowlist scalar row fields, and render a read-only results table with the total and displayed range. Product, PO, sales, Exchange, and generic answer rendering remain in place.
- Follow-up: added the backend-verified scalar fields `supplier_name` and `zone_type` to the POS row allowlist so the table preserves them.
- Validation: GIS frontend production build completed successfully; ESLint for `FaroTestPage.js` passed. The repository build reported its existing unrelated warnings across other frontend modules.
- Scope: local GIS frontend only; no production deployment or GIS role-permission changes.
