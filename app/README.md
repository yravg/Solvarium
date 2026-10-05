# Solvarium (app)

Solvarium, scheduling and planning software for construction and offshore projects. This folder is the web app; the package keeps its name `airl-scheduling-engine`.

A fully working resource-constrained scheduling engine and simulator in the style of
planlab.ai, built around the **AIRL** (Activity Iteration Resource Leveling) algorithm.
Implemented from the Claude Design handoff in `../project/` (see `../chats/` for the
design intent).

## Run

```bash
npm install
npm run dev        # local dev server
npm run build      # production build in dist/
npm run test:engine  # headless engine verification (self-tests + benchmarks)
```

The core fifteen of the suites the CI Node job runs (each must stay green;
`../docs/TESTS.md` lists all of them):

```bash
npm run test:engine     # engine self-tests, j30 optimum 43, j12051_2 replay 227 d
npm run test:agent      # agent pipeline, model store fallback and DCMA checks
npm run test:timeline   # vertical timeline layout
npm run test:xer        # P6 XER import/export round trips
npm run test:spider     # Spider Project JSON / tab-text round trips
npm run test:xlsx       # Excel vessel-Gantt import/export
npm run test:progress   # data date, actuals, constraints, calendar exceptions
npm run test:projects   # Projects store API and versions
npm run test:arcl       # ARCL solver contract and the MTS priority rule
npm run test:agent-sessions  # chat sessions store, history buckets, time labels
npm run test:shell      # predecessor text, P6 dates, next step, upload guard
npm run test:cpm-minutes # minute-resolution CPM, calendars and P6 parity
npm run test:server     # server schema, migrations and plan limits
npm run test:server-auth  # API accounts, organisations, invites and roles
npm run test:server-ai  # /api/ai proxy, encrypted keys and request limits
```

The other nineteen are `test:parity`, `test:xml`, `test:cleanse`,
`test:cleanse-rules`, `test:analysis-timecost`, `test:analysis-weather`, the server
suites (`test:server-tenants`, `-backup`, `-account`, `-usage`, `-audit`),
`test:roles`, `test:plan-api`, `test:plan-ui`, `test:upload-local`,
`test:offline-zip`, `test:onboarding`, `test:synth-fixtures` and
`test:remote-store`. `package.json` also holds area suites that only run on a
laptop or in the browser job (`test:analysis`, `test:montecarlo`, `test:risks`,
`test:reports` and others); run them when you change that area. The Playwright UI
scripts need the dev server on :33033; CI runs them in a separate browser job:

```bash
node scripts/test-projects-ui.mjs   # Playwright, dev server on :33033
node scripts/test-io-ui.mjs         # Playwright, dev server on :33033
```

`test:xer`, `test:xlsx` and `test-io-ui.mjs` also check real P6 and Excel files.
They read them from `AIRL_P6_DIR` and skip any file that is missing. Those files
are never copied into the repository. `test:spider` uses the demos committed in
`public/uploads/spider-demo/`. CI (`../.github/workflows/test.yml`) runs the
the suites and the build in one job and the browser scripts in another.

`node scripts/build-singlefile.mjs ../airl-engine-singlefile.html` (after
`npm run build`) writes a self-contained single-file build.

The layout targets a desktop viewport (min-width 1340px).

## What's inside

- **Engine** (`src/engine/engine.js`, reused verbatim from the verified prototype):
  true CPM (FS/SS/FF/SF links + lags + working calendars), AIRL serial placement
  (feasible by construction), a memetic ordering search (regret-biased sampling,
  order crossover, precedence-safe mutation, randomized double justification) on a
  fast kernel for classic RCPSP instances, removal-based critical-path drag, crash
  what-ifs, cost model, feasibility audit, PSPLIB `.sm` import, CSV / P6 `.xer` export.
