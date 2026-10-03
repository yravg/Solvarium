# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (all 87 screens built; PRs 7 8 9 10 merged; PR 6 = w2 + w3 + merge of main, last to merge)

## Where things are
- Repo `yraveragework/yraverageSchedMate`. On `main`: PR 4 (W1 + c01-c09), PR 7, PR 9, PR 10 (PostgreSQL port, async db layer), PR 8 (Xendit / Paddle billing).
- PR 6 (branch `claude/determined-lamport-360cmn`): w2 panels and header (U01 U03 U04 U05 U10), c10 tests / docs / help / reports, c11 automation / platform / portfolio (F30 on the async db, migration 013, billing routes in `ROUTES`), c12 settings, w3 (F28 U06 U07 U08 U09 U12 + universal tooltips and right-click help).
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md` (incl. "Tooltips and right-click help": `api.tip`, `api.contextMenu`, `data-tip`, `data-help`).
- Single file = lite edition (lazy windows degrade offline), budget 1.95 MB (`docs/RELEASE.md`).

## Owner decisions (recorded)
- Navigation default is the FLAT tab row (`header.nav` 'tabs'); grouped is opt-in. Asserted in `test-ws-w2`.
- Merge every open PR, then the owner continues locally (Orca desktop).

## Open
- Owner: confirm the 12 `sharedKey` features that keep a Spider built-in key; preview password rotation; approve the Netlify preview redeploy; optional SessionStart hook for `tools/session-start.sh`.
- Unverified provider notes (Xendit / Paddle live, PostgreSQL on a real server) are in the bodies of PR 8 and PR 10.
- Known limits: c04 UI test mismatch, w1 UI test 3 stale checks (no screen is "planned" any more), test:projects-ui fails in the sandbox on certificates, `test:ws-*-ui` and test:analysis-ui are not in CI / need browsers.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Timing-based checks are load-sensitive on CI: wide margins.
- After the PostgreSQL port every server module uses `await db.all/get/run/exec/tx`, `?` placeholders, `INSERT ... RETURNING id` via `get()`, a `.pg.sql` twin where dialects differ, and joins `SUITES` in `test-server-pg.mjs`.
- Every route the server registers must be in `ROUTES` (`workspace/logic/hostedApi.js`); `test-ws-c11-server` compares them.
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Next
1. CI green on the PR 6 head, then merge PR 6 (owner authorized).
2. Redeploy the Netlify preview once the owner approves; regenerate `airl-engine-singlefile.html` at release.
3. Cross-cutting tooltip / right-click audit and four-panel layout review in the local session.
