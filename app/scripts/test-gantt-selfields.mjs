// test:gantt-selfields — the Gantt "Select fields" window (Columns... in the table menu, Spider parity, help idh_dlgganttfields / idh_operganttcolumns):
// the Spider field list (groups, names, codes), the value binding to SchedMate's catalog (same units only), comparison columns, the Spider-file fallback,
// the gantt.fieldCols setting, find / sort. Optional gate: with Spider installed, every code and name is checked against sp.exe's own strings.
import { existsSync, readFileSync } from 'node:fs';
import { SPIDER_FIELDS, STANDARD, TREE, selectFieldRows, listFor, fieldValue, fieldSource, fieldColumns, hasCmp, hasExp, expModsOf, hasRisk, columnIds } from '../src/workspace/logic/spiderFieldList.js';
import * as E from '../src/engine/engine.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as G from '../src/workspace/logic/costCentres.js';
import * as M from '../src/workspace/logic/materials.js';
import { removeField } from '../src/workspace/logic/userFields.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import { daygridAnalysis } from '../src/workspace/logic/reserveView.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const proj = () => ({ name: 'T', startDate: '2024-07-15', defaultCal: 'C', calendars: {}, resources: [{ id: 'R', name: 'Crew', cap: 2, rate: 10 }],
  activities: [{ id: 'A', name: 'Dig', dur: 3, preds: [], req: { R: 1 } }, { id: 'B', name: 'Pour', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }] }] });

// 1. the list: Spider's eight groups under All standard, unique codes, the help's fields
const codes = SPIDER_FIELDS.map(f => f.code);
ok(new Set(codes).size === codes.length, 'every Spider code is listed once (' + codes.length + ' fields)');
ok(STANDARD.every(g => SPIDER_FIELDS.some(f => f.group === g)) && SPIDER_FIELDS.every(f => STANDARD.includes(f.group)), 'every field sits in one of the eight standard groups, none is empty');
ok(TREE[0] === 'all' && ['costs', 'centres', 'materials_obj', 'matsets', 'matcentres', 'user'].every(g => TREE.includes(g)), 'the tree has All standard, then Cost components, Cost centers, Materials, Material sets, Material centers, User defined');
const has = (code, name, group) => SPIDER_FIELDS.some(f => f.code === code && f.name === name && (!group || f.group === group));
ok(has('f_DRAGD', 'DRAG, Days', 'reserves') && has('ReservSuperH', 'Float super, Hours', 'reserves') && has('f_ReservNegFinD', 'Float negative, Finish, Days', 'reserves'), 'Reserves: DRAG, super and negative floats');
ok(has('Load', 'Workload', 'assign') && has('UnitPercent', 'Percent of volume [for teams]', 'assign'), 'Resource assignments: Workload ... Percent of volume [for teams]');
ok(has('f_fix_Consum', 'Consumption [Fixed]', 'materials') && has('PayBackMoment', 'Payback period', 'investment') && has('f_SPI', 'SPI(t)', 'eva'), 'Materials consumption, Investment analysis, Earned value analysis');
ok(has('DurProbD_MCPRB', 'Duration, Days [Probability Monte Carlo]', 'risk') && has('f_CritIndex', 'Criticality index', 'risk'), 'Risk analysis: Monte Carlo probability, criticality index');
// the screenshot of Spider's window (All standard, sorted by name): these rows in this order
const shot = [['ACWP', 'ACWP'], ['Adjustable duration', 'f_Adjusted'], ['Aggregated', 'f_Aggregated'], ['ASAP / ALAP', 'Alap'], ['Assigned resources', 'f_Resources'], ['BAC', 'f_BAC'],
  ['Background color', 'f_RowColor'], ['BCWP', 'BCWP'], ['BCWS', 'BCWS'], ['Calculate variance trends', 'CalcDif'], ['Calendar', 'Calen'], ['Canceled by switch or trigger', 'f_Canceled'],
  ['Code', 'Code'], ['Code WBS', 'BSC'], ['Comparison status [Baseline]', 'f_CompStatus'], ['Comparison status [Compared]', 'f_CompStatusCompared']];
