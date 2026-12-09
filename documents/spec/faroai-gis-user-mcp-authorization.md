# FaroAI GIS user authorization for MCP

- **Status:** Implementation specification
- **Date:** 2026-11-22
- **Related ADR:** [ADR-0067](../adr/0067-gis-user-view-permission-gating-for-faroai-mcp.md)

## Request path

1. The signed-in GIS frontend sends its existing `UserToken` to a GIS FaroAI proxy. It does not send user ID, role ID, organization database, or permission claims.
2. GIS `verifyToken` validates the JWT and active server-side session. The proxy derives the current GIS user, role and organization from the trusted request context.
3. GIS creates a short-lived signed actor assertion using a dedicated secret available only to GIS backend and GIS MCP. The assertion is passed as an opaque header to FaroAI.
4. FaroAI gateway and AI service carry the assertion without interpreting, logging, or adding it to model prompts.
5. On each protected `tools/call`, GIS MCP validates the assertion, matches its tenant and organization to the already authenticated tenant mapping, reloads the active GIS user/current role, and reads the current View grant for the module.
6. MCP invokes the GIS tool only after every required authorization gate passes.

## Standalone tenant-service path for product reads

The GIS user assertion path above remains the normal path for GIS users and for
every GIS module except the narrowly allowed product catalog reads below. A
standalone FaroAI tenant administrator is not necessarily signed in to GIS, so
the tenant's approved GIS MCP connection may use a service identity for these
two read-only tools:

- `search_products`
- `list_catalog_product_images`

FaroAI must resolve the enabled GIS connection from the authenticated tenant
session and confirm that the exact tool is in that connection's `allowed_tools`
before making the call. GIS authenticates the MCP request with its shared
process-level `MCP_API_KEY`, then validates FaroAI's fresh signed tenant
context, replay protection, and a unique active tenant-to-organization mapping.
GIS derives the organization and database from that server-side mapping; callers
cannot supply either value. GIS does not receive or check FaroAI's tool
allow-list, so the FaroAI pre-dispatch approval check is required. FaroAI signs
with `FAROAI_GIS_MCP_CONTEXT_SECRET`; GIS MCP verifies the same secret through
`GIS_FAROAI_MCP_CONTEXT_SECRET`. GIS separately uses its shared `MCP_API_KEY`
for MCP request authentication. There is no separate GIS API key per tenant in
this contract.

This is not a general actorless bypass. Product writes and other GIS module
tools still require the normal actor authorization. If an actor assertion is
included on either product read, GIS checks the actor's current Product View
permission; an invalid assertion fails closed instead of falling back to the
service path.

## Authorization matrix

| MCP capability | GIS module permission key | Protected operation |
|---|---|---|
| `search_purchase_orders`, `get_purchase_order`, PO line reads | `Inventory` | Read purchase orders/lines |
| `search_products`, `preview_product` used for catalog/price | `Product` | Read product catalog/prices |
| `search_customers` | `Customer` | Read customer birthday/profile fields |
| `get_sales_report` | `Analytical_reports` | Read analytics reports |

The View calculation must match the current GIS module aggregation used by `getModulePermissions`. Confirm exact database category/grant semantics in GIS backend before coding. Do not silently broaden to another module when a category is absent or ambiguous.

## Assertion requirements

- Signed by GIS only with a dedicated secret, distinct from the tenant-context HMAC key available to FaroAI.
- Audience is fixed to GIS MCP; issuer is the GIS backend.
- Short expiry (120 seconds by default; GIS enforces a 300-second maximum), issued-at validation, a UUIDv4 request identifier (`jti`), tenant ID, organization ID, and authenticated subject ID.
- No raw GIS token, database name, role claim, or permission boolean.
- Validate with constant-time signature comparison and strict claim/format checks. Reject missing, expired, mismatched, or malformed assertion.
- Do not log the assertion or its signature. Log only a reason code and correlation ID.

## Fail-closed behavior

| Condition | MCP action |
|---|---|
| No GIS actor assertion | Deny protected reads, except the two service-path product reads when signed tenant context and the active tenant mapping are valid |
| Bad signature, audience, expiry, tenant or organization | Deny protected read tool |
| User no longer exists or is inactive | Deny protected read tool |
| Current role missing | Deny protected read tool |
| Module permission key cannot be resolved uniquely | Deny protected read tool |
| `can_view` is missing or not `1` | Deny protected read tool |
| GIS permission database lookup fails | Return unavailable; do not invoke business read |
| Tenant tool allow-list denies tool | Deny, even if user has View |

## 300-pattern verification

The existing catalog contains 79 PO reads, 60 product-price reads, 60 birthday reads, 100 sales-report prompts, and one deliberately unsupported PO-outstanding prompt. Tests must assert each supported row routes to exactly one authorization key and that the MCP authorization helper allows/denies it for synthetic GIS role fixtures. The unsupported row must not call MCP. Parser test coverage does not prove a live GIS catalog contains matching records.

## Deployment requirements

- Add the dedicated actor signing secret to GIS backend/MCP deployment secret storage only; never add a value to source control or FaroAI secret configuration.
- Ensure GIS-to-FaroAI proxy and FaroAI-to-MCP network paths carry the opaque assertion over TLS.
- Restart/redeploy GIS backend after setting the secret; refresh/redeploy FaroAI gateway/AI service after adding header forwarding; restart MCP after its verifier is configured.
- Until every required service has the secret/forwarding path, protected reads fail closed.

The GIS-only secret is named `GIS_FAROAI_ACTOR_CONTEXT_SECRET`. Provision it in the GIS backend/MCP deployment secret store and restart those processes. Do not copy its value to FaroAI; FaroAI only relays the signed assertion.

## Verification evidence to record

- All 300 catalog entries route to the expected domain and authorization key.
- Positive and negative permission unit cases for each domain.
- Missing, malformed, expired, tenant-mismatched and organization-mismatched actor assertions are denied before the business tool executes.
- A View grant allows a read only when the tenant allow-list also permits the tool.
- No live GIS reads should be claimed unless executed against an authorized GIS session and recorded separately.
