# SchedMate review — design handoff (28 items)

Source: 2026-10-05-strict-review.md. Constraints: keep SchedMate light chrome (no navy restyle); Accept stays the default for agent proposals. Every item has evidence; verify before changing. Repo: E:\devSchedule\SchedMate_AIRLSchedulingEngine (app/). Read CLAUDE.md first. Commit bodies end with `PRD: T-xx-yy` (Hub card code).

## P0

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

### FEAT-15 · P1 · effort M · → both — Construction methods (ALICE 'recipes') have no input screen; change_method only works when ext.OPT.cfg.modes is hand-filled
- **Area:** agent / method library · **PRD:** OPT-005, GEN-010, GEN-013
- **Evidence:** PRD OPT-005 'Modes and scale amounts come from ext.OPT.cfg; no screen for those yet'; generative.js:211-215 change_method reads project.ext.OPT.cfg.modes and otherwise asks; CAPABILITIES.md:94,104,160 Modes.xlsx parser 'later'
- **Problem:** ALICE's main value is choosing between methods (e.g. pipelay by PLB vs DSV, lift by HLV vs jack-up crane), each with duration, crew and cost. With no way to enter or import modes, 'use the fast-track method' and the strategy generator's mode dimension are empty on real projects.
- **Recommendation:** Add a Methods tab in F80 Optimiser levers: per activity or WBS, a list of {name, duration factor or days, resource demand, cost}, plus a Modes.xlsx import (one row per activity x mode). Validate as optSoft.normalizeLevers does. Design: a compact table under the levers.

