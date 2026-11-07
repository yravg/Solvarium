// Reads the P6 25.12 menu evidence (read-only, outside the repo) and writes project/menu.js: the 213 live rows as a tree,
// each with its P6 caption (static tree), shortcut, separators, check state, enable letters, submenu children and the
// Solvarium gap verdict from solvarium-gap.md. This file is the one data source the boards read (PRD M4: generated, committed).
// The evidence itself never enters the repo. Usage:
//   node gen-menu.mjs            (reads AIRL_P6MENU_DIR, default the owner's PrimaveraP6 workspace)
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';

const DIR = process.env.AIRL_P6MENU_DIR || 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-menubar';
const live = JSON.parse(readFileSync(DIR + '\\menu-live.json', 'utf8'));
const tree = JSON.parse(readFileSync(DIR + '\\menu-tree.json', 'utf8'));
const gapMd = readFileSync(DIR + '\\solvarium-gap.md', 'utf8');
// menu-dialogs.md: what every item opens (target form/window, with its confidence)
const DLG = {};
{
  const md = readFileSync(DIR + '\\menu-dialogs.md', 'utf8');
  const clean = (t) => {
    const low = t.toLowerCase();
    if (low.startsWith('direct action')) return 'direct action';
    if (low.startsWith('main window')) return 'main window';
    if (low.startsWith('submenu')) return 'submenu';
    if (low.startsWith('external')) return 'external program';
    if (low.startsWith('windows dialog class')) { const c = t.match(/"([^"]+)"/); return 'Win32 dialog' + (c ? ' · ' + c[1] : ''); }
    if (low.startsWith('os/vcl')) return 'OS/VCL dialog';
    const q = t.match(/"([^"]+)"/);
    const cls = t.match(/\(`?([A-Za-z0-9_]+)`?\)/) || t.match(/^`([A-Z0-9_]+)`/);
    return (cls ? cls[1] : t.split(' - ')[0].replace(/`/g, '').trim()) + (q ? ' · ' + q[1].replace(/\s*\(live\)/, '') : '');
  };
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^\| (.+?) \| (`[^`]*`|—) \| (.+?) \| (.+?) \| (.+?) \| (\*\*\w+\*\*) \|$/);
    if (!m) continue;
    const path = m[1].replace(/&nbsp;/g, ' ').trim(), id = m[2].replace(/`/g, '').trim();
    const rec = { t: clean(m[4].trim()), c: m[6].replace(/\*/g, '').trim().toLowerCase() };
    if (id && id !== '—') DLG['id|' + id] = rec;
    DLG['cap|' + path.split(' > ').pop()] = rec;
  }
}
if (live.length !== 213) throw new Error('live rows: ' + live.length + ', expected 213');

// ---------------------------------------------------------------- gap verdicts: key "<menu>|<caption path>" and "<menu>|<last caption>"
const GAP = {}, GAPS_BY_MENU = {};
let gapMenu = '';
for (const line of gapMd.split(/\r?\n/)) {
  const h = line.match(/^## ([A-Za-z ]+) \(\d+\)/);
  if (h) { gapMenu = h[1].trim(); continue; }
  if (line.startsWith('## ')) { gapMenu = ''; continue; }
  const m = line.match(/^\| ([^|]+?) \| ([^|]*) \| ([^|]*) \| (Yes|Partly|No) \| ([^|]*) \|$/);
  if (!m || !gapMenu) continue;
  const row = { cap: m[1].trim(), status: m[4].toLowerCase(), note: m[5].trim() };
  GAP[gapMenu + '|' + row.cap] = row;
  const last = row.cap.split(' > ').pop().trim();
  if (!GAP[gapMenu + '|' + last]) GAP[gapMenu + '|' + last] = row;
  (GAPS_BY_MENU[gapMenu] = GAPS_BY_MENU[gapMenu] || []).push(row);
}
const lower = (s) => s.toLowerCase();

// ---------------------------------------------------------------- static tree: id -> node, caption paths
const TREE = {};
const walk = (nodes, path) => nodes.forEach((n, i) => {
  n.path = [...path, n.caption.trim()]; n.index = i; n.parentPath = path;
  TREE[n.id] = n;
  if (n.children) walk(n.children, n.path);
});
tree.menus.forEach(m => walk(m.children || [], [m.caption]));

// explicit captions the live crawl named differently from PM.exe's own caption (live caption -> static caption, per menu)
const ALIAS = {
  File: { 'Recent Projects': 'Recent Projects...' },
  View: { 'New Layout': 'New...', 'Open Layout': 'Open...', 'Save Layout': 'Save', 'Save Layout As': 'Save as...',
    'Check Schedule Report': 'Schedule Check...', 'Check Schedule': 'Schedule Check', 'Activity Network': 'Activity Network...',
    'Reset All Toolbars': 'Reset the Toolbars', 'Lock All Toolbars': 'Lock the Toolbars' },
  Project: { 'Additional Activities View': 'Second Activities' },
  Enterprise: { 'Enterprise Project Structure': 'Enterprise Project Structure...', 'Project Portfolios': 'Project Portfolios...',
    'Roles': 'Roles...', 'OBS': 'OBS...', 'Resource Codes': 'Resource Codes...', 'Project Codes': 'Project Codes...',
    'Activity Codes': 'Activity Codes...', 'Role Codes': 'Role Codes...', 'Assignment Codes': 'Assignment Codes...',
    'User Defined Fields': 'User Defined Fields...', 'Stored Images': 'Stored Image...', 'Calendars': 'Calendars...',
    'Resource Shifts': 'Resource Shifts...', 'Activity Step Templates': 'Activity Step Templates...',
    'Cost Accounts': 'Cost Accounts...', 'Funding Sources': 'Funding Sources...', 'Resource Curves': 'Resource Curves...',
    'External Applications': 'External Applications...' },
  Tools: { 'Check Schedule Report': 'Schedule Check...', 'Recalculate Assignment Costs': 'Recalculate Resource Costs...',
    'Store Period Performance': 'Job Services...', 'Disable Auto-Reorganization': 'Disable Auto-Reorganize',
    'Global Change': 'Global Change...', 'Monitor Thresholds': 'Monitor Thresholds...', 'Issue Navigator': 'Issue Navigator...',
    'Report Wizard': 'Report Wizard...', 'Project Checker': 'Project Checker...', 'Top Down Estimation': 'Top Down Estimation...',
    'Level Resources': 'Level Resources...', 'Apply Actuals': 'Apply Actuals...', 'Update Progress': 'Update Progress...',
    'Summarize': 'Summarize', 'Reports': 'Reports', 'Publish': 'Publish' },
  Admin: { 'Financial Period Calendars': 'Financial Period Templates...' },
  Help: { 'About Primavera P6 Professional': 'About...' },
};
// gap keys for live-only rows with no static counterpart (and for submenus whose gap row names a child)
const GAP_ALIAS = {
  Tools: { 'Visualizer': ['no', 'Separate P6 program (P6 Visualizer); greyed in Solvarium (M10)'],
    'Schedule Comparison': ['no', 'Separate P6 program (P6 Visualizer); greyed in Solvarium (M10)'],
    'Store Period Performance': ['partly', 'F34 period archive and input; no P6 financial-period closeout'] },
  Project: { 'Additional Activities View': ['partly', 'U08 compares a second version; no second editable Activities view'] },
  View: { 'Check Schedule Report': ['partly', 'F85 DCMA 14 checks; no P6 Check Schedule report configuration'],
    'Activity Network': ['partly', 'F55 network window; no embedded upper pane (M10)'] },
};
const ROLL = (kids) => {
  const n = { yes: 0, partly: 0, no: 0 };
  kids.forEach(k => { if (k.gap && k.gap.s in n) n[k.gap.s]++; });
  const total = n.yes + n.partly + n.no;
  if (!total) return null;
  const s = n.no === total ? 'no' : n.yes === total ? 'yes' : 'partly';
  return { s, n: 'As its items: ' + n.yes + ' Yes / ' + n.partly + ' Partly / ' + n.no + ' No', roll: true };
};

// ---------------------------------------------------------------- merge a live submenu with the static tree
function mergeKids(liveKids, treeKids, menu, parentGap) {
  if (!liveKids) return [];
  return liveKids.map((k, i) => {
    let t = TREE[k.id];
    if (!t && treeKids && liveKids.length === treeKids.length) t = treeKids[i]; // 1:1 submenu: same order, shipped caption
    return node(k, t, menu, parentGap);
  });
}
function node(k, t, menu, parentGap) {
  const cap0 = k.path[k.path.length - 1].trim();
  let cap = (t && t.caption.trim()) || (ALIAS[menu] && ALIAS[menu][cap0]) || cap0;
  if (menu === 'Project' && /^WPs/.test(cap)) cap = 'Reference Documents';
  const aliased = ALIAS[menu] && ALIAS[menu][cap0];
  const dialog = aliased ? /\.\.\.$/.test(aliased) || !!(t && t.dialog) : t ? !!t.dialog : /^Tfrm|^Tdlg|^TFrm|^#32770|^TSchedule|^TdxBarCustomization/.test(k.opens || '');
  if (dialog && !/\.\.\.$/.test(cap) && !/^(Visualizer|Schedule Comparison)$/.test(cap)) cap += '...';
  const hasKids = k.submenu || live.some(x => x.path.length > k.path.length && k.path.every((p, j) => x.path[j] === p));
  let kids = hasKids ? mergeKids(live.filter(x => x.path.length === k.path.length + 1 && k.path.every((p, j) => x.path[j] === p)), t && t.children, menu, null) : [];
  // a submenu whose flyout never opened in the crawl: take the shipped children from menu-tree.md, greyed unless a context record enables them
  if (!kids.length && k.submenu && t && t.children && t.children.length) kids = t.children.map(c => treeItem(c, menu));
  // Recent Projects lists the recent projects themselves (the crawl saw them under W/P/R/N, not under A)
  if (!kids.length && /^Recent Projects/.test(cap0)) kids = CTX.filter(c => /^File > Recent Projects > /.test(c.path)).map(c => ({ cap: c.path.split(' > ').pop(), sc: '', sep: false, sub: false, id: null, en: 'AWPRN?', ck: null, opens: '', kids: [], gap: null, recent: true })).filter((v, i, a) => a.findIndex(x => x.cap === v.cap) === i);
  // gap: own row (exact, parent-qualified, alias, prefix), then a roll-up of the children, then the parent's verdict
  const own = (r) => (r ? { s: r.status, n: r.note } : null);
  let g = null;
  if (t) g = own(GAP[menu + '|' + t.path.slice(1).join(' > ')]) || own(GAP[menu + '|' + t.caption.trim()]);
  g = g || own(GAP[menu + '|' + cap]) || own(GAP[menu + '|' + cap.replace(/\.\.\.$/, '')]) || own(GAP[menu + '|' + cap0]) || own(GAP[menu + '|' + cap0.replace(/\.\.\.$/, '')]);
  if (!g && GAP_ALIAS[menu] && GAP_ALIAS[menu][cap0]) g = { s: GAP_ALIAS[menu][cap0][0], n: GAP_ALIAS[menu][cap0][1] };
  if (!g && GAPS_BY_MENU[menu]) {
    const rows = GAPS_BY_MENU[menu];
    const pref = rows.find(r => lower(r.cap).startsWith(lower(cap0) + ' (')) || rows.find(r => lower(r.cap.split(' > ').pop()).startsWith(lower(cap0) + ' (')) || rows.find(r => lower(r.cap.split(' > ').pop()) === lower(cap0));
    if (pref) g = { s: pref.status, n: pref.note };
    else if (hasKids) { // a gap row names each child but not the parent (Schedule Check, Activity Critical Path): same order
      const under = rows.filter(r => r.cap.includes(' > '));
      const parentRow = rows.find(r => lower(r.cap.split(' > ')[0]) === lower(cap.replace(/\.\.\.$/, '')) && r.cap.includes(' > '));
      const family = parentRow ? rows.filter(r => lower(r.cap.split(' > ')[0]) === lower(parentRow.cap.split(' > ')[0])) : [];
      if (family.length && family.length === kids.length) kids.forEach((kid, i) => { if (!kid.gap) kid.gap = { s: family[i].status, n: family[i].note }; });
    }
  }
  g = g || ROLL(kids);
  if (!g && parentGap && !kids.length) g = { s: parentGap.s, n: parentGap.n };
  const gap = g ? { s: g.s, n: g.n } : null;
  if (gap && !gap.roll) kids.forEach(kid => { if (!kid.gap && !kid.recent) kid.gap = { s: gap.s, n: gap.n, same: true }; }); // a child row with no gap row of its own (Toolbars)
  const dl = (k.id && DLG['id|' + k.id]) || DLG['cap|' + cap0] || DLG['cap|' + cap] || DLG['cap|' + cap.replace(/\.\.\.$/, '')] || (t && DLG['cap|' + t.caption.trim()]) || null;
  return { cap, sc: k.shortcut || '', sep: !!k.sep_before, sub: !!k.submenu, id: k.id || (t && t.id) || null, en: k.enabled_in || '', ck: k.checked_A, opens: k.opens || '', kids, gap, dlg: dl ? dl.t : null, conf: dl ? dl.c : null };
}
// a static-tree child the live crawl never showed (its flyout stayed shut): caption from PM.exe, enable letters from the context table
const CTX = CONTEXT_ROWS();
function CONTEXT_ROWS() {
  const rows = [];
  for (const line of readFileSync(DIR + '\\p6-menubar-live.md', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\| ([AWPRNX]) \| (.+?) \| (yes|grey) \| (.*?) \|$/);
    if (m) rows.push({ ctx: m[1], path: m[2].trim(), en: m[3] === 'yes', ck: m[4].trim() === 'on' ? true : m[4].trim() === 'off' ? false : null });
  }
  return rows;
}
function treeItem(t, menu) {
  const cap0 = t.caption.trim();
  let cap = cap0;
  if (t.dialog && !/\.\.\.$/.test(cap)) cap += '...';
  const leaf = cap.replace(/\.\.\.$/, '');
  const hit = CTX.filter(r => r.path.split(' > ').pop().replace(/\.\.\.$/, '') === leaf);
  const letters = 'AWPRNX'.split('').map((L, i) => hit.some(r => r.ctx === L && r.en) ? L : '-').join('');
  const ck = hit.find(r => r.ck != null) ? hit.find(r => r.ck != null).ck : null;
  const kids = (t.children || []).map(c => treeItem(c, menu));
  let g = ownGap(menu, t.path.slice(1).join(' > ')) || ownGap(menu, t.caption.trim()) || ownGap(menu, leaf) || ROLL(kids);
  const gap = g ? { s: g.s, n: g.n } : null;
  const dl = (t.id && DLG['id|' + t.id]) || DLG['cap|' + leaf] || DLG['cap|' + cap0] || null;
  return { cap, sc: t.shortcut || '', sep: !!t.separator_before, sub: !!(t.children && t.children.length), id: t.id || null, en: letters || '------', ck, opens: '', kids, gap, dlg: dl ? dl.t : null, conf: dl ? dl.c : null, tree: true };
}
const ownGap = (menu, cap) => { const r = GAP[menu + '|' + cap]; return r ? { s: r.status, n: r.note } : null; };

// ---------------------------------------------------------------- the 8 menus, live order
const MENUS = tree.menus.filter(m => ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'Admin', 'Help'].includes(m.caption))
  .map(m => {
    const rows = live.filter(x => x.path.length === 2 && x.path[0] === m.caption);
    const tKids = m.children || [];
    const items = rows.map(k => node(k, TREE[k.id] || null, m.caption, null));
    return { name: m.caption, accel: m.accel, items };
  });
if (MENUS.length !== 8) throw new Error('menus: ' + MENUS.length);
const count = (n) => 1 + (n.kids || []).reduce((s, k) => s + count(k), 0);
const total = MENUS.reduce((s, m) => s + m.items.reduce((x, i) => x + count(i), 0), 0);
const flat = []; const fl = (n) => { flat.push(n); (n.kids || []).forEach(fl); }; MENUS.forEach(m => m.items.forEach(fl));
const tally = { yes: 0, partly: 0, no: 0, none: 0 };
flat.forEach(n => { const g = n.gap ? n.gap.s : 'none'; tally[g] = (tally[g] || 0) + 1; });

// ---------------------------------------------------------------- items seen only in other contexts (context submenus)
const CONTEXT = CTX;

// ---------------------------------------------------------------- the P6 shortcut clashes (solvarium-gap.md, last section)
const CLASH = [];
for (const line of gapMd.split(/\r?\n/)) {
  const m = line.match(/^\| (Ctrl\+[A-Za-z0-9+]+|F\d+|Shift\+F\d+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/);
  if (m) CLASH.push({ key: m[1].trim(), item: m[2].trim(), solv: m[3].trim(), where: m[4].trim() });
}

writeFileSync(fileURLToPath(new URL('./project/menu.js', import.meta.url)),
  '// Generated by gen-menu.mjs from the P6 25.12 crawl (menu-live.json, menu-tree.json) and solvarium-gap.md. Do not edit by hand.\n'
  + 'export const TOTALS = ' + JSON.stringify({ rows: live.length, ...tally }) + ';\n'
  + 'export const MENUS = ' + JSON.stringify(MENUS) + ';\n'
  + 'export const CONTEXT = ' + JSON.stringify(CONTEXT) + ';\n'
  + 'export const CLASH = ' + JSON.stringify(CLASH) + ';\n');
console.log(JSON.stringify({ rows: live.length, drawn: total, tally, menues: MENUS.map(m => m.name + ':' + m.items.length), context: CONTEXT.length, clash: CLASH.length, gapsParsed: Object.keys(GAP).length }));
