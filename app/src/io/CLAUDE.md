# src/io — importers and exporters (area rules)

Purpose: P6 XER, Excel, Spider JSON / .sprj, PSPLIB .sm, CSV/XER export, blank import templates. Overview: docs/architecture/architecture.md.

Invariants
- Client files are never copied into the repo; real-file checks read `AIRL_P6_DIR` / `AIRL_SPIDER_DIR` and SKIP when missing. Client file names live only in gitignored `app/scripts/fixtures.local.json`.
- Importers face untrusted files: validate shapes, do not throw on a missing optional table, report what was parked or assumed (Spider table map: docs/prds/spider-import-map.md).
- XER: doubled quotes read as one quote; WBS groups follow P6 tree order with WBS names.
- Spider: `spider.js` keeps the full calendar data in `meta.spiderCal` and a reduced source on `project.spiderSource` (+ `spiderFp`, size-guarded); `migrateSpiderSource` upgrades older versions without marking them stale. The day-grid import carries StartDir / FinDir as SNET / FNLT constraints.
- `schedOptions.js` reads P6 scheduling options and picks the subject project (shared by `xer.js` and the analysis CPM).
- ASSUMED, unproven without real exports: DirTime read as unix seconds, the PBS shape.

Tests to run (from app/): `test:xer`, `test:xlsx`, `test:spider`, `test:sprj`, `test:spider-app`, `test:spider-import-tables`, `test:parity-robust` (fuzz of the importers), `test:projects`. UI: `node scripts/test-io-ui.mjs`.

Gotchas
- Spider JSON exports are large (1km road files are 8-9 MB under app/public/uploads/spider-demo); do not reformat them.
- A day-grid edit of a Spider project must go through `spiderEdit.js` / `spiderSyncEdit`, otherwise the Spider view turns stale.
