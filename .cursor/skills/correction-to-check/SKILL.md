---
name: correction-to-check
description: Turn a repeated review correction into a check in docs/rules instead of another paragraph. Use when the same instruction shows up a second time.
---

# Correction to a check

When a correction would be written into `CLAUDE.md` or `AGENTS.md` a second time, add a rule instead.

1. Pick a kind in `docs/rules/rules.json`: `ban-call`, `ban-import`, `ratchet-count`, `require-file`, or `script`.
2. Add the rule. For a ratchet, set the cap in `docs/rules/baseline.json` to the current count from `app/scripts/rules/metrics.mjs`.
3. Show the check fail on a bad sample. The runner already does this for comments and `Date.now`.
4. Run `npm run test:rules` from `app/` and keep the run in the commit.
5. Leave one line in the prose that names the command. Do not restate the rule.
