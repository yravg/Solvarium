// test:spider-fields-golden — the Spider Select-fields golden gate (RS-FLD.2): every Select-fields column SchedMate computes (fieldSource 'calc'),
// opened the way the app opens a Spider file (spider-fields-golden-lib.mjs openExport: the Gantt's fieldColumns ctx), against the cell of the export's
// `activities` table. Synthetic part (CI): a hand-computed Spider file and the normalising rules. Optional part: the owner's CPM exports
// (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP, keys SPIDER_KEYS and their '-cpd' twins) print a per-field match table; a field in EXACT must match every cell.
// SKIP without the exports.
import { existsSync } from 'node:fs';
import { openExport, compareField, scoreExport, spiderMoment } from './spider-fields-golden-lib.mjs';
import { build, act, link, sd } from './spider-synth.mjs';
import { spiderFixture, SPIDER_KEYS } from './fixtures.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// 1. normalising
console.log('1. normalising');
ok(spiderMoment('01/06/20  15:37:09') === Date.UTC(2020, 0, 6, 15, 37, 9) && spiderMoment('06.01.2020 08:00') === Date.UTC(2020, 0, 6, 8) && spiderMoment('') === null, 'export moments: MM/DD/YY hh:mm:ss and DD.MM.YYYY');
const day0 = Date.UTC(2024, 0, 1), R = (code, type, num) => ({ code, field: { type, num: !!num } });
ok(compareField(R('Fin', 'date'), 1, '01/02/24  17:00:00', { day0 }).ok && compareField(R('Fin', 'date'), 1, '01/03/24  00:00:00', { day0 }).ok, 'a finish day: the moment\'s calendar day, a finish at midnight the day before');
ok(compareField(R('Start', 'date'), 2, '01/03/24  00:00:00', { day0 }).ok && !compareField(R('Start', 'date'), 1, '01/03/24  00:00:00', { day0 }).ok, 'a start at midnight is that day');
ok(compareField(R('Reserv', 'number', 1), 16, '16.0000001').ok && !compareField(R('Reserv', 'number', 1), 16, '16.5').ok, 'numbers: equal within 0.01');
ok(compareField(R('f_Critical', 'bool'), true, '1').ok && compareField(R('Split', 'enum'), 'No', 'No').ok && !compareField(R('f_Critical', 'bool'), false, '1').ok, 'flags: Yes / 1 / true fold together');
ok(compareField(R('Notes', 'text'), '', undefined).ok && compareField(R('ReservD', 'number', 1), 0, '').ok && !compareField(R('Name', 'text'), 'x', '').ok, 'a blank export cell matches a blank or zero value only');

