// Spider RSC, materials and funding INSIDE the leveller (RCS-004, RCS-015, FIN-002, MAT-003): the F59 stock balance (opening + deliveries - consumption >= 0)
// and the F64 funding (cumulative expense <= cumulative funding) are placement constraints of the priority list, so a low-priority consumer of a scarce stock
// waits for the delivery while the high-priority one fits and a small one still takes the room left. A balance that is never replenished is a visible warning.
// Opt-in per run (F18 record: materials / funding); absent = the old levelling byte for byte; Spider profile only.
// Hand calculations (CAL 8 h Mon-Fri; Mon 2024-01-01; A, B, C 8 h each, no resource, no logic, equal keys -> order A, B, C):
//  F59 material CEM: opening 100, delivery +100 on Mon 8 Jan; consumption A 70, B 50, C 20, drawn when the activity starts.
//   A: 70 <= 100 -> Mon 1. B: 70 + 50 = 120 > 100 -> waits for the delivery: stock 200, 120 <= 200 -> Mon 8. C: 70 + 20 = 90 <= 100 and 140 <= 200 -> Mon 1 (the room left).
//   No delivery: B 120 > 100 and C 140 > 100 and the stock never grows -> both start at their logic start (Mon 1) with a warning each.
//  F64 funding: tranches 100 on Mon 1 Jan and 100 on Mon 15 Jan (cumulative 100 / 200); expense (F32 FX) A 60, B 50, C 30.
//   A: 60 <= 100 -> Mon 1. B: 110 > 100 -> Mon 15 (110 <= 200). C: 90 <= 100 and 140 <= 200 -> Mon 1.
//   Only tranche 200 on Mon 8 Jan: nothing is funded before it, A, B, C all start Mon 8 (60 + 50 + 30 = 140 <= 200).
// ASSUMED (no Spider specification): the whole quantity / cost is drawn at the activity START (as the F18 limits, scripts/test-spider-rsc.mjs 6i); consumption only,
// activity-made supply (negative F59 quantities) is not credited; a cost centre has no cap source and is not levelled.
//
// Usage: node scripts/test-spider-matfund.mjs
import * as SP from '../src/io/spider.js';
import { build, act, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { limitsForEngine } from '../src/workspace/logic/limitUse.js';
import { normalizeRcsOptions, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import { emptyFunding } from '../src/workspace/logic/finance.js';

const kit = await loadKit();
const headless = (project, o) => {
  const app = kit.makeApp(project, o);
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const levelWith = (project, rcs) => { const h = headless(project, { custom: true }); let r = null; startLevel(h.api, rcs, { onDone: (x) => { r = x; } }); return { h, r, run: h.app.spiderRunOf(h.app.leveled) }; };
const days = (run) => ['A', 'B', 'C'].map(c => iso(run.rows.get(c).S).slice(0, 10)).join(' ');
const base = () => SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], links: [] })).project;
const withMat = (open, deliveries) => {
  const p = base();
  let mm = M.addMaterial(M.emptyMaterials(), { code: 'CEM', name: 'Cement', opening: open }).model;
  for (const [a, q] of [['A', 70], ['B', 50], ['C', 20]]) mm = M.addEntry(mm, { mat: mm.materials[0].id, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model;
  for (const [date, qty] of deliveries) mm = M.addDelivery(mm, { mat: mm.materials[0].id, date, qty }).model;
  return { ...p, ext: { ...(p.ext || {}), F59: mm } };
};
const withFunds = (tranches) => {
  const p = base();
  let cm = C.seedModel(p); for (const [a, v] of [['A', 60], ['B', 50], ['C', 30]]) cm = C.addEntry(cm, { kind: 'activity', comp: 'FX', obj: a, fix: v }).model;
  return { ...p, ext: { ...(p.ext || {}), F32: cm, F64: { ...emptyFunding(), tranches: tranches.map(([date, amount]) => ({ date, amount })) } } };
};
const O = { method: 'standard' };

await t('record: materials / funding are opt-in booleans and the flags say yes', () => {
  eq([normalizeRcsOptions(null).materials, normalizeRcsOptions(null).funding], [false, false], 'off by default');
  eq([normalizeRcsOptions({ materials: true, funding: true }).materials, normalizeRcsOptions({ materials: 'yes', funding: 1 }).funding], [true, false], 'only true switches them on');
  eq([RCS_SUPPORT.materials, RCS_SUPPORT.funding], ['yes', 'yes'], 'RCS_SUPPORT materials / funding');
});

await t('material balance inside the leveller: the low-priority consumer waits for the delivery, a small one takes the room left', () => {
  const P = () => withMat(100, [['2024-01-08', 100]]);
  const off = levelWith(P(), O);
  eq(days(off.run), '2024-01-01 2024-01-01 2024-01-01', 'OFF: all three Monday 1 Jan');
  const eng = limitsForEngine([], headless(P(), { custom: true }).api, { materials: true });
  eq(eng.map(l => [l.id, l.cumulative, l.use]), [['stock:CEM', true, { A: 70, B: 50, C: 20 }]], 'one cumulative limit per consumed material');
  eq(eng[0].periods.map(p => p.cap), [100, 200], 'stock 100 until the delivery, 200 after it');
  eq(eng[0].periods[0].to, Date.UTC(2024, 0, 8), 'the delivery date is the end of the first period');
  const on = levelWith(P(), { ...O, materials: true });
  eq(days(on.run), '2024-01-01 2024-01-08 2024-01-01', 'ON: A Mon 1, B Mon 8 (delivery), C Mon 1');
  const d = on.run.rows.get('B').delay;
  eq([d.kind, d.resource], ['limit', 'stock:CEM'], 'B delay reason: kind limit, names the stock');
  eq(on.run.limitWarnings, [], 'a balance that recovers warns about nothing');
  eq(on.run.links.length, 0, 'no generated resource dependency');
  const again = levelWith(P(), { ...O, materials: true });
  eq(JSON.stringify([on.run.res.S, on.run.res.F]), JSON.stringify([again.run.res.S, again.run.res.F]), 'deterministic');
  const flat = levelWith(P(), { ...O, funding: true });
  eq(days(flat.run), days(off.run), 'the funding flag alone leaves materials out');
  const big = levelWith(withMat(1000, []), { ...O, materials: true });
  eq(days(big.run), days(off.run), 'plenty of stock changes nothing');
});

await t('a material set (kit) draws every member: the scarce member holds the activity back', () => {
  const p = base();
  let mm = M.emptyMaterials();
  for (const [code, open] of [['CEM', 100], ['SND', 500]]) mm = M.addMaterial(mm, { code, name: code, opening: open }).model;
  const [cem, snd] = mm.materials.map(m => m.id);
  mm = M.sets.add(mm, { code: 'KIT' }).model; const kit = mm.sets[0].id;
  for (const m of [cem, snd]) mm = M.setMember(mm, 'sets', kit, m, true);
  for (const [a, q] of [['A', 70], ['B', 50]]) mm = M.addEntry(mm, { mat: kit, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model; // each member gets qty
  mm = M.addDelivery(mm, { mat: cem, date: '2024-01-08', qty: 100 }).model;
  const P = { ...p, ext: { ...(p.ext || {}), F59: mm } };
  eq(limitsForEngine([], headless(P, { custom: true }).api, { materials: true }).map(l => l.id), ['stock:CEM', 'stock:SND'], 'one limit per member');
  eq(days(levelWith(P, { ...O, materials: true }).run), '2024-01-01 2024-01-08 2024-01-01', 'CEM (100) runs short for B, SND (500) does not');
});

await t('a balance never replenished is a warning, never a hang or a silent overdraw', () => {
  const on = levelWith(withMat(100, []), { ...O, materials: true });
  eq(days(on.run), '2024-01-01 2024-01-01 2024-01-01', 'B and C start at their logic start');
  eq(on.run.limitWarnings.map(w => [w.act, w.limit]), [['B', 'stock:CEM'], ['C', 'stock:CEM']], 'one warning per start that cannot be supplied');
  eq(on.r.status, 'ok', 'the run still finishes');
  ok(on.r.warnings === 2, 'the run record counts them: ' + on.r.warnings);
});

await t('funding inside the leveller: expense stays within the cumulative funding', () => {
  const P = () => withFunds([['2024-01-01', 100], ['2024-01-15', 100]]);
  const off = levelWith(P(), O);
  eq(days(off.run), '2024-01-01 2024-01-01 2024-01-01', 'OFF: all Monday 1 Jan');
  const on = levelWith(P(), { ...O, funding: true });
  eq(days(on.run), '2024-01-01 2024-01-15 2024-01-01', 'ON: A Mon 1, B (110 > 100) Mon 15, C (90) Mon 1');
  eq([on.run.rows.get('B').delay.kind, on.run.rows.get('B').delay.resource], ['limit', 'funds'], 'B delay reason: kind limit, names the funding');
  const late = levelWith(withFunds([['2024-01-08', 200]]), { ...O, funding: true });
  eq(days(late.run), '2024-01-08 2024-01-08 2024-01-08', 'nothing starts before the first funding');
  const over = levelWith(withFunds([['2024-01-01', 100]]), { ...O, funding: true });
  eq(over.run.limitWarnings.map(w => w.act), ['B', 'C'], 'expense beyond all funding warns');
  const both = levelWith(P(), { ...O, funding: true, materials: true });
  eq(days(both.run), days(on.run), 'a project with no F59 data levels the same with both flags');
});
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
