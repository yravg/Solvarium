# CLAIMS cluster: delay, claims and risk (20 workflows)

Traced in `/home/dev/orca/workspaces/yravgSolvarium/wt-lead` (origin/main b597fa744; paths below are under `app/src/` unless they start with `app/`). Built app checked on 2026-11-09 with `vite preview` on port 33174, synthetic files only: `synthetic-a.xer` (60 activities, from `app/scripts/synth-fixtures.mjs`), a one-page synthetic delay-notice PDF and two synthetic risk-register CSVs. Screenshots and scripts are in `<scratch>/wf/CLAIMS/shots/` and `<scratch>/wf/CLAIMS/run*.mjs`. The server was stopped (PID killed, port free).

Browser runs:
- **run1/run2 (Home composer):** attach file, ask, Import, then ask again.
- **run3 (screens):** TIA, Windows, Contract and Risk · Register.
- **run4 (chat):** Monte Carlo, uncertainty, accelerate, save fragnet, as-built and LD questions.

---

### CLAIMS-01 Drop the update + the delay letter and ask "what EoT do we get?"
- Persona: planning engineer / claims scheduler; Frequency: weekly
- Trigger: A site instruction, late free-issue material or a client RFI reply lands. The PM forwards the letter and asks "how many days can we claim, and by when do we have to notify?"
- Inputs: current P6 update .xer, the event letter / SI as PDF or Word, sometimes the contract's delay clause.
- Steps today in Solvarium: 1. Home, then the composer paperclip (`home-cmp-attach`) or drop the .xer. 2. The preview card shows Import / Use as base for a new schedule / Cancel. 3. Attach the PDF letter. 4. Type the question and press Send.
- Expected output: An entitlement figure in working days and the new completion date, with the event's notice date and deadline, ready to go into a notice letter.
- Solvarium today: missing; evidence:
  - `io/uploadGuard.js:15-23`: SIGNATURE has no pdf/docx. `workspace/logic/homeDrop.js:17` (`takes(i) => i === 0`) imports only the first file of a drop.
  - Browser (shot `01-pdf-attach.png`): the PDF is refused with "Solvarium cannot open .pdf files. Use a P6 .xer …".
  - Browser (shot `03-ask-eot-no-import.png`, run2): asked before Import, Skedy answered about the Riverside demo's "Steel crew (STL): capacity 3/day at £340/day…". That is a different project, while the card says "The open project stays as it is until you press Import".

  What breaks:
  - Three dead ends: the letter cannot be read as context, two files cannot go in at once, and the question goes to the wrong project.
  - After Import, the plain question "How many days of extension of time do we get?" matches the `forensic` regex (`agent/analysisTools.js:39`). It dead-ends with "Save this project as a version in Projects, then run the analyses…" (`analysisTools.js:255-257`).
  - It does not reach the fragnet engine, which can answer (see CLAIMS-02).
  - The composer chip still reads "No schedule" after Import (shot `32-accelerate.png`).
- Agentic version:
  1. Drop the .xer and the PDF together. The agent imports the schedule into a draft version and reads the letter as context: event date, cause, affected work and the clause cited.
  2. It proposes a fragnet (activity, duration, tie-ins to the named activity) as an Accept / Reject card.
  3. On Accept it runs the prospective TIA and answers with entitlement in wd, new completion, critical path change and the notice deadline from the Contract form. Every figure is cited to the letter line or the schedule.
- Scores (1-5): F 4, V 5, P 5, A 5, E 3
- Priority = round(100 * (1.2 + 1.5 + 1.0 + 0.5 + 0.3) / 5) = **90**

### CLAIMS-02 Prospective TIA for one delay event, in plain words
- Persona: planning engineer / delay analyst; Frequency: weekly
- Trigger: An event is known (late drawing, access denied, variation). The contract requires a TIA with the EoT notice detail, usually within 14-28 days.
- Inputs: the last accepted update (.xer), the event facts (date, duration, what it hits).
- Steps today in Solvarium:
  - Chat route: 1. Import the .xer. 2. Type the rigid form `fragnet: late steel delivery, 8 days before SYN0010`.
  - Screen route: 1. Analyse, then SolvaForensic, then TIA (`#tab=tia`). 2. Click ＋ New event and fill in Delay event, Event date, Source document, the fragnet rows, Links and Tie-in points. 3. Click Insert & reschedule.