- **Tabs**: Simulate (guided tour, animated placement, live search with re-flowing
  Gantt, convergence, move log), How it works (7-stage interactive walkthrough of
  the algorithm), Gantt (P6-style activities view with WBS grouping + draggable
  splitter, Spider-style resources view), Drag Lab (planlab-style samples + drag
  calculator + acceleration what-ifs), Data (editable project), Validation
  (self-tests, PSPLIB benchmarks, feasibility audit).
- **Datasets**: Riverside Depot (30 activities, 6 crews, 5-day calendar), PSPLIB
  j301_1 (proven optimum 43 — the search hits it), PSPLIB j1201_1, and the uploaded
  `j12051_2.sm` (public/uploads/) with the reference comparison
  P6 312 d · Spider 249 d · PlanLab AIRL 227 d. The stored best order
  (`public/best-order-227.json`) replays to exactly 227 days and warm-starts every
  search so results never regress.
- **Search settings** (⚙ Search in the header): effort preset (quick/standard/deep),
  exact iteration/sample overrides, RNG seed, dependency-link toggle. Deterministic:
  same dataset + seed + budget ⇒ bit-identical schedule.
- **Agent tab** — a PlanLab-style scheduling agent (ported from the companion
  "Scheduling Agents" FastAPI project, `src/agent/`). Chat with `#`-mentions
  (activities, WBS phases, crews); messages resolve through a deterministic
  intent pipeline into reviewable edit proposals (duration ±%, set/add days,
  delay-as-lag, lag after/before every match) — Accept applies them and the
  engine replans (CPM + AIRL releveling). Queries answered directly: start/finish
  dates, critical path, zero float, drag ranking, resource info, counts; commands
  `level resources` and `optimize` drive the engine. Works fully without any
  model (rule-based parser); toggle **Local LLM (Ollama)** in the tab to route
  phrasing through a local model — its `propose_edits` tool call is coerced
  through the same pipeline, so the LLM can never edit the schedule directly.
  Browser → Ollama needs CORS: `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`.
  A model fine-tuned with the companion project's `training/` pipeline plugs in
  by name in the Model field.
  Structural edits work from chat too — `Add a new activity "Curing" of 5 days
  between #A12 and #A14`, `Remove activity #A27` (successor links are bridged) —
  and an **Updates feed** in the tab logs every schedule-changing event
  (accepted/rejected proposals, leveling, optimizer runs, data edits, DCMA runs).
- **DCMA schedule health** (Validation tab, or "Run DCMA checks" in chat): the
  companion project's check suite adapted to the AIRL model — logic (open
  starts/sinks), leads (negative lags), lags, link types, high/negative float,
  long durations, zero-duration demand, critical-path density, unassigned work,
  the DCMA critical path test (delay the earliest critical activity by 10
  working days and check that the finish moves by the same amount), and
  schedule density. The tab shows a 0–100 health score and exports a Markdown
  report.
- **Projects tab** (`src/projects/`): a local-first project store in
  localStorage. It has My projects, Templates and Demos shelves, a navigator,
  typed-code delete, and versions (`Update N`, one per data date; saving a
  version clones forward and never overwrites). The Project folders shelf
  comes from the dev-server plugin `library.mjs`, which lists the folders named
  in `library.local.json` (gitignored); a static or single-file build has no
  `/api`, so the shelf is hidden there.
- **Import and export**: P6 `.xer` (calendars, exceptions, constraints, data
  date and actuals, LOE), Spider Project JSON and tab text, Excel vessel-Gantt
  `.xlsx`/`.xlsm`, and PSPLIB `.sm`. See `src/io/README-*.md`.
- **ARCL** (`src/engine/arcl.js`): Adaptive Resource Constraint Leveling. It
  extends AIRL with domain constraints (time windows, urgency, skills, setup
  times), adaptive priority weights and operators, and problem-class
  detection. Classic RCPSP instances still go to the fast memetic optimizer.
  The Surgery and Job-shop datasets use it.
