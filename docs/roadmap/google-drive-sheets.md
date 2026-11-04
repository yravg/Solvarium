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

## Order

0 then 1 then 2-4 (Drive MVP) then 5-6 (Sheets) then 7-8.
