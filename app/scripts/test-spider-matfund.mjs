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
// ASSUMED (no Spider specification): the whole quantity / cost is drawn at the activity START (as the F18 limits, scripts/test-spider-rsc.mjs 6i); supply made by an activity
// (a negative F59 quantity, a negative cost on a funding component) is credited at its FINISH and only to starts at or after it; a cost centre has no cap source and is not levelled.
//
// Usage: node scripts/test-spider-matfund.mjs
import * as SP from '../src/io/spider.js';
import { build, act, link, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { limitsForEngine } from '../src/workspace/logic/limitUse.js';
import { normalizeRcsOptions, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import { resolvedItems } from '../src/workspace/logic/calcReport.js';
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
  eq([on.r.limitWarnings.length, Array.isArray(on.r.warnings)], [2, true], 'the run record keeps the warning keys as an array and lists the limit warnings');
  eq(resolvedItems({ aborts: [], warnings: [], items: [] }, on.r) && 'ok', 'ok', 'F10 reads the record without throwing');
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

// P (8 h) is followed by C (FS); D has no logic. P makes the supply (-100), C and D draw 50 each; CAL 8 h Mon-Fri, Mon 2024-01-01.
const supplyBase = () => SP.spiderToProject(build({ acts: [act('P', 8), act('C', 8), act('D', 8)], links: [link('P', 'C')] })).project;
const dd = (run) => ['P', 'C', 'D'].map(c => iso(run.rows.get(c).S).slice(0, 10)).join(' ');
await t('supply made by an activity: a consumer waits until the supplier has finished, no false warning', () => {
  const p = supplyBase();
  let mm = M.addMaterial(M.emptyMaterials(), { code: 'CEM', name: 'Cement', opening: 0 }).model;
  const id = mm.materials[0].id;
  for (const [a, q] of [['P', -100], ['C', 50], ['D', 50]]) mm = M.addEntry(mm, { mat: id, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model;
  const P = { ...p, ext: { ...(p.ext || {}), F59: mm } };
  eq(dd(levelWith(P, O).run), '2024-01-01 2024-01-02 2024-01-01', 'OFF: P and D Monday, C Tuesday (FS)');
  const on = levelWith(P, { ...O, materials: true });
  eq(dd(on.run), '2024-01-01 2024-01-02 2024-01-02', 'ON: C after P (logic), D waits for the supplier to finish: Tuesday');
  eq(on.run.limitWarnings, [], 'the supply is credited: no "never replenished" warning');
  eq(on.run.rows.get('D').delay.kind, 'limit', 'D delay reason: the stock');
});

await t('funding made by an activity: a negative cost on a funding component is the supply', () => {
  const p = supplyBase();
  let cm = C.seedModel(p); const f = C.addComponent(cm, { code: 'FND', name: 'Funding', funding: true }); cm = f.model;
  for (const [a, v, comp] of [['P', -100, f.id], ['C', 40, 'FX'], ['D', 50, 'FX']]) cm = C.addEntry(cm, { kind: 'activity', comp, obj: a, fix: v }).model;
  const P = { ...p, ext: { ...(p.ext || {}), F32: cm } };
  eq(limitsForEngine([], headless(P, { custom: true }).api, { funding: true }).map(l => [l.id, l.use]), [["funds", { C: 40, D: 50, P: -100 }]], 'the funding activity is a credit in the funds limit');
  const on = levelWith(P, { ...O, funding: true });
  eq(dd(on.run), '2024-01-01 2024-01-02 2024-01-02', 'ON: C after P (logic), D waits for the funding activity to finish (-100 + 40 + 50 <= 0): Tuesday');
  eq(on.run.limitWarnings, [], 'no warning');
  const none = levelWith(withFunds([]), { ...O, funding: true });
  eq(none.run.limitWarnings.map(w => w.limit), ['funds', 'funds', 'funds'], 'expense with no funding source at all warns, the switch is never a silent no-op');
});

await t('materials and funding on together: an unreplenished stock warns and the funding limit still delays', () => {
  const p = withFunds([['2024-01-01', 100], ['2024-01-15', 100]]);
  let mm = M.addMaterial(M.emptyMaterials(), { code: 'CEM', name: 'Cement', opening: 100 }).model;
  for (const [a, q] of [['A', 70], ['B', 50], ['C', 20]]) mm = M.addEntry(mm, { mat: mm.materials[0].id, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model;
  const P = { ...p, ext: { ...p.ext, F59: mm } };
  const both = levelWith(P, { ...O, materials: true, funding: true });
  eq(days(both.run), '2024-01-01 2024-01-15 2024-01-01', 'B still waits for tranche 2 (60 + 50 > 100) although its stock warns');
  eq(both.run.limitWarnings.map(w => [w.act, w.limit]), [['B', 'stock:CEM'], ['C', 'stock:CEM']], 'only the stock warns (70 + 50 + 20 > 100)');
});

await t('F18 / F10: a run with limit warnings and a clean one are comparable', () => {
  const bad = levelWith(withMat(100, []), { ...O, materials: true }).r;
  eq(Array.isArray(bad.warnings), true, 'warnings stays the array of keys');
  eq(resolvedItems(bad, { aborts: [], warnings: [], items: [] }), [], 'resolvedItems(prev, cur) with the warned run first');
});

await t('Previous version, version still loading: Cancel ends the run', async () => {
  const h = headless(base(), { custom: true }); let got = null, n = 0;
  const c = startLevel(h.api, { method: 'previous', previousVersion: 3 }, { onDone: (x) => { got = x; n++; } });
  eq(c.mode, 'pending', 'pending while the version loads');
  c.cancel();
  await new Promise(r => setTimeout(r, 30));
  eq([n, got && got.status, got && got.cancelled], [1, 'aborted', true], 'onDone called once with an aborted, cancelled run');
});
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
