# Navigation findings (derived from code, read-only)

Paths are relative to `app/src/`. Inventory: `nav-inventory.json` (built by running the real `headerNav.js`, `ribbon.js`, `styleBars.js`, `menuBar.js`, `modes.js` with the merged English i18n tables and the 191 feature descriptors; generator `gen.mjs` is in the same folder).
Counts: 14 groups (+1 contextual `Activity`), 21 tabs, 36 sub-screens, 615 top-level ribbon items (312 excluding style toolbars and the Features menu; 271 more rows live inside menus), 191 windows.
"Click" = one pointer click from a cold start on any screen. Ribbon style toolbars (P6 / SP / Fuse / AIRL) are in the model but their default visibility is a per-user list (`workspace/logic/ribbonPref.js:23`); counted separately.

## 0. Root mechanism of "it jumps to another tab"
- A click on a header group does NOT only swap the ribbon: it also switches the screen. `groupPick` -> `groupTarget` returns the last used or first tab of that group (`workspace/logic/headerNav.js:59-69`); `pick()` then calls that tab's `onClick` (`workspace/shell/Ribbon.jsx:92-97`). Clicking Analyse from Gantt lands on SolvaHealth, Resources lands on SolvaCost, Schedule lands on Gantt.
- The ribbon only keeps the clicked group while you stay on that screen (`workspace/logic/ribbon.js:69-74`): move to any screen and the ribbon snaps to that screen's group.
- Window opens (`runAct` case `open`, `workspace/shell/barActions.js:17` -> `state/wsWindows.js:90`) do not change tab; tab/sub/gantt-* acts do (`barActions.js:18-30`).

## A. Cross-group jumps
A1. Ribbon controls (distinct group / label / target; 56 rows = 17 in base clusters, 39 in style toolbars; base rows shown, style rows summarised)

| From group | Control (cluster) | Lands in group / tab | Evidence |
|---|---|---|---|
| Assure (fuse) | all 10 buttons of the Assure strip: Projects, Diagnostics, Logic, Benchmarking, Risk, Acceleration, Dashboard, Forensics, Metrics, Fields | Plan, Analyse, Risk, Resources, Plan, Analyse x3, Plan | ribbon.js:52-53 FLOW, :88-89 ASSURE |
| Assure | the group tab itself | Plan > Projects (forced) | Ribbon.jsx:95 `{ g:'fuse', tab:'projects' }` |
| Assure | 33 Fuse-style toolbar buttons | Analyse / Risk / Plan / Schedule / Resources / Report | styleBars.js:26-60 |
| Analyse | Critical (Analyse cluster) | Schedule > Gantt (critical layout) | ribbon.js:59 AN.crit, commands.js:230 |
| Analyse | Simulate | Risk > Results (Monte Carlo) | ribbon.js:59 AN.sim |
| Analyse | Risk | Risk tab | ribbon.js:59 AN.risk |
| Analyse | Float | Plan > Dashboard | ribbon.js:60 AN.float |
| Schedule | Logic (Display cluster) | Analyse > SolvaHealth > Cleanse | ribbon.js:36 `sub:logic`, :178 |
| Resources | Resources (Views cluster) | Schedule > Gantt, Resources view | ribbon.js:37 `gv:res`, barActions.js:25 |
| Report | Window menu > Projects home | Plan > Projects | menuBar.js `tab:projects`, barActions.js:75 |
| Mode | PlanLab > "PlanLab parity" | Analyse > PlanLab parity | modes.js:20 |
| Mode | PlanLab > "PlanLab Gantt timeline" | Schedule > Gantt | modes.js:21, barActions.js:26 |
| Plan (P6 style) | Activities / Risks / Reports | Schedule / Risk > Register / Report | styleBars via p6Toolbars.js |
| Schedule (P6 style) | Check Project Integrity / Table | Analyse > Quality / Plan > Data | p6Toolbars.js |

A2. In-screen buttons that change tab (not exhaustive; 54 `ctx.go(` calls in `views/analysis`, 32 window files call `api.goTab`)

