// P1 Spider interruptible activities on the day grid: AIRL pauses a Split activity when a resource is short and resumes it
// (continuous minimum, restrict limit), total work conserved. Opt-in: activity flag a.intr.split AND the interruption option
// (ext.F69.options, else the Spider source schedmate.interruptions) 'allow' | 'restrict'.
// Expected values are hand-computed (see each block). Flag-off / option-off runs must be byte-identical to a project without the fields.
import * as E from '../src/engine/engine.js';
import * as A from '../src/engine/arcl.js';
import * as IN from '../src/workspace/logic/interruptions.js';
import * as LD from '../src/workspace/logic/loading.js';
import * as RG from '../src/workspace/logic/reportGrid.js';
import { explainWhy } from '../src/workspace/logic/whyTrace.js';
import { usageOf } from '../src/workspace/logic/plan.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import * as NW from '../src/analysis/parity/network.js';
import { build as buildSp, act as actSp } from './spider-synth.mjs';

let fail = 0;
const chk = (cond, msg) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
const act = (id, dur, preds = [], req = {}, extra = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req, ...extra });
const H = 40;
// X (2 d, no resource) -> P (2 d, R:2) holds the whole resource on days 2-3. W (R:2, 5 d, no preds) is ranked after P.
// W free days: 0,1 | 4,5,6,... -> split 2 + 3 = [0,2) [4,7); whole = [4,9)
const mk = (wIntr, o = {}) => ({ key: 's', name: 's', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', [1, 1, 1, 1, 1, 1, 1], 0, H) },
  resources: [{ id: 'R', cap: 2 }], activities: [act('X', 2), act('P', 2, ['X'], { R: 2 }), act('W', 5, [], { R: 2 }, wIntr ? { intr: wIntr } : {})], ...o });
const ORDER = ['X', 'P', 'W'];
const ALLOW = { mode: 'allow' };
// the option rides on the project (ext.F69.options), the way the app carries it
const run = (p, o) => E.airl(o && o.interruptions ? { ...p, ext: { F69: { options: o.interruptions } } } : p, ORDER);
const j = (x) => JSON.stringify(x);

console.log('— split around a resource peak —');
{
  const r = run(mk({ split: true }), { interruptions: ALLOW });
  chk(r.ok && r.S.W === 0 && r.F.W === 7, 'W runs 0..2, pauses for P, resumes 4..7 (S 0, F 7): S ' + r.S.W + ' F ' + r.F.W);
  chk(j(r.pieces && r.pieces.W) === '[[0,2],[4,7]]', 'pieces W = [[0,2],[4,7]]: ' + j(r.pieces && r.pieces.W));
  const w = [0, 1, 4, 5, 6].every(t => r.usage.R[t] === 2) && [2, 3].every(t => r.usage.R[t] === 2) && r.usage.R[7] === 0 && r.usage.R[8] === 0;
  chk(w && r.overloads.length === 0, 'usage R = 2 on days 0-6 only, no overload');
  chk(Array.from(r.usage.R).reduce((s, v) => s + v, 0) === 2 * (5 + 2), 'work conserved: R units total = 2 x (5 d of W + 2 d of P) = 14');
  chk(r.makespan === 7 && r.events.find(e => e.id === 'W').start === 0, 'makespan 7, event start 0');
  const whole = run(mk({ split: true }));
  chk(whole.S.W === 4 && whole.F.W === 9 && !('pieces' in whole), 'option absent: W is placed whole 4..9, no pieces key');
}

console.log('— continuous minimum —');
{
  const f = (minChunk, minChunkUnit) => run(mk({ split: true, minChunk, ...(minChunkUnit ? { minChunkUnit } : {}) }), { interruptions: ALLOW });
  const a2 = f(2, 'Day'), a3 = f(3, 'Day');
  chk(a2.S.W === 0 && j(a2.pieces.W) === '[[0,2],[4,7]]', 'minimum 2 d: the 2-day window 0..2 is long enough');
  chk(a3.S.W === 4 && a3.F.W === 9 && !a3.pieces, 'minimum 3 d: the 2-day window is skipped, W runs whole 4..9: ' + a3.S.W + '..' + a3.F.W);
  const h = f(16, 'Hour'), h24 = f(24, 'Hour');
  chk(h.S.W === 0, 'minimum 16 h = 2 days at the 8 h default day: splits');
  chk(h24.S.W === 4, 'minimum 24 h = 3 days: skips the window');
}

