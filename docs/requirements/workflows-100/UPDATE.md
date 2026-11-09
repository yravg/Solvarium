# UPDATE cluster: progress and update cycle (20 workflows)

Code traced in `/home/dev/orca/workspaces/yravgSolvarium/wt-lead` (origin/main b597fa744); paths below are relative to `app/src/`.
Built app checked on `vite preview` port 33172 (dist = current main, no server API, no model connected, so Skedy runs in **Rules** mode, the default for a new user).
Synthetic files only (made by `wf/UPDATE/mkfiles.mjs`): a made-up 11-activity pump station as two XER revisions (rev 01 data date 2025-01-06, rev 02 data date 2025-02-03 with 4 progressed activities and two longer durations), and a site progress return as `.xlsx` and `.csv`. Screenshots are in `wf/UPDATE/*.png`; the Playwright scripts are `wf/UPDATE/flowA..D.mjs`.

Browser path used: Projects import (`project-import-input`) rev 01 → import rev 02 → "Same project as one in your library? … Attach as Update 2" → Home composer questions → header Search to open windows.

---

### UPDATE-01 Monthly P6 update arrives: what changed since last month
- Persona: planning engineer (contractor) or owner's scheduler; Frequency: monthly (weekly on fast jobs)
- Trigger: the month-end update XER (rev N) is exported from P6; the PM asks "what changed and why did the finish move" before the update meeting.
- Inputs: P6 .xer rev N, the rev N-1 already in the library (or a second .xer dropped at the same time)
- Steps today in Solvarium: 1. Projects → import rev N-1 (it becomes Update 1). 2. Import rev N; the prompt "Same project as one in your library? … Attach as Update 2" appears; press **Attach as Update 2**. 3. Home composer: "What changed since the last update?". 4. "Why did the finish move?". 5. For detail: Forensics · Compare (or F36 Comparison) with the two versions; Forensics Compare can also load two files (`views/analysis/forensics/Compare.jsx:230`).
- Expected output: one-page change summary (finish move in working days, activities added / deleted, duration / logic / actual changes, critical path change), with the driver of the finish move named.
- Solvarium today: partly; evidence: parent detection `state/projects.js` `projFromImport` / `projParentChoose` (works: "Attach as Update 2" seen, screenshot `B2-proj-rev02`); chat intent `diff` `agent/analysisTools.js:37`; first import stored without a data date `state/projects.js:185` → `projects/store.js:282,300` `cutoff_date: body.cutoff_date || isoToday()`; screenshots `B4-ask-changed.png`, B5. What breaks: (a) **version order is inverted**: Update 1 (rev 01) is stored with today's date (library card "data date 2026-11-09") while Update 2 gets its file data date (2025-02-03), so every revision-ordered screen reads rev 02 as the older one: the chat answers "Update 2 → Update 1: 39 changes (0 red flags): 23 outputs, 10 inputs…", i.e. backwards; (b) the answer is a category count, not planner English: no finish move, no "why", and it lists every activity id (P1000…P1090) as matches; (c) "Why did the finish move?" falls to the generic help ("Double the duration of #J5…", ids that do not exist in this project); (d) the Home drop + ask in one step does not exist yet (owner's case, claim `claude-chat-drop`): dropping rev N on Home and typing a question without pressing Import talks about the old project; Home import never files the schedule in the library ("Save version" → "Open a saved project first (Projects tab)", `B2-save-version` toast), so the planner must know to use Projects import to get a version chain; (e) only one file per drop, so "compare these two XERs" cannot be one step from chat.
- Agentic version: drop rev N (or rev N and rev N-1 together) + "what changed since last month?". The agent files rev N as Update N of the matching project (shows the ID-overlap match as an Accept / Reject card), dates the version by the file's data date, runs the diff in the right direction plus `agent/update/periodUpdate.js` `runUpdate` (finish move vs previous and baseline, critical added / dropped, out-of-sequence), and answers in five lines: finish moved +X wd, driven by Y; N durations up; M logic changes; critical path now goes through Z. Chips open Compare filtered to the red flags.
- Scores (1-5): F 4, V 5, P 5, A 5, E 3
- Priority = round(100 * (0.30*4 + 0.30*5 + 0.20*5 + 0.10*5 + 0.10*3) / 5) = **90**

