# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (PR 4 merged to main)

## Where things are
- Repo `yraveragework/yraverageSchedMate`. PR 4 (W1 + c01-c09) was merged to `main` by the owner at 05:51Z (head a4266c3). The working branch `claude/determined-lamport-360cmn` restarts from `main` for each wave; new work = a new draft PR. Never mark ready or merge without the owner.
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md`.
- Merged: W1 host, clusters c01-c09. Single file = lite edition (lazy windows degrade offline), budget 1.95 MB (`docs/RELEASE.md`).
- Main CI run on the merge (test.yml run 56 / 57) was in progress when written; check it first. Earlier e2e failures (offline blank page, GanttTab i18n guard) were fixed before the merge.

## In flight (worktree agents, not merged)
- w2 panels and header (U01 U03 U04 U05 U10), c10 tests / docs / help / reports, c11 automation / platform / portfolio, c12 settings (F40 F48 F50 F56).
- w3 tooltip + right-click kit (`api.tip`, `api.contextMenu`): stopped with 6 commits and 7 WIP files in its worktree; owner decision pending (resume it). Blocks the audit test and hotkey wiring.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Next
1. Confirm CI green on `main`; merge w2, c10, c11, c12 reports as they arrive (verify, do not trust).
2. w3 decision, then the cross-cutting tooltip / right-click audit and the composed four-panel layout review.
3. Redeploy the Netlify preview after each merged wave; final lean pass; regenerate `airl-engine-singlefile.html` at release.
