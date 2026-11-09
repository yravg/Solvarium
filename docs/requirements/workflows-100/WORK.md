# WORK cluster: everyday collaboration and the agentic / chat way of working (20 workflows)

Traced in `/home/dev/orca/workspaces/yravgSolvarium/wt-lead` (origin/main, b597fa744). Paths below are relative to `app/src/` unless they start with `server/`.
Checked in the built app (dist = main, `vite preview` on 127.0.0.1:33175, API pointed nowhere, so no sign-in, no server model, no Projects server): WORK-01, 02, 03, 04, 07. Screenshots and the script: `<scratch>/wf/WORK/` (00..09 png, check1.mjs). Synthetic files only: `scripts/synth-fixtures.mjs` output (a 150-activity and a 60-activity .xer), plus a hand-made 2-sheet reconciliation workbook and a 1-page PDF letter (`<scratch>/wf/WORK/mkfiles.mjs`).

Caveat for every "checked" block: with no API the Projects store does not save, so after Import Home still reads "No schedule open". On a signed-in server the import may become an open project. The agent answers below come from the rule path (no model connected). That is what a new user gets until they connect a model.

Priority = round(100 * (0.30*F + 0.30*V + 0.20*P + 0.10*A + 0.10*(6-E)) / 5)

---

### WORK-01 Drop the schedule and ask in one step
- Persona: planning engineer / project controls lead; Frequency: daily
- Trigger: a P6 .xer lands in the inbox (the contractor's update, a colleague's draft). They want "Analyze this schedule" answered now, without learning the import flow first.
- Inputs: one P6 .xer (in the owner's case 668 activities; checked with a synthetic 150-activity .xer)
- Steps today in Solvarium: 1. Home tab, drop the .xer on the page (`views/HomeDrop.jsx`). 2. The composer shows the import check card (Primavera P6 XER, Activities 150, Links 217, Data date, Warnings; buttons Use as base for a new schedule / Cancel / Import). 3. Type "Analyze this schedule" and press Send without pressing Import.
- Expected output: a first-look answer about the dropped file (finish, critical path, DCMA flags, top risks) in the thread
- Solvarium today: missing (broken). Evidence: checked, screenshot `02-asked-without-import.png`. Send goes to `agentSend` with the hidden in-memory demo project. The trace reads "Schedule 30 Riverside Depot — new build" while the composer chip says "No schedule" and the page says "No schedule open". "Analyze" matches no pattern (`agent/analysisTools.js:28-49` has no analy[sz]e/review/assess; `agent/agent.js` matchQuery none), so it falls to the help text `state/agentChat.js:219`. What breaks: (a) the file is never imported and the question never sees it; (b) the answer is about a different project than the chip names (the chip says "No schedule", the agent reads the demo), a silent wrong-context answer; (c) the help examples cite demo activities (#Superstructure, #Piling) that are not in the user's file; (d) the import card stays pinned over the reply; (e) "Answer as a document / Download" is offered for the help text (`agent/keyOutputs.js:17` triggers on any text over 400 chars).
- Agentic version: drop + Send = one turn. The file is read and imported as a NEW project (never over the open one) and becomes the turn's context. Skedy names it ("Reading synthetic-b.xer, 150 activities, data date 4 Jan 2027"), runs the first look (`agent/firstLook.js`: critical, health, drag, resources) and answers. Any fix it suggests (open ends, lags) comes as a proposal card with Accept / Reject. If the user wants it as a base or a new version, one chip asks. The claimed `claude-chat-drop` work covers this.
- Scores (1-5): F 5, V 5, P 5, A 5, E 2
- Priority = 98

### WORK-02 Several files in one drop, one question
- Persona: project controls engineer; Frequency: weekly
- Trigger: the monthly pack arrives as a set: the P6 .xer, the revision reconciliation workbook, the client's letter (PDF). The question is about all of them: "Is the movement in the reconciliation explained by the schedule, and does it answer the letter?"
- Inputs: P6 .xer + .xlsx (not a task table) + PDF letter
- Steps today in Solvarium: 1. Home, drop all three files at once. 2. Only the first is read. The other rows say "Not imported. Drop one file at a time." and "Solvarium cannot open .pdf files…". 3. The user has to import the .xer alone; the other two have no place to go.
- Expected output: one answer that cross-references the files, with each file named
- Solvarium today: missing. Evidence: checked, `03-multi-drop.png`. `workspace/logic/homeDrop.js` `takes(i) => i === 0` (first of many, HOM-025), `views/HomeDrop.jsx:34-37`. `io/uploadGuard.js:15-23` has no pdf / docx in SIGNATURE. Server turns send `attachments: []` (`views/HomeComposer.jsx:110`), although `server/chat/routes.mjs:106,123` already accepts and limits attachments. What breaks: a multi-file drop silently loses all but one file. The note and the progress row ("1 of 3 read") give the facts, but no next step ("attach as context?").
- Agentic version: every dropped file becomes a chip in the composer, typed by role: schedule (import / compare), workbook (context), document (context). Skedy says what it read from each ("Summary sheet: finish moved 19 cd; Reconciliation: 4 rows; letter: 14-day deadline from 3 Feb"). The answer cites file + sheet / page. Edits only as proposals with Accept / Reject.
- Scores (1-5): F 4, V 5, P 5, A 5, E 4
- Priority = 88

### WORK-03 Ask any number in plain words
- Persona: planner, PM, owner's rep; Frequency: daily
- Trigger: a call from the PM: "What's our finish now? How many activities are critical? What's the float on the crane erection?"
- Inputs: the open schedule (imported .xer)
- Steps today in Solvarium: 1. Import the .xer (Home, drop, Import). 2. Type the question in the Home composer, Send.
- Expected output: the number, with the activity / date it comes from, in one line
- Solvarium today: partly. Evidence: checked, `08-q1..q3.png`. "What is the total float of SYN0050?" gives "total float is 0d — critical path" (right, `q:float_of`). "What is the project finish date?" gives the catalogue card for Project properties (F23), not the date: the where/how/what wording goes to the catalogue first (`state/agentChat.js:139`). "How many activities are critical?" gives the generic help (`state/agentChat.js:103` skips `count`; the turn ends at help, line 219). What breaks: the most common questions (finish date, count of critical) get a menu or a help list, not a number. The help examples for an imported XER are the PSPLIB ones, "#J5", "#J14" (`state/agentChat.js:76`), ids that are not in the file. After Import the composer chip still says "No schedule" while the trace says "Schedule 150 SYNTHETIC_PROJECT_22", so the user cannot tell what is being read.
- Agentic version: any "what / how many / when / which" over schedule fields is answered from the CPM result (`agent/insights.js` facts), with the activity chip and a "show on Gantt" link. A model (when connected) only phrases the answer from those facts (as `agent/firstLook.js` already does). It never invents a number.
- Scores (1-5): F 5, V 4, P 4, A 4, E 2
- Priority = 86

### WORK-04 A workbook that is not a schedule, read as context
- Persona: project controls / cost engineer; Frequency: monthly (per revision)
- Trigger: the revision reconciliation workbook (Summary + Reconciliation sheets: finish movement, items changed with reasons) comes with the revised programme. The user wants it read beside the schedule ("why did the finish move 19 days?"), not imported.
- Inputs: .xlsx without a task table (here: Summary + Reconciliation sheets)
- Steps today in Solvarium: 1. Home, drop the .xlsx. 2. "Choose sheets to import" dialog (Summary ticked). 3. Import sheet. 4. Fails.
- Expected output: an answer that quotes the workbook's numbers and checks them against the schedule
- Solvarium today: missing. Evidence: checked, `04-recon-drop.png`, `05-recon-import-sheet.png`: "synthetic-reconciliation.xlsx was not opened. No task table (Task + Start + End columns) found — connect a model in Settings to let AI map this layout." Then "Use this reconciliation as context: why did the finish move?" gets the help text about the demo project (`06-recon-ask.png`). `io/xlsxAiMap.js` only maps a task layout; `agent/progressAttach.js` (progress return from a sheet) is written but not wired: its hook comment says to call it from `onAgAttach`, and `state/agentChat.js:790` still calls only `importFile`. What breaks: the only reading of an .xlsx is "is it a schedule?". The error sends the user to Settings for AI mapping that would still try to make it a schedule. The sheet picker appears before the user has said what the file is for.
- Agentic version: a workbook that is not a task table is attached as context. Skedy reads its sheets (GridCraft reader, `io/importTemplates.js` grids), says what it found ("Summary: finish 14 Mar to 2 Apr, +19 cd; Reconciliation: 4 rows, 15 d net"), and cross-checks every row id against the open schedule ("SYN0012 duration 10 to 18: matches; SYN0040 deleted: not found"). A progress-return sheet routes to the progress preview (`agent/progressAttach.js`), with Accept / Reject.
- Scores (1-5): F 4, V 4, P 5, A 5, E 3
- Priority = 84

### WORK-05 A letter, MOM or contract clause read as context
- Persona: planner / contracts-facing scheduler; Frequency: weekly
- Trigger: the client's letter or the minutes of meeting say "submit the impacted programme within 14 days". The planner wants the date, the obligation and the activities it touches.
- Inputs: PDF letter (text layer), Word MOM
- Steps today in Solvarium: 1. Drop the PDF on Home: refused ("Solvarium cannot open .pdf files"). 2. The only PDF / Word reading is F127 Field report extract (`workspace/features/F127.js`: PDF text layer, DPR workbooks, MOM Word files), a vessel-report window, not the chat.
- Expected output: "Reply due 17 Feb (14 days from 3 Feb); touches Structure steel activities SYN00xx; float 0 d"
- Solvarium today: missing in chat; partly in a special window. Evidence: `io/uploadGuard.js:15-23` (no pdf), checked in `03-multi-drop.png` (refusal text); readers exist: `io/pdfText.js`, `io/fieldPdf.js`, `io/fieldDocx.js`, `agent/docRisks.js`. What breaks: the readers are there but the chat's drop and Attach (`views/HomeComposer.jsx:182` accept = schedule types only) never reach them.
- Agentic version: drop the letter + "what does this ask of us and by when?" Skedy extracts dates, obligations and named scope with page citations, maps them to activities and offers: a contract notice deadline (F189 / F130 register) and a fragnet proposal. Each is a proposal with Accept / Reject.
- Scores (1-5): F 3, V 4, P 5, A 5, E 3
- Priority = 78

### WORK-06 Compare two files someone sent
- Persona: planner, owner's rep; Frequency: weekly
- Trigger: "Here's our rev 08 and the contractor's rev 08. What's different?" Both files are on the desk, neither is in Solvarium.
- Inputs: two P6 .xer (or .xer + MSP .xml)
- Steps today in Solvarium: 1. Import file A (Home drop, Import). 2. Import file B. 3. Open F36 Comparison and pick "another project". Or save both as versions of one project in Projects, then ask "what changed".
- Expected output: list of added / deleted / changed activities, logic and duration changes, finish movement, new critical items
- Solvarium today: partly. Evidence: `workspace/windows/F36Window.jsx:1-3` (baseline, another project or previous version, over `analysis/forensics/diff.js`). Checked in chat: before import "What changed since the last revision?" answers with the DEMO's rev 06 to rev 07 ("Demo data: not this project", trace on Riverside Depot). After import: "Only one revision (—) is saved, so a diff cannot run. Save a second version in Projects" (`08-q7.png`). What breaks: no "compare these two" from a drop. With no project open, a demo answer reaches the user (it is labelled, but still noise). The diff needs both files saved as versions first.
- Agentic version: drop both + "compare". Skedy imports both as a comparison pair (no project switch), runs the forensic diff and shows the change summary + finish delta + newly critical. "Save contractor's as rev 08b" is a one-click proposal.
- Scores (1-5): F 3, V 5, P 4, A 5, E 3
- Priority = 80

### WORK-07 Weekly status email from the schedule
- Persona: planning engineer reporting to PM / client; Frequency: weekly
- Trigger: Friday: "send me three lines: finish, what slipped, what's next".
- Inputs: the open schedule (and its baseline / last version)
- Steps today in Solvarium: 1. Import or open the schedule. 2. Type "Write an email to the client summarising this week's status", Send.
- Expected output: an email draft (subject, finish vs baseline, critical items, next 2 weeks, asks) to paste into Outlook
- Solvarium today: missing on the rule path, ungrounded on the server path. Evidence: checked, `08-q4.png`: generic help text (no email / letter wording anywhere in `agent/` or `chat/`, grep). With a Models-tab provider connected the model gets grounding (`state/agentChat.js:160` buildGrounding) and could write it, but not checked. A Solvarium-credits or Compare turn sends only the chat history: `chat/homeChat.js:93-97` turnMessages, `views/HomeComposer.jsx:110` `attachments: []`, and `server/chat/routes.mjs:99-110,181` passes `messages` straight to the provider with no system prompt or schedule facts. What breaks: the most natural "turn this into an email" gets a help list. On credits the model would write an email with numbers it never saw, and nothing marks it ungrounded.
- Agentic version: "draft the weekly email" gives a draft built from the facts (finish, delta vs baseline, top 3 slips with reason, next 14 days, open decisions), each number linked to its source. Buttons Copy / Open in mail / Save as note. Tone presets (client, internal). Nothing in the schedule changes, so there is no Accept step; the facts block is shown for checking.
- Scores (1-5): F 5, V 4, P 4, A 5, E 2
- Priority = 88

### WORK-08 Slides for the weekly / monthly meeting
- Persona: planner / project controls; Frequency: weekly to monthly
- Trigger: progress meeting tomorrow: 4-6 slides (milestones, critical path, look-ahead, S-curve, issues).
- Inputs: open schedule, baseline
- Steps today in Solvarium: 1. Open F116 Reports (Report menu): schedule health, DCMA 14 point, vessel campaign, scenario comparison as Word, PDF or PowerPoint. 2. In chat, "Make a slide for the weekly meeting" gives the help text (checked, `08-q5.png`).
- Expected output: a .pptx with title, milestone table, Gantt snapshot of critical path, look-ahead, issues
- Solvarium today: partly. Evidence: `workspace/features/F116.js` (report types), `io/pptxWrite.js`, F159 Export center; no weekly status deck type; the chat route is missing (checked). What breaks: a pptx writer exists but there is no "status deck" content and no way to ask for one.
- Agentic version: "make 5 slides for tomorrow's progress meeting" gives a preview of the slide list (user ticks / reorders) and then a .pptx through `io/pptxWrite.js`. Charts come from the same facts as WORK-07.
- Scores (1-5): F 4, V 4, P 3, A 4, E 3
- Priority = 74

### WORK-09 Submit the schedule back in P6 format
- Persona: planner (contractor side); Frequency: per revision (monthly)
- Trigger: contract requires the native P6 .xer with each submission; the client's planner will open it in P6.
- Inputs: the Solvarium schedule (originally imported from .xer)
- Steps today in Solvarium: 1. File > Export (Home File ribbon "Export", F12 Export dialog). 2. Choose XER (or P6 XML / MSP XML), read the fidelity report (errors block), write, round-trip check. 3. In chat, "Export this schedule to XER" gives the help text (checked, `08-q6.png`); only "Export schedule summary PDF" exists as a chat command.
- Expected output: .xer that opens in P6 with the same dates, codes, UDFs, calendars
- Solvarium today: works (dialog), missing (chat). Evidence: `workspace/windows/F12Window.jsx:1-2` (fidelity report before writing, round-trip check), `io/xerExport.js:96` roundTripCheck, `views/ExportP6Dialog.jsx`, suites `test:xer`, `test:xer-export`. What breaks: chat cannot hand off to Export, not even with an Open chip.
- Agentic version: "send the client the XER" opens F12 pre-set to XER with the fidelity report summarised in the thread ("2 warnings: 1 calendar exception not representable"). Write on the user's click.
- Scores (1-5): F 4, V 5, P 2, A 3, E 2
- Priority = 76

### WORK-10 Excel look-ahead for the site team
- Persona: site planner / superintendent; Frequency: weekly
- Trigger: foremen want a 3-week look-ahead in Excel (they do not open scheduling tools), filtered to their area.
- Inputs: open schedule
- Steps today in Solvarium: 1. Ask "Show me #Piling activities for next month" (preset `agent/presets.js:11`, `agent/lookaheadChat.js`). 2. Export the table: F12 "table exports of what is on screen" or F47 2D pivot to XLSX / CSV, or F188 to a Google Sheet.
- Expected output: .xlsx with ID, name, start, finish, area, crew, float, blank columns for progress
- Solvarium today: partly. Evidence: `agent/lookaheadChat.js`, `workspace/windows/F12Window.jsx:2`, F47 (`workspace/features/F47.js` XLSX / CSV), F188. Not checked in the app. What breaks (from code): the chat look-ahead answer and the Excel export are two separate trips. Excel comes from a screen layout, not from the answer just given.
- Agentic version: "3-week look-ahead for zone A as Excel for the foremen" gives the answer table plus a Download .xlsx built from the same rows, with a progress-return column. That sheet, sent back later, goes through `agent/progressAttach.js` (closes the loop with UPDATE).
- Scores (1-5): F 5, V 3, P 2, A 3, E 2
- Priority = 70

### WORK-11 Print the Gantt to PDF for a submission or the wall
- Persona: planner; Frequency: monthly
- Trigger: the A3 / A1 Gantt with title block, legend, data date line, for the monthly report or the site office.
- Inputs: open schedule, a layout
- Steps today in Solvarium: File > Print preview (Home File ribbon), F47 report templates, period grids, print preview & page setup; F65 Publish (A3 / A1 pages).
- Expected output: multi-page PDF, readable at A3, with header / footer / legend
- Solvarium today: partly (not checked in the app). Evidence: `workspace/features/F47.js`, `workspace/features/F65.js` keywords a3 / a1. What breaks: not verified; the chat has no print / PDF Gantt route ("Export schedule summary PDF" is a summary, not the Gantt).
- Agentic version: "PDF of the critical path Gantt, A3 landscape, for the monthly report" opens print preview with that filter / layout / page size set. One Save PDF.
- Scores (1-5): F 4, V 4, P 3, A 2, E 3
- Priority = 70

### WORK-12 Share a read-only view and get notes back
- Persona: planner sharing with PM, client reviewer, subcontractor; Frequency: per revision
- Trigger: "Can you send me something I can open without a licence?" then comments come back by email.
- Inputs: a version of the schedule
- Steps today in Solvarium: 1. Header "Share", or F65 Publish: a self-contained read-only page or offline ZIP (Gantt pages, table, dashboard, notes and progress forms), an optional hosting target. 2. The reviewer's notes by activity id come back and are reviewed before they touch the plan.
- Expected output: a link or file the reviewer opens; their notes back in Solvarium per activity
- Solvarium today: partly (not checked). Evidence: `workspace/windows/F65Window.jsx:1-2` (viewerHtml, publishZip, parseNotes, acceptNotes, applyProposals). What breaks (from code): a full round trip exists, but only inside a window. The chat neither offers it nor reports what came back.
- Agentic version: "share rev 08 with the client for review" makes the read-only page and the link. When notes return, Skedy summarises them ("12 notes, 3 ask for date changes") and turns the date changes into proposals with Accept / Reject.
- Scores (1-5): F 3, V 4, P 3, A 3, E 3
- Priority = 66

### WORK-13 Review round with comments on activities
- Persona: lead planner + discipline engineers; Frequency: weekly during baseline build
- Trigger: before submission each discipline lead comments on their activities (durations, logic) and the planner resolves them.
- Inputs: the draft schedule
- Steps today in Solvarium: F74 Users, access rights, notifications & chat: comments on the schedule per phase, presence, live channel (`workspace/windows/F74Team.jsx:4,94-108`), Team tab (`views/TeamTab.jsx`).
- Expected output: every comment resolved or answered, trail kept
- Solvarium today: partly (not checked; needs the SchedMate server: `workspace/logic/collab.js` collabClient). What breaks (from code): comments live in a team window, not on the Gantt row. Skedy cannot list "open comments on my activities".
- Agentic version: "what comments are still open on Structure?" gives a list with Open chips. "Apply Ahmad's duration comment" gives a proposal with Accept / Reject, and the comment is resolved with a link to the edit.
- Scores (1-5): F 3, V 3, P 3, A 3, E 3
- Priority = 60

### WORK-14 Lead planner approves proposed changes
- Persona: lead planner / planning manager; Frequency: daily during updates
- Trigger: a junior planner (or Skedy) prepared edits; the lead must approve before they hit the master.
- Inputs: pending proposals, change requests
- Steps today in Solvarium: 1. Each Skedy proposal card has Accept / Reject (`state/agentChat.js:367` agentDecide). 2. F54 Control cycle and change control (change request Accept), approval rights from F74 (`workspace/logic/approve.js:1-12` COL-002). 3. Tier gate per caller (`agent/tiers.js`, used at `state/agentChat.js:88-89`).
- Expected output: approved changes applied as one named step, with who / when; rejected ones kept with reason
- Solvarium today: works for one person; partly for two people. Evidence: as above, and F160 Activity log (Undo to here). What breaks (from code): a proposal is accepted by whoever sees it. No "send for approval to the lead" from the chat card.
- Agentic version: Skedy's card gets a "Send for approval" next to Accept. The lead sees a queue ("5 proposals from Dewi, +3 d finish total") and approves or rejects with a reason. The audit shows both names.
- Scores (1-5): F 4, V 4, P 2, A 3, E 2
- Priority = 70

### WORK-15 PM glances at the schedule on a phone
- Persona: PM / owner's rep; Frequency: daily
- Trigger: on the way to site: "are we still on for handover? anything red?"
- Inputs: the open schedule
- Steps today in Solvarium: open `/#tab=mobile` (FEAT-10 phone view).
- Expected output: finish vs baseline, next milestones, critical path, alerts
- Solvarium today: works (read-only). Evidence: checked, `09-mobile.png`, `views/MobileDigest.jsx:1-2`: forecast finish, % complete, critical open, next milestones, critical path, open alerts. What breaks: "Forecast finish 2024-11-20" while the Handover milestone below reads 2024-11-21 (demo). Either a finish-date convention mismatch or a bug: needs a check. No way to ask a question from the phone (no composer). Opens on whatever project is in memory (the demo), with no project picker.
- Agentic version: the digest plus one question box ("what moved since Monday?") with the same grounded answers as WORK-03, and a push digest on change.
- Scores (1-5): F 4, V 3, P 2, A 2, E 2
- Priority = 62

### WORK-16 Hand the schedule over to a colleague
- Persona: planner going on leave / rotating off; Frequency: rare to monthly
- Trigger: "Sandra takes the schedule for two weeks: what did I change, what is open, what did Skedy and I agree?"
- Inputs: the schedule, its versions, chat history, activity log
- Steps today in Solvarium: F160 Activity log (every edit, push, export and scenario, filter, Undo to here, CSV), chat sessions (Home side list, "Fork" on replies, `agent/sessions.js`), Save version notes.
- Expected output: a handover note: changes since last version, open proposals, open questions, next deadlines
- Solvarium today: partly (not checked). Evidence: `workspace/features/F160.js`, `agent/sessions.js`. What breaks (from code): the facts are spread over three places, and nothing writes the note.
- Agentic version: "write my handover for Sandra" gives a note drawn from the log, pending proposals, scenarios and open deadlines. Sandra's first chat opens with it pinned.
- Scores (1-5): F 2, V 4, P 3, A 4, E 3
- Priority = 62

### WORK-17 A P6 user's first week
- Persona: experienced P6 scheduler new to Solvarium; Frequency: per user (first weeks)
- Trigger: they know P6 menus and layouts by heart and want them back.
- Inputs: their .xer, their P6 layout (.plf)
- Steps today in Solvarium: Mode > P6 Mode (P6 menu bar `workspace/p6mode/`), P6 layouts (`io/plf.js`, `io/plfLayout.js`, `workspace/p6bp/layouts.js`), glossary F27 (Spider / P6 / MSP term mapping).
- Expected output: open the .xer, see the familiar Activities layout, use the same menus and shortcuts
- Solvarium today: partly. Evidence: `workspace/p6mode/menu.js:2` TOTALS rows 213: yes 51, partly 132, no 43, none 4 (generated from the P6 25.12 crawl); `CLASH` lists shortcuts that collide (for example Ctrl+E Fill Down vs Quick pin Export). Not checked in the app. What breaks: 43 menu items are missing and 132 only partly there. A P6 user does not know which, until it fails.
- Agentic version: "in P6 I'd do Tools > Level; where is it here?" gives the mapped command, run with a preview. Skedy also answers "what is X in P6 terms" from F27.
- Scores (1-5): F 3, V 4, P 3, A 2, E 4
- Priority = 62

### WORK-18 A Spider Project user moving over
- Persona: Spider Project scheduler (resource-driven, volume lags); Frequency: per user
- Trigger: the company standardises; Spider .sprj / TSV sets must come over without loss.
- Inputs: .sprj, Spider TSV table sets
- Steps today in Solvarium: Mode > Spider Mode (`workspace/spidermode/`), import .sprj (`io/sprj.js`, `io/spider.js`), F13 Spider TSV import / export, F45 interchange fidelity report.
- Expected output: same durations, volume lags, resource-constrained finish as in Spider
- Solvarium today: partly. Evidence: `workspace/spidermode/menu.js:3` TOTALS windows 15 of 17 expected, 8 greyed; suites `test:spider`. Not checked in the app. What breaks (from code): two Spider windows are not mapped and 8 items are greyed.
- Agentic version: drop the .sprj + "does it match Spider?" gives the fidelity report and the RCS finish against the Spider value stored in the file, with a list of what did not carry.
- Scores (1-5): F 2, V 3, P 3, A 2, E 4
- Priority = 50

### WORK-19 Day one: a new user with their own file
- Persona: any new user (planner, PM); Frequency: per user
- Trigger: signed up, has one real .xer, 10 minutes to decide if the app is worth it.
- Inputs: one .xer
- Steps today in Solvarium: Home: "Finish setting up 0 of 5" checklist (connect a model, import, health check, default model, invite), START FROM cards (Import a schedule, Schedule health "Needs a schedule"…), F42 tutorials, F102 What's new tour on the 1km road demo.
- Expected output: within minutes, a useful finding about their own file
- Solvarium today: partly. Evidence: checked, `00-home.png`, `07-imported.png`. After Import the checklist ticks "Import" (1 of 5), but Home still says "No schedule open", the chip says "No schedule", SCHEDULES says "No schedules yet". No first look shows (`views/HomeFirstLook.jsx` needs projActive; in this preview the Projects store is off, see caveat). The status bar shows the project name. "Generate logic with AI" sits greyed in the import report with no reason given. What breaks: the user cannot tell if the file is open, and two cards ("Needs a schedule") stay locked or unclear. The first value moment depends on the server being there.
- Agentic version: first drop = WORK-01: import as a new project, the first look in the thread, three suggested next questions built from the file's own ids (not #J5). The checklist ticks from what happened.
- Scores (1-5): F 3, V 4, P 4, A 4, E 2
- Priority = 74

### WORK-20 "Where is it / how do I" inside the chat
- Persona: any user; Frequency: daily
- Trigger: "how do I set a baseline?", "where are calendars?", "open the resource histogram".
- Inputs: none
- Steps today in Solvarium: type it in the composer. The catalogue (`agent/catalogueApp.js`, HUB-021 / 022) answers where / how / what, with Open chips (`views/HomeComposer.jsx:38-52` OpenChips). Ctrl+K command palette (F28).
- Expected output: the screen opens, or a two-line how-to
- Solvarium today: works for real "where / how" questions (not checked directly). Evidence: `state/agentChat.js:139-141`. What breaks: the catalogue's wide net catches data questions too. "What is the project finish date?" and "What is the total float…" (before the float rule) are read as feature lookups (checked, `08-q1.png`: answers "Project properties (F23)…"). The catalogue must lose to a schedule-data question.
- Agentic version: classify first (data vs how-to vs edit); for how-to open the screen with the right selection ("Baseline set for rev 08? Accept").
- Scores (1-5): F 5, V 3, P 2, A 3, E 2
- Priority = 70

---

## Top 5 of my cluster
1. WORK-01 (98) Drop + ask in one step: the first thing every user does fails silently, and the answer is about the hidden demo project.
2. WORK-02 (88) Several files in one drop: real packs are 2-4 files; today all but the first are dropped, and PDF / Word are refused.
3. WORK-07 (88) Weekly status email: the most common written output. On the rules path it gets the help text; on the credits / Compare path the model sees no schedule facts at all.
4. WORK-03 (86) Ask any number: "finish date?" gets a feature card and "how many critical?" gets the help text. Only per-activity float worked.
5. WORK-04 (84) Workbook as context: a reconciliation or cost workbook can only be imported as a schedule, and fails with advice to connect AI mapping.

## Cross-cutting findings
1. Wrong context, silently. With no project open (or a just-imported, unsaved one) the chip and page say "No schedule" / "No schedule open". Yet `agentSend` reads `this.project` (the in-memory demo, "Riverside Depot") and answers about it, citing demo activities. One source of truth is needed for "which schedule is this turn about", shown on every reply. Seen in WORK-01, 03, 04, 06, 19.
2. Files are only "schedule or error". Every drop / Attach goes to `importFile` (`state/agentChat.js:790`, `views/HomeDrop.jsx:37`); there is no "attach as context" lane. PDF / Word are refused by `io/uploadGuard.js`, although readers exist (`io/pdfText.js`, `io/fieldPdf.js`, `io/fieldDocx.js`, `agent/progressAttach.js` unwired). First-of-many (`homeDrop.js takes`) drops the rest. Hits WORK-02, 04, 05, 06, 10.
3. Server model turns are ungrounded. `views/HomeComposer.jsx:110` sends `attachments: []` and only chat text (`chat/homeChat.js:93`). `server/chat/routes.mjs` adds no system prompt or schedule facts. Credits / Compare answers about "this schedule" cannot be right. Only the Models-tab provider path uses `buildGrounding` (`state/agentChat.js:160`). Hits WORK-03, 07, 08, 16.
4. Routing order loses data questions. "Analyze", "how many critical", "finish date", "email", "slides", "export" fall to the catalogue or to the help text (`state/agentChat.js:103, 139, 219`; `agent/analysisTools.js:28-49` has no analyse / review intent). The help text shows PSPLIB examples (#J5, #J14) for any non-demo file (`state/agentChat.js:76`).
5. Outputs are window-only. Export (F12), PPTX (F116), Publish (F65), Print (F47), Excel tables exist, but the chat has one output command ("Export schedule summary PDF"). No reply can become an email / deck / file except "Answer as a document", which also fires on the help text (`agent/keyOutputs.js:17`).
6. Demo answers leak into real work: before import "What changed since the last revision?" answered with the demo's rev 06 to rev 07 diff (labelled "Demo data: not this project", still confusing). After import it asks the user to save a version in Projects instead of offering to.
7. UX: the import check card stays pinned above the composer after the reply (covers the thread end). The greyed "Generate logic with AI" gives no reason. The mobile digest's forecast finish (20 Nov) and its Handover milestone (21 Nov) disagree on the demo and need a check.
