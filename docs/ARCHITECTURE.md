# SchedMate architecture

SchedMate is one Vite + React 18 app in `app/`, written in plain JavaScript.
The app is local-first: everything runs in the browser, and two Vite dev-server
plugins add a small `/api` for local use only. An optional Node API in `server/`
(accounts, organisations, records, plans, audit trail, report PDF) backs the
signed-in mode; see "API server" below. This guide names the real files behind
each boundary, so you can find where a change belongs.

## The layers at a glance

| Layer | Folder | Owns | Must not |
|---|---|---|---|
| Engine | `app/src/engine/` | CPM, AIRL leveling, ARCL, the optimizer | import React, the DOM or any `io/` code |
| I/O | `app/src/io/` | reading and writing P6, Spider, Excel and PSPLIB files | touch React state or `localStorage` |
| Agent | `app/src/agent/` | the chat pipeline, model providers, chat sessions, lessons | apply an edit without the rule engine's check |
| Projects store | `app/src/projects/` | projects, versions (cut-offs), records, the Projects tab | parse schedule files itself (it calls `io/`) |
| Analysis | `app/src/analysis/` | quality, risk, forensics, time-cost, reports | render anything (views live in `views/analysis/`) |
| i18n | `app/src/i18n/` | English and Indonesian UI strings | hold logic |
| Views | `app/src/views/` | React components | compute a schedule |
| Shell | `app/src/App.jsx` | app state, the tab router, `renderVals()` | grow new domain logic (put it in a module) |
| API server | `server/` | accounts, organisation records, plan rules, audit trail, report PDF | import React or `views/` (it reuses the pure `analysis/reports/plan.js` rules) |

The engine, I/O, agent, analysis and i18n modules are plain JS with no React
dependency (except the `useLocale` hook in `i18n/index.js`), so the node test
scripts in `app/scripts/` import them directly.

## Engine (`app/src/engine/`)

- `engine.js` holds true CPM (FS/SS/FF/SF links, lags, working calendars,
  constraints, data date and actuals, LOE), AIRL serial placement, the memetic
  ordering search, critical-path drag, crash what-ifs, the cost model, the
  feasibility audit, PSPLIB `.sm` import and the CSV and `toXER` export.
- `arcl.js` is Adaptive Resource Constraint Leveling: AIRL plus time windows,
  urgency, skills and setup times. Classic RCPSP instances still go to the fast
  memetic kernel in `engine.js`.
- Invariant: the j30 optimum is 43 and the stored order
  (`app/public/best-order-227.json`) replays j12051_2 to 227 d. `npm run test:engine`
  checks both.

## I/O (`app/src/io/`)

- `readSchedule.js` is the one reader dispatch: it detects the format from the
  name and content and returns the engine project.
- `uploadGuard.js` refuses a file before parsing: over 50 MB, an extension no
  reader opens, or content that does not match the extension (a renamed
  `.exe`). `importCheck.js` adds the plain-language empty, malformed-XML and
  no-activities messages.
- `xer.js` reads and writes P6 XER (calendars, exceptions, constraints, status,
  actuals, LOE); `writeBackXER` keeps what the day grid cannot hold.
  `xerExport.js` and `xerCheck.js` support export and the round-trip check.
- `p6xml.js` and `mspxml.js` map P6 XML and MS Project XML onto XER tables.
  `p6xmlWrite.js` (`writeP6XML`) and `mspxml.js` (`writeMSPXML`) write them back
  from the same XER-shaped tables; `xerExport.js` runs the export of a stored
  version with a fidelity report.
- `schedOptions.js` reads the P6 scheduling options and picks the subject project
  of a file; the XER importer and the analysis CPM both use it.
  `importTemplates.js` builds the blank Excel import templates.
- `spider.js` reads and writes Spider Project JSON and tab text.
- `xlsxGantt.js` reads and writes the Excel vessel-Gantt and plain task sheets.
- Format notes: `README-xer.md`, `README-spider.md`, `README-xlsx.md` in the same
  folder.

## Agent (`app/src/agent/`)

- `agent.js` is the deterministic intent pipeline: a chat message becomes a
  reviewable edit proposal, and Accept applies it through the engine.
