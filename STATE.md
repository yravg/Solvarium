# STATE — read first, update before you stop

Solvarium, scheduling and planning software for construction and offshore projects (display brand; code, repo and storage keys keep their old names, see `docs/brand/README-rebrand.md`).
Long memory: `HANDOFF.md` (the previous 87-line STATE.md is archived at its end, 2026-10-12). Rules: `CLAUDE.md`. Keep this file under 40 lines; replace facts, do not append history.

Updated: 2026-10-13.
## Spider parity run: branch parity/final5b (local, not pushed, not merged to main; resume guide E:devSchedulePARITY_RESUME.md)
- parity/final5b = final5 + ui-S + ui-E + review fixes + build wave (L-06, L-02, S-02, S-04, S-05, E-03, G-06, machine-drafted ws.* in 10 locales). Probe harness 318 exact, 0 mismatch (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP). Fast gate 2026-10-14: 301 of 303 green; red: deploy (Docker build exit 134, Docker Desktop memory only) and nfr-gates under parallel load (passes alone). Red outside the gate: test:singlefile-size 3.29 MB vs 3.0 MB budget (owner decision to raise), test-projects-ui Chromium crash at receive step.
- Open for the owner (needs an answer, not code): L-07, L-11, L-13, F-01, F-03, F-04, S-02 USERFIELDS, S-06, T-01, E-02, E-05, E-06, I-05, I-06, I-07, I-09, G-03, A-01 sign-off, A-02, A-03 human locale review, A-04, A-05, G-15. Build status artifact: https://claude.ai/artifact/LEBbNvad4vBj5tKmiHjQmB (page Build status). Before any push to main: back up current main to the owner GitHub backup repo first.
## Spider windows gap (docs/prds/spider-windows-gap.md, 71 gaps in 42 windows)
- Fixed and pushed: W-59, W-60 (hotkeys, bb6129ef), W-63 (F42 workflows, 15 of 15 guided, eb47fe39; TAM matrix tab in F49 and nine downloadable samples added), W-64, W-66 (F74 user fields, 4821524e), W-67 (start / finish notice rules, pending only, 2c9bc4dc), W-68 and W-70 partial; FinMat import (PRD 18.13: financing instalments to F64, Time x Location layouts to F72 name only, materials were already F59; shapes assumed, test:spider-finmat). Engine options (limits, teams, phase priority, backward CPM, ALAP, in-progress restore) are opt-in; golden hashes unmoved.
- Open: W-69 portfolio levelling, W-61 / W-62 determinism, W-71, GRP-002 real sending / merging (preview, record and areas screen done, fix-grp002-areas), sample datasets for ctl / sdpm / finmat (APP-012; nine other F42 workflows have one), relativePriority and variableLoad data sources.
- Parked for owner: backward / ALAP as default direction (SCH-012 and MC-002 are wired in parity/final, partial, ASSUMED).
- Not proven: real-export gates skip here (`AIRL_SPIDER_DIR`, `fixtures.local.json`); DirTime read as unix seconds and the PBS shape are assumptions; no browser walk yet for W-60, W-66, W-67 or the F42 workflows.
- PRD audit (`docs/prds/spider-project-gap-audit.md`): done 145, partial 71, missing 0 of 216 (recounted from the tables, parity/final4); item-by-item status of PRD sections 3/4/6/9/17/20 in `docs/prds/spider-parity-status.md` (SCH-014 partial: dirty-set `solveCPMFrom` / `solveTimeCpmFrom` meet 50 ms at 5k in the engine, `test:cpm-incr-prop` proves equality with the full solve; the Spider screen echo still pays the net rebuild). New suites and the CI-only NFR gates (`test:nfr-gates`, `test:nfr-capacity`): CLAUDE.md Commands.
- Top panel vs `four-panel-layout-mock.html`: gaps 1-5 closed (42cb0bd2); `ui-parity all` 327 / 327. Layout pill sits after QUICK; in a crowded header it hides its name first (caret stays), and shows a short clickable name only when pins would be shed anyway (`hdr-tight` / `hdr-name` in `QuickPins.fit`). Open, not from this work: `test-ws-w3-ui` f28 (palette 'formulas' reason), `test-io-ui` spj KPI-text check, `test-analysis-ui` riskparity page crash.
- Undo / Save (UI-SAVE-UNDO, 70f73075): top strip Undo split + Save split (Save now, Save as new version, Recent saves, Autosave switch, Open Storage) with a status line; autosave ring per project (default 10, manual saves never pruned); Settings > "Undo and saving" (undo steps default 200, autosave on/off, max automatic saves, every N s), live. `test:save-undo` (48, FAST), `test:save-undo-ui` (local). Not proven: the 30 s timer only by direct call; `test-ws-c08-ui` needs its harness server.
- Dock Agent pane (UI-AGENT-DOCK): header History button (chats list in the dock: open, fork, search, new, delete) and Suggestions / sync toggle (off by default, `airl.agent.insights.v1`; a project with no agent chat gets one "Insights" chat from rules, never edits). `agent/insights.js`, `test:agent-insights`, `test:agent-dock-ui`.
- PlanLab parity tab (F90, 8th header group, a1eab967 / c8036011 / af468172): 176 PlanLab features = 122 Existing, 31 Partial, 18 Missing, 5 Added now (`docs/references/planlab-feature-matrix.md`, backlog on top: rationale on accepted changes, client comment link, .mpp reader). `test:ws-planlab` 1584, `test-planlab-tab-ui`. Red, not from it: test-ws-w2-ui (Agent proposal step), test-review-ux (7).
- Agent: Jev (TypeSafe System One) is a confidence-gated decision route before the chat model (570146b3); agent memory (`agent/memory/`, ring of 5,000 + 65 seeds) is recalled in replies and grounding, and learns Accept / Reject / Undo (55c1cbb4). Planner-job template pack (142 templates, ten categories) and seven synthetic samples fill their prompts from the open project, in the Agent tab and the dock (a1a8cf37). Open: PRD with design artifacts; Jev for lag / resource / Spider RSC edits.

