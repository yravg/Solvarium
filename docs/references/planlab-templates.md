# PlanLab templates and sample projects: what they offer, what Solvarium has (2026-10-12)

Owner request: "I don't have planlab template queries like they did and no project similar like what they
have, so I need you to create one like that as well." This note records what PlanLab publishes about
template queries and sample projects, then maps it onto Solvarium. Paraphrased; no site text is copied.

## 1. Finding in one line

The public PlanLab site (www.planlab.ai, 2026-10-12) names no query-template library and no downloadable
sample projects. It describes ten solution areas, a handful of example prompts inside blog posts, and the
demo project types used in those posts. The "PlanLab template catalogue" that Solvarium already holds
(72 entries in `app/src/agent/templates.js`) comes from the owner's Python Scheduling Agents backend
(`templates.py`), plus AIRL additions. The pack built in this stream therefore follows PlanLab's published
capability areas and blog prompts, written in our own words.

Search note: web search finds no GitHub repo, YouTube channel or third-party write-up for PlanLab. The
site sitemap (50 URLs) was fetched and every product and blog page that could carry prompts was read.

## 2. What PlanLab publishes

### 2.1 Solution areas (the ten "AI coworkers")

Admin automation; schedule generation; schedule assurance; scenario optimisation; time impact assessment;
agentic reporting; knowledge base; skill lab; whole-team scheduling; end-to-end integration.
Source: https://www.planlab.ai , https://www.planlab.ai/ai-scheduling-assistant

### 2.2 Query and edit styles (text-to-schedule)

The assistant page lists three interaction types only: run what-if analyses, interrogate the schedule,
make bulk edits. The blog "if planners were programmers" lists the planner operations in more detail:
scale durations of a WBS zone by a percent; add fixed time to a subset (for example equipment deliveries,
two weeks); link two work packages (one area finishes before another starts); date constraint by activity
code (commissioning not before a month); filter by two codes at once; conditional update (critical
activities only); weather allowance on outdoor work; bulk update across hundreds of activities; verify with
CPM and constraint checks, then accept or undo. Source: /blog/if-planners-were-programmers

### 2.3 Named templates and demos found

| Area | What the page names | Source |
|---|---|---|
| Assurance | "DCMA 14-point" assessment, full agentic review (logic, constraints, float, lags, open ends), progress check against baseline, change check, custom checks | /schedule-assurance |
| Assurance (blog) | structural checks (open ends, hard constraints, leads and lags, negative float, long durations, baseline execution index) and judgement checks (WBS scope all present, each link a real dependency, productivity vs history, durations from quantities, sequence vs method, procurement and approvals modelled) | /blog/assurance-was-always-a-capacity-problem |
| Optimisation | video demos: custom optimisation, schedule compression, scenarios from one prompt; goals time, cost, risk; levers shift allocation, extra working time, resource levels, build sequence | /optimization |
| Time impact | disruption event with date; critical path trace; float consumption; extension of time entitlement and narrative; compression options | /time-impact-assessment |
| Reporting | choose template and audience: PMO, client update, board summary, project-specific; plain-English progress, risks, next steps | /agentic-reporting , /blog/most-project-reports-are-written-backwards |
| Alerts | critical path change, resource conflict, milestone risk, custom constraint propagation | /alerts |
| Knowledge base | past-project lessons, duration benchmarks, spec requirements per activity, naming and WBS rule checks, "schedule templates for project types" as tested starting structures | /knowledge-base |
| Skill lab | custom workflows: training planning, site logistics, contractual checks, progress updates, parametric template instantiation, time-space view of a data-centre build | /custom |
| Generation | inputs PDF, XER, spreadsheet, previous template, written scope; no template names | /schedule-generation |

### 2.4 Example prompts that appear in blog posts

- Make concrete pouring twice as long; 10 percent longer for every activity in one zone; push equipment
  deliveries back two weeks; one construction area follows another; no commissioning before a date;
  critical path activities only; 20 percent weather allowance on outdoor work.
- Make a time-location chart of the viaduct schedule (one sentence).
- Risk (QSRA): raise a supplier-delay risk to 80 percent, keep ranges, rerun for the handover milestone,
  report P80 before and after responses. Ask why P90 is late, which risk combinations fill the worst
  10 percent of runs, the chance of meeting the contract date, whether the result is bimodal, whether time
  allowances were removed before simulating, which logic changes cut tail exposure.
