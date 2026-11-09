# PLAN cluster: building and baselining (20 workflows)

Code traced in `/home/dev/orca/workspaces/yravgSolvarium/wt-lead` (origin/main b597fa744; all paths below are under `app/src/` unless stated otherwise). Checked in the built app (vite preview on port 33171, dist = main b597fa744, no server API, no model connected = "Rules (built-in)") with synthetic files only: `synthetic-a.xer` (60 activities) and `synthetic-b.xer` (150 activities, 217 links) from `app/scripts/synth-fixtures.mjs`, a 9-row CSV activity list, a fake `.mpp` (OLE header), and a minimal PDF. Scripts and screenshots: `<scratch>/wf/PLAN/` (wf1..wf5.mjs, *.png).

Live-check legend: [LIVE] = driven in the built app, screenshot named; [CODE] = traced in code only.

### PLAN-01 First review of a received P6 schedule (drop + ask)
- Persona: planning engineer (contractor or owner's rep); Frequency: weekly
- Trigger: a contractor, subcontractor or the client sends a P6 .xer (for example 668 activities) and the lead wants "a first look by this afternoon": size, logic quality, critical path, finish, red flags.
- Inputs: P6 .xer; often a cover email or a revision reconciliation workbook as context
- Steps today in Solvarium: 1. Home: drop the .xer on "Drop a schedule here or browse" (`home-drop`). 2. A preview card shows (Import / Use as base for a new schedule / Cancel). 3. Type "Analyze this schedule" in the composer, Send. 4. Only works if the user pressed Import first, and even then step 3 returns the help text; the user must know to type "Run DCMA checks", "Show critical path", etc.
- Expected output: a one-page first-review note (size, DCMA result, critical path, finish vs contract, top 5 issues) to send back the same day
- Solvarium today: partly; evidence: [LIVE] A1-dropped.png / A2-asked.png: after drop, without Import, "Analyze this schedule" went to the demo "Riverside Depot - new build" (30 activities) and Skedy answered the generic help ("I can query the schedule or propose edits..."); the preview card said "The open project stays as it is until you press Import." [LIVE] B1-analyze.png: after pressing Import, the same question still routed to tool `help` (T0) on the 150-activity project; `agent/firstLook.js` (first-look answers on open) exists but the composer question is not mapped to it. Drop of a second file: `workspace/logic/homeDrop.js:16` `takes = (i) => i === 0` ([LIVE] H1-two.png: "1 other file was not imported. Drop one file at a time."). What breaks: (a) drop + Send ignores the dropped file (silent wrong target: answers about a project the user never opened); (b) Home still says "No schedule open" and the composer chip "No schedule" after Import (B1-analyze.png), while the status bar says SYNTHETIC_PROJECT_22, so the user cannot tell what Skedy is reading; (c) "Analyze" / "review" / "check this schedule" are not intents; (d) one file per drop, a context workbook cannot ride along (owner's case; being built under coord claim `claude-chat-drop`).
- Agentic version: drop the .xer (plus any context file) and type "Analyze this schedule": Skedy imports it into a new tab as a draft (Import is implied by the question, with an Undo chip), runs first look + DCMA 14 + critical path + finish vs data date, cites each number to its check, and offers next actions as proposals ("Fix 35 open ends" -> Accept / Reject). The context workbook is read as text, never imported as a schedule.
- Scores (1-5): F 5, V 5, P 5, A 5, E 3
- Priority = round(100 * (1.5 + 1.5 + 1.0 + 0.5 + 0.3) / 5) = 96

### PLAN-02 Pre-submission schedule QA (DCMA 14 + housekeeping fixes)
- Persona: planning engineer; Frequency: per revision (before every submission)
- Trigger: baseline or Rev N must be submitted Friday; the client's spec requires DCMA 14 compliance (no open ends, lags under 5 %, high float under 5 %).
- Inputs: the working schedule (P6 .xer or native), client schedule spec
- Steps today in Solvarium: 1. Import the .xer. 2. Composer: "Run DCMA checks". 3. "Fix open ends" -> proposal card -> Accept. 4. Re-run "Run DCMA checks". 5. Validation tab / F85 "SolvaHealth · Health checks (DCMA 14)" for the table; F116 "Reports: Word, PDF and PowerPoint" for the DCMA report.
- Expected output: DCMA 14 table (pass/fail with counts) and a cleaned schedule ready to export
- Solvarium today: works (with UX defects); evidence: [LIVE] B2-dcma.png: "SchedMate health checks (metric set: DCMA 14, score 70/100): 11 pass · 0 warn · 3 fail. FAIL - Missing logic: 35 / 150 (23.3%) ..."; [LIVE] G1/G2/G3: "Fix open ends" proposed 35 links, Accept gave "Applied 35 changes", DCMA re-run "score 90/100 ... 13 pass · 1 fail" (lags 49 / 252). Code: `agent/analysisTools.js` (cleanse / openends keys, `proposeCleanse`), `agent/dcma.js`, suite `test:dcma-strict`. What breaks: (a) at 1440x900 the proposal's Accept / Reject buttons sit under the composer (B3-openends.png; Playwright reported the click intercepted by `home-thr-log`); (b) each open end says "5 candidates, choose one" but the card offers no way to choose, Accept takes the first candidate for all 35; (c) the answer's "Key outputs" chip says "DCMA 11 checks" while the answer says DCMA 14 (A2-asked.png); (d) no "lags" fix: the one remaining FAIL has no repair proposal.
- Agentic version: "Make this schedule DCMA-clean for Friday's submission": Skedy runs the 14 checks, groups the fixes (open ends with the chosen candidate and why, lags to convert, constraints to remove), one proposal per group with a per-row choice, Accept per group, re-runs the checks and drafts the compliance table for the submittal.
- Scores (1-5): F 4, V 5, P 2, A 4, E 2
- Priority = round(100 * (1.2 + 1.5 + 0.4 + 0.4 + 0.4) / 5) = 78

### PLAN-03 Build a schedule from an Excel / CSV activity list
- Persona: planning engineer / subcontractor planner; Frequency: weekly
- Trigger: a subcontractor or the client sends their programme as an Excel list (Activity ID, Name, Duration, Predecessors, WBS), no dates, and it must become a schedule.
- Inputs: .xlsx / .csv activity list with durations and predecessor IDs
- Steps today in Solvarium: 1. Home: drop the .csv / .xlsx. 2. Refused. 3. Workarounds the user must discover: File > "Import wizard" (F16 column mapping) or "Import from text" (adds rows to an already open project only), or connect a model.
- Expected output: a calculated schedule with logic, ready for QA and export to P6
- Solvarium today: partly; evidence: [LIVE] D1-csv.png: "activity-list.csv was not opened. No task table (Task + Start + End columns) found - connect a model in Settings to let AI map this layout. Your open project was not changed." Code: `io/xlsxGantt.js:540` throws `NO_TASK_TABLE` unless Task + Start + End exist; `io/readSchedule.js` `readWorkbook` cascade (gantt -> tasks -> templates); `workspace/logic/importText.js` TARGETS `id, name, dur, snet, preds, res` already maps exactly this layout but only "add / update on the open project"; `workspace/logic/importMapping.js` (F16 step 2 manual mapping). What breaks: the most common planner layout (no dates, durations + predecessors) is refused at the drop, and the error points only to "connect a model", not to the offline Import wizard / Import from text that can read it (dead end, wrong suggested fix).
- Agentic version: drop the list and say "make this a schedule starting 1 March": Skedy recognises ID / Name / Duration / Predecessors by header, shows the mapping with a sample row, runs CPM, lists rows it could not read, and opens it as a new project on Accept.
- Scores (1-5): F 4, V 4, P 5, A 4, E 2
- Priority = round(100 * (1.2 + 1.2 + 1.0 + 0.4 + 0.4) / 5) = 84

### PLAN-04 Subcontractor schedule received as MS Project .mpp
- Persona: planning engineer (main contractor); Frequency: monthly
- Trigger: a subcontractor (MEP, steel, vendor) submits its programme as .mpp; it must be reviewed and later linked into the master.
- Inputs: binary .mpp
- Steps today in Solvarium: 1. Drop the .mpp on Home. 2. Refused. 3. Ask the subcontractor (or own MS Project licence) to save as XML, then drop the .xml.
- Expected output: the subcontract schedule readable, reviewed, ready to merge
- Solvarium today: missing (by design); evidence: [LIVE] E1-mpp.png: "subcontractor.mpp was not opened. Solvarium cannot open .mpp files. Use a P6 .xer or .xml, an MS Project .xml, an .xlsx Gantt, a Spider .json, or an .sm file." Code: `io/uploadGuard.js:36` (IMP-004, "binary MS Project, no reader"); the guard's own message `i18n/en.js:3090` `import.mpp_xml` ("In MS Project use File > Save As > XML Format (.xml)") is better, but the Home drop shows the generic unsupported message instead. `workspace/logic/planlabFeatures.js:74` lists `mpp-reader` as missing (size L). What breaks: no reader; the Home message drops the one useful instruction (Save As XML).
- Agentic version: drop the .mpp, Skedy says plainly it cannot read .mpp yet, gives the two-click Save As XML instruction and drafts the email to the subcontractor asking for XML (or XER); when the .xml arrives it is reviewed as in PLAN-01.
- Scores (1-5): F 3, V 4, P 4, A 3, E 4
- Priority = round(100 * (0.9 + 1.2 + 0.8 + 0.3 + 0.2) / 5) = 68

### PLAN-05 Rebuild a schedule from a PDF Gantt printout
- Persona: owner's rep / planning engineer; Frequency: monthly
- Trigger: the contractor submits only a PDF print of the P6 layout (common in tenders and when native files are withheld); the reviewer needs it as data to check logic and dates.
- Inputs: PDF Gantt (activity table + bars), several pages
- Steps today in Solvarium: 1. Drop the PDF on Home: refused. 2. No path turns a PDF Gantt into activities; the PDF readers that exist read scope text only (New schedule wizard / Schedule Builder).
- Expected output: an activity table (ID, name, dates, durations, float if printed) to compare against the native file or the contract
- Solvarium today: missing; evidence: [LIVE] I1-pdf.png: "Solvarium cannot open .pdf files..." while the drop zone itself shows PDF and PNG file icons (00-home.png, "PDF PNG" art above "Drop a schedule here"). Code: `io/uploadGuard.js:14-22` SIGNATURE has no pdf; `io/pdfText.js` (text only, "no OCR, no images", used by `views/ScheduleBuilder.jsx:43-45` and `workspace/windows/newschedule/seam.js:16-18` for scope answers, never an activity table). What breaks: no PDF-table reader; the drop zone art promises PDF.
- Agentic version: drop the PDF Gantt and ask "turn this into a schedule and tell me what does not add up": Skedy reads the table rows (text layer first, model for scanned pages), shows them in a review grid with page cites, flags dates that do not follow from the printed durations, and opens it as a read-only reference project on Accept.
- Scores (1-5): F 3, V 4, P 5, A 5, E 5
- Priority = round(100 * (0.9 + 1.2 + 1.0 + 0.5 + 0.1) / 5) = 74

### PLAN-06 New schedule from a scope description typed in chat
- Persona: planning engineer / proposal planner; Frequency: per project (tenders: monthly)
- Trigger: a tender or a new award: "we need a level 2 programme for a 3-storey office by tomorrow".
- Inputs: a sentence or paragraph of scope, a start date, maybe a calendar
- Steps today in Solvarium: 1. Composer: "New schedule for a 3 storey office building starting 5 January 2027". 2. Skedy answers with an "Open the Schedule Builder" link. 3. Builder asks project type, location, start date, calendar, milestones, exclusions, detail level (each skippable). 4. Summary, Generate, open as new project or version.
- Expected output: a first-cut logic-linked schedule to refine
- Solvarium today: partly; evidence: [LIVE] F1-new.png, J1-builder.png, K0-stuck.png, K2-generated.png: the Builder asked "What type of project is it?" and "Planned start date? (yyyy-mm-dd)" although the sentence held both; the Summary lists "Start date: not given". Code: `views/ScheduleBuilder.jsx:27` puts the sentence in as the description only; `analysis/newschedule/intent.js:30` `newScheduleIntent(msg)` parses pack, start date and km from exactly this sentence, but has no caller outside its own file (grep), so the F190 wizard's chat door (NS-S9) is not wired; the chat goes to the older Builder. `state/agentChat.js:101` is the routing regex. What breaks: the user's words are re-asked (start date, type); two different "new schedule" tools (Schedule Builder vs F190 "New schedule" wizard, both on Home "Start from": "New schedule" and "Build with Skedy") with no explanation of which to use.
- Agentic version: one sentence -> Skedy pre-fills every answer it can quote from the sentence (start date, type, storeys), asks only what is missing, generates, and shows the result as a proposal (activities, logic, finish) with Accept = open as new project.
- Scores (1-5): F 3, V 4, P 3, A 5, E 2
- Priority = round(100 * (0.9 + 1.2 + 0.6 + 0.5 + 0.4) / 5) = 72

### PLAN-07 New schedule from the company template library
- Persona: planning engineer (contractor with standard programmes); Frequency: per project
- Trigger: a repeat project type (a pipeline spread, a substation, a fit-out floor) where the company keeps a standard template.
- Inputs: company template (P6 project or Excel), project parameters (length, floors, start)
- Steps today in Solvarium: 1. Home "New schedule" (F190) or Schedule Builder "From a template" (`builder-template`). 2. Pick a template, enter parameters. 3. Generate, check, open.
- Expected output: a parameterised schedule from the standard
- Solvarium today: partly; evidence: [CODE] `workspace/logic/templateLib.js` (GEN-006: built-in + "the planner's own, kept in this browser"), `workspace/logic/genSource.js` `instantiateTemplate` (repeat per floor, formulas), `agent/industry/*.js` packs (building, pipeline, power-plant, offshore-oil-gas, ...); `analysis/newschedule/merge.js` merges a dropped file into a template. What breaks: the planner's own templates live in browser storage only (not shared with the team, lost with site data); a company P6 template cannot be dropped in as a template from chat.
- Agentic version: "Start the substation template for 2 transformers, start 1 April" -> Skedy lists matching templates, fills parameters from the sentence, previews counts and finish, Accept opens it; "save this as our template" stores it in the team library.
- Scores (1-5): F 3, V 4, P 2, A 3, E 2
- Priority = round(100 * (0.9 + 1.2 + 0.4 + 0.3 + 0.4) / 5) = 64

### PLAN-08 Durations from a BoQ and productivity norms
- Persona: planning engineer / estimator-planner; Frequency: per project
- Trigger: the tender BoQ is final; durations must come from quantities x norms (m3/day, joints/day), not guesses, and the basis must be shown to the client.
- Inputs: BoQ .xlsx, company norms / productivity book, crew sizes
- Steps today in Solvarium: 1. F186 "BoQ to zones" (scope items, zone sets). 2. F194 "Schedule generator" (methodology, Generate from template with preview). 3. F142 "Rates to the schedule" / F48 "Fragnets & reference books" (productivity book applied with diff preview).
- Expected output: quantity-driven durations with a traceable basis per activity
- Solvarium today: partly; evidence: [CODE] `workspace/features/F186.js`, `F194.js`, `F142.js`, `F48.js`; `analysis/gen/skedy.js` exposes the generator to chat as read-only tools (list / preview / explain) "generating stays a user click". What breaks: four windows in three different categories for one job; no drop-a-BoQ entry from Home or chat; not driven live.
- Agentic version: drop the BoQ + norms workbook, "durations from these quantities, 2 crews per front": Skedy maps BoQ lines to activities, shows quantity / norm / crew / duration per row with the source cell, flags lines with no norm, Accept writes durations and the basis text.
- Scores (1-5): F 2, V 5, P 3, A 4, E 4
- Priority = round(100 * (0.6 + 1.5 + 0.6 + 0.4 + 0.2) / 5) = 66

### PLAN-09 Draft schedule from a scope / ITB PDF document
- Persona: proposal planner; Frequency: per project (tenders)
- Trigger: an invitation to tender PDF (scope of work, key dates, milestones, exclusions) arrives; a tender programme is due with the bid.
- Inputs: ITB / scope of work PDF (text), contract key dates
- Steps today in Solvarium: 1. F190 "New schedule" wizard: drop the PDF, answers are pre-filled with page cites. 2. Or Schedule Builder "PDF" button (`builder-pdf`) turns the PDF text into the description.
- Expected output: tender schedule with milestones traced to the ITB pages
- Solvarium today: partly; evidence: [CODE] `analysis/newschedule/pdf.js` (`pdfToAnswers`: dates, resources, contract, phases, exclusions with page cites; "Never invents"; "rules scan for English text ... no OCR"), `workspace/windows/newschedule/seam.js:16-18`; `io/pdfText.js` `PDF_MAX_PAGES = 60`, `PDF_MAX_CHARS = 24000`. What breaks: Home drop refuses the PDF (I1-pdf.png) so the user must know to open the wizard first; 24 000 characters is a few pages of a real ITB; scanned PDFs give "unreadable".
- Agentic version: drop the ITB PDF on Home, "tender programme from this": Skedy routes it to the wizard, lists what it found with page quotes, asks only the gaps, generates, and the milestones carry their ITB clause.
- Scores (1-5): F 2, V 4, P 3, A 5, E 3
- Priority = round(100 * (0.6 + 1.2 + 0.6 + 0.5 + 0.3) / 5) = 64

### PLAN-10 Set up project calendars (work week, holidays, seasonal)
- Persona: planning engineer; Frequency: per project
- Trigger: new project or new region: 6-day week, public holidays, Ramadan hours, monsoon / winter shutdown, night-shift calendar for a crew.
- Inputs: client holiday list (PDF / email), contract working hours
- Steps today in Solvarium: 1. Favourites rail "Calendars" (`ws-fav-lk-cal`) -> F03 "Calendars" window (weeks and exceptions). 2. Edit by hand. 3. Assign calendars to activities.
- Expected output: correct calendars, durations converted
- Solvarium today: partly; evidence: [CODE] `workspace/features/F03.js`, `workspace/logic/calendarBook.js`, `calShifts.js`. [LIVE] B5-cal.png: "Set a 6-day working week calendar with 1 May 2027 as a holiday" -> tool `help`, generic answer. `agent/intents.js:6` EDIT_KINDS has no calendar edit (only `weather_downtime`, line 20). What breaks: no chat path for calendars; the holiday list cannot be dropped.
- Agentic version: "6-day week, these holidays" + the holiday PDF -> Skedy proposes the calendar (days, exceptions listed with source line) and shows which activities move and by how much; Accept applies and re-solves.
- Scores (1-5): F 3, V 3, P 3, A 3, E 2
- Priority = round(100 * (0.9 + 0.9 + 0.6 + 0.3 + 0.4) / 5) = 62

### PLAN-11 WBS and activity codes to the contract structure
- Persona: planning engineer; Frequency: per project
- Trigger: the contract (Exhibit / schedule spec) prescribes a WBS and coding (area, discipline, phase, responsibility) for every activity.
- Inputs: client WBS / coding dictionary (Excel or PDF), the schedule
- Steps today in Solvarium: 1. F21 "Structures" (WBS / phases, OBS, RBS, MBS). 2. F26 "Bulk editing" to fill codes. 3. Check with filters (F24).
- Expected output: schedule coded to the client dictionary, no uncoded activities
- Solvarium today: partly; evidence: [CODE] `workspace/features/F21.js`, `workspace/logic/structures.js`, `wbsCodes.js`, `bulkEdit.js`. The agent reads WBS and codes as #mentions (`agent/mentions.js`) for edits, but there is no "code these activities" intent. What breaks: coding a few hundred activities is manual; no check "which activities lack an Area code".
- Agentic version: drop the coding dictionary, "code the schedule to this": Skedy proposes a code per activity from name / WBS with a confidence, groups low-confidence rows for review, Accept writes codes; "which activities have no discipline code" answers with a list.
- Scores (1-5): F 3, V 3, P 2, A 3, E 3
- Priority = round(100 * (0.9 + 0.9 + 0.4 + 0.3 + 0.3) / 5) = 56

### PLAN-12 Logic and driving-path review before issue
- Persona: lead planner / reviewer; Frequency: per revision
- Trigger: before the schedule goes out, the lead checks that the critical path makes sense (no path through a submittal, no soft logic driving the finish).
- Inputs: the schedule
- Steps today in Solvarium: 1. Composer: "Show the driving path" / "Show critical path" / "Why is X late?". 2. F191 "Logic review" (soft or hard logic, driving path on the Gantt). 3. F53 "'Why?' trace panel".
- Expected output: a reviewed critical path and a short note of questionable logic
- Solvarium today: works (partly for imports); evidence: [CODE] agent query types `driving_path`, `critical`, `diagnose_late`, `compare_critical` (`agent/agent.js`); `workspace/features/F191.js`; `workspace/logic/logicReview.js`, `whyTrace.js`. [LIVE] B0-imported.png: the import card for a 150-activity / 217-link file says "No usable logic found (many open ends or no longest path)" with a "Generate logic with AI" button styled dark brown on the light theme (hard-coded `#3A2A1A` in `views/ImportPanel.jsx:70`), barely readable and it reads as disabled. What breaks: the banner wording overstates the problem ("no usable logic" when 23 % are open ends); low-contrast action.
- Agentic version: "Is the critical path credible?" -> Skedy walks the driving path, flags soft-logic links, long lags and constraints on it, and proposes each change as a card.
- Scores (1-5): F 4, V 4, P 2, A 3, E 2
- Priority = round(100 * (1.2 + 1.2 + 0.4 + 0.3 + 0.4) / 5) = 70

### PLAN-13 Resource loading, histogram and levelling
- Persona: planning engineer / construction manager; Frequency: per revision
- Trigger: the client asks for a manpower histogram with the baseline, and the peak must fit the camp / available crews.
- Inputs: crew sizes per activity type (Excel), resource limits
- Steps today in Solvarium: 1. F17 "Resource master table", F11 "Assignments grid". 2. F14 "Resource loading" (histograms, overload report). 3. Header "Level now" (AIRL) or F18 options.
- Expected output: loaded schedule, histogram, levelled finish
- Solvarium today: partly; evidence: [CODE] `workspace/features/F11.js`, `F14.js`, `F17.js`, `F18.js`; chat query types `level`, `overload_days`, `resource`, `crew` (`agent/agent.js`); `agent/intents.js:6` `set_resource` edit kind. [LIVE] C6-res.png: "Load resources: 4 welders on all Install activities" -> tool `help`. What breaks: loading resources from plain words fails for a natural phrasing; no "drop the crew sheet" path.
- Agentic version: drop the crew-rate sheet, "load manpower and keep the peak under 120": Skedy proposes assignments per activity, shows the histogram, proposes levelling within the limit with the finish shift, Accept per step.
- Scores (1-5): F 3, V 4, P 3, A 4, E 3
- Priority = round(100 * (0.9 + 1.2 + 0.6 + 0.4 + 0.3) / 5) = 68

### PLAN-14 Cost loading for the baseline cash flow
- Persona: planning engineer with cost engineer; Frequency: per project
- Trigger: the baseline must carry the contract price spread over activities so the client gets the planned S-curve / cash-flow forecast with the baseline submission.
- Inputs: priced BoQ or cost breakdown (Excel), schedule
- Steps today in Solvarium: 1. F32 "Cost components, entries and calculation". 2. F58 "Cost centres". 3. Cash-flow report (`workspace/logic/cashFlowReport.js`).
- Expected output: cost-loaded baseline, planned S-curve and monthly cash flow
- Solvarium today: partly; evidence: [CODE] `workspace/features/F32.js`, `workspace/logic/costModel.js`, `cashFlowReport.js`. No chat intent to spread a price over activities (`agent/` has no cost-loading edit kind in `intents.js:6`). What breaks: spreading a priced BoQ onto activities is manual entry.
- Agentic version: drop the priced BoQ, "cost-load the baseline": Skedy maps each priced line to activities (by WBS / name), shows unmapped money, Accept writes the costs, then shows the S-curve.
- Scores (1-5): F 2, V 4, P 3, A 3, E 3
- Priority = round(100 * (0.6 + 1.2 + 0.6 + 0.3 + 0.3) / 5) = 60

### PLAN-15 Baseline approval package (freeze, export, report)
- Persona: planning engineer; Frequency: per project (and per re-baseline)
- Trigger: the baseline is agreed internally; the package (native .xer, PDF Gantt, DCMA report, narrative) is due to the client in the contractual 30 days.
- Inputs: the final schedule
- Steps today in Solvarium: 1. "Save version" (header pin / File). 2. F05 "Storage, Save as and versions" or F54 "Control cycle and change control" (new baseline). 3. Header Export -> "Primavera P6 .xer". 4. F116 "Reports" for the DCMA report. 5. Print preview for the PDF Gantt.
- Expected output: baseline .xer + PDF Gantt + DCMA report + cover narrative
- Solvarium today: partly; evidence: [LIVE] L1-export.png: header Export menu lists "Primavera P6 .xer", "Primavera P6 XML", "MS Project XML", "Excel Gantt (.xlsx)", ...; the import info card stays open on top of the menu and hides the format labels. [LIVE] C5-baseline.png: "Save this as the baseline" -> tool `help`; [LIVE] C7-xer.png: "Export the schedule to P6 XER" -> tool `help`, although `agent/tiers.js` lists an `export_xer` tool (T3). Code: `workspace/logic/calcBaseline.js`, `io/xerExport.js`, `workspace/features/F116.js`. What breaks: every piece exists but on four screens; nothing in chat assembles the package; the overlapping card hides the export menu.
- Agentic version: "Prepare the baseline submission for the client": Skedy checks DCMA, saves version "Baseline Rev 0", builds the package (xer, PDF Gantt, DCMA report, BoS draft from PLAN-16) and asks Accept before saving the version and before each download / send (T2 / T3).
- Scores (1-5): F 3, V 5, P 3, A 4, E 3
- Priority = round(100 * (0.9 + 1.5 + 0.6 + 0.4 + 0.3) / 5) = 74

### PLAN-16 Basis of schedule / schedule narrative
- Persona: planning engineer; Frequency: per revision
- Trigger: every baseline and most monthly submissions need a basis of schedule (scope, calendars, assumptions, critical path description, float, risks, exclusions); writing it takes a day.
- Inputs: the schedule, contract key dates, assumptions list, previous narrative
- Steps today in Solvarium: 1. Composer: "Write the basis of schedule narrative". 2. Dead end. 3. Partial: "Show schedule assurance" gives a DCMA float narrative (`state/agent.js:241` `buildAssuranceNarrative`).
- Expected output: a Word BoS / narrative document to issue with the schedule
- Solvarium today: missing; evidence: [LIVE] C1-bos.png: the word "narrative" matches the `report` analysis intent (`agent/analysisTools.js:40`), and on a non-demo project the answer is "Save this project as a version in Projects, then run the analyses, before asking for a summary." (`agent/analysisTools.js:257`). "basis of schedule" is not found anywhere in `src/` (grep). The demo project gets a canned "the narrative is ready for review" (`agent/analysisTools.js:94`, DEMO.report), which is not true for the user's file. What breaks: no BoS generator; the reply sends the user to Projects for a task that does not follow from the question.
- Agentic version: "Write the basis of schedule" (optionally drop the contract and last narrative): Skedy drafts the BoS sections from facts it can cite (calendars, activity counts, critical path, float, DCMA, key dates), marks assumptions it could not find as questions, shows the draft for edit, exports to Word on Accept.
- Scores (1-5): F 3, V 5, P 5, A 5, E 3
- Priority = round(100 * (0.9 + 1.5 + 1.0 + 0.5 + 0.3) / 5) = 84

### PLAN-17 Check the schedule against contract key dates and spec
- Persona: planning engineer / owner's rep; Frequency: per revision
- Trigger: before submission: do all contract milestones exist, are they constrained correctly, is the finish inside the completion date, does the schedule meet the spec (max duration, max activities per WBS, calendars)?
- Inputs: contract (milestone table, LDs, schedule spec exhibit), schedule
- Steps today in Solvarium: 1. F189 "Contract" (milestones with LDs, Exhibit C requirements, LD exposure). 2. F130 "Contract dates", F131 "Time to CD", F133 "Exhibit C" (vessel-campaign books).
- Expected output: compliance table (milestone, contract date, forecast, float, LD exposure)
- Solvarium today: partly; evidence: [CODE] `workspace/features/F189.js`, `workspace/windows/contract/ExhibitC.jsx:19` (fields `dataDateRule`, `floatOwner`, `nativeFormat` ...); F130-F133 are built for the offshore vessel workbooks (`category control`, "XLG" stories). No chat intent reads the contract. Not driven live. What breaks: contract data must be typed into F189; nothing ties a dropped contract PDF to the milestones.
- Agentic version: drop the contract PDF, "check the schedule against the contract": Skedy extracts milestones and dates with clause cites, matches them to schedule milestones, lists missing / late ones and LD exposure, proposes adding missing milestones (Accept).
- Scores (1-5): F 2, V 5, P 3, A 4, E 3
- Priority = round(100 * (0.6 + 1.5 + 0.6 + 0.4 + 0.3) / 5) = 68

### PLAN-18 Merge subcontractor schedules into the master
- Persona: planning engineer (main contractor / EPC integrator); Frequency: monthly
- Trigger: three subcontractors' programmes (civil, mechanical, E&I) must be integrated into the EPC master with interface links.
- Inputs: several .xer / .xml files plus the master
- Steps today in Solvarium: 1. Open the master. 2. F21 "Structures" phases: copy a project as a phase / insert a project as a phase (`PROJINSPROJASPHASE`). 3. Draw interface links by hand. 4. Repeat per file (Home takes one file per drop).
- Expected output: integrated master with interface milestones and links
- Solvarium today: partly; evidence: [CODE] `workspace/logic/phaseOps.js:58` `insertProjectAsPhase`, `workspace/logic/cmdRef.js:101`; `analysis/newschedule/merge.js` merges a file into a template (match by id or WBS + name, "no fuzzy name matching"). [LIVE] H1-two.png: two files dropped -> one imported. What breaks: no multi-file drop, no interface detection, merge is a command not a guided flow.
- Agentic version: drop master + 3 sub files, "integrate these into the master": Skedy adds each as a phase, proposes interface links between matching hand-over milestones (with the reason), flags ID clashes, Accept per file.
- Scores (1-5): F 2, V 4, P 4, A 4, E 3
- Priority = round(100 * (0.6 + 1.2 + 0.8 + 0.4 + 0.3) / 5) = 66

### PLAN-19 Answer the client's review comments on a baseline submission
- Persona: planning engineer; Frequency: per revision (baselines often go 2-4 rounds)
- Trigger: the client returns the baseline "Approved with comments" / "Revise and resubmit" with a comment register (Excel or PDF: comment, activity, required action); a revised schedule and a response sheet are due in 14 days.
- Inputs: comment register (Excel / PDF), submitted schedule
- Steps today in Solvarium: 1. Read each comment. 2. Make edits by hand or one chat edit at a time. 3. Write the responses in Excel outside Solvarium.
- Expected output: Rev B schedule + comment response sheet (comment, action taken, activity IDs)
- Solvarium today: missing; evidence: [CODE] grep for comment register / review comments in `src/` finds nothing schedule-related (only F50 "Review translations" and offshore plv modules). Chat edits exist one at a time (`agent/intents.js` EDIT_KINDS). What breaks: no way to bring a comment register in, no response sheet.
- Agentic version: drop the comment register: Skedy turns each comment into a proposed edit or a reply (logic, duration, coding, "no change: reason"), Accept per comment, then writes the response sheet with the activity IDs and saves Rev B.
- Scores (1-5): F 2, V 4, P 5, A 5, E 4
- Priority = round(100 * (0.6 + 1.2 + 1.0 + 0.5 + 0.2) / 5) = 70

### PLAN-20 Round-trip check before handing a file back to P6
- Persona: planning engineer; Frequency: per revision
- Trigger: the client works in P6; whatever Solvarium changed must import cleanly (codes, calendars, UDFs, relationships) without losing data.
- Inputs: original .xer, edited schedule
- Steps today in Solvarium: 1. Header Export -> "Primavera P6 .xer". 2. F45 "Interchange fidelity" report. 3. Import the exported file back to compare.
- Expected output: a clean .xer and a list of what changed / what could not be carried
- Solvarium today: works; evidence: [CODE] `io/xerExport.js`, `io/xer.js` `writeXER`, `io/xerUdf.js`, `workspace/features/F45.js`, `workspace/logic/fidelity.js`; suite `test:xer`; recent commit 59f25acac "zero-duration tasks keep their finish dates through an XER round trip". [LIVE] L1-export.png menu present. What breaks: the fidelity report is a separate window; no "what will P6 see different" summary at export time; export not reachable from chat (C7-xer.png).
- Agentic version: "Export for the client's P6 and tell me what changed": Skedy diffs against the imported original, lists changed activities / links / calendars, warns on anything not carried, then offers the download (T3, Accept).
- Scores (1-5): F 3, V 4, P 2, A 2, E 2
- Priority = round(100 * (0.9 + 1.2 + 0.4 + 0.2 + 0.4) / 5) = 62

## Ranking (PLAN)
96 PLAN-01 · 84 PLAN-03 · 84 PLAN-16 · 78 PLAN-02 · 74 PLAN-05 · 74 PLAN-15 · 72 PLAN-06 · 70 PLAN-12 · 70 PLAN-19 · 68 PLAN-04 · 68 PLAN-13 · 68 PLAN-17 · 66 PLAN-08 · 66 PLAN-18 · 64 PLAN-07 · 64 PLAN-09 · 62 PLAN-10 · 62 PLAN-20 · 60 PLAN-14 · 56 PLAN-11

## Top 5 of my cluster
1. PLAN-01 (96): drop a P6 file + "Analyze this schedule" is the first thing every planner does. Today the question ignores the dropped file, answers about the demo, and even after Import "analyze" only gets the help text.
2. PLAN-03 (84): an Excel / CSV list with ID, Name, Duration and Predecessors (the most common subcontractor format) is refused at the drop with "connect a model". The offline mapper (Import wizard / Import from text) that could read it is never offered.
3. PLAN-16 (84): every baseline and revision needs a basis of schedule. Asking for one sends the user to "Save a version in Projects", and the demo gets a canned "narrative is ready" line.
4. PLAN-02 (78): DCMA plus "Fix open ends" with Accept really works (score 70 -> 90 live). It is held back by the Accept button sitting under the composer, the "5 candidates, choose one" text with no way to choose, no fix for lags, and "DCMA 11" vs "DCMA 14" labels.
5. PLAN-15 (74, tied with PLAN-05; chosen for its higher Value): the baseline package. Save version, export .xer, the reports and print are spread over four screens, and "save as baseline" / "export to XER" in chat get the help text although `export_xer` is in `agent/tiers.js`. PLAN-05 (PDF Gantt, missing) has the same score.

## Cross-cutting findings
- Chat context does not follow the file. Before Import the question goes to whatever project is open (here the demo). After Import, Home still says "No schedule open" and the composer chip "No schedule" while the status bar names the imported project (A2, B1). The user cannot see what Skedy is reading.
- Free phrasing falls back to the help text. "Analyze", "save as baseline", "export to XER", "set a calendar" and "load resources" all route to tool `help`, which repeats the same example list. The tools exist (DCMA, cleanse, export_xer tier, set_resource, calendars window) but the words do not reach them, and no connected model is the default.
- One file per drop (`homeDrop.js:16`). Merging, reading context next to a schedule and answering comments all need several files at once (claimed by `claude-chat-drop` for the Home part).
- Drop errors are dead ends. The CSV error points only to "connect a model" and skips the offline Import wizard. The `.mpp` error leaves out the Save As XML step the guard's own string holds. The drop zone art shows PDF and PNG icons but both formats are refused.
- Two "new schedule" doors (Schedule Builder via chat and "Build with Skedy" vs the F190 "New schedule" wizard). The wizard's chat parser `newScheduleIntent` has no caller, and the Builder asks again for facts the sentence already gave.
- Layering: the proposal's Accept / Reject buttons sit under the composer at 1440x900. The import info card stays on top of the Export menu and the chat. The "Suggested layout" toast covers the bottom right of every screen.
- Demo leakage: `agent/analysisTools.js` DEMO answers (canned narrative, P80, crash) are fine for the demo. But the open project before any import is the demo itself, so a new user's first answers are about Riverside, not their file.
- Output side missing for planners: no basis of schedule, no comment-response sheet, no one-step submission package. The schedule math is strong, but the documents that get handed in are not there.