const rows = selectFieldRows(catalog('activities', proj(), { invest: true })); // as the window asks (GanttSelectFields.jsx)
const all = listFor(rows, { node: 'all', by: 'name' }).map(r => [r.name, r.code]);
const pos = shot.map(([n, c]) => all.findIndex(([n2, c2]) => n2 === n && c2 === c));
ok(pos.every(i => i >= 0) && pos.every((i, k) => !k || i > pos[k - 1]), 'All standard sorted by name lists the rows of Spider\'s window in Spider\'s order');
ok(all.slice(0, 5).map(x => x[0]).join('|') === 'ACWP|Adjustable duration|Aggregated|ASAP / ALAP|Assigned resources', 'the list starts as Spider\'s does');
ok(rows.filter(r => r.own).every(r => !STANDARD.includes(r.group)), 'SchedMate-only fields stay out of All standard (own groups / SchedMate fields)');
ok(rows.some(r => r.own && r.group === 'extra' && r.field.key === 'dur' && r.code === 'sm.dur'), 'a SchedMate field whose alt name is a Spider code gets its own code (no clash)');

// 2. binding: same units only
const by = new Map(rows.map(r => [r.code, r]));
ok(by.get('DurPlanD').field && by.get('DurPlanD').field.key === 'remain', 'Duration, Days [Remaining] reads the remaining working days');
ok(by.get('DurPlan').field.key === 'durPlanH' && by.get('Reserv').field.key === 'tfH' && by.get('f_FreeReservH').field.key === 'ffH', 'the Hours twins never read the day-valued catalog columns (floats read the hour values of the Spider float set)');
ok(by.get('NPV').field.key === 'actNpv' && by.get('IRR').field.key === 'actIrr' && by.get('MIRR').field.key === 'actMirr', 'NPV / IRR / MIRR read the per-activity investment analysis (values hand-checked in test:fin-fin)');
ok(by.get('ReservD').field.key === 'tfD' && by.get('f_FreeReservD').field.key === 'ffD', 'Float total / free, Days read the float set days (Spider or day-grid row), else the CPM floats');
ok(by.get('f_DRAGH').field && by.get('f_DRAGH').field.alt === 'f_DRAGH', 'a catalog field named with the Spider code binds by code');
ok(fieldSource(by.get('Name'), proj()) === 'calc' && fieldSource(by.get('f_Model'), proj()) === 'none', 'value source: computed, or none (blank cells, marked in the list)');
// RS-FLD.1: how many of Spider's standard fields SchedMate computes. Raise COMPUTED_FLOOR with every field wired; a drop fails. Target: all of them.
const COMPUTED_FLOOR = 206;
const std = rows.filter(r => !r.own), computed = std.filter(r => r.field).length;
ok(std.length === SPIDER_FIELDS.length && computed >= COMPUTED_FLOOR, `computed standard fields: ${computed} of ${std.length} (floor ${COMPUTED_FLOOR})`);
// RS-FLD.5: a computed field never shows the Spider file cell (fieldValue reads the computation first). Only the codes with no rule SchedMate can
// derive may fall back to the file: Level, f_Materials, f_MessagesNew, SumVol, f_Model are blank in all 49 owner exports, AssIndex is Spider's internal
// assignment key (1 / 20000 in assignsHierarchy). The list may only shrink.
const NO_RULE = new Set(['Level', 'AssIndex', 'f_Materials', 'f_MessagesNew', 'SumVol', 'f_Model']);
const fileOnly = std.filter(r => !r.field).map(r => r.code);
ok(fileOnly.every(c => NO_RULE.has(c)), `only the no-rule codes fall back to the Spider file (got ${fileOnly.join(', ')})`);
// RS-FLD.2 floats on a day grid project (reserveView.daygridAnalysis, no Spider file), by hand: Mon-Fri 8 h days; A 3 d -> B 2 d, C 1 d alone.
// The project takes 5 days, so C has 4 days = 32 h of total, free and finish float; A and B have none. NumDays = the working days of each.
{
  const wk5 = [0, 1, 1, 1, 1, 1, 0], H = 60;
  const fp = { key: 'x', name: 'T', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk5, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: [{ id: 'A', name: 'Dig', dur: 3, preds: [] }, { id: 'B', name: 'Pour', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }] }, { id: 'C', name: 'Sign', dur: 1, preds: [] }] };
  const dg = daygridAnalysis(fp, '2024-07-15');
  const codes = ['Reserv', 'f_FreeReservH', 'f_ReservNumDays', 'f_ReservNegStartH', 'f_ReservNegStartD', 'f_ReservNegFinH', 'f_ReservNegFinD', 'ReservSuperH', 'ReservFinD', 'NumDays'];
  const fc2 = fieldColumns(fp, codes, { cpm: {}, sp: dg.ok ? (id) => dg.a.byCode.get(id) : null });
  const vals = (id) => fc2.cols.map(c => fc2.text(c, fp.activities.find(x => x.id === id))).join(',');
  ok(dg.ok && fc2.cols.length === codes.length && fc2.cols.every(c => !c.fromFile), 'float fields are computed columns on a day grid project');
  ok(vals('C') === '32,32,4,32,4,32,4,32,4,1', 'C: 32 h / 4 d of every float, 1 working day: ' + vals('C'));
  ok(vals('A') === '0,0,0,0,0,0,0,0,0,3' && vals('B') === '0,0,0,0,0,0,0,0,0,2', 'A, B on the critical path: no float, 3 and 2 working days: ' + vals('A') + ' | ' + vals('B'));
}

