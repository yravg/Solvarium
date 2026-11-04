# Handoff: AUTO-DASH

Roadmap: [../roadmap/auto-dash.md](../roadmap/auto-dash.md).

## Status (2026-11-04)

| Step | State | Evidence |
|---|---|---|
| 0 Research | done | docs/research/auto-dash-research.md (Drive 102 titles listed, 12 parsed; 15 questions, 12 anti-slop rules; recreate = structure not numbers) |
| 1 PRD + canvas | done | PRD docs/requirements/auto-dash.prd.md (AD-01..AD-84); canvas https://claude.ai/artifact/Soaw4oWKD24GXgX3pheuZs, source docs/design/autodash-canvas/ (13 boards: cover, index, A00 workflow, A01-A10, each with Before / After + Empty / Error / Locked); lint 10/10, render every view clean; Before captured from an own vite on :33097 (SOLV_API_URL=http://127.0.0.1:9), stopped after |
| 2 Live data for 6 forms | done | queries were already built in a588b47e2 (C18, C30, C31, C33, C34, C42 on the project; notes when data is missing); step 2 added the network size cap (200, critical path + neighbours, note), the six forms on the Form tab, and tests that values differ from forms/sample.js FIXTURE. test:dash-data 167, dashboard-agent-ui 29, dash/dashboard suites green, build green |
| 3 New forms | done | AD-60 bridges (C49 finish, C50 cost to EAC, C51 cash) on the existing waterfall drawing; AD-61 stage bar (F32, C52, source `register`); AD-62 status strip cell (F33, C53); AD-63 MTA (F34, C54, stored versions). Form tab offers all four. test:dash-forms 114, test:dash-data 192, test:dashboard 610, test:dash-forms-ui 32 forms x 26 looks green |
| 4 Grammar + gate | done | 57d45f2a1 + 4351e2edd: templateGen.js 300 templates (15 questions x 4 audiences x 5 kinds, 7 tiles, D0 fallbacks, R1 titles from live values, C49-C54 used); gate.js R1-R12 + data, baseline, duplicates, text fit (estimated 12 px on 1200 px), contrast light and dark; test:dash-gen 361, 300/300 pass on the construction demo with and without baseline, 19 bad pages rejected. Not done: A01 gallery (AD-03), fix-all (AD-12), R8 shared scale |
| 5 Generative layer | done | 6d6817224 + dc9917743: draftGen.js; chat door (agent/dashApp.js dashDoor: no template and 2+ question words + ready provider -> draftTemplate, else auto dashboard); MAX_PAGES 20 on drafted proposals; AD-21 save after 3 project passes (Gallery.jsx). test:dash-gen-ai 38 |
| 6 Stress run | open | |
| 7 Auto dashboard | done | dc9917743 + UI commit: dashboard/autoDash.js (profileOf kind / tier / baseline / lessons, autoDash first passing template per audience+kind with a reason per tile, fixAll fallback; pending proposal, Accept = one undo step and remembers the audience as a kind dash lesson). A01 gallery + fix-all in Gallery.jsx. test:dash-auto 18, test:dash-gallery-ui 10 (browser), dashboard-ui and dashboard-agent-ui green, build green |
| 8 Recreate | done | `dashboard/recreate.js`, `Recreate.jsx`, `server/linkSnap.mjs`; `test:dash-recreate` 88 (12 own boards score 1.00 on recorded answers, a different board scores 0.27 and is rejected (< 0.6)), `test:dash-recreate-ui` 15 (real screenshot 0.84: structure 1.00, look 0.47) |

## Decisions (decided overnight by lead, owner to confirm)

- Template grammar: 15 questions x 4 audiences (planner, PM, client, executive) x 5 project kinds (building, infrastructure, plant / industrial, shutdown / turnaround, portfolio) = 300; data tier D0-D4 picks tiles and fallbacks, it does not multiply the count.
- Templates generated at runtime from tables, deterministic; not a bundled JSON.
- Recreate: active Models-tab provider; refuse when it has no vision; binding confidence below 0.6 makes Skedy ask; match score = structure 0.7 + look 0.3.
- Stress report in `.local/autodash/` (git-ignored), file names as hashes in console output.
- Canvas has no design-system install: boards use the real app chrome (B1 Neutral), as the DFS canvas.
- `docs/requirements/README.md` row not added: the file is claimed by session claude-dashboard; row text handed to the lead.

