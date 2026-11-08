# New schedule wizard design canvas (NS-03)

Published: https://claude.ai/artifact/5NMQ2BkUSazoooyArnnz5q (version 1). PRD `docs/requirements/new-schedule.prd.md`, roadmap `docs/roadmap/new-schedule.md`.
14 boards, each with Before (today, redrawn from the source strings of HomeStarts, ScheduleBuilder, HomeDrop, not a screenshot) and After, notes, and a motion spec table (tokens from `app/src/styles.css`, `app/src/motion.css`, `app/src/util/motion.js`; reduced motion shows the final state). Live animation plays in the page, Replay restarts it.

| Path | What |
|---|---|
| `build.mjs` | Writes `index.html`; `node build.mjs <dir>` also writes the Artifact fragment there |
| `index.html` | The canvas |
| `render.mjs` | Renders 1440, 1024, 390 light and 1440 dark (reduced motion) to `renders/` (gitignored), reports overflow, broken images, errors |
| `assets/` | Real chrome slices copied from `contract-canvas/assets` |

Boards: NS01 entry points, NS02 question card and shell, NS03 calendars, NS04 resources and crews, NS05 remaining questions, NS06 thinking, NS07 drop-in, NS08 mapping, NS09 merge review, NS10 result and DCMA, NS11 agent chat, NS12 errors and empty, NS13 narrow, NS14 dark.
Open for the PRD: the canvas has 10 questions (adds Materials and cost, Activity codes, Baseline and data date from the owner brief); NS-S2 lists 9. Dark uses proposed tokens (the app has no dark theme).