| From | Control | Lands in | Evidence |
|---|---|---|---|
| Risk, Resources, Report, Analyse screens | amber "Open parity" banner on every analysis screen except Assurance/Parity | Analyse > SolvaHealth > Parity | views/analysis/Shell.jsx:66-77 |
| Resources > Crash | "open parity" (gate); contract date missing -> EoT register | Analyse > Parity; Analyse > Forensics > EoT | timecost/Crash.jsx:168, :173 |
| Resources > Crash | money fields link | Plan > Projects > Setup | timecost/SetupMoney.jsx:18 |
| Analyse > Quality / Scorecard / Fuse | "Open projects" empty-state | Plan > Projects | quality/Quality.jsx:37,53; Scorecard.jsx:89; FuseMetrics.jsx:75 |
| Analyse > Forensics > Compare | changed activities | Schedule > Gantt | forensics/Compare.jsx:30 |
| Analyse > Validation (DCMA drill), Quality, Dash KPIs | click an activity / drill | Schedule > Gantt, "Back to" chip returns | state/dashboard.js:189-193, App.jsx:704-706 |
| Risk > Results / common | "blocked: validation" | Analyse > Validation | risk/common.jsx:326 |
| Risk > Results | activity click | Schedule > Gantt | risk/Results.jsx:202 |
| Plan > Projects > Portfolio | row actions | Gantt / Analyse > Scorecard / Report > Agent | projects/Portfolio.jsx:136-139 |
| Report > Reports | "opens" list | Gantt, Analyse > Quality, Forensics > Compare, Risk > Results | reports/Reports.jsx:420 |
| Report > Monthly | save to pack | Report > Reports (same tab) | forensics/Monthly.jsx:249 |
| Schedule > Gantt | critical-path panel "run" | Risk > Results | views/GanttCrit.jsx:50 |
| Schedule > Gantt Why panel | Reports / Forensics buttons | Report > Trace; Analyse > Forensics > Windows | state/whyView.js:65-66 |
| Plan > Dashboard | refAgent | Assist > Agent | state/dashboard.js:224 |
| any group, 32 windows | "Open Gantt" etc. (28 of the goTab calls target `gantt`) | Schedule | workspace/api.js:55; e.g. F07Window.jsx:149, F44Window.jsx:96 |