- Step 2: the editor preview keeps its labelled sample drawing (DFS-041, "not your project") under the empty-state note; it is not silent, so it stays (no control removed).
- Step 2: network size cap 200 nodes; over it the tile shows the critical path, then its direct predecessors / successors in start order, and says "N activities: showing the critical path and its neighbours only".

- Step 3: the finish bridge is relative to the baseline finish (baseline 0 -> change per WBS of the activities critical now -> forecast), in calendar days of the day grid; a "Logic and other" step keeps the sum exact.
- Step 3: the cost bridge is BAC -> overrun to date (AC - EV at the data date) -> EAC = BAC + AC - EV; no actual cost (F34) = a note. The cash bridge is funding, expense, balance from the cash-flow pane.
- Step 3: no register exists in the app yet. The stage bar reads `project.ext.REG = { stages?, items: [{ kind, stage, opened }] }` (untrusted: malformed rows skipped); without it the tile says so. Age = days open at the data date, late over 14 d.
- Step 3: the status strip counts activities per WBS (done = Complete or actual finish; in progress = Active, actual start or progress > 0), not duration-weighted.
- Step 3: MTA reads the Gantt's stored revisions (not TIA ones), solved once per load; needs 2 stored versions, the current plan is drawn as the last point "Now"; up to 8 milestones (the ones that moved most).
- Step 3 follow-ups: dashChat aliases for the four forms (test:dashboard-agent 152, 5 evalset cases); cost and cash bridges checked on an F34 actual-cost archive and F64 tranches (test:dash-data 199). No code change was needed in the bridges.
- Step 3: message titles (R1, e.g. "Finish moved +12 wd") are left to step 4 (grammar); the tiles use the widget title.

- Step 4: every template is 7 tiles (3 KPI, 2 cause, 1 project-kind chart, 1 action table, R12 7-9); the audience changes one KPI (disjoint pools), the kind one chart, so all 300 differ. Data tier is not a count axis: each slot falls back to the first candidate with data that passes the tile rules.
- Step 4: a KPI delta (R9) comes from the baseline series, else a named target (DCMA 100 % "vs guidance", finish slip 0), else the previous time point; a KPI with none of these is not used.
- Step 4: text fit is estimated (12 px, 0.56 em per character, 1200 px board), not measured; the shared-scale part of R8 is not checked.
- Step 4: the A01 gallery (AD-03) and fix-all (AD-12) move to steps 5-7; both modules are on check-dead KEEP until then. What's new AD-04 is marked "soon".

- Step 5/7: plain "make me a dashboard (for the client)" = auto dashboard; 2+ words beyond filler, audience and kind = a question for the model draft (no provider: auto dashboard).
- Step 7: no audience named or remembered -> planner (the A04 "Who reads it?" question is not asked yet; autoDash supports opt.ask). Kind = project.kind if set, plant for a Spider Modes project, else building.
- Step 7: lessons read are kind dash rows { record: { audience, avoid: [form] } }; only audience is written (on Accept). Avoid-form lessons ("you removed the pie twice") are not written yet; step 6 stress lessons (dash:<C>:<cause>) are not read.
- AD-21: "3 different projects" = 3 project codes on which the drafted page passed the gate when the Templates panel was open, counted in localStorage (solvarium.dash.draftPasses.v1); saved as a company template tagged drafted by Skedy.
- AD-12: fix-all fixes form swaps (R3, R4, R6), decoration (R7), bar axis (R8), colours (R2, R5, contrast), duplicates, empty tiles (R11), count and order (R12); R1, R9, R10 and fit need words and stay listed.

