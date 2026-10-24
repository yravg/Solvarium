// XLG-234 scenario and vessel panes (F152-F158): hand-computed cases of the new cores on the synthetic 3-platform campaign of
// test-xlg-tracks.mjs (PF-01 (0, 99), PF-02 (0, 100), PF-03 (0, 109); HLV and DSV), and the window glue (workspace/logic/xlgVessel.js).
//   weather.js     weatherDowntime: workable days, lost days, the vessel-row carry, moved finish, refusals
//   vesselUse.js   vesselUtilisation (work / transit / standby / idle per period, %, cost) and simopsWindows (platform-days joined)
//   tracks.js      transitLeg (sailing, weather allowance, ETA, input errors) and distanceTable
// Synthetic only. Usage: node scripts/test-xlg-vessels.mjs
import { weatherDowntime } from '../src/analysis/xlg/weather.js';
import { vesselUtilisation, simopsWindows } from '../src/analysis/xlg/vesselUse.js';
import { vesselTracks, transitLeg, distanceTable } from '../src/analysis/xlg/tracks.js';
import { weatherInput, withWeather, parseSeries, demoSeries, compareScenarios, LIMITS, rates, shareDowntime, simopsBoard, vesselSource, SAMPLE, transitBar } from '../src/workspace/logic/xlgVessel.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const J = JSON.stringify;
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