### UPDATE-02 Weekly progress from the site Excel sheet
- Persona: site planner / planning engineer; Frequency: weekly
- Trigger: Friday afternoon the discipline engineers send back the progress sheet (activity id, % complete, actual start / finish, remaining days); the update must be in before Monday's meeting.
- Inputs: site progress `.xlsx` (one sheet, header row, ids matching the schedule), sometimes `.csv`; the open schedule.
- Steps today in Solvarium: 1. Open the project (Update N). 2. Attach the sheet with the composer's paperclip (`home-cmp-file`) → fails. 3. Fallback A: type or paste the rows into chat: "record progress as of 03/02/2025: P1020 90%, P1030 started 31/01/2025, P1060 50%" → preview; then retype the same text starting with "commit progress …". Fallback B: Projects → Portfolio → **↓ Return template** / **⬆ Import return** (CSV only). Fallback C: F34 Performance input (yellow cells, one by one) then Apply.
- Expected output: the schedule statused at the new data date, refusals listed, the finish movement, saved as Update N+1.
- Solvarium today: partly; evidence: the progress-sheet reader exists but is not wired: `agent/progressAttach.js:7-10` ("Hook point (coordinator): in state/agentChat.js agentVals, onAgAttach, before importFile") while `state/agentChat.js:790` `onAgAttach` sends every file to `importFile(f, { preview: true })`; only `cpa/progress.js` (WebMCP add-in) calls it. Portfolio return input `views/analysis/projects/Portfolio.jsx:474` `accept=".csv,.txt"`. Typed path `agent/analysisLive.js:179` `parseProgress`, `:209` `progressAnswer`, `:236` `progressLive`. Screenshots `C1-attach-xlsx.png`, `C2-progress-preview.png`, `C3-progress-commit.png`. What breaks: (a) the attached `.xlsx` gives "site-progress-wk05.xlsx was not opened · No task table (Task + Start + End columns) found — connect a model in Settings to let AI map this layout" (same failure class as the owner's reconciliation workbook): a progress sheet is treated as a schedule import; (b) the typed preview works and is good (8 changes on 3 activities, "Finish 18/04/2025 → 14/04/2025 (−4 d)", data date line), but the apply is a second typed command with the same rows ("Say 'commit progress …' with the same rows"), not an Accept button on the preview card; (c) the 90 % on P1020 shows only as "remain 5 → 1", the % itself is not in the change list; (d) the commit is an undo step on the open version, not a new version Update N+1, so the next "what changed" has nothing to compare unless the planner saves a version by hand; (e) the Portfolio return refuses `.xlsx`, which is what sites send.
- Agentic version: drop the sheet + "update progress as of Friday". The agent recognises a progress return (id + % / actual columns, no duration or predecessor column; `progressFromAttachment` already does this), maps columns (shows the mapping), previews per activity with refusals ("P1999 not in schedule", "actual finish after data date"), lists "not reported but due", shows the finish move, and one **Accept** saves Update N+1 at the new data date; **Reject** leaves the schedule untouched.
- Scores (1-5): F 5, V 5, P 5, A 5, E 2
- Priority = round(100 * (0.30*5 + 0.30*5 + 0.20*5 + 0.10*5 + 0.10*4) / 5) = **98**

### UPDATE-03 Three-week look-ahead for the site coordination meeting
- Persona: site planner / construction manager; Frequency: weekly
- Trigger: Monday site meeting; the foremen need what starts, runs or finishes in the next 3 weeks from the data date, by area or crew, on one printed page.
- Inputs: the statused schedule (after UPDATE-02).
- Steps today in Solvarium: 1. Chat "3-week look-ahead" → generic help. 2. Chat "Show me activities for next month" (preset "Next-month lookahead") → a list. 3. Real path: Filters (filter builder) with a look-ahead rule, then export. 4. Header Search "Look-ahead" opens Exhibit C (F133, a vessel contract 60-day look-ahead), not the generic one.
- Expected output: look-ahead table or bar sheet (A3 / A4 PDF or Excel), grouped by WBS / area, with critical and near-critical flagged.
- Solvarium today: partly; evidence: chat module `agent/lookaheadChat.js:2-3` is written but its hook is still a comment (no caller: `grep lookaheadReply` finds only the file itself); `agent/agent.js:1262` `activitiesInMonth` window = `30 * monthOffset` days **from project start**; filter rule `workspace/logic/filterBuilder.js:92-94` (data-date based, works); export `workspace/logic/exportCenter.js:36` (look-ahead xlsx is F133 Exhibit C). Screenshots `B6-ask-lookahead.png`, `C4-lookahead2.png`, `C5-nextmonth.png`, `D3-lookahead.png`. What breaks: (a) "Show the 3-week look-ahead" and "look-ahead 3 weeks" both answer the generic help; (b) "next month" answers "4 activities in the next-month window (day 30–60 from project start)": on this file the data date is day 28, so it happens to be close, but on month 14 of a 2-year job it lists month 2; in-progress P1020 is omitted; (c) Search sends "Look-ahead" to a vessel-contract screen (wrong default for a land project).
- Agentic version: "3-week look-ahead for civils, print it" → the agent runs `lookahead()` from the data date (already in `analysis/lookahead/lookahead.js`), groups by WBS, flags critical / near-critical, offers "save as filter" and "export A3 PDF / Excel" chips; read-only, nothing to accept.
- Scores (1-5): F 5, V 4, P 4, A 4, E 2
- Priority = round(100 * (0.30*5 + 0.30*4 + 0.20*4 + 0.10*4 + 0.10*4) / 5) = **86**

### UPDATE-04 Monthly update narrative (basis of update)
- Persona: planning engineer / project controls lead; Frequency: monthly
- Trigger: the contract requires a schedule narrative with each monthly update submission: progress this period, critical path, variances, delays and their causes, look-ahead, changes made to logic / durations.
- Inputs: Update N and N-1 (and baseline), progress notes, delay notices.
- Steps today in Solvarium: 1. Chat "Write the monthly update narrative". 2. Reports · Pack (the narrative records, `analysis/reports/narrativeStore.js`) after running each analysis module by hand.
- Expected output: 2-4 page narrative (Word / PDF) with tables, every number traceable to the update.
- Solvarium today: partly; evidence: intent `report` `agent/analysisTools.js:41` (matches "narrative"); narrative store `analysis/reports/narrativeStore.js` (draft / reviewed / issued); period explanation engine exists but is only used by the development shelf `agent/update/periodUpdate.js:61` `runUpdate` → callers `projects/devFolder.js:60`, `analysis/contract/exposure.js:12`. Screenshot `B8-ask-narrative.png`. What breaks: the chat answers "Nothing is saved yet for the pack. no analyses; not run: Monte Carlo, Half-step, TIA, Trend, Milestones, Cleanse, EoT register, Benchmark." A dead end: it lists eight modules to run first and drafts nothing, although the update comparison and the progress are already known.
- Agentic version: "write this month's narrative" → the agent runs `runUpdate` (baseline, previous, current), the diff, the look-ahead and the DCMA read, drafts the narrative in the house sections with every number cited (version + data date), asks only what it cannot know ("cause of the 6-day pump delivery slip?"), and offers Accept to save it as a draft narrative on Update N, then Export Word / PDF.
- Scores (1-5): F 4, V 5, P 5, A 5, E 3
- Priority = round(100 * (0.30*4 + 0.30*5 + 0.20*5 + 0.10*5 + 0.10*3) / 5) = **90**

### UPDATE-05 Variance against the baseline: which activities slipped
- Persona: planning engineer / project controls; Frequency: monthly
- Trigger: the client's monthly report template asks for start / finish variance against the approved baseline and the list of slipped activities.
- Inputs: baseline version (Update 1 / BL), current update.
- Steps today in Solvarium: 1. Chat "Which activities slipped against the baseline?". 2. Header Search → "As-planned vs as-built" (F112) → pick Baseline → table, Slipped only, Markdown export.
- Expected output: variance table (planned vs actual / forecast start, finish, duration, variance wd), top slips chart, Excel.
- Solvarium today: partly (logic present, result wrong on imported revisions); evidence: `workspace/windows/F112Window.jsx` + `analysis/forensics/asBuilt.js:14` `asPlannedAsBuilt`; screenshot `D1-f112.png`, chat `B7-ask-slip.png`. What breaks: (a) chat → generic help; (b) F112 defaults **Baseline (as planned) = Update 2** (the newer file) because of the inverted version dates (UPDATE-01 root cause); the table then shows rev 01 dates as "as-built", every row "forecast", COMPLETION "−10 wd" (ahead) while the job is actually 10 wd late, P1010 "as-built finish 2025-01-10" although rev 02 holds an actual finish of 2025-01-14. A planner who does not notice the picker would report the project 10 days ahead. (c) The import summary popover (XER card) stays open on top of the window.
- Agentic version: "which activities slipped against the baseline, top 10, as Excel" → agent uses the version flagged Baseline (asks if none), answers with the finish variance and the top slips with their drivers, chips: open F112 filtered "Slipped only", export xlsx.
- Scores (1-5): F 4, V 5, P 5, A 4, E 2
- Priority = round(100 * (0.30*4 + 0.30*5 + 0.20*5 + 0.10*4 + 0.10*4) / 5) = **90**

### UPDATE-06 Move the data date and reschedule (retained logic vs progress override)
- Persona: planning engineer; Frequency: weekly / monthly
- Trigger: status date reached; P6 users expect F9 Schedule with a data date and a choice of retained logic / progress override.
- Inputs: the progressed schedule.
- Steps today in Solvarium: 1. F110 Calculation options: progress logic and critical rule (one undo step). 2. Data date comes from the progress commit (chat) or F34 Apply (moves the data date to the period end, saves next version). 3. Status bar shows the day-0 date; no single "data date" field on Home.
- Expected output: rescheduled update at the new data date with remaining work after it.
- Solvarium today: partly; evidence: `workspace/windows/F110Window.jsx` (honoured / display only per option), `analysis/forensics/calcPanel.js:7-11`, `workspace/logic/perfApply.js` (Apply = next version at the new data date), `analysis/progress/dataDate.js` (import warns on missing / early data date). What breaks: the import card prints the data date raw as "2025-02-03T08:00" (copy); the status bar shows "06-Jan-25" (day 0) on an update whose data date is 03-Feb-25, so the date a planner checks first is not the data date; the chat progress meta reads "data date 03/02/2025 → 03/02/2025" (no move shown when the file already carried it).
- Agentic version: "status as of Friday 7 Feb, retained logic" → agent proposes the data date move with the activities that would now show remaining work before the data date (invalid), Accept reschedules as one step.
- Scores (1-5): F 4, V 4, P 3, A 3, E 2
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*3 + 0.10*3 + 0.10*4) / 5) = **74**

