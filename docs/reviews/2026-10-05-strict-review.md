# SchedMate strict review — 2026-10-05

96 improvement findings (minimum asked: 50). P0 5 · P1 39 · P2 39 · P3 13.
Handoff: claude-code 68 · both 26 · claude-design 2.

Sources (4 parallel read-only reviewers, skills: adversarial-ux-test + dogfood, thermo-nuclear-code-quality-review, PRD gap audit, QA/security/a11y):
- UX-xx: live adversarial walk (persona: senior P6 planner, 2 h to a levelled schedule + what-if). **Caveat:** :33033 was down, so it ran on the wt-qa worktree server (commit f2879c8, 9 behind main) which also died after 25 min. Not covered: 1280/1024 widths, Models tab, F01–F80 windows, XER import errors → re-run on main.
- FEAT-xx: PRD §4 / CAPABILITIES.md / PlanLab, ALICE, P6, Spider gaps.
- CODE-xx: whole-app structural review.
- QA-xx: security, correctness, performance (scratch build: main chunk 4.26 MB / 1.48 MB gzip), a11y, tests (test:engine/agent/shell all green).

Owner decisions respected: light chrome stays (Q-UI-1); Accept stays default (AGT-003).

## Suggested order
1. **Wrong numbers first (P0):** FEAT-01 + UX-03 (what-ifs scored on CPM, wrong productivity maths), FEAT-02 (SIMOPS not enforced), UX-02 (two Level buttons), UX-01 (Gantt space).
2. **Security quick wins (S):** QA-01, QA-02, QA-04, QA-03.
3. **Correctness:** QA-10 negative float, QA-11 XER export TZ shift, UX-04 off-by-one dates, FEAT-05 fractional units.
4. **Structure before more features:** CODE-03 single commitEdit, CODE-01/02 state model, CODE-06 one feature tree, QA-20/CODE-15 CI gates.

## How to hand off
- `/claude-design`: give it `strict-review-design.md` (items tagged design or both — UX, layout, i18n, a11y).
- `/claude-code`: give it `strict-review-code.md` (items tagged code or both), one severity band per session; each item has file:line evidence.


## P0

### FEAT-01 · P0 · effort S · → claude-code — Chat what-if comparison table scores scenarios on unlevelled CPM, so resource what-ifs show zero change
- **Area:** agent / generative scenarios · **PRD:** GEN-012, SCN-003, SCN-001
- **Evidence:** app/src/workspace/logic/chatWire.js:29 solverOf = S.cpm(p) (CPM only), used by chatScenarios (chatWire.js:37-38) and chatIntentScenario (chatWire.js:61-62); agent/scheduleApi.js:43 cpm = E.solveCPM; agent/generative.js:263-266 whatIfRows reads finish/peak from that solve; scripts/test-generative.mjs:75 itself states 'CPM unchanged, levelled finish never later' for add_resource; F80 scores the same scenarios on AIRL by default (scenarioOps.js:94 planEngine -> 'airl')
- **Coordinator check:** chatWire.js:30 `solverOf` uses `S.cpm(p)` (re-checked)
- **Problem:** 'Add a second HLV' or 'gandakan HLV' changes only resource capacity. CPM ignores capacity, so the chat table shows Finish unchanged and Change 0, and the Peak use column reads CPM usage that can exceed capacity. F80 then shows a different finish (AIRL) for the same scenario. This breaks the owner rule that what-ifs are compared under precedence, resource and space constraints. Tests only check the table's shape (test-generative.mjs:223).
- **Recommendation:** Make solverOf level through scheduleApi.level / levelAsync from 2,000 activities, using the same planEngine preference as F80. Show 'CPM finish' and 'Levelled finish' columns, or label the engine in the table header. Add a test asserting that add_resource on the offshore synthetic gives a negative Change in the chat table.
- **Related:** UX-03

### UX-03 · P0 · effort S · → claude-code — Agent turns 'productivity drops 20%' into duration +20% (should be +25%) and measures the impact on CPM, not on the levelled plan
- **Area:** Agent what-if
- **Evidence:** Prompt: 'What if Piling productivity drops 20%? Show the impact on the finish date.' Agent reply: 'Increasing the duration of all 2 piling activities by 20%', 'Estimated time impact: 93wd → 95wd (+2wd) · finish 23-Nov-24'. The KPI strip at that moment showed the AIRL levelled plan: DURATION 107wd, FINISH 11-Dec-24. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/09-agent-whatif.png
- **Problem:** Duration = work / productivity, so 80% productivity means duration ×1.25, not ×1.2. The impact is also quoted against the 93 wd CPM plan while the user is looking at the 107 wd levelled plan. Both errors would end up in a client meeting.
- **Recommendation:** Map 'productivity −X%' to duration × 1/(1−X) and say so in the step trace ('productivity −20% ⇒ duration ×1.25'). Compute the estimated impact against the plan currently on screen (levelled when LEVELED · AIRL is active), label it ('vs levelled plan 107 wd → …'), and show both CPM and levelled deltas when they differ.
- **Related:** FEAT-01

### FEAT-02 · P0 · effort M · → claude-code — Single generative what-ifs never enforce SIMOPS exclusion groups or time windows
- **Area:** agent / generative scenarios · **PRD:** GEN-010, GEN-012, OPT-006
- **Evidence:** agent/generative.js:21-24 imports engine, scenarioOps, optSoft sequenceLinks/addLinks only; the only 'exclusion' mention is the header comment (generative.js:2). parallelise (generative.js:192-209) and resequence/swap add soft links with no resolveExclusion. Exclusion is applied only in the strategy generator (chatWire.js:71 generateAsync with opt.exclusion) and Optimize (optRun.js:122)
- **Problem:** 'Run #A9 and #A12 in parallel' on two jobs at one platform makes a scenario where two vessels work the same wellhead at once, a SIMOPS breach. The scenario still shows a better finish and nothing flags it. Offshore T&I planners will trust a plan the space constraint forbids.
- **Recommendation:** After applyIntent, run optSoft.resolveExclusion with project.ext.OPT.exclusion, and the time-window check, on the scenario project. Add a caveat per resolved or remaining clash ('SIMOPS: A9 and A12 share PLTB; serialised'), plus a 'Space' column (clashes resolved / left) in whatIfTable. Add tests on the offshore synthetic.

### UX-01 · P0 · effort M · → both — Gantt rows start ~600px down; with a docked window the grid shows zero activity rows
- **Area:** Gantt / layout
- **Evidence:** 1440x900: [data-testid=gt-row-A1] top=604px; rows above it are 4 chrome rows (top bar, tab bar, ribbon, ACUMEN FUSE strip) + breadcrumb + 4 Gantt control rows (view tabs, filters/timescale, Object view/Structure/Layout/Level, Playback). After ribbon Level, the Calculation report F10 docked at the bottom and the grid body collapsed to just the header plus the '30 activities' footer, with no rows visible. Screens: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/03-gantt-1440.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/08-leveled-ribbon.png
- **Problem:** At a normal laptop resolution a P6 planner sees 5 activities, and after levelling sees none. The Gantt is the main work surface, and here it gets the least space on the screen.
- **Recommendation:** Give the Gantt a min-height of 60% of the viewport and do not let docked windows shrink it below about 12 rows (open them floating or as a tab instead). Merge the 4 Gantt control rows into one toolbar: view tabs | Filters | Sort | timescale segmented control | overflow menu. Move Playback into a collapsible strip, closed by default. Hide the ACUMEN FUSE strip by default.

### UX-02 · P0 · effort M · → both — Header 'Level now' runs a 90 s+ animated replay with nonsense KPIs; ribbon 'Level' finishes in 1.8 ms
- **Area:** Levelling
- **Evidence:** Clicking header 'Level now ▸' (title 'Level now: Suggested next step') showed a 'LEVELING…' chip for more than 90 s. During that time the KPI strip showed 'DURATION 0wd', 'FINISH DATE 15-Jul-24', 'VS CPM LOGIC BOUND −93wd', then 26wd, 36wd, 40wd. The browser tab was lost (CDP 'no close frame') while it was still levelling. The ribbon Schedule › Level (Ctrl+F9) returned at once: 'AIRL 1.1.0 · Level · 1.8 ms', 107 wd. Screens: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/06-after-level.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/07-leveled.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/08-leveled-ribbon.png
- **Problem:** The same command behaves differently depending on which button starts it. The header button, which users will click most, makes the planner watch a long replay with wrong KPI numbers and gives no Skip control. A planner could read '0wd / finish 15-Jul-24' as the result.
- **Recommendation:** Make 'Level now' compute first and show the final KPIs right away. Offer the replay as an optional 'Replay placement ▸' link in the toast. While a replay runs, freeze the KPI strip on the final values (or grey it out with 'replaying…') and show a visible 'Skip to result' button. Pause the replay when the tab is hidden.

## P1

### FEAT-11 · P1 · effort S · → claude-code — No Discord channel and no live Slack/Teams sender for alerts and reports
- **Area:** reporting / distribution · **PRD:** ALR-017, RPT-004, INT-001, INT-003
- **Evidence:** alerts/notify.js:6 CHANNELS = in_app, email, slack, teams (payload builders only, :11-12; sender injected, :31); grep 'discord' across app/src and server: no hits; PRD ALR-017 partial, RPT-004 partial ('no Slack, Teams or SharePoint sender exists'); INT-003 webhooks: 'one delivery attempt, no retry queue'
- **Problem:** The owner's channel is Discord, and nothing reaches it. Alerts, report approvals and scenario results stay inside the app. Webhooks exist (INT-003) but have no screen and no retry, so wiring a bot is a developer job.
- **Recommendation:** Add a 'discord' channel (an embed payload with title, delta chips as text, link to the read-only digest) to notify.js and distribution.js, sent from the server with an https webhook allow-list, plus a retry queue for webhooks. Add a small F74 or F76 settings form for webhook URLs per organisation.

### FEAT-13 · P1 · effort S · → claude-code — Constraint prompts take grid day numbers, not calendar dates
- **Area:** agent / dates · **PRD:** ADM-002, BLK-001
- **Evidence:** agent/agent.js:321-323 'The day is the grid day (day 0 = project start)'; PRD ADM-002 'Calendar dates in the prompt are not read (grid day only)'
- **Problem:** 'Set #PLTD hook-up to start no earlier than 15 Jan 2027' or 'mulai tidak lebih awal dari 15/01/2027' fails, or needs the planner to work out day 213. Offshore planners speak in dates (vessel arrival, RFD, weather window).
- **Recommendation:** Parse dd/mm/yyyy, d MMM yyyy and Indonesian month names (Januari..Desember) in parseConstraintIntent and delay intents. Convert with the project day0 and the calendar of the activity. When the date is not a working day, say so in the proposal. Add eval cases to evalset.broad.js (EN + ID).

### FEAT-23 · P1 · effort S · → claude-code — 'P6 opens the XER without errors' is still unverified, and the header Export drops the soft-link marker
- **Area:** export fidelity · **PRD:** IMP-003, IMP-001, OPT-009, NFR-013
- **Evidence:** PRD IMP-003 partial: 'cannot be checked in the repo (no P6 here); it needs a manual load in P6 by the owner'; IMP-001 'the result was not loaded into P6'; OPT-009 'The header Export menu writes the links without the marker'
- **Problem:** XER round trip is a release gate (NFR-013) but the loader check is structural only. Optimised soft logic exported from the header looks like hard logic in P6 and cannot be told apart or removed later.
- **Recommendation:** Run a recorded P6 import of 3 exports (construction demo, a levelled optimised scenario, one client XER with source) and store the P6 import logs under docs/qa. Make the header Export use optRun.markSoftXer when soft links exist (S).

### QA-01 · P1 · effort S · → claude-code — XER parser allows prototype pollution through a %T table named __proto__
- **Area:** security
- **Evidence:** app/src/io/xer.js:47 `const tables = {}` and :53 `cur = tables[name] || (tables[name] = {...})` with name taken from the file. Scratch probe (qa-proto.mjs) feeding '%T\t__proto__ / %F\tpolluted\tother' printed: `Object.prototype.fields = ["polluted","other"]` (parseXER then threw 'Cannot read properties of undefined (reading \'push\')'). Reached from state/io.js:96-97 (xerToProject on any .xer upload) and io/readSchedule.js.
- **Coordinator check:** xer.js:53 `tables[name] || (tables[name]=...)` on a plain `{}` (re-checked)
- **Problem:** An untrusted .xer file writes attacker-chosen values onto Object.prototype for the whole page session (every later {} has .fields). Field names (%F) are copied with row[cur.fields[k]] (xer.js:58) the same way.
- **Recommendation:** Use Object.create(null) (or a Map) for `tables` and each `row`, or reject names in ['__proto__','constructor','prototype']. Add a hostile-XER case to test:xer.

### QA-11 · P1 · effort S · → claude-code — XER export shifts every date by one day in time zones west of UTC
- **Area:** correctness
- **Evidence:** engine.js:1502 toStart uses local getters (getFullYear/getMonth/getDate) on the Date; callers pass a UTC-midnight instant: state/io.js:233 `start: new Date(this.startUTC())`, F80Window.jsx:92 the same. Scratch probe (qa-tz.mjs) of toXER with start=Date.UTC(2024,0,1): TZ=Asia/Jakarta -> '2024-01-01 08:00', TZ=America/New_York -> '2023-12-31 08:00'.
- **Problem:** Users in the Americas export XER files whose every start/finish is one day early (the importer xer.js works in UTC: xer.js:77-79, 200), so a round trip moves the schedule.
- **Recommendation:** Use getUTC* in toXER (toStart and dstr, engine.js:1501-1510) and Date.UTC arithmetic; add a TZ=America/New_York run to the export round-trip test.

