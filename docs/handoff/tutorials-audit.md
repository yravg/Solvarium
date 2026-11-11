# Handoff: tutorials, UI audit, scheduling fixes, industry demos, SchedGen (2026-11-11)

Owner request (2026-11-11, asleep 6 h, "I will approve all"): full check of the app with an agent team (Antigravity Gemini 3.8 Flash workers, OpenCode Go Deepseek 4.1 flash as fallback, Claude as orchestrator), workflow animations and tutorial videos for the 100 workflows of [workflows-100](../requirements/workflows-100.prd.md), UI abnormalities, scheduling problems, many improvements; then: industry demo projects like the 1km road demo (5 versions, optimistic / pessimistic, actuals, Monte Carlo) at the richness of the local reference building project, a learned generative scheduling model with MCP tools, Rules and Scripts included.

Integration branch `int/final` (worktree wt-final) merged: wave/sched, wave/reds, wave/tutorials, wave/stage, wave/uiaudit, wave/schedgen, wave/industry-demos, wave/uifix, wave/a11y.

## What merged

| Unit | Commits | Proof |
|---|---|---|
| Tutorial manifest: the 100 workflows as scripts (`app/src/tutorials/workflows/*.json`, contract `app/src/tutorials/README.md`), synthetic samples | 4918d6d39 | 100 ids and ranks equal the PRD, every file exists; 98 routed by chat routes, 2 partial |
| Tutorials gallery F201 (`#tab=tutorials`): stageshow animation per workflow, steps, "Try it on Home" fills the composer, "Illustration" note | 8bf0602ec | test:tutorials-gallery 620; browser: Try it puts the prompt in the Home box, no page errors |
| Six scheduling / chat defects from the workflows wave (calendar dropped on Accept, NEC4 weeks read as 8 x 7 x 7, progDate as a day number, draft ## headings, memory line on plain answers, duplicate baseline helper) | 748ad0cf5 | test:sched-defects 17 assertions, area suites green |
| Five suites red on main fixed (ws-c11-server ROUTES, ribbon-menus icons, analysis-i18n glossary, analysis-reports plan, pl3-tia) | 086bfea74 | each suite green alone |
| UI abnormality crawler `app/scripts/ui-abnormality-crawl.mjs` (visible rects + hit test; 12,211 raw items down to 1,184 real) | 7a68bb76e | report under app/qa-artifacts/ui-audit (gitignored) |
| UI fixes F01-F14, F18, B, D (Agent thread 96 -> 330 px at 1024, toasts stacked and stale, header overflow, empty bottom dock on non-schedule screens, Skedy button over content, provider logos in dark, skeletons, Validation 18 = 12+1+1+1+3 (#10 info was in no bucket), chart text, name column, disabled look, ribbon labels, tooltip over title, Gantt '—' 4.55:1, crit split button, community stats 8.58:1) | wave/uifix (18 commits) | before / after screenshots, test:dcma-strict, ws-c12, plg-store |
| Keyboard reach: 115 clickable rows / cards (util/keyActivate.js ignores keys from children) | 902ad53a9 + repair d8478784b | the first commit (Gemini) missed imports in 49 files and overrode grid semantics; the repair restored 27 elements, fixed two render crashes (Acceleration, F31); blank-gantt, pl2-schedule, rtl, analysis-cuteditor green |
| Industry demos: 8 industries x 5 versions x base / opt / exp / pes as real .sprj built in the browser (`app/src/io/sprjWrite.js`, `app/src/demos/industry/`) | 56ea70f07 | test:industry-demos 128; writer round-trips all 38 shipped Spider samples; CPI tile now reads Spider actual cost (was "no actual cost" on every Spider file) |
| SchedGen: learned generative scheduling (`app/src/schedgen/`), enrich as Accept proposal, realism score, holdout-gated training, 7 MCP tools `solv.gen.*`, chat route, F190 option | f9adf6d9d, 47ab17d51, 5e05561f3 | test:schedgen 95; .sprj export read back 30 / 30 activities; detail in [schedgen.md](schedgen.md) |
| test:safe caps kept (no new silent catches) | int/final | test:safe |

## Owner decisions taken (2026-11-11)

- Prices are final: test:help and test:ws-c10 expect no draft note (143a93556).
- Header: every group shows from 1600 px, below that the rest folds into More (cb108e656).
- The UI says Solvarium: every user-visible SchedMate string renamed; a P6 file exported before keeps its one notebook topic (8b50dab9a).

## Open

- Real-app tutorial videos: the recorder (app/scripts/record-tutorials.mjs, output gitignored under app/qa-artifacts/tutorials) has recorded only part of the 100; see the review page for which.
- 30 native alert / confirm / prompt dialogs (slop U07) left as they are: replacing them makes the callers async and some UI tests accept native dialogs.
- Spider Project itself has not opened the generated .sprj files. Scripts, triggers, filters, markers and risks have no .sprj table in the reader: they are in SchedGen's Spider JSON export, not in the .sprj.
- autoApply of learned models stays off (earlier decision pending).
- Gate on int/final (full checkout, 656 suites, load 8-190): reds are timing budgets (agent-memory, analysis-montecarlo, analysis-benchmark, cpm-incremental, nfr-gates, nfr-capacity, ws-c01, xer, parity-robust, solvamods, uia, spider-app, pl-skills, xer-roundtrip-real, generative-order) or red on origin/main too (ws-c04, spider-app); mcp and generative-order pass alone.

## Environment notes (bit us this session)

- Sparse worktrees (app server tools docs) make 24 suites fail for missing deploy/, engine-rs/, plugins/, .cursor/: gate on a full checkout.
- Dev server and preview proxy /api to 127.0.0.1:33034 (the live accounts API), so browser suites land on /login. Start servers with `SOLV_API_URL=http://127.0.0.1:9` for local mode. `window.__wsApp` exists only in dev builds, so most *-ui suites need the dev server.
- Timing gates (nfr-gates, analysis-montecarlo, cpm-incremental, agent-memory, ws-c01) fail under parallel load and pass alone or fail on origin/main too.
- Vite build does not catch an undefined identifier (the missing keyActivate imports); the SSR render suites (blank-gantt, rtl, pl2-schedule) did.