// RS-FLD.2 links, assignments, hours, by hand: A (3 d, 2 Crew) -> B FS, A -> C SS+1, C -> B FF; 8 h days. Chat: 2 messages on A.
{
  const lp = { ...proj(), activities: [{ id: 'A', name: 'Dig', dur: 3, preds: [], req: { R: 2 } }, { id: 'C', name: 'Form', dur: 2, preds: [{ id: 'A', type: 'SS', lag: 1 }] },
    { id: 'B', name: 'Pour', dur: 2, status: 'Active', remain: 1, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'C', type: 'FF', lag: 0 }] }],
    ext: { F74: { org: { chat: { threads: [{ scope: 'activity', activityId: 'A', messages: [{}, {}] }] } } } } };
  const fl = fieldColumns(lp, ['f_SuccOpers', 'f_SuccOpersEnd', 'f_PredOpersBeg', 'f_Resources', 'DurPlan', 'DurFact', 'DurSum', 'f_MessagesNumber'], { cpm: {} });
  const row = (id) => fl.cols.map(c => fl.text(c, lp.activities.find(x => x.id === id))).join(' | ');
  ok(row('A') === 'CSS+1; B | B | ' + ' | Crew | 24 | 0 | 24 | 2', 'A: successors CSS+1 and B ("; " between, as the Spider exports), from finish only B, 2 Crew, 24 h, 2 messages: ' + row('A'));
  ok(row('B') === ' |  | A | ' + ' | 8 | 8 | 16 | 0', 'B: predecessors to start only A (C FF ends at the finish), 8 h left of 16: ' + row('B'));
  const wl = fieldColumns(lp, ['WorkLoadSum', 'WorkLoadPlan', 'WorkLoadFact', 'NumDaysFact', 'NumDaysSum'], { cpm: {} }), wr = (id) => wl.cols.map(c => wl.text(c, lp.activities.find(x => x.id === id))).join(' | ');
  ok(wr('A') === '48 | 48 | 0 | 0 | ' && wr('B') === '0 | 0 | 0 | 1 | ', 'resource-hours = 2 Crew x 3 d x 8 h; B has done 1 working day; the cumulative days need NumDays (no float rows here): ' + wr('A') + ' / ' + wr('B'));
  const es = fieldColumns(lp, ['EarlyStart', 'EarlyFin', 'Start', 'Fin'], { cpm: { S: { A: 5 }, F: { A: 8 } }, early: { S: { A: 0 }, F: { A: 3 } }, fmtDay: String }), er = es.cols.map(c => es.text(c, lp.activities[0])).join(' | ');
  ok(er === '0 | 2 | 5 | 7', 'Start [Early] / Finish [Early] read the CPM under a levelled plan (inclusive finish day), Start / Finish the plan: ' + er);
}
// RS-FLD.2 Earned Value per activity, by hand (help idh_costanal): A costs 100 over 4 days of a 7-day week, data date day 2, 50 % done, 60 spent.
// BAC 100, BCWS 50, BCWP 50, ACWP 60, CV -10: CV% -10/60 = -16.667, SV% 0, CPI% 83.333, SPI% 100, PSc 50, PSp 50, PF 1.2, EAC 60 + 50 x 1.2 = 120,
// VAC -20, VAC% -20/120 = -16.667, TCPI (100 - 50) / (120 - 60) = 0.8333.
{
  const wk7 = [1, 1, 1, 1, 1, 1, 1], H = 30;
  const ep = { key: 'x', name: 'T', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', dataDate: 2,
    activities: [{ id: 'A', name: 'Dig', dur: 4, cost: 100, status: 'Active', actStart: 0, remain: 2, actCost: 60, preds: [] }] };
  const codes = ['f_PSc', 'f_PSp', 'SPI%', 'CPI%', 'SV%', 'CV%', 'f_TCPI', 'f_PF', 'f_EAC', 'f_VAC', 'f_VAC%'];
  const cpmE = E.solveCPM(ep), fc3 = fieldColumns(ep, codes, { cpm: cpmE });
  const got = fc3.cols.map(c => c.field.get(ep.activities[0], {}, ep.activities[0]));
  const want = [50, 50, 100, 83.3333, 0, -16.6667, 0.8333, 1.2, 120, -20, -16.6667];
  ok(fc3.cols.length === codes.length && got.every((v, i) => v != null && Math.abs(v - want[i]) < 1e-3), 'EVA fields by hand: ' + codes.map((c, i) => c + ' ' + (got[i] == null ? '-' : +got[i].toFixed(4))).join(', '));
  // the same project moved to data date 3 and re-solved: its own baseline now runs day 0 -> 3 + 2 left = 5, BCWS 3 / 5 x 100 = 60, PSc 60 (not the cached 50 of day 2)
  ep.dataDate = 3; const fc5 = fieldColumns(ep, ['f_PSc'], { cpm: E.solveCPM(ep) }), psp = fc5.cols[0].field.get(ep.activities[0], {}, ep.activities[0]);
  ok(psp != null && Math.abs(psp - 60) < 1e-3, 'EVA after a data-date move: PSc 60 (' + psp + ')');
}
// RS-FLD.2 earned schedule per activity, by hand (help idh_costanal / idh_operganttcolumns), same 7-day week, data date day 2 so AT = 2 working days:
// A 4 d, 50 % done: PV reaches BCWP 50 at 0 + 0.5 x 4 = day 2 -> ES 2, SV(t) 0 d = 0 h, SPI(t) 2 / 2 x 100 = 100.
// B 4 d, 25 % done (1 of 4 days), 3 days left: with no baseline version the project is its own baseline, so B's planned line runs day 0 -> 2 + 3 = 5:
// ES 0 + 0.25 x 5 = 1.25, SV(t) 1.25 - 2 = -0.75 d = -6 h (8 h day), SPI(t) 1.25 / 2 x 100 = 62.5. C not started and D complete: blank (started, unfinished only).
{
  const wk7 = [1, 1, 1, 1, 1, 1, 1], H = 30;
  const ep = { key: 'x', name: 'T', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', dataDate: 2,
    activities: [{ id: 'A', name: 'Dig', dur: 4, cost: 100, status: 'Active', actStart: 0, remain: 2, preds: [] }, { id: 'B', name: 'Form', dur: 4, cost: 100, status: 'Active', actStart: 0, remain: 3, preds: [] },
      { id: 'C', name: 'Pour', dur: 2, cost: 100, preds: [{ id: 'A', type: 'FS', lag: 0 }] }, { id: 'D', name: 'Survey', dur: 1, cost: 100, status: 'Complete', actStart: 0, preds: [] }] };
  const codes = ['f_ES', 'f_DeviationD', 'f_DeviationH', 'f_SPI'], fc4 = fieldColumns(ep, codes, { cpm: E.solveCPM(ep) });
  const got = (id) => fc4.cols.map(c => { const a = ep.activities.find(x => x.id === id), v = c.field.get(a, {}, a); return v == null ? '-' : +v.toFixed(4); }).join(',');
  ok(fc4.cols.length === 4 && fc4.cols.every(c => !c.fromFile), 'ES, SV(t) Days / Hours and SPI(t) are computed columns');
  ok(got('A') === '2,0,0,100' && got('B') === '1.25,-0.75,-6,62.5' && got('C') === '-,-,-,-' && got('D') === '-,-,-,-', 'earned schedule by hand: A ' + got('A') + ' | B ' + got('B') + ' | C ' + got('C') + ' | D ' + got('D'));
}

