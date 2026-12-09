# Tenant sales report permission option

- Updated the tenant API credential scope catalog to include `gis:sales_reports:read` (source change was already present before this targeted rebuild).
- Rebuilt and recreated only the `backoffice` Docker service after identifying its running image as stale.
- Fixed a TypeScript JSX condition that blocked the production backoffice build by converting its `unknown` expression to an explicit boolean; rendering behavior is unchanged.
- Verified the new image bundle contains `Read GIS sales reports` and `gis:sales_reports:read`, the container is running, and `/tenant` responds HTTP 200.
- No API/database changes and no Docker cache/image pruning.
