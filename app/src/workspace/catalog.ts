// Every screen of the Spider feature canvas (F01..F75) and the workspace canvas (U01..U12): id, name, category, tier, story count.
// Static: the Project Window lists all of them, built or not; a descriptor in ./features/<ID>.js makes one openable. Generated from the canvas index.
export interface CatalogEntry {
  id: string;
  name: string;
  short: string;
  category: string;
  tier: number;
  stories: number;
  cluster: string;
}

export const CATALOG: CatalogEntry[] = [
 {
  "id": "F01",
  "name": "Activity properties dialog (14-page tree, pinned)",
  "short": "Activity properties dialog",
  "category": "plan",
  "tier": 1,
  "stories": 13,
  "cluster": "c01"
 },
 {
  "id": "F02",
  "name": "Project shell: window chrome, View menu, left rail & status bar",
  "short": "Project shell",
  "category": "workspace",
  "tier": 1,
  "stories": 9,
  "cluster": "w1"
 },
 {
  "id": "F03",
  "name": "Calendars table & calendar editor (weeks and exceptions)",
  "short": "Calendars table",
  "category": "plan",
  "tier": 1,
  "stories": 9,
  "cluster": "c02"
 },
 {
  "id": "F04",
  "name": "Activity types: Duration, Productivity, Hammock, Milestone & quantity-driven scheduling",
  "short": "Activity types",
  "category": "plan",
  "tier": 1,
  "stories": 12,
  "cluster": "c02"
 },
 {
  "id": "F05",
  "name": "Storage, Save-as & version manager (backups, lifecycle, baseline)",
  "short": "Storage, Save-as",
  "category": "control",
  "tier": 1,
  "stories": 11,
  "cluster": "c08"
 },
 {
  "id": "F06",
  "name": "Float, drag & criticality columns",
  "short": "Float, drag",
  "category": "compare",
  "tier": 1,
  "stories": 7,
  "cluster": "c03"
 },
 {
  "id": "F07",
  "name": "Gantt view: split panes, visual encoding, time scale, links & assignment rows",
  "short": "Gantt view",
  "category": "compare",
  "tier": 1,
  "stories": 7,
  "cluster": "c03"
 },
 {
  "id": "F08",
  "name": "Acceptance suite runner & golden datasets (Test & compare)",
  "short": "Acceptance suite runner",
  "category": "help",
  "tier": 1,
  "stories": 11,
  "cluster": "c10"
 },
 {
  "id": "F09",
  "name": "Table engine: columns, field chooser, inline editing & selection",
  "short": "Table engine",
  "category": "compare",
  "tier": 1,
  "stories": 9,
  "cluster": "c01"
 },
 {
  "id": "F10",
  "name": "Calculation report panel (aborts, warnings, deltas)",
  "short": "Calculation report panel",
  "category": "plan",
  "tier": 1,
  "stories": 3,
  "cluster": "c04"
 },
 {
  "id": "F11",
  "name": "Assignments grid & productivity / workload calculator",
  "short": "Assignments grid",
  "category": "resources",
  "tier": 1,
  "stories": 9,
  "cluster": "c05"
 },
 {
  "id": "F12",
  "name": "Export dialog: MSP XML, XER, P6 XML, Excel, CSV, HTML, ICS",
  "short": "Export dialog",
  "category": "exchange",
  "tier": 1,
  "stories": 11,
  "cluster": "c07"
 },
 {
  "id": "F13",
  "name": "Spider TSV table-set import/export & lossless carry",
  "short": "Spider TSV table-set import/export",
  "category": "exchange",
  "tier": 1,
  "stories": 12,
  "cluster": "c07"
 },
 {
  "id": "F14",
  "name": "Resource loading: peaks, overload report, histograms & Resource Gantt",
  "short": "Resource loading",
  "category": "resources",
  "tier": 1,
  "stories": 6,
  "cluster": "c05"
 },
 {
  "id": "F15",
  "name": "Links table & link properties (lags, volume lags, double links)",
  "short": "Links table",
  "category": "plan",
  "tier": 1,
  "stories": 11,
  "cluster": "c02"
 },
 {
  "id": "F16",
  "name": "Import wizard: format detection, column mapping, validator & dry-run",
  "short": "Import wizard",
  "category": "exchange",
  "tier": 1,
  "stories": 8,
  "cluster": "c07"
 },
 {
  "id": "F17",
  "name": "Resource master table & resource properties (flags, centres, sub-views)",
  "short": "Resource master table",
  "category": "resources",
  "tier": 1,
  "stories": 6,
  "cluster": "c05"
 },
 {
  "id": "F18",
  "name": "Resource-constrained scheduling options: methods, priorities & run control",
  "short": "Resource-constrained scheduling options",
  "category": "resources",
  "tier": 1,
  "stories": 10,
  "cluster": "c04"
 },
 {
  "id": "F19",
  "name": "Scheduling options dialog (CPM & RCS pages) and calculation commands",
  "short": "Scheduling options dialog",
  "category": "plan",
  "tier": 1,
  "stories": 6,
  "cluster": "c04"
 },
 {
  "id": "F20",
  "name": "Selector bar & saved layouts",
  "short": "Selector bar",
  "category": "compare",
  "tier": 1,
  "stories": 5,
  "cluster": "c01"
 },
 {
  "id": "F21",
  "name": "WBS / phases & additional structures (OBS, RBS, MBS)",
  "short": "WBS / phases",
  "category": "plan",
  "tier": 1,
  "stories": 10,
  "cluster": "c02"
 },
 {
  "id": "F22",
  "name": "Gantt interactions: drag bars, draw links, tooltip & context menus",
  "short": "Gantt interactions",
  "category": "compare",
  "tier": 1,
  "stories": 10,
  "cluster": "c03"
 },
 {
  "id": "F23",
  "name": "Project properties dialog (header, data date, thresholds, new project)",
  "short": "Project properties dialog",
  "category": "plan",
  "tier": 2,
  "stories": 4,
  "cluster": "c04"
 },
 {
  "id": "F24",
  "name": "Filter builder, saved filters, sort",
  "short": "Filter builder, saved filters, sort",
  "category": "compare",
  "tier": 2,
  "stories": 4,
  "cluster": "c01"
 },
 {
  "id": "F25",
  "name": "Performance, capacity & determinism monitor",
  "short": "Performance, capacity",
  "category": "help",
  "tier": 2,
  "stories": 10,
  "cluster": "c04"
 },
 {
  "id": "F26",
  "name": "Bulk editing: fill, clipboard, search & replace, group properties",
  "short": "Bulk editing",
  "category": "plan",
  "tier": 2,
  "stories": 7,
  "cluster": "c01"
 },
 {
  "id": "F27",
  "name": "Glossary & Spider / P6 / MSP term mapping",
  "short": "Glossary",
  "category": "help",
  "tier": 2,
  "stories": 5,
  "cluster": "c10"
 },
 {
  "id": "F28",
  "name": "Command palette, hotkeys sheet & shortcut map",
  "short": "Command palette, hotkeys sheet",
  "category": "workspace",
  "tier": 2,
  "stories": 6,
  "cluster": "w3"
 },
 {
  "id": "F29",
  "name": "About, platform, offline & privacy settings",
  "short": "About, platform, offline",
  "category": "workspace",
  "tier": 2,
  "stories": 7,
  "cluster": "c10"
 },
 {
  "id": "F30",
  "name": "Headless CLI, automation API & run console",
  "short": "Headless CLI, automation API",
  "category": "automation",
  "tier": 2,
  "stories": 10,
  "cluster": "c11"
 },
 {
  "id": "F31",
  "name": "Undo list & logbook",
  "short": "Undo list",
  "category": "control",
  "tier": 2,
  "stories": 3,
  "cluster": "c08"
 },
 {
  "id": "F32",
  "name": "Cost components, entries & cost calculation (F8)",
  "short": "Cost components, entries",
  "category": "cost",
  "tier": 2,
  "stories": 9,
  "cluster": "c06"
 },
 {
  "id": "F33",
  "name": "Spider discrepancy & gap register",
  "short": "Spider discrepancy",
  "category": "help",
  "tier": 2,
  "stories": 8,
  "cluster": "c10"
 },
 {
  "id": "F34",
  "name": "Performance Input (progress entry), Apply & performance archive",
  "short": "Performance Input",
  "category": "control",
  "tier": 2,
  "stories": 9,
  "cluster": "c08"
 },
 {
  "id": "F35",
  "name": "Command registry, policy & agent/audit bridge",
  "short": "Command registry, policy",
  "category": "automation",
  "tier": 2,
  "stories": 10,
  "cluster": "c11"
 },
 {
  "id": "F36",
  "name": "Comparison with baseline, other project or previous version",
  "short": "Comparison with baseline, other project or previous version",
  "category": "compare",
  "tier": 2,
  "stories": 4,
  "cluster": "c08"
 },
 {
  "id": "F37",
  "name": "Plans, limits & editions",
  "short": "Plans, limits",
  "category": "workspace",
  "tier": 2,
  "stories": 9,
  "cluster": "c10"
 },
 {
  "id": "F38",
  "name": "Documentation hub: sources, schema, requirements & scope map",
  "short": "Documentation hub",
  "category": "help",
  "tier": 2,
  "stories": 8,
  "cluster": "c10"
 },
 {
  "id": "F39",
  "name": "Motion & feedback: expand/collapse, change highlight, zoom, playback, toasts",
  "short": "Motion",
  "category": "compare",
  "tier": 2,
  "stories": 5,
  "cluster": "c03"
 },
 {
  "id": "F40",
  "name": "Workplace settings & colours",
  "short": "Workplace settings",
  "category": "workspace",
  "tier": 2,
  "stories": 4,
  "cluster": "c12"
 },
 {
  "id": "F41",
  "name": "Levelling benchmark vs Spider (House A s2 / s3 comparison)",
  "short": "Levelling benchmark vs Spider",
  "category": "help",
  "tier": 2,
  "stories": 5,
  "cluster": "c04"
 },
 {
  "id": "F42",
  "name": "Guided tutorials, workflow gallery & persona entry points",
  "short": "Guided tutorials, workflow gallery",
  "category": "help",
  "tier": 2,
  "stories": 4,
  "cluster": "c10"
 },
 {
  "id": "F43",
  "name": "Analyze risks: distributions, required probability & curve model",
  "short": "Analyze risks",
  "category": "risk",
  "tier": 2,
  "stories": 5,
  "cluster": "c09"
 },
 {
  "id": "F44",
  "name": "Levelling results: resource floats, resource critical path & run report",
  "short": "Levelling results",
  "category": "resources",
  "tier": 2,
  "stories": 4,
  "cluster": "c04"
 },
 {
  "id": "F45",
  "name": "Interchange fidelity report & other native formats (.sprj, IFC)",
  "short": "Interchange fidelity report",
  "category": "exchange",
  "tier": 2,
  "stories": 8,
  "cluster": "c07"
 },
 {
  "id": "F46",
  "name": "Earned value: indicators, EVA lower pane & Performance Factor",
  "short": "Earned value",
  "category": "control",
  "tier": 2,
  "stories": 5,
  "cluster": "c08"
 },
 {
  "id": "F47",
  "name": "Report templates, period grids, print preview & page setup",
  "short": "Report templates, period grids, print preview",
  "category": "compare",
  "tier": 2,
  "stories": 7,
  "cluster": "c10"
 },
 {
  "id": "F48",
  "name": "Fragnet library, reference books & norm application",
  "short": "Fragnet library, reference books",
  "category": "plan",
  "tier": 3,
  "stories": 5,
  "cluster": "c12"
 },
 {
  "id": "F49",
  "name": "User fields & formula editor",
  "short": "User fields",
  "category": "plan",
  "tier": 3,
  "stories": 7,
  "cluster": "c01"
 },
 {
  "id": "F50",
  "name": "Language, locale & date-order settings",
  "short": "Language, locale",
  "category": "workspace",
  "tier": 3,
  "stories": 5,
  "cluster": "c12"
 },
 {
  "id": "F51",
  "name": "Crews, skills pools & teams",
  "short": "Crews, skills pools",
  "category": "resources",
  "tier": 3,
  "stories": 7,
  "cluster": "c05"
 },
 {
  "id": "F52",
  "name": "Signals, markers, type styles & indicator tiles",
  "short": "Signals, markers, type styles",
  "category": "compare",
  "tier": 3,
  "stories": 6,
  "cluster": "c03"
 },
 {
  "id": "F53",
  "name": "'Why?' trace panel & detailed schedule",
  "short": "'Why?' trace panel",
  "category": "compare",
  "tier": 3,
  "stories": 3,
  "cluster": "c03"
 },
 {
  "id": "F54",
  "name": "Monthly control cycle, change requests, new baseline & truncation",
  "short": "Monthly control cycle, change requests, new baseline",
  "category": "control",
  "tier": 3,
  "stories": 8,
  "cluster": "c08"
 },
 {
  "id": "F55",
  "name": "Diagrams hub: activity network, WBS chart & OBS chart",
  "short": "Diagrams hub",
  "category": "compare",
  "tier": 3,
  "stories": 4,
  "cluster": "c03"
 },
 {
  "id": "F56",
  "name": "Themes, accessibility & contrast panel",
  "short": "Themes, accessibility",
  "category": "workspace",
  "tier": 3,
  "stories": 3,
  "cluster": "c12"
 },
 {
  "id": "F57",
  "name": "Resource periods: availability, productivity, overtime & production",
  "short": "Resource periods",
  "category": "resources",
  "tier": 3,
  "stories": 6,
  "cluster": "c05"
 },
 {
  "id": "F58",
  "name": "Cost centres & derived centres",
  "short": "Cost centres",
  "category": "cost",
  "tier": 3,
  "stories": 4,
  "cluster": "c06"
 },
 {
  "id": "F59",
  "name": "Materials master, material sets & consumption/supply entries",
  "short": "Materials master, material sets",
  "category": "cost",
  "tier": 3,
  "stories": 7,
  "cluster": "c06"
 },
 {
  "id": "F60",
  "name": "Risk scenarios: optimistic / most likely / pessimistic versions",
  "short": "Risk scenarios",
  "category": "risk",
  "tier": 3,
  "stories": 9,
  "cluster": "c09"
 },
 {
  "id": "F61",
  "name": "Switch & trigger activities (decision branches, risk events)",
  "short": "Switch",
  "category": "plan",
  "tier": 3,
  "stories": 8,
  "cluster": "c02"
 },
 {
  "id": "F62",
  "name": "Trend & variance tables over versions",
  "short": "Trend",
  "category": "control",
  "tier": 3,
  "stories": 3,
  "cluster": "c08"
 },
 {
  "id": "F63",
  "name": "Targets, buffers & success-probability trends",
  "short": "Targets, buffers",
  "category": "risk",
  "tier": 3,
  "stories": 5,
  "cluster": "c09"
 },
 {
  "id": "F64",
  "name": "Funding, financing, cost of money & currencies",
  "short": "Funding, financing, cost of money",
  "category": "cost",
  "tier": 3,
  "stories": 10,
  "cluster": "c06"
 },
 {
  "id": "F65",
  "name": "Publish & web viewer (static HTML, WEB upload, notes round trip)",
  "short": "Publish",
  "category": "exchange",
  "tier": 3,
  "stories": 3,
  "cluster": "c07"
 },
 {
  "id": "F66",
  "name": "Monte Carlo setup, results & risk views (tornado, risk Gantt, scatter)",
  "short": "Monte Carlo setup, results",
  "category": "risk",
  "tier": 3,
  "stories": 6,
  "cluster": "c09"
 },
 {
  "id": "F67",
  "name": "Measurement round: distribute, return, consolidate",
  "short": "Measurement round",
  "category": "control",
  "tier": 3,
  "stories": 4,
  "cluster": "c08"
 },
 {
  "id": "F68",
  "name": "Material balance, Material Gantt & material-constrained scheduling",
  "short": "Material balance, Material Gantt",
  "category": "cost",
  "tier": 3,
  "stories": 5,
  "cluster": "c06"
 },
 {
  "id": "F69",
  "name": "Interruptible activities & work interruption stages",
  "short": "Interruptible activities",
  "category": "plan",
  "tier": 3,
  "stories": 7,
  "cluster": "c02"
 },
 {
  "id": "F70",
  "name": "Command reference: structure, compare, export, documents & references",
  "short": "Command reference",
  "category": "exchange",
  "tier": 3,
  "stories": 7,
  "cluster": "c07"
 },
 {
  "id": "F71",
  "name": "Script editor, library & recorder",
  "short": "Script editor, library",
  "category": "automation",
  "tier": 3,
  "stories": 9,
  "cluster": "c11"
 },
 {
  "id": "F72",
  "name": "Time-location (line of balance) chart & 2D modelling",
  "short": "Time-location",
  "category": "compare",
  "tier": 3,
  "stories": 5,
  "cluster": "c03"
 },
 {
  "id": "F73",
  "name": "Investment analysis & payment schedule generator",
  "short": "Investment analysis",
  "category": "cost",
  "tier": 3,
  "stories": 3,
  "cluster": "c06"
 },
 {
  "id": "F74",
  "name": "Users, access rights, notifications & chat",
  "short": "Users, access rights, notifications",
  "category": "automation",
  "tier": 3,
  "stories": 10,
  "cluster": "c11"
 },
 {
  "id": "F75",
  "name": "Portfolio: Projects Gantt, hierarchy & aggregate dashboard",
  "short": "Portfolio",
  "category": "compare",
  "tier": 3,
  "stories": 5,
  "cluster": "c11"
 },
 {
  "id": "F76",
  "name": "PlanLab: alerts and recovery recommendations",
  "short": "Alerts",
  "category": "risk",
  "tier": 3,
  "stories": 0,
  "cluster": "alerts"
 },
 {
  "id": "F77",
  "name": "Cost and material periods",
  "short": "Cost and material periods",
  "category": "cost",
  "tier": 2,
  "stories": 0,
  "cluster": "finui"
 },
 {
  "id": "F78",
  "name": "Expenses by cost centre (programme)",
  "short": "Programme expenses",
  "category": "cost",
  "tier": 3,
  "stories": 0,
  "cluster": "finui"
 },
 {
  "id": "F80",
  "name": "PlanLab: scenarios (review edits, merge, compare), derived schedules, bookmarks",
  "short": "Scenarios",
  "category": "risk",
  "tier": 3,
  "stories": 8,
  "cluster": "pls"
 },
 {
  "id": "F84",
  "name": "PlanLab: schedule changes",
  "short": "Schedule changes",
  "category": "compare",
  "tier": 3,
  "stories": 11,
  "cluster": "pl2s"
 },
 {
  "id": "F85",
  "name": "PlanLab: health checks",
  "short": "Health checks",
  "category": "control",
  "tier": 3,
  "stories": 7,
  "cluster": "pl2s"
 },
 {
  "id": "F86",
  "name": "PlanLab: skills as wiki pages in a sandbox, routines, overnight research loop",
  "short": "Skills",
  "category": "automation",
  "tier": 3,
  "stories": 6,
  "cluster": "kb"
 },
 {
  "id": "F87",
  "name": "PlanLab: knowledge base with wiki pages, cited facts, conflicts, errata, specification links",
  "short": "Knowledge base",
  "category": "automation",
  "tier": 3,
  "stories": 6,
  "cluster": "kb"
 },
 {
  "id": "F88",
  "name": "PlanLab: workspace panes, right-pane view chooser",
  "short": "Workspace panes",
  "category": "workspace",
  "tier": 3,
  "stories": 1,
  "cluster": "pl9"
 },
 {
  "id": "F89",
  "name": "PlanLab: workspace home, tab set and address per tenant",
  "short": "Workspace home",
  "category": "workspace",
  "tier": 3,
  "stories": 3,
  "cluster": "ui6"
 },
 {
  "id": "F90",
  "name": "PlanLab parity: every PlanLab feature marked existing, partial, missing or added, with a runner for the five added",
  "short": "PlanLab parity",
  "category": "workspace",
  "tier": 3,
  "stories": 1,
  "cluster": "pl10"
 },
 {
  "id": "F92",
  "name": "Help pages: hotkeys, API description, what's new, support",
  "short": "Help pages",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "uia"
 },
 {
  "id": "F97",
  "name": "Licence and activation: paste or open an offline licence key, see the verdict, activate the edition on this device",
  "short": "Licence",
  "category": "workspace",
  "tier": 3,
  "stories": 2,
  "cluster": "ui-e"
 },
 {
  "id": "F99",
  "name": "General Report: the spend report builder, controls to script lines, preview and export",
  "short": "General Report",
  "category": "compare",
  "tier": 3,
  "stories": 0,
  "cluster": "ui-s"
 },
 {
  "id": "F98",
  "name": "Risk results: set project values from Monte Carlo, import and export three scenarios, delete risk results",
  "short": "Risk results",
  "category": "risk",
  "tier": 3,
  "stories": 0,
  "cluster": "ui-s"
 },
 {
  "id": "F100",
  "name": "Execute script: run a script from a file or from the project library",
  "short": "Execute script",
  "category": "automation",
  "tier": 3,
  "stories": 0,
  "cluster": "ui-s"
 },
 {
  "id": "F101",
  "name": "Project menu: send notifications and create standard reference books",
  "short": "Project menu dialogs",
  "category": "plan",
  "tier": 3,
  "stories": 0,
  "cluster": "ui-s"
 },
 {
  "id": "F102",
  "name": "What's new tour: recorded updates and coming soon, with a guided walk-through on the 1km road #5 demo",
  "short": "What's new tour",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "w7"
 },
 {
  "id": "F103",
  "name": "Data transfer: rows of a document or reference book into project tables, matched by linking fields",
  "short": "Data transfer",
  "category": "plan",
  "tier": 3,
  "stories": 1,
  "cluster": "w7"
 },
 {
  "id": "F104",
  "name": "Properties: resource, assignment, team, material, set, centre, cost period, link and department windows on one page and field schema, with group edit",
  "short": "Properties",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "wb"
 },
 {
  "id": "F108",
  "name": "Formulas: the Formula Table and window, groups, Execute, Execute group and Execute automatically on the activity table",
  "short": "Formulas",
  "category": "plan",
  "tier": 3,
  "stories": 1,
  "cluster": "wb"
 },
 {
  "id": "F110",
  "name": "Calculation options: progress logic, critical by total float or longest path, data date, honoured or display only",
  "short": "Calculation options",
  "category": "plan",
  "tier": 3,
  "stories": 1,
  "cluster": "fx2"
 },
 {
  "id": "F111",
  "name": "Out-of-sequence progress: links whose successor progressed before FS / SS / FF / SF + lag allow, with click-to-Gantt",
  "short": "Out-of-sequence progress",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "fx2"
 },
 {
  "id": "F112",
  "name": "As-planned vs as-built: baseline version against an update, planned vs actual dates, variances, slipped activities",
  "short": "As-planned vs as-built",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "fx2"
 },
 {
  "id": "F113",
  "name": "TIA wizard: updates, delay events with fragnets, completion delta in wd and cd, became critical, AACE 29R-03 MIP 3.6 / 3.7",
  "short": "TIA wizard",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "fx2"
 },
 {
  "id": "F114",
  "name": "Excel sync: push bars of the vessel workbook, standard sequence notes, write back with names and milestone sheet in step",
  "short": "Excel sync",
  "category": "compare",
  "tier": 3,
  "stories": 4,
  "cluster": "xlg"
 },
 {
  "id": "F115",
  "name": "Workbook viewer: the vessel workbook as Solvarium writes it, sheet tabs, formula bar, changed and computed cells shaded",
  "short": "Workbook viewer",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F116",
  "name": "Reports: schedule health, DCMA 14 point, vessel campaign, scenario comparison as Word, PDF or PowerPoint",
  "short": "Reports",
  "category": "compare",
  "tier": 3,
  "stories": 3,
  "cluster": "xlg"
 },
 {
  "id": "F117",
  "name": "Vessel movement: imported vessel Gantt on a field map with a day slider, time-location chart, SIMOPS days",
  "short": "Vessel movement",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlgmap"
 },
 {
  "id": "F126",
  "name": "Field reports: inbox of the vessel report folders classified by name and folder, review queue with decisions, reasons and audit trail",
  "short": "Field reports",
  "category": "exchange",
  "tier": 3,
  "stories": 7,
  "cluster": "xlg-10"
 },
 {
  "id": "F127",
  "name": "Field report extract: PDF text layer and signatures, vessel DPR workbooks, MOM Word files; values to Review",
  "short": "Field extract",
  "category": "exchange",
  "tier": 3,
  "stories": 13,
  "cluster": "xlg-10"
 },
 {
  "id": "F128",
  "name": "DPR to schedule and downtime: time log as Logbook rows, downtime by cause across vessels, claimable standby",
  "short": "DPR to schedule",
  "category": "control",
  "tier": 3,
  "stories": 8,
  "cluster": "xlg-11"
 },
 {
  "id": "F129",
  "name": "POB, actions and gates: POB against beds without identity data, action register from MOMs, MWS chain",
  "short": "POB and gates",
  "category": "control",
  "tier": 3,
  "stories": 12,
  "cluster": "xlg-11"
 },
 {
  "id": "F130",
  "name": "Contract dates: CD register, NTP register and key dates, CD history, scope tree with struck items, CD terms beside the four bases",
  "short": "Contract dates",
  "category": "control",
  "tier": 3,
  "stories": 7,
  "cluster": "xlg-13"
 },
 {
  "id": "F131",
  "name": "Time to CD: days left per open CD, forecast and float per schedule with the Driver picker, driving path with drag, interfaces",
  "short": "Time to CD",
  "category": "control",
  "tier": 3,
  "stories": 4,
  "cluster": "xlg-13"
 },
 {
  "id": "F132",
  "name": "CD risk: P-dates and P(meet) per CD, LD exposure against the cap, dispute readings, EoT time bars, payment milestones",
  "short": "CD risk",
  "category": "risk",
  "tier": 3,
  "stories": 4,
  "cluster": "xlg-13"
 },
 {
  "id": "F133",
  "name": "Exhibit C: automatic and manual compliance checks with evidence, submission calendar, 60-day look-ahead with A4 export",
  "short": "Exhibit C",
  "category": "control",
  "tier": 3,
  "stories": 4,
  "cluster": "xlg-13"
 },
 {
  "id": "F118",
  "name": "DSV schedule: 4 h Gantt sheet with status codes, links read from formulas, cut-offs from a folder of books, revision diff by stable ID",
  "short": "DSV schedule",
  "category": "control",
  "tier": 3,
  "stories": 12,
  "cluster": "xlg-6"
 },
 {
  "id": "F119",
  "name": "DSV logbook and charter: start-only Logbook, 24 h day check, breakdowns, Grey-area hours, charter hours and cost per category per month",
  "short": "DSV logbook",
  "category": "control",
  "tier": 3,
  "stories": 8,
  "cluster": "xlg-6"
 },
 {
  "id": "F120",
  "name": "DSV dashboard and S-curve: live sealine blocks and DPR text, stale typed values, spool counts, S-curve with forecast",
  "short": "DSV dashboard",
  "category": "control",
  "tier": 3,
  "stories": 10,
  "cluster": "xlg-7"
 },
 {
  "id": "F121",
  "name": "DSV registers and book health: spools register with removals and lift check, punch list and certificates, repair fragnet, workbook health",
  "short": "DSV registers",
  "category": "resources",
  "tier": 3,
  "stories": 10,
  "cluster": "xlg-7"
 },
 {
  "id": "F122",
  "name": "HLV book: hourly Gantt with baseline, actual and forecast layers, legacy midnight files, period close, print plan, reissue control, dashboard tiles",
  "short": "HLV book",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg-8"
 },
 {
  "id": "F123",
  "name": "HLV registers: lift register with DAF and sign-off, pile log, hook-up tracker, SIMOPS matrix, barges, vessel pool and fuel",
  "short": "HLV registers",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg-8"
 },
 {
  "id": "F124",
  "name": "PLV book: KP Gantt, lay log close-out, day rate, zero-joint shifts, S-curve, vessel time and sign-off",
  "short": "PLV book",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg-9"
 },
 {
  "id": "F125",
  "name": "PLV registers: pipe tally with heat search, cargo and shipments, crossings, A&R log, heads and handover",
  "short": "PLV registers",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg-9"
 },
 {
  "id": "F134",
  "name": "Report standards: DPR core, DSV / HLV / PLV blocks, MOM and POB, file naming and revisions",
  "short": "Report standards",
  "category": "control",
  "tier": 3,
  "stories": 19,
  "cluster": "xlg-12"
 },
 {
  "id": "F135",
  "name": "New book: project, vessels with their profile and the R0 file names",
  "short": "New book",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg-12"
 },
 {
  "id": "F140",
  "name": "Vessel profiles: versioned vessel library with curves traced to DPR rows, close-out import, one report per day, checks, taxonomy and remarks",
  "short": "Vessel profiles",
  "category": "exchange",
  "tier": 3,
  "stories": 8,
  "cluster": "xlg-15"
 },
 {
  "id": "F141",
  "name": "Production-rate dashboard: daily rate, learning, S-curve, rate against line length, downtime, repairs, event histogram, Pareto and activity x location matrix",
  "short": "Rate dashboard",
  "category": "control",
  "tier": 3,
  "stories": 5,
  "cluster": "xlg-15"
 },
 {
  "id": "F142",
  "name": "Rates to the schedule: rate to duration with its basis, line templates, P6 draft copy, Spider, AIRL and risk feeds",
  "short": "Rates to schedule",
  "category": "plan",
  "tier": 3,
  "stories": 4,
  "cluster": "xlg-15"
 },
 {
  "id": "F143",
  "name": "Rate forecast and benchmark: earned vs planned, alarm, finish by method, weekly report, actuals, months, pairs, tender estimate and lessons",
  "short": "Rate forecast",
  "category": "control",
  "tier": 3,
  "stories": 7,
  "cluster": "xlg-15"
 },
 {
  "id": "F144",
  "name": "Solvarium for Excel: the add-in ribbon over the linked workbook, every command in a task pane, dialog or sheet",
  "short": "Solvarium for Excel",
  "category": "compare",
  "tier": 3,
  "stories": 2,
  "cluster": "xlg"
  },
  {
  "id": "F137",
  "name": "Standards library: company, client and contract standards with inheritance, pins per project version, packs, release gate per build, .solstd sharing file",
  "short": "Standards library",
  "category": "control",
  "tier": 3,
  "stories": 7,
  "cluster": "xlg-14"
 },
 {
  "id": "F138",
  "name": "Rules and bindings: typed rules with range, clause and state, editor with test vectors, bindings to the core engines, evidence stamp",
  "short": "Rules and bindings",
  "category": "control",
  "tier": 3,
  "stories": 8,
  "cluster": "xlg-14"
 },
 {
  "id": "F139",
  "name": "Apply a standard: preview of options, CDs and checks, apply in one step with a saved version, unapply, risk and LD, run over many sources",
  "short": "Apply a standard",
  "category": "control",
  "tier": 3,
  "stories": 5,
  "cluster": "xlg-14"
 },
 {
  "id": "F159",
  "name": "Export center: every writer of the add-in, its last run and the recent files",
  "short": "Export center",
  "category": "exchange",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F160",
  "name": "Activity log: every edit, push, export and scenario of this schedule, filter, Undo to here, CSV",
  "short": "Activity log",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F179",
  "name": "Engine rules: compare priority rules, run extension checks, fields, calendars, durations, risk, cost, objectives and file formats",
  "short": "Engine rules",
  "category": "automation",
  "tier": 3,
  "stories": 3,
  "cluster": "plg"
 },
 {
  "id": "F171",
  "name": "Extensions: installed list, install from file or the Solvarium catalogue, permissions before install",
  "short": "Extensions",
  "category": "workspace",
  "tier": 3,
  "stories": 1,
  "cluster": "plg"
 },
 {
  "id": "F145",
  "name": "Sequence: standard sequence rules with min gaps and platform exceptions, resolve a break by link, note or pull",
  "short": "Sequence",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F146",
  "name": "Write back: every cell the save writes into the linked workbook, then save and download the copy",
  "short": "Write back",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F147",
  "name": "Link a workbook: pick the vessel Gantt, check the detected layout, names and milestone formulas, link or re-link",
  "short": "Link a workbook",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F148",
  "name": "Names: the Name Manager entries and the bar each one follows, with the cells that read it",
  "short": "Names",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F149",
  "name": "NTP milestones: every milestone formula computed against its cached value, explained step by step",
  "short": "NTP milestones",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F150",
  "name": "Trace: precedents past INDIRECT and the merged bar, and dependents of a milestone cell",
  "short": "Trace",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F151",
  "name": "Revisions: two revisions of the vessel workbook compared, bars, durations and milestone deltas",
  "short": "Revisions",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F152",
  "name": "Scenarios from chat: chat what-ifs as scenarios, the scenarios in this book, compare and write selected",
  "short": "Scenarios from chat",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F153",
  "name": "Scenario compare: the open schedule and every scenario side by side, deltas against a pinned baseline, finish per platform",
  "short": "Scenario compare",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F154",
  "name": "Scenario book export: one sheet per scenario in one workbook, sheet structure, download",
  "short": "Scenario book",
  "category": "compare",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F155",
  "name": "Weather windows and downtime: fixed share per vessel or sea-state limits against an Hs series, days lost, moved finish",
  "short": "Weather windows",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F156",
  "name": "Vessel utilisation: days on hire per state and period, cost at the day rate",
  "short": "Vessel utilisation",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F157",
  "name": "SIMOPS board: windows with two vessels at one platform, status, permit, 500 m zone rule, checklist",
  "short": "SIMOPS board",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F158",
  "name": "Transit calculator: one leg between two platforms, distance table, speed, weather allowance, ETA, transit bar",
  "short": "Transit calculator",
  "category": "resources",
  "tier": 3,
  "stories": 1,
  "cluster": "xlg"
 },
 {
  "id": "F170",
  "name": "Dev Tools: build an extension on a sandbox copy, editor, preview, test kit, Build with AI, Create version",
  "short": "Dev Tools",
  "category": "automation",
  "tier": 3,
  "stories": 2,
  "cluster": "plg"
 },
 {
  "id": "F173",
  "name": "Agents and MCP: connections of outside agents, Allow in this tab, extension agent tools",
  "short": "Agents and MCP",
  "category": "automation",
  "tier": 3,
  "stories": 2,
  "cluster": "plg"
 },
 {
  "id": "F172",
  "name": "Extensions policy: what extensions may run and use, kill list and extension audit",
  "short": "Extensions policy",
  "category": "automation",
  "tier": 3,
  "stories": 1,
  "cluster": "plg"
 },
 {
  "id": "U01",
  "name": "Project Window: every feature in one categorised launcher",
  "short": "Project Window",
  "category": "workspace",
  "tier": 0,
  "stories": 7,
  "cluster": "w1"
 },
 {
  "id": "U02",
  "name": "Dockable windows: drag, snap, tab and float",
  "short": "Dockable windows",
  "category": "workspace",
  "tier": 0,
  "stories": 7,
  "cluster": "w1"
 },
 {
  "id": "U03",
  "name": "Left rail shortcuts and navigator panel",
  "short": "Left rail shortcuts and navigator panel",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w2"
 },
 {
  "id": "U04",
  "name": "Right panel: context inspector with shortcuts",
  "short": "Right panel",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w2"
 },
 {
  "id": "U05",
  "name": "Bottom panel: report, problems, log and console tabs",
  "short": "Bottom panel",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w2"
 },
 {
  "id": "U06",
  "name": "Quick access: mini toolbar, context menus, go-to and breadcrumbs",
  "short": "Quick access",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w3"
 },
 {
  "id": "U07",
  "name": "Drag and drop everywhere",
  "short": "Drag and drop everywhere",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w3"
 },
 {
  "id": "U08",
  "name": "Multi-project workspace: tabs, split and side-by-side",
  "short": "Multi-project workspace",
  "category": "workspace",
  "tier": 0,
  "stories": 5,
  "cluster": "w3"
 },
 {
  "id": "U09",
  "name": "Workspace presets by role and focus mode",
  "short": "Workspace presets by role and focus mode",
  "category": "workspace",
  "tier": 0,
  "stories": 5,
  "cluster": "w3"
 },
 {
  "id": "U10",
  "name": "Cleaner header: grouped navigation, collapsible KPIs, density",
  "short": "Cleaner header",
  "category": "workspace",
  "tier": 0,
  "stories": 6,
  "cluster": "w2"
 },
 {
  "id": "U11",
  "name": "Activity centre: background jobs, notifications and save state",
  "short": "Activity centre",
  "category": "workspace",
  "tier": 0,
  "stories": 5,
  "cluster": "w2"
 },
 {
  "id": "U12",
  "name": "Discoverability: shortcut overlay, empty states and tips",
  "short": "Discoverability",
  "category": "workspace",
  "tier": 0,
  "stories": 5,
  "cluster": "w3"
 },
 {
  "id": "U13",
  "name": "Project tree: projects, portfolios, documents and launchers",
  "short": "Project tree",
  "category": "workspace",
  "tier": 0,
  "stories": 0,
  "cluster": "w3"
 },
 {
  "id": "F174",
  "name": "Community channel page: channels, status tabs, search, follow, posts with repro pack and board card chips",
  "short": "Community",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "com"
 },
 {
  "id": "F175",
  "name": "Community post: repro pack, Open in my sandbox, replies, accepted answer, install from a Showcase post",
  "short": "Community post",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "com"
 },
 {
  "id": "F176",
  "name": "New community post: type, channel, visibility, repro pack scope and what leaves your computer, drafts",
  "short": "New community post",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "com"
 },
 {
  "id": "F177",
  "name": "Community moderation: reported posts, hide, lock, move, merge, set status",
  "short": "Community moderation",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "com"
 },
 {
  "id": "F181",
  "name": "Project folders: the files of the configured folders by type, folder or all at once, in their own window",
  "short": "Project folders",
  "category": "exchange",
  "tier": 3,
  "stories": 1,
  "cluster": "pj"
 },
 {
  "id": "F180",
  "name": "Publish to the store: author profile, submit an extension, my submissions and the review queue",
  "short": "Publish to the store",
  "category": "automation",
  "tier": 3,
  "stories": 1,
  "cluster": "plg"
 },
 {
  "id": "F183",
  "name": "Agent team: Skedy leads, the specialists, what each does, the rules of the team",
  "short": "Agent team",
  "category": "automation",
  "tier": 3,
  "stories": 1,
  "cluster": "skedy"
 },
 {
  "id": "F184",
  "name": "Mods: SolvaMods on Home, on / off, permissions, errors and Safe mode",
  "short": "Mods",
  "category": "automation",
  "tier": 3,
  "stories": 1,
  "cluster": "mods"
 },
 {
  "id": "F190",
  "name": "New schedule: standard questions or a dropped file, merge review, checked result, open as a new project",
  "short": "New schedule",
  "category": "plan",
  "tier": 3,
  "stories": 6,
  "cluster": "ns"
 },
 {
  "id": "F189",
  "name": "Contract: the agreement, milestones with liquidated damages, Exhibit A scope, Exhibit C schedule requirements, LD exposure and notices",
  "short": "Contract",
  "category": "control",
  "tier": 3,
  "stories": 8,
  "cluster": "ct"
 },
 {
  "id": "F188",
  "name": "Google Drive and Sheets: open from Drive, save to Drive, the activity table to a Google Sheet and back with a review",
  "short": "Google Drive and Sheets",
  "category": "exchange",
  "tier": 3,
  "stories": 6,
  "cluster": "gds"
 },
 {
  "id": "F187",
  "name": "BIM workspace: the reference ten-tab ribbon, File menu, docks and view tabs for IFC models",
  "short": "BIM workspace",
  "category": "plan",
  "tier": 3,
  "stories": 7,
  "cluster": "bim"
 },
 {
  "id": "F186",
  "name": "BoQ to zones: scope items, zone sets and zone relations from a bill of quantities, the input of the schedule generator",
  "short": "BoQ to zones",
  "category": "plan",
  "tier": 3,
  "stories": 3,
  "cluster": "gen"
 },
 {
  "id": "F198",
  "name": "Drafts: weekly status email, update narrative, basis of schedule, EoT notice letter, milestone table, look-ahead, one-pager, MPR section and meeting slides from the open schedule, every number cited",
  "short": "Drafts",
  "category": "compare",
  "tier": 2,
  "stories": 9,
  "cluster": "wf"
 },
 {
  "id": "F197",
  "name": "Generator data: task scope and activities with daily output, levelling on a range, library package, scope update, cost versions and snapshots",
  "short": "Generator data",
  "category": "plan",
  "tier": 3,
  "stories": 7,
  "cluster": "gen"
 },
 {
  "id": "F196",
  "name": "Period map: zone items by period coloured by the status of their work, play, baseline compare, and the task report per period",
  "short": "Period map",
  "category": "plan",
  "tier": 3,
  "stories": 2,
  "cluster": "gen"
 },
 {
  "id": "F195",
  "name": "Generated views: line of balance by zone set, look-ahead grouped by fields, task fields set on a selection, P6 codes and BI tables",
  "short": "Generated views",
  "category": "plan",
  "tier": 3,
  "stories": 5,
  "cluster": "gen"
 },
 {
  "id": "F194",
  "name": "Schedule generator: methodology, zone sets and scope sets as tables, generator options, Generate from template with preview and cycle check, and Regenerate",
  "short": "Schedule generator",
  "category": "plan",
  "tier": 3,
  "stories": 12,
  "cluster": "gen"
 },
 {
  "id": "F185",
  "name": "Recipes: ALICE Recipe Matrix recipes, operations and graph, adjacency groups, recipe library, selective import and export",
  "short": "Recipes",
  "category": "plan",
  "tier": 3,
  "stories": 5,
  "cluster": "alice"
 },
 {
  "id": "F191",
  "name": "Logic review: links inside a selection, soft or hard logic, and the driving path on the Gantt",
  "short": "Logic review",
  "category": "plan",
  "tier": 3,
  "stories": 3,
  "cluster": "alice"
 },
 {
  "id": "F192",
  "name": "Optimize: solutions and scenarios of any open project on one scatter, axes, clustering, favourite, compare and several plans",
  "short": "Optimize",
  "category": "plan",
  "tier": 3,
  "stories": 1,
  "cluster": "alice"
 },
 {
  "id": "F193",
  "name": "Site canvas: a whiteboard on the site plan beside the Gantt, blocks tied to tasks, colour, timelapse, group and filter",
  "short": "Site canvas",
  "category": "plan",
  "tier": 3,
  "stories": 8,
  "cluster": "alice"
 },
 {
  "id": "F182",
  "name": "GridCraft spreadsheet: open a workbook, edit it in the full grid, review the save as a pending change",
  "short": "GridCraft spreadsheet",
  "category": "exchange",
  "tier": 3,
  "stories": 1,
  "cluster": "gridcraft"
 },
 {
  "id": "F200",
  "name": "Reviews and sign-off: a document, a baseline or a schedule change through signed steps in revision cycles, with revision history, audit trail and version history",
  "short": "Reviews and sign-off",
  "category": "control",
  "tier": 3,
  "stories": 1,
  "cluster": "gridcraft"
 },
 {
  "id": "F201",
  "name": "Tutorials: the real-user workflows as short animations, grouped by cluster, searchable by rank tier, each with its steps and Try it on Home",
  "short": "Tutorials",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "c10"
 },
 {
  "id": "F202",
  "name": "Files: the granted folders of this computer in the Home work pane, filtered by kind, a schedule sent to the import check",
  "short": "Files",
  "category": "workspace",
  "tier": 3,
  "stories": 1,
  "cluster": "w1"
 },
 {
  "id": "F203",
  "name": "Web preview: an http(s) page in a sandboxed frame of the Home work pane, with viewport widths, zoom, reload and open in a new tab",
  "short": "Web preview",
  "category": "workspace",
  "tier": 3,
  "stories": 1,
  "cluster": "w1"
 },
 {
  "id": "F199",
  "name": "PdfCraft PDF editor: open a PDF, read, comment, fill, sign, redact or OCR it, every save kept as a version",
  "short": "PdfCraft PDF editor",
  "category": "exchange",
  "tier": 3,
  "stories": 1,
  "cluster": "gridcraft"
 },
 {
  "id": "F178",
  "name": "Solver challenge: priority rules on PSPLIB j30 / j120 and the construction demo, a reproducible leaderboard",
  "short": "Solver challenge",
  "category": "help",
  "tier": 3,
  "stories": 1,
  "cluster": "com"
 },
 { "id": "F204", "name": "Feedback inbox: notes sent from the Feedback button with their pinned elements, status and export", "short": "Feedback", "category": "help", "tier": 3, "stories": 1, "cluster": "w1" },
 { "id": "F206", "name": "Skills: every assistant skill, which ones Auto may pick, last used dates, own skills, and health (copies, unused, broken groups)", "short": "Skills", "category": "automation", "tier": 3, "stories": 1, "cluster": "w2" },
 { "id": "F205", "name": "People & Access: people, roles, last sign-in, projects granted, per-member AI access and the 90-day access log (owners and server admins)", "short": "People & Access", "category": "automation", "tier": 3, "stories": 1, "cluster": "w2" },
 { "id": "F207", "name": "Pipeline: the schedule's inputs, engine runs, checks and views as cards flowing into one report; run what changed, trace, review marks, comments, charts and templates (Simple or Full)", "short": "Pipeline", "category": "control", "tier": 3, "stories": 1, "cluster": "w2" },
 { "id": "F208", "name": "Now vs Levelled: Skedy's levelling proposal beside the schedule in force, with Apply and Reject (the Simple mode tab in Full)", "short": "Now vs Levelled", "category": "compare", "tier": 3, "stories": 1, "cluster": "w2" },
 { "id": "F209", "name": "Baselines Manager: Maintain Baselines (copy, convert, restore, delete, types), Assign Project + 3 User Baselines, selective Update Baseline diff preview, and multi-baseline EVM", "short": "Baselines Manager", "category": "compare", "tier": 2, "stories": 5, "cluster": "w2" },
 { "id": "F210", "name": "Resource Curves & Financial Periods: 21-point RSRCCURVDATA curve editor, editable Financial Period Calendars, Store Period Performance (TASKFIN/TRSRCFIN), and Top-Down Estimation", "short": "Curves & Periods", "category": "resources", "tier": 2, "stories": 6, "cluster": "w2" },
 { "id": "F211", "name": "Global Change: structured P6 If (All/Any) -> Then / Else rule builder, dry-run field-level diff table preview, exception log, CSV/JSON export, and atomic Commit with Undo", "short": "Global Change", "category": "automation", "tier": 2, "stories": 1, "cluster": "w2" },
 { "id": "F212", "name": "Engine Benchmark: dedicated benchmark tab and headless harness for CPM pass, resource levelling, and P6 XER import parse against committed fixtures and baselines", "short": "Engine Benchmark", "category": "control", "tier": 2, "stories": 1, "cluster": "w2" },
 { "id": "F213", "name": "Enterprise Dictionaries: Step Templates with bulk Assign Steps, 5-tier effective-dated RSRCRATE & Roles/Shifts, hierarchical Cost Accounts tree, Project-Wide Expenses register, and Shared Dictionaries", "short": "Enterprise Dictionaries", "category": "resources", "tier": 2, "stories": 7, "cluster": "w2" },
 { "id": "F214", "name": "EPS & Multi-Project Workspace: EPS hierarchy tree editor with OBS managers and portfolio rollups, multi-project side-by-side editable Activities and Gantt across heterogeneous formats, and cross-project external link editor", "short": "EPS & Multi-Project", "category": "workspace", "tier": 2, "stories": 5, "cluster": "w2" },
 { "id": "F215", "name": "AI & Agents Hub: unified Models & Defaults, Local/Cloud/CLI/Hermes providers, 10 in-app scheduling specialists, Capabilities & Skills, Memory & External Agents MCP, Permissions, and Developers / CLI & MCP", "short": "AI & Agents Hub", "category": "automation", "tier": 2, "stories": 10, "cluster": "w2" },
 { "id": "F216", "name": "Check Setup: live Connection Status Doctor probing local model servers, cloud providers, local CLIs, network reachability, and proxy settings", "short": "Check Setup", "category": "automation", "tier": 2, "stories": 2, "cluster": "w2" },
 { "id": "F217", "name": "Schedule Chat: docked and floatable OpenXER-parity schedule chat with live tool-call timeline, Copy table for Excel, clickable Activity IDs, Ask/Edit dry-run CPM diff, and / @ autocomplete", "short": "Schedule Chat", "category": "automation", "tier": 2, "stories": 10, "cluster": "w2" },
 { "id": "F218", "name": "Simple Workflows & Progress Update: advance Data Date, status active and due-this-week tasks, detect out-of-sequence progress, inspect slipped critical drivers, and export 2W/3W/6W Field Look-Ahead tables", "short": "Simple Workflows & Progress Update", "category": "control", "tier": 2, "stories": 7, "cluster": "w2" },
 { "id": "F219", "name": "What-If Recovery & Delay Impact: sandboxed 4-lever recovery lab (Crash, Fast-Track, Calendar Shift, Level Crew) and Simple Change Order TIA fragnet builder with milestone variance and 1-page export", "short": "What-If Recovery & Delay Impact", "category": "risk", "tier": 2, "stories": 7, "cluster": "w2" },
 { "id": "F220", "name": "How-to Center: searchable task-based planner user guides (Getting Started, Demo, Import, Build, F9 CPM, Baselines, Weekly Progress, Recovery/TIA, Reports/Export, and P6/MSP/Spider Glossary) reachable by F-number", "short": "How-to Center", "category": "help", "tier": 2, "stories": 3, "cluster": "w2" },
 { "id": "F221", "name": "Practice Lessons: interactive hands-on Learn mode with 8 sandboxed lessons (activities, FS/SS/FF links, F9 CPM & float, calendars, baselines, weekly progress, 3-week look-ahead, reports) with live auto-checking and Show me", "short": "Practice Lessons", "category": "help", "tier": 2, "stories": 3, "cluster": "w2" },
 { "id": "F222", "name": "Value & SDPM Lifecycle: One Project Value Function (Client/Contractor/Joint projections), pDRAG x Vd activity value impact, P50/P80 NPV curve, SDPM Fever Chart, counterfactual What-If & rcpsp-rl recovery, COD/RFSU turnover gate, and cited Handover Dossier", "short": "Value & SDPM", "category": "control", "tier": 2, "stories": 14, "cluster": "w2" }
];