// 3. columns on a project: values, comparison, the Spider file, unknown codes dropped
const p = proj();
p.spiderSource = { activities: [{ Code: 'A', f_Model: '42', f_MessagesNew: '' }] };
ok(fieldSource(by.get('f_Model'), p) === 'file' && fieldSource(by.get('f_MessagesNew'), p) === 'none', 'a column present in the imported Spider file is the value source; a blank column is not');
const fc = fieldColumns(p, ['Name', 'DurPlanD', 'f_Model', 'Start|baseline', 'Name|baseline', 'Nope', 'Start|bogus'], { cpm: { S: { A: 0, B: 3 }, F: { A: 3, B: 5 } }, fmtDay: (d) => 'day' + d });
ok(fc.cols.map(c => c.id).join(',') === 'Name,DurPlanD,f_Model,Start|baseline', 'unknown codes and comparison on a field without one are dropped');
const a = p.activities[0];
ok(fc.text(fc.cols[0], a) === 'Dig' && fc.text(fc.cols[1], a) === '3' && fc.text(fc.cols[2], a) === '42' && fc.text(fc.cols[2], p.activities[1]) === '', 'cells: computed values and the Spider file cell (blank where the row has none)');
ok(fc.cols[3].name === 'Start [Baseline]' && hasCmp(fc.cols[3]) && fc.cols[2].fromFile, 'a comparison column is named [Baseline]; a file column says so');
ok(fieldValue(by.get('Name'), a, null) === 'Dig' && fieldValue(by.get('f_Model'), a, { f_Model: '' }) === null, 'fieldValue: computed first, a blank file cell is null');

