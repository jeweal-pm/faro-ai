# Hide Mongo product IDs in reindex history

- Removed the raw GIS product ID from the expanded product list in the tenant Product image reindex history.
- Kept product IDs in the API response and as internal row keys; the user-facing list still shows the product name and SKU.
- Verification: source review only; no tests or build run for this copy-only change.
