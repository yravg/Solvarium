<!-- yraverage-hub:start -->
## yraverage Hub

This folder is linked to the yraverage Hub project `schedmate-airlschedulingengine`: http://localhost:49099/projects/schedmate-airlschedulingengine

- Every commit syncs the documents (PRD, plans, design, architecture, README, AGENTS.md, CLAUDE.md, tasks.json) to the Hub in the background. Source code is never sent.
- After changing documents without committing, run `node ~/.yraverage/hub.mjs sync` so the Hub shows them.
- `node ~/.yraverage/hub.mjs status` shows where the project stands on the Hub: cards by status and open questions.
- The `yraverage-hub` server in `.mcp.json` gives agents the board tools (claim a card, report progress, attach sessions).
<!-- yraverage-hub:end -->

## Working the Hub board

Every piece of work goes through the board so the owner sees it live on the Hub.

- Before you start, claim the card: `board_claim {project: "schedmate-airlschedulingengine", code: "T-xx-yy"}`. No card fits? Add one with `board_add_card`.
- Post `board_progress` as you go, `board_attach` each commit, then `board_report` pass or fail.
- End every commit body with the card code: `PRD: T-xx-yy`. Use the Hub card codes, not the Acumen PRD feature numbers (F42 and so on); those number the features differently and file the commit under the wrong card.

## Live sync

Edit on this checkout. `start.bat` is the local desk (http://localhost:33033). Production is https://solvarium.yraveragehub.io. Invoke `/solvarium-sync-push`: it follows `docs/ops/SYNC-LIVE.md`, pushes `main`, then runs the GitHub `deploy` workflow. A push alone does not start a runner. Do not use the DCS publish commands in this repo.

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. One rule keeps claims and Hub cards alive: heartbeat on resume, release when done (`node tools/coord.mjs heartbeat --as <you> --done "<step>" --next "<step>"`). Claims with `--card T-xx-yy` also claim that card on the Hub; the bridge needs your own key in `~/.yraverage/agents/<you>.key` and only warns when the Hub is down. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.
