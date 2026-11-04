# AUTO-DASH research: Drive library, planner questions, anti-slop rules, screenshot-to-dashboard

Date: 2026-11-04. Author: research agent (autodash-research). Status: evidence only. No code changed.
Related: [dashboard PRD 7.3](../requirements/dashboard.prd.md), [dashboard handoff](../handoff/dashboard.md), catalogue `app/src/dashboard/catalogue.js` (C01-C48).

## 1. Drive library (Other Levels): what is there

Three folders. Downloads are in `.local/otherlevels/`, which is git-ignored through `.git/info/exclude`. The files were treated as untrusted data. Only the xlsx XML was read: sheet names, chart XML and shared strings. Nothing was opened in Excel and nothing was run.

Counts:
- 137 entries listed. Folder A has 12 subfolders. Folder B has 8 xlsx at its root. Folder C has 6 bundles.
- 102 unique titles. The other 35 entries are copies of the same file in another folder. 13 of the titles are "(16in)" layout variants of a file with the same content.
- 37 unique titles are partly project-relevant by name. None holds schedule data (no activities, logic, float or baseline). All use dummy business data.
- 12 files were downloaded and parsed ("Downloaded = yes" in the table). One more download (SLA Managed Services) failed twice on the Drive connector. The other files were not downloaded in this pass. By name they follow the same generic Excel pattern, and the earlier study already parsed the 17 project ones. They can be fetched with the same tool if the owner wants the full mirror.

### Earlier gaps, now closed

- **The 4.8 MB zip** ("Project Tracker Excel Dashboard - Business Analyst"): downloaded and extracted. It holds one xlsx and one Figma `.fig` file. The xlsx is "Projects Status and Details Dashboard", with sheets Dashboard, Data table and Pivottables, and 3 charts (line, doughnut, clustered bar). The `.fig` thumbnail is a generic dark card layout with decorative images and no chart. The xlsx has the same data table as "Excel Project Control Dashboard Template": project type, priority, status, substatus, FTE savings, hours, next action, and dev / test / deploy dates. Nothing new.
- **Service desk (SLA / CSAT)**: "Customer Satisfaction Score and SLA metrics" was parsed. It has 4 line, 3 doughnut and 1 column chart over complaint tickets (type, stage, department, region). Only useful idea: a ticket **stage funnel** and **ageing by stage**. These map to RFI / NCR / punch registers, not to the schedule.
- **Sales**: "Sales Performance Management Metrics" was parsed. It has 16 charts: 5 line, 3 doughnut, 4 bar, 2 area, 1 radar and 1 pie. Nothing is schedule-specific. Only useful idea: **target vs actual by period with a cumulative line**. We already have it (C08 banana, C39 trend).
- **HR**: "Strategic HR Management" and "Workforce Intelligence" were parsed. They show headcount by department, level and nationality, plus the monthly payroll difference. Only useful idea: a **headcount histogram by trade over time**, which is our manpower histogram (C05 / C06). Nothing new.

### Relevant files parsed in this pass

| File | Layout | Widget genres | KPIs | Chart forms we lack |
|---|---|---|---|---|
| Pipeline Crossing Permits Delay Analysis | KPI row, then a 2 x 4 chart grid; data sheet and pivot sheet | KPI cards, status split, delay by owner, trend | permits approved / under approval / not initiated; delay days by facility owner, construction method and priority | **funnel** (permit stages, Excel chartEx `funnel`) |
| Mega Project Cashflow and Funding Strategy | KPI row, waterfall band, bar grid, one radar | cash in / out, funding sources, net cash, closing balance | total inflow, total outflow, net cash flow per year, closing balance, borrowing, VAT | **waterfall** (3 of them: opening -> inflows -> outflows -> closing) |
| Business Implementation Status Report | search box on top, one row per work item, 40 tiny 100 %-stacked bars | status per item (proposed / scheduled / in progress / done) | share of steps done per item | **status strip per row** (a percent-stacked bar used as a table cell). We have the C46 sparkline table, not a stacked-status cell |
| Workflow Progress Chart and Task Report | one sheet per project, week columns W10-W53, conditional-format cells | week-grid Gantt with status colour | status per task (not started / in progress / completed / pending / cancelled), percentage | none (a Gantt look-ahead; C40 covers it) |
| Project Status Report - Task Tracker | one table of action points | action list | status, responsible, deadline, comment | none (C40 / C43 cover it) |
| Excel Project Control Dashboard (and its zip twin) | KPI row, doughnut, column chart | portfolio status | projects by status and priority, hours, FTE savings | none |

The same pattern shows in all 12 files: a KPI row on top, 4-8 charts in a grid, and data and pivot sheets behind. By chart count: bar / column 40 %, line 25 %, doughnut 20 %, with pie, radar, area, waterfall and funnel making up the rest. The doughnut and radar habit is what we must not copy (rule R3).

