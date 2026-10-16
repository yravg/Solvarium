---
description: Continue SchedMate work from the Hub board (new or resumed session)
argument-hint: "[optional PRD id or focus, e.g. NFR-003]"
---
Continue SchedMate from the Hub, not from memory. Focus (optional): $ARGUMENTS

1. Run `node "C:/Users/Enrico D. Marlon/.yraverage/hub.mjs" status` and read the board at http://localhost:49099/board?project=schedmate-airlschedulingengine. Also read `STATE.md` and the tail of `HANDOFF.md`.
2. Pick the next work. If a focus is given, take it. Otherwise: in-progress cards nobody holds, then partial or missing rows in `docs/requirements/planlabai.prd.md`, highest priority first (P0, then P1). Take only items no other session has claimed; if another session is active, use a worktree, never the same checkout.
3. Claim it with `board_claim`, post `board_progress` as you go, and `board_attach` each commit.
4. Commit each finished unit at once, staging only your own files (never `git add -A`). End the body with `PRD: <ID>` (e.g. `PRD: NFR-003`). Push to main when the gates pass.
5. Finish with `board_report` pass or fail, update `STATE.md` and `HANDOFF.md`, and tell me what moved on the board.

Do not ask me to confirm. Stop only if truly blocked.