console.log('— restrict interruptions —');
{
  const f = (restrictH) => run(mk({ split: true }), { interruptions: { mode: 'restrict', restrictH } });
  chk(f(16).S.W === 0 && j(f(16).pieces.W) === '[[0,2],[4,7]]', 'pause of 2 days, limit 16 h = 2 days: allowed (not longer than the limit)');
  const r8 = f(8);
  chk(r8.S.W === 4 && r8.F.W === 9 && !r8.pieces, 'limit 8 h = 1 day: the 2-day pause is too long, W restarts after it, whole 4..9');
}

console.log('— what stays whole —');
{
  const base = run(mk(null));
  for (const [name, intr, extra] of [
    ['split false', { split: false }, {}], ['continuous wins over split', { split: true, continuous: true }, {}], ['activity with stages', { split: true, stages: [{ pct: 100, lag: 0 }] }, {}],
  ]) { const r = run(mk(intr), { interruptions: ALLOW }); chk(r.S.W === 4 && r.F.W === 9 && !r.pieces, name + ': whole 4..9'); }
  chk(j(run(mk({ split: true }), { interruptions: { mode: 'off' } })) === j(base), 'mode off: result identical to a project without intr');
  chk(j(run(mk(null), { interruptions: ALLOW })) === j(base), 'option on, no Split flag: identical to a project without intr');
  const mand = mk({ split: true }); mand.activities[2].cstr = { type: 'MSO', day: 0 };
  chk(run(mand, { interruptions: ALLOW }).pieces === undefined, 'a mandatory start pins the activity: never split');
  const noReq = mk({ split: true }); noReq.activities[2].req = {};
  chk(run(noReq, { interruptions: ALLOW }).pieces === undefined, 'no resource demand: nothing to pause for');
}

console.log('— calendar breaks are not interruptions —');
{
  const cal5 = E.makeCalendar('c', 'c', [1, 1, 1, 1, 1, 0, 0], 0, H); // days 5,6 are the weekend
  const p = mk({ split: true }); p.calendars = { c: cal5 }; p.activities = [act('W', 7, [], { R: 2 }, { intr: { split: true } })];
  const r = E.airl(p, ['W'], { interruptions: ALLOW });
  chk(r.S.W === 0 && r.F.W === 9 && !r.pieces, 'W 7 wd over a weekend is one piece 0..9 (Mon-Fri + Mon-Tue)');
}

console.log('— the option is read from the project —');
{
  const p = mk({ split: true });
  const ext = { ...p, ext: { F69: { options: ALLOW } } }, sp = { ...p, spiderSource: { schedmate: { interruptions: ALLOW } } };
  chk(E.airl(ext, ORDER).S.W === 0, 'ext.F69.options allow: splits with plain airl(project, order)');
  chk(E.airl(sp, ORDER).S.W === 0, 'a Spider source schedmate.interruptions allow: splits the same');
  const both = { ...sp, ext: { F69: { options: { mode: 'off' } } } };
  chk(E.airl(both, ORDER).S.W === 4, 'ext.F69.options wins over the source (as interruptions.js optionsOf)');
  const hpd = { ...sp, spiderSource: { schedmate: { interruptions: ALLOW }, calendars: [{ Code: 'c', MeanWorkDay: '10' }] } };
  hpd.activities = mk({ split: true, minChunk: 25, minChunkUnit: 'Hour' }).activities;
  chk(E.airl(hpd, ORDER).S.W === 4, 'minimum 25 h on a 10 h calendar = 3 days (ceil): window of 2 skipped');
  hpd.activities = mk({ split: true, minChunk: 20, minChunkUnit: 'Hour' }).activities;
  chk(E.airl(hpd, ORDER).S.W === 0, 'minimum 20 h on a 10 h calendar = 2 days: the window of 2 is used');
}

console.log('— the optimizer replays through plain airl and arclPlace delegates —');
{
  const p = { ...mk({ split: true }), ext: { F69: { options: ALLOW } } };
  chk(E.isFastProject(p) === false, 'a project that can split leaves the fast kernel (it places every activity whole)');
  const opt = E.createOptimizer(p, { iters: 60, seed: 3 });
  for (let k = 0; k < 70 && opt.iter < opt.total; k++) opt.step();
  const res = opt.best.res, ord = opt.best.order;
  const again = ord ? E.airl(p, ord) : null;
  chk(!!again && again.ok && j(again.S) === j(res.S) && again.makespan === res.makespan, 'best order replays identically through airl()');
  const a = E.airl(p, ORDER), b = A.arclPlace(p, ORDER);
  chk(j(a.S) === j(b.S) && j(a.pieces) === j(b.pieces), 'arclPlace (no domain data) = airl including pieces');
  chk(E.isFastProject(mk({ split: true })) === true, 'option off: still fast');
}