- Progress: "A1050 is 60 percent done and A1060 finished Tuesday"; full update, auto update, partial update.
- Acceleration: second shift on critical activities, extend the work week, forward and backward pass to
  keep only the shifts that are needed, lowest cost to hit a date, highest value when a day of delay costs
  money. Metrics: total float after a shift, critical path drag, shift cost and productivity.
- Cost of waiting: a week of approval delay on piling (redeploy crew to another front, rig booking window,
  site overhead per day), tunnelling support cost per week, recovery versus entitlement.
- Reporting: a one-sentence request for a monthly board report organised as what moved, why, what decision.
- Drag: zero an activity, re-run CPM, compare; reverse critical path (shortening can lengthen); multiple
  calendars (drag can exceed own duration).

### 2.5 Demo and benchmark projects PlanLab shows

| Project | Size and traits | Source |
|---|---|---|
| Viaduct refurbishment | 361 activities, two carriageways, 18 spans, 20 piers, scaffold, repair, jacking cycle, adjacency safety rule, jacking sets as a level-of-effort resource, truck coverage limits; XER download | /blog/ai-creating-time-location-charts , /blog/challenge-3-health-and-safety |
| Mining facility | 248 activities, 13 resources, about 100 activities with speed modes, mobilisation cost, two calendars, overheads, delivery date bonus and penalty, seven modes per activity | /blog/challenge-1-value-based-scheduling , /blog/challenge-2-adding-real-world-complexity |
| PSPLIB sets | resource-loaded benchmark sets compared with P6, MS Project, Spider | /blog/resource-scheduling-benchmarks |
| Four-activity drag toys | A 3, B 5, C 2, D 4 with FS and SS links; reverse path A 10 B 5 C 10 with FF; earthworks with two calendars | /blog/critical-path-drag |
| Risk toy | six activities, four risks, five uncertain durations, steelwork supplier delay | /blog/ai-qsra-your-risk-analyst-has-joined-the-project |
| Large capital programmes (text only) | piling, tunnelling, multi-level data-centre build, thousand-activity programme | blogs above |

Only the viaduct XER is offered as a download; it is an archived exercise and is not copied here. The
owner's rule stands: synthetic projects only, built in this repo.

## 3. What Solvarium already had before this stream

| Need | Already in the repo |
|---|---|
| Query templates | 72 in `templates.js` (edit, what-if, structural, search, query, analysis, command, help) with examples and `classifyQuery`; shown in the Agent tab Templates popover |
| Task presets | 14 one-click presets in `presets.js` (`fillPreset` points {wbs} and {act} at real entities) |
| Analysis intents | 18 `ANALYSIS_PRESETS` in `analysisTools.js` (QSRA, drag, TIA, forensic windows, and so on) |
| Accuracy set | 37 planner requests in `evalset.js` on the Riverside demo |
| DCMA | 13-check suite in `dcma.js` (PlanLab lists the 14-point) |
| Generative what-ifs | add or scale a vessel or crew, resequence, swap, parallelise, weather downtime, Pareto strategies (`generative.js`) |
| Sample projects | catalog demos: Riverside 30, PSPLIB j30 and j12051_2, a ship-repair job shop, surgery lists; F42 sample sets (`sampleSets.js`) for the workspace |
| Spider-source projects | only through the owner's own exports (`AIRL_SPIDER_DIR`), never in the catalog |

## 4. Gaps this stream closes

| PlanLab capability | Gap | Closed by |
|---|---|---|
| Templates grouped by job (assurance, TIA, reporting, risk, acceleration, cost of waiting) | the 72 are grouped by parser type, not by planner job | `templatePack.js`: 10 job categories, each template with title, prompt using {wbs}/{act}, expected route |
| Acceleration levers (shift, work week, crash) | partly covered by crash_advice | pack templates for second shift, extended week, crash cost |
| Cost of waiting, EOT narrative, forensic windows | analysis intents exist, not offered as templates | pack templates routed to analysis |
| Sample project types: offshore, refinery, road, high-rise, hospital, data centre, software | catalog has construction, PSPLIB, shipyard, surgery only | `projects/samples.js`: 7 synthetic read-only demos, two with a Spider source |
| One template works on AIRL levelling and on a Spider project | no test of templates on a Spider project | `scripts/test-agent-templates.mjs` (`test:agent-templates`): every template filled on nine projects and routed; query, edit and generative templates also sent through `agentSend` on an AIRL-levelled sample and on a Spider RSC sample |

