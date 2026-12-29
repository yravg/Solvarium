// XLG-234 scenario and vessel panes (F152-F158): the pure glue between the app and the cores (analysis/xlg/weather.ts, vesselUse.js,
// tracks.js), so the windows only draw. No React.
//   LIMITS                                   synthetic default Hs / wind limits per operation (sequence.js phase keys); OTHER = no limit
//   weatherInput(project, plan, limits, series)  weatherDowntime input: one act per activity booked on a vessel (its first vessel), op = phaseOf(name)
//   withWeather(project, res)                the scenario project: every act that lost days gets them on its duration (the CPM ripples the rest)
//   parseSeries(text, day0)                  pasted "date-or-day  Hs  wind" lines -> { series, bad: [line numbers] }; a first line that is
//                                            not numbers is a header; ',' is a decimal mark; ISO dates count from day0 (ISO)
//   demoSeries(d0, d1, win)                  a synthetic daily series (seeded, the same every time): calm outside, rough inside win { from, to }
//   compareScenarios(entries, { meta, base })  F153 rows: finish, delta against entries[base], platforms behind CD, sequence breaks, vessel days
//   rates(project)                           day rate per vessel (resource.rate, 0 when none)
//   SAMPLE / vesselSource(project, cpm)      { project, plan: { S, F, makespan }, coords, sample }: the open project when it carries field
//                                            coordinates (a linked vessel workbook), else the synthetic sample campaign (PF-01..PF-04)
//   tracksOf(src, speedKn)                  vesselTracks of a source (the numbers F117 draws)
//   shareDowntime({ acts, from, to, shares }) F155 fixed-share model: per vessel shares[v] % of its act days inside [from, to) are lost
//                                            (cumulative rounding per vessel in start order, so the vessel total = round(share x days)); the
//                                            vessel row carries like weatherDowntime; same output shape plus inWin per act and vessel
//   transitBar(project, plan, { vessel, from, to, departDay, days })  F158 Apply: a "Transit <from> to <to>" activity on the vessel, FS after
//                                            the vessel's bar that ends last on or before departDay (lag = the gap), whole days rounded up;
//                                            { project, id } or { error: 'nopred' } when the vessel has no bar before the departure
//   simopsBoard(windows, acts, platforms, marks)  F157 status per window: 'approved' when it ends before the first jacket lift at its
//                                            platform, 'permit' when the lift vessel (vessel of the first jacket act) is in it, else 'notify'
//                                            (OIM notice 14 days ahead: due = from - 14); marks[key] = { status, checks } the planner set wins
import { phaseOf, platformOf } from '../../analysis/xlg/sequence.ts';
import { vesselModel } from '../../analysis/xlg/reportModel.ts';
import { sequenceOf } from './xlgSync.ts';
import { vesselTracks } from '../../analysis/xlg/tracks.ts';
import { tracksInput } from './xlgMap.ts';

export interface WeatherLimit {
  op: string;
  hs: number;
  wind: number;
}

export interface WeatherSeriesPoint {
  day: number;
  hs: number;
  wind: number | null;
}

export interface VesselSource {
  project: any;
  plan?: { S: Record<string, number>; F: Record<string, number>; makespan?: number };
  coords?: Array<{ code: string; lat?: number; lon?: number }>;
  sample?: boolean;
  [k: string]: any;
}

export const LIMITS: WeatherLimit[] = [
  { op: 'JKT', hs: 1.5, wind: 15 }, { op: 'TS', hs: 1.2, wind: 12 }, { op: 'REMOVE', hs: 1.5, wind: 15 }, { op: 'HKP', hs: 2.5, wind: 18 },
  { op: 'PAINT', hs: 2.5, wind: 18 }, { op: 'TIEIN', hs: 2.0, wind: 17 }, { op: 'PIPELAY', hs: 2.5, wind: 18 }, { op: 'HYDRO', hs: 2.5, wind: 18 },
];

export function weatherInput(project: any, plan: any, limits: WeatherLimit[] = LIMITS, series: WeatherSeriesPoint[] = []): { acts: any[]; limits: WeatherLimit[]; series: WeatherSeriesPoint[] } {
  const isVessel = new Set((project?.resources || []).map((r: any) => r.id)), acts: any[] = [];
  for (const a of project?.activities || []) {
    const v = Object.keys(a.req || {}).find(r => isVessel.has(r));
    if (!v || !plan || plan.S[a.id] == null) continue;
    acts.push({ id: a.id, vessel: v, op: phaseOf(a.name || '') || 'OTHER', start: plan.S[a.id], end: plan.F[a.id] });
  }
  return { acts, limits, series };
}

export function withWeather(project: any, res: { acts: Array<{ id: string; lost: number }> }): any {
  const lost = new Map(res.acts.filter(a => a.lost).map(a => [a.id, a.lost]));
  return { ...project, activities: project.activities.map((a: any) => (lost.has(a.id) ? { ...a, dur: a.dur + lost.get(a.id)! } : a)) };
}

