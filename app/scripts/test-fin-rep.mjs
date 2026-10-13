// Finish wave, agent fin-rep (14 Oct 2026): three switches whose DEFAULT keeps today's output byte for byte.
//   S-02  General Report: USERFIELDS applied (number user fields spread over the periods)  - env.spendUserFields / window checkbox
//   S-04  Risk > Set project values: which fields Monte Carlo may write (allowlist: dur | durcost | any)
//   T-07  F01 Data page: relative priority feeds the AIRL priority list, target dates give a variance row (ext.F01.useRelTarget)
// Synthetic data, hand-computed. Usage: node scripts/test-fin-rep.mjs
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

import '../src/i18n/ws/register.js';
const E = await import('../src/engine/engine.js');
const chain = (more = {}) => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds, m = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', wbs: 'Ph1', ...m });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R', name: 'Crew', cap: 1, rate: 800 }],
    activities: [mk('A', 5, [], { req: { R: 1 } }), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }]), mk('D', 5, [])],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'GBP', ...more };
};
const renv = (extra = {}) => ({ E, project: chain(), startDate: '2024-07-15', now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', role: 'planner', ...extra });

// ------------------------------------------------------------------------------------------------ S-02
await t('S-02 USERFIELDS: off by default, applied behind the switch', async () => {
  const G = await import('../src/workspace/logic/generalReport.js');
  const { docTable } = await import('../src/workspace/logic/docSheets.js');
  const def = { ...G.defaults(), unit: 'DAY', common: ['DurSum'], delBlankCol: true };
  eq(def.userFields, false, 'the switch is off in the window defaults');
  eq(G.KEPT, [], 'nothing is "kept, not applied" any more: USERFIELDS has a switch');
  ok(!G.scriptLines(def, chain()).join('\n').includes('USERFIELDS'), 'off: the script is the one it always was');
  ok(!G.scriptLines({ ...def, userFields: true }, chain()).join('\n').includes('USERFIELDS'), 'on but no number user field: the script (like the checkbox) leaves it out');
  const F49s = { fields: [{ code: 'UF1', type: 'number' }], values: {}, renames: {} };
  ok(G.scriptLines({ ...def, userFields: true }, chain({ ext: { F49: F49s } })).some(l => /USERFIELDS : Y/.test(l)), 'on with a number user field: the script says USERFIELDS : Y');
  const F49 = { fields: [{ code: 'UF1', name: 'Budget', type: 'number', sumToPhase: 'sum' }, { code: 'UF2', name: 'Score', type: 'number', sumToPhase: '' }, { code: 'UT', name: 'Note', type: 'text' }],
    values: { A: { UF1: 10, UF2: 3, UT: 'x' }, B: { UF1: 4 } }, renames: {} };
  const withUf = chain({ ext: { F49 } });
  const plain = G.buildReport(def, renv({ project: chain() })), off = G.buildReport(def, renv({ project: withUf }));
  ok(plain.ok && off.ok, 'reports build');
  eq(docTable(off.doc), docTable(plain.doc), 'switch off: user fields in the project change nothing (byte-identical table)');
  eq(off.warnings, [], 'switch off, USERFIELDS not asked: no warning');
  const on = G.buildReport({ ...def, userFields: true }, renv({ project: withUf, spendUserFields: true }));
  ok(on.ok, 'switch on builds' + (on.ok ? '' : ': ' + on.error));
  const tb = docTable(on.doc), col = (c) => tb.cols.indexOf(c), row = (name) => tb.rows.find(r => r[1] === name);
  ok(col('_07_15_24_UF1') > 1 && col('_07_15_24_UF2') > 1, 'one column per number user field and period, named like the other fields');
  ok(!tb.cols.some(c => /_UT$/.test(c)), 'a text user field has no column');
  const a = row('Act A'), b = row('Act B'), ph = tb.rows.find(r => r[1] === 'Ph1' || r[0] === 'Ph1');
  eq([a[col('_07_15_24_UF1')], a[col('_07_19_24_UF1')]], [2, 2], 'activity A: 10 spread over its 5 days = 2 a day');
  eq([a[col('_07_15_24_UF2')], b[col('_07_20_24_UF1')]], [0.6, 1], 'A UF2 3 over 5 days = 0.6; B 4 over 4 days = 1');
  ok(ph && ph[col('_07_15_24_UF1')] === 2 && ph[col('_07_20_24_UF1')] === 1, 'a phase row adds the activities when the field rolls up by sum');
  ok(ph && ph[col('_07_15_24_UF2')] === '', 'a field without a roll-up leaves the phase row blank');
  eq(on.warnings, [], 'switch on: no "not applied" warning');
  const noNum = G.buildReport({ ...def, userFields: true }, renv({ project: chain({ ext: { F49: { fields: [{ code: 'UT', type: 'text' }], values: {}, renames: {} } } }), spendUserFields: true }));
  ok(noNum.ok && !noNum.script.includes('USERFIELDS') && noNum.warnings.length === 0, 'no number user field in the project: the report is the plain one, no stray warning');
  // a script alone still behaves as before (USERFIELDS : Y kept and warned): test-cmd-regb.mjs
});

// ------------------------------------------------------------------------------------------------ S-04
await t('S-04 Monte Carlo write allowlist: durations by default, costs and any numeric field behind the switch', async () => {
  const R = await import('../src/workspace/logic/riskResults.js');
  const run = { at: '2026-01-14T10:00:00.000Z', iterations: 1000, p: { 50: 13, 80: 15 }, cost: { 80: 4300 }, inputs: { settings: {}, inputs: { A: { o: 4, ml: 5, p: 9, dist: 'tri' }, B: { o: 3, ml: 4, p: 6, dist: 'tri' } } } };
  const base = chain();
  base.activities[0] = { ...base.activities[0], fixedCost: 100 };
  const pr = { ...base, ext: { F66: { runs: [run], trends: [] } } };
  eq(R.WRITE_MODES, ['dur', 'durcost', 'any'], 'three modes');
  eq(R.writeModeOf(pr), 'dur', 'default = today: durations only');
  eq(R.writeModeOf({ ...pr, ext: { F66: { runs: [], write: 'bogus' } } }), 'dur', 'an unknown stored value falls back to durations');
  eq(R.ALLOW, { dur: ['duration'], durcost: ['duration', 'cost'], any: ['duration', 'cost', 'volume', 'productivity'] }, 'the allowlists');
  const d0 = R.applyValues(pr, run, 80);
  eq(d0.changed.map(c => [c.id, c.from, c.to]), [['A', 5, 7], ['B', 4, 5]], 'default: the same durations as before');
  eq(d0.project.activities.find(a => a.id === 'A').fixedCost, 100, 'default: no cost is written');
  eq(d0.costChanged || [], [], 'default: nothing in the cost list');
  const dc = R.applyValues(R.setWriteMode(pr, 'durcost'), run, 80);
  eq(dc.changed.map(c => [c.id, c.to]), [['A', 7], ['B', 5]], 'durations and costs: durations as before');
  eq(dc.project.activities.find(a => a.id === 'A').fixedCost, 140, 'a fixed cost follows the duration (100 x 7 / 5)');
  eq(dc.costChanged.map(c => [c.id, c.from, c.to]), [['A', 100, 140]], 'only an activity that has a fixed cost');
  eq(dc.project.activities.find(a => a.id === 'B').fixedCost, undefined, 'an activity without one gets none');
  eq(R.applyValues(R.setWriteMode(pr, 'any'), run, 80).project.activities.find(a => a.id === 'A').fixedCost, 140, 'any numeric field: everything the run can supply (volume and productivity are not sampled, so nothing for them)');
  eq(R.setWriteMode(pr, 'nonsense').ext.F66.write, 'dur', 'setWriteMode validates');
  eq(R.setWriteMode(pr, 'durcost').ext.F66.runs.length, 1, 'the stored runs are kept');
  // the Monte Carlo window's own Set values button goes through the same function
  const MC = await import('../src/workspace/logic/mcSetup.js');
  const direct = MC.setProjectValues(R.setWriteMode(pr, 'durcost'), MC.setupOf(pr), 80, run.inputs.inputs);
  eq(direct.project.activities.find(a => a.id === 'A').fixedCost, 140, 'mcSetup.setProjectValues honours the same setting');
  const act = R.setWriteMode({ ...pr, activities: pr.activities.map(x => (x.id === 'A' ? { ...x, status: 'Active', remain: 2 } : x)) }, 'durcost');
  eq(MC.setProjectValues(act, MC.setupOf(act), 80, run.inputs.inputs).project.activities.find(x => x.id === 'A').fixedCost, 200, 'an Active activity keeps the cost of the part done: 100 x (5 - 2 + 7) / 5');
  eq(MC.setProjectValues(pr, MC.setupOf(pr), 80, run.inputs.inputs).project.activities.find(a => a.id === 'A').fixedCost, 100, '... and writes no cost without it');
});

// ------------------------------------------------------------------------------------------------ T-07
await t('T-07 relative priority and target dates: off by default, opt-in behind ext.F01.useRelTarget', async () => {
  const O = await import('../src/workspace/logic/engineOptions.js');
  const { calcMoreOf } = await import('../src/workspace/logic/activityCalc.js');
  const mk = (id, m = {}) => ({ id, name: id, dur: 3, preds: [], req: { R: 1 }, crash: null, cal: 'all7', wbs: 'Ph1', ...m });
  const two = (relY, ext) => { const p = chain({ ext }); p.activities = [mk('X'), mk('Y', relY ? { relPriority: relY } : {})]; return p; };
  eq(O.useRelTarget(two(5)), false, 'default: off');
  eq(O.useRelTarget(two(5, { F01: { useRelTarget: true } })), true, 'on when stored');
  eq(O.useRelTarget(two(5, { F01: { useRelTarget: 'yes' } })), false, 'only true counts');
  eq(O.engineOptionsOn(two(5)), false, 'off: the levelling takes the order it is given');
  eq(O.engineOptionsOn(two(0, { F01: { useRelTarget: true } })), false, 'on but no activity has a relative priority: nothing changes');
  eq(O.engineOptionsOn(two(5, { F01: { useRelTarget: true } })), true, 'on with a relative priority: the priority list is used');
  const pm = O.readEngineOptions(two(5, { F01: { useRelTarget: true } })).priorityModel;
  eq([pm.on, pm.relative, pm.effective, pm.phase], [true, true, false, false], 'only the relative part is switched on');
  const start = (p) => { const r = O.levelWithOptions(E, p, ['X', 'Y']); return [r.S.X, r.S.Y]; };
  eq(start(two(5)), [0, 3], 'off: X first (given order), Y waits for the one crew');
  eq(start(two(5, { F01: { useRelTarget: true } })), [3, 0], 'on: the activity with the higher relative priority goes first');
  eq(start(two(0, { F01: { useRelTarget: true } })), [0, 3], 'on, no relative priority: the given order');
  // target dates -> variance rows on the Calculated data page
  const P = chain(); P.activities = P.activities.map(a => (a.id === 'A' ? { ...a, targetStart: 0, targetFin: 4 } : a.id === 'B' ? { ...a, targetFin: 9 } : a)); // A: target 0..3 (finish exclusive 4), B: target finish day 8
  const cpm = E.solveCPM(P), keys = (rows) => rows.map(r => r.key);
  ok(!keys(calcMoreOf(P, 'A', {})).some(k => /^tgt/.test(k)), 'off: the Calculated data page has no variance row');
  const rows = calcMoreOf(P, 'A', { cpm, useTargets: true }), by = (id, o) => Object.fromEntries(calcMoreOf(P, id, o).filter(r => /^tgt/.test(r.key)).map(r => [r.key, r.text]));
  eq(by('A', { cpm, useTargets: true }), { tgtStartVar: '0 d', tgtFinVar: '+1 d' }, 'A starts on its target and finishes 1 day late (5-day duration, 4-day target)');
  eq(by('B', { cpm, useTargets: true }), { tgtStartVar: '—', tgtFinVar: '0 d' }, 'B: no target start; finish on target (starts day 5, 4 days = last day 8)');
  eq(by('C', { cpm, useTargets: true }), { tgtStartVar: '—', tgtFinVar: '—' }, 'no target, no variance');
  ok(rows.length > 0, 'rows built');
  const early = chain(); early.activities = early.activities.map(a => (a.id === 'A' ? { ...a, targetFin: 8 } : a));
  eq(calcMoreOf(early, 'A', { cpm: E.solveCPM(early), useTargets: true }).find(r => r.key === 'tgtFinVar').text, '-3 d', 'early is negative');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
