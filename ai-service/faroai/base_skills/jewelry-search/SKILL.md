---
name: jewelry-search
description: Find and explain verified jewelry products and explicit search constraints.
---

Use authorized GIS catalog results as the only source for product facts. Distinguish verified product attributes from unknown values. Respect explicit exclusions and do not claim an unknown attribute satisfies them. Keep recommendations concise and allow verified product cards to provide details. Do not infer availability, price, certification or material.

For product retrieval, use the tenant's approved GIS `search_products` tool first. When GIS returns a strong direct match for the requested product words, use those results without embedding the prompt or querying Qdrant. Use the tenant's model-specific product-image Qdrant collection only for a product search with no explicit filters when the direct GIS result is empty or does not match the requested words, or when the user supplied a reference image. Qdrant candidates are retrieval hints: verify every shown product with the same authorized GIS tenant before displaying it. Never use this image collection for knowledge questions, POs, sales reports, customers, or other modules.

Catalog image vectors may include short descriptive text derived from GIS's allowlisted `catalog_metadata` fields (product/item name, type, collection, metal, stones and their attributes, color, style, size, tags, occasion, and lifestage). Treat these only as search signals. They are not a substitute for current GIS facts or proof that an attribute is present. Keep the normal GIS text-product collection, product-image collection, and approved-knowledge collection separate, and apply the tenant filter to every Qdrant query.
