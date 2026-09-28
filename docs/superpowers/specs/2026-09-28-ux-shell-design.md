# UX shell redesign — design

Date: 2026-09-28 · Status: draft for review · Scope: app shell only

## Why

SchedMate serves two audiences in one app:

1. Planners who run real P6 XER / Excel / Spider projects every day.
2. People who evaluate or learn resource-constrained scheduling (AIRL).

A walk through all 9 tabs (1440×900, dev server) found that neither audience
gets a clear path. The app opens on Simulate with the tour covering the chart.
The header carries about 16 controls, with benchmark datasets in the prime
slot. Nine flat tabs mix planning work with teaching tools. KPIs repeat on the
Dashboard. Red numbers have no fix action. Dates use three formats. There is no
undo.

Goal: a planner opens a project and always sees where they are, what is wrong,
and the one next step. A learner still reaches every Lab tool in one click.

The long-term aim ("combine the best of P6, Spider Project and PlanLab") is
larger than one spec. This spec covers the shell only. Feature parity items
are listed under "Later specs" and each gets its own spec.

## Constraints

- Mandatory rule (memory `chrome-only-restyle`): no colour changes to charts,
  Gantt, histograms or content views; no changes to the Projects tab
  (`src/projects/`); no changes to `src/engine/engine.js`.
- Tab keys (`projects`, `dash`, `sim`, `agent`, `how`, `gantt`, `drag`,
  `data`, `valid`) and every view component stay. Views remain dumb renderers
  of `v`.
- Chained `setState` calls use the functional form (HANDOFF.md bug class).
- All 10 test suites and `npm run build` stay green.

## Section 1 — Navigation and header (approved)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ● SchedMate │ ▤ Riverside Depot · Update 3 ▾ │   [Level] [Optimize ▸│▾] [⤓ Export] [⋯] SM │
├──────────────────────────────────────────────────────────────────────────┤
│ Projects  Dashboard  Gantt  Data  Agent  │  Lab ▾        RCPSP·cal/lags  engine ok │
└──────────────────────────────────────────────────────────────────────────┘
                                   Lab ▾ = Simulate · How it works · Drag Lab · Validation
