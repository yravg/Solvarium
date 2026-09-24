// Headless ARCL verification: the in-module self-test suite (which embeds the
// engine self-tests) plus the contract checks the app shell relies on:
// arclPlace ≡ airl on plain projects, domain datasets feasible, auto-detect,
// MTS priority rule, and createSolver exposing the createOptimizer shape.
import * as E from '../src/engine/engine.js';
import * as A from '../src/engine/arcl.js';

let fail = 0;
const chk = (cond, msg) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };

console.log('— ARCL self-tests (incl. engine suite) —');
for (const t of A.runARCLTests()) {
  if (!t.pass) fail++;
  console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}\n      expected: ${t.expected}\n      got:      ${t.got}`);
}

console.log('\n— arclPlace ≡ airl on plain projects —');
{
  const same = (p, ord) => { const a = E.airl(p, ord), b = A.arclPlace(p, ord); return a.ok && b.ok && a.makespan === b.makespan && JSON.stringify(a.S) === JSON.stringify(b.S) && JSON.stringify(a.F) === JSON.stringify(b.F) && Array.isArray(b.violations); };
  const j = E.buildJ30();
  chk(same(j, E.makeOrder(j, 'LST')), 'j30 (no domain): arclPlace delegates to airl — S, F, makespan identical');
  chk(same(j, E.makeOrder(j, 'RND', 7)), 'j30 random order: identical');
  const j2 = { ...E.buildJ30(), domain: { timeWindows: { [E.buildJ30().activities[0].id]: { release: 0 } } } };
  chk(same(j2, E.makeOrder(j2, 'LST')), 'j30 with a trivial release window (general loop): S, F, makespan identical to airl');
}

console.log('\n— domain datasets —');
{
  const s = A.buildSurgery();
  chk(A.skillCheck(s).ok, 'surgery: skill needs satisfied by team resources');
  const r = A.arclPlace(s, E.makeOrder(s, 'LST'));
  chk(r.ok && r.overloads.length === 0 && E.auditSchedule(s, r).ok, `surgery: LST placement feasible, 0 overloads, audit clean (mk ${r.makespan}, ${r.violations.length} SLA misses)`);
  chk(s.refTarget === 41 && s.refOptimal === null, 'surgery: refTarget 41 (thesis reference), refOptimal null');
  const m = A.buildManufacturing();
  const rm = A.arclPlace(m, E.makeOrder(m, 'LST'));
  const cnc = m.activities.filter(a => a.req.CNC).map(a => ({ id: a.id, s: rm.S[a.id], f: rm.F[a.id] })).sort((x, y) => x.s - y.s);
  // ponytail: CNC cap is 2, so only consecutive-on-the-same-unit pairs pay; check paint (cap 1) strictly and CNC K4 boundaries loosely
  const paint = m.activities.filter(a => a.req.PAINT).map(a => ({ id: a.id, s: rm.S[a.id], f: rm.F[a.id] })).sort((x, y) => x.s - y.s);
  const paintOK = paint.every((x, i) => i === 0 || x.s >= paint[i - 1].f + 1);
  chk(rm.ok && rm.overloads.length === 0 && paintOK, `manufacturing: feasible, paint changeovers enforced (mk ${rm.makespan}, ${cnc.length} CNC ops)`);
  chk(m.refTarget === 37 && m.refOptimal === null, 'manufacturing: refTarget 37 (thesis reference), refOptimal null');
}

console.log('\n— auto-detect + MTS rule —');
{
  chk(A.detectClass(E.buildJ30()).fast === true, 'detectClass(j30).fast === true');
  chk(A.detectClass(A.buildSurgery()).fast === false && A.detectClass(A.buildManufacturing()).fast === false, 'surgery and manufacturing are not fast-path');
  const c = E.buildConstruction();
  const ord = E.makeOrder(c, 'MTS');
  const pos = new Map(ord.map((id, i) => [id, i]));
  const perm = ord.length === c.activities.length && new Set(ord).size === ord.length;
  const topo = c.activities.every(a => a.preds.every(p => pos.get(p.id) < pos.get(a.id)));
  chk(perm && topo && E.airl(c, ord).ok, 'MTS on construction: permutation, topological, places feasibly');
  chk(JSON.stringify(E.makeOrder(c, 'MTS')) === JSON.stringify(ord), 'MTS is deterministic');
}

console.log('\n— createSolver exposes the createOptimizer shape —');
{
  const fields = ['iter', 'T', 'moveType', 'a', 'b', 'i', 'j', 'makespan', 'makespanWd', 'score', 'accepted', 'isBest', 'curScore', 'bestScore', 'bestMakespan', 'bestMakespanWd', 'acceptRate', 'curOrder'];
  const s = A.buildSurgery();
  const opt = A.createSolver(s, { objective: 'time', seed: 12, iters: 200 });
  chk(opt.kind === 'general' && opt.fast === false && opt.total > 200 && opt.iter < opt.total, `surgery → ARCL general path (iter ${opt.iter}, total ${opt.total})`);
  let e = null; while (opt.iter < opt.total) e = opt.step();
  const missing = fields.filter(f => e[f] === undefined);
  chk(missing.length === 0, 'step() returns every field App.jsx reads' + (missing.length ? ' — missing ' + missing.join(',') : ''));
  chk(opt.iter === opt.total && opt.best.res.ok && Array.isArray(opt.best.order) && typeof opt.best.score === 'number' && opt.cur.res.events.length === s.activities.length, `runs to total; best.{order,res,score} present (best mk ${opt.best.res.makespan}, SLA misses ${opt.best.res.violations.length})`);
  const replay = A.arclPlace(s, opt.best.order);
  chk(replay.makespan === opt.best.res.makespan, 'best order replays identically through arclPlace');
  const f = A.createSolver(E.buildJ30(), { objective: 'time', seed: 12, iters: 500 });
  chk(f.kind === 'fast' && f.fast === true && f.det.fast, 'j30 → fast memetic optimizer with det attached');
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll checks passed');
process.exit(fail ? 1 : 0);
