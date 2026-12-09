# PO read routing and truthful empty results

- **Date:** 25 November 2026
- **Scope:** FaroAI routing and PO result handling only

## Changes

- Route direct PO list/detail prompts and simple natural-language read requests to the GIS PO lookup path before general product search or Jev classification. This includes supplier and status wording such as “Show Ham's pending POs with item details.”
- Keep explicitly analytical or filtered prompts (counts, comparisons, price/quantity thresholds, and similar requests) out of the direct list shortcut so their existing analysis path can handle them.
- Treat explicitly negated writes such as “Do not approve or receive” as read-only instructions, not as a request to write.
- Preserve GIS supplier resolution: a supplier name is looked up in the tenant's GIS records and only the returned GIS ID is used for the PO search.
- For PO Outstanding, reject malformed or inconsistent result payloads as indeterminate instead of displaying a false empty result.
- Confirmed empty GIS responses produce a direct no-record answer without prompt suggestions. Tool failure, malformed output, truncated supplier results, or a positive count with no rows remains an explicit lookup failure; it is never presented as “no data.”

## Verification and limits

- Performed a source-level review of route precedence, supplier resolution, status mapping, empty-result handling, and the existing table-shaped PO payload.
- No automated test suite was run and no live GIS call was made in this change. Runtime counts/results must come from a successful tenant-scoped GIS MCP response.
- No PO, supplier, or inventory records were created or modified. No deployment or push was performed.
