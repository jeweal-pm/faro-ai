# Focus the search button after consent

## Change

- When either the AI processing consent or tenant knowledge review consent is checked, move keyboard focus to the search button.
- This lets the user press Enter to submit immediately after accepting either consent.
- Unchecking a box does not move focus. Consent requirements and search behavior are unchanged.

## Verification

- Backoffice TypeScript typecheck: passed.
- Rebuilt the local Backoffice image and restarted its container; `http://127.0.0.1:3001/` returned HTTP 200. Backoffice, API, and AI service containers are healthy/running.
- Tests were not run.
