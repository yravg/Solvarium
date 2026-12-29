// Resource loading (F14): peaks, overload windows, required-vs-available histograms, centre / department roll-ups, package roll-up, the Markdown
// overload report. Pure: it reads the usage arrays the app already computed for the plan on screen (day grid: baseline / AIRL, Spider: the minute
// CPM or the RSC plan, workspace/logic/plan.js) and the availability of each resource (capacity, or the F57 periods), nothing else.
//
// Definitions (the ones the Gantt, the KPI strip and the engine already use, so every screen counts the same):
//   usage[r][t]       units of resource r booked on project day t (the PEAK of the units working at the same moment that day)
//   overloaded day    usage[r][t] > available(r, t)       ("res-day": KPI 'Overloaded res-days' counts them)
//   overload window   a run of consecutive overloaded days of one resource (a weekend breaks it: usage is 0 there): { res, from, to (inclusive), wd, peak, cap, deficit, acts }
//   Quantity [Deficit] max(0, demand - available): the largest shortfall of the window; 0 everywhere on a levelled plan
//   peak flag         a resource with peak = false (F17) is left out of the windows, the res-day count and the report
export interface LoadingResourceInput {
  id: string;
  name: string;
  color?: string;
  cap: number;
  peak?: boolean;
  perHour?: number;
  pool?: string;
  type?: string;
  [k: string]: unknown;
}

export interface OverloadWindow {
  res: string;
  from: number;
  to: number;
  wd: number;
  peak: number;
  cap: number;
  deficit: number;
  acts: string[];
}

export interface LoadingResourceRow {
  id: string;
  name: string;
  color?: string;
  cap: number;
  peakFlag: boolean;
  counted: boolean;
  series: Float32Array;
  avail: Float32Array;
  peak: number;
  peakDay: number;
  deficit: number;
  capAtPeak: number;
  overDays: number;
  maxDeficit: number;
  windows: OverloadWindow[];
  perHour?: number;
}

export interface LoadingModelResult {
  res: LoadingResourceRow[];
  windows: OverloadWindow[];
  span: number;
  day0: number;
  totals: {
    resDays: number;
    windows: number;
    overloaded: number;
    counted: number;
    maxDeficit: number;
  };
}

export interface LoadingModelInput {
  project?: unknown;
  resources: LoadingResourceInput[];
  usage: Record<string, ArrayLike<number>>;
  S?: Record<string, number>;
  F?: Record<string, number>;
  makespan?: number;
  bookings?: Map<string, Array<{ act: string; units?: number }>>;
  avail?: (resource: LoadingResourceInput, t: number) => number;
  includePeakOff?: boolean;
  day0?: number;
}

export interface PeakTableRow {
  id: string;
  name: string;
  cap: number;
  peak: number;
  deficit: number;
  resDays: number;
  counted: boolean;
  levPeak: number | null;
  levDeficit: number | null;
  levResDays: number | null;
}

export interface BucketPoint {
  t0: number;
  t1: number;
  v: number;
  avail: number;
  over: boolean;
}

export interface GroupSeriesSummary {
  series: Float32Array;
  avail: Float32Array;
  peak: number;
  overDays: number;
  limit: number | null;
  cap: number;
  deficit: number;
}

export interface LoadingCalendar {
  horizon: number;
  workList: number[];
  firstIdxAtOrAfter: number[];
}

export interface LoadingActivity {
  id?: string;
  dur?: number;
  cal?: string;
  wbs?: string;
  uf?: Record<string, unknown>;
}

export interface LoadingProject {
  defaultCal?: string;
  calendars?: Record<string, LoadingCalendar>;
  activities?: LoadingActivity[];
  [k: string]: unknown;
}

const EPS = 1e-9;
const DAY = 86400000;

/** The F57 period capacity at the day that matters: the day of the largest shortfall (series - avail), else the day of the peak. -> { deficit (largest shortfall over the days, 0 when none), capAtPeak }.
 *  A single lowest-over-the-project capacity would flag a 5 -> 3 resource whose 5 units sit in the 5-unit weeks. */
function critical(series: Float32Array, avail: Float32Array, n: number): { deficit: number; capAtPeak: number } {
  let best = -Infinity, at = 0, peak = -Infinity, peakAt = 0;
  for (let t = 0; t < n; t++) { const d = series[t] - avail[t]; if (d > best) { best = d; at = t; } if (series[t] > peak) { peak = series[t]; peakAt = t; } }
  return n ? { deficit: Math.max(0, best), capAtPeak: avail[best > EPS ? at : peakAt] } : { deficit: 0, capAtPeak: 0 };
}

