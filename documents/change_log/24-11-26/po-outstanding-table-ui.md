# PO Outstanding table in GIS FaroTest

Date: 2026-11-24 (Asia/Bangkok)

Updated the GIS `/app/faro-test` result view to render a bounded, accessible table when FaroAI returns the structured `outstanding_purchase_orders` summary. The table shows PO number, supplier, location, transaction and delivery dates, outstanding quantity and amount, line count, and approved status. It does not parse the assistant's answer prose.

The current GIS MCP summary does not contain product line details. This table reports PO-level totals only; per-line details require an API response that includes the result of `get_purchase_order`.

Changed in `jw-gis-frontend/src/pos/catalog/faroTest/FaroTestPage.js` and `FaroTestPage.scss`. The UI expects the additive response field `outstanding_purchase_orders: { total, rows }` from FaroAI; the active service must return this field before the table appears.
