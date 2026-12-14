# All-module period prompt coverage

## Scope

Expand the shared date-period vocabulary and make both `{period} {module}` and `{module} {period}` work across every date-filtered FaroAI GIS route. Coverage includes all 11 Sales report types, Exchange, the date-capable POS menu modules (POS, Custom, Refund, Reserve, Receive, Repair, Wishlist, Customer transactions, Quotation, Gift Card, Appointment, and Zone), and both PO search tools.

## Planned behavior

- Add cadence aliases in English and Thai: daily/today, weekly, monthly, quarterly, and yearly/annual. Historical activity uses the current period through today; appointment, due, delivery, and expiry fields include the rest of the current calendar period.
- Preserve explicit periods such as today, yesterday, this/last month, this/last year, named months, and bounded date ranges in either word order.
- Make PO searches accept bounded optional date filters. They default to `transaction_date`; users can select `delivery_date` or `created_at` in the prompt.
- Keep product/catalog search and inventory stock snapshots on their current semantics because their GIS tools do not expose transaction-period filtering. Birthday lookup keeps its separate upcoming-birthday window.
- Keep names such as suppliers or people out of month filters when the prompt is ambiguous; clarify instead of silently treating a name as a date.
- Keep `yearly sales` as a current-year date filter, and keep `sales by year` as a separate grouping request.
- Align the GIS MCP period parser and Sales-scope selector with FaroAI's period vocabulary.

## Verification

- FaroAI targeted tests: 10 passed, covering period parsing, both word orders, all 13 date-filtered POS menu modules, all Sales report types, Exchange, and PO routing.
- GIS MCP targeted Jest tests: 4 suites / 412 tests passed, including English and Thai period aliases, date validation, and both PO search contracts.
- The full FaroAI unittest suite was also attempted. It reports unrelated failures in Base Skill metadata/integration and GIS authorization test setup; the period-focused tests pass.
- No live GIS records were queried and no production deployment was run.
