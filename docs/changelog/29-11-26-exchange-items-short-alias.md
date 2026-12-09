# Exchange item list prompts

- Added deterministic, read-only aliases for `exchange items`, `exchange item`, `exchange line items`, `exchange item list`, `exchange transactions items`, and clear show/list/get variants.
- These route to `search_exchange_transactions` with bounded pagination and no inferred filters.
- Customer, cashier, location, SKU, status, and reason filters remain blocked because GIS MCP does not support them.
- Syntax and smoke checks passed for eight list aliases, route selection without Jev, and four unsupported filter prompts. No live GIS records were queried or changed.
