import { tr } from '../i18n/index.ts';

export interface ScreenHelpRecord {
  summary: string;
  p6: string;
  actions: string[];
  guide: string;
  tourId?: string | null;
}

export interface ScreenHelpFeatureLike {
  short?: string;
  name?: string;
  category?: string;
}

export interface ScreenHelpResult {
  id: string;
  title: string;
  summary: string;
  p6: string;
  actions: string[];
  guide: string;
  tourId: string | null;
}

const SCREEN_HELP: Record<string, ScreenHelpRecord> = {
  F01: {
    summary: 'Inspect and edit every property of a single activity: duration, WBS, calendar, constraints, predecessors, successors, and resource assignments.',
    p6: 'P6: Activity Details (bottom pane) · MSP: Task Information',
    actions: [
      'Update original or remaining duration and % complete',
      'Add or edit FS / SS / FF logic relationships and lags',
      'Assign calendars, constraints, or crews to the activity',
    ],
    guide: 'activities',
    tourId: 'activities',
  },
  F03: {
    summary: 'Define working weeks, shift hours, and public-holiday exceptions used by the CPM engine to calculate activity dates and float.',
    p6: 'P6: Enterprise > Calendars · MSP: Change Working Time',
    actions: [
      'Create a 5-day, 6-day, or 24/7 offshore working calendar',
      'Mark public holidays or weather shutdown exceptions',
      'Assign the default project calendar or per-activity calendars',
    ],
    guide: 'calendars',
    tourId: 'activities',
  },
  F16: {
    summary: 'Import schedules from Classic Layout (.xer / .xml), MS Project (.xml), SDPM Layout, or Excel (.xlsx / .csv) with preview and mapping.',
    p6: 'P6: File > Import (XER / P6 XML)',
    actions: [
      'Drop or choose an .xer, .xml, .slv, or .xlsx schedule file',
      'Preview activity counts, calendars, and WBS before loading',
      'Choose merge or new-project import policy',
    ],
    guide: 'import-export',
    tourId: 'home',
  },
  F17: {
    summary: 'Manage labour crews, equipment, and material resources with daily availability limits and unit cost rates.',
    p6: 'P6: Enterprise > Resources · MSP: Resource Sheet',
    actions: [
      'Add crews or equipment with max daily units and rates',
      'Check over-allocated resources before levelling',
      'Assign resources to activities to drive cost and histograms',
    ],
    guide: 'resources',
    tourId: 'activities',
  },
  F20: {
    summary: 'Full spreadsheet view of every activity, WBS summary, duration, early/late dates, and Total Float.',
    p6: 'P6: Activities Table · MSP: Task Sheet',
    actions: [
      'Add, rename, or reorder activities inside WBS bands',
      'Edit durations, predecessors, and % complete inline',
      'Filter by Critical Path, WBS, or resource assignment',
    ],
    guide: 'activities',
    tourId: 'activities',
  },
  F24: {
    summary: 'Interactive Activity Gantt combining the WBS/activity table with schedule bars, logic arrows, baseline bars, and critical path highlighting.',
    p6: 'P6: Activities + Gantt Chart · MSP: Gantt Chart',
    actions: [
      'Run F9 Schedule or Level Now to update dates and float',
      'Toggle Critical Path, Baseline bars, and relationship lines',
      'Zoom timescale between days, weeks, months, or quarters',
    ],
    guide: 'gantt',
    tourId: 'gantt',
  },
  F85: {
    summary: 'Automated schedule quality audit covering the DCMA 14-point assessment: missing logic, high float, negative float, leads, and hard constraints.',
    p6: 'P6: Schedule Check / Acumen Fuse Scorecard',
    actions: [
      'Review failing DCMA 14-point metrics in one scorecard',
      'Click any failing check to inspect the offending activities',
      'Fix open ends or invalid constraints and re-run the check',
    ],
    guide: 'health-check',
    tourId: 'progress',
  },
  F92: {
    summary: 'Built-in Help centre with planner guides, keyboard shortcuts, release notes, and API reference.',
    p6: 'P6: Help > Contents & Keyboard Shortcuts',
    actions: [
      'Search guides by planner task (import, baseline, levelling)',
      'Review keyboard shortcuts such as F9 Schedule and Ctrl+K',
      'Check recent improvements in What is new',
    ],
    guide: 'getting-started',
    tourId: 'home',
  },
  F202: {
    summary: 'Home workspace showing your active project, quick-start actions, and Skedy schedule assistant.',
    p6: 'P6: Home / Welcome Workspace',
    actions: [
      'Open a clean-room demo or import an XER / MPP / XML file',
      'Switch between Simple, Modern, and Classic Layout modes',
      'Jump straight into Gantt, Health Check, or Weekly Progress',
    ],
    guide: 'getting-started',
    tourId: 'home',
  },
  F203: {
    summary: 'Docked project browser switching between Activity Gantt, Activities Data, and KPI Dashboard for the active project.',
    p6: 'P6: Activities & Tracking Workspace',
    actions: [
      'Switch between Gantt, Data table, and Dashboard views',
      'Inspect critical path, float, and finish-date KPIs',
      'Pop out any view into a floating window if needed',
    ],
    guide: 'gantt',
    tourId: 'gantt',
  },
  F209: {
    summary: 'Create, assign, and compare schedule baselines so you can measure start/finish variance against your approved target plan.',
    p6: 'P6: Maintain Baselines & Assign Baselines · MSP: Set Baseline',
    actions: [
      'Capture a new baseline snapshot from the current schedule',
      'Set the active comparison baseline for Gantt bars and variance',
      'Inspect slipped activities and total finish-date variance',
    ],
    guide: 'baselines',
    tourId: 'baselines',
  },
  F218: {
    summary: 'Record periodic progress updates against a new Data Date, generate 2W/3W/6W look-aheads, and copy clean tables straight into Excel.',
    p6: 'P6: Update Progress & Look-Ahead Filter · MSP: Status Date',
    actions: [
      'Advance the Data Date for the current reporting period',
      'Enter actual start/finish dates and % complete',
      'Copy the 2W/3W/6W look-ahead table for Excel or weekly reports',
    ],
    guide: 'progress',
    tourId: 'progress',
  },
  F219: {
    summary: 'Test schedule recovery scenarios (fast-tracking, crashing, overtime, crew additions) and run simple Time Impact Analysis (TIA).',
    p6: 'P6: What-If Reflections & Time Impact Analysis',
    actions: [
      'Test a recovery lever without overwriting your live schedule',
      'Insert a delay event fragnet to measure EoT impact on completion',
      'Compare original vs. recovered finish date and cost',
    ],
    guide: 'recovery',
    tourId: 'baselines',
  },
  U01: {
    summary: 'Project Window listing every Solvarium table, chart, analysis tool, and report in one searchable navigator.',
    p6: 'P6: View Menu & Enterprise Navigator',
    actions: [
      'Search for any screen by name or F-number',
      'Open any screen docked or as a floating window',
      'Star screens to pin them to your left favourites rail',
    ],
    guide: 'getting-started',
    tourId: 'home',
  },
};

