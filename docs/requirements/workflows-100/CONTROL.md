# CONTROL cluster: project control, cost and reporting (20 workflows)

Code traced in `/home/dev/orca/workspaces/yravgSolvarium/wt-lead` (origin/main b597fa744). Built-app checks: `vite preview` on 127.0.0.1:33173 (dist = main b597fa744), Playwright, synthetic files only. The files: `wf/CONTROL/synth-control.xer` (11 activities, 3 WBS, cost-loaded through TASKRSRC, 5 progressed, data date 2026-03-02, about 15 % cost overrun) and `wf/CONTROL/synth-cost-report.xlsx` (a cost report by cost code: Budget / Committed / Actual / ETC / EAC). Screenshots are in `wf/CONTROL/*.png`. No model was connected, so the checks ran the rule path (Skedy without an API key). That is the default for a new user, but a connected model could answer differently.

Priority = round(100 * (0.30*F + 0.30*V + 0.20*P + 0.10*A + 0.10*(6-E)) / 5)

### CONTROL-01 Monthly EVM read-out (CPI / SPI / EAC) from the contractor's updated P6 file
- Persona: project control engineer / cost engineer; Frequency: monthly (asked ad hoc every week by the PM)
- Trigger: the month-end P6 update (cost-loaded .xer) arrives and the PM asks "where are we on cost and schedule performance?"
- Inputs: a cost-loaded, progressed P6 .xer (TASKRSRC budget and actual cost, PROJCOST), sometimes the baseline project in the same file
- Steps today in Solvarium: 1. Home > paperclip (`home-cmp-file`) or drop zone > pick the .xer. 2. Preview card > Import (`home-imp-confirm`). 3. Type "What is the CPI, SPI and EAC this month?" > Send. 4. The answer is a pointer: "Earned value (F46) ... Ctrl+K finds it by name". 5. Ctrl+K > "earned value" > Earned value window > Indicators tab.
- Expected output: a CPI / SPI / CV / SV / EAC / VAC / TCPI table by project and WBS, plus one sentence for the PM
- Solvarium today: partly; evidence: the import reads actual cost (`io/xer.js:435-452`, warning "actual cost read for 4 activities ... 249550 ... used as ACWP"). F46 shows the right numbers (screenshot `11-F46.png`: SPI 0.852, CPI 0.834, BCWS 244,162.90, BCWP 208,000, ACWP 249,550, EAC 1,073,785.34, by WBS and activity; maths in `workspace/logic/eva.js`). The chat answer, though, is the catalogue reply (`state/agentChat.js:140`, HUB-021: a "what is" wording without a model gets a feature pointer). What breaks: (a) the chat never states a number even though `eva.js` has them all, and the answer is "Open Earned value", one more hop; (b) the answer chip reads "custom · dd 2026-01-05", which is the project start, not the file's data date 2026-03-02, so the user sees a wrong data date next to an EVM question; (c) the composer chip still says "No schedule" while SYNTH-CTRL is open (`04-ask.png`); (d) the XER import card stays pinned over the right half of the screen and hides the windows opened next (`11-F54.png`, `11-F116.png`).
- Agentic version: drop the .xer and type "CPI, SPI, EAC?". The agent imports (or asks once), runs `eva.js` `evaCompute` on the data date of the file and replies with the numbers, the worst three WBS by CV and the basis ("baseline = file target dates, ACWP from TASKRSRC actuals, data date 02-Mar-26"), with Open Earned value as a reference chip. It changes nothing, so no Accept is needed; "save this as the February period" becomes a version-save proposal behind Accept / Reject.
- Scores (1-5): F 4, V 5, P 4, A 5, E 2
- Priority = 88

