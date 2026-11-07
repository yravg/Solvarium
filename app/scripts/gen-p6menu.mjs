// Generator for app/src/workspace/p6mode/menu.js (PRD M4, PM-003, PM-025).
// Reads the P6 25.12 menu evidence from AIRL_P6MENU_DIR (default G:\My Drive\(00) yravergework\devSchedule\PrimaveraP6\docs\p6-menubar).
// Skips cleanly when the folder is missing (CI).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.AIRL_P6MENU_DIR || 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-menubar';

if (!existsSync(DIR) || !existsSync(join(DIR, 'menu-live.json')) || !existsSync(join(DIR, 'menu-tree.json'))) {
  console.log('AIRL_P6MENU_DIR evidence folder not found, skipping generation cleanly (CI)');
  process.exit(0);
}

const live = JSON.parse(readFileSync(join(DIR, 'menu-live.json'), 'utf8'));
const tree = JSON.parse(readFileSync(join(DIR, 'menu-tree.json'), 'utf8'));
const gapMd = readFileSync(join(DIR, 'solvarium-gap.md'), 'utf8');

// menu-dialogs.md: what every item opens
const DLG = {};
if (existsSync(join(DIR, 'menu-dialogs.md'))) {
  const md = readFileSync(join(DIR, 'menu-dialogs.md'), 'utf8');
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

// Gap verdicts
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

// Static tree
const TREE = {};
const walk = (nodes, path) => nodes.forEach((n, i) => {
  n.path = [...path, n.caption.trim()]; n.index = i; n.parentPath = path;
  TREE[n.id] = n;
  if (n.children) walk(n.children, n.path);
});
tree.menus.forEach(m => walk(m.children || [], [m.caption]));

// Captions: keep live captions where specified (Help > About Primavera P6 Professional)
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
  Help: { /* Keep live caption: About Primavera P6 Professional */ },
};

const GAP_ALIAS = {
  Tools: { 'Visualizer': ['no', 'Separate P6 program (P6 Visualizer); greyed in Solvarium (M10)'],
    'Schedule Comparison': ['no', 'Separate P6 program (P6 Visualizer); greyed in Solvarium (M10)'],
    'Store Period Performance': ['partly', 'F34 period archive and input; no P6 financial-period closeout'] },
  Project: { 'Additional Activities View': ['partly', 'U08 compares a second version; no second editable Activities view'] },
  View: { 'Check Schedule Report': ['partly', 'F85 DCMA 14 checks; no P6 Check Schedule report configuration'],
    'Activity Network': ['partly', 'F55 network window; no embedded upper pane (M10)'] },
  Help: { 'About Primavera P6 Professional': ['yes', 'Version, platform, licence and offline information'] },
};

const ROLL = (kids) => {
  const n = { yes: 0, partly: 0, no: 0 };
  kids.forEach(k => { if (k.gap && k.gap.s in n) n[k.gap.s]++; });
  const total = n.yes + n.partly + n.no;
  if (!total) return null;
  const s = n.no === total ? 'no' : n.yes === total ? 'yes' : 'partly';
  return { s, n: 'As its items: ' + n.yes + ' Yes / ' + n.partly + ' Partly / ' + n.no + ' No', roll: true };
};

// PM-025 Icon mapping per item
const NO_ICONS = new Set([
  'File > Recent Projects', 'File > Exit', 'Edit > Renumber Activity IDs', 'Edit > Assign', 'Edit > Select All',
  'View > Layout', 'View > Show on Top', 'View > Show on Bottom', 'View > Bottom Layout Options',
  'View > Attachments', 'View > Attachments > Curtain', 'View > Activity Critical Path',
  'View > Activity Critical Path > 1', 'View > Check Schedule', 'View > Chart Font and Colors',
  'View > Launch', 'View > Status Bar', 'View > Zoom', 'View > Toolbars', 'View > Tab Groups',
  'Help > About Primavera P6 Professional', 'Tools > Summarize', 'Tools > Reports', 'Tools > Publish'
]);

