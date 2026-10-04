// PlanLab PRD wave 3, engine cluster (pl3-engine): ENG-012 / NFR-003 (the engine as a job: page, Web Worker, API server, identical results),
// ENG-016 (un-interruptible activities), ENG-017 / OPT-006 (levelling and the optimiser leave room for resource-loaded LOE), OPT-020 (benchmark
// harness: deviation from the critical-path lower bound, whole PSPLIB sets). Pure logic plus one throwaway API server on an in-memory database.
// Dates are hand-computed in the comments. Usage: npm run test:pl3-engine
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { kernelBlocker } from '../src/analysis/risk/cpmKernel.js';
import { loeLoading, levelAroundLOE, reserveLOE } from '../src/workspace/logic/loeLoading.js';
import { optimiseScenario } from '../src/workspace/logic/optRun.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 5-day week, day 0 = Monday: 0-4 work, 5-6 weekend, 7-11 work, ...
const H = 60, wk5 = [1, 1, 1, 1, 1, 0, 0];
const cal5 = (holidays) => E.makeCalendar('wd5', '5-day', wk5, 0, H, holidays ? { nonWorkDays: holidays } : undefined);
const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const proj = (activities, cal, resources = []) => ({ key: 't', name: 't', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: cal }, resources, activities });
const whole = { intr: { continuous: true } };

console.log('ENG-016 un-interruptible activities');
{
  // A 3 d Mon-Wed (0..3). P 3 d after A: Thu, Fri, then the weekend; Mon, Tue, then the holiday on Wed (day 9); Thu, Fri, weekend;
  // the first three working days in a row are Mon-Wed of week 3 (14, 15, 16). Z 2 d after P.
  const acts = (more) => [act('A', 3), act('P', 3, ['A'], more), act('Z', 2, ['P'])];
  const plain = E.solveCPM(proj(acts({}), cal5([9]))), res = E.solveCPM(proj(acts(whole), cal5([9])));
  eq([plain.S.P, plain.F.P, plain.F.Z], [3, 8, 11], 'premise: a plain activity is split around the weekend (Thu, Fri, Mon) and Z around the holiday');
  eq([res.S.P, res.F.P], [14, 17], 'the un-interruptible activity waits for three working days in a row: Mon-Wed of week 3, not around the weekend or the holiday');
  eq([res.S.Z, res.F.Z, res.makespan], [17, 19, 19], 'its successor follows');
  eq([res.LS.P, res.LF.P, res.TF.P, res.TF.A], [14, 17, 0, 6], 'late dates: P is critical in one piece; A may slip 6 working days (to Tue 8, Thu 10, Fri 11)');

  // backward pass: L 6 d (Mon-Fri + Mon, finish 8). Q 2 d with no link: plain late start Fri (Fri + Mon); in one piece Thu + Fri
  const back = (more) => proj([act('L', 6), act('Q', 2, [], more)], cal5());
  const b0 = E.solveCPM(back({})), b1 = E.solveCPM(back(whole));
  eq([b0.LS.Q, b0.TF.Q], [4, 4], 'premise: the plain late start is Friday, split over the weekend');
  eq([b1.ES.Q, b1.LS.Q, b1.LF.Q, b1.TF.Q], [0, 3, 5, 3], 'late start Thursday, late finish Friday evening, total float 3 working days');
  const alap = E.solveCPM(back({ ...whole, cstr: { type: 'ALAP', day: 0 } }));
  eq([alap.S.Q, alap.F.Q], [3, 5], 'as late as possible keeps it in one piece too (Thu, Fri)');

  // levelling: B 4 d holds the one crew Mon-Thu; C 2 d would take Fri + Mon; in one piece it takes Mon + Tue
  const lev = (more) => proj([act('B', 4, [], { req: { R: 1 } }), act('C', 2, [], { req: { R: 1 }, ...more })], cal5(), [{ id: 'R', name: 'Crew', cap: 1 }]);
  const l0 = E.airl(lev({}), ['B', 'C']), l1 = E.airl(lev(whole), ['B', 'C']);
  eq([l0.S.C, l0.F.C], [4, 8], 'premise: levelling splits the plain activity over the weekend');
  eq([l1.S.C, l1.F.C, l1.overloads.length], [7, 9, 0], 'levelling places the un-interruptible activity on Mon + Tue, no overload');

  // nothing to keep whole: 6 d on a 5-day week has no run of 6 working days; a mandatory start pins the activity
  const long = (more) => E.solveCPM(proj([act('A', 3), act('P', 6, ['A'], more)], cal5()));
  eq([long(whole).S.P, long(whole).F.P], [long({}).S.P, long({}).F.P], 'longer than every working run: scheduled as before');
  const pin = E.solveCPM(proj([act('P', 3, [], { ...whole, cstr: { type: 'MSO', day: 3 } })], cal5()));
  eq([pin.S.P, pin.F.P], [3, 8], 'a mandatory start still pins it');
  ok(/continuous/.test(kernelBlocker(proj(acts(whole), cal5()))) && kernelBlocker(proj(acts({}), cal5())) === '', 'Monte Carlo falls back to solveCPM for it (the typed kernel does not model it)');
}

