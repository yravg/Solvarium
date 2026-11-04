# Roadmap: Google Drive and Google Sheets (GDS)

PRD: [docs/requirements/google-drive-sheets.prd.md](../requirements/google-drive-sheets.prd.md). Handoff: [docs/handoff/google-drive-sheets.md](../handoff/google-drive-sheets.md).

## Gap list

No Google code in the app or server today. Reusable: the import pipeline (io/*), the xlsx round trip and its review (`io/fieldXlsx.js`, `io/xlsxPatch.js`), Save version, File > Connections (Home `t_conn`).

## Steps (each with observable acceptance)

0. Owner answers D1-D3 (PRD). Acceptance: answers recorded in the handoff. (Decided overnight by lead, owner to confirm; see handoff.)
1. Canvas: Connections card, Drive picker flow, Save to Drive, Sheets push / pull review (canvas-to-app, real app chrome). Acceptance: canvas published and linked in the mockups INDEX.
2. `src/io/google/auth.js`: load Google Identity Services on Connect only, `drive.file` scope, token in memory, Disconnect revokes. Test with a fake `google` global. Acceptance: `test:gds-auth` green; no Google script on page load (`test:nfr-gates`).
3. Open from Drive (GDS-002): Picker, download bytes, hand to the existing importer. Acceptance: a Drive .xer opens like a local one; UI test with a stubbed Picker.
4. Save to Drive (GDS-003, GDS-009). Acceptance: upload multipart call shape tested; overwrite confirm; Disconnect clears ids.
5. Sheets push (GDS-005): xlsx round-trip columns to `spreadsheets.create` + `values.update`. Acceptance: request body golden test.
6. Sheets pull (GDS-006/007): `values.get` to the change list, Apply through `api.commit`, undo works. Acceptance: round trip test (push, edit stub, pull, review, apply, undo).
7. Recent Drive files and Community Drive link (GDS-004, GDS-008). Acceptance: UI tests.
8. What's new entries, registry rows, CHANGELOG, suites in CI.

Scope added 2026-11-05 by canvas v2 (https://claude.ai/artifact/VwhpyrwrXga9RiMWy4tNw1, source `docs/design/gds-canvas/build.mjs`). Each NEW / PARTIAL marker on a board is one build item; each navy note is an acceptance test. Nothing that exists today is removed: F188 sections become tabs with the same controls and testids.

9. GD04 Linked Sheet (GDS-007, NEW): link stored on the project with `api.setExt('F188', { sheetId, pushedAt, pulledAt, rev })`, tab Linked Sheet with Open in Sheets, Last pushed / Last pulled, Unlink (keeps the Sheet), conflict banner when the schedule revision and the Sheet `modifiedTime` are both newer than the last pull. Acceptance: `test:gds` covers link save / unlink / conflict detection on a fake fetch; `test:gds-ui` shows the Empty, Linked and Conflict states.
10. GD02 F188 tabs and recent rows (NEW / PARTIAL GDS-003): tabs Drive | Sheets | Linked Sheet; recent files as rows with time and size; account e-mail in the header; Replace asks first ("Replace <name> in Drive? Drive keeps the old version."). Acceptance: every existing `f188-*` testid still present (`test:surface`); confirm step tested; 1024 px and keyboard pass.
11. GD03 review table (PARTIAL GDS-006): old / new values side by side like the Excel import review (`io/fieldXlsx.js`); Sheet id field accepts a full Sheets link; "no ID column" error. Acceptance: `test:gds` link parsing and header check; UI test ticks a row and the Apply count follows.
12. GD01 GOOGLE group on Home > Connections (PARTIAL GDS-001): account chip and Connect / Disconnect next to MORE; Not set up and Error states. Open owner decision: the account e-mail needs the extra `email` scope (D2 keeps `drive.file` only). Acceptance: ribbon surface test keeps every existing Connections item and order.
13. GD05 Drive cards in Recent schedules (PARTIAL GDS-004): Drive files as cards with a Drive badge and time instead of the strip; Disconnect removes only them. Acceptance: `test:gds-ui` Home cards; local cards unchanged.

## Order

0 then 1 then 2-4 (Drive MVP) then 5-6 (Sheets) then 7-8. Then 9 (P2 story, owner check on real Google first), 10, 11, 13, and 12 after the owner answers the `email` scope question.