const ITEM_ICONS = {
  'File > New': 'project-new', 'File > Open': 'project-open', 'File > Close All': 'close-all',
  'File > Page Setup': 'page-setup', 'File > Print Setup': 'print-setup', 'File > Print Preview': 'print-preview',
  'File > Print': 'print', 'File > Import': 'import', 'File > Export': 'export',
  'File > Send Project': 'send-project', 'File > Select Project Portfolio': 'portfolio-select',
  'File > Commit Changes': 'commit', 'File > Refresh Data': 'refresh',
  'Edit > Undo': 'undo', 'Edit > Cut': 'cut', 'Edit > Copy': 'copy', 'Edit > Paste': 'paste',
  'Edit > Add': 'add', 'Edit > Delete': 'delete', 'Edit > Dissolve': 'dissolve',
  'Edit > Assign > Resources': 'resources', 'Edit > Assign > Resources by Role': 'assign-by-role',
  'Edit > Assign > Roles': 'roles', 'Edit > Assign > Activity Codes': 'code-activity',
  'Edit > Assign > Predecessors': 'assign-pred', 'Edit > Assign > Successors': 'assign-succ',
  'Edit > Link Activities': 'link', 'Edit > Unlink Activities': 'unlink',
  'Edit > Fill Down': 'fill-down', 'Edit > Find': 'find', 'Edit > Find Next': 'find-next',
  'Edit > Replace': 'replace', 'Edit > Spell Check': 'spell', 'Edit > User Preferences': 'user-prefs',
  'View > Layout > New Layout': 'layout-new', 'View > Layout > Open Layout': 'layout-open',
  'View > Layout > Save Layout': 'layout-save', 'View > Layout > Save Layout As': 'layout-saveas',
  'View > Show on Top > Table': 'table', 'View > Show on Top > Gantt Chart': 'gantt',
  'View > Show on Top > Chart View': 'chart-view', 'View > Show on Top > Activity Usage Spreadsheet': 'act-sheet',
  'View > Show on Top > Resource Usage Spreadsheet': 'res-sheet', 'View > Show on Top > Activity Network': 'network',
  'View > Show on Bottom > No Bottom Layout': 'no-bottom', 'View > Show on Bottom > Details': 'details',
  'View > Show on Bottom > Activity Table': 'table', 'View > Show on Bottom > Gantt Chart': 'gantt',
  'View > Show on Bottom > Activity Usage Spreadsheet': 'act-sheet', 'View > Show on Bottom > Resource Usage Spreadsheet': 'res-sheet',
  'View > Show on Bottom > Activity Usage Profile': 'act-profile', 'View > Show on Bottom > Resource Usage Profile': 'res-profile',
  'View > Show on Bottom > Trace Logic': 'trace-logic',
  'View > Bars': 'bars', 'View > Columns': 'columns', 'View > Time Scale': 'timescale',
  'View > Filter By': 'filter', 'View > Group and Sort by': 'group',
  'View > Progress Spotlight': 'spotlight', 'View > Progress Line': 'progress-line',
  'View > Attachments > Curtain > Add Curtain': 'add-curtain', 'View > Attachments > Curtain > Show All': 'curtains',
  'View > Attachments > Curtain > Hide All': 'curtains', 'View > Attachments > Text': 'text-attach',
  'View > Line Numbers': 'line-numbers',
  'View > Activity Critical Path > Show Resource Critical Paths': 'cp-res-back',
  'View > Activity Critical Path > Show More Paths': 'cp-inc',
  'View > Activity Critical Path > Show Fewer Paths': 'cp-dec',
  'View > Activity Critical Path > Select Paths to Show': 'cp-select',
  'View > Activity Critical Path > Enable Group and Sort': 'cp-group',
  'View > Activity Critical Path > Show Backward Activity Critical Paths': 'cp-back',
  'View > Activity Critical Path > Show Forward Activity Critical Paths': 'cp-forward',
  'View > Activity Critical Path > Show Activity Critical Paths': 'cp-both',
  'View > Check Schedule > Check Schedule Options': 'sc-settings',
  'View > Check Schedule > Relationship Type': 'sc-rel-types',
  'View > Check Schedule > Logic': 'sc-logic', 'View > Check Schedule > Negative Lags': 'sc-neg-lags',
  'View > Check Schedule > Positive Lags': 'sc-pos-lags', 'View > Check Schedule > Long Lags': 'sc-long-lags',
  'View > Check Schedule > Hard Constraints': 'sc-hard', 'View > Check Schedule > Soft Constraints': 'sc-soft',
  'View > Check Schedule > Large Float': 'sc-large-float', 'View > Check Schedule > Negative Float': 'sc-neg-float',
  'View > Check Schedule > Large Durations': 'sc-large-dur',
  'View > Check Schedule > Invalid Progress Date Before Data Date': 'sc-inv-before',
  'View > Check Schedule > Invalid Progress Date After Data Date': 'sc-inv-after',
  'View > Check Schedule > No Resources And No Cost': 'sc-res-cost',
  'View > Check Schedule > Late Activities': 'sc-late',
  'View > Check Schedule > Activities Missing in Assigned Baseline': 'sc-no-baseline',
  'View > Check Schedule > Out of Sequence Activities': 'sc-oos',
  'View > Table Font and Row': 'table-font', 'View > Activity Network': 'network',
  'View > Arrange Children': 'arrange', 'View > Align Children': 'align', 'View > Chart Box Template': 'box-template',
  'View > Hint Help': 'hints',
  'View > Zoom > Zoom In': 'zoom-in', 'View > Zoom > Zoom Out': 'zoom-out', 'View > Zoom > Zoom To Best Fit': 'zoom-fit',
  'View > Expand All': 'expand', 'View > Collapse All': 'collapse', 'View > Collapse To': 'collapse-to',
  'View > Reset All Toolbars': 'reset-toolbars', 'View > Lock All Toolbars': 'lock-toolbars',
  'Project > Activities': 'activities', 'Project > Additional Activities View': 'activities2',
  'Project > Resource Assignments': 'assignments', 'Project > WBS': 'wbs',
  'Project > Assign Baselines': 'baseline-assign', 'Project > Maintain Baselines': 'baselines',
  'Project > Expenses': 'expenses', 'Project > WPs & &Docs': 'refdocs',
  'Project > Thresholds': 'thresholds', 'Project > Issues': 'issues',
  'Project > Risks': 'risks', 'Project > Set Default Project': 'default-project',
  'Enterprise > Projects': 'projects', 'Enterprise > Enterprise Project Structure': 'eps',
  'Enterprise > Tracking': 'tracking', 'Enterprise > Project Portfolios': 'portfolios',
  'Enterprise > Resources': 'resources', 'Enterprise > Roles': 'roles', 'Enterprise > OBS': 'obs',
  'Enterprise > Resource Codes': 'code-resource', 'Enterprise > Project Codes': 'code-project',
  'Enterprise > Activity Codes': 'code-activity', 'Enterprise > Role Codes': 'code-role',
  'Enterprise > Assignment Codes': 'code-assign', 'Enterprise > User Defined Fields': 'udf',
  'Enterprise > Stored Images': 'stored-image', 'Enterprise > Calendars': 'calendar',
  'Enterprise > Resource Shifts': 'shifts', 'Enterprise > Activity Step Templates': 'step-templates',
  'Enterprise > Cost Accounts': 'cost-accounts', 'Enterprise > Funding Sources': 'funding',
  'Enterprise > Resource Curves': 'curves', 'Enterprise > External Applications': 'ext-apps',
  'Tools > Schedule ': 'schedule', 'Tools > Check Schedule Report': 'sc-settings',
  'Tools > Level Resources': 'level', 'Tools > Apply Actuals': 'apply-actuals',
  'Tools > Update Progress': 'update-progress', 'Tools > Recalculate Assignment Costs': 'recalc-costs',
  'Tools > Summarize > Open Projects': 'summarize', 'Tools > Summarize > All Projects': 'summarize',
  'Tools > Store Period Performance': 'period-closeout', 'Tools > Disable Auto-Reorganization': 'reorganize',
  'Tools > Global Change': 'global-change', 'Tools > Monitor Thresholds': 'monitor',
  'Tools > Issue Navigator': 'issue-nav', 'Tools > Visualizer': 'sched-compare',
  'Tools > Reports > Reports': 'reports', 'Tools > Reports > Report Groups': 'report-groups',
  'Tools > Reports > Batch Reports': 'report-batch', 'Tools > Report Wizard': 'report-wizard',
  'Tools > Project Checker': 'checker', 'Tools > Publish > Project Web Site': 'web-site',
  'Tools > Publish > Activity Layouts': 'pub-activity', 'Tools > Publish > Tracking Layouts': 'pub-tracking',
  'Tools > Top Down Estimation': 'top-down', 'Tools > Schedule Comparison': 'sched-compare',
  'Admin > Admin Preferences': 'admin-prefs', 'Admin > Admin Categories': 'admin-categories',
  'Admin > Currencies': 'currency', 'Admin > Financial Period Calendars': 'fin-periods',
  'Help > Local Help': 'help', 'Help > Online Help': 'help-online', 'Help > What\'s New': 'whats-new'
};

