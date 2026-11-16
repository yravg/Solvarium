// E-07 navigation mode (logic/navMode.js): the persisted switch between the grouped ribbon and the project tree, the tree model, treeview keys, launcher groups.
// Synthetic rows, every expected value worked out by hand. Run from app/: node scripts/test-nav-mode.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

// ---- launchers: the groups of the project window, every screen of the app in exactly one
const tabKeys = GROUPS.flatMap(g => g.tabs);
const pl = NM.projectLaunchers(tabKeys);
eq(pl.map(g => g.id), ['diagrams', 'actlinks', 'resources', 'cost', 'materials', 'assignments', 'calendars', 'performance', 'filters', 'templates', 'risk', 'other', 'structures', 'more'], 'the groups, in order, More tools last');
const tabsSeen = pl.flatMap(g => g.items.filter(i => i.type === 'tab').map(i => i.key));
eq([...tabsSeen].sort(), [...tabKeys].sort(), 'every screen is in exactly one group');
eq(new Set(tabsSeen).size, tabsSeen.length);
eq(pl.find(g => g.id === 'diagrams').items.map(i => i.icon), ['gantt', 'rgantt', 'mgantt', 'wbs', 'obs', 'network', 'tl', 'map', 'dash'], 'the diagrams of the project window');
// the ribbon order is the ten groups of ADR 0010 (Plan second, Teams after Community, Learn last)
eq(pl.find(g => g.id === 'more').items.filter(i => i.type === 'tab').map(i => i.key), ['home', 'projects', 'contract', 'sim', 'assurance', 'forensics', 'drag', 'valid', 'planlab', 'agent', 'models', 'addins', 'community', 'teamchat', 'how', 'tutorials'], 'a screen with no group of its own goes to More tools, in ribbon order (Home, then Plan, Team chat before Learn)');
eq(pl.find(g => g.id === 'more').items.filter(i => i.type === 'win').map(i => i.id), ['F75', 'F78', 'F36'], 'and so do the portfolio, its expenses and the comparison');
const wins = pl.flatMap(g => g.items.filter(i => i.type === 'win'));
eq(new Set(wins.map(i => i.id + '|' + i.sub)).size, wins.length, 'no two launchers open the same window on the same view');
for (const id of ['F47', 'F51', 'F64', 'F66', 'F75']) ok(wins.some(i => i.id === id), 'the window ' + id + ' stays reachable');
eq(NM.projectLaunchers(['gantt']).map(g => g.id).includes('more'), true, 'a screen the app does not have is left out; windows keep their groups');
eq(NM.projectLaunchers([]).find(g => g.id === 'diagrams').items.filter(i => i.type === 'tab').length, 0, 'no screens: no screen launchers');
eq(NM.portfolioLaunchers()[0].items.map(i => [i.id, i.tab]), [['F75', 'pbs'], ['F75', 'gantt'], ['F75', 'links'], ['F75', 'dash']], 'a portfolio has its own launchers');

// ---- every launcher has its own icon (drawn in shell/treeIcons.jsx) and its name and group title in en + id (i18n/ws/edshell.js)
const iconSrc = fs.readFileSync(new URL('../src/workspace/shell/treeIcons.jsx', import.meta.url), 'utf8'), i18nSrc = fs.readFileSync(new URL('../src/i18n/ws/edshell.js', import.meta.url), 'utf8');
const all = [...pl.flatMap(g => g.items), ...NM.portfolioLaunchers()[0].items];
eq(new Set(all.map(i => i.icon)).size, all.length, 'no two launchers share an icon');
const drawn = (n) => iconSrc.includes(' ' + n + ': '); // a key of ICONS, after the indent or a comma
ok(all.every(i => drawn(i.icon)), 'every launcher icon is drawn: ' + all.filter(i => !drawn(i.icon)).map(i => i.icon).join(','));
ok(pl.every(g => i18nSrc.includes("'ws.tree.g_" + g.id + "'")), 'every group has a title row');
ok(all.filter(i => i.type === 'win' && !i.tab || ['gantt', 'dash', 'data', 'timecost', 'reports', 'risk'].includes(i.key)).every(i => i18nSrc.includes("'ws.tree.l_" + (i.lk || i.key) + "'")), 'every launcher has a name row');
const row = (k) => { const i = i18nSrc.indexOf("'" + k + "': "); return i < 0 ? '' : i18nSrc.slice(i, i18nSrc.indexOf(String.fromCharCode(10), i)); };
ok(!/spider/i.test(['ws.tree.tree', 'ws.tree.nav_tip', 'ws.tree.tree_tip', 'ws.tree.note_pj', 'ws.tree.ph'].map(row).join(' ')) && row('ws.tree.tree') !== '', 'the switch and the pane name no other product');

// ---- the pane title: code [version] - name from the Spider source when there is one
eq(NM.projectTitle({ spiderSource: { project: { Code: '1km_road', Version: '5', Name: 'ROAD 1 KM' } } }, 'x'), '1km_road [5] - ROAD 1 KM');
eq(NM.projectTitle({ spiderSource: { project: { Code: 'A' } } }, 'x'), 'A');
eq([NM.projectTitle({}, 'Bridge'), NM.projectTitle(null, 'Bridge')], ['Bridge', 'Bridge'], 'no source: the project name');

console.log(`test-nav-mode: ${n} checks passed`);