### UPDATE-07 Critical path change between updates
- Persona: planning engineer / PM; Frequency: monthly
- Trigger: the update meeting asks "is the critical path still through the slab, or has the pump delivery taken over?"
- Inputs: Update N-1 and N.
- Steps today in Solvarium: 1. Chat "Show critical path" (single version). 2. Compare / Trend volatility (critical entered / left) in Forensics; 3. Home "Skedy's first look".
- Expected output: list of activities that joined / left the critical path, near-critical (≤ 5 wd) watchlist, driving path to completion.
- Solvarium today: partly; evidence: `agent/update/periodUpdate.js:66-67` computes `critical.added / dropped` but is not reachable from the chat; `analysis/forensics/trend.js` (volatility). Screenshot `D1-f112.png` (left panel: Skedy's first look on rev 02). What breaks: on the progressed rev 02 the first look says "Critical path and finish date 0 critical activities (CPM zero float). Project duration 0d, finish 06-Jan-25" and "score 100/100", while CPM makespan is 103 d and the import card says "No usable logic found (many open ends or no longest path)" for a fully linked network (likely because the file carries no P6 float). The first thing a planner sees on an update is wrong.
- Agentic version: "did the critical path change?" → runUpdate answer: joined / left, near-critical, finish driver; chip "show both paths on the Gantt".
- Scores (1-5): F 4, V 4, P 4, A 4, E 2
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*4 + 0.10*4 + 0.10*4) / 5) = **80**

