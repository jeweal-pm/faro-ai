# Contextual prompt suggestions

- **Status:** Contextual “Did you mean?” choices are limited to genuinely unknown or ambiguous prompts; clear module aliases execute directly
- **Date:** 2026-11-30
- **Related ADR:** [ADR-0068](../adr/0068-contextual-prompt-suggestions.md)
- **Proposed extensions:** [Module capability descriptors and prompt-to-module mapping](module-capability-descriptors-and-intent-mapping.md), [ADR-0069](../adr/0069-post-answer-follow-up-prompts.md)

## Proposed extension: module taglines and semantic mapping

Prompt suggestions answer “what could I ask next?” A module tagline answers “what does this business area do?” A separate module-matching step should use that tagline together with aliases, supported intents, filters, and examples to identify what a new prompt means. The tagline should be one field in a structured Module Capability Descriptor, not the sole routing rule.

The proposal is documented separately and is not implemented by this specification. It preserves the current suggestion behavior and authorization checks while adding a candidate-matching layer before intent/filter validation. See the linked proposal for matching, ambiguity, security, and acceptance criteria.

## User behavior

- If FaroAI cannot match a compact prompt to a supported read query, or two module/entity interpretations remain plausible, show an English “I couldn't match that prompt. Did you mean?” message and up to four clickable options.
- Recognized short module aliases execute their module directly. For example, `outstanding` routes to PO Outstanding and shows its table, and `birthdays` routes to the upcoming customer birthday list. Suggestions must not replace these results.
- If a clear module query succeeds but returns no records, show its ordinary empty-result state. A verified empty product search may additionally offer a few relevant catalog refinements (for example, `gold` → `Find gold rings`) after the direct catalog search has completed. Dual-use names such as `ruby` may also offer a small number of tenant-enabled customer/supplier interpretations after the product search returns zero. Never show these choices on a GIS, credential, permission, approval, or verification error.
- Do not show suggestions in place of transport, credentials, tool-approval, tenant-view-permission, or unverified-catalog errors.
- Clicking an option submits that prompt through the normal flow. It is not an automatic retry and does not carry approval from the previous prompt.
- After a successful answer with verified results, FaroAI may show up to three separate related follow-up prompt cards grounded in that module, intent, result shape, and supported read capabilities. These are not the same as “Did you mean?” choices or empty-result alternatives.
- Do not show post-answer cards after an error, generic response, or successful zero-result response. For zero results, use the empty-result alternatives above.
- Clicking a follow-up card starts a fresh request and reruns tenant, consent, tool approval, credential scope, GIS actor permission, capability, and result-validation checks. No prior authorization is carried forward.
- Initially, post-answer cards may suggest read-only follow-ups only. Do not suggest create, edit, approve, cancel, or receive actions.

## Matcher rules

- Normalize case and repeated whitespace; compare words and phrase similarity.
- Correct obvious compact typos, including adjacent transposition such as `op` → PO suggestions.
- Run the direct, high-confidence product query before generating product refinements. Suggestions must not prevent a product search; only a successfully verified zero-result response may trigger them.
- Try an unanchored compact phrase of up to five words against the tenant's product catalog before showing “Did you mean?”. This lets current catalog terms and generated visual tags work without adding every tag phrase to a static vocabulary. Explicit module anchors, conversational questions, and mutation requests remain on their own routes.
- For a product zero-result response, prioritize catalog refinements. For a dual-use bare gemstone/name such as `ruby`, reserve up to two options for plausible tenant-enabled entity routes (PO supplier or customer birthday). Obvious typo correction such as `rimg` → `Find rings` should stay within product search.
- Return at most four choices. Avoid forcing longer unrelated requests into a known module.
- Resolve deterministic, high-confidence aliases before invoking the suggestion matcher. `outstanding`, `out stand`, `birthdays`, and `upcoming birthdays` have direct read routes and should not produce suggestions instead of results.
- Suggest only read intents implemented in FaroAI: product search, PO list/status/outstanding, customer birthdays, and sales reports.
- Use a global capability catalog for matching, independent of tenant MCP tool selection. A suggestion is discovery guidance, not an assertion that the current tenant is authorized. On click, run the normal flow and let its tenant scope, actor View permission, credentials, and approved-tool checks decide; return the existing specific error if unavailable.
- Recognize clear module anchors such as `outstanding`, `birthday`, `sales`, and `exchange` as module intents. On the shopping discovery screen, an unanchored name such as `blueberry` may refer to more than a product; consider only a small set of semantically plausible, authorized read modules (for example, product catalog and supplier when company context supports it). Show no-match suggestions only after those lookups succeed with zero matches. Preserve MCP/permission/verification errors as errors.
- Do not suggest writes, approvals, inventory receipts, or unimplemented tools.

## Response contract

The discovery response may include:

```json
{
  "answer": "I couldn't match that prompt to an available search. Did you mean one of these?",
  "prompt_suggestions": ["PO outstanding", "Pending PO", "Approved PO"]
}
```

`prompt_suggestions` is optional for backward compatibility. The UI sanitizes it, caps it at four printable strings, and displays each as a button. Existing `suggestions` for general product inspiration remain a separate field.

## Module behavior

| Flow | Empty-result behavior | Click destination |
|---|---|---|
| Product discovery | After a successful empty catalog result, offer relevant catalog refinements; for a dual-use bare name, include a small number of plausible tenant-enabled entity interpretations. If none qualify, use the plain no-match state. | Existing discovery search; each alternate entity prompt starts a fresh authorized request |
| PO list | No Did-you-mean on a successful empty PO result | Existing procurement assistant |
| PO outstanding | Always call the dedicated read-only route for a recognized alias and show returned rows as a table; an empty valid result is just empty | Dedicated discovery/MCP route; tenant and actor permissions are checked on submission |
| Customer birthday | Bare `birthday`/`birthdays` returns records from today through the next 366 days, ordered by next occurrence, and displays the next birthday date. Exact month/date/name queries stay exact. Empty valid searches do not suggest unrelated filters. | Existing tenant-scoped birthday assistant |
| Sales report | Other report families are not offered as Did-you-mean after a valid empty report | Existing GIS sales-report route |

## Post-answer follow-up cards

Post-answer cards are a separate proposed feature, not part of the accepted pre-search/empty-result behavior in ADR-0068. They are eligible only after a successful answer containing verified records or a supported summary. Use a reviewed catalog keyed by source module and intent; filter entries against result metadata and tenant-enabled capabilities; fill only declared, user-visible, non-sensitive slots; remove duplicates; and show up to three by deterministic priority. If none qualify, show none.

The first release should use templates and deterministic rules without an extra model call. A future model may re-order only a prevalidated candidate list and must never create new prompt text or receive raw records/PII. Cards should stay in the same module and one logical step from the current task, use the user's language when a reviewed template is available, and distinguish an answer based on displayed rows from a fresh GIS query. Never claim a page count is a total across all matching records. Every click is a fresh request and follows the normal authorization path. See [ADR-0069](../adr/0069-post-answer-follow-up-prompts.md) for the proposed decision.

## Security and privacy

- The matcher uses the prompt text and configuration already available to the request; it does not read customer or product records.
- Suggestions do not disclose record counts, supplier identities, customer details, credentials, or hidden tool names.
- Customer suggestions submit a fresh tenant-scoped request; customer details remain on the existing PII-safe path and are not sent to Jev/model providers.
- Permission checks and GIS MCP tool approval remain authoritative on every click.
- `PO outstanding` is routed through the dedicated read-only GIS tool and shown as structured table rows. It is not submitted to procurement mutation handling.
