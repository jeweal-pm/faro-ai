# ADR-0069: Bounded post-answer follow-up prompt cards

- **Status:** Proposed
- **Date:** 2026-11-30
- **Decision owners:** FaroAI product and engineering
- **Related:** [ADR-0068: Contextual prompt suggestions](0068-contextual-prompt-suggestions.md), [Module capability descriptors](../spec/module-capability-descriptors-and-intent-mapping.md), [Short-form read prompts](../spec/short-form-read-prompts.md)

## Context

Users benefit from a small set of relevant next questions after FaroAI returns a successful answer. Unconstrained model-generated follow-ups can drift into another module, imply unsupported capabilities, confuse a count of displayed rows with a total, or expose sensitive data. The existing ADR-0068 governs pre-search disambiguation and alternatives after an empty result; post-answer cards are a separate behavior.

## Proposed decision

1. Define a reviewed, version-controlled follow-up catalog keyed by source module descriptor and intent. Each entry declares localized text, target intent, execution mode, eligibility, permitted data slots, required capability, and priority.
2. Generate candidates only after a successful response with verified records or a supported summary. Filter them deterministically against the source intent, result metadata, target capability, and tenant-enabled tools; remove the current prompt and duplicates; display at most three.
3. Keep candidates within the same module and one logical step by default. Do not suggest a target that FaroAI cannot execute and render. If no candidates qualify, show no cards.
4. Use deterministic templates and ranking in the first release; do not call Jev or another model to generate or rank cards. A future model may only reorder prevalidated candidates and may not add/rewrite text or receive raw records/PII.
5. Fill slots only with non-sensitive values already visible to the user. Never put customer names, birthdays, contact details, secrets, or hidden tool names in a card. Use the user's language only when an approved localized template exists.
6. Mark whether the follow-up is answered from displayed rows or performs a fresh GIS read. Do not describe displayed-page counts as totals over all matching data.
7. A click starts a new request. Tenant, consent, tool approval, credential scope, GIS actor permission, supported filters, and response validation are checked again. The previous request does not authorize the new one.
8. The initial feature is read-only. Mutations, approvals, cancellation, or inventory receipt are out of scope.

## Consequences

- Cards are explainable and testable, with predictable latency and no extra model cost in the first release.
- The catalog requires maintenance when a module or read intent changes.
- Some answers will show fewer than three cards or none; this is preferable to unrelated or unsupported suggestions.
- This is a proposal and does not change the currently implemented pre-search and empty-result suggestions.

## Alternatives considered

- **Generate follow-ups freely from the answer with Jev:** rejected for the first release because prompts may drift, disclose data, or claim unavailable operations.
- **Always show the same generic cards:** rejected because they are not grounded in the current module or result.
- **Search GIS speculatively for each candidate:** rejected because it adds latency and unnecessary tool calls before the user requests the follow-up.