### UPDATE-08 Forecast finish and key milestone table
- Persona: project controls / PM / owner's rep; Frequency: monthly (weekly for the PM)
- Trigger: management report needs contract vs baseline vs forecast for each key milestone and the completion date, with movement since last month.
- Inputs: current update, baseline, contract milestone dates.
- Steps today in Solvarium: 1. Chat "When does #P1100 finish?". 2. F62 Trend · Finish trend; 3. Reports pack "Milestones" module (listed as "not run").
- Expected output: milestone table (contract / baseline / previous / forecast / variance) and a finish-trend line.
- Solvarium today: partly; evidence: F62 `workspace/windows/F62Window.jsx` (finish trend, "Contract date" field), screenshot `D2-trend.png`; first look `D1-f112.png`. What breaks: F62 reads "Baseline: Update 2 (first version)" (inverted order, same root cause), finish trend lists Update 2 19/04/25 above Update 1 05/04/25; the first look prints finish 06-Jan-25 on the update; no single milestone table answer in chat.
- Agentic version: "milestone forecast vs contract for the monthly report" → table with movement arrows and the driver of each moved milestone; Export to the report pack.
- Scores (1-5): F 4, V 5, P 4, A 4, E 2
- Priority = round(100 * (0.30*4 + 0.30*5 + 0.20*4 + 0.10*4 + 0.10*4) / 5) = **86**

