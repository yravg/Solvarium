<!-- yraverage-hub:start -->
## yraverage Hub

This folder is linked to the yraverage Hub project `schedmate-airlschedulingengine`: http://localhost:49099/projects/schedmate-airlschedulingengine

- Documents can still appear on that board from commits. Do not run `hub.mjs` or `board_claim`. File claims use `node tools/coord.mjs`.
<!-- yraverage-hub:end -->

## Live sync

Edit on this checkout. `start.bat` is the local desk (http://localhost:33033). Production is https://solvarium.yraveragehub.io. Invoke `/solvarium-sync-push`: it follows `docs/ops/SYNC-LIVE.md`, pushes `main`, then runs the GitHub `deploy` workflow. A push alone does not start a runner. Do not use the DCS publish commands in this repo.

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. One rule keeps claims alive: heartbeat on resume, release when done (`node tools/coord.mjs heartbeat --as <you> --done "<step>" --next "<step>"`). `--card T-xx-yy` is a local label on the claim. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.
