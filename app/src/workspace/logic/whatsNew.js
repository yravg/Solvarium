// What's new (F102): the recorded list of updates and the guided tour over them. Pure data and helpers, no React and no DOM, so a node test can check the whole registry.
//
// A release groups entries; an entry is one thing a wave built (id = board or feature code such as L-01 or F19) or one item that is coming soon.
// status: 'new' (a window or control that did not exist), 'improved' (an existing one got a switch or more reach), 'soon' (planned, or waiting on the owner or an outside service).
// A step opens something and points at one control:
//   { open: 'F19', props?, target?, text }   open that window (props reach it as `props`), then point at the element data-testid=target (no target = the window itself)
//   { tab: 'gantt', target?, text }          switch the main tab, then point
//   { select: true, ... }                    also select the first activity of the open project (api.select), for steps that need one
// The tour always starts on the 1km road #5 demo (DEMO). Add an entry with `node scripts/whatsnew-add.mjs` (documented in CLAUDE.md Commands); the 'Take a tour' rows
// of the View menu are separate (onboarding/TourLaunch.jsx) and so is the changelog page of the Help menu (help/releases.js).
import { MAIN_TABS, LAB_TABS } from './headerNav.js';
import { bestEffort } from '../../util/safe.js';

export const DEMO = { key: 'demo-spider-5', code: 'SP-ROAD-5' };
export const STATUSES = ['new', 'improved', 'soon'];
export const KNOWN_TABS = [...MAIN_TABS, ...LAB_TABS];

const s = (open, target, text, props) => ({ open, ...(target ? { target } : {}), text, ...(props ? { props } : {}) });
const t = (tab, target, text) => ({ tab, ...(target ? { target } : {}), text });
const e = (id, status, title, summary, ...steps) => ({ id, status, title, summary, windowId: steps[0].open || steps[0].tab, steps });
const gap = (entry, text) => ({ ...entry, gap: text }); // what the entry still lacks (the board's "missing" column)