// 4. find / sort
const drag = listFor(rows, { find: 'drag' });
ok(drag.length >= 2 && drag.every(r => /drag/i.test(r.code + r.name)), 'find matches the code or the name');
const byCode = listFor(rows, { node: 'eva', by: 'code' }).map(r => r.code);
ok(byCode.join() === [...byCode].sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })).join() && byCode.length === SPIDER_FIELDS.filter(f => f.group === 'eva').length, 'a group sorted by code lists only that group');
ok(listFor(rows, { node: 'matsets' }).length === 0, 'a group the project has nothing for is empty (the window says so)');

// 5. the setting
const s = normalizeSettings({ fieldCols: ['Name', 'Name', 7, '', 'has space', 'Start|baseline', ...Array.from({ length: 300 }, (_, i) => 'X' + i)] });
ok(s.fieldCols[0] === 'Name' && s.fieldCols[1] === 'Start|baseline' && s.fieldCols.length === 200, 'gantt.fieldCols: strings without blanks, no duplicates, at most 200');
ok(Array.isArray(normalizeSettings({}).fieldCols) && !normalizeSettings({}).fieldCols.length, 'no field columns by default');


// 6. the project's own objects: one field per cost component, cost centre, material, material set, material centre, with the expenditure types
{
  let cm = C.emptyModel(); const c1 = C.addComponent(cm, { code: 'MAT', name: 'Materials cost', basis: 'fixed', unitCost: 1 }); cm = c1.model;
  cm = C.addEntry(cm, { comp: c1.id, kind: 'activity', obj: 'A4', fix: 1000 }).model;
  let cc = G.emptyCentres(); const g1 = G.addCentre(cc, { code: 'SITE', name: 'Site' }); cc = G.setMember(g1.model, g1.id, 'component', c1.id, true);
  let mats = M.emptyMaterials(); const m1 = M.addMaterial(mats, { code: 'CEM', name: 'Cement', unit: 't', price: 90 }); mats = m1.model;
  const s1 = M.sets.add(mats, { code: 'KIT', name: 'Kit' }); mats = M.setMember(s1.model, 'sets', s1.id, m1.id, true);
  const k1 = M.centres.add(mats, { code: 'BLD', name: 'Building' }); mats = M.setMember(k1.model, 'centres', k1.id, m1.id, true);
  mats = M.addEntry(mats, { mat: m1.id, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 3, timing: 'even' }).model;
  mats = M.addEntry(mats, { mat: s1.id, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 2, timing: 'even' }).model;
  const q = { ...E.buildConstruction(), dataDate: 0, ext: { F32: cm, F58: cc, F59: mats } };
  const cx = { E, cpm: E.solveCPM(q), day0: Date.UTC(2024, 6, 15), unit: 'wd' };
  const or = selectFieldRows(catalog('activities', q, cx)), g = (grp) => or.filter(r => r.group === grp);
  ok(g('costs').length === 1 && g('centres').length === 1 && g('materials_obj').length === 1 && g('matsets').length === 1 && g('matcentres').length === 1,
    'Cost components, Cost centers, Materials, Material sets and Material centers list one field per object of the project');
  const a4 = q.activities.find(x => x.id === 'A4'), v = (grp, exp) => fieldValue({ ...g(grp)[0], exp }, a4, null);
  ok(v('costs') === 1000 && v('costs', 'remaining') === 1000 && v('costs', 'actual') === 0 && v('costs', 'fixed') === 1000, 'cost component on its activity: cumulative, remaining, actual (data date 0), fixed');
  ok(v('centres') === 1000 && v('centres', 'remaining') === 1000, 'cost centre of the component carries the same cost');
  ok(v('materials_obj') === 5 && v('matsets') === 2 && v('matcentres') === 5, 'materials: 3 t direct + 2 kits of 1 t; the set counts 2 kits; the centre sums its members');
  ok(v('materials_obj', 'fixed') === 5 && v('materials_obj', 'profile') === 0, 'the Fixed / Profile types take the consumption of that entry mode');
  ok(expModsOf(g('costs')[0]).length === 7 && expModsOf(g('centres')[0]).join() === 'remaining,actual,cumulative' && !hasExp(by.get('CostPlan')), 'Fixed / Per hour / Per volume / Profile for components, materials, sets only; standard fields take none');
  const ids = columnIds([g('costs')[0], by.get('Name')], { cmp: ['current'], exp: ['remaining', 'cumulative'], risk: ['target', 'mc'] });
  const cc0 = g('costs')[0].code;
  ok(ids.join() === [cc0 + '|remaining', cc0, cc0 + '|target', cc0 + '|mcOpt', cc0 + '|mcExp', cc0 + '|mcPess', 'Name'].join(), 'Show: one column per expenditure type and risk column of an object field; a standard field gets its plain column');
  const fc2 = fieldColumns(q, [cc0 + '|actual', cc0 + '|target', 'Name|actual', cc0 + '|x'], cx);
  ok(fc2.cols.map(c => c.name).join() === 'Materials cost [Actual],Materials cost [Target]' && fc2.cols[1].riskNa && fc2.text(fc2.cols[1], a4) === '', 'column names carry the type; a risk column is blank and says why; invalid ids are dropped');
  ok(fc2.value(fc2.cols[0], a4) === 0 && typeof fc2.value(fieldColumns(q, [cc0], cx).cols[0], a4) === 'number', 'value() gives the raw value the header sort orders by');
  ok(hasRisk(g('costs')[0]) && !hasRisk(by.get('Fin')), 'risk columns for object fields; standard fields have theirs in the Risk analysis group');
}

