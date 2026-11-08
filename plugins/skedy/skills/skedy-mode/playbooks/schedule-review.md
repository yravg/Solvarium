### Schedule review

**Review an existing schedule the way a principal planner would.**

1. Load it: `skedy.mjs review <file> [--industry <id>]`. Note the detected industry and the data date.
2. Read the DCMA summary. Apply the pack's thresholds; explain each fail in words.
3. Read the pack's planner checks: concept matches, sequences, milestones, calendar. List each miss with the activities involved.
4. Check one-resource-one-place and just-in-time spread for the pack's exclusive resources.
5. Check the contract clock: programme basis, update interval, constraints that carry contract dates.
6. Rank findings by effect on the finish. Propose fixes; do not apply them.
7. Run the `skedy` QA gate.

**Reply:** the verdict in one line, the ranked findings (id, problem, effect, fix), the numbers from the CLI, what you did not check.
