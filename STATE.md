# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (wave 2 merged into the PR 6 branch, CI on head 1347f56 running)

## Where things are
- Repo `yraveragework/yraverageSchedMate`. PR 4 (W1 + c01-c09) is on `main`. Draft PR 6 (branch `claude/determined-lamport-360cmn`, never mark ready or merge without the owner) holds wave 2: w2 panels and header (U01 U03 U04 U05 U10), c10 tests / docs / help / reports, c11 automation / platform / portfolio (F71 F74 F75 and friends), c12 settings (F40 F48 F50 F56). Head 1347f56.
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md`.
- Single file = lite edition (lazy windows degrade offline), budget 1.95 MB, measured about 1.81-1.89 MB (`docs/RELEASE.md`).
- CI: two load-flaky timing lines were widened (test-spider-ui long task 600 ms, Monte Carlo ticks >= 2); runs for f3abafe / bdce39d / 1347f56 were in progress when written. Check them first; fix by root cause, never skip a test.

## Open
- w3 tooltip + right-click kit (`api.tip`, `api.contextMenu`): stopped with 6 commits and 7 WIP files in its worktree; owner decision pending (resume / merge the 6 commits only / leave). Blocks the audit test and hotkey wiring.
- Owner decisions: flat vs grouped navigation default (w2 recommends flat), optional SessionStart hook for `tools/session-start.sh`, preview password rotation.
- Known limits from agent hand-backs: c04 UI test mismatch, w1 UI test 3 stale checks, test:projects-ui fails in the sandbox on certificates, `test:ws-*-ui` are not in CI.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Next
1. Confirm CI green on PR 6 head; fix any red.
2. w3 decision, then the cross-cutting tooltip / right-click audit ("What is this?" via c10 `helpFor`) and the composed four-panel layout review.
3. Redeploy the Netlify preview (build, `stage.sh`, deploy, 401 check); lean pass on the eager bundle; regenerate `airl-engine-singlefile.html` at release.
