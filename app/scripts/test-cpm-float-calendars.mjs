// Total float and the critical flag on NON-continuous calendars (confirmed defect, 1 Oct 2026).
//
// The day-grid CPM (engine.js solveCPM) used to measure float as LS - ES in elapsed grid days, with ES left
// unsnapped (a successor of an activity that ends on Friday gets ES = Saturday while it really starts Monday).
// On a Mon-Fri calendar a chain of three 5-wd activities came out TF 0 / 2 / 2 and only the first was critical.
// Primavera P6 and Spider Project measure float in WORKING time of the activity's own calendar: the same chain
// is TF 0 / 0 / 0 and all three are critical. Everything below is a synthetic network with hand-derived
// expectations (no client data).
//
//   node scripts/test-cpm-float-calendars.mjs           run the checks
//   node scripts/test-cpm-float-calendars.mjs --print   print the golden hashes (run on the engine BEFORE a change)
import { createHash } from 'node:crypto';
import * as E from '../src/engine/engine.js';
import { freeFloats, floatOf, floatSpan } from '../src/analysis/gantt/layers.js';
import { buildKernel } from '../src/analysis/risk/cpmKernel.js';

let pass = 0, fail = 0;
const PRINT = process.argv.includes('--print');
const ok = (cond, msg) => { if (PRINT) return; if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };
const wk7 = [1, 1, 1, 1, 1, 1, 1], wk5 = [1, 1, 1, 1, 1, 0, 0];
const H = 160; // day 0 is a Monday in every calendar below
const cals = (extra = {}) => ({
  wk5: E.makeCalendar('wk5', 'Mon-Fri', wk5, 0, H), all7: E.makeCalendar('all7', '7 days', wk7, 0, H), ...extra,
});
function proj(acts, { defaultCal = 'wk5', calendars = cals(), project = {} } = {}) {
  return {
    key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal, calendars, resources: [],
    activities: acts.map(a => ({ preds: [], req: {}, crash: null, cal: defaultCal, name: a.id, ...a })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...project,
  };
}
const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
const tfs = (r, ids) => ids.map(id => r.TF[id]).join(',');
const crit = (r) => [...r.critical].sort().join(',');
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 16);

if (!PRINT) console.log('— 1. the reported chain: Mon-Fri, A→B→C, 5 wd each, FS —');
{
  const p = proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 5, preds: [L('B')] }]);
  const r = E.solveCPM(p);
  ok(r.makespanWd === 15, 'makespan is 15 working days (got ' + r.makespanWd + ')');
  ok(tfs(r, ['A', 'B', 'C']) === '0,0,0', 'total float is 0 / 0 / 0 working days (got ' + tfs(r, ['A', 'B', 'C']) + ')');
  ok(crit(r) === 'A,B,C', 'A, B and C are all critical (got ' + crit(r) + ')');
  const ff = freeFloats(p, r);
  ok(ff.A === 0 && ff.B === 0 && ff.C === 0, 'free float is 0 / 0 / 0 wd (got ' + [ff.A, ff.B, ff.C] + ')');
  const k = buildKernel(p); k.solve(Int32Array.from(p.activities, a => a.dur), new Int32Array(p.activities.length).fill(-1));
  ok(Array.from(k.crit).join() === '1,1,1', 'the Monte Carlo kernel flags the same three critical (got ' + Array.from(k.crit) + ')');
}