function resolveMenuIcon(path) {
  const pathStr = path.join(' > ');
  if (NO_ICONS.has(pathStr)) return null;
  if (pathStr.startsWith('View > Toolbars > ')) return null;
  return ITEM_ICONS[pathStr] || null;
}

function CONTEXT_ROWS() {
  const rows = [];
  if (!existsSync(join(DIR, 'p6-menubar-live.md'))) return rows;
  for (const line of readFileSync(join(DIR, 'p6-menubar-live.md'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\| ([AWPRNX]) \| (.+?) \| (yes|grey) \| (.*?) \|$/);
    if (m) rows.push({ ctx: m[1], path: m[2].trim(), en: m[3] === 'yes', ck: m[4].trim() === 'on' ? true : m[4].trim() === 'off' ? false : null });
  }
  return rows;
}
const CTX = CONTEXT_ROWS();

function treeItem(t, menu, parentPath = []) {
  const cap0 = t.caption.trim();
  let cap = cap0;
  if (t.dialog && !/\.\.\.$/.test(cap)) cap += '...';
  const leaf = cap.replace(/\.\.\.$/, '');
  const hit = CTX.filter(r => r.path.split(' > ').pop().replace(/\.\.\.$/, '') === leaf);
  const letters = 'AWPRNX'.split('').map(L => hit.some(r => r.ctx === L && r.en) ? L : '-').join('');
  const ck = hit.find(r => r.ck != null) ? hit.find(r => r.ck != null).ck : null;
  const currentPath = [...parentPath, cap0];
  const kids = (t.children || []).map(c => treeItem(c, menu, currentPath));
  let g = ownGap(menu, t.path.slice(1).join(' > ')) || ownGap(menu, t.caption.trim()) || ownGap(menu, leaf) || ROLL(kids);
  const gap = g ? { s: g.s, n: g.n } : null;
  const dl = (t.id && DLG['id|' + t.id]) || DLG['cap|' + leaf] || DLG['cap|' + cap0] || null;
  const icon = resolveMenuIcon([menu, ...currentPath]);
  return { cap, sc: t.shortcut || '', sep: !!t.separator_before, sub: !!(t.children && t.children.length), id: t.id || null, en: letters || '------', ck, opens: '', kids, gap, dlg: dl ? dl.t : null, conf: dl ? dl.c : null, icon, action: null, tree: true };
}
const ownGap = (menu, cap) => { const r = GAP[menu + '|' + cap]; return r ? { s: r.status, n: r.note } : null; };

function mergeKids(liveKids, treeKids, menu, parentGap, parentPath) {
  if (!liveKids) return [];
  return liveKids.map((k, i) => {
    let t = TREE[k.id];
    if (!t && treeKids && liveKids.length === treeKids.length) t = treeKids[i];
    return node(k, t, menu, parentGap, parentPath);
  });
}

function node(k, t, menu, parentGap, parentPath = []) {
  const cap0 = k.path[k.path.length - 1].trim();
  let cap = (t && t.caption.trim()) || (ALIAS[menu] && ALIAS[menu][cap0]) || cap0;
  if (menu === 'Project' && /^WPs/.test(cap)) cap = 'Reference Documents';
  const aliased = ALIAS[menu] && ALIAS[menu][cap0];
  const dialog = aliased ? /\.\.\.$/.test(aliased) || !!(t && t.dialog) : t ? !!t.dialog : /^Tfrm|^Tdlg|^TFrm|^#32770|^TSchedule|^TdxBarCustomization/.test(k.opens || '');
  if (dialog && !/\.\.\.$/.test(cap) && !/^(Visualizer|Schedule Comparison|About Primavera P6 Professional)$/.test(cap)) cap += '...';
  const hasKids = k.submenu || live.some(x => x.path.length > k.path.length && k.path.every((p, j) => x.path[j] === p));
  const currentPath = k.path;
  let kids = hasKids ? mergeKids(live.filter(x => x.path.length === k.path.length + 1 && k.path.every((p, j) => x.path[j] === p)), t && t.children, menu, null, currentPath) : [];
  if (!kids.length && k.submenu && t && t.children && t.children.length) kids = t.children.map(c => treeItem(c, menu, currentPath));
  if (!kids.length && /^Recent Projects/.test(cap0)) kids = CTX.filter(c => /^File > Recent Projects > /.test(c.path)).map(c => ({ cap: c.path.split(' > ').pop(), sc: '', sep: false, sub: false, id: null, en: 'AWPRN-', ck: null, opens: '', kids: [], gap: null, icon: null, action: null, recent: true })).filter((v, i, a) => a.findIndex(x => x.cap === v.cap) === i);

  const own = (r) => (r ? { s: r.status, n: r.note } : null);
  let g = null;
  if (t) g = own(GAP[menu + '|' + t.path.slice(1).join(' > ')]) || own(GAP[menu + '|' + t.caption.trim()]);
  g = g || own(GAP[menu + '|' + cap]) || own(GAP[menu + '|' + cap.replace(/\.\.\.$/, '')]) || own(GAP[menu + '|' + cap0]) || own(GAP[menu + '|' + cap0.replace(/\.\.\.$/, '')]);
  if (!g && GAP_ALIAS[menu] && GAP_ALIAS[menu][cap0]) g = { s: GAP_ALIAS[menu][cap0][0], n: GAP_ALIAS[menu][cap0][1] };
  if (!g && GAPS_BY_MENU[menu]) {
    const rows = GAPS_BY_MENU[menu];
    const pref = rows.find(r => lower(r.cap).startsWith(lower(cap0) + ' (')) || rows.find(r => lower(r.cap.split(' > ').pop()).startsWith(lower(cap0) + ' (')) || rows.find(r => lower(r.cap.split(' > ').pop()) === lower(cap0));
    if (pref) g = { s: pref.status, n: pref.note };
    else if (hasKids) {
      const parentRow = rows.find(r => lower(r.cap.split(' > ')[0]) === lower(cap.replace(/\.\.\.$/, '')) && r.cap.includes(' > '));
      const family = parentRow ? rows.filter(r => lower(r.cap.split(' > ')[0]) === lower(parentRow.cap.split(' > ')[0])) : [];
      if (family.length && family.length === kids.length) kids.forEach((kid, i) => { if (!kid.gap) kid.gap = { s: family[i].status, n: family[i].note }; });
    }
  }
  g = g || ROLL(kids);
  if (!g && parentGap && !kids.length) g = { s: parentGap.s, n: parentGap.n };
  const gap = g ? { s: g.s, n: g.n } : null;
  if (gap && !gap.roll) kids.forEach(kid => { if (!kid.gap && !kid.recent) kid.gap = { s: gap.s, n: gap.n, same: true }; });
  const dl = (k.id && DLG['id|' + k.id]) || DLG['cap|' + cap0] || DLG['cap|' + cap] || DLG['cap|' + cap.replace(/\.\.\.$/, '')] || (t && DLG['cap|' + t.caption.trim()]) || null;

  const icon = resolveMenuIcon(k.path);
  return { cap, sc: k.shortcut || '', sep: !!k.sep_before, sub: !!k.submenu, id: k.id || (t && t.id) || null, en: k.enabled_in || '', ck: k.checked_A, opens: k.opens || '', kids, gap, dlg: dl ? dl.t : null, conf: dl ? dl.c : null, icon, action: null };
}

// Build the 8 menus
const MENUS = tree.menus.filter(m => ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'Admin', 'Help'].includes(m.caption))
  .map(m => {
    const rows = live.filter(x => x.path.length === 2 && x.path[0] === m.caption);
    const items = rows.map(k => node(k, TREE[k.id] || null, m.caption, null));
    return { name: m.caption, accel: m.accel, items };
  });

