# Home tab PRD (HOM)

Owner: Enrico. Status: owner answered Q1 to Q8 on 2026-11-02. Every row below matches canvas version 3, except the rows marked "not on canvas v3", which need a board. Nothing is built.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA. Roadmap: [../roadmap/home-tab.md](../roadmap/home-tab.md). Live state: [../handoff/home-tab.md](../handoff/home-tab.md).

## Problem

A planner who opens Solvarium meets the Projects page, with its table, ribbon and side panes, or the Assist page, with presets, history, model pickers and modes. Both are right for detail. Neither answers the first need of a visit: "I have a schedule file and one question."

The owner's words: "We already have Assist tab which was the 'Chat-tab' of previous version before the revamp. I think we better maintain it under Assist and have different kind of Chat tab which name it as Home. At home we basically can drag & drop schedule etc on simpler form than Assist tab which have the detail." And, on the reference: "I want it dedicated home tab like http://localhost:55105/#/ But I want it to be much more professionals and having Solvarium design token."

On Assist and the component library, 2026-11-02: "assist basically like the lab for the agentic works and memories. Both shared the same knowledge & improvements if any." And: "I want most of the https://uiux.yraveragehub.io/components/ template B1 to be also there on the agent tab as part of the agentic features and showcase of our uiux app."

## What Home is

A dedicated first tab with its own menu bar and one page: a greeting, the Skedy composer, the B1 Dropzone, a short list of ways to start, and recent schedules as cards. It follows the Home screen of yraverageMilestone (canvas board H01) in structure. It takes its look from Solvarium: template B1, Neutral, teal accent, Inter, the tokens of `app/src/styles.css`.

Assist is the lab: it keeps every control it has and gains four sub-screens for agentic work (Review, Team, Runs, Knowledge) built from real B1 components. Home is a second front door to the same Skedy, the same chat store, the same importers, the same memory and lessons. It adds no second agent and no second importer. What one learns, the other shows.

## What Home does NOT do

| Not on Home | Where it stays | Why |
|---|---|---|
| Scenario on a proposal, diff per edit | Assist | Home shows the proposal summary with Accept, Reject and Review in Assist |
| Chat history, session search, fork, tags | Assist | Home shows the latest exchange only |
| Task presets, Analysis presets, query templates | Assist | Home has six fixed starts |
| Provider, model, mode (Ask, Plan, Agent), apply mode, fast reply | Assist, Models | Home shows one read-only status chip |
| @ specialist call and # mention picker | Assist | Typed text still reaches the same parser. The picker does not show |
| Processing steps, references, impact tables, network view, audit log | Assist | Detail lives where detail is read |
| Project management: rename, delete, duplicate, share, versions | Plan > Projects | Home opens a project and nothing more |
| Ribbon, document row, Navigator, right dock, bottom pane | Every other tab | Home is a page with its own menu bar (HOM-007, HOM-008). Stored state stays |
| Banners, emoji | Not shown | Owner asked for a professional page |

## Requirements

Priority: P0 ships first, P1 follows. Status: every row is `missing`.

### Tab and page

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-001 | P0 | Home is the first group of the tab row. Order: Home, Assist, Plan, Schedule, Resources, Analyse, Risk, Report, PlanLab, Assure, Add-ins, New. | `hdr-group-home` is the first tab at every width. At 1024 px it stays visible and other groups fold into More. `mappingTable().missing` stays empty (`test:ws-w2`). |
| HOM-002 | P0 | Home is a page: the ribbon, the document row, the Navigator, the right dock and the bottom pane do not show on it. Title row, tab row, icon rail and status bar stay. The Home menu bar takes the ribbon's place. | On `#tab=home` none of the five shows. Leaving Home restores each with its stored state: the stored layout is the same before and after. |
| HOM-003 | P0 | The app opens on Home. A deep link keeps working. | A fresh start lands on `#tab=home`. `#tab=gantt` lands on the Gantt. Owner answer Q1. |
| HOM-004 | P0 | The Home tab opens Home. The Plan tab opens Plan on Projects, with every control it has (Q7). | `test:surface` passes with no control moved to `removed`. Go to Plan on Home opens Projects. |
| HOM-005 | P1 | The page shows one context line under the greeting: schedule name, activities, data date. | The line matches the status bar project and the data date. With no project see HOM-041. |
| HOM-006 | P1 | The greeting uses the local time of day and the signed-in name. One line is picked at random per visit from a small list per time of day. Night lines may joke, as in "Still up, Enrico? The critical path can wait until morning." | At 14:00 it can read "Good afternoon, Enrico". At 01:00 a night line shows. With no name the comma goes and the line still reads correctly. Every line is in `ws.home.*`. No line claims a fact about the schedule. |

