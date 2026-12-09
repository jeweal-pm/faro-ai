# Contextual prompt suggestions: runtime and GIS UI

- Confirmed the running `faroai-ai-service-1` container was created before the prompt-matching source changes and did not contain `faroai.prompt_matching`.
- Confirmed the GIS `/app/faro-test` response handler did not retain or render the API's `prompt_suggestions` field.
- Rebuild only the FaroAI `ai-service` container from the current local source and verify its matcher in the running container.
- Update only the GIS FaroAI test page to show API-provided suggestions and let a user select one to run as the next prompt.
- Keep unrelated GIS/FaroAI workspace changes and data volumes untouched.

## Verification

- Rebuilt and recreated only `ai-service`; its readiness endpoint returns HTTP 200.
- Invoked the chat handler in the running container with `outstanding`; it returned `intent=prompt_suggestions` and `prompt_suggestions=["PO outstanding"]` without a model or MCP call.
- Ran the local GIS FARO page test at `localhost:5003` with the prompt `outstanding`; login succeeded, the chat API returned HTTP 200 with `intent=prompt_suggestions`, and the page displayed “Did you mean?”.
- The request returned a suggestion without querying GIS or spending model credits. The suggestion button itself was not clicked in this run.
