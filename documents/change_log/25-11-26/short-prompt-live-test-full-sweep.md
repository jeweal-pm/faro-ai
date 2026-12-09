# Full live sweep: old prompts + 500 POS-menu candidates

Date: 2026-11-25 (Asia/Bangkok)

- Ran the 792 non-duplicate prompts from the previous 301-pattern catalog and the 500 POS-menu candidates through the authenticated GIS FARO test page as tenant `demo3`.
- The previous pilot already covered 9 catalog patterns; those results remain in the pilot table. The additional pilot `po outstanding` is outside the 301-pattern catalog and is retained separately.
- The report now has a trailing `Status` column for every old and new pattern, the original pattern, concrete prompt sent, verified record count when the API exposes one, and an explanation when no count can be verified.
- Sweep outcomes (mutually exclusive, total 792): response-body error code 502 (252); response-body error code 429 (9); birthday endpoint `service_unavailable` (18); prompt-suggestion/no-GIS-lookup (229: 162 suggestions intent and 67 product intent with suggestions); routed to product search instead of the expected module (148); GIS/FaroAI operation error or unresolved supplier (86); chat intent without GIS lookup (30); live GIS answer without a count field (10); catalog lookup with counted products (9); and successful PO lookup confirming zero matching records (1). All 792 requests returned HTTP 200 at the transport layer; the JSON body contained the application/error codes above. HTTP 200 therefore does not mean the operation succeeded.
- These categories explicitly do not treat missing counts, errors, or suggestions as zero results. Only the successful GIS empty response is reported as zero.
- All tested prompts were read-only. No GIS records were created, changed, approved, received, or deleted.
- Detailed report: `user-check/2026-11-24-short-prompt-module-po-test-report.html` (the `user-check/` directory is ignored by Git).
