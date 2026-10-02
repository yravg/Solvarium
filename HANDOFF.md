# Session handoff — AIRL Scheduling Engine (agent memory)

Written 2026-07-12 at the end of a Claude Code cloud session, so work can
continue on a local machine with full context. Updated 2026-09-24 for the
v1.1.0 release (see "Since the first handoff" and `CHANGELOG.md`). Read
`CLAUDE.md` first (short context for tooling); this file is the long memory.

## What exists and where

```
./ (project root — was formerly nested under repo/)
  CLAUDE.md        project context for Claude Code / Cursor sessions
  HANDOFF.md       this file
  README.md        project overview: run, tests, where to read next
  DESIGN-BRIEF.md  original Claude Design handoff instructions (reference)
  .github/workflows/test.yml  CI: all 9 suites + build (fixture-free)
  start.bat        Windows: install deps if needed + run dev server (port 33033)
  stop.bat         Windows: stop whatever is listening on port 33033
  chats/           7 design-session transcripts (the design intent)
  project/         Claude Design prototype: AIRL Scheduling Engine.dc.html,
                   engine.js (verified math), harnesses, uploads (j12051_2.sm)
  app/             THE IMPLEMENTATION (Vite + React) — see app/README.md
  app/public/data/ LOCAL ONLY, gitignored: client schedules + manifest.json
  airl-engine-singlefile.html  offline single-file build (double-click)
  CHANGELOG.md     release notes
  E:\devArchive\SchedMate_AIRLSchedulingEngine\  outside the repo: old agent-pack
                   rollback snapshots (versions/v1.*/snapshot) and shipped
                   docs/superpowers plans + specs; README there lists them
```


Git history tells the story:

- `b495ac5` Implement AIRL Scheduling Engine as a Vite + React app
- `d3e6b19` Add single-file export, embedded-data path, dev port 5174
- `ccccdcd` Add PlanLab-style scheduling agent (chat → proposals → replan)
- `b40721d` Agent: structural edits, updates feed, DCMA schedule health

Later history (run `git log` for all of it): Spider JSON, XER and Excel
vessel-Gantt import/export (`19c60e6`, `034b78e`, `b73930e`), vertical
Timeline mode (`28ba7f9`), universal import + export menu (`8f8ad29`), P6
semantics in the engine (`da716b7`), chrome restyle + Projects tab + ARCL
(`6cbf793`), one button system (`c09891f`), then the v1.1.0 release commits.

Published artifact (private, same URL across updates):
https://claude.ai/code/artifact/9c7bad5a-3699-4875-866b-3b60cf7b90ab
Regenerate its payload with `node scripts/build-singlefile.mjs out.html`.

## Decisions made (and why)

1. **Stack**: repo was empty apart from the design bundle → Vite + React 18,
   plain JSX (no TS) so the prototype's verified JS engine could be reused
   byte-for-byte (`app/src/engine/engine.js`). Don't port the engine to TS
   casually — it is covered by self-tests and benchmark invariants.
2. **Faithful port, not a rewrite**: the prototype's DC class became
   `App.jsx` almost verbatim; its template became dumb view components
   consuming `renderVals()`'s value object. Dynamic styles stay as CSS
   strings parsed by `sx()`; `style-hover` attributes became the `hv-*`
   classes in `styles.css`.
3. **"How it works" tab**: the design session (chats/chat7.md) was cut off
   after writing the logic (`howVals`) but before the template. The tab UI
   was reconstructed from that logic contract: 7-stage pipeline rail +
   per-stage visuals (CPM bars, placement stepper, capacity strip,
   justification schematic, search convergence, determinism panel).
4. **Claude-Design Tweaks props** (searchEffort/saIterations/saSamples/seed/
   showDependencyLinks) only exist inside Claude Design → re-homed as the
   "⚙ Search" popover in the header, identical defaults.
5. **Scheduling Agents integration** (user's separate FastAPI+React project,
   ~/Downloads/Scheduling Agents on their machine; the code was reviewed in
   this session): kept its core principle — the LLM NEVER edits the
   schedule. Its deterministic pipeline (intent.py/edits.py/agent.py
   fallback) was ported to `src/agent/agent.js` client-side. Mappings:
   - activity "codes" → WBS phases + resources + name-contains scopes
   - `delay_start` (start constraint) → lag on every incoming relationship
     (the AIRL engine has no start constraints) — proposals say so
   - durations/lags rounded to integer working days (engine day grid)
   - `add-activity-between` (advisory-only in the Python app) is now fully
     applied: between-splice, after/before, remove-with-bridged-links
   - DCMA suite ported with 3 adaptations (leads check replaces start
     constraints; milestones exempt from zero-duration fail; new
     unassigned-work check)
6. **Ollama**: browser calls Ollama directly (`/api/chat`, one
   `propose_edits` tool, temperature 0); args coerced through the same
   pipeline (`normalizeArgs`), rule parser is the no-model fallback. CORS:
   `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`. A model fine-tuned
   with the Scheduling Agents `training/` QLoRA pipeline plugs in by name
   in the Agent tab's Model field (`ollama create` from its Modelfile).
7. **Dev port 33033** — user request (was 5173, then 5174).
8. **Single-file export** embeds j12051_2.sm + best-order-227.json via
   `window.__AIRL_EMBED__` (App checks it before fetching) so the artifact
   runs with zero network. In the artifact, webfonts fall back to system
   fonts (CSP) and Ollama is unreachable — rule-based agent still works.

## Bugs hit in this session (avoid regressing)

- **React 18 setState batching**: agent flows chain several setStates
  synchronously; object-form updates computed from `this.state` clobbered
  each other (messages vanished). All agent/updates state changes now use
  functional setState. Keep it that way for any new chained updates.
- SVG labels near the right edge clip unless the SVG has
  `overflow: visible` (How tab makespan label).

## Since the first handoff (to 2026-09-24)

- **P6 semantics in the engine**: calendar exceptions, the nine P6 constraint
  types, data date with actuals (retained logic), LOE. All optional; a plain
  project schedules exactly as before (`test:progress` fingerprints).
