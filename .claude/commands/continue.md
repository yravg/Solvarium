---
description: Continue SchedMate work from STATE.md and open tickets (new or resumed session)
argument-hint: "[optional PRD id or focus, e.g. NFR-003]"
---
Continue SchedMate from the repo, not from memory. Focus (optional): $ARGUMENTS

1. Read `STATE.md`, the tail of `HANDOFF.md`, and `docs/handoff/open-tickets.md`.
2. Pick the next work. If a focus is given, take it. Otherwise: leftover tickets, then partial or missing rows in `docs/requirements/planlabai.prd.md`, highest priority first (P0, then P1). Take only items no other session has claimed; if another session is active, use a worktree, never the same checkout.
3. Claim files with `node tools/coord.mjs status` then `claim --as <you> --area "..." --files "..."`.
4. Commit each finished unit at once, staging only your own files (never `git add -A`). End the body with `PRD: <ID>` (e.g. `PRD: NFR-003`). Push to main when the gates pass.
5. Update `STATE.md` and `HANDOFF.md`, and tell me what moved.

Do not ask me to confirm. Stop only if truly blocked. Do not run `hub.mjs` or `board_claim`.
