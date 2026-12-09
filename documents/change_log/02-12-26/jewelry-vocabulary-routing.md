# Jewelry catalog vocabulary routing

- Centralized gem, jewelry form, material, and Thai shopping terms in `ai-service/faroai/jewelry_terms.py`.
- Reused the vocabulary in FaroAI routing so short searches such as `ruby`, `sapphire`, `platinum`, and `bangle` reach the verified GIS product search instead of generic prompt suggestions.
- GIS MCP read-only checks found one `ruby` catalog match in each of two mapped organizations; no GIS code changes were needed.
- Added route regression coverage for representative terms, including an incorrect Jev knowledge decision.
- Unfamiliar single catalog words now get one read-only GIS product lookup before suggestions; near-exact module shortcuts retain their existing routes. This supports tenant-specific model names without adding each name to code.
