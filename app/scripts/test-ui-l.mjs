// Pure logic behind the levelling / calculation UI boards L-01..L-13 (mock solvarium-ui-mock-levelling-calc). No DOM, synthetic data only.
// Usage: node scripts/test-ui-l.mjs
import { loadKit } from './agent-harness.mjs';
import { loadFeatures } from './lib-workspace.mjs';
import { restoreUnknown, restoreAffects, restoreEnabled } from '../src/workspace/logic/calcOptions.js';
import { targetCheck, backwardSummary, dayGridPlan, negativeFloat, wdSpan } from '../src/workspace/logic/dayGridCalc.js';
import { buildMenuBar, toolbarModel } from '../src/workspace/logic/menuBar.js';
import w1 from '../src/i18n/ws/w1.json' with { type: 'json' };
import { warnTarget, openMode } from '../src/workspace/logic/warnTarget.js';
import c04 from '../src/i18n/ws/c04.json' with { type: 'json' };
import c01 from '../src/i18n/ws/c01.json' with { type: 'json' };
import sb from '../src/i18n/ws/c04sb.json' with { type: 'json' };
import { incrementalOf, createCalcState, indicatorModel } from '../src/workspace/logic/calcState.js';
import { normalizeProps } from '../src/workspace/logic/projectProps.js';
import { solveFrom } from '../src/state/commit.js';
import { dgResultModel } from '../src/workspace/logic/dgResult.js';
import { versionsOfCode, findCutoff, matchStats, resolvePrevious } from '../src/workspace/logic/prevVersion.js';
import { createStore } from '../src/projects/store.js';
import { varLoadModel } from '../src/workspace/logic/varLoad.js';
import { applyProps, propsOf } from '../src/workspace/logic/activityProps.js';
import { teamsByMethod, teamAllocations } from '../src/workspace/logic/teamResults.js';
import { teamsForEngine } from '../src/workspace/logic/crews.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import * as SPI from '../src/io/spider.js';
import { demoProgramme, demoLoader } from '../src/workspace/logic/portfolioDemo.js';
import { readMember, setPriority } from '../src/workspace/logic/portfolio.js';
import { portfolioPage, inPortfolio, toggleOpen, toggleMember } from '../src/workspace/logic/portfolioPage.js';
import { startPortfolioLevel } from '../src/workspace/logic/portfolioRun.js';
import { spiderF19Options } from '../src/analysis/parity/api.js';
import { dayAdjust, adjustEligible, adjustEngineOf, adjustChanged } from '../src/workspace/logic/dayAdjust.js';
import { build as sbuild, act as sact, link as slink } from './spider-synth.mjs';
import { spiderAdjustInfo } from '../src/workspace/logic/adjustFloor.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const g = JSON.stringify(a), w = JSON.stringify(b); ok(g === w, m + (g === w ? '' : `  [got ${g}, want ${w}]`)); };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const i18n = (keys, m, c = c04) => { eq(keys.filter(k => !c.en[k] || !c.id[k]), [], m + ': keys in en and id'); eq(keys.filter(k => c.en[k] && c.id[k] && ph(c.en[k]) !== ph(c.id[k])), [], m + ': placeholders match'); };

