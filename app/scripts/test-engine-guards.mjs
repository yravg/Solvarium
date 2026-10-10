// Engine guards (audit-airl D1, D3, D4): a precedence cycle gives a clear error that names the loop (never a TypeError),
// ARCL counts an FS lag in working days like the plain CPM, and the optimizer and airl() agree when a plan does not fit
// the day grid (horizon too short) or an activity needs more than a resource holds.
// Valid projects stay byte-identical: the replay invariant is checked on random plain projects.
import * as E from '../src/engine/engine.js';
import * as A from '../src/engine/arcl.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';

let fail = 0;
const chk = (cond, msg) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
const cal7 = H => E.makeCalendar('c', 'c', [1, 1, 1, 1, 1, 1, 1], 0, H);
const act = (id, dur, preds = [], req = {}) => ({ id, name: id, dur, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req });
const proj = (acts, o = {}) => ({ key: 'g', name: 'g', horizon: 60, defaultCal: 'c', calendars: { c: cal7(o.horizon ?? 60) }, resources: [{ id: 'R', cap: 1 }], activities: acts, ...o });

// what a caller sees when something is refused: a thrown Error (not a TypeError) or an {ok:false,error}, naming `words`
function refusal(fn) {
  try { const r = fn(); return r && r.ok === false ? { msg: String(r.error || '') } : { msg: null, r }; }
  catch (e) { return { msg: e instanceof TypeError ? null : String(e.message), type: e.constructor.name }; }
}
const names = (msg, words) => msg != null && words.every(w => msg.includes(w));

console.log('— D1: a precedence cycle is named, never a TypeError —');
{
  const cyc = () => proj([act('LOOP1', 2, ['LOOP3'], { R: 1 }), act('LOOP2', 2, ['LOOP1'], { R: 1 }), act('LOOP3', 2, ['LOOP2'], { R: 1 }), act('FREE', 1)]);
  const ids = ['LOOP1', 'LOOP2', 'LOOP3'];
  const p = cyc();
  chk(E.findCycle(p.activities).slice().sort().join() === ids.join() && E.findCycle([act('A', 1), act('B', 1, ['A'])]) === null, 'findCycle returns the loop members, null on an acyclic network');
  const self = proj([act('S1', 1, ['S1']), act('OK', 1)]);
  chk(E.findCycle(self.activities).join() === 'S1', 'a self link is a loop');
  const cpm = E.solveCPM(p);
  chk(cpm.ok === false && names(cpm.error, ids) && cpm.cycle && cpm.cycle.length === 3, 'solveCPM: ok false, error names the loop, cycle[] lists it: ' + cpm.error);
  const cases = {
    'makeOrder': () => E.makeOrder(cyc(), 'LST'),
    'airl': () => E.airl(cyc(), ['LOOP1', 'LOOP2', 'LOOP3', 'FREE']),
    'createOptimizer (fast kernel)': () => E.createOptimizer(cyc(), { iters: 50 }),
    'createOptimizer (cost objective)': () => E.createOptimizer(cyc(), { objective: 'cost', iters: 50 }),
    'computeDragTable cpm': () => E.computeDragTable(cyc()),
    'computeDragTable airl': () => E.computeDragTable(cyc(), { mode: 'airl' }),
    'arclPlace': () => A.arclPlace(cyc(), ['LOOP1', 'LOOP2', 'LOOP3', 'FREE']),
    'arclPlace with a time window': () => A.arclPlace({ ...cyc(), domain: { timeWindows: { FREE: { release: 1 } } } }, ['LOOP1', 'LOOP2', 'LOOP3', 'FREE']),
    'extractFeatures': () => A.extractFeatures(cyc()),
    'scheduleApi.level': () => scheduleApi({ E, project: cyc(), order: ['LOOP1', 'LOOP2', 'LOOP3', 'FREE'] }).level(),
    'scheduleApi.order': () => scheduleApi({ E, project: cyc() }).order(),
  };
  for (const [name, fn] of Object.entries(cases)) { const r = refusal(fn); chk(names(r.msg, ids), `${name}: ${r.msg == null ? 'no clear error (' + (r.type || 'returned a result') + ')' : r.msg}`); }
}

