# Home tab PRD (HOM)

Owner: Enrico. Status: draft for owner review, 2026-11-02. Nothing is built.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA. Roadmap: [../roadmap/home-tab.md](../roadmap/home-tab.md). Live state: [../handoff/home-tab.md](../handoff/home-tab.md).

## Problem

A planner who opens Solvarium meets the Projects page, with its table, ribbon and side panes, or the Assist page, with presets, history, model pickers and modes. Both are right for detail. Neither answers the first need of a visit: "I have a schedule file and one question."

The owner's words: "We already have Assist tab which was the 'Chat-tab' of previous version before the revamp. I think we better maintain it under Assist and have different kind of Chat tab which name it as Home. At home we basically can drag & drop schedule etc on simpler form than Assist tab which have the detail." And, on the reference: "I want it dedicated home tab like http://localhost:55105/#/ But I want it to be much more professionals and having Solvarium design token."

## What Home is

A dedicated first tab with one page: a heading, the Skedy composer, a short list of ways to start, and recent schedules. It follows the Home screen of yraverageMilestone (canvas board H01) in structure. It takes its look from Solvarium: template B1, Neutral, teal accent, Inter, the tokens of `app/src/styles.css`.

Assist stays as it is. Home is a second front door to the same Skedy, the same chat store and the same importers. It adds no second agent and no second importer.

## What Home does NOT do

| Not on Home | Where it stays | Why |
|---|---|---|
| Accept, reject or scenario on a proposal | Assist | One review place. Home shows the proposal summary and "Review in Assist" |
| Chat history, session search, fork, tags | Assist | Home shows the latest exchange only |
| Task presets, Analysis presets, query templates | Assist | Home has six fixed starts |
| Provider, model, mode (Ask, Plan, Agent), apply mode, fast reply | Assist, Models | Home shows one read-only status chip |
| @ specialist call and # mention picker | Assist | Typed text still reaches the same parser. The picker does not show |
| Processing steps, references, impact tables, network view, audit log | Assist | Detail lives where detail is read |
| Project management: rename, delete, duplicate, share, versions | Plan > Projects | Home opens a project and nothing more |
| Ribbon, document row, Navigator, right dock, bottom pane | Every other tab | Home is a page, as Projects home is. Stored state stays |
| Schedule data in a preview | Not shown | Same rule as Projects home (`app/src/design/DESIGN.md`). See Q2 |
| Banners, greeting ornaments, emoji | Not shown | Owner asked for a professional page |

## Requirements

Priority: P0 ships first, P1 follows. Status: every row is `missing`.

### Tab and page

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-001 | P0 | Home is the first group of the tab row. Order: Home, Assist, Plan, Schedule, Resources, Analyse, Risk, Report, PlanLab, Assure, Add-ins, New. | `hdr-group-home` is the first tab at every width. At 1024 px it stays visible and other groups fold into More. `mappingTable().missing` stays empty (`test:ws-w2`). |
| HOM-002 | P0 | Home is a page: the ribbon, the document row, the Navigator, the right dock and the bottom pane do not show on it. Title row, tab row, icon rail and status bar stay. | On `#tab=home` none of the five shows. Leaving Home restores each with its stored state: the stored layout is the same before and after. |
| HOM-003 | P0 | The app opens on Home. A deep link keeps working. | A fresh start lands on `#tab=home`. `#tab=gantt` lands on the Gantt. Depends on Q1. |
| HOM-004 | P0 | Projects stays in Plan with every control it has. | `test:surface` passes with no control moved to `removed`. |
| HOM-005 | P1 | The page shows a time-of-day heading and one context line: schedule name, activities, data date. | At 10:00 local time the heading reads "Good morning". The line matches the status bar project and the data date. With no project see HOM-041. |

### Composer

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-010 | P0 | A plain multi-line text box, Attach, a schedule chip, a Skedy status chip and Send. No other control. | The composer holds exactly those five controls. Enter sends. Shift+Enter makes a new line. Empty text keeps Send disabled. |
| HOM-011 | P0 | Send uses the Assist path: `onAgentSend`, the same chat session, `normalizeArgs` then `resolveEditIntent`. | A question sent on Home appears in the open Assist thread with the same text and reply. The model cannot edit directly (`test:agent` green). |
| HOM-012 | P0 | The status chip is read-only: the model in use, or "Rules" when no model is connected. Clicking it opens Models. | No connected model: the chip reads "Skedy · Rules" and a question still gets a rule-engine reply. Connected model: the chip names it. |
| HOM-013 | P0 | The schedule chip names the open schedule and lists recent ones, with "All projects" last. Picking one opens it through the Projects `requestOpen`. | The list shows up to 5 rows from the Projects store. Picking one opens it and the context line updates. Esc closes the list and keeps the choice. |
| HOM-014 | P1 | While Skedy works, Send becomes Stop and the page shows one line, "Skedy is working". | Stop ends the turn with the same call as the Assist Stop. The line is an `aria-live="polite"` region. |

