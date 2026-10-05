# STATE — read first, update before you stop

Solvarium, scheduling and planning software for construction and offshore projects (display brand; code, repo and storage keys keep their old names, see `docs/brand/README-rebrand.md`).

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-05 (merge of the four subagent branches on main, level with origin. NFR-003 (Hub T-88-12): F80 / F76 wait and dropped notes, Spider proposal impact, chat fragnet recovery, F17 preview, F25 benchmarks + determinism, Drag Lab table all leave the page from 2,000 activities; RC Monte Carlo was already off; Validation benchmarks stay by size (j30 / j120); test:pl6-worker 94. T-13-04 Team screen (`#tab=team`, seat-limited invites, shared knowledge in localStorage per org, `test:team` 51). T-15-02 / T-15-03 sign-up + 14-day trial org + header trial chip, trial-expired dialog and read-only after the trial (`test:trial` 45; server gates only records writes). QA run 2026-10-05: 38 UI suites recorded with video + trace, 3,848 pass / 7 fail, all seven env / flaky / stale-test, 0 product defects (`docs/qa/2026-10-05-qa-run.md`; artifacts in E:/devSchedule/wt-qa/qa-artifacts, not committed). Pre-existing on main from the gen-014 session, not from this merge: test:agent-spider 2 grounding-hash checks and test:pl5-worker 'no agent module imports the engine' (agent/generative.js). PlanLab PRD open rows in section 4 of `docs/prds/planlabai.prd.md`)