## B. Duplicates and near-duplicates (what each really computes)
B1. Schedule quality / DCMA / health (3 calculation paths, 10+ surfaces)
- Analyse > SolvaHealth > Quality: `runDcma14` (strict DCMA 14 with drill, plus logic-integrity guards) `quality/Quality.jsx:87`, `analysis/quality/dcma14.js:1`.
- Analyse > SolvaHealth > Scorecard: 12 headline checks + weighted composite + maturity level `analysis/quality/scorecard.js:1-2`.
- Analyse > SolvaHealth > Metrics: metric library and scheme editor over `runScheme` `analysis/quality/metrics.js:1-4`; > Ribbon: scheme metrics by one axis `quality/Ribbon.jsx:1`.
- Analyse > SolvaHealth > Fuse (also the Assure "Diagnostics" step): Acumen Fuse metric engine incl. its own "DCMA 14 Point" group `analysis/quality/fuse.js:1-8`, `fuseLibrary.js:16`.
- Analyse > Validation (`valid`): `runHealth` findings of the active scheme (`agent/dcma.js:1-6`) + logic-integrity guards (`views/ValidationTab.jsx:30`) + parity badge + the same Benchmark component as Assurance/Benchmark (`ValidationTab.jsx:213`) + translation coverage. Analyse "DCMA" button opens this tab, whose hint says "Self-tests, health checks, audit" (ribbon.js:60, i18n `ws.hdr.h_valid`).
- Window F85 "SolvaHealth - Health checks (DCMA 14)": `runHealth` by severity (`windows/F85Window.jsx:41`); listed in Analyse, Report and Assure.
- Plan > Dashboard: `dcmaHealthScore` tiles (`state/dashboard.js:3,47`); header score tag on every analysis screen (`Shell.jsx:28-35`); Gantt DCMA counts (`state/ganttView.js:47`); agent health check (`state/agent.js:257`, `agent/fuseDcma.js:1`).
- Logic repair: Assurance > Cleanse (`quality/cleanse.js:1`), window F191 "Logic review" (`F191Window.jsx:1`, only in Schedule Features menu), Schedule ribbon "Logic" -> Cleanse.
- Names for one idea: group "Assure" (id `fuse`), group "Analyse", tab "SolvaHealth" (key `assurance`, `i18n/ws/a11y.js:46`; tenants may rename it "DCMA Checks"/"Health Checks", `workspace/logic/tenantConfig.js:44`), area label "Assurance" (`analysis/context.js:61`), "Validation", "Quality", "Health checks".
B2. Drag / float: tab SolvaDrag = removal-based drag lab (`views/DragLabTab.jsx`, `ws.hdr.h_drag`); window F06 "Float, drag & criticality" = Spider float set + columns (`F06Window.jsx:1-2`, only in Report Features menu); Analyse toolbar "Drag" and AIRL "Solvarium Checks > Drag" both open the tab (ribbon.js:59, styleBars.js:18); "Float" opens the Dashboard.
B3. Compare / versions / baseline / trend: Forensics > Compare (version diff, `analysis/forensics/diff.js`); window F36 Comparison (baseline / other project / previous version, `F36Window.jsx:1-3`, listed in Analyse, Risk, Report); Time-Cost > Compare.jsx (crash scenarios, `timecost/Compare.jsx:1`); F151 revisions compare and F153 scenario compare (workbook); Risk > Scenarios (saved Monte Carlo runs, `risk/Scenarios.jsx:1`); F60 three scenarios; F80 scenarios. Forensics > Trend (`forensics/Trend.jsx:1`) vs window F62 Trend and variance (`F62Window.jsx:1-3`). Plan "Versions" and "Baseline" both open F05 (ribbon.js:220). Reports > Monthly is code in `forensics/` (`context.js:78`) and window F54 reuses its control log (`F54Window.jsx:3`).
B4. Delay / TIA: Forensics > Windows / Half-step / TIA / EoT vs window F113 "TIA wizard" and F112 "As-planned vs as-built", which sit only in the Report group's Features menu.
B5. "Benchmark" x4: Assurance (library quartiles, `quality/Benchmark.jsx:1`), Risk (vs a reference tool export, `risk/Benchmark.jsx:1`), window F41 (levelling vs Spider), window F143 (rate forecast).
B6. Risk: Risk tab (10 subs) vs windows F66 Monte Carlo, F43 analyse risks, F60, F63, F98; Assure step "Risk" opens Acumen Risk (another engine, `risk/AcumenRun.jsx:1`); Risk > Weather and Exposure vs window F155 weather windows (Resources group); Analyse and Risk both list F60/F63 (ribbon.js:38-39). The word "Simulate" = Schedule tab (placement tour, `ws.hdr.h_sim`) and Analyse button (Monte Carlo, `ws.rb.tip_sim`).
B7. Reports: tab Reports (pack, narrative) vs F47 templates, F99 General Report, F116 Word/PDF/PowerPoint; Reports > Trace vs window F53 "Why?" trace vs Gantt Why panel; Reports > Agent (`reports/Agent.jsx:1`) vs Assist > Agent tab, agent drawer button on every analysis strip (`Shell.jsx:57`), F183.
B8. Earned value F46 sits in Resources, Analyse and Report; Dashboard vs Projects > Portfolio dashboard vs Analyse "Float".

## C. Analyse vs Assure
Analyse (`headerNav.js:19`) owns 5 tabs: SolvaHealth (8 subs: Parity, Quality, Scorecard, Metrics, Ribbon, Fuse, Cleanse, Benchmark), SolvaForensic (6: Compare, Windows, Half-step, TIA, Trend, EoT register), SolvaDrag, Validation, PlanLab parity; plus buttons Comparison F36, Trend F62, Control cycle F54, and the 6-button Analyse toolbar (A1).
Assure (id `fuse`, `headerNav.js:22`) owns no screen (`tabs: []`). Its strip reuses: Projects (Plan), Assurance Fuse / Cleanse / Benchmark / Metrics (Analyse), Risk > Acumen (Risk), Time-Cost > Crash (Resources), Dashboard and Fields (Plan), Forensics > Compare (Analyse). Fuse-style toolbars add Scorecard, Quality, Ribbon, DCMA (F85), Briefing, Reports.
Overlap pairs (same screen, two routes): Assure "Diagnostics" = Analyse > SolvaHealth > Fuse; "Logic" = Cleanse; "Benchmarking" = Benchmark; "Metrics" = Metrics; "Forensics" = Forensics > Compare. 7 of the 8 Assurance subs are reachable under both (only Parity is Analyse-only; inventory `via`). The in-screen pill strip (`Shell.jsx:47`) and the ribbon "Sub-screens" cluster (`ribbon.js:209-213`) list the same 8 again. Assure-only: nothing but the sticky strip and the Fuse-named toolbars (product names, `styleBars.js:12`); its Risk step is Risk > Acumen Risk and its Acceleration step is Resources > SolvaCost > Crash, both also reachable from their own groups.
Differences in behaviour: Assure mode is sticky only while the screen is in FLOW (`ribbon.js:76-78`); leaving to any other screen drops it and the Analyse/other ribbon returns.

