# Mobile prompt resolution V1 follow-up

## Changes

- Bind the FaroAI `request_id` to the supplied UUID or a new server UUID. Validate the echoed ID before returning candidates so a custom correlation header cannot break the GIS proxy contract.
- Normalize customer, supplier, and location route query arguments from the reviewed route shape; add explicit name-based customer prompts while rejecting unfiltered customer-directory requests.
- Match knowledge answer field limits to the GIS proxy's 2,000-character validation limit.
- Keep ordinary GIS read lookups out of model-credit reservation; reserve a model request only for tenant knowledge answers.
- Reject product candidates without an enabled GIS `search_products` source, and reject supplier/location candidates that resolve to detail tools unsupported by the mobile result adapter.
- Add explicit read-only customer-name search with a fresh Customer View check and a name-only mobile result. Keep birthday results on the existing explicit birthday lookup path.
- Fix expiry serialization, support location names as mobile result titles, and return a grounded tenant-knowledge answer row only when retrieval has sources.

## Verification

- Python bytecode compile: passed for `app.py` and `mobile_prompt_resolution.py`.
- Gateway TypeScript typecheck: passed.
- Targeted FaroAI and GIS backend `git diff --check`: passed.
- GIS mobile proxy controller `node --check`: passed.
- GIS auth-context review confirmed `verifyToken` sets `USER_ID` and `SALES_PERSON_ID` from the same authenticated JWT field today; the proxy's equality guard is fail-closed for a future change. See [the timestamped GIS review](../../chat_log/team_agent_qa/2026-12-15T09-18-32+07-00-gis-mobile-prompt-actor-review.md).
- No tests, live GIS/iOS calls, build, deploy, or push were run.

## Release note

The local server contracts and GIS proxy are implemented. iOS wiring and live end-to-end verification remain before release; the accuracy score and latency targets have not been evaluated on a held-out prompt set.
