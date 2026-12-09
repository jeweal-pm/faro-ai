# Contextual prompt suggestions — 25-11-26

## Changes

- Added deterministic fuzzy matching for short unsupported prompts, with up to four English suggestions from supported read-only modules.
- Added optional `prompt_suggestions` to FaroAI chat responses and a sanitized clickable suggestion panel in Backoffice.
- Added related suggestions for confirmed empty product, PO, and sales-report results.
- Added suggestion buttons to the separate customer-birthday and procurement assistant flows; clicking submits a new request through the original tenant-scoped flow.
- Routed clicked `PO outstanding` prompts to its dedicated read-only chat/MCP path and renders the structured rows in a table instead of the procurement write assistant.
- Excluded the same prompt from empty-result alternatives and kept transport/permission/MCP failures separate from no-results responses.
- Fixed unmatched one-word module terms (`outstanding`, `birthday`, `sales`, `price`) so they resolve to capability suggestions rather than falling through to product search. The catalog is no longer filtered by tenant tool grants; every click still goes through server-side authorization and returns the normal unavailable/permission response when needed.
- Verified the matcher locally with one-word module terms, typo `op`, and unknown `xyz`: each now returns relevant prompt choices (or the implemented module menu), even with no MCP source passed to the matcher.
- Added ADR-0068 and the contextual prompt suggestions spec.

## Security behavior

- The matcher does not call Jev, invoke tools, infer IDs, or perform writes.
- GIS-backed suggestions are restricted by the configured tenant tool allow-list and FaroAI scope; every click still follows the existing authorization path.

## Verification status

- Matcher behavior was exercised locally with Python; no integration or browser run against MCP was performed in this change.
