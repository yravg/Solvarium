import { OPEN } from '../../alerts/store.js';
import { current, nextStep } from '../../analysis/review/workflow.ts';
import type { ScheduleProject } from './scenarioTypes.ts';

export interface InboxRow {
  id: string;
  title: string;
  detail: string;
  kind: 'Issue' | 'Review' | 'Skedy' | 'Schedule check';
  to: string;
  props?: Record<string, unknown>;
}

export interface DeskHealthItem {
  id: string;
  status?: string;
  title?: string;
  text?: string;
  message?: string;
}

export interface DeskChatMessage {
  id: string;
  status?: string;
  title?: string;
  text?: string;
  proposal?: { applyPlan?: unknown } | null;
}

export type PlannerFlowEntry = readonly [string, string, string];

export const text = {
  coord: 'Coordinate', work: 'Work area', inbox: 'Inbox', workflows: 'Workflows', drive: 'Drive', canvas: 'Canvas', compare: 'Scenarios', gantt: 'Gantt', reports: 'Reports',
  rail: 'Planner navigation', tabs: 'Planner tabs', actions: 'Open items', reviewed: 'Reviewed', mark: 'Mark reviewed', restore: 'Reopen',
  none: 'No items in this view.', prompt: 'Compare scenarios: 5 days delay vs 3 days recovery', summary: 'Local comparison in the main pane',
  review: 'Review', chat: 'Chat', run: 'Run in chat', launch: 'Open', fit: 'Fit', note: 'Add note', remove: 'Remove note', label: 'Decision note',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', canvasLabel: 'Schedule canvas', guide: 'Drag the background to pan. Drag card headers to arrange. Scroll to zoom.',
  save: 'Save as scenario', details: 'View comparison', refine: 'Try +10 / −5 days', pin: 'Pin result', pinned: 'Pinned', unpin: 'Remove snapshot',
  closed: 'Closed', missing: 'Not simulated', local: 'This tab only', error: 'Storage unavailable. Changes are temporary.',
  back: 'Back to work area', close: 'Close', finish: 'CPM finish', archived: 'Snapshot', current: 'Current plan', target: 'Target', onTime: 'on time',
  explanation: 'Reviewed hides an item here only. It does not close an issue or approve a change.',
};

export const paths: Record<string, string> = {
  coord: 'M3 3v18h18M6 15l5-6 4 3 6-8M6 7l5 6 5 3 5-4',
  inbox: 'M3 13 7 4h10l4 9v7H3z M3 13h5l2 3h4l2-3h5',
  workflows: 'M3 3h7v6H3z M14 15h7v6h-7z M6 9v9h8 M17 3v7m-3-3 3 3 3-3',
  drive: 'M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z M9 13h6 M12 10v6',
  canvas: 'M3 4h8v7H3z M15 3h6v11h-6z M5 15h6v6H5z M15 18h6',
  compare: 'M5 21V3m0 7h9l4-4m-4 0h4v4M5 14h9l4 4m-4 0h4v-4',
  gantt: 'M3 3v18h18 M7 6h9M10 11h10M7 16h6', reports: 'M5 3h10l4 4v14H5z M9 16v-3m3 3V8m3 8v-5',
  work: 'M3 4h18v16H3z M3 9h18 M9 9v11', chat: 'M3 4h18v13H9l-5 4v-4H3z M8 9h8m-8 4h5',
};

export const flows: PlannerFlowEntry[] = [
  ['coord', 'Coordinate contractors', 'Check submissions, map work by location and test alternatives for shared work fronts.'],
  ['checks', 'Check schedule logic', 'Review missing links, constraints and float before updating.'],
  ['progress', 'Update progress', 'Record this period’s work and check the data date.'],
  ['res', 'Review crew demand', 'Find resource conflicts before committing a recovery plan.'],
  ['canvas', 'Explore alternatives', 'Arrange schedule versions, pin forecasts and add decisions.'],
  ['compare', 'Compare finish risk', 'Measure a delay and a recovery against one target.'],
  ['pb-bl', 'Explain baseline variance', 'Ask Skedy for finish movement and its drivers.'],
  ['pb-brief', 'Prepare weekly brief', 'Summarise the current forecast and next actions.'],
  ['reports', 'Prepare reports', 'Open reporting for this schedule.'],
];