if (!PRINT) console.log('\n— 2. mixed calendars: 7-day A → Mon-Fri B → 7-day C —');
{
  // A runs days 0-4 (Mon-Fri) and may also use Sat and Sun, B cannot start before Monday: A has 2 days of float in ITS
  // calendar, B and C have none. The elapsed-day engine reported B as float 2 (not critical).
  const p = proj([
    { id: 'A', dur: 5, cal: 'all7' },
    { id: 'B', dur: 5, cal: 'wk5', preds: [L('A')] },
    { id: 'C', dur: 3, cal: 'all7', preds: [L('B')] },
  ], { defaultCal: 'all7' });
  const r = E.solveCPM(p);
  ok(r.makespan === 15 && r.S.B === 7 && r.F.B === 12, 'dates: B starts Mon day 7, finishes 12; project ends day 15 (got ' + r.S.B + '/' + r.F.B + '/' + r.makespan + ')');
  ok(tfs(r, ['A', 'B', 'C']) === '2,0,0', 'TF is 2 (A, 7-day calendar) / 0 (B) / 0 (C) (got ' + tfs(r, ['A', 'B', 'C']) + ')');
  ok(crit(r) === 'B,C', 'B and C are critical, A is not (got ' + crit(r) + ')');
}

if (!PRINT) console.log('\n— 3. parallel branch with real float of 3 wd across a weekend —');
{
  // A(5) → B(5) → E(1);  A → C(2) → E.  C can slip Wed-Fri of week 2 = 3 wd even though the grid shows 5 elapsed days.
  const p = proj([
    { id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 2, preds: [L('A')] },
    { id: 'E', dur: 1, preds: [L('B'), L('C')] },
  ]);
  const r = E.solveCPM(p), ff = freeFloats(p, r);
  ok(tfs(r, ['A', 'B', 'C', 'E']) === '0,0,3,0', 'TF 0 / 0 / 3 / 0 wd (got ' + tfs(r, ['A', 'B', 'C', 'E']) + ')');
  ok(crit(r) === 'A,B,E', 'critical set A,B,E (got ' + crit(r) + ')');
  ok(ff.C === 3 && ff.B === 0 && ff.A === 0, 'free float of C is 3 wd, B and A 0 (got ' + [ff.A, ff.B, ff.C] + ')');
  // Gantt float layers: finish float counts working days; the float tail is drawn in calendar time
  const wk5c = p.calendars.wk5;
  ok(floatOf('tff', 'C', r, ff, wk5c) === 3 && floatOf('tff', 'B', r, ff, wk5c) === 0 && floatOf('tf', 'C', r, ff, wk5c) === 3, 'finish float of C is 3 wd, of B 0 (got ' + floatOf('tff', 'C', r, ff, wk5c) + ', ' + floatOf('tff', 'B', r, ff, wk5c) + ')');
  ok(floatSpan(wk5c, 7, 12, 3) === 5 && floatSpan(wk5c, 7, 9, 3) === 3 && floatSpan(wk5c, 14, 19, -2) === -4 && floatSpan(wk5c, 7, 12, 0) === 0, 'a 3 wd float after a Friday finish is drawn 5 calendar days; inside a week 3; negative float steps back over the weekend');
  ok(floatSpan(p.calendars.all7, 7, 12, 3) === 3 && floatSpan(p.calendars.all7, 14, 19, -2) === -2 && floatSpan(null, 7, 12, 4) === 4, 'on a 7-day calendar (or none) the tail is the float itself');
}