### Drag and drop, import

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-020 | P0 | A schedule file dragged over Home highlights the composer as the drop target. The global `drop-overlay` does not show on Home. It stays on every other tab. | With `dropOver` set on Home the Home target shows and `.drop-overlay` is absent. On Gantt the overlay still shows. |
| HOM-021 | P0 | A drop or Attach calls `importFile(file, { preview: true })`. No new reader. Accepted: P6 `.xer`, `.xml` and `.p6xml`, MS Project `.xml`, Spider `.json` and `.sprj`, `.xlsx`, `.xlsm`, `.csv`, PSPLIB `.sm`, `.txt`. | Each format opens from Home with the same result as from Projects (`test:xer`, `test:xlsx`, `test:spider`, `test:sprj`, `test:projects`). Attach also accepts `.sprj`, which the `accept` lists of today leave out. |
| HOM-022 | P0 | While the file is read, the composer shows the file name, its size and a progress line. | An 11 MB `.xlsx` shows the line within 100 ms of the drop. Typing is not blocked. |
| HOM-023 | P0 | The check result shows inside the composer, not as a modal: format badge, file name, activities, links, data date, warnings, "The open project stays as it is until you press Import", Cancel, Import. Data comes from `state.importPreview`. | Cancel leaves the open project byte for byte. Import opens the file as `previewConfirm` does today. |
| HOM-024 | P0 | The existing import steps keep working from Home: sheet picker, Spider login, project picker for a multi-project XER, column mapper for a workbook with no task table. | Each step opens from a Home drop of a synthetic file and returns to Home. |
| HOM-025 | P0 | When several files are dropped, the first is imported and the page says how many were left out. Today the rest are dropped with no message. | Dropping 3 files shows "2 other files were not imported. Drop one file at a time." |
| HOM-026 | P1 | After Import the context line updates and the three schedule starts stay on offer. | Each start sends its preset text about the new schedule. The previous schedule comes back through version history. |

### Start from

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-030 | P0 | Six starts: Import a schedule, New project, Build with Skedy, Schedule health, Critical path, Schedule summary. | Health, Critical path and Summary send the `dcma`, `critical` and `summary` presets of `agent/presets.js`. Import opens the file picker. New project opens the Projects flow. Build with Skedy opens the existing `ScheduleBuilder`. |
| HOM-031 | P0 | Recent schedules: a `Table` with name, code, activities, data date and edited, from the Projects store, 5 rows, then "All projects". | Enter or click on a row opens it. Values match Projects. When the store has fewer than 5, demos fill the list, tagged Demo. |

### No project open

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-040 | P0 | "No project open" means `projActive()` is empty: no saved or imported schedule is open. The built-in sample loaded in the background does not count. | Fresh browser: the schedule chip reads "No schedule". After opening any project it names that project. Depends on Q3. |
| HOM-041 | P0 | The context line reads "No schedule open". The placeholder asks for a file or a project description. Starts that need a schedule are disabled with the reason "Needs a schedule". | Health, Critical path and Summary are `aria-disabled` with the reason in `title`. Import, New project and Build with Skedy work. |
| HOM-042 | P0 | A question sent with no schedule gets a plain reply on Home and starts no edit. | "Delay Groundworks by 10 days" returns "Open or drop a schedule first." and no proposal. |
| HOM-043 | P1 | Recent schedules is an `EmptyState` with Open a demo. | It shows only when the store holds no project. Open a demo uses `DEMO_CHOICES`. |

### Answer and links to Assist

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-050 | P0 | Home shows the latest question and answer above the composer. Start from folds away while an answer shows and returns with New question. | The text renders through the Assist `Markdown` piece. A long answer stops at 12 lines with "Read in Assist". |
| HOM-051 | P0 | Each answer names its source: schedule and data date. | The line matches the stamp of the reply. |
| HOM-052 | P0 | Open in Assist goes to the same thread at the same message. | The Assist tab opens, the message is in view and keyboard focus is on it. |
| HOM-053 | P0 | A proposal shows on Home as a summary only: what changes, how many edits, and "Nothing has changed yet". The one action is Review in Assist. | The summary has no Accept control. The schedule stays unchanged until Accept in Assist. Review in Assist opens the proposal card. |
| HOM-054 | P1 | Show on Gantt follows the matched activities of the reply, as `MatchRows` does. | The Gantt opens with the same selection as a click in Assist. |
| HOM-055 | P0 | A request that would change the schedule without Accept does not run from Home: Level, optimize and commit progress go to Assist. | "Level resources" sent on Home shows Review in Assist and the schedule is unchanged. The audit of 2026-11-02 found these paths commit directly today (`state/agent.js`, `agent/analysisLive.js`). |

