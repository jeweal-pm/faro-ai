# Product search result display and latency

- Updated `jw-gis-frontend/src/pos/catalog/faroTest/FaroTestPage.js` so verified product cards render without the redundant `faro-test-ui__answer` paragraph; empty-result and error answers remain visible.
- Updated `ai-service/faroai/app.py` so successful product searches do not make a second model call solely to write prose describing the same product cards. Jev routing, GIS verification, hard filters, and optional preference ranking remain in place.
- Why searches can still take time: a configured Jev decision request routes each prompt; live searches then make an authenticated GIS MCP request (and may inspect the MCP filter schema); semantic ranking can add Qdrant embedding/search and, when soft preferences are selected, a model ranking request.
- Verification: `git diff --check` passed for the FaroAI backend change; the GIS frontend agent reports its diff check passed. No live latency benchmark or end-to-end search was run, so the expected reduction is one unnecessary generation round trip on successful product searches, not a measured SLA.