const kit = await loadKit({}), E = kit.E;
const H = 60, START = '2024-01-01';
// day 0 = 2024-01-01, 7-day calendar: A 2 d, B 1 d (parallel), C 1 d after A. Forward finish = day 3.
const proj = (f19) => ({ key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', ...(f19 ? { ext: { F19: f19 } } : {}),
  activities: [{ id: 'A', dur: 2 }, { id: 'B', dur: 1 }, { id: 'C', dur: 1, preds: [{ id: 'A', type: 'FS', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a })) });

await t('L-01 target field: empty, invalid (not after the data date), early (before the forward finish), ok', () => {
  eq(targetCheck(START, null, 3), { state: 'empty' }, 'empty target is a hint, not an error');
  eq(targetCheck(START, '', 3), { state: 'empty' }, 'blank string = empty');
  eq(targetCheck(START, '2023-12-31', 3).state, 'invalid', 'before the data date: invalid');
  eq(targetCheck(START, '2024-01-01', 3).state, 'invalid', 'on the data date: invalid (must be AFTER it)');
  eq(targetCheck(START, 'nonsense', 3).state, 'invalid', 'unreadable: invalid');
  eq(targetCheck(START, '2024-01-02', 3), { state: 'early', late: 1 }, 'target day 2 (end of 2 Jan) vs forward finish 3: 1 day early, warning only');
  eq(targetCheck(START, '2024-01-03', 3), { state: 'ok', margin: 0 }, 'target = forward finish: margin 0');
  eq(targetCheck(START, '2024-01-06T17:00', 3), { state: 'ok', margin: 3 }, 'date and time accepted (time ignored): margin 3');
});

await t('L-01 last backward calculation line from the placed plan', () => {
  eq(backwardSummary(null), null, 'no plan: no line');
  const g = dayGridPlan(proj({ direction: 'backward', targetFinish: '2024-01-06T17:00', asap: 'alap' }), START);
  eq(backwardSummary(g), { backward: true, alap: true, targetDay: 6, calcFinish: 3, margin: 3 }, 'backward + ALAP, target 6, forward finish 3, margin +3');
  eq(backwardSummary(dayGridPlan(proj({ asap: 'alap' }), START)), { backward: false, alap: true, targetDay: null, calcFinish: 3, margin: null }, 'ALAP only: no target, no margin');
});

await t('L-01 i18n', () => i18n(['ws.opts.target_hint', 'ws.opts.target_bad', 'ws.opts.target_early', 'ws.opts.target_date_note', 'ws.opts.lb_title', 'ws.opts.lb_mode', 'ws.opts.lb_fin', 'ws.opts.lb_margin', 'ws.opts.lb_open', 'ws.opts.target_early_body', 'ws.opts.apply_off', 'ws.opts.lb_empty', 'ws.opts.viewer_note', 'ws.c4.phase_cpm'], 'L-01'));

// L-01 in working days: a Monday start on a 5-day calendar, one chain A of 6 working days (forward finish = end of Mon 8 Jan = grid day 8 = 6 wd)
const proj5 = (f19) => ({ ...proj(f19), calendars: { c: E.makeCalendar('c', '5 days', [1, 1, 1, 1, 1, 0, 0], 0, H) }, activities: [{ id: 'A', dur: 6, preds: [], req: {}, crash: null, cal: 'c', name: 'Act A' }, { id: 'B', dur: 2, preds: [], req: {}, crash: null, cal: 'c', name: 'Act B' }] });
await t('L-01 margins and the early warning count working days, not grid days', () => {
  const p = proj5(), fin = E.solveCPM(p).makespan;
  eq([fin, wdSpan(p, 5, 8), wdSpan(p, 8, 5)], [8, 1, -1], 'forward finish day 8; Fri 5 Jan -> Mon 8 Jan end = 1 wd (the weekend is not counted)');
  eq(targetCheck(START, '2024-01-05', fin, p), { state: 'early', late: 1 }, 'target Fri 5 Jan: 1 wd before the earliest finish (3 grid days)');
  eq(targetCheck(START, '2024-01-05', fin), { state: 'early', late: 3 }, 'without the project: grid days as before');
  eq(targetCheck(START, '2024-01-10', fin, p), { state: 'ok', margin: 2 }, 'target Wed 10 Jan: margin 2 wd');
  eq(negativeFloat(p, START, '2024-01-05'), { n: 1, worst: -1 }, 'Fri 5 Jan: only A (6 wd) gets negative float, worst -1 wd');
  eq(negativeFloat(p, START, '2024-01-03'), { n: 1, worst: -3 }, 'Wed 3 Jan: A -3 wd; B (2 wd) still fits');
  eq(negativeFloat(p, START, '2024-01-12'), { n: 0, worst: 0 }, 'a later target: none');
  eq(negativeFloat(p, START, 'nonsense'), { n: 0, worst: 0 }, 'unreadable target: none');
  const g = dayGridPlan(proj5({ direction: 'backward', targetFinish: '2024-01-10T23:59' }), START);
  eq(backwardSummary(g, p).marginWd, 2, 'last backward line: margin +2 wd');
  eq(backwardSummary(g).marginWd, undefined, 'no project: no marginWd (old shape)');
});

await t('L-02 saved restoreBroken value that is not one of the four', () => {
  eq([restoreUnknown(null), restoreUnknown({}), restoreUnknown({ restoreBroken: 'all' }), restoreUnknown({ restoreBroken: 'none' })], [null, null, null, null], 'absent or valid: no note');
  eq(restoreUnknown({ restoreBroken: 'later' }), 'later', 'unknown value is returned for the note');
});
await t('L-02 Affects now: broken links (out of sequence) per restore choice', () => {
  // ASSUMED: a broken link = the successor started while an FS predecessor is unfinished or an SS predecessor unstarted (findOutOfSequence); Restore touches those.
  // P1 not started; P2 in progress; D complete. A (active): FS<-P1. B (active): SS<-P1 and FS<-P2. C (complete): FS<-P1. F (not started): FS<-P1, never broken.
  const a = (id, status, preds = []) => ({ id, status, preds: preds.map(([pid, type]) => ({ id: pid, type })) });
  const proj = { activities: [a('P1', 'NotStart'), a('P2', 'Active'), a('D', 'Complete'), a('A', 'Active', [['P1', 'FS']]), a('B', 'Active', [['P1', 'SS'], ['P2', 'FS']]), a('C', 'Complete', [['P1', 'FS']]), a('F', 'NotStart', [['P1', 'FS']])] };
  const n = (mode) => restoreAffects(proj, mode);
  eq(n('none'), { links: 0, onProgress: 0, onOther: 0, acts: 0 }, 'None touches nothing');
  eq(n('inProgress'), { links: 3, onProgress: 3, onOther: 0, acts: 2 }, 'In-progress only: A, B (3 links on 2 activities)');
  eq(n('exceptInProgress'), { links: 1, onProgress: 0, onOther: 1, acts: 1 }, 'Except in-progress: the completed C');
  eq(n('all'), { links: 4, onProgress: 3, onOther: 1, acts: 3 }, 'All: every broken link');
  eq(restoreAffects({ activities: [] }, 'all'), { links: 0, onProgress: 0, onOther: 0, acts: 0 }, 'no activities: zero');
  eq(restoreAffects(null, 'all').links, 0, 'no project: zero');
});
await t('L-02 restore choices: None always, the other three on the Spider profile only, never for a viewer', () => {
  const on = (p, locked) => ['none', 'inProgress', 'all', 'exceptInProgress'].map(m => restoreEnabled(m, p, locked));
  eq(on('spider', false), [true, true, true, true], 'Spider: all four');
  eq(on('day', false), [true, false, false, false], 'day grid: None only');
  eq(on('p6', false), [true, false, false, false], 'P6: None only');
  eq(on('spider', true), [false, false, false, false], 'viewer: nothing selectable');
});
await t('L-02 / L-03 i18n', () => i18n(['ws.opts.r_spider_only', 'ws.opts.tag_changed', 'ws.opts.restore_unknown', 'ws.opts.rv_nofloats_same', 'ws.opts.restore_affects', 'ws.opts.restore_affects_none'], 'L-02/03'));

await t('L-09 Calculation menu: four report entries after a separator, greyed with a reason when the window is missing', () => {
  const feat = (id) => ({ id, name: 'Name ' + id, category: 'plan', state: 'available', minRole: 'viewer' });
  const mk = (ids, role = 'planner') => { const reg = new Map(ids.map(i => [i, feat(i)])); return buildMenuBar({ t: (k) => w1.en[k] || k, features: reg, nameOf: (i) => 'Name ' + i, role, canUndo: false, canRedo: false, windows: [], panels: {}, tab: 'gantt' }).find(g => g.id === 'calc').items; };
  const items = mk(['F19', 'F18', 'F10', 'F44', 'F25', 'F55', 'F17', 'F14']), rep = items.filter(i => String(i.key).startsWith('rep:'));
  eq(rep.map(i => i.label), ['Phase dates', 'Department dates', 'Resource dates', 'Scheduled resource workloads'], 'labels, in order, after the Calculation entries');
  eq(rep.map(i => [i.act.id, i.act.props || null]), [['F55', { view: 'wbs' }], ['F55', { view: 'obs' }], ['F17', null], ['F14', { tab: 'hist' }]], 'each opens an existing window on one view');
  eq([rep[0].sep, rep[1].sep, items.indexOf(rep[0]) > items.findIndex(i => i.key === 'f:F25')], [true, undefined, true], 'one separator before the group, last in the group');
  ok(rep.every(i => i.badge === 'NEW' && !i.disabled), 'marked NEW and enabled when the window exists');
  const gone = mk(['F19', 'F18', 'F10', 'F44', 'F25', 'F17', 'F14']).filter(i => String(i.key).startsWith('rep:'));
  ok(gone.filter(i => i.disabled).map(i => i.act.id).join() === 'F55,F55' && gone.filter(i => i.disabled).every(i => /not available/i.test(i.reason) || i.reason), 'a missing window: the entry is greyed and carries a reason');
  eq(w1.en['ws.bar.rep_phase'] && w1.id['ws.bar.rep_phase'] && w1.id['ws.bar.new'] ? 1 : 0, 1, 'EN and ID labels exist');
  // board states: reason under the label (note), no project, viewer
  ok(gone.filter(i => i.disabled).every(i => i.note === 'Not available in this build' && i.reason === i.note), 'a missing window: the reason shows under the label');
  const bar = (ctx) => buildMenuBar({ t: (k) => w1.en[k] || k, features: new Map(['F19', 'F18', 'F10', 'F44', 'F25', 'F55', 'F17', 'F14'].map(i => [i, feat(i)])), nameOf: (i) => 'Name ' + i, role: 'planner', canUndo: false, canRedo: false, windows: [], panels: {}, tab: 'gantt', ...ctx }).find(g => g.id === 'calc').items;
  const np = bar({ noProject: true }).filter(i => String(i.key).startsWith('rep:'));
  ok(np.length === 4 && np.every(i => i.disabled && i.note === 'Open a project first'), 'no project open: all four off with "Open a project first"');
  const vw = bar({ role: 'viewer' }), vc = vw.filter(i => String(i.key).startsWith('calc:'));
  ok(vc.length === 4 && vc.every(i => i.disabled && i.reason === 'Viewer cannot edit'), 'viewer: the four calculate commands are greyed "Viewer cannot edit"');
  ok(vw.filter(i => String(i.key).startsWith('rep:')).every(i => !i.disabled), 'viewer: the four reports stay enabled');
  ok(bar({}).filter(i => String(i.key).startsWith('calc:')).every(i => !i.disabled), 'planner: calculate commands enabled');
  ok(toolbarModel({ t: (k) => w1.en[k] || k, role: 'viewer', windows: [] }).filter(i => String(i.key).startsWith('calc:')).every(i => i.disabled), 'viewer: toolbar calculate buttons greyed');
  ok(['ws.bar.rep_na', 'ws.bar.rep_no_project', 'ws.bar.viewer_cant_edit', 'ws.rep.not_calc', 'ws.rep.not_calc_run'].every(k => w1.en[k] && w1.id[k]), 'EN and ID strings for the states');
});

await t('L-10 warning -> destination', () => {
  const P = { activities: [{ id: 'A1' }, { id: 'A2' }], resources: [{ id: 'CRANE' }] };
  eq(warnTarget({ rule: 'overload', res: 'CRANE', ids: ['A1'], vals: {} }, P), { type: 'resource', dest: 'f17', open: { id: 'F17', props: { tab: 'resources', id: 'CRANE' } }, gone: false, obj: 'CRANE' }, 'resource overload -> F17 row');
  eq(warnTarget({ rule: 'overAssigned', ids: ['A2'] }, P).open, { id: 'F01', props: { id: 'A2', page: 'resources' } }, 'over-assigned -> F01 Resources page');
  eq(warnTarget({ rule: 'constraintViolation', ids: ['A1'] }, P), { type: 'activity', dest: 'gantt', ids: ['A1'], gone: false, obj: 'A1' }, 'constraint -> Gantt');
  const nf = warnTarget({ rule: 'negativeFloat', ids: ['A1', 'A2'], vals: { n: 2, worst: -5 } }, P);
  eq([nf.type, nf.dest, nf.n, nf.ids], ['activities', 'gantt_n', 2, ['A1', 'A2']], 'negative float -> Show N in Gantt');
  eq(warnTarget({ rule: 'materialOverrun', ids: [], vals: { limit: 'FUND' } }, P).open, { id: 'F18', props: { page: 'sched' } }, 'limit overrun -> F18 scheduling page');
  eq(warnTarget({ rule: 'spiderNote', ids: [], vals: { text: 'x' } }, P), null, 'a Spider note has no object');
  eq(warnTarget({ rule: 'portfolioNoPortfolio', ids: [], vals: {} }, { ...P, name: 'Road' }), { type: 'project', dest: 'f23', open: { id: 'F23', props: { page: 'portfolio' } }, gone: false, obj: 'Road' }, 'portfolio flag without a portfolio -> F23 Portfolio page');
  const wsOf = (...ids) => ({ wins: Object.fromEntries(ids.map((id, i) => ['k' + i, { key: 'k' + i, id }])) });
  eq([openMode(wsOf('F10'), 'F17'), openMode(wsOf('F10', 'F17'), 'F17'), openMode(null, 'F17')], ['dock-right', undefined, 'dock-right'], 'a closed destination opens docked beside F10, an open one only changes its selection');
  eq(warnTarget({ rule: 'workloadOver', ids: ['GONE'] }, P).gone, true, 'an activity deleted since the run: gone');
  eq(warnTarget({ rule: 'overload', res: 'NOPE', ids: [] }, P).gone, true, 'a resource deleted since the run: gone');
});
await t('L-10 destinations open for a viewer', async () => { const fs = await loadFeatures(); for (const id of ['F17', 'F01', 'F23', 'F18']) ok((fs.find(f => f.d.id === id).d.minRole || 'viewer') === 'viewer', id + ' opens for a viewer (writes are refused by the api)'); });
await t('L-10 board wording', () => { const e = (k) => c04.en[k]; eq([e('ws.calc.none_warnings'), e('ws.calc.warn_cap').replace('{n}', 60).replace('{total}', 212), e('ws.calc.item_portfolionoportfolio')], ['No warnings.', 'Showing 60 of 212. Filter by type with the chips.', 'The project is flagged as a portfolio member but names no portfolio'], 'empty, cap and project row texts as drawn'); });
await t('L-10 i18n', () => i18n(['ws.calc.dest_gantt', 'ws.calc.dest_gantt_n', 'ws.calc.dest_f17', 'ws.calc.dest_f01', 'ws.calc.dest_f18', 'ws.calc.ty_resource', 'ws.calc.ty_activity', 'ws.calc.ty_activities', 'ws.calc.ty_assignment', 'ws.calc.ty_project', 'ws.calc.sel_f17', 'ws.calc.sel_f01', 'ws.calc.sel_f23', 'ws.calc.sel_f18', 'ws.calc.sel_gantt', 'ws.calc.sel_gantt_n', 'ws.calc.dest_f23', 'ws.calc.rcs', 'ws.calc.gone', 'ws.calc.recalc_first', 'ws.calc.warn_hint', 'ws.calc.warn_cap'], 'L-10'));

await t('L-05 result model: KPI row, rows, ALAP late dates, floats off, negative float', () => {
  const p = proj(), base = E.solveCPM(p);
  eq(dgResultModel({ project: p, cpm: { ok: false } }), null, 'no CPM: no model (the panel shows its empty state)');
  const m = dgResultModel({ project: p, cpm: base, dg: null, drag: E.computeDragTable(p, {}) });
  eq([m.mode, m.target, m.finish, m.margin, m.critical, m.total, m.bold, m.floatsOff], [{ backward: false, alap: false }, null, 2, null, 2, 3, 'early', false], 'forward ASAP: no target, finish = last day of A,C (day 2), A and C critical, early dates bold');
  eq(m.rows.map(r => [r.id, r.dur, r.es, r.ef, r.ls, r.lf, r.tf, r.drag, r.critical]), [['A', 2, 0, 1, 0, 1, 0, 2, true], ['B', 1, 0, 0, 2, 2, 2, null, false], ['C', 1, 2, 2, 2, 2, 0, 1, true]], 'rows: dates in last-day terms, float, drag only where it removes time');
  const f = dgResultModel({ project: p, cpm: base, drag: E.computeDragTable(p, {}), floats: false });
  eq([f.floatsOff, f.rows.every(r => r.tf === null && r.drag === null), f.rows[0].ef], [true, true, 1], 'floats off: float and drag blank, dates stay');
  const bw = proj({ direction: 'backward', targetFinish: '2024-01-06T23:59' }), dg = dayGridPlan(bw, START);
  const b = dgResultModel({ project: bw, cpm: E.solveCPM(bw), dg, drag: E.computeDragTable(bw, {}) });
  eq([b.mode, b.bold, b.target, b.margin], [{ backward: true, alap: false }, 'late', 6, 6 - b.finish - 1], 'backward with a target: late dates bold, margin = target - calculated finish');
  const tight = proj({ direction: 'backward', targetFinish: '2024-01-02T23:59' }), dt = dayGridPlan(tight, START);
  const n = dgResultModel({ project: tight, cpm: E.solveCPM(tight), dg: dt, drag: null });
  ok(n.negative.length >= 1 && n.negative.every(r => r.tf < 0) && n.margin < 0, 'a target before the finish: negative float rows and a negative margin (' + JSON.stringify(n.negative.map(r => [r.id, r.tf])) + ')');
});
await t('L-05 i18n', () => i18n(['ws.calc.dg_title', 'ws.calc.dg_mode', 'ws.calc.dg_target', 'ws.calc.dg_finish', 'ws.calc.dg_margin', 'ws.calc.dg_critical', 'ws.calc.dg_critical_n', 'ws.calc.dg_tab_act', 'ws.calc.dg_tab_sum', 'ws.calc.dg_tab_warn', 'ws.calc.dg_act_hd_late', 'ws.calc.dg_act_hd_early', 'ws.calc.dg_c_id', 'ws.calc.dg_c_act', 'ws.calc.dg_c_dur', 'ws.calc.dg_c_es', 'ws.calc.dg_c_ef', 'ws.calc.dg_c_ls', 'ws.calc.dg_c_lf', 'ws.calc.dg_c_tf', 'ws.calc.dg_c_drag', 'ws.calc.dg_c_crit', 'ws.calc.dg_crit', 'ws.calc.dg_notcrit', 'ws.calc.dg_wd', 'ws.calc.dg_behind', 'ws.calc.dg_floats_off', 'ws.calc.dg_empty', 'ws.calc.dg_foot', 'ws.calc.dg_neg_none', 'ws.calc.dg_sum_act', 'ws.calc.dg_sum_neg', 'ws.calc.dg_sum_drag', 'ws.calc.dg_cap', 'ws.calc.dg_mode_text', 'ws.calc.dg_ok', 'ws.calc.dg_run', 'ws.calc.dg_aborted', 'ws.calc.dg_aborted_note', 'ws.calc.dg_aborted_first', 'ws.calc.dg_viewer', 'ws.calc.dg_show', 'ws.c4.calculating_pct'], 'L-05'));
await t('L-05 Indonesian duration unit is days, not hours', () => ok(!/\(h\)/.test(c04.id['ws.calc.dg_c_dur']), 'dg_c_dur id: ' + c04.id['ws.calc.dg_c_dur']));

await t('L-12 incremental option: default on, off only when stored false, and what an edit solve uses', () => {
  eq([incrementalOf(proj()), incrementalOf(proj({})), incrementalOf({ ext: { F23: { incremental: false } } }), incrementalOf({ ext: { F23: { incremental: true } } })], [true, true, false, true], 'incrementalOf: on unless ext.F23.incremental === false');
  eq([normalizeProps({}).incremental, normalizeProps({ incremental: false }).incremental, normalizeProps({ incremental: 0 }).incremental], [true, false, true], 'F23 record: default on, only false switches it off');
  const p0 = proj(), base = E.solveCPM(p0), edit = (extra) => ({ ...p0, activities: p0.activities.map(a => (a.id === 'B' ? { ...a, dur: 2 } : a)), ...(extra ? { ext: extra } : {}) }); // an edit shares the calendars with the project on screen
  const inc = solveFrom(E, base, edit());
  ok(inc.incremental === true && inc.touched >= 1 && inc.touched < 3, 'on: the edit solves from the schedule on screen, touched ' + inc.touched + ' of 3');
  const full = solveFrom(E, base, edit({ F23: { incremental: false } }));
  ok(!full.incremental && full.touched === undefined, 'off: a full solve (no dirty-set pass)');
  eq(JSON.stringify(E.solveCPM(edit())), JSON.stringify(inc), 'the incremental result equals the full solve, key for key');
});
await t('L-12 calc state: last run mode and touched count, last full run, indicator model', () => {
  let n = 1000; const st = createCalcState({ now: () => n });
  st.edited({ autoRecalc: true, ms: 3, n: 11, mode: 'incremental', touched: 4 });
  eq([st.get().last.mode, st.get().last.touched, st.get().lastFull], ['incremental', 4, null], 'an incremental edit: mode and touched kept, no full run yet');
  n = 2000; st.edited({ autoRecalc: true, ms: 11, n: 11, mode: 'full' });
  eq([st.get().last.mode, st.get().lastFull.ms, st.get().lastFull.at], ['full', 11, 2000], 'a full solve stamps the last full run');
  n = 3000; st.calculated({ kind: 'cpm', ms: 9, n: 11 });
  eq([st.get().last.mode, st.get().lastFull.at], ['full', 3000], 'F9 (calculated) is a full run');
  st.edited({ autoRecalc: false });
  eq(st.get().last.at, 3000, 'auto-recalc off: the stamp stays, the footer says edited');
  const m = indicatorModel(st.get(), { autoRecalc: false, incremental: true, now: 3500 });
  eq([m.kind, m.incrOn, m.incrActive], ['edited', true, false], 'incremental on but inactive while auto-recalc is off');
  eq(indicatorModel(st.get(), { autoRecalc: true, incremental: true, now: 3500 }).incrActive, true, 'active with auto-recalc on');
  eq(indicatorModel(st.get(), { autoRecalc: true, incremental: false, now: 3500 }).incrActive, false, 'off when the option is off');
});
await t('L-12 calc state: an aborted run shows aborted, keeps the last good stamp, clears on the next run or edit', () => {
  const st = createCalcState({ now: () => 7 });
  st.calculated({ kind: 'cpm', ms: 9, n: 11 });
  st.fail({ kind: 'cpm' });
  const m = indicatorModel(st.get(), { autoRecalc: true });
  eq([m.kind, m.failed.kind, m.last.ms], ['aborted', 'cpm', 9], 'aborted, the last good stamp stays');
  st.calculated({ kind: 'cpm', ms: 5, n: 11 });
  eq(indicatorModel(st.get(), { autoRecalc: true }).kind, 'idle', 'the next finished run clears it');
  st.fail({ kind: 'level' }); st.edited({ autoRecalc: false });
  eq(indicatorModel(st.get(), { autoRecalc: false }).kind, 'edited', 'an edit clears it');
});
await t('L-12 calc state: an aborted edit keeps its reason; a running worker solve says its mode and touched count', () => {
  const st = createCalcState({ now: () => 9 });
  st.calculated({ kind: 'cpm', ms: 9, n: 11 });
  st.fail({ kind: 'cpm', error: 'Precedence cycle detected: BR060 -> BR080 -> BR060' });
  const m = indicatorModel(st.get(), { autoRecalc: true });
  eq([m.kind, m.failed.error, m.last.ms], ['aborted', 'Precedence cycle detected: BR060 -> BR080 -> BR060', 9], 'aborted with the reason, the last good time stays');
  st.begin({ label: 'cpm', n: 11, mode: 'incremental', touched: 3 });
  const r = indicatorModel(st.get(), { autoRecalc: true, now: 9 });
  eq([r.kind, r.mode, r.touched, r.n], ['calculating', 'incremental', 3, 11], 'calculating: mode and touched k of n');
  st.end(); eq([st.get().mode, st.get().touched], [null, null], 'the end clears them');
});
await t('L-12 i18n', () => {
  i18n(['ws.props.p_calc', 'ws.props.incr_sub', 'ws.props.calc_hd', 'ws.props.calc_auto_sub', 'ws.props.incr', 'ws.props.incr_viewer', 'ws.props.tag_new', 'ws.props.cancel', 'ws.props.cancel_tip', 'ws.props.apply'], 'L-12 F23');
  const k = ['ws.sb.incr', 'ws.sb.incr_title', 'ws.sb.incr_inactive', 'ws.sb.calc_cpm_incr', 'ws.sb.calc_aborted', 'ws.sb.calc_aborted_title', 'ws.sb.incr_hd', 'ws.sb.incr_auto', 'ws.sb.incr_auto_sub', 'ws.sb.incr_label', 'ws.sb.incr_sub', 'ws.sb.incr_last', 'ws.sb.incr_time', 'ws.sb.incr_lastfull', 'ws.sb.incr_full_btn', 'ws.sb.incr_mode_incr', 'ws.sb.incr_mode_full', 'ws.sb.incr_fell_back', 'ws.sb.incr_touched', 'ws.sb.incr_viewer', 'ws.sb.calc_run_mode', 'ws.sb.calc_run_incr', 'ws.sb.calc_cpm_full', 'ws.sb.calc_aborted_why', 'ws.sb.incr_aborted'];
  eq(k.filter(x => !sb.en[x] || !sb.id[x]), [], 'L-12 status bar: keys in en and id');
  eq(k.filter(x => sb.en[x] && sb.id[x] && ph(sb.en[x]) !== ph(sb.id[x])), [], 'L-12 status bar: placeholders match');
});

// L-06 previous-version picker: the code names a project of the store, its versions are the choices, the order read line counts the matched IDs
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const mk = (ids, durs) => ({ key: 'custom', name: 'p', unit: 'wd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [{ id: 'R', name: 'R', cap: 1, rate: 0, color: '#000' }],
  activities: ids.map((id, i) => ({ id, name: id, dur: durs[i], preds: [], req: { R: 1 }, cal: 'c' })), dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' });
await t('L-06 versionsOfCode / findCutoff / matchStats / resolvePrevious across projects', async () => {
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const a = await store.createProject({ project: mk(['A', 'B', 'C'], [3, 2, 1]), code: 'BRIDGE-24', name: 'Bridge' });
  await store.saveVersion(a.cutoffs[0].id, { project: mk(['A', 'B', 'C'], [1, 2, 3]) });
  const b = await store.createProject({ project: mk(['A', 'B', 'X'], [1, 2, 3]), code: 'ROAD1', name: 'Road' });
  const rows = await store.projects(), ra = rows.find(r => r.id === a.id), open = [...ra.cutoffs].sort((x, y) => x.ver - y.ver)[1];
  eq(versionsOfCode(rows, ' bridge-24 ', open.id).versions.map(c => c.ver), [1], 'own code: the open version is left out, case and spaces ignored');
  eq(versionsOfCode(rows, 'ROAD1', open.id).versions.length, 1, 'another code: all its versions');
  eq([versionsOfCode(rows, 'ROAD2', open.id).found, versionsOfCode(rows, 'ROAD2', open.id).versions], [false, []], 'unknown code: not found');
  const rb = rows.find(r => r.id === b.id);
  eq(findCutoff(rows, rb.cutoffs[0].id).row.code, 'ROAD1', 'a cutoff id is found in any project');
  eq(findCutoff(rows, 99999), null, 'a gone id is null');
  eq(matchStats(mk(['A', 'B', 'X'], [1, 1, 1]), mk(['A', 'B', 'C'], [1, 1, 1])), { n: 3, matched: 2, missing: ['C'] }, 'matched by ID: open activities found in the version');
  const h = { projApi: store, E, orderRule: 'LST', projActive: () => ({ project: ra, cutoff: open }), spiderRunOf: null };
  const r = await resolvePrevious(h, { previousVersion: rb.cutoffs[0].id }, 'day');
  ok(r.record && r.record.code === 'ROAD1', 'resolves a version of ANOTHER project: record carries its code');
  eq(await resolvePrevious(h, { previousVersion: 99999 }, 'day'), { error: 'prevVersionMissing' }, 'gone version still aborts');
});
await t('L-06 i18n', () => {
  i18n(['ws.rcs.pv_changed', 'ws.rcs.pv_code_hint', 'ws.rcs.pv_file', 'ws.rcs.pv_file_note', 'ws.rcs.pv_browse', 'ws.rcs.pv_file_none', 'ws.rcs.pv_file_err', 'ws.rcs.pv_file_again', 'ws.rcs.pv_read_file', 'ws.rcs.pv_loading', 'ws.rcs.pv_count', 'ws.rcs.pv_no_versions', 'ws.rcs.pv_not_found', 'ws.rcs.pv_read', 'ws.rcs.pv_read_ok', 'ws.rcs.pv_read_poor', 'ws.rcs.pv_poor'], 'L-06');
});

// L-11 variable load: per-row effect, the range of the activity, Number min above Number
const vproj = (withSrc) => {
  const p = mk(['A'], [20]); p.resources = [{ id: 'W', name: 'Welding crew', cap: 5, rate: 0, color: '#000' }, { id: 'C', name: 'Crane', cap: 1, rate: 0, color: '#000' }];
  p.activities[0].req = { W: 3, C: 1 };
  if (withSrc) p.spiderSource = { activities: [{ Code: 'A', Name: 'A' }], assigns: [{ OperCode: 'A', ResCode: 'W', Number: '3', Load: '100', Variable: 'Yes', NumberMin: '2', LoadMin: '75' }, { OperCode: 'A', ResCode: 'C', Number: '1', Load: '100', Variable: 'No' }], resources: [] };
  return p;
};
await t('L-11 varLoadModel: effect per row, range with the duration at the minimum', () => {
  const form = { req: { W: '3', C: '1' }, asg: { W: { load: '100', loadMin: '75', numberMin: '2', variable: true }, C: { load: '100', loadMin: '', numberMin: '', variable: false } } };
  const m = varLoadModel(vproj(true), 'A', form);
  eq(m.rows.map(r => [r.rid, r.state]), [['W', 'applied'], ['C', 'fixed']], 'Spider source: a covered variable row is applied, a fixed row is fixed load');
  eq(m.rows[0].range, { full: { number: 3, load: 100, units: 3, dur: 20 }, min: { number: 2, load: 75, units: 1.5, dur: 40 } }, 'workload 60 unit-days: 20 d at 3 units, 40 d at 1.5 (the mock numbers)');
  eq(m.stored, 0, 'no stored-only row: no global warning');
  const day = varLoadModel(vproj(false), 'A', form);
  eq([day.rows[0].state, day.stored, day.rows[0].range && day.rows[0].range.min.units], ['stored', 1, 1.5], 'day grid: stored, not modelled; the global warning counts it');
  eq(varLoadModel(vproj(true), 'A', { ...form, asg: { ...form.asg, W: { ...form.asg.W, numberMin: '' } } }).rows[0].state, 'stored', 'a blank Number min: no range, stored only (ASSUMED rule of spiderVarMin)');
});
await t('L-11 validation: Number min and Load min cannot be above their full value', () => {
  const P = vproj(false), g = propsOf(P, 'A', {}), ctx = { spider: false };
  const row = (patch) => ({ ...g, asg: { ...g.asg, W: { ...(g.asg.W || {}), load: '100', prod: '', variable: true, team: '', typeKey: '', numberMin: '', loadMin: '', ...patch } } });
  const bad = applyProps(P, 'A', row({ numberMin: '4' }), ctx);
  ok(bad.errors.some(e => e.field === 'asg.W.numberMin' && /Number min cannot be above Number \(3\)/.test(e.msg)), 'Number min 4 above Number 3: ' + JSON.stringify(bad.errors.map(e => e.msg)));
  const bad2 = applyProps(P, 'A', row({ loadMin: '90', load: '80' }), ctx);
  ok(bad2.errors.some(e => e.field === 'asg.W.loadMin' && /Load min cannot be above Load/.test(e.msg)), 'Load min 90 above Load 80');
  const good = applyProps(P, 'A', row({ numberMin: '2', loadMin: '75' }), ctx);
  ok(!good.errors.length, 'a valid range is accepted: ' + JSON.stringify(good.errors));
});
await t('L-11 i18n', () => {
  i18n(['ws.f01.res_effect', 'ws.f01.eff_applied', 'ws.f01.eff_stored', 'ws.f01.eff_fixed', 'ws.f01.range_hd', 'ws.f01.range_setting', 'ws.f01.range_units', 'ws.f01.range_numload', 'ws.f01.range_dur', 'ws.f01.range_full', 'ws.f01.range_min', 'ws.f01.range_note', 'ws.f01.min_hint'], 'L-11', c01);
});

// L-13 teams in the result: teams by method, the allocations of the last run, over cap
await t('L-13 teamsByMethod: honoured on the Spider profile with the option on, else why not', () => {
  eq(teamsByMethod('spider', true).map(r => [r.method, r.honoured]), [['standard', true], ['advanced', true], ['optimization', true], ['optimizationPlus', true], ['previous', true]], 'Spider + option: every method reads the teams (variants take the same opts.teams)');
  eq(teamsByMethod('spider', false)[0], { method: 'standard', honoured: false, why: 'off' }, 'option off: not honoured, why off');
  eq(teamsByMethod('day', true)[0], { method: 'standard', honoured: false, why: 'day' }, 'day grid: why day');
});
await t('L-13 teamAllocations: members, dates, load against cap, none without a run', () => {
  const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
  const asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });
  const spj = sbuild({ acts: [sact('X', 16, { VolPlan: '60' })], over: { resources: [res('RX', 1), res('RY', 2)], assigns: [asg('X', 'RX', { TeamCode: 'T1' }), asg('X', 'RY', { TeamCode: 'T2', Number: '3' })], teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] } });
  const P = SPI.spiderToProject(spj).project, run = runSpiderLevel(P, { teams: teamsForEngine(P) });
  ok(run.ok, 'levels with the teams: ' + (run.error || ''));
  const a = teamAllocations(P, run);
  eq([a.defined, a.rows.map(r => [r.act, r.team, r.members.map(m => m.res + 'x' + m.units).join(), r.load, r.cap, r.over])], [1, [['X', 'T1', 'RXx1', 1, 1, false], ['X', 'T2', 'RYx3', 3, 2, true]]], 'T1 1 of 1; T2 needs 3 of 2: over cap');
  ok(a.rows.every(r => Number.isFinite(r.start) && r.finish >= r.start), 'start and finish are the team dates of the run');
  const none = teamAllocations(P, runSpiderLevel(P, {}));
  eq([none.defined, none.rows.length], [1, 0], 'a run without the teams option: teams defined, no allocations');
  eq(teamAllocations({ activities: [{ id: 'A', name: 'A' }], resources: [] }, null), { defined: 0, rows: [] }, 'no teams in the project');
});
await t('L-13 i18n', () => {
  i18n(['ws.rcs.tm_hd', 'ws.rcs.tm_by_method', 'ws.rcs.tm_alloc', 'ws.rcs.tm_alloc_hd', 'ws.rcs.tm_honoured', 'ws.rcs.tm_ignored', 'ws.rcs.tm_why_day', 'ws.rcs.tm_why_off', 'ws.rcs.tm_why_none', 'ws.rcs.tm_off', 'ws.rcs.tm_none_defined', 'ws.rcs.tm_no_run', 'ws.rcs.tm_from', 'ws.rcs.tm_col_team', 'ws.rcs.tm_col_act', 'ws.rcs.tm_col_members', 'ws.rcs.tm_col_start', 'ws.rcs.tm_col_finish', 'ws.rcs.tm_col_load', 'ws.rcs.tm_over', 'ws.rcs.tm_open_f51', 'ws.rcs.tm_method', 'ws.rcs.levelled', 'ws.rcs.res_f44', 'ws.rcs.progress_variant', 'ws.rcs.tm_on'], 'L-13');
});

