# Debug prompt catalog picker

Date: 2026-11-28 (Asia/Bangkok)

- Add a floating prompt picker shown only when the FaroAI discovery URL contains `?debug=true`.
- Load the 801 prompt catalog (301 legacy prompts plus 500 short prompt patterns) on demand; users can filter and page through entries.
- Clicking an entry fills the search box only. The user must press the existing submit control to run it.
- Updated files: `backoffice/app/discovery-page.tsx`, `backoffice/app/debug-prompt-catalog.ts`, and `backoffice/app/globals.css`.