- Expected output: TIA result: completion delta (wd / cd), float used, the activities that became critical, and an entitlement statement with its assumptions.
- Solvarium today: partly; evidence:
  - The chat fragnet works: `agent/analysisLive.js:113-161` (`fragnetAnswer`), `app/scripts/test-tia.mjs` (`test:tia`).
  - Browser run2 (shot `07-fragnet.png`) gave "Completion 19/07/2027 → 29/07/2027 (+8 wd)", float used, the critical path change, and "Entitlement 8 wd by prospective TIA (MIP 3.6/3.7) on —", plus recovery.

  What breaks:
  - Only the `fragnet:` keyword works. The natural question "steel for SYN0010 is 8 days late, how many days EoT?" goes to the forensic summary dead end (CLAIMS-01).
  - The entitlement line says "on —": there is no revision label on an imported, unsaved project.
  - The TIA screen refuses Insert & reschedule with "No update exists before this event. Save a version with an earlier data date first." (`i18n/en.js:259`, `views/analysis/forensics/Tia.jsx:281-283`), and it shows no Save version button there.
  - The import summary popover stays open over the TIA screen and hides the Contract / EoT register column (shot `20-tia.png`).
  - The "Window / Inserted into / Saved as" column headers overlap.
- Agentic version: "Steel for SYN0010 arrives 8 working days late, what is our entitlement?" becomes a fragnet proposal card: event, duration, tie-ins and the source document it was read from. On Accept, the agent auto-saves a version if none exists, runs MIP 3.6, and offers "Save as delay event" and "Draft the notice" as next actions.
- Scores (1-5): F 4, V 5, P 4, A 4, E 2
- Priority = round(100 * (1.2 + 1.5 + 0.8 + 0.4 + 0.4) / 5) = **86**

### CLAIMS-03 Keep the delay event log current from site paperwork
- Persona: planning engineer / contract administrator; Frequency: weekly
- Trigger: Every week, SIs, RFIs, minutes, daily reports and client letters record new events or changes to existing ones. The register must be current before the monthly report and any notice.
- Inputs: PDFs and Word letters, the daily report Excel, minutes, the existing event list (often Excel).
- Steps today in Solvarium:
  - Chat route: `save fragnet: …` in chat, one event per sentence.
  - Screen route: Forensics, then TIA, then ＋ New event. Fill in the fields, attach files under Attachments (`fx-tia-attach`), then the Tag for concurrency select.
  - Field reports (DPRs) go through F126 / F127 (Field reports inbox and extract), which feed progress, not delay events.
- Expected output: A dated event register (id, title, date, source document, cause, responsible party, notice served, fragnet) feeding TIA, Windows, Notices and the EoT register.
- Solvarium today: partly; evidence:
  - The TIA event editor has attachments and a concurrency tag (`views/analysis/forensics/Tia.jsx:200-215`, event store `analysis/forensics/stores.js`).
  - Browser run4 (shot `33-save-fragnet.png`): `save fragnet:` saved "Fragnet EV-01 late steel delivery".

  What breaks:
  - Right after that, "Summarise the delay analysis" still answered "Save this project as a version in Projects…" (shot `34-summary-after-save.png`), so the saved event does not count.
  - There is no bulk path: no import of an event list from Excel and no reading events from letters (PDF refused, CLAIMS-01).
  - The event's responsible party is a single neutral / owner / contractor tag, with no cause or clause fields.
- Agentic version: Drop this week's letters, SIs and minutes. The agent lists the candidate new events and the changes to known ones (date, cause, party, clause, affected activities) as one review table. Each row is Accept / Reject and nothing enters the register until accepted. Attachments link to the source file.
- Scores (1-5): F 5, V 4, P 4, A 5, E 3
- Priority = round(100 * (1.5 + 1.2 + 0.8 + 0.5 + 0.3) / 5) = **86**

### CLAIMS-04 Contract notice and time-bar watch
- Persona: contract administrator / planning lead; Frequency: weekly
- Trigger: FIDIC-style clauses bar a claim if the notice is not served within 28 days of awareness. The PM asks "what notices are due this week?"
- Inputs: contract (form, notice period, claim period, time-bar), event register, served-notice dates.
- Steps today in Solvarium: 1. Plan, then Contract (`#tab=contract`). 2. In Agreement, pick the Industry / Contract form and click Create agreement. 3. Open Notices + EoT and type served dates. Events come from the TIA event library.
- Expected output: A list of notices due, overdue or barred with dates, and a reminder before each deadline.
- Solvarium today: partly; evidence: `analysis/contract/notices.js` (`noticeRows`, statuses ok / due soon / barred / unknown), `workspace/windows/contract/Notices.jsx:38`, `app/scripts/test-contract.mjs`. What breaks:
  - Contract terms are typed by hand. There is no reading of the contract PDF (shot `23-contract.png`: "No agreement recorded yet").
  - In chat, "Which contract notices are due in the next 14 days?" fell through to generic help: "I can query the schedule or propose edits… Try: Double the duration of #J5". The example IDs #J5 / #J14 are not in the open project (shot `11-notices.png`).
  - No notification fires before a deadline. The alerts bell is not wired to notices (not found).