### Menu bar (not on canvas v3)

Owner, 2026-11-02: "Home tab needs its own menu bar custom and make sure it's detailed just like milestone.yraveragehub.io". Milestone's detailed menu is its Ribbon: named tabs, labelled groups, a sentence on what each tab does. Its Home also has a top bar and a side menu. This PRD takes all three, listed in `docs/design/home-tab-canvas/reference/milestone/menu-items.md`. Board HM15 confirms this reading and the final items. Milestone is the reference for structure and detail, not for look.

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-007 | P0 | Home has its own detailed menu bar in the ribbon's place, with tabs and labelled groups for a planner's first step. Proposed tabs: File (new, open, import, recent, export), Connections (P6, MS Project, Spider, Excel, models), Skedy (ask, presets, memory, Assist), View (recent as Cards or Table, theme, language, panels), Help (shortcuts, command palette, tutorials, about), Quick access. Each tab ends with one sentence on what it does. | The bar shows on `#tab=home` only. Every item calls an existing command from `cmdRegistry`, or is left out. No dead control. An item that needs a schedule is disabled with the reason, as in HOM-041. |
| HOM-008 | P0 | Home has a side menu in the groups of Milestone's: New chat; Schedules (up to 5 recent with activity counts, then View all); Places (Projects, Assist, templates, Models); the add-ins that exist in the app; a footer with workspace, language and theme. It opens in the left panel beside the icon rail, never as a second icon strip and never as a floating window. | Each entry opens its screen. Schedule rows and counts match the Projects store. View all opens Projects. The open or closed state is remembered per user. |
| HOM-009 | P0 | The menu bar and side menu follow the global rules: tokens only, keyboard, 1024 px, every string in `ws.home.*`. The side menu starts closed at 1024 px. Menu bar tabs that do not fit fold into More. | At 1024 px no item is lost and there is no sideways scroll. Arrow keys move between tabs. Esc closes the side menu and focus returns to its toggle. |

### Composer

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-010 | P0 | A plain multi-line text box, Attach, a schedule chip, a Skedy status chip and Send. No other control. A plain hint reads "Enter sends · Shift+Enter new line". | The composer holds exactly those five controls. Enter sends. Shift+Enter makes a new line. Empty text keeps Send disabled. |
| HOM-011 | P0 | Send uses the Assist path: `onAgentSend`, the same chat session, `normalizeArgs` then `resolveEditIntent`. | A question sent on Home appears in the open Assist thread with the same text and reply. The model cannot edit directly (`test:agent` green). |
| HOM-012 | P0 | The status chip is read-only: the model in use, or "Rules" when no model is connected. Clicking it opens Models. | No connected model: the chip reads "Skedy · Rules" and a question still gets a rule-engine reply. Connected model: the chip names it. |
| HOM-013 | P0 | The schedule chip names the open schedule and lists recent ones, with "All projects" last. Picking one opens it through the Projects `requestOpen`. | The list shows up to 5 rows from the Projects store. Picking one opens it and the context line updates. Esc closes the list and keeps the choice. |
| HOM-014 | P1 | While Skedy works, Send becomes Stop and the page shows one line, "Skedy is working". | Stop ends the turn with the same call as the Assist Stop. The line is an `aria-live="polite"` region. |

