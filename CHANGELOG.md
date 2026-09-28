# Changelog

## Unreleased

### Added
- Projects tab "Project folders" shelf: lists every file under the folders in
  `app/library.local.json` (default `AIRL_P6_DIR`) by origin (P6 .xer, Excel,
  Spider .json/.sprj, PSPLIB .sm and PSPLIB .xer, Other), with folder list,
  search, Open (in place) and "+ My projects". Files stay in their folders;
  the dev/preview server streams them. Replaces the `public/data` manifest
  shelf.
- Crews from chat: "#A12 needs 3 laborers", "Assign 2 #CRP to #A14" and
  "Release carpenters from #A14" propose crew-demand edits (one row per
  activity, before/after units per day); a structural add takes "with 2
  laborers" so new activities are no longer flagged by the DCMA unassigned-
  work check. Demand above a resource's capacity is refused.
- Crash advice with money: "What should I crash?" ranks every crashable
  activity by net saving (time + LD saving minus crash cost, AIRL on the
  current order, same numbers as the Drag Lab) and proposes the best cut.
- Scenarios (per project + version, last 10) and the updates feed now
  survive a reload.
- Templates `assign-crew` and `crash-advice` (72 in the catalog).

### Fixed
- Opening, starting or deleting the current chat while a reply is pending is
  blocked, so the reply can no longer land in another chat.
- `test-projects-ui.mjs` drives the contentEditable composer instead of the
  removed textarea.

- Agent v2: chat history (sessions with day buckets, search, fork, delete),
  13 task presets, reference chips on every reply, lessons learned from
  accepted proposals that resurface on the same scope across projects, a
  Network view of the knowledge graph over granted projects, a composer
  toolbar (attach, provider, Copy prompt) and a floating agent drawer on
  every tab. New suite `test:agent-sessions`.
- Collapsible side rails: every left and right rail (Simulate, Agent, How it
  works, Drag Lab, Data, and the agent sidebar on Gantt) folds to a thin strip
  with a chevron and remembers its state per rail.
- CI: `.github/workflows/test.yml` runs all nine suites and the production
  build on pushes to `main`, tags and pull requests. It also checks that
  `dist/data/` is absent.
- Root `README.md` with run, test and doc pointers. The original Claude
  Design brief moved to `DESIGN-BRIEF.md`.

### Changed
- Client names and project codes are out of the repository and its history.
  Tests label real fixtures Client A/B/C and read their file names from the
  gitignored `app/scripts/fixtures.local.json`. The Projects library code uses
  neutral names (`LibraryCard`, `createFromLibrary`).
- `test:spider` reads the committed 1 km road demos from
  `app/public/uploads/spider-demo/` instead of a local OneDrive folder.
- `test:xlsx` writes its export files to the system temp folder
  (`SCRATCH_DIR` overrides it).

## 1.1.0 — 2026-09-24

First tagged release since the initial Vite + React implementation (1.0.0).

### Added
- P6 semantics in the engine: calendar exceptions, the nine P6 constraint
  types, data date with actuals (retained logic), and level-of-effort
  activities. A project without them schedules exactly as before.
- Import and export for P6 `.xer`, Spider Project JSON and tab text, Excel
  vessel-Gantt `.xlsx`/`.xlsm`, and PSPLIB `.sm`, with one import panel and one
  export menu.
- Vertical Timeline mode in the Gantt tab (lanes by WBS, resource or critical
  path; PNG export).
- ARCL solver (`src/engine/arcl.js`) with Surgery and Job-shop datasets,
  problem-class detection and solver routing. New MTS (most total successors)
  priority rule.
- Projects tab: local-first project store with versions per data date, a
  navigator, templates and demos, and typed-code delete.
- DCMA checks 12 (critical path test) and 13 (schedule density), a 0–100
  health score, and a Markdown health report.
- Benchmark data in `app/public/uploads/`: PSPLIB j30, j60, j90 and j120 sets,
  and five Spider 1 km road demos.

### Changed
- Header restyled as one chrome island with the tab row merged in
  (`TabBar.jsx` removed); KPI tiles, footer and panel buttons share one button
  system. Gantt and chart internals are unchanged.
- The DCMA critical path test delays the earliest not-started critical
  activity by 10 working days and re-solves; the project finish must move by
  the same amount. Schedule density counts working activities only.
- The client project library is no longer hard-coded. The Projects tab reads
  it from `app/public/data/manifest.json`, which is gitignored with the client
  schedules, and hides the shelf when the file is missing. `npm run build`
  removes `dist/data/`, so a production build never carries client data.
- `test:xer`, `test:xlsx` and `test-io-ui.mjs` read real fixtures from
  `AIRL_P6_DIR` (default: the owner's P6 folder) and skip missing files.
- `fflate` is imported statically; the build keeps one JS chunk on purpose
  because the single-file build inlines exactly one script.

### Verified
- All nine `npm run test:*` suites, `npm run build`, and both Playwright UI
  scripts pass.
- j301_1 reaches the proven optimum 43; the stored j12051_2 order replays to
  227 d with a clean audit.