export const RELEASES = [
  { id: 'xlg-addin', date: '2026-10-24', title: 'Solvarium for Excel', entries: [
    gap(e('XLG-231', 'new', 'Solvarium for Excel', 'Excel\'s own window with the Solvarium add-in tabs: Solvarium, Solvarium Field and Solvarium Contract. The linked workbook sits in the grid as Save workbook would write it; every command opens its window as a task pane, a dialog or a sheet tab, and Alt+Q searches every command.',
      s('F144', 'f144', 'The add-in host: pick a tab, then a command.')), 'Commands of cards XLG-233 to XLG-236 show what they will do until their windows land.'),
    e('XLG-235', 'new', 'Reports, Export center and Activity log in the add-in', 'The Report menu, PDF and Deck open the report builder, the A4 page preview and the slide preview of the same report. Export center lists every file the add-in writes, when each last ran and the recent files to download again. Activity log shows who changed what, every export and scenario save, with Undo to here and a CSV of the log.',
      s('F159', 'f159', 'Every writer, its last run and the recent files.'),
      s('F160', 'f160', 'Who changed what, newest first.'),
      s('F116', 'f116', 'Report builder: pick a report and its sections.', {"cmd":"builder"})),
    e('XLG-238', 'new', 'Add-in demo projects', 'Four synthetic offshore demos on the Demos shelf open the whole Excel add-in with data: a vessel Gantt workbook with Name Manager and NTP sheet, a DSV tie-in campaign, an HLV and PLV campaign with field reports, and a contract with completion dates and Exhibit C.',
      t('projects', 'catalog-card-XLG-VSL', 'Clone the vessel workbook demo, open it, then open Solvarium for Excel.'),
      s('F144', 'f144', 'Every add-in command now reads the demo\'s numbers.')),
  ] },
  { id: 'xlg-rates', date: '2026-10-21', title: 'Solvarium Field: vessel profiles and production rates', entries: [
    gap(e('XLG-207', 'new', 'Vessel profiles', 'A versioned library of vessel profiles: every curve keeps its basis and traces back to the DPR rows it came from. Import a close-out report, keep one report per day, hold suspect values as checks, confirm activity types and add remarks next to a DPR cell without changing its number.',
      s('F140', 'f140', 'Vessel profiles window.')), 'A scanned PDF waits for OCR; no OCR engine is bundled.'),
    e('XLG-215', 'new', 'Production-rate dashboard', 'The close-out look of one vessel profile, full screen: daily rate with P10 / P50 / P90 and flagged days, learning curve and fit, S-curve against the plan, downtime by cause, repairs, the dive event histogram and Pareto, and the hook-up activity x location matrix. Every panel shows its basis.',
      s('F141', 'f141', 'Production-rate dashboard.')),
    e('XLG-220', 'new', 'Rates to the schedule', 'A profile rate becomes a duration with every basis step shown, a line text expands into the template activities, and the result feeds a P6 draft copy, Spider, AIRL and the risk model. The base schedule is never touched.',
      s('F142', 'f142', 'Rates to the schedule window.')),
    e('XLG-224', 'new', 'Rate forecast and benchmark', 'Earned against planned, the rate alarm, the finish by method with its band, the weekly report and the actuals draft; month benchmark, vessel pairs on the same basis only, the tender estimate with its range, lessons and questions answered from the profiles with their source.',
      s('F143', 'f143', 'Rate forecast and benchmark window.')),
  ] },
  { id: 'xlg-rules', date: '2026-10-21', title: 'Solvarium standards as Rules', entries: [
    gap(e('XLG-187', 'new', 'Standards library', 'Company, client and contract standards with inheritance, rights and pins per project version; a newer version shows its diff and moves a project only on Upgrade. Share a standard as one .solstd file; an import is a copy owned by your tenant.',
      s('F137', 'f137', 'Standards library window: Library, Pins and Packs.')), 'The .solstd file is not signed; the board\'s SHA-256 seal is not built.'),
    e('XLG-191', 'new', 'Rules and bindings', 'Every rule typed with value, unit, range, clause and state. An edit re-runs the test vectors and a failing one keeps the rule draft; a value out of range blocks saving as confirmed. Bindings map each rule to the core engine setting it fixes; an unresolved one blocks Apply. The evidence stamp names the standard, rule, driver and run.',
      s('F138', 'f138', 'Rules and bindings window.')),
    e('XLG-200', 'new', 'Apply a standard in one step', 'Preview the options, CDs and checks a standard changes, then apply it: the state before is saved first and every CD is stamped. Unapply restores it. Risk to CD and LD at the standard\'s P-level, and one standard run over many sources.',
      s('F139', 'f139', 'Apply a standard window.')),
  ] },
  { id: 'xlg-field', date: '2026-10-21', title: 'Solvarium Field: field reports and daily monitoring', entries: [
    e('XLG-100', 'new', 'Field reports inbox and review', 'Pick the vessel report folder: every file is classified by its name and folder, personal-data files are excluded and never opened. Review shows the extracted values a person must see in 7 queues; a decision needs a reason and keeps both values.',
      s('F126', 'f126', 'Field reports window: Inbox and Review.')),
    gap(e('XLG-105', 'new', 'Extract from PDF, Excel and Word', 'Read a field report in place: PDF text layer and signature integrity, vessel DPR workbooks with totals recomputed, MOM Word files with items, actions and tracked changes. Only values are kept; findings go to Review.',
      s('F127', 'f127-files', 'Read PDF, Excel or Word field reports.')), 'No OCR engine: values of a scan go to Review for a person.'),
    e('XLG-120', 'new', 'DPR to schedule and downtime', 'Paste a DPR time log: proposed Logbook rows, the day closes at 24.00 h, only a confirmed DPR is posted. Paste downtime rows: hours by cause per vessel and claimable standby.',
      s('F128', 'f128', 'DPR to schedule window.')),
    e('XLG-128', 'new', 'POB, actions and gates', 'POB against beds from a POB list without its name, passport or ID columns; the action register from the MOMs read; the MWS chain holds an install without its certificate.',
      s('F129', 'f129', 'POB, actions and gates window.')),
    gap(e('XLG-140', 'new', 'Report standards', 'One report standard per vessel type on synthetic samples: the DPR core with its 14 sections, the DSV, HLV and PLV blocks with their KPIs, MOM and POB, the file naming check and revisions with a reason and sign-off.',
      s('F134', 'f134', 'Report standards window.')), 'The workbook templates are not written yet; the samples are synthetic.'),
    gap(e('XLG-159', 'new', 'New book', 'Start a project in three steps: project code, time zone and cut-off, vessels with their profile, then the R0 file names by the naming rule. A file already in the folder is never overwritten.',
      s('F135', 'f135', 'New book window.')), 'Names only: the files are named, not written.'),
  ] },
  { id: 'xlg-contract', date: '2026-10-21', title: 'Solvarium Contract: completion dates, time to CD, risk and Exhibit C', entries: [
    e('XLG-167', 'new', 'Contract dates', 'The CD register of the contract: every CD with basis, required and stated date, delta, actual or driver forecast, LD reference and the milestones it maps to; the NTP register with the chain and the broken campaign interval, key dates, a dated and sourced CD history, the scope tree with struck items, and one CD as terms beside the four bases. Export to Excel.',
      s('F130', 'f130', 'Contract dates window.', {})),
    e('XLG-175', 'new', 'Time to CD', 'Days left to every open CD, time used against progress, countdown bands, the forecast and float of P6, Spider, Excel, AIRL and the open schedule with the Driver picker, the driving path into the CD with drag, and the interfaces that move a CD.',
      s('F131', 'f131', 'Time to CD window.', {})),
    e('XLG-179', 'new', 'CD risk, LDs and payments', 'P50, P80, P90 and the chance to meet each CD, LD exposure deterministic and at P80 against the cap with draft flags, a disputed term both ways with the amount at stake, EoT notice time bars and the payment milestones that move with the CDs.',
      s('F132', 'f132', 'CD risk window.', {})),
    e('XLG-183', 'new', 'Exhibit C compliance', 'Every Exhibit C requirement as one check with its clause: automatic checks on the schedule, manual checks that pass only with evidence, the submission calendar with late items in red, and the 60-day look-ahead with an A4 Excel export.',
      s('F133', 'f133', 'Exhibit C window.', {})),
  ] },
  { id: 'xlg', date: '2026-10-19', title: 'Excel Gantt Studio', entries: [
    e('XLG-1', 'new', 'Excel sync', 'Push a bar of the imported vessel workbook; the row ripples, standard-sequence breaks show as notes, and Save workbook writes it back with names and milestone sheets in step.',
      s('F114', 'f114', 'Excel sync window.')),
    e('XLG-5', 'new', 'Workbook viewer', 'The workbook as Solvarium writes it: sheet tabs, formula bar, changed cells shaded, milestone cells computed by Solvarium marked. Scenario book shows one Gantt and milestone sheet per chat scenario.',
      s('F115', 'f115', 'Workbook viewer window.')),
    e('XLG-10', 'new', 'Word, PDF and PowerPoint reports', 'Schedule health, DCMA, vessel campaign and scenario comparison reports from the open schedule.',
      s('F116', 'f116', 'Reports window.')),
    e('XLG-9', 'new', 'Vessel movement', 'Each vessel on a field map with a day slider, and a time-location chart with SIMOPS marks (lighter when one vessel works and another stands by). The map stays with every saved version.',
      s('F117', 'f117', 'Vessel movement window.')),
    e('XLG-60', 'new', 'HLV book', 'The heavy-lift vessel book as an hourly Gantt: baseline, actual and forecast on one row, legacy midnight files filled from the Logbook, close period once per DPR, print plan, reissue refused when nothing changed, and dashboard tiles that name the sheet behind them.',
      s('F122', 'f122', 'HLV book window. Load the sample book to see it.', {})),
    e('XLG-65', 'new', 'HLV registers', 'Lift register with hook load from the DAF and an engineer sign-off over the limit, pile log, hook-up tracker with ticks, SIMOPS matrix, barge release only when every seafastening is cut and the CoA is in, vessel pool clashes and the bunker date.',
      s('F123', 'f123', 'HLV registers window.', {})),
    e('XLG-80', 'new', 'PLV book', 'The pipelay vessel book: KP Gantt whose labels follow the KP you type, lay log close-out with repair rate, day rate, zero-joint shifts that need a standby code, end-of-lay scenarios, S-curve, vessel time by cause and party, and sign-off.',
      s('F124', 'f124', 'PLV book window. Load the sample book to see it.', {})),
    e('XLG-89', 'new', 'PLV registers', 'Pipe tally with heat search, cargo per shipment that must balance, the pipe-on-board stock-out warning, crossings with as-laid KP and NCR, A&R log, heads against the target box (a head out of the box proposes a metrology job to the DSV book) and the handover certificate.',
      s('F125', 'f125', 'PLV registers window.', {})),
    gap(e('XLG-20', 'new', 'DSV schedule', 'The diving support vessel book as a 4 h Gantt: status codes read as fabrication, shutdown and operator scope, links read from the Start and Finish formulas, one cut-off per data date from a folder of books, and a revision diff matched by stable ID with renames to confirm.',
      s('F118', 'f118-load', 'DSV schedule window. Load the sample book to see it.', {})), 'A folder of cut-off books cannot be imported yet: the cut-offs and diff use the sample folder.'),
    gap(e('XLG-32', 'new', 'DSV logbook and charter', 'The start-only Logbook with End taken from the next Start, the 24 h day check with the 00:00 split, breakdowns, Grey-area hours, and the charter hours and day-rate cost per category per month with allowances and the standby claim, saved as an Excel sheet.',
      s('F119', 'f119-load', 'DSV logbook and charter window. Load the sample book to see it.', {})), 'The 00:00 splits and End fixes are listed, not written back into the book.'),
    gap(e('XLG-40', 'new', 'DSV dashboard and S-curve', 'Dashboard sealine blocks and the DPR text worked out live from the Gantt, stale typed values with Use computed or Keep typed, spool counts from the register, and the S-curve with planned, actual and forecast saved as an Excel sheet.',
      s('F120', 'f120-load', 'DSV dashboard and S-curve window. Load the sample book to see it.', {})), 'Month periods only; the dashboard uses the sample book, and the native S-curve chart is not written into the book.'),
    gap(e('XLG-50', 'new', 'DSV registers and book health', 'Spools register with status from the Gantt, removals, name variants and the crane lift check, the punch list that closes only with evidence, handover certificates, the repair fragnet, and a workbook health check with Fix or Ignore (with a reason) and a Solvarium Report sheet.',
      s('F121', 'f121-load', 'DSV registers and book health window. Load the sample book to see it.', {})), 'Fixes are listed as writes, not applied to the book; external link targets cannot be checked in the browser.'),
  ] },
  { id: 'ui-motion', date: '2026-10-19', title: 'Smoother menus, dialogs and tabs', entries: [
    e('UI-MOTION-1', 'improved', 'Menus, dialogs and tabs animate', 'Dialogs fade and zoom in and out, menus and popovers drop in and fade away, tooltips rise in, and the underline of a tab row slides to the tab you pick. Off when your system or Settings > Appearance asks for reduced motion.',
      t('gantt', null, 'Open a menu or a dialog and close it again: it animates in and out. Pick another tab in a tab row: the underline slides to it.')),
  ] },
  { id: 'aud2-forensic', date: '2026-10-18', title: 'Forensic depth for P6 planners', entries: [
    e('AUD2-D1', 'new', 'Calculation options panel', 'See and set the progress logic (retained logic, progress override, actual dates) and the critical rule (total float or longest path), see the data date the schedule is calculated with, and whether the engine on screen honours each one.',
      s('F110', 'f110-rows', 'Each option, where it comes from, and Honoured or Display only.')),
    e('AUD2-D2', 'new', 'Out-of-sequence progress', 'Every link whose successor progressed before FS, SS, FF or SF plus lag allow, from the actual dates, with a count. Click a row to see the pair in the Gantt.',
      s('F111', 'f111-count', 'How many links are out of sequence.')),
    e('AUD2-D3', 'new', 'As-planned vs as-built', 'Pick a baseline version and an update: planned against actual start, finish and duration per activity, the variances, the slipped activities and the completion delta.',
      s('F112', null, 'Pick the baseline and the update.')),
    e('AUD2-D4', 'new', 'TIA wizard', 'Pick the updates and the delay events with their fragnets, run AACE 29R-03 MIP 3.6 or 3.7, read the completion delta in working and calendar days and the activities that became critical, export Markdown.',
      s('F113', 'f113-method', 'The method used, named.')),
  ] },
  { id: 'help-f-selfields', date: '2026-10-17', title: 'Spider help parity, wave F: Select fields', entries: [
    gap(e('HT-109', 'new', 'Select fields from the Gantt table', 'Columns... in the Gantt table menu opens Spider\'s Select fields window: all 212 standard activity fields by group, plus one field per cost component, cost centre, material, material set and material centre, with the expenditure, comparison and risk columns. Click a new column\'s header to sort by it.',
      t('gantt', null, 'Right-click a column header and pick Columns... to choose fields.')), '142 of the 212 standard fields show the imported Spider column or a blank cell until SchedMate computes them; risk columns of objects are blank.'),
  ] },
  { id: 'help-e1', date: '2026-10-16', title: 'Spider help parity, wave E1: calculation', entries: [
    e('HE1-01', 'new', 'Overtime objects', 'Overtime objects with a calendar, a cost component and a percentage per hour, for chosen resources. They price the assignment cost; the largest percentage wins.',
      s('F57', 'f57-oto', 'Add an overtime object: code, calendar, component, percent, resources.', {})),
    e('HE1-02', 'improved', 'Fixed cost per assignment and EVA formulas', 'Fixed cost on an assignment now enters the FX cost component. VAC%, TCPI, PSc and PSp follow the help formulas.',
      s('F46', 'f46', 'The EVA indicators use the help formulas.', {})),
    e('HE1-03', 'improved', 'Cost and productivity periods', 'Cost component periods take a finish date, a recurrence and Use in calculations; resource cost periods price assignments by day; assignment productivity periods lengthen or shorten the work. The cost roll-up now includes the overtime surcharge.',
      s('F32', 'f32-grand', 'The cost total follows the periods and overtime.', {})),
    e('HE1-04', 'new', 'Fixed teams and team lag units', 'A team can take a fixed part of the volume (units or percent) or a fixed duration; the rest is shared by the other teams. A team lag can be hours, days, volume units or percent of volume.',
      s('F51', 'f51-teams', 'Pick an activity with teams and set the lag unit.', {"tab":"teams"})),
    e('HE1-05', 'improved', 'Set project values from Monte Carlo', 'Set Optimistic, Most likely or Pessimistic values besides the percentile.',
      s('F66', 'f66-setvalues-p', 'Choose Pessimistic to write the pessimistic durations.', {})),
    e('HE1-centreqty', 'new', 'Resource centre Quantity [Scheduled]', 'Simple-sum switch on a resource centre and a Quantity column per centre on the activity table.',
      s('F17', 'f17-centre-simple', 'Tick to count each member at its own maximum.', {"page":"gantt"})),
  ] },
  { id: 'help-wave-e3', date: '2026-10-16', title: 'Spider help parity, wave E3: objects and books', entries: [
    e('E3-01', 'new', 'Overtime objects', 'Named overtime periods with a calendar, a percent per cost component and their resources, with group edit. They price the cost of their resources and are also a reference book.',
      s('F57', 'f57-tab-overtime', 'Open the Overtime tab.', {"tab":"overtime"}),
      s('F57', 'f57-obj', 'Add, edit, delete and group-edit overtime objects here.', {"tab":"overtime"})),
    e('E3-02', 'new', 'Period and structure books in Data Transfer', 'Resource, cost, material and productivity period books (by object or by type), resource production, overtime, skill assignments, phases, structures, nodes and the performance archive transfer into the project like any table.',
      s('F103', 'f103-table', 'Pick a period, overtime, structure or archive table.', {})),
    e('E3-03', 'new', 'Document columns, rows and Save as', 'In a table document: add columns from another document in a chosen order, select objects of a reference book (by type or one by one) as rows, and Save as under a new code and version with an overwrite prompt.',
      s('F70', 'f70-addcols', 'Pick another document and tick the columns to add.', {}),
      s('F70', 'f70-selobj', 'Insert rows from a reference book.', {}),
      s('F70', 'f70-saveas', 'Save the document under a new code and version.', {})),
    e('E3-04', 'new', 'Portfolio: objects, users and assignments', 'Consolidate resources, materials and cost centers from sub-projects, distribute them back, give users the Open portfolio right and a Phases page, and see assignment dates and float in the resource assignments table.',
      s('F74', 'f74-userphases', 'Choose the phases a user works on.', {})),
    e('E3-05', 'new', 'More books: groups, linear characteristics, actuals', 'Material and resource group trees, linear characteristics shared out to activities by Start / End Location (Distribute by location), actual material costs, and the dates of an actual period are reference books or editable.',
      s('F48', 'f48-newbook-kind', 'Pick Linear characteristics, Material structure or Actual material costs as the kind.', {"tab":"books"}),
      s('F34', 'f34-archive', 'Select an archived period to change its start and finish.', {})),
    e('E3-06', 'new', 'References on objects', 'Resources, materials, centers and departments carry a list of references (documents, sites, folders) with notes. Stored only, not used in calculation.',
      s('F104', 'f104-tab', 'Open the References page of an object.', {})),
    e('E3-07', 'new', 'Period pages, PBS book, phase and cost component properties', 'An archived actual period has Notes, References, Materials, Cost components and Material sets pages, edited for one or several periods with Add new / Replace all. The Projects (PBS) book edits the programme PBS. Phases and cost components open a properties window with References and path buttons. A document can be sent by e-mail (a link; you attach the file). All stored only, not used in calculation.',
      s('F34', 'f34-pages', 'Pick one or more periods, choose a page and apply.', {"tab":"archive"}),
      s('F104', 'f104-tab', 'Open the References page of a phase or cost component.', {}),
      s('F70', 'f70-mail', 'Open the e-mail link for a document.', {"tab":"doc"})),
  ] },
  { id: 'help-wave-e4', date: '2026-10-16', title: 'Reports, export, print, access and web from the Spider help', entries: [
    gap(e('E4-01', 'new', 'Workspace options and Column names', 'The Primary, Additional and New projects pages of Workspace options, and the Column names page that renames the bracket words of column names everywhere.',
      s('F40', 'f40-spider', 'Pick a page, change an option, rename a bracket word.')), 'Options marked Stored have no screen that reads them yet.'),
    gap(e('E4-02', 'improved', 'Report periods and shape', 'Report period (whole project, dates, to data date, shift, from data date), Total only, blank rows and columns, and ask for version and period before the report.',
      s('F47', 'f47-span-box', 'Choose the period of the report.', {"tab":"report"})), 'Baseline version, Materials, All Resources Quantity and Overloads standard reports are open.'),
    e('E4-03', 'improved', 'Export Full values, zero blanks, Spider_Code', 'Table exports can round to your decimals, replace blanks with zeros and add hidden columns; MS Project export can write the Spider_Code field.',
      s('F12', 'f12-full-values', 'Untick Full values to round.', {"format":"csv"})),
    gap(e('E4-04', 'improved', 'Print right part and diagrams', 'The right table part prints after the chart, on the last page column if you choose, and diagram panels print under each page column.',
      s('F47', 'hwd-pm-rc-tf', 'Tick the columns of the right part.', {"tab":"print"})), 'Diagram panels print only while the Gantt tab shows them.'),
    e('E4-05', 'improved', 'Table and object rights in tables', 'The tables obey the table rights and object rights of the user you act as: refused edits say why, and hidden objects disappear.',
      s('F74', 'f74-tab-rights', 'Set a right, then act as that user in a table.', {"tab":"rights"})),
    e('E4-06', 'improved', 'Web page for product accounts', 'The /view/ sign-in page also lists the projects that sign in with a product account.',
      s('F40', 'f40-startup', 'The web start-up options and address.', {})),
    gap(e('E4-07', 'new', 'Practice mailbox and transport state', 'Distribution can use a practice mailbox to try send and receive; FTP and SFTP say clearly that receiving is not connected.',
      s('F74', 'f74-trpick-mock', 'Pick the practice mailbox.', {"tab":"dist"})), 'Receiving from FTP or SFTP is an owner decision.'),
    e('W-57b', 'new', 'Add a new storage with a folder dialog', 'Projects and documents: Add storage opens Spider\'s window. Select opens the Windows folder dialog; the folder\'s schedule files list in the storage, Spider versions grouped per code with a Ver / Date pane, and every storage splits rows by file type. Project folders gets + Add folder and + Add file.',
      t('projects', 'lib-add-folder', 'Add a folder here, or open Projects and documents: Add storage, then Select.')),
  ] },
  { id: 'help-e2', date: '2026-10-16', title: 'Spider help parity, wave E2: links, diagrams, formulas', entries: [
    gap(e('E2-01', 'new', 'Formulas window', 'Formula Table with groups, Execute, Execute group and Execute automatically after scheduling; targets are activity user fields plus Name, Duration, Volume and Priority; a Formulas button on the Gantt table toolbar runs on the rows shown. New text, math and Contains functions.',
      s('F108', 'f108-table', 'Pick a formula; double-click executes it on the activity table.'),
      s('F108', 'f108-exec-group', 'Execute group runs every formula of the selected group.')), 'Targets on the resource and material tables not built (they have no user fields here)'),
    gap(e('E2-02', 'new', 'Links window and neighbours diagram', 'Second link of a pair, extra link columns, Shift-drag between phases on the Activity Network, create preceding or succeeding activities from the neighbours diagram, find backward and from cursor.',
      s('F55', 'f55-show-wbs', 'Show WBS draws phase frames; Shift-drag an activity into another frame.')), 'Template and print preview not on the neighbours window'),
    e('E2-03', 'new', 'Messages and Managers columns', 'The Activity Gantt can show the number of chat messages and the managers of each activity.',
      t('gantt', null, 'Add the Messages and Managers columns from the column chooser.')),
    e('E2-04', 'new', 'Assignment and OBS pop-ups', 'Right-click an assignment row for Properties and Delete assignment. The OBS diagram adds departments on the same level or one level lower, and deletes them.',
      s('F55', null, 'Open the OBS view and right-click a department.')),
    e('E2-05', 'new', 'Formulas: auto-run and insert', 'Formulas flagged for performance input or cost calculation run after those steps. Insert field and Insert function put text at the cursor.',
      s('F108', 'f108-ins-field', 'Pick a field to insert it in the formula.')),
    e('E2-06', 'new', 'Neighbours diagram look', 'Color and Form of an activity box, General structure, Undo selection and Grid on the toolbar, and a Links Diagram button on the Links page.',
      s('F55', 'f55-grid', 'Toggle the grid on the neighbours diagram.'),
      s('F55', 'f55-general', 'General structure fits the diagram.')),
    e('E2-07', 'new', 'Change codes on paste', 'Paste activities with a prefix, postfix, volume and duration coefficients, or replace from the Nth symbol. A duplicate code stops the paste.',
      s('F26', 'f26-recode', 'Open the change-codes block before pasting.')),
    gap(e('E2-08', 'new', 'Direct neighbours filter', 'A beam filter can keep only the activities linked directly with the selected one.',
      s('F24', 'f24-beam-direct', 'Tick Linked with selected only.')), 'Expand to assignments not built'),
    e('E2-09', 'new', 'Insert at phase level and Expand to assignments', 'Insert a row at the level of the selected phase from the Rows tab; the Filters pane has Expand to assignments.',
      s('F26', 'f26-ins-level', 'Insert at the level of the selected phase.', {"page":"gantt"})),
    e('E2-10', 'new', 'Team rows and assignment pop-up', 'Teams show as rows among the assignments of an activity. The assignment and team pop-up menus offer Color, Copy and Paste colour, Filter, Replace, Cut and Paste, Remove from skill and Delete team.',
      s('F11', 'f11-grid', 'The Assignments table lists the same assignments; open a Gantt assignment row with the right mouse button for the pop-up.')),
    e('E2-11', 'new', 'Assignment table Start, Finish and Float', 'Table settings can show the activity early start, early finish and total float beside each assignment.',
      s('F11', 'f11-settings', 'Open Table settings and tick Start, Finish or Float.')),
  ] },
  { id: 'help-a', date: '2026-10-15', title: 'Spider help parity, wave A: Data transfer', entries: [
    e('HA-01', 'new', 'Data transfer window', 'Rows of a document or reference book go into resources, materials, calendars, links, assignments, cost components and centers, matched by linking fields, with a preview, counts and Undo.',
      s('F103', 'f103-source', 'Pick the document or reference book to transfer.', {}),
      s('F103', 'f103-table', 'Choose the project table the rows go to.', {}),
      s('F103', 'f103-link', 'Set the linking fields that match a row to a table row.', {}),
      s('F103', 'f103-apply', 'Transfer applies the preview as one step; Undo takes it back.', {})),
    e('HA-02', 'new', 'Typed reference books', 'Reference books of resources, materials, cost components, centers, assignments, links, calendars and weeks: create from the project, edit rows, export, and use as a Data transfer source. Script, filter and formula books are now applied to the project.',
      s('F48', 'f48-newbook-kind', 'Pick a project table as the kind and create the book from the project.', { tab: 'books' })),
  ] },
  { id: 'help-wave-d', date: '2026-10-15', title: 'Scripts, print and portfolio from the Spider help', entries: [
    gap(e('HWD-01', 'new', 'Script hooks, groups and history', 'A project script can run after a performance transfer, a levelling run or a cost step. Scripts have a code, groups, Execute group, a history you can repeat, load and insert from file, and a library file list.',
      s('F71', 'hwd-props', 'Set Code, Group and the Execute after boxes here.'),
      s('F71', 'hwd-scripts', 'Run a group, or the hooks of one trigger.')), 'The app has no separate cost calculation step, so the cost hook runs from the Run hooks button.'),
    gap(e('HWD-02', 'new', 'Print setup: scale, titles, page numbers', 'Print scale 50 to 1000 percent, title and subtitle, up to 5 header and footer lines with the pages they show on, page numbers, left or graphic part only, logo corner, legend pages, a page note, and a Print Templates Table.',
      s('F47', 'hwd-print-more', 'Set the options here; the preview follows.'),
      s('F47', 'hwd-tt', 'Edit the stored print templates as a table.')), 'Right table part, last vertical column and diagrams are saved but not drawn; the PNG export uses the first header line only.'),
    gap(e('HWD-03', 'new', 'Portfolio: properties, add from file, assignments, NPV and IRR, tree', 'Portfolio and project properties (several projects at once), Add project from file, a Resource assignments view, NPV and IRR columns in the register, a tree diagram of the hierarchy and project pop-up menus.',
      s('F75', 'f75-tab-props', 'Open Properties.', {"tab":"props"}),
      s('F75', 'f75-tab-resources', 'Resource assignments to projects.', {"tab":"resources"}),
      s('F75', 'f75-tab-diagram', 'Projects Hierarchy as a tree.', {"tab":"diagram"})), 'Calendar, manager, responsible and storage are labels; no real file or server storage; ASAP date does not apply to activity-level levelling.'),
    gap(e('HWD-04', 'new', 'Group work: Distribute, managers per phase, real Consolidate', 'Distribute cuts the open project into one sub-project per WBS phase and adds them to the programme; managers of a phase are picked from the user table; Consolidate merges the returned sub-projects back with the Merging objects choice (merge changes, leave existing, create as new) and a preview of changes and conflicts.',
      s('F75', 'f75-cmd-distribute', 'Distribute chosen phases.', {"tab":"commands"}),
      s('F75', 'f75-gw-mode', 'Choose how Consolidate merges.', {"tab":"commands"})), 'Sub-projects live inside the programme record (up to 2 MB each), not as files on a server; a value changed on both sides keeps the open project value.'),
    gap(e('HWD-05', 'new', 'Access rights: table rights, object rights, Document users', 'Per-table rights (Full, Edit existing, From reference books, View only) and per-object rights on top of the user, WBS and field-group model, with a Document users list that shows each person right per table.',
      s('F74', 'f74-tab-rights', 'Open Table and object rights.', {"tab":"rights"})), 'Rules only limit, never lift a role or node right. Enforced for script commands, chat agent Accept and returned distribution files; the grids on screen follow the role only. From reference books is enforced only where a value is known to come from a book (none of the script commands do).'),
    gap(e('HWD-06', 'new', 'Web sign-in page with a project list, startup and port options', 'The hosted viewer has one sign-in page at /view/ that lists the projects you are a user of, each with a choice of view (Performance input, Gantt chart; the help also lists Dashboard and Bind to IFC, which this viewer does not have). Workspace options gain Open a project on (Dashboard, Gantt or Projects home) and a Web port (8000 by default, as in the help) that builds the server start command, plus a stored Run the WEB server as startup choice.',
      s('F40', 'f40-startup', 'Startup and web access.', {"tab":"options"})), 'Real FTP, SFTP and hosted servers are not connected. The page cannot change the port of the server it runs on, so the port only builds the start command. Sites that sign in with product users keep their own page; the list shows access-code sites only.'),
    gap(e('HWD-07', 'new', 'References: relative path, full path, storage name', 'A reference path can be turned into a relative path (to the folder for relative paths), a full path, or a storage name in place of the storage folder. Windows paths and [Storage]/ names are kept as references and are not flagged as unsafe links.',
      s('F01', 'f01-ref-paths', 'Folder for the relative paths and the storages, then the three buttons on a document reference.', { page: 'references' })), 'References exist on activities only; phases, resources and the other objects have none. The base folder and storages are kept in this browser, not in the project. The [Name]/path notation for a storage is ours.'),
    e('HWD-08', 'new', 'Search and replace: restrictions and case', 'Find has Cell beginning only and Whole word only restrictions next to Case sensible; Replace uses the same rules. The scope is the Name or the ID column, or both.',
      s('F12', 'f12-options', 'Open Find (Ctrl+F) on the Gantt to see the restriction choice.')),
    gap(e('HWD-09', 'new', 'Text and Excel export: First Lines, Assignment Level; XER cost centre', 'A text (CSV) table export can write the field Codes line, the Names line, both or neither. An Assignment Level option writes the letter A in the Level field of each assignment row for performance input. The Primavera XER export can use a cost centre as the total cost of each activity.',
      s('F12', 'f12-xer-cost', 'Choose XER, then Use cost center as total cost.', { fmt: 'xer' })), 'The XER cost goes in a PROJCOST row per activity (P6 has no cost field on the activity) and phases are not written. Assignment Level is written for tables and the assignments table, not for a real performance input document. Search has no Backward direction or From cursor start.'),
    gap(e('HWD-10', 'new', 'Team chat: a picture with a text message', 'A chat message can carry one picture (png, jpeg, gif or webp up to 200 KB) and is shown under the text. A picture needs a text; svg is refused.',
      s('F74', 'f74-chat-image', 'Pick a picture next to the message.', { tab: 'chat' })), 'There is no per-activity message count column on the Gantt.'),
  ] },
  { id: 'wC', date: '2026-10-15', title: 'Help wave C: overloads, markers, Spider risk, dashboard', entries: [
    e('wc-overload', 'new', 'Resource overloads bar and peak options', 'A red bar under the Gantt marks days when a resource is booked above its quantity; right-click opens the overloads report. Peak options choose the resources left out of the peak workload.',
      t('gantt', null, 'Add Resource overloads from the Diagrams menu.'),
      s('F14', 'f14-peakopt', 'Peak options: which resources count.')),
    e('wc-markers', 'new', 'Markers', 'Dated lines and hatched bars on the Gantt, with recurrence, from the Markers tab of Signals and markers. Display only.',
      s('F52', 'f52-mtable', 'Marker table and Marker properties.', {"tab":"mtable"})),
    e('wc-risk-spider', 'new', 'Spider risk objects', 'Common risks (Start, Probability, Off schedule), risk exceptions, triggers whose states add up to 100 and are drawn one at a time, the trigger description table and diagram, risk impact (sensitivity and impact tornado), areas with parameters and Invert, the Risk Gantt, and a target value on the probability distribution. Risk periods are kept as data, exceptions are an approximation.',
      s('F66', 'f66-spider', 'Spider risk tab.', {"tab":"spider"})),
    e('wc-dashboard', 'new', 'Composable Dashboard pages', 'Add pages next to the overview with Diagram, Histogram, Pie, Tornado, Text and Picture elements; name, tag, size, decimals, colour; save and load layouts; zoom; Recalculate.',
      t('dash', 'dash-compose-bar', 'Page bar: pages, Add element, zoom, Recalculate, layouts.')),
    e('wc-formula', 'new', 'Formula Modifier and new functions', 'Formulas read the cell of the row above or below (A[-1]) or of the row where a field equals a value (A[Code, "x"]), and know #RowNumber, #LastRow, ColorRGB, SubString, FindString and Replace; parameters may be separated by semicolons. The Functions list in the formula editor shows each function with its description.',
      s('F49', 'f49-fn-substring', 'Pick a function to read its description.', {"tab":"formula"})),
    e('wc-model2d', 'new', '2D-Modeling grid diagram', 'A grid of sections (columns) by floors (rows) from two fields, each cell coloured Performed earlier, Performed during period or Background for a period, the data date or an animated moment; sort order, Skip blank values, empty delimiter column and colours. Baseline columns, deviation colour and the Activity Types page are not built.',
      s('F49', 'f49-m2', 'Choose two fields.', {"tab":"model2d"})),
  ] },
  { id: 'w7', date: '2026-10-14', title: 'Wave 7: the Spider look and the guided tour', entries: [
    e('W7-TOUR', 'new', 'Guided tour of the updates', 'This window: every update recorded with a New, Improved or Soon chip, searchable, and a tour that walks it on the 1km road #5 demo.',
      s('F102', 'wn-start', 'Start tour walks every update in order; Play on a row walks just that one.')),
    e('W7-TREE', 'new', 'Project window with Spider-style icons', 'The main window gets Spider Project launcher icons, grouped as in the Spider project window, and drops the word Spider from the tree.',
      s('U01', null, 'The Project Window: Spider-style groups with an icon per launcher.')),
    e('W7-GANTT', 'new', 'Expand materials, resources and activities in the Gantt', 'Material and resource Gantt rows expand to the activities that use them; the activity Gantt rows expand to crew and resources.',
      t('gantt', 'gantt-asg-show', 'Show assignments under activities: every activity row opens to its crew and resources; Resource and Material Gantt rows open to their activities.')),
    e('W7-BACK', 'new', 'Back to the previous viewing condition', 'A Back button returns to the previous view (tab, filter, window layout), not only the last activity edit.',
      t('gantt', 'wq-nav-back', 'Back and Forward sit beside Undo; Alt+Left / Alt+Right. Back restores the tab, window and Gantt view, not only activity edits.')),
    e('W7-PANES', 'new', 'Diagrams under the Gantt', 'The Gantt gets a Diagrams menu: Earned value analysis and the Success Probability trends under the chart, on the Gantt time axis. On for Spider projects.',
      t('gantt', 'gantt-diagrams', 'Diagrams menu: tick a pane, Add all Spider panes, or Hide all.')),
    e('W7-DEMO', 'new', '1km road #5 as the demo and benchmark', 'The Demo buttons open the Spider 1km road #5 project instead of Riverside 30, and the Validation tab scores it against Spider.',
      t('projects', null, 'The Demo and benchmark card opens 1km road #5; Benchmark scores it against the values Spider stored.')),
    e('PW-1', 'new', 'Properties windows and departments', 'One properties window for resources, assignments, teams, materials, periods, links and departments. The Resource Gantt now edits real departments: new, move, enclose, Replace assignments. Fields the calculation does not read say so.',
      s('F104', 'f104-root', 'Properties of a resource, with the pages of the Spider help.', {"kind":"res"}),
      s('F14', 'f14e-bar', 'New department, New resource and Replace assignments on the Resource Gantt.')),
  ] },
  { id: 'finish', date: '2026-10-14', title: 'Finish wave: a switch for every open item', entries: [
    e('L-07', 'improved', 'Baseline comparison after calculation', 'Update baseline comparison after calculation is a real switch on the portfolio levelling page (default off).',
      s('F18', 'f18-pf', 'Portfolio levelling and baseline options.', { page: 'port' })),
    e('L-13', 'improved', 'Level with the teams, plus Verify', 'The Spider methods that read teams can honour them; a Verify tab checks the result. Default off.',
      s('F18', 'f18-teams-res', 'Teams table and allocations; the Level with the teams switch is beside it.', { page: 'res' })),
    e('L-04', 'improved', 'Adjust durations: Adjustable flag', 'Adjust source chooses the exclude list or the Adjustable flag on each activity (default list).',
      s('F19', 'f19-adj', 'Adjust and cancel adjustment of durations.')),
    e('L-11', 'improved', 'Variable load', 'A lower load for a longer duration, booked by the Spider leveller; the day grid keeps Number x Load. Default off.',
      s('F18', 'f18-var-load', 'Variable load switch.', { page: 'res' })),
    e('T-07', 'improved', 'Relative priority and target dates', 'Use relative priority and target dates is a switch on the Data page of the activity (default off).',
      s('F01', 'f01', 'Activity properties, Data page.', { page: 'data' })),
    e('F-01', 'improved', 'Cost multipliers and error mode', 'Apply cost multipliers and the export error mode (Block export or Write and list the errors).',
      s('F64', 'f64', 'Currencies tab: dated rates and the multipliers preview.')),
    e('F-03', 'improved', 'Portfolio cash flow', 'Levelled plan and Convert member currencies switches on the cost-centre and portfolio expense page.',
      s('F78', 'f78-basis', 'Cost centres over a programme, with the two switches.')),
    e('F-04', 'improved', 'Typed NPV fields', 'Apply all field types lets cost-centre, material and common NPV types count; only COST applied before.',
      s('F73', 'f73', 'Investment and NPV settings.')),
    e('T-03', 'improved', 'Per-activity NPV, IRR and MIRR', 'Per-activity investment columns in the table views (default off).',
      s('F09', 'f09', 'Table views, with the investment column group.')),
    e('S-02', 'improved', 'General Report user fields', 'The User fields option of the spend report now applies when the project has a number user field.',
      s('F99', 'gr', 'General Report builder.')),
    e('S-04', 'improved', 'What Monte Carlo may write', 'Monte Carlo may write: Durations only (default), with the wider choices behind the switch.',
      s('F98', 'rr', 'Risk results: set project values from Monte Carlo.')),
    e('T-01', 'improved', 'Raw views editable', 'Raw views become editable for the documented tables (default read-only).',
      s('F09', 'f09-cat', 'The view catalogue pane lists the raw views.')),
    e('E-02', 'improved', 'When the licence key expires', 'Keep the edition (default) or a 14 day grace period after the key expires.',
      s('F97', 'f97-expiry', 'Licence expiry rule.')),
    e('E-05', 'improved', 'Sign in with server accounts', 'The login gate can use hosted server accounts as well as the device passphrase.',
      s('F74', 'f74', 'Users and access, with the Sign in with option.', { tab: 'security' })),
    e('I-06', 'improved', 'Web viewer sign-in per site', 'Access codes (default) or product users when hosted.',
      s('F67', 'f67-hv', 'Embedded web viewer settings.', { tab: 'web' })),
    e('I-09', 'improved', 'IFC schematic and 3D view', 'View Schematic (default) or 3D when the IFC file carries geometry. Tested on a synthetic IFC only.',
      s('F12', 'f12-ifc', 'IFC element list and 4D date colouring.', { tab: 'ifc' })),
    e('G-03', 'improved', 'Gantt legend colours', 'Legend colours: Solvarium (default) or Spider-like; seven of the eight Spider hex values are ASSUMED.',
      s('F07', 'f07-legend', 'Gantt legend and colour scheme.')),
    e('G-06', 'improved', 'Phase comment count', 'The phase comment count on the Gantt is a switch, off by default.',
      s('F74', 'f74-chat', 'Team chat and phase comments.', { tab: 'chat' })),
    e('A-04', 'improved', 'Hotkey scheme', 'F4 opens Import from text, Alt+X can close the project; the Hotkey scheme switch keeps Solvarium keys by default.',
      s('F28', 'f28', 'Keyboard window with the hotkey list.', { tab: 'keys' })),
    e('A-01', 'improved', 'AA text colours', 'The default theme now meets AA contrast. The accent colour still needs the owner sign-off.',
      s('F56', 'f56-cd', 'Themes: contrast default and the named themes.')),
    e('A-02', 'improved', 'Screen-reader names and grid keys', 'The table views are an ARIA grid: named cells, roving focus, Home, End and Page keys. Checked by an automated audit only.',
      s('F09', 'f09', 'Focus the grid and use the arrow keys.')),
    e('A-03', 'improved', 'Review translations', 'Accept, edit or flag each machine-drafted translation, with a placeholder check and a JSON export.',
      s('F50', 'f50-review', 'Review translations tab.')),
    e('A-05', 'improved', 'Help pages and API description', 'Hotkeys, API description, What is new and Support in one window; read the API description from this server.',
      s('F92', 'f92', 'Help pages.')),
    e('I-05', 'improved', 'Upload targets', 'FTP, FTPS, SFTP and cloud targets can be tested and written to (fake servers only so far). Data connection Passive by default.',
      s('F67', 'f67-tg', 'Targets tab.', { tab: 'targets' })),
    e('E-06', 'improved', 'FTP in distribution', 'Distribution transport: files by hand (default), shared folder, or FTP; e-mail stays locked until a mail contract exists.',
      s('F74', 'f74-dist', 'Send, Receive and Merge steps.', { tab: 'dist' })),
  ] },
  { id: 'mock-calc', date: '2026-10-14', title: 'Calculation and levelling windows', entries: [
    e('L-01', 'new', 'Backward, ALAP and target finish on the day grid', 'Calculation options gain backward calculation, ALAP and a target finish date with validation and an early warning.',
      s('F19', 'f19-cpm-dir', 'Choose the CPM direction; the target finish is beside it.', { page: 'cpm' })),
    e('L-02', 'new', 'Restore broken links: the full radio set', 'Four choices for what to restore after a link is broken, with a live count of what each touches.',
      s('F19', 'f19-restore', 'Restore broken links.')),
    e('L-03', 'new', 'Without calculating floats on the CPM page', 'The same stored switch as on the Reserves page, now on the CPM page too.',
      s('F19', 'f19-cpm-nofloats', 'Without calculating floats.', { page: 'cpm' })),
    e('L-05', 'new', 'Day-grid calculation result panel', 'A KPI row, Activities, Summary and Warnings at the top of the calculation window, with Show in Gantt.',
      s('F10', 'f10', 'Calculation window; run a calculation to fill the panel.')),
    gap(e('L-06', 'new', 'Previous version picker', 'Pick a previous version from another project, storage or a .sprj file; shows how the order is read.',
      s('F18', 'f18-prev', 'Previous version method.', { page: 'method' })), 'Only .sprj files are read as a file.'),
    e('L-08', 'new', 'Cost-centre limit levelling', 'A limit kind for cost centres: choose the centre and give a budget per period.',
      s('F18', 'f18-limits', 'Limits.', { page: 'res' })),
    e('L-09', 'new', 'Calculation reports from the Calc menu', 'Phase dates, department dates, resource dates and scheduled workloads as four menu entries.',
      s('F10', 'f10', 'The Calc menu in the menu bar lists the four reports.')),
    e('L-10', 'new', 'Warning click-through', 'A calculation warning is a button that takes you to the object it is about.',
      s('F10', 'f10', 'Warnings list; click one to land on its object.')),
    e('L-12', 'new', 'Incremental CPM and live status', 'A switch for incremental recalculation and a status chip that says when the last run was full.',
      s('F23', 'f23', 'Project properties, Calculation page.')),
  ] },
  { id: 'mock-data', date: '2026-10-14', title: 'Costs, scripts and table windows', entries: [
    e('F-02', 'new', 'Cost components and material periods', 'Cost components and material consumption by week, month, quarter or year, with a chart and CSV.',
      s('F77', 'f77', 'Periods view.')),
    e('S-01', 'new', 'Command palette reference', 'All 372 commands in 14 groups with status and reason filters and a CSV copy.',
      s('F70', 'f70', 'Scripts console, Reference tab.', { tab: 'reference' })),
    e('S-03', 'new', 'Script bindings', 'Run a script on an event or from a window; it runs as a proposal, with a loop guard.',
      s('F71', 'f71', 'Scripts, Bindings tab.', { tab: 'bindings' })),
    e('S-05', 'new', 'Action menu: Script submenu', 'New, Execute and favourite scripts from the Action menu.',
      s('F100', 'xs', 'Execute script.')),
    gap(e('S-06', 'new', 'Send notifications and standard reference books', 'Project menu items: tell the people with tasks in the next period, and create the productivity and unit-cost books.',
      s('F101', 'xp', 'Send notifications.')), 'Nothing is mailed (no mail contract); the standard books are created empty.'),
    e('T-02', 'new', 'Material sets and users views', 'Two more table views with an Edit contents popover.',
      s('F09', 'f09-cat', 'Pick Material sets or Users in the catalogue.')),
    e('T-04', 'new', 'Colour swatches and link cells', 'Colour cells with a 16-colour picker, and Ctrl+Click link cells.',
      s('F09', 'f09', 'Table views.')),
    e('T-05', 'new', 'Additional fields and code rules', 'Project code rules are checked live; Save stays off with the reason.',
      s('F23', 'f23-code', 'Project code.')),
    e('T-06', 'new', 'Activity pages: Links, Additional, References, Calculated', 'Four more pages in the activity window.',
      s('F01', 'f01', 'Activity properties.', { page: 'links' })),
    e('T-08', 'new', 'Resources, Production, Cost and Materials pages', 'The Resources toolbar, a derived label and the unit cost view in the activity window.',
      s('F01', 'f01-add-asg', 'Add a resource assignment.', { page: 'resources' })),
  ] },
  { id: 'mock-team', date: '2026-10-14', title: 'Editions, import and Gantt windows', entries: [
    e('E-01', 'new', 'Edition gating', 'A feature outside your edition opens a clear locked page that says why and what to do.',
      s('F97', 'f97-edition', 'Licence and edition.')),
    e('E-03', 'new', 'Activity cap banner and delete-to-fit', 'Over the cap a read-only banner offers Delete to fit or Change edition.',
      s('F97', 'f97-edition', 'The cap banner shows on a project over the edition limit.')),
    e('E-04', 'new', 'Editable PBS table', 'Rename, code, add, indent, outdent, move and delete PBS nodes with one undo.',
      s('F75', 'f75', 'Portfolio window, PBS tab.', { tab: 'pbs' })),
    e('E-07', 'new', 'Spider-style tree main window', 'Projects, Portfolios and Documents as a tree; the ribbon stays the default.',
      t('projects', 'nav-mode', 'The Navigation switch.')),
    e('E-08', 'new', 'Access grants from a file', 'Load user, node, group and level rows, merge or replace, with a last-Admin check.',
      s('F74', 'f74-access', 'Access tab.', { tab: 'access' })),
    e('I-01', 'new', 'Transfer data to results statistics', 'Send report data into the results statistics table.',
      s('F47', 'f47', 'Reports window.')),
    e('I-02', 'new', 'Data distribution on the graph', 'Finish and cost histograms, cumulative curve, P10 / P50 / P80 / P90, copy and PNG.',
      s('F66', 'f66', 'Monte Carlo window.')),
    e('I-03', 'new', 'Import from text', 'Three steps with a review before anything is written.',
      s('F16', 'f16', 'Import window.')),
    e('I-04', 'new', 'MSP UID and WBS-to-code import', 'Re-import a Microsoft Project file matching by Activity ID, MSP UID or name and WBS.',
      s('F16', 'f16', 'Import window.')),
    e('I-07', 'new', 'Sample datasets', 'Hand-computed samples for ctl and sdpm, and a stand-in for finmat.',
      t('projects', null, 'Projects home.')),
    e('I-08', 'new', 'Comparison by cost, material and period', 'Category rail with New chips and switches for the comparison window.',
      s('F36', 'f36', 'Comparison window.')),
    e('G-01', 'new', 'Gantt Materials mode', 'Icon-only view chips below 1700 px and a Materials chip that says why it is off.',
      s('F07', 'f07-asg', 'Gantt options.')),
    e('G-02', 'new', 'Interruption rendering', 'One bar, Pieces or Detailed.',
      t('gantt', null, 'Interruptions control in the Gantt options.')),
    e('G-04', 'new', 'ACWP pane', 'Actual cost lower pane with CV and CPI readout.',
      t('gantt', null, 'Add the ACWP pane from the lower panes.')),
    e('G-05', 'new', 'Line of balance: 2D zone editing', 'Select and edit zones with handles, snap and undo.',
      s('F72', 'f72-canvas', 'Line of balance canvas.')),
  ] },
  { id: 'soon', date: '2026-10-14', title: 'Coming soon', entries: [
    e('SOON-MAIL', 'soon', 'Real e-mail sending', 'Notices and distribution packages leave by e-mail once a mail contract is set; today every notice logs not sent.',
      s('F101', 'xp', 'Send notifications logs instead of sending.')),
    e('SOON-NORMS', 'soon', 'Standard norm content for the reference books', 'The two standard books are created empty until the owner supplies the norms.',
      s('F101', 'xp', 'Create standard reference books.', { dlg: 'books' })),
    e('SOON-FTP', 'soon', 'Real FTP, SFTP and cloud servers', 'The upload paths are proven on fakes; SFTP host keys need an SSH client.',
      s('F67', 'f67-tg', 'Targets.', { tab: 'targets' })),
    e('SOON-LIC', 'soon', 'Vendor licence key issuing', 'Public key provisioning and the expired-key rule await an outside issuer.',
      s('F97', 'f97-key', 'Licence key.')),
    e('SOON-LEGEND', 'soon', 'Real Spider legend colours', 'Spider hex values are known for one of eight elements; Apply Spider stays off until all eight are entered.',
      s('F07', 'f07-legend', 'Legend colours.')),
    e('SOON-W69', 'soon', 'Portfolio levelling with shared materials and financing', 'Levelling a programme with shared pools and financing needs an engine step (W-69).',
      s('F18', 'f18-pf', 'Portfolio page.', { page: 'port' })),
    e('SOON-IFC', 'soon', 'A real IFC model in 3D', 'Tested on synthetic files; the BIM edition lock is unconfirmed.',
      s('F12', 'f12-ifc', 'IFC.', { tab: 'ifc' })),
    e('SOON-LOCALE', 'soon', 'Human review of the translations', 'Ten locales are machine drafts; a human reviewer accepts them in the review screen.',
      s('F50', 'f50-review', 'Review translations.')),
    e('SOON-SR', 'soon', 'A real screen-reader pass', 'The grid is ARIA-correct by audit; a person with a screen reader still has to confirm it.',
      s('F09', 'f09', 'Table views.')),
    e('SOON-HOST', 'soon', 'Hosted web viewer on a server', 'Proven on a mock server; waiting for a real hosted instance.',
      s('F67', 'f67-hv', 'Web viewer.', { tab: 'web' })),
  ] },
];

