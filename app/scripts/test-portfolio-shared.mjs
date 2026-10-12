// W-69 / PRT-001: portfolio activity levelling with reserves, shared materials and shared financing (opt-in prog.levelMode 'activity').
// Hand-computed on synthetic members (no client data). Usage: node scripts/test-portfolio-shared.mjs
import * as E from '../src/engine/engine.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import { activityLevel } from '../src/workspace/logic/portfolioActivity.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const H = 120, wk7 = [1, 1, 1, 1, 1, 1, 1];
const mk = (acts, ext, start = '2024-01-01', cap = 4) => ({
  key: 'm', name: 'm', horizon: H, defaultCal: 'all7', startDate: start,
  calendars: { all7: E.makeCalendar('all7', '24/7', wk7, 0, H) },
  resources: [{ id: 'LAB', name: 'Laborers', cap, rate: 0 }], ext,
  activities: acts.map(([id, dur, preds, lab]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: lab ? { LAB: lab } : {}, cal: 'all7', crash: null })),
});
const prog = (px, py, extra = {}) => ({ ...PF.newProgramme('P'), members: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], priority: { x: px, y: py }, sharedLevelling: true, levelMode: 'activity', ...extra });

// ---------------------------------------------------------------- reserves in activity mode
// A: A1 1 d, 1 unit. B: B1 and B2 in parallel, 2 d, 2 units each. Pool LAB = 4. Priority A first.
const A = mk([['A1', 1, [], 1]]), B = mk([['B1', 2, [], 2], ['B2', 2, [], 2]]);
const pa = { x: A, y: B };
const r0 = activityLevel(prog(1, 2), pa);
eq([r0.S['y/B1'], r0.S['y/B2']], [0, 1], 'no reserve: day 0 holds A1 1 + B1 2 so B2 (2) waits one day (1 + 2 + 2 > 4)');
const r1 = activityLevel(prog(1, 2, { reserves: { LAB: { member: 'x', units: 2 } } }), pa);
eq([r1.S['x/A1'], r1.S['y/B1'], r1.S['y/B2']], [0, 0, 2], '2 LAB held for A: B sees 2, so B2 waits for B1 to finish (day 2)');
eq(r1.over, 0, 'the held units are not a real pool: no day over capacity');
eq(Object.keys(r1.S).sort(), ['x/A1', 'y/B1', 'y/B2'], 'the reserve adds no activity to the result');
const r2 = activityLevel(prog(1, 2, { reserves: { LAB: { member: 'y', units: 2 } } }), pa);
eq([r2.S['x/A1'], r2.S['y/B1'], r2.S['y/B2']], [0, 0, 1], '2 LAB held for B (the holder): A needs 1 <= 4 - 2, B is not limited by its own reserve');
const r3 = activityLevel(prog(1, 2, { reserves: { LAB: { member: 'x', units: 3 } } }), pa);
eq(r3.ok, false, 'a reserve that leaves a project less than one of its activities needs is refused with an error (4 - 3 = 1 < 2)');
eq(typeof r3.error, 'string', '... and says why');
const pdBad = PF.planDates(prog(1, 2, { reserves: { LAB: { member: 'x', units: 3 } } }), { x: PF.readFacts(E, A, { id: 'x' }), y: PF.readFacts(E, B, { id: 'y' }) });
eq(pdBad.ok && typeof pdBad.shared.activityError, 'string', 'planDates falls back to whole-member levelling and shows why the activity plan was not used');

// ---------------------------------------------------------------- shared materials
const mat = (id, opening) => ({ materials: [{ id, code: 'CEM', name: 'Cement', unit: 't', opening }] });
const mx = { F59: { ...mat('M1', 10), entries: [{ id: 'E1', mat: 'M1', kind: 'activity', obj: 'X1', mode: 'fixed', qty: 8, timing: 'start' }] } };
const my = (deliver) => ({ F59: { ...mat('M9', 10), entries: [{ id: 'E1', mat: 'M9', kind: 'activity', obj: 'Y1', mode: 'fixed', qty: 8, timing: 'start' }], deliveries: deliver ? [{ id: 'D1', mat: 'M9', date: '2024-01-05', qty: 20 }] : [] } });
const X = mk([['X1', 2, []]], mx), Y = mk([['Y1', 2, []], ['Y2', 1, ['Y1']]], my(true));
const pm = { x: X, y: Y };
eq(activityLevel(prog(1, 2), pm).S['y/Y1'], 0, 'flag off: each member keeps its own stock, nothing waits');
const m1 = activityLevel(prog(1, 2, { sharedMaterials: true }), pm);
eq([m1.S['x/X1'], m1.S['y/Y1'], m1.S['y/Y2']], [0, 4, 6], 'shared: one CEM stock (opening 10, not 20) cannot give 8 + 8 on day 0; the lower priority waits for the delivery on day 4');
eq(m1.fit.delays, [{ act: 'y/Y1', from: 0, to: 4 }], 'the delay is reported: activity, from, to');
eq(m1.fit.unresolved, [], 'nothing left unresolved');
const m2 = activityLevel(prog(2, 1, { sharedMaterials: true }), pm);
eq([m2.S['x/X1'], m2.S['y/Y1']], [4, 0], 'priority flipped: X waits instead');
const m3 = activityLevel(prog(1, 2, { sharedMaterials: true }), { x: X, y: mk([['Y1', 2, []], ['Y2', 1, ['Y1']]], my(false)) });
eq(m3.S['y/Y1'], 0, 'no further supply: nothing can be fixed by waiting, the plan is kept');
eq(m3.fit.unresolved.length, 1, '... and the shortage is reported, not hidden');
const m4 = activityLevel(prog(1, 2, { sharedMaterials: true }), { x: X, y: mk([['Y1', 2, []], ['Y2', 1, ['Y1']]], my(true), '2024-01-03') });
eq([m4.S['y/Y1'], m4.dates.y.start], [4, '2024-01-05'], 'a member that starts on 3 Jan: its 8 t fall on day 2, the shortage is cleared by the delivery of 5 Jan (day 4), dates stay absolute');
eq(PF.planDates(prog(1, 2, { sharedMaterials: true }), { x: PF.readFacts(E, X, { id: 'x' }), y: PF.readFacts(E, Y, { id: 'y' }) }).shared.fit.delays.length, 1, 'planDates carries the fit to the window');

