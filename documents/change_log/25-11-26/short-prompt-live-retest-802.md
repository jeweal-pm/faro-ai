# Short prompt live retest — 802 prompts

Date: 2026-11-25 (Asia/Bangkok)

## Scope

Retested all 301 existing catalog patterns, 500 POS-menu patterns, and the standalone `po outstanding` prompt (802 total) through the authenticated GIS FARO page at `http://localhost:5003/app/faro-test?farotest=true`, using the demo3 tenant. All prompts were read-only.

## Results

- `po`: GIS confirmed 21 PO records; 20 rows displayed.
- `po outstanding`: GIS returned a table with 5 visible rows; the response did not expose a total count.
- 107 prompts returned product cards. When the expected module was PO or another module, the report marks the product route as a misroute.
- 355 prompts produced a suggestion/knowledge path without a GIS record count.
- 243 responses had body error 502; 46 had body error 429; 19 returned a GIS/service error; 18 birthday prompts returned `service_unavailable`; 12 returned chat answers without a structured GIS lookup.
- All requests returned HTTP 200 at the outer transport layer; that did not mean the application operation succeeded.
- No prompt in this retest provided an explicit successful empty PO result, so the report does not label any PO query “no records”.

## Report update

Updated `user-check/2026-11-24-short-prompt-module-po-test-report.html`: Records and Status fields now show this retest for all 801 catalog rows, and the standalone `po outstanding` test is added as row 302. Added the live retest summary and marked the former 10-prompt pilot table as historical.

No source code, tenant records, permissions, or GIS data were changed. No prompt attempted create/update/approve/receive/delete actions. Full test output remains in temporary file `/tmp/faro-short-prompt-retest-2026-11-25.log` on this machine; it contains no credentials.