/** Overload model of one plan. opts: { project, resources (readResources rows), usage { rid: arrayLike }, S, F (activity -> day, F exclusive), makespan,
 *  bookings: Map(rid -> [{ act, units }]), avail: (resource, t) -> number, includePeakOff } */
export function loadingModel(o: LoadingModelInput): LoadingModelResult {
  const { usage, S = {}, F = {}, makespan = 0 } = o;
  const res: LoadingResourceRow[] = [], windows: OverloadWindow[] = [];
  const span = makespan + 1; // the same range the engine scans (0 .. makespan + 1)
  for (const r of o.resources) {
    const u = usage[r.id] || [], arr = new Float32Array(span + 1), av = new Float32Array(span + 1);
    let peak = 0, peakDay = 0;
    for (let t = 0; t <= span; t++) { const v = u[t] || 0; arr[t] = v; av[t] = o.avail ? o.avail(r, t) : r.cap; if (v > peak) { peak = v; peakDay = t; } }
    const counted = r.peak !== false || !!o.includePeakOff;
    const wins: OverloadWindow[] = [];
    let cur: OverloadWindow | null = null, overDays = 0, deficit = 0;
    if (counted) for (let t = 0; t <= span; t++) {
      const over = arr[t] > av[t] + EPS;
      if (over) {
        overDays++; deficit = Math.max(deficit, arr[t] - av[t]);
        if (!cur) { cur = { res: r.id, from: t, to: t, wd: 0, peak: 0, cap: av[t], deficit: 0, acts: [] }; wins.push(cur); }
        cur.to = t; cur.wd++;
        if (arr[t] > cur.peak) { cur.peak = arr[t]; cur.cap = av[t]; }
        cur.deficit = Math.max(cur.deficit, arr[t] - av[t]);
      } else cur = null;
    }
    const bk = (o.bookings && o.bookings.get(r.id)) || [];
    for (const w of wins) w.acts = [...new Set(bk.filter(b => (S[b.act] ?? Infinity) <= w.to && (F[b.act] ?? -Infinity) > w.from).map(b => b.act))];
    const row: LoadingResourceRow = { id: r.id, name: r.name, color: r.color, cap: r.cap, peakFlag: r.peak !== false, counted, series: arr, avail: av, peak, peakDay, ...critical(arr, av, span + 1), overDays, maxDeficit: deficit, windows: wins, perHour: r.perHour };
    res.push(row); windows.push(...wins);
  }
  const over = res.filter(r => r.counted && r.overDays > 0);
  return {
    res, windows, span, day0: o.day0 ?? 0,
    totals: { resDays: res.reduce((s, r) => s + (r.counted ? r.overDays : 0), 0), windows: windows.length, overloaded: over.length, counted: res.filter(r => r.counted).length, maxDeficit: over.reduce((m, r) => Math.max(m, r.maxDeficit), 0) },
  };
}

/** Peak table: per resource the available quantity, the peak and deficit of the unlevelled plan and, when given, of the levelled one. */
export function peakTable(unlev: LoadingModelResult, lev?: LoadingModelResult | null): PeakTableRow[] {
  return unlev.res.map(r => {
    const l = lev && lev.res.find(x => x.id === r.id);
    const cap = r.capAtPeak;
    return { id: r.id, name: r.name, cap, peak: r.peak, deficit: r.counted ? r.deficit : 0, resDays: r.counted ? r.overDays : 0, counted: r.counted,
      levPeak: l ? l.peak : null, levDeficit: l ? (l.counted ? l.deficit : 0) : null, levResDays: l ? (l.counted ? l.overDays : 0) : null };
  });
}

/** Buckets of a series: 'day' | 'week' (7 days from day 0) | 'month' (calendar months). Units mode = the PEAK inside the bucket, hours mode = the SUM (per-day hours = units x hpd).
 *  -> [{ t0, t1 (exclusive), v, avail (units: the lowest availability in the bucket, hours: the sum), over }] */
export function bucketSeries(
  series: ArrayLike<number>,
  avail: ArrayLike<number>,
  bucket: 'day' | 'week' | 'month' | string,
  day0Ms: number,
  mode: 'units' | 'hours' | string,
  hpd = 8,
  workday: ((t: number) => boolean) | null = null,
): BucketPoint[] {
  const out: BucketPoint[] = [], n = series.length;
  for (let t = 0; t < n;) {
    let t1: number;
    if (bucket === 'week') t1 = Math.min(n, t + 7);
    else if (bucket === 'month') { const d = new Date(day0Ms + t * DAY); t1 = Math.min(n, Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - day0Ms) / DAY)); } else t1 = Math.min(n, t + 1);
    if (t1 <= t) t1 = t + 1;
    let v = 0, a = mode === 'hours' ? 0 : Infinity;
    for (let i = t; i < t1; i++) {
      if (mode === 'hours') { v += series[i] * hpd; if (!workday || workday(i)) a += avail[i] * hpd; } else { v = Math.max(v, series[i]); a = Math.min(a, avail[i]); }
    }
    if (a === Infinity) a = 0;
    out.push({ t0: t, t1, v, avail: a, over: v > a + EPS });
    t = t1;
  }
  return out;
}

