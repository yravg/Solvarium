# Changelog

## Unreleased
- Jev picks activities for planner shorthand, step C3 (agent): when the rules miss, the one Jev call also offers up to 25 candidate activities (word overlap after spelling out HLV, DSV, WOW, mob / demob) besides the WBS phase, and abstains when it is unsure whether one activity or the whole phase is meant; amounts read "one week" and "1 more day". Live: construction bench 11 / 11 right (was 10), offshore misses 1 right, 0 wrong, 3 abstain. Offline `test:jev-scope` in the gate; live `bench-jev-offshore.mjs` stays local.
- Skedy periodic update cycle, step C1 (agent): `app/src/agent/update/periodUpdate.js` runs a planner's weekly / monthly update on statused versions: finish movement against last period and baseline, critical path joins and drops, float erosion, near-critical, late and out-of-sequence starts, planned vs actual progress, and a plain-words narrative per period. `test:skedy-updates` proves it on the five public 1 km road Spider versions (finish +1, +1, 0, +2 working days, each checked against an independent CPM) and a hand-computed case. Screen comes with the Development folder (C2).
- Skedy principal-planner benchmark, step P3 (agent, test tooling): `app/src/agent/workflow/scenarioRun.js` replays each offshore scenario stage by stage (build, review, event, impact, recover) with the real rule parser, DCMA, CPM and crash advice; `test:skedy-offshore` prints the stage table and ratchets per-stage floors (`skedy-offshore.floors.json`). First run: scores 81 / 83 / 91, impact = delay minus float holds on every parsed delay, 6 planner turns pending (shorthand and scope gaps G2 / G3). `test:planner-checks` and `test:skedy-offshore` join the fast gate and CI.
- Skedy industry packs, step B1 (agent, data only): `app/src/agent/industry/` holds the pack schema registry (`INDUSTRY_PACKS`, `packById`, `detectIndustry`, `industryProfile`), a contract library (FIDIC 1999 / 2017, NEC4 options A-F, JCT SBC 2016, AIA A201, EPC, EPCI, reimbursable, unit rate, alliance, marine charter) and a standards library (AACE, DCMA, GAO, SCL, DNV, ISO, Eurocode, CSI), plus four packs (offshore oil and gas, building, road, bridge) each with a synthetic 31-38 activity reference that scores 100 on `plannerReview`. Not wired into the app yet. Suite `node scripts/test-industry-packs.mjs`.
- Skedy principal-planner benchmark, step P2 (agent): `app/src/agent/plannerChecks.js` scores a built schedule 0-100 across nine planner checks (named concepts, per-platform sequence order, milestones, vessel mob / demob, one HLV, critical path, logic, calendar, just-in-time mobs) and `app/scripts/test-planner-checks.mjs` holds it: all three offshore references 100, six targeted mutations each drop exactly their own check, `groupBy` makes the two-platform pair order hold per platform, and the sample-data builder scores 44 on every scenario. Suite not yet registered in package.json / CI (the lead registers it).
- Skedy principal planner, roadmap phases B and C (docs): owner answers recorded (industry packs and the `/skedy` plugin from one source in `app/src/agent/industry/`, real schedules only as local fixtures); pack schema; steps B1-B4 (12 industry packs, contract and standard libraries, plugin `plugins/skedy/`, app wiring) and C1-C4 (periodic weekly / monthly update cycle on the 1 km road Spider versions, Development folder on the Projects home, Jev as a typed judge for scope and shorthand, local real-data probes).
- Skedy principal-planner benchmark, step P4 (agent, local probe): `app/scripts/probe-skedy-offshore-model.mjs` runs the schedule builder on the three offshore briefs with sample data and with the connected Claude login, scores each with scoreBuild (and plannerReview once P2 lands). First run: sample 47 / 47 / 45, sonnet 45 / 82 / 55, haiku 53 / 55 / 49; findings G9-G11 in docs/handoff/skedy-principal-planner.md. Model replies only go to gitignored `app/.probe/`.
- Skedy principal-planner benchmark, step P1 (agent, docs): synthetic offshore platform-reuse T&I scenario pack `app/src/agent/samples/offshoreScenarios.js` (total reuse relocation 39 activities / 119 d, topside reuse on a new jacket 37 / 164 d, two platforms sharing one heavy lift vessel 45 / 124 d) with the principal planner's expectations by name concept (sequences, milestones, vessel mob / demob, one HLV, critical path) and 15 planner turns; roadmap and handoff `skedy-principal-planner`. Baseline: 9 of 15 turns pass on the rule parser; gaps G1-G8 recorded (shorthand, scope over-match, DCMA #12 on SS-driven paths, industry thresholds, one calendar).
- Acumen Risk golden gate gains a ratchet on Acumen's own stored project-level driver tables (Criticality and event totals of the project-finish activity, from the .afw): runs a / b currently 699 / 823 and 711 / 825 criticality cells and 5 / 5 and 3 / 9 event totals equal, floors in PROJ_FLOOR may only go up (test:acumen-risk-golden, PRD ACC-RISK.10). Driver path rule unchanged: the 8 open driver cells stay open.
- Research add-in, coming soon (store, plg): the Add-ins store lists Research with three coming-soon engines (NSGA-II / NSGA-III scheduling, DFPA search, a hybrid of the two); nothing runs. The NSGA-II and DFPA names are removed from the Models tab label and the knowledge pack; canvas CH23 says moved to Research. Tests in test:plg-store.
- Plus What's new entry and billing test labels say final, not draft (billing, CHS D8); the Plus USD price check now asserts not-draft. Suites `test:billing`, `test:whatsnew`.
- Final Plus and Pro prices (billing, CHS decision D8): Plus IDR 149,000 / USD 11 and Pro IDR 399,000 / USD 29 a month, no longer flagged draft; the Pricing cards drop the DRAFT price line. Canvas CH04, CH12 and the CHS rows say final. Included monthly credits stay with the chat backend.
- Chat shell canvas round 7 (docs only, CHS): 23 boards, 220 stories. New boards CH18-CH20 agentic runs (agent plan, tree, steering, approvals, cited answers, inline diff; from the uiux B1 components) and CH22-CH24 Accuracy benchmark, Solvers, Readiness (real numbers from ratchet.json, the autoresearch log and the engine bench; samples labelled). CH09 one column like Orca, AndalAI removed; CH08 and CH16 reworked (outcome preview, eval trace per case with reasons); real vendor logos (AndalAI captures, lobehub MIT); locked Premium rows say Upgrade to unlock; every board 0 tastemaker errors (grade A) after a tastemaker, impeccable and stageshow audit.
- Plus plan and the 20-project online cap (billing, F46, decision D8): Billing offers Free, Plus (draft IDR 149,000 / USD 11 a month) and Pro (draft prices kept). Online, every plan holds at most 20 active projects (the free limit went from 2 to 20, Pro from unlimited to 20); the desktop / local build (plan null) stays unlimited. Free keeps 2 archives a week, Plus and Pro have none. Plus is buyable end to end: the checkout takes a tier, Xendit and Paddle pass it through (new `PADDLE_PRICE_ID_PLUS`), migration 038 moves the seeded limits and adds the plus row (an admin-edited limit is kept). Chat credits per plan are not part of this. Suites `test:billing`, `test:billing-providers`, `test:server`, `test:plan-api`, `test:ws-c10`, `test:trial`.
- Chat shell canvas rounds 4-6 (docs only, CHS): plans Free / Plus / Pro (Plus Rp149.000 and Pro Rp399.000 drafts, included monthly credits, all skills and Skill Lab on every plan, 20 projects online and unlimited on the desktop app, no limits with your own API key or the desktop app) on CH03-CH05, CH11 and CH12; CH04 Plans state; CH06 onboarding left panel redone after a tastemaker audit (score 49 to 91, 0 errors); CH03 limit card without Top up; CH07 no dark theme row; CH08 server-side checklist flags; CH09 shared organisation keys; CH13 cloud connectors ordered from the code; CH14 web Reload banner. 17 boards, 158 stories.

- P6 Mode menus wired (M2-M5; PM-010 to 017, PM-020, PM-021): 123 of the 211 P6 menu items now run the matching Solvarium command or screen (File 12/18, Edit 20/23, View 43/105, Project 9/12, Enterprise 18/21, Tools 15/24, Admin 3/4, Help 3/4); the rest stay greyed with "Not in Solvarium yet". One action file per menu in `workspace/p6mode/actions<Menu>.js`. P6 keys of File, Edit and Help (Ctrl+N/O/W/P, F10, Ctrl+Z/E/A/F/R, F3, F7, Ctrl+F1, Ctrl+Alt+F1) work only in P6 Mode through `p6mode/keys.js`; the Solvarium commands they shadow stay in the bar's Solvarium menu. A row greyed by its view letter never runs its action. Tools > Schedule and Level open the F19 / F18 windows; they do not run the engine from the menu yet. Suite `test:p6mode` (919 checks).