console.log('\n— D1: the Level and Optimize buttons show the reason on the toast —');
{
  const { scheduleActions } = await import('../src/state/schedule.js');
  const { settingsActions } = await import('../src/state/settings.js');
  const mk = project => {
    const app = { E, project, order: project.activities.map(a => a.id), leveled: null, levelEvents: null, toasts: [], undos: 0, _opt: null,
      state: { anim: { phase: 'idle' }, objective: 'time' }, setState() {}, stopLoop() {}, histSnap() { app.undos++; }, tw: () => ({}), pushUpdate() {},
      span: () => 0, unit: () => 'd', curSchedule: () => ({}), bestKnown: () => null, bumpAnim() {} };
    for (const k of ['levelPlan', 'safeLevel', 'runLevel', 'runOptimize', 'snapUndo']) app[k] = scheduleActions[k];
    app.setRule = settingsActions.setRule; app.setTweak = () => {};
    app.toastUndo = t => app.toasts.push(t);
    return app;
  };
  const cyc = proj([act('LOOP1', 2, ['LOOP3'], { R: 1 }), act('LOOP2', 2, ['LOOP1'], { R: 1 }), act('LOOP3', 2, ['LOOP2'], { R: 1 })]);
  const a = mk(cyc);
  let threw = null; try { a.runLevel(false); a.runOptimize(); a.setRule('LFT'); } catch (e) { threw = e; }
  chk(!threw, 'Level, Optimize and a priority rule change on a looped plan do not throw' + (threw ? ': ' + threw.message : ''));
  chk(a.toasts.length === 3 && a.toasts.every(t => /LOOP1/.test(t)) && a.undos === 0 && a.leveled === null && a._opt === null, 'each shows a toast that names the loop and changes nothing: ' + a.toasts.join(' | '));
  const tight = mk(proj([act('T1', 5, [], { R: 1 }), act('T2', 5, [], { R: 1 })], { horizon: 7 }));
  tight.runLevel(false); tight.runOptimize();
  chk(tight.toasts.length === 2 && tight.toasts.every(t => /horizon/.test(t)) && tight.undos === 0, 'a plan that does not fit the grid is refused the same way: ' + tight.toasts.join(' | '));
}

console.log('\n— D3: ARCL counts an FS lag in working days, like the plain CPM —');
{
  // Mon-Fri calendar, day 0 = Monday. A runs Mon-Thu (finish 4); B follows with FS+2: the plain CPM counts Fri and Mon
  // (two working days) so B starts on day 8 (Tue); a grid-day lag lands on Sat 6 and snaps to Mon 7.
  const wk5 = E.makeCalendar('c', 'c', [1, 1, 1, 1, 1, 0, 0], 0, 60);
  const mk = domain => ({ key: 'lag', name: 'lag', horizon: 60, defaultCal: 'c', calendars: { c: wk5 }, resources: [{ id: 'R', cap: 1 }],
    activities: [act('A', 4, [], { R: 1 }), act('B', 2, [{ id: 'A', type: 'FS', lag: 2 }], { R: 1 })], domain });
  const plain = mk(undefined), win = mk({ timeWindows: { A: { release: 0 } } });
  const order = ['A', 'B'];
  const a = E.airl(plain, order), c = E.solveCPM(plain), w = A.arclPlace(win, order);
  chk(a.S.B === 8 && c.ES.B === 8, `airl and CPM start B on day 8 (working-day lag): airl ${a.S.B}, cpm ${c.ES.B}`);
  chk(w.ok && w.S.B === a.S.B && w.F.B === a.F.B, `arclPlace with a time window starts B on day ${a.S.B}: got ${w.S.B}`);
  const neg = mk({ timeWindows: { A: { release: 0 } } }); neg.activities[1].preds[0].lag = -1;
  const an = E.airl({ ...neg, domain: undefined }, order), wn = A.arclPlace(neg, order);
  chk(wn.S.B === an.S.B, `negative lag: arclPlace B ${wn.S.B} = airl B ${an.S.B}`);
  const rel = mk({ timeWindows: { A: { release: 3 } } });
  chk(A.arclPlace(rel, order).S.A === 3, 'a release window still holds');
}