// 2. a hand-computed Spider file. CAL = Mon-Fri 8-12 + 13-17; 2024-01-01 is a Monday. A 16 h -> B 8 h; C 8 h alone; A -> D, a milestone,
// listed first in the links table. A Mon 08:00 - Tue 17:00, B Wed 08:00 - 17:00, C Mon 08:00 - 17:00, D Tue 17:00. The project ends Wed 17:00:
// C has 16 h = 2 days of total and free float (late Wed 08:00 - 17:00), D 8 h = 1 day (late Wed 17:00), A and B none (critical).
// A's successors in the order of the links table: D; B. Drag: without A the project ends Mon 17:00 (16 h = 2 d earlier), without B Tue 17:00 (8 h = 1 d).
console.log('2. synthetic export');
const T = (d, h) => sd(2024, 1, d, h);
const row = (code, h, s, f, ls, lf, x) => act(code, h, { Start: s, Fin: f, AsapStart: s, AsapFin: f, EarlyStart: s, EarlyFin: f, AlapStart: ls, AlapFin: lf, ...x });
const syn = build({
  acts: [
    row('A', 16, T(1, 8), T(2, 17), T(1, 8), T(2, 17), { Reserv: '0', ReservD: '0', f_FreeReservD: '0', f_Critical: '1', f_DRAGH: '16', f_DRAGD: '2', DurPlan: '16', DurPlanD: '2', f_SuccOpers: 'D; B', f_SuccOpersEnd: 'D; B' }),
    row('B', 8, T(3, 8), T(3, 17), T(3, 8), T(3, 17), { Reserv: '0', ReservD: '0', f_Critical: '1', f_DRAGH: '8', f_DRAGD: '1', DurPlan: '8', DurPlanD: '1', f_PredOpers: 'A', f_PredOpersBeg: 'A' }),
    row('C', 8, T(1, 8), T(1, 17), T(3, 8), T(3, 17), { Reserv: '16', ReservD: '2', f_FreeReservD: '2', DurPlan: '8', DurPlanD: '1' }),
    row('D', 0, T(2, 17), T(2, 17), T(3, 17), T(3, 17), { Reserv: '8', ReservD: '1', f_FreeReservD: '1', f_PredOpers: 'A', f_PredOpersBeg: 'A' }),
  ],
  links: [link('A', 'D'), link('A', 'B')],
});
const CODES = ['Code', 'Name', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'EarlyStart', 'EarlyFin', 'AlapStart', 'AlapFin', 'Reserv', 'ReservD', 'f_FreeReservD', 'f_Critical', 'f_DRAGH', 'f_DRAGD', 'DurPlan', 'DurPlanD', 'f_SuccOpers', 'f_SuccOpersEnd', 'f_PredOpers', 'f_PredOpersBeg'];
const ex = openExport(syn);
ok(!ex.error && ex.project.activities.length === 4 && ex.project.spiderSource, 'opens like the app: a project with its Spider source and the Spider CPM' + (ex.error ? ' (' + ex.error + ')' : ''));
const sc = scoreExport(ex, { codes: CODES });
ex.src.get('C').Reserv = '15'; // the export cell, wrong on purpose
const sc2 = scoreExport(ex, { codes: ['Reserv'] });
// every cell matches (the link lists are compared where an activity has links)
for (const c of CODES) { const s = sc.get(c); ok(s && s.compared >= (/Opers/.test(c) ? 1 : 4) && s.matched === s.compared, c + ': ' + (s ? s.matched + '/' + s.compared + (s.misses.length ? ' ' + JSON.stringify(s.misses) : '') : 'none')); }
{ const s = sc2.get('Reserv'); ok(s.matched === 3 && s.compared === 4 && s.misses[0].id === 'C' && s.misses[0].a === 16, 'a wrong export cell is a miss (Reserv of C: 16 against 15)'); }
// E 7 h on R1 (calendar RC: CAL AND RC works 8-12 + 13-16, 7 h a day): Mon 08:00 - 16:00. Spider counts DurPlanD in the activity's OWN calendar (8 h): 0.875.
// The property-dialog fields come from the file: Notes, Prior, Unit; f_InterruptNotLong is the Yes / No switch (No without a minimum chunk).
{
  const e2 = openExport(build({ acts: [act('E', 7, { Start: T(1, 8), Fin: T(1, 16), DurPlan: '7', DurPlanD: '0.875', Notes: 'Pour first', Prior: '5', VolPlan: '20', Unit: 'm3', f_InterruptNotLong: 'No' })], over: { assigns: [{ OperCode: 'E', ResCode: 'R1', Number: '2' }] } }));
  const c = ['Start', 'Fin', 'DurPlan', 'DurPlanD', 'Notes', 'Prior', 'Unit', 'f_InterruptNotLong'], s2 = scoreExport(e2, { codes: c });
  ok(c.every(k => s2.get(k) && s2.get(k).matched === 1), 'resource calendar and dialog fields: ' + c.map(k => k + ' ' + (s2.get(k) ? s2.get(k).matched + '/' + s2.get(k).compared + (s2.get(k).misses[0] ? JSON.stringify(s2.get(k).misses[0]) : '') : '-')).join(', '));
  const v = (k) => e2.value(e2.cols.find(r => r.code === k), e2.project.activities[0]);
  ok(Math.abs(v('DurSum') - 7) < 1e-9 && Math.abs(v('DurSumD') - 0.875) < 1e-9 && Math.abs(v('WorkLoadPlan') - 14) < 1e-9, 'not started: DurSum = DurPlan 7 h = 0.875 d; resource-hours 2 x 7 = 14');
}
// successors from finish: A -> M (FS), A -> H (SS), M -> H (FF) with H a hammock. Spider (an export: a milestone with an FF into a hammock) lists
// H among M's successors but not among the successors from finish; A's successors from finish = M (the SS to H starts from A's start)
{
  const e4 = openExport(build({ acts: [act('A', 8), act('M', 0), act('H', 8, { DPH: 'Hammock' })], links: [link('A', 'M'), link('A', 'H', 'SS'), link('M', 'H', 'FF')] }));
  const v = (k, id) => e4.value(e4.cols.find(r => r.code === k), e4.project.activities.find(a => a.id === id));
  ok(v('f_SuccOpers', 'M') === 'H' && v('f_SuccOpersEnd', 'M') === '' && v('f_SuccOpersEnd', 'A') === 'M', 'an FF into a hammock is not a successor from finish: M ' + JSON.stringify([v('f_SuccOpers', 'M'), v('f_SuccOpersEnd', 'M')]) + ', A ' + JSON.stringify(v('f_SuccOpersEnd', 'A')));
}
// f_Resources: the assignments in file order, a variable-load one (Variable = Yes) last (an export: a hammock lists its variable Helper after the rest)
{
  const e5 = openExport(build({ acts: [act('V', 8)], over: { assigns: [{ OperCode: 'V', ResCode: 'R1', Number: '1', Variable: 'Yes', NumberMin: '1' }, { OperCode: 'V', ResCode: 'R2', Number: '1' }, { OperCode: 'V', ResCode: 'R3', Number: '1' }] } }));
  const r = e5.value(e5.cols.find(c => c.code === 'f_Resources'), e5.project.activities[0]);
  ok(r === 'Crew on the site calendar; Crew without calendar; Crew on 8-16', 'f_Resources: the variable assignment last: ' + JSON.stringify(r));
}
// a StartDir on the project start (Mon 08:00) moves nothing, but Spider still shows it: the import keeps it
{
  const e3 = openExport(build({ acts: [act('G', 8, { Start: T(1, 8), Fin: T(1, 17), StartDir: T(1, 8) })] })), s3 = scoreExport(e3, { codes: ['StartDir', 'Start', 'Fin'] });
  ok(['StartDir', 'Start', 'Fin'].every(k => s3.get(k) && s3.get(k).compared === 1 && s3.get(k).matched === 1), 'StartDir on the project start: ' + ['StartDir', 'Start', 'Fin'].map(k => k + ' ' + (s3.get(k) ? s3.get(k).matched + '/' + s3.get(k).compared + (s3.get(k).misses[0] ? JSON.stringify(s3.get(k).misses[0]) : '') : '-')).join(', '));
}
// Finish [Latest] through a lagged FS link (exports: X1 critical, 11/17 08:00; X3 with super float, 07/21 17:00): A 8 h Mon and D 4 h Mon 08-12,
// both FS + 8 h -> B 8 h, so B Wed 08:00 - 17:00. Super finish = LS(B) - 8 h = Tue 08:00. A (no super float) writes that moment as it is; D (4 h super float) writes
// EF + 4 h = Mon 17:00; B (no successor) its finish Wed 17:00.
{
  const e3 = openExport(build({ acts: [act('A', 8), act('D', 4), act('B', 8)], links: [link('A', 'B', 'FS', 8), link('D', 'B', 'FS', 8)] }));
  const col = e3.cols.find(r => r.code === 'FinSuperAlap'), v = (id) => e3.value(col, e3.project.activities.find(a => a.id === id));
  ok(v('A') === '2024-01-02 08:00' && v('D') === '2024-01-01 17:00' && v('B') === '2024-01-03 17:00', 'Finish [Latest] through a lagged FS link: A ' + v('A') + ', D ' + v('D') + ', B ' + v('B'));
}

