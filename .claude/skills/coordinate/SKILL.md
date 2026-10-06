---
name: coordinate
description: Use before editing anything in this repo. Shows who holds which files, claims yours, and checks your commit does not touch another agent's work.
---

# Coordinate with the other agents (Cursor, Claude Code, Hermes)

Several agents edit this repo at once on one laptop. The live registry is shared by every worktree through `node tools/coord.mjs`. It lives in the git common dir, so it never dirties the tree and needs no commit.

1. **Look first:** `node tools/coord.mjs status`. Also read `docs/handoffs/` for the track you are on. If the main checkout shows uncommitted files, they belong to someone. Do not revert, stash or reformat them.
2. **Claim before editing:** `node tools/coord.mjs claim --as <you> --area "<what>" --files "path/a.js,dir/*" --card T-xx-yy`. Name yourself the same way every time (`cursor`, `claude-orca`, `hermes-psb`). One claim per agent. A refusal names the owner: pick other files or ask the user. Never take over a claim yourself, not even a STALE one.
3. **Work in your own worktree**, never in a checkout another agent has dirty. `git worktree add <path> -b <branch> origin/main`.
4. **Before each commit:** `node tools/coord.mjs check --as <you>`. Stage named files only (`git add <path>`), never `git add -A`, never `git stash`.
5. **Keep it alive:** heartbeat on resume, release when done: `node tools/coord.mjs heartbeat --as <you> --done "<step>" --next "<step>"`. With a `--card` claim it also sends a Hub checkpoint, and `status` shows the Hub stage. Run `node tools/coord.mjs install-hook` once so a commit whose `PRD:` card is held by someone else, or sits on a branch not on origin/main, prints a warning (never blocks). Claims older than 24 h show STALE.
6. **When done:** push or hand over, then `node tools/coord.mjs release --as <you>`.

Hot shared files (`reportsMenu.js`, `menuBar.js`, `barActions.js`, `i18n/ws/index.js`, `app/package.json`): add your change as an isolated block, never restructure. Only the claim holder may restructure them.

Commit body ends with the Hub card code: `PRD: T-xx-yy`.