Not copied: PlanLab client names, the viaduct XER, any owner schedule. Not offered: alerts and
knowledge-base documents (no Solvarium feature behind them yet).

## 5. Build notes (2026-10-13)

### 5.1 Template pack

- `app/src/agent/templatePack.js`: 69 templates in ten planner-job categories. Each has an id, a title, a prompt
  (`text`) with placeholders, an expected `route` and a description. It is appended to `QUERY_TEMPLATES` in
  `templates.js` (one catalogue: 73 older plus 69 = 142 ids) and its labels join `CATEGORY_LABELS`, so the
  Templates popover and `allTemplateIds()` show it with no second list. The pack has no cues of its own, so
  `classifyQuery()` on typed prompts is unchanged.
- Categories (count): schedule change 9, delay and what-if 6, resources and levelling 7, critical path and float 8,
  risk 6, cost 5, recovery and crash 6, DCMA and health 7, reporting 8, forensic 7.
- Routes (count): query 23 (`matchQuery`, read-only), edit 13 (proposal card, Accept), generative 9 (scenario or
  strategy table), analysis 24 (`analysisTools`, prompt without a `#` mention).
- Placeholders: `{wbs}` the WBS phase with the most total duration and `{act}` the longest activity (both as `#`
  mentions); `{actId}` / `{actName}` the same activity as plain text (analysis prompts must not carry a `#`);
  `{res}` the most-used resource; `{pct}` 10. `fillTemplate(template, project)` returns `{ text, refs }`.
- Not a template: PlanLab alerts and the knowledge base (no Solvarium feature behind them).

### 5.2 Sample projects

`app/src/projects/samples.js` builds seven synthetic projects in code (deterministic, the note starts with
"Synthetic.", no file is read). `store.js` lists them on the Demos shelf as `sample-<key>` (read-only clone sources;
`catalogProject` imports the module on first use).

| Key | Project | Activities | Resources | Spider source |
|---|---|---|---|---|
| offshore | Offshore installation campaign (vessels, heavy lift, SIMOPS) | 80 | 7 | no |
| refinery | Refinery turnaround | 121 | 9 | yes |
| road | Highway upgrade | 69 | 8 | no |
| tower | High-rise building (one tower crane) | 127 | 9 | yes |
| hospital | Hospital fit-out | 64 | 9 | no |
| datacentre | Data-centre build | 54 | 8 | yes |
| software | Software release | 57 | 7 | no |

All use FS, SS and FF links with lags (159 lagged links in total) and several working calendars. The three with a
Spider source open on the Spider profile and run `runSpiderLevel` (Spider RSC); the other four are day-grid projects
levelled with AIRL.

### 5.3 Tests

`node scripts/test-agent-templates.mjs` (`npm run test:agent-templates`; group `agent`, in FAST and in test.yml):

1. the seven samples open through the Projects store, solve CPM, level with AIRL and replay to the same dates; the
   Spider ones keep a fresh minute CPM and run Spider RSC on every activity;
2. pack structure: unique ids, ten categories with at least four templates each, all four routes used, no emoji,
   only the known placeholders, one catalogue;
3. 69 templates on 9 projects (the seven samples, Riverside and the Spider demo road) = 621 route checks that mirror
   the order of `state/agentChat.js` `agentSend`;
4. execution: the 44 query / edit / generative templates (the order search `res-optimize` excepted, it polls on the
   page timer) are sent through the real `agentSend` on an AIRL-levelled offshore sample and on a Spider RSC
   refinery sample and must answer on their route. Analysis answers need the whole App, so they are covered by route.

### 5.4 Wiring left to the owners of the Agent UI

The pack already shows in the Templates popover as extra groups (id and description shown; a click sends
`examples[0]`). Two optional wirings, in files owned by other agents:

- `views/AgentTab.jsx` `TemplatesCard`: call `templateGroups(project)` instead of `templateGroups()` (add a `project`
  prop) so a click sends a prompt already pointed at the open project's real phase, activity and resource. Without
  it a click sends the text with its `{placeholders}`. Show `t.title` next to the id.
- Dock starters: `packStarters(project)` returns one filled starter per category (`{ id, category, title, route, text }`).