// Costs (spiderFields/cost.js). Components L, M (unit cost 1), O = ("Cost:L" + "Cost:M") x 0.1 at unit cost 2, X income (unit cost -1).
// A 16 h, VolPlan 100, R2 x 2 (CAL, 32 resource-hours): L = 10 / h x 32 + 0.5 / m x 100 = 370; M = fuel 2 / h x 32 = 64 x 3 = 192 + the
// assignment's 1 / m x 100 = 292; O = 0.1 x 662 = 66.2 (R2's own O rate is ignored: a formula component); X = fixed 50.
// CostPlan = 370 + 292 + 2 x 66.2 - 50 = 744.4. B 8 h, R2 x 1 at Load 50 (4 h): L 40, M 8 x 3 = 24, O 6.4 -> 40 + 24 + 12.8 = 76.8.
// C 8 h, fixed L 30 (O 3 x 2 = 6), an actual of 25 in the performance table (its resource row of 10 is part of it): CostPlan 36, CostFact 25, CostTotal 61.
{
  const e3 = openExport(build({ acts: [act('A', 16, { VolPlan: '100' }), act('B', 8), act('C', 8)], links: [link('A', 'B')], over: {
    assigns: [{ OperCode: 'A', ResCode: 'R2', Number: '2' }, { OperCode: 'B', ResCode: 'R2', Number: '1', Load: '50' }],
    costs: [{ Code: 'L', Cost: '1' }, { Code: 'M', Cost: '1' }, { Code: 'O', Cost: '2', ByFormula: 'Yes', Formula: '("Cost:L" + "Cost:M" )*0.1' }, { Code: 'X', Cost: '-1' }],
    resourcesCosts: [{ ResCode: 'R2', CostCode: 'L', Hour: '10' }, { ResCode: 'R2', CostCode: 'O', Hour: '99' }],
    resourcesMaterials: [{ ResCode: 'R2', MatCode: 'Fuel', Hour: '2' }], materials: [{ Code: 'Fuel', Name: 'Fuel' }], materialsCosts: [{ MatCode: 'Fuel', CostCode: 'M', Fix: '3' }],
    activitiesCosts: [{ OperCode: 'A', CostCode: 'X', Fix: '50' }, { OperCode: 'A', CostCode: 'L', PerVolume: '0.5' }, { OperCode: 'C', CostCode: 'L', Fix: '30' }],
    assignsCosts: [{ OperCode: 'A', ResCode: 'R2', CostCode: 'M', PerVolume: '1' }],
    performance: [{ OperCode: 'C', CostFact: '25' }, { OperCode: 'C', ResCode: 'R2', CostFact: '10' }],
  } }));
  const v = (k, id) => e3.value(e3.cols.find(r => r.code === k), e3.project.activities.find(a => a.id === id));
  const want = { A: [744.4, 0, 744.4], B: [76.8, 0, 76.8], C: [36, 25, 61] }, got = Object.keys(want).map(id => [id, ['CostPlan', 'CostFact', 'CostTotal'].map(k => v(k, id))]);
  ok(got.every(([id, g]) => g.every((x, i) => Math.abs((x || 0) - want[id][i]) < 1e-6)), 'costs: resource rates x resource-hours, material prices, per volume, fixed, formula and unit cost; actual from the performance table ' + JSON.stringify(got));
}

