// Spider Mode (docs/requirements/spider-mode.prd.md SM-001..004, SM-006, SM-008; decisions S1-S5, S7, S8). Run: npm run test:spidermode
// Node only: the generated data, the Mode switch entry, the per-window bar model on the real menuBar.js data, i18n en + id and the bar source.
// The evidence gate (counts per window = menu-live.json) runs only when AIRL_SPMENU_DIR is reachable; it is outside the repo (client data policy).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { SOURCE, TOTALS, WINDOWS, MIDDLE } from '../src/workspace/spidermode/menu.ts';
import * as SB from '../src/workspace/spidermode/bar.ts';
import * as M from '../src/workspace/logic/modes.js';
import * as P from '../src/workspace/logic/panels.js';
import { buildMenuBar, GROUP_IDS } from '../src/workspace/logic/menuBar.ts';
import { loadFeatures } from './lib-workspace.mjs';
import WS from '../src/i18n/ws/index.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const mem = () => { const s = new Map(); return { getItem: (k) => (s.has(k) ? s.get(k) : null), setItem: (k, v) => s.set(k, String(v)), removeItem: (k) => s.delete(k) }; };

// ---- SM-002: the generated data
execFileSync(process.execPath, [fileURLToPath(new URL('./gen-spmenu.mjs', import.meta.url)), '--check'], { stdio: 'pipe' }); n++;
ok(['repo-seed', 'evidence'].includes(SOURCE), 'menu.js names its source');
eq(TOTALS.expectedWindows, 17, 'the evidence has 17 window bars (PRD fact 1)');
eq(TOTALS.windows, WINDOWS.length, 'TOTALS counts the windows');
const ids = WINDOWS.map(w => w.id);
eq(new Set(ids).size, ids.length, 'window ids are unique');
for (const w of ['main', 'gantt-act', 'gantt-res', 'gantt-mat', 'wbs', 'obs', 'network', 'timeloc', 'model2d', 'dashboard', 'table', 'perfinput', 'document', 'projects-gantt', 'pbs']) ok(ids.includes(w), 'window ' + w + ' (PRD fact 1)');
eq(WINDOWS.filter(w => w.demoOnly).map(w => w.id).sort(), ['pbs', 'projects-gantt'], 'Projects Gantt and PBS chart carry the Demo-only flag (evidence only, S8)');
ok(WINDOWS.every(w => w.menus.every(m => GROUP_IDS.includes(m) || MIDDLE[m])), 'every window menu is a shell menu or a middle menu of menu.js');
ok(WINDOWS.every(w => w.menus.at(-2) === 'window' && w.menus.at(-1) === 'help'), 'Window and Help close every bar');
eq(WINDOWS.find(w => w.id === 'gantt-act').menus, GROUP_IDS, 'the Activity Gantt bar is the shell bar Solvarium already draws (PRD fact 2)');
ok(!WINDOWS.find(w => w.id === 'main').menus.includes('gantt'), 'the Main window has no Gantt menu');
const src = read('../src/workspace/spidermode/menu.ts');
ok(!/client|SPU\d|clientB/i.test(src), 'no client project data in the generated file');
const DIR = process.env.AIRL_SPMENU_DIR || 'E:\\dev\\Spider Project\\docs\\spider-menubar';
if (SOURCE === 'evidence' && existsSync(join(DIR, 'menu-live.json'))) {
  const live = JSON.parse(readFileSync(join(DIR, 'menu-live.json'), 'utf8')).filter(r => r.run === 'desktop' || r.run === 'demo');
  for (const w of WINDOWS) eq(w.rows.length, live.filter(r => r.window === w.cap).length, w.cap + ': rows = menu-live.json');
  eq(WINDOWS.length, 17, '17 window bars from the evidence');
} else console.log('SKIP evidence gate: ' + (SOURCE === 'evidence' ? 'AIRL_SPMENU_DIR not reachable' : 'menu.js is the repo seed; run gen-spmenu.mjs where AIRL_SPMENU_DIR is reachable'));

// ---- SM-001: the Mode switch entry, remembered per user
const sp = M.MODES.find(m => m.id === 'spider');
eq(sp.menuBar, 'spider', 'the Spider mode names its menu bar (Header draws the registered component)');
eq(sp.layoutGroup, 'spider', 'Open Layout lists the Spider group in Spider Mode');
const st = mem(), store = P.createPanels(st, 'sp-user'), prev = P.getPanels;
M.bindModeStore(() => store);
eq(M.setMode('spider'), 'spider', 'setMode remembers Spider');
eq(P.createPanels(st, 'sp-user').get('header').mode, 'spider', 'a reload keeps Spider Mode');
eq(M.setMode('solvarium'), 'solvarium', 'leaving goes back to Solvarium');
M.bindModeStore(prev);
const main = read('../src/main.tsx'), workspace = read('../src/App.tsx'), bar = read('../src/workspace/spidermode/Bar.tsx'), hdr = read('../src/views/Header.tsx');
const register = "import './workspace/spidermode/Bar.tsx'";
ok(!main.includes(register) && workspace.split(register).length === 2, 'the workspace loads the Spider bar once');
ok(/registerMenuBar\('spider', SpiderBar\)/.test(bar), 'the bar registers itself with the Mode switch');
ok(/typeof curMode\.menuBar === 'function'/.test(hdr) && /<BarComp app=\{app\} v=\{v\} tabs=\{tabMap\} m=\{m\} \/>/.test(hdr), 'Header draws a registered bar in the tab row and passes the shell bar model');
ok(/gt-barwrap/.test(hdr) && /ChromeToggles where="tabs"/.test(hdr), 'the P6/Spider bar row hosts Focus when the title bar is hidden');