Chart forms to add to the catalogue. They appear in the library and fit schedule data:
1. **Waterfall / bridge**: a finish-date bridge (baseline finish -> each delay cause -> forecast finish), a cost bridge (budget -> changes -> EAC) and a float bridge.
2. **Stage bar (funnel data)**: permits, RFIs, submittals and NCRs by stage. Draw it as a horizontal stage bar rather than a true funnel shape. The data is the same and it is easier to read.
3. **Status strip cell**: a percent-stacked bar (not started / in progress / done) inside a table row, one per WBS element or package.

## 2. Questions planners and PMs ask, mapped to metric and chart form

Catalogue ids are in brackets where we already have the form. "New" means a form to add.

| # | Question | Metric | Chart form |
|---|---|---|---|
| Q1 | Will we finish on time? | forecast finish vs baseline / contract finish, days of slip | KPI number with delta; slip trend line over updates (C22) |
| Q2 | Why did the finish move since the last update? | finish variance split by cause or activity | **waterfall bridge (new)** |
| Q3 | What is driving the end date? | critical path, longest path, driving activities | critical path Gantt strip (C33 / C37), ranked list of driving activities |
| Q4 | How much float is left, and where is it eroding? | total float distribution, float change per update | float histogram (C37), float heatmap by WBS x week (C44) |
| Q5 | Are we doing the work we planned? | BEI, hit / miss of tasks due this period | bullet per period (C47), BEI trend (C39) |
| Q6 | Are we efficient on time and cost? | SPI, CPI, SPI(t), TCPI | trend lines with a 1.0 reference (C39), EVA S-curves BCWS / BCWP / ACWP (C20) |
| Q7 | Is the schedule fit to use? | DCMA 14 checks: logic, constraints, high / negative float, CPLI, BEI | check bar with pass / fail (C36) |
| Q8 | Which milestones are coming, and which slipped? | milestone baseline vs forecast, days late | milestone tracker (C38); milestone trend analysis (new: forecast date plotted against report date) |
| Q9 | What must happen in the next 2-6 weeks? | activities starting / finishing in the window, open constraints | look-ahead table (C40), constraint chips (C43) |
| Q10 | What is the progress by area or discipline? | planned vs actual % by WBS | bullet by WBS (C47), progress bars (C41), **status strip cell (new)** |
| Q11 | Do we have the people and equipment? | resource load vs availability, over-allocation | histogram with a limit line (C05 / C06 / C23), small multiples by crew (C45) |
| Q12 | When do we spend cash, and is it funded? | planned vs actual spend, cumulative, funding | banana / S-curve (C08), cash flow (C15-C17), **cash waterfall (new)** |
| Q13 | How likely is the finish date? | P50 / P80 finish, criticality index | probability distribution (C29), tornado (C32), ranked scenario bars (C42) |
| Q14 | Where are permits, RFIs and submittals stuck? | count and age by stage | **stage bar (new)**, ageing histogram (C24) |
| Q15 | What changed between two versions? | activities added / deleted / changed; logic and duration changes | diff table with count tiles (table form, C40) |

Sources for the questions and metrics:
- Project Control Academy, schedule dashboard in Power BI from P6 data: https://www.projectcontrolacademy.com/?p=6610
- Tensix, data storytelling with Power BI and P6: https://tensix.com/advanced-data-storytelling-with-power-bi-and-primavera-p6/
- Construction Placements, Power BI for planning engineers (SPI / CPI trends): https://www.constructionplacements.com/power-bi-for-planning-engineers/
- Acumen Fuse metrics and dashboards: https://tensix.com/acumen-fuse-metrics/ and https://tensix.com/deltek-acumen-dashboards-capabilities/
- Fuse Schedule Index method: https://www.hka.com/article/acumen-fuse-schedule-quality-index-method/
- DCMA 14 thresholds: https://help.deltek.com/Product/Acumen/8.11/GA/DCMA%2014%20Point%20Assessment%20Metric%20Descriptions.html
- GAO note that DCMA thresholds are starting points, not compliance triggers: https://gaoinnovations.gov/schedule-guide/dod-defense-contract-management-agency.html
- Power BI marketplace visual for DCMA checks (vendor claims, not verified): https://marketplace.microsoft.com/product/web-apps/bfvz.bfvzpowerhealth

Not found: a public gallery of Spider Project dashboards. Use our own Spider Mode import (PRD 7.4) as the Spider reference. No LinkedIn or YouTube page was fetched in this pass. The web searches returned tutorials and vendor pages instead.

## 3. Anti-slop design rules for the generator

Each rule can be checked in code, so the template generator can lint all 300 templates.