const num = (s: unknown): number => (s == null || s === '' ? NaN : Number(String(s).replace(',', '.')));
export function parseSeries(text: unknown, day0?: string | null): { series: WeatherSeriesPoint[]; bad: number[] } {
  const series: WeatherSeriesPoint[] = [], bad: number[] = [], z = day0 ? Date.parse(day0 + 'T00:00:00Z') : NaN;
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    const t = line.trim().split(/[\s;]+/).filter(Boolean);
    if (!t.length) return;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(t[0]) ? (Date.parse(t[0] + 'T00:00:00Z') - z) / 86400000 : num(t[0]), hs = num(t[1]), wind = t.length > 2 ? num(t[2]) : null;
    if (Number.isInteger(day) && Number.isFinite(hs) && (wind == null || Number.isFinite(wind))) series.push({ day, hs, wind });
    else if (i > 0 || series.length) bad.push(i + 1);
  });
  return { series, bad };
}

export function demoSeries(d0: number, d1: number, win?: { from: number; to: number } | null): WeatherSeriesPoint[] {
  let s = 7;
  const r = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }, out: WeatherSeriesPoint[] = [];
  for (let d = d0; d < d1; d++) {
    const rough = win && d >= win.from && d < win.to ? 1 : 0;
    out.push({ day: d, hs: Math.round((0.6 + r() * 0.9 + rough * (0.6 + r() * 1.0)) * 100) / 100, wind: Math.round((6 + r() * 6 + rough * (4 + r() * 7)) * 10) / 10 });
  }
  return out;
}

export const rates = (project: any): Record<string, number> => Object.fromEntries((project?.resources || []).map((r: any) => [r.id, typeof r.rate === 'number' ? r.rate : 0]));

export function compareScenarios(entries: any[], { meta = {}, base = 0 }: { meta?: any; base?: number } = {}): any[] {
  const rows = entries.map(e => {
    const p = e.project, cpm = { ES: e.plan.S, EF: e.plan.F }, seq = sequenceOf(p, cpm, meta);
    let behind: number | null = null;
    if (meta.day0 && (meta.platforms || []).length) {
      const sec = vesselModel({ project: p, cpm, meta }).sections.find((s: any) => s.cols && s.cols[4] === 'Float (d)');
      if (sec && sec.rows) behind = sec.rows.filter((r: any) => typeof r[4] === 'number' && r[4] < 0).length;
    }
    let vesselDays = 0;
    for (const r of p.resources || []) {
      const mine = p.activities.filter((a: any) => a.req && a.req[r.id] && e.plan.S[a.id] != null);
      if (mine.length) vesselDays += Math.max(...mine.map((a: any) => e.plan.F[a.id])) - Math.min(...mine.map((a: any) => e.plan.S[a.id]));
    }
    return { id: e.id, name: e.name, finish: e.plan.makespan, behind, breaks: seq.violations.length, violations: seq.violations, vesselDays };
  });
  const b = rows[base] || rows[0];
  return rows.map(r => ({ ...r, delta: r.finish - b.finish, vesselDelta: r.vesselDays - b.vesselDays }));
}

// shortcut: a fixed synthetic campaign, not a solved schedule; the panes say "sample" and switch to the linked workbook once it has coordinates
const SA: Array<[string, string, string, number, number]> = [['H1', 'PF-01 JKT', 'HLV', 0, 4], ['H2', 'PF-01 TS', 'HLV', 4, 6], ['H3', 'PF-02 JKT', 'HLV', 8, 12], ['H4', 'PF-02 TS', 'HLV', 12, 14], ['H5', 'PF-03 JKT', 'HLV', 17, 21],
  ['H6', 'PF-03 TS', 'HLV', 21, 23], ['C1', 'PF-01 Hook Up', 'CSV', 6, 12], ['C2', 'PF-02 Hook Up', 'CSV', 13, 19], ['C3', 'PF-03 Hook Up', 'CSV', 22, 28],
  ['D1', 'PF-01 Tie-in', 'DSV', 3, 6], ['D2', 'PF-02 Tie-in', 'DSV', 11, 14], ['D3', 'PF-04 Tie-in', 'DSV', 24, 27]];
export const SAMPLE = {
  project: { name: 'Sample campaign', resources: [{ id: 'HLV', name: 'HLV', rate: 185, color: '#2F6FB0' }, { id: 'CSV', name: 'CSV', rate: 48, color: '#3C8D5A' }, { id: 'DSV', name: 'DSV', rate: 62, color: '#B4532A' }],
    activities: SA.map(([id, name, v, s, f]) => ({ id, name, dur: f - s, preds: [], req: { [v]: 1 } })) },
  plan: { S: Object.fromEntries(SA.map(a => [a[0], a[3]])), F: Object.fromEntries(SA.map(a => [a[0], a[4]])), makespan: 28 },
  coords: [{ code: 'PF-01', lat: 7.70, lon: 104.10 }, { code: 'PF-02', lat: 7.95, lon: 104.30 }, { code: 'PF-03', lat: 8.40, lon: 104.05 }, { code: 'PF-04', lat: 8.10, lon: 104.60 }],
};
export function vesselSource(project: any, cpm: any): VesselSource {
  const coords = project && project.fieldCoords;
  if (!coords || !coords.length || !cpm || !cpm.ES) return { ...SAMPLE, sample: true };
  return { project, plan: { S: cpm.ES, F: cpm.EF, makespan: cpm.makespan }, coords, sample: false };
}