- Step 8 (decided overnight by lead, owner to confirm): the source keeps its tile count and order; the R12 count / order rule is reported as "kept from the source", every other gate rule blocks Accept (fix-all tried first).
- Step 8: a KPI needs a reference for its signed delta and the picture's numbers are never used: DCMA = 100 % "vs guidance", else 0 "vs <word from the source title>" / "vs zero"; a baseline series wins.
- Step 8: Accept stays disabled until every binding under 0.6 is answered (the select of catalogue rows of that form).
- Step 8: look score = colour histogram (64 bins) + 8x8 block SSIM between the source at 96x64 and a schematic raster of our board (tile cards + one glyph per form), not a DOM screenshot. On a real screenshot of our own board it gives 0.47, so "100 % same" is about 0.84 overall; structure reaches 1.00. Upgrade: rasterise the real board (html-to-canvas) when owners want pixel parity.
- Step 8: a link is read server-side only (POST /api/recreate/link, signed in): https, public addresses (guard.mjs, every redirect hop), 3 hops, 2 MB, 10 s; HTML goes to the model as its visible words (no look score), an image as an image. Local mode without the API: the link says to paste a screenshot.
- Step 8: vision = provider kind anthropic, or a model name that reads images (gpt-4o/4.1/5, gemini, llava, qwen-vl, pixtral, llama 4, gemma 3 ...); Claude login (CLI) and decision models have none. Pictures are re-encoded through a canvas (JPEG, max 1600 px) before sending; nothing is stored.
- Step 8: AD-84 (test-autodash-ui) consent check lives in `test:dash-recreate-ui`; the PRD file names `test-autodash-recreate.mjs` / fixtures dir are not used (recorded answers are built from our own gated boards in the suite).

## Known failures

None. (test-dash-format-ui flake fixed: Vite HMR reload from other sessions; HMR socket blocked.)

## Next step

Step 6 (stress, autodash-stress). Step 8 done; open from 8: real-board raster for the look score, owner check of the decisions above. Open from 7: the A04 audience question card, avoid-form lessons, reading stress lessons in profileOf.

## Leftovers closed (2026-11-05, autodash-rest)

| Item | State | Evidence |
|---|---|---|
| A04 "Who reads it?" | done | 6de89eaf2: no audience named or remembered -> choice chips (ref kind `say`), Planner first "(default)", answer remembered (dashDoor `remember`). test:dash-gen-ai 48, test:dash-gallery-ui (browser) |
| Avoid-form lessons | done | 6de89eaf2: board save writes `{ dropped: form }` per removed / switched-away form (state/dashboard.js, `formsDropped`); 2 rows = avoided; reply says "you removed it twice". test:dash-auto |
| Stress lessons read | done (reader) | 07897ed6a: profileOf `known` = `dash:<C>:<cause>` rows whose cause holds; autoDash names them. The rows reach the store only when autodash-stress commits stressLessons.js + its App.jsx line (not on main at 07897ed6a) |
| R8 shared scale | done | 74e425f90: same row + form + unit = compared, one value range; failure carries `scale`, fix-all applies it after relayout. 300/300 templates still pass |
| Measured text fit | done | d6ddd6e1c: canvas measureText (OffscreenCanvas or canvas) in the look font at 12 px; Node keeps 0.56 em. All Riverside gallery cards pass in the browser |
| Recreate look score | done | 1b8f08ca7: the recreated page drawn off screen by the board Grid, pageSvg -> image -> 96x64 raster. Real screenshot case: 0.94 (structure 1.00, look 0.79), was 0.84 / 0.47 |
| fillTemplate label | done | 5e56cc574: `templateGen.fillTile(desc, label, opts, ...)` shared by fillTemplate and fillDraft |
| suites.md rows | handed to lead | file held by claude-ifc3d |
| Browser Fix all | done, with a made failure | 0659428a7: no template fails on the demos (probe: construction, j30, j120 0 fails; tiny drag networks fail only R12 count, not fixable), so the browser check breaks a gallery page on purpose and runs the app's fixAll in the page; the Fix all button itself is not clicked |

Decisions (decided overnight by lead, owner to confirm):
- A04: the answer is remembered as soon as it is given (not only on Accept), when no audience was known.
- Avoid: removing or switching a form away twice on a saved page = avoided; a removed page or a new board teaches nothing.
- R8 "compared" = same row, same form, same unit; ranges from Format axis bounds, else the data (bars from zero).
- Look score: the source is compared with our page without its 30 px header band, drawn 1200 px wide.

Next: owner check of the decisions; when stressLessons.js lands, a browser check that a no-baseline project names the C49 lesson.
