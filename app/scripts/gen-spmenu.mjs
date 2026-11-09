// Generator for app/src/workspace/spidermode/menu.js (Spider Mode, PRD SM-002, decision S4).
//
// Two inputs, one output shape:
//  - evidence: the REA pass of 2026-11-07 in AIRL_SPMENU_DIR (menu-live.json, Desktop + Demo runs). It lives outside the repo
//    (E:\dev\Spider Project\docs\spider-menubar on the owner's machine). When the folder is reachable this script reads it and
//    refuses to write when the rows do not have the shape below, so a different export never yields a half-right menu.
//  - repo seed (below): only what the repo already states about Spider's bars: the 17-window fact and the window names
//    (PRD facts 1-2), the 11 Activity Gantt menus Solvarium already draws (logic/menuBar.js GROUP_IDS, board SP-04-02), the
//    middle-menu names (PRD fact 2), the two stable command ids (PRD fact 6) and help-audit items (docs/parity/spider-help).
//    No caption, order or command id is invented: an item the evidence will add is simply not in the seed yet.
//
// Run from app/: node scripts/gen-spmenu.mjs          (writes menu.js)
//                node scripts/gen-spmenu.mjs --check  (exit 1 when menu.js is not what this script writes)
// Client data policy: the generator reads the Desktop and Demo runs only (rows whose run is 'desktop' or 'demo'); client project B rows are refused.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(appDir, 'src/workspace/spidermode/menu.js');
const DIR = process.env.AIRL_SPMENU_DIR || 'E:\\dev\\Spider Project\\docs\\spider-menubar';

// ---------- repo seed ----------
// The common menus are the menu bar groups of logic/menuBar.js (Spider's Activity Gantt menus); each window swaps its middle menu in
// the Gantt slot (PRD fact 2). The Main window has no middle menu.
const COMMON = ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help'];
const withMiddle = (mid) => (mid ? COMMON.map(id => (id === 'gantt' ? mid : id)) : COMMON.filter(id => id !== 'gantt'));
// [id, Spider caption (PRD fact 1), middle menu, Demo only (fact 1 / S8), feature window that shows it]
const WINDOWS = [
  ['main', 'Main window', null, false, null],
  ['gantt-act', 'Activity Gantt', 'gantt', false, null],
  ['gantt-res', 'Resource Gantt', 'gantt', false, null],
  ['gantt-mat', 'Material Gantt', 'gantt', false, null],
  ['wbs', 'WBS chart', 'diagram', false, 'F55'],
  ['obs', 'OBS chart', 'diagram', false, 'F55'],
  ['network', 'Activity network', 'diagram', false, 'F55'],
  ['timeloc', 'Time-Location chart', 'diagram', false, 'F72'],
  ['model2d', '2D Modeling', 'diagram', false, 'F49'],
  ['dashboard', 'Dashboard', 'dashboard', false, null],
  ['table', 'Table', 'table', false, 'F09'],
  ['perfinput', 'Performance input', 'perfinput', false, 'F34'],
  ['document', 'Document', 'document', false, 'F67'],
  ['projects-gantt', 'Projects Gantt', 'portfolio', true, 'F75'],
  ['pbs', 'PBS chart', 'diagram', true, 'F55'],
];
// Middle menus (PRD fact 2 names). Items: [key, caption, act or null, help-audit topic, only on these windows]. act null = greyed
// "Not in Solvarium yet" (S5); { do: 'win' } = open the window's own feature (its settings live there).
const MIDDLE = {
  diagram: ['Diagram', [
    ['print', 'Print preview', { do: 'cmd', id: 'print-preview' }, 74],
    ['settings', 'Settings', { do: 'win' }, 74],
    ['template', 'Template', null, 74],
    ['highlight', 'Highlight', null, 82, ['network']],
    ['unhighlight', 'Cancel highlight', null, 82, ['network']],
    ['res-only', 'Only activities that use resources', null, 82, ['network']],
  ]],
  table: ['Table', [
    ['open', 'Table', { do: 'win' }, 106],
    ['stc', 'Load layout from file (.stc)', null, 106],
    ['folder', 'Show file in the folder', null, 106],
  ]],
  dashboard: ['Dashboard', [
    ['open', 'Dashboard', { do: 'tab', tab: 'dash' }, 89],
  ]],
  perfinput: ['Performance input', [
    ['open', 'Performance input table', { do: 'win' }, 388],
    ['settings', 'Table settings', null, 390],
  ]],
  portfolio: ['Portfolio', [
    ['open', 'Projects Gantt', { do: 'win' }, 0],
  ]],
  document: ['Document', [
    ['open', 'Distribute and consolidate', { do: 'win' }, 399],
    ['transfer', 'Transfer data', null, 399],
  ]],
};
// Stable Spider command ids the PRD names (fact 6). The rest arrive with the evidence.
const CIDS = { save: 4022, 'layout-save-file': 4272 };