// Certificates (proof wave): a miss counts as proven unreproducible only when the export itself shows that no rule over its stored inputs gives
// the stored value. Each takes the export JSON and the activity code and returns the class name or null; computed from the export, never a list of codes.
const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const rowsOf = (json, t, id) => (json[t] || []).filter(r => String(r.OperCode) === id);
const actRow = (json, id) => (json.activities || []).find(r => String(r.Code) === id) || {};
// the activity's resource-hours are not the sum of the resource-hours Spider stored on its own assignment rows (every other activity row of the
// exports that carries the cell equals that sum)
const hoursCert = (code) => (json, id) => { const as = rowsOf(json, 'assigns', id), s = as.reduce((t, r) => t + num(r[code]), 0), v = actRow(json, id)[code];
  return as.length && String(v ?? '').trim() && Math.abs(s - num(v)) > 0.01 ? 'activity resource-hours != sum of its assignment rows' : null; };
// an assignment the export schedules (Number and resource-hours > 0) on a resource with a positive hourly cost rate stores no cost: the stored cost
// was not recalculated after the pool pick changed (a cost of rate x hours > 0 cannot be 0 under any rule that charges hours)
const costCert = (json, id) => rowsOf(json, 'assigns', id).some(r => num(r.Number) > 0 && num(r.WorkLoadPlan) > 0 && !num(r.CostPlan)
  && (json.resourcesCosts || []).some(c => c.ResCode === r.ResCode && num(c.Hour) > 0)) ? 'scheduled assignment with a rate stores no cost' : null;
