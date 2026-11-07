# PRD: P6 Mode (Primavera P6 main menu bar in Solvarium)

Owner: Enrico. Written 2026-11-07 by solvarium-manager under the mandate, extension 2 (`.checkpoints/manager-mandate.md`). Roadmap: [../roadmap/p6-mode.md](../roadmap/p6-mode.md). Live state: [../handoff/p6-mode.md](../handoff/p6-mode.md). Canvas: `docs/design/p6mode-canvas/` (to be drawn).

Owner words (2026-11-07): "when we have new Mode tab in Solvarium, we can have and maintain all primavera p6 menu on that bar so that everyone using Solvarium coming from Primavera p6 will have the same behavior and menus layout". On the name: "\"P6 Mode\" is fine, continue".

Related:
- Mode tab kickoff `docs/handoff/mode-tab.md` (Solvarium / Primavera P6 / Spider Project / PlanLab modes; a separate session).
- Bottom panel PRD `p6-bottom-panel.prd.md` (P6BP), .plf layouts (P6BP-300..307) and Open Layout (P6BP-230).

## Evidence (read-only, outside the repo)

PrimaveraP6 workspace `docs/p6-menubar/`:
- `p6-menubar-live.md`: every item as P6 25.12 shows it. It records order, separators, submenus, shortcut, the enabled state in each of six contexts (A Activities, W WBS, P Projects, R Resources, N no project, X Activity Network on top), the checked state, the window or dialog it opens (with a screenshot), and the P6 id.
- `p6-menubar-notes.md`: mechanics, prompts, windows vs dialogs, and external Visualizer items.
- `menu-tree.md` / `.json`: the static tree from PM.exe (ids, accelerators, shortcuts, hidden items).
- `menu-live.json`: the crawl the live table is made from.
- Arriving later from the coordinator: `menu-dialogs.md` + `dialogs/<FORM>.outline.txt` (every dialog's controls), and `solvarium-gap.md` (each item mapped to Solvarium with file:line, Yes / Partly / No, plus a shortcut clash table).

## Decided for the owner (each with its reason; the owner reviews)

| # | Question | Decision | Why |
|---|---|---|---|
| M1 | Name and switch | "P6 Mode". Solvarium has no mode switch in the header today. Owner (2026-11-07): the switch is a "Mode" ribbon tab right after Home with Solvarium / Primavera P6 / Spider Project / PlanLab, remembered per user (built on branch yravg/mode-tab). The Mode-tab session (`mode-tab.md`) later grows it to Spider Project and PlanLab; it owns that work, and this PRD only needs the P6 entry. | Owner approved the name. One switch serves both features. Per user, because a P6 user wants it everywhere. |
| M2 | What P6 Mode replaces | Nothing is removed. In P6 Mode, the P6 menu bar (File, Edit, View, Project, Enterprise, Tools, Admin, Help) takes the place of the ribbon tab row. The ribbon body, the panels, the Gantt and every Solvarium window stay reachable: a "Solvarium" menu at the right end of the P6 bar and the Mode switch both return to them. Leaving P6 Mode restores the ribbon exactly. | Additive rule (owner: the old one stays). P6 users see P6's bar first. |
| M3 | Items with no Solvarium equivalent | Every one of the 213 live items is present, in P6 order, with P6's separators. Each item either (a) runs the Solvarium command, (b) opens the matching Solvarium screen, or (c) stays visible and greyed with the tooltip "Not in Solvarium yet" (en / id). Nothing is silently missing. Dev. Mode and Addins are out (P6 hides them too). | Owner design point 2. The layout matches P6 even where the feature is missing. |
| M4 | Data source | The menu is data: `app/src/workspace/p6mode/menu.js` holds the 213 rows, generated once from `menu-live.json` + `menu-tree.json`. A script reads `AIRL_P6MENU_DIR`; the generated file is committed. Each row maps to an action id or `null`. It keeps captions, ids, separators, shortcuts, the enable letters and the checked kind, and no P6 screenshots. | One source of truth that the tests and the canvas both read. Same pattern as D10 for layouts. |
| M5 | Shortcuts | P6 shortcuts are active only in P6 Mode: Ctrl+N/O/W/P, F10, F5, Ctrl+Z/E/A/F/R, F3, F7, Alt+F1, F9, Shift+F9, Shift+F12, Ctrl+F1, Ctrl+Alt+F1. Where one clashes with a Solvarium shortcut, P6 wins in P6 Mode and the Solvarium one moves to the "Solvarium" menu with its key shown. The clash table comes from `solvarium-gap.md`. In Solvarium mode nothing changes. | Owner design point 3. Scoping keeps current users unaffected. |
| M6 | Enable rules | Each item's enabled state follows the active Solvarium view mapped to P6's contexts: Gantt = A, WBS navigator = W, Projects / Home = P, Resources = R, no project = N, Network on top = X. Items P6 greys everywhere stay greyed. | Owner design point 4. Uses the recorded letters directly. |
| M7 | Prompts | P6 prompt texts and default buttons from the notes table, through the existing confirm dialog (`p6bp/Confirm.jsx`, P6BP-200). | Owner design point 5. One dialog for both features. |
| M8 | Menu mechanics | Full menus by default. The P6 "recently used" short menu with the » chevron is an option ("Show recently used commands first", off), because its promotion rule is only Inferred. Toggles show a check; the Show on Top / Show on Bottom one-of groups behave as radios. Split items (Columns, Filter By, Group and Sort by) open the dialog on the caption and the submenu on the arrow. Recent Projects is a numbered list. | Matches P6 without guessing the DevExpress growth rule. |
| M9 | Keyboard and language | Alt+F/E/V/P/N/T/A/H open the menus. Arrow keys move, Enter runs, Esc closes. Menus use `role="menubar"` / `menu` / `menuitem` (checkbox / radio). Captions stay P6 English in both languages (as P6 users read them); tooltips and the "not in Solvarium yet" reason are en + id. | Owner design point 6. Keeping P6 captions keeps P6 users at home. |
| M10 | Windows vs dialogs | P6 items that open a window (Activities, WBS, Projects, Resources, Expenses, WPs & Docs, Thresholds, Issues, Risks, Tracking, Reports) open the matching Solvarium tab or screen. Items that open a dialog open the Solvarium dialog, or the greyed reason. Visualizer items are greyed ("separate P6 program"). | P6 behaviour, mapped. |
| M11 | Menu icons | Owner (2026-11-07): "each menu item have icons just like Primavera P6 does, which are the same icons on the ribbon (so no need to create new one for same feature). However, if it's not on the ribbon menu yet, then create new". Every P6 menu item that shows an icon in P6 (read from the live menu screenshots `live/<context>/*.png`) shows one in the same left gutter. The icon comes from the existing ribbon set (`workspace/logic/p6Icons.js` P6_ICONS, joined through `p6Toolbars.js` P6_BARS / `p6IconOf`). Where the ribbon has no icon for that command, a new one is drawn in the same hand-made multi-colour style and added to P6_ICONS, so the ribbon can reuse it. Items without an icon in P6 have none. Greyed items keep their icon, greyed. | One icon per feature across ribbon and menus; the P6 look of a dropped-down menu. |

## Requirements

| ID | P | Requirement | Status | Acceptance |
|---|---|---|---|---|
| PM-001 | P0 | Mode switch "Solvarium / P6 Mode", remembered per user (M1); Ctrl+Shift+M toggles it if free. | done | Switching to P6 Mode and reloading keeps P6 Mode; switching back restores the ribbon unchanged (`test:ws-w2` green). |
| PM-002 | P0 | P6 menu bar replaces the ribbon tab row in P6 Mode, with the "Solvarium" menu at the end (M2). | done | Eight P6 menus in P6 order plus Solvarium; every ribbon command is still reachable. |
| PM-003 | P0 | Generated menu data: 213 rows, P6 order, separators, submenus, shortcuts, enable letters, checked kind, P6 id, and an action id or null (M4). | done | Test: row count = live table; order and separators equal `menu-live.json`; no row lost. |
| PM-004 | P0 | Every item runs a Solvarium action, opens a screen, or is greyed with "Not in Solvarium yet" (M3). | done | Test: no row without one of the three; the coverage table lists the counts. |
| PM-010 | P0 | File menu (New, Open, Close All, Page Setup, Print Setup, Print Preview, Print, Import, Export, Send Project, Select Project Portfolio, Commit Changes, Refresh Data, Recent Projects, Exit). | done | 13 wired, 2 grey (Refresh Data, Exit). Recent Projects is the user's list, numbered. |
| PM-011 | P0 | Edit menu. | done | 20 wired, 3 grey (Dissolve, Renumber Activity IDs, Spell Check). |
| PM-012 | P0 | View menu, including Layout (Open Layout = P6BP-230), Show on Top / Bottom groups, Toolbars, Hint Help, Status Bar, Tab Groups, Activity Network, Activity Critical Path. | partly | M3: 43 of 105 View items wired (Layout, Show on Top / Bottom, Status Bar, zoom, expand / collapse, filters, group and sort, columns, time scale, toolbars); the rest greyed. One-of groups and toggles work; Bars / Columns / Time Scale grey when the Gantt is not on top. |
| PM-013 | P0 | Project menu (Activities, Additional Activities View, Resource Assignments, WBS, Expenses, WPs & Docs, Thresholds, Issues, Risks, ...). | done | Window items open the Solvarium screen (M10). | Window items open the Solvarium screen (M10). |
| PM-014 | P0 | Enterprise menu (Projects, Tracking, Resources, codes, calendars, ...). | done | As above. | As above. |
| PM-015 | P0 | Tools menu (Schedule F9, Level Resources Shift+F9, Update Progress, Summarize, Report Wizard, Project Checker, Check Schedule, Disable Auto-Reorganization Shift+F12, Visualizer, Schedule Comparison, ...). | partly | M5: 15 of 24 Tools items wired; Schedule F9 and Level Shift+F9 open the F19 / F18 windows and do not run the engine from the menu yet. Schedule runs the engine of the version's F19 profile; Visualizer greyed (M10). |
| PM-016 | P1 | Admin menu (Users, Security Profiles, Admin Preferences, Admin Categories, Currencies, Financial Periods, ...). | done | M5: 3 of 4 Admin items wired; Financial Period Templates greyed (no editor in Solvarium). Items open Solvarium's access / settings screens or are greyed. |
| PM-017 | P1 | Help menu (Local Help Ctrl+F1, Online Help Ctrl+Alt+F1, What's New, About). | done | 4 wired. Local Help's crawl letters keep the row grey; Ctrl+F1 opens help. About opens F29. |
| PM-020 | P0 | P6 shortcuts scoped to P6 Mode; clash table resolved (M5). | partly | File, Edit and Help keys only (Ctrl+N/O/W/P, F10, Ctrl+Z/E/A/F/R, F3, F7, Ctrl+F1, Ctrl+Alt+F1). F5 stays with the browser. The five clashes go to P6; the Solvarium command stays on the Solvarium menu. Alt+F1, F9, Shift+F9 and Shift+F12 wait for View and Tools. |
| PM-021 | P0 | Enable rules per active view (M6). | done | Test over the six letters for a sample of rows; the browser check flips Activities vs Projects. |
| PM-022 | P1 | Prompts with P6 texts and defaults (M7). | missing | Close All, Reset All Toolbars, Report Wizard cancel, Open Layout save prompt match the notes. |
| PM-023 | P1 | Menu mechanics: toggles, one-of groups, split items, numbered lists, optional short menus (M8). | missing | Each kind has a test and a canvas board. |
| PM-024 | P0 | Keyboard and ARIA (M9); i18n en + id for tooltips and reasons. | done | Alt+letter, arrows, Enter and Esc work; `test:jsx-literals` green. |
| PM-025 | P0 | Menu icons per M11: icon gutter, ribbon icons reused, new icons only where the ribbon has none, the P6 icon/no-icon pattern per item. | done | Test: every item P6 draws with an icon has an icon id from P6_ICONS; no two ids for one feature; the new ids are listed. Browser: File, Edit and View dropped down match the P6 screenshots item by item. |
| PM-026 | P1 | Owner (2026-11-07, "yes, add icons to the Menus dropdown too"): Solvarium's Menus dropdown (logic/ribbonMenus.js, the shared keyboard menu quick/ContextMenu.jsx) shows an icon on every item. An item whose command or feature is on the ribbon reuses the ribbon icon; an item with none gets a new icon in the same set (P6_ICONS / ribbon ICONS), added once so the ribbon can use it too. | done | Test: every Menus row has an icon id that resolves; no feature has two ids; the new ids are listed. Browser: the dropdown shows the icon gutter at 1440 / 1280 / 1024 with no overflow (test:ribbon-menus green). |
| PM-030 | P1 | Dialog parity: each dialog item opens a Solvarium dialog whose tabs and controls follow `menu-dialogs.md`, or is greyed. | missing | Input arrived 2026-11-07: `menu-dialogs.md` (228 items: 211 Observed, 15 Inferred, 2 Unknown) + 66 form outlines in `dialogs/`. |
| PM-031 | P0 | Gap mapping folded in from `solvarium-gap.md` (file:line per item). | done | Every row of PM-003 carries its gap verdict. |

Rows: 21. By status (2026-11-07): done 15 (PM-001..004, PM-010, PM-011, PM-013, PM-014, PM-016, PM-017, PM-021, PM-024..026, PM-031), partly 3 (PM-012, PM-015, PM-020), missing 3 (PM-022, PM-023, PM-030).

## Out of scope

- Dev. Mode and Addins menus (hidden in P6 too).
- A P6 look for the ribbon body or the panels: B1 Neutral stays.
- Spider Project and PlanLab modes. They belong to the Mode-tab session. Spider evidence is in `E:\dev\Spider Project\rea-spider-mode\REPORT.md`: Spider's menu bar changes per window, unlike P6.

