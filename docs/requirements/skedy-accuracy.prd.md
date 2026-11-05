# PRD: Skedy accuracy flywheel (SKA)

Owner: Enrico. Status: DRAFT 2026-11-05. Roadmap: [../roadmap/skedy-accuracy.md](../roadmap/skedy-accuracy.md). Live state: [../handoff/skedy-accuracy.md](../handoff/skedy-accuracy.md).

## 1. Goal

Make Skedy the most accurate scheduling agent we can build, and keep it improving. The owner asked for three things on 2026-11-05:

1. More eval cases: the sentences planners really type.
2. A strong fallback model, and a better fine-tuned `scheduling-agent-3b`.
3. Generative build (a schedule from a description, ALICE-style) that is measured, not guessed.

"Keep improving and cultivating" means a loop, not a one-off: every miss becomes a case, every case is kept forever, and every version must score at least as well as the one before.

Accuracy in this PRD means: the right operation, value and activities for an edit request; the right tool for a question; and a generated schedule that is close to what a planner would build.

## 2. Non-goals and rules

- No model routers (for example PandaOrchestrator). A router saves cost, not accuracy, and Skedy calls a model rarely (rules first).
- The model never edits: args pass `normalizeArgs`, then `agent.resolveEditIntent`, then the planner's Accept.
- `engine.js` untouched. j301_1 stays 43; j12051_2 replays 227 d.
- Client data never goes into an eval case, preset, template or training set in the repo. Harvested sentences pass `knowledge/sanitize.js` and an owner review.
- No neural RL for the scheduler itself (decision in `docs/roadmap/learning-models.md`). Training here concerns the chat model only.

## 3. What already exists (do not rebuild)

| Area | Where | State |
|---|---|---|
| Rule parser eval, 37 canonical cases, held at 100 % | `app/src/agent/evalset.js`, `test:agent` | done |
| Broad eval, 116 cases, 7 families | `evalset.broad.js` | done |
| Holdout split (36 of 153 by hash) and gate | `scripts/lib-holdout.mjs`, `test:agent-holdout` | done (learning-models step 1) |
| Same cases through the connected model | Models tab, `runEval` in `evalset.js` | done, result not stored |
| Prompt and rule optimisation loop | `app/autoresearch/` | done, still scores on the holdout (leak) |
| Versioned rule packs with rollback | `liveTrain.js`, `versions/manifest.json` (v1.0009) | done |
| Thumbs up / down on a reply | `agentCards.js` `setFeedback` (AST-011) | stored on the message only; nothing reads it |
| `#` mentions with picker | `mentions.js`, `MentionInput.jsx` | done |
| 13 provider presets; default Ollama `scheduling-agent-3b`; Claude (login) default `sonnet` | `models.js` | done |
| Schedule builder (scope questions, spec, checks, Accept) and templates | `scheduleBuilder.js`, `templates.js`, `analysis/gen/` | done (GEN-001 to GEN-007) |
| Generative what-ifs | `agent/generative.js`, `test:generative` | done (GEN-010) |
| Turn traces, plan and execute, chat entry to the generator, own model | `docs/roadmap/skedy-agentic.md` A1, A2, A4, A6 | A1, A2 built on `ag/skedy` (not merged); this PRD depends on A1 and feeds A6 |
| Workflow engine (Mastra-shaped: typed steps, branch, parallel, suspend and resume) on `routines.js` | `docs/roadmap/skedy-agentic.md` A3 | open; decided 2026-11-05, no Mastra dependency (browser-first, single-file build, Accept stays the only way in) |

## 4. Reference: PlanLab videos (watched 2026-11-05 with /reanimate)

Frames: `.reanimate/planlab-skedy/` (git-ignored). Seen on screen:

