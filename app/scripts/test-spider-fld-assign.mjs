// test:spider-fld-assign — RS-FLD.2 assignments: Spider's Resource assignments and team fields of Select fields (workspace/logic/spiderFields/assign.js).
// Blank on the activity row (Spider writes none of them there), per assignment on the Gantt assignment rows (analysis/gantt/asgTree.js), Duration of teams
// total = the remaining duration. Synthetic hand-computed Spider file; the optional gate compares every assignment, crew, pool and team row of the owner's
// exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP, every mapped .json) with the file's assigns / assignsResourcesMults / assignsResourcesSkills / teams rows; SKIPs without them.
import { existsSync, readFileSync } from 'node:fs';
import * as SP from '../src/io/spider.js';
import { asgTree } from '../src/analysis/gantt/asgTree.js';
import { readAssignments } from '../src/workspace/logic/resModel.js';
import { fieldColumns, selectFieldRows } from '../src/workspace/logic/spiderFieldList.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { asgValue, teamValue } from '../src/workspace/logic/spiderFields/assign.js';
import { build, act, link } from './spider-synth.mjs';
import { openExport, scoreExport, compareField } from './spider-fields-golden-lib.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// A (16 h): crew CRW = 1 G + 2 W at 50 % + pool BUL (picked B2), and X of its own: Number 2, Load 80, LoadMin 60, NumberMin 1, Variable, Prod 12.
// F (8 h): Y in team T1.
const a = (op, rc, n, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(n), Load: '100', LoadPlan: '100', ...x });
const file = () => build({
  acts: [act('A', 16, { DPH: 'Productivity', VolPlan: '100', Unit: 'm' }), act('F', 8)], links: [link('A', 'F')],
  over: {
    resources: ['G', 'W', 'B1', 'B2', 'X', 'Y'].map(c => ({ Code: c, Name: c, Number: '3', Calen: 'CAL' })),
    resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 G R 100 |2 W R 50 |1 BUL P 100' }],
    resourcesSkills: [{ Code: 'BUL', Name: 'Bulldozer', ContentCodes: 'R B1 100 |R B2 100' }],
    assignsResourcesMults: [{ OperCode: 'A', Code: 'CRW', Number: '1', NumPlan: '1', NumberMin: '1', Load: '100', LoadMin: '100', Variable: 'No' }],
    assignsResourcesSkills: [{ OperCode: 'A', Code: 'BUL', Number: '1', Load: '100', ResMultCode: '1' }],
    assigns: [a('A', 'G', 1, { Prod: '105' }), a('A', 'W', 2), a('A', 'B2', 1), a('A', 'X', 2, { Load: '80', LoadPlan: '80', LoadMin: '60', NumberMin: '1', Variable: 'Yes', Prod: '12' }), a('F', 'Y', 1, { TeamCode: 'T1' })],
    teams: [{ OperCode: 'A', Code: '1', Name: 'Team 1', Fixed: 'No', UnitPercent: 'Unit of volume', f_UseCalen: 'By default' }, { OperCode: 'F', Code: 'T1', Name: 'Team one', Fixed: 'No', UnitPercent: 'Unit of volume', f_UseCalen: 'By default' }],
  },
});
const { project } = SP.spiderToProject(file());
const CODES = ['Load', 'LoadMin', 'LoadPlan', 'Number', 'NumberMin', 'NumPlan', 'Variable', 'Prod', 'ProdCur', 'f_UseCalen', 'UnitPercent', 'Fixed', 'FixPercent', 'TeamDur', 'TeamDurD'];
const fc = fieldColumns(project, CODES, { unit: 'wd' }), col = (c) => fc.cols.find(x => x.code === c), A = project.activities.find(x => x.id === 'A'), Fa = project.activities.find(x => x.id === 'F');
ok(fc.cols.length === CODES.length && fc.cols.every(c => c.field && !c.fromFile), 'every assignment and team field is a computed column');
const rows = selectFieldRows(catalog('activities', project, {})), std = rows.filter(r => !r.own);
ok(std.find(r => r.code === 'AssIndex').field === null, 'Index (AssIndex) stays uncomputed: Spider\'s internal index, no rule in the exports');

// activity row: blank, except the duration of teams total = the remaining duration (hours, days)
ok(CODES.slice(0, 13).every(c => fc.text(col(c), A) === ''), 'activity row: the assignment and team fields are blank, as Spider writes them');
ok(fc.value(col('TeamDur'), A) === 16 && fc.value(col('TeamDurD'), A) === 2, 'Duration of teams total: 16 h, 2 d on A (one team = the remaining duration)');

