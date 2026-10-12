// Workspace screens F01-F25: feature docs for the docs-svg page. Plain ES module, pictures use only host CSS classes.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, c = 'box', rx = 8) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const T = (x, y, t, c = '') => `<text x="${x}" y="${y}" class="${c}" text-anchor="middle">${esc(t)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const SVG = (w, h, inner, label) => `<svg class="viz" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${inner}</svg>`;

// flow picture: input -> change -> result. labels: 'Line one|line two'; hot = index of the box that does the work.
function flow(A, labels, hot, name) {
  const n = labels.length, gap = 30, w = Math.floor((600 - (n - 1) * gap) / n);
  let s = '';
  labels.forEach((lb, i) => {
    const x = 20 + i * (w + gap), p = lb.split('|');
    s += '<g>' + R(x, 36, w, 52, i === hot ? 'hot' : 'box');
    s += T(x + w / 2, p[1] ? 58 : 66, p[0], i === hot ? 'b' : '');
    if (p[1]) s += T(x + w / 2, 75, p[1], 'm');
    if (i === hot && A) s += `<animate attributeName="opacity" values="1;.6;1" keyTimes="0;.5;1" dur="2.4s" repeatCount="indefinite"/>`;
    s += '</g>';
    if (i < n - 1) s += L(x + w, 62, x + w + gap, 62, 'acc');
  });
  if (A) s += `<circle class="dot" r="4"><animateMotion dur="4s" repeatCount="indefinite" path="M20,62 L620,62"/></circle>`;
  return SVG(640, 120, s, name);
}
// table picture: header cells + rows of marks, one row flagged
function grid(A, cols, rows, flag, name) {
  const cw = Math.floor(600 / cols.length);
  let s = '';
  cols.forEach((c, i) => { s += R(20 + i * cw, 14, cw - 4, 24, 'solid', 4) + T(20 + i * cw + (cw - 4) / 2, 31, c, 'b'); });
  for (let r = 0; r < rows; r++) {
    s += '<g>';
    cols.forEach((c, i) => { s += R(20 + i * cw, 44 + r * 26, cw - 4, 20, r === flag ? 'hot' : 'box', 3); });
    if (r === flag && A) s += `<animate attributeName="opacity" values="1;.55;1" keyTimes="0;.5;1" dur="2.4s" repeatCount="indefinite"/>`;
    s += '</g>';
  }
  return SVG(640, 56 + rows * 26, s, name);
}
// bar picture: Gantt-like bars with one link and one hot bar
function bars(A, name, spec) {
  let s = '';
  spec.forEach(([x, w, c], i) => { s += R(20 + x, 18 + i * 28, w, 18, c, 4); });
  for (let i = 0; i < spec.length - 1; i++) { const [x, w] = spec[i]; s += L(20 + x + w, 27 + i * 28, 20 + spec[i + 1][0], 27 + (i + 1) * 28, 'ln'); }
  if (A) s += `<circle class="dot" r="4"><animateMotion dur="4s" repeatCount="indefinite" path="M20,24 L620,${24 + (spec.length - 1) * 28}"/></circle>`;
  return SVG(640, 36 + spec.length * 28, s, name);
}

export const AREA = {
  id: 'ws-f01-f25',
  title: 'Workspace screens F01-F25',
  blurb: 'The first 25 feature screens of the SchedMate Spider programme canvas: properties, calendars, versions, floats, Gantt, resources, import and export. Each is one descriptor under app/src/workspace/features with a lazy window, and every schedule edit goes through api.commit as one undo step.',
};

