# Catalogue map: B1 catalogue items on every page

Design only. No app code changed. Owner brief: reuse the uiux catalogue code, do not rebuild it. Scope: the 19 boards of `docs/handoff/main-pages-ui.md` with their sub-tabs, and the 24 screens of `next-projects.md` (4), `next-windows.md` (5) and `next-light.md` (15). The 36 "follow" windows of `next-light.md` have no spec of their own and are not mapped.

Updated 2026-11-01. Source: `E:/dev/yravgUIUX` commit `a86681b5`, `src/own`. Paths below are relative to it. All 56 candidate pages were opened at `?tpl=B1` (no page errors) and their source read; `S\catmap-shots` holds the pictures.

## Result

- 88 pages and sub-tabs: **14 fit** (5 of them weak), **70 no fit**, 3 left by rule, 1 in the Files pilot. Three more shell items were checked: 2 fit, 1 no fit.
- The catalogue is a kit for AI products and sales dashboards. Solvarium's pages are dense data editors and app-drawn charts, so most fits sit on the Agent, Models and Reports pages. That is the honest size of it: the screens that are not listed as fit stay as they are, on `design/ui`.
- **Budget.** The single file has about 56 KB left. The Files pilot alone takes 27.5 KB of it. Pilot plus the first 5 items of the build order fits (51.5 KB); item 6 reaches 56.5 KB. The whole map is 117.8 KB, so **it needs a budget decision from the owner**: about 62 KB over, 4.0 MB to about 4.07 MB, still under the 4 MiB ceiling of 4,194,304 bytes. See "Vendor list".

Reading the tables. Jev read the text evidence (`app/src/agent/systemOne.js`, script `S\tools\catmap-jev.mjs`), not pictures: fit, risk of a lost feature, value to a daily planner, 0 to 1. Fit needs Jev at 0.33 or more and my source read agreeing; below 0.45 it is marked weak. Jev agreed with every no fit (0.15 or less). Two I had as fit it rejected, and they went to no fit: Validation and Team Members. Added KB is base64 of gzip of minified code, the unit the single-file budget is measured in, on top of the core.

## What decides how an item is built

