# POS menu live-test runner reliability

## Change

- Fixed incremental output parsing when a `Prompt:` record starts at the beginning of a buffered stdout chunk. The old parser only recognized markers after a newline, so it could omit alternating prompt results from the HTML report.
- Added report-resume mode (`FARO_POS_PROMPT_RESUME=1`) to restore saved status/count/remark values and rerun rows still marked `Not run` or carrying an error/review status.
- Added a configurable delay between live prompts (`FARO_TEST_PROMPT_DELAY_MS`, default 1500 ms) so long runs do not hammer the GIS MCP tunnel.
- Added optional runtime-only GIS test credential inputs for the headless harness so batch resume runs can authenticate without multiple interactive prompts; values are not logged or written to disk.
- The headless GIS login now waits through the app's visible stale single-session timer and retries login once after the timer ends. It never accepts or takes over another session.
- Added test date, per-module totals, and explicit sample-value semantics to the HTML report so a successful zero-result lookup cannot be mistaken for an untested prompt.
- The report continues to store bounded counts and sanitized evidence only; no GIS credentials or returned record contents are written.

## Validation

- `node --check scripts/test-gis-pos-menu-catalog.mjs` passed.
- A focused Node check covering split stdout chunks and resuming a saved transport-error row passed.
- `node --check scripts/test-gis-faro-local.mjs` passed.
