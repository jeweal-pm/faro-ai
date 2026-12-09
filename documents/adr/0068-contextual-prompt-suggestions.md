# ADR-0068: Contextual prompt suggestions for unsupported and empty searches

- **Status:** Accepted
- **Date:** 2026-11-25
- **Decision owners:** FaroAI product and engineering

## Context

Users may enter a short typo, an unsupported phrase, or a valid read query that returns no records. A generic failure message does not help them discover the existing capabilities. Suggestions must not disguise a permission, MCP, or verification failure as an empty result, and selecting a suggestion must not bypass the normal tenant or GIS authorization flow.

## Decision

1. FaroAI uses deterministic, local prompt matching to return up to four English suggestions. The matcher is a UX aid; it does not call Jev, choose or execute a GIS tool, resolve an identity, or grant a permission.
2. Suggestions come only from bounded read-only capabilities already implemented in FaroAI: product discovery, PO searches, customer birthdays, and the ten existing sales report families. The suggestion catalog is global capability metadata and is not filtered by tenant grants; grants are evaluated only when a user selects and submits a suggestion. This lets FaroAI explain the intended module even when a tenant has not enabled its MCP tool yet.
3. Empty results may show alternative prompts from the same module. The original prompt is excluded from the list. Actual tool, credential, view-permission, and catalog-verification errors remain errors and do not get rewritten as “no results.”
4. Unknown compact input can be matched using normalized words and a conservative edit-similarity score, including adjacent-key transposition. Single module keywords such as `outstanding`, `birthday`, `sales`, and `price` can surface the matching prompt family. If an opaque short typo has no close match, FaroAI offers a small menu of implemented read-only prompt families. Long natural-language prompts are not forced into an unrelated module.
5. Clicking a suggestion places it into the prompt and submits it through the same existing client route. The backend repeats tenant, permission, approved-tool, and data verification checks. No suggestion creates or modifies a GIS record.
6. Birthday and PO assistants have their own UI/API paths, so their empty-result screens render suggestions in those components and submit through their existing assistant actions. The `PO outstanding` suggestion uses the dedicated read-only discovery route and renders the structured GIS result as a table; it must not be sent to the procurement write workflow.

## Consequences

- Users receive actionable next prompts for common typos and empty searches without an extra model call.
- Suggestions are examples of supported query shapes, not a promise that a tenant contains matching records.
- A query that fails due to a disabled tool or denied user permission must retain its existing failure response. A suggestion may name an implemented capability that is not enabled for the current tenant; selecting it still returns the normal tool/permission error and never bypasses authorization.
- New prompt suggestions must be added only after their destination flow exists and its authorization requirements are understood.

## Alternatives considered

- **Use Jev to infer suggestions:** rejected because it adds latency/cost and could invent unsupported operations.
- **Return every catalog pattern:** rejected because a long list is difficult to use and can suggest modules the tenant has not enabled.
- **Automatically retry with a broadened query:** rejected because it can silently discard user filters and change business meaning.