// the export's Monte Carlo iterations end on more than one finish, but no input that moves a date carries a range (no Pes / Opt value apart from
// its expected one outside the cost and material tables, no risk event, no cost used in scheduling): every iteration of the stored inputs is the
// same network, so any criticality index of them is 0 or 1 and equals the deterministic flag. The distributions the run used are not in the file.
const DATELESS = /^(costs|.*Costs|.*Materials.*|.*MatSets.*|monteCarlo.*|trends.*|reports.*)$/;
const mcCert = (json) => {
  if (new Set((json.monteCarlo || []).map(r => r.Fin)).size < 2) return null;
  const ranged = Object.entries(json).some(([t, rows]) => Array.isArray(rows) && !DATELESS.test(t) && rows.some(r => r && Object.keys(r).some(k => /(Pes|Opt)$/.test(k) && r[k] !== r[k.replace(/(Pes|Opt)$/, '')])));
  const risk = Object.entries(json).some(([t, rows]) => /^risk/i.test(t) && Array.isArray(rows) && rows.length);
  return ranged || risk || (json.costs || []).some(c => c.f_UseInSched === 'Yes') ? null : 'Monte Carlo spread with no ranged date input in the export';
};
const CERT = { WorkLoadPlan: hoursCert('WorkLoadPlan'), WorkLoadSum: hoursCert('WorkLoadSum'), CostPlan: costCert, CostTotal: costCert, f_CritIndex: mcCert };
// Select-fields codes with no rule SchedMate could compute: certified while every activity row of every export leaves them blank (help: Layer and
// Element of the model are filled by an ifc import, Messages in the chat [new only] is the viewer's chat state; Level and Sum volumes are written on
// phase rows only; AssIndex is the internal key of the assignment tables)
const NO_RULE = ['Level', 'AssIndex', 'f_Materials', 'f_MessagesNew', 'SumVol', 'f_Model'];
{
  const j = { activities: [{ Code: 'A', WorkLoadPlan: '10' }, { Code: 'B', WorkLoadPlan: '12' }],
    assigns: [{ OperCode: 'A', ResCode: 'R', Number: '1', WorkLoadPlan: '10', CostPlan: '50' }, { OperCode: 'B', ResCode: 'R', Number: '1', WorkLoadPlan: '8' }, { OperCode: 'B', ResCode: 'P', WorkLoadPlan: '2' }],
    resourcesCosts: [{ ResCode: 'R', CostCode: 'c', Hour: '5' }] };
  const mc = (o) => mcCert({ monteCarlo: [{ Fin: '1' }, { Fin: '2' }], ...o });
  ok(CERT.WorkLoadPlan(j, 'A') === null && CERT.WorkLoadPlan(j, 'B') && costCert(j, 'A') === null && costCert(j, 'B')
    && mc({}) && mc({ activities: [{ VolPlan: '4', VolPlanPes: '5' }] }) === null && mc({ risks: [{}] }) === null && mc({ materialsCosts: [{ Fix: '1', FixPes: '2' }] })
    && mcCert({ monteCarlo: [{ Fin: '1' }, { Fin: '1' }] }) === null,
  'certificates: B 12 h against its rows 8 + 2, B\'s 8 h at 5 / h with no cost; a Monte Carlo spread certified only without a date range or risk');
}