console.log('— Gantt gaps from pieces —');
{
  const r = run(mk({ split: true }), { interruptions: ALLOW });
  chk(j(IN.pieceGapsDays(r, 'W')) === '[{"x0":2,"x1":4}]', 'gap W = [2,4): ' + j(IN.pieceGapsDays(r, 'W')));
  chk(IN.pieceGapsDays(r, 'P').length === 0 && IN.pieceGapsDays(null, 'W').length === 0, 'no gaps for whole activities / no result');
}

console.log('— project-wide minimum (Spider WORKMIN) —');
{
  const f = (o, wMin) => run(mk({ split: true, ...(wMin ? { minChunk: wMin, minChunkUnit: 'Day' } : {}) }), { interruptions: { mode: 'allow', ...o } });
  chk(f({ minChunk: 3, minChunkUnit: 'Day' }).S.W === 4, 'WORKMIN 3 d on the project, none on W: the 2-day window is skipped, W whole 4..9');
  chk(f({ minChunk: 2, minChunkUnit: 'Day' }).S.W === 0, 'WORKMIN 2 d: the window of 2 is long enough, W splits');
  chk(f({ minChunk: 24, minChunkUnit: 'Hour' }).S.W === 4, 'WORKMIN 24 h = 3 days at the 8 h day: skipped');
  chk(f({ minChunk: 1, minChunkUnit: 'Day' }, 3).S.W === 4 && f({ minChunk: 3, minChunkUnit: 'Day' }, 1).S.W === 4, 'ASSUMED: the project value and the activity value both apply (the larger wins)');
}

console.log('— a Spider script carries SPLITDIS / WORKMIN (PROJSETSCHED) —');
{
  // W is ranked after X and P (latest start 3 against 0 and 2): X 2 d -> P 2 d (R:2) -> Z 8 d, W 5 d (R:2) -> V 4 d. Chain X-P-Z = 12 days;
  // W split ends at 7, V at 11 (makespan 12); W whole ends at 9, V at 13 (makespan 13)
  const scriptProject = () => { const p = mk({ split: true }); p.startDate = '2024-01-01'; p.activities.push(act('Z', 8, ['P']), act('V', 4, ['W'])); return p; };
  const sess = () => createSession({ E, fs: memFs({}), now: () => Date.UTC(2024, 0, 3, 9, 0), user: 'ana', project: scriptProject() });
  const fin = (cmd) => { const r = sess().run(cmd + String.fromCharCode(10) + 'PROJCALCSCHEDRES ();'); return r.reports[0] && r.reports[0].makespan; };
  chk(fin('PROJSETSCHED (SPLITDIS : N);') === 12, 'SPLITDIS : N lets the Split activity pause: makespan 12');
  chk(fin('PROJSETSCHED (SPLITDIS : Y);') === 13, 'SPLITDIS : Y keeps it whole: makespan 13');
  chk(fin('PROJSETSCHED (TYPE : STANDARD);') === 13, 'no SPLITDIS in the script: the Solvarium default (off) stays');
  chk(fin('PROJSETSCHED (SPLITDIS : N, WORKMIN : Y, WORKMINDUR : 3, WORKMINDAY : Y);') === 13, 'WORKMIN : Y, WORKMINDUR : 3, WORKMINDAY : Y: the 2-day window is skipped');
  chk(fin('PROJSETSCHED (SPLITDIS : N, WORKMIN : Y, WORKMINDUR : 16, WORKMINDAY : N);') === 12, 'WORKMINDAY : N = hours: 16 h = 2 days at the 8 h day, splits');
  chk(fin('PROJSETSCHED (SPLITDIS : N, WORKMIN : N, WORKMINDUR : 3, WORKMINDAY : Y);') === 12, 'WORKMIN : N: the minimum is off');
}

console.log('— Spider RSC reads the project-wide minimum —');
{
  const tk = (intr, x = {}) => NW.networkFromSpider({ ...buildSp({ acts: [actSp('X', 32, { Split: 'Yes', ...x })] }), schedmate: { interruptions: intr } }).tasks[0].minChunk;
  const own = tk({ mode: 'allow' }, { f_InterruptNotLong: '3', f_InterruptNotLongUnit: 'Day' });
  chk(own > 0 && tk({ mode: 'allow', minChunk: 3, minChunkUnit: 'Day' }) === own, 'project minimum 3 d = the same chunk as f_InterruptNotLong 3 Day on the activity: ' + own);
  chk(tk({ mode: 'allow', minChunk: 24, minChunkUnit: 'Hour' }) === own, '24 h on the 8 h calendar = 3 days');
  chk(tk({ mode: 'off', minChunk: 3, minChunkUnit: 'Day' }) === 0, 'interruptions off: the minimum is not applied');
}

