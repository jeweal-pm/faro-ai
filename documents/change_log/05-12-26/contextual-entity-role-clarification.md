# Contextual entity-role clarification

- Date checked before editing: 2026-12-05 (Asia/Bangkok).
- Scope: first implementation slice of the module-intent routing plan, limited to successful zero-result catalog searches for a short, unqualified name-like term.
- After a verified zero-result product lookup, offer only relevant existing read prompts for alternate roles (supplier-linked POs and customer birthday lookup) when both the tenant connection exposes the required GIS tools and the app credential has the corresponding read scope. Do not issue those secondary lookups automatically.
- Clicking a role prompt remains a fresh request and must pass the normal tenant, app-tool, credential, GIS actor View, and customer privacy checks.
- Preserve the shopping-page default: a bare product/gem term is searched in the verified product catalog first. Do not guess a person or company from the term alone.
- Verification: not run in this change; no live GIS/MCP request was made.