// ---- SM-002 / S2: the bar of a window over the real menuBar.js data
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const t = (k) => k, ctx = { t, features, nameOf: (id) => (features.get(id) ? features.get(id).name : id), role: 'admin', tab: 'gantt', canUndo: true, canRedo: false, windows: [], panels: {} };
const groups = buildMenuBar(ctx);
eq(SB.composeBar(groups, 'gantt-act').map(g => g.id), GROUP_IDS, 'Activity Gantt: the 11 Spider menus in order');
eq(SB.composeBar(groups, 'nope').map(g => g.id), GROUP_IDS, 'an unknown window draws the Activity Gantt bar');
eq(SB.composeBar(groups, 'main').map(g => g.id), GROUP_IDS.filter(g => g !== 'gantt'), 'Main window: the common menus without Gantt');
ok(SB.composeBar(groups, 'gantt-act').every((g, i) => g === groups[i]), 'the menus are the shell entries themselves (same act, same reasons)');
const solv = SB.solvariumItems(t);
eq(solv[0].act, { do: 'sp-mode' }, 'the Solvarium menu leads back to the Mode tab');

// ---- SM-003 / S3: the bar follows the active view
const W = (o) => SB.windowOf(o);
eq([W({ tab: 'gantt' }), W({ tab: 'gantt', ganttView: 'act' }), W({ tab: 'gantt', ganttView: 'tl' })], ['gantt-act', 'gantt-act', 'gantt-act'], 'Gantt (activity, timeline) -> Activity Gantt bar');
eq([W({ tab: 'gantt', ganttView: 'res' }), W({ tab: 'gantt', ganttView: 'mat' })], ['gantt-res', 'gantt-mat'], 'resource / material Gantt -> their bars');
eq([W({ tab: 'home' }), W({ tab: 'projects' })], ['main', 'main'], 'Home and Projects -> Main window bar');
eq([W({ tab: 'dash' }), W({ tab: 'data' })], ['dashboard', 'table'], 'Dashboard -> Dashboard bar; the tables -> Table bar');
eq([W({ tab: 'gantt', focusFeature: 'F55' }), W({ tab: 'gantt', focusFeature: 'F09' }), W({ tab: 'gantt', focusFeature: 'F34' }), W({ tab: 'gantt', focusFeature: 'F72' }), W({ tab: 'home', focusFeature: 'F75' })],
  ['wbs', 'table', 'perfinput', 'timeloc', 'projects-gantt'], 'a focused window wins: Diagrams, Table, Performance input, Time-Location, Portfolio');
eq([W({ tab: 'risk' }), W({}), W({ tab: 'gantt', focusFeature: 'F10' })], ['gantt-act', 'gantt-act', 'gantt-act'], 'a screen Spider has no window for -> Activity Gantt bar');

