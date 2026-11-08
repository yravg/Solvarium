# Chat shell: Quality boards coverage rows (CH22 Accuracy benchmark, CH23 Solvers, CH24 Readiness)

Owner request (D15): more information from Accuracy benchmark, Solvers, Readiness. Rows CHS-400 to CHS-452. Boards: `docs/design/chat-shell-canvas/boards-quality.mjs`.
Data rule: numbers come from real code or stored results (ratchet.json, autoresearch/results.tsv, bench/engines-summary.json, bench/spider-parity.json, scripts/bench-jev.mjs, measured on the engine) or carry a SAMPLE tag on the board. Never invented as results.

| Row | Board | Status | Story | Exists | Missing | How checked |
|---|---|---|---|---|---|---|
| CHS-400 | CH22 | Built | Run the rules benchmark on the core and broad sets | ModelSetupTab.jsx Bench tab calls agentBench(): rules on 37 core and the broad set, in about 50 ms. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-401 | CH22 | Built | Run a model alone and through the pipeline | agentBench(id) runs 37 core cases twice: tool args then normalizeArgs, and the full pipeline with a rules fallback. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-402 | CH22 | Built | List the misses with the reason | The Bench tab lists each miss with question and why. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-403 | CH22 | Partial | Eval sets table with passed, pending and pass rate | ratchet.json holds 5 sets; the tab shows rule parser, broad set, model alone, pipeline. | dashboards, real-world, builder rows and the pending count in the UI | read in code and run on 2026-11-08; drawn on board |
| CHS-404 | CH22 | Partial | Trend over runs | app/autoresearch/results.tsv logs 14 runs; the tab prints one “Autoresearch best” line. | a chart in the app, kept versus discarded, per-model trend | read in code and run on 2026-11-08; drawn on board |
| CHS-405 | CH22 | New | Per-model comparison table |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-406 | CH22 | New | Stored run history with last run time |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-407 | CH22 | Partial | Pass rate per family | every broad and real-world case carries a family; rules pass per family is computable. | model runs on those sets and the heatmap in the app | read in code and run on 2026-11-08; drawn on board |
| CHS-408 | CH22 | New | Pick eval sets and see an estimate in credits before a run |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-409 | CH22 | New | Latency and cost in credits per run |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-410 | CH22 | Partial | Jev route check | scripts/bench-jev.mjs scores 11 paraphrases: 7 right, 0 wrong, 4 abstain; it exits 1 on a wrong edit. | a run inside the app with a stored result | read in code and run on 2026-11-08; drawn on board |
| CHS-411 | CH22 | New | Jev judge switch in the benchmark |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-412 | CH22 | Partial | Failing case detail: expected versus got | Misses show question and why; pending reasons sit in the eval files. | expected and actual side by side, a suggested edit | read in code and run on 2026-11-08; drawn on board |
| CHS-413 | CH22 | New | Send a failing case to Skill Lab golden cases |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-414 | CH22 | Built | Floor guard: a run can raise a set, never lower it | ratchet.json and scripts/test-agent-ratchet.mjs, run in CI. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-420 | CH23 | Partial | Solver list with role | SOLVERS in the Solvers tab: five names with a one-line role. | when it runs, inputs, outputs, limits and status per solver | read in code and run on 2026-11-08; drawn on board |
| CHS-421 | CH23 | Partial | Determinism and seed per solver | one seeded RNG, default seed 12, tw.seed overrides it. | shown per solver on the page | read in code and run on 2026-11-08; drawn on board |
| CHS-422 | CH23 | Partial | Settings each solver exposes | F19Window sets rule, objective, effort, iterations, samples, seed. | a summary with defaults on the solver page | read in code and run on 2026-11-08; drawn on board |
| CHS-423 | CH23 | New | Last run time and result on the open project |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-424 | CH23 | Partial | Benchmark numbers on the page | bench/engines-summary.json, spider-parity.json and the test invariants hold them. | a table in the app | read in code and run on 2026-11-08; drawn on board |
| CHS-425 | CH23 | New | Run a solver on the open project from this page |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-426 | CH23 | Partial | Agent tools that call a solver | agent/tiers.js lists each tool with its tier. | a per-solver table in the app | read in code and run on 2026-11-08; drawn on board |
| CHS-427 | CH23 | Built | Best order replays through plain AIRL | asserted by test:engine for j30 and j12051_2. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-428 | CH23 | Partial | Algorithms: what is built | SA and GA·DJ are in engine.js. | NSGA-II and DFPA names are removed from the Models label and the knowledge text. Moved to the Research add-in (coming soon) | read in code and run on 2026-11-08; drawn on board |
| CHS-429 | CH23 | Partial | SolvaSpider profile and limits | calc profiles day, spider and p6; variable load is not modelled. | profile and limit shown on the page | read in code and run on 2026-11-08; drawn on board |
| CHS-430 | CH23 | Partial | SolvaGen: builder and what-if | scheduleBuilder.js, builderScore.js; 41 what-if cases pending. | pass rate and status on the page | read in code and run on 2026-11-08; drawn on board |
| CHS-431 | CH23 | Partial | Limits per solver | iterations are clamped 50 to 200,000; domain datasets route to ARCL. | limits listed in the app | read in code and run on 2026-11-08; drawn on board |
| CHS-440 | CH24 | Built | Six checks with a tick or a bang | state/agentChat.js builds rule parser, key storage, AI usage, models connected, decision route, chat default; the Readiness block lists them. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-441 | CH24 | Partial | What is tested, why it failed, how to fix | one line per check with a tick or a bang. | a test description, a reason and numbered steps per check | read in code and run on 2026-11-08; drawn on board |
| CHS-442 | CH24 | New | Last checked time and Re-check per check |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-443 | CH24 | New | Overall ready score |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-444 | CH24 | New | Readiness per feature: Chat, Compare, Skills, Solvers, Integrations |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-445 | CH24 | Partial | Readiness per provider | a provider counts as ready or not; keys are hidden once saved. | rows with key, model, last test and error code | read in code and run on 2026-11-08; drawn on board |
| CHS-446 | CH24 | Built | AI usage limit with the reset time | 60 requests per 60 minutes per organisation (server/ai.mjs); the check shows used, limit and reset. |  | read in code and run on 2026-11-08; drawn on board |
| CHS-447 | CH24 | New | Compare check: two models connected |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-448 | CH24 | Partial | Skills check | test:agent-sessions asserts every preset parses on the construction project. | the same check inside the app | read in code and run on 2026-11-08; drawn on board |
| CHS-449 | CH24 | Partial | Solvers check | test:engine asserts j30 optimum 43 and j12051_2 replay 227 d. | the same check inside the app | read in code and run on 2026-11-08; drawn on board |
| CHS-450 | CH24 | New | Integrations check |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-451 | CH24 | New | All ready state with a next step |  | whole story | read in code and run on 2026-11-08; drawn on board |
| CHS-452 | CH24 | Partial | Header model readout opens the failing check | the readout popover links to Settings. | a deep link to the failing check | read in code and run on 2026-11-08; drawn on board |
