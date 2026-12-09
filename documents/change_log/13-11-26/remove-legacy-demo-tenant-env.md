# Remove legacy demo tenant environment variables

- Removed `FAROAI_DEMO_TENANT_ID` and `FAROAI_DEMO_API_KEY` from the environment example, Docker Compose, and the Backoffice development launcher. Also removed the unused `FAROAI_DEMO_ENABLED` toggle from those active configuration surfaces.
- Updated current Backoffice and tenant-auth specifications to describe session-derived tenant identity rather than a deployment-wide demo credential.
- The current source code did not consume these legacy demo variables. Historical ADRs and dated change logs remain unchanged as decision history.
- Removed the three legacy demo entries from the local `.env` without printing or changing any other values. No Secrets Manager entries were created.