### CONTROL-02 Monthly progress report (MPR) for the client
- Persona: project control lead / planning manager; Frequency: monthly
- Trigger: the contract requires a monthly progress report by working day 5: progress % and S-curve, key milestones, critical path, EVM, look-ahead, issues and narrative
- Inputs: the current update .xer, the previous month's version, the baseline, the cost report, the risk register, last month's report as the template
- Steps today in Solvarium: 1. Import the .xer as in CONTROL-01. 2. Type "Write the monthly progress report for the client". 3. Skedy (analysis intent `monthly`) answers "Save at least two versions of this project in different months to measure monthly metrics." 4. Ctrl+K > Reports (F116) > the report types are Schedule health, DCMA 14 point, Vessel campaign, Scenario comparison > Save as Word / PDF / PowerPoint.
- Expected output: a Word / PDF MPR with S-curve, EVM table, milestone table, critical path narrative and 3-week look-ahead, plus a PPT summary
- Solvarium today: partly (pieces exist, no MPR); evidence: `analysis/xlg/reportModel.js:112` REPORT_TYPES (health, dcma, vessel, scenario); `analysis/reports/collect.js:14` report-pack MODULES = Monte Carlo, Half-step, TIA, Trend, Milestones, Cleanse, EoT register, Benchmark (no EVM, S-curve, cost or look-ahead); `agent/analysisTools.js:236` the monthly refusal; screenshots `06-ask.png` and `11-F116.png`. What breaks: (a) there is no progress-report type, so the planner rebuilds it in Word; (b) the "two saved versions" dead end gives no button to save this import as a version or to use the baseline project inside the XER; (c) on the synthetic file the F116 A4 preview printed "CPM finish 05-Jan-26" (the project start), "Critical activities 0" and a health score of 100/100, while the Overview page showed finish 19-May-26. A report that silently contradicts the screen is the worst defect a client deliverable can have.
- Agentic version: drop this month's .xer and last month's report (.docx / .pdf), then type "Draft the February MPR in last month's format". The agent builds the sections from `eva.js`, the dashboard S-curve (C26), the milestones, the critical path and the look-ahead, cites each number (version, data date), and proposes "save this import as version Feb-26" behind Accept. The draft opens in Reports for edits and exports to Word / PDF / PPT.
- Scores (1-5): F 3, V 5, P 5, A 5, E 4
- Priority = 82

### CONTROL-03 Planned vs actual S-curve (progress and cost) for the monthly report
- Persona: project control engineer; Frequency: monthly (weekly on fast-track jobs)
- Trigger: management and client want the cumulative planned / earned / actual curve, early and late
- Inputs: the cost-loaded or weighted .xer with the baseline, and the previous updates
- Steps today in Solvarium: 1. Import the .xer. 2. Type "Show the S-curve planned vs actual". 3. A proposal card "Add a widget to page 'Dashboard' ... form: line · source: cost · period: day · cumulative" > Accept. 4. Plan > Dashboard to see it. 5. Export from the board (pdf / png / csv / xlsx / svg).
- Expected output: an S-curve image or Excel series in the MPR, with an early / late banana if asked
- Solvarium today: partly; evidence: `agent/dashChat.js:26` WANTS_DASH + `:34` "s-curve" -> C26; `dashboard/catalogue.js:50` C26 "Series options: plan, fact, baseline, cumulative"; `dashboard/Board.jsx:341-366` exports; screenshots `05-ask.png` and `10-after-accept.png` (Applied). What breaks: the default period is "day" (a monthly report needs month); the curve is cost only, with no weighted physical-% option from this ask; after Accept the chat does not show the curve, so the user must find Plan > Dashboard alone; progress against the client's baseline needs a stored baseline version first.
- Agentic version: "S-curve planned vs actual by month, cost and physical %, with the early / late band" gives one proposal with the chart preview inside the card. Accept adds it to the MPR page; "export it as PNG for the report" downloads it.
- Scores (1-5): F 3, V 4, P 3, A 4, E 2
- Priority = 70

### CONTROL-04 Weekly management KPI dashboard
- Persona: project controls manager / PMO; Frequency: weekly
- Trigger: the Monday management meeting needs one page: SPI / CPI, BEI, critical milestones, float erosion, DCMA status, manpower
- Inputs: the latest update; past versions for trends
- Steps today in Solvarium: 1. Plan > Dashboard (Overview page shows Finish, BAC, Health checks, Critical path, Milestones). 2. Gallery template "KPI scorecard" (tpl-kpi) or "EVA pack". 3. Or ask "make a KPI dashboard" to get a template proposal. 4. Share (header) or export the page.
- Expected output: a one-page dashboard (PDF / link) for management
- Solvarium today: partly; evidence: `dashboard/templates.js` tpl-kpi (C39 SPI / CPI, C20 EVA, C36 BEI and DCMA 14), tpl-eva and tpl-site; `agent/dashChat.js:40` template words; `22-dashboard.png` Overview tiles. What breaks: the Overview "Health checks" tile reads "not run yet" until the user presses Run checks, so the first weekly page is incomplete; trend tiles need saved versions, and nothing tells the user that a dropped .xer is not a version yet.
- Agentic version: "Build my Monday dashboard from this update" proposes the KPI template filled from the file, runs the health checks as part of the proposal and marks trend tiles "needs last week's version: save it? (Accept)".
- Scores (1-5): F 4, V 4, P 3, A 4, E 2
- Priority = 76

