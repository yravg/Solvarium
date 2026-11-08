# Optimize screen design canvas (G32)

One Optimize screen for any open project. Draft for the owner to look at before any app code. Roadmap row: `docs/roadmap/alice-parity.md` (G32). Sample data is the synthetic 1 km road. Colours and type are the app tokens (Inter, accent `#0A7473`, the neutral and status ramps).

Published: https://claude.ai/artifact/3jAqPx3BsDqn5P7KyYLHxf (owner review before any build).

| Path | What |
|---|---|
| `build.mjs` | Writes `index.html` |
| `index.html` | The canvas |
| `render.mjs` | Renders each board at 1440, 1024 and 390 light, and 1440 dark, into `renders/` (gitignored) |
| `assets/` | Real chrome slices, copied from `new-schedule-canvas/assets` |

Open `index.html`. OP11 is the empty state, OP12 is the error, OP13 is the same screen at 390 px.

## Coverage

| Id | Behaviour | Board | NEW or PARTIAL |
|---|---|---|---|
| O-01 | Top filter (Plans, Scenarios, Solutions), scenario list with working days and calendar days, scatter on the right | OP01 | NEW. Explore list is Development-only (`ExploreScenarios.jsx:264`). |
| O-02 | Targeted Optimization and Create New Scenario | OP02 | PARTIAL Targeted Optimization (`Acceleration.jsx:220`, `Acceleration.jsx:322`). NEW Create New Scenario on this screen. |
| O-03 | Axes chooser. Default is calendar days and total cost. Other choices: working days, end date, a milestone date, and cost parts | OP03 | NEW chooser. PARTIAL fixed pairs (`ExploreScenarios.jsx:28`, `F185WhatIf.jsx:17`). |
| O-04 | Clustering toggle for near-equal solutions | OP04 | NEW. Explore only hides a scenario (`ExploreScenarios.jsx:239`). |
| O-05 | A colour per scenario the reader can change, and numbered solutions | OP05 | PARTIAL fixed colours (`ExploreScenarios.jsx:13`). NEW colour change and numbers. |
| O-06 | Popover: Overview (duration, end date, cost, utilization, critical %), Cost breakdown, Analyze solution | OP06 | PARTIAL days and cost (`F185WhatIf.jsx:90`), utilization (`costReport.js:16`). NEW popover, end date, critical share, Analyze solution. |
| O-07 | One favourite per project; starring another clears the old | OP07 | NEW. No solution favourite in Explore or F185. |
| O-08 | Two or more dots: metrics table and CSV. Exactly two: detailed comparison, Gantt overlay and CSV | OP08 | PARTIAL two-solution compare (`ExploreScenarios.jsx:125`). NEW table for more than two, CSV and Gantt overlay. |
| O-09 | Filter solutions by cost, duration, utilization, criticality and solution type | OP09 | NEW. Explore hides a series only (`ExploreScenarios.jsx:239`). |
| D-10 | Optimize over several plans of one project | OP10 | NEW run across versions. PARTIAL version list (`store.js:4`, `ProjectsHome.jsx:167`). |
