# ADR-0075: Two-stage, cross-module mobile prompt resolution

- **Status:** Accepted; local backend implementation complete, integration validation pending
- **Date:** 2026-12-14
- **Decision owners:** FaroAI and GIS integration
- **Related:** [ADR-0045](0045-natural-language-intent-routing.md), [ADR-0065](0065-safe-short-form-read-prompts.md), [ADR-0067](0067-gis-user-view-permission-gating-for-faroai-mcp.md), [ADR-0068](0068-contextual-prompt-suggestions.md), [ADR-0074](0074-period-aware-module-prompts.md), [Mobile prompt resolution V1 spec](../spec/mobile-prompt-resolution-v1.md)

## Context

The iOS app accepts speech and text for FaroAI. Speech recognition can return a plausible but incorrect transcript, such as `boon po` for a user who said `Born PO`. Short prompts also put module and period words in different orders (`today sales` / `sales today`), and names such as `May`, `Born`, `Ruby`, or `Boon` can be business entities as well as ordinary words. One-off keyword additions will not scale across the GIS modules already discussed.

The existing GIS MCP exposes separate read tools, filters, result shapes, location boundaries, and GIS View permissions by module. Searching every plausible prompt against GIS before the user chooses would be slow, could return unrelated sensitive records, and would make a ranking score look more certain than the evidence supports. A tenant credential alone also does not represent the GIS user's current module View permissions.

## Decision

1. **Use two stages.** FaroAI first returns up to ten ranked, supported prompt candidates. The app executes only the candidate the user selects. Candidate generation does not fan out into ten record searches. The first-stage response therefore does not claim `has_result` and does not contain `result`.
2. **Preserve the requested `accuracy` field with a precise meaning.** In V1 it is a 0–1 ranking score based on available evidence, not a calibrated probability or Siri confidence. The score may use module/action cues, typed slot and period parsing, tenant-scoped entity-name evidence, and optional iOS speech alternatives. It must never be presented as a measured percentage likelihood.
3. **Do not pad the list.** Return no more than ten candidates that pass the evaluated minimum relevance threshold. Return fewer when fewer candidates qualify, and return an explicit no-confident-match state when none qualify.
4. **Use one reviewed capability registry for every supported module.** The registry describes aliases, intent, typed filters/slots, period fields, tools, permission mapping, read/write boundary, and result display shape. Deterministic parsers handle clear aliases and dates first. Fuzzy and phonetic matching expand likely transcript alternatives against reviewed capability metadata; an AI reranker, if used later, may reorder only these prevalidated candidates.
5. **Resolve names from evidence.** A proper noun is compared only with the entity types declared for a plausible module. Supplier and other tenant entity matches must come from a tenant-scoped, permission-checked directory/index or a bounded entity-only GIS read. This is distinct from fetching PO or other transaction results. If no entity evidence is available, FaroAI must preserve the transcript text and must not claim that a correction is verified. Customer directory/PII lookup requires explicit customer intent and its existing authorization path.
6. **Make a clear module anchor dominant.** For example, `Born PO` stays in Purchase Orders and treats `Born` as a possible supplier value; `Born birthday` is a customer-birthday request; `today sales` and `sales today` resolve to the Sales overview; explicit `POS transactions today` resolves to POS transactions. A clear module request must not fall through to product search. If two entity interpretations remain plausible, show both only when each is supported by evidence.
7. **Parse periods consistently across modules.** Accept recognized period-before-module and module-before-period forms, singular/plural module aliases, English and Thai forms, and the approved range grammar. Bind the parsed interval to the selected tool's declared date field. Do not attach a date to snapshots or catalog searches that have no date filter, and do not discard unsupported/conflicting filters.
8. **Execute one selected, read-only capability.** The second stage validates the candidate token, tool allow-list, app credential scope, current GIS user View permission, signed tenant/actor context, assigned locations, filter schema, and result size again. A candidate score or ID is never authorization. V1 cannot select a write tool or mutate GIS.
9. **Use the GIS login for user identity.** The iOS user already logs in to GIS. iOS calls an authenticated GIS backend proxy with its GIS session; the proxy verifies the user and organization, obtains the tenant FaroAI authorization server-side, and forwards a short-lived signed actor context. FaroAI/MCP continue deriving tenant and GIS organization from trusted server mappings. The app never sends tenant IDs, database names, MCP keys, FaroAI client secrets, or permission claims as authority.
10. **Return honest lookup states.** Selected execution returns `has_result`, a bounded normalized `result` array, and `lookup_status`. `no_data` means the GIS read completed successfully with zero rows; `unavailable`, `denied`, and `unsupported` are not empty results.
11. **Allow actor-bound pagination.** Candidate IDs remain valid for up to ten minutes so the same selected read can retrieve later pages. Every request stays bound to its tenant, GIS actor and tenant API credential, and repeats the current GIS View check. Replaying a read is safe; mutation tools are excluded.
12. **Keep consent boundaries.** Candidate creation requires explicit AI-processing consent through the existing GIS-to-FaroAI consent signal. Knowledge-review and model-training consent remain off; V1 does not learn from mobile prompts or results. Candidate execution requires the same still-valid, actor-bound candidate token created after consent.

## Consequences

- A user can correct likely speech-recognition mistakes by selecting a candidate without FaroAI silently rewriting the spoken request.
- All modules share a capability-based resolver rather than independent lists of guessed words.
- The entity-name source becomes an explicit dependency for reliable name correction. Without a current tenant-scoped entity index/read, the resolver must lower or omit a name-specific candidate.
- Search result latency and data exposure are limited to the selected module, although a bounded reference-name lookup may be needed to rank a name candidate.
- GIS user permission checks remain current at execution; V1 does not create a service-account bypass for non-product reads.
- `result` is normalized for mobile rendering, while retaining only fields the user is allowed to see. GIS remains the source of record and count.

## Alternatives considered

- **Execute all ten candidates and return ten result sets:** rejected because it multiplies MCP calls, delays the response, and may expose records for prompts the user did not choose.
- **Treat `accuracy` as a probability derived from one transcript:** rejected because a text-only transcript has no evidence of what was actually spoken and the ranker is not calibrated.
- **Add a hand-maintained synonym for every phrase/entity:** rejected because it does not scale across modules, periods, languages, and tenant-specific names.
- **Use tenant MCP credentials without GIS user context for every module:** rejected because GIS enforces per-user View permissions and location scope.
- **Allow the model to invent a prompt, module, tool, filter, or GIS ID:** rejected because it can create unsupported or unauthorized requests.

## Review triggers

Revisit if GIS adds/removes read tools or permissions, a module changes date fields or location scoping, a supported mobile authentication path changes, ASR alternatives become consistently available, or evaluation shows unsafe name corrections, material module misroutes, false empty results, or missed latency targets.
