# Solvarium (repo SchedMate_AIRLSchedulingEngine) — project context

Production implementation lives in `app/` (Vite + React 18, plain JS/JSX).
`project/` + `chats/` are the original Claude Design handoff bundle (reference
only — do not edit). Full session history and decisions: `HANDOFF.md`.

## Commands

Windows (project root):
- `start.bat` — `npm install` if needed, then `npm run dev` on port 33033
- `stop.bat` — kill whatever is listening on port 33033

From `app/`:
- `npm install` then `npm run dev` → http://localhost:33033 (port is pinned)
- `npm run build` → `dist/`
- `npm run test:engine` — engine self-tests + j30 optimum (=43) + j12051_2
  stored order replay (=227 d). Must stay green.
- `npm run test:agent` — agent pipeline: intent parsing, scoping, proposal
  edits, apply+replan, structural add/remove, crews from chat, crash advice,
  DCMA suite (exactly 13 checks), accuracy benchmark (rule parser must pass
  every `evalset.js` case), normalizeArgs coercions, grounding, Anthropic
  wire format, and the model-setup server (keys hidden, blank keeps,
  disconnect clears, unknown provider 400, cross-site 403).
  Must stay green.
- `npm run test:agent-sessions` — session store, task presets (every preset
  must parse on the construction project), knowledge network and lessons.
- `npm run test:cpm-float-calendars` — total float / critical flag are WORKING days of
  the activity's own calendar (P6 / Spider maths), never elapsed grid days; byte-identical
  results on continuous calendars. Must stay green.
- `npm run test:spider-minute-cpm` — Spider's CPM on the minute CPM (`networkFromSpider` +
  `solveTimeCpm`, profile `spider`): effective calendar (activity AND assigned-resource calendars,
  lunch shifts), link-calendar lags, non-driving hammock, StartDir floor / FinDir ceiling, SF free
  float, milestone settle. Synthetic Spider JSON with hand-computed moments; the gate against the
  owner's real Spider exports reads `AIRL_SPIDER_DIR` + `fixtures.local.json` keys `spider-client-a..f`
  and SKIPS without them. Must stay green.
- `npm run test:spider-golden` — the Spider golden gate: activity DRAG in hours on the Spider minute CPM
  (`analysis/parity/spiderDrag.js` `computeSpiderDrag`: removal drag, signed, uncapped, drag calendar
  activity / project / 24 h, volume lags scale with their reference, f_Adjusted stretch), project duration =
  working time with an activity executing, finish float, cost roll-up (`spiderProject.js`). Synthetic
  hand-computed networks run in CI; against the owner's exports (`AIRL_SPIDER_DIR`, keys `spider-client-a..f`
  and `-cpd` twins) it prints a match table and FAILS below 100 % on a CPM export. Must stay green.
- `npm run test:spider-floats` — the complete Spider float set (total / finish / free / super / flex in hours and days, negative
  families, criticality, calendar days, project / WBS duration as the union of working time), the Spider source kept on the project
  (`project.spiderSource`, cloned by versions, dropped by the scenario store) and `spiderAnalysis(project)`. Synthetic hand-computed cases
  plus the optional gate on the owner's real exports (`AIRL_SPIDER_DIR`, keys `SPIDER_FLOAT_KEYS` in `scripts/fixtures.mjs`: CPM exports
  and resource-constrained exports on their own levelled dates); skips without them. Must stay green.
- `npm run test:spider-rsc` — Spider's resource-constrained scheduling (RSC Advance) on the minute CPM
  (`analysis/parity/spiderRsc.js`): serial priority-list scheme, earliest resource-feasible start by
  event jumps to the blocker's finish, effective calendars (resource calendars) in levelling, demand
  `Number x Load / 100`, crews, skill pools, generated finish-to-start resource dependencies with blocker
  and delay reason, hammocks non-driving, RSC drag (removal + re-levelling), and the explicit
  `bestOfDispatchVariants`. Synthetic hand-computed cases run in CI; the gate on the owner's RSC exports
  reads `AIRL_SPIDER_DIR` + keys `spider-rsc-a..q` and SKIPS without them. Must stay green.
