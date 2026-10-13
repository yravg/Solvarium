// E-07 navigation mode (logic/navMode.js): the persisted switch between the grouped ribbon and the Spider tree, the tree model, treeview keys, launcher groups.
// Synthetic rows, every expected value worked out by hand. Run from app/: node scripts/test-nav-mode.mjs
import assert from 'node:assert/strict';
import * as NM from '../src/workspace/logic/navMode.js';
import { GROUPS } from '../src/workspace/logic/headerNav.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

// ---- the stored choice: the ribbon is the default (owner decision D11); a bad value never switches
const st = mem();
eq(NM.readNavMode(st), 'ribbon');
eq(NM.setNavMode('tree', st), 'tree'); eq(NM.readNavMode(st), 'tree');
eq(NM.setNavMode('both', st), 'tree', 'an unknown mode is ignored');
st.setItem('schedmate.navmode', '<script>'); eq(NM.readNavMode(st), 'ribbon', 'a corrupt value reads as the default');
eq(NM.setNavMode('ribbon', st), 'ribbon'); eq(NM.readNavMode(st), 'ribbon');
eq(NM.readNavMode({ getItem() { throw new Error('blocked'); } }), 'ribbon', 'blocked storage reads as the default');
eq(NM.MODES, ['ribbon', 'tree']);

// ---- the tree
const cut = (d, label, count) => ({ cutoff_date: d, label, activity_count: count });
const rows = [
  { id: 1, code: 'BR', name: 'Bridge', cutoffs: [cut('2026-09-01', 'Update 1', 40), cut('2026-10-12', 'Update 2', 52)] },
  { id: 2, code: 'RD', name: '1km_road', cutoffs: [cut('2026-10-01', 'Update 1', 1240)] },
  { id: 3, code: 'C2', name: 'COMBO02', cutoffs: [] },
  { id: 4, code: 'DEMO-RIV', name: 'Riverside', kind: 'demo', cutoffs: [cut('2026-10-01', 'Update 1', 30)] },
];
const isDemo = (p) => p.kind === 'demo';
const docs = [{ report: 'weekly', name: 'Weekly look-ahead.pdf', ok: true, at: '2026-10-12T08:00:00Z' }, { report: 'dcma', name: null, ok: false, error: 'no space' }];
const m = NM.treeModel({ rows, activeId: 1, failed: { 3: 'COMBO02 has no version' }, docs, isDemo });
eq(m.map(s => [s.id, s.count]), [['projects', 3], ['portfolios', 1], ['documents', 2]]);
eq(m[0].items.map(i => [i.label, i.count, i.state]), [['Bridge', 52, 'open'], ['1km_road', 1240, 'idle'], ['COMBO02', null, 'failed']], 'the latest version gives the count; a failed project stays with its reason');
eq(m[0].items[2].reason, 'COMBO02 has no version');
ok(!m[0].items.some(i => i.label === 'Riverside'), 'a demo project is not listed unless it is open');
eq(NM.treeModel({ rows, activeId: 4, isDemo })[0].items.map(i => i.label), ['Bridge', '1km_road', 'COMBO02', 'Riverside'], 'an open demo is listed');
eq(m[1].items[0].children.map(c => [c.key, c.kind]), [['fp:1', 'member'], ['fp:2', 'member'], ['fp:3', 'member']], 'the portfolio holds the same projects');
eq([m[2].items[0].state, m[2].items[1].state, m[2].items[1].reason], ['idle', 'failed', 'no space']);
eq(NM.treeModel({ rows, activeId: 1, hidden: [3], isDemo })[0].count, 2, 'a hidden project leaves the list, nothing is deleted');
const none = NM.treeModel({});
eq(none.map(s => s.count), [0, 0, 0], 'nothing open: the three headings with a count of 0');
const cur = NM.treeModel({ current: { name: 'Riverside Depot', count: 30 } });
eq([cur[0].count, cur[0].items[0].key, cur[0].items[0].state, cur[1].count], [1, 'p:current', 'open', 0], 'an unsaved plan on screen is listed first');
eq(NM.treeModel({ docs: Array.from({ length: 30 }, (_, i) => ({ name: 'd' + i })) })[2].count, 20, 'at most 20 documents');

