// P6-semantics unit tests for the engine: calendar exceptions, date constraints,
// data date / actuals (retained logic vs progress override), LOE spans, and the
// guarantee that projects without these fields schedule exactly as before.
import * as E from '../src/engine/engine.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };
const wk7 = [1, 1, 1, 1, 1, 1, 1], wk5 = [1, 1, 1, 1, 1, 0, 0];
const H = 60;
// small chain builder: acts = [{id,dur,preds?,...}], all on calendar `cal`
function proj(acts, extra = {}) {
  const calendars = extra.calendars || { all7: E.makeCalendar('all7', '24/7', wk7, 0, H) };
  const defaultCal = extra.defaultCal || Object.keys(calendars)[0];
  return {
    key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal, calendars, resources: extra.resources || [],
    activities: acts.map(a => ({ preds: [], req: {}, crash: null, cal: defaultCal, name: a.id, ...a })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...(extra.project || {}),
  };
}
const FS = (id, lag = 0) => ({ id, type: 'FS', lag });

console.log('— 1. calendar exceptions —');
{
  const base = E.makeCalendar('c', 'c', wk5, 0, H);
  const hol = E.makeCalendar('c', 'c', wk5, 0, H, { nonWorkDays: [2] }); // Wed of week 1 is a holiday
  ok(E.addWork(base, 0, 5) === 5 && E.addWork(hol, 0, 5) === 8, 'holiday inside the run pushes a 5-wd finish from day 5 to day 8 (skips Wed + weekend)');
  const wx = E.makeCalendar('c', 'c', wk5, 0, H, { workDays: [5] }); // Saturday works
  ok(E.addWork(wx, 0, 6) === 6, 'working exception (Saturday) lets 6 wd finish on day 6');
  const both = E.makeCalendar('c', 'c', wk5, 0, H, { nonWorkDays: [5], workDays: [5] });
  ok(both.isWork[5] === 0, 'a day listed as both non-working and working is non-working');
  ok(E.calendarHasExceptions(hol) && !E.calendarHasExceptions(base) && hol.exceptions.join() === '2', 'calendarHasExceptions + exceptions list');
  const shared = E.makeCalendarWithExceptions('c', 'c', wk5, 0, H, new Set([2]));
  ok(shared.workList.join() === hol.workList.join(), 'makeCalendarWithExceptions (Spider) == makeCalendar opts.nonWorkDays');
  // identical to the original implementation when no opts are given
  const p = E.buildJ30();
  const c1 = E.solveCPM(p); const c2 = E.solveCPM(E.buildJ30());
  ok(c1.makespan === 38 && !('exceptions' in p.calendars.all7), 'plain makeCalendar carries no exceptions field; j30 CPM still 38');
  // holiday shifts a chain finish
  const cal = E.makeCalendar('c', 'c', wk7, 0, H, { nonWorkDays: [3, 4] });
  const q = proj([{ id: 'A', dur: 3 }, { id: 'B', dur: 3, preds: [FS('A')] }], { calendars: { c: cal } });
  const r = E.solveCPM(q);
  ok(r.F.B === 8 && r.S.B === 5, 'holiday on days 3-4: B (after A) starts 5, finishes 8 (got ' + r.S.B + '/' + r.F.B + ')');
  ok(!E.isFastProject(q), 'a project with calendar exceptions is not fast-kernel eligible');
  ok(E.isFastProject(E.buildJ30()) && E.isPlainProject(E.buildJ30()), 'j30 stays fast-kernel eligible');
}

console.log('\n— 2. constraints —');
{
  const chain = (cstr) => proj([{ id: 'A', dur: 3 }, { id: 'B', dur: 4, preds: [FS('A')], cstr }, { id: 'C', dur: 2, preds: [FS('B')] }]);
  const base = E.solveCPM(chain(null));
  ok(base.ES.B === 3 && base.makespan === 9 && base.violations.length === 0, 'baseline chain: B ES 3, makespan 9, no violations');
  const snet = E.solveCPM(chain({ type: 'SNET', day: 10 }));
  ok(snet.ES.B === 10 && snet.EF.B === 14 && snet.makespan === 16 && snet.TF.A === 7 && snet.critical.has('B'), 'SNET 10 pushes B to 10, A gets 7 float, B critical');
  const snetEarly = E.solveCPM(chain({ type: 'SNET', day: 1 }));
  ok(snetEarly.ES.B === 3, 'SNET earlier than logic has no effect');
  const fnet = E.solveCPM(chain({ type: 'FNET', day: 12 }));
  ok(fnet.EF.B === 12 && fnet.ES.B === 8, 'FNET 12: B finishes 12 (starts 8)');
  const fnlt = E.solveCPM(chain({ type: 'FNLT', day: 5 }));
  ok(fnlt.LF.B === 5 && fnlt.TF.B === -2 && fnlt.TF.A === -2 && fnlt.TF.C === 0 && fnlt.critical.has('A'), 'FNLT 5 on B (EF 7): B and A show −2 float, C keeps 0 (got B ' + fnlt.TF.B + ', A ' + fnlt.TF.A + ')');
  const snlt = E.solveCPM(chain({ type: 'SNLT', day: 2 }));
  ok(snlt.LS.B === 2 && snlt.TF.B === -1 && snlt.LF.A === 2, 'SNLT 2 on B (ES 3): LS 2, float −1, A LF 2');
  const mso = E.solveCPM(chain({ type: 'MSO', day: 1 }));
  ok(mso.ES.B === 1 && mso.EF.B === 5 && mso.ES.C === 5 && mso.violations.length === 1 && mso.violations[0].id === 'B' && mso.violations[0].type === 'MSO', 'MSO 1 overrides logic (B starts 1 while A finishes 3) + one violation recorded');
  ok(mso.LS.B === 1 && mso.LF.B === 5 && mso.TF.B === 0 && mso.TF.A === -2, 'MSO pins late dates too: A gets −2 float (needs to finish by 1)');
  const msoLate = E.solveCPM(chain({ type: 'MSO', day: 8 }));
  ok(msoLate.ES.B === 8 && msoLate.violations.length === 0 && msoLate.TF.A === 5, 'MSO later than logic: pushes, no violation, A float 5');
  const mfo = E.solveCPM(chain({ type: 'MFO', day: 6 }));
  ok(mfo.EF.B === 6 && mfo.ES.B === 2 && mfo.violations.length === 1 && mfo.violations[0].type === 'MFO', 'MFO 6 (logic EF 7): finish pinned at 6, violation recorded');
  const so = E.solveCPM(chain({ type: 'SO', day: 5 }));
  ok(so.ES.B === 5 && so.LS.B === 5 && so.TF.B === 0, 'SO 5: start on = SNET + SNLT');
  const alap = E.solveCPM(proj([{ id: 'A', dur: 3 }, { id: 'B', dur: 2, preds: [FS('A')], cstr: { type: 'ALAP', day: 0 } }, { id: 'X', dur: 10 }]));
  ok(alap.ES.B === 8 && alap.EF.B === 10 && alap.LS.B === 8 && alap.makespan === 10, 'ALAP: B (free float 5) moved to its late start 8 without changing the makespan');
  const alapDrive = E.solveCPM(proj([{ id: 'A', dur: 3 }, { id: 'B', dur: 2, preds: [FS('A')], cstr: { type: 'ALAP', day: 0 } }, { id: 'C', dur: 1, preds: [FS('B')] }, { id: 'X', dur: 10 }]));
  ok(alapDrive.ES.B === 3 && alapDrive.ES.C === 5, 'ALAP never delays a successor early date (P6: uses free float only)');
  // secondary constraint
  const p2 = chain({ type: 'SNET', day: 6 }); p2.activities[1].cstr2 = { type: 'FNLT', day: 8 };
  const r2 = E.solveCPM(p2);
  ok(r2.ES.B === 6 && r2.LF.B === 8 && r2.TF.B === -2, 'secondary constraint (cstr2 FNLT 8) applied together with SNET 6 → float −2');
  ok(!E.isFastProject(chain({ type: 'SNET', day: 6 })), 'constrained project is not fast-kernel eligible');
  // AIRL honours SNET and reports it in audit
  const rp = proj([{ id: 'A', dur: 3, req: { R: 1 } }, { id: 'B', dur: 4, preds: [FS('A')], cstr: { type: 'SNET', day: 10 }, req: { R: 1 } }], { resources: [{ id: 'R', name: 'R', cap: 1, rate: 0 }] });
  const ra = E.airl(rp, ['A', 'B']);
  ok(ra.S.B === 10 && E.auditSchedule(rp, ra).ok, 'AIRL places SNET activity at day 10; audit clean');
}

console.log('\n— 3. data date / actuals —');
{
  const cal5 = E.makeCalendar('wd5', 'wd5', wk5, 0, H);
  const mk = (over = {}, extra = {}) => proj([
    { id: 'A', dur: 5, ...(over.A || {}) },
    { id: 'B', dur: 4, preds: [FS('A')], ...(over.B || {}) },
    { id: 'C', dur: 3, preds: [FS('B')], ...(over.C || {}) },
  ], { project: { dataDate: extra.dd ?? 0 }, calendars: extra.calendars });
  const plain = E.solveCPM(mk());
  ok(plain.ES.A === 0 && plain.makespan === 12 && plain.dataDate === 0, 'no status fields: identical to plain CPM (makespan 12)');
  const dd = E.solveCPM(mk({}, { dd: 4 }));
  ok(dd.ES.A === 4 && dd.makespan === 16, 'dataDate 4 with everything not started: ES ≥ data date (A 4, makespan 16)');
  const done = E.solveCPM(mk({ A: { status: 'Complete', actStart: 0, actFinish: 6 } }, { dd: 7 }));
  ok(done.S.A === 0 && done.F.A === 6 && done.ES.B === 7 && done.TF.A === 0 && !done.critical.has('A'), 'completed A frozen at actuals 0→6 (took 6 not 5); B starts at data date 7; A not on critical path');
  const act = E.solveCPM(mk({ A: { status: 'Active', actStart: 1, remain: 3 } }, { dd: 4 }));
  ok(act.S.A === 1 && act.RS.A === 4 && act.F.A === 7 && act.ES.B === 7, 'active A (started 1, 3 d remaining): remaining work 4→7, B at 7');
  const actLate = E.solveCPM(mk({ A: { status: 'Active', actStart: 1, remain: 3 } }, { dd: 10 }));
  ok(actLate.F.A === 13 && actLate.ES.B === 13, 'data date 10: remaining work of A slides to 10→13');
  // out-of-sequence: B started although A is not finished
  const oos = (o) => E.solveCPM(mk({ A: { status: 'Active', actStart: 0, remain: 6 }, B: { status: 'Active', actStart: 3, remain: 2 } }, { dd: 5 }), o);
  const ret = oos({}), po = oos({ outOfSequence: 'progressOverride' });
  ok(ret.RS.B === 11 && ret.F.B === 13 && ret.ES.C === 13, 'retained logic: B remaining (2 d) waits for A remaining (5→11) → B 11→13, C 13');
  ok(po.RS.B === 5 && po.F.B === 7 && po.ES.C === 7 && po.F.A === 11, 'progress override: B remaining continues at data date 5→7, C 7 (A still 5→11)');
  ok(ret.F.B > po.F.B, 'retained vs progress-override differ on the out-of-sequence case');
  // backward pass ignores completed; active gets float on remaining
  ok(ret.TF.A === 0 && ret.LF.A === 11 && done.LS.B === 7, 'late dates: completed excluded, active A critical (LF 11)');
  // AIRL pre-places completed/active and levels only the future
  const rp = proj([
    { id: 'A', dur: 5, status: 'Active', actStart: 0, remain: 2, req: { R: 1 } },
    { id: 'B', dur: 3, req: { R: 1 } },
    { id: 'D', dur: 2, status: 'Complete', actStart: 0, actFinish: 2, req: { R: 1 } },
  ], { project: { dataDate: 3 }, resources: [{ id: 'R', name: 'R', cap: 1, rate: 0 }] });
  const ra = E.airl(rp, ['A', 'B', 'D']);
  ok(ra.S.A === 0 && ra.F.A === 5 && ra.S.B === 5 && ra.S.D === 0 && ra.F.D === 2 && E.auditSchedule(rp, ra).ok, 'AIRL: A remaining 3→5 booked, B waits until 5, D frozen (got A ' + ra.S.A + '→' + ra.F.A + ', B ' + ra.S.B + ')');
  ok(ra.usage.R[0] === 0 && ra.usage.R[3] === 1 && ra.usage.R[5] === 1, 'AIRL usage: past not booked (day 0 = 0), remaining window booked (day 3), B after');
  ok(!E.isFastProject(rp), 'progressed project is not fast-kernel eligible');
  // 5-day calendar + data date on a weekend
  const w = E.solveCPM(mk({}, { dd: 5, calendars: { wd5: cal5 } }));
  ok(w.ES.A === 5 && w.S.A === 7, 'data date on Saturday (day 5): ES 5, work starts Monday 7');
}

console.log('\n— 4. LOE —');
{
  const p = proj([
    { id: 'A', dur: 3 },
    { id: 'B', dur: 4, preds: [FS('A')] },
    { id: 'C', dur: 2, preds: [FS('B')] },
    { id: 'L', dur: 1, kind: 'LOE', preds: [{ id: 'A', type: 'SS', lag: 0 }, { id: 'C', type: 'FF', lag: 0 }], req: { R: 1 } },
  ], { resources: [{ id: 'R', name: 'R', cap: 1, rate: 0 }] });
  const r = E.solveCPM(p);
  ok(r.S.L === 0 && r.F.L === 9 && r.loeDur.L === 9 && !r.critical.has('L') && r.makespan === 9, 'LOE spans A start → C finish (0→9, 9 wd), not critical');
  const q = proj(p.activities.map(a => ({ ...a })), { resources: p.resources });
  q.activities.find(a => a.id === 'C').dur = 6;
  ok(E.solveCPM(q).F.L === 13, 'LOE stretches when its finish-driver moves (C 6 d → LOE finish 13)');
  const p2 = proj([{ id: 'A', dur: 3 }, { id: 'L', dur: 1, kind: 'LOE', preds: [FS('A')] }, { id: 'B', dur: 2, preds: [FS('L')] }]);
  const r2 = E.solveCPM(p2);
  ok(r2.ES.B === 0 && r2.S.L === 3 && r2.F.L === 3, 'LOE never drives: B ignores its LOE predecessor (ES 0), LOE collapses onto A finish');
  const ra = E.airl(p, ['A', 'B', 'C', 'L']);
  ok(ra.S.L === 0 && ra.F.L === 9 && ra.usage.R[1] === 0 && E.auditSchedule(p, ra).ok, 'AIRL: LOE placed last spanning 0→9, consumes no resource, audit clean');
  ok(!E.isFastProject(p), 'LOE project is not fast-kernel eligible');
}

console.log('\n— 5. legacy datasets unchanged —');
{
  // construction: the 4th figure is the sum of total float. It was 233 while float was counted in elapsed grid days on the
  // Mon-Fri calendar (a weekend between two activities showed as 2 days of float); it is 157 now that float is counted in
  // working days like P6 / Spider (test-cpm-float-calendars.mjs). Every date (makespan, sum ES / LS, AIRL) is unchanged.
  const want = { construction: '129/1758/1991/157/149/2177/2439', j30: '38/461/663/202/47/619/777', j120: '99/3639/7850/4211/119/6014/6681', fig1: '10/14/17/3/10/14/28', rev: '15/10/10/0/15/10/35', cal: '7/10/10/0/7/10/17' };
  const fp = (p) => { const c = E.solveCPM(p); const r = E.airl(p, E.makeOrder(p, 'LST')); const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0); return [c.makespan, sum(c.ES), sum(c.LS), sum(c.TF), r.makespan, sum(r.S), sum(r.F)].join('/'); };
  const B = { construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120, fig1: E.buildDragFig1, rev: E.buildDragReverse, cal: E.buildDragCalendar };
  for (const [k, b] of Object.entries(B)) { const got = fp(b()); ok(got === want[k], k + ' CPM/AIRL fingerprint unchanged ' + got); }
  // fast kernel == general path on j30 with a no-op exception set (exceptions outside the horizon)
  const j = E.buildJ30();
  const j2 = E.buildJ30(); j2.calendars.all7 = E.makeCalendar('all7', 'Continuous', wk7, 0, j2.horizon, { nonWorkDays: [150] });
  ok(!E.isFastProject(j2) && E.isFastProject(j), 'exception far beyond the makespan still routes to the general optimizer');
  const o1 = E.createOptimizer(j, { seed: 3, iters: 300, samples: 50 }); while (o1.iter < o1.total) o1.step();
  const re = E.airl(j2, o1.best.order);
  ok(re.makespan === o1.best.res.makespan && j.activities.every(a => re.S[a.id] === o1.best.res.S[a.id]), 'fast-kernel best order replays identically through the general AIRL on the exception-flagged copy (holiday at day 150) (' + re.makespan + ')');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
