# STATE — read first, update before you stop

The one short page every session starts from. Long memory: `HANDOFF.md` (newest section at the bottom of the programme part). Rules: `CLAUDE.md`.
Keep this file under 40 lines. Replace the facts, do not append history (history goes to `HANDOFF.md`).

Updated: 2026-10-03 (wave 2 green on PR 6; owner decisions recorded; w3 resumed by a fresh agent)

## Where things are
- Repo `yraveragework/yraverageSchedMate`. PR 4 (W1 + c01-c09) is on `main`. Draft PR 6 (branch `claude/determined-lamport-360cmn`, never mark ready or merge without the owner) holds wave 2: w2 panels and header (U01 U03 U04 U05 U10), c10 tests / docs / help / reports, c11 automation / platform / portfolio, c12 settings. CI green on 5e19175 (all jobs); head now 59c0a06 (one test line).
- Programme: 87 screens (F01-F75 + U01-U12) of the canvas "SchedMate Spider Feature Screens". Contract: `docs/WORKSPACE.md`.
- Single file = lite edition (lazy windows degrade offline), budget 1.95 MB, measured about 1.81-1.89 MB (`docs/RELEASE.md`).

## Owner decisions (recorded)
- Navigation default is the FLAT tab row (`header.nav` 'tabs'); grouped navigation is opt-in. Asserted in `test-ws-w2`.
- w3 (tooltip + right-click kit, `api.tip`, `api.contextMenu`, F28 U06 U07 U08 U09 U12) is resumed: continue it, do not drop it.

## Open
- w3: fresh agent finishing the 7 WIP files in worktree `.claude/worktrees/agent-ac80c66e6182ef647` (branch ws/w3), then merges the PR branch into ws/w3. Integrator re-verifies, merges with `scratchpad/merge.sh ws/w3`, runs build + size budget + suites, pushes, watches CI.
- After w3: cross-cutting tooltip / right-click audit ("What is this?" via c10 `helpFor`), hotkey wiring, composed four-panel layout review.
- Owner: optional SessionStart hook for `tools/session-start.sh`; preview password rotation; approve the Netlify preview redeploy.
- Known limits: c04 UI test mismatch, w1 UI test 3 stale checks, test:projects-ui fails in the sandbox on certificates, `test:ws-*-ui` are not in CI.

## Rules that bit us
- Merge an agent branch with keep-both in `package.json`, `test.yml`, `App.jsx` mixins; run the suite list, build and `test:singlefile-size` before every push.
- No `pkill -f` (kills the shell), no `rm -rf` (GateGuard). Never commit another agent's WIP.
- Timing-based checks are load-sensitive on CI: wide margins (long task 600 ms, Monte Carlo ticks >= 2).
- Netlify preview: `deploy/netlify/stage.sh` into a fresh dir, deploy, check 401. No password in the repo.

## Next
1. Verify and merge w3 into the PR branch; update the PR 6 body ("Not in this PR: w3" line).
2. Cross-cutting audit and four-panel layout review.
3. Redeploy the Netlify preview once the owner approves; lean pass on the eager bundle; regenerate `airl-engine-singlefile.html` at release.