- `npm run test:spider-avail` — F57 availability periods in the Spider leveller (hand-computed 5 -> 3 mid-project, weekly repeat, raised Number): `spiderRsc.js` `capacityAt`, the Optimization verifier and the day-grid overloads read the period Number; synthetic only. Must stay green.
- `npm run test:spider-matfund` — F59 stock balance and F64 funding inside the Spider leveller (F18 flags Level materials / Level funding, opt-in): `limitUse.js` turns them into cumulative `opts.limits`, `spiderRsc.js` holds back the consumer that would overdraw (hand-computed delivery, fund tranches, kit sets), a never-replenished balance warns (`run.limitWarnings`); synthetic only. Must stay green.
- `npm run test:prev-version` — Previous version levelling method (RCS-009): F18 version select (other versions of the open project), `logic/prevVersion.js`, Spider RSC `opts.previous` and the day-grid F18b `previousVersion` option; a missing version aborts as `prevVersionMissing`; Advanced on the day grid. Hand-computed, no real-export check.
- `npm run test:spider-app` — the Spider minute engine inside the app (pure logic, no DOM): the reduced source keeps the resource
  model, `io/spiderEdit.js` (edits of the day-grid project carried into the Spider source: duration, lag, links, activity add / remove,
  capacity, demand, calendar, name, SNET / FNLT; any other constraint and a crew demand are reported and keep the project stale),
  `analysis/parity/spiderLevel.js` (RSC run, delay reasons, generated dependencies, RC float, day-grid adapter, RSC drag),
  `spiderParity.js` (the parity card: CPM and levelled-export modes), `analysis/gantt/spiderCols.js`, `projects/spiderCalc.js` (the
  profile record carried by every version). The optional gate on the owner's exports (`AIRL_SPIDER_DIR`) scores the parity card
  at 100 %, edits through the source against edits of the full file, and the levelled-export parity (17 / 17). Must stay green.
- `node scripts/test-spider-ui.mjs` — Playwright smoke on a SYNTHETIC Spider JSON built in the test: calculation profile (chip, Search
  settings, version properties, KPI stamp), Gantt columns (hours / days, chooser, header sort, minute dates), Spider RSC from the Level
  menu, parity card, Dashboard, edits that keep the source live (Data tab, agent), the stale notice and its fix, reload and Save version.
- `npm run test:spider-app` — the Spider engine inside the app, pure logic: edits that keep the Spider source live, the RSC run and its day-grid adapter (usage counts crew members and
  the skill-pool member picked), variable load (counted, warned), versions saved before the resource columns / fingerprint (`migrateSpiderSource`), RSC drag off the UI thread (worker pool and
  16 ms slices give the one-go numbers; Cancel), the parity card model, Gantt columns, the saved profile. Optional gate on the owner's exports. Must stay green.
- `npm run test:agent-spider` — the chat agent on a Spider project answers (when / critical / duration / zero float / float / drag / rc duration), grounds the model and states proposal and Accept
  numbers from the Spider CPM / RSC plan the Gantt shows (same cell formatters), says so when the Spider view is stale, and is byte-identical on every other project (golden hashes). Must stay green.
- `node scripts/test-spider-library-ui.mjs` — Projects "Project folders" shelf with a temporary folder of synthetic Spider JSON (writes and restores `app/library.local.json`): Open keeps the Spider
  source, the profile chip, the parity card; "+ My projects" keeps the source in the saved version.
- `npm run test:deploy` — the deploy kit (`deploy/`, `.github/workflows/deploy.yml`, `.dockerignore`): scripts parse, no secrets committed, compose / Caddy basic auth /
  workflow checked, `deploy/serve.mjs` in-process, and with a working Docker daemon the image is built and the container answers `/`, `/api/model-setup`, shows the commit stamp,
  keeps the keys volume across restarts and holds no `*.local.json` / client data (SKIPs that layer without Docker; `DEPLOY_TEST_DOCKER=0` skips it on purpose). Must stay green.
- `deploy/local.sh` (Windows `start-preview.bat`) — the built app on http://localhost:33033: Docker (same image and compose as the VPS) or `vite preview` without it.
- `npm run test:generative` — generative what-ifs (GEN-010..013, PlanLab / ALICE parity): `agent/generative.js` `applyIntent` per kind
  (add / scale a vessel or crew, resequence, swap, parallelise, change method, weather downtime) on the construction demo and a synthetic
  offshore T&I project with SIMOPS exclusion, hard logic always wins (no cycle, CPM solves), clarify cases, EN + ID parser
  (`resolveGenerativeIntent`; the 37 core cases untouched), scenario + comparison table from chat (fake app and headless harness), the model
  path (`generativeFromModel` validated by `applyIntent`), `workspace/logic/generate.js` `generateStrategies` (Pareto front finish vs cost,
  deterministic for a seed, budget, exclusion and time windows respected, off the page from 2,000 activities). Must stay green.