### UPDATE-09 Out-of-sequence progress clean-up before resubmission
- Persona: planning engineer; Frequency: per update
- Trigger: the client's reviewer rejects updates with out-of-sequence activities; they must be fixed (logic corrected or progress override justified) before sending.
- Inputs: progressed update.
- Steps today in Solvarium: 1. F111 Out-of-sequence progress: list, count, click to show the pair in the Gantt. 2. Fix the links by hand.
- Expected output: zero (or justified) out-of-sequence list in the submission.
- Solvarium today: works (find) / partly (fix); evidence: `workspace/windows/F111Window.jsx`, `analysis/forensics/oos.js`. What breaks: no proposed fix (e.g. change FS to SS + lag, or record "progress override" note); not offered from the chat or the progress preview.
- Agentic version: "fix out-of-sequence before I submit" → one proposal per pair (link change or justification note), Accept / Reject each.
- Scores (1-5): F 3, V 3, P 2, A 3, E 2
- Priority = round(100 * (0.30*3 + 0.30*3 + 0.20*2 + 0.10*3 + 0.10*4) / 5) = **58**

### UPDATE-10 Owner's rep reviews the contractor's monthly update
- Persona: owner's scheduler / PMC; Frequency: monthly
- Trigger: the contractor submits Update N (XER + narrative PDF); the owner must accept, accept with comments or reject within the contract's review period.
- Inputs: contractor's XER rev N, the accepted rev N-1, the narrative PDF.
- Steps today in Solvarium: 1. Projects → Portfolio → **⬆ Score file** (submittal score against gates). 2. Import as Update N and compare (UPDATE-01). 3. DCMA (Assure). 4. Write the comments letter outside the app.
- Expected output: review comments register / letter (actuals after data date, deleted activities, logic and duration changes not explained, constraint changes, float suppression), status code.
- Solvarium today: partly; evidence: `views/analysis/projects/Portfolio.jsx:368-369` Score file (`.xer,.json,.xlsx,.xlsm,.xml,.p6xml`); DCMA invalid dates `analysis/quality/dcma14.js:82`; diff `analysis/forensics/diff.js`. What breaks: comparison suffers the inverted order (UPDATE-01); the contractor's narrative PDF cannot be read alongside (composer accepts no `.pdf`); no "review comments" output; the findings live on three screens.
- Agentic version: drop XER + narrative PDF + "review this update against last month's" → agent lists findings in a comments register (each with ids and evidence), checks the narrative's claims against the diff ("narrative says no logic changes; 4 links changed"), proposes a status code; Accept turns it into a letter draft.
- Scores (1-5): F 3, V 5, P 4, A 5, E 3
- Priority = round(100 * (0.30*3 + 0.30*5 + 0.20*4 + 0.10*5 + 0.10*3) / 5) = **80**

### UPDATE-11 Progress from daily reports (DPR)
- Persona: site planner; Frequency: daily / weekly
- Trigger: the site sends daily progress reports (PDF or Word) with what was done; actual starts / finishes must be extracted for the weekly update.
- Inputs: DPR PDFs / .docx for the week.
- Steps today in Solvarium: 1. Read the PDFs. 2. Type the progress into the chat (UPDATE-02 fallback A).
- Expected output: actual dates and % per activity with the DPR as evidence.
- Solvarium today: missing (for land projects); evidence: composer accept list has no `.pdf` / `.docx` (`home-cmp-file` accept `.xer,.xlsx,.xlsm,.json,.xml,.p6xml,.sprj,.sm,.txt,.csv`, single file); PDF / Word readers exist only for the vessel XLG workspace `io/fieldPdf.js`, `io/fieldDocx.js` (MOM). What breaks: no way to hand DPRs to Skedy.
- Agentic version: drop 5 DPR PDFs + "pull this week's actuals" → agent extracts "Excavation completed 24/01" style lines, maps to activities (asks when ambiguous), shows the progress preview with the DPR page as source; Accept applies.
- Scores (1-5): F 4, V 4, P 5, A 5, E 4
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*5 + 0.10*5 + 0.10*2) / 5) = **82**