/** Sum of several resources' series (resource centre / department): units add up; the available quantity is the sum (or the centre's own limit). */
export function sumGroup(rows: Array<{ series: unknown; avail: unknown }>, limit: number | null = null): GroupSeriesSummary {
  const rs = rows as Array<{ series: ArrayLike<number>; avail: ArrayLike<number> }>;
  const n = rs.reduce((m, r) => Math.max(m, r.series.length), 0), series = new Float32Array(n), avail = new Float32Array(n);
  for (const r of rs) for (let t = 0; t < r.series.length; t++) { series[t] += r.series[t]; avail[t] += r.avail[t]; }
  if (limit != null) avail.fill(limit);
  let peak = 0; for (let t = 0; t < n; t++) peak = Math.max(peak, series[t]);
  let over = 0; for (let t = 0; t < n; t++) if (series[t] > avail[t] + EPS) over++;
  const c = critical(series, avail, n);
  return { series, avail, peak, overDays: over, limit: limit != null ? limit : null, cap: c.capAtPeak, deficit: c.deficit };
}

/** Departments = resources grouped by their type / pool / dept (the Resource Gantt's roll-up rows). */
export function departmentsOf(resources: LoadingResourceInput[]): Array<{ name: string; ids: string[] }> {
  const g = new Map<string, string[]>();
  for (const r of resources) { const k = r.pool || r.type || 'labour'; const arr = g.get(k); if (arr) arr.push(r.id); else g.set(k, [r.id]); }
  return [...g].map(([name, ids]) => ({ name, ids }));
}

/** Markdown overload report, labelled with the view it describes (leveled / unleveled) and the calculation that drove it. */
export function overloadReportMd(
  model: LoadingModelResult,
  { project = '', view = 'unleveled', stamp = '', fmtDay = (t: number) => 'd' + t, labels = {} }: { project?: string; view?: string; stamp?: string; fmtDay?: (t: number) => string; labels?: Record<string, string> } = {},
): string {
  const L = { title: 'Resource overloads', view: 'View', resDays: 'res-days', windows: 'windows', resource: 'Resource', from: 'From', to: 'To', wd: 'Wd', peak: 'Peak', cap: 'Capacity', deficit: 'Quantity [Deficit]', acts: 'Activities', none: 'No overloads on this plan.', total: 'Total', ...labels };
  const lines = [`# ${L.title}`, '', `${project}`, `${L.view}: ${view.toUpperCase()} - ${model.totals.resDays} ${L.resDays}, ${model.totals.windows} ${L.windows}`];
  if (stamp) lines.push('', '> ' + stamp);
  lines.push('');
  if (!model.windows.length) { lines.push(L.none, ''); return lines.join('\n'); }
  lines.push(`| ${L.resource} | ${L.from} | ${L.to} | ${L.wd} | ${L.peak} | ${L.cap} | ${L.deficit} | ${L.acts} |`, '|---|---|---|--:|--:|--:|--:|---|');
  const name = new Map(model.res.map(r => [r.id, r.name]));
  const f = (x: number) => (Math.round(x * 100) / 100);
  for (const w of model.windows) lines.push(`| ${name.get(w.res) || w.res} (${w.res}) | ${fmtDay(w.from)} | ${fmtDay(w.to)} | ${w.wd} | ${f(w.peak)} | ${f(w.cap)} | ${f(w.deficit)} | ${w.acts.join(' ')} |`);
  lines.push('', `${L.total}: ${model.totals.resDays} ${L.resDays}; max ${L.deficit.toLowerCase()} ${f(model.totals.maxDeficit)}.`, '');
  return lines.join('\n');
}

