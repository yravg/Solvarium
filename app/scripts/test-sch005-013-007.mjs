// SCH-005 / SCH-013 / SCH-007 on the Spider minute CPM and the calculation report.
//   SCH-005  "without calculating floats": the F06 / F19 option (project.ext.F06.floats === false) now reaches the Spider minute CPM. Spider keeps total float, finish float and the ALAP dates and
//            leaves the free / flex / super / negative families and the critical type blank (probe MODE09_cpm_withoutfloat, Spider Project Academy 23.08, WITHOUTFLOAT = Y). The per-activity re-solve of the
//            DRAG loop never reads a float, so it skips the float set whatever the option says (speed only: the drag numbers are the same).
//   SCH-013  "Fill reason for delay": per activity the link that holds its start, in Spider's own f_DelayReason text (probes CPM01 .. CPM44; F19 option fillDelay, default on).
//   SCH-007  calculation report: the §6.1 abort "a skill of productivity type with no productivity" and the warning "material or cost overrun" (F18 limits); every item names the activities to select.
// Hand-computed on synthetic Spider JSON (scripts/spider-synth.mjs; calendar Mon-Fri 08-12 + 13-17; 2026-01-19 is a Monday). No client data; the expected texts are Spider's own (the calendar code is the synthetic 'CAL').
// ASSUMED (not in a probe): a tie between two links that both fix the start goes to the LAST link of the table (probe CPM25 shows the second of two); a hammock reports its finish-side driver;
// an activity whose start is held by a constraint alone (no link at that instant) has no text; an unstarted activity at the data date whose started predecessors' links lie in the past names the first such link
// (real export CPM_5); a skill has "no productivity" when none of its members has one.
// Real-export gate (SKIPs without AIRL_SPIDER_DIR): the f_DelayReason of the owner's Spider CPM exports, whitespace at the end trimmed (the export trims it).
//
// Usage: node scripts/test-sch005-013-007.mjs
import * as SP from '../src/io/spider.js';
import { spiderAnalysis, spiderF19Options } from '../src/analysis/parity/api.js';
import { computeSpiderDrag, makeSpiderSolver } from '../src/analysis/parity/spiderDrag.js';
import { linkDelayText } from '../src/analysis/parity/spiderDelay.js';
import { spiderCell } from '../src/analysis/gantt/spiderCols.js';
import { checkAborts, checkWarnings, ABORT_RULES } from '../src/workspace/logic/calcReport.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { spiderFixture, SPIDER_KEYS, SPIDER_PROGRESS_KEYS } from './fixtures.mjs';
import c04 from '../src/i18n/ws/c04.json' with { type: 'json' };

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const proj = (acts, links = [], over = {}) => SP.spiderToProject(build({ start: sd(2026, 1, 19, 8), acts, links, over })).project;
const withExt = (p, id, rec) => ({ ...p, ext: { ...(p.ext || {}), [id]: rec } });
const run = (acts, links = [], ext = {}, over = {}) => { let p = proj(acts, links, over); for (const [k, v] of Object.entries(ext)) p = withExt(p, k, v); return spiderAnalysis(p); };
const nm = (c) => ({ Name: 'Act ' + c });
const text = (c, name, type, lag = '') => `Activity "Act ${name}" (Code: ${name}); Type: ${type};  Calendar: CAL;  Lag: ${lag}`.trimEnd();