if (!PRINT) console.log('\n— 4. SS / FF / SF links on Mon-Fri —');
{
  // SS: P(5) → Q(4) FS; R(3) SS+2 on Q. R starts Wed day 9 and ends the project: P, Q, R are all driving.
  const ss = proj([{ id: 'P', dur: 5 }, { id: 'Q', dur: 4, preds: [L('P')] }, { id: 'R', dur: 3, preds: [L('Q', 'SS', 2)] }]);
  const rs = E.solveCPM(ss), fs = freeFloats(ss, rs);
  ok(rs.ES.R === 9 && rs.EF.R === 12 && rs.makespan === 12, 'SS+2: R starts day 9, ends 12 (got ' + rs.ES.R + '/' + rs.EF.R + ')');
  ok(tfs(rs, ['P', 'Q', 'R']) === '0,0,0' && crit(rs) === 'P,Q,R', 'SS chain: TF 0,0,0 all critical (got ' + tfs(rs, ['P', 'Q', 'R']) + ' / ' + crit(rs) + ')');
  ok(fs.Q === 0 && fs.P === 0, 'SS free float of Q is 0 (got ' + fs.Q + ')');

  // FF: A(10) → B(3) FF+0, and a free-standing Z(14) that sets the end (EF 18). A and B each carry 4 wd of float.
  const ff = proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 3, preds: [L('A', 'FF')] }, { id: 'Z', dur: 14 }]);
  const rf = E.solveCPM(ff), f2 = freeFloats(ff, rf);
  ok(rf.EF.A === 12 && rf.EF.B === 12 && rf.makespan === 18, 'FF: A and B both finish day 12, Z ends the project at 18');
  ok(tfs(rf, ['A', 'B', 'Z']) === '4,4,0' && crit(rf) === 'Z', 'FF: TF 4 / 4 / 0 wd, only Z critical (got ' + tfs(rf, ['A', 'B', 'Z']) + ' / ' + crit(rf) + ')');
  ok(f2.A === 0 && f2.B === 4, 'FF free float: A 0 (B finishes with it), B 4 wd to the project end (got ' + f2.A + '/' + f2.B + ')');

  // SF: P(5) → A(3) FS; B(2) SF+0 on A (B must finish no earlier than A starts). B's only job is to end by day 10.
  const sf = proj([{ id: 'P', dur: 5 }, { id: 'A', dur: 3, preds: [L('P')] }, { id: 'B', dur: 2, preds: [L('A', 'SF')] }]);
  const rsf = E.solveCPM(sf);
  ok(rsf.ES.B === 3 && rsf.EF.B === 5 && rsf.makespan === 10, 'SF: B ES 3, EF 5; project ends day 10 (got ' + rsf.ES.B + '/' + rsf.EF.B + '/' + rsf.makespan + ')');
  ok(tfs(rsf, ['P', 'A', 'B']) === '0,0,3' && crit(rsf) === 'A,P', 'SF: TF 0 / 0 / 3 wd, P and A critical (got ' + tfs(rsf, ['P', 'A', 'B']) + ' / ' + crit(rsf) + ')');
}

if (!PRINT) console.log('\n— 5. lags across a weekend and a holiday —');
{
  // P(5) ends Friday; FS lag 3 wd = Mon, Tue, Wed; Q(2) starts Thu day 10. Z(11) runs alongside and ends the project at 15.
  const lag = proj([{ id: 'P', dur: 5 }, { id: 'Q', dur: 2, preds: [L('P', 'FS', 3)] }, { id: 'Z', dur: 11 }]);
  const r = E.solveCPM(lag);
  ok(r.ES.Q === 10 && r.EF.Q === 12, 'FS lag 3 wd over the weekend: Q starts Thu day 10 (got ' + r.ES.Q + ')');
  ok(tfs(r, ['P', 'Q', 'Z']) === '1,1,0' && crit(r) === 'Z', 'lag chain: TF 1 / 1 / 0 wd (got ' + tfs(r, ['P', 'Q', 'Z']) + ')');
  // a holiday on Wed of week 1 in the Mon-Fri calendar: two 5-wd links in a row stay driving, no phantom float
  const hol = E.makeCalendar('wk5', 'Mon-Fri + holiday', wk5, 0, H, { nonWorkDays: [2, 9] });
  const ph = proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 5, preds: [L('B')] }], { calendars: { wk5: hol, all7: E.makeCalendar('all7', '7 days', wk7, 0, H) } });
  const rh = E.solveCPM(ph);
  ok(tfs(rh, ['A', 'B', 'C']) === '0,0,0' && crit(rh) === 'A,B,C', 'chain across two holidays: TF 0,0,0 all critical (got ' + tfs(rh, ['A', 'B', 'C']) + ')');
}

