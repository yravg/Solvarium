# Rules

`npm run test:rules` (from `app/`) runs `app/scripts/rules/run-rules.mjs`. The runner is plain Node. It does not use ESLint. That choice is D3, and it is decided.

The kinds are `ban-call`, `ban-import`, `ratchet-count`, `require-file`, and `script`. The list is `docs/rules/rules.json`. Frozen counts are `docs/rules/baseline.json`.

## Decided

D1. Comment lines in `app/src` may not grow. The runner counts comment-only lines. A line that also has code does not count. There is no ban on comments. The frozen count is 26091. A study of the same tree counted 25454 comment lines in JavaScript and JSX only. This runner also counts TypeScript, so the numbers differ, and the ratchet uses the runner's own count.

D2. A commit made on `main` needs a body line `Evidence: <command>`. The commit-msg hook checks a local commit. A GitHub squash merge does not run that hook, so `.github/workflows/auto-merge.yml` adds `Evidence: poteto gate <sha>` when the pull request body has no such line. Other branches are not asked. Merge and revert subjects are not asked.

D3. The static check is this runner.

D4. Agent pull requests merge when the poteto gate is green. There is no waiting period. A red gate does not merge. A pull request that edits the gate itself is not auto-merged. The ruleset requires the `gate` check only, because a docs-only pull request never starts the `test` workflow. See `.github/workflows/auto-merge.yml` and `.github/rulesets/main.json`.

## What the fast run checks

Comment lines and analysis `Date.now` / `Math.random` calls may not grow. The engine may not call either, and the engine and analysis may not import React. The New tab rule and the Evidence rule still decide the way their tests say. The commit-msg hook still calls the client-code check, the New tab check, and Evidence on `main`. `docs/FEATURE-MAP.md` matches the registry. `engine.js` has no unsanctioned diff.

`npm run test:rules -- --all` also runs `test:dead`, `test:ids`, and the agent eval ratchet. The fast gate already runs those on their own, so the default run skips them.

To raise a frozen count, edit `baseline.json` in the same commit and say why.