### Drag and drop, import

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-020 | P0 | A schedule file dragged over Home highlights the Dropzone as the drop target. A drop anywhere on the page counts. The rest of the page fades and stays readable. The global `drop-overlay` does not show on Home. It stays on every other tab. | With `dropOver` set on Home the Dropzone shows its active state and `.drop-overlay` is absent. On Gantt the overlay still shows. |
| HOM-021 | P0 | A drop or Attach calls `importFile(file, { preview: true })`. No new reader. Accepted: P6 `.xer`, `.xml` and `.p6xml`, MS Project `.xml`, Spider `.json` and `.sprj`, `.xlsx`, `.xlsm`, `.csv`, PSPLIB `.sm`, `.txt`. | Each format opens from Home with the same result as from Projects (`test:xer`, `test:xlsx`, `test:spider`, `test:sprj`, `test:projects`). Attach also accepts `.sprj`, which the `accept` lists of today leave out. |
| HOM-022 | P0 | While the file is read, its Dropzone row shows the file name, its size and a progress line. Recent schedules fold away until the check result shows. | An 11 MB `.xlsx` shows the row within 100 ms of the drop. Typing is not blocked. |
| HOM-023 | P0 | The check result shows inside the composer, not as a modal: format badge, file name, activities, links, data date, warnings, "The open project stays as it is until you press Import", Cancel, Import. Data comes from `state.importPreview`. | Cancel leaves the open project byte for byte. Import opens the file as `previewConfirm` does today. |
| HOM-024 | P0 | The existing import steps keep working from Home: sheet picker, Spider login, project picker for a multi-project XER, column mapper for a workbook with no task table. | Each step opens from a Home drop of a synthetic file and returns to Home. |
| HOM-025 | P0 | When several files are dropped, the first is imported and the page says how many were left out. Today the rest are dropped with no message. | Dropping 3 files shows "2 other files were not imported. Drop one file at a time." |
| HOM-026 | P1 | After Import the context line updates and the three schedule starts stay on offer. | Each start sends its preset text about the new schedule. The previous schedule comes back through version history. |
| HOM-027 | P0 | The drop area is the real B1 `Dropzone`, vendored from `src/own/components/dropzone.t1.tsx`, under the composer. `onUpload` calls `importFile`. `accept` and `maxSize` come from the existing guard (50 MB). File rows show name, size, progress, retry and remove. | The source is copied, not re-created. A dropped file shows one row with progress. A failed file shows the guard message on its row. HOM-023 and HOM-060 still hold. The registry URL `r/dropzone-clean.json` returns 404 and `r/dropzone.json` is not B1, so the vendored file is the source. |

### Start from

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-030 | P0 | Six starts: Import a schedule, New project, Build with Skedy, Schedule health, Critical path, Schedule summary. A "More in Assist" link sits in the section header. | More in Assist opens the Assist presets. Health, Critical path and Summary send the `dcma`, `critical` and `summary` presets of `agent/presets.js`. Import opens the file picker. New project opens the Projects flow. Build with Skedy opens the existing `ScheduleBuilder`. |
| HOM-031 | P0 | Recent schedules show as cards with a small schedule thumbnail, 3 cards, with a Cards or Table switch (segmented control) and Go to Plan. Table keeps name, code, activities, data date and edited. Data comes from the Projects store. The thumbnail is drawn from the schedule's own activities, not a screenshot. Owner answer Q2 overrides the "preview shows no schedule data" rule for Home; `app/src/design/DESIGN.md` gets the same note when this row is built. | Enter or click on a card or row opens it. Values match Projects. The switch is remembered per user. Go to Plan opens Plan. When the store has too few, demos fill the list, tagged Demo. A schedule with no dated bars shows its first WBS rows. |

### No project open

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-040 | P0 | "No project open" means neither a saved Projects version (`projActive()`) nor any loaded schedule with activities is open. The built-in start plan with activities counts as an open schedule so the header chip and Home tiles stay aligned. | Fresh browser with the built-in start plan loaded: the schedule chip names it and schedule-dependent Home tiles are active. When no schedule with activities is open, the chip reads "No schedule" and those tiles are disabled. |
| HOM-041 | P0 | The context line reads "No schedule open". The placeholder asks for a file or a project description. Starts that need a schedule are disabled with the reason "Needs a schedule". | Health, Critical path and Summary are `aria-disabled` with the reason in `title`. Import, New project and Build with Skedy work. |
| HOM-042 | P0 | A question sent with no schedule gets a plain reply on Home and starts no edit. | "Delay Groundworks by 10 days" returns "Open or drop a schedule first." and no proposal. |
| HOM-043 | P1 | Recent schedules is an `EmptyState` with Open a demo. | It shows only when the store holds no project. Open a demo uses `DEMO_CHOICES`. |

