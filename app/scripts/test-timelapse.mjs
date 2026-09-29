// Time-lapse playback and S-curve strip (F23 / T-44-08, T-44-09): planned progress, cost and labour-hours
// curve totals, the baseline picked from saved Projects-store versions, calendars, an empty project and
// a missing baseline. Usage: npm run test:timelapse
import { datasets, solveCPM } from '../src/engine/engine.js';
import { progressAt, sCurve, hoursCurve, pickBaseline, shiftRes, baselineCurves } from '../src/analysis/timecost/playback.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const P = datasets.construction(), cpm = solveCPM(P);
const DD = P.dataDate | 0, end = Math.max(...P.activities.map(a => cpm.F[a.id]));
const live = P.activities.filter(a => a.status !== 'Complete' && a.dur > 0);

console.log('labour-hours curve (T-44-08)');
{
  const hc = hoursCurve(P, cpm, DD, end);
  const total = live.reduce((s, a) => s + Object.values(a.req || {}).reduce((x, u) => x + u, 0) * 8 * a.dur, 0);
  ok(hc[0].v === 0 && hc.every((r, i) => !i || r.v >= hc[i - 1].v), 'starts at 0 at the data date and never falls');
  ok(near(hc[hc.length - 1].v, total, 1e-9), `ends at Σ units × 8 h × duration = ${total} h`);
  ok(near(hoursCurve(P, cpm, DD, end, 10)[hc.length - 1].v, total * 10 / 8, 1e-9), 'hours per day is a parameter (10 h day scales the total)');
  const bare = { ...P, activities: P.activities.map(a => ({ ...a, req: {} })) };
  ok(hoursCurve(bare, cpm, DD, end).every(r => r.v === null), 'no resource demand → curve is null (no hours set), not 0');
}

console.log('baseline from saved versions (T-44-08)');
{
  const base = datasets.construction();
  base.activities.forEach(a => { if (a.id === 'A4') a.dur += 5; });
  const revs = [
    { key: 'c1', cid: 'c1', label: 'Baseline', project: base, startDate: '2026-01-05' },
    { key: 'c2', cid: 'c2', label: 'Update 1', project: P, startDate: '2026-01-12' },
  ];
  const b = pickBaseline(revs, 'c2');
  ok(b && b.label === 'Baseline' && b.project === base, 'the earliest saved version other than the open one is the baseline');
  ok(pickBaseline(revs, 'c1').label === 'Update 1', 'opening the first version makes the next one the baseline');
  ok(pickBaseline([revs[1]], 'c2') === null && pickBaseline([{ key: 'open', project: P }], null) === null && pickBaseline(null, null) === null, 'only the open version (or nothing saved) → no baseline');
  ok(pickBaseline([{ key: 'c0', cid: 'c0', label: 'Empty', project: { activities: [] } }, ...revs], 'c2').label === 'Baseline', 'an empty saved version is not used as the baseline');
  const bres = solveCPM(base);
  ok(shiftRes(bres, 0) === bres && shiftRes(bres, 7).S.A4 === bres.S.A4 + 7 && shiftRes(bres, -3).F.A4 === bres.F.A4 - 3, 'baseline grid moves by the start-date difference');
  const per = Object.fromEntries(P.activities.map(a => [a.id, { td: 100 }]));
  const bc = baselineCurves(base, bres, per, 0, DD, end + 10);
  const cur = sCurve(P, cpm, per, DD, end + 10);
  ok(near(bc.cost[bc.cost.length - 1].v, cur[cur.length - 1].v, 1e-9), 'same prices → baseline and plan end at the same cost');
  const mid = Math.floor((DD + end) / 2) - DD;
  ok(bc.hours[bc.hours.length - 1].v > hoursCurve(P, cpm, DD, end + 10)[bc.hours.length - 1].v, 'the longer baseline activity adds labour-hours');
  ok(bc.cost[mid].v <= cur[mid].v + 1e-9, 'a slower baseline sits on or under the plan mid-way');
  const shifted = baselineCurves(base, bres, per, 5, DD, end + 10);
  ok(shifted.cost[5].v === 0 || shifted.cost[5].v <= bc.cost[5].v, 'a baseline that starts later spends later');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
