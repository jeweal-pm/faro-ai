# ADR-0067: Enforce GIS user View permissions for FaroAI MCP reads

- **Status:** Accepted
- **Date:** 2026-11-22
- **Related:** [ADR-0062](0062-faroai-authenticated-tenant-context-for-gis-mcp.md), [ADR-0065](0065-safe-short-form-read-prompts.md), [Authorization specification](../spec/faroai-gis-user-mcp-authorization.md)

## Context

FaroAI currently authenticates a GIS organization/tenant for MCP calls, but the MCP request uses a synthetic `faroai-mcp` user. Tenant `allowed_tools` and FaroAI API scopes do not prove that the signed-in GIS employee has View access to the GIS module. The GIS frontend's `/app/users/rolesUser` permissions are stored per role and currently represented by the `getModulePermissions` module keys.

Short-form prompts route to four read domains: PO/Inventory, Product and price, Customer birthday, and Sales reports. The 300-prompt catalog currently verifies deterministic routing only; it does not verify the GIS user's role.

## Decision

1. The GIS backend is the only issuer of a short-lived, signed GIS actor assertion. It may mint one only after the incoming GIS bearer session has passed the existing `verifyToken` checks.
2. The assertion contains only the authenticated GIS subject, organization, FaroAI tenant binding, issue/expiry times, and request identifier. Do not include raw GIS bearer tokens, database names, user-supplied roles, or permission booleans.
3. Sign the actor assertion with a dedicated GIS-only secret shared between GIS backend and GIS MCP runtime. Do not reuse `GIS_FAROAI_MCP_CONTEXT_SECRET`, which is also available to FaroAI, as the actor-assertion issuer secret.
4. MCP verifies the assertion signature, issuer, audience, expiry, tenant UUID, and that its organization matches the organization already resolved from the signed tenant mapping. It loads the active user's current role from GIS records and checks GIS permission data itself before executing each protected read tool.
5. Use the existing GIS module permission keys: `Inventory` for PO reads, `Product` for product/price reads, `Customer` for customer birthday reads, and `Analytical_reports` for sales reports. Match the current `getModulePermissions` View semantics. A missing or ambiguous module mapping, actor, role, permission record, or database lookup is denied; it is never treated as allowed.
6. Tool-level tenant allow-lists and FaroAI scopes remain necessary but are independent gates. A prompt runs only when both the tenant/tool controls and the authenticated GIS user's module View permission allow it.
7. Do not send actor assertions to Jev or provider models, include them in prompts, or write them to logs. Unauthenticated standalone FaroAI requests without a GIS actor assertion cannot access protected GIS MCP reads.
8. Mutation permissions and confirmation are outside this read-only gate and remain governed by their existing GIS workflows. This ADR does not grant approval, write, or inventory-receipt authority.
9. Test every pattern in the 300-prompt catalog for deterministic route and for allow/deny authorization behavior using synthetic role fixtures. Keep real GIS data reads separate; do not claim they were exercised by parser tests.

## Consequences

- GIS frontend calls already carry the GIS session token to GIS backend proxies; those proxies must attach the signed actor assertion to their server-to-server FaroAI request.
- The FaroAI gateway and AI service pass the opaque assertion only to GIS MCP transport. They cannot mint or alter it.
- Deployments must provision the new signing secret to GIS backend/MCP only and restart those processes. Missing configuration fails closed for protected tools.
- A GIS role change is reflected on the next tool call because MCP reads the current role permission. Do not cache positive authorization across requests unless a later ADR defines revocation bounds.
- Short-form prompt parsing remains model-independent and unchanged; a missing permission produces a controlled access-denied response, never an empty result that looks like no data.

## Alternatives considered

- **Trust `user_id`, `role_id`, or `can_view` sent by the browser/FaroAI:** rejected; these are caller-controlled.
- **Send raw GIS bearer tokens to Jev/FaroAI providers:** rejected; it unnecessarily exposes reusable credentials.
- **Rely on tenant `allowed_tools` or scopes:** rejected; they are not individual GIS role permissions.
- **Use `getModulePermissions` aggregate only in the frontend:** rejected; UI visibility is not an authorization boundary and can be bypassed.
- **Reuse the FaroAI tenant-context HMAC secret:** rejected; FaroAI possesses that secret and could forge user identity assertions.

## Review triggers

Revisit if GIS replaces its module permission keys/aggregation, changes session identity storage, or introduces a first-class delegated-user authorization API.
