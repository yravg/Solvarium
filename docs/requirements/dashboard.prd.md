# Dashboard: one board, every Spider chart, templates, agent and add-in widgets (DSH)

Date: 2026-11-04. Owner: Enrico. Status: DRAFT, approach A taken by default (owner silent 10 minutes after the
question, per the owner's standing rule). Roadmap: [../roadmap/dashboard.md](../roadmap/dashboard.md). Live state:
[../handoff/dashboard.md](../handoff/dashboard.md). Canvas: https://claude.ai/artifact/DCPvShGCyb8N57AHjhcbD1 (source `docs/design/dash-canvas/`).

Sources studied for this PRD (2026-11-03/04):
- the code today (dashboard, Gantt panes, F55, reports menu, plugins, community, agent), file:line in section 9;
- Spider: `spdemo_strings.txt` dashboard and diagram strings, `docs/requirements/spider-reports-diagrams-parity.md`
  (RD-01..RD-13), the help-topic audit, and the 34 saved Modes of the large Spider sample project (client file, name
  withheld; decoded with `app/src/io/sprj.js`);
- the Other Levels template library on the owner's Drive (17 project-relevant Excel / PowerPoint dashboards parsed:
  chart types, grid positions, slicers, colours). These are generic business templates with dummy data and no schedule
  metric; they teach layout and template genres, not scheduling content.

## 1. Problem

Planners, project managers and executives want one screen that answers "where is this project" with the charts they
already know from Spider (cost histograms, banana curves, resource loads, material balance, cash flow, EVA, risk
trends) and the layouts they know from business dashboards (KPI strip, plan vs actual, milestone tracker). Today the
Solvarium Dashboard is a fixed overview plus hand-built custom pages with six element types, no templates, no line or
stacked chart, no export, and nothing the agent or an add-in can add to. Spider's chart power lives only in Gantt
bottom panes, tied to the Gantt timescale, at most four at a time, and Spider Modes are not imported at all. Users
rebuild the same board by hand per project, or go back to Spider or Excel.

## 2. Evidence

- Owner request 2026-11-03: "1 Dashboard which can be linked with Community shared add-ins", "not miss a single chart
  and type from Spider Project", "more templates and suggestions", "agent can work to create dashboard as well".
- The large Spider sample project defines 34 saved Modes; 15 of them carry bottom panes (43 panes) (up to 8 panes in one Mode).
  None of them survives import into Solvarium today.
- The add-in manifest already validates `dashboard.tile` and `kpi.card` placements, but no screen renders them; the
  extensions PRD promised "dashboards" on the Showcase.
- Usage evidence (how often users open the Dashboard, which custom elements they add): **TBD — needs validation via
  analytics** on the live build.

## 3. Users

- **Primary: the planner** who owns a schedule and reports it weekly. Trigger: a status date, a client report, a
  question from the PM. Wants Spider-grade charts without rebuilding them per project.
- **Primary: the project manager / project controls lead.** Trigger: weekly or monthly review. Wants a ready template
  (executive summary, cost, delay, look-ahead) and the agent to tailor it ("add a cash-flow chart for phase 2").
- **Secondary: the executive / client viewer.** Read-only. Wants a clean one-page summary with the data date.
- **Secondary: the add-in author** (community or company). Wants to publish a chart widget or a dashboard template
  once and have others install it.
