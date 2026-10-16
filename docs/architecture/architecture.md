# Architecture (app, engine, views, projects, risk, deploy, server, io)

Moved verbatim from CLAUDE.md on 2026-10-16. Companion files: [agent.md](agent.md), [spider-engine.md](spider-engine.md), [suites.md](suites.md). Older overview: [../ARCHITECTURE.md](../ARCHITECTURE.md); workspace contract: [../WORKSPACE.md](../WORKSPACE.md).

- `src/engine/engine.js` — the scheduling engine, copied verbatim from the
  verified prototype. CPM (FS/SS/FF/SF + lags + working calendars), AIRL serial
  placement, memetic ordering search (fast kernel for classic RCPSP), removal-
  based drag, costs, audit, PSPLIB .sm parser, CSV/XER export, self-tests.
  Deterministic: one seeded RNG; same dataset+seed+budget ⇒ identical schedule.
  Treat as trusted math — change only with a failing test to justify it.
  `makeOrder` rules: LST, LFT, SLK, ES, MTS (most total successors, ties by
  LST), RND.
- `src/engine/arcl.js` — ARCL (Adaptive Resource Constraint Leveling): the AIRL
  core plus domain modules (time windows, urgency, skills, setup times),
  adaptive priority weights and operators, and problem-class detection that
  routes classic RCPSP to the fast memetic optimizer. Surgery and Job-shop
  datasets. `arclPlace` must equal `airl` on plain projects (`test:arcl`).
  `airl` splits a Split activity around a resource shortage only when the F69 interruption option is allow / restrict (`test:airl-split`); off = whole.
