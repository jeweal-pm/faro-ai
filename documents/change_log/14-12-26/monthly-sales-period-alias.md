# Monthly Sales prompt alias

- 2026-12-14: Fixed `monthly sales`, `sales monthly`, and Thai `ยอดขายรายเดือน` to reach the GIS Sales report route. The shared period grammar now recognizes `monthly` / `รายเดือน` as current-month-to-date, consistent with the existing default Sales report window. “Sales by month” remains distinct because it can mean a monthly grouping rather than a date filter.
- Validation: FaroAI short-prompt suite passed **29/29**, including route selection and date bounds for both English word orders. GIS sales-scope Jest suite passed **51/51**, including both English word orders.