## Where things are
- Repo `yraveragework/yraverageSchedMate`. On `main`: PR 4 (W1 + c01-c09), PR 7, PR 9, PR 10 (PostgreSQL port, async db layer), PR 8 (Xendit / Paddle billing).
- PR 6 (wave 2 + w3) is on `main`. The canvas-alignment PR adds, per `docs/plans/canvas-alignment/README.md` (register of fixed / not added): c01-c12 gap fixes and w12 (F02 unsaved prompt, menu bar + toolbar, role presets, U01-U05, U10, U11 jobs / toasts).
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md` (incl. "Tooltips and right-click help": `api.tip`, `api.contextMenu`, `data-tip`, `data-help`).
- Single file = lite edition (lazy windows degrade offline), budget 3.0 MB, ceiling 4 MiB (`docs/RELEASE.md`, both raised 5 Oct 2026 by the owner). The stylesheet rides in the gzip payload since `4e15de7`: 1,993,340 B after the Models tab health strip / Test chat and the compact header readout (scenario dates = AIRL levelled plan by default, Impact summary in the F80 Excel book), about 1,006 KB of headroom (33 %): the shell bundle is no longer frozen for size; `test:singlefile-size` stays the alarm for accidental growth and heavy windows stay lazy (`docs/WORKSPACE.md`).
- Design canvases: register `docs/references/design-canvases.md` (keys FS, PL, OLD; one writer per canvas, name it as `canvas <key>` in the checkpoint task line). The yraverage Hub project page shows it and can start a push.
- Generative what-ifs (Hub T-04-08, PRD GEN-010..013): `agent/generative.js` `applyIntent`, `agent.js` `resolveGenerativeIntent` (EN + ID), `chatWire.js` (a "what if" = a scenario + table with Peak use; "generate 5 strategies" / "save the top 3"), `workspace/logic/generate.js` Pareto front (off the page from 2,000 via job `generate`); shapes in `agent/intents.js` shared with the autoresearch eval set; reference `docs/references/generative-scheduling.md`; suite `test:generative` 154.

## Owner decisions (recorded)
- Navigation default is the GROUPED ribbon (Option A, `header.nav` 'groups', 150 px header plus the 26 px Acumen Fuse tab strip: ten Fuse tab names, each on a SchedMate screen, `fuseStrip` in `workspace/logic/ribbon.js`); the flat tab row stays as opt-in 'tabs'. Decision D11 in `docs/plans/decisions-2026-10-03.md`. Canvas "SchedMate Spider Feature Screens" has board U13 for it; its other boards keep the old top panel.
- Merge every open PR, then the owner continues locally (Orca desktop).

## Open
- Owner: confirm the 12 `sharedKey` features that keep a Spider built-in key; preview password rotation; approve the Netlify preview redeploy; optional SessionStart hook for `tools/session-start.sh`.
- Unverified provider notes (Xendit / Paddle live, PostgreSQL on a real server) are in the bodies of PR 8 and PR 10.
- Known limits: `test:ws-*-ui` and test:analysis-ui need browsers and a dev server (not in CI); heavy runs can hit low memory, run one browser script at a time. `test:deploy` passes on Windows, Docker layer included (393 checks, 5 Oct 2026). Parity gate: owner chose B (keep in-progress scoring, fix tests / fixtures). In-progress solver gap: 1333 -> 36 field mismatches on the clean fixtures (`node scripts/autoresearch-parity.mjs`); 36 left (late finish and total float of started activities with an SS link to a complete or started successor) plus 165 in fixtures 17-19 whose P6 total float is 0 on chains our CPM gives float (SPFA1120, MIL011, JCK11009, no link explains it); still `scoreActive:false` in the fixtures loop.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Timing-based checks are load-sensitive on CI: wide margins.
- After the PostgreSQL port every server module uses `await db.all/get/run/exec/tx`, `?` placeholders, `INSERT ... RETURNING id` via `get()`, a `.pg.sql` twin where dialects differ, and joins `SUITES` in `test-server-pg.mjs`.
- Every route the server registers must be in `ROUTES` (`workspace/logic/hostedApi.js`); `test-ws-c11-server` compares them.
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Not added on purpose (engine / product decisions)
- F18 priority model + previous version, F19 backward / ALAP, F57 per-day availability, F11 minimise parallel, F66 per-field distributions, F51 crew agent, F45 IFC 4D, F37 academic tier, F67 FTP (register has the reasons).

## Owner review 2026-10-05 (merged 588cbc72; answers `docs/plans/decisions-2026-10-05-review.md`)
- Built: F18a/F18b/F57 option-gated default off (`workspace/logic/engineOptions.js`; `test:engine-options-clash` 323, `test:airl-clash` 1461 instances identical); OPT-020 PSPLIB bench (j120 AIRL +2.65 % over best known; the P6 .xer files hold no levelled result); OPT-004 objective + strict; F51 named crew; IMP-001 export keeps rows; GEN-001 PDF reader (lazy `unpdf`); SCN-001 unlimited; UI-001/003/004, WS-001..003, TLC-006, REC-034, DRG-004 partial; SEC/HCK/ENG-004 repo side (ops list `docs/references/security-ops-handoff.md`); PlanLab audit mean 3.3/5 (`docs/references/planlab-checklist-audit.md`).
- Still open: F18/F57 UI (options reachable only via `project.engineOptions`); ENG-013 P6 rule not found; IMP-001 multi-project rows dropped, IMP-003/005 owner-side, IMP-004 .mpp refused (no JS reader), IMP-007 browser 1M; POAP view undefined; SEC-007 `verify.mjs` never run on Docker; several Hub cards not claimed.

## Solvarium rebrand (2026-10-05, f6c2a572; Hub T-04-12)
- Display strings only; brand sheet `docs/brand/solvarium-brand.html`, change log `docs/brand/README-rebrand.md`. Identifiers, `SCHEDMATE_*` env vars, storage keys, routes and the Hub project id keep their names. Trademark search still open.
- Second pass (wt/brand2): Models tab SOLVERS card, SolvaRisk / SolvaForensic / SolvaCost / SolvaDrag / SolvaHealth tab labels with descriptor tooltips, Optimize / Level tooltips, status bar truncation (1258 / 1024 px), UI suites run (see `docs/brand/README-rebrand.md`). Open: trademark; ribbon labels of the other modules keep plain names; pre-existing UI failures (test-spider-ui validation card, test-ws-w2-ui, test-a11y-ui, test-io-ui, test-ws-c04-ui 227 replay, test-ws-c07-ui) fail on clean origin/main too; T-65-01 still at agent-test-audit, T-70-10 probe card needs retiring on the Hub UI.
- j12051_2: 227 is the stored order (`public/best-order-227.json`), a cold 1,500-eval run gives 239 on every engine version since July (`docs/references/j12051-2-why-227.md`); the engine has not drifted.

## Next
0. gen-014 session: fix test:agent-spider grounding hashes and the test:pl5-worker import rule for agent/generative.js (route the engine through scheduleApi). Then: T-13-04 follow-ups (server seats column, server record kind for shared team knowledge, GET invites), T-15 follow-ups (Playwright smoke, trial gate on the other org write routes, password reset). Fix the stale predicate in test-pl3-gantt-ui (QA F-2).
1. Merge the canvas-alignment PR when CI is green; then the Pricing UI to server checkout, billing cancel / resume, real mail sender.
2. Redeploy the Netlify preview once the owner approves; regenerate `airl-engine-singlefile.html` at release.
3. Cross-cutting tooltip / right-click audit and four-panel layout review in the local session.

## Autoresearch (T-04-07, 2026-10-05)
- `app/autoresearch/` (program.md / prepare.mjs / train.mjs / loop.mjs / results.tsv / best.json): Karpathy-style keep-or-discard loop on the agent's eval sets. Rules mode baseline 135 -> best 200 (37/37 core, 71/71 broad, fp 0); model baseline claude-login/opus 37/37. `npm run test:autoresearch`. Broad set `src/agent/evalset.broad.js` (95 cases, 24 generative pending); kind contract `src/agent/intents.js`. Doc: `docs/references/autoresearch.md`.

## Agent auto-apply (AGT-003, 2026-10-05)
- Owner decision built: per-user `agent.apply` = `accept` (default) | `auto` (`src/agent/autoApply.js`, `airl.ws.agent.apply`); selects in the composer (`agent-apply-mode`, Agent mode only) and the Models tab readiness card (`models-apply-mode`). `auto` runs a valid Agent proposal through `agentDecide` (the one Accept path), tags the card / updates / audit / lesson `auto`, replies with Undo + switch-back chip; held for Accept with a reason on Ask / Plan, viewer, F74 refusal, clarification, > 50 activities, no impact, 2,000+ levelled, CPM refusal. Compare scenarios are never merged. `npm run test:agent-apply` (45) + `scripts/test-agent-apply-ui.mjs` (13, dev server). Note: the shared `app/node_modules` has no `.bin`, so `npm run build` fails in worktrees; use `node node_modules/vite/bin/vite.js build`.
## Order-only strategies (T-04-09 / GEN-014, 2026-10-05)
- `generate.js` `vary: 'order'`: durations, methods, vessel counts fixed; WBS / explicit / exclusion group orders chained per shared resource, levelled, ranked by finish then peak; chat EN + ID ("generate 5 sequencing strategies", "buat 5 strategi urutan", "... for GOWF, SUWF, WPWD"), "save the top N" / "save all" -> scenarios named "Order: A > B > C". `npm run test:generative-order` 86. Open: agentSend gate regex (agentChat.js) for the five shorter phrasings.
- Real files (T-04-09 / T-70-09, 2026-10-05): order-only groups by WBS NAME (BUN4 platforms, CPOC7 tops, no resource sharing needed; flat nets -> branches), honest `Nothing to vary` / `Nothing to reorder` / `Only as planned is kept` replies (EN + ID), Impact summary Location / Wellhead / Work breakdown through `wbsNames`, `delay_start` on a start activity moves its SNET. Gate `npm run test:scenarios-all-files` 86 (demo, BUN4, CPOC7, Spider, PSPLIB; skips missing files).
## Engine benchmark vs P6 / Spider (OPT-020 / OPT-022, 2026-10-05)
- `npm run bench:engines` (`app/scripts/bench-engines.mjs`): the whole PSPLIB j30 / j60 / j120 dataset (1,556 instances, owner's `planlabai_dataset`, each `.sm` + its P6 `.sm.xer`) vs P6 (XER early dates, audited), AIRL Level, AIRL optimiser (seed 12, 1,500 evaluations), PSPLIB best-known (`app/bench/psplib-best-known.json`) and 9 Spider RSC exports. Results committed: `app/bench/engines-results.tsv` + `engines-summary.json`; page `docs/snapshots/2026-10-05-engine-benchmark.html` (`bench:engines-html`); doc `docs/references/engine-benchmark.md`.
- Measured: AIRL 0.26 % over the j30 optima (436/480 optimal), 0.60 % over j60 best-known, 2.65 % over j120; Spider +4.15 % longer than AIRL (7/9). GAP: every P6 XER holds the UNLEVELLED CPM (span = CPM bound in 1,556/1,556, over capacity in 1,316) so the P6 bar is not measurable until the XERs are re-exported after Level Resources in P6 (owner / ops).
- Gate: `bench:engines --quick --gate` vs `app/bench/engines-best.json` (> 1 % worse mean AIRL makespan or an infeasible plan fails), nightly in `bench.yml` (skips without `AIRL_PSPLIB_XER_DIR`); `npm run test:bench-engines` (25, synthetic, CI).