console.log('\n— D4: the optimizer and airl() agree on a plan that does not fit —');
{
  // 3 x 5 days on one unit cannot finish inside a 8-day grid
  const tight = () => proj([act('T1', 5, [], { R: 1 }), act('T2', 5, [], { R: 1 }), act('T3', 5, [], { R: 1 })], { horizon: 8 });
  const a = E.airl(tight(), ['T1', 'T2', 'T3']);
  chk(a.ok === false && /horizon/i.test(a.error) && /T\d/.test(a.error), 'airl: a plan that runs off the grid is refused and names the horizon and an activity: ' + a.error);
  const o = E.createOptimizer(tight(), { seed: 3, iters: 200, samples: 30 });
  for (let k = 0; k < 230 && o.iter < o.total; k++) o.step();
  const b = o.best;
  chk(b.res.ok === false && /horizon/i.test(b.res.error), 'fast optimizer: best is flagged, not a silent over-the-grid plan: ' + b.res.error);
  const lo = refusal(() => { const x = E.createOptimizer(tight(), { objective: 'cost', iters: 30 }); return x.best.res; });
  chk(lo.msg != null && /horizon/i.test(lo.msg), 'cost optimizer (airl based): refused with the same horizon error: ' + lo.msg);

  // one activity needs 3 units of a resource that holds 2: never fits, at any horizon
  const over = () => proj([act('O1', 2, [], { R: 3 }), act('O2', 2, ['O1'])], { resources: [{ id: 'R', cap: 2 }] });
  const ao = E.airl(over(), ['O1', 'O2']);
  chk(ao.ok === false && /O1/.test(ao.error) && /\bR\b/.test(ao.error), 'airl: demand above capacity is refused and names the activity and the resource: ' + ao.error);
  const oo = E.createOptimizer(over(), { seed: 3, iters: 100, samples: 20 });
  for (let k = 0; k < 120 && oo.iter < oo.total; k++) oo.step();
  chk(oo.best.res.ok === false && /O1/.test(oo.best.res.error), 'fast optimizer: the same activity is flagged: ' + oo.best.res.error);
  // a one-day activity too: it can only "fit" past the grid
  const one = proj([act('P1', 1, [], { R: 2 })], { resources: [{ id: 'R', cap: 1 }] });
  chk(E.airl(one, ['P1']).ok === false, 'airl: a 1-day activity above capacity is refused too');

  // valid projects: S/F byte-identical through the replay, no overload, same verdict on both sides
  const rnd = (seed, H) => {
    const r = E.mulberry32(seed), n = 6 + Math.floor(r() * 10);
    const resources = [{ id: 'R1', cap: 2 + Math.floor(r() * 3) }, { id: 'R2', cap: 1 + Math.floor(r() * 3) }];
    const acts = [];
    for (let i = 0; i < n; i++) {
      const preds = []; for (let j = 0; j < i; j++) if (r() < 0.2) preds.push('A' + j);
      const req = {}; for (const rs of resources) if (r() < 0.6) req[rs.id] = 1 + Math.floor(r() * rs.cap);
      acts.push(act('A' + i, Math.floor(r() * 6), preds, req));
    }
    return { key: 'rnd' + seed, name: 'rnd', horizon: H, defaultCal: 'c', calendars: { c: cal7(H) }, resources, activities: acts };
  };
  let bad = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const p = rnd(seed, 400); n++;
    const x = E.createOptimizer(p, { seed: 3, iters: 150, samples: 40 });
    for (let k = 0; k < 190 && x.iter < x.total; k++) x.step();
    const best = x.best, re = E.airl(p, best.order);
    if (!(re.ok && best.res.ok && p.activities.every(q => re.S[q.id] === best.res.S[q.id] && re.F[q.id] === best.res.F[q.id]) && re.overloads.length === 0 && best.res.overloads.length === 0)) bad++;
  }
  chk(bad === 0, `valid random projects: ${n - bad}/${n} optimizer plans replay identically through airl(), no overload`);
  // tight grid on random projects: both sides give the same verdict
  let disagree = 0, flagged = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const p = rnd(seed, 14);
    const x = E.createOptimizer(p, { seed: 3, iters: 120, samples: 30 });
    for (let k = 0; k < 150 && x.iter < x.total; k++) x.step();
    const best = x.best, re = E.airl(p, best.order);
    if (!re.ok) flagged++;
    if (re.ok !== best.res.ok) disagree++;
    else if (re.ok && !p.activities.every(q => re.S[q.id] === best.res.S[q.id] && re.F[q.id] === best.res.F[q.id])) disagree++;
  }
  chk(disagree === 0 && flagged > 0, `tight 14-day grid: optimizer and airl() give the same verdict and schedule on 60 projects (${flagged} refused, ${disagree} disagreements)`);
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
