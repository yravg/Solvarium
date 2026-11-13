# Spider "Reports and diagrams": shared handoff

Read this first if you are Cursor, Claude Code (Orca), Zedd/Hermes or plan-schedule-bot. It is the one place all agents write state. Update it in the same commit as your work.

## Goal
Spider Project has a top-level "Reports and diagrams" menu. SchedMate gets the same inside the ☰ Menus button. Source PRD: `E:\devReference\grok-review Spider Project\PRD Spider Project.html` (sections 4.2, 11.4, 11.5). Gap table: `docs/prds/spider-project-gap-audit.md` (213 rows: 112 done, 92 partial, 9 missing).

## Tracks and Hub cards
| Track | Hub card | Scope | State | Branch / worktree | Owner |
|---|---|---|---|---|---|
| R0 | T-59-13 | audit + menu shell (16 items, 12 open / 4 soon) | built, commit 0c98025d, NOT pushed | `wt/spider-r0` at `E:/devSchedule/wt-spider-r0` | plan-schedule-bot |
| R1 | T-59-14 | Resources availability report (distinct from overload), general reports polish, schedule statistics | not started | - | unassigned |
| R2 | T-59-15 | Aggregate, EVA report path, variance, 2D reports | not started | - | unassigned |
| R3 | T-59-16 | Data distribution on the graph, SP trends, probability distribution | not started | - | unassigned |
| R4 | T-59-17 | Transfer data to results statistics, PROJTRUNCATE script command | not started | - | unassigned |

Rule: before you start a track, put your name, branch and worktree in the table above and claim the files with `node tools/coord.mjs`. If a row already has an owner, do not start it; message the owner or pick another.

## Rules
- Menu registry is `app/src/workspace/logic/reportsMenu.js`. An item flips from `soon` to `open` only when it has a real window and a test. Never a fake window.
- Never edit the same checkout as another agent. One worktree per track.
- Stage named files only. No `git add -A`, no `git stash`.
- Commit body ends with the card code, for example `PRD: T-59-14`.
- Tests first: `app/scripts/test-<topic>.mjs`, add `test:<topic>` to `app/package.json`. Never delete or rename tests. EN and ID strings both.
- Do not run `npm install` bare (shell has NODE_ENV=production). Build: `node node_modules/vite/bin/vite.js build --outDir <scratch>`.
- Push goes through a merge worktree, not from a track worktree. Merge order: R0, R1, then R2 to R4.

## Known open items
- R0: `test-ws-w1-ui` is red (2 failures) on clean origin/main too, not caused by R0.
- R0: F54 truncation deep-link: window opens, active tab not confirmed.
- Leftover worktree `E:/devSchedule/wt-spider-r0-base` needs `git worktree remove --force`.

## Live claims
Do not trust this file for who holds what. Run `node tools/coord.mjs status` (registry in the git common dir). Rules: `.claude/skills/coordinate/SKILL.md`.

## Merge order for R0
R0 needs two one-line edits in files the Cursor session holds (`barActions.js` `act.props`, `test-ribbon-menus.mjs` count 12 to 13). Cursor commits its Calculation menu first; then R0 is rebased onto it, the two lines re-applied, and the menu count re-checked (the Calculation menu may change it).
