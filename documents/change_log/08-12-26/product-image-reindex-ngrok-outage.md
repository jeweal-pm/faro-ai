# Product image reindex failure diagnosis — 8 December 2026

## Finding

The latest product image reindex preview failed before it could scan the GIS catalog. Three recent jobs ended with `image_task_failed`; each scanned zero products and created no image items. The worker logs identify `list_catalog_product_images` failing with `mcp_protocol_error`.

The tenant's saved GIS MCP endpoint uses an ngrok-free host. A direct reachability check returned HTTP 404 with `ERR_NGROK_3200`, which means that tunnel is offline. The saved `connected` state was last checked earlier and is stale. The worker therefore cannot reach GIS to retrieve the catalog page; it does not reach OpenRouter or consume image credits for these failed previews. The tenant has available reindex credits, so the balance is not the cause.

## Resolution

Restart ngrok and forward it to the running GIS backend endpoint that serves `/mcp`. In the tenant portal, retest/reconnect the GIS MCP connection using the active tunnel URL, confirm `list_catalog_product_images` is approved, then refresh the product image preview. Do not substitute the production GIS MCP URL unless the tenant is intentionally meant to read production data.

No FaroAI or GIS code change was needed for this incident. The GIS MCP engineer runtime fallback independently confirmed the endpoint outage; no GIS files or tests were changed/run.