1. **Two modes.** *Component*: import the vendored piece, it is props-driven and self-contained. *CSS mode*, every Screen: the screen function wraps `AppShell` (the catalogue sidebar, which must not come) and hard-codes its data, so a page uses the screen's CSS and class names with its own markup and real data, as `page-files` does. Tree shaking drops `AppShell` and the sample data. Blocks and Components keep working in Component mode. Rule, test ids and re-sync: `app/vendor/yravg-b1/README.md` on branch `ui/files`.
2. **Test ids.** No piece takes `data-testid`. Must-stay ids are set after render, the `Tagged` pattern in `ProjectsHome.jsx`. A popover or fold that unmounts loses its ids, so anything tests read stays ours.
3. **React 18.** The source targets 19. `<style href precedence>` (101 files) is not hoisted, so each instance renders its own `<style>`; it works. `ref` as a prop is ignored, in `inline-diff` and `review-center`: the imperative handle is not available, nothing here needs it.
4. **Strings.** Pieces hold English `aria-label`s (2 to 7 each in the fits) and some literals. Visible text with a prop goes through `tr`. The rest needs `Tagged` or stays English, which the UI rule does not allow, so each build lists its strings.
5. **Dark.** The app's dark theme is a filter on `html` (`invert(1) hue-rotate(180deg)`, `workspace/logic/a11y.js`) and does not set `data-theme`. Pieces switch on `.dark, [data-theme="dark"]`, so they stay on their light palette and the filter turns them dark with the app. Do not set either on the app.
6. **Accent.** Pieces use their own variables (`--ui-apc-*`, `--accent` #4469fc). Each page overrides them to the teal in its own CSS. Vendored files are not edited.
7. **Names.** `data-table-plus` is `components/data-table.t1.tsx` and `command-menu-plus` is `components/command-menu.t1.tsx`. The `r/*-plus.json` registry files are the classic set, a different component: do not use them. `*-clean` wrappers (`change-summary`, `message-actions`, `filter-menu`, `progress-tracker`, `tool-call-card`) re-export `src/affect/vendor/components/<slug>-clean.tsx`, which must be vendored too.

## Plan

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| Dashboard · Overview | analytics, Screen (CSS mode) | `screens/analytics.t1.tsx` | `ui-as-rev__head`: page title, compose bar, Recalculate. `__stats` and `__stat`: the 10 tiles, finish date first, no minibars because tiles have no series. `__breakdown` list: Health checks, Critical path, Milestones. `__products` bar rows: Resources, Scenarios. | Page tabs and P1 pages, zoom, layouts, `IndicatorTiles` (shared with F52), the three-column order, click targets, signal dots, reasons on empty tiles. | Float distribution histogram. No `KpiChart`: the dashboard has no time series, a chart there would be invented. | 1.4 | 0.79 / 0.20 / 0.51 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Projects home (shelf, Portfolios and documents) | pilot | files + folder, Screen | Piloted by `page-files` in `E:/devSchedule/wt-files`. | None. | - |
| F2 Project Window (U01) | no fit | command-menu-plus, Component | A palette card for one query, not a browsable window of 170 entries. It has no favourites, star, drag to the rail, role preview, gated reason or Ctrl and Shift open modes, and all of those must stay. | None. | 0.03 |
| Dashboard · custom pages P1.. | no fit | kpi-board, metrics-dashboard, Blocks | Elements are the user's own Diagram, Histogram, Pie, Tornado, Text and Picture. `kpi-board` needs a series per stat, `metrics-dashboard` hard-codes its data and takes only title and site. | Every element, drawn by the app. | 0.05 |
| Data · Activities | no fit | data-table-plus, Component | It copies `rows` into its own state, and an input exists only while one cell is edited. The page needs an input per cell with `dur-<id>`, `pred-<id>`, `req-<id>-<rid>`, aria labels, `data-bad`, blur-to-commit, read-only rows, a select cell and thousands of rows on the current path. Column types are title, tag, link, number, text. | None. | 0.03 |
| Data · Project and resources | no fit | data-table-plus, Component | Same reason as Activities, and the Resource availability section stays by owner rule. | Resource availability. | 0.15 |

## Schedule

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Gantt (bars and tabs) | no fit | filter-menu, Component | Filters here is a condition builder over fields (F24), not a checkbox list. Canvas and toolbars have no catalogue match. | Gantt canvas, timeline, playback. | 0.05 |
| Simulate | no fit | no candidate | Animated priority list, bars and live bottom bar run on App.jsx state. Nothing in the catalogue draws these. | Manhours histogram (owner rule), schedule bars, resource profiles, convergence. | - |
| How it works | no fit | progress-tracker, Component | A tick list that completes tasks; the page is a five-step explainer with a stage and Prev and Next. | All how-it-works drawings. | 0.03 |
| SolvaDrag | no fit | data-table-plus, Component | Rows carry Run all, crash pick and cut handlers and the what-if sits beside them. A closed grid loses those cells. | Sample schedule chart, drag results. | 0.09 |
| Time and cost · Crash | no fit | agent-ledger, Component | The step log is a computed sequence with one Undo of the last step, not a list of reversible records. | Cost curve, delay view, logic network preview. | 0.10 |
| Time and cost · Candidates | no fit | data-table-plus, Component | Library `Select` per row and add-back buttons stay; the grid has no such cell. | None. | 0.04 |
| Time and cost · Network | no fit | no candidate | A drawing with its toolbar. | AON and AOA network, S-curve, playback. | - |

## Analyse

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| Assurance · Quality | evals, Screen (CSS mode) | `screens/evals.t1.tsx` | Same case table as Validation: the 14 checks with `dcma-N` rows, verdict filter, stats row for the guards. | `dcma-chip-N` jump row, thresholds, constraint mapping, scheme, export menu, drill. | None. | 2.8 | 0.49 / 0.31 / 0.33 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Validation | no fit | evals, Screen (CSS mode) | Jev 0.13: `evals` would take over the one table that is the whole page, and the rail and drill stay ours anyway. Quality scores 0.49 on the same mapping, so build Quality first and let the owner decide whether Validation follows. | None. The eval pass-rate chart and prompt diff are not taken. | 0.13 |
| Assurance · Parity | no fit | no candidate | Result and mismatch tables on the shared `Table`; no comparable item. | None. | - |
| Assurance · Scorecard | no fit | analytics, Screen | Landed flat; the 12 headline cells are `KpiBand`, the waterfall and float bars are app drawings, so only the tile look would change. | Waterfall, float bars, composite, trend. | 0.12 |
| Assurance · Metrics | no fit | no candidate | A scheme editor with weights, filter builder and fixture preview. No such item. | Score bands. | - |
| Assurance · Ribbon | no fit | no candidate | Project by metric matrix with its own drill. | Ribbon matrix. | - |
| Assurance · Fuse | leave | no candidate | Owner rule: Fuse untouched. | Fuse grid. | - |
| Assurance · Cleanse | no fit | review-center, Component | It reviews one item at a time from a queue. Cleanse decides many rows in a table with bulk actions, rule toggles and split edits. The spec wanted only its decision column, which is not separable, and it is the largest single item. | Projected score. | 0.05 |
| Assurance · Benchmark | no fit | no candidate | KPI band, quartile bar and library table already on shared pieces. | Quartile bar. | - |
| Forensics · Compare | no fit | filter-menu, Component | The change-type rail is a single choice with counts, not grouped multi-select. | Overlay bars, milestone history. | 0.10 |
| Forensics · EoT register | no fit | date-range-picker, Component | Range only, no single date. `DateInput.jsx` already reads and types DD/MM/YYYY. | None. | 0.12 |
| Forensics · Windows | no fit | no candidate | Window cells and longest path are forensic displays. | Window path, half-step. | - |
| Forensics · Half-step | no fit | no candidate | Same as Windows. | Half-step rail. | - |
| Forensics · TIA | no fit | stepper-form, Component | Its panes hide the steps; TIA keeps fragnet and form on screen together. | Fragnet diagram. | 0.06 |
| Forensics · Trend | no fit | kpi-chart, Component | Every chart is drawn by the app from real per-revision values; the rule forbids a demo chart in its place. | S-curve, SPI(t), CPLI, float, forecast, bands. | 0.11 |

## Risk and report

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| Reports · Reports (narrative rewrite) (weak) | inline-diff, Component | `components/inline-diff.t1.tsx` | `original`: the drafted paragraph. `suggested`: the same paragraph in the model rewrite. `onChange`: the kept text. Shown only while a rewrite is open. | Pack list, Cover and template, the document view, frozen and issued banners, `rewrite-undo`, `rewrite-note`. | None. | 9.0 | 0.33 / 0.11 / 0.24 |
| Reports · Agent (weak) | cited-answer + approval-card + change-summary, Components | `components/cited-answer.t1.tsx`, `components/approval-card.t1.tsx`, `components/change-summary.t1.tsx` | `segments`: answer sentences with `cite`. `sources`: the report sections cited, `site` the section name, `quote` its line. A proposal goes in approval-card `details` and `preview`; its effects in change-summary `changes`. | `agent-ask`, chat list, verdict line, `proposalExpired`, `shortcuts={false}`. | None. | 8.7 | 0.39 / 0.17 / 0.61 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Risk · Inputs | no fit | data-table-plus, Component | 28 rows of real selects with `<id> O\|ML\|P\|distribution\|basis` labels and a per-row error line. | Correlation scatter and matrix. | 0.10 |
| Risk · Results | no fit | no candidate | Owner rule: build as the mock draws it. Distribution, confidence and tornados are the page. | Distribution, tornados, path Gantt. | - |
| Risk · Register | no fit | data-table-plus, Component | Live inputs and selects in rows, heat map beside it; same cell contract as Data. | Heat map. | 0.12 |
| Risk · Paths | no fit | plan-vs-actual, Component | Timed in ms of a run; paths are activity chains on the working-day grid. | Path Gantt. | 0.11 |
| Risk · Exposure | no fit | breakdown-chart, Component | Would add a chart the page does not have. The page needs folds, which it has. | LD exposure figures. | 0.04 |
| Risk · Cost risk | no fit | no candidate | Run bar, tiles and table on shared pieces. | Cost distribution. | - |
| Risk · Scenarios | no fit | no candidate | The spec says leave the layout. | Scenario results. | - |
| Risk · Weather | no fit | no candidate | Limits table and workable strip. | Workable strip. | - |
| Risk · Benchmark | no fit | no candidate | Tiles and tolerance inputs on shared pieces. | Benchmark curve. | - |
| Risk · Acumen | leave | no candidate | Mirrors the source tool layout on purpose (`acr-*`). | Acumen views. | - |
| Reports · Monthly | no fit | no candidate | Belongs to Forensics; a generated document. | Monthly document. | - |
| Reports · Trace | no fit | trace-waterfall, Component | The name matches, the content does not. It draws run spans on a time axis with tokens and cost; Trace maps a report figure to its source. | Trace rows. | 0.05 |
| PlanLab | no fit | task-board, Block | Status is a fact from the feature audit, not a card people drag. Runners, inputs and the table with area bands would all be lost. | Runner results. | 0.05 |

## Assist

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| Agent · page frame (weak) | agent-chat, Screen (CSS mode) | `screens/agent-chat.t1.tsx` | `ui-as-chat__main` and `__bar`: Thread and Network tabs, Try examples, Templates, Build, Audit, status tag. `ui-as-brief` with `__seg` tabs: History, Model, Updates. | Left pane (the catalogue sidebar does not come), References, stored rail state, the under 760 px fold, the `compact` dock path unchanged. | Network tab graph. | 2.9 | 0.44 / 0.16 / 0.36 |
| Agent · busy state | thinking-state, Component | `components/thinking-state.t1.tsx` | `steps`: live step labels as `{kind:"step",label}`. `doneLabel`: the elapsed line. | `ProcessingSteps` for a finished reply and for the dock, `agent-busy`, `agent-stream`, `mono` details, `InlineHashes`. | None. | 5.2 | 0.61 / 0.19 / 0.40 |
| Agent · message tools | message-actions, Component | `components/message-actions.t1.tsx` | `actions` copy and feedback, `onCopy`, `onFeedback`, `reasons` from i18n. | `MsgTools` extras, `RefChips`; the dock keeps its own. | None. | 8.1 | 0.70 / 0.12 / 0.45 |
| Agent · proposal | approval-card + change-summary, Components | `components/approval-card.t1.tsx`, `components/change-summary.t1.tsx` | `title`, `risk`, `description`: what the proposal does. `preview`: `agent-impact-table`. change-summary `changes`: finish, cost, float deltas. `approveLabel` Accept, `denyLabel` Reject, `editLabel` Re-run. | Accept as draft, scenario name, held, plan-only and view-only tags, Set baseline, `agent-accept*` ids through `Tagged`, `shortcuts={false}`. | Impact table. | 9.5 | 0.47 / 0.34 / 0.56 |
| Agent · Templates overlay | prompt-library, Component | `components/prompt-library.t1.tsx` | `templates`: `QUERY_TEMPLATES` with `title`, `category`, `body`, `variables`. `onUse`: sends the filled prompt. | `agent-templates`, Close, project binding, the dock path. | None. | 9.0 | 0.60 / 0.11 / 0.57 |
| Agent · Audit log | agent-ledger, Component | `components/agent-ledger.t1.tsx` | `entries`: `at`, `action` = `r.text`, `system` = `r.user`, `change` = `[r.before, r.after]`, `detail` = joined `r.changes`, `reversible:false` so no Undo shows on a permanent record. | Head row with retention line, storage warning, CSV, Close, the past-retention column. | None. | 5.4 | 0.54 / 0.22 / 0.50 |
| Models · Connections | integrations, Screen (CSS mode) | `screens/integrations.t1.tsx` | `ui-as-int-section` groups: Set up, Add connection. Row: `ProviderRow` mark, name, status text, state. | Detail form `ProviderCard` keyed by `p.id:p.rev`, kept mounted. `integration-settings` does not fit it: its fields are fixed to site URL, time zone and API key. `models-health` span. | None. | 1.1 | 0.66 / 0.27 / 0.36 |
| Models · Accuracy benchmark (weak) | evals, Screen (CSS mode) | `screens/evals.t1.tsx` | `ui-ev__stats`: Rule parser, Broad set, counted not scored. Case table: `Misses` rows with `ScorePill`. | Run, model select, autoresearch, not-run row. | None. | 2.8 | 0.35 / 0.41 / 0.22 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Agent · composer and empty thread | no fit | assistant-home + chat-composer | Both are closed: `Composer` takes placeholder, onSend and busy only, `ChatComposer` a fixed model menu. There is no slot for `agent-attach`, chat mode, apply mode, provider, model, speed, mentions or grants. | None. | 0.07 |
| Agent · tool steps | no fit | tool-call-card, Component | Needs name, status, args, result. A step here is a label, a detail and milliseconds, so the card would open empty. | None. | 0.08 |
| Agent · Task presets and Analysis | no fit | prompt-library, Component | A two-column shelf that needs about 640 px; the pane is about 260 px and presets send on one click. | None. | 0.10 |
| Agent · model select | no fit | model-picker, Component | Speed, quality and cost bars have no data here, and native `agent-model-provider` is read by tests. | None. | 0.09 |
| Agent · History, Updates | no fit | agent-inbox, Component | Past chats are not running tasks with lanes. | None. | 0.10 |
| Agent · Build a schedule | no fit | agent-run, Screen | A full run page at 146 KB of source with its own approval, plan and tools; `ScheduleBuilder` logic stays and has no such data. | None. | 0.05 |
| Models · left pane | no fit | model-picker, Component | Same as the Agent select; Chat default, Agent apply and Readiness are plain fields. | None. | 0.11 |
| Models · Agents | no fit | memory-panel, Component | Memory here is read-only text from the roster; the panel edits, pauses and forgets. | None. | 0.07 |
| Models · Solvers | no fit | no candidate | A two-column definitions table. | None. | - |
| Team · Members | no fit | settings-billing, Screen (CSS mode, Members tab) | Jev 0.29. The landed page already has these rows on `Table`, and the Invite Popover cannot be used because `team-invite-*` must stay mounted, so only the row look would change. | None. | 0.29 |
| Team · Shared knowledge and lessons | no fit | memory-panel, Component | Its add row has no kind select and it edits text in place, which the server store does not. | None. | 0.06 |
| Mobile | leave | no candidate | Triage verdict: leave, phone page, no shell. | Digest tiles. | - |

## Projects sub-screens

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| Plan & limits | usage-meter + settings-billing, Component and Screen (CSS mode) | `components/usage-meter.t1.tsx`, `screens/settings-billing.t1.tsx` | `total` and `used`: active slots. `limits`: archives this week, storage. `resetAt`: next reset. `plan`, `unit`. `onUpgrade`: the existing upgrade. `ui-sb-card ui-sb-plan`: rules. `ui-sb-tray` rows: slots. Invoices table look: Decision audit. | Import refused block, radios in one fieldset, Retention, `∞` for Pro (`total` needs a number, so Pro shows our band), `plan-audit.csv`, `?plan=downgraded`. | None. | 12.6 | 0.50 / 0.31 / 0.50 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Setup | no fit | setup-guide, Component | Its tasks are user ticks; `tc-completeness` is computed from the fields. | LD chart. | 0.11 |
| Portfolio · Simple | no fit | crm, Screen | Pipeline stages and saved views have no counterpart, and the table is the same closed grid as data-table-plus; `run-simulation` and score cells need buttons. | Trend arrows. | 0.06 |
| Portfolio · Detail (Submittals, Progress) | no fit | review-center + task-board | Gates and rounds are tables with route editors; a kanban or a one-at-a-time queue loses them. | Finish preview. | 0.08 |
| Admin · Plans | no fit | settings-billing, Screen | Its plan cards sell a plan; this is a three-row limits editor. | None. | 0.05 |

## Next windows

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| U11 Activity centre | no fit | agent-inbox, Component | Three fixed lanes with agent, tools and sources in a 430 px popover; save strip, Do not disturb and notes stay and jobs have none of those fields. | Job bars (`act-bar-*`). | 0.05 |
| F108 Formulas | no fit | no candidate | A formula list and editor. | None. | - |
| U02 Windows and layouts | no fit | no candidate | A utility list. | None. | - |
| F05 Storage, Save as and versions | no fit | dropzone, Component | Upload is one button and no progress exists; the window is a version table. | None. | 0.05 |
| F45 Interchange fidelity | no fit | dropzone, Component | `f45-native-drop` reads one file at once in the browser; progress, type badges and retry have nothing to show. | Fidelity matrix. | 0.09 |

## Light boards

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| F85 Health checks (weak) | evals, Screen (CSS mode) | `screens/evals.t1.tsx` | Same case table: rule, check, count, result, grouped. `ui-ev__stats`: the KPI band. | `f85-f-*` rows, exports at the tab row, activity chips. | None. | 2.8 | 0.40 / 0.28 / 0.31 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| F23 Project properties | no fit | settings-billing, Screen | The same `Field` grid the board draws; the General tab adds cards. | None. | 0.09 |
| F52 Signals & indicators | no fit | no candidate | List and detail form on `SideNav`. | Marker table. | - |
| F15 Links | no fit | data-table-plus, Component | 14 columns, pair properties and tools; same cell contract as Data. | None. | 0.08 |
| F14 Resource loading | no fit | breakdown-chart, Component | A chart drawn by the app. | Histograms and profiles. | 0.10 |
| F89 Workspace home | no fit | no candidate | A settings table. | None. | - |
| F26 Bulk editing | no fit | inline-diff, Component | It diffs prose; the preview here is a table of field changes. | None. | 0.08 |
| U12 Discoverability | no fit | command-menu-plus, Component | A reference sheet, nothing to run. | None. | 0.09 |
| F69 Interruptions | no fit | no candidate | A chart driven by a form. | Interruption chart. | - |
| F71 Script editor | no fit | no candidate | An IDE; the catalogue has no editor. | None. | - |
| U06 Quick access | no fit | no candidate | Three lists. | None. | - |
| F24 Filters and sort | no fit | filter-menu + combobox, Components | A condition builder, not checkbox groups; the spec keeps the native Sort select for its search by typing. | None. | 0.06 |
| F56 Themes and accessibility | no fit | settings-billing, Screen | Radios, contrast tables and real colour samples. | Sample palettes. | 0.09 |
| U05 Bottom panel | no fit | no candidate | A 760 x 380 strip. | None. | - |
| F03 Calendars | no fit | date-range-picker, Component | A week grid and exceptions, no range. | Week grid, hour bars. | 0.08 |

## Shell, outside the page list

| Page or sub-tab | Item | B1 source | Real content into its parts | Stays our own code | Data displays that stay | Adds KB | Jev fit / risk / value |
|---|---|---|---|---|---|---|---|
| F28 Command palette (`quick/Palette.jsx`) (weak) | command-menu-plus, Component | `components/command-menu.t1.tsx` | `groups`: Recent, Suggested, then results. `label`, `hint` the menu path, `keys` the shortcut, `onRun`: run or flash the reason. | Greyed rows with a reason: `CommandItem` has no disabled, so `Tagged` sets it. `searchPalette` ranking must replace its own filter. | None. | 11.2 | 0.34 / 0.37 / 0.54 |
| Activity and phase comments (inspector) | comments-panel, Component | `components/comments-panel.t1.tsx` | `comments` from `client.comments(schedule)`, `currentUser`, `onAdd`. | Live channel, counts, `insp-comments`. The `/edit` command stays unused. | None. | 6.8 | 0.50 / 0.30 / 0.44 |

| Page or sub-tab | Verdict | Checked | Why | Data displays that stay | Jev fit |
|---|---|---|---|---|---|
| Toast stack | no fit | toaster, Component | App toasts go through `app.toastUndo` and one state value with Undo and error rules; a second store for a look. `hotkey="F8"` also needs turning off. | None. | 0.07 |

## Candidates read

Bytes are the B1 source file. "Bundle" is what it adds on its own with its imports and `AppShell` in, min then base64 KB; a Screen in CSS mode costs the Adds KB of its row instead. The `-clean` wrappers are measured with their small demo. Pulls are the `_affect` pieces and `_shared`.

| Item | Kind | Source | Bytes | Props | Hard-coded | Pulls | Bundle KB | Used for |
|---|---|---|---|---|---|---|---|---|
| analytics | Screen | `screens/analytics.t1.tsx` | 19051 | Shell props only | All: `CHANNELS`, `STATS`, `PERIOD_DATA` | screen-stage, app-shell, icons, filter-menu, setup-guide, button, _shared, kpi-chart | 111.0 / 41.1 | Dashboard, CSS mode |
| metrics-dashboard | Block | `blocks/metrics-dashboard.t1.tsx` | 38278 | `title`, `site`, `defaultRange`, `defaultMetric`, `onExport` | All: no data prop | _shared | 25.5 / 10.5 | no fit |
| kpi-board | Block | `blocks/kpi-board.t1.tsx` | 38210 | `data`, `ranges`, `segments`, `formatMoney` | None, but every stat needs a series | _shared | 25.4 / 10.4 | no fit: no series on any page that is not already drawn |
| kpi-chart | Component | `components/kpi-chart.t1.tsx` | 16962 | `title`, `value`, `delta`, `labels`, `series`, `format` | None | - | 11.7 / 5.5 | no fit: charts stay app drawn |
| settings-billing | Screen | `screens/settings-billing.t1.tsx` | 77201 | `defaultTab`, shell props | All. Holds its own copy of `UsageMeter` | screen-stage, _shared, button, segmented-control, icons, app-shell, filter-menu, setup-guide | 157.7 / 57.5 | Plan & limits, CSS mode |
| agent-chat | Screen | `screens/agent-chat.t1.tsx` | 44217 | Shell props | All | screen-stage, button, _shared, icons, assistant-chat, glass-folder, thinking-state, app-shell, filter-menu, setup-guide | 168.0 / 61.7 | Agent frame, CSS mode |
| agent-run | Screen | `screens/agent-run.t1.tsx` | 146076 | `steps`, `draft` plus shell props | Defaults in file, 146 KB | screen-stage, _shared, button, inline-diff, icons, app-shell, filter-menu, setup-guide | 214.6 / 76.7 | no fit |
| assistant-home | Screen | `screens/assistant-home.t1.tsx` | 885 | Shell props; `Composer` takes `placeholder`, `onSend`, `busy` | All | screen-stage, assistant-chat, glass-folder, thinking-state, icons, app-shell, filter-menu, setup-guide | 122.5 / 45.9 | no fit: closed composer |
| crm | Screen | `screens/crm.t1.tsx` | 72767 | Shell props | All, with its own `DataTable` copy | screen-stage, icons, app-shell, filter-menu, setup-guide | 131.7 / 50.4 | no fit |
| evals | Screen | `screens/evals.t1.tsx` | 40139 | Shell props | All: `CASES`, `VERSIONS` | screen-stage, button, _shared, inline-diff, kpi-chart, segmented-control, app-shell, icons, filter-menu, setup-guide | 163.6 / 61.7 | Quality, F85, benchmark, CSS mode |
| integrations | Screen | `screens/integrations.t1.tsx` | 39480 | Shell props | All: `APPS`. They survive tree shaking, so take the CSS line alone | screen-stage, button, _shared, app-shell, icons, filter-menu, setup-guide | 115.3 / 47.1 | Connections, CSS mode |
| onboarding | Screen | `screens/onboarding.t1.tsx` | 51468 | `defaultStep`, `onComplete`, shell props | All | screen-stage, button, _shared, segmented-control, icons, app-shell, filter-menu, setup-guide | 137.7 / 51.0 | no fit: Start wizard is a dialog the spec leaves alone |
| trace-waterfall | Component | `components/trace-waterfall.t1.tsx` | 74147 | `root` span tree with times, tokens, cost | None | _shared | 36.5 / 14.1 | no fit |
| plan-vs-actual | Component | `components/plan-vs-actual.t1.tsx` | 38110 | `steps` with ms, `now` | None | _shared | 27.8 / 10.5 | no fit |
| breakdown-chart | Component | `components/breakdown-chart.t1.tsx` | 33410 | `records`, `dimensions`, `measures` | None | - | 23.8 / 9.3 | no fit: would add a chart |
| filter-menu | Component | `components/filter-menu.t1.tsx` | 2083 | `groups`, `value`, `onChange` | None | filter-menu-clean | 17.6 / 7.4 | no fit on a page; already in core through `app-shell` |
| review-center | Component | `components/review-center.t1.tsx` | 104786 | `items`, `onDecide`, `onUndo`, `reasons`, `ref` handle | None | _shared | 61.5 / 23.4 | no fit; 22.7 KB |
| comments-panel | Component | `components/comments-panel.t1.tsx` | 27123 | `comments`, `currentUser`, `onAdd`, `onRunEdit` | None | - | 19.4 / 8.0 | Inspector comments |
| change-summary | Component | `components/change-summary.t1.tsx` | 1112 | `changes`, `period`, `title` | None | change-summary-clean | 7.8 / 3.7 | Proposal |
| model-picker | Component | `components/model-picker.t1.tsx` | 40612 | `models`, `value`, `onChange`, thinking, web search, effort | None | _shared | 24.2 / 10.1 | no fit: no metrics to show |
| task-board | Block | `blocks/task-board.t1.tsx` | 44820 | `tasks`, `statuses`, `labels`, `people` | None | - | 25.1 / 9.3 | no fit |
| progress-tracker | Component | `components/progress-tracker.t1.tsx` | 1440 | `steps`, `autoPlay`, `onChange` | None | progress-tracker-clean | 11.4 / 5.1 | no fit |
| usage-meter | Component | `components/usage-meter.t1.tsx` | 44400 | `total`, `used`, `limits`, `periods`, `resetAt`, `daily`, `onUpgrade`, `plan`, `unit` | None | _shared | 28.0 / 10.8 | Plan & limits |
| setup-guide | Component | `components/setup-guide.t1.tsx` | 17226 | `groups`, `onChange` | None | - | 12.5 / 4.7 | no fit; in core through `app-shell` |
| date-range-picker | Component | `components/date-range-picker.t1.tsx` | 37378 | `value`, `presets`, `compare`, `min`, `max` | None | - | 25.0 / 9.5 | no fit: no range control on any page |
| combobox | Component | `components/combobox.t1.tsx` | 40024 | `options`, `multiple`, `value`, `onChange` | None | _shared | 24.9 / 10.3 | no fit |
| toaster | Component | `components/toaster.t1.tsx` | 46262 | `position`, `hotkey`, `duration`, global `toast()` | None | - | 21.4 / 9.6 | no fit |
| dropzone | Component | `components/dropzone.t1.tsx` | 32924 | `accept`, `maxSize`, `onUpload` | None | - | 23.0 / 9.5 | no fit: nothing uploads with progress |
| approval-card | Component | `components/approval-card.t1.tsx` | 34875 | `title`, `risk`, `details`, `preview`, `children`, `onApprove`, `onDeny`, labels | None | - | 20.5 / 8.2 | Proposal, Reports Agent |
| cited-answer | Component | `components/cited-answer.t1.tsx` | 39566 | `segments`, `sources`, `pagesRead`, `action` | None | - | 24.2 / 9.6 | Reports Agent |
| message-actions | Component | `components/message-actions.t1.tsx` | 5618 | `actions`, `onCopy`, `onFeedback`, `reasons` | None | message-actions-clean | 27.0 / 11.1 | Agent |
| thinking-state | Component | `components/thinking-state.t1.tsx` | 31728 | `steps`, `doneLabel`, `stepMs` | None | - | 16.0 / 6.5 | Agent |
| tool-call-card | Component | `components/tool-call-card.t1.tsx` | 5992 | `name`, `status`, `args`, `result` | None | tool-call-card-clean | 26.8 / 11.1 | no fit |
| prompt-library | Component | `components/prompt-library.t1.tsx` | 42256 | `templates`, `onUse`, `onCopy` | None | _shared | 26.5 / 10.3 | Templates overlay |
| agent-ledger | Component | `components/agent-ledger.t1.tsx` | 30931 | `entries`, `onUndo`, `onRedo` | None | - | 15.5 / 6.5 | Audit log |
| memory-panel | Component | `components/memory-panel.t1.tsx` | 50313 | `memories`, `onAdd`, `onEdit`, `onPause`, `onForget` | None | _shared | 32.3 / 11.9 | no fit |
| agent-inbox | Component | `components/agent-inbox.t1.tsx` | 31329 | `tasks`, `onApprove`, `onReject` | None | _shared | 19.7 / 8.0 | no fit |
| inline-diff | Component | `components/inline-diff.t1.tsx` | 37962 | `original`, `suggested`, `onChange`, `ref` handle | None | _shared | 23.7 / 10.2 | Narrative rewrite |
| data-table-plus | Component | `components/data-table.t1.tsx` | 48016 | `title`, `columns`, `rows`, `tagTones`, `editable`, `onRowsChange` | None; `rows` is copied into state once | - | 27.1 / 11.1 | no fit: an input exists only while editing |
| command-menu-plus | Component | `components/command-menu.t1.tsx` | 32900 | `groups`, `placeholder`, `onRun`, `onClose` | Default groups only | - | 24.5 / 12.1 | Command palette (weak) |
| files, folder | Screen | `screens/files.t1.tsx`, `screens/folder.t1.tsx` | 11446, 12305 | Shell props | All | see pilot | - | Pilot by `page-files`, not reviewed here |

## Build order

Rank = fit + value / 2 - risk / 2, then moved only where a piece depends on an earlier one (Reports Agent needs the proposal pieces). One commit per row, Before and After on the page's board, global checks, `test:surface` loses nothing. Start after the Files pilot lands. Comments and the palette sit last because they are outside the page list.

| # | Page | Item | Rank | Jev fit / risk | Cumulative KB with pilot | Inside 56 KB |
|---|---|---|---|---|---|---|
| 1 | Dashboard · Overview | analytics | 0.94 | 0.79 / 0.20 | 28.9 | yes |
| 2 | Agent · message tools | message-actions | 0.86 | 0.70 / 0.12 | 37.1 | yes |
| 3 | Agent · Templates overlay | prompt-library | 0.83 | 0.60 / 0.11 | 45.6 | yes |
| 4 | Agent · busy state | thinking-state | 0.72 | 0.61 / 0.19 | 50.5 | yes |
| 5 | Models · Connections | integrations CSS | 0.71 | 0.66 / 0.27 | 51.5 | yes |
| 6 | Agent · Audit log | agent-ledger | 0.68 | 0.54 / 0.22 | 56.5 | no |
| 7 | Plan & limits | usage-meter + settings-billing CSS | 0.59 | 0.50 / 0.31 | 68.4 | no |
| 8 | Agent · proposal | approval-card + change-summary | 0.58 | 0.47 / 0.34 | 78.2 | no |
| 9 | Reports · Agent | cited-answer | 0.61 | 0.39 / 0.17 | 86.4 | no |
| 10 | Agent · page frame | agent-chat CSS | 0.54 | 0.44 / 0.16 | 89.3 | no |
| 11 | Assurance · Quality | evals CSS | 0.50 | 0.49 / 0.31 | 91.8 | no |
| 12 | F85 Health checks | evals CSS, already in | 0.42 | 0.40 / 0.28 | 91.8 | no |
| 13 | Reports · Reports (narrative rewrite) | inline-diff | 0.40 | 0.33 / 0.11 | 101.0 | no |
| 14 | Models · Accuracy benchmark | evals CSS, already in | 0.26 | 0.35 / 0.41 | 101.0 | no |
| 15 | F28 Command palette (`quick/Palette.jsx`) | command-menu | 0.43 | 0.34 / 0.37 | 111.5 | no |
| 16 | Activity and phase comments (inspector) | comments-panel | 0.57 | 0.50 / 0.30 | 117.8 | no |

Row 6 is about 0.5 KB over 56 KB on this measure, and each bundle is measured alone, so the real single-file figure must be read from `test:singlefile-size` after each commit. The full build is a whole-file gzip and may come in a little lower.

## Vendor list

Into `app/vendor/yravg-b1/`, copied unchanged, same relative paths, one CSS export line where a screen needs it (`app/vendor/yravg-b1/README.md` on branch `ui/files`). Source bytes are repo size. Bundle bytes are what the single file grows by: unused sample data and `AppShell` drop out, so 903 KB of source becomes about 118 KB.

| Layer | Files | Source bytes | Bundle KB |
|---|---|---:|---:|
| Pilot, on `ui/files` | `_shared.tsx`, `_affect/app-shell`, `button`, `filter-menu`, `glass-folder`, `icons`, `screen-stage`, `setup-guide`, `screens/files.t1` | 184,627 | 27.5 |
| Shared pieces other files import to resolve | `_affect/assistant-chat`, `inline-diff`, `kpi-chart`, `segmented-control`, `thinking-state` | 124,814 | 0 unless imported |
| Screens, CSS mode | `screens/analytics.t1`, `integrations.t1`, `settings-billing.t1`, `agent-chat.t1`, `evals.t1` | 220,088 | 10.7 |
| Components | `components/message-actions.t1`, `prompt-library.t1`, `thinking-state.t1`, `agent-ledger.t1`, `usage-meter.t1`, `change-summary.t1`, `approval-card.t1`, `cited-answer.t1`, `inline-diff.t1`, `command-menu.t1`, `comments-panel.t1` | 328,471 | 79.5 |
| Wrapped MIT files | `src/affect/vendor/components/change-summary-clean`, `message-actions-clean` (keep the licence text) | 44,753 | in the row above |
| **Total** | 32 files, 23 new | **902,753**, 718,126 new | **about 118** |

Budget in `app/scripts/test-singlefile-size.mjs`: `BUDGET_BYTES` 4,000,000, ceiling 4,194,304, about 56 KB left. Owner's choice:

- Keep 4.0 MB: pilot plus rows 1 to 5, stop near 51.5 KB.
- Raise to about 4.07 MB: the whole map, with the headroom note in `docs/RELEASE.md`, as on 2026-10-31.
- Rows 2 and 3 cost the most of the first five, 16.6 KB. They could wait if Dashboard, Connections and the busy state are what the owner wants to see first.

Cheaper CSS: `screens/integrations.t1` keeps its `APPS` array through tree shaking (14.7 KB). The figure above assumes its one CSS line goes in a small file of its own instead, 1.1 KB. That is the one departure from "copy unchanged".

Not vendored, measured for the owner: `review-center` 22.7 KB, `memory-panel` 10.8, `model-picker` 8.8, `tool-call-card` 7.3, `Composer` 10.6, `toaster` 8.6. A full Screen with `AppShell` is 41 to 77 KB.

## Not checked

No item was mounted inside the app; only the pilot has run there. Fit is from source, the catalogue page and Jev. Added KB comes from esbuild, not the Vite single-file build. German-length strings, 1024 px and keyboard are per build. Dashboard, Agent and Models have landed since their specs, so re-read the live page before each build. Jev reads my text, so its agreement on no fit is not independent of how I wrote it.