- **Import/export**: XER, Spider JSON/tab text, Excel vessel-Gantt, PSPLIB
  `.sm`; one import panel (drag-and-drop) and one export menu.
- **ARCL** (`src/engine/arcl.js`) with the MTS priority rule in `makeOrder`.
- **Projects tab** (`src/projects/`): local-first store, versions per data
  date, navigator, typed-code delete.
- **Chrome restyle**: header island with the tab row merged in (TabBar.jsx
  removed), KPI tiles, footer, one button system. Gantt and chart internals
  were deliberately left alone.
- **DCMA**: 13 checks. #12 is the real DCMA critical path test (delay the
  earliest not-started critical activity 10 wd, re-solve, the finish must
  move by the same amount). #13 is schedule density over working activities.
  Health score + Markdown report on the Validation tab.
- **Client data policy**: client schedules are read in place. The Projects
  tab's "Project folders" shelf (`app/library.mjs`, 2026-09-29) lists every
  file under the folders in gitignored `app/library.local.json` (default
  `AIRL_P6_DIR`) by origin: P6 / Excel / Spider / PSPLIB / Other. It
  replaced the `app/public/data/manifest.json` shelf of three condensed
  JSONs. Real P6/Excel test fixtures stay in
  the owner's OneDrive and are read through `AIRL_P6_DIR`; tests skip what is
  missing. Client names already appear in history before v1.1.0 (test fixture
  file names, io READMEs, the old hard-coded library list); the data files
  themselves were never committed.
- **Agent v2 (2026-09-24)**: PRD `.claude/prds/schedmate-agent.prd.md`, plan
  `docs/superpowers/plans/2026-09-24-agent-knowledge-network.md`, design
  boards "SchedMate Views" (AgentV2, Network, Drawer). Chats persist as
  sessions with history, search, fork and delete; a preset starts its own
  chat; replies carry reference chips (version, chips, lessons, DCMA);
  accepting a proposal writes a lesson that later surfaces on the same scope
  in any project; the Network view shows the local knowledge graph over the
  open project and granted projects; a floating agent drawer sits on every
  tab. The engine and agent.js parsers are unchanged.