### QA-20 · P1 · effort S · → claude-code — CI skips 33 non-browser test suites, including ones CLAUDE.md lists as gates
- **Area:** testing
- **Evidence:** Comparing app/package.json test:* scripts with .github/workflows/test.yml (non-UI, script not referenced): 33 missing, e.g. test:generative, test:agent-apply, test:autoresearch, test:montecarlo, test:risks, test:costrisk, test:scenarios, test:portfolio, test:history, test:network, test:tia, test:xlsx-templates, test:reports, test:guards, test:rtl. CLAUDE.md:75 names test:generative as a suite; `grep -c 'generative|agent-apply|montecarlo|risks' test.yml` = 0.
- **Problem:** Regressions in these areas merge green; the gate depends on agents remembering to run them locally.
- **Recommendation:** Add the missing suites to test.yml (or one `npm run test:all` that globs scripts/test-*.mjs minus *-ui), and a check that every test:* script is either in CI or on an explicit skip list.
- **Related:** CODE-15

### UX-04 · P1 · effort S · → claude-code — Comparison window finish dates are one day off from the KPI strip and Gantt
- **Area:** Comparison / scenarios
- **Evidence:** Analyse › Comparison (F36), table 'Optimised plan against the CPM baseline': CPM finish 'Wed 20-Nov-24, 129', Levelled 'Tue 10-Dec-24, 149, +20 d'. On the same screen the KPI strip and Gantt said CPM finish 21-Nov-24 (93wd) and levelled finish 11-Dec-24 (107wd). Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/10-comparison.png
- **Problem:** Two screens give different finish dates for the same plan, and the planner cannot tell which one goes in the report. The 'DAYS' column (calendar days?) also does not match the wd units used everywhere else.
- **Recommendation:** Pull every finish date from one formatter and one exclusive/inclusive finish convention, and add a unit test that the Comparison and KPI finishes are equal. Label the column 'Calendar days' or switch it to wd so it matches the KPI strip.

### UX-05 · P1 · effort S · → both — Comparison opens to 'No baseline is designated' while the Gantt legend shows a 'CPM baseline'
- **Area:** Comparison / scenarios
- **Evidence:** Comparison F36 banner: 'No baseline is designated. Pick one in Storage and versions (any version can be the baseline).' The Gantt legend at the same time shows '— CPM baseline' bars, and the toolbar has a 'Set baseline' button. Click count to a real baseline comparison: Analyse(1) › Comparison(2) › Open Storage and versions(3) › pick a version (4+). Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/10-comparison.png
- **Problem:** 'Baseline' means two different things on two screens. A P6 user expects Set baseline → Compare to take 2 clicks.
- **Recommendation:** If no baseline is designated, offer 'Use current CPM as baseline' or 'Use pre-levelling plan' as one-click buttons inside the Comparison banner. Rename the Gantt legend item to 'CPM (unlevelled) dates' so it is not confused with a P6 baseline.

### UX-06 · P1 · effort S · → both — Monte Carlo 'Run 10,000' is enabled with 0 uncertain activities and silently does nothing
- **Area:** Risk / Monte Carlo
- **Evidence:** Risk › Monte Carlo (F66) header reads '0 uncertain activities'. Optimistic, most likely and pessimistic Duration are all 93 wd, and the button 'Run 10,000' is enabled. Clicking it only added the line 'No activity has a usable range and no risk event is defined.' No Results tab content and no CTA. Duration shows the 93 wd CPM figure, not the levelled 107 wd. Screens: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/11-montecarlo.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/12-mc-results.png
- **Problem:** The planner who has to bring a P80 date to the meeting hits a dead end and is not told what to do next.
- **Recommendation:** Disable Run while there are 0 uncertain activities, with an inline empty state: 'Add ranges to get a P50/P80' plus buttons 'Apply template −10%/+25% to all' and 'Use 3 scenarios'. Show which plan is being sampled (CPM or levelled) next to the Scheduling chip.

### UX-08 · P1 · effort S · → claude-code — #tab=dashboard renders an empty screen with GANTT and AGENT panels collapsed to slivers
- **Area:** Dashboard
- **Evidence:** Navigating to http://…/#tab=dashboard showed a blank main area, 'GANTT' and 'AGENT' collapsed as vertical labels at the edges, and the Schedule ribbon still active. document.title stayed 'Gantt - Riverside Depot…'. No KPI tiles were rendered. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/20-dashboard.png
- **Problem:** The Dashboard deep link is broken or empty. A user who bookmarks it, or clicks S5 // Dashboard, gets a blank page and no explanation.
- **Recommendation:** Route #tab=dashboard to the Dashboard screen (KPI tiles, S-curve, resource histogram) and set the matching ribbon tab and document.title. If the route is unknown, fall back to the Gantt with a toast instead of an empty layout.

### UX-09 · P1 · effort S · → both — KPI strip labels overlap each other and crush Search at 1440 px
- **Area:** Header / KPI strip
- **Evidence:** After levelling, the header shows 'DURATIONTOTAL COSTOVERLOADED RES-DAYS…' run together. Measured: 'OVERLOADED RES-DAYS' scrollWidth 113 vs clientWidth 59, 'VS CPM LOGIC BOUND' 107/56, 'FINISH DATE' 77/40, and the Search button is clipped to 'arch'. The extra 'Ask agent to accelerate ▸' button that appears after levelling causes it. Screens: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/08-leveled-ribbon.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/10-comparison.png
- **Problem:** The headline numbers a planner reads first (duration, finish) are not legible at a common desktop width, and Search, the main way to find things, loses its label.
- **Recommendation:** Give KPI cells min-width: max-content with short labels (DUR, COST, OVERLOAD, Δ CPM, FINISH) and full text in title. Below 1600 px move 'Ask agent to accelerate' into the Optimize split-button menu. Collapse Search to an icon and keep its accessible name.

### UX-10 · P1 · effort S · → both — 'Get started' card covers the Gantt's ID and Activity columns and tells you to import while a demo is open
- **Area:** Onboarding
- **Evidence:** Fixed card at x=18,y=647,300×235 px on every screen ('Get started 0/4 … Import a schedule (XER, XML or Excel) — No schedule yet? Use the Riverside Depot demo') with the Riverside demo already open. It covers rows A3–A6 ID/Activity in C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/03-gantt-1440.png and stays after levelling.
- **Problem:** It hides the most important Gantt columns and repeats advice that does not apply to the current state.
- **Recommendation:** Collapse the card to a small 'Get started 2/4' pill after the first interaction. Place it in the status bar or rail, not over the grid. Mark the 'Import' step done (or hide it) when a demo is open.

### UX-15 · P1 · effort S · → both — Critical-path view is hard to find; the 'Criticality' button means Monte Carlo index instead
- **Area:** Gantt / critical path
- **Evidence:** The 'Criticality' toggle (title 'Colour the bars by criticality index from the last Monte Carlo run') opened a side panel 'No simulation yet. Run the Monte Carlo…'. Ctrl+K 'critical path' → only 'Schedule changes' and 'Levelling results'. A 'Critical path · built-in' layout exists only inside the LAYOUT dropdown (2 clicks, not found from search). Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/05-criticality.png
- **Problem:** A P6 user's first question is 'show me the critical path'. The obvious button opens an empty risk feature, and the actual layout cannot be found from search.
- **Recommendation:** Add a 'Critical path' toggle next to Filters (filter TF ≤ 0 / longest path, highlight links). Rename the existing button 'Risk criticality (MC)'. Register 'critical path', 'longest path' and 'jalur kritis' as palette aliases for the Critical path layout.

