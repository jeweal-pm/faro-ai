# ADR-0072: Separate provider price caps for product embeddings

- **Status:** Accepted for local implementation; provider price compatibility remains to be checked against refreshed live catalog data.
- **Date:** 2026-12-08
- **Decision owners:** FaroAI product and engineering
- **Related:** [ADR-0070 product image reindex and credits](0070-product-image-reindex-credit-accounting.md), [ADR-0071 cross-modal product-image search](0071-cross-modal-text-search-over-product-image-vectors.md), [ADR-0073 visual tags](0073-product-image-visual-tags.md), [product image search specification](../spec/product-image-search.md)

## Context

Jev's chat model selection uses provider input and output limits. Product image
indexing and typed text-to-image search also use OpenRouter embedding models,
whose text input price may be higher or lower than the chat price. Reusing the
chat input cap for embeddings can unexpectedly block a model that the
administrator selected for catalog indexing, while raising the shared cap
could also expand Jev's chat model eligibility.

Visual image tags are generated in a separate OpenRouter vision call. Its image
input and response output have different pricing behavior from the multimodal
embedding request, so those limits need their own caps too.

## Decision

1. Add `max_embedding_input_usd_per_million_tokens` to each provider connection.
   It is independent from `max_input_usd_per_million_tokens`,
   `max_output_usd_per_million_tokens`, and `max_image_usd_per_image`.
2. Add independent
   `max_product_image_tag_input_usd_per_million_tokens` and
   `max_product_image_tag_output_usd_per_million_tokens` caps for the image
   visual-tagging call. They do not change Jev/chat eligibility or the
   embedding text/image caps. Both default to zero until the platform admin
   explicitly sets them.
3. Use the embedding input cap only for product-image reindex requests that
   include catalog text and an image, and for typed product queries embedded in
   the same multimodal collection. It does not change the candidate models
   available to Jev or the cost limits for ordinary chat.
4. Product image reindex must satisfy the selected embedding model's current
   verified text-input price and per-image price caps. A typed text query checks
   the text-input cap. An uploaded image query checks the per-image cap because
   that request contains no catalog text.
5. Existing provider connections receive zero embedding and tag input/output
   caps during migration. This is fail-closed: an administrator must set the
   separate caps explicitly before FaroAI dispatches paid inference. New
   provider forms default these caps to zero.
6. Keep provider eligibility model-specific at request time. Require an enabled
   OpenRouter connection, saved encrypted key, selected model, available model
   catalog row and recently verified nonzero prices within the relevant caps.
   Unknown or stale prices remain ineligible.
7. Record the cap update in the existing provider audit event. Never log keys
   or prompts. Reindex credits remain one unit per image processing attempt;
   ordinary text-query embeddings use the existing model-request credit.

## Consequences

- An administrator may authorize a higher embedding input rate without
  increasing the maximum price of chat models available to Jev.
- If the cap is zero or below the current verified model price, indexing and
  typed product-image search remain unavailable, while direct GIS text product
  search and image-only query calls remain governed by their own paths.
- A provider catalog refresh is still required to use current rates; the UI
  displays the embedding input and image caps separately.

## Implementation and verification status

Local implementation adds the provider columns for independent embedding and
visual-tag caps, API validation and audit payload, separate eligibility checks,
and Backoffice fields. Migration 030 is applied locally and the gateway and
Backoffice build successfully. No deployment or live provider request is
included. Verification against current OpenRouter price catalog values remains
pending.