- **PlanLab-style chat (2026-09-27)**: ported from the "Scheduling Agents"
  frontend without changing agent.js's intent parsing or the `#Token` /
  `#"Multi word"` mention format.
  - `src/agent/templates.js`: 70 query templates (59 from the reference
    `templates.py` plus 11 AIRL ones such as level/optimize/DCMA/drag);
    `classifyQuery(message, ctx)` mirrors the reference scoring and is
    pinned by the agent's real `queryType` / structural kind when known.
  - `src/agent/steps.js`: per-turn processing log ("Processing query ·
    Classifying · Interpreted query as "x" · Filtering schedule (#chips) ·
    Generating edits") with elapsed times, match groups with activity ids
    (agent.js matches now carry `ids`), `formatAgentTime` "HH:MM (Ns)",
    and `chatToMarkdown` for the Save .md button.
  - `src/agent/mentions.js` + `src/views/MentionInput.jsx`: contentEditable
    composer where each mention is an atomic pill (one Backspace removes it),
    3-column picker (Activity / Wbs / Activity-Code) with arrow keys,
    Enter/Tab pick, Escape.
  - `src/views/AgentBits.jsx`: avatar, progressive `ProcessingSteps`,
    collapsible `MatchRows` (click an item → Gantt selection), tiny Markdown.
  - `AgentTab.jsx`: proposal card is a collapsible "✓ N Edits proposed ▾"
    row with impact line, edits table, Accept/Reject + Gantt + Scenario
    footer; "Templates" popover lists the catalog by category; inline "Try
    asking" list on an empty thread. Messages persist `steps`, `template`,
    `elapsedMs` inside the session store (`agentReply` in App.jsx waits for
    a short minimum so the log is readable).

- **Model providers (2026-09-27)**: `src/agent/models.js` replaces the
  Ollama-only front. Presets: Ollama, 9router, andalai.com, OpenRouter,
  LM Studio, custom OpenAI-compatible; config in `airl.agent.models.v1`,
  MODEL card on the Agent tab (provider, base URL, model, key, health ping).
  Every provider is briefed with the same grounding as Copy prompt (project
  summary, knowledge-network neighbourhood of the mentioned chips, lessons
  on that scope, template hint, agent pack version) and owns exactly one
  tool, `propose_edits`, whose args go through `normalizeArgs` → agent.js.
  `ollama.js` stays as a shim. Unit tests in `test:agent`.
- **PlanLab video audit (2026-09-27)**: every clip on planlab.ai was walked
  frame by frame (demo, viaduct optimisation, main videos, bulk edit,
  automate, hero, chat 1-3). Already present: scenarios, DCMA health report,
  Change column, updates log, # mentions with 3-column picker, templates,
  project summary, progress import. Added: **Dashboard tab**
  (`src/views/DashboardTab.jsx`, `App.dashVals`: KPI cards, health checks
  with run + report, critical path → Gantt, milestones / WBS phases, float
  distribution, resources, scenarios, updates) and a **PlanLab look for the
  vertical Timeline** (`gt.style` chips AIRL | PlanLab; `TL_THEMES` in
  TimelineView.jsx; legend strip in GanttTab). The AIRL look stays the
  default and pixel-identical. Not ported: map / POAP / time-location by
  chainage (needs geometry the datasets lack), PDF assurance report (the
  Markdown one covers it).

- **Crews, crash advice, persistence (2026-09-28)**: `parseCrewIntent` in
  agent.js turns "X needs N <resource>", "assign N <resource> to X" and
  "release <resource> from X" into `set_resource` edits (`field:
  'resource'`, units per day; the crew words are cut out before the scope
  is resolved; demand above capacity is refused because the SGS could never
  place it). A structural add accepts "with N <resource>". `crashAdvice`
  ranks crashable activities by the best net of `engine.crashWhatIf` over
  cuts 1..maxCut (AIRL, current order) and App proposes the winner.
  Scenarios persist in `airl.scenarios.v1:<project>|<version>|<name>`
  without calendars (typed arrays) and rebuild wd5/all7 on restore; the
  updates feed persists in `airl.updates.v1`. Chat switching is blocked
  while a reply is pending.

## Analysis suite (2026-09-29)

Six builder agents (parity, quality, forensics, timecost, risk, reports) ported
the Acumen / TimeCostCurve spec (`docs/references/acumen-timecost.md`, F01-F46)
on `main`; an integrate pass ran every suite, clicked all 27 analysis sub-tabs
on the Riverside demo with no page errors, compared them to the artboards in
`.checkpoints/design/project/` and fixed the mismatches. Code lives in
`app/src/analysis/<area>/` and `app/src/views/analysis/<area>/`; the tab and
sub-tab map is `AREAS` in `app/src/analysis/context.js`. Per-agent notes are in
`.checkpoints/build-*.md`.

Status by area (re-read against the code on 2026-10-01; items marked built were
open in the 2026-09-29 list):
- Parity: the P6 XML writer is built: `io/p6xmlWrite.js` `writeP6XML` is the inverse
  of `p6xmlToTables` (calendars with shifts and holiday exceptions, scheduling
  options, WBS, status, actuals, constraints, links, assignments), offered by
  `exportVersionP6XML` / the Export to P6 dialog; the MS Project XML writer
  `writeMSPXML` in `io/mspxml.js` (MSPDI, Project 2010-2021) sits next to it and
  reports what MSP cannot hold in `report.warnings`. Still open: the local P6
  fixture scan (9 of 52 pass at the last count; start-milestone late dates,
  Spider exports and out-of-sequence progress) and the analysis CPM dates do not
  yet drive the Gantt and KPI tiles.
- Quality: Cleanse writes a new Projects-store version when a library version is
  open (`Cleanse.jsx` `writeDraft` -> `ctx.store.api.saveVersion`, with the
  change-log records on the new version) and downloads a JSON draft only for an
  unsaved file. Ribbon reads the saved revisions (`useRevisions`). The benchmark
  library is per browser when signed out; in an organisation it syncs as
  `benchmark` records.
- Forensics: "Show in Gantt" filters by ids: `showInGantt(ids, label)` in
  `state/dashboard.js` sets `gantt.focus`, the Gantt keeps those activities and
  shows a focus chip with a back link to the screen that asked (`state/ganttView.js`).
  The EoT contract calendar is derived from the project's default calendar
  (`contractCalendar` / `withCalendar` in `analysis/forensics/eot.js`: weekly
  pattern plus holidays and working exceptions; a register can still carry its
  own, and the derived one is never saved). F43 reference-workbook match is still
  untested.
- Time-Cost: the Crash demo is computed from the Riverside project, so its
  figures differ from the artboard literals (39 to 34 wd, least cost 34 wd vs
  39/35/32 wd). Not reproducible: the artboard network has A1220 and A1240 at
  15 wd, the demo has 7 and 9 wd. The demo curve is deterministic and pinned in
  `test:analysis-timecost`. Delay-vs-cost chart (`delayCost` in `timecost/costs.js`,
  the "delay" view of `Crash.jsx`) and the LD-avoided overlay on the crash curve
  (`ldAvoided`, `data-testid="tc-ld-avoided"`) are built.
- Risk: the cost tornado is built (`costTornado` in `risk/sensitivity.js`, drawn in
  `Results.jsx`); the register imports and exports .xlsx and CSV.
- Reports: PDF is rendered on the server in headless Chromium when signed in to an
  organisation (`server/pdf.mjs`, vector charts kept) and falls back to the
  browser's print-to-PDF; `qualityRiskHtml` is the one combined Quality & Risk
  report. "Rewrite with model" works only on wording; a figure change is refused.
- F46 limits are enforced by the organisation's plan API (`createStore({ planApi })`,
  remote mode only). `plan: 'free'` is a test-only path. The local and
  single-file builds are unlimited by design (commit e56d330, `test:plan-api`).

## PRD v1.3.3 gap closure (1 Oct 2026)

Twelve work packages closed the gaps between the PRD v1.3.3 master table and the
code. What changed and where (numbering follows the gap-closure plan; each area
has its own suite, listed in `docs/TESTS.md`):

- WP1 analysis/quality: float diagnostics (`quality/floatDiag.js`,
  `FloatDiagnostics.jsx`), score trend over saved versions (`quality/trend.js`,
  scored like the portfolio), DCMA 14, metric library and scorecard changes
  (`dcma14.js`, `metrics.js`, `scorecard.js`).
- WP2 io: P6 XML and MSP XML writers (above); `io/schedOptions.js` reads the P6
  scheduling options and picks the subject project, shared by the XER importer
  (`io/xer.js`) and the analysis CPM (`analysis/parity/network.js`);
  `io/importTemplates.js` builds the blank import templates (schedule, estimates,
  risks, EoT, benchmarks, contract); `projects/sourceXer.js` keeps the imported
  XER with its version (zlib + base64 record `source-xer`, not carried forward,
  size-guarded) so parity survives a reload; `projects/parentMatch.js` proposes
  the parent project of an import by activity-ID overlap.
- WP3 server: records gate (`server/records.mjs`: a write to a library project
  needs a plan row, not archived, not read-only, else HTTP 402 with an
  `entitlement_*` code, audited), plan rules (`server/plans.mjs`,
  `analysis/reports/plan.js`: archive allowance per week in the account time zone,
  read-only beyond the limit, `plan_tier` and `code` on `plan_audit`, migration
  010), append-only `audit_log` (`server/audit.mjs`, migration 011, `POST/GET
  /api/orgs/:org/audit`, app side `projects/auditLog.js` `logAudit`, local rows
  migrate up once), server PDF route (`server/pdf.mjs`).
- WP4 Monte Carlo: typed-array CPM kernel (`risk/cpmKernel.js`, equal to
  `solveCPM` for dates and critical set, falls back for LOE / ALAP / fractional
  durations / resource-levelled runs) and forward-only hour kernel
  (`risk/hourKernel.js`); runs are cut into blocks of 250 iterations
  (`BLOCK` in `risk/mc.js`) with one seeded stream per block (`sample.js`
  `blockSeed`), so results do not depend on the worker count; Web Worker pool
  with an inline fallback for file:// (`risk/mcPool.js`, `mcWorkerCore.js`,
  `mc.worker.js`); streaming aggregation; iterations 100 to 100,000, default
  10,000. Seed note: block 0 keeps the plain seed, so a run of 250 iterations or
  fewer draws exactly as before, but iteration 251 onward now comes from per-block
  streams, so the same seed over more than 250 iterations gives different draws
  (and slightly different P-values) than versions before this change.
