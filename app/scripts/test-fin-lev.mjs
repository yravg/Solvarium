// Finish-wave items L-04 (Adjustable flag column vs F19 exclude list), L-07 (update baseline comparison after calculation) and L-13 (Verify the teams).
// Pure logic, synthetic data only (day-grid tiny project, synthetic Spider JSON). Every default stays what it was: the options are off / 'list' unless a record says otherwise.
// Usage: node scripts/test-fin-lev.mjs
import * as E from '../src/engine/engine.js';
import * as SPI from '../src/io/spider.js';
import { loadKit } from './agent-harness.mjs';
import { workspaceActions } from '../src/state/workspace.js';
import { makeApi } from '../src/workspace/api.js';
import { runCommand, planOnScreen } from '../src/workspace/logic/calcCommands.js';
import { normalizeCalcOptions, CALC_DEFAULTS } from '../src/workspace/logic/calcOptions.js';
import { dayAdjust, adjustSkip, adjustSourceOf, setAdjustable, alignAdjust } from '../src/workspace/logic/dayAdjust.js';
import { propsOf, applyProps } from '../src/workspace/logic/activityProps.js';
import { baselineOf, snapshotPlan, clearBaseline, compareBaseline, updateBaselineOn, BASE_KEY } from '../src/workspace/logic/calcBaseline.js';
import { verifyTeams } from '../src/workspace/logic/teamVerify.js';
import { teamsForEngine } from '../src/workspace/logic/crews.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import c04 from '../src/i18n/ws/c04.json' with { type: 'json' };
import c01 from '../src/i18n/ws/c01.json' with { type: 'json' };
import { build as sbuild, act as sact } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const g = JSON.stringify(a), w = JSON.stringify(b); ok(g === w, m + (g === w ? '' : `  [got ${g}, want ${w}]`)); };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const i18n = (keys, m, c = c04) => { eq(keys.filter(k => !c.en[k] || !c.id[k]), [], m + ': keys in en and id'); eq(keys.filter(k => c.en[k] && c.id[k] && ph(c.en[k]) !== ph(c.id[k])), [], m + ': placeholders match'); };

const kit = await loadKit({});
const headless = (project) => {
  const app = kit.makeApp(project, {});
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};
const H = 40, wk5 = [1, 1, 1, 1, 1, 0, 0];
const tiny = (f19) => ({
  key: 'custom', name: 'tiny', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, H) },
  resources: [{ id: 'R', name: 'Crew R', cap: 3, rate: 100 }],
  activities: [
    { id: 'S', name: 'Start', dur: 0, preds: [], req: {}, cal: 'wd5' },
    { id: 'A', name: 'Alpha', dur: 5, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: { R: 2 }, cal: 'wd5' },
    { id: 'B', name: 'Beta', dur: 5, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: { R: 2 }, cal: 'wd5' },
    { id: 'F', name: 'Finish', dur: 0, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
  ],
  dayCost: 1000, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...(f19 ? { ext: { F19: f19 } } : {}),
});

await t('L-04 defaults: the record keeps source "list" and the baseline option off', () => {
  eq([CALC_DEFAULTS.adjustSource, CALC_DEFAULTS.updateBaseline], ['list', false], 'defaults');
  eq([normalizeCalcOptions({}).adjustSource, normalizeCalcOptions({ adjustSource: 'x' }).adjustSource, normalizeCalcOptions({ adjustSource: 'flag' }).adjustSource], ['list', 'list', 'flag'], 'only "flag" switches the source');
  eq([normalizeCalcOptions({ updateBaseline: 'yes' }).updateBaseline, normalizeCalcOptions({ updateBaseline: true }).updateBaseline], [false, true], 'only true switches the baseline option');
});

