# Exchange items prompt alias

- Date: 2026-11-29 (Asia/Bangkok)
- Finding: GIS MCP supports Exchange list searches with optional date range or transaction-number search. The bare prompt `exchange items` was not recognized as an unfiltered list alias, so FaroAI returned a misleading unsupported-filter message without issuing an MCP call.
- Implemented: normalize `exchange items`, `exchange item`, `exchange line items`, `exchange item list`, `exchange transactions items`, and clear `show/list/get` variants to the existing read-only Exchange list tool with only bounded pagination arguments.
- Guardrail: actual unsupported field filters such as customer, cashier, location, SKU, status, and reason remain unsupported and do not trigger a broader query.
- Verification: Python syntax compilation and a smoke check for 8 list aliases, route selection, and 4 unsupported filters passed inside the running AI-service image. No GIS live lookup was made.
- Scope: FaroAI parser/coverage only; no GIS backend changes and no live GIS writes.
