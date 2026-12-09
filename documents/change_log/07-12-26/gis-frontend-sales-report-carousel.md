# GIS frontend Sales report carousel

Date: 2026-12-07 (Asia/Bangkok)

## Scope

Implement the `/app/faro-test` presentation for a bare `Sales` request returning multiple GIS sales reports. Keep the change limited to the GIS frontend repository and preserve its existing worktree edits.

## Planned changes

- Accept the API's `sales_reports` collection while retaining existing single `sales_report` behavior.
- Show one report card at a time with accessible report navigation and a position indicator.
- Show each report's success, empty, or unavailable state from the API response.
- Add row pagination using the agreed `state.sales_report_type`, `state.sales_report_page`, and `state.sales_report_prompt` request fields, merging only the returned report into the current report collection.
- Preserve horizontal table scrolling and add the Sales by Location title.

## Nested response envelope regression

- Merge recognized result fields from `body`, `body.data`, and `body.data.data`; fields in deeper envelopes override duplicate outer fields while outer sibling fields such as `sales_reports` remain available.
- Added a focused test covering outer `sales_reports`, middle `sources`, and inner `answer` / `products` / prompt suggestions.
- Confirmed the dev bundle served on port 5003 contains the updated normalizer and report carousel.

## Verification

- `pnpm run build` after the envelope-merge change completed successfully.
- The build reported existing repository-wide ESLint warnings in unrelated files; none referenced `FaroTestPage.js` or `FaroTestPage.test.js`.
- `git diff --check` passed for the normalizer and its focused test.
- Focused Jest test: `FaroTestPage.test.js` passed.
- Live bundle request to `http://localhost:5003/static/js/bundle.js` returned HTTP 200 and contained the nested-envelope merge and report-carousel strings.
- Browser interaction against the GIS API was not run in this task.
- Customer-facing check notes are recorded in `user-check/2026-12-07-sales-report-display.md`; a post-fix browser render still needs confirmation in the user's open session.