### CODE-02 · P1 · effort M · → claude-code — Schedule truth lives in non-React instance fields mutated from 6+ files and from feature windows
- **Area:** state / mutable instance fields
- **Evidence:** this.project assigned at 10 sites in 6 files; this.leveled 13 sites/7 files; this.baseline 7/5; this.order 7/5; this._undo 8/3 (grep `this.X = ` over App.jsx + state/*.js). 109 distinct `this.<field> =` assignments. Windows mutate it directly: workspace/windows/F76Window.jsx:142 `app.order = plan.order.slice()`, F86Window.jsx:53 `app.order = order.slice(); app.runLevel(false)`. c03ui.jsx monkeypatches `app.__c03Subs`. editRev/convRev counters exist only to force re-render after these mutations.
- **Problem:** The real state machine (project → cpm → leveled plan → order) is outside React, so consistency depends on every writer remembering to bump editRev/convRev and reset caches. Partial updates are possible (e.g. order changed without re-levelling or undo snapshot).
- **Recommendation:** Introduce one `ScheduleModel` value { project, baseline, leveled, levelEvents, order, orderRule } replaced atomically through a single `setModel(next, reason)` that bumps the revision, clears derived caches (_dragCache, _critCache, _opt) and snapshots undo. Freeze it in dev. Make api.setOrder() the only path for windows; delete direct app.order writes.

### CODE-03 · P1 · effort M · → claude-code — Five hand-copied 'apply an edit' sequences instead of one commit function
- **Area:** state / commit path
- **Evidence:** state/dataTab.js:131-149 (applyDraft), state/workspace.js:26-56 (wsCommit), state/logicRepair.js:28-40 (logicSave), state/agentChat.js:356-380 (agentDecide), state/scenarios.js:102. Each re-implements solveCPM → snapUndo → toast → spiderSyncEdit → makeOrder('LST') → null leveled/levelEvents/_opt/conv/log/_dragCache/_critCache → stopLoop → setState(display:'cpm', editRev+1, ...) → parityStale → re-level Spider plan → pushUpdate. `this.leveled = null; this.levelEvents = null` appears 10x, `this._dragCache = {}` 14x. dataTab.js:141-145 and workspace.js:46 are near byte-identical except dataTab uses object-form setState reading this.state (14 such sites) against the CLAUDE.md functional-setState rule.
- **Problem:** Any new invariant (e.g. audit log, Spider sync, live collaboration) must be added in 5 places; logicSave already skips makeOrder and the Spider re-level, agentDecide uses a different commit helper (S.commit). Drift is already present.
- **Recommendation:** Extract `commitEdit(project, { label, kind, by, keepOrder })` into one module (state/commit.js) that returns { ok, error, cpm } and is the only writer; make wsCommit, applyDraft, logicSave, agentDecide and scenario restore thin callers. Express the reset list as one `CLEARED_ON_EDIT` record. Lint rule / test that `this.project =` appears only in commit.js.

### CODE-04 · P1 · effort M · → claude-code — 11 per-cluster UI kits re-implement the same primitives; 6 polling 're-render' hooks
- **Area:** workspace windows / kits
- **Evidence:** Btn defined 7x (c02ui.jsx:47, c04kit.jsx:31, c05ui.jsx:41, c06kit.jsx:49, c07kit.jsx:30, c10kit.jsx:31, c11kit.jsx:29); Tabs 6x; Check 7x; Seg 8x; Sec 5x; download 9x (c06kit.jsx:124, c07kit.jsx:87, c08kit.jsx:86/92, c11kit.jsx:52, risk/common.jsx:406, forensics/xlsx.js:49, quality/xlsx.js:34, reports/bits.jsx:25); mono 35 definitions. useRev/useAppRev implemented 6x (c03ui.jsx:74, c04kit.jsx:7, c06kit.jsx:13, c07kit.jsx:22, c11kit.jsx:19, c08kit.jsx:39), each a setInterval (250-1000 ms) diffing a hand-picked signature of app.state. 16 window files poll with setInterval (F01:20, F09:21, F20:13, F24:19, F26:18, F49:32...). Kits chain-re-export each other: c08kit.jsx:7 `export * from './c04kit.jsx'`, c09kit.jsx:5, c10kit.jsx:9, c12kit.jsx:3 `export * from './c09kit.jsx'`.
- **Problem:** The kit boundary follows build waves, not function, so the same button has 7 class prefixes (.c4-btn, .c6-btn, .c7-btn, .c11-btn...) and 7 prop contracts (testid vs data-testid, kind vs small). Polling is a workaround for the missing subscription API, burns CPU with N windows open, and each signature misses different changes (c11kit omits st.display, c07kit includes it) so windows go stale inconsistently.
- **Recommendation:** Create workspace/ui/ (Button, Tabs, Segmented, Check, Section, Kpi, Chip, Field) and workspace/io/download.js once; codemod the 11 kits to re-export from it, then delete them. Replace all useRev/useAppRev/setInterval ticks with one `useAppSnapshot(selector)` built on useSyncExternalStore over an app emitter fired from the commit path (CODE-03) and setState. Net: ~1,200 kit lines and 22 intervals deleted.

### CODE-05 · P1 · effort M · → claude-code — makeApi is bypassed: `api.app` escape hatch used 301 times in 106 files
- **Area:** workspace api boundary
- **Evidence:** workspace/api.js:25 documents `api.app` as an escape hatch; grep: 301 `api.app` uses in 106 workspace files, 39 distinct members reached through it (api.app.state x27, downloadText x23, startUTC x17, gtSet x11, projApi x10, setState x6, forceUpdate x6, _custom x6). 92 `app.setState(` calls from 45 workspace files; 270 `app.state` reads.
- **Problem:** The contract that 'a window never touches App internals' (api.js:1-2) is fiction; any refactor of App state (CODE-01/02) breaks ~100 windows silently, and the stub-app tests (scripts/test-workspace.mjs) do not cover what windows really call.
- **Recommendation:** Promote the 39 reached members to named api functions (api.downloadText, api.dates.startUTC, api.gantt.set, api.projects ...), then remove `app` from the returned object; make the test stub a Proxy that throws on unknown members so new leaks fail CI. Ban `app.setState` outside src/state via a grep test.

### CODE-07 · P1 · effort M · → claude-code — File-import dispatch copy-pasted 3x, format sniffing 5x, control flow by error-message regex
- **Area:** io boundary
- **Evidence:** Same XLSX→gantt→taskSheet→templates cascade in state/io.js:55-135 (importFileCore), io/readSchedule.js:15-60 (readSchedule, whose header says it is the 'one reader dispatch for every schedule file') and workspace/logic/importWizard.js:304-330. readSchedule is called only by views/analysis/forensics/Compare.jsx:147 and views/analysis/projects/Portfolio.jsx:202 — the main import does not use it. Format sniffing re-implemented in io/importCheck.js:12, io/uploadGuard.js:15, workspace/logic/dnd.js:18, workspace/logic/importWizard.js:54, state/io.js:73/98. Six sites branch on message text: `/No daily date header/.test(err.message)` and `/No task table/.test(err.message)` (readSchedule.js:28,32; state/io.js:79,84; importWizard.js:319,324).
- **Problem:** A reader that rewords an error breaks all three importers; a new format must be added in 5 sniffers; the three paths already differ (readSchedule accepts ext 'p6xml', state/io passes projId and AI mapping, importWizard has a mapping path).
- **Recommendation:** Make io/readSchedule.js the only dispatcher: `detectFormat(bytes, name)` (one sniffer) + a reader table { XER, P6XML, MSPXML, SPJ, XLSX, SM }. Have readers return `null` for 'not my layout' or throw a typed `ImportError{code:'NO_DATE_HEADER'|'NO_TASK_TABLE'|...}`; branch on code. state/io.js keeps only UI concerns (sheet pick, AI-map fallback injected as a strategy, preview), importWizard calls readSchedule with a mapping option.

### FEAT-03 · P1 · effort M · → claude-code — Monsoon what-if is a flat duration percentage that ignores the metocean workability model the app already has
- **Area:** agent / weather · **PRD:** GEN-010, SCN-001 (weather variants)
- **Evidence:** agent/generative.js:234-244 weather_downtime multiplies durations by 1/(1-pct), with a caveat that calendar exceptions would be better; analysis/risk/weather.js:9 monthlyWorkability and :18 waitingTime, analysis/risk/exposure.js:110-119 hindcast Hs/Tp parser, views/analysis/risk/Weather.jsx:44 per-activity operational limits; docs/references/generative-scheduling.md 'Limits' (no calendar exceptions)
- **Problem:** For OWNERCO-style campaigns, weather is the main driver of vessel standby and LD. The chat answers with a uniform percentage, while the Weather screen holds monthly workability per activity and limit. A 'with monsoon' scenario variant (SCN-001 Impact summary) is therefore not grounded in the client's hindcast.
- **Recommendation:** When a hindcast and activity limits are stored, weather_downtime should use monthlyWorkability by start month (or waiting time) per activity. Fall back to the percentage only when there is no data, and say so. Also offer 'write as calendar exceptions' for a known window (dates, not percentage), using makeCalendar nonWorkDays.

### FEAT-05 · P1 · effort M · → claude-code — Fractional resource units rounded to whole numbers on XER import
- **Area:** import fidelity / resources · **PRD:** IMP-001, IMP-002
- **Evidence:** app/src/io/xer.js:358 a.req[k] = Math.max(1, Math.round(a.req[k])); io/README-xer.md:25 'req[rsrcId] = round(units) >= 1'
- **Problem:** P6 assignments of 0.5 vessel, 0.25 supervisor or 1.5 crew become 1 or 2. Peaks, levelling, cost per unit-day and the scenario Peak use column all inherit the error. Round trip passes only because IMP-002 uses integer PSPLIB demands.
- **Recommendation:** Keep the raw units next to the integer engine demand (e.g. a.reqRaw) and use them for cost, histograms and export. Warn on import with a count of rounded assignments. Longer term, let AIRL take fractional demand.

### FEAT-07 · P1 · effort M · → claude-code — Actual cost from P6 is not imported, so CPI and the cost-variance check stay 'n/c'
- **Area:** cost loading / EVM · **PRD:** RSK-004, HCK-001, PRG-002
- **Evidence:** analysis/timecost/costs.js:365-380 xerCostRows reads only remain_cost / target_cost of TASKRSRC and PROJCOST (no act_reg_cost / act_this_per_cost); grep finds no act_*_cost anywhere; analysis/quality/metrics.js:288-289 'cost_var needs earned value (BCWP/ACWP) the engine does not carry yet' -> n/c; workspace/logic/eva.js:9 ACWP only from the in-app performance archive
- **Problem:** Planners who status in P6 and bring the XER here get no CPI, CV or EAC unless they re-enter actuals in F34. The DCMA-style RC3 check cannot score, and EVM reports for the client have a hole.
- **Recommendation:** Import actual costs and quantities (TASKRSRC act_reg/act_ot cost and qty, PROJCOST act_cost) as ACWP at the data date. Feed eva.js and metrics RC3 from them, and mark the source 'import' in provenance (PRG-002 pattern).

### FEAT-08 · P1 · effort M · → both — Only one baseline per schedule: no secondary/tertiary or project vs contract baseline
- **Area:** baselines · **PRD:** WS-006, GNT-006, HCK-004
- **Evidence:** workspace/logic/versions.js:110-117 baseline is the single object project.ext.F23.baseline {code, version, storage, tag}; F05Window.jsx:71/84 sets or clears that one ref; io/xer.js:260-267 reads one baseline project (sum_base_proj_id)
- **Problem:** P6 users run Project baseline + User baselines 1-3 (contract, re-baseline after an approved variation, last month). Offshore EPCI reporting compares the current schedule against both the contract baseline (LD and RFD dates) and last period. Here every switch overwrites the one baseline, so the variance trend over re-baselines is lost.
- **Recommendation:** Make F23.baseline a small map {primary, secondary, tertiary} (or a named list), each a version/tag ref. Let F36, F84 ghost bars and the F85 progress checks pick one, and let the Gantt draw two ghost layers. Import the P6 user baselines when the XER carries them.

### FEAT-10 · P1 · effort M · → both — No phone-friendly read-only view: the app has two desktop-width media queries, and the published page is A3/A1 SVG pages
- **Area:** mobile / owner read-only · **PRD:** COL-005, UI-003
- **Evidence:** styles.css:278 and workspace/ws.css:164 are the only @media rules (both hide items above 1480-1560 px); workspace/logic/publish.js:22 PAGE_SIZES A3 1587 px / A1 3178 px, publish.js:52 CSS has no @media; COL-005 'publishable read-only views' done only as that page
- **Problem:** The owner follows the project from Discord on a phone. Opening a share link gives the full desktop shell or a wide SVG Gantt page that is not readable at 390 px. There is no glanceable 'finish vs contract, LD exposure, top 5 slipping, open alerts' card.
- **Recommendation:** Add a mobile digest mode to viewerHtml: KPI tiles (dashboardTiles already exists, publish.js:32) stacked, a milestone list with deltas and arrows, open alerts and the latest scenario table, plus a responsive CSS block. Expose it as #view=digest on the read-only link. Design pass for the 390 px layout.

### FEAT-12 · P1 · effort M · → claude-code — Progress update needs pasted cells: no .xlsx progress return in the agent and no scheduled pull from P6
- **Area:** progress update cycle · **PRD:** PRG-001, PRG-006, ADM-001
- **Evidence:** PRD PRG-001 'an .xlsx file is read by pasting its cells'; io/importTemplates.js:246 progress-return template exists only in the import wizard; PRD ADM-001 partial (analysis/progress/pulls.js CSV only, P6/OPC/SharePoint/API not built); ENG-004 partial (no trigger host)
- **Problem:** The weekly offshore cycle is a contractor Excel return or a P6 update. Planners must copy cells into chat or use a separate import template. Nothing compares 'new P6 update XER' against the open version and turns it into a status preview diff (PRG-006) automatically.
- **Recommendation:** Let the agent paperclip take .xlsx/.csv progress returns straight into parseProgress (reuse the template reader). Add 'Import as progress update' for an XER of the same project, mapping actual dates, remaining duration and % into statusUpdate in preview mode, so the update lands as one named transaction.

### FEAT-14 · P1 · effort M · → claude-code — The model tool schema has 7 edit operations; generative intents, constraints and structural edits are rule-only
- **Area:** agent / model tool · **PRD:** GEN-011, AGT-001
- **Evidence:** agent/models.js:142-157 TOOL_PARAMS op enum = EDIT_OPS (one propose_edits tool); docs/references/generative-scheduling.md 'Limits': 'propose_edits keeps its seven operations ... the model never produces these intents directly'; PRD GEN-011 'Open: the propose_edits tool schema itself keeps its seven operations'
- **Problem:** Any wording the rules miss (typos, longer Indonesian sentences, compound requests) falls to a model that cannot express add_resource, resequence or a constraint, so it answers in text or with the wrong operation. The autoresearch broad set still has 24 generative cases pending (STATE.md:43).
- **Recommendation:** Add a second tool, propose_what_if, whose schema is the intents.js shapes, routed through generativeFromModel -> applyIntent (already validated). Add a set_constraint op. Score with the broad eval set in model mode.

### FEAT-15 · P1 · effort M · → both — Construction methods (ALICE 'recipes') have no input screen; change_method only works when ext.OPT.cfg.modes is hand-filled
- **Area:** agent / method library · **PRD:** OPT-005, GEN-010, GEN-013
- **Evidence:** PRD OPT-005 'Modes and scale amounts come from ext.OPT.cfg; no screen for those yet'; generative.js:211-215 change_method reads project.ext.OPT.cfg.modes and otherwise asks; CAPABILITIES.md:94,104,160 Modes.xlsx parser 'later'
- **Problem:** ALICE's main value is choosing between methods (e.g. pipelay by PLB vs DSV, lift by HLV vs jack-up crane), each with duration, crew and cost. With no way to enter or import modes, 'use the fast-track method' and the strategy generator's mode dimension are empty on real projects.
- **Recommendation:** Add a Methods tab in F80 Optimiser levers: per activity or WBS, a list of {name, duration factor or days, resource demand, cost}, plus a Modes.xlsx import (one row per activity x mode). Validate as optSoft.normalizeLevers does. Design: a compact table under the levers.

### FEAT-20 · P1 · effort M · → claude-code — Approver role and WBS-package grants are enforced in the browser only, not by the API
- **Area:** permissions · **PRD:** COL-002, AGT-003
- **Evidence:** PRD COL-002 partial: 'the server's membership roles stay owner / editor / viewer, so the approver role is enforced by the screens ... not by the API'; workspace/logic/access.js and logic/approve.js client-side; autoApply.js reuses F74 checkAccess client-side (STATE.md:46)
- **Problem:** A client-side check can be bypassed by any editor through the records API or a script, so 'only the approver can merge a scenario into the contract schedule' is not a real control. That matters for the T&I/client split and for auto-apply mode (AGT-003).
- **Recommendation:** Add the approver role to the server membership constraint (migration) and check approve / merge / record writes against WBS grants in server/records.mjs. Return 403 with the same sentence the screens use. Owner decision on the migration is already flagged.

### QA-02 · P1 · effort M · → claude-code — XLSX/ZIP import has no decompressed-size limit (zip bomb)
- **Area:** security
- **Evidence:** uploadGuard.js:7-8 caps only the COMPRESSED size (50 MB); xlsxGantt.js:146/257/478/914, xlsxTemplates.js:71, importTemplates.js:49/81, xlsxAiMap.js:16 call fflate unzipSync(whole package) with no filter. Scratch probe (qa-zip.mjs): a 204,904-byte xlsx holding a 200 MB entry gave ratio 1023, listWorkbookSheets inflated it in 1,048 ms with 401 MB ArrayBuffers after.
- **Problem:** A file under the 50 MB cap can expand to many GB on the main thread, freezing or crashing the tab (and any server path that reuses these readers).
- **Recommendation:** Pass unzipSync's `filter` option to inflate only the needed parts (workbook.xml, sheetN.xml, sharedStrings, styles) and reject entries whose originalSize exceeds a cap (e.g. 200 MB total / ratio >100). Add a bomb fixture to test:xlsx.

### QA-03 · P1 · effort M · → claude-code — Hosted AI provider base URL enables SSRF from the API server
- **Area:** security
- **Evidence:** server/index.mjs:86 any signed-in user can create an org (becomes owner); index.mjs:107-108 owners PUT /api/ai/setup and POST /api/ai/setup/test; ai.mjs:43-45 calls providerHealth on the stored config; app/src/agent/models.js:113-117 fetches trimUrl(p.baseUrl)+'/models' with no host check and returns 'HTTP <status> from <url>' or the parsed model ids. sso.mjs:38 comments that the issuer fetch has 'no private-address block'.
- **Problem:** Any self-registered user can make the server request internal addresses (cloud metadata 169.254.169.254, localhost services, the Postgres host) and read status codes / parts of JSON responses; /api/ai/chat (ai.mjs:68) sends further requests to the same URL.
- **Recommendation:** Server-side only: require https, resolve the host and refuse loopback / link-local / RFC1918 / ULA addresses (re-check after redirects, or set redirect:"manual"), optionally an allowlist of provider hosts. Apply the same guard to the SSO issuer/jwks fetch.

### QA-04 · P1 · effort M · → claude-code — No rate limiting on sign-in link, sign-in or any other auth route
- **Area:** security
- **Evidence:** grep -rn -i 'rate.?limit|throttle|too many' server deploy/caddy deploy/serve.mjs found only collab.mjs:176 (live streams) and the AI counter (ai.mjs:62). auth.mjs:30-36 requestLink inserts a row and sends mail on every call; index.mjs:78-79 expose /api/auth/link and /api/auth/signin with no limiter.
- **Problem:** Anyone can trigger unlimited sign-in mails to any address (mail bombing, provider reputation/cost) and grow magic_links without bound; sign-in, invite accept and SSO start are also unthrottled.
- **Recommendation:** Add per-IP and per-email token buckets (e.g. 5 links / 15 min per email, 30 / min per IP) in index.mjs before routing, or Caddy rate_limit; return 429 with Retry-After. Cover in test:server-auth.

### QA-10 · P1 · effort M · → claude-code — Negative total float is truncated at project day 0 when it propagates back through a predecessor
- **Area:** correctness
- **Evidence:** engine.js:111-115 advanceWork with a negative step returns `k < 0 ? 0 : cal.workList[k]`; latestFinishFromSuccs (engine.js:247) uses it for the backward pass. Scratch probe (qa-cpm.mjs, 7-day calendar): A(5d) -FS+5-> B(2d) with B FNLT day 3 gave TF { B: -9, A: -5 }, LF A = 0. A drives B through the link, so A should carry the same -9 (LF A = 3-2-5 = -4).
- **Coordinator check:** engine.js:115 `return k < 0 ? 0 : ...` (re-checked)
- **Problem:** Under a finish constraint the negative float of upstream activities is understated; the most-negative-float path (what P6 shows as critical/driving) is wrong and the parity score cannot catch it on fixtures without such constraints.
- **Recommendation:** Let advanceWork (backward, via wdAt-style extrapolation) return negative days below the grid, as lsFromLf (engine.js:200) and wdAt (engine.js:295-298) already do, at least when projectHasConstraints. Add this case to test:engine / test:cpm-float-calendars.

### QA-14 · P1 · effort M · → claude-code — DRAG table for the current dataset runs synchronously in render (about 9.6 s at 2,000 activities)
- **Area:** performance
- **Evidence:** App.jsx:466 renderVals() calls this.dragTable(dls.mode) when the Drag Lab sample is 'dataset'; state/schedule.js:339-342 calls E.computeDragTable on a cache miss (key changes with every editRev); engine.js:1028-1047 re-solves the network once per activity. Scratch probe (qa-drag.mjs, 2,000 activities, chain + SS links): solveCPM 28.2 ms, computeDragTable(cpm) 9,602 ms. state/dragLab.js:174 (Run all) does the same. offPage.js has no drag job.
- **Problem:** Violates NFR-003 (nothing blocks the page at 2,000 activities): opening Drag Lab on a real schedule, or any edit while it is open, freezes the tab for seconds (longer in airl mode).
- **Recommendation:** Move computeDragTable to an offPage job (offPageJobs.js) behind offPageThen with BIG=2000, compute it lazily on a button instead of in renderVals, and/or compute drag only for critical activities (non-critical drag is 0).
- **Related:** FEAT-27

### UX-07 · P1 · effort M · → both — 'Validation' screen shows engine self-tests (PSPLIB, memetic search), not a DCMA 14-point schedule check
- **Area:** Validation / DCMA
- **Evidence:** Analyse › Validation (#tab=valid) shows 'ENGINE SELF-TESTS 13/13 passing' (e.g. 'j301_1 CPM lower bound equals PSPLIB MPM time', 'Memetic search: best order replays…') and a METHOD essay. Ctrl+K 'DCMA' → only 'Acceptance suite runner & golden datasets'. '14 point' → 'No command matches'. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/14-validation-clear.png
- **Problem:** P6 and Acumen users expect Validation to mean the DCMA 14-point check (logic, leads, lags, hard constraints, high float, BEI…) on their schedule. Developer test output sits in the place where they expect schedule quality.
- **Recommendation:** Make the Validation screen open with a DCMA 14-point table for the open project: metric, threshold, value, pass/fail, and a 'show activities' drill-down. Move engine self-tests into Help › Diagnostics. Add 'DCMA', '14 point' and 'schedule quality' as palette aliases.
- **Related:** UX-20

### UX-14 · P1 · effort M · → claude-code — Gantt grid has no keyboard navigation or ARIA grid semantics
- **Area:** Gantt / keyboard
- **Evidence:** After clicking row A2 (status '1 selected'), ArrowDown changed nothing: the A2 background stayed rgb(243,236,220), A3 did not change, and document.activeElement stayed BODY. Rows are div[data-testid=gt-row-*] with tabIndex −1 and no role. Query for [role=grid],[role=treegrid],table returned [].
- **Problem:** P6 planners edit with arrow keys, F2 and Enter. Without a focusable grid the tool cannot be driven from the keyboard, and screen readers get nothing.
- **Recommendation:** Implement a roving-tabindex treegrid: role=treegrid, rows role=row with aria-level/aria-expanded, cells role=gridcell. Arrow keys move the selection, Left/Right collapse/expand WBS, F2 edits, Enter commits. Scroll the selected row into view.
- **Related:** QA-17

### UX-18 · P1 · effort M · → claude-code — Bahasa Indonesia mode leaves core Gantt, KPI and agent strings in English despite 'reviewed 13777/13778 keys'
- **Area:** i18n (ID/EN)
- **Evidence:** After choosing Bahasa Indonesia (F50 shows 'reviewed 13777 / 13778 keys'), these were still in English: KPI strip 'DURATION/TOTAL COST', 'Optimize ▸', 'Ask agent to accelerate ▸', 'Rules (built-in)', Gantt 'Activities/Resources/Timeline/Materials', legend 'activity/critical/milestone/deadline', columns 'ACTIVITY/CODE/DUR/START/CHANGE', 'links on', 'WBS on', Analyse 'Assurance/Forensics/Drag Lab/Validation/Comparison', status line 'AIRL leveled — resource-feasible', agent 'Hello! Talk to me…'. Also 'Assist' and 'Help' both became 'Bantuan'. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/18-gantt-id.png
- **Problem:** Indonesian planners get a mixed-language UI, and two tabs share one name. The key-coverage metric does not reflect what users see.
- **Recommendation:** Add a test that renders each primary screen in 'id' and fails on English words from a deny-list. Route the hard-coded strings above through t(). Translate 'Assist' as 'Asisten' to remove the collision with 'Bantuan' (Help).

### CODE-01 · P1 · effort L · → claude-code — App is a 391-method god object: 24 mixin groups bound onto one instance, one 490-line renderVals rebuilt on every setState
- **Area:** state / god component
- **Evidence:** App.jsx:83 mixin(this, ...24 groups); state/mixin.js:3 binds every key, silently overwriting on collision (no guard). 391 unique mixin members across state/*.js (measured). App.jsx:213-705 renderVals() is one function returning a flat `v` of ~444 keys; App.jsx:707 render() calls it unconditionally. 270 setState call sites in App.jsx + state/*.js (App 45, agentChat 27, io 21, ...); 16 forceUpdate calls; 2 React.memo and 0 PureComponent/shouldComponentUpdate in the whole app. renderVals does real work each render: E.computeCosts (App.jsx ~305), ganttGeom, histoGeom, analysisDates, spiderDisplay.
- **Problem:** Every keystroke-level setState (menus, toasts, anim cursor) recomputes CPM-derived geometry, KPIs, costs and ~444 closures, then re-renders every mounted view because each gets a fresh `v`. The mixin pattern is a class in disguise: 391 methods share one `this`, any group can read or write any other's fields, and the call graph is untraceable by import. Name collisions are last-wins with no error.
- **Recommendation:** Code-judo: split `v` by consumer, not by mixin. Turn renderVals into per-screen selectors (kpiVals(st, model), ganttVals(...), chromeVals(...)) memoised on their actual inputs (project, baseline, leveled, editRev, the slice of state they read), and have each tab call its own selector inside a memo'd component. Move schedule data (project/baseline/leveled/order) into one immutable `model` object held in a tiny external store (useSyncExternalStore) so views subscribe to slices. Add a collision assert in mixin() as an immediate step. Target: App.jsx < 250 lines, no function > 100 lines.

### CODE-06 · P1 · effort L · → claude-code — Two parallel feature trees (views/analysis vs workspace/windows) implement the same domains twice
- **Area:** views vs workspace duplication
- **Evidence:** Monte Carlo: views/analysis/risk/* (2,958 LOC) and workspace/windows/F66*.jsx + F43 + logic/mcSetup.js + logic/risk*.js (1,464 LOC) each build their own payload and run it: views/analysis/risk/common.jsx:307, workspace/logic/mcSetup.js:108, workspace/windows/F25Window.jsx:37 & :61, workspace/logic/cmdSession.js:322 (calls simulate directly). AOA network: analysis/timecost/network.js:36 aoa() and workspace/logic/diagrams.js:132 aoaLayout(), each with its own union-find. Version compare: views/analysis/forensics/Compare.jsx and workspace/windows/F36Window.jsx + logic/compare.js + logic/sideBySide.js. Cross-imports in both directions: 5 windows import views/, 9 views import workspace/.
- **Problem:** Every risk/compare/network fix must be made twice and the two screens can disagree on the same project (different iteration defaults, different AOA contraction rules). There is no layering direction, so neither tree can be deleted.
- **Recommendation:** Pick the workspace window as the canonical surface per domain; reduce the analysis-tab screen to a host that embeds the window (WsEmbed already exists, views/DataTab.jsx:7). Merge to one domain module per concept: analysis/risk/runMc(payloadFrom(project, cfg)), analysis/network/aoa.js, analysis/forensics/compare.js. Enforce direction views → workspace/ui → analysis with a dependency-cruiser style grep test.

### CODE-15 · P1 · effort L · → claude-code — 236 bespoke test scripts, 165 npm test scripts, 57 not run in CI (including suites CLAUDE.md calls must-stay-green)
- **Area:** test harness
- **Evidence:** app/scripts: 236 files (233 .mjs). package.json: 169 scripts, 165 `test*`, no aggregate `test`. .github/workflows/test.yml runs 109 of them; 57 test scripts are never run in CI, including test:generative (CLAUDE.md:75-80 'Must stay green'), test:montecarlo, test:crash, test:scenarios, test:guards, test:reports, test:portfolio, test:history. 0 files use node:test; ~110 scripts define their own ok/check/eq helper (e.g. scripts/test-ws-c04.mjs:46-47, test-agent.mjs:16, test-xer.mjs:15). test:analysis (scripts/test-analysis.mjs) globs test-analysis-*.mjs, so 13 analysis files run only through that wrapper.
- **Problem:** There is no single command that answers 'is the app green'; regressions in uncovered-by-CI suites land unnoticed; failures print bespoke formats, no filtering, no parallelism, no timing.
- **Recommendation:** Adopt node:test (built into Node 24 already used in CI) with a shared scripts/lib/assert.mjs shim so existing ok/eq calls map to t.assert; group suites by folder (tests/unit, tests/ui, tests/server, tests/fixtures-gated) and run `node --test tests/unit` as `npm test`. Collapse the 165 npm aliases to ~8 (test, test:ui, test:server, test:pg, test:fixtures, bench, build, lint). Generate the CI matrix from the folders so 'in CI' is structural, not a hand list.
- **Related:** QA-20

### FEAT-04 · P1 · effort L · → claude-code — Day-grid engine drops P6 hour-level scheduling: about 15 % of dates differ on 24 h offshore calendars
- **Area:** import fidelity / calendars · **PRD:** ENG-013, ENG-010, IMP-003
- **Evidence:** app/src/io/README-xer.md:41 'P6 hour-level scheduling (10/22/24 h shifts, lags in hours) is lost', :56 residual is +/-2-3 d on 24 h calendars and a sub-day grid is needed for the last ~15 %; PRD ENG-013 partial (36 in-progress mismatches + 165 in fixtures 17-19); STATE.md:23 'scoreActive:false'
- **Problem:** Offshore vessel spreads work 24 h or 12 h x 2 calendars. Successor dates drift by days against the client's P6, so a planner cannot hand back an XER whose dates match P6. This undermines trust in every downstream answer: LD, float and the scenario book.
- **Recommendation:** Promote the existing minute CPM (timeCpm.js, the Spider/P6 profile) to the default date source for imported P6 projects. Keep the day grid for AIRL levelling, and show a 'P6-exact dates' badge when they agree. Close the SS-to-started-successor rule (ENG-013) and turn on scoreActive in the parity loop as a gate.

## P2

### CODE-20 · P2 · effort S · → claude-code — componentDidUpdate is an untyped event bus with 10 side-effect branches and setState feedback loops
- **Area:** lifecycle
- **Evidence:** App.jsx:162-197: on every update it syncs live collaboration (:164), writes the URL (:165), clears ribbonGrp via setState (:166), re-runs DCMA (:167, :170), syncs the play clock (:171), pauses playback via setState (:174), writes updates to localStorage (:175), persists calc profile when this.leveled identity changes (:177), rebuilds the brain graph (:178-182), and saves the chat session then setState(sessRev+1) (:184-196).
- **Problem:** Effects keyed on 'something changed somewhere' run after every one of the 270 setState sites; ordering and double-render costs are invisible; detecting this.leveled changes by identity in didUpdate couples persistence to render timing.
- **Recommendation:** Move each effect to the place that causes it: session save into agentPush, updates persistence into pushUpdate, calc persist into commitEdit/level, URL write into the navigation actions, DCMA rescore into the quality-scheme setter. What remains in didUpdate should be < 5 lines.

### FEAT-18 · P2 · effort S · → claude-code — Agent cannot export the scenario comparison to Excel, though the pure book builder is ready
- **Area:** agent / scenarios export · **PRD:** SCN-001, AST-010
- **Evidence:** workspace/logic/scenarioOps.js:218 scenarioBook(entries, opts) used only by windows/F80Window.jsx:117; HANDOFF.md SCN-001 session: 'the agent "export the scenario comparison to Excel" command is not wired (scenarioBook is ready for it)'
- **Problem:** After 'Compare: second HLV vs monsoon 30%', the planner must leave chat, open F80, tick scenarios and export. Planners deliver Excel books (P1/P2 Case Impact Summary) to the client, so this is the last step of the what-if loop.
- **Recommendation:** Add a T3 chat intent 'export the comparison to Excel' / 'ekspor perbandingan ke Excel' that builds scenarioBook from the scenarios of the last turn and returns it as a key output (AST-010 Download). Reuse the F80 keyDates and rates.

### FEAT-22 · P2 · effort S · → claude-code — No .mpp and no PDF programme import, and the Projects tab import refuses .csv
- **Area:** import / formats · **PRD:** IMP-004, GEN-001
- **Evidence:** PRD IMP-004 partial (binary .mpp needs a new dependency), GEN-001 partial (no PDF reader); projects/ProjectsTab.jsx:445 accept list has no .csv (HANDOFF 'Not fixed: the Projects tab Import button does not accept .csv'); CAPABILITIES.md:150 PDF 'sample' / later
- **Problem:** Subcontractor programmes for offshore packages arrive as .mpp or as a PDF Gantt. Both need a detour (MS Project 'Save as XML', manual retyping). CSV works from the agent paperclip but not from the Projects tab, which is inconsistent.
- **Recommendation:** S now: add .csv to ProjectsTab.jsx:445 (the readers already handle it). Bring the dependency decision on an .mpp reader and a PDF text reader (pdf.js text layer) to the owner as one choice, with size impact on the single file (3.0 MB budget now has ~1 MB headroom, STATE.md:12).

### FEAT-24 · P2 · effort S · → claude-code — Assurance report has no tenant template and no shared notification
- **Area:** reporting · **PRD:** HCK-007, RPT-001, RPT-004
- **Evidence:** PRD HCK-007 partial: 'No tenant template for this report and no share with notification (needs the mail service)'; HCK-006 partial (no live provider run); F47 audience templates exist (RPT-001 done, analysis/reports/audience.js)
- **Problem:** Clients like OWNERCO ask for a schedule assurance report on their own template each update. F85 exports a generic Word/PDF, and F47 has per-audience templates that the health report does not use.
- **Recommendation:** Make the F85 export a section of the F47 audience template ('Health checks'), so the organisation's template and rules apply. Send 'report shared' through the distribution senders of FEAT-11.

### FEAT-25 · P2 · effort S · → both — No look-ahead (2-4 week) report or filter beyond the chat 'next month' query
- **Area:** lookahead / site · **PRD:** RPT-001, AST-001
- **Evidence:** grep 'lookahead|look-ahead' in app/src: only agent/presets.js:10 and agent/templates.js:609-611 (chat 'next month' list) and workspace/logic/tutorials.js:79 (a persona label 'Look-ahead'); no lookahead in analysis/ or views/
- **Problem:** Offshore site and marine teams run on a 3-week look-ahead (activities starting or running in the window, with resources and constraints), printed or sent to the vessel. P6 users build this as a layout plus filter. Here there is only a chat answer for one calendar month.
- **Recommendation:** Add a look-ahead filter (window from data date, N weeks) to F24 saved filters, plus a print and Excel template in F47. Add chat wording 'look-ahead 3 minggu' / '3-week lookahead for HLV'. The digest of FEAT-10 can reuse it.

### QA-07 · P2 · effort S · → both — Static build stores provider API keys in localStorage and calls Anthropic directly from the browser
- **Area:** security
- **Evidence:** app/src/agent/models.js:18 ('keys live in this browser\'s localStorage'), :103 sends 'x-api-key' plus 'anthropic-dangerous-direct-browser-access': 'true'; :450-454 migration writes local providers. The dev/preview path keeps keys server-side (modelsetup.mjs:1-6).
- **Problem:** Any XSS, malicious extension or shared-browser user can read the keys; there is no CSP (see previous finding) to limit exfiltration.
- **Recommendation:** Keep this mode explicit and warned in the Models tab; prefer the server proxy whenever /api exists; consider session-only storage (sessionStorage) or an opt-in "remember key" toggle.

### QA-08 · P2 · effort S · → claude-code — HTML injection sinks rely on hand-rolled escaping with no test
- **Area:** security
- **Evidence:** workspace/windows/F47Audience.jsx:93 dangerouslySetInnerHTML={s.visual.html} (built in analysis/reports/audience.js:125-137 from project names via lobSvg / printTable); F47Window.jsx:317 PM.pageHtml(...); views/MentionInput.jsx:32 innerHTML=''; publish.js:60 builds note HTML. Escaping is done by five separate `esc` copies (charts.js:5, cover.js:13, layout.js:40, manifest.js:36, pack.js:277; lob.js:206; printModel.js:53) and manifest.js/pack.js do not escape double quotes. The logo data URL is checked by printSetup.js:35.
- **Problem:** Project/activity names come from untrusted XER/XLSX files; one missed esc() in any of these builders is a stored XSS. The duplicated escapers diverge already.
- **Recommendation:** Share one escapeHtml (with quote escaping) and add a test that renders every visual with an activity named `<img src=x onerror=alert(1)>"` and asserts no live tag; optionally run DOMPurify on the html before dangerouslySetInnerHTML.

### QA-22 · P2 · effort S · → both — Model-setup API on the deployed container has no auth of its own
- **Area:** ops
- **Evidence:** deploy/serve.mjs:10,90-93 mounts app/modelsetup.mjs; modelsetup.mjs:92-97 only refuses Sec-Fetch-Site: cross-site (absent from curl/scripts); deploy/docker-compose.yml:44 'the app has no login of its own, only caddy (basic auth) can reach it'; Caddyfile.off:1-3 and deploy.sh:118 allow AUTH_MODE=off with ALLOW_PUBLIC_NOAUTH=yes.
- **Problem:** Security of stored provider keys (PUT/test/chat) rests entirely on Caddy basic auth; an override or a mis-set HTTP_BIND exposes key replacement and paid model calls to anyone.
- **Recommendation:** Require a shared admin token (env) on PUT /api/model-setup and /test in serve.mjs, or refuse non-loopback writes when AUTH_MODE=off, independent of Caddy.

### UX-11 · P2 · effort S · → both — Projects page says 'none open' and '0 demos' while Riverside demo is open
- **Area:** Landing / Projects
- **Evidence:** Projects header: '0 my · 0 demos · versions are data-date snapshots · none open'. At the same time the top bar shows 'Riverside · 30', the breadcrumb 'Riverside Depot — new build', and the title 'There are 30 activities in the project'. 'My projects' says 'No saved projects yet… or open a Demo', but no Demo card is shown in that section. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/01-landing-1440.png
- **Problem:** The first screen contradicts itself, so the user cannot tell whether they are working on something or what will be lost.
- **Recommendation:** Show an 'Open now' card at the top with the current project (name, activities, data date, Unsaved/Saved) and 'Save to My projects'. Count demos correctly and show the Demo card the empty state points to.

### UX-16 · P2 · effort S · → both — Floating '1 selected' action bar covers the agent's suggested prompts and the Gantt
- **Area:** Agent
- **Evidence:** After selecting one row, a dark bar '1 selected → Link × Unlink ☰ Assign ⌚ Duration ⇥ Delay ⏷ Filter to selection' appears at y≈525 spanning x 656–1247. It covers the agent 'TRY ASKING' chips ('Add 20% to the duration of all #Piling…') and the Gantt timeline. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/05-criticality.png
- **Problem:** It hides content in two panes at once, including the agent suggestions the onboarding asks the user to click.
- **Recommendation:** Anchor the selection bar inside the Gantt pane (bottom of the grid, above the footer) and constrain it to that pane's width. Never let it overlay the agent panel.

### UX-17 · P2 · effort S · → both — Proposal card actions are ambiguous ('Gantt', truncated 'SC…') and the impact has no context
- **Area:** Agent
- **Evidence:** Proposal buttons: 'Accept' | 'Into current draft' | 'Reject' | 'Gantt' (title 'Select the first edited activity on the Gantt') | 'SCENARIO Agent edits' truncated to 'sc' in the 440 px panel. Impact line: 'Estimated time impact: 93wd → 95wd (+2wd)' with no cost or resource delta. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/09-agent-whatif.png
- **Problem:** It is unclear which action creates a what-if scenario and which changes the plan, which matters when a client-meeting baseline is at stake.
- **Recommendation:** Make the primary action 'Create what-if scenario', the secondary 'Apply to current plan', and a link 'Show on Gantt'. Show finish, cost and overload deltas in a 3-cell mini table. Stop the scenario chip from truncating (wrap the buttons onto a second line).

### UX-19 · P2 · effort S · → both — No visible ID/EN switch; the palette offers Russian and English hotkeys but not Indonesian
- **Area:** i18n (ID/EN)
- **Evidence:** No header or user-menu language toggle (DOM query for buttons named ID/EN/Bahasa/English found none). The language list is buried in F50 'Language, locale and date order' (Ctrl+K 'language' → Enter → find row → 'Use' = 4 steps). Palette commands: 'Interface language: English (Alt+Shift+E)' and 'Interface language: Russian (Alt+Shift+R)'. Russian is listed as a machine draft (340 keys), and there is no Indonesian command. In ID mode, searching 'English' returns 'Tidak ada perintah yang cocok'.
- **Problem:** The main bilingual audience (Indonesian/English) has the hardest switch, while a barely translated language gets a shortcut.
- **Recommendation:** Add an 'EN | ID' segmented toggle to the user (SM) menu and a palette command 'Interface language: Bahasa Indonesia (Alt+Shift+I)'. Index palette commands in both the English and the current UI language so 'English' and 'Indonesia' always match.

### UX-20 · P2 · effort S · → claude-code — Ctrl+K misses planner vocabulary: 'what-if', 'DCMA', '14 point', Indonesian terms
- **Area:** Command palette
- **Evidence:** Ctrl+K results: 'what-if' → 'No command matches'. '14 point' → none. 'DCMA' → 'Acceptance suite runner'. 'jalur kritis' and 'tingkatkan' → none (English UI). 'scenario' → 3 hits. 'export xer' → only generic 'Export'. 274 commands are indexed.
- **Problem:** The tip banner shown on every screen says 'press Ctrl+K to search every command', yet the words planners actually use return nothing.
- **Recommendation:** Add an alias field to the command registry and seed it with planner synonyms (what-if → Scenarios; DCMA/14 point → schedule quality; XER → Export P6 .xer; longest path → Critical path) plus their Indonesian equivalents. Log zero-result queries to grow the list.

### UX-21 · P2 · effort S · → claude-design — Many UI labels are 8–10 px
- **Area:** Readability
- **Evidence:** Computed font-size histogram of visible text nodes on the landing page: 8px ×9, 9px ×4, 10px ×31, 11px ×85, 12px ×245. Examples: ribbon shortcut hints 'F9', 'Ctrl+F9', group captions 'SCREENS/CALCULATE', the KPI captions, the status bar.
- **Problem:** 44 text elements are ≤10 px, and the status bar and KPI captions are mostly 9–10 px monospace. For a 50+ user reading on a site laptop this is a real accessibility issue (WCAG suggests ≥12 px for UI text).
- **Recommendation:** Raise the type scale minimum to 11 px (shortcut hints) and 12 px (captions, status bar, KPI labels). Add a 'UI scale 100/115/130%' setting in View that scales the root font-size.

### CODE-08 · P2 · effort M · → claude-code — 172 empty catch blocks + 33 `.catch(() => {})` swallow failures, including user-visible loads
- **Area:** error handling
- **Evidence:** grep: 172 `catch {}` / `catch { /* ... */ }` bodies and 33 `.catch(() => {})` across src (workspace 56 files-hits, state 14, analysis 12, views 12). Examples: state/dataTab.js:189 (j120 instance fetch fails silently), state/ganttLayouts.js:47 (loadRevisions failure leaves trend empty with no message), state/viewUrl.js:41 (deep-link restore), state/io.js:36, App.jsx (4), workspace/logic/versions.js (7, incl. :255 skipping unreadable versions). Only 5 console.warn/error in the whole app.
- **Problem:** CLAUDE.md lists 'errors the user can see' as never-cut, yet whole features fail to a blank state with no signal and no telemetry; storage-quota guards are mixed with real I/O failures under the same pattern so reviewers cannot tell intent.
- **Recommendation:** Add util/safe.js with `bestEffort(fn, why)` (storage/clipboard: logs at debug) and `reportFailure(err, ctx)` (routes to toastError + updates feed). Replace every `.catch(() => {})` on fetch/import/load with reportFailure; keep empty catches only via bestEffort so they are greppable. Add a grep test failing on new bare `catch {}`.

### CODE-09 · P2 · effort M · → claude-code — Agent layer imports React views, workspace logic and the offline tuning harness
- **Area:** agent pipeline layering
- **Evidence:** agent/analysisLive.js:253 `import('../views/analysis/forensics/useRevisions.js')` and :257 `import('../views/analysis/risk/common.jsx')` (domain code loading a JSX module for its run helpers); agent/analysisLive.js:10,14, autoApply.js:7, generative.js:22-23, kbChat.js:3-4 import workspace/logic/*. Production code imports the research harness: agent/agent.js:3 and agent/models.js:20 from '../../autoresearch/train.mjs', state/agentChat.js:7 bundles '../../autoresearch/best.json'. projects/ProjectsTab.jsx:10 imports views/SpiderBits.jsx.
- **Problem:** The agent cannot be tested or reused headless without the UI tree, and a tuning experiment (autoresearch/train.mjs rewrite rules) silently changes production parsing; the dependency graph is cyclic in spirit (agent → views → state mixins → agent).
- **Recommendation:** Define agent/ports.js (runMonteCarlo, loadRevisions, canEdit, wiki, skills) injected from state/agentChat at construction; move the shared run helpers out of views/analysis/risk/common.jsx into analysis/risk/run.js. Replace the autoresearch import with a data file (agent/rulePatch.json) produced by the harness and reviewed like any other change.

### CODE-10 · P2 · effort M · → claude-code — agentSend is a 133-line regex router with exceptions as control flow; agent.js is 1,638 lines
- **Area:** agent pipeline
- **Evidence:** state/agentChat.js:69-202 agentSend: ~12 early-return branches in order (generative regex at :83 — a single ~300-char inline regex, query, structural, kb, analysis, model, rules, query fallback, help), `gate` throws a plain object (`throw g` at :80, re-thrown at :192) to abort. agent/agent.js 1,638 lines, 127 inline regex test/match/exec sites, functions up to 103 lines (parseMultiStructural :645), applyStructural :966 (79), buildStructuralRows :875 (78).
- **Problem:** Routing priority is implicit in statement order; adding an intent means editing the middle of the busiest function in the app. Non-Error throws lose stack traces and are indistinguishable from bugs in the outer catch.
- **Recommendation:** Model the router as an ordered table of handlers `{ id, tier, match(msg, ctx) → intent|null, run(intent) → reply }` and a 10-line loop; gating becomes data (`tier`) checked by the loop instead of a throw. Split agent.js along its existing seams: intents/filter.js, intents/edit.js, intents/structural.js, proposals.js, housekeeping.js (each < 400 lines). Move the generative regex into agent/generative.js next to resolveGenerativeIntent.

### CODE-11 · P2 · effort M · → claude-code — engine.js mixes trusted math with IO, fixtures and self-tests; graph primitives re-implemented 7x
- **Area:** engine
- **Evidence:** engine/engine.js (1,614 lines) holds CPM/AIRL/optimizer (:305-1078) plus demo builders buildConstruction/J30/J120/Drag* (:1119-1300), runSelfTests (:1308), PSPLIB parser parseSM (:1402), CSV export scheduleCSV (:1469) and XER writer toXER (:1497) which io/xer.js:493 projectToXER then wraps. topoOrder exists twice (engine.js:130, analysis/parity/timeCpm.js:135); Kahn-style indegree loops in 7 files (engine.js, timeCpm.js, spiderFloats.js, timecost/network.js, workspace/logic/diagrams.js:43, fragnets.js:71, portfolio.js:120); loop detection 4x (analysis/quality/integrity.js:12 findLoops, analysis/timecost/network.js:114 findLoop, timeCpm.js:145 loopMembers, fragnets.js:71 acyclic). analysis/risk/cpmKernel.js re-implements solveCPM 'line for line' (header :9-12).
- **Problem:** 'Change engine.js only with a failing test' freezes 600 lines of non-engine code (fixtures, exporters) under the same rule; meanwhile the graph code that should be shared is copied into feature modules where each copy handles self-loops/missing preds differently.
- **Recommendation:** Without touching the CPM/AIRL bodies: move parseSM/buildFromSMText to io/psplib.js, toXER/scheduleCSV to io/, build* datasets + runSelfTests to engine/fixtures.js (re-export from engine.js for compatibility, then migrate callers). Create engine/graph.js { topoOrder, findCycle, succMap } and replace the 7 indegree loops and 4 cycle finders with it. Keep cpmKernel as a deliberate perf twin but add a differential test over every demo + fixture.

### CODE-12 · P2 · effort M · → claude-code — Spider/P6/day profile is scattered conditionals instead of a strategy object
- **Area:** calculation profile
- **Evidence:** spiderOn() called at 40 sites in 25 files; calcProfile() 23 sites; literal `profile === 'spider'|'p6'|'day'` 12 sites in 9 files; `sdv` (Spider display) referenced 99 times in App.jsx + state/*.js; spiderSyncEdit called by 5 editors by convention (state/spider.js:8 'every editor of the day grid calls it'); `key === 'custom'` 23 sites. state/spider.js 37 methods.
- **Problem:** Each screen decides independently which engine's numbers to show, so a new profile (or a new screen) requires finding every branch; a missed spiderSyncEdit produces the stale-source bug class the codebase already has UI for (SpiderStale).
- **Recommendation:** Introduce `calc = profileFor(project)` returning one object { cpm(), dates(row), floats(row), level(opts), syncEdit(project), stamp, kpiPatch(kpis) } with implementations day / spider / p6. Screens call calc.* with no branching; commitEdit (CODE-03) calls calc.syncEdit once so editors cannot forget it.

### CODE-14 · P2 · effort M · → claude-code — No type layer at all over a 131k-line JS codebase with shared ad-hoc shapes
- **Area:** types
- **Evidence:** 0 .ts/.tsx files, no jsconfig.json/tsconfig.json, 0 `@param`, 0 `@typedef`, 0 `// @ts-check` in src (grep). Core shapes (project {activities, calendars, defaultCal, resources, horizon, ext, spiderSource}, CPM result {ok, S, F, TF, makespan, makespanWd}, leveled plan, api) are passed through 891 modules; defensive `(x && x.y) || ...` chains are the norm (e.g. workspace/api.js:47-63, App.jsx:203).
- **Problem:** Every refactor recommended here (model object, api narrowing, kit merge) is unsafe without a checker; optional-chaining fallbacks hide unclear invariants (is project.ext ever null? is selection id or id[]? api.js:56 handles both).
- **Recommendation:** Add app/jsconfig.json with checkJs:false globally plus `// @ts-check` opt-in, and a src/types.d.ts declaring Project, Activity, Calendar, CpmResult, LeveledPlan, WsApi. Turn on @ts-check first for engine/, io/, workspace/api.js and state/commit.js; run `tsc --noEmit` in CI. Fix the dual-shape `selection` to always be string[].

