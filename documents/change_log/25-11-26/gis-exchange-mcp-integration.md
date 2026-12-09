# GIS Exchange MCP integration — 25 November 2026

- Added read-only GIS MCP `search_exchange_transactions` for the `exchange transactions this month` prompt family.
- Connected it to the existing GIS Exchange report endpoint and enforced the signed-in GIS user's Exchange View permission (`pos_exchange.View`) as well as tenant tool approval.
- Contract accepts paired date bounds, literal order-number search, and bounded pagination. It returns transaction line rows and pagination totals; empty result is a valid empty list.
- Audited all Exchange examples in `example-prompt/pos-menu-prompts-500.md`: the legacy GIS endpoint can filter by date/order number only. Customer, cashier, location, SKU, status, reason, receipt-linked, tax, adjustment, and register-specific examples still need additional authoritative GIS read support; they must not be presented as implemented.
- Verification: backend syntax checks passed and the focused Exchange test suite passed (9 tests). No live writes, push, or deployment.
