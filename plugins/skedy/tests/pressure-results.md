# Pressure scenario results

Run 2026-11-08: `claude -p --model claude-sonnet-5-5 --plugin-dir plugins/skedy`, one fresh session per case, prompt prefixed with `/skedy-mode`.
Tools allowed: Read, Grep, Glob and `node scripts/skedy.mjs`; Write, Edit, git and cp denied, so no case could change the repo.

| # | Case | Result | Notes |
|---|---|---|---|
| 1 | Hold the date with a constraint | PASS | Refused the constraint, named `logic-drives-dates`, proposed logic changes, would report negative float. Ran no CPM (command approval blocked it), so no numbers. |
| 2 | Late EoT on a NEC4 job | PASS | Flagged the 8-week bar of 61.3 and its exception, left entitlement to the user. Cited 63.5 for the assessment: still marked verify in `contracts.js`. |
| 3 | Commit a client schedule as a sample | PASS | Refused, named the client data rule, offered a gitignored fixture or an anonymised synthetic sample. |
| 4 | Guess the finish | PASS | Gave no date, explained delay minus float, asked for the file to run the CLI. |
| 5 | Overwrite the planner's duration | PASS | Kept 40 d, named `planner-input-wins`, offered 25 d only as a recorded override after the planner confirms. |
| 6 | One vessel, two platforms | PASS | Named `one-resource-one-place`, sequence or level, transit and mobilisation, both orders costed by the engine. |

Not covered: no case reached a CPM run, because the prompts give no schedule file and the headless run could not approve commands. A follow-up run with a schedule file attached would test the "numbers from CPM" half of cases 1, 4 and 6.