// X (stored 1 d) follows P (FS) and finishes with Q (FF): window 3 d, as in test-ui-l
const adj = (f19, flags = {}) => ({
  unit: 'wd', horizon: 40, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, 40) }, resources: [], startDate: '2024-01-01', ext: { F19: f19 },
  activities: [{ id: 'P', dur: 2 }, { id: 'Q', dur: 5 }, { id: 'X', dur: 1, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }], ...flags }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a })),
});
await t('L-04 flag column: source "flag" reads activity.adjustable, source "list" ignores it', () => {
  const on = { adjustDurations: true }, flag = { ...on, adjustSource: 'flag' };
  eq(adjustSourceOf({}), 'list', 'default source list');
  eq([...adjustSkip(adj(on, { adjustable: false }), on)], [], 'list source: a flag alone leaves nothing out');
  eq([...adjustSkip(adj(flag, { adjustable: false }), flag)], ['X'], 'flag source: adjustable false is left out');
  const flagList = { ...flag, adjustExclude: ['X'] };
  eq([...adjustSkip(adj(flagList), flagList)], [], 'flag source: the list is ignored');
  eq(dayAdjust(adj(on, { adjustable: false })).durOverride, { X: 3 }, 'list source + flag: X still adjusts (byte-identical to before)');
  eq(dayAdjust(adj(flag, { adjustable: false })).rows, [], 'flag source + flag false: X left alone');
  eq(dayAdjust(adj(flag)).durOverride, { X: 3 }, 'flag source, no flag: X adjusts (a missing flag = adjustable)');
});
await t('L-04 setAdjustable / alignAdjust keep both stores in step', () => {
  const xOf = (p) => p.activities.find(a => a.id === 'X');
  let p = setAdjustable(adj({ adjustDurations: true }), 'X', false);
  eq([xOf(p).adjustable, p.ext.F19.adjustExclude], [false, ['X']], 'off: flag false and X on the list');
  p = setAdjustable(p, 'X', true);
  eq([xOf(p).adjustable, p.ext.F19.adjustExclude, 'adjustable' in xOf(p)], [undefined, [], false], 'on: flag removed, list emptied');
  const q = setAdjustable(adj({}), 'X', false, { list: false });
  eq([xOf(q).adjustable, q.ext.F19.adjustExclude], [false, undefined], 'list: false leaves the F19 list alone');
  const base = adj({}), same = alignAdjust(base, { adjustSource: 'list', adjustExclude: [] });
  ok(same.project === base, 'nothing to align: same project object');
  eq(alignAdjust(q, { adjustSource: 'flag', adjustExclude: [] }).rec.adjustExclude, ['X'], 'flag mode: the list becomes the flagged ids');
  const l = alignAdjust(adj({}), { adjustSource: 'list', adjustExclude: ['X'] });
  eq(xOf(l.project).adjustable, false, 'list mode: the flag follows the list');
  eq('adjustable' in xOf(alignAdjust(l.project, { adjustSource: 'list', adjustExclude: [] }).project), false, 'list mode: list emptied, flag removed');
});
await t('L-04 F01 form: Adjustable checkbox round-trips through propsOf / applyProps', () => {
  const xOf = (p) => p.activities.find(a => a.id === 'X'), p = adj({ adjustDurations: true });
  eq(propsOf(p, 'X').adjustable, true, 'no flag: adjustable true');
  const r = applyProps(p, 'X', { ...propsOf(p, 'X'), adjustable: false });
  eq([xOf(r.project).adjustable, r.project.ext.F19.adjustExclude], [false, ['X']], 'unticked: flag false, list has X');
  eq(propsOf(r.project, 'X').adjustable, false, 'the form reads it back');
  const back = applyProps(r.project, 'X', { ...propsOf(r.project, 'X'), adjustable: true });
  eq(['adjustable' in xOf(back.project), back.project.ext.F19.adjustExclude], [false, []], 'ticked again: flag removed, list emptied');
  const none = applyProps(p, 'X', propsOf(p, 'X'));
  ok(!none.changed || none.changed.length === 0, 'an untouched form changes nothing');
});
await t('L-04 i18n', () => {
  i18n(['adj_source', 'adj_source_list', 'adj_source_flag', 'adj_source_sub'].map(k => 'ws.opts.' + k), 'L-04 F19');
  i18n(['ws.f01.f_adjustable'], 'L-04 F01', c01);
});