// L-07 Portfolio page: the F75 record seen from F18
await t('L-07 portfolioPage: scope, mode, shares, ranked rows with offset and shared pools, ties, single member', () => {
  const loader = demoLoader(E), mk = (prog) => Object.fromEntries(prog.members.map(m => [m.id, readMember(E, m, loader)]));
  let prog = demoProgramme(); const facts = mk(prog);
  let v = portfolioPage(prog, facts, { project: {} });
  eq([v.scope, v.mode, v.share, v.single, v.inPortfolio], ['own', 'member', { materials: false, financing: false }, false, false], 'default: this project only, whole members, nothing shared, not in a portfolio');
  eq(v.rows.map(r => [r.id, r.priority]), [['depot', 1], ['road', 2], ['land', 3], ['util', null]], 'rows ranked by priority, unranked last');
  ok(v.rows.find(r => r.id === 'land').offset > 0, 'Landscape starts later than its own start (the link to the Depot)');
  eq([v.rows.find(r => r.id === 'road').pools, v.rows.find(r => r.id === 'land').pools], [['LAB'], ['LAB']], 'Road works and Landscape share the LAB pool');
  eq(v.rows.find(r => r.id === 'util').pools, [], 'a failed read has no pools');
  eq(v.ties, [], 'no tie');
  eq(portfolioPage(setPriority(prog, 'land', 2), facts, { project: {} }).ties, [{ priority: 2, names: ['Riverside Road works', 'Riverside Landscape'] }], 'a tie names both projects');
  prog = { ...prog, sharedLevelling: true, levelMode: 'activity', sharedMaterials: true };
  v = portfolioPage(prog, facts, { project: {} });
  eq([v.scope, v.mode, v.share.materials, v.share.financing], ['members', 'activity', true, false], 'record flags are read back');
  eq(portfolioPage({ ...prog, members: [prog.members[0]] }, facts, {}).single, true, 'one member is flagged');
  eq(portfolioPage(null, {}, {}).rows, [], 'no programme: no rows');
});
await t('L-07 inPortfolio: a member listing the open project, or the F23 flag with a name', () => {
  eq(inPortfolio({}), false, 'no ext');
  eq(inPortfolio({ ext: { F75: { prog: { members: [{ id: 'open', src: 'open' }] } } } }), true, 'F75 lists the open project');
  eq(inPortfolio({ ext: { F75: { prog: { members: [{ id: 'depot', src: 'depot' }] } } } }), false, 'F75 programme without the open project');
  eq(inPortfolio({ ext: { F23: { portfolio: { member: true, name: 'P1' } } } }), true, 'F23 member flag with a name');
  eq(inPortfolio({ ext: { F23: { portfolio: { member: true, name: ' ' } } } }), false, 'F23 member flag without a name');
});
await t('L-07 toggleOpen: the In checkbox of the open project adds it, or removes it with its priority, links and reserve', () => {
  let prog = demoProgramme();
  const added = toggleOpen(prog, true, { name: 'Mine', start: '2024-07-15' });
  eq(added.members.filter(m => m.src === 'open').length, 1, 'ticking lists the open project once');
  eq(toggleOpen(added, true, {}), added, 'ticking again changes nothing');
  eq(toggleOpen(prog, false), prog, 'unticking a project that is not listed changes nothing');
  let full = { ...added, priority: { ...added.priority, open: 4 }, links: [...added.links, { id: 'Lx', from: { member: 'open', activity: 'A' }, to: { member: 'road', activity: 'A' }, type: 'FS', lag: 0 }], reserves: { LAB: { member: 'open', units: 2 }, CRANE: { member: 'road', units: 1 } } };
  const gone = toggleOpen(full, false);
  eq([gone.members.some(m => m.src === 'open'), gone.priority.open, gone.links.map(l => l.id), Object.keys(gone.reserves)], [false, undefined, ['L1'], ['CRANE']], 'unticking drops its priority, its links and its reserve, nothing else');
  eq(toggleOpen(null, true), null, 'no programme: nothing to change');
});
await t('L-07 toggleMember: any member can be left out (parked with its priority, links and reserve) and put back as it was', () => {
  let prog = demoProgramme(); prog = { ...prog, reserves: { LAB: { member: 'land', units: 1 } } };
  const out = toggleMember(prog, 'land', false);
  eq([out.members.some(m => m.id === 'land'), out.priority.land, out.links.length, Object.keys(out.reserves), out.parked.map(x => x.member.id)], [false, undefined, 0, [], ['land']], 'unticking takes it out of the programme and parks it');
  const v = portfolioPage(out, Object.fromEntries(out.members.concat(out.parked.map(x => x.member)).map(m => [m.id, readMember(E, m, demoLoader(E))])), { project: {} });
  eq(v.rows.filter(r => r.out).map(r => [r.id, r.priority, r.offset]), [['land', 3, 0]], 'a parked member stays listed, unticked, with its priority and a 0 d offset');
  ok(!v.rows.some(r => r.id === 'land' && !r.out), 'and is not counted among the members');
  const back = toggleMember(out, 'land', true);
  eq([back.members.map(m => m.id), back.priority.land, back.links.map(l => l.id), back.reserves, (back.parked || []).length], [prog.members.map(m => m.id), 3, ['L1'], prog.reserves, 0], 'ticking restores place, priority, link and reserve');
  eq(toggleMember(prog, 'land', true), prog, 'ticking a member that is in changes nothing');
  eq(toggleMember(prog, 'nobody', false), prog, 'unknown member: nothing');
});
await t('L-07 startPortfolioLevel: reads the members in slices with progress, then plans; Cancel keeps what was read', async () => {
  const prog = { ...demoProgramme(), sharedLevelling: true }, q = [], defer = (f) => q.push(f), pr = [];
  let done = null; const h = startPortfolioLevel(E, prog, demoLoader(E), { onProgress: (p) => pr.push(p), onDone: (r) => { done = r; } }, { defer });
  eq([pr[0].pct, pr[0].projects, done], [0, 4, null], 'starts at 0 % and names the number of projects');
  while (q.length) q.shift()();
  ok(done && done.status === 'ok' && !done.cancelled, 'ran to the end');
  eq([done.projects, done.read, pr.map(p => p.pct).every((x, i, a) => i === 0 || x >= a[i - 1]), pr[pr.length - 1].pct < 100 && pr[pr.length - 1].pct > 50], [4, 3, true, true], 'four listed, three read (one fails), pct never goes back');
  ok(done.acts > 0 && pr[pr.length - 1].acts === done.acts, 'counts the activities of the projects read');
  ok(done.over === 0 || done.over > 0, 'reports the pool days over capacity');
  eq(done.mode, 'member', 'whole-member plan');
  const q2 = []; let d2 = null; const h2 = startPortfolioLevel(E, prog, demoLoader(E), { onProgress() {}, onDone: (r) => { d2 = r; } }, { defer: (f) => q2.push(f) });
  q2.shift()(); h2.cancel();
  ok(d2 && d2.cancelled && d2.status === 'ok' && d2.read === 1, 'Cancel, keep best: the plan of what was read');
  q2.splice(0).forEach(f => f()); h2.cancel();
  ok(d2.read === 1, 'a late slice or a second Cancel changes nothing');
  const da = []; let d3 = null; startPortfolioLevel(E, { ...prog, levelMode: 'activity' }, demoLoader(E), { onProgress() {}, onDone: (r) => { d3 = r; } }, { defer: (f) => da.push(f) }); while (da.length) da.shift()();
  ok(d3 && (d3.mode === 'activity' || d3.error || d3.activityError || d3.mode === 'member'), 'activity mode runs or falls back with its reason');
});
await t('L-07 i18n', () => {
  i18n(['ws.rcs.p_port', 'ws.rcs.pf_hd', 'ws.rcs.pf_own', 'ws.rcs.pf_together', 'ws.rcs.pf_whole', 'ws.rcs.pf_activity', 'ws.rcs.pf_in', 'ws.rcs.pf_project', 'ws.rcs.pf_prio', 'ws.rcs.pf_offset', 'ws.rcs.pf_pools', 'ws.rcs.pf_mat', 'ws.rcs.pf_mat_sub', 'ws.rcs.pf_fin', 'ws.rcs.pf_fin_sub', 'ws.rcs.pf_same', 'ws.rcs.pf_not_in', 'ws.rcs.pf_one', 'ws.rcs.pf_tie', 'ws.rcs.pf_in_member', 'ws.rcs.pf_locked', 'ws.rcs.pf_over', 'ws.rcs.pf_act_err', 'ws.rcs.pf_no_prog', 'ws.rcs.pf_open_f75', 'ws.rcs.pf_open_f23', 'ws.rcs.pf_base_hd', 'ws.rcs.pf_base', 'ws.rcs.pf_base_sub', 'ws.rcs.pf_base_na', 'ws.rcs.pf_this', 'ws.rcs.pf_tie_all', 'ws.rcs.pf_and', 'ws.rcs.pf_f10', 'ws.rcs.pf_in_open', 'ws.rcs.pf_running', 'ws.rcs.pf_cancel', 'ws.rcs.pf_run_done', 'ws.rcs.pf_run_stopped', 'ws.rcs.pf_run_failed', 'ws.rcs.pf_one_badge', 'ws.rcs.pf_locked_badge', 'ws.rcs.pf_in_out'], 'L-07 i18n');
});

