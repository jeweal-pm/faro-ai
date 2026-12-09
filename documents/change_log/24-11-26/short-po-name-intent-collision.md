# Short PO supplier-name collision handling — 24-11-26

- `born po` and similar compact named PO prompts now use the PO module anchor even when the supplier name overlaps another intent keyword.
- FaroAI resolves supplier text through the tenant's approved GIS `search_suppliers` tool, then calls `search_purchase_orders` only with the resolved GIS supplier ID.
- Missing or ambiguous suppliers stop before PO search; there is no unfiltered fallback and no Jev intent guess for this explicit compact route.
- GIS View preflight now checks this prompt as Inventory rather than Customer.
- Added tests for `born po`, `Born pending PO`, route precedence, missing tool approval, and unique/ambiguous supplier identities.
- Live tenant lookup was not performed in this environment because no authenticated GIS MCP session was available.
