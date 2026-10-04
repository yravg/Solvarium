// PlanLab PRD wave 3, engine cluster (pl3-engine): ENG-012 / NFR-003 (the engine as a job: page, Web Worker, API server, identical results),
// ENG-016 (un-interruptible activities), ENG-017 / OPT-006 (levelling and the optimiser leave room for resource-loaded LOE), OPT-020 (benchmark
// harness: deviation from the critical-path lower bound, whole PSPLIB sets). Pure logic plus one throwaway API server on an in-memory database.
// Dates are hand-computed in the comments. Usage: npm run test:pl3-engine
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { kernelBlocker } from '../src/analysis/risk/cpmKernel.js';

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

console.log(`\n${n} checks passed`);