### Answer and links to Assist

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-050 | P0 | Home shows the latest question and answer above the composer. The Dropzone and Start from fold away while an answer shows and return with New question. Recent schedules stay. | The text renders through the Assist `Markdown` piece. A long answer stops at 12 lines with "Read in Assist". |
| HOM-051 | P0 | Each answer names its source: schedule and data date. | The line matches the stamp of the reply. |
| HOM-052 | P0 | Open in Assist goes to the same thread at the same message. | The Assist tab opens, the message is in view and keyboard focus is on it. |
| HOM-053 | P0 | A proposal shows on Home as a summary: what changes, how many edits, and "Nothing has changed yet", with Accept, Reject and Review in Assist. Accept on Home and in Assist call the same apply path and write the same decision (Q4). | Accept on Home changes the schedule with the same result and undo as Accept in Assist. A decision made on one screen shows as decided on the other. Reject leaves the schedule unchanged. Review in Assist opens the proposal card. |
| HOM-054 | P1 | Show on Gantt follows the matched activities of the reply, as `MatchRows` does. | The Gantt opens with the same selection as a click in Assist. |
| HOM-055 | P0 | Nothing changes the schedule from Home without Accept. Level, optimize and commit progress show as a proposal first. | "Level resources" sent on Home shows a proposal and the schedule is unchanged until Accept. The audit of 2026-11-02 found these paths commit directly today (`state/agent.js`, `agent/analysisLive.js`), so this row routes them through a proposal on Home. |

### Errors the user can see

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-060 | P0 | A failed import shows inside the composer with the file name, the reader's message, "Your open project was not changed", Try another file, Retry and Copy details. The Dropzone folds away while the panel shows. The toast does not also show on Home. | For a text file named `.xer` the panel reads "This file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened." It stays until dismissed and has `role="alert"`. |
| HOM-061 | P0 | Each existing guard shows its own message: too large (over 50 MB), `.mpp`, empty, unsupported extension, damaged XML, no activities. | One synthetic file per guard shows the `import.*` or `parity.import_*` text unchanged. |
| HOM-062 | P0 | A failed Skedy turn shows the error on Home with Retry and Open in Assist. The typed text stays. | With a provider that returns an error, the text is kept and Retry sends it again. |
| HOM-063 | P1 | When a connected model is unreachable, the chip reads "Skedy · Rules" and a one-line note says so. | A blocked provider request shows the note. Rule replies still work. |

### Accessibility

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-070 | P0 | Every action works by keyboard. Attach is the keyboard path for drag and drop. | Tab order: menu bar, side menu when open, composer, Attach, schedule chip, status chip, Send, starts, recent rows. The focus ring shows at each stop. |
| HOM-071 | P0 | State changes are announced: reading, ready to import, failed, reply received. | A polite live region carries each. Failures use `role="alert"`. |
| HOM-072 | P0 | Text meets 4.5:1 on the token backgrounds. Colour alone carries no state. | A contrast check passes in the light and dark themes. Each state has text. |
| HOM-073 | P0 | Motion respects `prefers-reduced-motion`. | With reduce set, the drop highlight and progress line do not animate. |

### Width and language

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-080 | P0 | Works at 1024 px wide. The page column shrinks to fit, starts move from 3 to 2 columns, and Edited drops first from the recent table. The Dropzone does not show at this width, as on board HM07. Attach and a drop anywhere on the page still import, and the composer takes the drop highlight. | No horizontal scroll at 1024 × 768. No control is clipped. The composer stays above the fold. |
| HOM-081 | P0 | Every string is in `app/src/i18n/ws/`, keys `ws.home.*`, in every language. | `test:jsx-literals` and `test:i18n-parity-rows` pass. |
| HOM-082 | P0 | Long strings and right-to-left layout hold. | Indonesian shows no clipped label at 1024 px. Arabic mirrors the column, chips and table. |