- Spider parity run suites (waves 1-3 and round 2; all in `npm test` through `ci-suites.mjs` FAST and in `test.yml`; `npm run <name>`, or `node scripts/<file>.mjs` from `app/`):
  CPM and options `test:sch002` (F19 direction, target, ASAP / ALAP), `test:sch003` (NLT, negative float), `test:sch005-013-007` (without floats, delay reason, report), `test:adjust-mostlikely`;
  levelling `test:spider-varload`, `test:hammock-min`, `test:teams-level`, `test:spider-interrupt`, `test:satellite`, `test:rcs-relprio`; cost and finance `test:npv-irr`, `test:funding-cashflow`, `test:cost-tables`, `test:res-periods`, `test:finmile`; editions and tables `test:edition-gating` (`-ui` runs against a dev server), `test:ref005`, `test:table-objects`;
  tables, portfolio, UI `test:compare-objects`, `test:portfolio-shared`, `test:portfolio-activity`, `test:table-generic`, `test:parity-structs`, `test:parity-structs-props`, `test:lob-balance`, `test:gantt-lowerpanes`, `test:window-commands`;
  scripts, reports, risk, export `test:script-cmds`, `test:rpt-parity`, `test:risk-parity`, `test:p2-scenarios`, `test:export-raster`; Spider app `test:spider-noleak` (no growth across edits), `test:spider-progress`; wave 4 `test:cpm-incr-prop` (incremental CPM), `test:dgrid` + `test:dgrid-ui` (day-grid backward / ALAP), `test:cmd-rega` + `test:cmd-regb` (command registry A-M / N-Z), `test:audit1-gaps`, `test:audit2-rows` (gap-audit evidence), `test:parity-robust` (fuzz of the importers and engines), `test:jsx-literals` + `test:i18n-parity-rows` (i18n guards), `test:edition-gating-ui`;
  probe packs (synthetic or `AIRL_SPIDER_DIR`, skip without) `test:probe-realexp`, `-cpmA`, `-cpmB`, `-rscB`, `-mode`, `-matcost`, `-v26`.
- Wall-clock and environment gates, CI only (`NOT_IN_CI` / own jobs, not in `npm test`): `test:nfr-gates` (golden hashes, TZ and locale, budgets, 5,000-activity Spider echo; `NFR_SLACK=3` on shared runners, `NFR_BUDGETS=off` to skip timing),
  `test:nfr-capacity` (100,000 activities, 10,000 resources, 1,000 user fields, 100 structures), `test:determinism-x` (6-cell OS x Node matrix in the `determinism` job), `test:nfr-journal`, `test:cpm-incremental`, `test:perf-subrows`, `node scripts/probe-parity.mjs`.
  `test:spider-app` can crash with 0xC0000005 on Node 24 / Windows under heavy parallel load (worker create / terminate churn); the stand-in pool `spider-drag-lib.mjs` leases threads, re-run if it still dies, and its 200 ms gap check is load-sensitive.