export const allEntries = (releases = RELEASES) => releases.flatMap(r => r.entries.map(x => ({ ...x, release: r.id, date: r.date, releaseTitle: r.title })));
export const findEntry = (id, releases = RELEASES) => allEntries(releases).find(x => x.id === id) || null;

/** Search (id, title, summary) and status filter; both optional. Returns the releases that still have entries. */
export function filterReleases(releases, { q = '', status = 'all' } = {}) {
  const needle = String(q).trim().toLowerCase();
  const ok = (x) => (status === 'all' || x.status === status) && (!needle || (x.id + ' ' + x.title + ' ' + x.summary).toLowerCase().includes(needle));
  return releases.map(r => ({ ...r, entries: r.entries.filter(ok) })).filter(r => r.entries.length);
}

/** Problems in a registry (empty list = fine). windowIds and targetOk come from the caller (the catalog and the source tree). */
export function validate(releases, { windowIds, targetOk = () => true } = {}) {
  const bad = [], seen = new Set();
  for (const r of releases) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.title) bad.push('release ' + r.id + ': date or title');
    for (const x of r.entries) {
      const w = x.id + ': ';
      if (seen.has(x.id)) bad.push(w + 'duplicate id'); seen.add(x.id);
      if (!STATUSES.includes(x.status)) bad.push(w + 'status ' + x.status);
      if (!x.title || !x.summary) bad.push(w + 'title or summary missing');
      if (!x.steps || !x.steps.length) bad.push(w + 'no steps');
      for (const [i, st] of (x.steps || []).entries()) {
        if (!st.text) bad.push(w + 'step ' + (i + 1) + ' has no text');
        if (st.open && windowIds && !windowIds.has(st.open)) bad.push(w + 'step ' + (i + 1) + ' unknown window ' + st.open);
        if (st.tab && !KNOWN_TABS.includes(st.tab)) bad.push(w + 'step ' + (i + 1) + ' unknown tab ' + st.tab);
        if (!st.open && !st.tab) bad.push(w + 'step ' + (i + 1) + ' opens nothing');
        if (st.target && !targetOk(st.target)) bad.push(w + 'step ' + (i + 1) + ' target not in the source: ' + st.target);
      }
    }
  }
  return bad;
}

// "Seen" marks: one localStorage key holding the ids the person has played or opened. Storage may be blocked: then nothing is remembered and nothing breaks.
export const SEEN_KEY = 'airl.whatsnew.seen.v1';
export function readSeen(st = globalThis.localStorage) {
  try { const v = JSON.parse(st.getItem(SEEN_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); }
}
export function markSeen(ids, st = globalThis.localStorage) {
  const set = readSeen(st); for (const id of ids) set.add(id);
  try { st.setItem(SEEN_KEY, JSON.stringify([...set])); } catch (err) { bestEffort('seen marks: storage blocked, kept for this session only')(err); }
  return set;
}
/** The unseen count on the entry point: 'new' and 'improved' entries not yet played ('soon' ones never nag). */
export const unseenCount = (seen = readSeen(), releases = RELEASES) => allEntries(releases).filter(x => x.status !== 'soon' && !seen.has(x.id)).length;
