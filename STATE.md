# STATE — read first, update before you stop

Solvarium, scheduling and planning software for construction and offshore projects (display brand; code, repo and storage keys keep their old names, see `docs/brand/README-rebrand.md`).
Long memory: `HANDOFF.md` (the previous 87-line STATE.md is archived at its end, 2026-10-12). Rules: `CLAUDE.md`. Keep this file under 40 lines; replace facts, do not append history.

Updated: 2026-10-13.

## Spider windows gap (docs/prds/spider-windows-gap.md, 71 gaps in 42 windows)
- Fixed and pushed: W-59, W-60 (hotkeys, bb6129ef), W-63 (F42 workflows, 15 of 15 guided, eb47fe39; TAM matrix tab in F49 and nine downloadable samples added), W-64, W-66 (F74 user fields, 4821524e), W-67 (start / finish notice rules, pending only, 2c9bc4dc), W-68 and W-70 partial; FinMat import (PRD 18.13: financing instalments to F64, Time x Location layouts to F72 name only, materials were already F59; shapes assumed, test:spider-finmat). Engine options (limits, teams, phase priority, backward CPM, ALAP, in-progress restore) are opt-in; golden hashes unmoved.
- Open: W-69 portfolio levelling, W-61 / W-62 determinism, W-71, GRP-002 real sending / merging (preview, record and areas screen done, fix-grp002-areas), sample datasets for ctl / sdpm / finmat (APP-012; nine other F42 workflows have one), variableLoad data source (relativePriority: f_PriorRelative read and always observed on the Spider profile, assumed value format).
- Parked for owner: backward / ALAP as default direction. (SCH-012 adjust durations are wired in the Spider CPM view only and MC-002 most likely schedule with an ASSUMED rule, both partial, in F19, branch parity/adjmlk; see HANDOFF.md 'F19 adjust durations and most likely'.)
- W-04 closed (parity/levA, 13 Oct): F57 availability periods level in the Spider RSC; its Optimization verifier and the day-grid overloads now read the period Number, and so do the F10 overload / over-assigned warnings and the peak rows (`test:spider-avail`). Not proven: Spider-native `resourcesPeriods` rows (columns unknown), productivity periods (W-07), F14 overload counts on a raised Number.
- W-15 / W-17 closed on the Spider profile (parity/levA, 13 Oct): F18 Level materials / Level funding put the F59 stock balance and the F64 funding inside the leveller (`test:spider-matfund`); the constrain.js outer loop is the day-grid fallback. Not done: cost centres (no cap source), portfolio expenses (W-69); whole amount drawn at the start is assumed; supply made by an activity (negative F59 quantity or negative cost on a funding component) is credited at its finish (assumed).
- RCS-009 Previous version (parity/levA, 13 Oct): F18 picks a version of the open project (or the plan on screen) as priority order, Spider and day grid (`test:prev-version`). Day-grid Advanced = AIRL pass (Spider operator unpublished, Q11). Not proven: no real-export check (MODE07), order recomputed not stored. Also fixed: F18 result crashed after any ok level (`result.warnings` is always an array; the limit warnings live in `limitWarnings`).
- Open: W-69 portfolio levelling (activity mode has reserves, shared materials / financing since 2026-10-13, rules ASSUMED, no real-export check), W-61 / W-62 determinism, W-71, GRP-002 real sending / merging (preview, record and areas screen done, fix-grp002-areas), sample datasets for ctl / sdpm / finmat (APP-012; nine other F42 workflows have one), relativePriority and variableLoad data sources.
- Parked for owner: SCH-012 adjustable durations, MC-002 most likely schedule, backward / ALAP as default direction.
- Not proven: real-export gates skip here (`AIRL_SPIDER_DIR`, `fixtures.local.json`); DirTime read as unix seconds and the PBS shape are assumptions; no browser walk yet for W-60, W-66, W-67 or the F42 workflows.
- SCH-011 day grid (branch parity/interrupt, local): `airl` splits a Split activity around a resource shortage when the F69 option is allow / restrict (`test:airl-split`, hand-computed; hour to day rounding ASSUMED); off = unchanged.
- PRD audit (`docs/prds/spider-project-gap-audit.md`): done 111, partial 95.
- P2 (branch parity/scenarios, test:p2-scenarios): Opt/ML/Pess books (productivity or unit cost) with duration / volume / cost factors make the three versions in F60; base-currency selection and a cost-components export table with multipliers (F12 / F64). Hand-computed only; the multiplier reading is ASSUMED (see the audit rows REF-005, FIN-006).

- Top panel vs `four-panel-layout-mock.html`: gaps 1-5 closed (42cb0bd2); `ui-parity all` 327 / 327. Layout pill sits after QUICK; in a crowded header it hides its name first (caret stays), and shows a short clickable name only when pins would be shed anyway (`hdr-tight` / `hdr-name` in `QuickPins.fit`). Open, not from this work: `test-ws-w3-ui` f28 (palette 'formulas' reason), `test-io-ui` spj KPI-text check, `test-analysis-ui` riskparity page crash.
- Undo / Save (UI-SAVE-UNDO, 70f73075): top strip Undo split + Save split (Save now, Save as new version, Recent saves, Autosave switch, Open Storage) with a status line; autosave ring per project (default 10, manual saves never pruned); Settings > "Undo and saving" (undo steps default 200, autosave on/off, max automatic saves, every N s), live. `test:save-undo` (48, FAST), `test:save-undo-ui` (local). Not proven: the 30 s timer only by direct call; `test-ws-c08-ui` needs its harness server.
- Dock Agent pane (UI-AGENT-DOCK): header History button (chats list in the dock: open, fork, search, new, delete) and Suggestions / sync toggle (off by default, `airl.agent.insights.v1`; a project with no agent chat gets one "Insights" chat from rules, never edits). `agent/insights.js`, `test:agent-insights`, `test:agent-dock-ui`.

- PlanLab parity tab (F90, 8th header group, a1eab967 / c8036011 / af468172): 176 PlanLab features = 122 Existing, 31 Partial, 18 Missing, 5 Added now (`docs/references/planlab-feature-matrix.md`, backlog on top: rationale on accepted changes, client comment link, .mpp reader). `test:ws-planlab` 1584, `test-planlab-tab-ui`. Red, not from it: test-ws-w2-ui (Agent proposal step), test-review-ux (7).
- Agent: Jev (TypeSafe System One) is a confidence-gated decision route before the chat model (570146b3); agent memory (`agent/memory/`, ring of 5,000 + 65 seeds) is recalled in replies and grounding, and learns Accept / Reject / Undo (55c1cbb4). Planner-job template pack (142 templates, ten categories) and seven synthetic samples fill their prompts from the open project, in the Agent tab and the dock (a1a8cf37). Open: PRD with design artifacts; Jev for lag / resource / Spider RSC edits.

## Earlier work this month
- Native .sprj import (`io/sprj.js`, `test:sprj`); P6 profile wiring (`test:p6-wiring`); AIRL engine guards (`test:engine-guards`); F01 gap list (`docs/prds/f01-activity-properties-gap.md`).
- Red on main, not from this work: test:dead (OnboardingPanel, reportsMenu exports), test:safe (187 > 185 empty catches), ci-suites for test:coord / test:reports-menu at last report. Fast gate 2026-10-13: 12 of 214 red, from uncommitted edits of other sessions (`engine.js` guards: tia, crash, demo-data, analysis-quality; `spiderRsc.js` pool: spider-rsc, ws-c05, acceptance, spider-app 2 of 244; `server/index.mjs` ROUTES: ws-c11-server) or Docker (deploy, security-ops).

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
