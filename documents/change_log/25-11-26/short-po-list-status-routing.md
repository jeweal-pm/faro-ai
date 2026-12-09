# Short PO list and status routing

Date: 2026-11-25 (Asia/Bangkok)

## Change

- Added deterministic recognition for standalone `po list` prompts and short PO status prompts: `pending po`, `approved po`, and `completed po` (plus matching PO-first and purchase-order variants).
- Route recognized forms directly to the tenant's read-only GIS `search_purchase_orders` tool, request bounded line details, and apply GIS status codes: pending approval `2`, approved `3`, completed `1`. The unfiltered PO list omits `status`.
- This route runs before Jev and jewelry/product discovery. Missing or ambiguous GIS read-tool configuration returns the existing safe unavailable intent; it does not fall through to product search.

## GIS contract

The GIS MCP agent confirmed `search_purchase_orders` already supports these status values and Inventory View authorization. No GIS backend change or live GIS request was made.

## Verification and limits

- Reviewed the route and current GIS MCP schema/implementation.
- Automated tests were not run in this change.
