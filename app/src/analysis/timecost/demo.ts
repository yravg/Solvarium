// Riverside · 30 as an engine project with rev 07 progress, plus its demo money inputs.
// Every money figure here is a generated "demo value" in k (thousands); real projects never get these.
import { makeCalendar, solveCPM, wdBetween } from '../../engine/engine.js';
import { RIVERSIDE } from '../demo/riverside.ts';

export interface DemoActivity {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: Array<{ id: string; type: string; lag: number }>;
  cal: string;
  req: Record<string, number>;
  crash: null;
  status?: 'Complete' | 'Active';
  actStart?: number;
  actFinish?: number;
  remain?: number;
}

export interface DemoProject {
  key: string;
  name: string;
  unit: string;
  horizon: number;
  defaultCal: string;
  calendars: Record<string, Record<string, unknown>>;
  activities: DemoActivity[];
  dataDate: number;
  resources: Array<{ id: string; name: string; cap: number; rate: number }>;
  dayCost: number;
  deadlineWd: number | null;
  penaltyPerDay: number;
  currency: string;
}

export interface DemoBundle {
  project: DemoProject;
  day0: string;
  dataDateIdx: number;
}

export interface DemoActivityCostInput {
  td: number;
  fixed: number;
  sources: string[];
  slope: number | null;
}

export interface DemoMoneyInputs {
  demo: boolean;
  money: {
    ldRate: number;
    ldCap: number;
    sectional: Record<string, number>;
    sectionalCap: Record<string, number>;
    vesselDayRate: number | null;
    indirectRateWeek: number;
    weatherAllowance: string | null;
    tdShare: number;
  };
  ldRefs: Record<string, { exhibit: string; clause: string; page: number | string }>;
  indirectEndMilestone: string | null;
  crashLimitPct: number;
  contract: Array<{ id: string; name: string; act?: string; contractDate: string | null; eotWd: number | null; ldDate: string | null; note: string; main?: boolean; timeBarred?: boolean }>;
  activities: Record<string, DemoActivityCostInput>;
  rates: unknown[];
  spreads: unknown[];
  spreadTags: unknown[];
  lumpSums: unknown[];
  wbsEstimate: unknown[];
  crashOptions: unknown[];
  audit: Array<{ when: string; role: string; text: string }>;
  entered: { by: string };
  reviewed: { by: string; when: string } | null;
}

const WEEK: Record<string, number[]> = { Std: [1, 1, 1, 1, 1, 0, 0], Site: [1, 1, 1, 1, 1, 1, 0], Curing: [1, 1, 1, 1, 1, 1, 1] };
const H = 400;
const DAY = 86400000;
export const isoToUtc = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const utcToIso = (t: number): string => new Date(t).toISOString().slice(0, 10);