## Earlier work this month
- Native .sprj import (`io/sprj.js`, `test:sprj`); P6 profile wiring (`test:p6-wiring`); AIRL engine guards (`test:engine-guards`); F01 gap list (`docs/prds/f01-activity-properties-gap.md`).
- Red on main, not from this work: test:dead (OnboardingPanel, reportsMenu exports), ci-suites for test:coord / test:reports-menu at last report. Fast gate 2026-10-13: 12 of 214 red, from uncommitted edits of other sessions (`engine.js` guards: tia, crash, demo-data, analysis-quality; `spiderRsc.js` pool: spider-rsc, ws-c05, acceptance, spider-app 2 of 244; `server/index.mjs` ROUTES: ws-c11-server) or Docker (deploy, security-ops).

## Roadmap and owner decisions
- Roadmap artifact: https://claude.ai/artifact/DeTvLBHAU8RfP7d5NRk6sa (v11: Spider gap stream on Timeline, new risk and decision on Risks). Dates and scope are the owner's.
- Owner questions open: where `AIRL_SPIDER_DIR` and fixture keys live on this machine; F01 engine-gated fields (due 6 Nov); 12 `sharedKey` features; Netlify preview redeploy.
- Navigation default is the grouped ribbon (decision D11, `docs/plans/decisions-2026-10-03.md`).

## Running the tests on this machine
- The `npm` shim is broken: run `node scripts/<file>.mjs` (the command from package.json). Playwright browsers: `$HOME/AppData/Local/ms-playwright`.
- Session start: `bash tools/session-start.sh`; claim files with `node tools/coord.mjs`; commit own files only, push main.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f`, no `rm -rf` (GateGuard). Never commit another agent's WIP (`SpiderBits.jsx` and `stash@{0}` belong to another session).
- Client names, user names and addresses never enter tracked files or fixtures.
