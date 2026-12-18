// T-59-13 (R0): the Spider 'Reports and diagrams' menu inside the ☰ Menus button (12th group, UX-12). Pure: logic/reportsMenu.js is the
// registry (Spider labels in order, separators, target window or command, open | soon with the track that delivers it); logic/ribbonMenus.js
// turns it into rows of the shared keyboard menu. Plain node, no browser.
//   node scripts/test-reports-menu.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(app, 'src', p), 'utf8');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const R = await import('../src/workspace/logic/reportsMenu.js');
const { loadFeatures } = await import('./lib-workspace.mjs');
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const { menusDropdown } = await import('../src/workspace/logic/ribbonMenus.js');
const { default: wsEager } = await import('../src/i18n/ws/index.js');
const { default: wsLazy } = await import('../src/i18n/ws/lazy.js');
await import('../src/i18n/ws/register.js');
const S = { en: { ...wsEager.en, ...wsLazy.en }, id: { ...wsEager.id, ...wsLazy.id } };

console.log('Part 1: the registry');
const SPIDER = ['General reports and diagrams', 'Earned value analysis', 'Variance trends', 'Success probability trends by 3 scenarios', 'Success probability trends by Monte Carlo', 'Probability distribution',
  'Data distribution on the graph', 'Resource overloads bar', 'Schedule statistics', 'Resources availability report', 'Resource overloads report',
  'Create project truncation', 'Copy critical schedule as a new project', 'Aggregate', '2D Reports', 'Transfer data to the results statistics'];
const items = R.REPORTS_MENU;
ok(Array.isArray(items) && items.length === SPIDER.length, 'the menu has ' + SPIDER.length + ' top-level items (the Spider list of PRD 4.2)');
ok(items.map(i => S.en[i.labelKey]).join('|') === SPIDER.join('|'), 'EN labels are the exact Spider labels, in order');
ok(new Set(items.map(i => i.id)).size === items.length, 'ids are unique');
ok(items.map((it, i) => (it.sep ? i : -1)).filter(i => i > 0).join() === '6,8,11', 'separators start a block before items 7, 9 and 12 (groups 1-6 | 7-8 | 9-11 | 12-16)');
ok(['general', 'eva', 'variance', 'sp3', 'spmc', 'pdist', 'ddist'].every(id => items.find(i => i.id === id).kind === 'submenu'), 'the first seven items are submenus (Resource overloads bar is a plain item), as in Spider');
const all = [];
const walk = (list, depth) => list.forEach(i => { all.push({ i, depth }); if (i.children) walk(i.children, depth + 1); });
walk(items, 0);
ok(all.every(({ i }) => i.kind === 'item' || i.kind === 'submenu') && all.every(({ i }) => i.status === 'open' || i.status === 'soon'), 'every entry is an item or submenu with status open | soon');
ok(all.every(({ i }) => ['R1', 'R2', 'R3', 'R4'].includes(i.track) && Array.isArray(i.req) && i.req.length > 0 && i.req.every(r => /^[A-Z]{2,5}-\d{3}$/.test(r))), 'every entry names its track (R1-R4) and the Spider PRD ids it covers');
ok(all.every(({ i }) => i.kind === 'item' || (i.children && i.children.length) || i.status === 'soon'), 'a submenu either lists children or is soon');