export const tracksOf = (src: VesselSource, speedKn = 8): any => vesselTracks(tracksInput(src.project, { ES: src.plan?.S || {}, EF: src.plan?.F || {} }, src.coords, { speedKn }));

export function shareDowntime({ acts = [], from, to, shares = {} }: { acts?: any[]; from: number; to: number; shares?: Record<string, number> }): any {
  const out = acts.map(a => ({ id: a.id, vessel: a.vessel ?? null, op: a.op ?? null, start: a.start, end: a.end, inWin: Math.max(0, Math.min(a.end, to) - Math.max(a.start, from)), start2: a.start, end2: a.end, lost: 0, delay: 0 }));
  const order = out.map((_a, i) => i).sort((x, y) => out[x].start - out[y].start || x - y), carry = new Map<string, number>(), cum = new Map<string, number>();
  for (const i of order) {
    const a = out[i], p = (shares[a.vessel] || 0) / 100, was = cum.get(a.vessel) || 0;
    cum.set(a.vessel, was + a.inWin);
    a.lost = Math.round((was + a.inWin) * p) - Math.round(was * p);
    a.start2 = a.start + (a.vessel != null ? carry.get(a.vessel) || 0 : 0);
    a.end2 = a.start2 + (a.end - a.start) + a.lost; a.delay = a.end2 - a.end;
    if (a.vessel != null) carry.set(a.vessel, Math.max(carry.get(a.vessel) || 0, a.delay));
  }
  const vessels: Array<{ id: string; inWin: number; lost: number; delay: number }> = [];
  for (const a of out) {
    if (a.vessel == null) continue;
    let v = vessels.find(x => x.id === a.vessel);
    if (!v) vessels.push(v = { id: a.vessel, inWin: 0, lost: 0, delay: 0 });
    v.inWin += a.inWin; v.lost += a.lost; v.delay = Math.max(v.delay, a.delay);
  }
  const finish = out.reduce((m, a) => Math.max(m, a.end), 0), finish2 = out.reduce((m, a) => Math.max(m, a.end2), 0);
  return { acts: out, vessels, finish, finish2, delta: finish2 - finish, lost: out.reduce((n, a) => n + a.lost, 0) };
}

export const simopsKey = (w: { platform: string; from: number }): string => w.platform + '@' + w.from;
export function simopsBoard(windows: any[], acts: any[], platforms: any[], marks: Record<string, any> = {}): any[] {
  const jkt = acts.filter(a => phaseOf(a.label) === 'JKT').sort((a, b) => a.start - b.start), lead = jkt.length ? jkt[0].vessel : null, first = new Map<string, number>();
  for (const a of jkt) { const p = platformOf(a.label, platforms); if (p && !first.has(p)) first.set(p, a.start); }
  return windows.map(w => {
    const m = marks[simopsKey(w)] || {}, auto = first.has(w.platform) && w.to < first.get(w.platform)! ? 'approved' : lead && (w.vessels.includes(lead) || w.standby.includes(lead)) ? 'permit' : 'notify';
    return { ...w, key: simopsKey(w), status: m.status || auto, auto, due: w.from - 14, checks: m.checks || [false, false, false, false] };
  });
}

// shortcut: the day grid holds whole days, so a 0.15 d leg books 1 d; a minute-level transit needs the Spider minute CPM
export function transitBar(project: any, plan: any, { vessel, from, to, departDay, days }: { vessel: string; from: string; to: string; departDay: number | null; days: number | null }): { project: any; id: string } | { error: 'nopred' } {
  const dep = departDay ?? 0, d = days ?? 1;
  const mine = project.activities.filter((a: any) => a.req && a.req[vessel] && plan.F[a.id] != null && plan.F[a.id] <= dep);
  if (!mine.length) return { error: 'nopred' };
  const pred = mine.reduce((m: any, a: any) => (plan.F[a.id] > plan.F[m.id] ? a : m)), ids = new Set(project.activities.map((a: any) => a.id));
  let n = 1; while (ids.has('TR' + n)) n++;
  const act = { id: 'TR' + n, name: `Transit ${from} to ${to}`, dur: Math.max(1, Math.ceil(d)), preds: [{ id: pred.id, type: 'FS', lag: dep - plan.F[pred.id] }], req: { [vessel]: 1 }, cal: pred.cal, wbs: pred.wbs };
  return { project: { ...project, activities: [...project.activities, act] }, id: act.id };
}
