# GIS MCP core adapter boundary — 2026-11-28

Added a safe extraction seam in GIS backend for MCP PO and inventory-receipt writes. MCP-owned
controllers now call named adapter operations; the adapter invokes the existing GIS workflows and
preserves pending approval. This avoids copying the legacy PO controller or duplicating its
numbering, stock, audit and transaction logic.

The GIS repository now has `src/mcp/ISOLATION_PLAN.md`, which records ownership boundaries and the
phased plan for moving all MCP domains behind ports before considering a separate runtime.

The MCP folder is not yet independently runnable. Its model adapters, transport and shared context
still depend on GIS internals. A later move requires explicit ports and authenticated,
tenant-scoped GIS service operations. No tests or live GIS operations were run in this pass.