export const FEATURES = [
  { id: 'ws-f01-f25-contract', name: 'Workspace screen contract', kind: 'engine',
    summary: 'One descriptor and one lazy window per feature; all edits pass api.commit.',
    detail: 'Every screen F01..F25 is a descriptor in app/src/workspace/features/<ID>.js made with defineFeature, plus a lazy window component windows/<ID>Window.jsx that receives { api, win, props, close }. The api comes from workspace/api.js makeApi(app) and offers project, cpm, commit, ext, setExt, prefs, open, toast and t. A schedule edit calls api.commit(project, label): one undo step, the Spider source follows the edit and the CPM re-solves. Data that is not part of the schedule goes to api.setExt(featureId, data) and is saved with every version. Strings live in i18n/ws/<cluster>.js as [en, id] pairs under keys ws.<area>.<slug>. The catalog (workspace/catalog.js) lists id, name, category, tier, stories and cluster. Rules are in docs/WORKSPACE.md; the audits are test-ws-w3 and ui-parity.mjs.',
    source: 'app/src/workspace/api.js, app/src/workspace/catalog.js, app/src/workspace/features/, docs/WORKSPACE.md',
    pic: (A) => flow(A, ['Window|F??Window.jsx', 'api.commit|one undo step', 'Spider source|follows', 'CPM|re-solves'], 1, 'Window edit flows through api.commit to the CPM') },

  { id: 'ws-f01-f25-f01-properties', name: 'F01 Activity properties', kind: 'screen',
    summary: '14-page dialog on the Gantt selection: data, links, resources, cost, materials, switches, calculated data.',
    detail: 'Opened with Alt+Enter on the Gantt selection; viewers can read it. Pages: Data, Additional, Links, Resources, Resource production, Cost components, Materials, Material sets, User fields, Switch/Trigger, Performance, References, Calculated data and Notes. Data holds name, code, short name, start [NET], finish [NLT], FactStart/FactFin, priority, volume [remaining], type (Duration, Productivity, Milestone, Hammock, Switch, Trigger), scalable, key volume, calendar, ASAP/ALAP, crash cut and cost, and the derived state (Not started, In progress, Interrupted, Completed, Cancelled). Fields the engine cannot honour (Split, Continuous work, Adjustable duration, Relative priority) are shown read-only as "engine support off". Calculated data shows ES, EF, LS, LF, TF, FF, critical, finish/super/flex float, drag, delay reason and EVA values; values that belong elsewhere give a reason (NPV/IRR in F73, critical index from Monte Carlo). Apply keeps the dialog open and OK closes it, each one undo step; changing the selection with unsaved edits asks Apply and switch, Discard or Stay. Gap table: docs/prds/f01-activity-properties-gap.md. Tests: test:ws-c01, test-ws-c01-ui.',
    source: 'app/src/workspace/features/F01.js, app/src/workspace/windows/F01Window.jsx, app/src/workspace/logic/activityProps.js, activityCalc.js, crews.js, switches.js, userFields.js, docs/prds/f01-activity-properties-gap.md',
    pic: (A) => flow(A, ['Gantt row|selected', 'Properties|14 pages', 'Apply / OK|one undo step', 'Plan|re-solved'], 1, 'Activity properties dialog applies one undo step') },

  { id: 'ws-f01-f25-f01-links-detail', name: 'F01 Links page and link details', kind: 'ui',
    summary: 'Predecessors and successors with read-only link state and calendar details.',
    detail: 'The Links page of F01 lists the predecessors and successors of the activity with type, lag and unit. Read-only detail shows link calendar, lag unit, driving, condition, second lag, remaining lag and a state: live, off schedule, off by condition or broken. Editing a link in full is done in F15, which F01 opens. Source of the state rules is logic/links.js; the page never writes a link that is invalid on the day grid. Tests: test:ws-c01 and test:ws-c02.',
    source: 'app/src/workspace/windows/F01Window.jsx, app/src/workspace/logic/links.js',
    pic: null },

  { id: 'ws-f01-f25-f01-resources-page', name: 'F01 Resources and production pages', kind: 'ui',
    summary: 'Assignments with number, productivity, load and crews; production events and cost entries.',
    detail: 'The Resources page edits Number, Prod, Load %, Load min, Variable, Number min, Team, Type key and crews, with Calculate workload and Calculate productivity and a warning when the result is over 100 %. A load that varies over time (Variable) is stored but not modelled: the engine uses Number x Load for the whole duration and the import warns. Resource production adds quantity events (+/- at start, finish or a date). Cost components hold fixed, per hour and per volume entries with the cost centre applied or ignored; Materials and Material sets add rate, mode and timing. Fields kept on the day grid only show a "not carried" message. Test: test:ws-c01.',
    source: 'app/src/workspace/windows/F01Window.jsx, app/src/workspace/logic/resModel.js, crews.js, activityCalc.js',
    pic: null },

  { id: 'ws-f01-f25-f01-switch', name: 'F01 Switch and Trigger page', kind: 'ui',
    summary: 'Manual or formula state for a switch, outgoing links taken or not, probability and Monte Carlo flag.',
    detail: 'For an activity of type Switch or Trigger the page sets the state by hand or by a formula. It marks each outgoing link as taken or not taken, and holds a probability with a flag for the Monte Carlo run. The logic is in logic/switches.js and the result changes which links count in the CPM. Everything is committed through api.commit, so it is one undo step. Test: test:ws-c01.',
    source: 'app/src/workspace/logic/switches.js, app/src/workspace/windows/F01Window.jsx',
    pic: null },

  { id: 'ws-f01-f25-f02-shell', name: 'F02 Project shell', kind: 'screen',
    summary: 'Window title, status bar, grouped view launchers, open-windows manager and named layouts.',
    detail: 'The shell sets the browser tab title (view, project code, version, name, activity count) and an optional status bar with project and version, data date, selection, unsaved flag, engine state and calculation stamp. Launchers are grouped as Diagrams, Activities and links, Resources, Cost, Calendars and Performance, from the same registry as the View menu. The open-windows manager focuses and closes windows and sets floating, docked, maximised or minimised. Named layouts can be saved, restored, deleted or reset (reset closes everything), and the last layout is autosaved per project. Keys: snap the focused window to halves, maximise, restore or dock bottom; focus windows 1-9; Esc closes a floating window; F2 opens the Project Window; middle-click closes a tab. Pop out to a second monitor is marked later. Test: test:ws-w1.',
    source: 'app/src/workspace/features/F02.js, app/src/workspace/windows/F02Window.jsx, app/src/workspace/logic/shell.js, viewMenu.js',
    pic: (A) => grid(A, ['Diagrams', 'Activities', 'Resources', 'Cost', 'Calendars', 'Performance'], 3, 1, 'Grouped view launchers of the project shell') },

  { id: 'ws-f01-f25-f03-calendars', name: 'F03 Calendars', kind: 'screen',
    summary: 'Calendar, week and exception tables with a two-page editor and the team-overlap rule.',
    detail: 'Three tables show Calendars (code, name, mean day, week, exceptions, used by, hours per week), Weeks and Calendar exceptions. The two-page editor has Data (day intervals such as 08:00-12:00,13:00-17:00 and the mean-day formula) and Exceptions (holiday or working day, from/to, repeat none, yearly, monthly, weekly or daily every n, note). A main calendar is set and "where used" lists activities, resources and link lags. The overlap rule for a team is default overlap (activity AND resource calendar), activity calendar only, or by calendar code; a resource with no common working time with an activity aborts the calculation with a message. A result panel compares the Spider minute CPM with the day grid and keeps fractional hours. Edits collect in a draft book: Apply is one undo step, Revert drops it, and a calendar in use cannot be deleted. Test: test:ws-c02.',
    source: 'app/src/workspace/features/F03.js, app/src/workspace/windows/F03Window.jsx, app/src/workspace/logic/calendarBook.js, c02common.js',
    pic: (A) => flow(A, ['Draft book|edits', 'Preview|non-work shading', 'Apply|one undo step', 'CPM|new dates'], 0, 'Calendar draft book applied as one undo step') },

  { id: 'ws-f01-f25-f04-types', name: 'F04 Activity types', kind: 'screen',
    summary: 'Duration, Productivity, Hammock and Milestone behaviour with volume, workload and rounding rules.',
    detail: 'F04 sets the type of each activity: Duration, Productivity, Hammock or Milestone (Switch and Trigger are on F61). A productivity type has duration = volume remaining / sum(Prod x Number x Load) and the duration field is read-only; workload can be back-calculated with a warning over 100 %. The Hammock panel shows the span taken from links (start from SS/FS, finish from FF/SF), resource-hours over the span and cost, and a hammock never drives neighbours. A milestone has zero duration, uses no capacity and may carry a fixed cost. Scalable and key volume show a multiplier preview, and volume-driven lags open the Links window. The day grid rounds to whole days while the minute CPM keeps hours. Each edit is one commit. Test: test:ws-c02.',
    source: 'app/src/workspace/features/F04.js, app/src/workspace/windows/F04Window.jsx, app/src/workspace/logic/activityTypes.js, links.js',
    pic: (A) => flow(A, ['Volume|remaining', 'Prod x Number|x Load', 'Duration|read-only', 'Plan|finish'], 2, 'Productivity activity derives duration from volume') },

  { id: 'ws-f01-f25-f05-versions', name: 'F05 Storage, Save as and versions', kind: 'life',
    summary: 'Versions, open from storage, Save as and backups; every save clones forward.',
    detail: 'Four tabs: Versions, Open from storage, Save as, Backups and recovery; hotkey Ctrl+O. A version has a lifecycle state: Draft, Calculated, Saved, Baseline, Scenario, Updated, Truncated or Exported. Superseded versions are immutable and a save clones forward, it never overwrites. A baseline can be set in slots (project, contract, last period), relinks when missing and feeds Compare, Trend and the Gantt baseline bars. Version properties show the format number (a file from a newer build is refused), the undo-journal size and an export of the version file; tags can be saved and restored, and clone, rename and delete work except for the last schedule. Save as takes CODE.VERSION, has a "Save without costs" copy and opens .xer, .xml, .xlsx, .sm, Spider .json and version files. Autosave runs every 30 s with recovery; backups on each save keep the newest 8 for 30 days, with a restore test and daily server snapshots. An unsaved-edit guard appears when another version is opened. Test: test:ws-c08.',
    source: 'app/src/workspace/features/F05.js, app/src/workspace/windows/F05Window.jsx, app/src/workspace/logic/versions.js, schedulePage.js, app/src/projects/store.js',
    pic: (A) => flow(A, ['Update 1|saved', 'Save version|clone forward', 'Update 2|draft', 'Baseline|slot'], 1, 'Saving a version clones forward and never overwrites') },

  { id: 'ws-f01-f25-f06-float', name: 'F06 Float, drag and criticality', kind: 'screen',
    summary: 'Float table with units, threshold, drag calendar, worked examples and a consistency check.',
    detail: 'Settings: float units (hours or days), critical when float is at most a threshold in hours, basis start or finish, drag calendar (activity, main or 24 h) and "without calculating floats". Columns include TF start and finish, free float, super reserve, FLEX start and finish, DRAG, Crit, Type (P project-critical, M target-critical), NET/NLT marks and NEG FLT, picked in a field chooser grouped as Reserves, Drag, Criticality, Calendar, Levelling and Signals. Tabs: Activities, Worked examples (FNLT on B at day 8 on a 5-5-5 chain, drag samples, reverse path, calendar sample) and Consistency, where the day grid and the minute CPM must flag the same criticals and unmapped constraints are listed. The drag table exports to CSV or XLSX. Values are computed after every calculation and never stored. Tests: test:ws-c03, test:cpm-float-calendars, test:spider-floats.',
    source: 'app/src/workspace/features/F06.js, app/src/workspace/windows/F06Window.jsx, app/src/workspace/logic/floatReview.js, critThreshold.js, tableExport.js, app/src/analysis/parity/spiderFloats.js',
    pic: (A) => bars(A, 'Critical chain with float on a side activity', [[0, 160, 'hot'], [160, 140, 'hot'], [300, 160, 'hot'], [60, 120, 'box']]) },

  { id: 'ws-f01-f25-f07-gantt-view', name: 'F07 Gantt view settings', kind: 'ui',
    summary: 'Lower panes, bar palette, time scale, link display and filters of the Gantt tab.',
    detail: 'Settings here change the Gantt tab and are saved with the layout. Lower panes share one axis: cost per day, cumulative cost and cash flow, EVA (BCWS/BCWP), resource histogram, SP trend with 3 scenarios, SP trend Monte Carlo and finish trend across versions; panes move up and down, close, and have a height of 20 to 600 px. The legend sets the colours of Normal, Critical, Phase, Project/root, Hammock, Baseline, Actual and Resource bars with a reset. The time scale zooms from hour to year, whole project or from the data date, at 0.2 to 200 px per day, with non-work shading, a data-date line and a cursor with a date read-out. Links can be shown in Spider or P6 style with driving bold and the longest path; filters show the beam of the selected activity, driving only, or open ends (same counts as DCMA). Assignment rows and material rows (Ctrl+M) can be shown, and a double-click on the splitter fits the table to its columns. Tests: test:ws-c03, test:gantt-parity.',
    source: 'app/src/workspace/features/F07.js, app/src/workspace/windows/F07Window.jsx, app/src/workspace/logic/ganttPanes.js, app/src/analysis/gantt/settings.js',
    pic: (A) => bars(A, 'Gantt bars with links and a lower pane', [[0, 120, 'box'], [120, 160, 'hot'], [280, 140, 'box'], [0, 420, 'solid']]) },

  { id: 'ws-f01-f25-f08-acceptance', name: 'F08 Acceptance suite runner and golden datasets', kind: 'screen',
    summary: 'Register of checks with PASS/FAIL/WARN/SKIP, golden dataset scoring, fixtures and metrics.',
    detail: 'Tabs: Register, Golden dataset, Fixture files, Success metrics, Requirements, and Generator and licences; viewers can open it. Run all, Run selected and Re-run failed work on the register, and the result exports as Markdown. Statuses are PASS, FAIL, WARN, SKIP, NOT AUTOMATED and RETIRED; warnings are book values and never gate. The golden set is scored against independent dates (a synthetic stand-in with a seed, or a loaded golden JSON): CPM, day grid versus minute CPM and the cost roll-up. Fixture slots name the owner files (SW001, FinMat, House A 2/3) and client files stay in the browser tab. A requirement-id lookup jumps to its card, the generator makes a golden JSON for download from a seed, and a licence table lists each dataset. Test: test:ws-c10.',
    source: 'app/src/workspace/features/F08.js, app/src/workspace/windows/F08Window.jsx, app/src/workspace/logic/acceptance.js, goldenSet.js, levelBench.js, ciSuites.json',
    pic: (A) => grid(A, ['Check', 'Status', 'Time', 'Source'], 4, 2, 'Acceptance register with one failing row') },

  { id: 'ws-f01-f25-f09-table', name: 'F09 Table and field chooser', kind: 'screen',
    summary: 'Windowed tables with a field chooser, inline edits queued for one Apply, fill, paste and sums.',
    detail: 'Opened with Alt+T. Views: Activities, Links, Resources, Calendars and Assignments in a windowed table. The field chooser groups Primary, Resource assignments, Materials, Reserves, Investment and cost, EVA, Risk, Other and User defined, with modifiers for expenditure (plan, remaining, actual, cumulative; fixed, per hour, per volume, profile), comparison (current, baseline, compared, difference) and risk (probable, optimistic, pessimistic). Inline edits queue as "n edits pending" and Apply and re-solve commits them as one undo step, or Revert drops them; computed fields refuse edits and viewers are read-only. Tools: selection sums (min, max, avg), copy total (Ctrl+Shift+C), cut, copy and paste, drag-fill series (Ctrl repeats), distribute a value, search and replace, filter by value, sort, autofit and a column menu. Test: test:ws-c01.',
    source: 'app/src/workspace/features/F09.js, app/src/workspace/windows/F09Window.jsx, app/src/workspace/logic/tableEngine.js, userFields.js, bulkEdit.js',
    pic: (A) => flow(A, ['Cell edits|n pending', 'Apply & re-solve|one commit', 'Table|updated'], 1, 'Pending table edits applied in one commit') },

  { id: 'ws-f01-f25-f10-calc-report', name: 'F10 Calculation report', kind: 'screen',
    summary: 'Aborts and warnings after a calculation, change versus the run before, and the calculation stamp.',
    detail: 'Hotkey F8; it docks at the bottom. Aborts mean no schedule was produced, warnings mean a schedule was produced. Rules cover negative duration, volume or productivity, a productivity activity without productivity, a hammock without a finish, a team with an incompatible calendar, a link cycle (the loop path is shown), a missing previous version, a portfolio flag without a portfolio, overload, over-assigned resources, a constraint against logic, negative float, variable load, the Spider import note and a material or cost overrun. The report shows change versus the run before (finish, cost, critical count, overloaded resource-days), resolved items, the runs of this version and the stamp (engine, kind, ms, seed, resolved). Toggles: show reports after calculation, show options first, and show in Gantt links. Tests: test:ws-c04, test:ws-whytrace.',
    source: 'app/src/workspace/features/F10.js, app/src/workspace/windows/F10Window.jsx, app/src/workspace/logic/calcCommands.js, calcReport.js, calcOptions.js, levelRun.js, calcState.js',
    pic: (A) => flow(A, ['Calculate|F9', 'Abort?|no schedule', 'Warnings|schedule made', 'Report|F8'], 3, 'Calculation outcome reported as aborts and warnings') },

  { id: 'ws-f01-f25-f11-assignments', name: 'F11 Assignments grid', kind: 'screen',
    summary: 'One row per activity and resource, with a calculator for workload, productivity, duration and units.',
    detail: 'Needs the planner role. Rows are activity x resource, crew or skill, in views Resource assignments, Productivity, Skill assignments, Multi-resource assignments, Teams and All, with chips for Variable, Delay reason and No norm. Columns: Type key, Number, Num min, Prod, Load %, Ld min, Var, Team, Hours, Cost and a delay flag. Spider books fractions and loads, the day grid books whole units. The calculator solves workload, productivity, duration or units, previews the result as "not written" with an over-100 % warning, and the write is one undo step. Norms are looked up by type key (activity type plus resource type, for example ZEM_EX); assignments with no norm are listed and never defaulted. Validation: number >= 0, load in (0,100], a crew counts as one unit (members change in F51). It opens Productivity periods (F57) and Teams. Test: test:ws-c05.',
    source: 'app/src/workspace/features/F11.js, app/src/workspace/windows/F11Window.jsx, app/src/workspace/logic/resModel.js, assignCalc.js, resize.js, plan.js',
    pic: (A) => flow(A, ['Inputs|any three', 'Calculator|preview', 'Write|one undo step'], 1, 'Assignment calculator previews before it writes') },

  { id: 'ws-f01-f25-f12-export', name: 'F12 Export dialog', kind: 'io',
    summary: 'Ten export formats with a fidelity report that blocks on errors and a round-trip check.',
    detail: 'Formats: MS Project XML, Primavera XER, P6 XML, Excel, CSV (UTF-8 BOM), JSON, Spider tables (zip), HTML (self-contained, Gantt as SVG), SVG and ICS. A pre-export fidelity report states what the file carries and cannot hold, with warnings and errors by activity ID; errors block the export. Options: MSP (links, resources, manual, deadline, cost centre as cost, duration format, minutes per day and week, days per month); XER (cut codes to N characters, rename or refuse collisions, resource dependencies as links, include unused links); ICS (one calendar per resource, a VEVENT per working interval, date range, stated time zone, zip, dates from the levelled plan or CPM). Table scope is Gantt as shown, activities, links, resources or assignments, and a copy can go to a document sheet. A round-trip check runs before export and after the write, with a conversion preview. Test: test:ws-c07.',
    source: 'app/src/workspace/features/F12.js, app/src/workspace/windows/F12Window.jsx, app/src/workspace/logic/exportFormats.js, versions.js, tableExport.js, ics.js, docSheets.js',
    pic: (A) => flow(A, ['Project|open version', 'Fidelity report|errors block', 'File|10 formats', 'Round trip|check'], 1, 'Export checks fidelity before writing the file') },

  { id: 'ws-f01-f25-f13-spider-tsv', name: 'F13 Spider tables (TSV)', kind: 'io',
    summary: 'Import and export the 77 Spider tables as text files or a zip, with a round-trip check.',
    detail: 'Import reads a table set (files named prefix + table .txt, or a zip) of 77 tables and handles date order and encoding. A per-table report counts mapped, parked and ignored items, rows and columns, and the result card offers "Import as the open project" with Undo import. Export sets delimiter, encoding, date order, line ends, prefix, minimal set and zip, and writes from the carried tables (lossless, edits patched in), the Spider source, or the day grid. The round-trip check does export, import, export and lists differing cells and the CPM before and after. An Appendix C schema registry is included, with the Spider command equivalents (SETFILEEXPIMP/CREATEPROJFILE, PROJFILEEXPORT). Test: test:ws-c07.',
    source: 'app/src/workspace/features/F13.js, app/src/workspace/windows/F13Window.jsx, app/src/workspace/logic/spiderTsv.js, spiderSchema.js, importWizard.js',
    pic: (A) => flow(A, ['77 tables|.txt / zip', 'Per-table report|mapped, parked', 'Project|Undo import'], 1, 'Spider table import report per table') },

  { id: 'ws-f01-f25-f14-loading', name: 'F14 Resource loading', kind: 'screen',
    summary: 'Resource Gantt, overload windows, peak table, histograms, packages and a Markdown report.',
    detail: 'Hotkey Ctrl+F8. An engine selector picks day-grid CPM, Spider CPM, AIRL levelled or Spider RSC levelled, and Calculate peaks refreshes. Tabs: Resource Gantt with an OVERLOAD strip; Overloads (resource, from, to, working days, peak, capacity, deficit, activities); Peak table (CPM peak versus levelled peak, resource-days); Histograms (resource, cost with a cumulative line, material balance, user field); Packages (management share); and Report (Markdown download, add to the report pack). Controls: unleveled or leveled, units or hours, day, week or month bucket, group by resource, centre or department. KPIs show overloaded resource-days, after levelling, largest deficit and the peak flag; Level now runs the leveller, and resources with the Peak flag off are excluded. Test: test:ws-c05.',
    source: 'app/src/workspace/features/F14.js, app/src/workspace/windows/F14Window.jsx, app/src/workspace/logic/loading.js, resModel.js, plan.js, periods.js, materials.js',
    pic: (A) => grid(A, ['Resource', 'Capacity', 'Peak', 'Deficit'], 4, 1, 'Overload table with one overloaded resource') },

  { id: 'ws-f01-f25-f15-links', name: 'F15 Links', kind: 'screen',
    summary: 'Links table with filters, a link properties editor, cycle refusal and broken-dependency restore.',
    detail: 'The table filters All, Driving, Not used, Double and Volume, with columns pred, succ, type, lag, unit, lag type, lag calendar, strict, use, kind, driving, state and broken, and exports CSV. The editor sets a first and second relationship (a double link, the later date wins), a P1/P2 point diagram, strict and use in scheduling. Adding a link that would close a cycle is refused before saving. Volume and percent lags use a reference activity (SS/SF/FS/FF semantics). Restore broken dependencies for progressed activities has the modes all, except in-progress, in-progress only and none, and previews retained logic versus progress override. Resource-dependency links generated by the Spider RSC levelling are listed, and a Work interruptions tab opens F69. Test: test:ws-c02.',
    source: 'app/src/workspace/features/F15.js, app/src/workspace/windows/F15Window.jsx, app/src/workspace/logic/links.js, c02common.js, tableExport.js',
    pic: (A) => bars(A, 'Two activities joined by a link', [[0, 180, 'box'], [180, 200, 'hot']]) },

  { id: 'ws-f01-f25-f16-import', name: 'F16 Import wizard', kind: 'io',
    summary: 'Detect, map and check in three steps, with a dry run and a never-silent logic repair.',
    detail: 'Step 1 Detect finds the format, encoding, counts, project or sheet and date order, with file checks on size, extension and signature. Step 2 Map handles spreadsheet columns tagged auto, learned, manual or unmapped, with templates to save and export; fixed-layout formats need no mapping. Step 3 Check and import shows a dry-run report per table (read, created, dropped), validator findings and the carried-not-scheduled and lost lists. The choices are Import (replace the open project) or add to My projects, Undo import, "Import anyway" when errors exist, and Cancel changes nothing. Logic repair is offered and never silent: it ties open ends to project milestones with FS links as one undo step. Test: test:ws-c07.',
    source: 'app/src/workspace/features/F16.js, app/src/workspace/windows/F16Window.jsx, app/src/workspace/logic/importWizard.js, importMapping.js, importRepair.js, app/src/io/xlsxAiMap.js',
    pic: (A) => flow(A, ['1 Detect|format', '2 Map|columns', '3 Check|dry run', 'Import|or Undo'], 2, 'Import wizard in three steps') },

  { id: 'ws-f01-f25-f17-resource-master', name: 'F17 Resource master table', kind: 'screen',
    summary: 'Resources, multi-resources, skills, centres, periods, overtime and production with flag previews.',
    detail: 'Needs the planner role. Sub-views: Resources, Multi-resources, Skills, Centres, Periods, Overtime and Production, with filters All, Labour, Non-labour, Not in scheduling and Peak off, and a pool-type filter and grouping. Columns: code, name, flags S (use in scheduling), P (peak) and A (aggregate), quantity (decimal only under Spider), total cost, duration hours, workers, volume remaining and actual, days, start and finish. Properties cover type, pool, calendar (under Spider the activity AND resource calendar), cost per hour by component, and notify or e-mail, which is stored only. Each flag shows a preview of what it does. Resources can be added or removed (confirmed when assignments exist, codes are validated). Resource centres hold a limit, a simple-sum histogram against the limit, and an import from P6 resource codes. Apply, or Apply and re-level. Test: test:ws-c05.',
    source: 'app/src/workspace/features/F17.js, app/src/workspace/windows/F17Window.jsx, app/src/workspace/logic/resMaster.js, resModel.js, loading.js, periods.js',
    pic: (A) => grid(A, ['Code', 'Name', 'S', 'P', 'A', 'Qty'], 4, 0, 'Resource master table with flag columns') },

  { id: 'ws-f01-f25-f18-rcs-options', name: 'F18 Resource-constrained scheduling options', kind: 'screen',
    summary: 'Method, general, priorities and resources pages for the leveller; Optimization runs a search.',
    detail: 'Hotkey Ctrl+F9; pages Method, General, Priorities and Resources. Methods: Standard, Advanced, Optimization, Optimization Plus and Previous version. Under Spider, Optimization runs the best of 10 dispatch variants; on the day grid it runs the AIRL memetic search. Priority has a field (Start [ALAP], late or early start or finish) and ascending or descending order; effective priority is the maximum of own and successors, with phase priority from the WBS and an ARCL urgency mapping. Relative priority is shown as not supported. Resources can be set to level or not level. Run control has a time budget, progress and "Cancel, keep best". Output options are the detailed schedule (F53), split into periods and comparison with baseline. A "What the leveller honours" table, the Spider script equivalent (PROJSETSCHED) and published House A reference results are shown; funding and material limits sit in a separate section, and options are saved with the version (ext F18). Tests: test:ws-c04, test:spider-rsc.',
    source: 'app/src/workspace/features/F18.js, app/src/workspace/windows/F18Window.jsx, F18Limits.jsx, app/src/workspace/logic/calcOptions.js, levelRun.js, priorityModel.js, limitUse.js',
    pic: (A) => flow(A, ['Priority list|field, order', 'Earliest feasible|start', 'Blocker finish|jump', 'Levelled plan|delay reason'], 1, 'Resource-constrained leveller places each activity at its earliest feasible start') },

  { id: 'ws-f01-f25-f19-sched-options', name: 'F19 Scheduling options', kind: 'screen',
    summary: 'Four calculation commands, scope and direction, semantics profile and determinism check.',
    detail: 'Hotkey F9. Four commands: CPM, Resource-constrained, Peak workloads and Costs, with chain options, show-window-before and open-report-at-end. Scope is all, following the data date or following a date; direction is forward from the data date or backward from the target finish. Restore broken dependencies and adjust durations are offered (adjust durations is shown but not supported). An order-of-work flow list shows the chain. The semantics profile is day grid, Spider or P6, with a "where they differ" table and a P6 SCHEDOPTIONS page for float type and lag calendar what-ifs. The Reserves page is shared with F06. An algorithm picker, a determinism check and the checkpoint G1 versus House A s1 are included, and options are saved on the project (ext F19). Test: test:ws-c04.',
    source: 'app/src/workspace/features/F19.js, app/src/workspace/windows/F19Window.jsx, app/src/workspace/logic/calcOptions.js, calcReport.js, levelBench.js, critThreshold.js, perfMonitor.js',
    pic: (A) => flow(A, ['CPM|F9', 'Resource-|constrained', 'Peaks|workloads', 'Costs|roll-up'], 0, 'Four calculation commands chained') },

  { id: 'ws-f01-f25-f20-selector-bar', name: 'F20 Selector bar and layouts', kind: 'ui',
    summary: 'Object view, structure, layout, time scale, phase and level selectors; saved layouts by scope.',
    detail: 'Hotkey Ctrl+Shift+L; viewers can use it. The bar selects the object view (Activities, Assignments, Materials), the structure, the layout, a finer or coarser time scale, the phase and the level, and it is also embedded in F09. Layouts have built-in, project and user scopes and can be saved, saved as new, saved over, renamed, loaded or saved from a file, duplicated or deleted. Publishing a layout to the project is admin only. A manager lists owner, scope and last used. Tests: test:ws-c01, test:gantt-parity.',
    source: 'app/src/workspace/features/F20.js, app/src/workspace/windows/F20Window.jsx, app/src/workspace/logic/selectorBar.js, app/src/workspace/components/SelectorBar.jsx',
    pic: null },

  { id: 'ws-f01-f25-f21-structures', name: 'F21 Structures', kind: 'screen',
    summary: 'Main WBS phase tree with phase operations, plus OBS, RBS and MBS structures.',
    detail: 'The main WBS tree shows code, name, parent, level, activities, start, finish, duration, cost, volume and resource-hours, and editing it regroups the Gantt at once. Phase operations: new phase (same level or below), enclose selection, delete empty, exclude, rename, add a level by field, copy a phase as a new project, insert a project as a phase and update from a project. Phase properties hold a stable code, a priority inherited by activities and a manager; phase-level cost and material entries roll up without double counting. Additional structures OBS, RBS and MBS are built by hand, by resources or by fields, with nodes, a membership panel, a structure-by-fields builder (field, delimiter, filter, sort) and a WBS-OBS cross view. Test: test:ws-c02.',
    source: 'app/src/workspace/features/F21.js, app/src/workspace/windows/F21Window.jsx, app/src/workspace/logic/structures.js',
    pic: (A) => flow(A, ['Phase tree|WBS', 'Operation|enclose, copy', 'Gantt|regrouped'], 1, 'WBS phase operation regroups the Gantt') },

  { id: 'ws-f01-f25-f22-gantt-interactions', name: 'F22 Gantt interactions', kind: 'ui',
    summary: 'Drag, resize, link by handle, menus and keys on the Gantt; each is one undo step.',
    detail: 'Dragging a bar sets start no earlier than (NET) and leaves a ghost at the old place. Alt-drag of the right end sets the duration in whole working days with a productivity preview. Dragging from the round handle onto another bar makes a link: Shift for SS, Ctrl for FF, Alt for SF, none for FS; a loop is refused and its path shown. Double-click a row or bar opens properties; double-click on an empty chart makes a new 1-day activity as a NET. Right-click or Shift+F10 opens row, bar, column or chart-area menus, hover or focus shows a tooltip with the driving predecessor, and Enter, F2, Insert, Delete and Ctrl+C work from the keyboard. Refused cases: viewer role, complete activities, level-of-effort spans, resizing milestones, linking phase rows and deleting the last activity. Tests: test:ws-c03, test:e2e-gantt.',
    source: 'app/src/workspace/features/F22.js, app/src/workspace/windows/F22Window.jsx, app/src/workspace/logic/ganttEdit.js',
    pic: (A) => bars(A, 'Drag from a handle onto another bar to link', [[0, 180, 'box'], [200, 180, 'hot']]) },

  { id: 'ws-f01-f25-f23-project-props', name: 'F23 Project properties', kind: 'screen',
    summary: 'General, additional, portfolio and common-risk pages; the new-project wizard.',
    detail: 'General holds name, code, version, storage, data date, target finish (variance against the calculated finish), main calendar, notes, the critical-if-float-not-greater-than threshold (hours, start or finish basis, count flagged), default new-activity duration, date-time format, decimals, baseline, DCMA threshold bands, time units and scenario references. Portfolio sets the member flag (a flag without a portfolio name aborts calculation, see F10), priority 1-100, manager, share thresholds and lock data date. Common risks set probability classes, impact coefficients and risk score limits with a live re-band of the register. Editing the data date offers the next version so nothing is overwritten. The new-project wizard (step 1 of 2) starts from blank, a civil sample (30 activities, 6 crews) or an offshore marine T&I sample, with a 5-day or 24/7 calendar. Test: test:ws-c04.',
    source: 'app/src/workspace/features/F23.js, app/src/workspace/windows/F23Window.jsx, app/src/workspace/logic/projectProps.js, critThreshold.js',
    pic: null },

  { id: 'ws-f01-f25-f24-filter-builder', name: 'F24 Filter builder, saved filters and sort', kind: 'ui',
    summary: 'Condition, beam, topology and look-ahead filters, saved per project, plus sort.',
    detail: 'Hotkey Alt+F; viewers can use it. Conditions are field, operator and value with AND binding before OR. Further filters: entries (Performance Input only, uses resource, material or cost), beam (the whole chain through an activity), driving only, topology (no predecessors, no successors, driving path to finish, mandatory constraints), invert result and look-ahead in weeks with an Excel sheet; a filter can combine with the current one. Link filters are independent of the row filter. Saved filters are shared per project; the menu offers show only selected, hide selected and cancel filters, and a header chip reads "n of N rows". Sort works inside the WBS parent and is saved with the layout (Alt+O toggles, Alt+Shift+O restores the initial order). Test: test:ws-c01.',
    source: 'app/src/workspace/features/F24.js, app/src/workspace/windows/F24Window.jsx, app/src/workspace/logic/filterBuilder.js, tableEngine.js, app/src/workspace/components/FilterSortMenu.jsx',
    pic: (A) => flow(A, ['All rows|N', 'Conditions|AND before OR', 'Shown|n of N'], 1, 'Filter conditions reduce the rows shown') },

  { id: 'ws-f01-f25-f25-perf-monitor', name: 'F25 Performance, capacity and determinism monitor', kind: 'screen',
    summary: 'Benchmarks against budgets, UI responsiveness, capacity limits and determinism checks.',
    detail: 'Benchmarks run against budgets: cpm10k (10,000 activities, 1000 ms), cpm100k (heavy, 10,000 ms), minute2k (1000 ms), edit5k (50 ms), rcs5k6 (5000 ms), rcs5k100 (heavy, 5000 ms) and riverside (30 activities, 1000 ms), each marked within, over or error; Run all, Run quick set and CSV. Run control picks Web workers x N or inline, the optimiser with budget, Pause, Resume and Stop keep best, and Monte Carlo cut into seeded blocks (same result for any worker count; cancel keeps the finished blocks). UI responsiveness shows a frame trace against 16.7 ms, a re-render echo (50 ms budget) and Gantt DOM rows versus activities, and can open a synthetic 10,000-activity project. A capacity table covers activities, resources, user fields, structures, projects in the store and record size as tested, untested or no model, with the browser storage quota. Determinism repeats CPM, an AIRL pass, a seeded search and Spider RSC, and Monte Carlo on 1 and 3 workers; the OS comparison is not run here (CI runs Linux). Money and time precision is checked. The window also hosts the Performance input, archive and material-cost tabs. Test: test:ws-c04.',
    source: 'app/src/workspace/features/F25.js, app/src/workspace/windows/F25Window.jsx, app/src/workspace/logic/perfMonitor.js',
    pic: (A) => grid(A, ['Bench', 'Budget', 'Run', 'Status'], 4, 3, 'Benchmarks compared with their budgets') },
];