## D. Groups without a screen
- Mode (`headerNav.js:14`): tab click stays on the current screen. Body = 4 radios Solvarium / Primavera P6 / Spider Project / PlanLab (`modes.js:15-25`, `Ribbon.jsx:477`). Choosing P6 or Spider replaces the whole group row and menu bar by a mode bar (`views/Header.jsx:276,372`): P6 = 8 menus / 213 rows (`p6mode/menu.js` TOTALS), Spider = 15 windows with their own menus (`spidermode/menu.js` TOTALS). Actions: Open Layout, Scheduling options F19, PlanLab parity (Analyse), PlanLab timeline (Gantt).
- Assure (`:22`): forced jump to Plan > Projects and sticky Fuse mode (`Ribbon.jsx:95,91`); hidden when `fuseOn` is false (`fusePref.js:11`); sits in More below 1600 px.
- Model (`:23`): no navigation; 7 steps (Scope, Zones, Methods, Generate, Optimize, Compare, 4D / Dashboard) open floating windows F185, F186, F194-F197, F90, F12, F187; a step opens its first built view (`Ribbon.jsx:446-453`); 3 views are not built (`ribbon.js:99-112`, stages B2, S3). Its menu-bar duplicates the steps "kept both ways" (`ribbon.js:113-116`).
- New (`:26`): shows "Added in the last 1/3/5/7 days / All" (+counts) and opens window F102 (`ribbon.js:190-195`).
- Home (`:13`) has a tab but no ribbon (own menu bar, `Header.jsx:390`). Features menu is empty for Home, Mode, Assure, Model, New, Add-ins, Community (no category mapped, `ribbon.js:48`).

## E. Depth and width
Top-level header entries (`slotsFor`, `headerNav.js:47`): >= 1600 px 14 group tabs (13 if Assure switched off); 1440 px 8 tabs (Home, Mode, Assist, Plan, Schedule, Resources, Analyse, Risk) + "More" = 9, hiding Report, Assure, Model, Add-ins, Community, New; 1100 px 4 tabs (Home, Mode, Assist, Plan) + "More" = 5, hiding 10. Plus the File tab, the contextual Activity tab (when rows are selected), and a mode chip.
Three navigation systems coexist: grouped (default, `panels.js:32`), flat 17 tabs + Lab menu (`Header.jsx:244`, `LAB_TABS` headerNav.js:8), project tree (`logic/navMode.js`).
Min clicks to the 10 deepest features by inventory (group click + optional More + cluster item + menu rows; style toolbars excluded):

| Feature | Route | 1600 | 1440 | 1100 |
|---|---|---|---|---|
| Set project to optimistic (command) | Risk > Risk tools > Risk analysis > Three scenarios > item | 4 | 4 | 5 |
| New script / Run favourite | Plan > Project > Action > Script > item | 4 | 4 | 4 |
| F113 TIA wizard | Report > Features > row | 3 | 4 | 4 |
| F116 Reports Word/PDF/PPT | Report > Features > row | 3 | 4 | 4 |
| F06 Float, drag & criticality | Report > Features > row | 3 | 4 | 4 |
| F147 Link a workbook | Report > Features > row | 3 | 4 | 4 |
| Forensics > TIA / EoT / Half-step / Trend / Windows | Analyse > SolvaForensic tab > pill | 3 | 3 | 4 |
| F85 Health checks | Analyse > Features > row | 3 | 3 | 4 |
| F187 BIM workspace | Schedule > Features > row | 3 | 3 | 4 |
| Reports > Monthly | Report > pill | 2 | 3 | 3 |

At 1100 px 105 destinations need 4 clicks and 1 needs 5; at 1440 px 38 need 4 (`depth.mjs` histogram: 1600 {2:127, 3:171, 4:3}; 1440 {2:95, 3:168, 4:38}; 1100 {2:39, 3:156, 4:105, 5:1}). 97 of 191 windows are reachable only through one group's Features submenu, chosen by registry category, not by function (e.g. F113 TIA wizard lives under Report, `CAT_GROUP` ribbon.js:48).