// the diamond of probe MODE09: A 8 h, B 16 h, C 40 h, D 8 h; FS A->B, A->C, B->D, C->D; data date Mon 19/01/2026 08:00
const diamond = (ext) => run([act('A', 8, nm('A')), act('B', 16, nm('B')), act('C', 40, nm('C')), act('D', 8, nm('D'))], [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')], ext);

t('SCH-005 probe MODE09: without floats keeps total / finish float and the ALAP dates, blanks the other float families and the critical type', () => {
  const a = diamond({ F06: { floats: false } }), B = a.byCode.get('B');
  eq(iso(a.finish), '2026-01-27 17:00', 'project finish Tue 27/01 17:00');
  eq([B.tfH, B.tfD, B.finFloatH, B.finFloatD], [24, 3, 24, 3], 'B: Reserv 24 h = 3 d, ReservFin 24 h = 3 d');
  eq([iso(a.res.alap.LS[a.net.tasks.findIndex(x => x.code === 'B')]), iso(a.res.alap.LF[a.net.tasks.findIndex(x => x.code === 'B')])], ['2026-01-23 08:00', '2026-01-26 17:00'], 'B AlapStart / AlapFin Fri 23/01 08:00 - Mon 26/01 17:00');
  eq(['A', 'B', 'C', 'D'].map(c => a.byCode.get(c).critical), [true, false, true, true], 'critical A, C, D');
  const f = B.fields;
  eq([f.Reserv, f.ReservFinH, f.f_FreeReservH, f.f_ReservNegStartH, f.f_ReservNegFinH, f.f_FlexStartH, f.f_FlexFinH, f.ReservSuperH, f.f_CritType], [24, 24, '', '', '', '', '', '', ''], 'B export: Reserv 24, ReservFinH 24, the free / neg / flex / super fields and the type are blank');
  eq([a.byCode.get('A').fields.f_Critical, a.byCode.get('A').fields.f_CritType, a.byCode.get('A').critType], ['1', '', null], 'A: f_Critical 1, f_CritType blank');
  eq([B.freeH, B.superH, B.flexStartH, B.flexFinH, B.numDays], [null, null, null, null, 2], 'no free / super / flex rows (null), NumDays kept');
  ok(a.project && a.project.numDays > 0, 'the project summary is still produced');
});

t('SCH-005 without the option the full float set is untouched (type P, free float, super reserve)', () => {
  const a = diamond({}), B = a.byCode.get('B');
  eq([B.freeH, B.critType, a.byCode.get('A').critType, a.byCode.get('A').fields.f_CritType], [24, null, 'P', 'P'], 'B free float 24 h, A critical type P');
  eq(typeof B.superH, 'number', 'B super reserve present');
  eq(spiderF19Options(proj([act('A', 8)])), {}, 'no option record: nothing is passed to the engine');
  eq(spiderF19Options(withExt(proj([act('A', 8)]), 'F06', { floats: false })), { withoutFloat: true }, 'F06 floats false -> withoutFloat');
  eq(spiderF19Options(withExt(proj([act('A', 8)]), 'F19', { fillDelay: false })), { fillDelay: false }, 'F19 fillDelay false -> fillDelay false');
});

t('SCH-005 DRAG: same numbers with and without the float set; the per-activity re-solve does not compute it', () => {
  const a = diamond({}), b = diamond({ F06: { floats: false } });
  const d1 = computeSpiderDrag(a.net), d2 = computeSpiderDrag(b.net);
  const byCode = (d, net) => Object.fromEntries(net.tasks.map((x, i) => [x.code, d.hours[i]]));
  eq(byCode(d1, a.net), { A: 8, B: 0, C: 24, D: 8 }, 'DRAG hours A 8, B 0, C 24, D 8 (probe f_DRAGH)');
  eq(byCode(d2, b.net), byCode(d1, a.net), 'the same with the without-floats option');
  const S = makeSpiderSolver(a.net);
  ok(S.solve({}).floats != null, 'the base solve keeps its float set');
  eq(S.solve({ dur: { 0: 0 } }, 0).floats, null, 'a removal re-solve skips the float set');
});

t('SCH-013 probes CPM01 / CPM02 / CPM05 / CPM07 / CPM09 / CPM15: Spider f_DelayReason text of the link that holds the start', () => {
  let a = run([act('A', 24, nm('A')), act('B', 16, nm('B'))], [link('A', 'B')]);
  eq([a.byCode.get('A').fields.f_DelayReason, a.byCode.get('B').fields.f_DelayReason], ['', text('A', 'A', 'Finish-Start')], 'CPM01 FS: B names A, A has none');
  eq(a.byCode.get('B').delayReason, { kind: 'link', pred: 'A', type: 'FS', text: text('A', 'A', 'Finish-Start') }, 'the row carries the reason as an object too');
  a = run([act('A', 40, nm('A')), act('B', 16, nm('B'))], [link('A', 'B', 'SS', 1, 'Day')]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['2026-01-20 08:00', text('A', 'A', 'Start-Start', '1 days')], 'CPM02 SS lag 1 day');
  a = run([act('A', 32, nm('A')), act('B', 16, nm('B'))], [link('A', 'B', 'FS', -1, 'Day')]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['2026-01-22 08:00', text('A', 'A', 'Finish-Start', '-1 days')], 'CPM05 FS lag -1 day');
  a = run([act('A', 16, nm('A')), act('B', 8, nm('B'))], [link('A', 'B', 'FS', 4, 'Hour')]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['2026-01-21 13:00', text('A', 'A', 'Finish-Start', '4 hours')], 'CPM07 FS lag 4 hours');
  a = run([act('A', 16, nm('A')), act('B', 16, nm('B'))], [{ ...link('A', 'B', 'FS', 1, 'Day'), Severity: 'Strict' }]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['2026-01-22 08:00', text('A', 'A', 'Finish-Start', '1 days') + ';  Strict'], 'CPM09 strict link');
  a = run([act('A', 16, nm('A')), act('B', 16, nm('B'))], [link('A', 'B', 'FS', 2, 'Day', 'C24')]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['2026-01-23 08:00', `Activity "Act A" (Code: A); Type: Finish-Start;  Calendar: C24;  Lag: 2 days`], 'CPM15 lag counted in the round-the-clock calendar');
});

t('SCH-013 probes CPM08 / CPM22 / CPM25 / CPM26: diamond, hammock, tie, FF', () => {
  const a = diamond({});
  eq(['A', 'B', 'C', 'D'].map(c => a.byCode.get(c).delayReason && a.byCode.get(c).delayReason.pred || ''), ['', 'A', 'A', 'C'], 'CPM08 diamond: D is held by C (the later predecessor), B and C by A');
  const h = run([act('MS1', 0, nm('MS1')), act('H', 0, { ...nm('H'), DPH: 'Hammock' }), act('MS2', 0, nm('MS2')), act('WORK', 24, nm('WORK'))],
    [link('MS1', 'WORK'), link('WORK', 'MS2'), link('MS1', 'H', 'SS'), link('MS2', 'H', 'FF')]);
  eq(['MS1', 'WORK', 'MS2', 'H'].map(c => h.byCode.get(c).fields.f_DelayReason), ['', text('MS1', 'MS1', 'Finish-Start'), text('WORK', 'WORK', 'Finish-Start'), text('MS2', 'MS2', 'Finish-Finish')], 'CPM22: WORK by MS1 (a link at the data date counts), MS2 by WORK, the hammock by its finish-side driver MS2');
  const tie = run([act('A', 16, nm('A')), act('B', 16, nm('B')), act('C', 8, nm('C'))], [link('A', 'C'), link('B', 'C')]);
  eq(tie.byCode.get('C').delayReason.pred, 'B', 'CPM25: A and B end together, the last link of the table (B) is named [ASSUMED rule]');
  const ff = run([act('A', 32, nm('A')), act('B', 16, nm('B')), act('C', 24, nm('C')), act('D', 8, nm('D'))], [link('A', 'B', 'FF'), link('A', 'C', 'SF'), link('B', 'D'), link('C', 'D')]);
  eq([iso(ff.byCode.get('B').ES), ff.byCode.get('B').fields.f_DelayReason], ['2026-01-21 08:00', text('A', 'A', 'Finish-Finish')], 'CPM26 FF: B named after A');
  eq(ff.byCode.get('C').fields.f_DelayReason, '', 'CPM26 SF: C starts at the data date, the SF link does not hold it: no text');
});

t('SCH-013 non-binding cases give no text (CPM04 SF, CPM06 SS -1 d, CPM19 SNE, CPM38 constraint)', () => {
  let a = run([act('A', 24, nm('A')), act('B', 16, nm('B'))], [link('A', 'B', 'SF')]);
  eq(a.byCode.get('B').fields.f_DelayReason, '', 'CPM04 SF: empty');
  a = run([act('A', 40, nm('A')), act('B', 24, nm('B'))], [link('A', 'B', 'SS', -1, 'Day')]);
  eq(a.byCode.get('B').fields.f_DelayReason, '', 'CPM06 SS -1 day: empty');
  a = run([act('A', 16, { ...nm('A'), StartDir: sd(2026, 1, 21, 8) })]);
  eq([iso(a.byCode.get('A').ES), a.byCode.get('A').fields.f_DelayReason, a.byCode.get('A').delayReason], ['2026-01-21 08:00', '', null], 'CPM19 start no earlier than: empty');
  a = run([act('A', 8, { ...nm('A'), StartDir: sd(2026, 1, 21, 13) }), act('B', 8, nm('B'))], [link('A', 'B')]);
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason, a.byCode.get('A').fields.f_DelayReason], ['2026-01-22 13:00', text('A', 'A', 'Finish-Start'), ''], 'CPM38: A has the constraint (empty), B names A');
});