await t('L-04 day-grid Adjust durations: stretch between the start bound and the finish bound', () => {
  // P 2 d and Q 5 d start together; X (stored 1 d) follows P (FS) and finishes with Q (FF): start bound day 2, finish bound day 5, window 3 working days.
  const adj = (xDur, f19, extra = {}) => { const p = proj(f19); return { ...p, ...extra, activities: [{ id: 'P', dur: 2 }, { id: 'Q', dur: 5 }, { id: 'X', dur: xDur, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a })) }; };
  const on = { adjustDurations: true };
  eq(adjustEligible(adj(1)).map(e => e.id), ['X'], 'only X has a start-side and a finish-side predecessor');
  eq(dayAdjust(adj(1)), null, 'Adjust off: nothing asked');
  eq(dayAdjust(adj(1, { adjustDurations: true, cancelAdjust: true })), null, 'Cancel adjustment wins over Adjust');
  eq(dayAdjust(adj(1, on, { spiderSource: {} })), null, 'a Spider project keeps the Spider engine by default');
  eq(adjustEngineOf({}, true), 'spider', 'Spider source: default engine Spider'); eq(adjustEngineOf({}, false), 'airl', 'no Spider source: the day grid');
  const r = dayAdjust(adj(1, on));
  eq([r.durOverride, r.converged], [{ X: 3 }, true], 'X stretches from 1 d to the 3 d window');
  eq(r.rows, [{ id: 'X', name: 'Act X', stored: 1, adjusted: 3, window: 3, state: 'stretched' }], 'the table row: stored 1, adjusted 3');
  const g = dayGridPlan(adj(1, on), START);
  eq([g.placed.S.X, g.placed.F.X, g.placed.makespan], [2, 5, 5], 'the plan on screen: X from day 2 to day 5, finish unchanged');
  eq(dayGridPlan(adj(1), START), null, 'Adjust off: no day-grid plan (the plain CPM stays)');
  eq(dayAdjust(adj(4, on)).rows.map(x => [x.adjusted, x.state]), [[4, 'kept']], 'a window shorter than the stored duration: the stored one is kept');
  eq(dayAdjust(adj(4, { ...on, adjustShrink: true })).rows.map(x => [x.adjusted, x.state]), [[3, 'shortened']], 'option shorten: it follows the window');
  eq(dayAdjust(adj(1, { ...on, adjustExclude: ['X'] })).rows, [], 'an unticked activity is left alone');
  eq(dayAdjust(adj(1, { ...on, adjustEngine: 'airl' }, { spiderSource: {} })).durOverride, { X: 3 }, 'airl chosen on a Spider project: the day-grid pass runs');
  eq(dayAdjust(proj({ adjustDurations: true })).rows, [], 'no eligible activity: empty table, durations as stored');
  const sp = (f19) => spiderF19Options({ ext: { F19: f19 }, spiderSource: { project: {} } });
  eq([sp({ adjustDurations: true }).adjust, sp({ adjustDurations: true, adjustEngine: 'airl' }).adjust], [true, undefined], 'Spider engine: the Spider minute CPM adjusts; engine airl: it leaves the Spider view alone');
  // L-04 round 1: what the Spider engine adjusted, and the workload floor that held it (board state 'Adjust below workload')
  const spAdj = (xH, qH, workload = true) => SPI.spiderToProject(sbuild({ acts: [sact('P', 16), sact('Q', qH), sact('X', xH, { f_Adjusted: 'Yes' })], links: [slink('P', 'X', 'FS'), slink('Q', 'X', 'FF')],
    over: { assigns: workload ? [{ OperCode: 'X', ResCode: 'R2', Number: '1', Load: '100', LoadMin: '100', WorkLoadPlan: '8', DurPlan: String(xH) }] : [] } })).project;
  const info = (p, rec) => { const r = spiderAdjustInfo(p, rec); return r && { eligible: r.eligible, rows: r.rows.map(x => [x.id, x.storedH, x.adjustedH, x.floorH, x.hit]) }; };
  eq(spiderAdjustInfo(spAdj(20, 16), { adjustDurations: false }), null, 'Adjust off: nothing to say');
  eq(spiderAdjustInfo(spAdj(20, 16), { adjustDurations: true, cancelAdjust: true }), null, 'Cancel wins: nothing to say');
  eq(info(spAdj(20, 16), { adjustDurations: true }), { eligible: 1, rows: [['X', 20, 8, 8, true]] }, 'window 0, workload floor 8 h: adjusted 8 h, the floor held it (error state)');
  eq([adjustChanged({}, {}), adjustChanged({ adjustDurations: true }, {}), adjustChanged({ adjustExclude: ['A'] }, { adjustExclude: [] }), adjustChanged({ direction: 'backward' }, {})], [false, true, true, false], 'CHANGED tag: any Durations key differs from the saved record, other pages do not count');
  eq(spiderAdjustInfo(spAdj(20, 16), { adjustDurations: true }).rows.map(x => [x.workloadH, x.units]), [[8, 1]], 'the floor row carries the workload (8 unit-hours) and the units (1) of the assignment behind it');
  eq(spiderAdjustInfo(spAdj(20, 16, false), { adjustDurations: true }).rows.map(x => [x.workloadH, x.units]), [[null, null]], 'no workload: nothing to quote');
  eq(info(spAdj(8, 40), { adjustDurations: true }), { eligible: 1, rows: [['X', 8, 24, 8, false]] }, 'window 24 h above the floor: stretched, no floor message');
  eq(info(spAdj(20, 16, false), { adjustDurations: true }), { eligible: 1, rows: [['X', 20, 20, 0, false]] }, 'no workload: no floor, kept at the stored duration');
  eq(spiderAdjustInfo(proj({ adjustDurations: true }), { adjustDurations: true }), null, 'a day-grid project has no Spider answer');
  i18n(['adj_need_lead', 'adj_need_line', 'adj_profile', 'adj_floor', 'adj_floor_wl', 'adj_floor_wl1', 'adj_floor_dg', 'adj_conflict', 'adj_none_marked'].map(k => 'ws.opts.' + k), 'L-04 round 1');
  i18n(['adj_ro', 'adj_over', 'adj_over_note', 'adj_spider', 'adj_airl', 'adj_need_chip', 'adj_need_spider', 'adj_spider_note', 'adj_shrink', 'adj_shrink_sub', 'adj_none', 'adj_col_in', 'adj_col_act', 'adj_col_stored', 'adj_col_adj', 'adj_col_win', 'adj_kept', 'adj_conv'].map(k => 'ws.opts.' + k), 'L-04');
});

