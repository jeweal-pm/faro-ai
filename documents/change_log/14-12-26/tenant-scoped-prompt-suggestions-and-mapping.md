# Tenant-scoped prompt suggestions and mapping

## Implemented

- Added a curated prompt suggestion catalog for currently supported product, PO, sales, POS, custom order, Exchange, refund, reservation, inventory receiving, repair, wishlist, customer, quotation, gift card, appointment, location zone, inventory, and knowledge searches.
- Added tenant-scoped dismissals. Dismissing a suggestion hides it only for that tenant.
- Added module-aware typeahead. It selects one clear module; ambiguous input such as a bare `order` does not mix prompts from several modules. Period words are ignored for module matching.
- Added FaroAI `/admin/suggestions` to list suggestions for a selected tenant and hide individual rows.
- Added FaroAI `/admin/prompt-mapping` to create, edit, and delete aliases that map to a supported canonical prompt, an allowlisted read-only GIS MCP tool, or an allowlisted read-only Base Skill.
- Mapped prompt aliases are resolved before the normal chat request. MCP mappings are restricted to the tool associated with that module and canonical prompt. GIS authorization, tenant tool approval, actor context, and tenant scoping continue through the existing route.
- Read-only MCP mappings can carry bounded JSON parameters. The jewelry search Base Skill can receive bounded catalog filters.
- Clicking a suggestion fills the discovery input and does not submit it. Each suggestion can be hidden from that tenant with the `x` action.
- Added `infra/postgres/migrations/032_tenant_prompt_suggestions_and_mappings.sql`. The existing Compose migrations service applies it on `docker compose up`.

## Verification

- Gateway TypeScript typecheck and build: passed.
- Backoffice TypeScript typecheck: passed.
- Backoffice Next.js build: passed on retry. Next.js printed a security-vulnerability upgrade reminder; see the build output before release.
- Python syntax compilation: passed.
- Test suites were not run.

## Next.js security upgrade

- Upgraded Backoffice Next.js from `16.4.1` to stable `16.5.1` and refreshed `backoffice/pnpm-lock.yaml`.
- Kept React and React DOM at `19.3.0`; added `experimental.agentUpgrade: 'security'` to the existing Next config policy.
- `pnpm install --frozen-lockfile`, `pnpm exec next --version`, Backoffice typecheck, and production build passed in the main checkout.
- No test suites were run.

## Prompt mapping parameter guidance

- Added target-specific function descriptions, JSON usage guidance, and example placeholders for active read-only MCP tools and Base Skills.
- Added clickable parameter examples with explanations. Clicking an example updates its fields in the JSON while preserving unrelated fields; the textarea stays editable.
- Made the guidance clarify unsupported filters, tenant-scoped location limits, fixed-query behavior, date-range requirements, and targets that accept no custom parameters.
- Served the target guide through the Prompt Mapping catalog endpoint; no data migration or target permission changes were required.
- Corrected the examples to match GIS MCP schemas, including stock receipt status, appointment status guidance, and each function's supported date fields.
- Verification: gateway typecheck/build and Backoffice typecheck/production build passed. No test suites were run.
- Rebuilt the local API and Backoffice images; `http://127.0.0.1:3000/health/ready` returned HTTP 200 and `http://127.0.0.1:3001/admin/prompt-mapping` returned HTTP 200. Both containers are running; no Docker cache or data volume was removed.

## Prompt alias template slots

- Confirmed current Prompt Mapping treats aliases as literal prefixes; the `{...}` labels in the debug prompt catalog are examples, not runtime placeholders.
- Added runtime curly-placeholder matching and capture for `{period}`, `{date}`, `{number}`, `{sku}`, `{customer}`, `{supplier}`, `{location}`, `{status}`, and `{query}`. Matching is target-aware; Admin shows the allowed slots and their descriptions for the selected function and rejects unknown or unsupported slots.
- Preserved captured values in the canonical prompt. Captures map to explicitly declared MCP fields only, and dynamically captured filters merge with unrelated custom parameters. Period/date text stays available to FaroAI's existing period parser.
- Kept GIS identity filters fail-closed: supplier and location names are never converted into ObjectIds. Generic `{name}` and `{id}` remain unsupported. Debug prompt catalog placeholders do not imply runtime support.
- Added the placeholder contract and implementation behavior to `documents/spec/prompt-alias-templates.md`; MCP schema review is recorded in `chat_log/team_agent_qa/14-12-26-14-28-01-gis-prompt-alias-template-slots.md`.
- Verification: Gateway typecheck/build, Backoffice typecheck/production build, and Python `py_compile` passed. Rebuilt local `api`, `backoffice`, `ai-service`, and the shared-image `worker`; API readiness and `/admin/prompt-mapping` returned HTTP 200, with the rebuilt services running. Existing database, Redis, Qdrant, and document volumes were retained. No test suites were run.