t('SCH-013 option off (F19 fillDelay false): no reason is filled', () => {
  const a = run([act('A', 24, nm('A')), act('B', 16, nm('B'))], [link('A', 'B')], { F19: { fillDelay: false } });
  eq([a.byCode.get('B').delayReason, a.byCode.get('B').fields.f_DelayReason], [null, ''], 'B has no reason');
  eq(iso(a.byCode.get('B').ES), '2026-01-22 08:00', 'the dates do not change');
});

t('SCH-013 linkDelayText: percent-of-volume lag (CPM10), double lag (CPM27), empty unit', () => {
  const pred = { name: 'Act A', code: 'A' };
  eq(linkDelayText({ TypeSF: 'Start-Start', Lag: '50', LagUnit: 'Percent of Volume', LagType: 'Volume', Calen: '' }, pred, '1'), 'Activity "Act A" (Code: A); Type: Start-Start;  Calendar: ;  Lag: 50 volume units', 'CPM10: volume lag, no link calendar: blank calendar');
  eq(linkDelayText({ TypeSF: 'Start-Start', Lag: '50', LagUnit: '% of volume', LagType: 'Volume', Calen: '1' }, pred, 'P'), 'Activity "Act A" (Code: A); Type: Start-Start;  Calendar: 1;  Lag: 50 % of volume', 'real export: % of volume kept, link calendar printed');
  eq(linkDelayText({ TypeSF: 'Start-Start', Lag: '4000', LagUnit: 'Unit of volume', LagType: 'Volume', Calen: '1' }, pred, 'P'), 'Activity "Act A" (Code: A); Type: Start-Start;  Calendar: 1;  Lag: 4000 volume units', 'real export: Unit of volume reads volume units');
  eq(linkDelayText({ TypeSF: 'Finish-Start', Lag: '0', LagUnit: 'Day', LagType: 'Time', f_Double: 'Yes', f_Lag2: '1', f_LagUnit2: 'Day', f_LagType2: 'Time', f_Calen2: '1' }, pred, '1'),
    'Activity "Act A" (Code: A); Type: Finish-Start;  Calendar: 1;  Lag: ; Lag calendar 2: 1;  Lag 2: 1 days', 'CPM27: double lag');
  eq(linkDelayText({ TypeSF: 'Finish-Start' }, pred, '1'), 'Activity "Act A" (Code: A); Type: Finish-Start;  Calendar: 1;  Lag:', 'no lag fields: empty lag (text trimmed), project calendar');
});

