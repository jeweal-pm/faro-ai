# Sales report visualization

Date: 2026-11-25 (Asia/Bangkok)

## Changes made

- Hide the raw `children` field from sales-report result tables.
- Render a valid `main_images` URL as a compact thumbnail with safe URL handling.
- Add a lightweight bar chart from returned numeric fields when there are at least two comparable rows; keep the GIS result rows and values authoritative.
- Apply the presentation to both the FaroAI standalone discovery UI and the GIS-hosted FARO test UI so they stay consistent.

In the report table, the image column uses a compact thumbnail and the raw `children` field is omitted. Neither change alters the data sent by GIS.

No GIS records, permissions, API contracts, or report calculations were changed. `git diff --check` passed in both repositories. No build or browser verification was run.