const CATEGORY_DEFAULTS: Record<string, Omit<ScreenHelpRecord, 'summary'>> = {
  plan: {
    p6: 'P6: Planning & Scheduling View',
    actions: [
      'Review or edit schedule items in this table',
      'Use F9 Schedule to recalculate CPM dates and float',
      'Star this window to pin it to your left favourites rail',
    ],
    guide: 'activities',
    tourId: 'activities',
  },
  track: {
    p6: 'P6: Progress Tracking & Earned Value',
    actions: [
      'Check current progress against the active Data Date',
      'Compare actuals and forecast against your baseline',
      'Export or copy rows for weekly progress reporting',
    ],
    guide: 'progress',
    tourId: 'progress',
  },
  analyse: {
    p6: 'P6: Schedule Analysis & Risk',
    actions: [
      'Run the analysis on the currently open schedule',
      'Inspect highlighted critical or at-risk activities',
      'Compare results before and after schedule adjustments',
    ],
    guide: 'health-check',
    tourId: 'gantt',
  },
  report: {
    p6: 'P6: Reports & Exports',
    actions: [
      'Choose the report scope, WBS filter, or period window',
      'Preview the output tables, histograms, or S-curves',
      'Export to Excel, CSV, PDF, or XER for stakeholders',
    ],
    guide: 'reports',
    tourId: 'progress',
  },
};

export function getScreenHelp(id: unknown, feature: ScreenHelpFeatureLike | null = null): ScreenHelpResult {
  const code = String(id || '').toUpperCase();
  const known = SCREEN_HELP[code];
  const name = (feature && (feature.short || feature.name)) || code || tr('ws.ph.whelp_default_title');
  if (known) {
    const sumKey = `ws.ph.sh_${code}_sum`;
    const sumTr = tr(sumKey);
    return {
      id: code,
      title: name,
      summary: sumTr && sumTr !== sumKey ? sumTr : known.summary,
      p6: known.p6,
      actions: known.actions,
      guide: known.guide,
      tourId: known.tourId || null,
    };
  }
  const cat = (feature && feature.category) || 'plan';
  const def = CATEGORY_DEFAULTS[cat] || CATEGORY_DEFAULTS.plan;
  const catKey = CATEGORY_DEFAULTS[cat] ? cat : 'plan';
  return {
    id: code,
    title: name,
    summary: tr('ws.ph.whelp_default_summary', { name }),
    p6: tr(`ws.ph.sh_cat_${catKey}_p6`),
    actions: [
      tr(`ws.ph.sh_cat_${catKey}_a1`),
      tr(`ws.ph.sh_cat_${catKey}_a2`),
      tr(`ws.ph.sh_cat_${catKey}_a3`),
    ],
    guide: def.guide,
    tourId: def.tourId || null,
  };
}