- WP5 risk register: 16 rule generators in `proposeRisks` (`risk/register.js`:
  near-critical, constrained milestone, deadline squeeze, resource conflict,
  missing resources, drag, DCMA, high float, long duration, open end, large lag,
  calendar mismatch, merge hub, fan-out, overlap link, critical density); nothing
  enters the register until accepted.
- WP6 time-cost: the run refuses when the indirect rate or end milestone is blank,
  and stops at step 0 when the longest path differs from the file's P6
  `driving_path_flag` set (`timecost/crash.js`, `model.js` `p6DrivingOf`, parity
  gate for imported P6 files); coverage of the driving-path duration; deadline
  step; setup keyed on the library project id (`timecost/model.js`).
- WP7 forensics: marine spread days per revision (`forensics/spread.js`), revision
  model, compare / diff, monthly metrics and trend rework, print page
  (`forensics/print.js`), contract calendar from the project (above).
- WP8 reports: one combined Quality & Risk report (`reports/pack.js`
  `qualityRiskHtml`), cover page and templates per project / recipient
  (`reports/cover.js`), inline-SVG charts (`reports/charts.js`), LD share per
  activity (`reports/ldShare.js`), report exports logged to the audit trail
  (`reports/audit.js`), server PDF via `Reports.jsx`.
- WP9 cleanse: the rule set of `quality/cleanse.js` (open ends, leads, lags over
  5 wd, hard to soft constraints, high float, high duration split, redundant and
  reverse links, negative float report), identity-stamped ISO change log,
  revision label, writes a new store version (`test:cleanse-rules`).
- WP10 LD / cost / weather (risk): per-operation weather windows with the month of
  each operation's own start, LD and standby exposure, cost risk with the
  indirect-cost rate, and the risk views (`risk/weather.js`, `exposure.js`,
  `jcl.js`, `views/analysis/risk/`).
- WP11 AI risk identification (US-RR01) and this refresh: the "Identify risks"
  analysis preset (`agent/analysisTools.js`: `identifyRisks`, `answerRisksWithModel`,
  `acceptRiskRows`, `riskHistoryFrom`; `agent/brain.js` `scopeLessons`). Rules
  first (`proposeRisks`), then history on the same scope (accepted lessons,
  earlier register decisions across versions, DCMA and drag findings), then, only
  when a model provider is ready, extra rows and rewordings from the model. The
  model's reply is parsed and checked by rules (activities must exist, probability
  a fraction 0..1, O <= ML <= P, no repeat of a rule row, a rewording must keep the
  activity ids); its figures are shown as suggestions and applied only when the
  planner takes them; nothing is written until Accept (`acceptRiskRows` re-validates
  with `validateRisk`). With no model the answer is deterministic and says so.
