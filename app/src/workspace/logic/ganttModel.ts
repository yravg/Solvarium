// A self-contained Gantt model for exports that do not depend on what the Gantt tab is showing (F12 SVG / HTML, F65 publish): the model
// shape analysis/gantt/svgExport.js draws (ganttSvg / ganttSvgPages: table columns repeat on every page, A3 / A1 page widths). Pure.
// Bars follow the schedule it is given (day-grid S / F, F exclusive); colours: critical activities red, the rest green, milestones diamonds.
import { isoAddDays as isoOf } from '../../util/dates.ts';

export interface GanttModelCalendar {
  workList?: number[];
  firstIdxAtOrAfter?: number[];
}

export interface GanttModelActivity {
  id: string;
  name: string;
  dur: number;
  cal?: string;
  pct?: number;
  preds?: Array<{ id: string; type?: string }>;
}

export interface GanttModelProject {
  name?: string;
  defaultCal?: string;
  calendars?: Record<string, GanttModelCalendar>;
  activities: GanttModelActivity[];
}

export interface GanttModelSchedule {
  S: Record<string, number>;
  F: Record<string, number>;
  critical?: Set<string> | string[];
}

export interface SimpleGanttModelInput {
  project: GanttModelProject;
  sched: GanttModelSchedule;
  startISO: string;
  title?: string;
  dataDay?: number | null;
  links?: boolean | null;
  ppd?: number;
  rowH?: number;
  ids?: string[] | null;
}

export interface SimpleGanttRow {
  kind: 'act';
  h: number;
  cells: string[];
  ms?: { x: number; color: string };
  bar?: { x: number; w: number; color: string };
  pct?: number;
}

export interface SimpleGanttModel {
  title: string;
  cols: Array<{ label: string; w: number; just?: string }>;
  rows: SimpleGanttRow[];
  top: Array<{ x: number; w: number; label: string }>;
  bottom: Array<{ x: number; w: number; label: string; bg: string }>;
  bands: unknown[];
  vlines: Array<{ x: number }>;
  links: Array<{ d: string; stroke: string; width: number }>;
  dd: { x: number; label: string } | null;
  deadline: null;
  legend: Array<{ label: string; color: string }>;
  annotations: unknown[];
  chartW: number;
  headH: number;
  panels: unknown[];
}

const DAY = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// the engine's ES / S is where the activity is released (the pred's finish); the first working day of its calendar at or after that is where it starts
export function firstWorkDay(project: GanttModelProject, a: GanttModelActivity, s: number): number {
  const calKey = a.cal || project.defaultCal;
  const cal = calKey && project.calendars ? project.calendars[calKey] : undefined;
  if (!cal || !cal.workList || !cal.firstIdxAtOrAfter || a.dur <= 0 || s >= cal.firstIdxAtOrAfter.length) return s;
  const i = cal.firstIdxAtOrAfter[s]; return i < cal.workList.length ? cal.workList[i] : s;
}

/**
 * input: { project, sched: { S, F, critical?: Set | string[] }, startISO, title, dataDay?, links? (default: when <= 120 activities), ppd?, rowH?, ids? (only these rows) }
 * -> model for ganttSvg
 */
export function simpleGanttModel(input: SimpleGanttModelInput): SimpleGanttModel {
  const { project, sched, startISO } = input, ppd = input.ppd || 6, rowH = input.rowH || 20;
  const crit: Set<string> = sched.critical instanceof Set ? sched.critical : new Set(sched.critical || []);
  const keep = input.ids ? new Set(input.ids) : null;
  const acts = project.activities.filter(a => (!keep || keep.has(a.id)) && sched.S[a.id] != null);
  const end = Math.max(1, ...acts.map(a => Math.max(sched.F[a.id] ?? 0, sched.S[a.id] + 1)));
  const chartW = Math.round(end * ppd) + 40;
  const cols = [{ label: 'ID', w: 56 }, { label: 'Activity', w: 190 }, { label: 'Dur', w: 38, just: 'flex-end' }, { label: 'Start', w: 74 }, { label: 'Finish', w: 74 }];
  const rowOf = new Map<string, number>();
  const rows: SimpleGanttRow[] = acts.map((a, i) => {
    const s = firstWorkDay(project, a, sched.S[a.id]), f = Math.max(sched.F[a.id] ?? s, s), mile = !(a.dur > 0);
    rowOf.set(a.id, i);
    const color = crit.has(a.id) ? '#C2410C' : '#1F6F5C';
    const cells = [a.id, a.name, String(a.dur), isoOf(startISO, s), isoOf(startISO, mile ? s : f - 1)];
    return mile ? { kind: 'act', h: rowH, cells, ms: { x: s * ppd, color: crit.has(a.id) ? '#C2410C' : '#171717' } }
      : { kind: 'act', h: rowH, cells, bar: { x: s * ppd, w: Math.max(3, (f - s) * ppd), color }, pct: a.pct || 0 };
  });
  // month bands on top, week ticks (Monday date) below
  const top: Array<{ x: number; w: number; label: string }> = [], bottom: Array<{ x: number; w: number; label: string; bg: string }> = [], vlines: Array<{ x: number }> = [];
  const d0 = new Date(Date.parse(startISO + 'T00:00:00Z'));
  let cur = 0;
  while (cur < end + 31) {
    const d = new Date(d0.getTime() + cur * DAY), nextM = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1), n = Math.min(Math.ceil((nextM - d.getTime()) / DAY), end + 31 - cur);
    top.push({ x: cur * ppd, w: n * ppd, label: MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear() }); cur += n;
  }
  for (let t = 0; t <= end; t++) { const d = new Date(d0.getTime() + t * DAY); if (d.getUTCDay() === 1) { bottom.push({ x: t * ppd, w: 7 * ppd, label: String(d.getUTCDate()), bg: 'transparent' }); vlines.push({ x: t * ppd }); } }
  const links: Array<{ d: string; stroke: string; width: number }> = [];
  const want = input.links == null ? acts.length <= 120 : input.links;
  if (want) for (const a of acts) for (const p of a.preds || []) {
    if (!rowOf.has(p.id)) continue;
    const ri = rowOf.get(p.id)!, ci = rowOf.get(a.id)!, type = p.type || 'FS', pa = project.activities.find(x => x.id === p.id);
    const pe = type === 'SS' || type === 'SF' ? sched.S[p.id] : Math.max(sched.F[p.id] ?? 0, sched.S[p.id]), ce = type === 'FF' || type === 'SF' ? Math.max(sched.F[a.id] ?? 0, sched.S[a.id]) : sched.S[a.id];
    const x1 = pe * ppd, y1 = ri * rowH + rowH / 2, x2 = ce * ppd, y2 = ci * rowH + rowH / 2;
    if (pa) links.push({ d: `M${x1},${y1} L${x1 + 5},${y1} L${x1 + 5},${y2} L${Math.max(x1 + 5, x2)},${y2}`, stroke: crit.has(a.id) && crit.has(p.id) ? '#C2410C' : '#6B6B6B', width: 0.9 });
  }
  const dd = input.dataDay != null && input.dataDay > 0 ? { x: input.dataDay * ppd, label: 'Data date ' + isoOf(startISO, input.dataDay) } : null;
  return { title: input.title || project.name || 'Schedule', cols, rows, top, bottom, bands: [], vlines, links, dd, deadline: null, legend: [{ label: 'Critical', color: '#C2410C' }, { label: 'Activity', color: '#1F6F5C' }], annotations: [], chartW, headH: 46, panels: [] };
}