| Video, time | What PlanLab does | Skedy today |
|---|---|---|
| RePlan Instantly 0:01 | `#` picker with three columns: Activity, WBS, Activity-Code | done (`mentions.js`) |
| RePlan Instantly 0:07 | "Add 50% to the duration of all #Concrete repair activities in #S13-14 and #S1-2": scope = code AND (WBS 1 OR WBS 2). Reply restates the plan, shows "1 items matching ..." per token, "10 Edits proposed", Reject | intersection of a code and a WBS: see baseline probe |
| RePlan Instantly 0:07 | Optimize menu: runtime slider (s), Start Optimization, Start Strict Optimization; result replaces the Gantt | strict exists (OPT-001); runtime from chat not checked |
| AI Assistant 0:08 | "Add an activity called Inspect equipment to each child of the WBS #Construction. It takes 2 days, and goes between Equipment delivery and Installation." 113 edits, a scenario created, Accept | rule path returns nothing (probe); struct path not checked |
| AI Assistant 0:13 | Follow-up "reduce the duration of all #Instrumentation activities by 20%", Change column shows "+2 / +0.6" | single follow-up works for a code; multi-turn not in the eval |

## 5. Baseline probe (2026-11-05, rule parser only, construction demo)

`rulesAnswer(buildConstruction(), q)`:

| Request | Result |
|---|---|
| Add 50% to the duration of all #Piling activities in #A7 and #A8 | pass (A7, A8) |
| add 50 % to duraton of all #Piling (typo) | pass |
| Add 50% to the duration of all #Concrete activities in #Superstructure | scope empty (not checked whether the demo has a Concrete tag) |
| Add an activity called Inspect equipment to each child of #Superstructure, 2 days, between #A14 and #A15 | no edit (rule path; the struct path may handle it) |
| Kurangi durasi semua aktivitas #Piling 20% (Indonesian; the app ships Indonesian) | no edit |
| reduce #piling durations by twenty percent (number word) | no edit |

These are the first cases of SKA-001 and SKA-002.

## 6. Requirements

Priority P0 = this wave, P1 = next, P2 = later. Status: missing / partial / done.

### 6.1 Eval corpus: the sentences planners type

| ID | Requirement | P | Status |
|---|---|---|---|
| SKA-001 | PlanLab sentence pack: every sentence shape from §4 and the other PlanLab videos in `E:\devSchedule\planlab.ai\` (bulk edit, what-if, interrogate, crew scenario, TIA), rewritten onto the construction demo. Kinds: scope intersection (code AND WBS list), per-child structural insert with links, follow-up, question. | P0 | missing |
| SKA-002 | Robustness families: number words, typos, Indonesian, shorthand units (`2d`, `3 wks`), word order, plural / case of tags, polite filler ("could you please"). Each family at least 10 cases. | P0 | missing |
| SKA-003 | Multi-turn cases: a follow-up refers to the last scope or result ("them", "those", "the same but 10%"). The case holds the turn list and the expected edit of the last turn. | P1 | missing |
| SKA-004 | More than one eval project: construction demo plus a linear / viaduct demo, a process-plant demo and the synthetic offshore T&I project of `test:generative`. Cases name the project. | P1 | missing |
| SKA-005 | Ratchet: the pass count per set and per version is stored in `versions/manifest.json`. A test fails when a set's pass count drops. A case that fails today enters as `pending` with a reason; no case is ever deleted to make a gate green. | P0 | missing |
| SKA-006 | Harvest: thumbs down, Reject, "no edit found" and model-path turns become candidate cases in a review queue (from skedy-agentic A1 traces, sanitised). A lead or the owner accepts a candidate with its expected answer; it then joins the train side or the holdout by the existing hash. | P1 | missing (needs A1) |

### 6.2 Fallback model

| ID | Requirement | P | Status |
|---|---|---|---|
| SKA-010 | Model scoreboard: the Models tab "Run eval" stores each result (provider, model id, date, pass per set, holdout pass, mean latency) and shows a table of every model run so far. | P0 | partial (runs, not stored) |
| SKA-011 | Rescue rate: for the cases the rule parser misses, the share the model answers correctly through `resolveEditIntent`. This is the number that says whether the fallback is worth calling. | P0 | missing |
| SKA-012 | Default fallback by evidence: the preset default model is the best on holdout of the models the planner can use. Claude (login) default moves from `sonnet` to `opus` only if the scoreboard shows a gain worth the slower reply and the plan limits (owner decision). | P1 | missing |
| SKA-013 | `scheduling-agent-3b`: write down where its training data, recipe and Modelfile live, then retrain on SKA-001 to SKA-006 cases plus accepted traces. Promote a new tag only when it beats the current tag on holdout with no lost case. Merges with skedy-agentic A6 (its gates hold). | P1 | missing (pipeline not found in the repo) |

### 6.3 Generative build accuracy

| ID | Requirement | P | Status |
|---|---|---|---|
| SKA-020 | Builder benchmark `test:builder-accuracy`: golden briefs (demo-owned text) each with a reference schedule. Score 0 to 100 from: required phases present, activity count within a band, no open ends, CPM duration within 15 % of the reference, key sequence pairs in the right order, DCMA no new FAIL. Runs on sample data in CI and on a connected model locally. | P0 | missing |
| SKA-021 | Round-trip briefs: write the brief of a reference schedule from a deterministic template (phases, scope, key dates), generate, score with SKA-020. Gives many cases from the demos and PSPLIB without hand writing. | P1 | missing |
| SKA-022 | Learn from corrections: after Accept, the planner's later edits to a generated schedule (added link, changed duration, moved WBS) are diffed against the generated one and proposed as a lesson or a template change. Owner reviews before it lands. | P2 | missing |
| SKA-023 | Chat entry to the builder ("build a 4-storey office in Jakarta, start March"): skedy-agentic A4. Referenced, not duplicated. | P1 | open in skedy-agentic |

### 6.4 Optimize and assistant parity (from the videos)

| ID | Requirement | P | Status |
|---|---|---|---|
| SKA-030 | "Optimize for 10 seconds" and "strict optimization" from chat set the runtime and the strict flag the Optimize menu uses. Eval cases cover both. | P1 | to verify |
| SKA-031 | Reply shows one fold per `#` token with "N items matching X" and the plan sentence before the proposal, as in the videos. | P1 | to verify (`StepsFold`) |