```

**Project switcher** (`▤ … ▾`) replaces the dataset pills and the scenario
pills. Scenario pills move out of the header; the Dashboard Scenarios card
already lists and restores them. The switcher is one dropdown with three groups:

- *Open & recent*: the open Projects-store version with its version picker
  (the existing `VersionPicker`), plus the imported file if any.
- *Demos & benchmarks*: Riverside · 30, j30, j120, Surgery, Job-shop, and
  j12051_2 when loaded. Each calls the existing `initDataset(k)`.
- *Actions*: Import file… (existing `smFileRef` click), Projects home.

The switcher label always names what the engine is solving, so the header and
the Projects tab can no longer disagree.

**Tabs** in workflow order: Projects → Dashboard → Gantt → Data → Agent, then
a `Lab ▾` menu holding Simulate, How it works, Drag Lab, Validation. When a
Lab tab is open the menu button shows that tab's name in the selected style.

**Actions**

- `Level` — unchanged `onLevel`.
- `Optimize ▸` — unchanged `onOptimize`. Its `▾` half opens the existing
  Search settings popover, which gains the Time / Cost objective segment
  (moved out of the header).
- `⤓ Export` — unchanged.
- `⋯` — Back to CPM (today's `Reset`, renamed), Undo (see Section 3),
  Restart tour, Import file….

**Landing**

- The Projects store has an active version on load → Dashboard.
- Otherwise → Projects (Riverside still loads behind it, as today).
- Opening the Tutorial template → Simulate with the tour (unchanged).
- `projGo` in `App.jsx` sends opened projects to Dashboard, not Simulate.
- The tour no longer auto-starts on a plain load; it starts from the Tutorial
  template or `⋯ → Restart tour`.

## Section 2 — KPI strip and fix actions (approved)

**One strip.** The global strip keeps Duration, Total cost, Overloaded
res-days, vs CPM, Finish. The Dashboard row drops its Finish and vs CPM cards
and keeps Critical, Health score, Over capacity, Scenarios.

**Visibility.** Shown on Dashboard, Gantt, Data, Agent, Simulate, Drag Lab.
Hidden on Projects, How it works, Validation.

**Clickable cards**

| Card | Goes to |
|---|---|
| Duration, Finish | Gantt |
| Overloaded res-days | Gantt → Resources view |
| Total cost | Data (project cost fields) |
| vs CPM | Simulate |

**One next-step action.** Each KPI may carry `action: { label, onClick }`.
Only the most urgent one renders, in this order:

1. CPM baseline shown and overloaded > 0 → `Level now` on Overloaded res-days.
2. Finish past deadline (LDs > 0) → `Ask agent to accelerate` on Finish. Opens
   the Agent tab with the "Accelerate a milestone" preset filled.
3. Leveled, not optimized, gap vs CPM > 0 → `Optimize` on vs CPM.

The Dashboard Health card shows a visible `Run checks` button when no score
exists (the click already exists).

**Status tag** reads as a stage: `CPM → Leveled → Optimized ✓`, current stage
bold. Colours unchanged.

**Finish vs baseline.** When a change baseline is set (`this.changeBaseline`),
the Finish card subtitle shows the variance against the baseline finish:
`+6 wd vs baseline`, green when ≤ 0, amber 1–7, red > 7. (Plan&Schedule Bot:
forensic users read the finish as a variance, not a date.)

## Section 3 — Friction fixes

Decided with input from the Plan&Schedule Bot (Hermes profile
`plan-schedule-bot`, 2026-09-28).

**3.1 One date format: `DD-MMM-YY`** (P6 default, reads the same in every
locale; the Projects store already uses `15-Jul`). `App.fmtDate` changes once
and every caller follows. Gantt/Timeline axis ticks keep their short `DD/MM`
labels (axis internals are out of scope). The KPI "Project start" native date
input is replaced by a button showing `15-Jul-24 ▾` that calls the hidden
input's `showPicker()`, so the browser locale never leaks into the chrome.
Day-index labels (`d120`) stay on Lab tabs only.

**3.2 One-step undo.** Before Level, Optimize, Data Apply, and agent Accept,
the app stores one snapshot `{ project clone, order, orderRule, leveled,
levelEvents, display, label }` in `this._undo`. After the action a small toast
appears under the header: `Leveled · 93 → 101 wd · Undo`. `⋯ → Undo <label>`
does the same while a snapshot exists. Undo restores the snapshot and clears
it (one level only). Label names the action: "Undo Level", not "Undo". Full
history is out of scope; Scenarios already cover named alternatives.

**3.3 Predecessor cell validation.** Extract `parsePreds`
(`App.jsx:909`) into a pure `src/util/preds.js` (`parsePredText(text, selfId,
ids, prefix) → { links, errors }`). The Data grid calls it on blur: a bad
cell gets a red outline and a tooltip with the error ("unknown predecessor
A99"). A valid cell's tooltip decodes the links: "A4 · Start-to-Start · +3
d". Apply keeps using the same function, so the two cannot drift.

**3.4 Resource column headers** in the Data grid show the full resource name
as a tooltip and use up to 8 characters instead of 3.

**3.5 Agent welcome.** One greeting line plus one `Schedule summary ▸`
toggle. The duplicate "click here to view" sentence (`agent/wording.js:67`
plus the button in `AgentTab.jsx:325`) goes.

## Section 4 — Testing

- **Unit:** `scripts/test-shell.mjs` (new `npm run test:shell`, added to CI):
  `parsePredText` cases (FS default, `SS+3`, `FF-2`, bare number with prefix,
  unknown id, self link, garbage token); `fmtDate` → `15-Jul-24`; the
  next-action priority picker (pure function over overloaded / LDs /
  leveled / gap) returns the right single action for each state.
- **UI smoke:** `scripts/test-shell-ui.mjs` (Playwright, dev server on
  :5174, same pattern as `test-projects-ui.mjs`):
  1. First visit lands on Projects; with a restored project, on Dashboard.
  2. Switcher lists the demo group; picking j30 changes the label.
  3. `Lab ▾ → Simulate` opens Simulate; the Lab button shows "Simulate".
  4. KPI strip is absent on Projects and Validation, present on Gantt.
  5. Riverside at CPM shows `Level now`; clicking it leaves the status at
     Leveled and shows the Undo toast; Undo returns to CPM and the old
     duration.
  6. A bad predecessor cell shows the red outline.
- **Regression:** all 10 existing suites, `npm run build`,
  `test-projects-ui.mjs`, `test-io-ui.mjs`. Any existing assertion on the
  old `DD/MM/YYYY` KPI text is updated, not deleted.

## Out of scope — later specs

Ranked by the Plan&Schedule Bot for daily P6 planners:

1. Data-date line on the Gantt, and data date settable per version /
   scenario (forensic windows).
2. Baseline selector (BL1 / BL3 / as-built) with baseline bars and
   BL Start / BL Finish / variance columns.
3. Relationship chips with a mini-editor (type / lag) in the Data grid, and
   link decode on Gantt bar hover.
4. Sortable Activity ID column everywhere.
5. TIA / fragnet what-if view in Lab (impacted-baseline).

Also later: Ctrl+K command palette; full undo history.