await t('L-07 off by default: a calculation stores nothing', () => {
  const { app, api } = headless(tiny());
  eq([updateBaselineOn(app.project), baselineOf(app.project)], [false, null], 'option off, no baseline');
  eq(runCommand(api, 'cpm', {}).status, 'ok', 'CPM ok');
  eq(baselineOf(app.project), null, 'nothing stored');
});
await t('L-07 on: CPM and Level store the dates; a repeat of the same dates writes nothing', () => {
  const { app, api } = headless(tiny({ updateBaseline: true }));
  eq(runCommand(api, 'cpm', {}).status, 'ok', 'CPM ok');
  const b = baselineOf(app.project);
  ok(b && b.cmd === 'cpm' && b.S.A === 0 && b.F.A === 5, 'stored the CPM dates of A (0 -> 5)');
  eq(b.makespan, planOnScreen(app, 'cpm').plan.makespan, 'makespan = the plan on screen');
  const same = app.project;
  runCommand(api, 'cpm', {});
  ok(app.project === same, 'same dates: no new record (project object untouched)');
  eq(runCommand(api, 'level', {}).status, 'ok', 'Level ok');
  const b2 = baselineOf(app.project);
  eq([b2.cmd, b2.makespan > b.makespan], ['level', true], 'Level moved the finish: a new record (' + b2.makespan + ' > ' + b.makespan + ')');
});
await t('L-07 snapshotPlan / compareBaseline / clearBaseline', () => {
  eq(snapshotPlan(null), null, 'no plan: null');
  eq(snapshotPlan({ S: {}, F: {} }), null, 'empty plan: null');
  const rec = snapshotPlan({ S: { A: 0, B: 2, Z: NaN }, F: { A: 3, B: 4, Z: NaN }, makespan: 4 }, { cmd: 'cpm', engine: 'AIRL', startDate: '2024-01-01', at: '2024-01-01T00:00:00Z' });
  eq([rec.S, rec.F, rec.makespan], [{ A: 0, B: 2 }, { A: 3, B: 4 }, 4], 'non-finite dates dropped');
  const p0 = { activities: [{ id: 'A', name: 'Alpha' }, { id: 'B', name: 'Beta' }], ext: { [BASE_KEY]: rec } };
  ok(baselineOf(p0) === rec, 'baselineOf returns the record');
  eq(baselineOf({ ext: { [BASE_KEY]: { v: 2 } } }), null, 'unknown version: null');
  const cmp = compareBaseline(p0, { S: { A: 0, B: 5, C: 1 }, F: { A: 3, B: 7, C: 2 }, makespan: 7 }, '2024-01-01');
  eq([cmp.moved, cmp.added, cmp.removed, cmp.finishDelta], [1, 1, 0, 3], 'B moved, C new, finish +3');
  eq(cmp.rows, [{ id: 'B', name: 'Beta', dStart: 3, dFinish: 3 }], 'row: B +3/+3');
  const shifted = compareBaseline(p0, { S: { A: 1, B: 3 }, F: { A: 4, B: 5 }, makespan: 5 }, '2023-12-31');
  eq([shifted.moved, shifted.finishDelta], [0, 0], 'an earlier start date shifts the baseline: nothing moved');
  eq(compareBaseline({}, { S: {}, F: {} }, '').base, null, 'no baseline: base null');
  const cleared = clearBaseline(p0);
  eq([baselineOf(cleared), cleared.activities === p0.activities], [null, true], 'clear drops the record only');
  ok(clearBaseline(cleared) === cleared, 'clear again: same object');
});
await t('L-07 i18n', () => {
  i18n(['pf_base_none', 'pf_base_from', 'pf_base_clear', 'pf_base_cmp_hd', 'pf_base_summary', 'pf_base_nomove', 'pf_base_col_act', 'pf_base_col_ds', 'pf_base_col_df', 'pf_base_finish'].map(k => 'ws.rcs.' + k).concat(['ws.opts.base_update', 'ws.opts.base_update_sub']), 'L-07');
});

await t('L-13 verifyTeams: no teams, no run, ok with the teams read, unread without them', () => {
  const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
  const asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });
  const spj = sbuild({ acts: [sact('X', 16, { VolPlan: '60' })], over: { resources: [res('RX', 1), res('RY', 2)], assigns: [asg('X', 'RX', { TeamCode: 'T1' }), asg('X', 'RY', { TeamCode: 'T2' })], teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] } });
  const P = SPI.spiderToProject(spj).project;
  eq(verifyTeams({ activities: [{ id: 'A' }], resources: [] }, null).status, 'no-teams', 'a project without teams');
  eq(verifyTeams(P, null).status, 'no-run', 'teams but no run');
  const v = verifyTeams(P, runSpiderLevel(P, { teams: teamsForEngine(P) }));
  eq([v.status, v.read, v.checked, v.unread, v.problems], ['ok', true, 1, [], []], 'levelled with the teams: verifies ok, teams read');
  const w = verifyTeams(P, runSpiderLevel(P, {}));
  eq([w.read, w.status], [false, 'fail'], 'levelled without the teams: read false, not verified (no team booking)');
  eq(w.unread, ['X'], 'the activity with teams is named as unread');
  ok(w.problems.length <= 20, 'at most 20 problems listed');
});
await t('L-13 i18n', () => {
  i18n(['tm_verify', 'tm_verify_hd', 'tm_verify_run', 'tm_verify_ok', 'tm_verify_fail', 'tm_verify_no_teams', 'tm_verify_no_run', 'tm_verify_read', 'tm_verify_unread_run', 'tm_verify_problems', 'tm_verify_unread', 'tm_verify_checked', 'tm_rec'].map(k => 'ws.rcs.' + k), 'L-13');
});

console.log(fails ? `\n✗ fin-lev suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ fin-lev suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