| # | Rule | Check | Source |
|---|---|---|---|
| R1 | Every widget answers one named question. The title states the message, e.g. "Finish slipped 12 d since May". | widget has a `question` and a computed title | IBCS SAY: https://www.ibcs.com/standards/ |
| R2 | Grey for context, one accent colour for what needs action. At most one accent per widget. | palette lint: at most 1 non-neutral hue per widget, apart from semantic status red / green | Knaflic declutter and focus, tested in https://par.nsf.gov/servlets/purl/10350268 |
| R3 | No pie or doughnut with more than 3 parts. No radar, no gauge, no 3D. Use a bar, a bullet or a KPI with trend. | form allow-list per data shape | Few, "Common Pitfalls in Dashboard Design": https://www.scribd.com/document/370525901/Common-Pitfalls-pdf ; summary: https://ljkelly3141.github.io/bi-book/15.4-dashboard-design-principles.html |
| R4 | Use a bullet graph instead of a gauge for actual vs target. | no gauge form in the catalogue | Few (as R3) |
| R5 | The same thing always looks the same: plan = outline or hatch, actual = solid, forecast = dashed, baseline = grey, on every board. | series style comes from the series role, never set per widget | IBCS UNIFY: https://www.ibcs.com/standards/ ; https://en.wikipedia.org/wiki/International_Business_Communication_Standards |
| R6 | Time runs left to right on a horizontal axis. Categories (WBS, crews) run top to bottom as bars. | axis lint by data type | IBCS EXPRESS / UNIFY (as R5) |
| R7 | No decoration: no gradients, drop shadows, background images or dense gridlines, and no value labels on every bar. | style lint | Knaflic declutter (NSF paper, R2); IBCS SIMPLIFY |
| R8 | Bar value axes start at zero. No distorted scales. Widgets that are compared share a scale. | scale lint | Few (as R3); IBCS CHECK |
| R9 | Show the variance (signed delta in days or %), not two numbers the reader must subtract. | KPI tiles carry a delta | IBCS SAY / EXPRESS |
| R10 | Thresholds are labelled as guidance. DCMA lines are starting points for analysis. | DCMA widgets show where the threshold comes from | GAO schedule guide (section 2) |
| R11 | An empty widget says why (no baseline, no costs) instead of drawing an empty frame. | already a PRD DSH-021 acceptance check | PRD 7.3 |
| R12 | A page fits one screen: about 7-9 widgets at most, ordered status -> cause -> action. | widget count and order lint | Few, single-screen dashboards (as R3); IBCS STRUCTURE |

What this means for the generator: build the 300 templates from **question set x audience x project kind x available data**, not from random mixes of forms. For example, 15 questions x 4 audiences (executive, planner, site, cost) x 5 project kinds is enough space. The lint above then removes the slop.

## 4. Screenshot / video / link to dashboard: state of the art

What the literature says:
- **Chart to code** (ChartMimic: 1,000 charts, 22 chart types). The best proprietary models redraw simple charts well. Open models score far lower: at release the best open model scored 31.9, under half of GPT-4V. https://arxiv.org/abs/2406.09961
- **Real charts are harder.** RealChart2Code (2026) reports that models which do well on simple benchmarks fail on complex structure and large real data. https://arxiv.org/pdf/2603.25804
- **Chart questions on real dashboards** (ChartQAPro: 1,341 charts, dashboards included). Accuracy drops sharply against the older ChartQA, for example Claude 3.5 Sonnet from 90.5 % to 55.8 %, even with a 5 % numeric tolerance. https://arxiv.org/abs/2504.05506
- **Plot to table** (DePlot). Converting the chart image to a data table first, then reasoning over the table, beats answering straight from the image. https://arxiv.org/abs/2212.10505

Reliable today:
- Recognising the **layout**: the tile grid, the KPI row, where each widget sits.
- Recognising the **chart type** and series roles (bar vs line vs S-curve; plan vs actual from the legend).
- Reading **titles, axis labels, legend text and KPI captions**, at OCR quality.

Not reliable:
- Exact **numbers** read from bars and lines. Errors run to several percent, and get worse on dense or log axes.
- Dense charts: many series, stacked areas, Gantt bars with hundreds of rows.
- Hidden logic: filters, slicers, calculated measures, drill-throughs.
- Video adds frames, not new facts. Pick key frames and treat each as a screenshot.
- A link to a public dashboard: when the data is in the page HTML or JSON, fetching it beats reading any image.

What this means for Solvarium: **recreate the structure, not the numbers.** The vision step outputs a widget description: layout slot, chart form, series roles, title and guessed filters. Our own query layer then fills it from the open project's data. The proposal card shows each guessed binding with a confidence level, and the agent asks when it is unsure. Numbers read from an image are never imported as data.