// ---- keyboard: the walk order and the treeview keys
const open0 = { 's:projects': true, 's:portfolios': false, 's:documents': true };
const flat = NM.visibleRows(m, open0);
eq(flat.map(r => r.key), ['s:projects', 'p:1', 'p:2', 'p:3', 's:portfolios', 's:documents', 'd:0', 'd:1'], 'a closed section hides its items');
eq(NM.visibleRows(m, { ...open0, 's:portfolios': true, 'f:all': true }).map(r => r.key).slice(4, 10), ['s:portfolios', 'f:all', 'fp:1', 'fp:2', 'fp:3', 's:documents']);
const k = (key, kk, open = open0, rows2 = flat) => NM.treeKey(rows2, open, key, kk);
eq(k('p:1', 'ArrowDown'), { focus: 'p:2' }); eq(k('p:1', 'ArrowUp'), { focus: 's:projects' });
eq(k('s:projects', 'ArrowUp'), { focus: 's:projects' }, 'no wrap at the top'); eq(k('d:1', 'ArrowDown'), { focus: 'd:1' }, 'no wrap at the bottom');
eq([k('p:2', 'Home').focus, k('p:2', 'End').focus], ['s:projects', 'd:1']);
eq(k('s:portfolios', 'ArrowRight'), { focus: 's:portfolios', open: true }, 'Right opens a closed node');
eq(k('s:projects', 'ArrowRight'), { focus: 'p:1' }, 'Right on an open node steps into it');
eq(k('p:1', 'ArrowRight'), null, 'a leaf has nothing to open');
eq(k('s:projects', 'ArrowLeft'), { focus: 's:projects', open: false }, 'Left closes an open node');
eq(k('p:2', 'ArrowLeft'), { focus: 's:projects' }, 'Left on a leaf steps out to its parent');
eq(k('s:portfolios', 'ArrowLeft', open0), null, 'a closed top node has no parent');
eq(k('p:1', 'x'), null); eq(k('zz', 'ArrowDown'), null);
const deep = NM.visibleRows(m, { ...open0, 's:portfolios': true, 'f:all': true });
eq(NM.parentKey(deep, 'fp:2'), 'f:all'); eq(NM.parentKey(deep, 'f:all'), 's:portfolios'); eq(NM.parentKey(deep, 's:projects'), null);

// ---- launchers: the ribbon groups, every screen in exactly one
const tabKeys = GROUPS.flatMap(g => g.tabs);
const pl = NM.projectLaunchers(tabKeys);
eq(pl.map(g => g.id), GROUPS.map(g => g.id), 'the same groups as the ribbon, in the same order');
const tabsSeen = pl.flatMap(g => g.items.filter(i => i.type === 'tab').map(i => i.key));
eq([...tabsSeen].sort(), [...tabKeys].sort(), 'every screen is in exactly one group');
eq(new Set(tabsSeen).size, tabsSeen.length);
eq(NM.projectLaunchers(['gantt']).map(g => g.id), ['plan', 'schedule', 'resources', 'analyse', 'risk', 'report'], 'a screen the app does not have is left out; a group with a window keeps it');
eq(pl.find(g => g.id === 'analyse').items.filter(i => i.type === 'win').map(i => i.id), ['F64'], 'a window that an edition can lock sits in its group');
eq(NM.portfolioLaunchers()[0].items.map(i => [i.id, i.tab]), [['F75', 'pbs'], ['F75', 'gantt'], ['F75', 'links'], ['F75', 'dash']], 'a portfolio has its own launchers');

console.log(`test-nav-mode: ${n} checks passed`);
