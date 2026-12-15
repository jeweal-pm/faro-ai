# Prompt alias templates

- **Status:** Implemented in FaroAI Gateway and Admin
- **Owner:** FaroAI Gateway and Admin
- **Related:** [Contextual prompt suggestions](contextual-prompt-suggestions.md), [short-form read prompts](short-form-read-prompts.md), [Module Capability Descriptors](module-capability-descriptors-and-intent-mapping.md)

## Goal

Allow an Admin-defined prompt alias to match a bounded template such as `sales {period}` or `refund {number}` and pass the captured value to that alias's configured canonical prompt or read-only target.

## Placeholder contract

The first runtime allowlist is intentionally typed and small:

| Slot | Meaning | Example | Behavior |
|---|---|---|---|
| `{period}` | Supported natural-language time range | `sales {period}` → `sales last month` | Keep the captured phrase in the prompt so FaroAI's period parser can produce the target tool's supported date fields. |
| `{date}` | Exact date or named calendar date | `receipt {date}` → `receipt 2026-12-14` | Keep the captured date in the prompt; the selected module validates its date semantics and field. |
| `{number}` | User-facing record/PO reference | `po {number}` → `po PO-21` | Map only to a supported PO query or `filters.number`; never treat it as a database ID. |
| `{sku}` | Product SKU | `exchange sku {sku}` | Map only to a selected tool's declared SKU filter or search text. |
| `{customer}` | Explicitly labeled customer name | `repairs for {customer}` | Map to `query` or `filters.customer_name` only when declared by the selected tool. |
| `{supplier}` | Explicitly labeled supplier name | `outstanding from {supplier}` | Map to exact/fail-closed supplier search only where supported; never convert a name into `supplier_id`. |
| `{location}` | Explicitly labeled GIS location name | `sales at {location}` | Map to supported location-name filters; never convert a name into `location_id`. |
| `{status}` | Tool-supported status label | `approved po {status}` | Map only where the target schema declares a status and the value is valid for that tool. |
| `{query}` | Explicit free-text search value | `find product {query}` | Map only to a declared text-query field. This slot consumes the remaining phrase. |

The first release supports nine typed slots: `{period}`, `{date}`, `{number}`, `{sku}`, `{customer}`, `{supplier}`, `{location}`, `{status}`, and `{query}`. The Admin form lists only the slots allowed by the selected target function and explains each one. It rejects unsupported or ambiguous slot syntax when a mapping is saved.

Slots must use lowercase names, appear as whole tokens, and be supported by the selected target. Multiple nonadjacent slots are allowed when the literals between them make the boundaries unambiguous. Unknown slot names, unmatched braces, repeated slot names, ambiguous adjacency, and unsupported slot/target combinations are rejected when saving a mapping.

## Matching and dispatch

- Match templates at the beginning of the submitted prompt, using Unicode-normalized text and token boundaries.
- Prefer the match that consumes the most input; for equal length, prefer the template with more literal words and fewer slots.
- A period slot only matches a recognized period expression. Invalid or ambiguous time text must continue to the normal clarification path, never silently become an unfiltered query.
- Captured text is retained in the canonical prompt. A typed slot is also mapped to a declared argument only for the selected target. A captured value overrides a conflicting static parameter only for the same mapped field; unrelated static parameters stay intact.
- Preserve existing tenant isolation, GIS actor identity, GIS View permissions, location scope, MCP tool approvals, and read-only target allowlists.
- Read-only mapping remains the only available behavior. Template capture does not enable write operations or infer internal identifiers.

## Debug prompt catalog distinction

The debug prompt catalog currently contains these sample placeholder labels: `category`, `clarity`, `code`, `collection`, `color`, `customer`, `cut`, `date`, `description`, `grade`, `id`, `item`, `location`, `material`, `metal`, `name`, `number`, `occasion`, `period`, `product`, `prompt`, `purity`, `query`, `range`, `service`, `setting`, `shape`, `size`, `sku`, `staff`, `status`, `stone`, `style`, `supplier`, `tag`, `theme`, `type`, and `year`. These are prompt examples only; they are not all supported Prompt Mapping slots or GIS filters. In particular, `{name}` is ambiguous and `{id}` must not imply a GIS ObjectId.

Other labels such as `{metal}`, `{stone}`, `{color}`, `{size}`, `{category}`, `{staff}`, `{id}`, and `{name}` are not general-purpose alias slots in this release. Product attributes must be added as target-specific slots only after their GIS filter semantics and master-value validation are confirmed. A debug catalog label alone does not make a slot available.

## Acceptance criteria

1. Admin can save an alias template using only supported slots for its selected target and can see the slot description before saving.
2. A prompt that matches a template routes to that mapping and passes captured values only to fields supported by the target.
3. Period aliases preserve the captured period and use existing period normalization; unrecognized periods do not match as valid periods.
4. Static aliases continue to work as before. More specific templates win over shorter literal aliases when they match more of the prompt.
5. The endpoint does not accept tenant IDs, GIS database IDs, unapproved tools, or write targets through a captured value.

## Implementation notes

- Literal aliases retain their prior normalized behavior. Placeholder aliases store distinct normalized tokens, match only at the beginning of the prompt, and prefer the match consuming the most input; ties favor more literal words and fewer slots.
- Dynamic values are merged into the selected MCP target parameters only for explicitly declared fields. Period and date values remain in the canonical prompt so the existing period parser can apply each module's date-field rules.
- When a selected target has no safe dynamic slots, Admin displays that literal aliases are available and rejects typed placeholders for that target.