// ---- SM-004 / S5: every item runs, opens or is greyed with a reason; Window menu check (SM-006)
const cctx = { ...ctx, windows: [{ key: 'k1', id: 'F09', name: 'Table', on: true }] };
const gAll = buildMenuBar(cctx);
let tot = { runs: 0, opens: 0, grey: 0, total: 0 };
for (const w of WINDOWS) {
  const menus = SB.composeBar(gAll, w.id, cctx), c = SB.coverage(menus);
  eq(menus.map(x => x.id), w.menus, w.cap + ': menus in the window order');
  eq(c.bare, [], w.cap + ': no item without an action, a screen or a greyed reason');
  for (const k of ['runs', 'opens', 'grey', 'total']) tot[k] += c[k];
}
console.log('coverage over ' + WINDOWS.length + ' bars: ' + tot.total + ' items, ' + tot.runs + ' run, ' + tot.opens + ' open a screen, ' + tot.grey + ' greyed with a reason');
const diag = SB.composeBar(gAll, 'network', cctx).find(x => x.id === 'diagram');
eq(diag.label, 'Diagram', 'Activity network: the Diagram middle menu');
ok(diag.items.some(i => i.label === 'Highlight' && i.disabled && i.reason === 'ws.spmode.not_yet'), 'a Spider command with no Solvarium equivalent is greyed "Not in Solvarium yet" (S5)');
eq(diag.items.find(i => i.label === 'Settings').act, { do: 'open', id: 'F55' }, 'Diagram > Settings opens the Diagrams window');
ok(!SB.composeBar(gAll, 'wbs', cctx).find(x => x.id === 'diagram').items.some(i => i.label === 'Highlight'), 'network-only items stay off the WBS chart');
eq(SB.composeBar(gAll, 'table', cctx).find(x => x.id === 'table').items[0].act, { do: 'open', id: 'F09' }, 'Table > Table opens the Table window');
const noFeat = SB.composeBar(gAll, 'table', { ...cctx, features: new Map() }).find(x => x.id === 'table').items[0];
ok(noFeat.disabled && noFeat.reason === 'ws.shell.not_available', 'a window this build lacks is greyed with the shell reason');
const winMenu = SB.composeBar(gAll, 'table', cctx).find(x => x.id === 'window').items;
ok(winMenu[0].key === 'sp:view' && winMenu[0].label === 'Table' && winMenu[0].on === false && winMenu[1].on === true, 'Window menu: the view first, the check on the active (focused) window (SM-006)');
const winMenu2 = SB.composeBar(buildMenuBar(ctx), 'gantt-act', ctx).find(x => x.id === 'window').items;
ok(winMenu2[0].on === true && winMenu2[0].label === 'Activity Gantt' && winMenu2.filter(i => i.on).length === 1 && winMenu2[1].sep, 'with no window open the view holds the only check');
eq(SB.composeBar(gAll, 'gantt-act', cctx).find(x => x.id === 'gantt').items.slice(0, -1), gAll.find(g => g.id === 'gantt').items, 'the Gantt bars keep the shell Gantt menu, then Spider\'s Layout (SM-010)');
ok(/windowOf\(\{ tab: app\.state\.tab, ganttView: \(app\.state\.gantt \|\| \{\}\)\.view, focusFeature/.test(read('../src/workspace/spidermode/Bar.tsx')), 'the bar asks windowOf on every render');

// ---- SM-008 / S7: keyboard and ARIA, no mnemonics
ok(/role="menubar"/.test(bar) && /aria-label=\{tr\('ws\.spmode\.aria_bar'\)\}/.test(bar), 'the bar is a labelled menubar');
ok(/role="menuitem"/.test(bar) && /aria-haspopup="menu"/.test(bar) && /aria-expanded=/.test(bar), 'each menu is a menuitem with a popup');
ok(/tabIndex=\{i === stop \? 0 : -1\}/.test(bar) && /stop = Math\.min\(focus, menus\.length - 1\)/.test(bar), 'one roving tab stop, kept on the bar when another window\'s bar is shorter');
ok(/ArrowRight/.test(bar) && /ArrowLeft/.test(bar) && /ArrowDown/.test(bar) && /'Enter'/.test(bar) && /'Escape'/.test(bar), 'arrows, Enter and Esc work on the bar');
ok(!/<u>/.test(bar) && !/altKey/.test(bar), 'no underlined access keys and no Alt+letter (Spider has none, S7)');
ok(/className="p6bar spbar"/.test(bar) && /p6mode\.css/.test(bar), 'the bar wears the P6 Mode look');
ok(/itemIcon\(\{ key: 'bar:' \+ g\.id \}\)/.test(bar) && /<G n=/.test(bar), 'each SDPM menu caption draws a Classic P6 icon');
const popSrc = read('../src/workspace/shell/ShellBar.tsx');
ok(/itemIcon/.test(popSrc) && /className="ico"/.test(popSrc), 'SDPM Pop draws a Classic P6 icon on every dropdown row');
const { itemIcon } = await import('../src/workspace/logic/ribbonMenus.ts');
const { P6_ICONS } = await import('../src/workspace/logic/p6Icons.ts');
const walk = (items, acc = []) => { for (const it of items) { acc.push(it); if (it.sub) walk(it.sub, acc); } return acc; };
const allSp = SB.composeBar(gAll, 'gantt-act', cctx).flatMap(g => walk(g.items)).concat(SB.solvariumItems(t));
ok(allSp.length && allSp.every(it => P6_ICONS[itemIcon(it).replace(/^p6:/, '')]), 'every SDPM dropdown row resolves an icon in P6_ICONS');
ok(itemIcon({ key: 'undo' }) === 'p6:undo' && itemIcon({ key: 'f:F26' }) === 'p6:global-change' && itemIcon({ key: 'sp-mode' }) === 'p6:checker', 'Undo, Bulk editing and Solvarium Mode reuse Classic icons');
ok(itemIcon({ key: 'bar:action' }) === 'p6:action' && P6_ICONS.action && P6_ICONS.action !== P6_ICONS.undo, 'Action menubar uses its own bolt, not the Undo arrow');

// ---- strings en + id
const keys = [...new Set((bar + read('../src/workspace/spidermode/bar.ts')).match(/ws\.spmode\.[a-z_0-9]+/g))];
for (const k of keys) ok(WS.en[k] && WS.id[k], 'string ' + k + ' in en and id');

console.log('test-spidermode: ' + n + ' checks passed (' + SOURCE + ': ' + TOTALS.windows + ' of ' + TOTALS.expectedWindows + ' windows)');