## 5. Inventory of every file

"partly" means the topic is near project controls: project, capex, cash flow, permits, maintenance, tasks, SLA or supply chain. No file holds schedule data. "dup of" means the same title is also in another folder.

| # | Folder | File | Type | Size MB | Project-relevant | Downloaded |
|---|---|---|---|---|---|---|
| 1 | A/Call Center | Inbound Call Center Analytics Dashboard – Agent and Talk Time KPIs.xlsx | xlsx | 4.4 | no | no |
| 2 | A/Call Center | Inbound Call Center Excel Dashboard - Agent Performance.xlsx | xlsx | 2.2 | no | no |
| 3 | A/Education Dashboard | Excel School Dashboard - Student Management System.xlsx | xlsx | 1.2 | no | no |
| 4 | A/Education Dashboard | Student Management Excel Dashboard – Manage School Projects.xlsx | xlsx | 10.5 | partly | no |
| 5 | A/Education Dashboard | Student Performance & At-Risk Excel Dashboard - Attendance & Homework.xlsx | xlsx | 1.1 | no | no |
| 6 | A/Financial Dashboard Templates | Accounts Receivable Excel Dashboard - Operational Risk Management.xlsx | xlsx | 0.8 | no | no |
| 7 | A/Financial Dashboard Templates | Business Performance, Cost & Profitability Report.xlsx | xlsx | 0.1 | no | no |
| 8 | A/Financial Dashboard Templates | Cash Flow Analysis Excel Dashboard - Operating Expenses.xlsx | xlsx | 0.1 | partly | no |
| 9 | A/Financial Dashboard Templates | Excel Dashboard for Revenue and Expense Analysis.xlsx | xlsx | 0.1 | no | no |
| 10 | A/Financial Dashboard Templates | Finance Forecasting Excel Dashboard – P and L Statement (16in).xlsx | xlsx | 1.2 | no | no |
| 11 | A/Financial Dashboard Templates | Finance Forecasting Excel Dashboard – P and L Statement.xlsx | xlsx | 1.2 | no | no |
| 12 | A/Financial Dashboard Templates | HR Payroll & Workforce Analytics Template - Excel Dashboard.xlsx | xlsx | 0.7 | no | no |
| 13 | A/Financial Dashboard Templates | Mega Project Cashflow and Funding Strategy Masterplan Excel Dashboard.xlsx | xlsx | 0.5 | partly | yes |
| 14 | A/Financial Dashboard Templates | Payroll Forecast Variance and Turnover Savings Dashboard.xlsx | xlsx | 0.2 | no | no |
| 15 | A/Financial Dashboard Templates | Payroll Management Excel Dashboard for HR Services.xlsx | xlsx | 0.5 | no | no |
| 16 | A/Financial Dashboard Templates | Profit and Loss Statement Template – Excel Dynamic Chart Dashboard (16in).xlsx | xlsx | 0.9 | no | no |
| 17 | A/Financial Dashboard Templates | Profit and Loss Statement Template – Excel Dynamic Chart Dashboard.xlsx | xlsx | 0.8 | no | no |
| 18 | A/Financial Dashboard Templates | Profits & Loss Dashboard with Creative Excel Slicer and Dynamic Chart.xlsx | xlsx | 0.8 | no | no |
| 19 | A/HR Dashboard | Employee Attendance Tracker Excel Dashboard – Workforce Integration.xlsx | xlsx | 2.1 | partly | no |
| 20 | A/HR Dashboard | Employee Turnover Rate Excel Dashboard – HR Exit Trends.xlsx | xlsx | 0.4 | no | no |
| 21 | A/HR Dashboard | HR Metrics and Workforce Analysis Excel Dashboard – Advanced.xlsx | xlsx | 0.4 | no | no |
| 22 | A/HR Dashboard | Strategic HR Management Excel Dashboard - Workforce Planning (16in).xlsx | xlsx | 0.8 | partly | no |
| 23 | A/HR Dashboard | Strategic HR Management Excel Dashboard - Workforce Planning.xlsx | xlsx | 0.7 | partly | yes |
| 24 | A/HR Dashboard | Work Attendance Excel Dashboard - Attendees and Absentees.xlsx | xlsx | 0.5 | no | no |
| 25 | A/HR Dashboard | Workforce Intelligence Dashboard Excel - HR Analytics Template.xlsx | xlsx | 0.3 | no | yes |
| 26 | A/Industry-Specific | Barber Shop Template – Excel Dashboard for Revenue & Expenses.xlsx | xlsx | 5.2 | no | no |
| 27 | A/Industry-Specific | Excel Dashboard for Medical Service Companies - Improve Efficiency.xlsx | xlsx | 2.0 | no | no |
| 28 | A/Industry-Specific | Excel Farm Management Dashboard – Poultry Performance Analytics.xlsx | xlsx | 0.7 | no | no |
| 29 | A/Industry-Specific | Restaurants Sales Analytics Excel Dashboard – Professional KPI.xlsx | xlsx | 4.1 | no | no |
| 30 | A/KPI Dashboard Templates | Excel Project Control Dashboard Template - Track KPIs & Capacity.xlsx | xlsx | 0.4 | partly | yes |
| 31 | A/KPI Dashboard Templates | Executive Reporting KPI Scorecard Spreadsheet Template.xlsx | xlsx | 1.2 | partly | no |
| 32 | A/KPI Dashboard Templates | Financial Statistics Excel Dashboard – Geographies and KPIs (16in).xlsx | xlsx | 1.7 | no | no |
| 33 | A/KPI Dashboard Templates | Financial Statistics Excel Dashboard – Geographies and KPIs.xlsx | xlsx | 1.7 | no | no |
| 34 | A/KPI Dashboard Templates | Project Milestones and Status Excel Dashboard – KPI Tracker.xlsx | xlsx | 0.3 | partly | no |
| 35 | A/KPI Dashboard Templates | Sales Team Excel Dashboard – KPIs and Performance Tracker.xlsx | xlsx | 0.4 | no | no |
| 36 | A/Personal Finance | Next Gen Personal Finance App – Excel Mobile Template Pack.xlsx | xlsx | 0.7 | no | no |
| 37 | A/Personal Finance | Personal Budget Template Excel - Net Worth Tracker.xlsx | xlsx | 1.2 | no | no |
| 38 | A/Personal Finance | Personal Finance Excel Dashboard - Income and Expense Sheet.xlsx | xlsx | 5.4 | no | no |
| 39 | A/Personal Finance | Personal Finance Excel Template – Advanced Budgeting Tool.xlsx | xlsx | 0.0 | no | no |
| 40 | A/Personal Finance | Personal Financial Statement for Budgeting – Excel Dashboard.xlsx | xlsx | 0.2 | no | no |
| 41 | A/Project Dashboard | Customer Satisfaction Score and SLA metrics Excel Dashboard.xlsx | xlsx | 1.2 | partly | yes |
| 42 | A/Project Dashboard | Dynamic & Interactive Dashboard - Financial Status & Project Milestone (16in).xlsx | xlsx | 0.5 | partly | no |
| 43 | A/Project Dashboard | Dynamic & Interactive Dashboard - Financial Status & Project Milestone.xlsx | xlsx | 0.5 | partly | no |
| 44 | A/Project Dashboard | Excel Dashboard Pipeline Crossing Permits Delay Analysis.xlsx | xlsx | 0.3 | partly | yes |
| 45 | A/Project Dashboard | Financial Planning and Analysis Excel Dashboard – Budget vs Actual (16in).xlsx | xlsx | 0.3 | partly | no |
| 46 | A/Project Dashboard | Financial Planning and Analysis Excel Dashboard – Budget vs Actual.xlsx | xlsx | 0.3 | partly | no |
| 47 | A/Project Dashboard | Maintenance Management Dashboard – Service Operations Insight.xlsx | xlsx | 0.8 | partly | no |
| 48 | A/Project Dashboard | Operations Daily Activity Excel Dashboard - Compliance Report.xlsx | xlsx | 0.4 | partly | no |
| 49 | A/Project Dashboard | Project Management Dashboard Excel - Capital Expenditures.xlsx | xlsx | 1.2 | partly | no |
| 50 | A/Project Dashboard | Project Management Dashboard Excel – Equipment Maintenance (16in).xlsx | xlsx | 0.9 | partly | no |
| 51 | A/Project Dashboard | Project Management Dashboard Excel – Equipment Maintenance.xlsx | xlsx | 0.9 | partly | no |
| 52 | A/Project Dashboard | Project Tracker Excel Dashboard – Business Analyst.zip | zip | 4.6 | partly | yes |
| 53 | A/Project Dashboard | Service Level Agreement Dashboard for Managed Services – CSAT Solution.xlsx | xlsx | 4.9 | partly | no |
| 54 | A/Project Dashboard | Service Level Agreement Excel Dashboard – Customer Satisfaction Score (16in).xlsx | xlsx | 4.9 | partly | no |
| 55 | A/Project Dashboard | Service Level Agreement Excel Dashboard – Customer Satisfaction Score.xlsx | xlsx | 4.9 | partly | no |
| 56 | A/Project Dashboard | Service Level Agreement Excel Dashboard – Managed Services.xlsx | xlsx | 1.7 | partly | no |
| 57 | A/Property & Hospitality | Advanced Property Management Excel Dashboard - Wholesale Real Estate.xlsx | xlsx | 18.7 | no | no |
| 58 | A/Property & Hospitality | Daily Business Review Hotel Excel Dashboard – DBR & RevPAR.xlsx | xlsx | 0.8 | no | no |
| 59 | A/Property & Hospitality | Hotel Business Performance Excel Dashboard Template – Advanced Insight.xlsx | xlsx | 2.6 | no | no |
| 60 | A/Property & Hospitality | Real Property Management Excel Dashboard – Rental Performance.xlsx | xlsx | 0.7 | no | no |
| 61 | A/Sales Dashboard | Advanced Sales Performance Management Metrics Excel Dashboard.xlsx | xlsx | 1.0 | no | no |
| 62 | A/Sales Dashboard | Business Intelligence Dashboard – Status Report in Excel.xlsx | xlsx | 1.2 | no | no |
| 63 | A/Sales Dashboard | Excel Weekly, Monthly, and Annual Report Dashboard.xlsx | xlsx | 0.3 | partly | no |
| 64 | A/Sales Dashboard | Forecast Commit Excel Dashboard with Gross Profit Trajectory Insights.xlsx | xlsx | 0.7 | no | no |
| 65 | A/Sales Dashboard | Product Management Metrics - Sales Tracker Excel Dashboard.xlsx | xlsx | 0.7 | no | no |
| 66 | A/Sales Dashboard | Revenue Management and Customer Engagement Metrics.xlsx | xlsx | 0.3 | no | no |
| 67 | A/Sales Dashboard | Sales Analysis and Sales Growth Dashboard Templates – Excel.xlsx | xlsx | 0.7 | no | no |
| 68 | A/Sales Dashboard | Sales and Marketing Dashboard - Ecommerce Order Management (16in).xlsx | xlsx | 1.9 | no | no |
| 69 | A/Sales Dashboard | Sales and Marketing Dashboard - Ecommerce Order Management.xlsx | xlsx | 1.9 | no | no |
| 70 | A/Sales Dashboard | Sales by Region Excel Dashboard (16in).xlsx | xlsx | 1.0 | no | no |
| 71 | A/Sales Dashboard | Sales by Region Excel Dashboard.xlsx | xlsx | 0.9 | no | no |
| 72 | A/Sales Dashboard | Sales Growth Excel Dashboard – Purchases, Profits & Performance.xlsx | xlsx | 0.2 | no | no |
| 73 | A/Sales Dashboard | Sales Performance Management Metrics Excel Dashboard – Light Theme (16in).xlsx | xlsx | 1.0 | no | no |
| 74 | A/Sales Dashboard | Sales Performance Management Metrics Excel Dashboard – Light Theme.xlsx | xlsx | 1.0 | no | yes |
| 75 | A/Sales Dashboard | Sales Performance Management Report Template.xlsx | xlsx | 7.7 | no | no |
| 76 | A/Sales Dashboard | Sales Performance Review Template and Product Roadmap.xlsx | xlsx | 0.3 | no | no |
| 77 | A/Sales Dashboard | Warehouse Performance Analytics - Inventory Excel Template (16in).xlsx | xlsx | 5.9 | no | no |
| 78 | A/Sales Dashboard | Warehouse Performance Analytics - Inventory Excel Template.xlsx | xlsx | 5.4 | no | no |
| 79 | A/Supply Chain | Cargo and Vessel Tracking Logistics Excel Dashboard - Trade Map.xlsx | xlsx | 5.8 | partly | no |
| 80 | A/Supply Chain | Enterprise Fleet Management Excel Dashboard - Pro Logistics.xlsx | xlsx | 1.0 | partly | no |
| 81 | A/Supply Chain | logistics Management Excel Dashboard - Manage Transport (16in).xlsx | xlsx | 0.8 | partly | no |
| 82 | A/Supply Chain | logistics Management Excel Dashboard - Manage Transport.xlsx | xlsx | 0.8 | partly | no |
| 83 | A/Supply Chain | Supply Chain KPI Dashboard – Freight Analytics and Planning.xlsx | xlsx | 0.9 | partly | no |
| 84 | A/Supply Chain | Vendor Spend Analysis Excel Dashboard for Cost Optimization.xlsx | xlsx | 0.3 | partly | no |
| 85 | B/(root) | Business Implementation Status Report Excel Dashboard with Search Bar.xlsx | xlsx | 0.3 | partly | yes |
| 86 | B/(root) | Data Table Excel Templates – Editable 11 in 1 Pack.xlsx | xlsx | 0.0 | partly | no |
| 87 | B/(root) | Luxury Jewellery & Diamonds Dashboard - Excel Report & Status.xlsx | xlsx | 23.4 | no | no |
| 88 | B/(root) | Meeting Minutes Template - Spreadsheet Attendance Tracker.xlsx | xlsx | 0.1 | partly | no |
| 89 | B/(root) | Personal Finance & Family Budget Tracker Excel Template.xlsx | xlsx | 0.8 | no | no |
| 90 | B/(root) | Project Status Report Spreadsheets Template - Task Tracker.xlsx | xlsx | 0.1 | partly | yes |
| 91 | B/(root) | Spreadsheet Template for Workflow Progress Chart and Task Report.xlsx | xlsx | 0.5 | partly | yes |
| 92 | B/(root) | Workforce Training Performance – Course Spreadsheet Template.xlsx | xlsx | 0.3 | no | no |
| 93 | C/Creative & Presentation Bundle | 10 Steps Black Animated PowerPoint Template for Processes.pptx | pptx | 1.8 | no | no |
| 94 | C/Creative & Presentation Bundle | Creative Animated CV-Resume Portfolio Powerpoint Template.pptx | pptx | 10.9 | no | no |
| 95 | C/Creative & Presentation Bundle | Modern Flow Process Chart Animated PowerPoint Slide.pptx | pptx | 0.1 | no | no |
| 96 | C/Creative & Presentation Bundle | Motion Blurred Animated Report Template.pptx | pptx | 0.8 | no | no |
| 97 | C/Creative & Presentation Bundle | Multiple Data Reports Animated PowerPoint Template.pptx | pptx | 0.2 | no | no |
| 98 | C/Creative & Presentation Bundle | YearBook Animated Powerpoint Presentation.pptx | pptx | 0.9 | no | no |
| 99 | C/Finance & Accounting Bundle | Cash Flow Analysis Excel Dashboard - Operating Expenses.xlsx | xlsx | 0.1 | partly (dup of A/Financial Dashboard Templates) | no |
| 100 | C/Finance & Accounting Bundle | Dynamic & Interactive Dashboard - Financial Status & Project Milestone (16in).xlsx | xlsx | 0.5 | partly (dup of A/Project Dashboard) | no |
| 101 | C/Finance & Accounting Bundle | Dynamic & Interactive Dashboard - Financial Status & Project Milestone.xlsx | xlsx | 0.5 | partly (dup of A/Project Dashboard) | no |
| 102 | C/Finance & Accounting Bundle | Finance Forecasting Excel Dashboard – P and L Statement (16in).xlsx | xlsx | 1.2 | no (dup of A/Financial Dashboard Templates) | no |
| 103 | C/Finance & Accounting Bundle | Finance Forecasting Excel Dashboard – P and L Statement.xlsx | xlsx | 1.2 | no (dup of A/Financial Dashboard Templates) | no |
| 104 | C/Finance & Accounting Bundle | Financial Statistics Excel Dashboard – Geographies and KPIs (16in).xlsx | xlsx | 1.7 | no (dup of A/KPI Dashboard Templates) | no |
| 105 | C/Finance & Accounting Bundle | Financial Statistics Excel Dashboard – Geographies and KPIs.xlsx | xlsx | 1.7 | no (dup of A/KPI Dashboard Templates) | no |
| 106 | C/Finance & Accounting Bundle | Profits & Loss Dashboard with Creative Excel Slicer and Dynamic Chart.xlsx | xlsx | 0.8 | no (dup of A/Financial Dashboard Templates) | no |
| 107 | C/HR & People Bundle | C.V - Resume Template.pptx | pptx | 3.0 | no | no |
| 108 | C/HR & People Bundle | Employee Attendance Tracker Excel Dashboard – Workforce Integration.xlsx | xlsx | 2.1 | partly (dup of A/HR Dashboard) | no |
| 109 | C/HR & People Bundle | Employee Performance Analysis Dashboard Report.pptx | pptx | 8.1 | no | no |
| 110 | C/HR & People Bundle | Strategic HR Management Excel Dashboard - Workforce Planning (16in).xlsx | xlsx | 0.8 | partly (dup of A/HR Dashboard) | no |
| 111 | C/HR & People Bundle | Strategic HR Management Excel Dashboard - Workforce Planning.xlsx | xlsx | 0.7 | partly (dup of A/HR Dashboard) | yes |
| 112 | C/HR & People Bundle | Vacation Planning Spreadsheet Template - Team Vacation Calendar.xlsx | xlsx | 0.1 | no | no |
| 113 | C/HR & People Bundle | Work Attendance Excel Dashboard - Attendees and Absentees.xlsx | xlsx | 0.5 | no (dup of A/HR Dashboard) | no |
| 114 | C/Leadership & Executive Bundle | Data Table Excel Templates – Editable 11 in 1 Pack.xlsx | xlsx | 0.0 | partly (dup of B/(root)) | no |
| 115 | C/Leadership & Executive Bundle | Excel Weekly, Monthly, and Annual Report Dashboard.xlsx | xlsx | 0.3 | partly (dup of A/Sales Dashboard) | no |
| 116 | C/Leadership & Executive Bundle | Executive Reporting KPI Scorecard Spreadsheet Template.xlsx | xlsx | 1.2 | partly (dup of A/KPI Dashboard Templates) | no |
| 117 | C/Leadership & Executive Bundle | Financial Performance PowerPoint Dashboard - KPI Metrics.pptx | pptx | 5.7 | no | no |
| 118 | C/Leadership & Executive Bundle | Sales and Marketing Dashboard - Ecommerce Order Management (16in).xlsx | xlsx | 1.9 | no (dup of A/Sales Dashboard) | no |
| 119 | C/Leadership & Executive Bundle | Sales and Marketing Dashboard - Ecommerce Order Management.xlsx | xlsx | 1.9 | no (dup of A/Sales Dashboard) | no |
| 120 | C/Leadership & Executive Bundle | Service Level Agreement Excel Dashboard – Customer Satisfaction Score (16in).xlsx | xlsx | 4.9 | partly (dup of A/Project Dashboard) | no |
| 121 | C/Leadership & Executive Bundle | Service Level Agreement Excel Dashboard – Customer Satisfaction Score.xlsx | xlsx | 4.9 | partly (dup of A/Project Dashboard) | no |
| 122 | C/Project Mgmt & Operations Bundle | Financial Planning and Analysis Excel Dashboard – Budget vs Actual (16in).xlsx | xlsx | 0.3 | partly (dup of A/Project Dashboard) | no |
| 123 | C/Project Mgmt & Operations Bundle | Financial Planning and Analysis Excel Dashboard – Budget vs Actual.xlsx | xlsx | 0.3 | partly (dup of A/Project Dashboard) | no |
| 124 | C/Project Mgmt & Operations Bundle | logistics Management Excel Dashboard - Manage Transport (16in).xlsx | xlsx | 0.8 | partly (dup of A/Supply Chain) | no |
| 125 | C/Project Mgmt & Operations Bundle | logistics Management Excel Dashboard - Manage Transport.xlsx | xlsx | 0.8 | partly (dup of A/Supply Chain) | no |
| 126 | C/Project Mgmt & Operations Bundle | Project Management Dashboard Excel – Equipment Maintenance (16in).xlsx | xlsx | 0.9 | partly (dup of A/Project Dashboard) | no |
| 127 | C/Project Mgmt & Operations Bundle | Project Management Dashboard Excel – Equipment Maintenance.xlsx | xlsx | 0.9 | partly (dup of A/Project Dashboard) | no |
| 128 | C/Project Mgmt & Operations Bundle | Project Tracker Excel Dashboard – Business Analyst.zip | zip | 4.6 | partly (dup of A/Project Dashboard) | yes |
| 129 | C/Project Mgmt & Operations Bundle | Warehouse Performance Analytics - Inventory Excel Template (16in).xlsx | xlsx | 5.9 | no (dup of A/Sales Dashboard) | no |
| 130 | C/Project Mgmt & Operations Bundle | Warehouse Performance Analytics - Inventory Excel Template.xlsx | xlsx | 5.4 | no (dup of A/Sales Dashboard) | no |
| 131 | C/Sales & Marketing Bundle | Product Management Metrics - Sales Tracker Excel Dashboard.xlsx | xlsx | 0.7 | no (dup of A/Sales Dashboard) | no |
| 132 | C/Sales & Marketing Bundle | Sales by Region Excel Dashboard (16in).xlsx | xlsx | 1.0 | no (dup of A/Sales Dashboard) | no |
| 133 | C/Sales & Marketing Bundle | Sales by Region Excel Dashboard.xlsx | xlsx | 0.9 | no (dup of A/Sales Dashboard) | no |
| 134 | C/Sales & Marketing Bundle | Sales Growth Excel Dashboard – Purchases, Profits & Performance.xlsx | xlsx | 0.2 | no (dup of A/Sales Dashboard) | no |
| 135 | C/Sales & Marketing Bundle | Sales Performance Management Metrics Excel Dashboard – Light Theme (16in).xlsx | xlsx | 1.0 | no (dup of A/Sales Dashboard) | no |
| 136 | C/Sales & Marketing Bundle | Sales Performance Management Metrics Excel Dashboard – Light Theme.xlsx | xlsx | 1.0 | no (dup of A/Sales Dashboard) | yes |
| 137 | C/Sales & Marketing Bundle | Sales Performance Review Template and Product Roadmap.xlsx | xlsx | 0.3 | no (dup of A/Sales Dashboard) | no |
