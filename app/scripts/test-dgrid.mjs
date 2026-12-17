// SCH-002 on the day grid, wired to the app (parity/w4-dgrid): the F19 record (direction backward + target finish, ASAP / ALAP) becomes solveCPM options, the Gantt data (displayData)
// shows res.placed, the Why / delay column reads 'ALAP; N days' (Spider probe CPM21_ALAP text), the F19 result rows and the virtual 00Fin row come from the same placed plan.
// Hand-computed on a 7-day calendar (day 0 = 2024-01-01): A 2 d, B 1 d (parallel), C 1 d after A.
//   ASAP: A 0-2, B 0-1, C 2-3, finish 3. ALAP: B placed at its late start 2 (slid 2 days), A and C stay. Backward to the end of 2024-01-06 (target day 6): A 3-5, B 3-4, C 5-6.
// ASSUMED (no probe or document): the target is the END of the chosen day; backward + ALAP = ALAP; the 00Fin row text; the four restoreBroken modes have no separate effect on the day grid.
//
// Usage: node scripts/test-dgrid.mjs
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import { dayGridOpts, dayGridPlan, targetDay, alapText } from '../src/workspace/logic/dayGridCalc.js';
import { RESTORE_MODES, normalizeCalcOptions, CALC_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { reasonText } from '../src/workspace/logic/whyReason.js';
import c04 from '../src/i18n/ws/c04.json' with { type: 'json' };
import c03 from '../src/i18n/ws/c03.json' with { type: 'json' };

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const g = JSON.stringify(a), w = JSON.stringify(b); ok(g === w, m + (g === w ? '' : `  [got ${g}, want ${w}]`)); };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const src = (f) => JSON.stringify(fileURLToPath(new URL('../src/state/' + f, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export { whyActions } from ${src('whyView.js')};\n` }), E = kit.E;
const H = 60;
const proj = (f19) => ({ key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', ...(f19 ? { ext: { F19: f19 } } : {}),
  activities: [{ id: 'A', dur: 2 }, { id: 'B', dur: 1 }, { id: 'C', dur: 1, preds: [{ id: 'A', type: 'FS', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a })) });
const START = '2024-01-01';

await t('F19 record to solver options: nothing asked = no options and no plan', () => {
  eq(dayGridOpts(proj(), START), null, 'no F19 record');
  eq(dayGridOpts(proj({ direction: 'forward', asap: 'asap', restoreBroken: 'all' }), START), null, 'forward + ASAP (and any restoreBroken) asks for nothing');
  eq(dayGridPlan(proj({ restoreBroken: 'exceptInProgress' }), START), null, 'restoreBroken alone: no placed plan');
  eq(dayGridOpts(proj({ asap: 'alap' }), START), { asap: 'alap' }, 'ALAP');
  eq(dayGridOpts(proj({ direction: 'backward' }), START), { direction: 'backward' }, 'backward without a target');
  eq(targetDay(START, '2024-01-06T17:00'), 6, 'target = END of the chosen day: index 5 + 1');
  eq(dayGridOpts(proj({ direction: 'backward', targetFinish: '2024-01-06T17:00' }), START), { direction: 'backward', targetFinish: 6 }, 'backward + target');
  eq(dayGridOpts(proj({ direction: 'backward', targetFinish: 'nonsense' }), START), { direction: 'backward' }, 'an unreadable target is ignored');
});

await t('ALAP: B placed at its late start, 2 days slid, text "ALAP; 2 days"; the ASAP network stays', () => {
  const g = dayGridPlan(proj({ asap: 'alap' }), START);
  eq([g.placed.S.A, g.placed.S.B, g.placed.S.C, g.placed.makespan], [0, 2, 2, 3], 'placed A 0, B 2, C 2, finish 3');
  eq([g.res.S.B, g.res.TF.B], [0, 2], 'ASAP S of B stays 0, float 2');
  eq([...g.delays], [['B', 2]], 'only B slid');
  eq(g.rows.map(r => [r.id, r.asapS, r.S, r.text]), [['A', 0, 0, ''], ['B', 0, 2, 'ALAP; 2 days'], ['C', 2, 2, '']], 'result rows');
  eq(alapText(2), 'ALAP; 2 days', 'text helper');
  eq([g.fin.code, g.fin.asapS, g.fin.S, g.fin.text], ['00Fin', 3, 3, ''], '00Fin: the finish does not move under ALAP, no text');
  ok(!!g.placed.usage && !!g.placed.overloads, 'placed carries usage / overloads of the placed dates');
  const p = proj({ asap: 'alap' }); ok(dayGridPlan(p, START) === dayGridPlan(p, START), 'cached per project object');
});

await t('backward from a target finish: the project starts late, 00Fin held to the target', () => {
  const g = dayGridPlan(proj({ direction: 'backward', targetFinish: '2024-01-06T17:00' }), START);
  eq([g.placed.S.A, g.placed.S.B, g.placed.S.C, g.placed.makespan], [3, 3, 5, 6], 'A 3-5, B 3-4, C 5-6, finish 6');
  eq([g.fin.asapS, g.fin.S, g.fin.target, g.fin.text], [3, 6, 6, 'Target finish; 3 days'], '00Fin: forward finish 3, held to 6, text names the 3 days (ASSUMED)');
  eq(g.delays.size, 0, 'no per-activity ALAP text without the ALAP flag');
  eq(dayGridPlan(proj({ direction: 'backward' }), START).placed.S.A, 0, 'backward without a target: start stays at the data date');
});

await t('the app: displayData shows the placed dates, the baseline stays ASAP', () => {
  const dd0 = kit.makeApp(proj()).displayData();
  eq([dd0.S.B, dd0.makespan, !!dd0.placedPlan], [0, 3, false], 'default: ASAP dates, no placed plan');
  const app = kit.makeApp(proj({ asap: 'alap' })), dd = app.displayData();
  eq([dd.S.A, dd.S.B, dd.F.B, dd.makespan, dd.kind, !!dd.placedPlan], [0, 2, 3, 3, 'cpm', true], 'ALAP: B bar at 2-3');
  eq([app.baseline.S.B, app.baseline.makespan], [0, 3], 'the baseline (floats, critical path) is the ASAP network');
  const ddb = kit.makeApp(proj({ direction: 'backward', targetFinish: '2024-01-06T17:00' })).displayData();
  eq([ddb.S.A, ddb.S.C, ddb.makespan], [3, 5, 6], 'backward: project 3-6');
});

await t('the Why / delay column: ALAP text per slid activity', async () => {
  const mk = (f) => { const a = kit.makeApp(proj(f)); Object.assign(a, kit.whyActions); return a; };
  const app = mk({ asap: 'alap' });
  app.whyReasons(); for (let i = 0; i < 40 && !app.whyReady(); i++) await new Promise(r => setTimeout(r, 50)); // the trace maths loads on first use
  const w = app.whyReasons();
  ok(!!w, 'reasons loaded');
  eq([w.byId.get('B'), reasonText(w.byId.get('B'))], [{ kind: 'alap', days: 2 }, 'ALAP; 2 days'], 'B reads ALAP; 2 days');
  ok(w.byId.get('A').kind !== 'alap' && w.byId.get('C').kind !== 'alap', 'A and C are not ALAP');
  eq(w.counts.alap, 1, 'one ALAP in the counts');
  const w2 = mk().whyReasons();
  ok(!w2 || ![...w2.byId.values()].some(r => r.kind === 'alap'), 'ASAP: no ALAP reason');
});

await t('restoreBroken: the four modes in the PRD order, kept by the record, same day-grid dates', () => {
  eq(RESTORE_MODES.map(m => m.v), ['all', 'exceptInProgress', 'inProgress', 'none'], 'All / Except in-progress / In-progress only / None');
  for (const m of RESTORE_MODES) eq(normalizeCalcOptions({ restoreBroken: m.v }).restoreBroken, m.v, 'record keeps ' + m.v);
  const base = JSON.stringify(kit.makeApp(proj()).displayData().S);
  eq(RESTORE_MODES.map(m => JSON.stringify(kit.makeApp(proj({ restoreBroken: m.v })).displayData().S) === base), [true, true, true, true], 'every mode: the same day-grid dates');
  eq([CALC_SUPPORT.direction.backward, CALC_SUPPORT.asap.alap], ['yes', 'yes'], 'support table');
});

await t('i18n: every new ws.opts row exists in en and id, placeholders match', () => {
  const keys = ['not_p6', 'target_note_day', 'restore_note', 'restore_note_day', 'dg_title', 'dg_head_bwd', 'dg_head_alap', 'dg_stale', 'dg_act', 'dg_asap', 'dg_start', 'dg_fin', 'dg_float', 'dg_delay'].map(k => 'ws.opts.' + k);
  eq(keys.filter(k => !c04.en[k] || !c04.id[k]), [], 'all keys in en and id');
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  eq(keys.filter(k => ph(c04.en[k]) !== ph(c04.id[k])), [], 'placeholders match');
  eq(['ws.f53.r_alap'].filter(k => !c03.en[k] || !c03.id[k]), [], 'F53 ALAP badge / filter label in en and id');
  eq(ph(c03.en['ws.f53.reasons_hint']), ph(c03.id['ws.f53.reasons_hint']), 'F53 hint placeholders match (incl. the ALAP part)');
});

console.log(fails ? `\n✗ dgrid suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ dgrid suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
