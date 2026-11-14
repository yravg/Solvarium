# Navigation merge: 14 header groups become 9 (NAV)

- Owner: Enrico. Signed off 14 Nov 2026 (every recommendation accepted; Add-ins and Community keep their tabs by owner comment).
- Canvas (before / after boards): https://claude.ai/artifact/7deJsY5bLmGrBNEkWCDTCS
- Prototype (clickable, live Feature map): https://claude.ai/artifact/PL5sxhWf8yaq2Nsf9PdP8c
- Decision record: [../decisions/0009-nine-header-groups.md](../decisions/0009-nine-header-groups.md). Build blueprint (files, anchors, pinned tests, work packages): [../plans/nav-merge-blueprint.md](../plans/nav-merge-blueprint.md). Live state: [../handoff/nav-merge.md](../handoff/nav-merge.md).

## Problem
Users report that the app is hard to navigate. Measured on main, 14 Nov 2026, from the navigation modules themselves:
- 14 header groups; at 1440 px only 8 show and 6 fold into More.
- Four groups own no screen (Mode, Assure, Model, New). Clicking Assure opens Plan > Projects.
- 7 of the 8 SolvaHealth sub-screens are reachable from both Analyse and Assure; schedule health is computed three ways on 10+ surfaces under five names.
- 56 ribbon controls, 54 in-screen links and 32 windows change header group without saying so.
- 97 of 191 windows are reachable only through one group's Features menu, placed by registry category.

## Rules
- R1 One home per screen, one name per thing.
- R2 No silent jump: a control that leaves its group names the destination; the app shows a Back chip.
- R3 A group always has a screen of its own.
- R4 Tools are listed by the job they do, not by registry category.
- R5 All groups visible from 1280 px.
- No control is removed. Every old `#tab=` route and every `G`+letter key keeps working or redirects. Internal tab keys are never renamed (`src/ids.js`).

## The nine groups
| Group | Screens | Absorbs |
|---|---|---|
| Home | Home | |
| Plan | Projects, Dashboard, Data, Contract | |
| Schedule | Gantt, Resources & cost, Generate, Placement tour | Resources, Model |
| Analyse | Health, Logic, Delay, Compare, Drag & float, Risk, Parity & benchmark | Assure, Risk |
| Report | Reports | |
| Assist | Agent, Models | |
| Add-ins | Add-ins Store | |
| Community | Community | |
| Learn | Feature map, Tutorials, How it works, What's new | New |
Mode (Solvarium / P6 / Spider / PlanLab) becomes a switch in the top bar.

## Rows
| ID | Requirement | Stage | Status |
|---|---|---|---|
| NAV-001 | `GROUPS` holds the nine groups in this order; every tab is in exactly one group; old group ids resolve through an alias table | 1 | done |
| NAV-002 | All nine groups show from 1280 px (`visibleGroups(1280).more` is empty) | 1 | done |
| NAV-003 | Mode is a top-bar switch, visible in every mode; no Mode header group | 1 | done |
| NAV-004 | Assure is a Guided review stepper inside Analyse (Diagnose, Fix logic, Risk, Compare); the header always shows the true group; the other Assure buttons stay as labelled tools | 1 | done |
| NAV-005 | Model is a Generate screen in Schedule holding the seven steps; the windows stay windows | 1 | partial (Generate toggle in Schedule shows the Model steps; the page tab is built, not wired) |
| NAV-006 | What's new is a screen in Learn; Learn also holds Tutorials and How it works | 1 | partial (What's new clusters on the Learn ribbon; the page tab is built, not wired) |
| NAV-007 | Resources ribbon and Risk ribbon commands are reachable from Schedule and Analyse; no ribbon item is dropped (ribbon map, 0 dropped) | 1 | done |
| NAV-008 | Every old `#tab=` name, old group name and `G`+letter key resolves | 1 | done |
| NAV-010 | Feature map screen (Learn): features against 18 kinds of project information, what the open project has, gaps per feature; pure core `featureMap.js` | 2 | missing |
| NAV-011 | Feature map: by-group view, cell opens the list of features and goes to one directly | 2 | missing |
| NAV-012 | Local feature-usage counter (per browser, no telemetry) so the map can show "not used yet" | 2 | missing |
| NAV-013 | "Ask Skedy to set this up" from a feature row: opens the Agent with the request filled in; Skedy proposes, never edits | 2 | missing |
| NAV-014 | Feature template pack (50 templates, one per job); overlap with the 142 planner-job templates checked first | 2 | missing |
| NAV-020 | Plain names in the navigation (Health, Logic, Delay, Compare, Drag & float, Risk, Parity & benchmark, Resources & cost, Placement tour); Solva names stay in titles and reports | 3 | missing |
| NAV-030 | One Health screen with a metric-set picker (DCMA 14, Solvarium, Fuse) and views Checks, Scorecard, Metrics; all three engines stay | 4 | missing |
| NAV-031 | Logic screen (Cleanse + Logic review F191) | 4 | missing |
| NAV-032 | Delay (Windows, Half-step, TIA, EoT register) and Compare (Versions, Trend) as two screens | 4 | missing |
| NAV-033 | Parity & benchmark screen (Parity, Benchmark with both engines named apart, PlanLab parity) | 4 | missing |
| NAV-034 | Every old (tab, sub) pair redirects to its new place (`navRoutes.canonRoute`) | 4 | missing |
| NAV-040 | Ribbon items that leave the group carry the destination in label / tip | 5 | missing |
| NAV-041 | One Back chip for every cross-group jump | 5 | missing |
| NAV-042 | In-screen cross-group links labelled; allow-list that may only shrink | 5 | missing |
| NAV-050 | Top bar: Level now with a Run menu (Optimize, Back to CPM, Search settings), Share with Export, Focus with Hide title bar, account menu (Settings, Language, Model rules, More actions); Undo, Redo, Save, Alerts and Feature map in the top bar; one search | 6 | missing |

## Open with the owner
- NAV-050: does Optimize keep its own button (asked on the prototype, 14 Nov)?
- NAV-012 to NAV-014 came from an owner comment on the canvas; scope is as written there.

## Not in scope
P6 mode and Spider mode menu bars, the left rail, the Views menu, the File tab and the classic Menus stay as they are.