function fromSeed() {
  const windows = WINDOWS.map(([id, cap, middle, demoOnly, feature]) => ({ id, cap, middle, demoOnly, feature, menus: withMiddle(middle) }));
  const middle = Object.fromEntries(Object.entries(MIDDLE).map(([id, [cap, items]]) => [id, {
    cap, items: items.map(([key, c, act, help, wins]) => ({ key, cap: c, act, help, ...(wins ? { wins } : {}) })),
  }]));
  return { source: 'repo-seed', expectedWindows: 17, windows, middle, cids: CIDS };
}

// ---------- evidence ----------
// Expected menu-live.json rows: { run: 'desktop' | 'demo', window: '<caption>', path: ['Menu', 'Item', ...], sep_before, shortcut, cmd }.
function fromEvidence(dir) {
  const rows = JSON.parse(readFileSync(join(dir, 'menu-live.json'), 'utf8'));
  const want = ['run', 'window', 'path'];
  const bad = Array.isArray(rows) ? rows.find(r => !r || want.some(k => !(k in r)) || !Array.isArray(r.path)) : 'not an array';
  if (bad) {
    console.error('gen-spmenu: menu-live.json has another shape (first odd row keys: ' + JSON.stringify(bad && typeof bad === 'object' ? Object.keys(bad) : bad) + '). Adapt fromEvidence() to it; menu.js left as it is.');
    process.exit(1);
  }
  const kept = rows.filter(r => r.run === 'desktop' || r.run === 'demo');
  if (kept.length !== rows.length) console.log('gen-spmenu: ' + (rows.length - kept.length) + ' rows of other runs refused (client data policy)');
  const seed = fromSeed(), byCap = new Map(seed.windows.map(w => [w.cap.toLowerCase(), w]));
  const windows = [...new Set(kept.map(r => r.window))].map(cap => {
    const w = byCap.get(String(cap).toLowerCase()) || { id: String(cap).toLowerCase().replace(/[^a-z0-9]+/g, '-'), cap, middle: null, feature: null };
    const own = kept.filter(r => r.window === cap);
    return { ...w, demoOnly: own.every(r => r.run === 'demo'), menus: [...new Set(own.map(r => r.path[0]))], rows: own.map(r => ({ path: r.path, sep: !!r.sep_before, sc: r.shortcut || '', cmd: r.cmd ?? null })) };
  });
  return { ...seed, source: 'evidence', windows };
}

export function build() {
  const data = existsSync(join(DIR, 'menu-live.json')) ? fromEvidence(DIR) : fromSeed();
  const items = Object.values(data.middle).reduce((n, m) => n + m.items.length, 0);
  const totals = { windows: data.windows.length, expectedWindows: data.expectedWindows, middleMenus: Object.keys(data.middle).length, middleItems: items, greyed: Object.values(data.middle).reduce((n, m) => n + m.items.filter(i => !i.act).length, 0) };
  return '// Generated by scripts/gen-spmenu.mjs (' + data.source + '). Do not edit by hand: change the seed or the evidence and run the script.\n'
    + 'export const SOURCE = ' + JSON.stringify(data.source) + ';\n'
    + 'export const TOTALS = ' + JSON.stringify(totals) + ';\n'
    + 'export const WINDOWS = ' + JSON.stringify(data.windows) + ';\n'
    + 'export const MIDDLE = ' + JSON.stringify(data.middle) + ';\n'
    + 'export const CIDS = ' + JSON.stringify(data.cids) + ';\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = build();
  if (process.argv.includes('--check')) {
    const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (cur.includes('(evidence)') && !text.includes('(evidence)')) { console.log('gen-spmenu --check: SKIP, menu.js comes from the evidence and AIRL_SPMENU_DIR is not reachable here'); process.exit(0); }
    if (cur !== text) { console.error('gen-spmenu --check: menu.js is out of date; run node scripts/gen-spmenu.mjs'); process.exit(1); }
    console.log('gen-spmenu --check: menu.js is up to date');
  } else {
    writeFileSync(OUT, text);
    console.log('gen-spmenu: wrote ' + OUT);
  }
}
