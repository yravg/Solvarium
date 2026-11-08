# Optimize screen design canvas (G32)

One Optimize screen for any open project. Draft for the owner to look at before any app code. Roadmap row: `docs/roadmap/alice-parity.md` (G32). Sample data is the synthetic 1 km road used by the new-schedule canvas. Colours and type are the app tokens (Inter, accent `#0A7473`, the neutral and status ramps).

| Path | What |
|---|---|
| `build.mjs` | Writes `index.html` |
| `index.html` | The canvas |
| `render.mjs` | Renders each board at 1440, 1024 and 390 light, and 1440 dark, into `renders/` (gitignored) |
| `assets/` | Real chrome slices, copied from `new-schedule-canvas/assets` |

Open `index.html`. Boards: OP01 ribbon entry, OP02 objectives, OP03 running, OP04 scatter, OP05 clustering on, OP06 filter and favourites, OP07 solution card, OP08 several plans, OP09 empty, OP10 error, OP11 narrow 390 px.

## Coverage

O-04, O-09 and D-10 are the inventory ids cited on the G32 row. The 5 Oct 2026 inventory text is not in this repo, so the other O titles below are the behaviours named in the G32 brief. Correct those titles against the Drive inventory before building.

| Id | Behaviour | Board | Name |
|---|---|---|---|
| O-01 | One Optimize screen on any open project | OP01 | From this brief |
| O-02 | Pick ranked objectives | OP02 | From this brief |
| O-03 | Run, with progress and cancel | OP03 | From this brief |
| O-04 | Toggle clustering of near-equal solutions | OP05 | `alice-parity.md` line 77 |
| O-05 | Solutions scatter, working days against cost | OP04 | From this brief |
| O-06 | Solution card, deltas against the base | OP07 | From this brief |
| O-07 | Apply as a new version | OP07 | From this brief |
| O-08 | Empty (no resources, no solutions) and error | OP09, OP10 | From this brief |
| O-09 | Filter by finish, cost, resource and favourite, and mark favourites | OP06 | `alice-parity.md` line 77 |
| D-10 | Optimize over several plans of one project | OP08 | `alice-parity.md` line 77 |

OP11 is the same screen at 390 px. It adds no inventory id.

## Where the pieces are today

| Piece | Today | Cited on |
|---|---|---|
| Ribbon Optimize | Starts the search at once | `styleBars.js:22`, `commands.js:212`, `schedule.js:125` |
| Model Optimize group | Opens F90 rows | `ribbon.js:106` |
| Ranked objectives | `objective.js` presets; F90 row `alice-ranked` | `objective.js:26-30`, `planlabFeatures.js:164` |
| Run progress | Corner overlay; pause and stop on F25 | `optOverlay.js:1-36`, `F25Window.jsx:145-149` |
| Scatter | Development Explore, and F185 What if | `ExploreScenarios.jsx:34`, `F185WhatIf.jsx:21` |
| Solution card and apply | F185 commits onto the open schedule; Explore saves a version inside Development | `F185WhatIf.jsx:90-94`, `ExploreScenarios.jsx:217-220` |
| Versions | A project is its cut-offs | `store.js:4`, `ProjectsHome.jsx:167-169` |
| Clustering, solution favourites, one screen for every project | Not built | OP05, OP06, OP01 |