// ------------------------------------------------------------------------------------------------------------ cost and package roll-up
/** working days of an activity placed at day s (day-grid calendars; the engine's own rule); pieces = res.pieces of a levelled plan */
export function occupiedDays(project: LoadingProject, a: LoadingActivity, s: number, dur = a.dur || 0, pieces: Record<string, Array<[number, number]>> | null = null): number[] {
  const cal = project.calendars && project.calendars[a.cal || project.defaultCal || ''], out: number[] = [];
  if (!cal || dur <= 0) return out;
  const pc = pieces && a.id ? pieces[a.id] : null; // P1: an activity the day-grid levelling split works on the working days of its pieces [s, f), not on the pauses
  if (pc) return cal.workList.filter(t => pc.some(([x, y]) => t >= x && t < y));
  const i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(s, cal.horizon))];
  for (let k = 0; k < dur && i + k < cal.workList.length; k++) out.push(cal.workList[i + k]);
  return out;
}
/** cost per day: the cost of each assignment (hours x cost per hour, resModel rows) spread evenly over the working days of its activity in the plan */
export function costSeries(
  project: LoadingProject,
  rows: Array<{ act: string; code: string; cost: number; members?: Array<{ res: string }> }>,
  S: Record<string, number>,
  span: number,
  resourceIds: Set<string> | null = null,
  pieces: Record<string, Array<[number, number]>> | null = null,
): Float32Array {
  const series = new Float32Array(span + 1), byAct = new Map((project.activities || []).map(a => [a.id, a]));
  const perAct = new Map<string, number>();
  for (const r of rows) { if (resourceIds && !resourceIds.has(r.code) && !(r.members && r.members.some(m => resourceIds.has(m.res)))) continue; perAct.set(r.act, (perAct.get(r.act) || 0) + r.cost); }
  for (const [id, cost] of perAct) {
    const a = byAct.get(id); if (!a || S[id] === undefined) continue;
    const days = occupiedDays(project, a, S[id], a.dur || 0, pieces); if (!days.length) continue;
    const per = cost / days.length;
    for (const t of days) if (t <= span) series[t] += per;
  }
  return series;
}

/** numeric user fields of the activities: a.uf = { key: number } (the contract the activity-editing screens write); [{ key, n (activities with a value), total }] */
export function userFieldKeys(project: { activities?: LoadingActivity[] }): Array<{ key: string; n: number; total: number }> {
  const m = new Map<string, { key: string; n: number; total: number }>();
  for (const a of project.activities || []) for (const [k, v] of Object.entries(a.uf || {})) { if (!Number.isFinite(+(v as number)) || v === '' || v === null) continue; const o = m.get(k) || { key: k, n: 0, total: 0 }; o.n++; o.total += +(v as number); m.set(k, o); }
  return [...m.values()];
}
/** a numeric user field summed by period: each activity's value spread evenly over its working days in the plan (S = day each activity starts) */
export function userFieldSeries(project: LoadingProject, key: string, S: Record<string, number>, span: number, pieces: Record<string, Array<[number, number]>> | null = null): Float32Array {
  const series = new Float32Array(span + 1);
  for (const a of project.activities || []) {
    const v = a.uf ? +(a.uf[key] as number) : NaN; if (!Number.isFinite(v) || !v || !a.id || S[a.id] === undefined) continue;
    const days = occupiedDays(project, a, S[a.id], a.dur || 0, pieces); if (!days.length) continue;
    for (const t of days) if (t <= span) series[t] += v / days.length;
  }
  return series;
}

/** Package roll-up by WBS (top level, children below): cost, share of the total; `mgmt` names the management package (its share of the total). */
export function packageRollup(
  project: { activities: LoadingActivity[] },
  byAct: Map<string, { cost: number }>,
  { mgmt = null }: { mgmt?: string | null } = {},
): { rows: Array<{ name: string; cost: number; share: number; children: Array<{ name: string; cost: number; share: number }> }>; total: number; mgmt: { name: string; cost: number; share: number } | null } {
  const top = new Map<string, { name: string; cost: number; children: Map<string, number> }>();
  let total = 0;
  for (const a of project.activities) {
    const c = (a.id ? byAct.get(a.id) : null)?.cost || 0; if (!c) continue;
    const parts = String(a.wbs || '').split(' / ').map(s => s.trim()).filter(Boolean);
    const head = parts[0] || '(no WBS)', sub = parts[1] || null;
    const t = top.get(head) || { name: head, cost: 0, children: new Map<string, number>() };
    t.cost += c; total += c;
    if (sub) t.children.set(sub, (t.children.get(sub) || 0) + c);
    top.set(head, t);
  }
  const rows = [...top.values()].map(t => ({ name: t.name, cost: t.cost, share: total ? t.cost / total : 0, children: [...t.children].map(([name, cost]) => ({ name, cost, share: total ? cost / total : 0 })) }));
  const rx = mgmt ? null : /manage|gerenc|admin|overhead|general|preliminar/i;
  const m = rows.find(r => (mgmt ? r.name === mgmt : rx!.test(r.name))) || null;
  return { rows, total, mgmt: m ? { name: m.name, cost: m.cost, share: m.share } : null };
}
