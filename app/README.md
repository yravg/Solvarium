# AIRL Scheduling Engine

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