- WP12 wiring: state/*, App.jsx, Parity / ImportPreview / Portfolio / Compare
  views, Gantt settings and the package scripts that tie the above together.

Still open after the gap closure:
- Actual Dates solver branch: the option is read and shown (`io/schedOptions.js`,
  `analysis/parity/timeCpm.js` header), but the solver runs it as retained logic.
- Reference XER parity gate: needs the reference files (external data).
- Fuse equality for PMR (external reference results).
- Hindcast data for weather windows (the owner supplies the source).
- IBR / PMR audit report specification.
- Submitter portal.
- Responsible-party filter.
- MIP 3.5 recast (labelled in the references, not implemented).

## Engine float on non-continuous calendars (fixed 2 Oct 2026)

Resolves the open item "Engine critical flag on non-continuous calendars (confirmed 1 Oct 2026)".

- What was wrong: `solveCPM` kept early starts unsnapped on the day grid (a successor of an
  activity that ends on a Friday has ES = Saturday while it really starts Monday) and measured
  total float as `LS - ES` in elapsed grid days. On a Mon-Fri calendar a weekend between two
  activities therefore showed as 2 days of float: the chain A -> B -> C (5 wd each, FS, one
  calendar) came out TF 0 / 2 / 2 with only A critical. P6 and Spider Project measure float in
  working time of the activity's own calendar: TF 0 / 0 / 0, all three critical.
- The fix (smallest root change): `engine.js` gains two private helpers, `wdAt` (working days of
  a calendar before day t, continued one-per-day off the grid) and `floatWd(cal, from, to)`,
  and the three places that set `TF` in `solveCPM` (not-started `LS - ES`, ALAP re-placement,
  in-progress `LF - EF`) use them. `critical` is still `TF <= 0`, so it follows. Nothing else in
  the engine moves: ES / EF / S / F / LS / LF / RS / REM, AIRL placement, `makeOrder` LST / LFT /
  ES / MTS, the drag figures and every continuous-calendar result are byte-identical (on a
  calendar where every day works `wdAt(t) = t`, so working-day float is the elapsed float).
  The Monte Carlo typed-array kernel (`analysis/risk/cpmKernel.js`) takes the same change for its
  critical flag, so it still equals `solveCPM`.
- Readers that converted the old elapsed float to working days themselves were corrected so they
  do not convert twice: `analysis/risk/register.js` (`tfWd`) and `analysis/risk/sensitivity.js`
  (`pathTable`, `nearCritical`). The Gantt float layers (`analysis/gantt/layers.js`,
  `state/ganttView.js`): the "finish float" kind counts working days, and the float tail is drawn
  in calendar time (`floatSpan`), so a 3 wd float across a weekend is a 5-day tail.
  `analysis/quality/*`, `forensics/rev.js`, the parity CPM and the minute CPM already measured
  working-day float and are untouched.
- Test first: `npm run test:cpm-float-calendars` (CI step added, `docs/TESTS.md`): the reported
  chain, a 7-day / Mon-Fri mix, a parallel branch with 3 wd of real float over a weekend,
  SS / FF / SF links, a lag across a weekend, holidays, Riverside, the kernel against
  `solveCPM`, and golden hashes taken from the old engine for j30, j120, the drag figures and
  random 7-day networks (CPM fields and rule orders) and for every date of Mon-Fri networks.
  It failed 15 checks before the fix and passes all 41 now.
- Assertions that encoded the old numbers were updated with a comment: `test-agent.mjs`
  (critical-density items 12 -> 15) and `test-progress.mjs` (construction float sum 233 -> 157;
  the dates in the same fingerprint are unchanged). `test-crash.mjs` and `test-tia.mjs` guarded
  "engine.js has no changes" with git; they now call `scripts/engineGuard.mjs`, which allows only
  the float lines above (identical to the old guard once the fix is committed).
- Riverside Depot (tutorial project), before -> after. Critical: 12 -> 15 (A3, A12 and A23 join;
  A1 A2 A4 A7 A9 A14 A16 A17 A24 A27 A29 A30 stay). Total float in wd, before -> after:
  A3 2 -> 0, A5 6 -> 4, A6 14 -> 10, A12 2 -> 0. All 30 (before -> after, `*` = critical):
  A1 0* A2 0* A3 2 -> 0* A4 0* A5 6 -> 4 A6 14 -> 10 A7 0* A8 6 -> 4 A9 0* A10 6 -> 4
  A11 16 -> 10 A12 2 -> 0* A13 6 -> 4 A14 0* A15 6 -> 4 A16 0* A17 0* A18 7 -> 5 A19 33 -> 23
  A20 26 -> 18 A21 29 -> 21 A22 27 -> 19 A23 2 -> 0* A24 0* A25 18 -> 12 A26 3 -> 1
  A27 0* A28 24 -> 18 A29 0* A30 0*; reproduce with `E.solveCPM(E.buildConstruction()).TF`.
  Makespan (129 grid days, 93 wd) is unchanged. Priority orders LST, LFT, ES, MTS are identical; SLK
  (sorted by TF) differs, because A3 / A12 / A23 now tie with the critical set. Seeded
  `createOptimizer` results on Riverside are identical.
- Side effect to know: ARCL's `slk` feature (`engine/arcl.js` `extractFeatures`, `1 - TF / makespan`)
  reads TF, so seeded ARCL runs on non-continuous-calendar datasets can differ (Manufacturing demo,
  600 iterations: seed 7 goes 33 -> 32, seed 12 stays 32 with sum of finishes 404 -> 402;
  Riverside and Surgery are identical). `test:arcl` is green.
- Still true: free float (`analysis/gantt/layers.js` `freeFloats`) was already in working days
  of the successor's calendar; for the last activity it equals TF, which is now correct.
  Float on mixed-calendar links is measured in the activity's own calendar, as in Spider
  (the engine port notes that this is unverified against a Spider export with several calendars).

## Spider minute CPM (roadmap steps 1 and 2, 2 Oct 2026)

Owner decision (2 Oct 2026): SchedMate's schedule maths must be mathematically correct like P6
and Spider Project (leaning to Spider / SDPM); AIRL and the chat agent stay as they are. This is
steps 1 and 2 of the Spider engine roadmap (SPIDER_ALGO notes, section 8 "Suggested order"). The
day-grid engine (`engine.js` `solveCPM`, `airl`, the optimizers) is untouched.

- One CPM for the analysis layers: `analysis/parity/timeCpm.js` `solveTimeCpm` is still the
  single entry point. With `net.options.profile === 'spider'` it runs `solveSpiderCpm` (same file,
  same `WorkCalendar`, `startAt` / `finishAt` boundary convention, `prepared()` order); every other
  net runs the P6 code exactly as before (`test:cpm-minutes`, `test:parity`, `test:xer` green). The
  Spider pass is a separate function because Spider's maths differs from P6's in places that
  cannot be switched with a flag without touching P6 parity (milestone settle, lag calendar on the
  backward pass, late start, FinDir, hammock, free float); it is the line-by-line port of the
  reference engine (`cpm_spider.py run_cpm_engine`) on minutes.
- What the Spider import keeps: `spiderToProject` puts `meta.spiderCal` on the result
  (`readSpiderCalendarModel`): `weeks` (hours and, per Mon-first weekday, the intra-day intervals
  from `days[]`, DayNumber 1 = Sunday; a weekday without `days` rows works one block of its hours
  from 08:00, 24 h from 00:00), `calendars` (week, MeanWorkDay, exceptions with
  `{ start, fin, weekCode, repeat: { n, unit } }`; `calendarsExcepts` and `ContentCodes` unioned
  once; `f_IsRisk = Yes` dropped; blank week `0` = closed; part-day boundaries applied to whole
  days with a warning), `resources` (resource code -> calendar), `assigns` (activity -> resource
  codes) and `defaultCal` (obsCont Calen). Each day-grid activity also carries `spider.calen`.
  Repeats: Year / Month / Week / Day / Hour, Feb 29 -> Feb 28, month ends clipped (`addSpiderPeriod`).
- Effective calendar rule: an activity is measured in its own calendar AND the calendar of every
  assigned resource (`assigns[].ResCode` -> `resources[].Calen`); a resource without a Calen
  restricts nothing [H]. 8-12 + 13-17 on `5D_8H` with a resource calendar 8-16 gives 7 h per working
  day. DurPlan (hours), all four dates, total float, free float and the critical flag are counted
  in that calendar; `calMeta[id].hoursPerDay` is its mean working day (7, not 8). A link lag stays in
  the LINK calendar (`Calen`, default the project calendar): Hour as is, Day x that calendar's
  MeanWorkDay, `% of volume` / `Unit of volume` from the DurPlan / VolPlan of the predecessor (FS,
  SS) or the successor (FF, SF). If the calendars never overlap the activity calendar is used alone
  with a warning.
- Hammock (DPH `Hammock`): kept as a task of type `hammock`, never drives (`prepared()` leaves its
  links out of the passes, like LOE). ES = earliest FS / SS predecessor date, EF = latest FF / SF
  predecessor date; LS / LF from the predecessors' late dates the same way; TF = W(LS) - W(ES);
  the project finish ignores it. Links out of a hammock are not used. [H] several predecessors on
  one side take min (start) / max (finish); [H] its free float is counted in the plain calendar of
  the activity, not the effective one (one export: 91 h, not 80 h).
- StartDir / FinDir on the minute CPM: StartDir -> `CS_MSOA`, an early-start floor on the working
  time (a Saturday rolls to Monday 08:00); FinDir -> `CS_MEOB`, a late-finish ceiling that rolls
  back to the last working instant, soft: early dates do not move, a ceiling the logic cannot meet
  shows as negative float (`TF` is signed, critical = TF <= 0). Milestones stay at the
  constraining instant; only an instant strictly inside non-working time rolls (forward on the
  forward pass, backward on the backward pass).
- StartDir / FinDir on the day grid (`spiderToProject`): no more synthetic `__day0` anchor with FS
  lags. StartDir -> SNET on its calendar day, FinDir -> FNLT on the exclusive finish day (a FinDir
  at or after 08:00 + the calendar's hours counts the day as available). The day-grid results that
  `test:spider` pins are identical (1km road 16/17, bridge 35/36, the 98-activity sample 53/98
  starts within 1 d, makespans 32 / 173 / 341 d, before and after).
- `networkFromSpider(spiderJsonOrText, { unit })` (`analysis/parity/network.js`) builds the net
  (skips the virtual `00Str` / `00Fin`, Switch / Trigger and links with `f_UseInSched <> Yes`, so
  resource-dependency links do not enter the logic) and keeps what Spider exported on
  `task.spider` for the gate. `analysisDates({ source: { spider } })` reads it. Nothing in the app
  stores the raw Spider file yet (see open items).
- Tests: `npm run test:spider-minute-cpm` (CI step, `docs/TESTS.md`). Synthetic Spider JSON built
  in the test with hand-computed moments (2024-01-01 is a Monday); it failed 28 checks before the
  code existed. The optional gate reads real exports from `AIRL_SPIDER_DIR` (keys
  `spider-client-a..f` in `scripts/fixtures.local.json` or the JSON file `AIRL_SPIDER_MAP`, the full `ProjTabJSONExport` files, not the
  reduced "normalised" copies, which carry no calendars) and skips otherwise. Tolerance 0.5 h.
- Match against what Spider exported, activities where the quantity agrees (before = the old path,
  `spiderToProject` -> `networkFromProject` -> `solveTimeCpm`; after = `networkFromSpider`):

  | key | N before / after | ES | EF | LS | LF | TF | FF | critical |
  |---|---|---|---|---|---|---|---|---|
  | a | 17 / 17 | 1 -> 17 | 1 -> 17 | 2 -> 17 | 1 -> 17 | 4 -> 17 | n/a -> 17 | 8 -> 17 |
  | b | 36 / 36 | 5 -> 36 | 4 -> 36 | 2 -> 36 | 1 -> 36 | 10 -> 36 | n/a -> 36 | 36 -> 36 |
  | c | 5 / 5 | 5 -> 5 | 5 -> 5 | 5 -> 5 | 5 -> 5 | 5 -> 5 | n/a -> 5 | 5 -> 5 |
  | d | 3 / 3 | 3 -> 3 | 0 -> 3 | 3 -> 3 | 0 -> 3 | 3 -> 3 | n/a -> 3 | 3 -> 3 |
  | e | 98 / 99 | 33 -> 99 | 1 -> 99 | 5 -> 99 | 2 -> 99 | 14 -> 99 | n/a -> 99 | 98 -> 99 |
  | f | 13 / 11 | 13 -> 11 | 13 -> 11 | 12 -> 11 | 12 -> 11 | 13 -> 11 | n/a -> 11 | 13 -> 11 |

  (a = road with volume lags and a 6-day calendar, b = bridge with Day lags and holidays, c = five
  activities with SS / FF, d = no links, e = the 99-activity project with lunch shifts, resource
  calendars, a hammock, 29 StartDir and a collective-vacation exception, f = 11 activities + the
  two virtual ones. "Before" had no FF and counted the virtual activities in f; the hammock was
  skipped in e.) The `_withCPD` exports of a, b, d, e score 100 % as well. A Spider file that is not
  a CPM baseline (a levelled "Bridge 5" export) scores low, as the notes say.
- Remaining gaps, from the roadmap: step 3, the hours + days float set for the screens
  (`ReservD` = hours / MeanWorkDay of the effective calendar, finish float, per-link free float
  for the Gantt layers) is computed in the solver (`TF`, `FF`, hours via `unit`) but no screen
  reads it from a Spider source yet; step 4, extend `test:spider` itself into the golden gate (the
  new suite already scores ES / EF / LS / LF / TF / FF / critical per export, this is the same
  gate in a second place); step 5, drag in hours on the minute CPM (removal drag, cap at the
  duration) and RSC removal-with-releveling; step 6, the RSC kernel on minutes: DONE, see
  'Spider resource-constrained scheduling' below (the rule is a serial priority list, not event candidates).
  Also open: wiring the raw Spider JSON into the app (`this._custom.spider` -> `ctx.source.spider`,
  stored version, so Validation / Gantt layers use `analysisDates` for Spider files), seconds
  resolution is available (`unit: 1000`) but the volume lags are rounded to the unit, resource
  calendars are used by the Spider levelling (`spiderRsc.js`) but not by the day-grid AIRL,
  multi-resources / skill pools do not feed the effective calendar, `Switch` / `Trigger` are left out, the Spider "super reserve" / flex and
  `f_ReservNumDays` are not computed.
- [H] items to confirm against more exports: resource without Calen restricts nothing; hammock
  with several predecessors on a side (min / max) and its free float in the plain calendar; FinDir
  evidence is one Spider export (and a synthetic test), the Sunday roll-back is verified there;
  exceptions repeat forward from their first date only (as the reference engine does); the
  project duration Spider prints for the 99-activity sample (1816 h) is not elapsed working time
  on the project calendar (1910 h) and is not reproduced.

## Spider resource-constrained scheduling (roadmap step 6, 2 Oct 2026)

Owner decision unchanged: SchedMate's maths follows P6 and Spider (SDPM); AIRL, `engine.js`
`airl()` / `createOptimizer` and the chat agent stay as they are (day-grid results identical, the
only shared file touched is `analysis/parity/network.js`, additively). New file:
`src/analysis/parity/spiderRsc.js`; suite `npm run test:spider-rsc` (CI step, `docs/TESTS.md`);
optional gate keys `spider-rsc-a..q` (`fixtures.mjs`: `spiderRscFixture`, `SPIDER_RSC_KEYS`).

**Result.** All 17 owner RSC exports (6 projects, Advance, Optimization Plus, `_withCPD`) are
reproduced on every start and finish within 0.5 h: 17/17, 17/17, 3/3, 3/3, 5/5, 5/5, 11/11, 11/11,
98/98 (hammock too), 98/98, 36/36, 36/36, 36/36, 17/17, 36/36, 3/3, 98/98. At second resolution
(`unit: 1000`) the 99-activity and the bridge exports are exact to the second, the road within 2 s
(fractional-hour durations rounded to whole seconds). Before = the day-grid AIRL levelling of the
imported project (starts within 1 day): 14/17, 8/17, 2/3, 2/3, 5/5, 5/5, 7/13, 7/13, 54/98, 54/98,
2/36, 29/38, 28/36, 15/17, 2/36, 3/3, 54/98. The reference Python kernel of the notes (unmodified,
30 min): road 17/17, easy 3/3 start 2/3 finish, Duration Adjustment 3/5 + 0, the 11-activity sample 5/11 + 0, bridge
4/36, the 99-activity sample 50/98 + 38/98, road Optimization Plus 5/17. Generated resource dependencies equal
Spider's exactly (road Advance and Optimization Plus 5/5 against the `(with resource dependencies)`
files, 99-activity sample 5/5, 11-activity sample 4/4, bridge 12/12, bridge Optimization Plus 2/2); delay reasons: the named
resource and the delay in days 100 % (except the one Duration Adjustment activity below), the
driving predecessor of an undelayed activity 100 %; the skill-pool member chosen equals the
resource Spider lists for the activity 7/7.

**Rules SETTLED by the data** (each is pinned by `test:spider-rsc`, the gate shows the evidence):
1. Scheme: serial priority list with the earliest resource-feasible start, NOT a time-driven
   (non-delay) scheme. The 99-activity sample (a 12-unit resource of capacity 40) forces it: the
   earlier-ready, lower-priority activity P1F is held back until the three Prior-100000 activities
   that become ready two days later are placed; the time-driven kernel gets 54/98, the serial one 98/98.
2. The search for the start is event driven: jump to the finish of the earliest-finishing active
   occupant that blocks (never earlier), the start rolls to the next shift, the finish stays at shift
   end (11-activity, easy and Duration Adjustment samples). A milestone stays at the constraining instant.
3. Resource calendars in levelling = the effective calendar of the CPM step (activity AND resource
   calendars, lunch shifts): the 99-activity sample 98/98, where 24 activities use 8-16 resources on an 8-12 + 13-17 calendar.
4. Demand = `Number x Load / 100`; capacity = the resource `Number` (not `NumPlan` / `NumCur`: bridge
   with `NumCur` 1/36, the Bridge 5 export with `NumPlan` 6/36); `f_UseInSched = No` = not levelled;
   a crew (`resourcesMults`) expands to its members; a skill pool takes the first allowed member that
   fits the whole duration, members the activity is assigned to first (road 7/7).
5. Priority key = [priority field, -Prior, shorter duration, total float, order]. Prior breaks ties
   of the field; it does NOT outrank it (Prior first: the 11-activity sample 3/11) and is NOT propagated to
   predecessors (the owner board F18 says effective = max(own, successors): the bridge
   `_withCPD` export, which carries Prior 5 / 10 on its tail activities and the same schedule as the
   one without, is 1/36 with propagation and 36/36 without).
6. Field values: CPM of the logic network PLUS the resource dependencies the file already carries
   (`f_ResourLink = Yes`, `f_UseInSched = No`: the late start of a levelled project is resource-aware):
   bridge Advance, 36/36 only this way (1/36 from the logic network alone).
7. The hammock takes no resource and never drives; its dates come from the levelled predecessors
   (the 99-activity sample's hammock exact). The delay reason names the BINDING jump; when several resources block
   at once Spider names the scarcest one (smallest capacity, then demand order: road stb `bld` over
   `grd`, road rds `bl1` over `trc`); a logic-driven start names the link that fixes it.
8. Optimization Plus: on identical data it equals Advance for 4 of 5 comparable projects (the 99- and 11-activity,
   easy and Duration Adjustment samples); the road differs (332.92 h -> 317.14 h, -4.7 %) and is exactly
   the schedule of the priority field `alapStart` (17/17). The bridge pair (2135 h -> 1823 h, -14.6 %) is
   NOT an Advance / Optimization Plus pair: the Optimization Plus export has Prep capacity 8 (not 4)
   and Prior 1 on one activity; the plain kernel reproduces it 36/36. So the exports show no search
   beyond the kernel.

**What SchedMate offers.** `solveSpiderRsc(net, model, { field, direction, resourceDependencies })`
(default field `start` = Start [ALAP], ascending); `levelSpider(json)`; `rscDrag`;
`bestOfDispatchVariants` = the shortest project over {start, alapStart, asapStart, alapFinish,
asapFinish} x {asc, desc}, ties by that order, clearly SchedMate's own, deterministic: road 317.13 h
(Spider's Optimization Plus 317.14), never longer than Spider's Advance; bridge 2135 -> 2050 h on the
Advance data. `occupancy: 'work' | 'span'` (an occupant books its working segments or its whole
span) gives identical results on every export.

**NOT settled (precisely what is missing).**
- The priority field is a Spider run option stored in no export. Found by reproduction: `start`
  (ES ascending; with the file's dependencies) reproduces road Advance, easy, Duration Adjustment,
  the 11- and 99-activity samples, bridge (Advance and Optimization Plus) and the `_withCPD` bridge / 99-activity / easy;
  `alapStart` reproduces road Optimization Plus, the 99- and 11-activity samples, easy, Duration Adjustment (not the
  Advance road or the bridge); the road `_withCPD` export needs `asapFinish` descending (a brr-before-trs
  tie the other road exports break the other way). The default `start` is a choice. A Spider export
  that records the run options (or the same project exported after each field) would settle it.
- The Bridge 5 export is 36/36 only with the file's exported AlapStart (`exportedAlapStart`, the
  state of an earlier levelling); 32/36 from the logic network. The levelled state that fed Spider's
  priority is not in the file; the Bridge Advance run needs the resource dependencies of an earlier
  run in its priority state (see 6) and the CPM baseline alone does not reach it. What would settle
  it: the same project exported before any levelling and after one.
- Tie order after field and Prior: shorter duration first, smaller total float, then file order are
  all consistent; the data only discriminates on the road (trs before brr): `dur` ascending, file order
  and `TF` descending all fit, code order and `TF` ascending do not. Chosen: `dur` ascending.
- Duration Adjustment (`f_Adjusted`): the RSC export carries the adjusted duration (activity 2: 64 h in
  the CPM export, 24 h after levelling) and the kernel reproduces it 5/5 with it, but the rule that
  chose 24 h is not derivable from one sample (total assigned work on the one resource is then gapless,
  40 + 40 + 24 + 40 = 144 h = the project duration, a hypothesis only). Spider counts that activity's
  "8 days" delay from the logic start with the unadjusted 64 h; SchedMate says 3 days.
- RSC drag (`f_DRAGH`) = removal + full re-levelling is implemented, and it equals Spider on the 99-activity
  sample 7/7 and the 3-activity sample 2/2, but only 5/13 on the road and 16/29 on the bridge (Spider's bridge
  values include negative drags on non-critical activities and critical ones below the duration,
  e.g. 9.1.1: 46.67 h, SchedMate 156.67 h). No priority variant, with or without the file's
  dependencies, nor a state carried from one removal to the next, reproduces them; the export does not
  say what Spider re-levelled with. Drag can exceed the duration (pinned by a hand-computed test) and be negative.
- Spider's Optimization / Optimization Plus search itself, and `Standard`, `Optimization`,
  `Previous version`: nothing in an export separates them (item 8).
- Not modelled: duration from workload / productivity when resources change (pool durations
  `adjusted_duration_hours` of the reference kernel are not needed by any export), variable load,
  split / interruptible activities, teams, materials, `Switch` / `Trigger`.

## Verification status (all green at handoff)

v1.1.0 (2026-09-24): all 9 `npm run test:*` suites, `npm run build`, and both
Playwright UI scripts pass. 2026-09-29: all 14 `test:*` suites (including
`test:analysis`, `test:parity`, `test:xml`) and `npm run build` pass. The
original 2026-07-12 notes follow.


- `npm run test:engine`: 9/9 self-tests; j30 memetic search = 43 (proven
  optimum); j12051_2 stored order replays 227 d, audit clean.
- `npm run test:agent`: 22 checks — intent parsing (50% piling → A7/A8,
  9d→14d rounding), lag-per-edge, delay→phase scoping, weather default 5d,
  apply+replan, original-project immutability, queries, structural
  add-between (A14 re-pointed to new node), remove-with-bridge
  (A26 inherits A24's preds), DCMA 11 checks (construction: 8 pass /
  3 warn / 0 fail), milestones exempt.
- Playwright drives (scratchpad scripts, not committed): tour, Level,
  Optimize (construction 93→optimized; j12051_2 → 226 d ✓ shown in the
  reference card), Gantt both views, WBS collapse, splitter, Drag Lab
  fig1 (+3d on A and B), Data, Validation, agent chat end-to-end
  (proposal→accept 93→98wd, structural insert/remove, DCMA from chat,
  updates feed) — zero page errors.

## Continuing locally

1. Double-click `start.bat` (or `cd app && npm install && npm run dev`)
   → http://localhost:33033. Use `stop.bat` to free the port.
2. Optional model: MODEL card on the Agent tab. Ollama needs
   `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`; 9router / andalai /
   OpenRouter / LM Studio take a base URL + model id (+ key). Default model tag is
   **`scheduling-agent-3b`** (fine-tuned from the Scheduling Agents QLoRA
   pipeline). Fallback: `scheduling-agent`, then first installed tag.
   Note: `E:\Scheduling Agents` may be empty on disk — restore that tree
   if you need the original Python `#` / intent sources; PlanLab videos
   + AIRL `agent.js` remain the live contract.
3. Remote: private GitHub repo `yraveragework/yraverageSchedMate`
   (`origin`, pushed 2026-09-25). CI (`.github/workflows/test.yml`) runs on
   every push to `main`. History was rewritten before the first push to
   remove client names; a pre-rewrite bundle is kept outside the repo at
   `E:\devSchedule\_backup\` and must never be pushed.


## Sensible next steps

The 2026-09-24 list is done (2026-09-28): crews from chat, scenarios that
survive a reload, crash advice with money, and a persisted updates feed
(chat was already persisted by the session store). The PRD's open questions
are decided and the Agent v2 plan is ticked off. Nothing is in flight.
Ideas that were deliberately not started:

- Scenario sharing (export/import a scenario file). Scenarios are local to
  this browser, per project + version, last 10 kept.
- The LLM tool (`propose_edits`) has no crew or crash operation; the model
  path still resolves crew wording through agent.js, so the rules decide.
- Map / POAP / time-location views need chainage geometry the datasets lack.