### 6.5 Cultivation

| ID | Requirement | P | Status |
|---|---|---|---|
| SKA-040 | Weekly accuracy report: rule pass per set, holdout, rescue rate, builder score, new and pending cases, per-model table. Written to the handoff and sent to the delivery manager; later a starter workflow of skedy-agentic A3. | P1 | missing |
| SKA-041 | One accuracy number on the Models tab ("Skedy accuracy 94 % on 312 cases, v1.0010"), so the planner sees it grow. | P2 | missing |

## 7. Targets

| Measure | Now | Target this wave | Then |
|---|---|---|---|
| Canonical eval (rules) | 37 / 37 | 100 %, kept | 100 % |
| PlanLab pack (SKA-001, rules + struct path) | not measured | 100 % | 100 % |
| Robustness families (SKA-002, rules) | about 2 of 6 probe cases | 80 % | 95 % |
| Holdout (rules) | 25 of 36 scored pass | no drop | 100 % of scored |
| Rescue rate (best model) | not measured | measured | 70 % |
| Builder score (SKA-020, sample data) | not measured | measured, 70 | 85 |

## 8. Acceptance (condensed)

- Every new case set is in a suite that is in CI (`scripts/ci-suites.mjs`, `test.yml`) in the same commit.
- The ratchet test fails on a constructed drop of one case and passes again when restored.
- No tracked eval file holds a client name or code (`test-no-client-codes`).
- `test:agent`, `test:agent-holdout`, `test:generative` and the fast gate stay green.

## 9. Open questions (owner)

1. Where do the training data and the recipe of `scheduling-agent-3b` live? Not found in the repo on 2026-11-05.
2. Claude (login) default: keep `sonnet`, or `opus` if the scoreboard shows a gain? Default: decide from SKA-010 numbers.
3. May harvested sentences from client projects (sanitised, reviewed) become eval cases? Default: only the sentence shape, rewritten onto a demo project.
4. Golden briefs for SKA-020: which project types first? Default: building, viaduct, process plant.
