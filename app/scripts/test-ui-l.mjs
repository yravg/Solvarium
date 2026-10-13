// Pure logic behind the levelling / calculation UI boards L-01..L-13 (mock solvarium-ui-mock-levelling-calc). No DOM, synthetic data only.
// Usage: node scripts/test-ui-l.mjs
import { loadKit } from './agent-harness.mjs';
import { restoreUnknown } from '../src/workspace/logic/calcOptions.js';
import { targetCheck, backwardSummary, dayGridPlan } from '../src/workspace/logic/dayGridCalc.js';
import c04 from '../src/i18n/ws/c04.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const g = JSON.stringify(a), w = JSON.stringify(b); ok(g === w, m + (g === w ? '' : `  [got ${g}, want ${w}]`)); };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const i18n = (keys, m) => { eq(keys.filter(k => !c04.en[k] || !c04.id[k]), [], m + ': keys in en and id'); eq(keys.filter(k => c04.en[k] && c04.id[k] && ph(c04.en[k]) !== ph(c04.id[k])), [], m + ': placeholders match'); };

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

await t('L-01 i18n', () => i18n(['ws.opts.target_hint', 'ws.opts.target_bad', 'ws.opts.target_early', 'ws.opts.target_date_note', 'ws.opts.lb_title', 'ws.opts.lb_mode', 'ws.opts.lb_fin', 'ws.opts.lb_margin', 'ws.opts.lb_open'], 'L-01'));

await t('L-02 saved restoreBroken value that is not one of the four', () => {
  eq([restoreUnknown(null), restoreUnknown({}), restoreUnknown({ restoreBroken: 'all' }), restoreUnknown({ restoreBroken: 'none' })], [null, null, null, null], 'absent or valid: no note');
  eq(restoreUnknown({ restoreBroken: 'later' }), 'later', 'unknown value is returned for the note');
});
await t('L-02 / L-03 i18n', () => i18n(['ws.opts.restore_unknown', 'ws.opts.rv_nofloats_same'], 'L-02/03'));

console.log(fails ? `\n✗ ui-l suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ ui-l suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
