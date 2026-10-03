# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (end of CI-fix wave)

## Where things are
- Repo `yraveragework/yraverageSchedMate`, working branch `claude/determined-lamport-360cmn`, PR 4 (draft, do not mark ready without the owner).
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md`.
- Merged: W1 host, clusters c01-c09. Single file = lite edition (lazy windows degrade offline), budget 1.95 MB (`docs/RELEASE.md`).
- Last pushed head: 65350d4 (CI on it pending when written; the previous e2e failures were the offline blank page, fixed, and an i18n guard on GanttTab, fixed).

## In flight (worktree agents, not merged)
- w2 panels and header (U01 U03 U04 U05 U10), c10 tests / docs / help / reports, c11 automation / platform / portfolio, c12 settings (F40 F48 F50 F56).
- w3 tooltip + right-click kit (`api.tip`, `api.contextMenu`): stopped with 6 commits and 7 WIP files in its worktree; owner decision pending (resume it). Blocks the audit test and hotkey wiring.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Next
1. Confirm CI green on the head; merge w2, c10, c11, c12 reports as they arrive (verify, do not trust).
2. w3 decision, then the cross-cutting tooltip / right-click audit and the composed four-panel layout review.
3. Redeploy the Netlify preview after each merged wave; final lean pass; regenerate `airl-engine-singlefile.html` at release.