console.log('— hours at the calendar book mean day —');
{
  const book = { calendars: [{ code: 'c', weekCode: 'w' }], weeks: [{ code: 'w', days: [0, 1, 2, 3, 4].map(() => [[480, 1080]]).concat([[], []]) }] }; // 10 h days
  const p = { ...mk({ split: true, minChunk: 20, minChunkUnit: 'Hour' }), ext: { F03: { book }, F69: { options: ALLOW } } };
  chk(E.airl(p, ORDER).S.W === 0, 'minimum 20 h on a 10 h book calendar = 2 days: the window of 2 is used');
  p.activities = mk({ split: true, minChunk: 25, minChunkUnit: 'Hour' }).activities;
  chk(E.airl(p, ORDER).S.W === 4, 'minimum 25 h = 3 days at 10 h: skipped');
  chk(E.airl({ ...p, ext: { F69: { options: { mode: 'restrict', restrictH: 18 } }, F03: { book } }, activities: mk({ split: true }).activities }, ORDER).S.W === 4, 'restrict limit 18 h = 1.8 days at 10 h: the 2-day pause is too long, W whole (at 8 h it would be 2.25 days and allowed)');
}

console.log('— cost, user fields, report grid and why-trace follow the pieces —');
{
  const p = { ...mk({ split: true }), ext: { F69: { options: ALLOW } } };
  p.activities.push(act('Q', 1, [], { R: 2 }));
  const r = E.airl(p, [...ORDER, 'Q']);
  chk(j(r.pieces.W) === '[[0,2],[4,7]]' && r.S.Q === 7, 'plan: W pieces [[0,2],[4,7]], Q after it at 7');
  const cs = LD.costSeries(p, [{ act: 'W', cost: 500 }], r.S, 12, null, r.pieces);
  chk(j(Array.from(cs).slice(0, 8)) === '[100,100,0,0,100,100,100,0]', 'costSeries: W 500 on its 5 working days 0,1,4,5,6: ' + j(Array.from(cs).slice(0, 8)));
  chk(j(Array.from(LD.costSeries(p, [{ act: 'W', cost: 500 }], r.S, 12).slice(0, 5))) === '[100,100,100,100,100]', 'without pieces: still continuous from S (unchanged)');
  p.activities[2].uf = { qty: 10 };
  chk(j(Array.from(LD.userFieldSeries(p, 'qty', r.S, 12, r.pieces)).slice(0, 8)) === '[2,2,0,0,2,2,2,0]', 'userFieldSeries: 10 over the 5 working days');
  chk(j(LD.occupiedDays(p, p.activities[2], r.S.W, 5, r.pieces)) === '[0,1,4,5,6]', 'occupiedDays follows the pieces');
  const items = RG.costItems({ ...p, resources: [{ id: 'R', cap: 2, rate: 1 }] }, { S: r.S, pieces: r.pieces }, 0);
  const wi = items.find(x => x.act === 'W');
  chk(!!wi && j(wi.days) === '[0,1,4,5,6]', 'report grid items: W days follow the pieces');
  const u = usageOf({ project: p, startUTC: () => 0, leveled: r }, 'leveled');
  chk(u && j(u.pieces) === j(r.pieces), 'F14 usageOf hands the pieces of the day-grid levelled plan on');
  const w = explainWhy({ project: p, cpm: E.solveCPM(p), plan: r, id: 'Q' });
  const h = w.resource && w.resource.histogram;
  chk(!!h && h.find(x => x.day === 2).used === 2 && h.find(x => x.day === 4).used === 2, 'why-trace: day 2 = P only (W paused), day 4 = W only; never above the capacity 2: ' + j(h && h.map(x => x.used)));
  const wq = explainWhy({ project: p, cpm: E.solveCPM(p), plan: r, id: 'W' });
  chk(wq.intervals.runs.length === 2 && wq.intervals.days === 5 && j(wq.intervals.gaps) === '[{"from":2,"to":4}]', 'working intervals of W: two runs, 5 days, one gap [2,4)');
}

console.log('— invariants —');
{
  const j30 = E.buildJ30();
  const withFlags = JSON.parse(JSON.stringify(j30, (k, v) => v)); // arrays only; calendars rebuilt below
  withFlags.calendars = j30.calendars; withFlags.activities = j30.activities.map(a => ({ ...a, intr: { split: true } }));
  const ord = E.makeOrder(j30, 'LST');
  chk(j(E.airl(withFlags, ord)) === j(E.airl(j30, ord)), 'j30: Split flags without the option change nothing');
  chk(E.airl(j30, ord).makespan > 0 && E.airl(j30, ord).pieces === undefined, 'j30 plain airl has no pieces key');
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