t('SCH-013 a link out of the 00Str milestone names it; a start at the data date over past links names the started predecessor', () => {
  let a = run([act('00Str', 0, { Name: 'Start' }), act('A', 16, nm('A'))], [link('00Str', 'A')]);
  eq([iso(a.byCode.get('A').ES), a.byCode.get('A').fields.f_DelayReason, iso(a.byCode.get('00Str').ES), a.byCode.get('00Str').fields.f_DelayReason], ['2026-01-19 08:00', 'Activity "Start" (Code: 00Str); Type: Finish-Start;  Calendar: CAL;  Lag:', '2026-01-19 08:00', ''], 'A starts at the data date: the text names 00Str, a milestone row at the data date with no reason of its own');
  a = run([act('P', 16, { ...nm('P'), FactStart: sd(2026, 1, 15, 8), FactFin: sd(2026, 1, 16, 17) }), act('B', 16, nm('B'))], [link('P', 'B')]);
  eq([a.byCode.get('P').status, iso(a.byCode.get('B').ES), a.byCode.get('B').fields.f_DelayReason], ['Complete', '2026-01-19 08:00', text('P', 'P', 'Finish-Start')], 'B at the data date after a Complete P: named after P [ASSUMED rule]');
});

t('SCH-013 the Gantt delay-reason column shows the CPM text', () => {
  const a = run([act('A', 24, nm('A')), act('B', 16, nm('B'))], [link('A', 'B')]), B = a.byCode.get('B');
  eq(spiderCell('dly', B, { delayText: B.delayReason.text }).text, text('A', 'A', 'Finish-Start'), 'cell text');
});