// 3. the owner's CPM exports
console.log('3. golden: the owner\'s Spider CPM exports');
const KEEP = +(process.env.GOLDEN_MISSES || 3);
const files = [...new Set([...SPIDER_KEYS, ...SPIDER_KEYS.map(k => k + '-cpd')].map(spiderFixture))].filter(existsSync);
if (!files.length) console.log('  SKIP: no Spider exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
else {
  const tot = new Map(), noRule = new Map(NO_RULE.map(c => [c, 0]));
  files.forEach((file, n) => {
    const e = openExport(file);
    if (e.error) { ok(false, 'export ' + (n + 1) + ' opens: ' + e.error); return; }
    for (const r of e.json.activities) for (const c of NO_RULE) if (String(r[c] ?? '').trim()) noRule.set(c, noRule.get(c) + 1);
    // a column the export writes on no activity is not in the export: nothing to compare
    const has = new Set(e.json.activities.flatMap(r => Object.keys(r)));
    for (const [code, s] of scoreExport(e, { keep: Infinity })) { if (!has.has(code)) continue;
      const t = tot.get(code) || tot.set(code, { name: s.name, matched: 0, compared: 0, certs: {}, misses: [] }).get(code);
      t.matched += s.matched; t.compared += s.compared;
      for (const m of s.misses) {
        const c = CERT[code] && CERT[code](e.json, String(m.id));
        if (c) t.certs[c] = (t.certs[c] || 0) + 1; else if (t.misses.length < KEEP) t.misses.push({ x: n + 1, ...m }); else t.misses.more = (t.misses.more || 0) + 1;
      }
    }
  });
  console.log('  ' + files.length + ' exports; field, matched / (compared - certified), %, certificates, first open misses (export #, activity, ours, Spider)');
  for (const [code, t] of [...tot].sort((a, b) => a[0].localeCompare(b[0]))) {
    const nc = Object.values(t.certs).reduce((a, b) => a + b, 0), den = t.compared - nc, p = den ? (100 * t.matched / den).toFixed(1) : '-';
    console.log('  ' + code.padEnd(24) + String(t.matched + ' / ' + den).padEnd(13) + p.padStart(6) + ' %  ' + (nc ? 'certified ' + Object.entries(t.certs).map(([k, v]) => v + ' ' + k).join(', ') + ' ' : '') + (t.misses.length ? JSON.stringify(t.misses).slice(0, +(process.env.GOLDEN_W || 220)) : ''));
  }
  const open = [...tot].filter(([, t]) => t.misses.length);
  ok(!open.length, 'every cell of every computed field matches or is certified' + (open.length ? ': open ' + open.map(([c, t]) => c + ' ' + (t.misses.length + (t.misses.more || 0))).join(', ') : ''));
  ok([...noRule.values()].every(v => !v), 'no-rule codes blank on every activity row (certified): ' + [...noRule].map(([c, v]) => c + ' ' + v).join(', '));
}
// the cost fields on the owner's progress exports (actual cost entered, levelled and optimised plans): every cell. The CPM exports above keep
// two activities' costs from an earlier pool pick (spiderFields/cost.js), so they are not in EXACT.
for (const k of ['rsc', 'opt', 'cpm'].flatMap(m => [2, 3, 4, 5].map(i => `spider-progress-${m}-${i}`))) {
  const f = spiderFixture(k); if (!existsSync(f)) continue;
  const e = openExport(f); if (e.error) { ok(false, k + ' opens: ' + e.error); continue; }
  const sc = scoreExport(e, { codes: ['CostPlan', 'CostFact', 'CostTotal'] });
  ok([...sc.values()].every(s => s.compared && s.matched === s.compared), k + ': CostPlan / CostFact / CostTotal ' + [...sc].map(([c, s]) => c + ' ' + s.matched + '/' + s.compared + (s.misses[0] ? JSON.stringify(s.misses[0]) : '')).join(', '));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