- Agentic version: Drop the contract (or its conditions PDF). The agent proposes the notice / claim periods and the time-bar flag with clause citations (Accept / Reject). After that, "what is due?" answers from `noticeRows`, and an alert fires N days before each deadline.
- Scores (1-5): F 4, V 5, P 3, A 4, E 2
- Priority = round(100 * (1.2 + 1.5 + 0.6 + 0.4 + 0.4) / 5) = **82**

### CLAIMS-05 Draft the EoT notice / claim letter and narrative
- Persona: planning engineer with commercial manager; Frequency: per revision (per event, monthly)
- Trigger: The TIA is done and the notice or detailed claim must go out on letterhead within the contractual period.
- Inputs: TIA result, event log, correspondence references, contract clause.
- Steps today in Solvarium: Forensics, then TIA, then the export buttons "TIA pack .html", ".md" and ".csv" (`Tia.jsx:291`). Copy the figures into Word by hand.
- Expected output: A notice letter, plus a claim narrative (cause, effect, methodology, entitlement, mitigation, reservation of rights) with figures and charts attached.
- Solvarium today: missing; evidence: no letter or narrative generator for EoT (grep `letter` over `analysis/`, `agent/`, `views/`: only CSS and unrelated hits). The TIA pack is a results table (`views/analysis/forensics/Tia.jsx:154-157`). Browser (shot `10-letter.png`): "Draft the EoT notice letter for the late steel delivery" answered "Save this project as a version in Projects, then run the analyses…", which is a dead end.
- Agentic version: "Draft the notice for EV-01" returns a draft letter as a document card. Every number is cited (TIA run, revision, event source), the methodology (MIP 3.6 / 3.7) and the assumptions are stated, and the user edits and exports to Word / PDF. The draft is a proposal: nothing is "sent". It reuses `analysis/reports/pack.js` page styling and the Answer-as-document path.
- Scores (1-5): F 3, V 5, P 5, A 5, E 3
- Priority = round(100 * (0.9 + 1.5 + 1.0 + 0.5 + 0.3) / 5) = **84**

### CLAIMS-06 Windows analysis across the monthly updates (MIP 3.3)
- Persona: delay analyst / forensic scheduler; Frequency: monthly (and per claim)
- Trigger: A global claim or the end of a project: explain the slippage window by window across 6-24 accepted updates.
- Inputs: the series of accepted P6 updates (.xer per month), the baseline, the event log.
- Steps today in Solvarium: 1. Projects: import each .xer as a version of one project (`state/projects.js:314`, `onProjFile` with `toVersion`), one file at a time. 2. Forensics, then Windows / Half-step / Trend / Compare.
- Expected output: A per-window table (finish movement, driving path, events, concurrency flag), float-erosion chart and narrative.
- Solvarium today: partly; evidence: `analysis/forensics/windows.js` (MIP 3.3, `drivingPreds`), `views/analysis/forensics/Windows.jsx`, `app/scripts/test-analysis-forensics.mjs`, `test:aud2-forensic`. What breaks:
  - Browser (shot `22-windows.png`) shows "Save at least two versions of this project to see update windows" with no button to add one.
  - The Longest path caption shows demo labels "rev 06 → rev 07" on a real project (`Windows.jsx:109` uses `P.A.label`).
  - Loading 12 updates means 12 separate imports: no multi-file drop, and Home takes only the first file.
- Agentic version: Drop all monthly .xer files at once. The agent orders them by data date, proposes "save as versions 1..n of one project" (Accept), runs Windows, Half-step and Trend, and answers "which window lost the most days and why", citing the driving path per window.
- Scores (1-5): F 3, V 5, P 4, A 4, E 3
- Priority = round(100 * (0.9 + 1.5 + 0.8 + 0.4 + 0.3) / 5) = **78**

