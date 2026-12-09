# Approved PO prompt and results table

- Treat bare `approve po` as a read-only approved-PO list; clarify target-bearing approval prompts and keep status changes in GIS.
- Pass PO references through the read-only query route and render the bounded, allow-listed PO rows in Faro test.
- Verification: Python compile and `pnpm run typecheck` passed; production build compiled but Next.js security gate stopped it. No tests, push, or deploy.
- Related requirement: `documents/spec/short-form-read-prompts.md`.