- `templates.js`, `steps.js`, `wording.js`, `mentions.js` and
  `projectSummary.js` support that pipeline.
- `models.js` holds the provider presets (Ollama, Claude, OpenRouter,
  DeepSeek, custom OpenAI-compatible and others) and the model store. A model
  only phrases the request; its tool call still goes through `agent.js`.
- `sessions.js` stores chat sessions; `brain.js` stores lessons.
- `dcma.js` computes schedule health by running the active metric set from
  `analysis/quality/`.

## Projects store (`app/src/projects/`)

- `store.js` is a local-first store in `localStorage`. A project holds versions
  (cut-offs); saving a version clones forward and never overwrites. It also
  holds per-version records (`saveRecord`, `loadRecords`, `deleteRecord`), the
  catalog (templates and demos, such as Riverside Depot) and the free-plan
  limits.
- `sourceXer.js` keeps the imported XER with its version as a compressed record
  (`source-xer`, not carried into later versions, size-guarded; over the cap only
  the P6 dates are kept), so Parity still has its file after a reload.
  `parentMatch.js` proposes the parent project of an import by activity-ID overlap.
- `auditLog.js` is the append-only audit log: `logAudit(kind, detail)` is the one
  call every screen makes; rows are kept locally and, signed in, sent to the
  server's audit trail (local rows migrate up once).
- `ProjectsTab.jsx` is the Projects home, the navigator and the Project folders
  shelf.

## Analysis (`app/src/analysis/`)

One folder per suite, each with its own demo data and a node test script:
`quality/` (metric sets, DCMA 14, scorecard, benchmark), `risk/` (Monte Carlo,
register, correlation), `forensics/` (TIA, windows, half-step, monthly),
`timecost/` (crash and acceleration), `parity/` (P6 parity), `reports/`
(report pack, narrative, portfolio). The screens are in
`app/src/views/analysis/`.

### Monte Carlo (`analysis/risk/`)

- `mc.js` is pure and seeded. A run is cut into blocks of 250 iterations
  (`BLOCK`); block b draws from its own stream (`sample.js` `blockSeed`, block 0 =
  the plain seed), so the draws of iteration i depend on (seed, i) only and the
  result is the same for any number of workers. Partials merge in block order
  (`Aggregator`), streaming the per-iteration arrays the UI never reads into
  counts so 100,000 iterations of a 5,000-activity schedule stay in memory.
- `cpmKernel.js` is the typed-array CPM used by every iteration: the engine's
  forward and backward pass line for line on tables built once (CSR links,
  per-calendar working-day tables), asserted equal to `solveCPM` in
  `test:montecarlo`. It declines (`{ ok: false, reason }`) for level-of-effort,
  ALAP, fractional durations, a loop and a missing calendar, and resource-levelled
  runs never use it; those solve with `solveCPM`. `hourKernel.js` is the
  forward-only hour-resolution pass behind `parity/timeCpm.js`.
- `mcPool.js` spreads the blocks over Web Workers (`mc.worker.js`, handler in
  `mcWorkerCore.js`), one per core up to 8, or runs them on the page in slices
  that yield to the UI where no worker can start (the single-file build on
  `file://`). A cancelled run keeps the first n iterations of the full run, never a
  gap.

### Risk register and the agent

`risk/register.js` holds the 16 rule generators (`proposeRisks`) and the register
rules (`validateRisk`, `acceptProposal`). `agent/analysisTools.js` builds on them
for "Identify risks": history from lessons and earlier decisions is added, a model
may suggest rows, and every row stays a proposal until accepted
(`acceptRiskRows` re-validates).

## API server (`server/`)