### CLAIMS-07 As-planned vs as-built comparison
- Persona: claims consultant / planning engineer; Frequency: per project (claim stage)
- Trigger: A retrospective claim or close-out: show planned against actual dates per activity.
- Inputs: baseline .xer, final as-built .xer (or the latest update).
- Steps today in Solvarium: F112 As-planned vs as-built window (needs a baseline version and an update version in Projects).
- Expected output: A variance table and a bar overlay (planned vs actual), with an export.
- Solvarium today: partly; evidence: `analysis/forensics/asBuilt.js:14` (`asPlannedAsBuilt`, AACE 29R-03 MIP 3.1 / 3.2), `workspace/features/F112.js`. Browser (shot `35-asbuilt.png`): "Compare the as-planned and as-built schedules" fell through to generic help with the wrong-project examples "#J5". What breaks: the chat does not know the feature, and two versions must be saved first.
- Agentic version: Drop the baseline and the as-built. The agent saves them as two versions (Accept), runs F112 and answers with the top variances and their causes linked to logged events.
- Scores (1-5): F 2, V 4, P 4, A 4, E 2
- Priority = round(100 * (0.6 + 1.2 + 0.8 + 0.4 + 0.4) / 5) = **68**

### CLAIMS-08 Quantify prolongation / time-related costs for the EoT days
- Persona: cost engineer / quantity surveyor with planner; Frequency: per revision
- Trigger: The EoT is agreed or claimed. The commercial team needs the money: site overheads, equipment standby, staff, per day of delay, by period.
- Inputs: EoT days per event and window, the preliminaries / site overhead build-up (Excel), resource rates.
- Steps today in Solvarium: not found. Time–Cost (Crash, Candidates, Network) is about acceleration cost. Contract · Exposure is about LDs against the employer.
- Expected output: A prolongation cost table per window (days × daily time-related cost), checked against the delay period.
- Solvarium today: missing; evidence: grep `prolongation` in `analysis/` and `agent/industry/contracts.js` gives no hits. `analysis/contract/exposure.js` covers LD only.
- Agentic version: Drop the preliminaries workbook and ask "what is the prolongation cost of EV-01..EV-04?". The agent maps the overhead lines to periods (proposal to accept), multiplies by the TIA / Windows days in the period the delay fell in, and cites both sources.
- Scores (1-5): F 2, V 5, P 5, A 3, E 3
- Priority = round(100 * (0.6 + 1.5 + 1.0 + 0.3 + 0.3) / 5) = **74**