// ---------------------------------------------------------------- shared financing
const cost = (act) => ({ components: [{ id: 'FX', code: 'FX', name: 'Fixed', basis: 'fixed', unitCost: 1, sched: true, risk: true }], entries: [{ id: 'C1', comp: 'FX', kind: 'activity', obj: act, fix: 60 }] });
const fx = { F32: cost('X1'), F64: { tranches: [{ id: 'F1', date: '2024-01-01', amount: 100 }] } };
const fy = { F32: cost('Y1'), F64: { tranches: [{ id: 'F1', date: '2024-01-05', amount: 100 }] } };
const FX = mk([['X1', 1, []]], fx), FY = mk([['Y1', 1, []]], fy);
const pf = { x: FX, y: FY };
eq(activityLevel(prog(1, 2), pf).S['y/Y1'], 0, 'flag off: no financing constraint');
const f1 = activityLevel(prog(1, 2, { sharedFinancing: true }), pf);
eq([f1.S['x/X1'], f1.S['y/Y1']], [0, 4], 'shared: 60 + 60 passes the 100 funded on day 0, so the lower priority waits for the next tranche (day 4)');
eq(f1.fit.delays, [{ act: 'y/Y1', from: 0, to: 4 }], 'the delay is reported');
const f2 = activityLevel(prog(1, 2, { sharedFinancing: true }), { x: mk([['X1', 1, []]], { F32: cost('X1') }), y: mk([['Y1', 1, []]], { F32: cost('Y1') }) });
eq([f2.S['x/X1'], f2.S['y/Y1'], f2.fit.unresolved.length], [0, 0, 0], 'no funding anywhere: nothing to constrain, the plan is kept');
const f3 = activityLevel(prog(1, 2, { sharedFinancing: true, sharedMaterials: true }), pf);
eq(f3.S['y/Y1'], 4, 'both flags on together run without a material model');

// ---------------------------------------------------------------- tie rule, code case, pool table, reserve message
// X (priority 1): X0 -> X1 starts on day 2; Y (priority 2): Y1 starts on day 0. Both draw 8 t of a 10 t stock: the lower-priority Y waits, though its start is earlier.
const Xl = mk([['X0', 2, []], ['X1', 2, ['X0']]], mx);
const t1 = activityLevel(prog(1, 2, { sharedMaterials: true }), { x: Xl, y: Y });
eq([t1.S['x/X1'], t1.S['y/Y1']], [2, 4], 'the lower-priority project waits first even when the higher-priority activity starts later');
const t2 = activityLevel(prog(2, 1, { sharedMaterials: true }), { x: Xl, y: Y });
eq([t2.S['x/X1'], t2.S['y/Y1']], [4, 0], 'priority flipped: X waits');
const lower = (ext) => ({ F59: { ...ext.F59, materials: ext.F59.materials.map(m => ({ ...m, code: m.code.toLowerCase() })) } });
const c1 = activityLevel(prog(1, 2, { sharedMaterials: true }), pm), c2 = activityLevel(prog(1, 2, { sharedMaterials: true }), { x: X, y: { ...Y, ext: lower(Y.ext) } });
eq(c2.S['y/Y1'], c1.S['y/Y1'], 'CEM and cem are one stock (the codes are case-insensitive inside a project)');
// pool table: A 1 LAB, B1 and B2 2 each in parallel, cap 4 -> 5 on day 0 as whole-member profiles, but the activity plan staggers them
const pt = (extra) => PF.poolTable(prog(1, 2, extra), { x: PF.readFacts(E, A, { id: 'x' }), y: PF.readFacts(E, B, { id: 'y' }) }).find(q => q.pool === 'LAB');
eq(pt({ levelMode: 'activity' }).over, 0, 'the pool table counts days over on the merged plan in activity mode (the whole-member profiles shifted by the member offsets would show 1)');
const rs = activityLevel(prog(1, 2, { reserves: { LAB: { member: 'x', units: 4 } } }), pa);
eq(rs.ok === false && /reserve of 4 LAB/.test(rs.error) && !/~rsv/.test(rs.error), true, 'a reserve that leaves no room names the reserve, not the internal pool');

// ---------------------------------------------------------------- guards
eq(PF.planDates({ ...prog(1, 2, { sharedMaterials: true }), levelMode: undefined }, { x: PF.readFacts(E, X, { id: 'x' }), y: PF.readFacts(E, Y, { id: 'y' }) }).shared.activity, undefined, 'the sharing flags belong to the activity mode: without it the whole-member levelling is unchanged');
eq(JSON.stringify(PF.readFacts(E, X, { id: 'x' })).includes('"ext"'), false, 'the member ext stays out of the serialised facts');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