// assignment rows of A
const tree = asgTree(project, 'A'), q = (key) => tree.find(r => r.key === key), v = (code, key, act = A) => fc.value(col(code), act, q(key) || asgTree(project, act.id).find(r => r.key === key));
ok(!!q('A|c:CRW') && !!q('A|c:CRW/r:W') && !!q('A|p:BUL') && !!q('A|r:X'), 'the tree: crew, its members, the pool, the resource of its own');
ok(v('Number', 'A|c:CRW') === 1 && v('NumPlan', 'A|c:CRW') === 1 && v('Load', 'A|c:CRW') === 100 && v('LoadMin', 'A|c:CRW') === 100 && v('NumberMin', 'A|c:CRW') === 1 && v('Variable', 'A|c:CRW') === 'No' && v('LoadPlan', 'A|c:CRW') === null && v('Prod', 'A|c:CRW') === null,
  'crew row: Number 1, NumPlan 1, Load 100, LoadMin 100, NumberMin 1, Variable No; no LoadPlan or Prod');
ok(v('Number', 'A|c:CRW/r:W') === 2 && v('Load', 'A|c:CRW/r:W') === 50 && v('LoadPlan', 'A|c:CRW/r:W') === 50 && v('NumPlan', 'A|c:CRW/r:W') === 2, 'crew member W: Number 2, Load 50 (crew content), LoadPlan 50 x 100 / 100, NumPlan 2');
ok(v('Prod', 'A|c:CRW/r:G') === 105 && v('ProdCur', 'A|c:CRW/r:G') === 105, 'crew member G: Prod 105, ProdCur = Prod');
ok(v('Number', 'A|p:BUL') === 1 && v('Load', 'A|p:BUL') === 100 && v('NumPlan', 'A|p:BUL') === null && v('Variable', 'A|p:BUL') === null, 'pool row: Number 1, Load 100, nothing else');
ok(v('Number', 'A|r:X') === 2 && v('NumberMin', 'A|r:X') === 1 && v('NumPlan', 'A|r:X') === 2 && v('Load', 'A|r:X') === 80 && v('LoadMin', 'A|r:X') === 60 && v('LoadPlan', 'A|r:X') === 80
  && v('Variable', 'A|r:X') === 'Yes' && v('Prod', 'A|r:X') === 12 && fc.text(col('Variable'), A, q('A|r:X')) === 'Yes', 'own resource X: Number 2, NumberMin 1, NumPlan 2, Load 80, LoadMin 60, LoadPlan 80, Variable Yes, Prod 12');
ok(v('Fixed', 'A|r:X') === null && v('f_UseCalen', 'A|r:X') === null, 'team fields are blank on an assignment row');

// a finished activity has no scheduled quantity left
const done = { ...A, status: 'Complete' }, doneSp = { ...A, spider: { ...A.spider, factFin: '01/02/24  17:00:00' } };
ok(fc.value(col('NumPlan'), done, q('A|r:X')) === null && fc.value(col('NumPlan'), doneSp, q('A|c:CRW')) === null && fc.value(col('Number'), done, q('A|r:X')) === 2, 'finished activity (day grid or Spider FactFin): NumPlan blank, Number kept');

// team row of F, and the F104 fixed share
const tq = asgTree(project, 'F').find(r => r.kind === 'team');
ok(!!tq && v('Fixed', tq.key, Fa) === 'No' && v('UnitPercent', tq.key, Fa) === 'Unit of volume' && v('f_UseCalen', tq.key, Fa) === 'By default' && v('FixPercent', tq.key, Fa) === null && v('Number', tq.key, Fa) === null,
  'team row: Fixed No, Unit of volume, By default, no fixed volume');
const px = { ...project, ext: { ...project.ext, F104: { props: { team: { 'F|T1': { fixedMode: 'percent', fixedValue: 40 } } } }, F51: { ...project.ext.F51, teams: { ...project.ext.F51.teams, F: { T1: { ...project.ext.F51.teams.F.T1, calendar: 'CAL' } } } } } };
ok(teamValue(px, 'F', 'T1', 'Fixed') === 'Yes' && teamValue(px, 'F', 'T1', 'UnitPercent') === 'Percent of volume' && teamValue(px, 'F', 'T1', 'FixPercent') === 40 && teamValue(px, 'F', 'T1', 'f_UseCalen') === 'By code',
  'F104 fixed 40 % and an F51 team calendar: Fixed Yes, Percent of volume, 40, By code');

