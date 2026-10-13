// NFR-007 capacity gate (PRD 19): one project holds 100,000 activities, 10,000 resources, 1,000 user fields and 100 structures and still
// calculates, reads back and lists. The PRD gives no time for these (only NFR-001 100k CPM <= 10 s), so the ceilings below are 3 to 4x what this
// machine measured on 2026-10-13 (CPM 1.7 s, 1,000 fields x 10,000 rows 2.5 s, 100 structure trees 5.4 s); a regression of an order of magnitude
// or a crash fails, a slow runner does not. NFR_SLACK=3 widens them on a shared runner, NFR_BUDGETS=off keeps the counts and skips the clocks.
// NOT gated: 1,000 fields on all 100,000 activities at once (100 million cells: 43 s and over 4 GB of heap, 8 GB measured), too big for a hosted runner;
// the table is gated at 10,000 rows. 500 projects in a portfolio: test:nfr-journal. Usage: node scripts/test-nfr-capacity.mjs   (about 1 minute, 1 GB)
import * as E from '../src/engine/engine.js';
import { synthDayProject } from '../src/workspace/logic/perfMonitor.js';
import { computeTable } from '../src/workspace/logic/userFields.js';
import { addStructure, structureList, treeOf } from '../src/workspace/logic/structures.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const SLACK = Math.max(1, Number(process.env.NFR_SLACK) || 1), CLOCK = process.env.NFR_BUDGETS !== 'off';
const timed = (label, budgetMs, f) => {
  const t0 = performance.now(), r = f(), ms = performance.now() - t0;
  console.log('  ' + label + ': ' + Math.round(ms) + ' ms' + (CLOCK ? ', ceiling ' + budgetMs * SLACK + ' ms' : ''));
  if (CLOCK) ok(ms <= budgetMs * SLACK, label + ' within its ceiling');
  return r;
};
const N = 100000, R = 10000, NF = 1000, NS = 100, NROWS = 10000;

console.log('100,000 activities, 10,000 resources');
const p = synthDayProject(E, N, { resources: R });
ok(p.activities.length === N && p.resources.length === R, 'the project holds ' + N + ' activities and ' + R + ' resources');
const cpm = timed('CPM (NFR-001: <= 10 s)', 10000, () => E.solveCPM(p));
ok(cpm.ok !== false && cpm.makespan > 0, 'it calculates (makespan ' + cpm.makespan + ')');
const back = timed('JSON save and read back', 15000, () => JSON.parse(JSON.stringify(p)));
ok(back.activities.length === N && back.resources.length === R && E.solveCPM(back).makespan === cpm.makespan, 'the read-back project gives the same finish');

console.log('1,000 user fields');
const fields = Array.from({ length: NF }, (_, i) => (i < NF - 100
  ? { code: 'F' + i, name: 'Field ' + i, type: i % 3 ? 'number' : 'text' }
  : { code: 'F' + i, name: 'Field ' + i, type: 'number', byFormula: true, formula: 'Duration * 2 + ' + (i - (NF - 100)) }));
const values = {};
const fp = { ...p, activities: p.activities.slice(0, NROWS) };
for (const a of fp.activities) { const r = {}; for (let i = 0; i < 20; i++) r['F' + i * 40] = i % 3 ? String(i) : 'x'; values[a.id] = r; } // F0, F40 ...: text at i % 3 == 0, a number elsewhere
const table = timed('computeTable, 1,000 fields x ' + NROWS + ' activities', 15000, () => computeTable({ ...fp, ext: { F49: { fields, values, renames: {} } } }));
const a0 = fp.activities[0], row = table.values.get(a0.id);
ok(table.values.size === NROWS && Object.keys(row).length === NF, 'every activity has all ' + NF + ' fields');
ok(row.F0 === 'x' && row.F40 === 1 && row[`F${NF - 100}`] === a0.dur * 2 && row[`F${NF - 1}`] === a0.dur * 2 + 99, 'stored values and formula fields read back right (F0 ' + row.F0 + ', F40 ' + row.F40 + ')');

console.log('100 structures');
let sp = p;
for (let i = 0; i < NS - 2; i++) sp = addStructure(sp, { name: 'S' + i, type: i % 2 ? 'OBS' : 'RBS', kind: i % 2 ? 'manual' : 'resources' }).project; // + the main WBS and the default RBS = 100
const list = structureList(sp);
ok(list.length === NS && new Set(list.map(s => s.code)).size === NS, 'the project lists ' + list.length + ' structures with distinct codes');
const trees = timed('tree of every structure over 100,000 activities', 30000, () => list.map(s => treeOf(sp, s, {})));
const rbs = trees[list.findIndex(s => s.kind === 'resources')];
ok(trees.every(t => t) && (rbs.nodes || rbs).length >= R, 'a resource structure has a node per resource (' + (rbs.nodes || rbs).length + ')');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