### Design

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-090 | P0 | Tokens only: `--surface`, `--line`, `--accent`, `--text`, `--muted`, `--radius-*`, `--shadow-card`, Inter. Shared pieces from `src/design/ui`: `Table`, `Section`, `EmptyState`, `StatusPill`, `Skeleton`, plus `.btn`, `.tag`, `.cap`. | `test:design-tokens` passes. `b1-screens.css` adds no raw colour. |
| HOM-091 | P0 | The pages match the approved canvas boards. | Side-by-side check against boards HM01 to HM15 before landing. |

### Assist as the lab, B1 components

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-110 | P0 | Assist gains five sub-screens: Thread, Review, Team, Runs, Knowledge. Thread is the page of today with every control. Nothing is removed from Assist. | `test:surface` passes with no control moved to `removed`. Each sub-screen has a deep link. |
| HOM-111 | P0 | B1 components come from the real source `E:/dev/yravgUIUX/src/own/components/<slug>.t1.tsx`, copied to `app/vendor/yravg-b1` as its README says, and load lazily. They are never re-created. The source targets React 19 and the app runs React 18.3.1, so each component is checked on 18 when it is vendored. | Home's first load does not grow by the Assist components (`npm run build` chunk check). Colours map to Solvarium tokens through the variable override. |
| HOM-112 | P0 | Catalogue sample content never ships. Each component shows real data from the listed source, the labelled sample of HOM-114, or an `EmptyState` that says what fills it. | No catalogue sample string appears in the built app (grep check in `test:home`). The canvas pictures still hold sample text, and this is stated on board HM08. |
| HOM-113 | P0 | A run log records what each Skedy turn did: steps, tools, specialist, timing, cost. It is built before the Assist sub-screens (Q8) and is the base for every "Needs run log" row below. No multi-agent run exists today (`roster.js`), so a logged run is a single-agent run until one does. | Each logged step has real timing. A run replays from the log. No figure from a logged run is invented. |
| HOM-114 | P0 | The 16 "Needs run log" components also show a labelled sample for the showcase until the log has a run for them (Q8). The sample is our own schedule-themed data in one module, with a visible "Sample data" label on each component. The comment and usage components keep their `EmptyState`. Not on canvas v3: board HM12 needs the label. | Each sample shows "Sample data". A real logged run replaces the sample on that component. No sample figure reaches a reply, report, export or memory. |

| Sub-screen, board | Component | Data | Filled by |
|---|---|---|---|
| Home, HM09 | dropzone | Real | `importFile`, guard limits |
| | project-card | Real | Projects store |
| | segmented-control | Real | Cards or Table switch |
| | toaster | Real | `wsJobs`: import finished and background jobs. A failed import uses the panel of HOM-060 |
| | smart-recommendation | Real | `agent/insights.js` |
| | setup-guide, progress-tracker | Real | First run: import, save, ask, connect a model |
| | tips-panel | Real | Task presets |
| | notification-stack | Real | Alerts F76, What's new |
| Thread, HM10 | chat-composer | Real | Home and Assist composer |
| | ai-answer, tool-call-card | Real | `agentChat`, `sources.js` |
| | cited-answer | Real | `kbChat` passages |
| | thinking-state, thinking-loader | Real | `steps.js` |
| | message-actions | Real | Copy, Fork, Thumbs |
| | model-picker | Real | `models.js` |
| | prompt-library | Real | Task presets with variables |
| | command-menu | Real | `cmdRegistry` |
| Review, HM11 | review-center, approval-card, decision-inbox | Real | Pending proposals |
| | inline-diff, change-summary | Real | Proposal edits and impact |
| | agent-ledger | Real | Audit log, version history, undo |
| | permission-request | Real | `tiers.js` `toolGate` |
| | decision-tree | Needs run log | Scenario options |
| | comment-thread, comments-panel | Needs a comment store | No store exists today |
| Team, HM12 | agent-cursors, agent-tree, agent-graph, agent-handoff, agent-lanes, delegate-board, conflict-radar | Needs run log | Specialists of `roster.js`, tools of `tiers.js` |
| Runs, HM13 | agent-monitor, agent-inbox, agent-findings | Real | Optimize and routine runs, `wsJobs`, DCMA and Fuse findings |
| | fan-out-grid, parallel-attempts, trace-waterfall, plan-vs-actual, agent-plan, agent-steering, agent-queue, fallback-chain | Needs run log | Monte Carlo, optimizer restarts, model and tool calls |
| Knowledge, HM14 | memory-panel | Real | `agent/memory`, lessons |
| | context-map, context-window | Real | `buildGrounding` parts |
| | autonomy-dial | Real | `autoApply`, tiers locked |
| | integration-picker, integration-settings | Real | `models.js` |
| | experiment-card, kpi-chart | Real | Accuracy benchmark |
| | compact-breakdown, breakdown-chart | Real | Replies by intent, feedback by template |
| | filter-menu, combobox, date-range-picker | Real | History and Review filters |
| | usage-meter | Needs usage data | No token count store today |
| Not placed | billing-schedule, otp-input, profile-menu, reaction-bar, writing-assistant, stepper-form, data-table, button | None | No agent use, or the app has its own |