- Chat shell design canvas (docs only, CHS): 14 boards for the Home chat revamp (chat sessions in the side menu, model picker with Compare 2-4, credits or own API key billing, oyenza-style onboarding, "!" setup box) and Orca-style Settings (every Models tab control moved into AI Provider Accounts and Agents, Chat, Billing and wallets, Integrations, Onboarding checklist, Updates and licences). Coverage: docs/requirements/chat-shell.prd.md and chat-shell.settings-rows.md, 119 stories (29 built, 20 partial, 70 new). Private canvas https://claude.ai/artifact/MJWExptEgX1oaUccfrEfLZ.
- Copy, recommend and export layouts in Open Layout (P6BP-232, 233, 234, 236, 238): the Spider Project group copies the Spider layouts of your other projects, some or Import all at once, with a suffix when a code clashes and one undo step. A suggestion card bottom right and in the dialog header picks the group and layout that fit the open project and says why, dismissed per project. The Project group can be hidden per user, Export uses the selected row (P6 & user settings or a Spider Mode), and the User group shows the signed-in user's name. Suite `test:p6bp-232`.
- P6 menu bar in P6 Mode (PM-002, 003, 004, 024, 025, 026): with Mode set to Primavera P6 the ribbon tab row becomes the P6 menu bar (File, Edit, View, Project, Enterprise, Tools, Admin, Help, then a Solvarium menu with Mode... to switch back); the ribbon body stays. The 213 items come from the P6 crawl in P6 order with separators, submenus, shortcuts, icons and the A/W/P/R/N/X enable letters (`enabledIn`), generated by `scripts/gen-p6menu.mjs` into `workspace/p6mode/menu.js`. Items not wired yet are greyed with "Not in Solvarium yet"; Open Layout, Schedule options, Help and What's new run. menubar / menu / menuitem roles, Alt+F/E/V/P/N/T/A/H only in P6 Mode, arrows, Enter, Esc. The Menus dropdown shows an icon on every item through one icon gutter in the shared context menu; 7 new icons in P6_ICONS. Suite `test:p6mode`, `test:ribbon-menus` extended.
- Mode tab (PM-001): a new header group after Home switches between Solvarium, Primavera P6, Spider Project and PlanLab, one radio of coloured icons with a one-line description and a check on the current mode, remembered per user in the shell panel store (Solvarium by default) and shown as a chip beside the tab when it is not Solvarium. P6 and Spider point at the menu bars to come (PM-002 / SM-003) and open Open Layout and Scheduling options; PlanLab opens PlanLab parity (F90) in Analyse and sets the PlanLab Gantt timeline. Modes are data: `workspace/logic/modes.js` holds the list, so a fifth mode needs no ribbon change. Suite `test:mode-tab`.
- PlanLab parity moved into the Analyse tab: the header no longer has a PlanLab tab of its own (one window did not earn a tab). PlanLab parity opens from the Analyse ribbon and its More menu; G then B still opens it. Suites `test:ws-planlab`, `test:ws-w2`.
- P6 layouts set the Gantt bars and the timescale (P6BP-235): the importer reads the bar styles (colour per kind and the milestone, summary and baseline layers they switch) and the two timescale rows, the 31 generated P6 layouts and an imported .plf apply them to the Gantt, and export writes them back unchanged. Shape, pattern, row, per-bar labels and per-bar filters stay in the file and are listed as not applied. Suite `test:p6bp-235`.
- Find a P6 layout file: Import and Export are in the layout menu under P6 layout file, and the same two commands are in File. Try the sample layout sets the Classic Schedule columns and opens Activity Details. The layout control shows a Layout label when the window is wide enough.
- Open Layout dialog (P6BP-230, 231, 305): the layout menu's Open Layout... lists every layout grouped by where it comes from, Solvarium (Today, Planner, Reviewer, Presenting), Spider Project (the Spider Modes of an imported file), Primavera P6 (the 31 layouts P6 ships, generated as Solvarium settings by `scripts/gen-p6-layouts.mjs`, no P6 file in the repo), User and Project. Open, Cancel, Apply, Delete (User / Project, asks first), Import..., Export..., Help; arrows, Enter, double-click, Esc; the save prompt runs before Open / Apply. New help guide "Layouts and P6 layouts". Suite `test:p6bp-230`, browser smoke `scripts/test-p6bp-230-ui.mjs`.
- XER write-back without a task id map keeps the source TASK values again (duration hours, constraint and type codes): an `else` in `writeBackXER` bound to the wrong `if`.
- Remaining Labor Units date grid (P6BP-162): the Classic Schedule layout shows the remaining labor units of every activity per day, week or month under the Gantt, aligned to its rows and timescale. The numbers are read from the resource-levelled plan on screen (AIRL, or the Spider project plan when the Spider profile is active), never from plain CPM dates; an in-progress activity books only its remaining part from the data date, a completed one books nothing, and every WBS band totals its children. The Gantt options switch the grid on in any layout. Suite `test:p6bp-162`.
- P6 alias reader (P6BP-220, D6 answer): with Use Expected Finish Dates on, an imported or edited expected finish sets the day-grid remaining duration (in progress) or duration (not started), so the schedule moves as P6's does; the Status tab drops "stored, not scheduled" on it. The P6 minute CPM now restarts a suspended activity's remaining work at its resume date (parity still refuses such a file until a P6 reference result exists). Duration type, % complete type, physical % and day-grid suspend / resume stay stored. Suite `test:p6-alias`.
- test:cpm-minutes green again: the P6 XML parity fixture lists an unmapped Risk element, since activity codes are now read (P6BP W6).
- Fixed: on a Spider project the Gantt table showed blank DUR, START and FINISH cells, because every cell sat in the narrow left pane of the two-pane table. The cells split across both panes again. Suite `test:blank-gantt`.
- P6 layouts use an 18 px activity row (P6BP-172): Classic WBS, Gantt Chart and Classic Schedule, and an imported layout that sets a row height, use that height instead of the density preference. The preference is left as it is and applies again when you leave the layout.
- Activity Details panes on Relationships, Notebook, Steps, Feedback and Discussion drag to a width that stays for each user, and a WBS band on a P6 layout totals budgeted cost and labor units (P6BP-010, P6BP-152). Suite `test:p6bp-fix2`.
- Export a P6 layout file and save layouts (P6BP-303, 304, 305): the layout menu exports the current activity layout as a .plf P6 can read, and Save Layout As keeps a named layout. Opening another layout asks before it drops unsaved changes. UDF hide-empty, columns and widths, and each Activity Details grid's columns and widths, come from the file and export back. Suite `test:p6bp-11`.
- A WBS band click in the Gantt clears the activity selection, so every Activity Details control is blank and disabled, the same as no selection (P6BP-008).
- .plf coverage (P6BP-307): every key in plf-keys.csv is listed as mapped to a Solvarium field, kept verbatim, or not supported, with the reason. Suite `test:plf-coverage`.
- Activity Details follows the second live P6 session (P6BP-203 to 212): Discussion shows a relative time and lists your own post under Received, Feedback and Notes use the P6 formats, Notebook has a topic picker and a sanitised rich-text editor, Steps and Expenses use the P6 defaults, Codes has the Assign window, WPs & Docs groups by category with read-only Details, User Defined Fields has the picker and indicator, Summary shows variance and date columns, and the Resources grid has its column dialog. Suite `test:p6bp-13b`.
- Import a P6 layout file (P6BP-302, 303, 306): the layout menu reads a .plf and sets the activity columns, widths, WBS grouping, band colours and Activity Details tabs. Classic WBS, Gantt Chart and Classic Schedule match those three corpus layouts. A bad file shows an error. Suite `test:p6bp-10`.
- Activity Details asks before Remove and Delete, using the Primavera prompt and its default button (P6BP-200). Add Role opens Assign Roles and adds a role-only row at 8 per day (P6BP-201). Assign by Role keeps the role and the units, and can remember not to ask again (P6BP-202). Suite `test:p6bp-13a`.
- Bottom panel and Activity Details sit side by side in the one dock. The old Bottom panel (Predecessors through Notes) is unchanged. Activity Details keeps the P6 tabs. The dock remembers which one was open for each project.
- P6 layout files (P6BP-300, P6BP-301): a lossless .plf reader and writer for the paren format and TSLD XML, including `\XX` escapes, a trailing NUL and a trailing CRLF. Unknown nodes and damaged keys stay verbatim. Suite `test:plf`.
- Discussion, feedback, expenses, risks and documents (P6BP-110 to 125, 142, 145): posts, resource notes, expense lines and work products save with the activity. XER PROJCOST rows import and export as lines, and rev_fdbk_flag round-trips the New flag. Tasks and Contract Management Docs stay off by default and say they are not connected. Suite `test:p6bp-5`.
- Status bar (P6BP-130 to 135): portfolio, access mode, baseline, user and database, hidden when unknown and when the bar is narrow. P6 XML import fills activity codes and activity user fields (P6BP-147). XER import keeps the WBS responsible manager and export writes its obs id back (P6BP-149). Suite `test:p6bp-6`.
- P6 layouts (P6BP-150 to 173): Classic WBS, Gantt Chart and Classic Schedule set the activity-table columns, widths, WBS grouping and band colours, and the bottom panel. Filter Normal shows every activity. The remaining-labor date grid is not in this pass.
- Activity details (P6BP W3): resource assignments are one row each (the engine still reads the summed demand), and the Predecessors, Successors and Relationships grids edit relationship type and lag. Driving and critical are computed from the CPM. XER import keeps each TASKRSRC row and its role, and export writes them back.
- feat(p6bp): Codes, Notebook, Steps, User Defined Fields and Summary on Activity Details (W4). Codes and steps save as one undo step; notebook text and user-field values save without rescheduling. Summary totals labor and nonlabor units from the activity's assignments.
- feat(p6bp): Activity Details frame (W1) — P6 tab registry, Customize Activity Details, column-chooser shell, and a header with Previous / Next plus editable activity id and name.
- P6 Activity Details, General and Status (P6BP-020 to 040, 140, 143): activity type, calendar, WBS, actual dates, constraints and percent edit in one undo. XER and P6 XML keep the task type, duration type, percent type, physical percent, expected finish, suspend and resume on the activity. The day-grid engine does not schedule them. Suite `test:p6bp-2`.
- Spider parity (PRD SP-PARITY, workers ag-sp-gate / ag-sp-best): a Spider import now levels with least float (AlapFin ascending) by default instead of early start (F163/F166; a project's saved choice still wins); an activity whose volume is done but whose scenario copy lost FactFin stays finished (F162, ASSUMED: fitted on drl, finish rounded to a whole working day); Best ranks the dispatch rules by the real work finish, ties to least float then resource-days (F164); an inverted hammock collapses to zero length at its end node in the minute CPM and the RSC (F167); Monte Carlo levels each sample with the project's saved Level options and replays the adopted AIRL order (F151). Gate `test:spider-parity24` (needs `AIRL_SPIDER_PACK`, the owner's Spider pack): default finish exact on 24/24 road/CS samples (was 4/24), 390/424 activity finishes exact; open: 34 rows (pnd shared-resource overlap on a volume SS link, trs/brr resource-feasible late finishes). New suite `test:spider-best`. Rust goldens fields-floats / xlg-rules / xlg-rules-apply regenerated (Rust code unchanged: it reads the JS inputs).
- Skedy accuracy (SKA S1, S2, S5, S8, merged from ag/ska): real-world eval corpus `evalset.realworld.js` (76 cases in 7 families: PlanLab shapes, number words, Indonesian, typos, shorthand, polite, multi-turn; 47 pass, 29 pending with the rule change each needs); eval ratchet `versions/ratchet.json` + `scripts/test-agent-ratchet.mjs` (a lost pass or a lost case is red); builder accuracy benchmark `builderScore.js` + 3 golden briefs (sample builder: building 100, viaduct 63, process plant 54); weekly report `scripts/ska-report.mjs` writes into `docs/handoff/skedy-accuracy.md`. npm and CI wiring lands with the ag/skedy merge.
- Model demo building (owner: a sample must not land in the open project unasked, and nothing may be lost): a new Demos project `SMP-MDL` (`app/src/projects/modelSample.js`, catalog `sample-model`) carries the whole Model tab on one building. It holds the ALICE schedule built from the 7 recipes over the 31 IFC elements (98 activities), the BoQ scope with Building / Level zone sets and Level relations (`ext.F186`), and the BIM model reference with all 31 elements linked to their last operation (`ext.F187`). The BIM workspace opens a project's shipped sample model by itself, once per project; only names on the sample list are fetched. Every "Open sample" button now asks first (`SampleChoice.jsx`): Open the Model demo project, or Use in this project, with a note on what changes in this project. The generator moved from the script into `modelSample.js` (the files are unchanged); `test-model-samples` checks the demo project through a save.
- Model tab samples: Recipes, its Zones tab, BoQ to zones and the BIM workspace each get an "Open sample" button next to their file picker. The samples are self-made (`app/scripts/gen-model-sample.mjs`, no client data) in `app/public/uploads/demo-files/model/`: a two-storey IFC4 building (31 elements: footings, columns, beams, slabs, walls, a door, windows), a matching seven-recipe ALICE matrix and a BoQ with Building / Level zones. `test:demo-files` now also runs `test-model-samples.mjs` (files equal the generator, each opens through its screen's reader, IFC baseline builds 98 activities).
- Skedy accuracy flywheel PRD (SKA, draft): real-world eval corpus (PlanLab sentence shapes, Indonesian, number words, multi-turn), a ratchet so no version loses a case, a model scoreboard with rescue rate, a builder accuracy benchmark, and a harvest loop from thumbs and Reject. Baseline probe: the rule parser passes 2 of 6 PlanLab-style sentences. `docs/requirements/skedy-accuracy.prd.md`, roadmap and handoff.
- Gate fixes: `bridge.manifest.json` regenerated for the 11 `solv.dashboard.*` tools whose schemas changed in 05363d967 (`test:bridge`), and `POST /api/recreate/link` (AUTO-DASH AD-80) listed in the hosted API route table so the OpenAPI listing matches the server (`test:ws-c11`).
- AUTO-DASH step 6 stress run (AD-30, AD-31, AD-40): `npm run stress:autodash` (`app/scripts/stress-dash.mjs`) generates, fills and gates all 300 templates on every XER / XML file in `AIRL_P6_DIR` through the app reader; report in `.local/autodash/` (git-ignored, hashes on the console). `test:dash-stress` runs it on the construction demo, j301_1 and j12051_2 (zero crashes, demo 100 %). 12 repeatable lessons (`dashboard/stressLessons.js`, `dash:<catalogue>:<cause>`) go into the lessons store once per browser.
- AUTO-DASH D0 KPIs: logic-only projects (no baseline, no resources) now fill every template. Two status fallbacks are added, failing DCMA checks and the count of negative float, each compared with guidance (0). A baseline is never invented.
- AUTO-DASH D1 fallbacks: a project with a baseline but no resources or cost (D1) got 7-tile pages only 65 % of the time (R12); the status slots now fall back to the Finish and Finish slip KPIs, so every template passes the gate on D1. R12 is unchanged.
- AUTO-DASH step 6 lessons read: `profileOf` keeps the stress-run lessons (`dash:<catalogue>:<cause>` rows) whose cause still holds on the project (a baseline, a risk run, 2 versions or a register clears its cause); the auto dashboard names the lesson for a primary tile it had to replace.
- AUTO-DASH recreate look score (AD-82): the look part compares the source picture with our real board, drawn off screen by the board Grid and rasterised through the page PNG export (`pageSvg`, no new dependency); the schematic raster stays only in Node. The real-screenshot case scores 0.94 (structure 1.00, look 0.79; was 0.84 with look 0.47).
- AUTO-DASH gate text fit: tile titles are measured with canvas measureText in the look's font (12 px) in the browser; Node keeps the 0.56 em estimate (`gate.js textWidth`).
- AUTO-DASH R8 shared scale (AD-10, AD-12): the gate fails charts of one form and unit side by side in a row whose value ranges differ (Format axis bounds win, bars from zero) and names the shared range; Fix all sets that range on each, after its relayout.
- AUTO-DASH A04 (AD-05): "make me a dashboard" with no audience named or remembered gets "Who reads it?" with Planner (default), PM, Client and Executive chips (a new `say` ref chip sends the answer); the answer is remembered as a dash lesson. A form removed or switched away from on a saved board page is a lesson row (`formsDropped`, state/dashboard.js save); twice = autoDash leaves it out and says so.
- AUTO-DASH step 8 recreate (AD-80..84): Add page > Recreate from… takes a dropped or pasted image (type and magic bytes checked, 5 MB), a video (up to 6 key frames picked by scene change in the browser, 60 MB) or a public https link (server `/api/recreate/link`, public hosts only, 2 MB; a login wall asks for a screenshot). The picture goes to the active model only after a consent line and only if it has vision; the model returns a structure spec (layout, forms, titles, catalogue guess, confidence, style tokens). Numbers are never imported: numeric data fields are refused, digits are stripped from titles, every tile is filled from the open project through checkDraft, fillDraft and the gate. Bindings under 0.6 ask the user; the look maps to the nearest style and skin; the match score shows structure (0.7) and look (0.3) with the differences; Accept is one undo step. Model wire format carries images for Anthropic, OpenAI-compatible and Ollama. `test:dash-recreate` 88, `test:dash-recreate-ui` 15 (browser).
- AUTO-DASH A01 gallery (AD-03, AD-12, AD-21): Add page > Templates has a Generator: lead question, audience and project kind filters, every card shows its gate result on the open project (pass or the rule it breaks), Preview lists the tiles with live titles, Apply adds the page as one undo step, Fix all applies the fixes the gate can make itself; a drafted-by-Skedy page on the board counts gate passes per project and Save to the gallery opens after 3 (company template, tag drafted by Skedy). EN and ID strings. `test:dash-gallery-ui` 10 (browser). What's new AD-04 and AD-20 are now new.
- IFC / BIM 3D, right dock (F187, BIM-161, BIM-163, stage B2): right-click a property (or Shift+F10 on its row) for Add to / Remove from Favorites, Select Elements With this Property, Select by Value, View Values (each value with its count), Copy Value, Copy Sum / Average / Min / Max over the model, and Create Selection Set (a smart set with that property rule). The Favorite Properties tab shows the favourites for the selection (one value, or the distinct values with sum and average). The Selection Info tab counts the selection and splits it by family, storey, selection set and system; clicking a group selects all of it.
- AUTO-DASH step 7 and the step 5 chat door (AD-20, AD-12, AD-21): `dashboard/autoDash.js`. "Make me a dashboard (for the client)" in the chat: Skedy reads the project profile (kind, data tier D0-D4, baseline, the audience and avoided forms remembered in the agent memory), picks the first passing template for that audience and kind and proposes one page with a reason per tile; nothing changes before Accept, Accept is one undo step and remembers the audience. A request no template answers goes to the active model (draftTemplate) when one is ready. Drafts refuse a full board (MAX_PAGES 20). Fix-all repairs what the gate can fix itself (form swap, decoration, axis, colours, duplicates, empty tiles, order); a drafted page can be saved after it passed the gate on 3 projects. `test:dash-auto` 18, `test:dash-gen-ai` 38.
- IFC / BIM 3D, view tools and Element Colors (F187, BIM-150, BIM-154, BIM-171, stage B2): the 3D toolbar Field of View (20 to 90 degrees), Background (gradient, light, dark), Grid Options (a ground grid of 0.5 to 10 m) and Set Aspect Ratio (free, 16:9, 4:3, 1:1) work; Screenshot saves the view as PNG or JPG at 1, 2 or 4 times its size over the view background, white, dark or none. Manage > Element Colors (also the view menu Element Colour) gives the selected elements a colour, the default grey or back their source colour, and Reset all; the colours are kept on the schedule project, one undo step each. The view menu Grid toggles the grid.
- IFC / BIM 3D, sections and measure (F187, BIM-030, 031, 032, stage B2): View > Enable Sectioning puts a section box around the model with six face handles to drag in the view and a slider per face (keyboard), Reset and Fit to selection; Splitting Planes cuts along a clicked face, each plane movable, flippable and removable (up to six); Measure Distance on the 3D toolbar measures between two clicks, snapping to face corners, in metres or feet (Units), shown in the view and the status line; Escape ends. Cut elements cannot be picked. The cut lives in the view only.
- AUTO-DASH step 5 (AD-20): generative layer. `dashboard/draftGen.js`: the active model drafts a template as JSON in the grammar shape (name, question, audience, kind, 7-9 tiles of catalogue id, form, label); the draft passes schema check, coercion (catalogue ids, allowed forms and periods only, the source always from the catalogue row, markup or script in a label refused), fill and `gatePage`; a refused draft goes back to the model with the reasons for one bounded repair try, then the user sees the reasons. A passing draft is a pending dashboard proposal; nothing reaches the board before Accept. `test:dash-gen-ai` (32 checks, recorded model, no model call). The chat door wiring follows once `dashChat.js` is free.
- Google Drive and Sheets canvas v2 (docs only): rebuilt to the board standard (lint 5/5, was 0/4): cover, story index and boards GD01-GD05 (Connections Google group, F188 Drive tab, Sheets review, Linked Sheet GDS-007, Home Drive cards and Community links), each with Before (real capture) and drawn states (Connected, Not set up, Needs input, Error, Conflict, Empty), NEW / PARTIAL markers, notes and a reference strip. Source `docs/design/gds-canvas/build.mjs`; build items as roadmap steps 9-13. New project skill `/sleepmode-solvamanager` (owner-proxy limits, Orca session watch loop, ledger, morning report).
- IFC / BIM 3D canvas (docs only): every board BM01 to BM25 now has Empty, Error, Locked and Needs input views with callout notes (`docs/design/ifc3d-canvas/build.mjs` stateViews), and the coverage matrix marks 14 rows built or partial from the B1 / B2 commits (Building Explorer, Selection tab, Selection Sets, breakdowns, window select, right-click menu). Canvas version 8.
- IFC / BIM 3D canvas (docs only): 36 more matrix rows checked against committed code and the BIM suites (built 39, partial 31, new 37 of 107 board stories); board story pills, PARTIAL notes and markers now come from the matrix, rows missing from boards added, state views use the board's own ribbon tab. Canvas version 10, live files equal the build.
- IFC / BIM 3D canvas (docs only): sections, measure and view tools counted from commits 0925855f3 and 3ea3590e7 (BIM-030, 031, 032 built; 150, 154, 171 partial); a board whose rows are all built (BM04, BM13) drops its NEW outlines. Canvas version 11, live files equal the build.
- IFC / BIM 3D canvas (docs only): property menu, Favorite Properties and Selection Info counted from e90047935 (BIM-161 built; 160, 163, 112 partial). Canvas version 13, live files equal the build.
- IFC / BIM 3D, Level Map and Walk Mode (F187, BIM-166, BIM-005, stage B2): the Level Map tab (right dock, or View > Level Map) shows the picked storey from above with the 3D camera as a blue dot; drag it or use the arrow keys to move the camera, also through walls. Walk Mode walks the model with W A S D or the arrows, Q and E for down and up, Shift for speed and a drag to look around. The BIM windows' labels now come from the language files (English and Indonesian).
- IFC / BIM 3D canvas (docs only): BIM-005 built, BIM-166 partial (show clashes on the plan is B3) from 791035ac5. Canvas version 15, live files equal the build.
- IFC / BIM 3D, viewpoints and scenes (F187, BIM-062, stage B2): Animation Viewpoint saves the camera under a name, goes back to it, renames, reorders and deletes, and Play walkthrough eases the camera through the viewpoints in order (it jumps with reduced motion). Animation Scene also keeps the view tab, hidden and dimmed elements, the section and the colour scheme, and Apply restores them. Both are kept with the project, one undo step each.
- IFC / BIM 3D canvas (docs only): BIM-062 built from 661f0941b; BIM-150 now misses only the view cube. Canvas version 16, live files equal the build.
- IFC / BIM 3D, Assignment and Baseline Schedule views (F187, BIM-186, BIM-051, stage B2): View > Assignment colours the model by elements linked to an activity and those not linked yet; View > Baseline Schedule colours each element ahead of, as or behind its baseline on the 4D date, with counts in the view legend. A second click turns the colours off.
- IFC / BIM 3D canvas (docs only): BIM-051 and BIM-186 built from 75484ff4e. Canvas version 17, live files equal the build.
- IFC / BIM 3D, spatial edits (F187, BIM-173, stage B2): Manage > Edit Spatial Structure renames, adds, reorders and removes empty storeys per building; Move to Building/Storey and Move Above/Below Storey re-file the selected elements. The edits are kept with the project, one undo step each, and the IFC file never changes; the Building Explorer, Level Map and Selection Info follow them.
- IFC / BIM 3D in the Model tab (BIM-100, board BM11): step 1 Scope gains Model viewer; step 7 4D / Dashboard gains Model viewer: 4D, Link schedule to elements and Colour by, each opening the BIM window at the right view or dock; step 2 Zones shows Zones from levels, greyed until stage B2 brings it. "4D in the IFC window" stays.
- IFC / BIM 3D, Schedule tab (BIM-181): Zone Editor and Methodology Editor in the BIM window open the ALICE zones and recipes, the same ones the Model tab uses. Creation Template moves to stage B3 (it waits for the Intelligent Scheduling generate template).
- IFC / BIM 3D canvas (docs only): BIM-173 built (b6fec1919), BIM-100 partial (8683bf562; Zones from levels missing), BIM-181 partial (75cb7ae21); a NEW block on a board that turns partial becomes PARTIAL with its Exists / Missing note (BM11). Canvas version 19, live files equal the build.
- IFC / BIM 3D, colour by total float (BIM-061): Custom Breakdowns can group by Total Float, so the colour-coded views show each element by its linked activity's float band (critical, 1-5, 6-20, 21+ days, or no value).
- IFC / BIM 3D canvas (docs only): BIM-061 note updated from bb08b4286 (colour by zone still missing). Canvas version 20, live files equal the build.
- BIM window Screenshot: new "Level Map overlay" option puts a plan inset in the bottom-right corner of the saved PNG/JPG (element footprints from above, camera dot clamped to the plan edge, dashed look line), scaled with the resolution (BIM-154).
- IFC / BIM 3D canvas (docs only): BIM-154 built from 728c76c38. Canvas version 21, live files equal the build.
- BIM window Manage > Texture Editor: six procedural textures (Brick, Concrete, Wood, Tiles, Metal, Stone) for the selected elements, true tile size (0.5 to 4 m, box-mapped in world metres), tinted by the element colour, swatch preview, Remove from selection / Remove all; kept on the project per GlobalId with undo (BIM-171).
- IFC / BIM 3D canvas (docs only): BIM-171 built from 908b73bf7. Canvas version 23, live files equal the build.
- BIM window Selection > AI Assistant: select elements by a sentence ("walls on Level 2", "doors not linked", "critical columns", "all except windows"), read offline by rules in English or Indonesian; the dialog shows what it understood, the words it did not, and the match count before selecting (BIM-137).
- AUTO-DASH step 4 (AD-01, AD-02, AD-10, AD-11): template grammar and quality gate. `dashboard/templateGen.js` builds 300 specs (15 planner questions x planner / PM / client / executive x building / infrastructure / plant / shutdown / portfolio), deterministic, each 7 tiles (status, cause, action) with D0 fallbacks and message titles from live values; `dashboard/gate.js` checks R1-R12, data present, baseline present, duplicates, text fit and contrast in light and dark, and names why and a fix. `test:dash-gen`: 300 of 300 pass on the construction demo; 19 known-bad pages are rejected by their rule. Gallery UI (AD-03) and fix-all (AD-12) come with steps 5-7.
- IFC / BIM 3D, Custom Breakdowns and colour-coded views (F187, BIM-140, 141, 061, 063, stage B2): the Custom Breakdowns left dock makes breakdowns that group the model by Building Level, Category, Family, a property value (or part of it) or a property range, nested up to five levels, with counts and colours (Discrete or Gradient); Edit Legend sets a colour per group; Group by changes the first level. View > Perspective Color Coded and Ortho Color Coded (the 3D Color Coded View and Orthographic Color Coded View tabs) paint the model by the active breakdown with a legend in the view and Show Only Colored Elements. Breakdowns are kept on the schedule project; every change is one undo step.
- IFC / BIM 3D, Selection Sets (F187, BIM-020, 021, 130, 131, 132, 134, stage B2): the Selection Sets left dock lists Structure > Selection Sets > folders > sets with element counts, a visibility dot, a lock and, for smart sets, a status dot (needs Update after a model change). New Selection Set takes the selection; New Smart Set has rules (Inclusive, Intersect, Exclude on Category, Buildings or a property condition) with a live count; New Folder; Manage Selection Sets (new set, new folder, edit, delete, copy, paste, search, drag only with Allow Moving); Update All and Update Selected re-sort smart sets by hand (locked sets stay). Find Elements > Create Selection Set saves a result. Sets are kept on the schedule project by GlobalId; every change is one undo step.
- Fix (gate): P6 toolbar strings (Indonesian) keep the locked glossary terms Critical Path and Baseline untranslated (`test:analysis-i18n`); `test:reports-menu` checks that runAct passes an open act's props, including the fresh token the Model tab added, instead of one literal line. No feature removed.
- IFC / BIM 3D, Selection tab (F187, BIM-137, stage B2): Select Previous and Next, Invert Selection, By Type (same class and type), By Color, Entire Family, Entire Category, and Copy GUIDs / Copy Source IDs to the clipboard (one per line). A command that needs a selection says so when nothing is selected.
- Fix: the Home Google Drive line uses the accent token, not a hex colour (`test:home-import` keeps home-page.css free of hex).
- IFC / BIM 3D, workspace rows (F187, BIM-111, BIM-115, BIM-116, BIM-003): File menu Open, Close Project (links stay on the project), Save (saves a version of the schedule project, which holds the BIM name and links) and Quit work; New, Save As, Projects and Versions, Online Projects and Export to IFC say they come with B3. The title shows an unsaved mark. Keyboard Shortcuts (the ? next to the ribbon tabs) lists every key by area, and the ribbon tabs are one tab stop moved with the arrows, Home and End. Opening a model can be cancelled; the next open starts a new engine.
- Docs: Google Drive and Sheets design canvas (GDS step 1, https://claude.ai/artifact/VwhpyrwrXga9RiMWy4tNw1, source `docs/design/gds-canvas/`): cover, GD01 Connections, GD02 F188 and the review, GD03 Home recent strip, GD04 Drive links in posts, Before / After on real chrome. Registered in `docs/references/design-canvases.md` and the mockups INDEX.
- IFC / BIM 3D, 3D view tools (F187, BIM-114, BIM-150, BIM-151, BIM-153): View > Perspective and Ortho (the 2D/3D Orthographic View tab uses an orthographic camera); window select in Selection Mode (left to right: elements inside, right to left: elements it touches; locked elements skipped) with Selection Modes New, Add, Intersect and Subtract, also for clicks; Set Rotate Type (around the target, the model centre or the selection); the 3D view right-click and Shift+F10 menu: Select (Entire Family, Entire Category, Previous / Next Selection, Select Visible, Invert Selection), Visibility (Show All, Hide Selected, Isolate Selected, Isolate With Dim, Undo Visibility), Appearance (Render Type, Opacity; Element Colour comes with B2) and Viewport Options (Background, Tooltip; Grid comes with B2).
- AUTO-DASH step 3 follow-ups: Skedy names the new forms (bridge, waterfall, stage bar, status strip, milestone trend, MTA) through normalizeArgs, with 5 eval cases; the cost and cash bridges are tested on actual cost (F34) and funding (F64): EAC = BAC + AC − EV and every bridge sums exactly (`test:dash-data` 199).
- AUTO-DASH step 3 (AD-60..63): four new dashboard forms on project data, offered on the widget editor Form tab: waterfall bridges (finish date against the baseline, cost to EAC, cash), a horizontal stage bar for permits, RFIs and submittals (`project.ext.REG`), a status strip cell (percent done / in progress / not started per WBS row) and milestone trend analysis (forecast against report date from stored versions, with the done line). Each says why when its data is missing; keyboard focus, EN / ID labels and the cross-filter click. Catalogue rows C49-C54, forms F32-F34.
- AUTO-DASH step 2 (AD-70): the six project-data forms (scatter, time-location, network, Gantt strip, distribution, ranked bars for C42) are offered on the widget editor Form tab. A network over 200 activities keeps the critical path and its direct neighbours, with a note naming the count. `test:dash-data` 167 (values differ from the sample fixture, every empty project gives a note, the size cap); `test-dashboard-agent-ui` checks the Form tab.
- IFC / BIM 3D step 6 (F187, BIM-050, 052, 054, 060, 183, 184): 4D on the model. The Schedule Animation bottom dock plays, pauses, steps (day, week, month) and scrubs the app's one playback clock, so the Gantt date line and the Time-Cost playback show the same day; Space and the arrows work on the pane. Linked elements take their activity's state on that day (the IFC tab rule): in progress in the chosen colour, not started transparent or hidden, done in its own or a chosen colour; a legend counts done, in progress, not started and not linked. Display lists every linked task or the tasks of the selection. View > Schedule opens the Schedule Viewer with week, month and planned completed percentage over the model (completed cost comes with B3). Schedule Settings hold the 4D colours.
- Docs: AUTO-DASH PRD (AD-01..AD-84) and design canvas (13 boards), listed in the PRD index.
- IFC / BIM 3D step 5 (F187, BIM-040 to BIM-043): the Schedule Editor bottom dock lists the activities with dates and linked element counts. Link Selection, Unlink and Link by Rule (activity name contains / starts / ends with the class word, level, family or element name; a preview lists every activity and those with no match; an element two activities match stays unlinked) each make one undo step. Links are kept by GlobalId on the project (ext.F187.links), so they follow a changed model and vanished elements are listed as stale. Clicking a task selects its elements in 3D and the tree; selecting elements marks their tasks and selects them in the Gantt. The IFC tab group binds are read through without change until the first link edit. Gantt: an Elements column (Gantt settings) and an Elements table field, so F24 can filter activities with no elements.
- Google Drive and Sheets, GDS-008: Google Drive / Docs / Sheets / Slides / folder links in a Community post or reply show as link cards (`community/drive.js` driveLinksIn: https on drive.google.com / docs.google.com only, rebuilt from the id, new tab, no referrer); the new post box names the links it found. Test `test:gds-ui` (Home Drive strip, F188 without a client id, link card) added to CI; `test:community-model` 182.
- Google Drive and Sheets, GDS-004: the Drive files opened or saved through F188 are kept in this browser (five, newest first, `pushRecent`) and listed under Recent schedules on Home; a click opens F188 with that file marked, where Open asks Google for the token. Disconnect clears the list.
- Registry: F188 Google Drive and Sheets window row (partial: not verified against real Google without a client id).
- IFC / BIM 3D step 4, rest (F187): the title shows the BIM project name and file; Project Information (General, Project Information, Statistics, Cost note), Rename Project (stored with the schedule project), Find Elements (class, name, GlobalId, family or a property, with contains / equals / starts / exists, run in the engine worker, results selected in every view), Building Explorer right-click and Shift+F10 menu (Select, Add to Selection, Isolate, Hide, Show, Zoom To, Lock / Unlock), Lock (locked elements ignore 3D picks), and General / Viewport / Units settings (hover tooltip, zoom on select, background, selection colour, edges, metric or imperial with decimals; quantities converted from the file units). New suite test:bim-panes.
- Google Drive and Sheets (F188, GDS): open a schedule from Drive (Picker, the usual import preview), save XER / P6 XML / MSP to Drive (new file or new revision, through the existing exporters via `captureFiles`), send the activity table to a new Google Sheet and read changes back with a ticked review that applies through `api.commit`. Browser-only Google tokens, `drive.file` + spreadsheets scopes, client id and Picker key from `VITE_GOOGLE_CLIENT_ID` / `VITE_GOOGLE_API_KEY`; without them the window says so. Home > Connections > Google. Test `test:gds` (fast gate, CI). Community empty catches moved to `bestEffort` (`test:safe` back to 182).
- Tests: `test-dash-format-ui` no longer flakes. Root cause: other sessions' edits made Vite full-reload the page mid-test on the shared :33033 dev server; the suite now blocks the HMR socket (as `test-gantt-views-ui` does), names the selector on a click timeout and logs page loads on failure. 3 runs green.
- Community: Style picker on the channel page (Classic, B1 affectUI, B2 Ledger, B3 Editorial, B4 Console, B5 Tactile, B6 Poster; five skins; light / dark) reusing the dashboard style table (`dashboard/styles.js` tokensOf), CSS only, one localStorage key, fonts on demand. Emoji reactions (six faces, picker) on posts and replies: `community/reactions.js`, server accepts the emoji kinds, migration 037 widens the reaction CHECK (SQLite rebuild, PostgreSQL in place). Tests: `test:server-community` 182, `test:community-model` 178, `test:community-ui` (look picker, emoji round trip).
- Docs: Google Drive and Google Sheets integration (GDS) PRD, roadmap and handoff; waiting on owner decisions D1-D3 (OAuth client, token model, where Sheets sync lives).
- Community (F174 / F175), livelier look (B1 base, B6 poster band, B2 dense pills): each channel opens on a banner in its rail colour with post, open and done counts; post rows carry a channel-colour stripe and chip, reply, I see this too and view pills; status tabs and chips are coloured; on a post, I see this too and Helpful are reaction pills. Channel filter strings moved to `ws.com.*` (`test:jsx-literals`).
- Community (F174): an empty or unreachable community server no longer leaves every channel blank; the channel page falls back to the built-in sample posts. The channel filter box has its own label (EN / ID). Fix: a window already sitting in the Home work pane, opened again from another tab (Ask the community from the DCMA result), now floats instead of staying hidden. `test:community-ui` opens the demo before the calc log step (a fresh browser opens no schedule).
- Icons: one colour standard. Every stroke glyph drawn by `G` (ribbon, Quick bar, menus) that has a coloured twin now draws it: P6 toolbar twins where one exists, 31 new `g-*` coloured icons in `p6Icons.js` for the rest (peaks, trend, cost, play, flag, lock, bell ...). Window chrome (chevrons, close, panes, menu) stays a line. Community (F174): channel, title and post icons use the left rail's multi-colour pictures (`TI`, new `bug` and `cube`), no tinted squares.
- IFC / BIM 3D step 4: the BIM workspace (F187) left dock Building Explorer lists the opened model in four tabs (Elements: category > family (count) > element; Spatial Structure from the project down; Systems; Workset Structure, which explains that IFC carries none). Each node has a three-state dot (visible, partly visible, hidden) that shows or hides its elements in the 3D view; the toolbar shows, hides or isolates the selection, expands or collapses all and filters by name. Clicking a node selects its elements in the 3D view, and a click in the 3D view opens the tree to that element. The right dock Properties tab shows the attributes, property sets and quantity sets of the selected element. The tree draws only the visible rows, so large models stay fast. Keys on the tree: arrows, Right / Left open and close, Space toggles the dot, Enter selects. Lock and the other property tabs stay disabled with their stage. Tests: `test:bim-explorer` (fast gate), `test:f187-ui` (browser).
- IFC / BIM 3D: the IFC engine now runs in its own background worker (owner choice). Opening a model no longer holds up the page, and in production the app page keeps its strict security policy while only the engine worker may compile WebAssembly (`IFC_WORKER_CSP` in deploy/serve.mjs). `deploy.sh` copies the prebuilt engine into the build (`cadcraft_output`, folder `CADCRAFT_DIR`, default `<root>/cadcraft`), so the 3D view works on a live instance once that folder is in place.
- IFC / BIM 3D step 3a: the BIM workspace (F187) opens an IFC file (File > New from IFC, or Open IFC file in the empty view) and draws its real geometry in 3D with three.js on the pinned CadCraft engine. Drag orbits, right drag pans, the wheel zooms at the cursor, a click selects an element (highlighted). Built on the 3D toolbar: Navigation, Selection, Pan, Zoom and Rotate modes, Fit to Bounds, Predefined Views (top, bottom, front, back, left, right, isometric), Render Mode (shaded, wireframe, shaded with edges) and Opacity (10 to 100 %); keys: arrows pan, Home isometric, F fit. An unsupported schema, a broken or too large file and a browser without WebGL each say why by file name. The engine licence (Apache-2.0) and NOTICE are linked under the view. Tests: `test:bim-scene` (fast gate), `test:f187-ui` (browser, WebGL).
- IFC / BIM 3D step 3: new window BIM workspace (F187, BIM edition flag), laid out like the reference model-based scheduling product: File menu with the Exchange page, the ten ribbon tabs Manage, Selection, Clash Detection, Cost, Schedule, View, Settings, Online, Add-ins and Selection Sets with all 96 commands in the reference order and names (our own coloured icons), left / right / bottom docks with their tabs, five view tabs and the 3D toolbar. Commands not built yet stay visible and focusable, disabled with their stage and matrix row in the tooltip. Working now: View > Workspace (Windows shows or hides each dock; Export, Import and Reset Layout; the layout is kept in this browser). The ribbon list `app/src/workspace/logic/bimRibbon.js` is shared with the canvas (BM12). Tests: `test:bim-ribbon` (fast gate), `test:f187-ui` (browser).
- IFC / BIM 3D step 2: engine adapter `app/src/bim/engine.js` on the pinned CadCraft engine: opens IFC2X3, IFC4 and IFC4X3 with the spatial tree, property and quantity sets and real meshes; unsupported schemas keep the F12 message. No screen yet. New suite `test:bim-engine`.
- IFC / BIM 3D step 1: the CadCraft IFC engine (cc-ifc, Apache-2.0) is pinned in `app/scripts/cadcraft.pin.json` (BimCraft tag bimcraft-v0.8.1). `npm run build:cadcraft` puts the engine folder, manifold-3d and the LICENSE / NOTICE into the gitignored `app/public/cadcraft/`; nothing upstream is committed. New suite `test:cadcraft-pin`.
- Dashboard (DFS step 1 polish): uiux style details on the board (Ledger toolbar and F/E keys, Editorial margin index, Console command line and status path, Tactile period thumb, Poster hero KPI, group B y-axis column kept in SVG/PNG export, A1 draw-in), on-demand self-hosted style font, themed template gallery, unknown-style notice; KPI numbers never clip in any look (Classic DCMA 14 strip now 2 x 2); fixed series colours under 3:1 draw with the nearest readable palette colour. (PRD: DFS)
- Dashboard (DFS): project queries for C11 C12 C18 C30 C31 C33 C34 C42; Skedy and the doors gain form aliases, paint_format and set_page_style; a null in format_widget removes that key; Format tab palette toggle and 3-colour scale middle value. New suite test:dash-data. (PRD: DFS)
- Model tab (built): a new header tab beside Assure for ALICE and Intelligent Scheduling (tooltip "Model-based scheduling: ALICE and Intelligent Scheduling"). Seven numbered steps (Scope, Zones, Methods, Generate, Optimize, Compare, 4D / Dashboard); the open step's views sit beside the strip and again as sub-tabs under the ribbon, with Tools and six toolbars (Import, IFC, Methods, Generate, Optimize, Export), all with the coloured toolbar icons. A view opens its window: Recipes on its tab, PlanLab parity scrolled to its row, BoQ to zones, the IFC 4D window; views not built yet stay greyed with "Coming in S<n>". Assure now draws from the same workflow template and looks the same. The Schedule-tab Intelligent group was dropped before shipping.
- Add-ins tab revamp (CPA canvas v4, boards CP01 and CP13): the tab is now a focused page. The ribbon, Navigator, Properties and bottom pane step aside there; their commands stay on the other tabs and the palette. The Store reads as a list on the left (Store, My add-ins, Source, Categories, Build, installed meter) and a table on the right (Add-in, Category, Status, Action), with Installed only and `/` to search. An installed add-in with a window opens inside the tab from My add-ins (Pop out keeps the floating window of before); one that lives elsewhere says where and Go there takes you (the Critical path watcher goes to Home). (PRD: CPA)
- Add-ins Store: every installed add-in now has a "Shows on" line that says where it appears, so an add-in without a window can still be found (for example Critical path watcher: Home, a band at the top; Fragnet and EOT kit: Ribbon, Add-ins group). The line is read from the add-in's manifest. (PRD: CPA)
- Dashboard: Format pane for tiles (six sections, live preview, own undo), cross-filter by click with chip and Esc (Shift+click drills), tile filters, Switch chart, format painter, and Skedy / door format_widget through the proposal card (DFS-001..010). New suites test:dash-interact, test:dash-chart, test:dash-format-ui. (PRD: DFS)
- Dashboard: own drawings for every chart form and five dense forms (heatmap, small multiples, sparkline table, bullet, KPI with trend; catalogue C44-C48), shared fixture check with the uiux items (DFS-030, DFS-031, DFS-032, DFS-041). New suites test:dash-forms, test:dash-fixture, test:dash-forms-ui. (PRD: DFS)
- Model tab canvas (design only, nothing built): one workflow tab for ALICE and Intelligent Scheduling, built like Assure. Seven numbered steps (Scope, Zones, Methods, Generate, Optimize, Compare and Regenerate, 4D / Dashboard), the active step's views beside the strip, Tools, and import / export toolbars. Every Intelligent Scheduling and ALICE screen has one entry; screens not built yet show greyed out with their stage. Boards IS21 to IS28 on the same canvas link (tooltip "Model-based scheduling: ALICE and Intelligent Scheduling"); it replaces the Schedule-tab Intelligent group, which was not shipped.
- Dashboard: page styles (DFS step 1): one token table with Classic plus the 12 uiux styles, skins and light / dark; Style picker and per-tile override; the chart renderer and board.css read only tokens; PNG / SVG / PDF exports follow the style and mode; dense Ledger meets DFS-023. New suites test:dash-styles and test:dash-styles-ui. (PRD: DFS)
- Intelligent Scheduling, full scope recorded (design only, nothing built): a coverage matrix lists every PRD requirement, behaviour rule, workflow, acceptance test and open question, every feature of the reference webinar and every recorded reference command, each with its screen, status (37 built, 78 partial, 55 missing) and stage (docs/requirements/intelligent-scheduling.coverage.md). The canvas now draws every screen in 20 boards (schedule editor, methodology and zone editors, scope sets, settings, wizard and preview, regeneration diff, task activities, line of balance, look-ahead, range levelling, custom fields, library, scope update, cost versions, period map, export codes, Skedy tools), Before / After on the real app. Same canvas link.

- BoQ to zones window (Intelligent Scheduling step 2, Plan): open a .csv or .xlsx bill of quantities, check the columns found by header name, see scope items, cost and rows left out by number, turn location columns into zone sets, chain them with Create relations, and save it all as the generator input (one undo step). The column mapping is found again for a BoQ with the same headers.
- ALICE canvas version 4 (design only): A01-A07 now copy the layout of the ALICE screens in Solvarium colours and type: drawers over the model with the round close tab, the recipes and resources headers, icon tabs with the active ring, pill fields and buttons, the task card floating over the recipe graph, graph nodes and two-cell link labels, and the three-step Import Recipes dialog. Same canvas link.
- ALICE canvas version 3 (design only): A08-A11 redrawn as the ALICE pages they match (Create Your Plan with tree, model, tool row and element card; Adjacent Groups on the model; Explore Scenarios with the cost-against-days chart, scenario cards and the What If card; Solutions and Compare Solutions), and every board now ends with a strip of reference snapshots of the original ALICE screen. Same canvas link.
- ALICE canvas version 2 (design only): one board per ALICE screen, same panels, labels, order and states (Recipe List, Import Recipes, recipe graph, task card tabs, DURATION with Operation Continuity, Recipe Matrix in GridCraft, Project Resources, plan view, Adjacent Groups, What If, Optimization), drawn in the A2 Ledger style. Same canvas link.
- ALICE placement canvas (design only, nothing built yet): every ALICE feature mapped to the traditional screen it keeps and the ALICE version beside it; Recipe Matrix with a GridCraft edit-and-import-back path, and Task Continuity (grid column, Gantt mark, Validation row, three fixes) lead. Canvas https://claude.ai/artifact/JAaMKWfTBe1xbVh4yFhTon, build list in docs/handoff/alice-parity.md.
- Community add-ins, step 5 pages (CPA CP01, CP06, CP08): the Add-ins tab now opens the Store as its own page, with a Source filter and a badge on every row (By Solvarium, By Community, By your company), the three later community add-ins listed as Coming with Follow instead of Install, a Build group (Dev Tools, Build with AI, Company rules) and an installed meter. Community is its own top tab after Add-ins (channels, status tabs with Ready to test, New post). Settings has an Agent access entry that opens the MCP connections window with the WebMCP switch (off by default) and read-only connections. Go keys G E (Add-ins) and G K (Community).
- Intelligent Scheduling, step 2 logic (window next): a bill of quantities in .csv or .xlsx becomes scope items with unit costs, its building / level / zone columns become zone sets, and "Create relations" chains a zone set finish-to-start (unknown, repeated or looping zones are refused). Generated activities carry the BoQ quantity, so ALICE production rates set their durations.
- Dashboard: Share to the Community Showcase now publishes (DSH-042). The community server accepts a Dashboard template attachment (kind dashboard, the template file only; anything else is refused with 400) next to Gantt layouts and .solx packages; readers install it from the post into their gallery. The owner released `server/community.mjs` from the stale hard-sec claim for this.
- Dashboard: a personal copy of the board for every role, per user and project, with Reset to shared (DSH-006, decision D4); a page proposed by Skedy shows as a "Proposed page · not applied" tab (D11); "Edit widget…" opens the widget editor from any tile in Edit mode, with Show on Gantt as a pane (D04); the page PNG draws tile borders and fills (D13); the Gantt pane SVG export includes the banana band (D05).
- Intelligent Scheduling, step 1 (no screen yet): a schedule generator builds activities and links from scope, a methodology and ordered zones (copy to children, constructive level offsets, relinking around missing work, % of duration lags, hours rounded up to whole working days), with a stable key on every row. Suite test:gen.
- ALICE parity: durations from production rates on any schedule (Recipes, F185); subcontractor shared capacity parked (engine change).
- ALICE parity: any schedule can get a crew range per task for the strategy generator in one click (Recipes, F185).
- ALICE parity: kept sequences between elements in Recipes (F185), honoured by every search; ALICE parity closed out in docs/handoff/alice-parity.md (G17 .mpp parked for the owner).
- Risk: with a levelled plan the Monte Carlo samples it (resource-constrained on by default); a Spider demo file loads its _opt / _exp / _pes scenario files as three-point inputs; the run stamp says which plan was sampled and from which data date. On a Spider project of 500 activities or fewer every iteration is levelled by the Spider kernel (the 1km road demo now gives 0% for 08 Feb 2020, as Spider); larger ones fall back to AIRL and say so. The Risk menu window (Monte Carlo, F66) does the same in its RCS mode and its stamp names the sampled plan.
- ALICE parity: Recipes (F185) builds a baseline from an IFC model (a recipe per element class, sizes and levels from the model, each element after what it stands on); ALICE suites gated as `test:alice` (13 suites). Binary .mpp import is parked for the owner (see docs/handoff/alice-parity.md).
- Dashboard canvas gaps (D11, D04, D13, D01): Skedy's proposal draws as a ghost tile on the board (added, moved, removed tiles marked), the card shows the words behind each choice and Change… opens the new widget editor on the proposed tile; agent widgets go under the KPI strip; page PNG export is one image; the page toolbar fits one row with Recalculate, zoom and layouts under More; `ragOf` lives once in `board.js`.
- Gantt table is two panes beside the chart, as in Spider Project: the left pane holds ID, Activity and Code, the right pane the other columns. A divider in the middle and one beside the chart set each pane width (the columns keep their widths), each pane scrolls its columns with its own scrollbar, and double-click on a divider shows every column of that pane. Before, the only handle sat in the header and widened the Name column.
- Dashboard tools on every door (DSH-033): the solv CLI (`solv dashboard addwidget --dataset construction --args ...`), MCP and WebMCP (behind its switch) return the same proposal as the in-app agent for the same input (equal hash); nothing is applied outside the app. `pricedOrRated` moves to `analysis/timecost/costs.js` so the bridge prices like the app. New suite `scripts/test-dashboard-doors.mjs`.
- Gantt description panes draw by form (histogram and flow bars, stacked bars, banana band) on the Gantt timescale; Place in dashboard of a Mode whose panes share one query writes one stacked tile (a TOTAL centre is a dashed line); a Mode's ScaleUnit sets the day / week / month zoom; the pane strip above the Gantt holds Mode, + Pane, Panes N · no cap and Place in dashboard.
- ALICE parity: Recipes (F185) gets a Zones tab: build a placeholder model from levels and sections when no BIM exists (quantities per level split over the sections, each level on the one below) and compare 1 to 6 sections per level, then apply one (re-zoning as a parameter). Suite `scripts/test-alice-zones.mjs`.
- What's new: a Dashboard release with four entries (pages and templates, Gantt panes, Skedy builds dashboards, add-ins); the Skedy entry now says thirteen specialists. Feature registry: the Dashboard and Diagrams-on-Gantt help rows list the dashboard code and suites.
- ALICE parity: open an ALICE Recipe Matrix (CSV or Excel), ranked objectives, fewest crews, cost report, adjacency fronts, material stock and continuity (PlanLab parity rows); new Recipes window (F185) to edit recipes and operations, keep a recipe library, import ticked recipes, export the matrix, type adjacency groups, and a What if tab with labor, equipment, material and rate levers, generated solutions and a working days against cost scatter. Suites `scripts/test-alice-*.mjs`.
- Fixes from the 3 Nov review: a window whose code was replaced by a deploy reloads the page once instead of failing ("Failed to fetch dynamically imported module"); Settings closes on Escape and on a click outside it.
- Calculation: a completed Productivity activity no longer aborts CPM and Level for "no volume" (the 1km road demo with progress calculates again); Optimize is refused while the last calculation failed, never replaces the plan with a longer one, and its result says "AIRL day grid".
- Spider: Optimization (Solvarium) works on projects with completed or started activities; a skill asked with Number 2 books two different members, not one person twice; a crew that needs more of a resource than its Number is listed under "quantity above capacity".
- Demos: the P6 and Spider demo files are now in the deployed app (they were left out of the image, so every one said "not found").
- Projects: Save version says "Saving version…" at once, ignores a second click while the save runs, and ends with the saved version and its data date. A new version keeps the open schedule's data date when no other version has it, instead of jumping to the next week.
- KPIs: after an aborted calculation a note under the header says the KPIs show the last good run (with the reason), and the KPI values are dimmed until a calculation finishes. (code landed in 13bf32bae)
- Import: a plain CSV or tab-separated TXT task list imports through the spreadsheet readers (Task / Start / End, or the column mapper) instead of stopping at "no oper table".

- Gantt panes from the dashboard (DSH step 3): a pane can be any dashboard chart description, drawn on the Gantt timescale with the same values; pick a Mode (Gantt layout or imported Spider Mode) to load its panes; no 4-pane cap for description panes (the Gantt scrolls); Place in dashboard puts the panes on the first board page (one undo step). New suite `scripts/test-dashboard-panes.mjs`.
- Dashboard add-ins (DSH step 7): an add-in can ship dashboard templates without code (new `dashboards` asset kind; each file is checked like a template file, a bad one refuses the package); they show in Browse all templates with a By Community or By your company badge and leave with the uninstall. Add-in windows placed on `dashboard.tile` / `kpi.card` go on a page from + Widget and draw in the add-in's sandboxed frame, sized by the grid, reading only through their declared `sol.*` scopes; an uninstalled add-in leaves a placeholder that names it, a killed or switched-off one stops its tile and says why. Share sends a page to the Community Showcase as a stripped template (no names, no values) after the no-client-data tick and a preview; Install on the post adds it to the gallery (the community server still has to accept the `dashboard` attachment kind: server/community.mjs is claimed, change pending). New suites `scripts/test-dashboard-addins.mjs` and `scripts/test-dashboard-addins-ui.mjs` (dev server).
- Dashboard pages (DSH step 2): start a page from a template that fits the data, filter every tile by WBS, phase, responsible and period, drag or use the arrow keys to arrange tiles, click a bar to open its activities, export to PDF, PNG, SVG, XLSX or CSV, present full screen; viewers read only and can make a personal copy. The overview can be edited and reset. New suites `scripts/test-dashboard-board.mjs`, `scripts/test-dashboard-ui.mjs` (dev server).
- Dashboard templates and suggestions (logic, gallery comes with the board): 17 built-in templates, suggestions driven by the schedule data with a reason for each, template files that keep the layout and never project names or values. New suite `scripts/test-dashboard-templates.mjs`.
- Spider import keeps the Modes: each Mode becomes a Gantt layout plus pane descriptions on `ext.SPMODES`; style bits and owner types it cannot map are kept and reported. New suite `scripts/test-spider-modes.mjs`.
- Dashboard (DSH, plan `docs/roadmap/dashboard.md`, PRD `docs/requirements/dashboard.prd.md`): design canvas D00-D13 and the core every later step builds on: one widget description for a dashboard tile and a Gantt pane, the chart catalogue (26 forms, every Spider Mode chart and schedule control) and one query that computes each chart from the schedule (`app/src/dashboard/`). New suite `scripts/test-dashboard.mjs` (557 checks). No screen changed yet.
- Models: a Save that goes through now clears the refusal of an earlier Save on the same provider card.
- Models: with streaming on, a fallback model answers only while the page has seen no text; after part of a reply the error goes to the page, which moves on to the rules.
- Home: Skedy's steps under a reply are the ones it really ran, with real times (no template). "Create a schedule of / for ..." offers the Schedule Builder with the request filled in. The Home menu tabs carry colour icons and the menu panel folds away; the right Inspector panel stays on Home (icon strip until clicked); the Session rail starts closed. A model reply naming a feature gets its Open chip.
- Home: a question sent from the Home message box keeps you on Home; the centre column shows the chat (reply, proposals with Accept, Open chips) with the message box under it. Home goes back to the start page and keeps the chat, Open in Assist shows the same session, New chat starts a new one. The message box outline is now 3:1 against the page (WCAG 1.4.11) and turns accent on focus. New suite `test:home-thread-ui` (browser, local).
- Demos now has three folders for every account: Primavera P6 24.12 (13 XER), Primavera P6 25.12 (1 XER) and Spider Project (38 .sprj). The files ship with the app; `npm run test:demo-files` opens each one.
- Add-ins (design): the community plugins are now called Add-ins everywhere; Community is a source badge and a Store filter (By Solvarium, By Community, By your company). Canvas v4 draws the five add-ins in depth (Fragnet and EOT, Field progress, Productivity, Weather windows, Monthly report), each with a preview before anything changes and Excel in and out through GridCraft F182. Plan: `docs/roadmap/cpa.md`.
- AI Capabilities settings (Models page and Settings > AI Capabilities, structure after Orca, see NOTICE-ai-capabilities.md): Agents (Skedy with its model and apply mode, coding agents found on PATH, Claude Code on/off), AI Provider Accounts (OpenAI and Google Gemini added; Local hosts list), Orchestration (who answers each task, a fallback order before the built-in rules; the server names the provider that answered). The local model-setup server checks every base URL on save and before each call: this computer always, network hosts only from Local hosts, cloud metadata never, https for online hosts, no redirects (`app/netguard.mjs`). New UI walk `node scripts/test-aicap-ui.mjs` (dev server); `test:agent` gains the aicap cases.
- GridCraft now has a button: Plan ribbon, Project group, opens the F182 spreadsheet.
- Feature tracker: new features, under development, coming soon and what waits on the owner (docs/tracker/, skill solvarium-tracker).
- GridCraft now has a button: Plan ribbon, Project group, opens the F182 spreadsheet.
- Feature tracker: new features, under development, coming soon and what waits on the owner (docs/tracker/, skill solvarium-tracker).
- Two demo logins for tests (`demo1@solvarium.test`, `demo2@solvarium.test`): seeded by `SOLV_DEMO_USERS=1`, refused in production; tests sign in through `app/scripts/lib/demo-login.mjs`. New suite `npm run test:demo-logins`.
- GridCraft sign-in hand-off (design in `docs/plans/gridcraft-shared-signin.md`): `server/signin-ticket.mjs` issues a 60-second signed one-time ticket only to a signed-in member who may open the project (demo, own or granted) and redeems it once; off unless `SCHEDMATE_TICKET_SECRET` and `SCHEDMATE_TICKET_AUDIENCES` are set. The GridCraft window (F182) gets an "Open in Milestone" button that appears only when the server offers tickets and sends the accepted workbook straight to the Milestone window after it answers. Not wired into the server routes yet. New suite `npm run test:signin-ticket`.
- GridCraft: the palette finds the field report extract (F127) as well as the workbook viewer (F115) when you search "gridcraft". New suite `npm run test:gridcraft`.
- GridCraft spreadsheet (F182): a window that runs upstream GridCraft in a same-origin frame. The workbook viewer (F115, "Edit in GridCraft") and the field extract (F127, "Open in GridCraft") send a workbook to it. A save in the grid never edits anything: it becomes one pending change with a cell diff that you accept, reject (with a reason) or undo, and each step is logged. The accepted workbook stays in the window (download it); it is not written into the schedule. The bridge hears only its own frame on its own origin. If the GridCraft output is missing the window says so.
- GridCraft build: `node scripts/build-gridcraft.mjs` (from `app/`) puts the web output at the pin in Milestone `crafts/NOTICE.md` into the gitignored `app/public/gridcraft/` with a `gridcraft.build.json` stamp, copying a stamped CI artifact or a Milestone build at the pin, else building with trunk. `--check` tells whether the output matches the pin. The deploy (`deploy/deploy.sh`) copies a prebuilt folder (`$ROOT/gridcraft`) into the image; the server never compiles it.
- Server: the `/gridcraft/` page gets its own Content-Security-Policy (inline module script and `wasm-unsafe-eval`, framed by this origin only); every other page keeps the strict policy.
- Project folders has its own tab on Projects home and its own window (F181, Pop out): the newest files show under the folder tiles and open directly, a file type filter narrows the list, and All files lists everything with a Folder column.
- Tabs use the real B1 control; disabled buttons look disabled.
- Single-file build: no byte limit any more (owner decision, 1 Nov 2026), on one condition: the app stays as fast or gets much faster. `BUDGET_BYTES` and `CEILING_BYTES` no longer gate `test:singlefile-size`, which keeps its payload and inline script checks; speed is the gate (`test:nfr-gates`, `test:perf-budget`).
- Right dock: the tab strip no longer vanishes when you pick Properties or close a tab onto it with nothing selected, and the icon rail stays on Projects home. An empty Properties now hides only while nothing was picked on that screen and only Properties and Agent are open.
- Project folders now uses the same Files A1 pieces as the rest of Projects home: file type tabs, a breadcrumb, folder tiles that open in place, a sortable table, and search across every folder of the type. Newest files come first.
- Projects home now uses the uiux Files screen A1: list is the default view, the view switch reaches projects, templates, demos and launchers, and the template tiles are small.
- Left panel favourites: the far left starts as coloured icons under the Navigator tab, 26 templates with Customise, a star on feature lists and window title bars, and an All features icon that unfolds the groups in the rail. A click expands a feature in the left panel; Ctrl+click still floats it. Quick is back on the title row with five templates.
- Agent training: the eval sets have a frozen holdout, and `train-apply` refuses a version that loses a holdout case.
- Single-file budget raised from 3,900,000 to 4,000,000 bytes (still under the 4 MiB ceiling).
- Single-file budget raised from 3,800,000 to 3,900,000 bytes (still under the 4 MiB ceiling): the single file was rebuilt to drop client names and the commits since 17 Oct measured 3,800,228.
- Single-file budget raised from 3,700,000 to 3,800,000 bytes (still under the 4 MiB ceiling): the Gantt Select fields window (212 Spider fields) and the commits since 16 Oct measured 3,710,796.

- Single-file budget raised from 3,600,000 to 3,700,000 bytes (still under the 4 MiB ceiling): help waves A-D and the docs restructure measured 3,604,040.

- Window commands (APP-004, KEY-002, APP-010): Window > Cascade and Tile for the floating workspace windows, Close all, F11 is Spider's Main window (back to Projects; focus mode keeps Ctrl+Alt+F). The command palette also opens on Ctrl+Shift+P (Ctrl+K stays); the Project Window keeps F2 and moves from Ctrl+Shift+P to Ctrl+Alt+U. test:window-commands.
- Single-file budget 2,050,000 -> 3,000,000 bytes and ceiling 2 MiB -> 4 MiB (owner decision, 5 Oct 2026). The old ceiling had no technical reason behind it; a 3 to 4 MB local file opens fine. The budget stays as the alarm for accidental growth. Costs to watch: the open time (the loader inflates the script first) and the repository, which grows by the file at every release.
- Single-file budget raised from 2,000,000 to 2,050,000 bytes (owner decision, 5 Oct 2026; measured 1,993,340). The 2 MiB ceiling (2,097,152) stays: 47 KB are left between budget and ceiling, so the next step is moving shell screens to lazy windows, not another raise.
- Single-file budget raised from 1,950,000 to 2,000,000 bytes (still under the 2 MiB ceiling): the canvas alignment (menus, toolbar, 81 screens) uses the headroom. Owner to audit; heavy features move to the web build past the ceiling.

### Changed — single-file budget 1.85 -> 1.95 MB (3 Oct 2026)
- The workspace programme keeps adding shell code every session needs (undo history from cluster c08 +5.7 KB eager, 1,852,880 bytes; panels, quick access and tips to come). Every screen window and string stays a lazy chunk; the budget is raised by 100 KB and the 2 MiB ceiling is unchanged. A lean pass (ponytail review) runs before release; the lazy windows still cannot load in the single file, see HANDOFF.md.

### Changed — single-file budget 1.80 -> 1.85 MB (3 Oct 2026)
- The Spider engine grew by about 240 lines for calendars, activity types, switch / trigger activities and interruptions (workspace cluster c02), +5 KB in the single file (1,803,372 bytes). That is code the app needs on every Spider project, so the cause is kept and the budget is raised by 50 KB; the 2 MiB ceiling is unchanged.

### Added — Spider in the app, second pass (3 Oct 2026)
- Chat agent: on a Spider project the answers (when, critical path, duration, zero float, total float, drag, resource-constrained duration), the model grounding and the before / after of a
  proposal and of Accept come from the same Spider CPM, or Spider RSC plan, the Gantt shows: dates with the time, floats in the Gantt's unit with the other in brackets, duration in working
  days. A stale Spider view is answered from the day grid with a note. Every other project behaves exactly as before. New suite `npm run test:agent-spider` (CI).
- Versions saved before the Spider source carried the resource columns and the resource fingerprint now load clean: no "edits since import" flag at the first edit (`migrateSpiderSource`).
- RSC drag runs in the background (Web Workers, or short slices on the page when none can start) with a progress bar and Cancel, with the same numbers. Measured on 200 / 500 / 1000
  activities: 0.7 / 4.4 / 29 s blocking the page before; 0.7 / 2.5 / 10 s in workers (longest stretch on the page 14 ms) and 16 ms slices inline.
- The levelled plan's usage and the over-capacity count include crew members and the skill-pool member the rule picked. A load that varies over time is still not modelled (booked as
  Number x Load for the whole duration): the Level menu help says so, the import warns and a header chip counts the assignments.
- The ten draft locales have the `spider.*` strings (machine drafts, like the rest of their tables).
- New UI script `node scripts/test-spider-library-ui.mjs` (Project folders shelf with a temporary folder of synthetic Spider JSON).

### Changed — single-file build (3 Oct 2026)
- `airl-engine-singlefile.html` regenerated: 1,756,456 bytes (1,715 KB), 97.6 % of the 1,800,000-byte budget (1,612,494 on 1 Oct). The growth is the Spider engine in the app,
  the drag worker and the `spider.*` strings of the ten locales with 37 KB more font glyphs for them. A locale chunk is now inlined unless it has a real import statement (a translation
  containing the word "import" used to drop it from the page).

### Fixed
- A saved language that is not bundled (anything but English and Indonesian) loaded its table only when picked again in the menu; after a reload the page showed English. It loads at start now.

### Added — the Spider minute engine in the app (3 Oct 2026)
- A project imported from a Spider export now runs on the Spider minute engine. Calculation profile per project: SchedMate day grid, Spider minute CPM (default for a
  Spider source) or P6 options (default for an XER); switch it from the header chip, the Search settings popover or the version properties. It is saved with the version,
  carried by Save version and shown in the KPI area and on every export and report (CSV, Gantt export, health report, report pack, Spider JSON notes).
- Gantt: minute start / finish with the shift rules, and the float, free float, super reserve, flex start / finish, drag, criticality, type and effective-calendar columns in
  hours or days, a column chooser, a drag-calendar option (activity / project / 24 h) and sorting by a header click. The KPI strip, Dashboard (critical count, float histogram,
  working-time duration, finish), Data tab and DCMA read the same Spider CPM.
- Level menu: Spider RSC (Advance) with the priority field and direction, SchedMate's own Best of variants, RSC drag, the generated resource dependencies drawn as links, the delay reason
  and blocker per activity and the resource-constrained float. AIRL and Optimize are unchanged. The plan is saved with the version and levelled again on open.
- Validation: a Spider parity card compares the live calculation with the values Spider exported in the file (early / late dates, total and free float, critical, drag, project
  start / finish / duration, tolerance 0.5 h); a file calculated with resource levelling is compared with the levelled plan. Both read 100 % on the owner's exports.
- Edits keep the Spider values live: duration, lag, links, activity add / remove, capacity, demand, calendar, name and SNET / FNLT reach the Spider source from the Data tab, an agent
  proposal, AI logic and a restored scenario. Any other edit shows "Spider view is stale" with a one-click rebuild from the day grid or a switch to the day grid.
- New suites `npm run test:spider-app` (CI) and `node scripts/test-spider-ui.mjs`. English and Indonesian strings (`spider.*`).

### Added — Spider activity drag in hours, project duration and the golden gate (2 Oct 2026)
- `analysis/parity/spiderDrag.js` `computeSpiderDrag(net, { calendar, only, adjust, criticalOnly })`:
  Spider's removal drag on the minute CPM (set the duration to 0, re-run, drag = how much the
  project finish moves earlier), in working hours of the drag calendar (the activity's own
  calendar by default, project or 24 h as options) and days = hours / MeanWorkDay. Signed and not
  capped at the duration, volume lags scale with their reference activity, an `f_Adjusted` activity
  between SS and FF predecessors is stretched, hammocks and milestones drag 0. Against the owner's
  Spider exports: 1 km road 17 / 17 (was 10 / 17 with fixed lags), bridge 36 / 36, Duration
  Adjustment 5 / 5 (was 3 / 5), the 99-activity sample 99 / 99 (was 96 / 98 with the duration cap).
- `analysis/parity/spiderProject.js`: project duration (`obsCont.DurPlan`) = working time with at
  least one activity executing (reproduces all 18 owner exports, incl. the 99-activity sample's
  1816 h that elapsed working time (1910 h) did not), finish float, cost roll-up.
- New suite `npm run test:spider-golden` (CI step, `docs/TESTS.md`): hand-computed synthetic drag
  networks in CI; with `AIRL_SPIDER_DIR` a match table over every owner export that fails below
  100 % (ES EF LS LF TF FF critical finish float drag duration finish cost).
- `networkFromSpider` additionally keeps `volK` / `volRef` on volume-lag links and `ownCal`,
  `spider.adjusted`, `spider.minDurH` on tasks (additive, no date changes).
### Added — the complete Spider float set (2 Oct 2026)
- A Spider export now yields every float Spider writes, per activity, in hours AND days: total float (days in the effective mean day), finish float, free
  float (per link type FS / SS / FF / SF, SF on the successor's early finish; counted in the activity's own calendar, capped by its total float and FinDir),
  super reserve and its "own" twin, flex start / finish, signed negative families under a FinDir ceiling, criticality (float <= 0.01 h, type P), the calendar-day
  counts (`NumDays`, `f_ReservNumDays`, `f_ReservFinNumDays`), and the project / WBS duration (`DurPlan`, `NumDays`, `Reserve`: the working time during which
  something is in progress, which is why the 99-activity sample is 1816 h, not the 1910 h elapsed). New module `analysis/parity/spiderFloats.js`;
  `solveTimeCpm` (profile `spider`) returns it as `res.floats` / `res.project`. Against the owner's real exports every exported float field matches at 0.05 h:
  160 / 160 rows of the 6 CPM exports and 241 / 241 rows of 6 resource-constrained exports evaluated on their own levelled dates; 68 / 68 project and WBS durations.
  The notes' hypotheses on the hammock free float, `f_ReservNumDays`, the super / flex definition, the FinDir roll-back and `obsCont.DurPlan` are settled
  (HANDOFF.md, 'Spider float set'); what no export can settle is listed there with the data it needs.
- A Spider import keeps a reduced copy of the file on the project (`project.spiderSource`, 4-113 KB for the samples, size-guarded): versions and duplicates carry it,
  the scenario store drops it. `spiderAnalysis(project)` (`analysis/parity/api.js`) returns the full per-activity result, or null without a Spider source; `stale` says
  the day-grid project was edited after the import.
- New suite: `npm run test:spider-floats` (CI step added): hand-computed synthetic Spider JSON, the plumbing, and the optional gate on the real exports.

### Changed — Spider hammock free float (2 Oct 2026)
- The free float of a hammock is no longer a special rule: like every activity it is counted in its own (plain) calendar and capped by its total float (and by a FinDir).
  Same numbers on the 99-activity sample (91 h); a hammock whose plain distance exceeds its total float is now capped (21 h instead of 25 h in the synthetic test).
### Added — Spider resource-constrained scheduling on the minute CPM (2 Oct 2026)
- `analysis/parity/spiderRsc.js` levels a Spider project the way Spider's RSC Advance does: a serial
  priority list (priority field, then Prior higher-first, shorter duration, float), each activity at its
  earliest resource-feasible start (the start jumps to the finish of the activity that blocks it, rolls
  to the next shift, the finish stays at shift end), demand `Number x Load / 100`, crews, skill pools,
  resource calendars through the effective calendar, hammocks that never drive, and the generated
  finish-to-start resource dependencies with the blocking resource, the blocker and the delay in days.
  It reproduces every start and finish of the owner's 17 Spider RSC exports within 0.5 h (the 99-activity
  sample 98 of 98, was 54 of 98 on the day-grid AIRL levelling; the bridge 36 of 36, was 2 of 36) and
  Spider's generated dependencies and delay reasons exactly.
- RSC drag (removal and full re-levelling, not capped at the duration) and an explicit
  best-of-dispatch-variants option, SchedMate's deterministic stand-in for Optimization (Plus): it reaches
  Spider's Optimization Plus on the road (-4.7 %). What the exports do not settle is in HANDOFF.md.
- New suite: `npm run test:spider-rsc` (CI step; hand-computed synthetic levelling, optional gate on the
  owner's exports through `AIRL_SPIDER_DIR`, keys `spider-rsc-a..q`). `AIRL`, `engine.js` and every
  day-grid result are unchanged.

### Added — Spider Project CPM on the minute CPM (2 Oct 2026)
- A Spider Project export now schedules with Spider's own maths: `networkFromSpider` +
  `solveTimeCpm` (profile `spider`). The calendar of an activity is its own calendar AND the
  calendars of the resources assigned to it (8-12 + 13-17 with a resource calendar 8-16 is 7 h a
  working day), with the lunch shifts of the file, exceptions with repeat (Year / Month / Week /
  Day / Hour) and blank or part-day exception weeks. Lags are counted in the link calendar, a
  Hammock no longer drives (dates from its SS / FF predecessors and their late dates), StartDir is
  an early-start floor and FinDir a soft late-finish ceiling with negative float, milestones stay
  at the constraining instant, and total / free float (SF uses the successor's early finish) and
  the critical flag are in hours of the effective calendar. Against what Spider exported (0.5 h):
  the 99-activity sample goes from 33 / 1 / 5 / 2 of 98 to 99 / 99 / 99 / 99 of 99 on ES / EF /
  LS / LF, and every other CPM export scores 100 % on ES, EF, LS, LF, TF, free float and critical.
- `meta.spiderCal` on the Spider import keeps the weeks, intra-day shifts, exceptions with their
  repeat, resource calendars and assignments.
- New suite: `npm run test:spider-minute-cpm` (CI step added; optional gate on the owner's real
  Spider exports through `AIRL_SPIDER_DIR`).

### Changed — Spider import on the day grid (2 Oct 2026)
- StartDir / FinDir are imported as SNET / FNLT date constraints instead of a synthetic
  "Project start" milestone with FS lags (FinDir was not read before). Day-grid dates, makespans
  and the `test:spider` figures are unchanged.

### Fixed — float and the critical flag on non-continuous calendars (2 Oct 2026)
- Total float and the critical flag are measured in working days of the activity's own
  calendar, like Primavera P6 and Spider Project. On a Mon-Fri calendar the day-grid CPM counted
  the weekend between two activities as float: a chain of three 5-working-day activities came
  out TF 0 / 2 / 2 with one critical activity, and now comes out 0 / 0 / 0 with three. In the
  Riverside Depot tutorial project the critical path goes from 12 to 15 activities (A3, A12 and
  A23 join; their float was a weekend) and total float falls by the weekends it used to include
  (A5 6 -> 4 wd, A6 14 -> 10 wd). Dates, the project finish, drag, AIRL placement and every
  continuous-calendar result (PSPLIB j30 optimum 43, j12051_2 replay 227 d) are unchanged. The
  Monte Carlo criticality index, the risk register and the Gantt float layers follow the same
  float. Seeded ARCL runs on non-continuous-calendar datasets can differ because its slack
  feature reads total float. New suite: `npm run test:cpm-float-calendars`.

### Changed — single-file size (1 Oct 2026)
- The single-file build (`airl-engine-singlefile.html`) stores its script and the ten locale
  tables as gzip + base64 and inflates them with `DecompressionStream`: 3,357,054 bytes
  before, 1,612,494 bytes now (the committed copy was 755,766 bytes and stale; it is
  regenerated). Same code, same results. `npm run test:singlefile-size` holds a
  1,800,000-byte budget and CI runs it after the build; see `docs/RELEASE.md`.

### Added — PRD v1.3.3 gap closure (1 Oct 2026)
- Agent: **Identify risks** (Analysis presets, or ask "Identify risks" / "What could go
  wrong?") proposes register rows from the schedule structure (16 rules), cited like
  the other analysis answers (module, revision, data date) with a Rerun chip and an
  Open in Register link. Nothing enters the register until you accept a row, and the
  answer says it is deterministic when no model is connected. The module also takes
  lessons accepted on the same scope, earlier register decisions, and (with a
  connected model) extra rows and rewordings whose figures are shown as suggestions
  and checked (O <= ML <= P, probability 0-1); those inputs reach the chat through the
  wiring listed in HANDOFF.md.
- Export: P6 XML (`.xml`) and Microsoft Project XML next to `.xer` in Export to P6,
  with a fidelity report of what the target cannot hold.
- Import: blank Excel import templates (schedule, estimates, risks, EoT, benchmarks,
  contract); a parent project is proposed by activity-ID overlap; the imported XER is
  kept with its version so Parity survives a reload.
- Cleanse: Accept writes a new project version with its change log (ISO timestamps,
  who accepted); an unsaved file still downloads a JSON draft.
- Risk: Monte Carlo runs on all cores (default 10,000 iterations, 100 to 100,000),
  with a cost tornado, a delay-vs-cost view and an LD overlay on the time-cost curve;
  weather uses each operation's own start month.
- Time-Cost: the curve refuses to run without the indirect rate and end milestone, and
  stops at step 0 when the longest path differs from the file's P6 driving flags.
- Reports: one combined Quality & Risk report, a cover page and template per project
  or recipient, and server-rendered PDF with vector charts (browser print is the
  fallback); report exports are logged to the audit trail.
- Server: append-only audit trail (`/api/orgs/:org/audit`), a plan gate on record
  writes (HTTP 402 with an entitlement code), plan tier and refusal code on every
  plan decision, read-only projects beyond the plan limit.
- "Show in Gantt" filters the Gantt to the chosen activities with a back link; the EoT
  contract calendar is derived from the project calendar.

### Changed
- Monte Carlo seeding: a run is cut into blocks of 250 iterations, each with its own
  seeded stream. A run of up to 250 iterations draws exactly as before; beyond that,
  the same seed gives different draws (and slightly different P-values) than earlier
  versions. Results no longer depend on the number of workers.

### Added — plans, help and support (Phase 3, M13-M16)
- Release notes inside the app (⋯ menu > What's new) read from this file, and a
  one-time "What's new" notice after a version bump (`npm run test:help`).
- Plan entitlements in `app/src/billing/plans.js`: free (2 active projects) and
  Pro (unlimited); no feature is paid-only (`npm run test:billing`).

### Added — analysis suite (Acumen / TimeCostCurve port, F01-F46)
Spec: `docs/references/acumen-timecost.md`. Every screen renders the Riverside · 30
demo values from its artboard first and computes from the open project otherwise.
- Assurance: P6 parity gate on a minute-resolution CPM (Parity, F01/F02); XER
  write-back (F03); P6 XML and MS Project XML import (F04, `npm run test:xml`);
  logic guards and DCMA 14 (Quality, F05-F07); 44-metric library with DCMA/GAO/AACE
  presets (Metrics, F08/F09); health scorecard (F10); ribbon analyzer (F11);
  cleanse proposals with accept/reject (F19); local benchmark library (F33).
- Forensics: Compare and milestone history (F12/F13), update windows and
  half-step (F14/F15), TIA fragnets (F16), trend and forecasting (F17), EoT
  register with LD dates (F18); Reports > Monthly with control log and workbook (F43).
- Risk: seeded Monte Carlo in a Web Worker (F24), inputs and correlation (F25/F31),
  register with 5x5 heatmap (F26), results and criticality paths (F27/F28), LD,
  standby and weather exposure (F29/F30), cost risk and JCL (F45), scenarios (F32).
- Time-Cost: Project setup money, contract dates and cost template (F42), crash
  curve by minimum cut (F20/F21), AON/AOA network (F22), playback with S-curve
  (F23), acceleration plan and accelerated XER (F44).
- Reports and Projects: report pack, cited narrative and trace (F37/F38), analysis
  answers for the agent (F39), seeded demo inputs (F41), portfolio, submittal gate
  and progress returns (F34-F36), free-plan limits (F46).
- New suites: `test:parity`, `test:xml`, `test:analysis` (runs the seven
  `test-analysis-*.mjs` scripts).
- Time-Cost › Network: a **Simple** (board) drawing style that follows the NetworkAON and
  NetworkAOA boards (128 × 50 cards on a "wd" axis, bezier links with the type on
  non-FS arrows, numbered event circles with "ID · dur" arrows, dashed dummies and
  leads, a floating card for the selected activity, the board notes). It is the
  default; **Detail** keeps the earlier time-scaled drawing.
- Simple / Detail toggles: the Time-Cost Network, the Assurance Ribbon and the Projects
  Portfolio each open in the layout of their design board (**Simple**) and keep the
  earlier, fuller layout as **Detail**, remembered per screen. Ribbon Simple puts the
  failing activities beside the grid; Portfolio Simple shows five summary tiles and
  one row per project, with the submittal gate and progress collection in Detail.

### Fixed — integration pass
- Parity badge in the analysis strip shows rejected and logic-loop files instead
  of "not checked".
- Project setup follows the Setup artboard layout (banner on top, A over D left,
  B over C right).
- Metric edit card no longer overflows its column; Windows gains the concurrency
  Export button its artboard draws.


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