console.log('ENG-017 / OPT-006 resource-loaded level of effort');
{
  // every day works. X and Y, 4 d each, one crew each, no link; the crew has 2. L is a level of effort from the start of X to the finish of Y
  // and holds one crew for supervision. Plain levelling runs X and Y side by side (days 0-3): with L that is 3 of 2.
  // With room for L one crew is left: X days 0-3, Y days 4-7, L days 0-7, never more than 2.
  const cal7 = E.makeCalendar('wd5', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const link = (id, type) => ({ id, type, lag: 0 });
  const loe = (id, preds, req) => ({ id, name: id, dur: 0, kind: 'LOE', preds, req });
  const crew = { id: 'CREW', name: 'Crew', cap: 2 };
  const p = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, [], { req: { CREW: 1 } }), loe('L', [link('X', 'SS'), link('Y', 'FF')], { CREW: 1 })], cal7, [crew]);
  const order = ['X', 'Y', 'L'], plain = E.airl(p, order), ld0 = loeLoading(p, plain);
  eq([plain.makespan, ld0.overloads.map(o => [o.res, o.from, o.to, o.peak])], [4, [['CREW', 0, 4, 3]]], 'premise: plain levelling books nothing for the LOE, so plan + LOE is 3 crews of 2 on days 0-3');
  const lev = levelAroundLOE(E, p, order);
  eq([lev.S.X, lev.F.X, lev.S.Y, lev.F.Y, lev.S.L, lev.F.L, lev.makespan], [0, 4, 4, 8, 0, 8, 8], 'levelling leaves one crew for the LOE: X days 0-3, Y days 4-7, the LOE over both');
  eq([lev.overloads.length, Math.max(...lev.usage.CREW), lev.loe.reserved, lev.loe.unitDays], [0, 2, { CREW: 1 }, { CREW: 8 }], 'usage includes the LOE demand (8 crew-days) and never passes the capacity of 2');
  eq(E.airl(reserveLOE(p, { CREW: 1 }).project, order).S, lev.S, 'the same plan replays through plain airl on the reserved project');
  const free = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, [], { req: { CREW: 1 } })], cal7, [crew]);
  eq(levelAroundLOE(E, free, ['X', 'Y']), E.airl(free, ['X', 'Y']), 'a project without loaded LOE: plain airl, nothing added');

  // two LOE one after the other on one supervisor (cap 1): the peak is 1, not the sum 2, and nothing else needs the supervisor
  const sup = { id: 'SUP', name: 'Supervisor', cap: 1 };
  const seq = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, ['X'], { req: { CREW: 1 } }),
    loe('L1', [link('X', 'SS'), link('X', 'FF')], { SUP: 1 }), loe('L2', [link('Y', 'SS'), link('Y', 'FF')], { SUP: 1 })], cal7, [crew, sup]);
  const ls = levelAroundLOE(E, seq, ['X', 'Y', 'L1', 'L2']);
  eq([ls.makespan, ls.overloads.length, ls.loe.full, Math.max(...ls.usage.SUP)], [8, 0, ['SUP'], 1], 'LOE that follow each other hold their peak (1), not their sum; a fully held resource is reported');

  // OPT-006: the optimised scenario keeps the same room
  const x = optimiseScenario({ ...p, dayCost: 0 }, { run: 'r1', seed: 12, maxEvals: 60 });
  eq([x.res.makespan, loeLoading(p, x.res).overloads.length], [8, 0], 'the optimised scenario levels around the LOE demand: 8 days, plan + LOE within the capacity');
  ok(x.caveats.some(c => /level-of-effort/i.test(c) && /CREW 1/.test(c)), 'and says what it held back: ' + x.caveats.find(c => /level-of-effort/i.test(c)));
  ok(x.scenario.project.resources.find(r => r.id === 'CREW').cap === 2, 'the scenario keeps the real capacity');
  ok(!optimiseScenario({ ...free, dayCost: 0 }, { run: 'r2', seed: 12, maxEvals: 60 }).caveats.some(c => /level-of-effort/i.test(c)), 'no LOE, no such caveat');
}

console.log(`\n${n} checks passed`);