// RS-FLD.2 material totals on the activity row: A4 consumes 3 t fixed + a profile of 1 t at the start and 2 t at the finish, and supplies 4 t itself
{
  let mats = M.emptyMaterials(); const m1 = M.addMaterial(mats, { code: 'CEM', name: 'Cement', unit: 't', price: 90 }); mats = m1.model;
  for (const e of [{ mode: 'fixed', qty: 3 }, { mode: 'profile', atStart: 1, atFinish: 2 }, { mode: 'fixed', qty: -4 }]) mats = M.addEntry(mats, { mat: m1.id, kind: 'activity', obj: 'A4', timing: 'even', ...e }).model;
  const q = { ...E.buildConstruction(), dataDate: 0, ext: { F59: mats } }, cx = { E, cpm: E.solveCPM(q), day0: Date.UTC(2024, 6, 15), unit: 'wd' };
  const mb = new Map(selectFieldRows(catalog('activities', q, cx)).map(r => [r.code, r])), a4 = q.activities.find(x => x.id === 'A4'), a1 = q.activities.find(x => x.id === 'A1');
  const vals = (codes, a) => codes.map(c => fieldValue(mb.get(c), a, null));
  ok(vals(['f_sum_Consum', 'f_pln_Consum', 'f_act_Consum', 'f_fix_Consum', 'f_prf_Consum', 'f_vol_Consum'], a4).join() === '6,6,0,3,3,', 'consumption: cumulative, remaining, actual (data date 0), fixed, profile; per volume blank without a volume');
  ok(Math.abs(fieldValue(mb.get('f_tim_Consum'), a4, null) - 6 / (a4.dur * 8)) < 1e-9, 'consumption per hour = cumulative / working hours');
  ok(vals(['f_sum_Supply', 'f_pln_Supply', 'f_act_Supply', 'f_sum_Total', 'f_pln_Total', 'f_act_Total'], a4).join() === '4,4,0,10,10,0', 'supply = the negative entry; Total = supplied + consumed');
  ok(vals(['f_sum_Consum', 'f_sum_Supply', 'f_sum_Total'], a1).join() === ',,', 'an activity without materials shows blanks');
}