export function inbox(
  project: ScheduleProject | null | undefined,
  health: DeskHealthItem[],
  msgs: DeskChatMessage[],
): InboxRow[] {
  const rows: InboxRow[] = [];
  const ext = (project?.ext || {}) as {
    F76?: { alerts?: Array<{ id: string; status: string; title?: string }> };
    F200?: { items?: Array<{ id: string; title?: string; docNo?: string; due?: string; cycles?: unknown[] }> };
  };
  const alerts = ext.F76?.alerts;
  for (const a of Array.isArray(alerts) ? alerts : []) {
    if (a && OPEN.includes(a.status)) {
      rows.push({ id: 'alert:' + a.id, title: a.title || '', detail: a.status, kind: 'Issue', to: 'F76', props: { tab: 'alerts', alert: a.id } });
    }
  }
  const docs = ext.F200?.items;
  for (const d of Array.isArray(docs) ? docs : []) {
    const cur = d && Array.isArray(d.cycles) ? current(d) : null;
    if (!d || !Array.isArray(cur?.steps)) continue;
    const step = nextStep(cur);
    if (step) {
      rows.push({
        id: 'doc:' + d.id,
        title: d.title || d.docNo || '',
        detail: [step.label, d.due].filter(Boolean).join(' · '),
        kind: 'Review',
        to: 'F200',
        props: { tab: 'register', id: d.id },
      });
    }
  }
  for (const m of msgs) {
    if (m.proposal?.applyPlan && m.status === 'pending') {
      rows.push({ id: 'proposal:' + m.id, title: m.title || '', detail: m.text || '', kind: 'Skedy', to: 'chat' });
    }
  }
  for (const h of health) {
    if (h.status === 'fail' || h.status === 'warn') {
      rows.push({ id: 'check:' + h.id, title: h.title || '', detail: h.text || h.message || '', kind: 'Schedule check', to: 'checks' });
    }
  }
  return rows;
}

export const reviewLabels = {
  pending: 'Skedy · Calculating', done: 'Skedy · Run complete', failed: 'Skedy · Run stopped',
  heading: 'Milestone impact', only: 'Changed only', full: 'Open full Gantt', name: 'Milestone',
  tf: 'Total float (wd)', days: 'Movement in calendar days vs current CPM', empty: 'No milestone dates move.', moved: 'moved',
};

export const coordText = {
  planner: 'Planner', flex: 'Allow dates to move', fixed: 'Protect dates', compare: 'Compare both sequences',
  diff: 'calendar days vs submission', team: 'Specialist results', fit: 'Expand chart', shrink: 'Show controls',
  title: 'Skedy · Contractor coordination', explain: 'Local specialist tools · Preview only. Durations in working days. Existing actuals, calendars and links stay intact.',
  files: 'Add submissions', hint: 'CSV: ID,Days,Contractor or ID,Days,Contractor,ActualStart,AddFS. Enter a new YYYY-MM-DD start before the data date or one predecessor ID, not both. Exceptions block saving. XER, XML and SPRJ: matching duration changes only. Review any differences before saving. Use remaining days for active tasks.',
  input: 'Duration updates', check: 'Review updates', solve: 'Test new sequence', hold: 'Protect submitted finish and milestones',
  save: 'Save separate scenario', saved: 'Saved to F80', back: 'Back', export: 'Download decision record', clear: 'Reset',
  chart: 'Time × location', conflicts: 'Overlaps', review: 'Changes', trace: 'Team activity', all: 'All locations',
  original: 'Master', submitted: 'Submitted', proposed: 'Proposed',
  warn: 'Potential conflicts assume exclusive access for the full activity span. Confirm actual work fronts and crew availability. Search is limited to 96 trials, not a proof of optimality.',
  missing: 'Unmapped activities', empty: 'No located unfinished work. Supply location fields or use numbered zones, halls or segments.',
  logic: 'Proposed finish-to-start links', reason: 'Review exceptions', failed: 'Failed checks', target: 'Milestone',
  read: 'Reading submissions', confirm: 'I reviewed the changes, exceptions and outstanding conflicts',
  safe: 'No improvement found under these limits.', running: 'Working', finish: 'Finish', mapped: 'Mapped', trials: 'Trials',
  activities: 'Activities', days: 'Working days', filter: 'Filter by activity or location', before: 'Before', after: 'After',
  error: 'Could not save. Check scenario storage.', stop: 'Stop', legend: 'Thin line: master · Solid bar: proposed · Striped: potential overlap',
  scope: 'Full schedule · before resource levelling', exclusions: 'Completed work, summaries and milestones are excluded from the map.',
  loading: 'Running local schedule checks', duration: 'Edit duration', apply: 'Update preview',
  comments: 'Comments', decisions: 'Decisions', recordDecision: 'Record decision', recorded: 'Decision recorded',
  discuss: 'Discuss', decisionNote: 'Decision note',
};
