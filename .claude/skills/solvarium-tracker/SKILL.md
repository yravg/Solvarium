---
name: solvarium-tracker
description: Refresh the Solvarium feature tracker (New features, Under development, Coming soon, Waiting on you) from handoffs and git. Use weekly, when a feature lands or changes stage, or when the owner asks what is shipped or mid-developed.
---

# Solvarium feature tracker

Data: `docs/tracker/features.json`. Page: `docs/tracker/tracker.html`. Tool: `tools/tracker.mjs`. Test: `test:tracker`.
Published copy: https://claude.ai/artifact/CMkG41GEssZgTFM7pZVAAN
Same shape as the DEMO COP tracker: one data block, regenerated from evidence, with a digest of what moved.

## Refresh

1. Run `git fetch origin`, then compare `main` with `origin/main` and every open branch by patch: `git log --cherry-pick --right-only --no-merges --oneline main...<branch>`. A commit count alone misleads after a rewrite. Anything on origin or a branch that is missing from local main is what :33033 does not show, so name it first in the digest.
2. Read `docs/handoff/*.md`, `CHANGELOG.md` `## Unreleased`, and `STATE.md`. Check a claim against git or the code before you trust it; handoffs go stale.
3. Update `features.json`:
   - Move a row by evidence only. `new` needs a commit on main. `dev` needs a next step or a blocker. `soon` means no code yet, or waiting on the owner.
   - `done` and `total` count rows of the source table. Unknown stays blank. Never invent a date or a percent.
   - Rows leave `new` after 14 days: drop them from the file, the CHANGELOG keeps them.
   - Set `where` to `main`, `live` or the branch name. Write `live` only with deploy evidence.
   - `actions` lists what only the owner can do, with the rows each one unblocks.
   - Set `seedId` and `label` to today.
4. Run `node tools/tracker.mjs`. It validates rows, handoff paths and commits, swaps the seed block, and prints the digest.
5. Run `npm run test:tracker` and `npm run test:no-client-codes` from `app/`. No client code, name or file name goes in the data.
6. Publish `docs/tracker/tracker.html` to the same Artifact URL.

## Digest (chat, short)

- Not on :33033 yet: branch, commit count, why.
- Waiting on you: the owner actions, oldest first.
- Changed since last run: the lines the tool prints.
- Not checked: say so.