- **Not for:** live BI over many data sources (Power BI class), finance ledgers, service-desk / SLA dashboards (seen in
  the Other Levels set; out of scope), cross-company data sharing.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **One chart description for everything.** A widget = a data query (what: activities, cost, cost components, resources, materials, cash, EVA, risk, trends, DCMA, milestones) + a render form (one of Spider's 18 forms, section 6) + options. The same description draws as a dashboard tile or as a Gantt pane on the Gantt timescale. Templates are bundles of descriptions. The agent writes descriptions through Propose / Accept. Add-ins share descriptions; a sandboxed code tile is the escape hatch when a description cannot draw it. Spider Modes import as descriptions. | One shared chart engine to build first; every existing pane and chart must be expressed as a description. Safe for the agent (no code), shareable, testable. | **Taken** (recommended; owner silent 10 min) |
| B | Code tiles only: every add-in widget is its own sandboxed frame drawing its own SVG. | Fast for add-in authors; the agent cannot safely author code; tiles cannot become Gantt panes; every template is a bundle of code. | Rejected |
| C | New dashboard page from scratch, replacing `ext.DASH`. | Throws away working storage, undo, versioning and tests (HT-88..93). | Rejected |

## 5. Hypothesis and success metrics

We believe **one Dashboard with a shared chart description, a template gallery, suggestions, agent authoring and add-in
widgets** will **let planners and PMs get a Spider-grade project board in minutes instead of rebuilding it** for
**planners, PMs and their executive readers**. We'll know we're right when **a new project gets a useful board from a
template in under 2 minutes and every Spider chart family in section 6 can be drawn on it**.

| Metric | Target | How measured |
|---|---|---|
| Spider chart coverage | 100 % of section 6 rows drawable as a tile and as a Gantt pane (where Spider draws it as a pane) | coverage test over the catalogue, each row with a fixture value check |
| Time to first board | under 2 minutes from "New dashboard" to a saved board with live data | timed walkthrough on the construction demo |
| Agent success | 90 % of the agent eval cases (section 7.5) produce the intended proposal | agent eval suite |
| Spider Mode import | every Mode of the large Spider sample project imports; panes with known series draw with values equal to Spider's | fixture test, skips where the client file is absent |
| Template use | TBD — needs validation via analytics after release | count of boards created from a template |

## 6. Chart catalogue: every Spider chart and pane (none may be missing)

Status today: **B** built, **P** partial, **M** missing. Every row becomes a catalogue entry (a data query + default
render form). "Pane" = also offered as a Gantt pane on the Gantt timescale.

### 6.1 Render forms (Spider uses all 18; the board needs all of them)

| ID | Form | Today |
|---|---|---|
| DSH-F01 | Per-period histogram (columns per day / week / month), Spider's default shape | P (panes, dashboard histogram) |
| DSH-F02 | Plain and stacked columns (series of a centre, or its components) | P (no stacked) |
| DSH-F03 | Line, with set line width | P (panes only) |
| DSH-F04 | Cumulative S-curve | P |
| DSH-F05 | Banana envelope: early (ASAP) and late (ALAP) cumulative together, plus current and actual | M |
| DSH-F06 | Baseline overlay series on any time chart | M |
| DSH-F07 | Income / expenditure / balance flows that go below zero (cash, financing, material IN x OUT), negative shaded | P |
| DSH-F08 | Availability line with overloads in red, plus the overloads bar strip | B (panes) |
| DSH-F09 | Probability-trend lines over status dates | B (panes) |
| DSH-F10 | Distribution: density or histogram, cumulative curve, P-lines, required-probability line | P |
| DSH-F11 | Scatter with areas (finish x cost and any two outputs) | P (fixed axes) |
| DSH-F12 | Tornado (impact and sensitivity, positive and negative) | B |
| DSH-F13 | Pie and doughnut-as-gauge | P (pie only) |
| DSH-F14 | Trigger graph | B (risk window) |
| DSH-F15 | Time x Location (lines, rectangles, buffers) | B (F72) |
| DSH-F16 | Network, tree and hierarchy charts (network, WBS, OBS, PBS, project hierarchy) | P |
| DSH-F17 | Gantt strip: compared bars with difference columns, material / risk / calendar Gantt | P |
| DSH-F18 | KPI tile and KPI strip (number, target or %, signed variance, trend spark) | P |

Business forms added from the Other Levels study (not in Spider, needed by the templates): DSH-F19 progress bar to
100 % / bullet, DSH-F20 ranked horizontal bar, DSH-F21 milestone stepper (planned vs actual, done-late / done-early /
ongoing-late marks), DSH-F22 table with status colours (action / issue / look-ahead), DSH-F23 status count chips,
DSH-F24 notes box with live tokens, DSH-F25 waterfall, DSH-F26 picture.

### 6.2 Activity Gantt pane Modes (from the large Spider sample project)

| ID | Spider Mode | What it plots | Today |
|---|---|---|---|
| DSH-C01 | 035 Project cost histogram | 3 stacked panes TOTAL / INDIRECT / DIRECT; one cost-centre series per period, owner = project or phase | P (one project-total series) |
| DSH-C02 | 037 Total cost composition | cost centre plus cost-component series (cost and tax, two currencies) | M |
| DSH-C03 | 045 Material histogram | total / indirect / direct consumption of one material per period | P (balance only) |
| DSH-C04 | 047 Material-centre composition | one pane per material in a centre (8 in the sample) | M/P (4-pane cap) |
| DSH-C05 | 050 Resource allocation | resource-centre quantity panes (labour, contract, equipment) | P |
| DSH-C06 | 055 Resource histogram, quantity and hours | resource-hours total + per resource; quantity per resource | P |
| DSH-C07 | 057 Labour-centre load composition | centre and member series in one pane | P (one summed series) |
| DSH-C08 | 059 Banana curve, total spending | cumulative cost early + ALAP | M |
| DSH-C09 | 060 Resource schedule | Gantt + quantity pane owned by a department (OBS) | P |
| DSH-C10 | 065 Materials schedule | phase-owned income, expenditure and cumulative balance | P |
| DSH-C11 | 070 / 105 Materials schedule / arrival | material Gantt bars | P (F68) |
| DSH-C12 | 100 Possible x Feasible (HR) | Gantt comparing CPM vs levelled run with start / finish difference columns (no pane) | P |
| DSH-C13 | 110 IN x OUT materials balance | per material: per-period IN / OUT and cumulative | P |
| DSH-C14 | 115 / 120 Adjusted material / resource scenario | series plus the same series from the baseline | M |
| DSH-C15 | 550 Disbursement flow | cost centre without taxes, taxes, total; per month and cumulative | P |
| DSH-C16 | 560 Financing flow | financing cost centre vs total cost | P |
| DSH-C17 | 570 Cash flow | cash-flow centre per period, cumulative, balance | P |
| DSH-C18 | 590 Time x Location | crews, buffers, clash list | P (F72) |
| DSH-C19 | User-field pane | one or more numeric user fields spread over time | P (one field) |

Gantt-only Modes without panes (001 EAP by work location, 005 by risk and responsible, 010 / 020 / 025 activity lists,
026 schedule, Link 010, 030 funds to activities, 040 materials to activities, cost centres 010) are Gantt layouts, not
charts; they import as Gantt layouts (DSH-M02) and appear in the template gallery as "Gantt views".

### 6.3 Other pane kinds and series options (Spider strings and help)

| ID | Item | Today |
|---|---|---|
| DSH-C20 | EVA pane BCWS / BCWP / ACWP, EVA shape choice, PFactor forecast | B / M (shape, forecast) |
| DSH-C21 | Success-probability trend panes (3 scenarios, Monte Carlo) | B |
| DSH-C22 | Variance trend pane (finish, cost, any target) | P (finish only) |
| DSH-C23 | Resource overloads bar | B |
| DSH-C24 | Data distribution on the graph (spread a field over time) | M |
| DSH-C25 | Pie on a pane | M |
| DSH-C26 | Series options: with plan / with fact, at begin, credit, demand, overtime only, spend type (income / expenditure), baseline, ALAP, cumulative, owner object (project, phase, WBS, OBS, activity), period | M (no pane takes series options) |

### 6.4 Report diagrams, risk, structure

| ID | Item | Today |
|---|---|---|
| DSH-C27 | Standard report diagrams: total cost, all cost components, all materials, all resources (quantity), all resources (workload), resource overload, resource availability; period by weeks | P |
| DSH-C28 | EVA, variance-trend and success-probability-trend report diagrams | P |
| DSH-C29 | Probability distribution (finish, cost): density / histogram, cumulative, required-probability line, smoothing, multi-project overlay | P |
| DSH-C30 | Distribution of activity duration and of resource peak (`d_dur`, `d_res`) | M |
| DSH-C31 | Monte Carlo scatter with areas, any two outputs | P |
| DSH-C32 | Tornado, trigger chart, risk Gantt | B / B / P |
| DSH-C33 | Network, predecessor / successor diagram, WBS chart, OBS chart, PBS chart | P / M (PBS) |
| DSH-C34 | Projects hierarchy and project Gantt; calendar Gantt | P / M |
| DSH-C35 | 2D model | P (F72 2D) |

### 6.5 Schedule-controls widgets the boards need (Solvarium data, not Spider charts)

| ID | Widget | Today |
|---|---|---|
| DSH-C36 | DCMA 14 check bar and pass / fail tiles (strict default) | P (health list) |
| DSH-C37 | Critical path and near-critical count, float distribution, float erosion trend over updates | P |
| DSH-C38 | Milestone tracker: baseline vs forecast vs actual, slip in days | P |
| DSH-C39 | SPI / CPI / BEI / CEI trend | M |
| DSH-C40 | Look-ahead table (next 2 / 3 / 6 weeks), filtered by WBS, resource, responsible | M |
| DSH-C41 | Progress by WBS / discipline (planned vs actual %) | M |
| DSH-C42 | Scenario comparison (finish, cost, peak resource per scenario) | P |
| DSH-C43 | Delay / constraint analysis (delayed vs on-time by owner, delay-day buckets) | M |

Acceptance for every DSH-Cnn row: the widget draws on the construction demo with values equal to the existing
calculation for the same thing (pane builder, report, risk run) at every period; where today's status is M, a
fixture value is written first and the widget must match it. Where Spider draws it as a pane, the same description
draws on the Gantt timescale and scrolls with the Gantt.

## 7. Requirements

### 7.1 The board

| ID | Requirement | Accept |
|---|---|---|
| DSH-001 | One Dashboard per project with pages (tabs). The fixed overview becomes the default template "Project overview", still editable. | Opening a project shows the same overview numbers as today; the overview can be edited and reset |
| DSH-002 | Grid layout: 12 columns, drag to move, drag to resize, snap; responsive to the window width (one layout, no fixed canvases). | Moving and resizing persists after reload; at 375 px width tiles stack in order, no horizontal scroll |
| DSH-003 | Page bands from the study: optional left filter rail, title band with project, data date and page tabs, KPI strip, chart rows, detail table. | Data date always visible on every page; a page without a data date cannot be saved as a template |
| DSH-004 | Board filters (WBS, phase, resource, responsible, scenario, period, status date) drive every widget on the page unless a widget opts out. | Changing the WBS filter changes every tile's values to the filtered values |
| DSH-005 | Drill-down: clicking a bar, point or slice opens the matching activities (Gantt filtered, or a list). | Clicking the critical-count tile lists exactly the critical activities |
| DSH-006 | Shared per project (stored with the project version, undo and version save as today); a personal copy per user. Viewers read only. | A viewer cannot edit; undo restores the last board edit; a personal copy does not change the shared board |
| DSH-007 | Export a page to PDF, PNG and SVG, and its data to XLSX / CSV. | Export of the "Executive summary" template matches the screen; XLSX holds one sheet per widget with its values |
| DSH-008 | Present mode: full screen, cycles pages, for a meeting screen. | Present mode hides editing controls and keeps the data date |
| DSH-009 | Accessibility: every widget has a text alternative (table of its values) and keyboard move / resize. | Screen reader reads a tile's title and values; tiles move with the keyboard |

### 7.2 Widgets

| ID | Requirement | Accept |
|---|---|---|
| DSH-010 | One widget description = data query + render form + options (title, period, cumulative, colours, thresholds, owner object, baseline overlay, units). Same description draws as a tile and as a Gantt pane. | Placing a tile "on the Gantt" makes a pane with the same values on the Gantt timescale; "Place in dashboard" from a pane makes the tile |
| DSH-011 | Catalogue of all section 6 rows, searchable, grouped by family (cost, resources, materials, cash, EVA, risk, structure, schedule controls, business). | Catalogue search "banana" finds DSH-C08 |
| DSH-012 | Numeric thresholds (RAG) on KPI tiles and on series, not status text. | A tile with SPI 0.92 and threshold red below 0.95 draws red |
| DSH-013 | Existing custom-page elements (diagram, histogram, pie, tornado, text, picture) keep working and convert to descriptions without loss. | Every board saved before this change opens with identical values |
| DSH-014 | Remove the 4-pane cap for panes built from descriptions; Gantt keeps a sensible scroll. | Mode 047 (8 panes) draws all 8 |

### 7.3 Templates and suggestions

| ID | Requirement | Accept |
|---|---|---|
| DSH-020 | Template gallery with previews on live project data. Built-in set (below), Spider Mode sets, your company's templates, Community templates (source badge as in CPA D1). | Gallery opens with previews drawn from the open project |
| DSH-021 | Built-in templates: Executive project summary; Portfolio / PMO status; Milestone tracker; Delay / constraint analysis; Cost budget vs actual; Cash flow and funding; Daily / weekly site board; Progress grid by WBS; Look-ahead and action tracker; Resource and risk performance; KPI scorecard (the 11 from the study, with schedule metrics in place of business ones); plus schedule packs: DCMA health, EVA, Monte Carlo risk, Resource levelling (possible x feasible), Materials, and one per Spider Mode family (cost 035 / 037 / 550-570, resources 050-060, materials 045-110, banana 059, scenarios 115 / 120). | Each template applies on the construction demo with no empty widget; widgets with no data say why |
| DSH-022 | Save any board or page as a template (name, description, preview, tags); export / import as a file; publish to the company or Community store. | A saved template applies to another project with that project's data |
| DSH-023 | Suggestions: the board proposes widgets from the project's data (has costs, has materials, has risk run, has baseline, has updates, DCMA failures). Each suggestion says why. | Project with a failed DCMA check gets "Add DCMA check bar: 3 checks fail"; a project without costs never gets a cost suggestion |
| DSH-024 | Template default by project kind (construction, offshore, shutdown) TBD — needs validation via owner review of the canvas. | — |

### 7.4 Spider Modes import

| ID | Requirement | Accept |
|---|---|---|
| DSH-M01 | Import Spider Modes from `.sprj` and Spider JSON export: each Mode's panes become widget descriptions (series, owner object, cumulative, baseline, ALAP, spend type, height, colour). | Every Mode of the large Spider sample project imports; Mode 035 total = indirect + direct to the penny at every period (fixture test, skips without the client file) |
| DSH-M02 | Mode Gantt layout (columns, filters, sort, scale) imports as a Gantt layout. | Mode 010 columns match Spider's list |
| DSH-M03 | Unknown style bits are kept and reported, not dropped silently. | Import report lists each unknown bit with its Mode |

### 7.5 Agent

| ID | Requirement | Accept |
|---|---|---|
| DSH-030 | The chat agent can create a board from a template, add / remove / move / resize widgets, change a widget's query or form, set filters, and explain a widget ("why is this red"). | Agent eval cases: "make me an executive dashboard", "add a banana curve for phase 2", "show cash flow monthly, cumulative", "remove the pie", "why is SPI red" each produce the intended proposal |
| DSH-031 | Agent edits go through argument normalisation and a proposal card; nothing changes before Accept; one named undo step per accepted proposal. | Declining leaves the board unchanged; undo after Accept restores it |
| DSH-032 | The agent writes descriptions only, never code. | A request for a custom code tile returns an explanation and a link to the add-in path |
| DSH-033 | The same dashboard tools are available on the other doors (MCP, `solv` CLI, WebMCP behind its switch) with the same answer for the same input, as in the CPA plan. | CLI and MCP results hash equal to the in-app result |

### 7.6 Community add-ins

| ID | Requirement | Accept |
|---|---|---|
| DSH-040 | An add-in can ship widget descriptions and templates (a new `dashboards` asset kind) without code. | Installing a template-only add-in adds its templates to the gallery with its source badge |
| DSH-041 | An add-in can ship a code tile (`dashboard.tile`, `kpi.card` placements made real): sandboxed frame, data only through the existing scoped `sol.*` calls, size from the grid. | A code tile cannot read data outside its declared scopes; uninstalling removes its tiles and leaves a placeholder that says which add-in is missing |
| DSH-042 | Share a board or template from the Dashboard to the Community Showcase (consent tick, as Gantt layouts today). | Post carries the template; another user installs it from the post |

> Status 2026-11-04: DSH-042 Publish is blocked: `server/community.mjs` must accept kind `dashboard` (file claimed by another session); the in-app share flow is built.
| DSH-043 | Existing safety layers apply unchanged: package scan, per-call guard, org policy and kill list, scope tiers. | Killed add-in's tiles stop drawing and say why |

## 8. Scope

**MVP (milestones 1-3):** the shared chart description and catalogue for section 6.1 forms F01-F13, F18 and the
cost / resource / material / cash / EVA / risk rows; drag-and-resize board with filters and data date; 6 built-in
templates (Executive summary, Milestone tracker, Cost, Cash flow, Resources, DCMA health); agent create / add / remove
/ explain through proposals; tiles as Gantt panes both ways.

**Out of scope**
- Live connectors to outside data (ERP, Power BI) — not a scheduling need yet.
- Cross-project portfolio boards beyond what F75 already shows — needs the portfolio PRD first.
- Service-desk / SLA / sales templates from the Other Levels set — not project controls.
- Agent-written code tiles — safety rule (DSH-032).
- Real-time multi-user co-editing of one board — boards save per version like the rest of the project.

## 9. Where it lands today (for /plan; not requirements)

- Board storage `project.ext.DASH` (`app/src/workspace/logic/dashboardCompose.js:4-62`), edits through `api.setExt('DASH')`
  with undo (`app/src/state/workspace.js:98-108`); overview data `app/src/state/dashboard.js:20-108`; views
  `app/src/views/DashboardTab.jsx`, `DashCompose.jsx`.
- Gantt panes `PANELS` (`app/src/analysis/gantt/settings.js:17`), builders `app/src/state/ganttView.js:542-555`, pane cap
  `app/src/analysis/gantt/diagrams.js:7-34`, layouts `app/src/analysis/gantt/layouts.js`.
- Reusable renderers: `analysis/reports/charts.js`, `workspace/logic/distribution.js`, `lob.js`, `diagrams.js`,
  `analysis/timecost/playback.js`, `workspace/shell/bits.jsx` Histogram, `c09kit.jsx` HBars, `c10kit.jsx` Gauge.
- Add-ins: placements `app/src/plugins/manifest.js:38-40` (`dashboard.tile`, `kpi.card` validated, not rendered),
  asset kinds `plugins/assets.js:15-19`, view tree without a chart node `plugins/viewTree.js:13`, install
  `community/install.js`.
- Agent: no dashboard tool; precedent `chatTlChart` (`workspace/logic/chatWire.js:171`), roster `chart-agent`
  (`agent/roster.js:46`), tiers `agent/tiers.js`.
- Spider Modes: `layouts.Source` `<Diags><Diag>` is never parsed by the importer.
- Registry: rows HT-88..93 done; HT-461/462 partial ("Place in Dashboard" unverified); RD-01..RD-13 in
  `spider-reports-diagrams-parity.md` overlap DSH-C rows and are tracked here from now on.

## 10. Delivery milestones

| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 0 | Canvas | Before / After boards for the board, gallery, catalogue, agent and add-in flows; owner review | complete (published; owner review open) | canvas-to-app-html |
| 1 | Chart description + catalogue core | every section 6 row has a query with a fixture value check (no UI) | complete | `b5c42d361` |
| 2 | Board v2 | drag / resize grid, filters, data date, export, present mode; old boards open unchanged | complete | `661a52abe`..`b1c1e2492`, gaps `2be349c83`..`22c69a633` |
| 3 | Tiles = panes | any description draws as a Gantt pane and back; 4-pane cap lifted | complete | `e22134116`..`b6a9a9f8e`, gaps `db0446873` |
| 4 | Templates + suggestions | gallery, 11 + pack templates, save / import / export, suggestions | complete | `469a31093`, `e0b8c05a0` |
| 5 | Spider Modes import | Modes of the sample project import with value equality | complete | `ff3133110` |
| 6 | Agent | agent tools, eval cases, other doors | complete | `75d43e373`..`dd62a2a11`, doors `2aa3509ec` |
| 7 | Add-ins | `dashboards` asset kind, code tiles, Showcase share | complete except Showcase Publish (server claim, owner) | `aae077558`..`f5688cdd9` |
## 11. Open questions

- [x] Personal copy vs shared board: both (manager decision D4, 2026-11-04, owner asleep under mandate). Built: the shared board per project plus a personal copy per user in this browser (DSH-006, step 2).
- [x] Template defaults by project kind (DSH-024): no forced default per kind (D4); the Empty page ranks the templates by the data the project has (suggestTemplates).
- [ ] Style / Style1 bit meanings in Spider Modes beyond bit 64 = cumulative are inferred; confirm against Spider
      screens before DSH-M01 claims value equality for every pane.
- [x] RD-07 text (possible x feasible as demand curves) contradicts the sample (Gantt with difference columns): follow the sample (D4).
- [x] PowerPoint export of a page: no (D4); PDF, PNG, SVG, XLSX and CSV stay.

## 12. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Rewriting panes on a shared description changes today's pane values | M | H | value-equality tests per pane before switching; old builders stay until equal |
| Spider style bits misread | M | M | DSH-M03 keeps and reports unknown bits; fixture checks on known Modes |
| Code tiles leak data | L | H | existing sandbox, scopes and guard; no new data path |
| Board slow on big projects (2,000+ activities, many tiles) | M | M | widgets compute lazily when visible; measured on the largest fixture |
| Client names leak into templates or commits | L | H | templates never store project names; commit-msg hook unchanged |

---
*Status: DRAFT — requirements only. Implementation planning per milestone via /plan.*
