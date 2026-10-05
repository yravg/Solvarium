# Solvarium Engine Suite: naming map

Decision (owner, 2026-10-05): the platform engine is **Solvarium**; the engine layer is the **Solvarium Engine Suite**.
It is a multi-solver platform: CPM, several levelling and optimisation algorithms, a Spider-compatible mode and a
generative AI layer, side by side and comparable on the same schedule. Spider's engine is one fixed engine, PlanLab's
is one engine; Solvarium runs and combines all of them.

Rules
- Every branded feature is `Solva<Thing>`; the suite is "Solvarium Engine Suite". Show the solver that produced any result
  (for example "SolvaOpt · NSGA-II").
- Brand names are UI / docs labels. Code names, test script names and the repo name stay as they are until a separate decision.
- Strings go through `src/i18n` (EN + ID). Brand names are not translated.
- Trademark and domain checks are still open (USPTO / WIPO classes 9 and 42; solvarium.com is registered by someone else).

## Layer 1: solvers (the engines)

| Brand | What it is | Where it lives today |
|---|---|---|
| **SolvaCPM** | Critical path, float, drag, P6-parity dates | `engine/engine.js`, `analysis/parity/timeCpm.js` |
| **SolvaLevel** | Resource levelling. AIRL is its default algorithm | `engine/arcl.js`, `state/schedule.js` |
| **SolvaOpt** | Optimiser hub: pluggable algorithms (AIRL search, NSGA-II, other heuristics / metaheuristics, DFPA and later ones), same objective, same budget, comparable results | `analysis/optimize/objective.js`, `workspace/logic/generate.js` |
| **SolvaSpider** | Spider-compatible mode: CPM and RSC that reproduce an imported Spider file exactly | `analysis/parity/spider*.js` |
| **SolvaGen** | Generative scheduling: what-ifs and strategy search from plain language | `agent/generative.js`, `workspace/logic/generate.js` |
| **SolvaRisk** | Schedule risk: Monte Carlo, QSRA, JCL, sensitivity, weather | `analysis/risk/*` |
| **SolvaCost** | Time-cost trade-off, crashing, acceleration | `analysis/timecost/*` |

## Layer 2: analysis modules

| Brand | What it is | Where it lives today |
|---|---|---|
| **SolvaForensic** | Delay analysis: windows, TIA, EOT, half-step, recovery | `analysis/forensics/*` |
| **SolvaHealth** | Schedule quality: DCMA 14, scorecard, integrity, cleanse | `analysis/quality/*` |
| **SolvaLook** | Look-ahead planning and pull planning | `analysis/lookahead`, `analysis/progress/pulls.js` |
| **SolvaLogic** | Logic review, repair, generation of links | `analysis/logic/*` |
| **SolvaBench** | Benchmarks vs P6 / Spider / PSPLIB best-known, and solver-vs-solver | `scripts/bench-engines.mjs`, `app/bench/` |

## Layer 3: workspace and experience

| Brand | What it is | Where it lives today |
|---|---|---|
| **SolvaGantt** | Gantt and layouts, Spider-parity display | `views/GanttTab.jsx`, `analysis/gantt/*` |
| **SolvaTL** | Time-location chart | `analysis/tlchart/*` |
| **SolvaDrag** | Drag Lab | `views/DragLabTab.jsx`, `analysis/parity/spiderDrag*.js` |
| **SolvaScenario** | Scenarios, compare, Excel scenario book | `state/scenarios.js`, `workspace/logic/scenarioOps.js` |
| **SolvaAgent** | Chat agent that drives every solver | `agent/*`, `views/AgentTab.jsx` |
| **SolvaReport** | Report packs and exports | `analysis/reports/*` |
| **SolvaImport** | Read / write XER, Spider, MSP, PSPLIB, Excel | `io/*` |

## Brand lockup (decided 2026-10-05)

The name carries no "schedule" or "plan" word (like Primavera, Spider, Asta, Synchro, Alice). The category word travels in a
descriptor that always sits next to the name.

- Lockup: **Solvarium** · *Scheduling & Planning Intelligence*
- One-liner: "Solvarium: the multi-solver scheduling and planning platform. CPM, levelling, optimisation, risk and generative
  what-ifs in one place."
- Engine line: "Powered by the Solvarium Engine Suite."
- Page title / meta: "Solvarium – Project Scheduling & Planning Software"
- Landing H1: "Plan and schedule with every solver in one platform."
- Repo / store / docs header: "Solvarium, scheduling and planning software for construction and offshore projects."
- Product tiers: **Solvarium Plan** (workspace: Gantt, scenarios, agent), **Solvarium Engine Suite** (solvers),
  **Solvarium Risk** and **Solvarium Forensic** (analysis modules).
- First mention of any module in UI or docs carries its descriptor, e.g. "SolvaRisk (schedule risk analysis)".
- Domain (owner, 2026-10-05): **solvarium.yraveragehub.com**, a subdomain of the yraveragehub family. solvarium.com is owned by someone else; solvarium.app / .io are fallbacks if a standalone domain is wanted later.
  DNS record for the subdomain is not created yet (does not resolve).

Visual version: `solvarium-brand.html` (logo, lockup, module map).

## Compare view

**Solver Compare**: run SolvaOpt algorithms, SolvaSpider and AIRL on the same schedule and objective; one table of finish,
cost, feasibility and run time. This is the headline difference from Spider and PlanLab.

## Rollout order (suggested)

1. Docs, README, landing page: introduce Solvarium and the Engine Suite.
2. UI: header / about, Models tab (rename to the solver list), result badges "Engine: SolvaX".
3. Tab and window titles, then agent replies.
4. Code identifiers: only on request.