### UPDATE-12 Progress round by discipline: request, chase, collect, accept
- Persona: planning engineer coordinating discipline leads; Frequency: weekly / monthly
- Trigger: cut-off approaching; each discipline lead must return progress for their WBS by a due date.
- Inputs: WBS → discipline map, return template, returned sheets.
- Steps today in Solvarium: 1. Projects → Progress rounds → **New round** (data date, due, WBS → discipline, lead names) → Open round. 2. **Mark sent**, Chase view, **Copy reminder**. 3. Portfolio → **↓ Return template** → leads fill → **⬆ Import return** (pick the lead first) → proposals → accept selected (new version). F67 Measurement round is the Spider-style twin.
- Expected output: all returns in, accepted as Update N+1, chase log.
- Solvarium today: partly; evidence: `views/analysis/projects/ProgressRounds.jsx` (rounds, chase), `analysis/reports/progressStore.js:54,79` `stageReturn` / `acceptProposals`, return input `views/analysis/projects/Portfolio.jsx:474` `accept=".csv,.txt"`, `workspace/logic/measure.js` (CSV / JSON returns). What breaks: returns must be CSV (leads return Excel); the round lives on two screens (Progress rounds for the round, Portfolio for the import); reminders are copied to the clipboard, not sent; "Open a saved project first" if the project came from Home import.
- Agentic version: drop the three returned sheets + "these are this week's returns" → agent matches each file to its lead by WBS, stages proposals per lead, lists who is still missing with a reminder draft, Accept per lead or all.
- Scores (1-5): F 4, V 4, P 4, A 4, E 2
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*4 + 0.10*4 + 0.10*4) / 5) = **80**

### UPDATE-13 Trend over updates (finish trend, BEI, SPI(t), float erosion)
- Persona: project controls; Frequency: monthly
- Trigger: the monthly report needs trend charts over all updates since baseline.
- Inputs: all saved updates.
- Steps today in Solvarium: F62 Trend and variance (Trend table, Variance table, Finish trend, Series per version, Probability trend, Re-create trends, Trend CSV); Forensics · Trend.
- Expected output: trend charts and table for the report.
- Solvarium today: partly; evidence: `workspace/windows/F62Window.jsx`, `analysis/forensics/trend.js`, screenshot `D2-trend.png`. What breaks: with imported revisions the baseline is the newest file ("Baseline: Update 2 (first version)"), so BEI / SPI(t) / float trends are computed backwards; nothing in the window tells the planner the versions are out of date order.
- Agentic version: "trend since baseline for the monthly report" → charts + 3-line reading ("finish slipped 3 of 4 months, BEI 0.82, near-critical float eroding on MEP"), export to report.
- Scores (1-5): F 3, V 4, P 5, A 3, E 2
- Priority = round(100 * (0.30*3 + 0.30*4 + 0.20*5 + 0.10*3 + 0.10*4) / 5) = **76**

### UPDATE-14 Quantity-based progress (installed quantities to % complete)
- Persona: planning engineer with QS; Frequency: weekly / monthly
- Trigger: progress is measured in installed quantities (m3 concrete, t steel, m pipe) from the QS sheet, not by guessing %.
- Inputs: QS quantity sheet (Excel), planned quantities per activity.
- Steps today in Solvarium: F34 Performance input: planned volume per activity, yellow cells volume done / remaining, rules, **Apply** (next version, data date moved, EVA).
- Expected output: % complete from quantities, remaining duration from productivity.
- Solvarium today: partly; evidence: `workspace/windows/F34Window.jsx`, `workspace/logic/perfInput.js:1-15` (volume rules), `workspace/logic/perfApply.js`. What breaks: entry is cell by cell (no Excel paste / import of quantities seen), the window uses Spider vocabulary (Dur. h Spent, Workload) unfamiliar to P6 users; the chat progress path has no quantity form ("P1040 120 of 300 m3").
- Agentic version: drop the QS sheet + "progress from quantities" → agent maps quantity lines to activities, computes %, previews; Accept applies through F34.
- Scores (1-5): F 4, V 4, P 3, A 4, E 3
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*3 + 0.10*4 + 0.10*3) / 5) = **74**

### UPDATE-15 Resubmission after client comments (rev A to rev B)
- Persona: planning engineer; Frequency: per revision
- Trigger: the client returns the update "accepted with comments" (comment sheet / letter); a revised update must answer each comment.
- Inputs: comments sheet / PDF letter, Update N rev A.
- Steps today in Solvarium: edit the schedule by hand or by chat edits (Accept / Reject proposals), save version, compare rev A vs rev B, write the comment response sheet outside.
- Expected output: Update N rev B + comment response sheet (comment, action, changed activities).
- Solvarium today: partly; evidence: chat edits through `normalizeArgs` → `resolveEditIntent` (`agent/agent.js`), compare (`analysis/forensics/diff.js`), no comment register found (`grep -i "comment" workspace/catalog.js` finds only community moderation). What breaks: comments cannot be dropped in (PDF / docx not accepted by the composer); no response sheet.
- Agentic version: drop the comments sheet + "address these" → one proposal per comment (edit or reply-only), Accept / Reject each, then auto-built response sheet citing changed ids.
- Scores (1-5): F 3, V 4, P 4, A 4, E 3
- Priority = round(100 * (0.30*3 + 0.30*4 + 0.20*4 + 0.10*4 + 0.10*3) / 5) = **72**

