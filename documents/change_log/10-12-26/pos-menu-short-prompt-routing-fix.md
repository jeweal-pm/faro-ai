# POS menu prompt routing preemption fix — 10 December 2026

- Request: test the 500 POS menu prompt catalog through the local GIS Faro test page and fix prompts that are diverted before GIS routing.
- Reproduction: logged into the local GIS UI and submitted `custom orders`; FaroAI showed `Did you mean?` suggestions instead of checking the Custom menu route.
- Cause: the compact/unknown-prompt suggestion gate did not consider the deterministic POS menu prompt catalog. The running `faroai-ai-service` image was older than the workspace source and did not contain `pos_menu_prompts.py`. After the first local rebuild exposed that path, the route guard also raised `NameError` because `app.py` had not imported the parser.
- Change: import `match_pos_menu_prompt` and include deterministic POS menu prompt matches in the recognized-query guard so these prompts reach normal GIS tool and permission checks before generic suggestions. Rebuild only the local `ai-service` container before resuming the manual prompt run.
- Safety: this change only affects routing for prompts already matched by the read-only POS menu catalog; GIS MCP approval and signed-user View permission checks remain in force. No data writes or cross-tenant behavior are added.
- Verification: live regression and the full 500-prompt run are recorded in `user-check/2026-12-10-pos-menu-prompts-500-live-test.md` after completion.

## Follow-up found during live test

- Reproduction after the route fix: `custom orders` no longer showed prompt suggestions, but the page displayed a generic temporary-unavailable message while GIS permission preflight was failing.
- Cause: FaroAI ran `authorize_gis_module_view` before returning the already-known `pos_menu_tool_unavailable` result. No data tool could run because the tenant had not approved it, so this unnecessary preflight could mask the actionable approval message with an MCP 503.
- Change: skip GIS permission preflight only for `pos_menu_tool_unavailable`. The route still returns no data; once the tenant approves the read tool, the normal GIS View permission check runs before the data lookup.
- Verification: after rebuilding `ai-service`, submit `custom orders` again. It must report the missing tenant tool instead of an MCP permission-preflight 503; data retrieval still requires tenant tool approval and GIS authorization.

## Quickview permission alignment

- Live/source review found the GIS Quickview menu is guarded by `POS.View`, while FaroAI classified `stock` as Inventory View. That mismatch could deny valid Quickview searches or ask GIS about the wrong permission.
- Change: FaroAI now sends `Quickview` as the permission target, and its allowed module schema includes all POS menu permission targets. GIS MCP now resolves `Quickview` to the exact POS category View grant; `get_inventory_stock` no longer checks the unrelated Inventory View grant.
- Verification: static route check across all 504 prompt rows found 0 route mismatches; `gis_view_module_for_prompt("stock")` resolves to `Quickview`. GIS MCP owner verified the backend permission mapping with a focused 12/12 test.

## Exchange schema mismatch

- Live logs for `search_exchange_transactions` showed `mcp_tool_schema_mismatch`, which prevented FaroAI from sending valid Exchange list arguments.
- Cause: two top-level Zod `.refine()` wrappers made MCP SDK 1.32.1 publish an empty Exchange `inputSchema`.
- Fix: GIS MCP owner moved the pairwise page/offset validation into the controller, aligned query/search bounds with the tool contract, and retained the underlying Exchange input schema. The schema normalization probe exposed all seven fields and accepted representative caller arguments.
- The GIS repository changelog is `docs/changelog/2026-12-10-mcp-exchange-schema-advertising.md`. No deployment or push was performed.