### CODE-17 · P2 · effort M · → claude-code — Basic helpers re-implemented dozens of times: dates, CSV, money, download, diffProjects
- **Area:** duplication / utilities
- **Evidence:** isoOf 7 definitions (agent/analysisLive.js:19, analysis/risk/benchmark.js:192, io/importTemplates.js:104, workspace/logic/ganttModel.js:6, portfolio.js:16, projectProps.js:49, publish.js:12, tableEngine.js:193, F19Window.jsx:42); addDays 5 (agent/scheduleBuilder.js:67, io/xerExport.js:14, io/xlsxGantt.js:29, projects/store.js:44, workspace/logic/cmdSession.js:33, tutorials.js:24); fmtDate 4; csvCell 7 (agent/keyOutputs.js:3, analysis/gantt/svgExport.js:87, engine.js:1465, workspace/logic/access.js:257, portfolio.js:267, reportFormats.js:37, tableExport.js:5) with two different quoting rules ([",\n] vs [",\r\n]); money/fmtMoney 27 definitions; diffProjects 3 (io/spider.js:661, io/xer.js:772, projects/auditLog.js:106); 9 localStorage helper variants (lsGet/lsSet/lsWrite...).
- **Problem:** Inconsistent output (CSV with CR in a cell breaks in the 3 variants that do not quote \r; date helpers differ on UTC handling) and every bug fix is local.
- **Recommendation:** Create util/dates.js (isoOf, addDaysIso, dayIndex, fmtDate), util/csv.js (cell, row, table with BOM option), util/money.js, util/download.js, util/storage.js (get/set/remove JSON with key registry); codemod call sites. Add a grep test that forbids local `const csvCell|isoOf|addDays|download =` outside util/.