if (!PRINT) console.log('\n— 6. Riverside Depot (the tutorial project) —');
const riv = E.buildConstruction(), rc = E.solveCPM(riv);
{
  const ids = [...rc.critical].sort((a, b) => +a.slice(1) - +b.slice(1));
  ok(rc.critical.size === 15, 'mathematically correct network has 15 critical activities (got ' + rc.critical.size + ': ' + ids.join(',') + ')');
  ok(['A3', 'A12'].every(id => rc.critical.has(id)) && rc.TF.A3 === 0 && rc.TF.A12 === 0, 'A3 and A12 are critical with TF 0 (got ' + rc.TF.A3 + ', ' + rc.TF.A12 + ')');
  const wd5 = riv.calendars.wd5;
  ok(riv.activities.every(a => a.dur === 0 || rc.TF[a.id] === E.wdBefore(wd5, rc.LS[a.id]) - E.wdBefore(wd5, rc.ES[a.id])), 'every TF equals the working days between ES and LS on wd5');
  ok(rc.makespanWd === 93, 'Riverside still finishes in 93 wd');
}

if (!PRINT) console.log('\n— 7. the Monte Carlo kernel flags the same critical set as solveCPM —');
{
  const same = (p) => {
    const r = E.solveCPM(p), k = buildKernel(p);
    if (!k.ok) return false;
    k.solve(Int32Array.from(p.activities, a => a.dur), new Int32Array(p.activities.length).fill(-1));
    return p.activities.every((a, i) => (k.crit[i] === 1) === r.critical.has(a.id));
  };
  ok(same(riv), 'Riverside');
  ok(same(proj([{ id: 'A', dur: 5, cal: 'all7' }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 3, cal: 'all7', preds: [L('B')] }], { defaultCal: 'all7' })), 'mixed 7-day / Mon-Fri chain');
  ok(same(proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 2, preds: [L('A')] }, { id: 'E', dur: 1, preds: [L('B'), L('C')] }])), 'parallel branch');
}