- `src/App.jsx` — one class component holding all state/logic (ported from the
  Claude Design prototype's DC class). `renderVals()` computes a flat values
  object `v`; views are dumb renderers of `v`. Dynamic styles are CSS strings
  parsed by `src/util/sx.js`. IMPORTANT: chained setStates must use the
  functional form (React 18 batching bug class — see HANDOFF.md).
- `src/views/DashboardTab.jsx` — PlanLab-style overview (tab `dash`, dumb
  renderer of `v.dash` built by `App.dashVals`): 6 KPI cards, health checks
  (run DCMA + Markdown report), critical path (click → Gantt), milestones or
  WBS phases, float distribution (`floatHistogram`), resources utilisation,
  scenarios, updates feed.
- Timeline (Gantt → Timeline mode) has two looks: `gt.style` 'airl'
  (default, unchanged) or 'planlab' (`TL_THEMES` in TimelineView.jsx: white
  bg, dark header, violet blocks, red critical, legend strip in GanttTab).
  Static wiring checks for both live at the end of `test:timeline`.
- Gantt Spider parity (docs/plans/spider-gantt-parity.prd.md, map in docs/references/spider-gantt-parity-map.md):
  every display option is one key of `st.gantt`, defined and clamped in `src/analysis/gantt/settings.js`
  (`normalizeSettings`); a Layout saves exactly those keys (`layouts.js`: per user + project, `owner`/`scope` on every
  record, project-scope written only by an admin). Pure logic in `src/analysis/gantt/` (timescale, layers, colors,
  filters, resource, svgExport, linkPath, progress); state in `state/ganttLayouts.js`, geometry in `state/ganttView.js`,
  panel in GanttTab.jsx. Defaults decided by the owner: Spider link arrows, physical % progress fill. Layers read the
  one CPM the Validation tab scores (never a second calculation). Suites: `test:gantt-parity`, `test:gantt-layers`,
  `test:e2e-gantt` (needs a served build, `UI_URL`).
- `src/views/*.jsx` — Header (dark chrome island: brand, dataset pills,
  ⚙ Search settings popover, Level/Optimize, Export menu, and the tab row;
  TabBar.jsx was merged into it), KpiStrip, ImportPanel, SimulateTab (tour + animated
  placement + live search), AgentTab, HowTab (7-stage algorithm walkthrough),
  GanttTab (P6-style activities w/ WBS + splitter, Spider-style resources),
  DragLabTab, DataTab (editable), ValidationTab (self-tests, benchmarks, DCMA,
  audit), Footer (sim controls).
- `src/views/Rail.jsx` — collapsible side rail. Every left/right rail
  (Simulate, Agent, How, Drag Lab, Data, and the Gantt agent sidebar) is
  wrapped in `<Rail id side label width>`; a chevron on its inner edge folds it
  to a 28 px strip with a vertical label, state in `airl.rail.<id>`. Parent
  grids use `auto` columns so the rail sets its own width.
- `src/projects/` — Projects tab (yraverageDCS project-tab pattern). `store.js`
  is a local-first REST-shaped API over localStorage (`airl.projects.v1*`):
  projects (kind my|demo; catalog = read-only clone sources) × versions
  (`Update N`, data date; Save version clones forward +7 d, never overwrites).
  `ProjectsTab.jsx` = home shelves, navigator (header "▤ Projects"), New
  project modal, tour prompt, typed-code delete, version picker. An open
  version is `this._custom.proj` (kind 'PRJ'). Tests: `npm run test:projects`,
  `node scripts/test-projects-ui.mjs` (dev server up).
- Client data policy: client schedules stay in their own folders. The
  Projects tab's "Project folders" shelf lists every file under the folders
  in `app/library.local.json` (`{ "folders": [...] }`, gitignored; default
  `AIRL_P6_DIR`), grouped P6 (.xer) / Excel / Spider (.json, .sprj) /
  PSPLIB (.sm + PSPLIB .xer) / Other, and opens them in place through the
  dev/preview server (`app/library.mjs`: `/api/library`,
  `/api/library/file`). Static builds have no /api, so the shelf hides.
  `app/public/data/` (gitignored, old manifest shelf) is no longer read;
  `vite build` still deletes `dist/data/`. Never commit client schedules or
  copy P6 fixtures into the repo.
- Monte Carlo (`src/analysis/risk/`): `cpmKernel.js` is the typed-array CPM each
  iteration solves on (equal to `solveCPM`; falls back for LOE, ALAP, fractional
  durations and levelled runs); `mcPool.js` spreads 250-iteration seeded blocks over
  Web Workers (result independent of the worker count).
- Deploy (`deploy/`, `docs/ops/DEPLOY.md`): `Dockerfile` (npm ci + build with the commit as build arg, then a run stage with only dist, the two API modules and `serve.mjs`, user node),
  `serve.mjs` (production server: dist with brotli / gzip / immutable `/assets`, `/healthz`, the same `modelsetup.mjs` and, only when `SCHEDMATE_LIBRARY_DIR` is set, `library.mjs`; keys in
  `SCHEDMATE_DATA_DIR` = the `/data` volume), `docker-compose.yml` (app + caddy with basic auth, one compose project per instance `main` / `preview`, `.tls` and `.library` add-ons),
  `deploy.sh` (clone / checkout / build / swap / health / rollback, run on the VPS), `bootstrap.sh`, `set-auth.sh`, `ssh-gate.sh`, and `.github/workflows/deploy.yml` (gate, then SSH).
  The footer commit stamp comes from `app/buildinfo.mjs` (`SCHEDMATE_COMMIT`, set by the Dockerfile from `COMMIT`).
- `server/` (repo root, optional API): `audit.mjs` append-only audit trail,
  `pdf.mjs` report PDF in headless Chromium (501 when none). Database (decision D1): PostgreSQL when `DATABASE_URL` is a
  `postgres://` URL (VPS), else SQLite (`node:sqlite`; local use, single-file build, CI). One async layer `db/index.mjs`
  (`openDb`, `all / get / run / exec / tx`, `?` placeholders; drivers `sqlite.mjs`, `postgres.mjs`); every server module uses it
  (inside `db.tx`, call `t.lockAccount(id)` first for a read-check-write: `BEGIN IMMEDIATE` on SQLite, `SELECT ... FOR UPDATE` on
  PostgreSQL). Migrations: one list `db/migrations/NNN-name.sql`, plus a `NNN-name.pg.sql` twin only where PostgreSQL SQL differs;
  quote `"user"`. `npm run test:server-pg` (needs `DATABASE_URL`, skips with exit 0 without it) runs the server suites on PostgreSQL;
  `test:server-db` tests the layer; `pg` lives in `app/package.json` and never enters the browser bundle. Ops: `docs/ops/restore.md`, `DEPLOY.md` section 8.
- `src/io/schedOptions.js` reads P6 scheduling options and picks the subject
  project (shared by `xer.js` and the analysis CPM); `src/io/importTemplates.js`
  builds the blank Excel import templates.
- Durations/lags are integer working days on the engine's day grid; day 0 =
  project start (KPI date picker, default 2024-07-15).
- Accepting a proposal rebuilds calendars/horizon like DataTab's Apply, then
  re-solves CPM and re-levels if a leveled plan existed; structural accepts
  also rebuild the priority order (LST).
- Scenarios (`airl.scenarios.v1:<project>|<version>|<name>`, last 10,
  stored without calendars) and the updates feed (`airl.updates.v1`) survive
  reloads.
- Warm starts: best-known order per project signature in localStorage +
  `public/best-order-227.json`; searches never regress below it.