const coords = [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', lat: 0, lon: 100 }, { code: 'PF-03', lat: 0, lon: 109 }];
const acts = [
  { id: 'H1', label: 'PF-01 JKT', vessel: 'HLV', start: 0, end: 3 },
  { id: 'H2', label: 'WOW', vessel: 'HLV', start: 3, end: 4 },
  { id: 'H3', label: 'Touch Up Paint PF-02', vessel: 'HLV', start: 4, end: 6 },
  { id: 'H4', label: 'Remove TS (PF-03)', vessel: 'HLV', start: 9, end: 11 },
  { id: 'D1', label: 'PF-02 hookup', vessel: 'DSV', start: 5, end: 7 },
];
const tracks = vesselTracks({ acts, vessels: ['HLV', 'DSV'], coords, speedKn: 10 });

// --- F155 weather. Limits: jacket Hs 1.5 / wind 15, topside 1.2 / 12, hookup 2.5 / 18; paint has no limit row.
// Series (day: Hs, wind): 0: 1.0/10, 1: 1.8/10, 2: 1.0/16, 3: 1.0/10, 4: 1.0/10, 5: 2.6/10, 6: 2.0/10, 7: 2.0/19, 8: 1.0/5, 9: 1.0/10,
//   10: 1.1/13, 11: 1.3/10, 12: 1.0/10; 13+ not in the series (workable).
// H1 jacket 0-3: planned workable d0 only (d1 Hs 1.8 > 1.5, d2 wind 16 > 15) = 1; walk from 0 needs 3: d0 ok, d1 / d2 lost, d3, d4 ok -> end2 5,
//   lost 2, delay 2 (HLV carry 2). H3 paint 4-6: no limit, start2 6, end2 8, lost 0, delay 2, workable 2.
// H4 topside 9-11: planned d9 ok, d10 wind 13 > 12 -> workable 1; start2 9 + 2 = 11: d11 Hs 1.3 > 1.2 lost, d12 ok, d13 (no data) ok -> end2 14,
//   lost 1, delay 3. D1 hookup 5-7 (DSV, own row): d5 Hs 2.6 lost, d6 ok, d7 wind 19 lost, d8 ok -> end2 9, lost 2, delay 2; workable d6 = 1.
// finish 11 -> 14 (+3), lost 5; HLV lost 3 delay 3, DSV lost 2 delay 2.
{
  const limits = [{ op: 'JKT', hs: 1.5, wind: 15 }, { op: 'TS', hs: 1.2, wind: 12 }, { op: 'HKP', hs: 2.5, wind: 18 }];
  const S = [[1.0, 10], [1.8, 10], [1.0, 16], [1.0, 10], [1.0, 10], [2.6, 10], [2.0, 10], [2.0, 19], [1.0, 5], [1.0, 10], [1.1, 13], [1.3, 10], [1.0, 10]].map(([hs, wind], day) => ({ day, hs, wind }));
  const wa = [{ id: 'H1', vessel: 'HLV', op: 'JKT', start: 0, end: 3 }, { id: 'H3', vessel: 'HLV', op: 'PAINT', start: 4, end: 6 }, { id: 'H4', vessel: 'HLV', op: 'TS', start: 9, end: 11 }, { id: 'D1', vessel: 'DSV', op: 'HKP', start: 5, end: 7 }];
  const r = weatherDowntime({ acts: wa, limits, series: S });
  const row = (id) => r.acts.find(a => a.id === id), f = (a) => [a.workable, a.start2, a.end2, a.lost, a.delay].join(',');
  ok(f(row('H1')) === '1,0,5,2,2', `H1 jacket: workable 1, 0 -> 5, lost 2, delay 2 (${f(row('H1'))})`);
  ok(f(row('H3')) === '2,6,8,0,2', `H3 paint (no limit) rides the carry: 6 -> 8 (${f(row('H3'))})`);
  ok(f(row('H4')) === '1,11,14,1,3', `H4 topside: from 11, d11 lost, end 14, delay 3 (${f(row('H4'))})`);
  ok(f(row('D1')) === '1,5,9,2,2', `D1 hookup on its own row: d5 and d7 lost, end 9 (${f(row('D1'))})`);
  ok(r.finish === 11 && r.finish2 === 14 && r.delta === 3 && r.lost === 5, `finish 11 -> 14, +3, 5 days lost (${r.finish}, ${r.finish2}, ${r.lost})`);
  ok(J(r.vessels) === '[{"id":"HLV","lost":3,"delay":3},{"id":"DSV","lost":2,"delay":2}]', `per vessel ${J(r.vessels)}`);
  ok(J(Object.keys(r.acts[0])) === '["id","vessel","op","start","end","workable","start2","end2","lost","delay"]', 'act key order');
  ok(J(r.acts.map(a => a.id)) === '["H1","H3","H4","D1"]', 'acts keep the input order');
  const calm = weatherDowntime({ acts: wa, limits, series: [] });
  ok(calm.delta === 0 && calm.lost === 0 && calm.acts.every(a => a.workable === a.end - a.start), 'no series: nothing lost');
  const m = weatherDowntime({ acts: [{ id: 'M', vessel: 'HLV', op: 'JKT', start: 2, end: 2 }], limits, series: S });
  ok(m.acts[0].end2 === 2 && m.acts[0].lost === 0, 'a milestone loses nothing');
  ok(weatherDowntime({ acts: [{ id: 'x', op: 'JKT', start: 1, end: 2 }, { id: 'y', op: 'JKT', start: 2, end: 3 }], limits, series: S }).acts[1].start2 === 2, 'acts without a vessel carry nothing');
  ok(throws(() => weatherDowntime({ acts: [{ id: 'x', start: 0.5, end: 2 }] }), /integer days/), 'fractional start refused');
  ok(throws(() => weatherDowntime({ acts: [{ id: 'x', start: 3, end: 2 }] }), /end >= start/), 'end before start refused');
  ok(throws(() => weatherDowntime({ series: [{ day: 1.5, hs: 1 }] }), /series day/), 'fractional series day refused');
  ok(throws(() => weatherDowntime({ limits: [{ op: 'JKT', hs: -1 }] }), /limit JKT hs/), 'negative limit refused');
  ok(throws(() => weatherDowntime({ acts: [{ id: 'x', op: 'JKT', start: 0, end: 1 }], limits, series: Array.from({ length: 4000 }, (_, day) => ({ day, hs: 9 })) }), /3,650 lost days/), 'never workable refused');
}

// --- glue: weatherInput reads phaseOf, withWeather adds lost days to durations, parseSeries, demoSeries
{
  const project = { resources: [{ id: 'HLV', rate: 100 }, { id: 'DSV' }], activities: [
    { id: 'H1', name: 'PF-01 JKT', dur: 3, req: { HLV: 1 } }, { id: 'H4', name: 'Remove TS (PF-03)', dur: 2, req: { HLV: 1 } }, { id: 'X', name: 'Office', dur: 1, req: {} }] };
  const plan = { S: { H1: 0, H4: 9, X: 0 }, F: { H1: 3, H4: 11, X: 1 } };
  const wi = weatherInput(project, plan);
  ok(J(wi.acts) === '[{"id":"H1","vessel":"HLV","op":"JKT","start":0,"end":3},{"id":"H4","vessel":"HLV","op":"REMOVE","start":9,"end":11}]' && wi.limits === LIMITS, `weatherInput: vessel acts with phaseOf ops ${J(wi.acts)}`);
  const sc = withWeather(project, { acts: [{ id: 'H1', lost: 2 }, { id: 'H4', lost: 0 }] });
  ok(sc.activities[0].dur === 5 && sc.activities[1] === project.activities[1], 'withWeather: H1 3 + 2 lost = 5, H4 untouched');
  const ps = parseSeries('date hs wind\n2027-01-05 1,5 12\n3 2.0\nbad line\n\n2027-01-03 0.9 8', '2027-01-03');
  ok(J(ps.series) === '[{"day":2,"hs":1.5,"wind":12},{"day":3,"hs":2,"wind":null},{"day":0,"hs":0.9,"wind":8}]' && J(ps.bad) === '[4]', `parseSeries ${J(ps)}`);
  const d = demoSeries(0, 30, { from: 10, to: 20 }), avg = (lo, hi) => d.slice(lo, hi).reduce((s, x) => s + x.hs, 0) / (hi - lo);
  ok(d.length === 30 && J(d) === J(demoSeries(0, 30, { from: 10, to: 20 })) && avg(10, 20) > avg(0, 10) + 0.5, `demoSeries: seeded, rough inside the window (${avg(0, 10).toFixed(2)} vs ${avg(10, 20).toFixed(2)})`);
  ok(J(rates(project)) === '{"HLV":100,"DSV":0}', 'rates from resource.rate');
}

// --- F156 utilisation, period 7 over days 0..10.
// HLV w1 w1 w1 i2 w2 w2 t3 t3 i3 w3 w3: first work d0, last d10 -> d3, d8 standby. P1 (d0-6) work 5, transit 1, standby 1; P2 (d7-10) transit 1,
//   standby 1, work 2. Total work 7 transit 2 standby 2 idle 0, on hire 11, work 63.6 %, cost 11 x 100 = 1100.
// DSV i i i i i w w i i i i: works d5-6 only -> d0-4 and d7-10 idle (off hire). P1 work 2 idle 5, P2 idle 4; on hire 2, 100 %, cost 2 x 50.
{
  const u = vesselUtilisation({ tracks, period: 7, rates: { HLV: 100, DSV: 50 } });
  const c = (x) => [x.work, x.transit, x.standby, x.idle, x.days].join(',');
  const H = u.vessels[0], D = u.vessels[1];
  ok(J(u.periods) === '[{"from":0,"to":6},{"from":7,"to":10}]', `periods ${J(u.periods)}`);
  ok(c(H.periods[0]) === '5,1,1,0,7' && c(H.periods[1]) === '2,1,1,0,4', `HLV per period ${c(H.periods[0])} | ${c(H.periods[1])}`);
  ok(H.periods[0].pct.work === 71.4 && H.periods[0].pct.transit === 14.3 && H.periods[1].pct.work === 50, `HLV % ${J(H.periods[0].pct)}`);
  ok(c(H.total) === '7,2,2,0,11' && H.total.onHire === 11 && H.total.workPct === 63.6 && H.total.cost === 1100, `HLV total ${J(H.total)}`);
  ok(c(D.periods[0]) === '2,0,0,5,7' && c(D.periods[1]) === '0,0,0,4,4' && D.total.onHire === 2 && D.total.workPct === 100 && D.total.cost === 100, `DSV ${c(D.periods[0])} | ${c(D.periods[1])}, ${J(D.total)}`);
  ok(J(vesselUtilisation({ tracks: { vessels: [] } })) === '{"periods":[],"vessels":[]}', 'no vessels');
  const never = vesselUtilisation({ tracks: { vessels: [{ id: 'X', days: [{ day: 4, state: 'idle' }, { day: 5, state: 'idle' }] }] }, period: 1 });
  ok(never.vessels[0].total.idle === 2 && never.vessels[0].total.workPct === 0 && J(never.periods) === '[{"from":4,"to":4},{"from":5,"to":5}]', 'a vessel that never works is off hire');
  ok(throws(() => vesselUtilisation({ tracks, period: 0 }), /period/) && throws(() => vesselUtilisation({ tracks, rates: { HLV: '9' } }), /rate of HLV/), 'period 0 and a text rate refused');
}

// --- F157 SIMOPS windows. The campaign: d4 PF-02 standby (HLV works, DSV stands by), d5 PF-02 work (both) -> two windows.
{
  const w = simopsWindows(tracks.simops);
  ok(J(w) === '[{"id":"S01","platform":"PF-02","from":4,"to":4,"days":1,"kind":"standby","vessels":["HLV"],"standby":["DSV"]},{"id":"S02","platform":"PF-02","from":5,"to":5,"days":1,"kind":"work","vessels":["HLV","DSV"],"standby":[]}]', `campaign windows ${J(w)}`);
  const s = (day, platform, kind, vessels, standby = []) => ({ day, platform, kind, vessels, standby });
  const x = simopsWindows([s(1, 'PF-01', 'work', ['A', 'B']), s(2, 'PF-01', 'work', ['A', 'B']), s(2, 'PF-02', 'standby', ['A'], ['C']), s(3, 'PF-01', 'work', ['A', 'B']), s(5, 'PF-01', 'work', ['A', 'B'])]);
  ok(J(x.map(v => [v.id, v.platform, v.from, v.to, v.days])) === '[["S01","PF-01",1,3,3],["S02","PF-02",2,2,1],["S03","PF-01",5,5,1]]', `joined on consecutive days, a gap opens a new window ${J(x.map(v => [v.id, v.platform, v.from, v.to]))}`);
  ok(throws(() => simopsWindows([s(1.5, 'PF-01', 'work', ['A'])]), /integer/), 'fractional day refused');
}

// --- F158 transit leg. PF-01 -> PF-02 = 1 deg of the equator = 60.040540 nmi; 10 kn = 6.004054 h; 15 % = 0.900608 h; total 6.904662 h;
// depart 18 h -> arrive 24.904662 h; 0.287694 d.
{
  const [a, b, c] = coords;
  const t = transitLeg({ a, b, speedKn: 10, allowPct: 15, departH: 18 });
  ok(J(t) === '{"nmi":60.04054,"hours":6.004054,"wxHours":0.900608,"totalH":6.904662,"arriveH":24.904662,"days":0.287694,"errors":[]}', `leg ${J(t)}`);
  ok(J(transitLeg({ a, b: a, speedKn: 10 }).errors) === '["same","zero"]', 'same platform: same + zero');
  const bad = transitLeg({ a, b, speedKn: 30, allowPct: 120 });
  ok(J(bad.errors) === '["speed","allow"]' && bad.hours === null && bad.days === null && bad.nmi === 60.04054, `speed 30 kn and 120 % listed, times null ${J(bad)}`);
  const al = transitLeg({ a, b, speedKn: 10, allowPct: 120 });
  ok(al.hours === 6.004054 && al.wxHours === null && al.arriveH === null, 'a wrong allowance keeps the sailing time');
  const tb = distanceTable([a, b, c]);
  ok(J(tb) === '[[0,60.04054,600.405401],[60.04054,0,540.364861],[600.405401,540.364861,0]]', `distance table ${J(tb)}`);
}

// --- F153 compare rows: two entries on hand-made plans; delta and vessel days against the pinned base (entry 1)
{
  const p = { resources: [{ id: 'HLV' }, { id: 'DSV' }], activities: [{ id: 'A', name: 'PF-01 JKT', dur: 3, req: { HLV: 1 } }, { id: 'B', name: 'PF-01 TS', dur: 2, req: { HLV: 1 } }, { id: 'C', name: 'PF-01 Hook Up', dur: 2, req: { DSV: 1 } }] };
  const e1 = { id: 'base', name: 'Base', project: p, plan: { S: { A: 0, B: 3, C: 5 }, F: { A: 3, B: 5, C: 7 }, makespan: 7 } };
  const e2 = { id: 'late', name: 'Late', project: p, plan: { S: { A: 0, B: 5, C: 5 }, F: { A: 3, B: 7, C: 7 }, makespan: 9 } };
  const meta = { platforms: [{ code: 'PF-01', donor: null }] };
  const rows = compareScenarios([e2, e1], { meta, base: 1 });
  const f = (r) => [r.name, r.finish, r.delta, r.breaks, r.vesselDays, r.vesselDelta, r.behind].join(',');
  ok(f(rows[0]) === 'Late,9,2,1,9,2,' && f(rows[1]) === 'Base,7,0,0,7,0,', `rows against the pinned base ${f(rows[0])} | ${f(rows[1])}`);
  ok(rows[0].violations[0].platform === 'PF-01' && rows[0].violations[0].before.phase === 'TS' && rows[0].violations[0].after.phase === 'HKP', 'the break: hook-up before the topside ends');
}

// --- F155 fixed-share model. Window [5, 15), HLV 30 %, CSV 50 %. Start order A (0), C (5), B (12).
// A HLV 0-10: 5 days inside, cum 0 -> 5, lost round(1.5) - 0 = 2, end2 12, delay 2 (carry 2). C CSV 5-9: 4 inside, lost round(2) = 2, end2 11.
// B HLV 12-20: 3 inside, cum 5 -> 8, lost round(2.4) - round(1.5) = 0, start2 14, end2 22, delay 2. HLV 8 inside, 2 lost (= round(8 x 0.3)).
{
  const r = shareDowntime({ acts: [{ id: 'A', vessel: 'HLV', start: 0, end: 10 }, { id: 'B', vessel: 'HLV', start: 12, end: 20 }, { id: 'C', vessel: 'CSV', start: 5, end: 9 }], from: 5, to: 15, shares: { HLV: 30, CSV: 50 } });
  const f = (id) => { const a = r.acts.find(x => x.id === id); return [a.inWin, a.lost, a.start2, a.end2, a.delay].join(','); };
  ok(f('A') === '5,2,0,12,2' && f('C') === '4,2,5,11,2' && f('B') === '3,0,14,22,2', `share acts A ${f('A')} C ${f('C')} B ${f('B')}`);
  ok(J(r.vessels) === '[{"id":"HLV","inWin":8,"lost":2,"delay":2},{"id":"CSV","inWin":4,"lost":2,"delay":2}]' && r.finish === 20 && r.finish2 === 22 && r.delta === 2 && r.lost === 4, `share vessels ${J(r.vessels)}`);
  ok(shareDowntime({ acts: [{ id: 'A', vessel: 'HLV', start: 0, end: 4 }], from: 10, to: 20, shares: { HLV: 50 } }).lost === 0, 'an act outside the window loses nothing');
}

// --- F157 status. The campaign windows sit at PF-02 (no jacket lift there) and hold the lift vessel HLV (H1 is the first JKT): permit.
// A PF-01 window ending day -1 is before the PF-01 jacket lift (day 0): approved. A DSV + CSV pair at PF-03: notify, due 14 days before.
{
  const w = simopsWindows(tracks.simops), b = simopsBoard(w, acts, coords);
  ok(J(b.map(x => [x.id, x.status, x.key])) === '[["S01","permit","PF-02@4"],["S02","permit","PF-02@5"]]', `campaign status ${J(b.map(x => [x.id, x.status]))}`);
  const ws = [{ id: 'S01', platform: 'PF-01', from: -3, to: -1, days: 3, kind: 'work', vessels: ['DSV', 'CSV'], standby: [] }, { id: 'S02', platform: 'PF-03', from: 20, to: 21, days: 2, kind: 'work', vessels: ['DSV', 'CSV'], standby: [] }];
  const c = simopsBoard(ws, acts, coords, { 'PF-03@20': { status: 'requested', checks: [true, false, false, false] } });
  ok(c[0].status === 'approved' && c[1].auto === 'notify' && c[1].status === 'requested' && c[1].due === 6 && c[1].checks[0] === true && c[0].checks.length === 4, `approved / notify + planner mark ${J(c.map(x => [x.status, x.auto, x.due]))}`);
}

// --- the source: no field coordinates -> the synthetic sample; with them -> the open project on its CPM
{
  const s = vesselSource({ activities: [] }, null), p = { fieldCoords: [{ code: 'PF-09', lat: 1, lon: 2 }], activities: [] }, r = vesselSource(p, { ES: { a: 1 }, EF: { a: 2 }, makespan: 2 });
  ok(s.sample && s.project === SAMPLE.project && s.coords.length === 4, 'no coordinates: the sample');
  ok(!r.sample && r.project === p && r.plan.S.a === 1 && r.plan.makespan === 2, 'a linked workbook: its project and CPM');
  const tr = vesselTracks({ acts: SAMPLE.project.activities.map(a => ({ id: a.id, label: a.name, vessel: Object.keys(a.req)[0], start: SAMPLE.plan.S[a.id], end: SAMPLE.plan.F[a.id] })), vessels: ['HLV', 'CSV', 'DSV'], coords: SAMPLE.coords });
  ok(tr.simops.length > 0 && tr.unlocated === 0, `the sample has SIMOPS days (${tr.simops.length}) and every bar on a platform`);
}

// --- F158 Apply: HLV bars A 0-3 and B 5-8; departure day 4 -> after A (the last one ending by day 4), lag 1; 0.15 d books 1 d, 1.2 d books 2 d
{
  const p = { activities: [{ id: 'A', name: 'PF-01 JKT', dur: 3, req: { HLV: 1 }, cal: 'wd5', wbs: 'W' }, { id: 'B', name: 'PF-02 JKT', dur: 3, req: { HLV: 1 } }, { id: 'TR1', name: 'x', dur: 1, req: {} }] };
  const plan = { S: { A: 0, B: 5, TR1: 0 }, F: { A: 3, B: 8, TR1: 1 } };
  const r = transitBar(p, plan, { vessel: 'HLV', from: 'PF-01', to: 'PF-02', departDay: 4, days: 0.15 }), a = r.project.activities.at(-1);
  ok(r.id === 'TR2' && J(a) === '{"id":"TR2","name":"Transit PF-01 to PF-02","dur":1,"preds":[{"id":"A","type":"FS","lag":1}],"req":{"HLV":1},"cal":"wd5","wbs":"W"}' && p.activities.length === 3, `transit bar ${J(a)}`);
  ok(transitBar(p, plan, { vessel: 'HLV', from: 'a', to: 'b', departDay: 9, days: 1.2 }).project.activities.at(-1).preds[0].id === 'B' && transitBar(p, plan, { vessel: 'HLV', from: 'a', to: 'b', departDay: 9, days: 1.2 }).project.activities.at(-1).dur === 2, 'after B, 1.2 d books 2 d');
  ok(transitBar(p, plan, { vessel: 'HLV', from: 'a', to: 'b', departDay: 2, days: 1 }).error === 'nopred', 'no bar before the departure: refused');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
