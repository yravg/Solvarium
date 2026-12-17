// P6BP-232 / 233 / 234 / 236 / 238: copy Spider layouts from another project, the layout recommendation,
// the Project group option, exporting the selected row and the signed-in user's name. Node only, no browser.
import { readFileSync } from 'node:fs';
import { P6_GLOBAL } from '../src/workspace/p6bp/p6Layouts.generated.js';
import { layoutGroups, copySpiderModes, spiderModesOf, recommendLayout, sourceKindOf, readShowProject, writeShowProject, exportRow, rowPlf, plfFileName, accountName, userLabel } from '../src/workspace/p6bp/openLayout.js';
import { parsePlf } from '../src/io/plf.js';
import { layoutFromPlf } from '../src/io/plfLayout.js';
import pack from '../src/i18n/ws/p6bp232.json' with { type: 'json' };

let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } else console.log('ok   ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' -> got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

console.log('--- copy Spider layouts from another project (P6BP-232) ---');
const target = { ext: { SPMODES: { modes: [{ code: 'a', name: 'A', gantt: { columns: [] } }], report: [{ code: 'a' }] } } };
const before = JSON.parse(JSON.stringify(target));
const rows = [{ mode: { code: 'a', name: 'A2', gantt: { columns: [{ field: 'Cost' }] } } }, { mode: { code: 'b', name: 'B' } }];
const one = copySpiderModes(target, rows);
eq(one.value.modes.map(m => m.code), ['a', 'a-2', 'b'], 'some rows: a clash gets a -2 suffix, code and name kept');
eq(one.value.modes.map(m => m.name), ['A', 'A2', 'B'], 'the copied names stay');
eq(one.value.report, [{ code: 'a' }], 'the import report is kept');
eq(one.copied.map(c => c.code), ['a-2', 'b'], 'copied lists the new codes');
eq(one.prev, before.ext.SPMODES, 'prev is the layout table undo puts back');
eq(target, before, 'the project is not mutated (one undo step through api.setExt)');
const srcProject = { ext: { SPMODES: { modes: [{ code: 'x', name: 'X', gantt: {} }, { code: 'y', name: 'Y' }] } } };
const src = spiderModesOf(srcProject);
eq(src.map(m => m.code), ['x', 'y'], 'spiderModesOf reads the other project');
const all = copySpiderModes({}, src); // Import all
eq(all.value.modes.map(m => m.code), ['x', 'y'], 'Import all copies every layout');
eq(all.prev, null, 'no ext.SPMODES before: undo removes it');
const junk = spiderModesOf({ ext: { SPMODES: { modes: [null, { name: 'no code' }, { code: '' }, { code: 'ok', name: 5 }, 'x'] } } });
eq(junk.map(m => [m.code, m.name]), [['ok', '5']], 'untrusted rows are validated');
const withReport = copySpiderModes({ ext: { SPMODES: { report: [{ code: 'r' }] } } }, [{ mode: { code: 'z', name: 'Z' } }]);
eq(withReport.value.report, [{ code: 'r' }], 'a table without modes keeps its report');

console.log('--- recommendation (P6BP-233) ---');
const spider = { ext: { SPMODES: { modes: [{ code: '010', name: 'Gantt', gantt: { columns: [] } }, { code: '020', name: 'Costs', gantt: {} }] } } };
const r1 = recommendLayout(spider);
eq([r1.group, r1.id, r1.reason, r1.n], ['spider', 'm:010', 'ws.p6bp232.r_spider', 2], 'Spider Project first layout');
const res = { industry: 'XER import', activities: [{ id: 'A1', req: { CREW: 1 } }] };
const r2 = recommendLayout(res);
eq([r2.group, r2.name, r2.reason], ['p6', 'Resource Units Spreadsheet', 'ws.p6bp232.r_resource'], 'XER with resource assignments -> a resource layout');
const cost = { industry: 'XER import', resources: [{ id: 'R', rate: 100 }], activities: [{ id: 'A1', req: {}, actCost: 12 }] };
const r3 = recommendLayout(cost);
eq([r3.group, r3.name, r3.reason], ['p6', 'Costs - Budgeted', 'ws.p6bp232.r_cost'], 'XER with costs -> Costs - Budgeted');
const prog = { industry: 'P6XML import', activities: [{ id: 'A1', status: 'Active', actStart: 0 }] };
const r4 = recommendLayout(prog);
eq([r4.group, r4.name, r4.reason], ['p6', 'Earned Value Analysis', 'ws.p6bp232.r_progress'], 'P6 XML with progress -> Earned Value Analysis');
const base = { source: 'XER', activities: [{ id: 'A1' }], baselineSource: 'baseline' };
eq(recommendLayout(base).name, 'Earned Value Analysis', 'a baseline alone -> Earned Value Analysis');
const plain = { name: 'New project', activities: [{ id: 'A1', dur: 2 }] };
const r5 = recommendLayout(plain);
eq([r5.group, r5.id, r5.name, r5.reason], ['solv', 'planner', 'Planner', 'ws.p6bp232.r_preset'], 'a Solvarium project -> the Planner preset');
const classic = recommendLayout({ industry: 'XER import', activities: [{ id: 'A1', req: {} }] });
eq(classic.name, 'Classic Schedule Layout', 'a bare XER -> the classic P6 layout');
eq([sourceKindOf({ industry: 'XER import' }), sourceKindOf({ industry: 'P6XML import' }), sourceKindOf({ industry: 'PRJ' })], ['XER', 'P6XML', ''], 'the store row records the source as "<kind> import"');

console.log('--- Project group option (P6BP-234) ---');
const projectLayouts = [{ id: 'pr1', name: 'Lookahead' }];
ok(layoutGroups({ project: projectLayouts }).some(g => g.id === 'project'), 'the Project group shows by default');
ok(!layoutGroups({ project: projectLayouts, showProject: false }).some(g => g.id === 'project'), 'hiding it removes the group');
const st = mem();
eq(readShowProject(st), true, 'the option defaults to shown');
writeShowProject(st, false); eq(readShowProject(st), false, 'hiding is remembered');
writeShowProject(st, true); eq(readShowProject(st), true, 'showing again is remembered');

console.log('--- Export the selected row (P6BP-236) ---');
const MAPPED = new Set(['id', 'name', 'sd', 'fd', 'dur', 'remain', 'schedPct', 'tf', 'budgCost', 'actLabor', 'roles', 'resources']);
const eva = P6_GLOBAL.find(e => e.name === 'Earned Value Analysis');
const x1 = exportRow(eva.id, { project: {} });
const d1 = parsePlf(rowPlf(x1));
ok(!d1.error, 'a P6 row exports a .plf that parses');
const l1 = layoutFromPlf(d1);
eq(l1.name, 'Earned Value Analysis', 'the P6 row keeps its name');
eq(l1.columns.filter(c => c.key).map(c => c.key), eva.gantt.layCols.filter(k => MAPPED.has(k)), 'the P6 row imports back to the same columns');
eq([l1.group.structure, l1.group.totals, l1.group.sort[0] && l1.group.sort[0].key], ['wbs', true, 'sd'], 'and the same grouping');
const tpl = { id: 'c1', name: 'My look', tab: 'gantt', ribbon: { collapsed: true, icons: false },
  nav: { open: true, folded: false, tab: 'projects', w: 260 }, bottom: { open: true, tab: 'pred', h: 220, max: false },
  insp: { open: true, folded: false, tab: 'props', panes: ['props'], fold: [], pw: 300 } };
const x2 = exportRow('c1', { custom: [tpl], project: {} });
const d2 = parsePlf(rowPlf(x2));
ok(!d2.error, 'a User row exports a .plf that parses');
const l2 = layoutFromPlf(d2);
eq([l2.name, l2.details.showBottom], ['My look', true], 'the User row keeps its stored name and bottom panel');
const sp = { ext: { SPMODES: { modes: [{ code: '010', name: 'Mode one', gantt: { columns: [{ field: 'Cost' }], scale: { unit: 86400 } }, panes: [] }] } } };
const x3 = exportRow('m:010', { project: sp });
const d3 = parsePlf(rowPlf(x3));
ok(!d3.error, 'a Spider row exports a .plf that parses');
eq(layoutFromPlf(d3).name, 'Mode one', 'the Spider row keeps its Mode name');
eq(exportRow('zz', { project: {} }), null, 'an unknown row exports nothing');
eq([plfFileName('Costs - Budgeted'), plfFileName('a/b:c*?"<>|'), plfFileName('x.plf'), plfFileName('')],
  ['Costs - Budgeted.plf', 'abc.plf', 'x.plf', 'layout.plf'], 'the file name is the row name, sanitised');

console.log('--- User group name (P6BP-238) ---');
eq(accountName({ user: { name: 'Ana' } }), 'Ana', 'the signed-in user name');
eq(accountName({ user: { email: 'a@b.c' } }), 'a@b.c', 'the email when there is no name');
eq([accountName({}), accountName(null)], ['', ''], 'no account -> empty');
eq([userLabel('', 'You'), userLabel('   ', 'You'), userLabel('Ana')], ['You', 'You', 'Ana'], 'the User group falls back to You');

console.log('--- strings and UI source ---');
eq(Object.keys(pack.en).join(), Object.keys(pack.id).join(), 'strings in en and id');
ok(Object.keys(pack.en).every(k => /^ws\.p6bp232\./.test(k)), 'every key is ws.p6bp232.*');
const ol = readFileSync(new URL('../src/workspace/p6bp/OpenLayout.jsx', import.meta.url), 'utf8');
const lp = readFileSync(new URL('../src/workspace/shell/LayoutPresets.jsx', import.meta.url), 'utf8');
ok(['ol-copy-spider', 'ol-picker', 'ol-show-project', 'onExport(sel)', 'SugCard'].every(t => ol.includes(t)), 'the dialog has the copy picker, the option, the selected-row export and the suggestion card');
ok(['exportRowFile', 'recommendLayout', 'ol-rec', 'ol-rec-use', 'user={userName}'].every(t => lp.includes(t)), 'the shell exports the selected row, recommends and passes the user name');

console.log(n + ' checks, ' + bad + ' failed');
if (bad) process.exit(1);