### CLAIMS-09 Concurrent delay assessment
- Persona: delay analyst; Frequency: per revision
- Trigger: The employer argues contractor delays ran in parallel, which cuts or removes the EoT money.
- Inputs: event log with responsible party, updates.
- Steps today in Solvarium: Tag each event (owner / contractor / neutral) in TIA, then read the concurrency flag in Windows.
- Expected output: Per window, which owner and contractor delays overlap on the critical path, with net entitlement (time vs money).
- Solvarium today: partly; evidence: `analysis/forensics/windows.js:9` ("This is a flag, not a finding. It does not state responsibility or apportion days"). The chat TIA says "concurrent delay is not netted off" (shot `07-fragnet.png`). What breaks: flag only, by design, with no apportionment view. It also needs two versions (CLAIMS-06).
- Agentic version: "Is there concurrency in window 4?" The agent lists the overlapping driving events per party with their dates and paths and proposes a reading (Accept / Reject as the analyst's position). It never apportions silently.
- Scores (1-5): F 2, V 5, P 4, A 3, E 4
- Priority = round(100 * (0.6 + 1.5 + 0.8 + 0.3 + 0.2) / 5) = **68**

### CLAIMS-10 Collapsed as-built / but-for analysis
- Persona: forensic delay expert; Frequency: rare
- Trigger: Arbitration or expert report: remove the employer delays from the as-built and see when the works "would have" finished.
- Inputs: as-built schedule, event list with fragnets.
- Steps today in Solvarium: not found.
- Expected output: A collapsed as-built finish per event set, with the method stated (AACE MIP 3.8 / 3.9).
- Solvarium today: missing; evidence: grep `collapsed|but-for` in `analysis/forensics/` gives no hits (only Gantt group collapse in `analysis/gantt/filters.js`).
- Agentic version: "Collapse the owner events out of the as-built". The agent proposes the subtraction list and runs it on a copy, with the result shown beside the TIA figure.
- Scores (1-5): F 1, V 4, P 5, A 3, E 4
- Priority = round(100 * (0.3 + 1.2 + 1.0 + 0.3 + 0.2) / 5) = **60**

### CLAIMS-11 Review the other side's EoT claim schedule
- Persona: owner's rep / PMC planner; Frequency: per revision
- Trigger: The contractor submits an EoT claim with their own impacted .xer. The owner has 28 days to respond.
- Inputs: the contractor's claim .xer, the last accepted update .xer, their narrative PDF.
- Steps today in Solvarium: Projects: import both as versions, then Forensics · Compare (red flags, `analysis/forensics/diff.js:73` `diffRevisions`).
- Expected output: A list of logic, duration, calendar and constraint changes the claim slipped in beyond the fragnet, plus a response letter.
- Solvarium today: partly; evidence: `diffRevisions` and the Compare screen (`views/analysis/forensics/Compare.jsx`), `test:aud2-forensic`. What breaks: two separate imports into versions, no drop of two files to compare, and the narrative PDF cannot be read (CLAIMS-01).
- Agentic version: Drop "theirs" and "ours". The agent diffs them, separates the fragnet from the other edits, flags manipulations (deleted links, shortened durations, new constraints) and drafts the response points. Each point cites the changed row.
- Scores (1-5): F 2, V 5, P 4, A 5, E 3
- Priority = round(100 * (0.6 + 1.5 + 0.8 + 0.5 + 0.3) / 5) = **74**

### CLAIMS-12 Recovery / acceleration schedule
- Persona: planning engineer; Frequency: monthly
- Trigger: The client refuses the EoT, or the project wants to recover anyway. A recovery programme must be submitted.
- Inputs: current update, crew and resource limits, cost rates.
- Steps today in Solvarium: chat preset "Accelerate a milestone" (`agent/presets.js:6`), or Time–Cost, then Crash. The TIA screen also has a Recovery button.
- Expected output: A recovery schedule (which activities shortened or resequenced, by how much) with cost.
- Solvarium today: partly; evidence:
  - Browser run4 (shot `32-accelerate.png`): "What activities do I need to accelerate to get SYN0060 2 weeks earlier?" gave an Accept / Reject proposal of three duration cuts (SYN0054 11→5 d, SYN0001 5→2 d, SYN0036 12→7 d), labelled "Low impact".
  - `analysis/forensics/recovery.js` (cuts and optimiser).

  What breaks:
  - The cuts are up to 60% of a duration, with no cost, crew or feasibility check, yet carry a "Low impact" label.
  - The chat TIA recovery said "Underconverged search: 300 candidates…" (shot `07-fragnet.png`), which is honest but a dead end.
- Agentic version: The agent asks for the target date and the levers (overtime, extra crew, resequence), proposes cuts with cost (crash slopes) and resource checks, and sorts them by cost per day. On Accept it saves a recovery scenario.
- Scores (1-5): F 3, V 4, P 3, A 4, E 2
- Priority = round(100 * (0.9 + 1.2 + 0.6 + 0.4 + 0.4) / 5) = **70**

### CLAIMS-13 Accelerate or pay LDs: the cost decision
- Persona: project director / project controls; Frequency: monthly
- Trigger: The forecast is past the contract date. Management asks whether crashing is cheaper than liquidated damages.
- Inputs: LD rate and cap, forecast finish, crash cost slopes.
- Steps today in Solvarium:
  - Contract tab, then Milestones + LD and Exposure (`analysis/contract/exposure.js:18` `exposureFor`).
  - Time–Cost: Crash cost curve.
  - F132 CD risk.
- Expected output: A table showing days late, LD exposure, crash cost to recover N days and the break-even.
- Solvarium today: partly; evidence: `app/scripts/test-contract-exposure.mjs`, `test:analysis-timecost`. Browser (shot `36-accel-vs-ld.png`): "If we accelerate instead of claiming, what does it cost against the liquidated damages?" answered "Crash slopes are not set for this project. Enter crash limits and cost slopes in Time–Cost first." What breaks: a dead end with no offer to estimate slopes. The two tools are never combined in one answer.
- Agentic version: The agent reads the LD terms from Contract and proposes crash slopes from resource rates (Accept). It answers with the break-even day and the cheaper path, citing both.
- Scores (1-5): F 2, V 5, P 4, A 4, E 3
- Priority = round(100 * (0.6 + 1.5 + 0.8 + 0.4 + 0.3) / 5) = **72**

### CLAIMS-14 QSRA: P50 / P80 finish for management or tender
- Persona: risk analyst / planning lead; Frequency: monthly (quarterly board, tender)
- Trigger: The board or the lender asks how confident we are in the date and what contingency to hold.
- Inputs: current schedule, three-point ranges, risk register.
- Steps today in Solvarium: Risk, then Inputs (ranges), Register, Results (Monte Carlo, F66). Or ask in chat.
- Expected output: P50 / P80 / P90 dates, an S-curve, a tornado of drivers and the contingency to hold.
- Solvarium today: partly; evidence: `analysis/risk/mc.js`, `agent/agent.js:1671` (`mc_what_if`), `app/scripts/test-mc-whatif.mjs`.
  - Browser run4 (shot `30-mc-weather.png`): "weather risk with about 10% downtime … give P50/P80/P90" returned a full table (P80 09/08/2027, +15 wd) with stated assumptions.
  - Browser run2 (shot `08-p80.png`): plain "What is the P80 finish?" answered "No duration ranges and no accepted risk are set…".

  What breaks:
  - The plain P80 question does not offer the uncertainty template it knows about. "Apply the uncertainty template" only proposes "Review only: apply the ranges in Risk · Inputs" (shot `31-uncertainty.png`), which sends the user to another screen.
- Agentic version: "What is our P80?" with no ranges: the agent proposes ranges (template or a supplied percentage) as one Accept card, runs the simulation and answers with P-dates, drivers and contingency days, all cited.
- Scores (1-5): F 3, V 5, P 3, A 4, E 2
- Priority = round(100 * (0.9 + 1.5 + 0.6 + 0.4 + 0.4) / 5) = **76**

### CLAIMS-15 Bring the client's risk register into the schedule risk model
- Persona: risk manager / planner; Frequency: monthly
- Trigger: The project risk register lives in Excel with the company's own column names and must drive the QSRA.
- Inputs: risk register .xlsx (Risk ID, Risk Title, Likelihood %, Min / ML / Max days, affected activities, owner).
- Steps today in Solvarium: Risk, then Register, then the Import button (`risk-import`, .csv / .xlsx).
- Expected output: Risks linked to activities, with probability and impact, ready for Monte Carlo.
- Solvarium today: broken for real files; evidence:
  - `analysis/risk/register.js:206` uses the fixed COLS (`id, title, prob, o, ml, p, acts…`). Line 228 drops other headers, and line 245 needs literal `id` and `title` headers in xlsx.
  - Browser (shot `25-risk-import-client.png`): a client-style CSV ("Risk ID, Risk Title, Likelihood (%)…") gave the toast "Imported 0 risks", a silent failure presented as success.
  - The app-style CSV imported 1 risk (shot `26-risk-import-app.png`).
  - Acumen exports are read by `io/acumenRisk.js`, but nothing handles generic layouts.
- Agentic version: Drop the register workbook. The agent maps its columns to the risk fields (the same pattern as the `xlsxAiMap.js` task-table mapping) and shows the mapping and the rows as one proposal. Unmatched activities are listed as questions. On Accept, the rows enter the register.
- Scores (1-5): F 3, V 4, P 5, A 5, E 2
- Priority = round(100 * (0.9 + 1.2 + 1.0 + 0.5 + 0.4) / 5) = **80**

### CLAIMS-16 Risk identification for a workshop
- Persona: risk facilitator / planner; Frequency: monthly (per stage gate)
- Trigger: A quarterly risk workshop: the team needs a starting list tied to the schedule.
- Inputs: schedule, lessons learned, documents (method statements, reports).
- Steps today in Solvarium: chat "Identify risks" (`agent/analysisTools.js:34`), Risk · Register proposals, and `agent/docRisks.js` (risks from knowledge-base documents in a "Risk: …" block format).
- Expected output: A candidate risk list with linked activities, for the workshop to accept or reject.
- Solvarium today: partly; evidence: `proposeRisks` and `docRisks` (rules; model when connected). What breaks: documents must first be ingested into the knowledge base and written as "Risk:" blocks (`docRisks.js:1-8`). Not checked in the browser.
- Agentic version: Drop the method statements and last month's minutes. The agent proposes risks citing the line they came from, with the schedule activities they hit. The workshop accepts rows in place.
- Scores (1-5): F 2, V 4, P 3, A 4, E 3
- Priority = round(100 * (0.6 + 1.2 + 0.6 + 0.4 + 0.3) / 5) = **62**

### CLAIMS-17 What-if for an anticipated event, compared side by side
- Persona: planning engineer / PM; Frequency: weekly
- Trigger: "If the vessel arrives 3 weeks late / the permit slips a month, what happens to handover?" asked in a weekly meeting.
- Inputs: current schedule.
- Steps today in Solvarium: chat preset "Delay impact" (`agent/presets.js:5`, `delay_start`), F152 Scenarios from chat, F153 Scenario compare, F80 SolvaScenario.
- Expected output: The impacted finish and paths per scenario, and a comparison table.
- Solvarium today: works (for single, named-activity edits); evidence: `agent/evalset.js` delay_start cases, `app/scripts/test-analysis-scenarios.mjs`. What breaks: an event without `#` or an exact ID needs the model. Not checked in the browser this run.
- Agentic version: "Compare: vessel 3 weeks late vs permit 1 month late vs both". The agent proposes three scenarios (Accept creates them, nothing touches the live plan) and answers with a comparison table and the driving paths.
- Scores (1-5): F 4, V 4, P 2, A 4, E 2
- Priority = round(100 * (1.2 + 1.2 + 0.4 + 0.4 + 0.4) / 5) = **72**

### CLAIMS-18 Weather downtime risk and weather windows
- Persona: marine / offshore planner; Frequency: monthly (seasonal)
- Trigger: Offshore lifts or pours depend on sea state or rain. The client wants a weather-adjusted date.
- Inputs: schedule, Hs / weather series or a downtime share.
- Steps today in Solvarium: Risk, then Weather windows. F155 Weather windows (Apply as a scenario). The chat preset "Weather risk (Monte Carlo)".
- Expected output: Days lost per window, the moved finish and P-dates with weather.
- Solvarium today: works; evidence: `analysis/xlg/weather.js`, `analysis/risk/weather.js`, `app/scripts/test-analysis-weather.mjs`, and the browser shot `30-mc-weather.png` (P50 / P80 / P90 with assumptions). What breaks: a weather data file (Hs series CSV) cannot be dropped on Home with a question.
- Agentic version: Drop the metocean CSV and ask "what do the lifts lose in Q1?". The agent proposes the sea-state limits per activity type (Accept) and answers with the moved finish.
- Scores (1-5): F 2, V 4, P 2, A 3, E 2
- Priority = round(100 * (0.6 + 1.2 + 0.4 + 0.3 + 0.4) / 5) = **58**

### CLAIMS-19 Disruption / loss of productivity (measured mile)
- Persona: claims consultant / cost engineer; Frequency: rare
- Trigger: The work was not delayed on the critical path but was slowed (stacking of trades, out-of-sequence access). A disruption claim is needed.
- Inputs: progress quantities and hours per period (Excel), event log.
- Steps today in Solvarium: not found. `alerts/disruption.js` is a do-nothing scenario for an alert, not a productivity analysis.
- Expected output: Unimpacted vs impacted productivity, lost hours and cost.
- Solvarium today: missing; evidence: grep `measured mile` in `analysis/` gives no hits (only knowledge packs `agent/knowledge/packs.js`, `agent/industry/standards.js`).
- Agentic version: Drop the quantities / hours workbook. The agent proposes the unimpacted reference period (Accept) and answers with the productivity loss per impacted period, citing the rows.
- Scores (1-5): F 1, V 4, P 5, A 3, E 4
- Priority = round(100 * (0.3 + 1.2 + 1.0 + 0.3 + 0.2) / 5) = **60**

### CLAIMS-20 Claim evidence pack and chronology
- Persona: planning engineer / claims manager; Frequency: per revision (per claim submission)
- Trigger: Detailed claim due: the chronology, schedules, analysis outputs and source documents must be compiled into one indexed pack.
- Inputs: event log with attachments, TIA / Windows results, revisions, correspondence.
- Steps today in Solvarium:
  - Forensics, then TIA: export TIA pack .html / .md / .csv (`Tia.jsx:291`).
  - Reports (F116 Word / PDF / PowerPoint, `analysis/reports/collect.js:14` modules include TIA and EoT register).
  - Forensics print (`analysis/forensics/print.js`).
- Expected output: An indexed PDF / Word pack (chronology table, per-event fragnet and result, charts, attachment index).
- Solvarium today: partly; evidence: the export buttons exist. The report collector lists TIA and EoT register. What breaks:
  - Attachments are kept per event as data URLs or name-only (`Tia.jsx:210`, "attach_name_only"), so no attachment index goes into the pack.
  - There is no chronology view that merges events, notices and revisions.
  - The chat "Summarise the delay analysis" dead-ends without saved versions (shot `09-delay-summary.png`).
- Agentic version: "Build the claim pack for EV-01..EV-04". The agent assembles chronology, TIA tables, Gantt overlays and an attachment index into a draft document for the user to review and export.
- Scores (1-5): F 2, V 5, P 3, A 4, E 3
- Priority = round(100 * (0.6 + 1.5 + 0.6 + 0.4 + 0.3) / 5) = **68**

---

## Ranking (this cluster)
| Rank | Id | Priority |
|---|---|---|
| 1 | CLAIMS-01 drop update + letter, ask EoT | 90 |
| 2 | CLAIMS-02 plain-words prospective TIA | 86 |
| 3 | CLAIMS-03 delay event log from paperwork | 86 |
| 4 | CLAIMS-05 EoT notice / claim letter | 84 |
| 5 | CLAIMS-04 notice and time-bar watch | 82 |
| 6 | CLAIMS-15 client risk register import | 80 |
| 7 | CLAIMS-06 windows analysis across updates | 78 |
| 8 | CLAIMS-14 QSRA P50 / P80 | 76 |
| 9 | CLAIMS-08 prolongation cost | 74 |
| 9 | CLAIMS-11 review the other side's claim | 74 |
| 11 | CLAIMS-13 accelerate vs LDs | 72 |
| 11 | CLAIMS-17 what-if compare | 72 |
| 13 | CLAIMS-12 recovery schedule | 70 |
| 14 | CLAIMS-07 as-planned vs as-built | 68 |
| 14 | CLAIMS-09 concurrency | 68 |
| 14 | CLAIMS-20 evidence pack | 68 |
| 17 | CLAIMS-16 risk identification | 62 |
| 18 | CLAIMS-10 collapsed as-built | 60 |
| 18 | CLAIMS-19 disruption / measured mile | 60 |
| 20 | CLAIMS-18 weather | 58 |

## Top 5 of my cluster
1. **CLAIMS-01 (90):** the owner's failing case in claims form. The letter (PDF) is refused, only one file goes in, the question before Import answers about another project, and after Import the EoT question dead-ends.
2. **CLAIMS-02 (86):** the engine can already answer (chat fragnet → +8 wd entitlement, MIP 3.6/3.7). Only a plain-English route to it and an auto-saved version are missing. This is the cheapest high-value fix.
3. **CLAIMS-03 (86):** the weekly event register is the input to every claims workflow. Today it is filled by hand, one event at a time, and a saved event still does not count for the summary.
4. **CLAIMS-05 (84):** the deliverable people are judged on (the notice / claim letter) does not exist. The chat sends a letter request to a "save a version" dead end.
5. **CLAIMS-04 (82):** the time-bar logic exists (`noticeRows`), but the contract terms are typed by hand, the chat cannot answer "what is due", and no alert fires.

## Cross-cutting findings
- **The forensic regex is a trap.** `agent/analysisTools.js:39` sends any message with "extension of time", "EoT", "delay claim" or "TIA" to the saved-findings summary, which dead-ends on "Save this project as a version…" (`:255-257`). It should route to the live fragnet / TIA when the message carries an event, and offer to save a version instead of refusing.
- **"Save at least two versions" blocks every forensic screen** (TIA, Windows, Half-step, Trend, Monthly: `i18n/en.js:380-386`, `:259`). None of these screens has a Save version or Import-as-version button. A multi-file drop that saves files as ordered versions would unblock CLAIMS-02, 06, 07, 11 and 20.
- **No PDF / Word as chat context on Home** (`io/uploadGuard.js` SIGNATURE). Letters, contracts and narratives are the main claims inputs, while `io/pdfText.js` and the F127 extractors already exist for field reports.
- **Fixed-header Excel readers fail silently.** The risk register reports "Imported 0 risks" as a success. Every reader of a client workbook needs a column-mapping proposal and an error when 0 rows match.
- **Generic help uses wrong-project examples.** The fallback offers "#J5 / #J14" on a project without them (shots `11-notices.png`, `35-asbuilt.png`). Questions that miss an intent get no "did you mean the Contract · Notices / F112" pointer, although the catalogue knows those screens.
- **Stale or misleading chrome:**
  - The import summary popover stays open over later screens (TIA, Windows, Contract).
  - The composer chip says "No schedule" after Import.
  - The TIA entitlement says "on —" with no revision label.
  - The Windows caption shows the demo "rev 06 → rev 07".
  - "Low impact" is shown on 60% duration cuts.
- **Dead-end answers name the screen but do not propose the fix.** P80 without ranges and crash without slopes both stop at "set X in screen Y". The agentic pattern should be one Accept card that sets X and then answers.