### CONTROL-05 Change order: price the schedule and cost impact of a variation
- Persona: cost / contracts engineer with the planner; Frequency: per change (several a month on an EPC job)
- Trigger: a client instruction or change request: "add 10 days of piping scope; what does it cost and does it move mechanical completion?"
- Inputs: the current .xer, the change scope (letter, PDF or e-mail), unit rates, the contract
- Steps today in Solvarium: 1. Import the .xer. 2. Type "Change order 7 adds 10 days to Piping erection. What is the schedule and cost impact?" 3. Skedy falls back to generic help: "I can query the schedule or propose edits ... Double the duration of #J5, When does #J14 finish?". 4. Ctrl+K > Monthly control cycle (F54) > Change request tab (new baseline BL2 on Accept).
- Expected output: a CO impact sheet: delta finish (wd / cd), new critical path, added cost, revised BAC / EAC, plus a fragnet for the CO register
- Solvarium today: partly; evidence: `workspace/logic/control.js` (`addItems`, `actionPreview`, `crImpact` BAC / EAC), `workspace/windows/F54Window.jsx`; no change-order intent anywhere in `agent/*.js` or `state/agentChat.js` (grep "change order|change request|variation" finds nothing); help examples from `state/agentChat.js:77`; screenshot `07-ask.png`. What breaks: (a) the ask lands on generic help; (b) the examples name #J5 / #J14, which do not exist in the open project (its IDs are A1000...), so a new user copies an example that cannot work; (c) the plain duration edit "add 10 days to Piping erection" is not offered either, because the "change order" wording hides it.
- Agentic version: drop the CO letter and type "price CO-7 against the current update". The agent extracts the scope, proposes a fragnet (`control.js addItems`) plus the cost line, and shows the impact card: finish +n wd, cost +x, EAC before / after. Accept writes it as a scenario or as BL2 (the planner chooses), and "draft the CO schedule-impact letter" follows.
- Scores (1-5): F 3, V 5, P 4, A 5, E 3
- Priority = 80

