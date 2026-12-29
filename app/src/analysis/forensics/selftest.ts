// T-35-09 · Earned-schedule and volatility self-tests on a fixed fixture (the Riverside network, three updates),
// shaped like the engine self-tests ({ id, name, pass, expected, got, ms }) so the Validation tab lists them
// under the engine's and test:projects runs the same checks. Pinned values: a change in trend.js shows here.
import * as E from '../../engine/engine.js';
import { RIVERSIDE } from '../demo/riverside.ts';
import { cloneProject, prep } from './rev.ts';
import { trendSeries } from './trend.ts';

function fixture() {
  const H = 320, cal = (id: any = undefined, week: any = undefined) => E.makeCalendar(id, id, week, 0, H);
  const base = {
    key: 'riverside', name: 'Riverside · 30', unit: 'd', horizon: H, defaultCal: 'Std', dataDate: 0, resources: [],
    calendars: { Std: cal('Std', [1, 1, 1, 1, 1, 0, 0]), Site: cal('Site', [1, 1, 1, 1, 1, 1, 0]), Curing: cal('Curing', [1, 1, 1, 1, 1, 1, 1]) },
    activities: RIVERSIDE.activities.map((a: any = undefined) => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, cal: a.cal, preds: a.preds.map((p: any = undefined) => ({ ...p })), req: {} })),
  };
  const rev = (label: any = undefined, project: any = undefined, options: any = undefined) => ({ label, project, startDate: '2024-07-15', options });
  const edit = (p: any = undefined, fn: any = undefined) => { const q = cloneProject(p); fn(q, (id: any) => q.activities.find((a: any = undefined) => a.id === id)); return q; };
  const c0 = prep(rev('bl', base, { retainedLogic: true })).cpm;
  // update 1: A1010, A1020 complete as planned, A1030 started and behind; update 2: A1250 longer, one new link
  const prog = edit(base, (q: any, A: any) => {
    q.dataDate = c0.F.A1020 + 3;
    Object.assign(A('A1010'), { status: 'Complete', actStart: c0.S.A1010, actFinish: c0.F.A1010 });
    Object.assign(A('A1020'), { status: 'Complete', actStart: c0.S.A1020, actFinish: c0.F.A1020 });
    Object.assign(A('A1030'), { status: 'Active', actStart: c0.S.A1030, remain: 5 });
  });
  const revB = edit(prog, (q: any, A: any) => { A('A1250').dur = 9; A('A1290').preds.push({ id: 'A1270', type: 'FS', lag: 2 }); });
  return [rev('rev 01', base, { retainedLogic: true }), rev('rev 02', prog, { retainedLogic: true }), rev('rev 03', revB, { progressOverride: true })];
}

const f2 = (v: any = undefined) => (v == null ? '—' : v.toFixed(2));
// pinned fixture results (update 1, update 2)
export const PINNED: Record<string, any> = { spit: '0.63,0.63', bei: '1.00,1.00', vol: '—,0.37,0.00' };

export function trendSelfTests(): any {
  const T: any[] = [];
  const test = (id: any = undefined, name: any = undefined, fn: any = undefined) => {
    const s = Date.now();
    try { T.push({ id, name, ...fn(), ms: Date.now() - s }); } catch (e: any) { T.push({ id, name, pass: false, expected: '—', got: 'threw: ' + e.message, ms: Date.now() - s }); }
  };
  let ts: any = null;
  test('es-spit', 'Earned schedule · SPI(t) = ES ÷ AT on the Riverside updates', () => {
    ts = trendSeries(fixture());
    const got = ts.points.slice(1).map((p: any = undefined) => f2(p.spit)).join(',');
    const formula = ts.points.every((p: any = undefined) => p.spit == null || Math.abs(p.spit - p.es / p.at) < 1e-9);
    return { pass: formula && got === PINNED.spit, expected: PINNED.spit, got };
  });
  test('es-bei', 'Baseline execution index · BEI = complete ÷ planned', () => {
    const got = ts.points.slice(1).map((p: any = undefined) => f2(p.bei)).join(',');
    const formula = ts.points.every((p: any = undefined) => p.bei == null || Math.abs(p.bei - p.actual / p.planned) < 1e-9);
    return { pass: formula && got === PINNED.bei, expected: PINNED.bei, got };
  });
  test('cp-volatility', 'Critical path volatility · share of the path that changed, blank on the baseline', () => {
    const got = ts.points.map((p: any = undefined) => f2(p.volatility)).join(',');
    const shares = ts.points.slice(1).every((p: any = undefined) => p.volatility >= 0 && p.volatility <= 1 && (p.volatility === 0) === (p.entered.length + p.left.length === 0));
    return { pass: shares && ts.points[0].volatility == null && got === PINNED.vol, expected: PINNED.vol, got };
  });
  test('es-repeat', 'Same fixture twice gives identical trend values', () => {
    const again = trendSeries(fixture()), key = (t: any = undefined) => JSON.stringify(t.points.map((p: any = undefined) => [p.spit, p.bei, p.volatility, p.finish]));
    const same = key(again) === key(ts);
    return { pass: same, expected: 'identical', got: same ? 'identical' : 'differs' };
  });
  return T;
}