Totals: 69 B1 components, 61 placed: 42 on real data today, 19 waiting for data (16 run log, 2 comment store, 1 usage). 8 not placed.

Smart-recommendation, setup-guide, progress-tracker, tips-panel and notification-stack are on board HM09 but have no place on the page boards HM01 to HM06. Board HM15 gives each a place on the Home page or side menu.

## Global checks

Before landing, every board is checked at 1024 px, with long strings, by keyboard and with no project open (owner rule 2026-11-01).

## Tests to add

`test:home` (pure: page state from `projActive`, disabled starts, the several-files note, the answer fold, the greeting list, no catalogue sample strings). `scripts/test-home-ui.mjs` (browser: drop each synthetic format, each guard, 1024 px, Accept on Home and in Assist). Both go into `scripts/ci-suites.mjs` in the same commit. Must stay green: `test:agent`, `test:agent-sessions`, `test:xer`, `test:xlsx`, `test:spider`, `test:sprj`, `test:projects`, `test:surface`, `test:ws-w2`, `test:design-tokens`, `test:jsx-literals`.

## Owner decisions, 2026-11-02

| # | Question | Answer |
|---|---|---|
| Q1 | Does the app open on Home, or stay on Projects? | "App open on Home" |
| Q2 | Recent schedules: table, or cards with a thumbnail? | "Can be table, cards with thumbnails. Now make it as card". Cards first, with a Table switch |
| Q3 | With only the built-in sample loaded, is that "no project open"? | Yes |
| Q4 | May a proposal be accepted on Home, or only in Assist? | "Can be both, assist basically like the lab for the agentic works and memories. Both shared the same knowledge & improvements if any" |
| Q5 | Does the heading greet by time of day, or read "Home"? | "by Time of day with name (make it sometimes funny like Claude especially at night, it can be random" |
| Q6 | Does the left icon rail stay on Home? | Yes |
| Q7 | Does Plan keep Projects as its first screen after Home lands? | "Home tab open Home. Plan tab open Plan (projects)". Home is the app's first screen. Home has Go to Plan and opens recent schedules |
| Q8 | Team and Runs: build the run log first, or show the components with labelled sample data for the showcase? | "Build log first & also show labelled sample data for the showcase." HOM-113, then HOM-114 |

## Needs a board before build

| # | What | Default |
|---|---|---|
| HM15 | Home menu bar, one view per tab, and the side menu, at 1528 and 1024 px, with the five HM09 pieces placed | HOM-007 to HOM-009 as written. The owner confirms the reading and the tabs on this board |
| HM12, HM13 | "Sample data" label on the run log components, and an HM08 note that replaces "sample content never ships" | HOM-114 as written |

Home as hub (work pane, Skedy that knows every feature, Session rail, SolvaMods): see [home-hub.prd.md](home-hub.prd.md).