// ---- real exports
console.log('fixture gate: f_DelayReason of the Spider CPM exports (AIRL_SPIDER_DIR)');
{
  const found = [...SPIDER_KEYS, ...SPIDER_PROGRESS_KEYS, 'spider-client-a-cpd'].map(k => [k, spiderFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map spider-client-a ... in scripts/fixtures.local.json or AIRL_SPIDER_MAP)');
  for (const [key, file] of found) t(`${key}: f_DelayReason reproduced`, () => {
    const txt = readFileSync(file, 'utf8').replace(/^﻿/, ''), spj = JSON.parse(txt), a = spiderAnalysis(SP.spiderToProject(txt).project);
    if (!spj.activities.some(x => x.f_DelayReason)) return console.log('      - SKIP: the export carries no f_DelayReason');
    let n = 0, bad = [];
    for (const x of spj.activities) {
      const row = a.byCode.get(String(x.Code));
      if (!row) continue;
      n++; const want = String(x.f_DelayReason || '').trimEnd(), got = String(row.fields.f_DelayReason || '').trimEnd();
      if (got !== want) bad.push(`${x.Code}: want ${JSON.stringify(want)} got ${JSON.stringify(got)}`);
    }
    if (bad.length) console.log('      ' + bad.slice(0, 4).join(' | '));
    ok(bad.length === 0, `${key}: ${n - bad.length}/${n} reasons`);
  });
}

// ---- SCH-007
const skillProject = (skillMeta) => {
  const p = proj([act('A', 16, nm('A'))], [], { resourcesSkills: [{ Code: 'SK1', Name: 'Welders', ContentCodes: 'R R1 100 |R R2 100' }], resourcesMults: [{ Code: 'CR1', Name: 'Crew', ContentCodes: '1 SK1 P 100' }], assignsResourcesMults: [{ OperCode: 'A', Code: 'CR1' }] });
  return withExt(p, 'F51', { v: 1, skills: { SK1: skillMeta } });
};

t('SCH-007 abort: a skill of productivity type with no productivity (§6.1), named with the activities that use it', () => {
  eq(ABORT_RULES.includes('skillNoProductivity'), true, 'rule in the catalogue');
  let r = checkAborts(skillProject({ type: 'productivity', prod: {} }));
  const rule = r.rules.find(x => x.id === 'skillNoProductivity');
  eq([rule.state, rule.items.length], ['fail', 1], 'one item');
  eq([rule.items[0].ids, rule.items[0].vals.skill], [['A'], 'SK1'], 'ids = the activities that use the skill (the Show button selects them), skill code in the values');
  eq(r.aborts.some(a => a.rule === 'skillNoProductivity' && a.key === 'skillNoProductivity:SK1:A'), true, 'listed among the aborts');
  r = checkAborts(skillProject({ type: 'productivity', prod: { R1: 5 } }));
  eq(r.rules.find(x => x.id === 'skillNoProductivity').state, 'pass', 'one member with a productivity: pass');
  r = checkAborts(skillProject({ type: 'quantity', prod: {} }));
  eq(r.rules.find(x => x.id === 'skillNoProductivity').state, 'pass', 'a skill by quantity needs none: pass');
  eq(checkAborts(proj([act('A', 8)])).rules.find(x => x.id === 'skillNoProductivity').state, 'pass', 'no skills: pass');
  const unused = withExt(proj([act('A', 8)]), 'F51', { v: 1, skills: { SK1: { type: 'productivity', prod: {} } } }), ur = checkAborts(unused);
  eq([ur.rules.find(x => x.id === 'skillNoProductivity').state, ur.aborts.length], ['pass', 0], 'a half-configured skill no activity uses does not abort the calculation');
  eq(checkAborts(proj([act('A', 8)])).rules.map(x => x.id), ABORT_RULES, 'rules come in catalogue order');
});

t('SCH-007 warning: material or cost overrun of an F18 limit against the plan on screen (the whole amount is drawn at the activity start)', () => {
  const p = proj([act('A', 8, nm('A')), act('B', 8, nm('B'))]);
  const day0 = Date.UTC(2026, 1 - 1, 19), D = 86400000;
  const plan = { S: { A: 0, B: 1 }, F: { A: 1, B: 2 }, makespan: 2 };
  const ctx = (limits) => ({ limits, startMs: (id) => day0 + plan.S[id] * D });
  const L = (extra) => ({ id: 'cem', use: { A: 60, B: 50 }, cumulative: false, periods: [{ from: day0, to: day0 + 7 * D, cap: 100 }], ...extra });
  const w = checkWarnings(p, plan, ctx([L()])).rules.find(x => x.id === 'materialOverrun');
  eq([w.state, w.items.length], ['fail', 1], 'A 60 + B 50 start in the week, cap 100: one overrun');
  eq([w.items[0].ids, w.items[0].vals.limit, w.items[0].vals.used, w.items[0].vals.cap], [['A', 'B'], 'cem', 110, 100], 'the activities drawing in the period, the limit, 110 against 100');
  eq(checkWarnings(p, plan, ctx([L({ periods: [{ from: day0, to: day0 + 7 * D, cap: 110 }] })])).rules.find(x => x.id === 'materialOverrun').state, 'pass', 'cap 110: pass (a draw equal to the cap is fine)');
  const cum = checkWarnings(p, plan, ctx([L({ cumulative: true, periods: [{ from: day0, to: day0 + D, cap: 70 }, { from: day0, to: day0 + 7 * D, cap: 100 }] })])).rules.find(x => x.id === 'materialOverrun');
  eq(cum.items.map(i => [i.vals.cap, i.vals.used]), [[100, 110]], 'cumulative: the first period (60 <= 70) is fine, the running total passes 100 in the second');
  eq(checkWarnings(p, plan, ctx([])).rules.find(x => x.id === 'materialOverrun').state, 'pass', 'no limits set: nothing to check');
  eq(checkWarnings(p, plan, {}).rules.find(x => x.id === 'materialOverrun').state, 'pass', 'no context: pass');
});

t('SCH-007 i18n: label and item text (en + id) for the new rules', () => {
  for (const k of ['ws.calc.rule_skillnoproductivity', 'ws.calc.item_skillnoproductivity', 'ws.calc.item_materialoverrun']) ok(!!c04.en[k] && !!c04.id[k], k);
});

console.log(fails ? `\n✗ sch005-013-007 suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ sch005-013-007 suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
