// Writes the P6 Mode design canvas into project/: one board per item of the M0 list in docs/roadmap/p6-mode.md
// (PRD docs/requirements/p6-mode.prd.md, decisions M1-M10): the Mode tab, the P6 bar over the real app, the eight
// P6 menus, the menu mechanics, the shortcuts and the prompts. Board standard: canvas-to-app board-anatomy.md.
// Before = real captures from the app on :33103 (capture.mjs, 2026-11-07); After = drawn with the app's own tokens
// (styles.css :root) between real chrome slices (crops.py). Menu rows come from project/menu.js (gen-menu.mjs:
// 213 live P6 25.12 rows + 13 shipped-only children, each with its Solvarium gap verdict).
// Run: node build.mjs && node render.mjs && node build.mjs
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { MENUS, TOTALS, CLASH, CONTEXT } from './project/menu.js';
import { P6_ICONS } from '../../../app/src/workspace/logic/p6Icons.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const R = HERE + 'project';
const APP = HERE + '../../../app/src/';
const SIZES = existsSync(HERE + 'renders/sizes.json') ? JSON.parse(readFileSync(HERE + 'renders/sizes.json', 'utf8')) : {};

// ---------------------------------------------------------------- PRD rows: id, priority, requirement, status, acceptance
const PRD = readFileSync(HERE + '../../requirements/p6-mode.prd.md', 'utf8');
const ROWS = {};
for (const m of PRD.matchAll(/^\| (PM-\d{3}) \| (P\d) \| ([^|]*) \| ([^|]*) \| ([^|]*) \|$/gm)) ROWS[m[1]] = { id: m[1], p: m[2], req: m[3].trim(), st: m[4].trim(), acc: m[5].trim() };
const ST = { missing: 'new', partial: 'partial', done: 'built', 'blocked (input)': 'new' };
const short = (s, n = 150) => { const t = String(s).replace(/`/g, ''); return t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + ' …' : t; };
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const OUT = ['PM-030']; // blocked: menu-dialogs.md; dialog parity is M6 and has no board
if (Object.keys(ROWS).length !== 21) throw new Error('PRD parse: ' + Object.keys(ROWS).length + ' rows, expected 21');

// ---------------------------------------------------------------- CSS: board frame + app tokens (styles.css :root) + the canvas rules
const styles = readFileSync(APP + 'styles.css', 'utf8');
const rootTokens = styles.slice(styles.indexOf(':root {'), styles.indexOf('}', styles.indexOf(':root {')) + 1);
const CSS = String.raw`
:root{--font:var(--font-sans)}
.board{height:auto !important;min-height:1500px}
.win{width:1015px;height:auto;flex:none;overflow:hidden}
.v{height:auto;display:flex;flex-direction:column}
.v>img{display:block;width:1015px}
.bef img{width:1015px;height:auto}
.cap{padding:8px 12px;font-size:12px;line-height:17px;color:var(--muted);background:var(--panel);border-top:1px solid var(--line)}
.nflow{display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--panel);border-top:1px solid var(--line-2)}
.nflow .note{position:static;max-width:none}
/* ---- the app header: real title row and ribbon, the Mode tab row, then either the tab row, the Mode body or the P6 bar */
.p6w{position:relative}
.hrow img,.rbimg img{display:block;width:1015px}
.barwrap{display:flex;align-items:stretch;height:30px;position:relative;z-index:9;background:var(--panel);border-bottom:1px solid var(--line-2)}
.barwrap.isnew>.newtag{left:146px}
.tabsimg{display:block;height:32px}
.barwrap.tabrow{height:32px;background:var(--surface)}
.barwrap.tabrow img{height:32px;flex:none}
.mtab{display:inline-flex;align-items:center;gap:5px;padding:0 11px;height:32px;box-sizing:border-box;flex:none;font:500 11.5px var(--font-sans);color:var(--text-2);border-bottom:2px solid transparent;border-right:1px solid var(--line);background:var(--surface);white-space:nowrap;position:relative}
.mtab.on{font-weight:600;color:var(--text);border-bottom-color:var(--accent);background:var(--surface)}
.mtab .mg{width:12px;height:12px;border-radius:50%;border:2px solid var(--accent);display:inline-block;position:relative}
.mtab .mg::after{content:"";position:absolute;left:2px;top:2px;width:4px;height:4px;border-radius:50%;background:var(--accent)}
.modepanel{display:flex;gap:12px;align-items:stretch;background:var(--panel);border-bottom:1px solid var(--line-2);padding:10px 14px;height:150px;box-sizing:border-box}
.mpanel-l{width:116px;flex:none;display:flex;flex-direction:column;gap:4px;justify-content:center}
.mpanel-l b{font:600 10px var(--font-sans);letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.mpanel-l span{font-size:10.5px;line-height:14px;color:var(--dim)}
.mcards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;flex:1}
.mcard{border:1px solid var(--line-2);border-radius:8px;background:var(--surface);padding:8px 10px;display:flex;gap:8px;align-items:flex-start;position:relative}
.mcard.on{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.mcard .rd{width:14px;height:14px;border-radius:50%;border:1.5px solid var(--line-2);flex:none;margin-top:1px}
.mcard.on .rd{border:4px solid var(--accent)}
.mcard b{display:block;font:600 12px var(--font-sans);margin-bottom:3px}
.mcard span{font-size:10.5px;line-height:14px;color:var(--muted)}
.mcard .later{position:absolute;right:6px;top:6px;font:600 8px var(--font-sans);padding:2px 4px;border-radius:99px;background:var(--card-2);color:var(--muted)}
.mn.right{left:auto;right:-1px}
.p6bar{display:flex;align-items:stretch;flex:1;min-width:0;height:30px;background:var(--panel);font:12px/1 var(--font-sans);color:var(--text);position:relative;z-index:9}
.p6bar .sp{flex:1}
.p6bar .mi{display:flex;align-items:center;padding:0 7px;position:relative;white-space:nowrap;cursor:default}
.p6bar .mi>u{text-decoration:underline;text-underline-offset:2px;text-decoration-color:var(--dim)}
.p6bar .mi.open{background:var(--card-2);box-shadow:inset 0 -2px 0 var(--accent)}
.p6bar .mi.solv{gap:5px;color:var(--accent-ink);font-weight:600;margin-right:2px}
.p6bar .mi.solv .dot{width:7px;height:7px;border-radius:50%;background:var(--accent);display:inline-block}
/* ---- a P6 menu and its flyouts */
.mn{position:absolute;top:100%;left:-1px;z-index:30;min-width:214px;background:var(--panel);border:1px solid var(--line-2);border-radius:6px;box-shadow:var(--shadow-pop);padding:4px 0;font:12px/1 var(--font-sans);color:var(--text)}
.mn .rw{position:relative}
.mn .r{display:flex;align-items:center;height:20px;padding:0 20px 0 4px;white-space:nowrap;gap:4px}
.mn .r .ck{width:14px;flex:none;color:var(--accent-ink);font-size:11px;text-align:center}
.mn .r .ico{width:16px;height:16px;flex:none;display:inline-flex;align-items:center;justify-content:center}
.mn .r.dis .ico{opacity:.5}
.mn .r .lb{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.mn .r .k{margin-left:20px;color:var(--muted);font-size:10.5px;white-space:nowrap}
.mn .r .ar{position:absolute;right:5px;color:var(--muted);font-size:9px}
.mn .r.dis .lb,.mn .r.dis .k{color:var(--dim);opacity:.5}
.mn .r.sel{background:var(--card-2)}
.mn .sep{height:1px;background:var(--line-2);margin:4px 6px}
.mn .fly{left:100%;top:-4px;margin-left:1px}
.mn .gd{width:5px;height:5px;border-radius:50%;flex:none}
.mn .gd.p{background:#D97706}
.mn .gd.n{background:transparent;border:1.5px solid #B45309}
.mn.hover .r.hv{background:var(--card-2)}
/* ---- the app body behind the menus */
.appbody{position:relative;background:var(--surface);overflow:hidden}
.appbody>img.bg{display:block;width:1015px;height:auto}
.ovl-capture{position:absolute;left:0;top:0;z-index:12;box-shadow:0 18px 50px -18px rgba(23,27,38,.55);border:1px solid var(--line-2);border-radius:6px}
/* ---- the prompt dialog: the app's own shared Confirm (P6BP-200) over the window */
.p6w .p6bp-layer{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center}
.p6w .p6bp-back{position:absolute;inset:0;background:var(--ink);opacity:.35}
.p6w .p6bp-dlg{width:600px;max-width:none;max-height:none;background:var(--panel);color:var(--text);border:1px solid var(--line-2);border-radius:10px;box-shadow:var(--shadow-win-focus);padding:12px 14px;font:12px/1.4 var(--font-sans)}
.p6w .p6bp-dlg h2{margin:0 0 8px;font:600 14px/1.3 var(--font-sans)}
.p6w .p6bp-dlg p{margin:0 0 4px}
.p6w .p6bp-actions{display:flex;gap:6px;margin-top:12px;justify-content:flex-end}
.p6w .p6bp-actions button{background:var(--card);color:var(--text);border:1px solid var(--line-2);border-radius:6px;padding:4px 14px;font:inherit}
.p6w .p6bp-actions button[data-default=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft);font-weight:600}
.refs{flex:none;background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:14px 18px;display:flex;flex-direction:column;gap:10px}
.refs h3{margin:0;font:600 12px var(--font-sans);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.refs h3 span{text-transform:none;letter-spacing:0;font-weight:400;margin-left:8px;color:var(--dim)}
.refg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.refg figure{margin:0;display:flex;flex-direction:column;gap:6px}
.refg img{width:100%;height:270px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px}
.refg figcaption{font-size:12px;line-height:16px;color:#525252}
.wst.out{background:#E5E5E5;color:#404040}
/* ---- the full-width sheets under the window */
.sheet{flex:none;background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:14px 18px;display:flex;flex-direction:column;gap:10px}
.sheet h3{margin:0;font:600 12px var(--font-sans);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.sheet h3 span{text-transform:none;letter-spacing:0;font-weight:400;margin-left:8px;color:var(--dim)}
.leg{display:flex;gap:16px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)}
.leg b{color:var(--text)}
.mt{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11.5px;line-height:16px}
.mt th{text-align:left;font:600 10px/1.2 var(--font-sans);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:6px 8px;border-bottom:1px solid var(--line-2);white-space:normal;vertical-align:bottom}
.mt td{padding:4px 8px;border-top:1px solid var(--line);vertical-align:top}
.mt tr.sep td{border-top:1px solid var(--line-2);padding:0;height:1px;background:var(--line-2)}
.mt .it{white-space:nowrap}
.mt .it .sub{color:var(--muted);margin-right:4px}
.mt .mono6{font-family:var(--font-code);font-size:11px;letter-spacing:.04em;white-space:nowrap}
.mt .note6{color:var(--text-2)}
.pill6{display:inline-block;font:600 9.5px/1 var(--font-sans);letter-spacing:.04em;padding:3px 6px;border-radius:99px;white-space:nowrap}
.pill6.yes{background:var(--ok-soft);color:var(--ok-ink);border:1px solid var(--ok-line)}
.pill6.partly{background:var(--warn-soft);color:var(--warn-ink);border:1px solid var(--warn-line)}
.pill6.no{background:var(--bad-soft);color:var(--bad-ink);border:1px solid var(--bad-line)}
.pill6.ck{background:var(--card);color:var(--text-2);border:1px solid var(--line-2)}
.atlas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.acard{border:1px solid var(--line-2);border-radius:8px;padding:8px 10px;background:var(--surface);display:flex;flex-direction:column;gap:1px}
.acard h4{margin:0 0 5px;font:600 12px var(--font-sans);display:flex;gap:6px;align-items:center}
.acard h4 .pill6{margin-left:auto}
.arow{display:flex;align-items:center;gap:5px;height:18px;font-size:11.5px;white-space:nowrap}
.arow .ck{width:12px;flex:none;color:var(--accent-ink);font-size:10px}
.arow .k{margin-left:auto;color:var(--muted);font:10px var(--font-code)}
.arow.wrap{white-space:normal;height:auto;align-items:flex-start;padding:1px 0;line-height:15px}
.arow.wrap .cl{font-size:10.5px;color:var(--text-2)}
.arow.dis{color:var(--dim)}
.arow .dot{width:4px;height:4px;border-radius:50%;flex:none}
.arow .dot.p{background:#D97706}.arow .dot.n{border:1.5px solid #B45309}
.pgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.pcard{border:1px solid var(--line-2);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;background:var(--surface)}
.pcard .pt{font:600 12.5px var(--font-sans);display:flex;gap:8px;align-items:center}
.pcard .pt .pill6{margin-left:auto}
.pcard .pq{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:8px 10px;font-size:12px;line-height:17px}
.pcard .pm{font-size:11.5px;color:var(--muted);line-height:16px}
.kb6{display:inline-block;min-width:16px;text-align:center;font:600 10px/1 var(--font-code);padding:3px 5px;border:1px solid var(--line-2);border-radius:4px;background:var(--surface);color:var(--text-2);white-space:nowrap}
.kb6.hot{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-ink)}
.sheet .split2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.mini7{border:1px solid var(--line-2);border-radius:8px;background:var(--surface);padding:8px;display:flex;flex-direction:column;gap:4px;font-size:11.5px}
.mini7 .t{font:600 11px var(--font-sans);color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.roid{display:flex;gap:6px;align-items:center;font-size:12px}
.roid .n{font:600 11px var(--font-code);color:var(--accent-ink)}
`;
writeFileSync(R + '/p6mode.css', readFileSync(HERE + 'base.css', 'utf8').trimEnd() + '\n/* app tokens: app/src/styles.css :root, read by build.mjs */\n' + rootTokens + '\n' + CSS);

// ---------------------------------------------------------------- page shell and board writer (format: p6bp-canvas/build.mjs)
const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="p6mode.css">
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;display=swap" rel="stylesheet">
<style>
body{margin:0}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
${logic}
}
</script>
</body>
</html>
`;
const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
const VERD = { yes: 'Yes', partly: 'Partly', no: 'No' };
const SRC = 'PM';
const REF_NOTE = 'P6 Professional 25.12, Oracle sample project, cropped frames, for parity only (not a skin to copy)';

// ---------------------------------------------------------------- menu row rendering
const LETTERS = { A: 'Activities', P: 'Projects', N: 'No project', W: 'WBS', R: 'Resources', X: 'Activity Network on top' };
const enabledIn = (n, L) => !!L && n.en.indexOf(L) >= 0 && n.en[n.en.indexOf(L)] !== '-';
const isNo = (n) => !!(n.gap && n.gap.s === 'no');
const disIn = (n, L) => !enabledIn(n, L) || isNo(n);
const accel = (name, a) => {
  if (!a) return name;
  const i = name.toLowerCase().indexOf(a.toLowerCase());
  return i < 0 ? `<u>${a}</u>${name}` : name.slice(0, i) + `<u>${name[i]}</u>` + name.slice(i + 1);
};
const cleanOpens = (s) => String(s || '').replace(/\s*\([^)]*\.png\)/g, '').replace(/; SysShadow "".*/g, '').replace(/^no P6 dialog.*$/i, 'no new window').replace(/"/g, '') || '—';
function rowHtml(n, L, o = {}) {
  if (n.sep) return `<div class="sep"></div>` + rowHtml({ ...n, sep: false }, L, o);
  const dis = disIn(n, L);
  const reason = isNo(n) ? 'Not in Solvarium yet · Belum ada di Solvarium' : dis ? 'Not available in this view (P6)' : '';
  const dot = n.gap && n.gap.s === 'partly' ? '<i class="gd p" title="Partly in Solvarium"></i>' : isNo(n) ? '<i class="gd n" title="Not in Solvarium yet"></i>' : '';
  const fly = o.fly && n.kids && n.kids.length && n.cap.replace(/\.\.\.$/, '') === o.fly
    ? `<div class="mn fly" style="${o.flyW ? `min-width:${o.flyW}px` : ''}">${n.kids.map(k => rowHtml(k, L)).join('')}</div>` : '';
  return `<div class="rw"><div class="r${dis ? ' dis' : ''}${o.hv === n.cap ? ' hv' : ''}${o.sel === n.cap ? ' sel' : ''}"${reason ? ` title="${esc(reason)}"` : ''}>`
    + `<span class="ck">${n.ck === true ? '✓' : ''}</span>${n.icon && P6_ICONS[n.icon] ? `<span class="ico"><svg viewBox="0 0 16 16" width="16" height="16">${P6_ICONS[n.icon]}</svg></span>` : '<span class="ico"></span>'}<span class="lb">${esc(n.cap)}</span>${n.sc ? `<span class="k">${esc(n.sc)}</span>` : ''}${n.sub || (n.kids && n.kids.length) ? '<span class="ar">▸</span>' : ''}${dot}</div>${fly}</div>`;
}
const menuPanel = (menu, L, o = {}) => `<div class="mn${o.hover ? ' hover' : ''}"${o.w ? ` style="min-width:${o.w}px"` : ''} role="menu" aria-label="${menu.name}">${menu.items.map(n => rowHtml(n, L, o)).join('')}</div>`;
const menuByName = (name) => MENUS.find(m => m.name === name);
const menuRowsH = (menu) => menu.items.reduce((h, n) => h + (n.sep ? 5 : 0) + 20, 0) + 10;
const flyH = (menu, fly) => { const n = menu.items.find(x => x.cap.replace(/\.\.\.$/, '') === fly); return n && n.kids ? (n.kids.length + 1) * 20 + 14 : 0; };

const SOLV_ITEMS = [
  { cap: 'Mode…', note: 'back to the Mode tab', icon: 'checker' }, { sep: true },
  { cap: 'Fill Down', sc: 'Ctrl+E', icon: 'fill-down' }, { cap: 'Replace', sc: 'Ctrl+R', icon: 'replace' }, { cap: 'Find', sc: 'F7', icon: 'find' },
  { cap: 'Local Help', sc: 'Ctrl+F1', icon: 'hints' }, { cap: 'Run favourite script', sc: 'F10', icon: 'commit' },
];
const solvMenu = () => `<div class="mn right" style="min-width:238px" role="menu" aria-label="Solvarium">${SOLV_ITEMS.map(it => it.sep ? '<div class="sep"></div>' : `<div class="r"><span class="ck"></span>${it.icon && P6_ICONS[it.icon] ? `<span class="ico"><svg viewBox="0 0 16 16" width="16" height="16">${P6_ICONS[it.icon]}</svg></span>` : '<span class="ico"></span>'}<span class="lb">${it.cap}</span>${it.sc ? `<span class="k">${it.sc}</span>` : ''}${it.note ? `<span class="k">${it.note}</span>` : ''}</div>`).join('')}</div>`;
function p6Bar(open, L, o = {}) {
  return `<div class="p6bar" role="menubar" aria-label="P6 menu bar">${MENUS.map(m => {
    const isOpen = open === m.name;
    return `<span class="mi${isOpen ? ' open' : ''}">${accel(m.name, m.accel)}${isOpen ? menuPanel(m, L, o) : ''}</span>`;
  }).join('')}<span class="sp"></span><span class="mi solv${o.solv ? ' open' : ''}"><i class="dot"></i>Solvarium ▾${o.solv ? solvMenu() : ''}</span></div>`;
}
// the tab row with the Mode tab right after Home: the real row either side of it (crops.py c-tab-left / c-tab-right)
const tabRow = (modeOn) => `<div class="barwrap tabrow"><img src="img/c-tab-left.png" width="117" height="32" alt="Views and File, Home"><span class="mtab${modeOn ? ' on' : ''}" role="tab" aria-selected="${modeOn}"><i class="mg"></i>Mode</span><img src="img/c-tab-right.png" width="846" height="32" alt="Assist, Plan, More, Menus, Layout, Today"></div>`;
const MODES = [
  ['Solvarium', 'The ribbon, panels and Gantt as they are today.', true, false],
  ['Primavera P6', 'P6\'s menu bar replaces the ribbon tab row; every P6 item, greyed where Solvarium has no equivalent.', false, false],
  ['Spider Project', 'Spider\'s menus: the bar of the active view (Spider Mode, SM-003); Open Layout and F19 shortcuts today.', false, false],
  ['PlanLab', 'Opens PlanLab parity and sets the PlanLab timeline style. The PlanLab tab leaves the header.', false, false],
];
const modePanel = () => `<div class="modepanel"><div class="mpanel-l"><b>Mode</b><span>One of four, remembered per user. The ribbon body below follows the choice.</span></div><div class="mcards">${MODES.map(([name, desc, on, later]) => `<div class="mcard${on ? ' on' : ''}" role="radio" aria-checked="${on}"><i class="rd"></i><div><b>${name}</b><span>${desc}</span></div>${later ? '<span class="later">later</span>' : ''}</div>`).join('')}</div></div>`;
// the After window: real title row, the Mode tab, the P6 bar or the ribbon body, the real app body behind a menu
function windowHtml(o) {
  const top = o.mode === 'mode' ? tabRow(true) + modePanel()
    : o.mode === 'solvarium' ? tabRow(false) + `<div class="rbimg"><img src="img/c-ribbon.png" width="1015" height="99" alt="Real ribbon body on Schedule (stays in Solvarium mode)"></div>`
      : `<div class="barwrap isnew"><span class="newtag">NEW</span>${p6Bar(o.open, o.letter, { fly: o.fly, flyW: o.flyW, hv: o.hv, sel: o.sel, solv: o.solv })}</div><div class="rbimg"><img src="img/c-ribbon.png" width="1015" height="99" alt="Real ribbon body on Schedule (stays in P6 Mode)"></div>`;
  const bodyH = o.bodyH || 520;
  return `<div class="v p6w${o.dark ? ' dark' : ''}"${o.dark ? ' style="filter:invert(1) hue-rotate(180deg);background:#fff"' : ''}>`
    + `<div class="hrow"><img src="img/c-top.png" width="1015" height="46" alt="Real title row: Solvarium, project switcher, search, Optimize, Share, Rules, user"></div>`
    + top
    + `<div class="appbody" style="height:${bodyH}px"><img class="bg" src="img/c-body.png" width="1015" height="2423" alt="Real app body: project bar, Gantt with the Riverside schedule">${o.over || ''}</div>`
    + (o.cap ? `<div class="cap">${o.cap}</div>` : '')
    + (o.notes && o.notes.length ? `<div class="nflow">${o.notes.map(nt => `<div class="note"><b>${nt[0]}</b> ${nt[1]}</div>`).join('')}</div>` : '')
    + `</div>`;
}
const before = (img, what) => `<div class="v bef"><img src="img/${img}.jpg" width="1015" height="634" alt="Before: ${what}"><div class="cap">Before: real capture of the running app (:33103, 2026-11-07). ${what}</div></div>`;
const nflow = (notes) => notes.map(nt => `<div class="note"><b>${nt[0]}</b> ${nt[1]}</div>`).join('');

// ---------------------------------------------------------------- aside, board, cover, index
const aside = (must, motion, ids, where) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${ids.map(id => { const r = ROWS[id]; if (!r) throw new Error('unknown PRD row ' + id); return `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">${SRC} ${r.p}</span><span class="stat ${ST[r.st]}">${STAT[ST[r.st]]}</span></div><span class="stt">${esc(short(r.req, 170))}</span></div>`; }).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const STORIES = [], BOARDS = [];
const motionStd = (extra = []) => [...extra, ['Menu open', 'drops at once under its title, 0 ms (P6); the short form swaps in place'], ['Reduce Motion', 'nothing animates on this board: menu panels do not slide or scale']];
function board({ code, slug, name, tier, ext, lives, views, must, motion, ids, where, refs = [], sheet = '' }) {
  const file = `${code}-${slug}.dc.html`, start = views[0].id;
  ids.forEach(id => { if (!ROWS[id]) throw new Error(code + ': unknown PRD row ' + id); STORIES.push({ id, code }); });
  const head = `<div class="hd"><div class="hdt"><div class="ey"><span class="tier">${tier.split(' · ')[0]}</span>${code} · ${tier}</div><h1 class="ttl">${name}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext">Lives in: ${lives}</p></div>`
    + `<div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
  const refHtml = refs.length ? `<section class="refs"><h3>Reference: the original UI <span>${REF_NOTE}</span></h3><div class="refg">${refs.map(([img, cap]) => `<figure><img src="ref/${img}.jpg" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`).join('')}</div></section>` : '';
  const body = `<div class="board">${head}<div class="rw"><div class="win">${views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.id === start} }}">${v.html}</sc-if>`).join('\n')}</div>${aside(must, motion, ids, where)}</div>${sheet}${refHtml}</div>`;
  const logic = `state = { v: '${start}' };\nrenderVals() {\nconst v = this.state.v;\nreturn { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };\n}`;
  const h = SIZES[file] || 2400;
  writeFileSync(`${R}/${file}`, page(`${code} ${name}`, body, logic, 1640, h));
  BOARDS.push({ file, code, name, h, tier });
}
const V = (id, label, html) => ({ id, label, html });

// ---------------------------------------------------------------- sheets
const verdPill = (g) => g ? `<span class="pill6 ${g.s}">${VERD[g.s]}</span>` : '<span class="pill6 ck">—</span>';
function menuSheet(menu) {
  const rows = menu.items.map(n => {
    const g = n.gap;
    return `<tr><td class="it">${n.sub ? '<span class="sub">▸</span>' : ''}<b>${esc(n.cap)}</b></td>`
      + `<td class="mono6">${esc(n.sc || '—')}</td><td class="mono6">${n.en}</td><td>${n.ck === true ? '✓' : n.ck === false ? '—' : ''}</td>`
      + `<td>${verdPill(g)}</td><td>${n.dlg ? esc(n.dlg) + (n.conf && n.conf !== 'observed' ? ` <span style="color:var(--dim)">(${n.conf})</span>` : '') : esc(cleanOpens(n.opens))}</td><td class="note6">${g ? esc(short(g.n, 150)) : '—'}</td></tr>`;
  }).join('');
  const kids = menu.items.reduce((s, n) => s + (n.kids ? n.kids.length : 0), 0);
  return `<section class="sheet"><h3>Menu map <span>every item of ${menu.name} in P6 order; the letters are A Activities · W WBS · P Projects · R Resources · N no project · X Network on top</span></h3>`
    + `<div class="leg"><span><b>${menu.items.length}</b> items</span><span><b>${kids}</b> submenu items (drawn on PM11)</span><span><span class="pill6 yes">Yes</span> first-class Solvarium screen</span><span><span class="pill6 partly">Partly</span> exists on another surface; the note says what is missing</span><span><span class="pill6 no">No</span> greyed, tooltip “Not in Solvarium yet”</span></div>`
    + `<table class="mt"><thead><tr><th style="width:220px">P6 item</th><th style="width:72px">Shortcut</th><th style="width:74px">Enabled in</th><th style="width:58px">Checked</th><th style="width:68px">Solvarium</th><th style="width:230px">Opens in P6 (menu-dialogs.md)</th><th>What Solvarium has / what is missing</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

// ================================================================= PM01 Mode switch
{
  const solvView = windowHtml({ mode: 'solvarium', bodyH: 430,
    cap: 'After: Solvarium mode with the new Mode tab right after Home. The tab row is otherwise today\'s row; the PlanLab tab is gone and its parity moves into the Analyse group.',
    notes: [['Click Mode', 'to open the mode body: four one-of buttons, Solvarium selected. The tab keeps an accent underline while its body shows.'], ['The Mode tab', 'sits right after Home, ahead of Assist and Plan; the PlanLab tab leaves the header and PlanLab parity moves into the Analyse group.'], ['Keyboard', 'role=tab in the existing row; ← → move, Enter selects. Only the Mode tab changes; every other tab is today\'s.']] });
  const modeView = windowHtml({ mode: 'mode', bodyH: 430,
    cap: 'After: the Mode tab body. Four one-of buttons — Solvarium, Primavera P6, Spider Project, PlanLab — remembered per user; the choice sets the whole frame, not a switch.',
    notes: [['Pick Primavera P6', 'and the ribbon tab row is replaced by P6\'s bar (PM02); pick Solvarium again and the ribbon returns exactly as it was.'], ['One choice per user', 'stored with the ribbon preferences; a reload keeps it, and another user on the same machine has their own.'], ['One plug-in point', 'every mode is one entry in logic/modes.js (owner, 2026-11-07); P6 Mode and Spider Mode fill its menuBar hook in their own waves.']] });
  const p6View = windowHtml({ mode: 'p6', open: null, letter: 'A', bodyH: 430,
    cap: 'After: Primavera P6 picked in the Mode tab. The P6 bar takes the place of the ribbon tab row; the ribbon body, panels and Gantt stay. The bar\'s Solvarium menu leads back to the Mode tab.',
    notes: [['The Solvarium menu', 'at the right end of the P6 bar opens with Mode… first, then the Solvarium commands P6 Mode shadows, each with its key (PM02).'], ['Leave P6 Mode', 'with Mode… in the Solvarium menu: the tab row comes back with the Mode tab still selected, so one more click picks Solvarium.']] });
  board({ code: 'PM01', slug: 'mode-switch', name: 'Mode tab: Solvarium / Primavera P6 / Spider Project / PlanLab', tier: 'P0 · MODE TAB',
    ext: 'New: the header has no Mode tab today', lives: 'Ribbon tab row, right after Home (its body replaces the ribbon body while it is open)',
    views: [V('before', 'Before', before('b-header', 'Today there is no Mode tab: the tab row runs Views, File, Home, Assist, Plan, More… and PlanLab sits in the More list.')),
      V('solv', 'Solvarium', solvView), V('mode', 'Mode tab', modeView), V('p6', 'Primavera P6', p6View),
      V('dark', 'Dark', windowHtml({ mode: 'mode', bodyH: 430, dark: true, cap: 'Dark: the Mode tab body under the app\'s own dark theme (a root invert(1) hue-rotate(180deg) filter, as a11y.js applies it).' }))],
    must: ['A Mode tab right after Home in the ribbon tab row', 'Its body holds four one-of buttons: Solvarium, Primavera P6, Spider Project, PlanLab', 'The choice is remembered per user and survives a reload', 'Picking Primavera P6 swaps the ribbon tab row for the P6 bar; nothing else is removed (M2)', 'The PlanLab tab leaves the header; PlanLab parity moves into the Analyse group', 'All four modes are built once in the Mode tab (owner, 2026-11-07); each mode plugs in through logic/modes.js'],
    motion: motionStd([['Mode change', 'the tab row and ribbon body swap in place, 140 ms cross-fade; nothing else on screen moves']]),
    ids: ['PM-001'],
    where: '<span><b>Tab:</b> new group tab in shell/Ribbon.jsx GroupTabs (right after Home), body in a new p6mode/ModeBody.jsx; the row renders in views/Header.jsx</span><span><b>State:</b> per-user preference beside the ribbon preferences (logic/ribbon.js), key airl.mode</span><span><b>Owner change 2026-11-07:</b> replaces the earlier left-of-row switch; PlanLab parity moves into the Analyse group; the Mode tab is built once on branch yravg/mode-tab</span>',
    refs: [] });
}

// ================================================================= PM02 The P6 bar
{
  const after = (ctx, extra = {}) => {
    const open = extra.open || 'View';
    const menu = menuByName(open);
    return windowHtml({ mode: 'p6', open, letter: ctx, fly: open === 'View' ? 'Show on Top' : null, bodyH: Math.max(420, menuRowsH(menu) + 26, menuRowsH(menu) + flyH(menu, open === 'View' ? 'Show on Top' : '') + 40),
      cap: `After: Primavera P6 picked in the Mode tab, ${LETTERS[ctx]} context. The eight P6 menus in P6 order, the Solvarium menu at the right end, the ribbon body untouched below.`,
      notes: [['Alt+F / E / V / P / N / T / A / H', 'opens the matching menu (N is Enterprise, as P6). ← → walk the bar, ↓ enters the menu, Esc closes.'], ['role=menubar', 'with role=menu and menuitem (checkbox / radio) on the items; the Solvarium menu lists the Solvarium commands whose keys P6 Mode takes.'], ['Greyed items', 'are P6 items with no Solvarium equivalent; the tooltip reads “Not in Solvarium yet” (id: “Belum ada di Solvarium”).'], ['Every row is data', 'app/src/workspace/p6mode/menu.js: 213 rows from the live crawl + 13 shipped-only children, P6 captions, ids, separators, shortcuts, letters and checked kind (M4).']] });
  };
  const solvView = windowHtml({ mode: 'p6', open: null, letter: 'A', solv: true, bodyH: 470,
    cap: 'After: the Solvarium menu at the right end of the P6 bar. Mode… leads back to the Mode tab; the commands P6 Mode shadows keep their P6 keys visible.',
    notes: [['Mode…', 'returns to the Mode tab with the tab row restored, so the user can pick Solvarium, Spider Project or PlanLab.'], ['The five shadowed commands', 'Fill Down Ctrl+E, Replace Ctrl+R, Find F7, Local Help Ctrl+F1 and Run favourite script F10 are the Solvarium actions whose keys P6 takes in P6 Mode (PM12).'], ['Nothing is lost', 'every Solvarium command is still here, and the ribbon body and panels stay reachable from this menu.']] });
  board({ code: 'PM02', slug: 'p6-bar', name: 'The P6 bar over the real app', tier: 'P0 · THE BAR',
    ext: 'New: today the 11 classic menus sit behind the Menus button in the tab row', lives: 'Primavera P6 in the Mode tab: the bar replaces the ribbon tab row; the ribbon body, panels and Gantt stay',
    views: [V('before', 'Before', before('b-menus', 'Today\'s way to the commands: the Menus button in the tab row opens 13 grouped menus (Project, Gantt, Action, Filter, …).')),
      V('a', 'Activities', after('A')), V('p', 'Projects', after('P', { open: 'File' })), V('n', 'No project', after('N')), V('solv', 'Solvarium menu', solvView), V('dark', 'Dark', (() => { const m = menuByName('View'); return windowHtml({ mode: 'p6', open: 'View', letter: 'A', bodyH: Math.max(420, menuRowsH(m) + 26), dark: true, cap: 'Dark: the bar and its menu under the app\'s own dark theme filter.', notes: [['Light and dark', 'use the B1 Neutral tokens only; the bar is --panel with --line borders, the open item --card-2 with an accent underline.'], ['A narrow window', 'drops the menu titles into a “More ▾” overflow at the right of the bar, never a horizontal scroll.']] }); })())],
    must: ['Eight P6 menus in P6 order: File, Edit, View, Project, Enterprise, Tools, Admin, Help', 'A Solvarium menu at the right end: Mode… leads back to the Mode tab, then the commands P6 Mode shadows', 'Every ribbon command stays reachable; the ribbon body is untouched', 'Alt+letter opens each menu; arrows move, Enter runs, Esc closes', 'role=menubar / menu / menuitem with checkbox and radio states', 'Greyed = no Solvarium equivalent, tooltip “Not in Solvarium yet” (en + id), never a silent omission'],
    motion: motionStd(),
    ids: ['PM-002', 'PM-003', 'PM-004', 'PM-021', 'PM-024', 'PM-025', 'PM-026', 'PM-031'],
    where: '<span><b>Bar:</b> new app/src/workspace/p6mode/Bar.jsx, rendered in place of the tab row when the Mode tab holds Primavera P6; the Solvarium menu is the same component plus Mode…</span><span><b>Data:</b> app/src/workspace/p6mode/menu.js, generated once by scripts/gen-p6menu.mjs from menu-live.json + menu-tree.json (M4); what each item opens: menu-dialogs.md</span><span><b>Enable rules:</b> the active view maps to P6\'s letter (Gantt A, WBS W, Projects/Home P, Resources R, none N, Network X) — M6</span><span><b>Gap verdicts:</b> every row carries Yes / Partly / No from solvarium-gap.md (PM-031).</span>',
    sheet: `<section class="sheet"><h3>The bar in numbers <span>from the live P6 25.12 crawl, menu-tree.md and solvarium-gap.md</span></h3><div class="leg"><span><b>${TOTALS.rows}</b> live rows</span><span><b>13</b> shipped-only submenu children</span><span><b>4</b> recent-project entries</span><span><b>${TOTALS.yes}</b> Yes</span><span><b>${TOTALS.partly}</b> Partly</span><span><b>${TOTALS.no}</b> No</span><span>8 menus, 2 hidden (Dev. Mode, Addins — hidden in P6 too)</span></div><table class="mt"><thead><tr><th style="width:130px">Menu</th><th style="width:80px">Items</th><th style="width:90px">Submenu</th><th>Board</th></tr></thead><tbody>${MENUS.map((m, i) => `<tr><td><b>${m.name}</b></td><td>${m.items.length}</td><td>${m.items.reduce((s, n) => s + (n.kids ? n.kids.length : 0), 0)}</td><td>PM${String(i + 3).padStart(2, '0')}</td></tr>`).join('')}</tbody></table></section>`,
    refs: [['PM02-1', 'P6 25.12 menu bar: File Edit View Project Enterprise Tools Admin Help, above the toolbars']] });
}

// ================================================================= PM03..PM10 one board per menu
const MENU_BOARDS = [
  ['PM03', 'file', 'File menu', 'File', 'P0 · FILE',
    'The File menu in the tab row (behind the Menus button) and the layout menu',
    [['PM03-1', 'P6 File: New, Open, Close All, Page Setup, Print Setup, Print Preview, Print, Import, Export, Send Project, Select Project Portfolio, Commit Changes, Refresh Data, Recent Projects, Exit'], ['PM03-2', 'P6 File > Recent Projects: numbered 1-4 under the live project names']],
    ['New project', 'Files & import-export', 'Close All', 'Recent Projects'],
    [['Numbered Recent Projects', 'the flyout lists 1-4 with the project names P6 shows, and 0 More… when the list is longer.']]],
  ['PM04', 'edit', 'Edit menu', 'Edit', 'P0 · EDIT',
    'The Edit commands in the ribbon (Home/Edit group) and the grid context menu',
    [['PM04-1', 'P6 Edit: Undo, Cut, Copy, Paste, Add, Delete, Dissolve, Renumber Activity IDs, Assign, Link/Unlink, Fill Down, Select All, Find, Find Next, Replace, Spell Check, User Preferences'], ['PM04-2', 'P6 Edit > Assign: Resources, Resources by Role, Roles, Activity Codes, Predecessors, Successors']],
    ['Undo, cut, copy, paste', 'Add and delete rows', 'Find and replace', 'Assign flyout'],
    [['Assign', 'the six Assign dialogs open the matching Solvarium grid or picker; Resources by Role and Roles are Partly (F11/F51).']]],
  ['PM05', 'view', 'View menu', 'View', 'P0 · VIEW',
    'The ribbon Layout, Columns, Filters and Layouts groups, and the layout menu',
    [['PM05-2', 'P6 View > Show on Top: Table, Gantt Chart (checked), Chart View, Activity Usage Spreadsheet, Resource Usage Spreadsheet, Activity Network'], ['PM05-3', 'P6 View > Show on Bottom: No Bottom Layout, Details (checked), Activity Table, Gantt, profiles, Trace Logic'], ['PM05-4', 'P6 View > Check Schedule: the 17 filters'], ['PM05-5', 'P6 View > Activity Critical Path: the nine path items'], ['PM05-1', 'P6 View > Layout flyout']],
    ['One-of Show on Top / Bottom', 'Split items', 'Layout and Columns', 'Bars and Time Scale'],
    [['Show on Top and Show on Bottom', 'behave as radio groups: picking one clears the others (drawn on PM11 in full).'], ['Columns, Filter By, Group and Sort by', 'are split items: the caption opens the dialog, the arrow opens the saved presets; their per-context preset lists are on PM11.'], ['Bars, Columns and Time Scale', 'grey out when the Gantt is not on top (letters W/P without A).'], ['Captions', 'are the P6 25.12 shipped captions (menu-tree.md); the live crawl named a few through UI Automation (Hint Help for Enable Hints, Check Schedule Report for Schedule Check...).']]],
  ['PM06', 'project', 'Project menu', 'Project', 'P0 · PROJECT',
    'The Gantt, WBS, Resource Assignments and the project windows (U08, F21, F11, F78, F76)',
    [['PM06-1', 'P6 Project: Activities, Second Activities, Resource Assignments, WBS, Assign/Maintain Baselines, Expenses, Reference Documents, Thresholds, Issues, Risks, Set Default Project']],
    ['Window items', 'Baselines', 'Expenses and documents', 'Risks'],
    [['Project windows open a Solvarium tab', 'Activities → Gantt, WBS → F21, Resource Assignments → F11, Issues → F76, Risks → the Risk register (M10).']]],
  ['PM07', 'enterprise', 'Enterprise menu', 'Enterprise', 'P0 · ENTERPRISE',
    'The structures, codes, calendars and cost screens (F21, F49, F03, F58, F64)',
    [['PM07-1', 'P6 Enterprise: Projects, EPS, Tracking, Portfolios, Resources, Roles, OBS, the five code dictionaries, UDFs, Stored Image, Calendars, Shifts, Step Templates, Cost Accounts, Funding Sources, Curves, External Applications']],
    ['Projects and resources', 'Codes and UDFs', 'Calendars and cost', 'Greyed dictionaries'],
    [['Codes are user fields in F49', 'so each code dictionary is Partly: the values exist, the P6 dictionary layout does not (PM-031 gap notes).']]],
  ['PM08', 'tools', 'Tools menu', 'Tools', 'P0 · TOOLS',
    'The ribbon Calculate group and the features F19, F18, F34, F85, F47, F65',
    [['PM08-1', 'P6 Tools: Schedule, Schedule Check, Level Resources, Apply Actuals, Update Progress, Recalculate Resource Costs, Summarize, Job Services, Period Closeout, Disable Auto-Reorganize, Global Change, thresholds, issues, Visualizer, Reports, Report Wizard, Project Checker, Publish, Check Project Integrity, Top Down Estimation, Schedule Comparison'], ['PM08-2', 'P6 Tools > Reports: Reports, Report Groups, Batch Reports, Report Preferences'], ['PM08-3', 'P6 Tools > Summarize: Open Projects, All Projects, Summary Only Projects']],
    ['Schedule, Level, Progress', 'Reports and Publish', 'Summarize', 'Visualizer greyed'],
    [['Visualizer and Schedule Comparison', 'start a separate program (P6 Visualizer); both stay greyed with “Not in Solvarium yet” (M10).'], ['Schedule F9', 'runs the CPM of the version\'s F19 profile; Level Resources moves to Shift+F9 in P6 Mode.']]],
  ['PM09', 'admin', 'Admin menu', 'Admin', 'P1 · ADMIN',
    'Settings (F40), access (F74), currencies (F64), financial periods (F77)',
    [['PM09-1', 'P6 Admin: Admin Preferences, Admin Categories, Currencies, Financial Period Templates']],
    ['Admin Preferences', 'Currencies', 'Financial periods', 'Users and profiles'],
    [['Users and Security Profiles', 'are not in the recorded P6 edition (P6 Professional database hides them); the PRD lists them for P6 EPPM, so the bar adds them when the connected edition has them.'], ['Financial Period Templates', 'maps to F77 read-only period views; the editor is Partly (PM-031).']]],
  ['PM10', 'help', 'Help menu', 'Help', 'P1 · HELP',
    'The in-app help (F1 / F92), What\'s new (F102) and About (F29)',
    [['PM10-1', 'P6 Help: Local Help, About, Online Help, What\'s New (the live crawl order)']],
    ['Local Help', 'What\'s New', 'About', 'Online Help'],
    [['Local Help Ctrl+F1', 'clashes with “fold the ribbon” in Solvarium; in P6 Mode P6 wins and the fold command moves to the Solvarium menu (PM12).'], ['What\'s New', 'opens the New tab (F102).']]],
];
for (const [code, slug, name, menuName, tier, ext, refs, extraMust, extraNotes] of MENU_BOARDS) {
  const menu = menuByName(menuName);
  const fly = { File: 'Recent Projects', Edit: 'Assign', View: 'Show on Top', Tools: 'Reports' }[menuName] || null;
  const flyW = { Assign: 260, 'Recent Projects': 220, 'Show on Top': 230, Reports: 210 }[fly] || 220;
  const view = (id, label, letter) => V(id, label, windowHtml({ mode: 'p6', open: menuName, letter, fly, flyW, bodyH: Math.max(400, menuRowsH(menu) + 30, menuRowsH(menu) + flyH(menu, fly) + 40),
    cap: `After: ${label} context. ${menuName} open with ${menu.items.length} items in P6 order; the letter ${letter} sets the enabled states from the live record.`,
    notes: [['Hover a greyed row', (letter === 'N' ? 'with no project open most of the menu greys out, exactly as P6 does (letters N).' : 'in this context: the map below lists every item’s enabled letters, and a “-” in the active position means P6 greys it.')],
      ['The amber dot', 'marks a Partly item: the command exists on another Solvarium surface; the menu map below names what is missing.'],
      ['The dark-red ring', 'marks a No item, greyed in every context with “Not in Solvarium yet” as its tooltip.'],
      ...extraNotes] }));
  board({ code, slug, name, tier, ext, lives: `P6 Mode > ${menuName}${fly ? ' (the ' + fly + ' flyout is open)' : ''}`,
    views: [V('before', 'Before', before('b-menus', `Today the same commands sit behind the Menus button: ${menuName === 'Help' ? 'Help is one of the 13 grouped menus' : 'no P6 layout'} and there is no P6 key beside them.`)), view('a', 'Activities', 'A'), view('p', 'Projects', 'P'), view('n', 'No project', 'N')],
    must: [`Every ${menuName} item in P6 order with P6's separators`, 'Shortcuts at the right, check marks on toggles and one-of groups, ▸ on submenus', `States per context: Activities, Projects and no project (letters A / P / N)${extraMust.length ? '; ' + extraMust.join('; ') : ''}`, 'No item without a verdict: Yes normal, Partly normal + a note, No greyed with the tooltip', 'Keyboard: Alt+letter opens it, arrows move, Enter runs, Esc closes (M9)', 'P6 captions stay English in both languages; tooltips and reasons are en + id'],
    motion: motionStd(),
    ids: [[['PM03', 'PM-010'], ['PM04', 'PM-011'], ['PM05', 'PM-012'], ['PM06', 'PM-013'], ['PM07', 'PM-014'], ['PM08', 'PM-015'], ['PM09', 'PM-016'], ['PM10', 'PM-017']].find(x => x[0] === code)[1]],
    where: `<span><b>Component:</b> app/src/workspace/p6mode/Bar.jsx with the menu data of p6mode/menu.js</span><span><b>${menuName} actions:</b> app/src/workspace/p6mode/actions${menuName}.js (its own file, so waves M2-M5 do not overlap)</span><span><b>Gap:</b> solvarium-gap.md, row by row (PM-031); the notes below are its words, shortened.</span>`,
    sheet: menuSheet(menu), refs });
}

// ================================================================= PM11 Mechanics
{
  const oneOf = (title, items, checked, letter = 'A') => `<div class="acard"><h4>${title}<span class="pill6 ck">one-of</span></h4>${items.map(([cap, ck, sc, g]) => `<div class="arow${g === 'no' || ck === null && false ? ' dis' : ''}"><span class="ck">${ck ? '✓' : ''}</span>${cap}${sc ? `<span class="k">${sc}</span>` : ''}${g === 'partly' ? '<i class="dot p"></i>' : g === 'no' ? '<i class="dot n"></i>' : ''}</div>`).join('')}</div>`;
  const showTop = menuByName('View').items.find(n => n.cap === 'Show on Top');
  const showBottom = menuByName('View').items.find(n => n.cap === 'Show on Bottom');
  const recent = menuByName('File').items.find(n => n.cap.startsWith('Recent Projects'));
  const tools = menuByName('Tools');
  const shortItems = tools.items.filter(n => /Visualizer|Schedule Comparison/.test(n.cap));
  const atlas = [];
  for (const m of MENUS) for (const n of m.items) if (n.kids && n.kids.length) atlas.push([m, n]);
  const acard = ([m, n]) => `<div class="acard"><h4>${n.cap.replace(/\.\.\.$/, '')}<span class="pill6 ${n.gap ? n.gap.s : 'ck'}">${n.gap ? VERD[n.gap.s] : '—'}</span></h4>${n.kids.map(k => `<div class="arow${disIn(k, 'A') ? ' dis' : ''}"><span class="ck">${k.ck === true ? '✓' : ''}</span>${k.cap}${k.sc ? `<span class="k">${k.sc}</span>` : ''}${k.gap && k.gap.s === 'partly' ? '<i class="dot p"></i>' : isNo(k) ? '<i class="dot n"></i>' : ''}</div>`).join('')}</div>`;
  // the context-only preset lists (split items) reduced to what each context shows
  const ctxPresets = (prefix) => {
    const out = {};
    CONTEXT.filter(c => c.path.startsWith(prefix)).forEach(c => { const parts = c.path.split(' > ').slice(prefix.split(' > ').length - (prefix.split(' > ').length - prefix.split(' > ').length)); const rest = c.path.slice(prefix.length + 3); const key = c.ctx; (out[key] = out[key] || []).push([rest, c.ck]); });
    return out;
  };
  const ctxList = (prefix, label) => {
    const by = {};
    CONTEXT.filter(c => c.path.startsWith(prefix + ' > ')).forEach(c => { (by[c.ctx] = by[c.ctx] || []).push([c.path.slice(prefix.length + 3), c.ck]); });
    return `<div class="acard"><h4>${label}<span class="pill6 ck">split</span></h4>${Object.entries(by).map(([L, rows]) => `<div class="arow wrap"><span class="k" style="margin-left:0;width:12px">${L}</span><span class="cl">${rows.map(r => `${esc(r[0])}${r[1] ? ' ✓' : ''}`).join(' · ')}</span></div>`).join('')}</div>`;
  };
  const shortForm = `<div class="mini7" style="width:250px"><span class="t">Tools as opened</span>${shortItems.map(n => `<div class="arow">${n.cap}${n.gap && n.gap.s === 'no' ? '<i class="dot n" style="margin-left:auto"></i>' : ''}</div>`).join('')}<div class="arow" style="justify-content:flex-end;color:var(--muted);border-top:1px solid var(--line);margin-top:3px;padding-top:3px">»</div></div>`;
  const recentPanel = `<div class="mn" style="position:static;min-width:230px">${[['1 EC00515', 1], ['2 EC00501', 0], ['3 EC00530', 0], ['4 MFG00772', 0]].map(([c, ck]) => `<div class="r"><span class="ck">${ck ? '✓' : ''}</span><span class="lb">${c}</span></div>`).join('')}<div class="r"><span class="ck"></span><span class="lb">0 More…</span><span class="ar">▸</span></div></div>`;
  const mechanics = `<section class="sheet"><h3>Submenu atlas <span>every submenu and every child in P6 order, with its check, shortcut and verdict (Activities context)</span></h3><div class="atlas">${atlas.map(acard).join('')}${ctxList('View > Columns', 'Columns presets by context')}${ctxList('View > Filter By', 'Filter By presets by context')}${ctxList('View > Group and Sort by', 'Group and Sort by presets by context')}</div></section>`;
  board({ code: 'PM11', slug: 'mechanics', name: 'Menu mechanics: toggles, one-of groups, split items, numbered lists, short menus', tier: 'P1 · MECHANICS',
    ext: 'New: today the Menus dropdown has plain items only', lives: 'Every P6 menu: check marks, radio groups, split captions, numbered recents, and the optional short form',
    views: [
      V('before', 'Before', before('b-menus', 'Today\'s Menus dropdown: plain items, no check marks, no split captions, no numbered recents and no short form.')),
      V('after', 'File: recent', windowHtml({ mode: 'p6', open: 'File', letter: 'A', fly: 'Recent Projects', flyW: 230, bodyH: Math.max(400, menuRowsH(menuByName('File')) + 30),
        cap: 'After: File > Recent Projects opens a numbered flyout (1-4 + More…), matching P6\'s numbered recent list (M8).',
        notes: [['Click a numbered row', 'opens that project; the number keys 1-9 open the first nine entries while the menu is open.'], ['Check marks', 'show toggles (Progress Line, Status Bar, Hint Help). A one-of group shows its check on the picked child and clears the others (PM05, PM11).'], ['Split captions', 'Columns, Filter By and Group and Sort by open the dialog on the caption and the preset submenu on the arrow.']] })),
      V('short', 'Short form', windowHtml({ mode: 'p6', open: 'Tools', letter: 'A', bodyH: 430,
        cap: 'After: the optional short “recently used” form (M8, off by default): Tools shows Visualizer and Schedule Comparison with a » chevron that opens the full menu.',
        notes: [['» chevron', 'opens the full menu below the short one; “Show recently used commands first” is a per-user option, off by default (the growth rule is only Inferred).'], ['The short form', 'never hides a command from the full menu; Esc closes, and the next open shows the short form again.']],
        over: `<div class="ovl-capture" style="left:24px;top:24px;display:flex;gap:14px;align-items:flex-start">${shortForm}<div class="mn" style="position:static;min-width:230px">${tools.items.slice(0, 10).map(n => `<div class="r${disIn(n, 'A') ? ' dis' : ''}"><span class="ck">${n.ck === true ? '✓' : ''}</span><span class="lb">${n.cap}</span></div>`).join('')}<div class="r"><span class="ck"></span><span class="lb">…</span></div></div></div>` })),
      V('oneof', 'One-of groups', windowHtml({ mode: 'p6', open: null, letter: 'A', bodyH: 470,
        cap: 'After: View > Show on Top and Show on Bottom are one-of groups: a check mark on the picked item, clearing the rest (P6 radio behaviour).',
        over: `<div class="ovl-capture" style="left:40px;top:26px;display:flex;gap:14px;align-items:flex-start">${oneOf('Show on Top', showTop.kids.map(k => [k.cap, k.ck, k.sc, k.gap && k.gap.s]))}${oneOf('Show on Bottom', showBottom.kids.map(k => [k.cap, k.ck, k.sc, k.gap && k.gap.s]))}<div class="mn" style="position:static;min-width:230px"><div class="r"><span class="ck"></span><span class="lb">Columns…</span><span class="ar">▸</span></div><div class="r"><span class="ck"></span><span class="lb">Filter By…</span><span class="ar">▸</span></div><div class="r"><span class="ck"></span><span class="lb">Group and Sort by…</span><span class="ar">▸</span></div><div class="sep"></div><div class="r"><span class="ck"></span><span class="lb">Recent Projects ▸</span></div><div class="r"><span class="ck"></span><span class="lb">1 EC00515</span></div><div class="r"><span class="ck"></span><span class="lb">2 EC00501</span></div></div></div>` }))
    ],
    must: ['Toggles show a check and keep it between opens (per user)', 'One-of groups (Show on Top / Show on Bottom) behave as radios: picking one clears the others', 'Split items: caption opens the dialog, the arrow opens the saved presets; the presets differ per context', 'Recent Projects is a numbered list (1-4, More…)', 'The optional short menu lists recently used items plus a » chevron; full menus stay the default', 'Every submenu content is in the atlas below, in P6 order, with checks, shortcuts and verdicts'],
    motion: motionStd([['Flyout', 'opens at once beside its row; no delay, no fade (P6)']]),
    ids: ['PM-023'],
    where: '<span><b>Component:</b> app/src/workspace/p6mode/Menu.jsx (row kinds: command, toggle, radio, split, numbered, short)</span><span><b>State:</b> per-user checks and the short-form option beside the mode preference</span><span><b>Split presets:</b> the saved Solvarium filters, groupings and column sets feed the same submenus (F24, F09)</span>',
    sheet: mechanics,
    refs: [['PM11-1', 'P6 Edit > Assign flyout'], ['PM11-2', 'P6 File > Recent Projects numbered 1-4'], ['PM11-3', 'P6 View > Show on Top one-of group, Gantt checked'], ['PM11-4', 'P6 View > Show on Bottom one-of group, Details checked'], ['PM11-5', 'P6 View > Layout flyout'], ['PM11-6', 'P6 Tools in its short form (Visualizer, Schedule Comparison) with the » chevron']] });
}

// ================================================================= PM12 Shortcuts
{
  const rows = [
    ['Ctrl+N', 'File > New...', 'New project', 'P6 wins; Solvarium opens Projects in new-project mode anyway', 'Same action; the browser keeps Ctrl+N (new window) outside the app'],
    ['Ctrl+O', 'File > Open...', 'Open project', 'P6 wins: F05 / the Projects list', 'Same action'],
    ['Ctrl+W', 'File > Close All', 'Close all', 'P6 wins; the browser may still close the tab', 'Browser-reserved today (keys.js:89)'],
    ['Ctrl+P', 'File > Print...', 'Print preview', 'P6 wins: F47 print tab', 'Same action'],
    ['F10', 'File > Commit Changes', 'Save a version', 'P6 wins: save-version', 'F10 runs the favourite script (F71) → moves to the Solvarium menu'],
    ['F5', 'File > Refresh Data', 'Reload', 'P6 wins; the browser reload is the app reload', 'Browser-reserved; the menu shows the Maximise hint'],
    ['Ctrl+Z', 'Edit > Undo', 'Undo', 'Same action', 'Same'],
    ['Ctrl+E', 'Edit > Fill Down', 'Fill', 'P6 wins: fill-down / F26', 'Ctrl+E is the F47 export quick pin → moves to the Solvarium menu'],
    ['Ctrl+A', 'Edit > Select All', 'Select all', 'Same action', 'Same'],
    ['Ctrl+F', 'Edit > Find', 'Find', 'Same action', 'Same'],
    ['F3', 'Edit > Find Next', 'Find next', 'Same action', 'Same'],
    ['Ctrl+R', 'Edit > Replace', 'Search and replace', 'P6 wins: F26 replace', 'Ctrl+R analyzes risks in F60 → moves to the Solvarium menu'],
    ['F7', 'Edit > Spell Check', '—', 'P6 wins; no spell check yet, item greyed', 'F7 is Find → moves to the Solvarium menu'],
    ['Alt+F1', 'View > Enable Hints', 'Tooltips', 'P6 wins: hints toggle', 'Unbound'],
    ['F9', 'Tools > Schedule', 'Calculate CPM', 'Same action', 'Same'],
    ['Shift+F9', 'Tools > Level Resources', 'Level resources', 'P6 wins: level', 'Unbound (Solvarium uses Ctrl+F9)'],
    ['Shift+F12', 'Tools > Disable Auto-Reorganize', '—', 'P6 wins; no equivalent, item greyed', 'Unbound'],
    ['Ctrl+F1', 'Help > Local Help', 'Help', 'P6 wins: help', 'Ctrl+F1 folds the ribbon → moves to the Solvarium menu'],
    ['Ctrl+Alt+F1', 'Help > Online Help', 'Help pages', 'P6 wins: F92', 'Unbound'],
  ];
  const keyRow = (r) => `<tr><td><span class="kb6 ${/^(Ctrl\+E|Ctrl\+R|F7|Ctrl\+F1|F10)$/.test(r[0]) ? 'hot' : ''}">${r[0]}</span></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td class="note6">${r[4]}</td></tr>`;
  const sheet = `<section class="sheet"><h3>P6 keys in P6 Mode <span>only inside P6 Mode; in Solvarium mode every key stays as it is</span></h3><table class="mt"><thead><tr><th style="width:90px">Key</th><th style="width:190px">P6 item</th><th style="width:150px">In P6 Mode</th><th style="width:210px">Behaviour</th><th>Outside P6 Mode today</th></tr></thead><tbody>${rows.map(keyRow).join('')}</tbody></table>`
    + `<div class="leg"><span><b>${CLASH.length}</b> clashes: Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10</span><span>P6 wins in P6 Mode</span><span>the Solvarium command moves to the Solvarium menu with its key shown</span></div>`
    + `<table class="mt"><thead><tr><th style="width:90px">P6 key</th><th style="width:180px">P6 item</th><th style="width:270px">Solvarium binding</th><th>Where</th></tr></thead><tbody>${CLASH.map(c => `<tr><td><span class="kb6 hot">${c.key}</span></td><td>${c.item}</td><td>${c.solv}</td><td class="note6">${c.where}</td></tr>`).join('')}</tbody></table></section>`;
  const ksheet = `<div class="ovl-capture" style="left:22px;top:20px;width:960px;background:var(--surface);border:1px solid var(--line-2);border-radius:8px;padding:10px 14px;box-shadow:var(--shadow-pop)">`
    + `<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><b style="font-size:13px">Keyboard shortcuts · P6 Mode</b><span class="inp" style="height:26px;flex:1;color:var(--muted)">Search shortcuts</span><span class="pill6 ck">P6 keys active</span><span class="pill6 ck">Esc</span></div>`
    + [['FILE', [['Ctrl+N', 'New'], ['Ctrl+O', 'Open'], ['Ctrl+W', 'Close All'], ['Ctrl+P', 'Print'], ['F10', 'Commit Changes'], ['F5', 'Refresh Data']]],
      ['EDIT', [['Ctrl+Z', 'Undo'], ['Ctrl+E', 'Fill Down'], ['Ctrl+A', 'Select All'], ['Ctrl+F', 'Find'], ['F3', 'Find Next'], ['Ctrl+R', 'Replace'], ['F7', 'Spell Check']]],
      ['VIEW', [['Alt+F1', 'Enable Hints']]],
      ['TOOLS', [['F9', 'Schedule'], ['Shift+F9', 'Level Resources'], ['Shift+F12', 'Disable Auto-Reorganize']]],
      ['HELP', [['Ctrl+F1', 'Local Help'], ['Ctrl+Alt+F1', 'Online Help']]],
      ['MENUS', [['Alt+F/E/V/P/N/T/A/H', 'Open a menu'], ['← →', 'Move'], ['Enter', 'Run'], ['Esc', 'Close']]]]
      .map(([h, list]) => `<div style="display:inline-block;vertical-align:top;width:158px;margin-right:6px"><div style="font:600 9.5px var(--font-code);letter-spacing:.08em;color:var(--muted);margin-bottom:3px">${h}</div>${list.map(([k, a]) => `<div style="display:flex;gap:6px;font-size:11px;line-height:17px"><span class="kb6" style="font-size:9px">${k}</span>${a}</div>`).join('')}</div>`).join('')
    + `</div>`;
  board({ code: 'PM12', slug: 'shortcuts', name: 'Shortcuts: P6 keys in P6 Mode, and the clash table', tier: 'P0 · SHORTCUTS',
    ext: 'Today\'s Controls overlay (75 shortcuts, searchable)', lives: 'P6 Mode > the Controls button / F1 help; the same keys work everywhere in P6 Mode',
    views: [V('before', 'Before', before('b-controls', 'Today\'s Controls overlay: 75 Solvarium shortcuts in five groups, searchable.')),
      V('after', 'After', windowHtml({ mode: 'p6', open: 'Help', letter: 'A', bodyH: 470, cap: 'After: the Controls overlay gains a P6 Mode sheet with P6\'s keys and the five clashes resolved; the Solvarium commands keep their keys outside P6 Mode.', over: ksheet,
        notes: [['F10, F7, Ctrl+E, Ctrl+R, Ctrl+F1', 'are the five clashes: P6 wins in P6 Mode and the Solvarium command moves to the Solvarium menu with its key shown (M5).'], ['Nothing changes outside P6 Mode', 'the scoping is the mode flag, not a rewrite of keys.js.'], ['Unbound P6 keys', 'Shift+F9, Alt+F1, Shift+F12 and Ctrl+Alt+F1 join in P6 Mode only; browser-reserved Ctrl+N / Ctrl+W / F5 stay with the browser where it wins.']],
        over2: '' }))],
    must: ['Every P6 key maps in P6 Mode: Ctrl+N/O/W/P, F10, F5, Ctrl+Z/E/A/F/R, F3, F7, Alt+F1, F9, Shift+F9, Shift+F12, Ctrl+F1, Ctrl+Alt+F1', 'The five clashes (Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10) go to P6; the Solvarium command moves to the Solvarium menu with its key', 'In Solvarium mode nothing changes', 'Alt+F/E/V/P/N/T/A/H open the menus; arrows move, Enter runs, Esc closes', 'The Controls overlay lists the P6 keys with their scope', 'The clash table is filled from solvarium-gap.md: Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10'],
    motion: motionStd(),
    ids: ['PM-020'],
    where: '<span><b>Keys:</b> app/src/workspace/p6mode/keys.js, checked only while the mode is on (the existing logic/keys.js handler asks it first)</span><span><b>Controls:</b> shell/Ribbon controls overlay gains the P6 sheet (quick/ShortcutOverlay.jsx)</span><span><b>Source:</b> solvarium-gap.md “Shortcut clashes” + p6-menubar-live.md shortcut column</span>',
    sheet, refs: [] });
}

// ================================================================= PM13 Prompts
{
  const prompt = (text, def = 'no', three = false) => `<div class="p6bp-layer"><div class="p6bp-back"></div><div class="p6bp-dlg" role="dialog" aria-modal="true" aria-label="Confirmation"><h2>Confirmation</h2><p>${text}</p><div class="p6bp-actions">${three ? `<button type="button"${def === 'yes' ? ' data-default="true"' : ''}>Yes</button><button type="button">No</button><button type="button">Cancel</button>` : `<button type="button"${def === 'yes' ? ' data-default="true"' : ''}>Yes</button><button type="button"${def === 'no' ? ' data-default="true"' : ''}>No</button>`}</div></div></div>`;
  const pv = (which, text, def, three, cap, notes) => windowHtml({ mode: 'p6', open: 'File', letter: 'A', bodyH: 470, cap, notes, over: prompt(text, def, three) });
  const cards = [
    ['File > Close All', 'Are you sure you want to close this project?', 'No / Yes', 'No', 'PM-022 close_all'],
    ['View > Reset the Toolbars', 'Are you sure you want to reset your layout?', 'Yes / No', 'No', 'Reset, P6 default No'],
    ['Tools > Report Wizard (Cancel)', 'Are you sure you want to cancel the Report Wizard? If you do, your latest changes to this report will be lost.', 'No / Yes', 'No', 'Cancel the wizard'],
    ['View > Layout > Open...', 'Would you like to save the changes to this layout?', 'Yes / No / Cancel', 'Yes', 'Save the layout first'],
    ['Edit > Assign > Resources by Role', 'The selected activity does not have any roles assigned.', 'OK', 'info', 'Information only'],
    ['Enterprise > Role Codes', 'No role codes are defined. Click on Modify to add a new code type.', 'OK', 'info', 'Info, then the dialog'],
    ['Login', 'The appropriate Industry for your organization has not yet been selected in Admin Preferences. Please contact your administrator.', 'OK', 'info', 'Before the app opens'],
  ];
  const sheet = `<section class="sheet"><h3>Prompts <span>P6 texts and default buttons, through the shared Confirm dialog (P6BP-200)</span></h3><div class="pgrid">${cards.map(c => `<div class="pcard"><div class="pt">${c[0]}<span class="pill6 ${c[3] === 'info' ? 'ck' : 'yes'}">${c[2]}</span></div><div class="pq">${c[1]}</div><div class="pm">Default: <b>${c[3] === 'info' ? 'OK' : c[3]}</b> · ${c[4]}</div></div>`).join('')}</div><div class="leg"><span>Yes = the destructive/continuing answer; No = keep everything. Esc and the backdrop answer <b>No</b>, as the shared dialog already does.</span><span>The Open Layout question keeps its third button (Cancel) exactly as P6 asks it before the dialog.</span></div></section>`;
  board({ code: 'PM13', slug: 'prompts', name: 'Prompts: P6 texts and default buttons', tier: 'P1 · PROMPTS',
    ext: 'The shared Confirm dialog (P6BP-200, p6bp/Confirm.jsx)', lives: 'P6 Mode: the same dialog as the P6BP prompts, with P6\'s text and default button',
    views: [V('before', 'Before', before('b-confirm', 'Today\'s shared Confirm: “Confirmation”, the P6BP delete text, Yes / No. The P6 Mode prompts reuse this dialog with P6\'s own texts.')),
      V('close', 'Close All', pv('close', 'Are you sure you want to close this project?', 'no', false, 'After: File > Close All asks P6\'s question through the shared Confirm; the default is No.', [['No is the default', 'Enter answers No; Esc and the backdrop do too. Yes closes every open project, as P6 does.'], ['One dialog', 'the same component serves the P6BP prompts and P6 Mode (M7).']])),
      V('reset', 'Reset toolbars', pv('reset', 'Are you sure you want to reset your layout?', 'no', false, 'After: View > Reset the Toolbars asks P6\'s question; the default is No.', [['P6 wording', 'the text and the default come from the live notes table, not from memory.'], ['No', 'leaves every toolbar and its position as it is.']])),
      V('wizard', 'Wizard cancel', pv('wizard', 'Are you sure you want to cancel the Report Wizard? If you do, your latest changes to this report will be lost.', 'no', false, 'After: cancelling the Report Wizard asks P6\'s two-line warning; the default is No.', [['Two lines', 'the dialog wraps the text at the app\'s 600 px width; the default button is No.'], ['Yes', 'discards the wizard draft and closes it; it never deletes an existing report.']])),
      V('layout', 'Save layout', pv('layout', 'Would you like to save the changes to this layout?', 'yes', true, 'After: View > Layout > Open... asks P6\'s save question first, with Yes / No / Cancel and Yes as the default.', [['Yes / No / Cancel', 'the third button is P6\'s; the shared dialog already draws it for this prompt (as PB22 does).'], ['Enter', 'answers Yes and then opens the layout picker.']]))],
    must: ['P6\'s exact texts and default buttons for Close All, Reset All Toolbars, Report Wizard cancel and Open Layout', 'Yes / No with the P6 default focused; Open Layout keeps Yes / No / Cancel', 'Esc and the backdrop answer No, as today', 'The OK-only P6 notices (roles, role codes, login) use the same dialog with one button', 'The dialog is the existing P6BP-200 component, not a second one', 'Strings are en + id (the texts above are P6 English, the buttons follow the app language)'],
    motion: motionStd([['Prompt', 'fades in 140 ms over a 35 % scrim; focus lands on the default button']]),
    ids: ['PM-022'],
    where: '<span><b>Dialog:</b> app/src/workspace/p6bp/Confirm.jsx + prompts.js (P6BP-200); P6 Mode adds its rows to the same table</span><span><b>Strings:</b> the P6 English text is kept in both languages (M9); “Yes / No / Cancel” come from the app\'s own strings</span>',
    sheet, refs: [['PM13-1', 'P6 notice: “The selected activity does not have any roles assigned.” OK'], ['PM13-2', 'P6 notice: “No role codes are defined. Click on Modify to add a new code type.” OK'], ['PM13-3', 'P6 prompt: “Are you sure you want to reset your layout?” Yes / No'], ['PM13-4', 'P6 Report Wizard: “Report Wizard” with Cancel asking the two-line warning']] });
}

// ---------------------------------------------------------------- coverage self-check
const onBoard = new Set(STORIES.map(s => s.id));
const lost = Object.keys(ROWS).filter(id => !onBoard.has(id) && !OUT.includes(id));
if (lost.length) throw new Error('PRD rows on no board: ' + lost.join(', '));

// ---------------------------------------------------------------- cover, index, canvas.json
const cnt = (s) => STORIES.filter(x => ST[ROWS[x.id].st] === s).length;
const MH = SIZES['Main.dc.html'] || 1300;
writeFileSync(R + '/Main.dc.html', page('P6 Mode canvas', `<div class="cvr" style="min-height:1150px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">PM</span>canvas version 1 · 7 Nov 2026 · Before and After · reference strip</span><h1>P6 Mode: the Primavera P6 menu bar in Solvarium</h1></div>
<p class="lead">One board per M0 item: the Mode tab, the P6 bar over the real app, the eight P6 menus (every item, separator, shortcut, check mark and enable letter from the live 25.12 crawl), the menu mechanics, the shortcuts and the prompts. Before = real capture of the running app on :33103; After = drawn with the app's B1 Neutral tokens between real chrome slices. PRD docs/requirements/p6-mode.prd.md; roadmap docs/roadmap/p6-mode.md.</p>
<div class="stl"><div><b>${BOARDS.length}</b><span>boards (PM01-PM13)</span></div><div><b>${TOTALS.rows}</b><span>live P6 menu items drawn (+13 shipped-only)</span></div><div><b>${TOTALS.yes}</b><span>items with a first-class Solvarium screen</span></div><div><b>${TOTALS.partly + TOTALS.no}</b><span>Partly (${TOTALS.partly}) + No (${TOTALS.no})</span></div></div>
<div class="two"><div class="blk"><h2>Tiers</h2><ul><li><b>P0, the frame:</b> PM01 Mode tab, PM02 the bar, PM03-PM08 File to Tools, PM12 shortcuts</li><li><b>P1, the rest:</b> PM09 Admin, PM10 Help, PM11 mechanics, PM13 prompts</li><li><b>Not drawn:</b> PM-030 dialog parity (the controls are wave M6); the item is on the Index as Out</li></ul></div>
<div class="blk"><h2>How to read a board</h2><ul><li>Before = a real capture of the app; After = the P6 bar and menus drawn with the app tokens</li><li><span class="pill6 yes">Yes</span> the same job is a first-class Solvarium screen · <span class="pill6 partly">Partly</span> it exists on another surface · <span class="pill6 no">No</span> greyed, tooltip “Not in Solvarium yet”</li><li>In a menu: an amber dot = Partly, a dark-red ring = No · ✓ = checked in P6</li><li>The Menu map under each board lists every item with its letters, shortcut, P6 window and gap verdict</li><li>Reference strip: cropped P6 Professional 25.12 frames, never part of the app</li></ul></div></div>
<div class="blk"><h2>Sources</h2><ul><li>PRD rows PM-001 to PM-031, decisions M1-M10 (docs/requirements/p6-mode.prd.md)</li><li>Live menu record and notes: p6-menubar-live.md, p6-menubar-notes.md, menu-tree.md, menu-live.json (PrimaveraP6 workspace, read-only)</li><li>Gap verdicts: solvarium-gap.md, 51 Yes / 106 Partly / 45 No over the 202 static items; the 213 live rows are mapped row by row</li><li>Before: capture.mjs on :33103, main at 772c6d397, 2026-11-07; tokens: app/src/styles.css :root</li></ul></div></div>`, 'renderVals() { return {}; }', 1640, MH));
const IH = SIZES['Index.dc.html'] || 4200;
const boardOf = (code) => BOARDS.find(b => b.code === code);
const outRows = OUT.map(id => `<tr><td><b>${id}</b></td><td>${short(ROWS[id].req, 120)}</td><td><span class="wst out">Out</span></td><td>Not drawn: the dialog controls themselves are wave M6; the menu boards name the window or dialog each item opens (menu-dialogs.md)</td></tr>`).join('');
writeFileSync(R + '/Index.dc.html', page('Index of stories', `<div class="cvr"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every PRD row and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Row</th><th>What</th><th style="width:90px">Status</th><th style="width:430px">Board</th></tr></thead><tbody>${STORIES.slice().sort((a, b) => a.id.localeCompare(b.id)).map(s => { const r = ROWS[s.id], st = ST[r.st]; return `<tr><td><b>${s.id}</b></td><td>${short(r.req, 140)}</td><td><span class="wst ${st}">${STAT[st]}</span></td><td>${s.code} · ${boardOf(s.code).name}</td></tr>`; }).join('')}${outRows}</tbody></table>
<h3 style="margin:18px 0 8px;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252">Menu census</h3><table class="idx"><thead><tr><th style="width:130px">Menu</th><th style="width:90px">Items</th><th style="width:120px">Submenu items</th><th style="width:150px">Yes / Partly / No</th><th>Board</th></tr></thead><tbody>${MENUS.map((m, i) => { const flat = []; const w = (n) => { flat.push(n); (n.kids || []).forEach(w); }; m.items.forEach(w); const t = { yes: 0, partly: 0, no: 0 }; flat.forEach(n => { if (n.gap && n.gap.s in t) t[n.gap.s]++; }); return `<tr><td><b>${m.name}</b></td><td>${m.items.length}</td><td>${flat.length - m.items.length}</td><td>${t.yes} / ${t.partly} / ${t.no}</td><td>PM${String(i + 3).padStart(2, '0')} · ${boardOf('PM' + String(i + 3).padStart(2, '0')).name}</td></tr>`; }).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, gx = 80, gy = 120, b = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: MH, title: 'Cover: P6 Mode' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every PRD row and its board' } };
const top = 300 + Math.max(MH, IH) + 400; let y = top;
for (let i = 0; i < BOARDS.length; i += 4) { const row = BOARDS.slice(i, i + 4), rh = Math.max(...row.map(x => x.h)); row.forEach((x, j) => { b[x.file] = { x: j * (Wb + gx), y, w: Wb, h: x.h, title: `${x.code} · ${x.name}`, is_interactive: true }; }); y += rh + gy; }
const notes = { 'n-start': { x: 0, y: 0, text: 'P6 Mode canvas: start here', kind: 'title1', maxW: 3360 }, 'n-boards': { x: 0, y: top - 300, text: 'Boards PM01-PM13: Before (real), After and every context', kind: 'title1', maxW: 6800 } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-07T00:00:00Z' }, title: 'Solvarium P6 Mode', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log('boards', BOARDS.length, 'stories', STORIES.length, 'out', OUT.length, 'items', TOTALS.rows, Object.keys(SIZES).length ? '(heights from renders/sizes.json)' : '(default heights: run render.mjs, then build again)');