function build(dow: number, dataDate?: number): DemoProject {
  const calendars: Record<string, Record<string, unknown>> = {};
  for (const c of RIVERSIDE.calendars) calendars[c.id] = Object.assign(makeCalendar(c.id, c.name, WEEK[c.id], dow, H) as Record<string, unknown>, { hoursPerDay: c.hoursPerDay });
  const activities: DemoActivity[] = RIVERSIDE.activities.map((a) => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, preds: a.preds.map((p) => ({ ...p })), cal: a.cal, req: (a.dur > 0 ? { CREW: 1 } : {}) as Record<string, number>, crash: null }));
  return { key: 'riverside-30', name: RIVERSIDE.name, unit: 'wd', horizon: H, defaultCal: 'Std', calendars, activities, dataDate: dataDate || 0,
    resources: [{ id: 'CREW', name: 'Site crew', cap: 99, rate: 0 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'k' };
}

// Day 0 falls on the weekday that makes the unprogressed plan finish on Friday 06/12/2024 (M060 forecast,
// design note s4); the data date 15/10/2024 then gets its index and everything finished before it is actual.
function makeDemo(): DemoBundle {
  let dow = 0;
  let plan: { makespan: number; ES: Record<string, number>; EF: Record<string, number>; S: Record<string, number> } | null = null;
  for (let d = 0; d < 7; d++) {
    const r = solveCPM(build(d)) as { makespan: number; ES: Record<string, number>; EF: Record<string, number>; S: Record<string, number> };
    if ((d + r.makespan - 1) % 7 === 4) { dow = d; plan = r; break; }
  }
  const solved = plan!;
  const day0 = utcToIso(isoToUtc('2024-12-06') - (solved.makespan - 1) * DAY);
  const dd = Math.round((isoToUtc('2024-10-15') - isoToUtc(day0)) / DAY);
  const project = build(dow, dd);
  for (const a of project.activities) {
    const cal = project.calendars[a.cal], es = solved.ES[a.id], ef = solved.EF[a.id];
    if (ef <= dd && !(a.dur === 0 && es >= dd)) { a.status = 'Complete'; a.actStart = solved.S[a.id]; a.actFinish = ef; }
    else if (solved.S[a.id] < dd && a.dur > 0) { a.status = 'Active'; a.actStart = solved.S[a.id]; a.remain = a.dur - (wdBetween(cal, solved.S[a.id], dd) as number); }
  }
  return { project, day0, dataDateIdx: dd };
}

export const DEMO: DemoBundle = makeDemo();
export const dayIdx = (iso: string): number => Math.round((isoToUtc(iso) - isoToUtc(DEMO.day0)) / DAY);

// 1km road #5 (the demo and benchmark project, projects/demo.js) has no price book in the file: the Time-Cost setup of that
// clone starts from these placeholder "demo value" inputs scaled to its activities (k, direct cost 100 spread by duration).
export const isRoadDemo = (name: unknown): boolean => /(^|\s)SP-ROAD-5(-\d+)?$/.test(String(name || ''));
export function roadDemoInputs(project: { activities?: Array<{ id: string; dur: number }> }): DemoMoneyInputs {
  const acts = (project.activities || []).filter((a) => a.dur > 0);
  const tot = acts.reduce((s, a) => s + a.dur, 0) || 1;
  const activities: Record<string, DemoActivityCostInput> = {};
  acts.forEach((a, i) => { const c = 100 * a.dur / tot; activities[a.id] = { td: +(c * 0.65).toFixed(2), fixed: +(c * 0.35).toFixed(2), sources: ['demo'], slope: +(0.8 + (i * 7 % 10) * 0.3).toFixed(1) }; });
  return {
    demo: true,
    money: { ldRate: 2.0, ldCap: 20, sectional: {}, sectionalCap: {}, vesselDayRate: null, indirectRateWeek: 6.0, weatherAllowance: null, tdShare: 0.65 },
    ldRefs: {}, indirectEndMilestone: acts.length ? acts[acts.length - 1].id : null, crashLimitPct: 20, contract: [], activities,
    rates: [], spreads: [], spreadTags: [], lumpSums: [], wbsEstimate: [], crashOptions: [],
    audit: [{ when: new Date().toISOString().slice(0, 16), role: 'Solvarium', text: 'Demo values generated' }],
    entered: { by: 'Planner' }, reviewed: null,
  };
}

// Demo money + crash inputs (Project setup section C), all "demo value", in k.
// Direct cost of the remaining work sums to 410.0 (RIVERSIDE.money.direct); slopes follow the TimeCost artboard.
const SLOPE: Record<string, number> = { A1200: 3.2, A1210: 2.2, A1220: 1.6, A1230: 2.4, A1240: 2.8, A1250: 3.6, A1260: 3.9, A1270: 4.8, A1290: 1.0, A1190: 2.0 };
export function demoInputs(): DemoMoneyInputs {
  const rem = DEMO.project.activities.filter((a) => a.status !== 'Complete' && a.dur > 0);
  const days = rem.map((a) => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur));
  const tot = days.reduce((s, d) => s + d, 0);
  const activities: Record<string, DemoActivityCostInput> = {};
  let acc = 0;
  rem.forEach((a, i) => {
    const c = i === rem.length - 1 ? +(410 - acc).toFixed(1) : +(410 * days[i] / tot).toFixed(1);
    acc += c;
    activities[a.id] = { td: +(c * 0.65).toFixed(2), fixed: +(c * 0.35).toFixed(2), sources: ['demo'], slope: SLOPE[a.id] ?? null };
  });
  const whole = RIVERSIDE.ldRates.find((r) => r.whole)!;
  const sectional: Record<string, number> = {}, sectionalCap: Record<string, number> = {}, ldRefs: Record<string, { exhibit: string; clause: string; page: number | string }> = {};
  for (const r of RIVERSIDE.ldRates) { if (!r.whole) { sectional[r.id] = r.rate; if (r.cap != null) sectionalCap[r.id] = r.cap; } ldRefs[r.id] = { exhibit: r.exhibit, clause: r.clause, page: r.page }; }
  return {
    demo: true,
    money: { ldRate: whole.rate, ldCap: whole.cap ?? 0, sectional, sectionalCap, vesselDayRate: 8.0, indirectRateWeek: 18.0, weatherAllowance: '5 wd · Oct–Dec', tdShare: 0.65 },
    ldRefs,
    indirectEndMilestone: 'A1300',
    crashLimitPct: 20,
    contract: [
      { id: 'M040', name: 'Structure complete', contractDate: '2024-10-25', eotWd: 0, ldDate: '2024-10-25', note: 'sectional LD applies' },
      { id: 'M050', name: 'Mechanical complete', contractDate: '2024-11-15', eotWd: 0, ldDate: '2024-11-15', note: 'sectional LD applies' },
      { id: 'M060', name: 'Handover', act: 'A1300', contractDate: '2024-11-29', eotWd: 4, ldDate: '2024-12-05', note: 'whole-works LD', main: true },
      { id: 'EV-03', name: 'Claim · weather event', contractDate: null, eotWd: null, ldDate: null, note: 'does not move the LD date', timeBarred: true },
    ],
    activities,
    rates: [], spreads: [], spreadTags: [], lumpSums: [], wbsEstimate: [], crashOptions: [],
    audit: [
      { when: '2024-10-14T16:20', role: 'Contract eng.', text: 'Reviewed LD date 05/12/2024 · approved' },
      { when: '2024-10-14T15:05', role: 'Planner', text: 'Imported M040 · M050 · M060 · EoT +4 wd' },
      { when: '2024-10-11T10:40', role: 'Planner', text: 'Crash limit set to 20% of remaining' },
      { when: '2024-07-15T08:00', role: 'Solvarium', text: 'Demo values generated' },
    ],
    entered: { by: 'Planner' }, reviewed: { by: 'Contract engineer', when: '2024-10-14T16:20' },
  };
}
