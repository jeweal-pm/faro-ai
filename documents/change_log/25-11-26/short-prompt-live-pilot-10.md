# Short prompt live-test pilot (10 prompts)

Date: 2026-11-25 (Asia/Bangkok)

Updated `user-check/2026-11-24-short-prompt-module-po-test-report.html` after authenticated, read-only tests in the GIS FARO test page for ten PO prompts. The pilot records verified GIS counts separately from routing failures and supplier resolution failures. It also preserves the existing 301-entry prompt catalog without labeling the remaining catalog rows as completed live tests.

Live evidence: the test script logged into GIS tenant `demo3`, submitted each prompt to `/api/v1/App/applicationkey/faroai-chat`, observed HTTP 200 responses, and recorded the response intent/count fields plus rendered table state. No GIS records were created, edited, approved, or received. Findings included 21 total POs for `po` (20 rendered due to the page limit), 13 for `ham po`, zero returned for `ham pending po`, 5 outstanding POs for each outstanding alias, and route/identity failures for the other four prompts.

No application source code was changed in this report-only pilot.

Follow-up display adjustment: added a trailing `Status` column to the 10-row live result table, showing found record counts or a clear route/supplier-resolution outcome when GIS was not queried.