### UPDATE-16 Send the statused update back to P6
- Persona: planning engineer (client database is P6); Frequency: monthly
- Trigger: the client loads every update into their P6 EPS; the export must carry actuals, remaining durations and the data date.
- Inputs: statused update.
- Steps today in Solvarium: Header **Export** → P6 XER (pre-export validator, DCMA pre-check), round-trip check.
- Expected output: .xer that imports cleanly into P6 with the same dates.
- Solvarium today: works (code); evidence: `io/xerExport.js:2` (writes TASK status, actuals, remaining work and PROJECT data date), `io/xerCheck.js` (pre-export validator), `views/RoundTripCheck.jsx`. Not exercised in the browser here. What breaks: nothing found in code; the risk is the inverted data date of the first imported version (UPDATE-01) leaking into exported version names.
- Agentic version: "export this update for the client's P6" → agent runs the validator, lists what cannot be written exactly, Accept downloads.
- Scores (1-5): F 4, V 5, P 2, A 3, E 2
- Priority = round(100 * (0.30*4 + 0.30*5 + 0.20*2 + 0.10*3 + 0.10*4) / 5) = **76**

### UPDATE-17 Missing progress: activities due but not reported
- Persona: planning engineer; Frequency: weekly
- Trigger: before closing the update, check what should have started or finished by the data date but has no actual.
- Inputs: progressed update.
- Steps today in Solvarium: only inside a typed progress preview ("Not reported but due: …"), DCMA #9 Invalid dates (Assure).
- Expected output: chase list per discipline.
- Solvarium today: partly; evidence: `analysis/progress/status.js:6,111` (`missing`), shown by `agent/analysisLive.js:225`; `analysis/quality/dcma14.js:82`. What breaks: no standalone question ("what should have started but has not?" was not tried in a named intent; the progress intent `agent/analysisTools.js:36` needs "record / update / commit progress"); no link to the chase list in Progress rounds.
- Agentic version: "what is overdue and unreported?" → list by discipline, chip "draft chase messages", feeds UPDATE-12.
- Scores (1-5): F 4, V 4, P 3, A 4, E 1
- Priority = round(100 * (0.30*4 + 0.30*4 + 0.20*3 + 0.10*4 + 0.10*5) / 5) = **78**

### UPDATE-18 Site photos as progress evidence
- Persona: site planner / owner's rep; Frequency: weekly
- Trigger: progress claims must be backed by dated photos; reviewers want the photo next to the % claimed.
- Inputs: site photos (JPG with date), the progress sheet.
- Steps today in Solvarium: none.
- Expected output: % claimed per activity with photo evidence, or a flag where the photo contradicts the claim.
- Solvarium today: missing; evidence: not found (no image accept in the composer; `grep -i photo` finds only vessel / industry text). What breaks: n/a.
- Agentic version: drop photos + sheet → the model reads each photo (vision), suggests the activity and an evidence note, flags doubtful claims; Accept attaches evidence and the %.
- Scores (1-5): F 3, V 3, P 5, A 4, E 5
- Priority = round(100 * (0.30*3 + 0.30*3 + 0.20*5 + 0.10*4 + 0.10*1) / 5) = **66**

### UPDATE-19 Subcontractor's update merged into the master schedule
- Persona: main contractor's planning engineer; Frequency: monthly
- Trigger: the MEP / steel subcontractor sends its own updated programme (MS Project .mpp or Excel); its progress and new dates must be reflected in the master.
- Inputs: subcontractor .mpp / .xlsx, master update.
- Steps today in Solvarium: ask for MS Project XML instead of .mpp; F67 Measurement round sub-file split / merge (CSV / JSON); manual edits.
- Expected output: master update with the subcontractor's actuals and forecast at the interface milestones.
- Solvarium today: partly; evidence: `io/uploadGuard.js:36` (binary .mpp refused with "save as XML" message), `workspace/logic/measure.js` (sub-file split / merge with conflict report). What breaks: .mpp is the common format and is refused; no mapping of subcontractor ids to master ids.
- Agentic version: drop the subcontractor file + "merge the MEP update into the master" → agent maps activities by name / code (asks on ambiguous ones), shows the interface-milestone impact, Accept per change.
- Scores (1-5): F 3, V 4, P 4, A 4, E 4
- Priority = round(100 * (0.30*3 + 0.30*4 + 0.20*4 + 0.10*4 + 0.10*2) / 5) = **70**

