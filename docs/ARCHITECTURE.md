# SchedMate architecture

SchedMate is one Vite + React 18 app in `app/`, written in plain JavaScript.
There is no backend: everything runs in the browser, and two Vite dev-server
plugins add a small `/api` for local use only. This guide names the real files
behind each boundary, so you can find where a change belongs.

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
- `ProjectsTab.jsx` is the Projects home, the navigator and the Project folders
  shelf.

## Analysis (`app/src/analysis/`)

One folder per suite, each with its own demo data and a node test script:
`quality/` (metric sets, DCMA 14, scorecard, benchmark), `risk/` (Monte Carlo,
register, correlation), `forensics/` (TIA, windows, half-step, monthly),
`timecost/` (crash and acceleration), `parity/` (P6 parity), `reports/`
(report pack, narrative, portfolio). The screens are in
`app/src/views/analysis/`.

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
