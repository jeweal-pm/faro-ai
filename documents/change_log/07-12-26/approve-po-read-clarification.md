# `approve po` clarification and approved PO list

Date: 2026-12-07 (Asia/Bangkok)

## Change

- The exact prompt `approve po` (and equivalent approved-PO list phrases) is a read-only query for GIS purchase orders with status `3` (approved).
- Prompts with a target, such as `approve po PO-21`, stop before GIS lookup and ask whether the user wants to approve the PO in GIS or view its details. FaroAI does not change approval status.
- The clarification offers `view PO <reference>`; the read route now passes a PO number/reference as the search query instead of treating it as a supplier name or showing an unfiltered PO list.
- Results for status `3` say “approved purchase orders” / “PO ที่อนุมัติแล้ว”, including the empty result message.
- Faro test now passes through and renders PO results as a table with PO number, date, supplier, location, item summary, total, and status. The API response is allow-listed and bounded before it reaches the client.
- Updated the short-form prompt specification with the behavior and safety boundary.

## GIS MCP contract

`search_purchase_orders` accepts the numeric status filter; status `3` means approved and the call is read-only. Contract review: [`2026-12-07-0935-gis-approved-po-status-contract.md`](../../../chat_log/team_agent_qa/2026-12-07-0935-gis-approved-po-status-contract.md).

## Files

- `ai-service/faroai/short_prompts.py`
- `ai-service/faroai/routing.py`
- `ai-service/faroai/app.py`
- `backoffice/app/actions.ts`
- `backoffice/app/discovery-page.tsx`
- `backoffice/app/globals.css`
- `documents/spec/short-form-read-prompts.md`

No GIS backend files, credentials, or live records were changed. Python compile and `pnpm run typecheck` passed. Production build compiled but stopped at Next.js's security gate (see the build output); no tests, push, or deployment were run.
