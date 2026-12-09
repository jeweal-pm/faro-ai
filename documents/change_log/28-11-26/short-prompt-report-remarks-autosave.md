# Short prompt report: editable remarks with autosave

Date: 2026-11-28 (Asia/Bangkok)

## Change

- Add an editable Remark column after Status in the prompt-result tables in `user-check/2026-11-24-short-prompt-module-po-test-report.html`.
- Remove the `Prompt ที่ส่งจริง` column from the 301-pattern and 500-pattern catalog tables, while retaining a hidden row key so previously saved remarks remain attached to their original rows.
- Persist remark values in browser local storage, restore them on reload, save after editing, and provide a 5-second autosave interval while there are unsaved edits.
- Add a Save remarks button and Ctrl+S shortcut; show saved/unsaved/error state to the user.
- Expand the report layout to full available viewport width so `.card` sections use the full screen width with consistent side padding.

## Storage boundary

The report is a static HTML file, so browser autosave is local to the current browser profile and origin. It does not write back to the HTML file or synchronize to another device.

## Follow-up correction

- Keep the tested prompt values visible under a `Prompt` column. The 301-pattern table now labels its prompt text as `Prompt` and its category as `Prompt type`; the 500-pattern table labels its prompt column as `Prompt`. Only the redundant `Prompt ที่ส่งจริง` column is omitted.
- Move the `Prompt` column to the first position in the 301-pattern and 500-pattern result tables; keep Remark autosave keys stable by continuing to use hidden prompt keys and the displayed row/module values.
- Remove the `Prompt type` column from the 301-pattern table and change Remark inputs to multiline textareas; local autosave and Ctrl+S continue using the same storage keys.
- Make each visible Prompt cell in the report copy its text on click (also keyboard accessible); show a brief Copied/Copy failed indicator and keep prompt text selection as a fallback.
