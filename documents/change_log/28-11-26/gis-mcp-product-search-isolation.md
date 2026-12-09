# GIS MCP product search isolation

Date: 2026-11-28 (Asia/Bangkok)

## Change

- Began the MCP-only controller/model separation requested for `jw-gis-backend`.
- Moved product-search orchestration into `src/mcp/controllers/productSearchController.js`.
- Moved GIS model access, master lookup, product candidate queries, stock lookup, and persisted-price conversion into `src/mcp/models/productSearchModel.js`.
- Kept `src/mcp/productSearch.js` as a compatibility entry point, so `src/mcp/router.js`, tool name, schema, authorization wrapper, and response contract remain untouched.
- Added `src/mcp/controllers/productSearch.js` as a stable controller entry point.

## Boundaries

- No GIS core controller, model, middleware, route, app bootstrap, or database schema was changed.
- The MCP model adapter still calls the existing GIS model factories and database connection so the first extraction does not duplicate schemas or change tenant selection.
- This is the first read-only slice only; the remaining MCP modules have not yet been moved.

## Verification

- Source was reviewed against the previous product-search implementation and the router import path.
- Automated tests and live GIS calls were not run in this step.
