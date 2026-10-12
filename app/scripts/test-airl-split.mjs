// P1 Spider interruptible activities on the day grid: AIRL pauses a Split activity when a resource is short and resumes it
// (continuous minimum, restrict limit), total work conserved. Opt-in: activity flag a.intr.split AND the interruption option
// (ext.F69.options, else the Spider source schedmate.interruptions) 'allow' | 'restrict'.
// Expected values are hand-computed (see each block). Flag-off / option-off runs must be byte-identical to a project without the fields.
import * as E from '../src/engine/engine.js';
import * as A from '../src/engine/arcl.js';
import * as IN from '../src/workspace/logic/interruptions.js';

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