// a day-grid project (no Spider source): the demand and its F11 load
const dg = { name: 'D', calendars: {}, resources: [{ id: 'R', name: 'R', cap: 4 }], activities: [{ id: 'K', name: 'K', dur: 2, preds: [], req: { R: 3 } }], ext: { F11: { v: 1, asg: { 'K|r|R': { load: 50, prod: 7 } } } } };
const dk = dg.activities[0], dq = asgTree(dg, 'K')[0];
ok(fieldColumns(dg, ['TeamDur', 'TeamDurD']).value(fieldColumns(dg, ['TeamDur']).cols[0], dk) === 16 && fieldColumns(dg, ['TeamDurD']).value(fieldColumns(dg, ['TeamDurD']).cols[0], dk) === 2, 'day grid: Duration of teams total 2 d x 8 h = 16 h, 2 d');
ok(asgValue(dg, readAssignments(dg), dk, dq, 'Number') === 3 && asgValue(dg, readAssignments(dg), dk, dq, 'Load') === 50 && asgValue(dg, readAssignments(dg), dk, dq, 'Prod') === 7, 'day grid: Number 3, Load 50, Prod 7 from the demand and F11');

// ---------------------------------------------------------------- gate: the owner's exports (spider-fields-golden-lib.mjs opens them as the app does;
// TeamDur / TeamDurD through its activities-table score, the assignment and team rows through compareField against the assigns / mults / skills / teams tables)
const dir = process.env.AIRL_SPIDER_DIR, mapF = process.env.AIRL_SPIDER_MAP;
if (!dir || !mapF || !existsSync(mapF)) console.log('  SKIP export gate (AIRL_SPIDER_DIR / AIRL_SPIDER_MAP unset)');
else {
  const map = JSON.parse(readFileSync(mapF, 'utf8')), seen = new Set(), score = {};
  const tally = (code, s) => { const t = score[code] || (score[code] = { matched: 0, compared: 0, misses: [] }); t.matched += s.matched; t.compared += s.compared; t.misses.push(...s.misses.slice(0, 3 - t.misses.length)); };
  const cell = (code, ok, what) => tally(code, { matched: ok ? 1 : 0, compared: 1, misses: ok ? [] : [what] });
  const TABLE = { crew: ['assignsResourcesMults', 'Code'], pool: ['assignsResourcesSkills', 'Code'], res: ['assigns', 'ResCode'] };
  for (const f of Object.values(map)) {
    if (!/\.json$/i.test(f)) continue;
    const path = /^([a-z]:)?\//i.test(f) ? f : dir.replace(/\\/g, '/').replace(/\/?$/, '/') + f;
    if (seen.has(path) || !existsSync(path)) continue;
    const ex = openExport(path); if (ex.error) continue; seen.add(path);
    const raw = ex.json, p = ex.project, cols = new Map(ex.cols.map(r => [r.code, r])), AA = readAssignments(p);
    for (const [c, s] of scoreExport(ex, { codes: ['TeamDur', 'TeamDurD'] })) tally(c, s);
    const costed = (raw.assigns || []).some(r => r.ProdCur !== undefined); // Spider writes ProdCur after a cost calculation only
    for (const act of p.activities) for (const qq of asgTree(p, act.id, AA)) {
      const t = TABLE[qq.kind]; if (!t) continue;
      const fr = (raw[t[0]] || []).filter(r => String(r.OperCode) === act.id && String(r[t[1]]) === qq.code); if (fr.length !== 1) continue; // a resource split over two rows: no single cell
      for (const c of CODES.slice(0, 9)) {
        if (c === 'ProdCur' && !costed) continue;
        const r = cols.get(c), mine = ex.value(r, act, qq), cmp = compareField(r, mine, fr[0][c], ex.ctx);
        cell(c, cmp.ok, qq.key + ' ' + cmp.a + ' vs ' + cmp.b);
      }
    }
    // every teams row of the file (the Gantt tree shows a team row only under an activity with team assignments): the same value as its team row, teamValue
    for (const r of raw.teams || []) { const op = String(r.OperCode); if (!p.activities.some(x => x.id === op)) continue; for (const c of CODES.slice(9, 13)) { const cmp = compareField(cols.get(c), teamValue(p, op, String(r.Code), c), r[c], ex.ctx); cell(c, cmp.ok, op + '/' + r.Code + ' ' + cmp.a + ' vs ' + cmp.b); } }
  }
  for (const [c, s] of Object.entries(score)) console.log(`  ${c.padEnd(12)} ${s.matched}/${s.compared} ${(100 * s.matched / s.compared).toFixed(1)} %${s.misses.length ? '  e.g. ' + s.misses.map(m => typeof m === 'string' ? m : m.id + ' ' + m.a + ' vs ' + m.b).join(' ; ') : ''}`);
  ok(seen.size > 0 && Object.keys(score).length === CODES.length && Object.values(score).every(s => s.matched === s.compared), `exports (${seen.size} files): every assignment, crew, pool and team cell and Duration of teams total equal Spider's`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