### FEAT-06 · P2 · effort M · → claude-code — P6 activity notebooks (TASKMEMO) and steps (TASKPROC) are not imported
- **Area:** import fidelity / notes · **PRD:** IMP-001, GNT-013
- **Evidence:** grep: TASKMEMO is only written by analysis/timecost/accel.js:293-300 (acceleration memo), never read in io/xer.js; no TASKPROC reference anywhere in app/src; GNT-013 Notebooks tab = local Notes body (PRD GNT-013)
- **Problem:** Client XERs carry notebooks (constraints rationale, interface notes) and weighted steps (physical % basis for offshore install activities). Both are invisible in the Notebooks and Status tabs. Physical % cannot be recomputed from steps during the update cycle.
- **Recommendation:** Read TASKMEMO (MEMOTYPE names, HTML stripped to text) into activity notes with the topic as heading, and TASKPROC into a.steps {name, weight, pct}. Show steps in the Status tab and derive physical % from them. Write both back through writeBackXER (already carries unknown tables).

### FEAT-09 · P2 · effort M · → claude-code — No resource or cost distribution curves; everything spreads linearly
- **Area:** resources / cost loading · **PRD:** IMP-001, GNT-012
- **Evidence:** grep -i 'resource curve|rsrc_curv|curv_id|front loaded|bell' in app/src: no hits; workspace/logic/costModel.js:17 'every line spreads over the working days its object runs on' (uniform)
- **Problem:** P6 RSRCCURVDATA curves (front- or back-loaded, bell) and Spider production profiles shape the manpower histogram and cash-flow S-curve. Offshore fabrication and hook-up manpower is rarely flat. Imported curves are ignored, and histograms and PV curves differ from the client's P6 reports.
- **Recommendation:** Add an optional curve per assignment (P6's 21-point percentages). Read RSRCCURVDATA and TASKRSRC.curv_id, apply the curve in the usage spread, costModel and eva PV, and write it back. Keep uniform as the default so engine levelling is unchanged.

### FEAT-16 · P2 · effort M · → both — Objective builder missing: optimiser and strategies cannot weigh LD, vessel standby or milestone bonuses
- **Area:** optimisation · **PRD:** OPT-004, OPT-001, GEN-013
- **Evidence:** PRD OPT-004 missing ('F18 priority model deliberately not added'); OPT-001 partial (no normal/strict); generate.js objective only 'finish'|'cost'|'balanced' (docs/references/generative-scheduling.md 'Strategy generation'); exposure.js:100-103 already computes LD and standby from rates
- **Problem:** An offshore campaign wants minimum LD plus vessel spread cost with RFD milestones protected. 'Minimum makespan' or total cost picks plans that save days on non-contract milestones. LD and standby rates exist in the Exposure screen but do not feed the search.
- **Recommendation:** Owner decision (OPT-004). Propose a minimal builder: weighted sum of finish, cost, LD (from the ratesStore of exposure.js) and per-milestone penalty days, stored on ext.OPT.objective and used by leverAnnealer and generateStrategies. Show the weights on the strategy table.

### FEAT-17 · P2 · effort M · → both — Generative strategy front lives only in chat memory: no F80 screen, lost on reload
- **Area:** scenarios / UI · **PRD:** GEN-013, SCN-003
- **Evidence:** workspace/logic/chatWire.js:73 app._genStrategies = {project, g} (per session); chatWire.js:81 'save the top N' reads it; grep 'strateg' in windows/F80Window.jsx: no hits; PRD GEN-013 'Open: the front is per session (not persisted); no F80 screen for it'
- **Problem:** The ALICE-style output (Pareto front finish vs cost) is the main thing a planner shows the client. Here it is a Markdown table in the chat that disappears on reload, has no chart, and cannot be compared side by side with the scenario book.
- **Recommendation:** Persist the last front on the version (ext.GEN, like QSR-014 run records). Add an F80 'Strategies' tab with a finish-vs-cost scatter (reuse the F76 alert chart model, alerts/chart.js) and Save-as-scenario per point. Include it in the Excel scenario book.

### FEAT-19 · P2 · effort M · → claude-code — Generative and analysis replies are English-only even when the planner writes Indonesian
- **Area:** agent / bilingual · **PRD:** GEN-011, AST-013
- **Evidence:** agent/generative.js:108-119, 167, 243-244 caveats and notes are hard-coded English strings; generative.js:270 whatIfTable header '| Scenario | Finish | Change (days) | Cost | Peak use |'; grep of t( / tr( in generative.js and agent/analysisLive.js: 0; chatWire.js:21 uses tr only for the ws.pls strings
- **Problem:** 'tambah satu kapal PLB lagi' is parsed (GEN-011) but the answer, the caveats and the table come back in English. Indonesian site engineers and client reviewers get mixed-language output, and the reviewed id locale (i18n/index.js REVIEWED) is not used where the reasoning is.
- **Recommendation:** Route generative and analysisLive text through tr with a locale picked from the message language (or the UI locale), and add id strings with parity tests (test:locale-parity). Engine numbers stay unchanged.

### FEAT-21 · P2 · effort M · → both — Comments exist only in the F74 Team window, not on the activity in the inspector or the Gantt
- **Area:** collaboration · **PRD:** COL-006, COL-001, GNT-013
- **Evidence:** grep 'comments' in .jsx: only workspace/windows/F74Team.jsx (:86-119) and F87Window.jsx; workspace/logic/inspectorDetail.js:9 DETAIL tabs have 'notes' (local) but no comments; PRD COL-006 'Screen: F74 Team (server) tab ... no browser click-through'
- **Problem:** To discuss an activity a planner opens a separate admin-style window, picks the schedule and the activity, and refreshes every 20 s. PlanLab, P6 EPPM and Asta put comments on the row. No comment-count badge on Gantt rows, so a reviewer cannot see where discussion is.
- **Recommendation:** Add a Comments tab to the U04 inspector strip that reuses the collab.js client and the live SSE channel. Show a count badge on Gantt rows and the @mention notification in U11. Design the badge in the light chrome.

### FEAT-27 · P2 · effort M · → claude-code — Several heavy analyses still run on the UI thread from 2,000 activities
- **Area:** performance · **PRD:** NFR-003
- **Evidence:** PRD NFR-003 partial; STATE.md:6 'F17 / F25 outside the recorded run, Validation benchmarks, Drag Lab, RC Monte Carlo' still on the page (subagent on wt/nfr-003-rest)
- **Problem:** Client offshore schedules run 3,000-3,300 activities (README-xer.md:52-54 fixtures). Drag Lab and resource-constrained Monte Carlo freeze the tab on exactly the schedules the users bring.
- **Recommendation:** Finish and merge wt/nfr-003-rest. Add a pl6-worker check per remaining path and a UI test on a 3,300-activity synthetic.
- **Related:** QA-14

### QA-06 · P2 · effort M · → both — No Content-Security-Policy or HSTS on the served app
- **Area:** security
- **Evidence:** deploy/serve.mjs:41-45 SECURITY_HEADERS = X-Content-Type-Options, Referrer-Policy, X-Frame-Options only; deploy/caddy/Caddyfile.on:19 only `header -Server`; grep for content-security-policy in deploy/ and app/index.html found nothing (server/index.mjs:141 sets a CSP only on the operator HTML page).
- **Problem:** The page renders HTML strings (dangerouslySetInnerHTML in F47Audience.jsx:93, F47Window.jsx:317), keeps provider keys in localStorage in the static build, and loads third-party CSS; with no CSP any injection bug becomes key theft. No HSTS when served over HTTPS.
- **Recommendation:** Add a CSP in serve.mjs (default-src 'self'; connect-src for the model providers; style-src 'self' 'unsafe-inline' fonts.googleapis.com; img-src 'self' data:; object-src 'none'; frame-ancestors 'self') and Strict-Transport-Security in Caddyfile.on when DOMAIN is set.

### QA-12 · P2 · effort M · → claude-code — Known in-progress CPM parity gap remains unscored
- **Area:** correctness
- **Evidence:** STATE.md:23: 36 field mismatches left (late finish / total float of started activities with an SS link to a started or complete successor) plus 165 in fixtures 17-19; 'still `scoreActive:false` in the fixtures loop'. engine.js:357-366 skips Complete successors and uses RLS for Active ones in the backward pass.
- **Problem:** Out-of-sequence / progressed schedules can show float and critical flags that differ from P6, and the regression gate does not fail on them.
- **Recommendation:** Turn scoreActive on for the clean fixtures with a recorded baseline of 36 so the count can only fall; add a synthetic SS-to-started-successor case to test:engine.

### QA-16 · P2 · effort M · → claude-code — Gantt context menu items are not keyboard-operable
- **Area:** a11y
- **Evidence:** views/GanttInteract.jsx:379 `<div ... role="menuitem" ...onClick=...>` with no tabIndex/onKeyDown; submenus at :384 open only on hover/click; grep 'Arrow' in GanttInteract.jsx = 0. Across src, 38 role="menuitem" lines, none with tabIndex.
- **Problem:** Shift+F10 opens the bar menu (GanttInteract.jsx:21-26) but focus is not moved into it and items cannot be reached or activated with arrows/Enter, so the menu is mouse-only.
- **Recommendation:** Use <button role="menuitem"> with roving tabindex, focus the first item on open, ArrowUp/Down/Right/Left/Home/End/Enter/Escape handling, and return focus to the bar on close.

### QA-18 · P2 · effort M · → claude-code — Dialogs and floating windows have no focus trap or focus return
- **Area:** a11y
- **Evidence:** 33 role="dialog" (22 with aria-modal) across src/*.jsx; grep for focusTrap|trapFocus|inert|returnFocus|restoreFocus|previouslyFocused|lastFocus found no file; document.activeElement appears 5 times in src. workspace/WindowHost.jsx:60 gives floating/maximised windows role=dialog with tabIndex=-1 but no aria-modal or Tab containment.
- **Problem:** Tab moves out of modal dialogs into the page behind; closing a dialog leaves focus on <body>, so keyboard users lose their place.
- **Recommendation:** Add one useModalFocus hook (store activeElement on open, focus first control, wrap Tab/Shift+Tab, restore on close, set inert on the app root) and apply it to every aria-modal dialog.

### QA-21 · P2 · effort M · → claude-code — Sampled fast suites pass; no coverage measurement and no hostile-input tests
- **Area:** testing
- **Evidence:** `npm run -s test:engine` exit 0, 'All checks passed'; `test:agent` exit 0, 333 PASS lines, 'All agent checks passed'; `test:shell` exit 0, 'all passed' (logs in scratch qa-test-*.log). grep c8|nyc|coverage in app/package.json and test.yml found nothing. The prototype-pollution, zip-bomb, negative-float and time-zone defects above were all found by scratch probes not covered by any suite.
- **Problem:** No way to see which engine/server branches are untested; parser and server hardening has no adversarial fixtures.
- **Recommendation:** Run suites under c8 (node --experimental-test-coverage or c8) in CI and publish a report; add a hostile-input suite (XER __proto__, xlsx bomb, deep XML, huge field counts) and a TZ-matrix run.

### UX-12 · P2 · effort M · → claude-design — Four stacked navigation systems and duplicated menus in the ribbon
- **Area:** Navigation / chrome
- **Evidence:** Top bar + 7 ribbon tabs + ribbon (with a MENUS group repeating Project/Gantt/Action/Filter/Calculation/Risk analysis/Reports and diagrams/Comparison/View/Window/Help/Features on every tab) + 'ACUMEN FUSE' strip (S1…S5, Forensics, Metrics, Fields) + left rail with 11 numbered icons + sub-tabs (Projects/Portfolio/Setup/Plan & limits). The 'Comparison' entry appears 3 times on the Analyse tab. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/02-schedule-ribbon.png
- **Problem:** It is hard to tell where a command lives, and the duplicated groups use vertical space the Gantt needs (see UX-01). P6, ALICE and PlanLab use one primary navigation.
- **Recommendation:** Keep one primary nav (ribbon tabs). Move the classic MENUS group into a single '☰ Menus' button. Make the ACUMEN FUSE strip opt-in from View. Keep the left rail as the only screen switcher, with labels on hover.

### UX-13 · P2 · effort M · → both — Floating windows stack on top of each other and stay open over unrelated screens
- **Area:** Workspace windows
- **Evidence:** Opening Comparison (F36), then Monte Carlo (F66), then Analyse › Validation left the 1060×670 Monte Carlo window covering the Validation screen. The URL kept '&r=F66' on #tab=valid. 3 windows were open at once (Calculation report F10, Comparison F36, Monte Carlo F66). Esc closed only the top one. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/13-validation.png
- **Problem:** Each ribbon command adds another large modal-like window. Users lose the screen they navigated to and have to close windows one by one.
- **Recommendation:** Close or minimise transient windows when the user switches ribbon screen, or open them docked as tabs in one window well. Add 'Close all windows' (Ctrl+Shift+W) to the Window menu and a window count badge in the status bar.

### CODE-13 · P2 · effort L · → claude-code — Three styling systems at once: 6,661 inline style objects, CSS-string round-trip (S/sx), and 15 CSS files with per-cluster prefixes
- **Area:** styling
- **Evidence:** 6,661 `style={{` in JSX; 4,104 hex literals in JS (367 distinct) although tokens exist in styles.css:31-37 (--accent #D9482B, --ok-ink #2F6B4F, --text #16261F): '#D9482B' literal 218x, '#2F6B4F' 220x, '#5C6B60' 229x. state/shared.js:6 S() serialises style objects to CSS strings and util/sx.js parses them back to objects (52 sx( calls, 14 S({ sites), e.g. App.jsx speedChips style, views/GanttTab.jsx:183. CSS loading: 23 global `import './x.css'` vs 13 `?inline` + injectCss. Class prefixes per cluster (.c4- 59, .c6- 86, .c7- 63, .c11- 84, .wq- 132, .ws- 316).
- **Problem:** Theme/brand changes require editing hundreds of literals; the object→string→object round-trip exists only to preserve the prototype's code shape and costs a parse + 4000-entry cache per render. Per-cluster class prefixes duplicate the same components visually (see CODE-04).
- **Recommendation:** Codemod hex literals that equal a token to `var(--token)` (mechanical, behaviour-preserving). Make state produce style objects or, better, semantic flags (kind:'on'|'off') and let views map to classes; delete S() and sx() after migrating 66 sites. One CSS loading strategy (injectCss for lazy windows, global for shell) documented in docs/WORKSPACE.md; fold .c4/.c6/.c7/.c11 component classes into the shared workspace/ui kit.

### CODE-16 · P2 · effort L · → claude-code — Code is organised by PRD ticket and build wave (F66, c09kit, pl3k, w3reg) rather than by concept
- **Area:** discoverability / naming
- **Evidence:** workspace/windows: 118 files named F01..F88 / U01..U12 / cNNkit / cNNui; catalog.js:1-850 maps id→cluster (20 clusters: c01..c12, w1..w3, pl2s, pl9, pls, kb, alerts). Windows import strings by wave code: F66Window.jsx imports i18n/ws/pl3k.js, F66Qsra.jsx imports pl2r.js. i18n/ws has 33 files in 5 shapes ([en,id] pairs `const S` 16, rows [key,en,id] c06.strings.js, split en/id 4, `const ROWS`/`const T`/`const P` variants c03/c04sb/w2/c05). npm scripts mirror it: test:ws-c04, test:pl3-risk, test:pl5-inspect.
- **Problem:** A newcomer cannot find 'Monte Carlo' or 'calendar editor' without the PRD index; cluster boundaries were set by which agent built what, so related screens live in unrelated kits and string files.
- **Recommendation:** Rename by domain in one mechanical pass: workspace/features/<domain>/<Name>Window.jsx with the F-code kept as the descriptor id (registry already decouples id from file). Strings co-located per domain (features/risk/strings.js) in ONE shape (rows of [key, en, id]) with a converter for the other four. Keep a generated ID→file index for PRD traceability.

### QA-13 · P2 · effort L · → both — Main entry chunk is 4.26 MB (1.48 MB gzip)
- **Area:** performance
- **Evidence:** Scratch build `node node_modules/vite/bin/vite.js build --outDir <scratch>/dist-review` (24.47 s): assets/index-CzNV0DYF.js 4,258.88 kB | gzip 1,476.68 kB; register-CfUvCyvy.js 576.82 kB; 231 JS files, 8.44 MB total. Vite warned 'Some chunks are larger than 800 kB'. vite.config.js:23-26 keeps one entry chunk on purpose for the single-file build.
- **Problem:** First load parses ~4.3 MB of JS before anything is interactive, on every hosted visit, to satisfy a constraint of the offline single-file edition.
- **Recommendation:** Build the hosted edition with route/window-level code splitting (separate Vite config or mode) and keep the single-entry build only for build-singlefile.mjs; track gzip size of index-*.js in test:singlefile-size or a new budget.

### QA-17 · P2 · effort L · → claude-code — Gantt rows have no keyboard navigation; bars are focusable only in edit mode
- **Area:** a11y
- **Evidence:** views/GanttTab.jsx:371/373 tabIndex={0} and aria-label only when v.gtEdit, otherwise `<div title={r.tip}>`; rows at :310 and :344 are `<div onClick={r.onClick}>` with no role/tabIndex; grep 'ArrowUp|ArrowDown' in GanttTab.jsx, GanttInteract.jsx, state/ganttEdit.js, state/ganttView.js found nothing. Heuristic grep: 395 <div>/<span> onClick handlers across src without role/tabIndex/onKeyDown.
- **Problem:** Keyboard and screen-reader users cannot move through or select activities in the main view (no grid/treegrid semantics, no arrow keys).
- **Recommendation:** Give the Gantt table role="treegrid" with aria-rowindex/aria-expanded, a roving tabindex on rows, Up/Down/Left/Right/Enter, and make bars reachable outside edit mode.
- **Related:** UX-14

## P3

### CODE-18 · P3 · effort S · → claude-code — Tab ids, storage keys and dataset keys are untyped string literals scattered across the app
- **Area:** magic strings
- **Evidence:** 249 `tab === '<id>'` comparisons (gantt 14, data 9, projects 5, ...); App.jsx:241 TAB_LABEL is a second hard-coded English map of the same ids already listed in workspace/logic/headerNav.js:7-8 and analysis/context.js:83 (and bypasses tr() despite 5,262 tr( calls elsewhere). 51 distinct 'airl.*' localStorage key literals across 25 files with 53 raw localStorage calls. `key === 'custom'` 23 sites; datasetKey 'construction' literal in App.jsx:139, :~296, :739.
- **Problem:** Renaming a tab or bumping a storage schema version is a global search-and-pray; typos produce silent no-ops; the untranslated TAB_LABEL is an i18n bug.
- **Recommendation:** One src/ids.js: `TABS` (id, labelKey, group) consumed by headerNav, context and App; `STORAGE_KEYS` registry used by util/storage.js (with version + migration hook); `isCustomProject(p)` helper. Replace TAB_LABEL with tr(TABS[k].labelKey).

### CODE-19 · P3 · effort S · → claude-code — Unreachable modules and unused exports
- **Area:** dead code
- **Evidence:** Import-graph walk from main.jsx (static, dynamic import(), import.meta.glob, plus workspace/dev/harness.jsx): 5 modules unreachable, 333 LOC — agent/liveTrain.js (213), agent/ollama.js (13; CLAUDE.md:177 still documents it as the Ollama shim), alerts/notify.js (36), views/analysis/Preview.jsx (21), workspace/logic/opc.js (45). 47 exported symbols referenced nowhere in src or scripts (e.g. agent/templates.js getTemplate/templateCount, agent/wording.js matchBar/busyStepsSearchEdit, engine/arcl.js buildJ120512, io/importTemplates.js importTemplate/importTemplateLabel, workspace/logic/costModel.js entriesOf/entryGrid/SUPPLY_OPTIONS, finance.js METHODS/PAYBACKS). 452 of 4,859 exports are used only inside their own file.
- **Problem:** Dead modules are still tested/documented (liveTrain has a script referencing it), misleading readers about what runs; over-exporting hides the real public surface of each module.
- **Recommendation:** Delete the 5 modules (and their script references) and the 47 dead exports; drop `export` from the 452 file-local symbols. Add the reachability script (scratch reach.mjs) as scripts/check-dead.mjs in CI.

### CODE-21 · P3 · effort S · → claude-code — Files over 1k lines and a loading-state stub that duplicates ~70 render keys
- **Area:** file size
- **Evidence:** Over 1,000 lines: i18n/en.js 4,106 and i18n/id.js 4,106 (one flat object each), agent/agent.js 1,638, engine/engine.js 1,614, i18n/ws/c02.js 1,020; near: io/xlsxGantt.js 952, i18n/ws/c08.js 925, workspace/catalog.js 850. App.jsx:264-280 returns a hand-maintained not-ready `v` with ~70 no-op keys (onExportCSV: () => {}, gBars: [], ...) mirroring the ready branch.
- **Problem:** The not-ready stub must be updated whenever a view reads a new key or the view crashes during engine load; flat 4k-line locale files are merge-conflict magnets for parallel agents (the repo's stated working mode).
- **Recommendation:** Render a <Loading/> shell when !ready instead of feeding views a fake v (deletes the stub). Split en.js/id.js by key area (forensics.*, shell.*, ...) into i18n/en/<area>.js with an index; split xlsxGantt.js into reader (grid parse) / mapper (gantt→project) / uncertainty workbook.

### FEAT-28 · P3 · effort S · → both — Scenario switcher has no way back to the base schedule, and scenarios are capped at 50
- **Area:** scenarios / navigation · **PRD:** SCN-001, SCN-002
- **Evidence:** PRD SCN-002: 'The list shows the newest 28; no entry to go back to the open schedule without a scenario (reopen the version)'; SCN-001 partial: 'Capped at the last 10-50 per project (backups pref)', default 10
- **Problem:** Generative work creates many scenarios quickly ('generate 5 strategies', 'save the top 3', per-what-if scenarios). With the default cap of 10, older scenarios fall off silently, and leaving a scenario needs a version reopen.
- **Recommendation:** Add 'Base schedule' as the first breadcrumb entry. Warn before the cap prunes a scenario that is a baseline, merged or named in the book, and let pinned scenarios survive pruning.

### QA-05 · P3 · effort S · → claude-code — Expired magic links, sessions and SSO states are never purged
- **Area:** ops
- **Evidence:** auth.mjs:34 inserts magic_links, :53 sessions; the only deletes are auth.mjs:64 (sign-out of one session) and account.mjs:61/64 (account deletion). sso.mjs:90 is the only expiry sweep (sso_state).
- **Problem:** Tables grow forever (worse with the missing rate limit); old rows keep e-mail addresses longer than needed.
- **Recommendation:** Delete expired magic_links / sessions / invites on a timer or opportunistically in requestLink/userFor, like sso.mjs:90.

### QA-09 · P3 · effort S · → claude-code — Session cookie: Secure only under NODE_ENV=production; JSON accepted with any Content-Type; no CSRF token
- **Area:** security
- **Evidence:** server/index.mjs:32 SECURE only when NODE_ENV==='production'; :81 and :101 set sm_session with SameSite=Lax, 30-day Max-Age; :40-45 bodyOf parses JSON without checking content-type; no Origin/CSRF check before state-changing routes (index.mjs:118-135).
- **Problem:** An API instance started without NODE_ENV=production behind HTTPS sends the session cookie without Secure. SameSite=Lax is the only CSRF defence; sibling tenant subdomains (WS-001, tenantHost.mjs:1) are same-site, so a text/plain form POST from another subdomain is not blocked by SameSite.
- **Recommendation:** Derive Secure from the request scheme / APP_URL being https; require content-type application/json (or an Origin/Sec-Fetch-Site same-origin check) on non-GET routes; consider __Host- cookie prefix.

### QA-15 · P3 · effort S · → claude-code — Render-blocking third-party font stylesheet in index.html
- **Area:** performance
- **Evidence:** Built dist-review/index.html: <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans...&family=Space+Grotesk...&family=IBM+Plex+Sans...&family=IBM+Plex+Mono..." rel="stylesheet" /> (4 families, 15 weights) before the module script.
- **Problem:** Blocks first paint on a third-party round trip, fails offline / behind restrictive firewalls, and leaks visitor IPs to Google; conflicts with a strict CSP.
- **Recommendation:** Self-host the subsets (the repo already uses @fontsource and subset-font in devDependencies) with font-display: swap, and trim unused weights.

### QA-19 · P3 · effort S · → claude-code — Status shown by colour only (model connection dots, readiness, critical milestones)
- **Area:** a11y
- **Evidence:** views/Header.jsx:35 connected/not-connected dot #3FB27F vs #7D8F86 inside a button whose aria-label (:33) is just the model name; views/ModelSetupTab.jsx:148 readiness ok/not-ok is only dot colour #2F6B4F vs #C88A2D; state/ganttView.js:256 critical milestone colour '#D9482B' vs '#16261F' (bars have an F56 hatch option, milestones do not).
- **Problem:** Colour-blind and screen-reader users cannot tell whether a provider is connected, a readiness check passed, or a milestone is critical (WCAG 1.4.1).
- **Recommendation:** Add a text/icon cue (check/cross glyph, "connected" in the aria-label, visually hidden status text) and a shape or outline for critical milestones.
- **Related:** UX-24

### QA-23 · P3 · effort S · → claude-code — Secret scan: no live credentials committed; one fake key fixture
- **Area:** security
- **Evidence:** git grep for sk-ant-/sk-/AKIA/AIza/ghp_/xox/PRIVATE KEY patterns over tracked files matched only app/scripts/test-agent.mjs (line 595, a test fixture string). app/model-setup.local.json is gitignored (.gitignore:9), never in history (`git log --all` empty) and holds no apiKey for ollama/claude/claude-login. deploy/local.env is tracked but has only INSTANCE/AUTH_MODE/HTTP_BIND/HTTP_PORT/DOMAIN/IMAGE_TAG.
- **Problem:** The fixture looks like a real Anthropic key and will trip secret scanners / push protection.
- **Recommendation:** Build the fixture at runtime (e.g. 'sk-' + 'ant-test-' + '0'.repeat(...)) or use an obviously fake prefix; add gitleaks to CI.

### UX-22 · P3 · effort S · → claude-code — Truncated activity and WBS names have no tooltip; the grid is only 520–720 px wide
- **Area:** Gantt / grid
- **Evidence:** Elements with scrollWidth > clientWidth and no title: '▾ Riverside Depot — new build', '▾ Set-up & enabling', '▾ Groundworks & foundations', '▾ Superstructure', 'Notice to proceed' (shown as 'Mobilise & sit…', 'Riverside Depot — ne…'). Footer: 'table 520 px'. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/03-gantt-1440.png
- **Problem:** Planners identify work by name. Truncated names with no hover text force them to resize columns every session.
- **Recommendation:** Add title tooltips to truncated cells. Auto-fit the Activity column to the longest name on load, capped at 45% of the pane. Persist column widths per layout.

### UX-23 · P3 · effort S · → claude-code — Status bar items run together ('auto-recalc on2 windowsCalculation: …')
- **Area:** Status bar
- **Evidence:** Status bar text renders as 'auto-recalc on2 windowsCalculation: SchedMate day gr…' and earlier 'auto-recalc on1 windowsCalculation: SchedMate day grid', with no separator between items, and the right side is clipped. Screens: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/11-montecarlo.png, C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/20-dashboard.png
- **Problem:** The state indicators a planner relies on (recalc mode, open windows, calendar engine) cannot be read.
- **Recommendation:** Render status-bar items as separate flex children with a gap and a '·' separator. Let low-priority items (calendar engine) drop into an overflow tooltip when space is short.

### UX-24 · P3 · effort S · → claude-code — Icon-only controls lack accessible names
- **Area:** Accessibility
- **Evidence:** Visible '<button class="btn ghost sm" aria-expanded="true">▾</button>' has no aria-label or title. The header '⤓' export button relies on title 'Export the current schedule' and the Gantt '⏭' on 'Step forward'. Rail icons show only numbers 1–9 as visible text.
- **Problem:** Screen readers announce 'down-pointing triangle', and sighted users cannot tell what the ▾ controls do without hovering.
- **Recommendation:** Add an aria-label to every icon-only button (lint rule: jsx-a11y/control-has-associated-label). Give the rail a visible label on hover/focus or under the icon.
- **Related:** QA-19

### FEAT-26 · P3 · effort M · → both — Right-pane views Combined, POAP and Map are listed but disabled
- **Area:** workspace / right pane · **PRD:** UI-003, TLC-006
- **Evidence:** PRD UI-003 partial: 'no window exists for combined, POAP and map (listed disabled, not faked)'; CAPABILITIES.md:116 Time-location / POAP 'out'
- **Problem:** Offshore field layouts are naturally shown on a map or platform plan (which wellhead or jacket is worked by which vessel and when). Disabled entries in the chooser look unfinished.
- **Recommendation:** Either hide the three entries until built, or build Map first: reuse the F72 2D plan zones (TLC-006 'zones are drawn on the 2D plan') as a location map coloured by the activity running on the selected date, linked to the selection (GNT-018).

## Appendix — review coverage gap

### UX-25 · P2 · effort S · → claude-code — App at :33033 unreachable for the whole review; the fallback QA server on :33101 went down mid-review
- **Area:** Environment / coverage
- **Evidence:** curl http://localhost:33033/ → 000 (connection refused) for more than 2 minutes at start, and netstat showed no listener. The review continued on the QA worktree server 127.0.0.1:33101 (wt-qa, commit f2879c85), which stopped responding about 25 min in. Reload of #tab=dashboard → chrome-error. 10 retries over 150 s failed. Not covered: 1280/1024 widths, Models tab, F01–F80 workspace windows, XER import error states.
- **Problem:** Some core areas could not be reviewed live. The findings above come from wt-qa (behind origin/main by 9 commits), not main.
- **Recommendation:** Re-run this review against main on :33033 once the server is up, covering narrow widths (1280/1024), the Models tab, workspace windows and import error states.