A plain Node HTTP server (`node server/index.mjs [db file]`). The database is
PostgreSQL when `DATABASE_URL` is a `postgres://` URL (decision D1, the VPS; `pg`
package), else SQLite through `node:sqlite` (local use, the single-file build,
CI). One small async layer, `server/db/index.mjs`, gives both the same calls
(`all` / `get` / `run` / `exec` / `tx`, SQL written once with `?` placeholders);
drivers in `db/sqlite.mjs` and `db/postgres.mjs`. Migrations are one list in
`server/db/migrations/` (SQLite SQL, ids = file names); a `NNN-name.pg.sql` twin
runs instead on PostgreSQL where the dialects differ. Plan actions and other
read-check-write paths run in one transaction under the account row lock
(`BEGIN IMMEDIATE` on SQLite, `SELECT ... FOR UPDATE` on PostgreSQL).
Backups: `pg_dump` / `VACUUM INTO` (`server/backup.mjs`, `docs/ops/restore.md`).
Every organisation route takes the membership from the session, never from the
body; a non-member gets 404, a viewer cannot write.

- Records gate (`records.mjs`, US-EN01): organisation-scoped records (project
  index, versions, scenarios, sessions, lessons, benchmarks, settings). A write
  that adds or changes a library project is checked here even when the client
  skipped the plan route: the project needs a plan row of this organisation, not
  archived, not read-only, else HTTP 402 with an `entitlement_*` code and a
  `plan_audit` row.
- Plan rules (`plans.mjs`): the limit check at import and un-archive, archives per
  week with the Monday 00:00 reset in the account time zone, downgrade and
  read-only projects. The rules are the app's own `decide()` in
  `app/src/analysis/reports/plan.js`, never a second copy; every decision is
  written to `plan_audit` with the plan tier and, for a refusal, its code.
- Audit trail (`audit.mjs`, migration 011): `audit_log`, one append-only row per
  reported action (import, DCMA, parity, Monte Carlo, export, accept, ...).
  `POST` and `GET /api/orgs/:org/audit`; the user comes from the session; triggers
  refuse UPDATE and DELETE even from SQL. Entitlement decisions stay in
  `plan_audit`.
- Report PDF (`pdf.mjs`): `POST /api/orgs/:org/reports/pdf` renders the posted
  report HTML in headless Chromium with JavaScript off and every non-`data:` request
  blocked; 501 `pdf-unavailable` when the host has no Chromium (the app falls back
  to the browser's print-to-PDF).
- Also: accounts and invites (`auth.mjs`), the AI proxy (`ai.mjs`), account export
  and deletion (`account.mjs`), usage and operations (`usage.mjs`), daily backups
  (`backup.mjs`) and the sandbox subscription-webhook module (`billing.mjs`, not
  mounted by `index.mjs`).

## i18n (`app/src/i18n/`)

`en.js` is the source table and the default language; `id.js` is complete.
`index.js` picks the saved choice, then the browser language, then English, and
exports `tr(key, vars)`. `glossary.js` lists the terms that stay English in
every locale.
`app/scripts/test-analysis-i18n.mjs` fails when a key is missing in `id.js` or
a view in `views/analysis/` has hard-coded text.

## Shell (`app/src/App.jsx`)

One class component holds the app state and builds the view props in
`renderVals()`; the components in `views/` stay presentational. Chained state
updates use the functional `setState(s => ...)` form (React 18 batching).

## Dev-server plugins (not in a static or single-file build)

`app/vite.config.js` loads three plugins. Two of them add an `/api` that only
exists under `npm run dev` or `npm run preview`:

| Plugin | File | Adds | In a static or single-file build |
|---|---|---|---|
| Project folders | `app/library.mjs` | `/api/library`, `/api/library/file`: lists and streams the files in the folders named in `app/library.local.json` (gitignored) | **Not available.** The Project folders shelf is hidden. |
| Model setup | `app/modelsetup.mjs` | `/api/model-setup`, `/api/model-setup/test`, `/api/llm/chat`: keeps provider keys in `app/model-setup.local.json` (gitignored) and calls the provider for the browser | **Not available.** Keys fall back to this browser's `localStorage` and calls go straight to the provider; the Model setup screen says "Stored in: this browser". |
| Drop local data | inline in `vite.config.js` | build only: deletes `dist/data` so client files never ship | Always applies. |

Everything else (engine, import and export, analysis, Projects store, the
rule-based agent) works the same in the static build and in
`airl-engine-singlefile.html`. The single file gets the PSPLIB instance and the
stored best order through `window.__AIRL_EMBED__`, written by
`app/scripts/build-singlefile.mjs`.