// 7. header sort on a field column, Delete of a user field
const s2 = normalizeSettings({ fieldCols: ['Name'], sortKey: 'f:Name' }), s3 = normalizeSettings({ fieldCols: [], sortKey: 'f:Name' });
ok(s2.sortKey === 'f:Name' && s3.sortKey === null, 'sort key f:<id> holds while that column is on screen');
{
  const u = { ...proj(), ext: { F49: { fields: [{ code: 'Zone', name: 'Zone', type: 'text' }], values: { A: { Zone: 'N' } } } } };
  const ur = selectFieldRows(catalog('activities', u, {})).find(r => r.group === 'user');
  ok(ur && ur.code === 'Zone' && ur.field.uf.code === 'Zone' && !removeField(u, 'Zone').ext.F49.fields.length, 'a user field is listed under User defined and Delete removes it (removeField)');
}
// 8. optional gate: the installed Spider's own strings
const EXE = process.env.SPIDER_EXE || 'C:/Program Files (x86)/English Spider/Desktop/sp.exe';
if (existsSync(EXE)) {
  const strs = new Set(readFileSync(EXE).toString('latin1').split('\0'));
  const missCode = codes.filter(c => !strs.has(c)), missName = SPIDER_FIELDS.filter(f => !strs.has(f.name)).map(f => f.code);
  ok(!missCode.length, 'sp.exe: every code is a Spider field code' + (missCode.length ? ' (missing ' + missCode.join(', ') + ')' : ''));
  ok(missName.join() === 'f_Materials,FixPercent', 'sp.exe: every name is Spider\'s own string except the two the help alone names (Layer, Fixed volume)' + (missName.length ? ' [' + missName.join(', ') + ']' : ''));
} else console.log('  - SKIP sp.exe gate (Spider not installed; SPIDER_EXE)');

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