### CONTROL-06 Bring the accounting cost report in as actual cost (ACWP)
- Persona: cost engineer; Frequency: monthly
- Trigger: finance closes the month; the ERP cost report (Excel, by cost code / WBS: budget, committed, actual, ETC) lands on the desk; the schedule has no actuals or stale ones
- Inputs: an ERP export .xlsx by cost code; the current .xer; a cost-code-to-WBS map
- Steps today in Solvarium: 1. With the update open, Home > paperclip > the cost report .xlsx. 2. A "Choose sheets to import" dialog asks which sheet to import "each as its own project". 3. Type "Use this cost report to update actual cost per WBS and tell me the CPI and EAC" > Send. 4. Generic help (#J5 examples). 5. No other screen takes this file: F32 cost entries and F34 Performance Input are typed by hand.
- Expected output: ACWP per WBS / cost code loaded on the update, then CPI / EAC from it
- Solvarium today: missing; evidence: `20-costreport-drop.png` (sheet picker for a schedule import), `21-costreport-ask.png` (help fallback); `workspace/windows/F32Window.jsx` has no xlsx import (grep); `io/readSchedule.js` and `io/xlsxTemplates.js` have no cost / budget column (grep). What breaks: (a) the workbook is read as a schedule, the very mistake the owner hit with the reconciliation workbook; (b) the sheet-picker modal stayed open after navigating to Plan > Dashboard (`22-dashboard.png`), so it blocks the next screen; (c) ACWP can come only from the XER's own TASKRSRC actuals, which many contractors do not keep.
- Agentic version: drop the cost report next to the open schedule and type "load these actuals". The agent detects a cost table (not a task table), proposes a cost-code -> WBS map (asking about the unmatched codes), then a proposal "ACWP per WBS: CIV 184,000; MEC 65,550; ..." with the CPI before / after. Accept writes the actuals as a new version; Reject leaves the file as context only.
- Scores (1-5): F 3, V 5, P 5, A 5, E 3
- Priority = 84

### CONTROL-07 Reconcile the control budget with the schedule BAC
- Persona: project control lead; Frequency: monthly and at every rebaseline
- Trigger: the schedule's cost-loaded BAC (895k in the sample) differs from the approved control budget in the cost system; the client auditor asks why
- Inputs: the cost-loaded .xer; the control budget / cost report .xlsx; the approved CO log
- Steps today in Solvarium: 1. F46 Indicators shows BAC per WBS. 2. The external budget can only be compared by eye in Excel. 3. The chat cannot read the budget workbook (see CONTROL-06).
- Expected output: a reconciliation table WBS / cost code: schedule BAC vs control budget vs approved changes, with each difference explained
- Solvarium today: missing; evidence: F46 BAC per level (`11-F46.png`); a reconciliation against an outside workbook was not found (grep "reconcil" in `app/src` finds only internal checks: `workspace/logic/costModel.js:390` `reconcile` (cost calc to the cent), `:478` `reconcileTimeCost`, `periodsView.js` `reconcileMaterials`). What breaks: no way to bring the second source in; the owner's own failing case (a reconciliation workbook dropped as context) is this workflow.
- Agentic version: drop the .xer and the budget workbook and type "reconcile BAC with the control budget". The agent lines up codes, lists mismatches with amounts and proposes nothing to the schedule unless asked ("move the 20k difference on MEC to A1050: Accept / Reject").
- Scores (1-5): F 3, V 4, P 5, A 4, E 3
- Priority = 76

### CONTROL-08 Cash-flow forecast for finance
- Persona: cost engineer / project finance; Frequency: monthly
- Trigger: treasury asks for the monthly spend forecast (early, late, most-likely) for the next 12 months
- Inputs: the cost-loaded update; payment terms; retention
- Steps today in Solvarium: 1. Ctrl+K > Cost and material periods (F77): cost by month, planned / actual / total, data-date split. 2. Or Funding (F64) for expense vs funding per period. 3. Or ask "cash flow by month" to get a dashboard proposal (C17 / tpl-cash). 4. Export CSV / XLSX.
- Expected output: a monthly cash-flow table and chart in Excel for finance
- Solvarium today: works (the screens), partly in chat; evidence: `workspace/windows/F77Window.jsx` (periodsView.js), `F64Window.jsx`, `dashboard/catalogue.js:41` C17, `dashboard/templates.js` tpl-cash, `agent/dashChat.js:34`. What breaks: the chat makes a widget but does not answer "how much do we spend in April?"; payment terms and retention lag are not modelled in the forecast (F73 does it separately).
- Agentic version: "cash-flow forecast for 12 months, early vs late, as Excel" gives the table and chart in the reply with a Download button, plus a "save as dashboard tile" proposal.
- Scores (1-5): F 3, V 4, P 2, A 3, E 2
- Priority = 64

### CONTROL-09 Manpower histogram and peak for mobilisation planning
- Persona: project control / construction manager; Frequency: monthly (weekly before peaks)
- Trigger: HR and the subcontractors need the planned headcount by trade per month and the peak; site reports actual headcount
- Inputs: the resource-loaded .xer; the daily manpower report (Excel)
- Steps today in Solvarium: 1. Ctrl+K > Resource loading (F14): required-vs-available histograms by day / week / month, peak table. 2. Or ask "Show the manpower histogram for next 3 months" to get the proposal "Resource histogram, quantity and hours · period: week".
- Expected output: a histogram planned vs actual by trade, the peak and the date of the peak
- Solvarium today: partly; evidence: `workspace/windows/F14Window.jsx` header; screenshot `08-ask.png` (proposal). What breaks: "next 3 months" is dropped from the proposal (no range); actual headcount from the site report cannot be brought in, so planned vs actual is not possible; the reply also showed "Earlier on similar projects: 1 edit" and a Spider RSC "split the long activity" tip unrelated to a histogram request.
- Agentic version: drop the daily manpower sheet and type "planned vs actual manpower by trade, next 3 months, peak". The agent maps trades to resources, answers the peak in words and offers the chart tile behind Accept.
- Scores (1-5): F 3, V 4, P 3, A 3, E 2
- Priority = 68

### CONTROL-10 Portfolio roll-up for the PMO
- Persona: PMO / portfolio controller; Frequency: monthly
- Trigger: the director wants all projects on one page: finish vs contract, SPI / CPI, health, top risks
- Inputs: several .xer files (one per project) or saved projects
- Steps today in Solvarium: 1. Ctrl+K > Portfolio (F75): empty "No programme yet", with the main button "Load the Riverside programme". 2. Analyse / Projects > Portfolio (views/analysis/projects/Portfolio.jsx). 3. Expenses by cost centre across the programme (F78).
- Expected output: a portfolio table and Projects Gantt, exported to PDF / Excel
- Solvarium today: partly; evidence: `workspace/windows/F75Window.jsx` (read-only roll-up, every figure cites version and data date), `analysis/reports/portfolio.js`, screenshot `11-F75.png`. What breaks: the empty state's primary action loads the demo programme, not "add the open project"; there is no way to drop 5 .xer files at once (single-file input, see Cross-cutting); the chat has no portfolio question.
- Agentic version: drop five update files and type "portfolio status". Each is imported as a project in one programme (one Accept for the set), then a table: finish vs contract, SPI, CPI, health, worst milestone.
- Scores (1-5): F 3, V 4, P 3, A 4, E 3
- Priority = 68

### CONTROL-11 Commitment tracking (POs and subcontracts vs budget)
- Persona: cost engineer; Frequency: monthly
- Trigger: committed cost (POs, subcontract awards) must be tracked against budget to show the uncommitted balance and the commitment curve
- Inputs: the procurement register / PO list (.xlsx), the budget
- Steps today in Solvarium: none; the nearest is materials supply entries (F59).
- Expected output: committed vs budget vs actual by cost code, with a commitment forecast linked to procurement activities
- Solvarium today: missing; evidence: grep "commitment|committed cost" in `app/src` finds nothing; only `workspace/logic/materials.js` mentions purchase orders. What breaks: not found, so a control team keeps it in Excel next to the app.
- Agentic version: drop the PO register and type "show committed vs budget and link POs to the procurement activities". The agent proposes the PO-to-activity links (Accept / Reject per row) and a commitment table.
- Scores (1-5): F 3, V 3, P 5, A 3, E 4
- Priority = 66

### CONTROL-12 Progress measurement system: weights and rules of credit
- Persona: project control engineer; Frequency: weekly (set up per project, rolled up every week)
- Trigger: the contract defines weighted progress (WBS weights, rules of credit per discipline, e.g. piping: erect 60 / weld 30 / test 10); overall % must be reported to the client
- Inputs: the PMS / weightage workbook; the .xer with steps (TASKPROC); site quantities
- Steps today in Solvarium: 1. The import reads P6 steps and weights into physical % (`analysis/gantt/progress.js:23-26`, FEAT-06). 2. Dashboard C41 "Progress by WBS / discipline", template "Progress grid by WBS". 3. F34 Performance Input for period progress rules.
- Expected output: overall weighted % complete planned vs actual and by discipline, which feeds the S-curve
- Solvarium today: partly; evidence: `analysis/gantt/progress.js`, `dashboard/catalogue.js:65` C41, `workspace/windows/F34Window.jsx`. What breaks: no import of a rules-of-credit / weightage workbook; weights live only in P6 steps; no chat answer for "overall progress %".
- Agentic version: drop the weightage workbook and type "apply these rules of credit". The agent proposes the step templates per discipline and the WBS weights (Accept); afterwards "what is overall progress?" answers planned / actual / variance with the basis.
- Scores (1-5): F 4, V 4, P 3, A 4, E 3
- Priority = 74

### CONTROL-13 Variance explanation for the report narrative (why is CPI red?)
- Persona: project control engineer / PM; Frequency: monthly
- Trigger: CPI 0.83, SPI 0.85; the MPR needs the "variance analysis" paragraph naming the top contributors and the cause
- Inputs: the update; the previous update; the cost report; site notes
- Steps today in Solvarium: 1. F46 Indicators by WBS and activity (CV, SV, CPI per row; sort by hand). 2. Dashboard: "why is the SPI tile red?" works for tiles only (`agent/dashChat.js:161`). 3. "What changed" analysis (`agent/analysisTools.js` key `diff`) needs two revisions.
- Expected output: a paragraph plus a table: top 5 CV / SV contributors with an explanation and the corrective action
- Solvarium today: partly; evidence: `workspace/logic/eva.js` `evaActivities`, F46 table (`11-F46.png`: MEC CPI 0.732, A1030 CPI 0.580), `agent/dashChat.js:161`. What breaks: no "top contributors" answer; the narrative has to be written by hand; the explain path only runs from a dashboard tile.
- Agentic version: "explain the cost and schedule variance for the report" names the top contributors by CV / SV with numbers and draft wording, each line cited to activity and version; "add corrective action to A1030" is a proposal through F54 Corrective action (Accept / Reject).
- Scores (1-5): F 3, V 5, P 4, A 5, E 3
- Priority = 80

### CONTROL-14 EAC / ETC forecast by method and TCPI
- Persona: cost engineer; Frequency: monthly
- Trigger: management wants the EAC range (CPI-based, CPI x SPI, management estimate) and the TCPI needed to finish on budget
- Inputs: the update with costs; the PF choice
- Steps today in Solvarium: 1. F46 > EVA parameters (Performance Factor typed or computed). 2. Indicators shows EAC, VAC, TCPI, ES, SPI(t).
- Expected output: an EAC table by method for the cost report
- Solvarium today: works; evidence: `workspace/logic/eva.js:105` `indicators` (pf, ES), `11-F46.png` (PF 1.200, TCPI, SV(t), ES). What breaks: one EAC per PF, not a side-by-side of methods; the chat does not answer "what is the EAC if we keep this CPI?" (catalogue pointer, as in CONTROL-01).
- Agentic version: "EAC by the three methods and the TCPI to hit budget" gives a table in the reply plus a "save PF 1.2 as this month's forecast basis" proposal behind Accept.
- Scores (1-5): F 3, V 4, P 2, A 4, E 2
- Priority = 66

### CONTROL-15 Milestone trend analysis (MTA) for the client
- Persona: planning / control lead; Frequency: monthly
- Trigger: the client's PMR template has a key milestone table (baseline, previous forecast, current forecast, variance) and an MTA chart
- Inputs: the updates of the last N months (.xer each), the baseline
- Steps today in Solvarium: 1. Save each month as a version. 2. Dashboard widget form `mta` (milestone trend) or the Milestones module of the report pack. 3. Export.
- Expected output: a milestone table plus an MTA chart
- Solvarium today: partly; evidence: `dashboard/describe.js:15` form `mta`, `analysis/reports/collect.js:14` "Milestones" module (from revisions). What breaks: it needs saved versions; dropping last month's and this month's .xer together is not possible (single-file input); the import of a second file replaces the open project instead of adding a revision.
- Agentic version: drop 6 monthly .xer files and type "milestone trend for the key milestones". The agent stores them as revisions of one project (one Accept) and replies with the table and MTA chart.
- Scores (1-5): F 3, V 4, P 3, A 4, E 2
- Priority = 70

### CONTROL-16 Steering-committee slide deck of the month
- Persona: project controls manager / PM; Frequency: monthly
- Trigger: the steering committee wants 5-8 slides: status, S-curve, EVM, milestones, top risks, decisions needed
- Inputs: the update, the dashboard, the risk register
- Steps today in Solvarium: 1. Reports (F116) > Save as PowerPoint, but only for Schedule health / DCMA / Vessel / Scenario. 2. Dashboard exports pdf / png / csv / xlsx / svg, not pptx. 3. Paste the images into PowerPoint by hand.
- Expected output: a .pptx in the company template
- Solvarium today: partly; evidence: `workspace/windows/F116Window.jsx:24` `toPptx`, `io/pptxWrite.js`, `analysis/xlg/reportModel.js:112` REPORT_TYPES, `dashboard/Board.jsx:341-366` (no pptx). What breaks: no status / EVM deck type; a dashboard page cannot go to slides.
- Agentic version: "make the steering deck from this month's dashboard" produces one slide per dashboard page plus a decisions slide drafted from open issues. The preview is in F116 deck view, then Download .pptx.
- Scores (1-5): F 3, V 4, P 4, A 5, E 3
- Priority = 74

### CONTROL-17 Billing / payment-milestone forecast (cash-in)
- Persona: contracts / cost engineer; Frequency: monthly
- Trigger: the invoicing plan (payment milestones from the contract) must follow the current schedule forecast; finance wants cash-in vs cash-out
- Inputs: the contract payment schedule (PDF / Excel), the update .xer
- Steps today in Solvarium: 1. Ctrl+K > Investment analysis and payment schedule (F73): the payment generator makes a "Payment" phase of milestones by period or phase. 2. Funding (F64) for funding vs expense.
- Expected output: payment milestones with forecast dates and amounts, and a net cash position by month
- Solvarium today: partly; evidence: `workspace/windows/F73Window.jsx` header (payment generator, NPV / IRR), `F64Window.jsx`. What breaks: the generator builds payment milestones from rules; it cannot read the contract's own payment table, and linking each payment to its schedule milestone is manual.
- Agentic version: drop the contract payment schedule and type "forecast our invoices". The agent proposes payment milestones tied to the matching activities (Accept per row) and replies with cash-in vs cash-out by month.
- Scores (1-5): F 3, V 4, P 3, A 3, E 3
- Priority = 66

### CONTROL-18 Early warning on thresholds (CPI / SPI / float erosion)
- Persona: project controls manager; Frequency: weekly
- Trigger: the controls procedure says "alert the PM when CPI < 0.95, SPI < 0.9, or a key milestone loses more than 10 d of float"
- Inputs: the weekly update
- Steps today in Solvarium: 1. Signals and indicator tiles (F52) and RAG options on dashboard tiles (SPI_RAG in tpl-kpi). 2. Side menu "Alerts and what is new". 3. Look at the board each week.
- Expected output: a short alert list or e-mail to the PM with the breaches and their drivers
- Solvarium today: partly; evidence: `workspace/features/F52.js`, `dashboard/templates.js` tpl-kpi SPI_RAG. What breaks: thresholds colour tiles but nothing notifies; a push / e-mail of breaches was not found.
- Agentic version: "warn me when CPI drops below 0.95" stores a rule (proposal, Accept). On each new update Skedy posts "CPI 0.83 < 0.95: MEC A1030 / A1040" in the chat thread, with "draft the e-mail to the PM".
- Scores (1-5): F 4, V 4, P 3, A 4, E 3
- Priority = 74

### CONTROL-19 Owner's rep review of the contractor's monthly update and report
- Persona: owner's representative / PMC controls engineer; Frequency: monthly
- Trigger: the contractor submits the update .xer plus the monthly report PDF claiming 42 % progress and CPI 0.98; the owner must accept or comment within 10 days
- Inputs: the contractor .xer, the contractor's report PDF, last month's accepted .xer, the reconciliation workbook
- Steps today in Solvarium: 1. Drop the .xer: one file only (a second file in the same picker is refused: "Non-multiple file input can only accept single file", `23-multi.png` run). 2. PDF is not accepted on Home (`home-cmp-file` accept = .xer, .xlsx, .xlsm, .json, .xml, .p6xml, .sprj, .sm, .txt, .csv). 3. A workbook is read as a schedule (CONTROL-06). 4. Compare against last month needs a saved version.
- Expected output: a review comment sheet: claimed vs computed progress, EVM, logic changes since last month, out-of-sequence progress, a reply letter
- Solvarium today: partly; evidence: `views/HomeComposer.jsx:182` single `input type=file` with ACCEPT; `state/io.js:204,212` `files[0]`; `io/pdfText.js` exists but is not reachable from Home drop; the diff (`agent/analysisTools.js` `diff`), out-of-sequence (F111) and F46 exist separately. What breaks: the review needs 3 files at once and the PDF as context; none of that works from the one place a reviewer starts (the owner's own failing case, now in work under claim `claude-chat-drop`).
- Agentic version: drop the .xer, the report PDF and last month's .xer, then type "review this submission". The agent imports both schedules as revisions, reads the PDF claims, computes progress and EVM itself, lists the differences (claimed 42 % vs computed 37 %), the logic changes and the OOS links, and drafts the comment sheet and letter. Nothing changes the contractor's schedule; "save as accepted revision" is behind Accept.
- Scores (1-5): F 3, V 5, P 5, A 5, E 4
- Priority = 82

### CONTROL-20 Month-end close: freeze the period, rebaseline after approved changes
- Persona: project control lead; Frequency: monthly (rebaseline per approved CO batch)
- Trigger: the period is closed; approved COs must go into a new control baseline (BL2) with the BAC change documented
- Inputs: the closed update, the approved CO list
- Steps today in Solvarium: 1. Save version (Home > File > Save version). 2. Ctrl+K > Monthly control cycle (F54) > Change request > Accept gives a new baseline BL2; the Cycle tab shows the control log and checkpoints m1..mN. 3. Versions / Baseline (F05).
- Expected output: a frozen period record, the new baseline and a BAC bridge (old BAC + COs = new BAC)
- Solvarium today: partly; evidence: `workspace/logic/control.js` (`cycleRows`, `crImpact`, `truncate`, `checkpoints`), `11-F54.png` (Control cycle: "Open a stored project with versions", empty checkpoints). What breaks: everything starts from stored versions, so a freshly imported .xer shows an empty cycle with no "save this as m1" button; the BAC bridge is not a report.
- Agentic version: "close February and rebaseline with CO-5..CO-7" proposes: save version Feb-26, apply the 3 CO fragnets, set BL2, with a BAC bridge table. One Accept per step.
- Scores (1-5): F 3, V 4, P 3, A 3, E 2
- Priority = 68

---

## Ranking (this cluster)
88 C01 · 84 C06 · 82 C02 · 82 C19 · 80 C05 · 80 C13 · 76 C04 · 76 C07 · 74 C12 · 74 C16 · 74 C18 · 70 C03 · 70 C15 · 68 C09 · 68 C10 · 68 C20 · 66 C11 · 66 C14 · 66 C17 · 64 C08

## Top 5 of my cluster
1. CONTROL-01 (88): monthly CPI / SPI / EAC. The numbers are right in F46, but the chat answers with a screen pointer and a wrong data date.
2. CONTROL-06 (84): the ERP cost report as actuals. The workbook is read as a schedule and the ask lands on generic help. This is the owner's "Excel as context" defect seen from the cost side.
3. CONTROL-02 (82): the monthly progress report. There is no MPR type; the chat dead-ends on "save two versions"; F116 printed a finish and a health score that contradict the Overview.
4. CONTROL-19 (82): the owner's-rep review of a submission. It needs several files plus a PDF as context, and the Home picker takes one file and no PDF.
5. CONTROL-05 (80): change-order impact. F54 has the maths, but chat has no CO intent and its help examples name #J5 / #J14, which do not exist in the open project. (Tied with CONTROL-13 at 80; CONTROL-05 was checked in the app.)

## Cross-cutting findings
- Questions about numbers get a screen pointer, not the numbers. Without a model, a "what is" question goes to the feature catalogue (`state/agentChat.js:140`), even when the open schedule has the answer computed (`eva.js`). This hits every EVM, cash-flow, EAC and progress question (C01, C08, C13, C14).
- One file, schedules only. Home takes one file (`views/HomeComposer.jsx:182`, `state/io.js:204,212` `files[0]`), no PDF, and every workbook goes down the schedule-import path ("Choose sheets to import ... each as its own project"). This hits C06, C07, C10, C11, C12, C15, C17 and C19. It is the owner's case and is being fixed under `claude-chat-drop`; this cluster adds the cost-report and PO-register shapes the context reader must recognise.
- Many workflows need saved versions, but a dropped file is not a version, and nothing offers to save it. Monthly metrics, MTA, control cycle, trend tiles and the forensic diff all need saved versions (C02, C04, C15, C20). The refusals name the problem but offer no "save this import as version <month>" button or proposal.
- The data date in chat answers is wrong. The chip reads "dd 2026-01-05" (the project start) on a file whose data date is 2026-03-02, and the composer chip says "No schedule" while one is open (`04-ask.png`).
- The fallback help is not about the open project. It suggests #J5 / #J14 on any project (`state/agentChat.js:77`), including one whose IDs are A1000 to A1100.
- Overlays hide the screens. The XER import card stays pinned over the right half and hides every window opened next (F54, F116). The workbook sheet-picker modal survives a tab change and blocks Plan > Dashboard (`22-dashboard.png`).
- Report numbers can disagree with the screen. On the synthetic file, the F116 A4 preview said CPM finish 05-Jan-26, 0 critical and 100/100 health, while the Overview said finish 19-May-26. This needs a look before any client report goes out (it may come from the empty-calendar synthetic file, but the report should then say "not calculated" instead of printing figures).
- Control deliverables are not exportable as reports. There is no MPR, EVM or steering-deck report type, and dashboards do not export to pptx (C02, C16). The engine work is done (`eva.js`, `control.js`, `periodsView.js`); what is missing is the report and chat layer on top.