- `npm run test:whatsnew` — the What's new tour registry (`workspace/logic/whatsNew.js`: releases, entries, steps, Coming soon; every build-status board has an entry, no dead window / tab / testid, filter + search, seen marks with blocked storage, en/id keys, and the `scripts/whatsnew-add.mjs` helper on a temp copy). Must stay green. `node scripts/test-whatsnew-ui.mjs` (dev server, `UI_URL`; `VERIFY=1` plays every entry and lists steps that find no control) walks the tour on the 1km road #5 demo.
- Record a finished item in the What's new tour: `node scripts/whatsnew-add.mjs --release <id> --id L-14 --status new --title "..." --summary "..." --step "F19|f19-cpm-dir|Point at this.|{\"page\":\"cpm\"}" [--gap "..."]` (`--release-new "id|yyyy-mm-dd|Title"` starts a release, `--dry` prints only), then `node scripts/test-whatsnew.mjs`.
- Every other suite must stay green too: `test:timeline`, `test:xer`,
  `test:spider`, `test:xlsx`, `test:progress`, `test:projects`, `test:arcl`,
  `test:shell` (predecessor parser, P6 dates, KPI next step), the API server suites `test:server`, `test:server-db`,
  `test:server-auth`, `-ai`, `-tenants`, `-backup`, `-account`, `-usage`, `-audit`, `test:roles`, `test:plan-api`,
  `test:remote-store` (SQLite; the same on PostgreSQL with `DATABASE_URL=postgres://... npm run test:server-pg`).
  `test:xer`, `test:xlsx` and `scripts/test-io-ui.mjs` read real P6/Excel
  files from `AIRL_P6_DIR` (default: the owner's OneDrive P6 folder) and SKIP
  what is missing; fixtures are never copied into the repo. Client file
  names live in the gitignored `app/scripts/fixtures.local.json` (keys such
  as `xer-client-a`, read by `scripts/fixtures.mjs`), never in tracked files.
- CI: `.github/workflows/test.yml` runs every suite + build with
  `AIRL_P6_DIR` pointing nowhere, so fixture checks skip there. `npm run test:ci-suites` fails when a
  `test:*` script is neither a CI step nor on `NOT_IN_CI` (with its reason) in `scripts/ci-suites.mjs`:
  a new suite goes into test.yml in the same commit.
- `npm test` — the fast gate (`FAST` in `scripts/ci-suites.mjs`: the must-stay-green suites above, no
  browser); `npm test -- test:xer test:tia` runs just those. `npm run test:dead` — no src module
  unreachable from `main.jsx` / the ws harness and no export used nowhere (`KEEP` lists the Node-only and
  outside-service modules on purpose). `npm run coverage` — c8 over the fast gate (`npx -y c8@10`, text summary
  + `app/coverage/index.html`, gitignored); `npx -y c8@10 --include=src/** node scripts/run-suites.mjs test:engine`
  for one suite. Engine + agent + shell measured 72 % lines / 68 % branches / 38 % functions of the code they load.
- `npm run test:fast` — the same suites in parallel (`scripts/run-tests.mjs`: 8 groups `test:g:<group>`, `--changed`, `--list`, `--json`);
  same results as one by one, about 3x faster. `test:run-tests` checks it covers every suite.
- `node scripts/test-models-ui.mjs` — header model readout (one green dot per connected provider), Models tab health strip, model names,
  Test chat (needs a connected provider, skips without one).
- UI smoke (dev server on :33033): `node scripts/test-projects-ui.mjs`,
  `node scripts/test-io-ui.mjs`, `node scripts/test-shell-ui.mjs` (landing,
  switcher, Lab menu, KPI next step + Undo). Set `UI_URL` for another port.
- `node scripts/build-singlefile.mjs out.html` — self-contained single-file
  build (after `npm run build`); embeds j12051_2.sm + best-order-227.json and
  stores the app + locale chunks as gzip/base64 inflated by a tiny loader
  (`DecompressionStream`). `npm run test:singlefile-size` holds the size
  budget (3.6 MB; ceiling 4 MiB, docs/RELEASE.md). Regenerate the committed
  root `airl-engine-singlefile.html` at every release.

## Architecture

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
- `src/agent/` — scheduling agent ported from the user's Python "Scheduling
  Agents" FastAPI project (source of truth for behavior):
  - `agent.js` — deterministic core: #-mention/plain entity chips → filter
    (WBS ∩ resource ∩ name; no activity codes in AIRL) → intent regexes
    (duration ±% / set / add, delay→incoming-lag, lag after/before per edge,
    crew demand set/assign/release via `parseCrewIntent`)
    → proposal with before/after edits; structural add/remove (remove bridges
    successor links; add takes "with N <resource>"); queries
    (when/critical/float/drag/resource/count/crash_advice via `crashAdvice`).
  - `models.js` — pluggable model providers: presets ollama / claude
    (Anthropic Messages API, needs key) / openrouter / deepseek / 9router /
    andalai / lmstudio / custom; `kind` 'ollama', 'openai'
    (/v1/chat/completions with tools) or 'anthropic'. A provider is usable
    only when `providerReady` (Save & test succeeded, key set if needed).
    Every provider gets one `propose_edits` tool and the same grounding
    (`buildGrounding`: how-to-answer rules, project summary, activity catalog
    with CPM ES/EF/TF, mentioned entities, knowledge-network neighbourhood,
    lessons on the scope, template hint) plus the last 6 chat turns
    (`chatHistory`). Args ALWAYS pass through `normalizeArgs` →
    `agent.resolveEditIntent` (the wording and explicit #mentions win; the
    model op only fills in when the rules find none; the model can never
    edit directly). Transports (`openModelStore`): dev/preview server →
    `app/modelsetup.mjs` (`/api/model-setup`, `/api/model-setup/test`,
    `/api/llm/chat`; keys live in gitignored `app/model-setup.local.json`,
    the page only sees `keySet` + `keyHint`; blank key keeps, Disconnect
    clears; preset `claude-login`, kind 'claude-cli', has no key: `app/claudeCli.mjs`
    runs the Claude Code CLI of this computer with its own sign-in, no tools, and
    only for requests from this computer, so it exists in server mode only); static build → browser localStorage (`airl.agent.models.v1`)
    with direct fetch. Ollama is the `ollama` preset of `models.js` (no separate shim). Ollama needs
    `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`.
  - `spiderAnswers.js` — the agent on a Spider project (state/spider.js `agentSpider()`): answers, model grounding (`cpm.facts` / `cpm.head`) and proposal before / after are read from the
    same Spider CPM / RSC plan rows the Gantt shows and formatted by the same functions (dates with the time, floats in the Gantt unit with the other in brackets, duration in working days).
    Anything else (another profile, a stale Spider view, an AIRL plan on screen) keeps the day-grid answers byte for byte; `crash_advice` and "Level" from chat stay day-grid / AIRL.
  - `evalset.js` — accuracy benchmark: 37 planner requests on the
    construction demo with the expected op / value / scope; `runEval`
    scores rules, model alone and the full chat pipeline.
  - `dcma.js` — 13-check DCMA health suite (leads check replaces start
    constraints; milestones exempt; unassigned-work check added; #12 critical
    path test delays the earliest not-started critical activity by 10 wd and
    re-solves; #13 schedule density over working activities), plus health
    score and Markdown report.
  - `sessions.js` — chat sessions in localStorage (`airl.agent.sessions.v1`):
    create/save/fork/remove, day buckets, search. App persists `agent.msgs`
    into the open session from `componentDidUpdate`; a preset starts its own
    chat.
  - `presets.js` — 13 task presets; `fillPreset` points `{wbs}`/`{act}` at
    real entities of the open project; `buildPrompt` = PROJECT / REFERENCES /
    EARLIER ON THIS SCOPE / REQUEST blocks for Copy prompt.
  - `templates.js` — 72 query templates (PlanLab catalog + AIRL additions)
    and `classifyQuery(message, ctx)`; ctx.queryType / ctx.structural from
    the real parser pin the result. Display only — never drives edits.
  - `steps.js` — per-turn processing log (`buildProcessingSteps`), match
    groups from `m.ids` (`buildMatchGroups`), `formatAgentTime`,
    `chatToMarkdown`. `mentions.js` — JSX-free composer helpers
    (`parseSegments`, `trailingQuery`, `applyPick`, `pillText`).
  - `brain.js` — knowledge network: nodes p:/v:/w:/a:/r:/n:/l: over the open
    project plus granted projects from the store; lessons (accepted
    proposals, `airl.agent.lessons.v1`) link by scope name across projects
    and surface as "Earlier on this scope" references. Never calls the engine.
- `src/views/ModelSetupTab.jsx` — Models tab: chat default provider/model,
  readiness, accuracy benchmark, one card per provider (Base URL, key,
  model, Save & test, Disconnect). AgentTab's composer has Provider/Model
  pills (only connected providers are selectable), a collapsible card,
  Copy / Copy MD / Fork under each reply, and History split into Chats and
  Tasks.
- `src/views/MentionInput.jsx` — contentEditable composer with atomic
  #mention pills and the 3-column picker; serializes to agent.js's
  `#Token` / `#"Multi word"` format. `AgentBits.jsx` — AgentAvatar,
  ProcessingSteps (progressive while busy), MatchRows (click → Gantt),
  Markdown, InlineHashes. AgentTab's proposal card is collapsible with
  Accept/Reject + Scenario footer; "Templates" popover lists the catalog.
  Agent messages persist `steps`, `template`, `elapsedMs`; App's
  `agentReply` attaches them (see `_agentTurn`).
- `src/views/AgentDrawer.jsx` — floating ✦ Agent button + drawer (compact
  AgentTab) on every tab except Agent and Gantt. `BrainView.jsx` — SVG star
  of the local graph (Network view on the Agent tab).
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
- Spider minute CPM: `io/spider.js` keeps the full calendar data in `meta.spiderCal`
  (`readSpiderCalendarModel`: weeks, intra-day `days`, exceptions with repeat, resource calendars,
  assigns); `analysis/parity/network.js` `networkFromSpider` builds the net (effective calendar =
  activity AND resource calendars, link-calendar lags, hammock, StartDir -> CS_MSOA, FinDir ->
  CS_MEOB) and `solveTimeCpm` runs the Spider semantics when `net.options.profile === 'spider'`
  (`solveSpiderCpm` in `timeCpm.js`). The day-grid engine is untouched; the day-grid import now
  carries StartDir / FinDir as SNET / FNLT constraints instead of a synthetic anchor. See HANDOFF.md.
- Spider float set: `analysis/parity/spiderFloats.js` (pure; header = every definition and its evidence) turns early / late dates + the network
  into one row per activity: `spiderFloatSet(net, base)`, `spiderExportFields(row)` (Spider's field names), `spiderSummary` / `wbsSummaries`
  (project and WBS duration = union of working time). `solveTimeCpm` (profile `spider`) returns them as `res.floats` / `res.project`
  (`{ floats: false }` skips them). Total / finish float and their days use the EFFECTIVE calendar (activity AND resources), free float / flex /
  super and their days the activity's own (plain) one. `io/spider.js` keeps a reduced source on the project (`reduceSpiderSource`,
  `project.spiderSource` + `spiderFp`, size-guarded) and `analysis/parity/api.js` `spiderAnalysis(project, { unit })` is the one call for
  the views (null without a source, `stale` after a day-grid edit). See HANDOFF.md 'Spider float set' for what is settled and what is open.
- Spider RSC: `analysis/parity/spiderRsc.js` levels a `networkFromSpider` net with Spider's resource-
  constrained scheduling: serial priority list (key: priority field `start` | `alapStart` | `asapStart` | ...,
  then Prior higher-first, shorter duration, float), each activity at its earliest resource-feasible start
  (jump to the blocker's finish, start rolls / finish stays at shift end), demand `Number x Load / 100`,
  crews, skill pools, resource calendars via the effective calendar, hammocks after the fact; returns the
  generated blocker -> activity dependencies and delay reasons. `rscDrag` = removal + re-levelling,
  `bestOfDispatchVariants` = SchedMate's deterministic stand-in for Optimization (Plus). AIRL / `engine.js`
  are untouched. What is settled and what is not: HANDOFF.md, 'Spider resource-constrained scheduling'.
- Spider in the app: `state/spider.js` (mixin) decides which engine's numbers a screen shows. `calcProfile()` = `'day'` (SchedMate day grid)
  | `'spider'` (Spider minute CPM, default for a project with a Spider source) | `'p6'` (P6 options, default for an XER); the choice is a
  carried per-version record (`projects/spiderCalc.js`, kind `spider-calc`) set from the header chip, the Search settings popover or the
  version properties, and every export / report carries the stamp (`calcStamp()`, `analysis/parity/stamp.js` `setCalcStamp`). With the
  Spider profile the Gantt table, KPI strip, Dashboard, Data tab, DCMA (`cpmForView()`) and the analysis CPM (`ctx.source.spider`) read
  `spiderAnalysis(project)`; bars follow the Spider dates (`cpmForApp`). Spider RSC (Level menu caret): `runSpiderLevel` ->
  `levelledForApp` puts the plan in the same day-grid shape as an AIRL plan (`this.leveled`, `mode: 'spider-rsc'`), the minute dates, delay
  reason, blocker, generated dependencies and RC float come from the run (`runs` WeakMap); the options (field, direction, variant) are
  saved with the version and re-run on open. AIRL, `engine.js` and the agent are untouched. Every editor of the day grid passes the edited
  project through `spiderSyncEdit` (Data Apply, agent Accept, AI logic, scenario restore) so the Spider values recompute; an uncovered edit
  leaves `spiderAnalysis(project).stale` true and `views/SpiderBits.jsx` `SpiderStale` offers Rebuild (from the day grid) or the day grid.
- Spider RSC usage and drag: `solveSpiderRsc` returns `assigned[i]` (fixed demands, crew members, the pool member picked); `levelledForApp` books those, so pool and crew members count in the plan's
  usage and the over-capacity KPI. A load that varies over time (`Variable = Yes`) is NOT modelled (Number x Load for the whole duration); `spiderVariableLoad(source)` counts it, the import warns and the
  header shows a chip. RSC drag (one levelling per activity) runs through `analysis/parity/spiderDragPool.js` (Web Workers via `spiderDrag.worker.js` / `rscDragCore.js`, or 16 ms slices when none
  can start) with a progress bar and Cancel; the Map equals `runSpiderRscDrag(run)`. `io/spider.js` `migrateSpiderSource` (called by `reviveProject`) brings a version saved before the resource columns to the
  current format without marking it stale.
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

## Working discipline (every session, every subagent)

Karpathy's four principles lead; the ponytail ladder serves them; terse prose is only a tool. Accuracy is never traded for brevity.
1. Think before coding: state assumptions and the smallest verifiable plan; if two readings exist, say so, do not pick silently.
2. Simplicity first: least code that passes. Ladder before writing any: skip it → reuse it from this repo → stdlib → native browser feature → installed dependency → one line → minimum viable code. Read the real code flow first.
3. Surgical changes: touch only what the task needs; match surrounding style; mention unrelated findings, do not fix them.
4. Goal-driven loops: failing test first, then pass, then stop. Run the suites of the areas touched while iterating, the full gate once at the end.
Never cut: input validation at trust boundaries, undo / version save, security checks, accessibility, errors the user can see.
Prose: short and direct in commits and reports; never compress code, commands, paths, errors, security or irreversible warnings. UI strings stay normal product English. Before reporting, review your own diff for bloat (unused option, duplicate helper, speculative abstraction) and delete it.

## Session sync (sessions do not share memory — the repo does)

- Start of a session: run `bash tools/session-start.sh` (branch vs origin, last commits, `STATE.md`, builds the Graft graph in the background), then read `STATE.md`, the newest sections of `HANDOFF.md` and `docs/WORKSPACE.md` (workspace contract: one descriptor per screen, lazy windows, `makeApi`). A session sees only what is pushed on its branch: check out `claude/determined-lamport-360cmn` (or the default branch once it is merged).
- `STATE.md` is the one short page (under 40 lines): replace its facts at the end of every session or wave, then append the detail to `HANDOFF.md`. Commit and push both.
- Graft (`graft/`, gitignored): `npx -y @nanonets/graft ask "<question>"` and `skeleton <file>` locate code cheaply; the match is lexical, so confirm with Grep before editing. Do not run `graft init` (it rewrites instruction files and hooks).
- End of a session or wave: append a dated section to `HANDOFF.md` (what merged, what is open, how it was verified), commit and push the branch. Anything not in the repo is lost to the next session.
- Delivery manager (`.claude/agents/solvarium-manager.md`): one agent holds the picture of every PRD, deliverable, test gate and release. Any session, Hermes bot or shell asks it or reports to it with `FROM=<your name> bash tools/manager.sh "<message>"` (headless, one call at a time, memory in `.checkpoints/manager.md`); the owner talks to it with `claude --agent solvarium-manager`. Report a finished PRD row or a failing gate to it. It never pushes or deploys without the owner.
- Hub board and commits: claim a Hub card (`board_claim`) before work, post `board_progress` as you go, and `board_report` when done. Commit every finished unit at once (stage only your own files, never `git add -A`), end the body with `PRD: T-xx-yy` (a Hub card code), and `board_attach` the commit. The owner reviews only after all work is finished, so nothing finished may stay uncommitted. `.claude/settings.json` hooks run `hub.mjs sync` after every edit, stop and subagent stop.
- Agent briefs, scratch notes and local credentials stay out of the repo; decisions that matter go in `HANDOFF.md`.

## Invariants (self-tested — do not break)

- j301_1: CPM 38, optimum 43; the search must reach 43 and never go below.
- j12051_2 (`public/uploads/j12051_2.sm`): stored order replays to exactly
  227 d (PlanLab AIRL reference: P6 312 · Spider 249 · PlanLab 227); the
  engine currently reaches 226 d via warm-started search.
- Drag fig1: A=3 B=3 C=2 D=0; reverse-path drag −5; calendar drag 3 > dur 2.
- The best order from any optimizer must replay identically through plain
  `airl(project, order)`.

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.