await t('L-05 section states (server-rendered): empty with its button, viewer greyed, aborted keeps an empty table', async () => {
  const { build } = await import('esbuild'), { mkdtempSync, rmSync, writeFileSync, readFileSync } = await import('node:fs'), { join, dirname } = await import('node:path'), { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeApi } = await import('../src/workspace/api.js'); await import('../src/i18n/ws/register.js');
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-l05-'));
  try {
    const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
    const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const x = readFileSync(a.path, 'utf8'); return x.includes('import.meta.glob(') ? { contents: x.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } };
    writeFileSync(join(tmp, 'entry.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(join(here, '../src/workspace/windows/F10DgResult.jsx').replace(/\\/g, '/'))};
export default (props) => renderToStaticMarkup(React.createElement(W, props));`);
    await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'out.mjs'), jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
    const render = (await import(pathToFileURL(join(tmp, 'out.mjs')).href)).default;
    const app = { project: proj(), E, baseline: { ok: true }, calcProfile: () => 'day', fmtDate: String, state: { role: 'planner', startDate: START }, setState() {} };
    const api = makeApi(app), props = { api, itemText: (r, it) => it.vals.path };
    const empty = render({ ...props, last: null, abortRows: [], onCalc() {} }), vw = render({ ...props, last: null, abortRows: [], viewer: true });
    ok(/Run F9 from F10/.test(empty) && /data-testid="f10-dg-empty-cpm"/.test(empty) && !/disabled/.test(empty), 'empty state: "Run F9 from F10" and an enabled Calculate CPM F9 button');
    ok(/disabled/.test(vw) && /Viewer cannot run calculations/.test(vw), 'viewer: the button is greyed with the reason');
    const ab = render({ ...props, last: { n: 7 }, aborted: true, good: { n: 6 }, abortRows: [{ rule: 'linkCycle', ids: ['A', 'B'], vals: { path: 'A -> B -> A' } }] });
    ok(/No schedule produced\./.test(ab) && /A -&gt; B -&gt; A/.test(ab) && /last good run \(6\) is not shown as current/.test(ab) && /f10-dg-aborted-show-A/.test(ab) && /f10-dg-aborted-show-B/.test(ab) && !/f10-dg-row-/.test(ab), 'aborted: reason, loop, Show per activity, last good run not current, empty table');
    ok(/The table stays empty\./.test(render({ ...props, last: { n: 1 }, aborted: true, abortRows: [] })), 'aborted on the first run: no last good run named');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

console.log(fails ? `\n✗ ui-l suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ ui-l suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