### Errors the user can see

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-060 | P0 | A failed import shows inside the composer with the file name, the reader's message, "Your open project was not changed", Try another file, Retry and Copy details. The toast does not also show on Home. | For a text file named `.xer` the panel reads "This file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened." It stays until dismissed and has `role="alert"`. |
| HOM-061 | P0 | Each existing guard shows its own message: too large (over 50 MB), `.mpp`, empty, unsupported extension, damaged XML, no activities. | One synthetic file per guard shows the `import.*` or `parity.import_*` text unchanged. |
| HOM-062 | P0 | A failed Skedy turn shows the error on Home with Retry and Open in Assist. The typed text stays. | With a provider that returns an error, the text is kept and Retry sends it again. |
| HOM-063 | P1 | When a connected model is unreachable, the chip reads "Skedy · Rules" and a one-line note says so. | A blocked provider request shows the note. Rule replies still work. |

### Accessibility

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-070 | P0 | Every action works by keyboard. Attach is the keyboard path for drag and drop. | Tab order: composer, Attach, schedule chip, status chip, Send, starts, recent rows. The focus ring shows at each stop. |
| HOM-071 | P0 | State changes are announced: reading, ready to import, failed, reply received. | A polite live region carries each. Failures use `role="alert"`. |
| HOM-072 | P0 | Text meets 4.5:1 on the token backgrounds. Colour alone carries no state. | A contrast check passes in the light and dark themes. Each state has text. |
| HOM-073 | P0 | Motion respects `prefers-reduced-motion`. | With reduce set, the drop highlight and progress line do not animate. |

### Width and language

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-080 | P0 | Works at 1024 px wide. The page column shrinks to fit, starts move from 3 to 2 columns, and Edited drops first from the recent table. | No horizontal scroll at 1024 × 768. No control is clipped. The composer stays above the fold. |
| HOM-081 | P0 | Every string is in `app/src/i18n/ws/`, keys `ws.home.*`, in every language. | `test:jsx-literals` and `test:i18n-parity-rows` pass. |
| HOM-082 | P0 | Long strings and right-to-left layout hold. | Indonesian shows no clipped label at 1024 px. Arabic mirrors the column, chips and table. |

### Design

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HOM-090 | P0 | Tokens only: `--surface`, `--line`, `--accent`, `--text`, `--muted`, `--radius-*`, `--shadow-card`, Inter. Shared pieces from `src/design/ui`: `Table`, `Section`, `EmptyState`, `StatusPill`, `Skeleton`, plus `.btn`, `.tag`, `.cap`. | `test:design-tokens` passes. `b1-screens.css` adds no raw colour. |
| HOM-091 | P0 | The page matches the approved canvas boards. | Side-by-side check against boards HM01 to HM07 before landing. |

## Global checks

Before landing, every board is checked at 1024 px, with long strings, by keyboard and with no project open (owner rule 2026-11-01).

## Tests to add

`test:home` (pure: page state from `projActive`, disabled starts, the several-files note, the answer fold). `scripts/test-home-ui.mjs` (browser: drop each synthetic format, each guard, 1024 px). Both go into `scripts/ci-suites.mjs` in the same commit. Must stay green: `test:agent`, `test:agent-sessions`, `test:xer`, `test:xlsx`, `test:spider`, `test:sprj`, `test:projects`, `test:surface`, `test:ws-w2`, `test:design-tokens`, `test:jsx-literals`.

## Open questions for the owner

| # | Question | Default if no answer |
|---|---|---|
| Q1 | Does the app open on Home, or stay on Projects? | Opens on Home |
| Q2 | Recent schedules: a compact table, or cards with a schedule thumbnail as in Milestone? The rule of today says a preview never shows schedule data. | Table, no thumbnail |
| Q3 | With only the built-in sample loaded, is that "no project open"? | Yes |
| Q4 | May a proposal be accepted on Home, or only in Assist? | Only in Assist |
| Q5 | Does the heading greet by time of day, or read "Home"? | Time of day, no name |
| Q6 | Does the left icon rail stay on Home? | Stays |
| Q7 | Does Plan keep Projects as its first screen after Home lands? | Yes |