### UPDATE-20 Weekly status one-pager for the PM meeting
- Persona: planning engineer for the PM; Frequency: weekly
- Trigger: every Monday the PM wants one page: done last week, starting this week, late starts, finish movement, top 3 concerns.
- Inputs: this week's and last week's update.
- Steps today in Solvarium: combine chat answers (progress preview, next-month list), Reports pack, copy into email.
- Expected output: one-page summary (email text or PDF).
- Solvarium today: partly; evidence: no weekly digest intent (`agent/analysisTools.js:26-48` has `monthly` and `report` only); `analysis/forensics/monthly.js` is monthly-only. What breaks: the same dead ends as UPDATE-03 and UPDATE-04; "Answer as a document / Download" exists per answer, not for a composed summary.
- Agentic version: "weekly one-pager for Monday" → composed from runUpdate (weekly cadence exists: `cadenceDates` in `agent/update/periodUpdate.js:10`), look-ahead and missing progress; Copy as email / PDF.
- Scores (1-5): F 5, V 3, P 4, A 5, E 2
- Priority = round(100 * (0.30*5 + 0.30*3 + 0.20*4 + 0.10*5 + 0.10*4) / 5) = **82**

---

## Top 5 of my cluster
1. **UPDATE-02** Weekly progress from the site Excel sheet (98): every week, and the sheet the site actually sends is refused in chat; the reader (`agent/progressAttach.js`) is written but not hooked.
2. **UPDATE-01** Monthly update: what changed since last month (90): the version chain is dated wrong, so the answer comes back reversed, as category counts, and "why did the finish move" gets the generic help.
3. **UPDATE-04** Monthly update narrative (90): dead end ("Nothing is saved yet for the pack … not run: …"), though `runUpdate` already explains a period.
4. **UPDATE-05** Variance against the baseline (90): F112 defaults to the newer file as baseline and reports a 10 wd late job as 10 wd ahead.
5. **UPDATE-03** Three-week look-ahead (86, tied with UPDATE-08): chat look-ahead module not wired; "next month" counts from project start, not the data date.

## Cross-cutting findings
1. **Imported version dates are inverted (root cause, high severity).** `state/projects.js:185` creates the project from the first imported file without `cutoff_date`, so `projects/store.js:282,300` stamps it with today; later "Attach as Update N" versions get the file data date. Every revision-ordered feature then runs backwards: chat diff ("Update 2 → Update 1"), F112 (baseline = newest; −10 wd shown as ahead), F62 Trend ("Baseline: Update 2 (first version)"), and likely Monthly / TIA / EoT. Fix: pass `meta.dataDate` as `cutoff_date` in `projCreateImported`, as `projVersionFromImport` already does.
2. **Drop + ask cannot take a non-schedule file.** Progress sheets, reconciliation workbooks, DPR PDFs, comment sheets and photos all go to `importFile` (`state/agentChat.js:790`) and fail with "No task table found". Two finished pure modules are not hooked: `agent/progressAttach.js` and `agent/lookaheadChat.js` (hooks still sit in comments). The composer takes one file and no `.pdf` / `.docx` / images (in scope for `claude-chat-drop`).
3. **The update-cycle brain is not reachable from chat.** `agent/update/periodUpdate.js` `runUpdate` (finish move vs previous / baseline, critical joined / left, out-of-sequence) is used only by the development shelf; "why did the finish move", "did the critical path change", "narrative", "slipped vs baseline" all fall to the generic help or a dead end.
4. **Generic help is wrong for the open project.** The fallback suggests "#J5 / #J14" (ids from another dataset) and stamps "Update 2 · dd 2025-01-06" while the open update's data date is 2025-02-03.
5. **Apply is a typed command, not Accept.** The progress preview asks the planner to retype "commit progress …" with the same rows; the commit is an undo step on the open version, not the next version, so the following compare has no version to compare against unless the planner saves one by hand.
6. **Home import is not filed in the library.** After Home → Import, Home still reads "No schedule open", "Schedules: No schedules yet", and **Save version** says "Open a saved project first (Projects tab)". The version chain the update cycle depends on starts only from Projects import.
7. **The first look on a progressed update is wrong.** "0 critical activities … Project duration 0d, finish 06-Jan-25 … score 100/100" next to an import card saying "No usable logic found" for a fully linked 11-activity network with a 103 d CPM makespan.
8. **Small UX defects.** The import summary popover stays over chat and windows; the data date prints raw ("2025-02-03T08:00"); the status bar shows day 0 instead of the data date; header Search "Look-ahead" opens a vessel-contract screen (Exhibit C).