if (MENUS.length !== 8) throw new Error('menus: ' + MENUS.length);
const count = (n) => 1 + (n.kids || []).reduce((s, k) => s + count(k), 0);
const total = MENUS.reduce((s, m) => s + m.items.reduce((x, i) => x + count(i), 0), 0);
const flat = []; const fl = (n) => { flat.push(n); (n.kids || []).forEach(fl); }; MENUS.forEach(m => m.items.forEach(fl));
const tally = { yes: 0, partly: 0, no: 0, none: 0 };
flat.forEach(n => { const g = n.gap ? n.gap.s : 'none'; tally[g] = (tally[g] || 0) + 1; });

const CONTEXT = CTX;
const CLASH = [];
for (const line of gapMd.split(/\r?\n/)) {
  const m = line.match(/^\| (Ctrl\+[A-Za-z0-9+]+|F\d+|Shift\+F\d+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/);
  if (m) CLASH.push({ key: m[1].trim(), item: m[2].trim(), solv: m[3].trim(), where: m[4].trim() });
}

// Pure function for context enablement
const ENABLED_FN = `
export function enabledIn(row, letter) {
  if (!row || !row.en || !letter) return false;
  const idx = 'AWPRNX'.indexOf(letter);
  if (idx < 0) return false;
  return row.en[idx] === letter;
}
`;

const outDir = join(appDir, 'src', 'workspace', 'p6mode');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
const targetFile = join(outDir, 'menu.js');

writeFileSync(targetFile,
  '// Generated by scripts/gen-p6menu.mjs from the P6 25.12 crawl (menu-live.json, menu-tree.json) and solvarium-gap.md. Do not edit by hand.\n'
  + 'export const TOTALS = ' + JSON.stringify({ rows: live.length, ...tally }) + ';\n'
  + 'export const MENUS = ' + JSON.stringify(MENUS) + ';\n'
  + 'export const CONTEXT = ' + JSON.stringify(CONTEXT) + ';\n'
  + 'export const CLASH = ' + JSON.stringify(CLASH) + ';\n'
  + ENABLED_FN);

console.log('Generated ' + targetFile + ' (' + live.length + ' live rows, ' + total + ' total)');