### UX-07 · P1 · effort M · → both — 'Validation' screen shows engine self-tests (PSPLIB, memetic search), not a DCMA 14-point schedule check
- **Area:** Validation / DCMA
- **Evidence:** Analyse › Validation (#tab=valid) shows 'ENGINE SELF-TESTS 13/13 passing' (e.g. 'j301_1 CPM lower bound equals PSPLIB MPM time', 'Memetic search: best order replays…') and a METHOD essay. Ctrl+K 'DCMA' → only 'Acceptance suite runner & golden datasets'. '14 point' → 'No command matches'. Screen: C:/Users/Enrico D. Marlon/AppData/Local/hermes/cache/scratch/review-ux/14-validation-clear.png
- **Problem:** P6 and Acumen users expect Validation to mean the DCMA 14-point check (logic, leads, lags, hard constraints, high float, BEI…) on their schedule. Developer test output sits in the place where they expect schedule quality.
- **Recommendation:** Make the Validation screen open with a DCMA 14-point table for the open project: metric, threshold, value, pass/fail, and a 'show activities' drill-down. Move engine self-tests into Help › Diagnostics. Add 'DCMA', '14 point' and 'schedule quality' as palette aliases.
- **Related:** UX-20

## P2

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

### UX-21 · P2 · effort S · → claude-design — Many UI labels are 8–10 px
- **Area:** Readability
- **Evidence:** Computed font-size histogram of visible text nodes on the landing page: 8px ×9, 9px ×4, 10px ×31, 11px ×85, 12px ×245. Examples: ribbon shortcut hints 'F9', 'Ctrl+F9', group captions 'SCREENS/CALCULATE', the KPI captions, the status bar.
- **Problem:** 44 text elements are ≤10 px, and the status bar and KPI captions are mostly 9–10 px monospace. For a 50+ user reading on a site laptop this is a real accessibility issue (WCAG suggests ≥12 px for UI text).
- **Recommendation:** Raise the type scale minimum to 11 px (shortcut hints) and 12 px (captions, status bar, KPI labels). Add a 'UI scale 100/115/130%' setting in View that scales the root font-size.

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

### FEAT-21 · P2 · effort M · → both — Comments exist only in the F74 Team window, not on the activity in the inspector or the Gantt
- **Area:** collaboration · **PRD:** COL-006, COL-001, GNT-013
- **Evidence:** grep 'comments' in .jsx: only workspace/windows/F74Team.jsx (:86-119) and F87Window.jsx; workspace/logic/inspectorDetail.js:9 DETAIL tabs have 'notes' (local) but no comments; PRD COL-006 'Screen: F74 Team (server) tab ... no browser click-through'
- **Problem:** To discuss an activity a planner opens a separate admin-style window, picks the schedule and the activity, and refreshes every 20 s. PlanLab, P6 EPPM and Asta put comments on the row. No comment-count badge on Gantt rows, so a reviewer cannot see where discussion is.
- **Recommendation:** Add a Comments tab to the U04 inspector strip that reuses the collab.js client and the live SSE channel. Show a count badge on Gantt rows and the @mention notification in U11. Design the badge in the light chrome.

### QA-06 · P2 · effort M · → both — No Content-Security-Policy or HSTS on the served app
- **Area:** security
- **Evidence:** deploy/serve.mjs:41-45 SECURITY_HEADERS = X-Content-Type-Options, Referrer-Policy, X-Frame-Options only; deploy/caddy/Caddyfile.on:19 only `header -Server`; grep for content-security-policy in deploy/ and app/index.html found nothing (server/index.mjs:141 sets a CSP only on the operator HTML page).
- **Problem:** The page renders HTML strings (dangerouslySetInnerHTML in F47Audience.jsx:93, F47Window.jsx:317), keeps provider keys in localStorage in the static build, and loads third-party CSS; with no CSP any injection bug becomes key theft. No HSTS when served over HTTPS.
- **Recommendation:** Add a CSP in serve.mjs (default-src 'self'; connect-src for the model providers; style-src 'self' 'unsafe-inline' fonts.googleapis.com; img-src 'self' data:; object-src 'none'; frame-ancestors 'self') and Strict-Transport-Security in Caddyfile.on when DOMAIN is set.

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

### QA-13 · P2 · effort L · → both — Main entry chunk is 4.26 MB (1.48 MB gzip)
- **Area:** performance
- **Evidence:** Scratch build `node node_modules/vite/bin/vite.js build --outDir <scratch>/dist-review` (24.47 s): assets/index-CzNV0DYF.js 4,258.88 kB | gzip 1,476.68 kB; register-CfUvCyvy.js 576.82 kB; 231 JS files, 8.44 MB total. Vite warned 'Some chunks are larger than 800 kB'. vite.config.js:23-26 keeps one entry chunk on purpose for the single-file build.
- **Problem:** First load parses ~4.3 MB of JS before anything is interactive, on every hosted visit, to satisfy a constraint of the offline single-file edition.
- **Recommendation:** Build the hosted edition with route/window-level code splitting (separate Vite config or mode) and keep the single-entry build only for build-singlefile.mjs; track gzip size of index-*.js in test:singlefile-size or a new budget.

## P3

### FEAT-28 · P3 · effort S · → both — Scenario switcher has no way back to the base schedule, and scenarios are capped at 50
- **Area:** scenarios / navigation · **PRD:** SCN-001, SCN-002
- **Evidence:** PRD SCN-002: 'The list shows the newest 28; no entry to go back to the open schedule without a scenario (reopen the version)'; SCN-001 partial: 'Capped at the last 10-50 per project (backups pref)', default 10
- **Problem:** Generative work creates many scenarios quickly ('generate 5 strategies', 'save the top 3', per-what-if scenarios). With the default cap of 10, older scenarios fall off silently, and leaving a scenario needs a version reopen.
- **Recommendation:** Add 'Base schedule' as the first breadcrumb entry. Warn before the cap prunes a scenario that is a baseline, merged or named in the book, and let pinned scenarios survive pruning.

### FEAT-26 · P3 · effort M · → both — Right-pane views Combined, POAP and Map are listed but disabled
- **Area:** workspace / right pane · **PRD:** UI-003, TLC-006
- **Evidence:** PRD UI-003 partial: 'no window exists for combined, POAP and map (listed disabled, not faked)'; CAPABILITIES.md:116 Time-location / POAP 'out'
- **Problem:** Offshore field layouts are naturally shown on a map or platform plan (which wellhead or jacket is worked by which vessel and when). Disabled entries in the chooser look unfinished.
- **Recommendation:** Either hide the three entries until built, or build Map first: reuse the F72 2D plan zones (TLC-006 'zones are drawn on the 2D plan') as a location map coloured by the activity running on the selected date, linked to the selection (GNT-018).