const runActSrc = src('workspace/shell/barActions.js');
const doKinds = new Set([...runActSrc.matchAll(/case '([a-z-]+)'/g)].map(m => m[1]));
const opens = all.filter(({ i }) => i.status === 'open' && i.kind === 'item');
ok(opens.length >= 10, opens.length + ' entries open an existing SchedMate window or command');
const bad = opens.filter(({ i }) => !(i.target && ((i.target.windowId && features.has(i.target.windowId)) || (i.target.command && doKinds.has(i.target.command.do)))));
ok(bad.length === 0, 'every open target resolves to a registered window (features/*.js) or a runAct command' + (bad.length ? ': ' + bad.map(b => b.i.id).join() : ''));
ok(opens.every(({ i }) => !(i.target.windowId && i.target.command)), 'a target is a window or a command, never both');
ok(opens.filter(({ i }) => i.kind === 'item').every(({ i }) => i.target), 'every open leaf has a target');
const soons = all.filter(({ i }) => i.status === 'soon');
ok(soons.length >= 2, soons.length + ' entries are soon (no real window yet)');
ok(soons.every(({ i }) => i.target === null && i.track && S.en['ws.rpt.soon_' + i.track] && S.id['ws.rpt.soon_' + i.track]), 'every soon entry has target null, a track and its tooltip string in EN and ID');
ok(items.filter(i => i.kind === 'submenu' && i.status === 'open').every(i => i.children.some(c => c.status === 'open')), 'an open submenu has at least one open child');
ok(all.filter(({ i }) => i.kind === 'submenu').every(({ i }) => !i.target), 'a submenu opens children, not a target itself');
ok(all.every(({ i }) => S.en[i.labelKey] && S.id[i.labelKey] && S.en[i.labelKey].trim() && S.id[i.labelKey].trim()), 'EN and ID label present on every entry');
ok(S.en['ws.rpt.group'] === 'Reports and diagrams' && S.id['ws.rpt.group'], 'the group label EN is Reports and diagrams, and ID is present');
const byId = Object.fromEntries(all.map(({ i }) => [i.id, i]));
ok(byId.eva.children.some(c => c.target && c.target.windowId === 'F46') && byId.general.children.some(c => c.id === 'g_scurve') && byId.general.children.some(c => c.id === 'g_network'), 'EVA opens F46; General lists S-curve and network');
ok(byId.trunc.target.windowId === 'F54' && byId.trunc.target.props.tab === 'trunc' && byId.aggregate.status === 'open' && byId.avail.status === 'open' && byId.transfer.status === 'open', 'truncation opens F54 on its tab; Aggregate and the availability report open F47 (test:rpt-parity); Transfer opens the F47 dialog (test:imex)');

console.log('Part 2: the dropdown group');
const t = (k, v) => (S.en[k] || k).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : '{' + n + '}'));
const picked = [];
const g = R.reportsGroup({ t, features, role: 'admin', pick: (a) => picked.push(a) });
ok(g.key === 'rpt:menu' && g.testid === 'reports-menu' && g.label === 'Reports and diagrams' && g.sub.length === SPIDER.length, 'one group row with ' + SPIDER.length + ' entries and test id reports-menu');
const rows = []; const flat = (l) => l.forEach(r => { rows.push(r); if (r.sub) flat(r.sub); }); flat(g.sub);
ok(rows.length === all.length && rows.every(r => r.testid && r.testid.startsWith('reports-menu-')), 'every row (' + rows.length + ') carries data-testid reports-menu-<id>');
ok(new Set(rows.map(r => r.testid)).size === rows.length, 'row test ids are unique');
ok(g.sub.map(r => r.label).join('|') === SPIDER.join('|') && g.sub.filter(r => r.sep).map(r => g.sub.indexOf(r)).join() === '6,8,11', 'labels and separators reach the rows');
const agg = g.sub.find(r => r.testid === 'reports-menu-ddist').sub.find(r => r.testid === 'reports-menu-d_dur');
ok(agg.disabled && /Preview|planned/i.test(agg.reason) && typeof agg.run === 'function', 'a soon row is disabled and its reason explains Preview availability');
const trunc = g.sub.find(r => r.testid === 'reports-menu-trunc'); trunc.run();
ok(!trunc.disabled && picked.length === 1 && picked[0].do === 'open' && picked[0].id === 'F54' && picked[0].props.tab === 'trunc', 'an open row picks the act { do: open, id: F54, props: { tab: trunc } }');
const ev = g.sub.find(r => r.testid === 'reports-menu-eva');
ok(ev.sub && ev.sub.length >= 2 && ev.sub.every(r => r.testid.startsWith('reports-menu-')), 'a submenu row carries its children');
const viewer = R.reportsGroup({ t, features, role: 'viewer', pick: () => {} });
ok(viewer.sub.length === SPIDER.length, 'a viewer still sees the full menu');
const dd = menusDropdown([], null, () => {}, g);
ok(dd.length === 1 && dd[0] === g, 'menusDropdown appends the group when given');
ok(menusDropdown([], null, () => {}).length === 0, 'and leaves the 3-argument call unchanged');

console.log('Part 3: wiring');
const rb = src('workspace/shell/Ribbon.jsx');
ok(rb.includes('reportsGroup') && rb.includes('menusDropdown(m.bar, feat'), 'the ☰ Menus button builds the group');
ok(/app\.wsOpen\(act\.id, [^;]*act\.props/.test(runActSrc), 'runAct passes props of an open act (a fresh act adds a token)');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
