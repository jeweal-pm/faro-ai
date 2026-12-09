# Tenant sales scope backoffice rebuild

- Date: 2026-11-29 (Asia/Bangkok)
- Finding: the running `faroai-backoffice` container was built on 2026-11-12 and its deployed bundle did not include the `Read GIS sales reports` scope option already present in the tenant credentials source.
- Deployment attempt: a targeted backoffice image build exposed a pre-existing TypeScript rendering error in `backoffice/app/discovery-page.tsx` where an `unknown` value was used as a JSX condition.
- Resolution: convert that condition to an explicit boolean without changing the rendered sales totals; rebuild and recreate only the backoffice service.
- Scope: no API, database, tenant credential, or Docker cache cleanup changes.