// ---------------------------------------------------------------------------------------------------------------
// 8. Unchanged: continuous-calendar results (classic RCPSP and 7-day networks) and every DATE of a Mon-Fri network.
//    Golden hashes were taken from the engine before this fix (node scripts/test-cpm-float-calendars.mjs --print).
// ---------------------------------------------------------------------------------------------------------------
function rng(seed) { return E.mulberry32(seed); }
function randomNet(seed, calKey) {
  const r = rng(seed), n = 42, acts = [];
  const types = ['FS', 'FS', 'FS', 'SS', 'FF', 'SF'];
  for (let i = 0; i < n; i++) {
    const preds = [];
    if (i > 0) for (let k = 0, m = 1 + Math.floor(r() * 3); k < m; k++) {
      const j = Math.floor(r() * i);
      if (!preds.some(p => p.id === 'N' + j)) preds.push({ id: 'N' + j, type: types[Math.floor(r() * types.length)], lag: Math.floor(r() * 4) });
    }
    const a = { id: 'N' + i, dur: i === 0 || i === n - 1 ? 0 : Math.floor(r() * 9), preds };
    const x = r();
    if (x < 0.06) a.cstr = { type: 'SNET', day: 10 + Math.floor(r() * 20) };
    else if (x < 0.1) a.cstr = { type: 'FNLT', day: 60 + Math.floor(r() * 30) };
    acts.push(a);
  }
  return proj(acts, { defaultCal: calKey });
}
function progressNet(seed) {
  const p = randomNet(seed, 'all7');
  p.dataDate = 12;
  p.activities.forEach((a, i) => {
    if (i > 0 && i < 6 && a.dur > 0) { a.status = 'Complete'; a.actStart = 0; a.actFinish = Math.min(11, a.dur); a.cstr = undefined; }
    else if (i >= 6 && i < 9 && a.dur > 1) { a.status = 'Active'; a.actStart = 8; a.remain = Math.max(1, a.dur - 2); }
  });
  return p;
}
const snap = (p, fields) => { const r = E.solveCPM(p), o = {}; for (const f of fields) o[f] = Object.fromEntries(p.activities.map(a => [a.id, r[f][a.id] ?? null])); o.makespan = r.makespan; if (fields.includes('TF')) o.crit = [...r.critical].sort(); return o; };
const ALL = ['ES', 'EF', 'S', 'F', 'LS', 'LF', 'TF', 'RS', 'REM'], DATES = ['ES', 'EF', 'S', 'F', 'LS', 'LF', 'RS', 'REM'];
const goldenInputs = () => {
  const out = {};
  out.j30 = sha([snap(E.buildJ30(), ALL), ['LST', 'LFT', 'SLK', 'ES', 'MTS'].map(r => E.makeOrder(E.buildJ30(), r))]);
  out.j120 = sha([snap(E.buildJ120(), ALL), ['LST', 'LFT', 'SLK'].map(r => E.makeOrder(E.buildJ120(), r))]);
  out.dragFig1 = sha(snap(E.buildDragFig1(), ALL));
  out.dragReverse = sha(snap(E.buildDragReverse(), ALL));
  out.dragCalendar = sha(snap(E.buildDragCalendar(), DATES)); // the calendar drag demo is not continuous: dates only
  out.random7 = sha([1, 2, 3, 4, 5, 6].map(s => { const p = randomNet(s, 'all7'); return [snap(p, ALL), ['LST', 'LFT', 'SLK', 'ES'].map(r => E.makeOrder(p, r))]; }));
  out.progress7 = sha([1, 2, 3, 4].map(s => snap(progressNet(s), ALL)));
  out.randomWk5Dates = sha([1, 2, 3, 4, 5, 6].map(s => { const p = randomNet(s, 'wk5'); return [snap(p, DATES), ['LST', 'LFT', 'ES'].map(r => E.makeOrder(p, r))]; }));
  out.riverside = sha([snap(E.buildConstruction(), DATES), ['LST', 'LFT', 'ES'].map(r => E.makeOrder(E.buildConstruction(), r))]);
  return out;
};
const GOLDEN = {
  j30: 'ead580895618a379', j120: 'cd001d77a0019a2a', dragFig1: 'a62670839e757525', dragReverse: '753dd82957917017', dragCalendar: 'fce7c73e37537660',
  random7: 'a43328d7c10de7b4', progress7: 'baa276949511f050', randomWk5Dates: '3323db487d04163f', riverside: '28a1e52319b5eecd',
};
if (PRINT) { console.log(JSON.stringify(goldenInputs(), null, 2)); process.exit(0); }
{
  console.log('\n— 8. continuous calendars and every date are byte-identical to before —');
  const g = goldenInputs();
  ok(g.j30 === GOLDEN.j30, 'j30 (PSPLIB): every CPM field and every priority rule identical');
  ok(g.j120 === GOLDEN.j120, 'j120 (PSPLIB): every CPM field and every priority rule identical');
  ok(g.dragFig1 === GOLDEN.dragFig1 && g.dragReverse === GOLDEN.dragReverse, 'drag figures 1 and reverse: identical');
  ok(g.dragCalendar === GOLDEN.dragCalendar, 'calendar drag demo: dates identical');
  ok(g.random7 === GOLDEN.random7, 'six random 42-activity 7-day networks with FS/SS/FF/SF, lags and constraints: CPM fields and rule orders identical');
  ok(g.progress7 === GOLDEN.progress7, 'four random 7-day networks with actuals, remaining work and a data date: identical');
  ok(g.randomWk5Dates === GOLDEN.randomWk5Dates, 'the same networks on Mon-Fri: every date (ES EF S F LS LF) and the LST / LFT / ES orders identical, only float differs');
  ok(g.riverside === GOLDEN.riverside, 'Riverside: every date and the LST / LFT / ES orders identical');
  // on a continuous calendar float in working days IS float in grid days
  const j = E.buildJ30(), rj = E.solveCPM(j);
  ok(j.activities.every(a => rj.TF[a.id] === rj.LS[a.id] - rj.ES[a.id]), 'j30: TF = LS - ES on every activity');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
