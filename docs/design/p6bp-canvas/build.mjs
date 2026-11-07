// Writes the P6BP canvas into project/: one board per item of the P6 Activity Details bottom panel PRD
// (docs/requirements/p6-bottom-panel.prd.md), in the Milestone feature-windows format (header, window, four aside cards, reference strip).
// Before = real capture of the dock (U05) on main (capture.mjs, :33101, 2026-11-07); After = the dock body drawn with the app's own tokens
// (styles.css :root) and the dock's own CSS (shell-bottom.css), between real chrome slices (crops.py). Story status is read from the PRD table.
// Sample project: Riverside Depot demo (synthetic), activity A7 Piling — zone A. Run: node build.mjs && node render.mjs && node build.mjs
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const R = HERE + 'project';
const APP = HERE + '../../../app/src/';
const SIZES = existsSync(HERE + 'renders/sizes.json') ? JSON.parse(readFileSync(HERE + 'renders/sizes.json', 'utf8')) : {};

// ---------------------------------------------------------------- PRD rows: id, requirement, status (rule 6: status is computed)
const PRD = readFileSync(HERE + '../../requirements/p6-bottom-panel.prd.md', 'utf8');
const ROWS = {};
for (const m of PRD.matchAll(/^\| (P6BP-\d{3}) \| [^|]* \| (P\d) \| ([^|]*) \| (\w+)(?: \([^)|]*\))? \| ([^|]*) \| ([^|]*) \|$/gm)) ROWS[m[1]] = { id: m[1], p: m[2], req: m[3].trim(), st: m[4], acc: m[5].trim(), ev: m[6].trim() };
const ST = { done: 'built', partial: 'partial', missing: 'new' };
const short = (s, n = 150) => { const t = s.replace(/`/g, ''); return t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + ' …' : t; };
// rows drawn on no board, with the reason (PRD D3: the activity-table layouts are the table above the panel, wave 7)
// PB22 (Open Layout) and PB23 (decisions, owner answers) draw some rows above 150
const DRAWN = ['P6BP-230', 'P6BP-231', 'P6BP-305', 'P6BP-220', 'P6BP-221', 'P6BP-222'];
const OUT = Object.keys(ROWS).filter(id => +id.slice(5) >= 150 && !DRAWN.includes(id));

// ---------------------------------------------------------------- CSS: board frame + app tokens + the dock's own CSS + P6BP parts
const styles = readFileSync(APP + 'styles.css', 'utf8');
const rootTokens = styles.slice(styles.indexOf(':root {'), styles.indexOf('}', styles.indexOf(':root {')) + 1);
const btnRules = styles.split('\n').filter(l => /^\.btn[ .:{]/.test(l) && !/data-tour/.test(l)).join('\n');
const CSS = String.raw`
:root{--font:var(--font-sans)}
.board{height:auto !important;min-height:1500px}
.win{width:1015px;height:auto;flex:none}
.v{height:auto}
.v.bef .cap,.cap{padding:8px 12px;font-size:12px;color:#525252;background:#FAFAFA;border-top:1px solid #E5E5E5}
.nflow{display:flex;flex-direction:column;gap:8px;padding:12px;background:#F4F5F7;border-top:1px solid #D4D4D4}
.nflow .note{position:static;max-width:none}
.refs{flex:none;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.refs h3{margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252}.refs h3 span{text-transform:none;font-weight:400;color:#737373;margin-left:8px;letter-spacing:0}
.refg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.refg figure{margin:0;display:flex;flex-direction:column;gap:6px}.refg img{width:100%;height:270px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px}.refg figcaption{font-size:12px;color:#525252}
.wst{font:600 11px/1 Inter,sans-serif;padding:3px 8px;border-radius:99px}.wst.built{background:#ECF8F0;color:#166534}.wst.partial{background:#FDF6E3;color:#854D0E}.wst.new{background:#0A7473;color:#fff}.wst.out{background:#E5E5E5;color:#404040}
/* ---- the dock, After: same frame as .ws-bottom, P6 parts inside */
.p6{position:relative;background:var(--panel);font:12px/1.35 var(--font-sans);color:var(--text);display:flex;flex-direction:column}
.p6>img{display:block}
.p6>.part,.p6>.isnew{margin:4px 3px 2px}
.p6 .ws-bp-tabs>button.t{padding:0 8px;gap:5px}
.p6 .ws-bp-tabs .grp{display:flex;align-items:center;gap:1px;height:100%;padding:0 2px}
.ti{width:13px;height:13px;flex:none}
.p6h{flex:none;display:flex;align-items:center;gap:8px;height:34px;padding:0 10px;border-bottom:1px solid var(--line);background:var(--card)}
.p6h label{font-size:11.5px;color:var(--muted)}.p6h .sp{flex:1}
.spin{display:flex;flex-direction:column;gap:1px}.spin i{width:22px;height:12px;border:1px solid var(--line-2);border-radius:3px;background:var(--surface);display:grid;place-items:center;font:8px/1 var(--font-sans);font-style:normal;color:var(--muted)}
.p6b{flex:1;min-height:0;display:flex;flex-direction:column;padding:10px 12px;gap:10px;position:relative}
.in{height:24px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--surface);padding:0 7px;display:flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap;overflow:hidden;min-width:0}
.in.num{justify-content:flex-end;font-variant-numeric:tabular-nums}
.in.ro{background:var(--card);color:var(--muted)}
.in.dd::after{content:"";margin-left:auto;border:4px solid transparent;border-top-color:var(--muted);margin-top:4px;flex:none}
.in.pk{padding-right:0}.in.pk::after{content:"…";margin-left:auto;width:22px;height:100%;border-left:1px solid var(--line-2);display:grid;place-items:center;color:var(--muted);flex:none}
.in.off,.off .in{background:var(--card);color:var(--ink-muted);border-color:var(--line)}
.in.bad{border-color:var(--bad);box-shadow:0 0 0 2px var(--bad-soft)}
.fl{display:flex;flex-direction:column;gap:3px;min-width:0}.fl>span{font-size:11px;color:var(--muted)}
.frm{display:grid;gap:10px 16px}
.c4{grid-template-columns:repeat(4,minmax(0,1fr))}.c3{grid-template-columns:repeat(3,minmax(0,1fr))}.c2{grid-template-columns:repeat(2,minmax(0,1fr))}
.kvr{display:grid;grid-template-columns:96px 1fr;gap:6px 8px;align-items:center}.kvr>span{font-size:11.5px;color:var(--muted)}
.gb6{border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);display:flex;flex-direction:column;min-width:0}
.gb6>.gt{height:26px;display:flex;align-items:center;gap:6px;padding:0 10px;border-bottom:1px solid var(--line);font-weight:600;font-size:11.5px;color:var(--text-2)}
.gb6>.gc{padding:10px;display:flex;flex-direction:column;gap:8px}
.ck6{width:13px;height:13px;border:1px solid var(--ink-line-2);border-radius:3px;background:var(--surface);display:inline-block;vertical-align:-2px;position:relative;flex:none}.ck6.on{background:var(--accent);border-color:var(--accent)}.ck6.on::after{content:"";position:absolute;left:3.5px;top:0.5px;width:3.5px;height:7px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.ck6.dis{opacity:.45}
.rd6{width:13px;height:13px;border:1px solid var(--ink-line-2);border-radius:50%;display:inline-block;vertical-align:-2px;background:var(--surface)}.rd6.on{border:4px solid var(--accent)}
.btns{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.btns .sp{flex:1}
${btnRules}
.btn.sm{padding:2px 9px;font-size:11.5px;border-radius:7px;height:24px}
.btn[aria-disabled=true]{color:var(--ink-muted);background:var(--card);border-color:var(--line)}
.p6 .ws-bp-table td{height:26px;padding:3px 8px}.p6 .ws-bp-table th{padding:5px 8px}
.p6 .ws-bp-table tr.sel td{background:var(--accent-soft)}
.p6 .ws-bp-table td.e{background:var(--surface);box-shadow:inset 0 0 0 1px var(--line-2)}
.gw6{border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);overflow:auto;flex:1;min-height:0;display:flex;flex-direction:column}
.gw6>.ws-bp-table{flex:none}
.split{display:flex;gap:0;flex:1;min-height:0}.pane{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.split>.bar6{width:7px;flex:none;cursor:col-resize;display:grid;place-items:center}.split>.bar6::after{content:"";width:2px;height:28px;border-radius:2px;background:var(--line-2)}
.ptl{font-weight:600;font-size:11.5px;color:var(--text-2);display:flex;align-items:center;gap:8px}
.memo{border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);padding:8px 10px;font-size:12px;line-height:17px;flex:1;min-height:0;overflow:hidden}
.memo.dim,.dimt{color:var(--muted)}
.post{border-bottom:1px solid var(--line);padding:6px 0;display:flex;flex-direction:column;gap:2px}.post b{font-size:11.5px}.post time{font-size:10.5px;color:var(--muted)}
.ro6{position:relative}
.ro6 .in,.ro6 .btn{background:var(--card) !important;color:var(--ink-muted) !important;border-color:var(--line) !important}
.ro6 .ck6{opacity:.45}
.vbanner{display:flex;align-items:center;gap:8px;padding:5px 10px;background:var(--warn-soft);border:1px solid var(--warn-line);border-radius:var(--radius-m);color:var(--warn-ink);font-size:11.5px}
.ebanner{display:flex;align-items:center;gap:8px;padding:5px 10px;background:var(--bad-soft);border:1px solid var(--bad-line);border-radius:var(--radius-m);color:var(--bad-ink);font-size:11.5px}
.nbanner{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--card);border:1px dashed var(--line-2);border-radius:var(--radius-m);color:var(--muted);font-size:11.5px}
.empty6{color:var(--muted);padding:14px;text-align:center;font-size:12px}
.mnu{position:absolute;z-index:6;min-width:230px;background:var(--panel);border:1px solid var(--line-2);border-radius:10px;box-shadow:0 14px 40px rgba(20,40,32,.28);padding:6px;font-size:12px}
.mnu>div{padding:6px 8px;border-radius:7px;display:flex;gap:8px;align-items:center}.mnu>div.on{background:var(--card-2)}.mnu>div .kb{margin-left:auto;font-size:10px;color:var(--muted)}.mnu hr{border:0;border-top:1px solid var(--line);margin:4px 0}
.mnu>div.dis{color:var(--ink-muted)}
.dlg{position:absolute;z-index:7;background:var(--surface);border:1px solid var(--line-2);border-radius:12px;box-shadow:var(--shadow-win-focus);display:flex;flex-direction:column;overflow:hidden}
.dlg>.dt{height:36px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-weight:600;font-size:13px}.dlg>.dt .sp{flex:1}.dlg>.dt .x{color:var(--muted)}
.dlg>.db{padding:12px;display:flex;gap:10px;flex:1;min-height:0}
.dlg>.df{display:flex;gap:6px;padding:10px 12px;border-top:1px solid var(--line);justify-content:flex-end}
.lst{border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);display:flex;flex-direction:column;min-width:0;flex:1;overflow:hidden}
.lst>.lh{height:26px;display:flex;align-items:center;padding:0 8px;background:var(--card);border-bottom:1px solid var(--line);font-size:11px;font-weight:600;color:var(--muted)}
.lst>div:not(.lh){padding:3px 8px;font-size:12px;white-space:nowrap}.lst>div.sel{background:var(--accent-soft);color:var(--accent-2);font-weight:600}.lst>div.g{font-weight:600;color:var(--text-2)}.lst>div.g::before{content:"▾ ";color:var(--muted)}.lst>div.gc::before{content:"▸ ";color:var(--muted)}.lst>div.gc{font-weight:600;color:var(--text-2)}.lst>div.i{padding-left:22px}.lst>div.na{color:var(--ink-muted)}
.mv{display:flex;flex-direction:column;gap:6px;justify-content:center}.mv i{width:30px;height:24px;border:1px solid var(--line-2);border-radius:6px;display:grid;place-items:center;font-style:normal;font-size:12px;color:var(--text-2);background:var(--surface)}
.band{background:#E7F1EF;font-weight:600}
.sbx{display:flex;align-items:center;gap:8px;padding:12px 4px 4px;height:44px;border-top:1px solid var(--line);background:var(--panel);font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden}
.olw{position:relative;width:1015px;height:634px;overflow:hidden;background:var(--panel)}.olw>img{display:block}
.scrim{position:absolute;inset:0;background:rgba(23,27,38,.30)}
.dlg.ol{position:relative;width:585px;height:560px;font:12px/1.35 var(--font-sans);color:var(--text)}
.dlg.ask{position:relative;width:350px;font:12px/1.35 var(--font-sans);color:var(--text)}
.olist{flex:1;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.olist>.olh{flex:none;height:26px;display:flex;align-items:center;padding:0 8px;background:var(--card);border-bottom:1px solid var(--line);font-size:11px;font-weight:600;color:var(--muted)}
.olist>.sc{flex:1;min-height:0;overflow:auto}
.olist .r{height:22px;display:flex;align-items:center;padding:0 8px 0 26px;font-size:12px;white-space:nowrap}
.olist .r.g{padding-left:8px;font-weight:600;color:var(--text-2);background:var(--card);border-top:1px solid var(--line)}.olist .r.g::before{content:"▾";width:14px;color:var(--muted)}.olist .r.g.shut::before{content:"▸"}
.olist .r.g .n{margin-left:auto;font-weight:400;font-size:11px;color:var(--muted)}
.olist .r.sel{background:var(--accent-soft);color:var(--accent-2);font-weight:600}
.obtn{flex:none;width:96px;display:flex;flex-direction:column;gap:6px}.obtn .btn{display:flex;justify-content:center;width:100%;box-sizing:border-box}
.decs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.dec{background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:16px 20px;display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:21px}
.dec.ans{border:2px solid #0A7473}
.dch{display:flex;gap:12px;align-items:baseline}.dch h3{margin:0;font-size:16px;line-height:22px;font-weight:600}
.dcode{flex:none;font:700 12px/1 ui-monospace,Consolas,monospace;background:#123B3A;color:#FACC15;padding:5px 8px;border-radius:6px}
.dcb{display:flex;flex-direction:column;gap:10px}.dct p{margin:0 0 6px}
.oa{background:#ECF8F0;border-left:4px solid #16A34A;padding:8px 10px;border-radius:6px}
.undo{color:#525252;font-size:13px}
.dlook{display:flex;flex-direction:column;gap:6px;background:#F4F5F7;border:1px solid #E5E5E5;border-radius:8px;padding:10px}
.bal{font:600 10.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.1em;text-transform:uppercase;color:#525252}
.ba{display:flex;gap:14px;flex-wrap:wrap}.ba>div{display:flex;flex-direction:column;gap:5px}
.crop{overflow:hidden;border:1px solid #D4D4D4;border-radius:6px;background:#fff}.crop img{display:block;max-width:none}
.mini6{background:var(--panel);border:1px solid var(--line-2);border-radius:8px;padding:8px;font:12px/1.35 var(--font-sans);color:var(--text);display:flex;flex-direction:column;gap:6px;max-width:100%;box-sizing:border-box;overflow:hidden}
.sbx>span{padding:0 10px;border-right:1px solid var(--line);height:100%;display:flex;align-items:center;gap:4px}.sbx b{color:var(--text);font-weight:600}
`;
writeFileSync(R + '/p6bp.css', readFileSync(HERE + 'base.css', 'utf8').trimEnd() + '\n/* app tokens: app/src/styles.css :root, read by build.mjs */\n' + rootTokens + '\n/* the dock: app/src/workspace/shell/shell-bottom.css, verbatim */\n' + readFileSync(APP + 'workspace/shell/shell-bottom.css', 'utf8') + '\n' + CSS);

// ---------------------------------------------------------------- page shell, markers, aside, board writer (kit copied from gds-canvas/kit.mjs)
const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="p6bp.css">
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
let NOTES = []; // notes of the view being drawn: flushed into the window's note band
const nw = (inner, style = '') => `<div class="isnew" style="${style}"><span class="newtag">NEW</span>${inner}</div>`;
const pt = (inner, e, m, style = '') => { NOTES.push(`<div class="note pn"><b>Exists:</b> ${e} · <b>Missing:</b> ${m}</div>`); return `<div class="part" style="${style}"><span class="parttag">PARTIAL</span>${inner}</div>`; };
const note = (trigger, rest) => { NOTES.push(`<div class="note"><b>${trigger}</b> ${rest}</div>`); return ''; };
const STAT = { built: 'Built', partial: 'Partial', new: 'New' };

// ---------------------------------------------------------------- the one sample project (Riverside Depot demo, synthetic): A7 Piling — zone A
const A = { id: 'A7', name: 'Piling — zone A', proj: 'Riverside Depot', wbs: 'Groundworks & foundations', cal: '5-day week', start: '09-Aug-24', finish: '21-Aug-24', dur: 9, tf: 0, ff: 0 };
const PRED = [['A4', 'Bulk excavation — zone A', 'FS', 0, 'Not Started', 'EXC Excavator'], ['A3', 'Site clearing', 'SS', 2, 'Completed', 'LAB Laborers']];
const SUCC = [['A9', 'Pile caps & beams A', 'FS', 0, 'Not Started', 'CON Concrete gang'], ['A8', 'Piling — zone B', 'FS', 0, 'Not Started', 'PIL Piling rig']];

// ---------------------------------------------------------------- dock parts
const ICO = { general: ['#0A7473', 'i'], status: ['#16A34A', '✓'], resources: ['#7C3AED', 'R'], pred: ['#2563EB', '←'], succ: ['#2563EB', '→'], codes: ['#CA8A04', '#'], disc: ['#DB2777', '"'], exp: ['#B45309', '$'], fb: ['#0891B2', 'F'], nb: ['#4B5563', 'N'], rel: ['#2563EB', '⇄'], risks: ['#DC2626', '!'], steps: ['#16A34A', '≡'], sum: ['#0A7473', 'Σ'], udf: ['#7C3AED', 'U'], docs: ['#B45309', 'D'], tasks: ['#64748B', 'T'], cmd: ['#64748B', 'C'], problems: ['#CA8A04', '!'], log: ['#4B5563', 'L'], report: ['#0A7473', 'R'], hist: ['#DC2626', '▥'] };
const ico = (k) => { const [c, t] = ICO[k]; return `<svg class="ti" viewBox="0 0 13 13" aria-hidden="true"><rect x=".5" y=".5" width="12" height="12" rx="3" fill="${c}"/><text x="6.5" y="9.6" font-size="8.5" font-weight="700" text-anchor="middle" fill="#fff" font-family="Inter,sans-serif">${t}</text></svg>`; };
const TABS = { general: 'General', status: 'Status', resources: 'Resources', pred: 'Predecessors', succ: 'Successors', codes: 'Codes', disc: 'Discussion', exp: 'Expenses', fb: 'Feedback', nb: 'Notebook', rel: 'Relationships', risks: 'Risks', steps: 'Steps', sum: 'Summary', udf: 'User Defined Fields', docs: 'WPs & Docs', tasks: 'Tasks', cmd: 'Contract Management Docs' };
const DEF = ['general', 'status', 'resources', 'pred', 'succ'];
const tab = (k, on, badge) => `<button type="button" class="t" role="tab" aria-selected="${on === k}">${ico(k)}${TABS[k]}${badge ? `<span class="bdg">${badge}</span>` : ''}</button>`;
const BADGE = { resources: 2, pred: 2, succ: 2 };
// strip: the P6 activity tabs on show, the divider, the project tabs that stay (Problems, Log, Report, Resources histogram) and More
const strip = (on, shown = DEF, mark) => { const p6 = shown.map(k => tab(k, on, BADGE[k])).join('');
  return `<div class="ws-bp-tabs" role="tablist" style="overflow:hidden">${mark ? mark(`<div class="grp">${p6}</div>`) : p6}<span class="dv" role="presentation"></span><button type="button" class="t">${ico('problems')}Problems<span class="bdg w">7</span></button><button type="button" class="t">${ico('log')}Log</button><button type="button" class="t">${ico('report')}Report</button><button type="button" class="t">${ico('hist')}Resources</button><button type="button" class="t">⋯ More</button></div>`; };
const head6 = (o = {}) => `<div class="p6h"><span class="spin" aria-label="Previous and next activity"><i>▲</i><i>▼</i></span><label>Activity</label><span class="in${o.blank ? ' off' : ''}" style="width:90px">${o.blank ? '' : o.id || A.id}</span><span class="in${o.blank ? ' off' : ''}" style="width:330px">${o.blank ? '' : o.name || A.name}</span><span class="sp"></span><label>Project</label><span class="in ro" style="width:170px">${o.blank ? '' : A.proj}</span></div>`;
const H6 = (o) => o.mark ? o.mark(head6(o)) : head6(o);
// the After window: real Gantt rows, the dock (real selection strip, drawn tabs, header and body), real status bar, then the note band
const dock = (on, body, o = {}) => { const d = `<div class="v"><img src="img/c-ctx.png" width="1015" height="176" alt="Real Gantt rows above the dock (:33101 capture, Riverside demo)"><section class="ws-bottom p6" style="height:${o.h || 470}px;flex:none"><img src="img/c-sel.png" width="1015" height="30" alt="Real selection strip of the dock: snap, maximise, float and close stay">${strip(on, o.shown, o.stripMark)}${H6(o)}<div class="p6b${o.ro ? ' ro6' : ''}">${o.ro ? '<div class="vbanner">Viewer: read only. Every box and button is disabled; nothing writes.</div>' : ''}${body}</div>${o.over || ''}</section><img src="img/c-sb.png" width="1015" height="24" alt="Real status bar">${NOTES.length ? `<div class="nflow">${NOTES.join('')}</div>` : ''}</div>`; NOTES = []; return d; };
const before = (f, what) => `<div class="v bef"><img src="img/b-${f}.jpg" width="1015" height="634" alt="Before: ${what}"><div class="cap">Before: real capture of the dock on main (:33101, Riverside demo, A7 selected), 2026-11-07. ${what}</div></div>`;
const f = (label, val, k = '', w) => `<div class="fl"${w ? ` style="grid-column:span ${w}"` : ''}><span>${label}</span><span class="in ${k}">${val}</span></div>`;
const grp = (t, inner, extra = '') => `<div class="gb6"><div class="gt">${t}${extra}</div><div class="gc">${inner}</div></div>`;
const grid = (heads, rows, o = {}) => `<div class="gw6"${o.style ? ` style="${o.style}"` : ''}><table class="ws-bp-table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r, i) => `<tr class="${o.sel === i ? 'sel' : ''}">${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}" class="ws-bp-empty">${o.empty || 'Nothing here yet.'}</td></tr>`}</tbody></table></div>`;
const btn = (t, o = {}) => `<span class="btn sm${o.pri ? ' primary' : ''}"${o.dis ? ' aria-disabled="true"' : ''}>${t}</span>`;
const btns = (...b) => `<div class="btns">${b.join('')}</div>`;
const ck = (on, dis) => `<span class="ck6${on ? ' on' : ''}${dis ? ' dis' : ''}"></span>`;
const menu = (style, items) => `<div class="mnu" style="${style}">${items.map(i => i === '-' ? '<hr>' : `<div class="${i[1] || ''}">${i[0]}${i[2] ? `<span class="kb">${i[2]}</span>` : ''}</div>`).join('')}</div>`;
const dlg = (style, title, body, foot) => `<div class="dlg" style="${style}"><div class="dt">${title}<span class="sp"></span><span class="x">✕</span></div><div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}</div>`;
const lst = (title, items, style = '') => `<div class="lst" style="${style}"><div class="lh">${title}</div>${items.map(i => Array.isArray(i) ? `<div class="${i[1]}">${i[0]}</div>` : `<div>${i}</div>`).join('')}</div>`;
const mv = `<div class="mv"><i>›</i><i>»</i><i>‹</i><i>«</i></div>`, ud = `<div class="mv"><i>▲</i><i>▼</i></div>`;
const OKF = btn('OK', { pri: true }) + btn('Cancel') + btn('Apply') + btn('Default') + btn('Help');
// the shared column chooser (P6BP-080), drawn once and used by PB03, PB06, PB07, PB08, PB12
const chooser = (title, avail, sel, o = {}) => dlg(o.style || 'left:150px;top:30px;width:700px;height:400px', title, `${lst('Available Options', avail)}${mv}${lst('Selected Options', sel)}${ud}`, OKF + btn('Edit Column...', { dis: !o.edit }));

// ---------------------------------------------------------------- aside + header + board
const SRC = 'P6BP';
const aside = (must, motion, ids, where, today) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${ids.map(id => { const r = ROWS[id], st = ST[r.st]; return `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">${SRC} ${r.p}</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${short(r.req)}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${today[id] || today._} · <b>Missing:</b> ${short(r.acc, 170)}</span>` : ''}</div>`; }).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const STORIES = [], BOARDS = [];
const REF_NOTE = 'P6 Professional 25.12, Oracle sample project, cropped, for parity only (not a skin to copy)';
function board({ code, slug, name, ext, lives, views, must, motion, ids, where, today = {}, refs = [], tier }) {
  const file = `${code}-${slug}.dc.html`, start = views.find(v => v.id !== 'before').id;
  ids.forEach(id => { if (!ROWS[id]) throw new Error(code + ': unknown PRD row ' + id); STORIES.push({ id, code, today: today[id] || today._ }); });
  const head = `<div class="hd"><div class="hdt"><span class="ey"><span class="tier">P6BP</span>${code} · ${tier ? tier : ROWS[ids[0]].p === 'P0' ? 'P0 · FRAME AND DEFAULT TABS' : ROWS[ids[0]].p === 'P1' ? 'P1 · MORE TABS' : 'P2 · LATER'}</span><h1 class="ttl">${name}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext">Lives in: ${lives}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
  const refHtml = refs.length ? `<section class="refs"><h3>Reference: the original UI <span>${REF_NOTE}</span></h3><div class="refg">${refs.map(([img, cap]) => `<figure><img src="ref/${img}.jpg" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`).join('')}</div></section>` : '';
  const body = `<div class="board"><div class="hd0">${head}</div><div class="rw"><div class="win">
${views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.id === start ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n')}
</div>${aside(must, motion, ids, where, today)}</div>${refHtml}</div>`;
  const logic = `state = { v: '${start}' };
renderVals() {
const v = this.state.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };
}`;
  const h = SIZES[file] || 2400;
  writeFileSync(`${R}/${file}`, page(`${code} ${name}`, body, logic, 1640, h));
  BOARDS.push({ file, code, name, h });
}
const V = (id, label, html) => ({ id, label, html });
const RM = '<b>Reduce Motion</b>';
const motionStd = (extra = []) => [...extra, ['Tab switch', 'body swaps in place, no slide; 0 ms'], ['Reduce Motion', 'same: nothing animates on this board']];

// ================================================================= PB01 dock frame + header + right-click menu
{
  const body = (o = {}) => `${grp('General', `<div class="frm c4">${f('Activity Type', 'Task Dependent', 'dd')}${f('Duration Type', 'Fixed Duration and Units/Time', 'dd')}${f('% Complete Type', 'Physical', 'dd')}${f('Activity Calendar', A.cal, 'pk')}</div>`)}${o.menu ? '' : ''}`;
  const markStrip = (x) => pt(x, 'five activity tabs today (Predecessors, Successors, Assignments, General, Status: BottomPanel.jsx TAB_KEY, BOTTOM_TABS in panels.js)', 'P6 captions and order, eleven more tabs, Resources in place of Assignments, the 18-id registry with ws.p6bp.tab.* in en and id');
  const markHead = (x) => pt(x, 'the selection strip shows ID and name read-only (BottomPanel.jsx ws-bp-sel)', 'Prev / Next spin buttons, editable Activity ID and Name boxes (one undo step each), read-only Project box');
  const after = () => { const html = dock('general', body() + note('Right-click anywhere on the panel', 'or press Shift+F10: Hide Detail Window, Customize Activity Details..., and on a grid tab Customize &lt;Grid&gt; Columns...') + note('Click ▲ / ▼', 'to select the previous / next activity in the table\'s visible order; the table scrolls to it and the panel follows.') + note('Drag the grip', 'on the dock\'s top edge: it snaps at 25 / 50 / 75 % as today; arrow keys move between tabs.'), { stripMark: markStrip, mark: markHead, over: nw(menu('left:0;top:0;position:static', [['Hide Detail Window'], ['Customize Activity Details...', 'on'], '-', ['Customize Predecessor Columns...', 'dis']]), 'position:absolute;left:300px;top:150px;z-index:6') }); return html; };
  const viewer = () => dock('general', body(), { ro: true });
  const nosel = () => dock('general', `${grp('General', `<div class="frm c4 off">${f('Activity Type', '', 'dd off')}${f('Duration Type', '', 'dd off')}${f('% Complete Type', '', 'dd off')}${f('Activity Calendar', '', 'pk off')}</div>`)}<div class="nbanner">No activity selected: every field is blank and disabled (P6 behaviour), not an empty message.</div>`, { blank: true });
  board({ code: 'PB01', slug: 'dock-frame', name: 'Dock frame: P6 tabs, header, right-click menu',
    ext: 'U05 bottom dock (BottomPanel.jsx): the activity tabs become the P6 tabs (D1)', lives: 'Gantt and every main view: Ctrl+J or the rail\'s activity-details slot opens the dock under the table',
    views: [V('before', 'Before', before('general', 'Five activity tabs (Predecessors, Successors, Assignments, General, Status) then the project tabs; the selection strip shows A7 read-only.')), V('after', 'After', after()), V('viewer', 'Viewer', viewer()), V('nosel', 'No selection', nosel())],
    must: ['Tab strip starts with the P6 Display Tabs in P6 order, then a divider, then the project tabs (Problems, Log, Report, Resources) and More', 'Header row on every activity tab: ▲ / ▼, Activity ID box, Activity Name box, read-only Project box', 'Right-click on the panel: Hide Detail Window, Customize Activity Details..., plus Customize &lt;Grid&gt; Columns... on a grid tab', 'Snap, maximise, float and close in the selection strip stay (no control removed)', 'Viewer role: every editor disabled; no selection: fields blank and disabled', 'Old stored tab ids (pred, succ, assign, general, status) open the matching new tab'],
    motion: motionStd([['Prev / Next', 'selection moves at once; the table scrolls the row into view, smooth 160 ms ease-out'], ['Context menu', 'fades in 120 ms, no scale']]),
    ids: ['P6BP-001', 'P6BP-005', 'P6BP-006', 'P6BP-007', 'P6BP-009', 'P6BP-010', 'P6BP-011'],
    today: { _: 'U05 dock, BottomPanel.jsx', 'P6BP-005': 'right-click on the strip opens More (BottomPanel.jsx onContextMenu)', 'P6BP-006': 'selection strip shows ID and name read-only', 'P6BP-007': 'panels.js bottomOf validates stored tabs', 'P6BP-009': 'lag inputs disabled for viewers (BottomBody.jsx Links ro)', 'P6BP-010': 'outer grip with 25/50/75 % snaps (ws-bp-grip)', 'P6BP-011': 'tabs follow the row; ws.bp.* strings in en and id' },
    where: '<span><b>Shell:</b> app/src/workspace/shell/BottomPanel.jsx (dock), BottomBody.jsx (bodies), keys.js (Ctrl+J, Alt+Shift+letters)</span><span><b>State:</b> app/src/workspace/logic/panels.js DEFAULTS.bottom, bottomOf (alias map for the old ids)</span><span><b>Open question (owner):</b> two tabs named Resources (the P6 assignments tab and today\'s histogram tab after the divider); the PRD keeps both labels.</span>',
    refs: [['PB01-1', 'P6 header row: spin buttons, Activity ID, Name, Project, tab strip'], ['PB01-2', 'P6 right-click menu on the panel (seen on Codes): Hide Detail Window, Customize Activity Details...'], ['PB01-3', 'P6 panel with the General tab, full width under the table']] });
}

// ================================================================= PB02 Customize Activity Details dialog
{
  const avail = ['Codes', 'Discussion', 'Expenses', 'Feedback', 'Notebook', 'Relationships', 'Risks', 'Steps', 'Summary', 'User Defined Fields', 'WPs & Docs', ['Tasks (not connected)', 'na'], ['Contract Management Docs (not connected)', 'na']];
  const after = (sel) => dock('general', grp('General', `<div class="frm c4">${f('Activity Type', 'Task Dependent', 'dd')}${f('Duration Type', 'Fixed Duration and Units/Time', 'dd')}${f('% Complete Type', 'Physical', 'dd')}${f('Activity Calendar', A.cal, 'pk')}</div>`) + note('Select a tab and press ›', '(or Enter on the list item) to move it to Display Tabs; » moves all. ▲ / ▼ set the strip order.') + note('Apply', 'changes the strip without closing; Cancel after Apply keeps the applied set; Esc cancels.') + note('Default', 'restores the P6 set: General, Status, Resources, Predecessors, Successors, opening on General.'),
    { h: 520, over: pt(dlg('position:static;width:620px;height:360px', 'Customize Activity Details', `${lst('Available Tabs', sel ? avail.filter(x => x !== 'Codes') : avail)}${mv}${lst('Display Tabs', sel ? ['General', 'Status', 'Resources', 'Predecessors', 'Successors', ['Codes', 'sel']] : ['General', 'Status', 'Resources', 'Predecessors', 'Successors'])}${ud}`, OKF), 'More > Customise tick list of today\'s 12 tabs (BottomPanel.jsx bp-menu-custom)', 'two-list dialog with order, Apply, Cancel after Apply, Default to the P6 set', 'position:absolute;left:190px;top:60px;z-index:7'), shown: sel ? [...DEF, 'codes'] : DEF });
  const all = dock('general', grp('General', `<div class="frm c4">${f('Activity Type', 'Task Dependent', 'dd')}${f('Duration Type', 'Fixed Duration and Units/Time', 'dd')}${f('% Complete Type', 'Physical', 'dd')}${f('Activity Calendar', A.cal, 'pk')}</div>`) + note('With all sixteen tabs on', 'the strip scrolls sideways; tabs that do not fit are listed in More under its divider, as today.'), { shown: ['general', 'status', 'resources', 'pred', 'succ', 'codes', 'disc', 'exp', 'fb', 'nb', 'rel', 'risks', 'steps', 'sum', 'udf', 'docs'], stripMark: (x) => nw(x) });
  board({ code: 'PB02', slug: 'customize-details', name: 'Customize Activity Details dialog',
    ext: 'Dock More menu > Customise (tick list of today\'s tabs, BottomPanel.jsx bp-menu-custom)', lives: 'Right-click on the dock > Customize Activity Details...',
    views: [V('before', 'Before', before('menu', 'Right-click on the strip opens More with Customise: a tick list of today\'s 12 tabs, follow row / cursor, reset.')), V('after', 'After', after(false)), V('moved', 'Codes added', after(true)), V('all', 'All 16 tabs', all)],
    must: ['Two lists: Available Tabs and Display Tabs, with › » ‹ « between them and ▲ ▼ to order Display Tabs', 'Buttons OK, Cancel, Apply, Default, Help', 'Default = General, Status, Resources, Predecessors, Successors, General active', 'Tasks and Contract Management Docs listed, off by default, marked not connected', 'Display Tabs order is the strip order', 'Keyboard: Enter moves the focused item, Esc cancels'],
    motion: [['Open', 'dialog fades in 140 ms, scale .98 to 1, ease-out'], ['Move', 'the item appears in the other list at once, focus follows it'], ['Reduce Motion', 'fade only, no scale']],
    ids: ['P6BP-002', 'P6BP-003', 'P6BP-004'],
    today: { _: 'More > Customise tick list in BottomPanel.jsx; DEFAULTS.bottom in panels.js', 'P6BP-002': 'Reset dock restores today\'s default (closed, Report)' },
    where: '<span><b>Dialog:</b> new, opened from the dock\'s right-click menu; tab ids from the 18-id registry (P6BP-001)</span><span><b>State:</b> panels.js bottom.hidden + order, stored per user</span><span><b>Decided (D4):</b> existing users keep today\'s first-open tab; Default gives the P6 set.</span>',
    refs: [['PB02-1', 'P6 Customize Activity Details: Available Tabs, Display Tabs, move and order buttons, OK Cancel Apply Default Help']] });
}

// ================================================================= PB03 column chooser (shared)
{
  const predAvail = [['General', 'g'], ['Driving', 'i'], ['Critical', 'i'], ['Predecessor Details', 'i'], ['Project ID', 'i'], ['WBS', 'i'], ['Dates', 'gc'], ['Durations', 'gc'], ['Multiple Float Paths', 'g'], ['Relationship Early Finish', 'i'], ['Relationship Early Start', 'i'], ['Relationship Free Float', 'i sel'], ['Relationship Total Float', 'i'], ['Percent Completes', 'g'], ['Duration % Complete', 'i']];
  const predSel = ['Activity ID', 'Activity Name', 'Relationship Type', 'Lag', 'Activity Status', 'Primary Resource'];
  const v = (title, av, sel, edit, extra = '') => dock('pred', grid(['Activity ID', 'Activity Name', 'Relationship Type', 'Lag', 'Activity Status', 'Primary Resource'], PRED, { style: 'flex:none' }) + extra, { h: 520, over: nw(chooser(title, av, sel, { edit, style: 'position:static;width:720px;height:390px' }), 'position:absolute;left:140px;top:50px;z-index:7') });
  const after = v('Customize Predecessor Columns', predAvail, predSel, false, note('Pick a group\'s field and press ›', 'to add it; Relationship Free Float then shows its values in the grid. Groups fold with ▸ / ▾.') + note('Default', 'restores the grid\'s P6 default columns; the choice is stored per user and per grid, like the dock state.') + note('Edit Column...', 'stays greyed where P6 greys it (Predecessors) and is live where P6 enables it (Successors).'));
  const succ = v('Customize Successor Columns', [['Dates', 'gc'], ['Durations', 'gc'], ['General', 'gc'], ['Multiple Float Paths', 'gc'], ['Percent Completes', 'gc']], ['Activity ID', 'Activity Name', 'Relationship Type', 'Lag', 'Activity Status', 'Resource Name'], true);
  const na = v('Customize Predecessor Columns', [['General', 'g'], ['Driving', 'i'], ['Project ID', 'i'], ['Multiple Float Paths', 'g'], ['Relationship Successor Free Float (not available)', 'i na']], predSel, false, '<div class="nbanner">Fields Solvarium cannot fill are greyed with "not available" and listed in the handoff (P6BP-081). The catalogue file is still to come.</div>');
  board({ code: 'PB03', slug: 'column-chooser', name: 'Column chooser (one dialog for every grid)',
    ext: 'New: today\'s dock grids have fixed columns', lives: 'Right-click on a grid tab > Customize &lt;Grid&gt; Columns... (Predecessor, Successor, Resource, Expense, Steps, Document Assignment, Risk, Contract Management, Task)',
    views: [V('before', 'Before', before('pred', 'Predecessors grid with fixed columns (ID, Activity, Type, Lag, Start, Finish, Total float, Status); no column menu.')), V('after', 'After', after), V('succ', 'Successors', succ), V('na', 'Not available', na)],
    must: ['Available Options grouped and collapsible; Selected Options in grid order', '› » ‹ « and ▲ ▼; OK, Cancel, Apply, Default, Edit Column..., Help', 'Lists come from the grid\'s catalogue (column-catalog.json)', 'Default restores the P6 default columns of that grid', 'Choice stored per user and per grid', 'Fields Solvarium cannot fill are shown greyed as not available'],
    motion: [['Open', 'fade 140 ms, scale .98 to 1'], ['Group fold', 'rows collapse at once, no height animation'], ['Reduce Motion', 'fade only']],
    ids: ['P6BP-080', 'P6BP-081'],
    where: '<span><b>Dialog:</b> one new shared component, opened from every grid tab\'s right-click menu</span><span><b>Data:</b> evidence/column-catalog.json from the P6 workspace (P6BP-081 waits for it)</span>',
    refs: [['PB03-1', 'P6 Customize Predecessor Columns: groups, Edit Column... greyed'], ['PB03-2', 'P6 Customize Successor Columns: groups collapsed, Edit Column... enabled'], ['PB03-3', 'P6 Customize Expense Columns: Costs, General and Units groups']] });
}

// ================================================================= PB04 General
{
  const gen = (o = {}) => { const ms = o.ms, x = o.wbs ? ' off' : ''; const v = (s) => (o.wbs ? '' : s);
    const top = `<div class="frm c4">${nw(f('Activity Type', v(ms ? 'Finish Milestone' : 'Task Dependent'), 'dd' + x))}${nw(f('Duration Type', v('Fixed Duration and Units/Time') + (o.wbs ? '' : ' <span class="dimt" style="font-size:10.5px">stored, not scheduled</span>'), 'dd' + (ms || o.wbs ? ' off' : '')))}${nw(f('% Complete Type', v('Physical'), 'dd' + x))}${pt(f('Activity Calendar', v('▦ ' + A.cal), 'pk' + x), 'inspector calendar select (InspectorBody.jsx)', '"..." picker in the panel, one undo step, CPM re-solves')}</div>`;
    const bot = `<div class="frm c3">${pt(f('WBS', v('▤ ' + A.wbs), 'pk' + x), 'WBS shown read-only on today\'s General tab', '"..." WBS tree picker that moves the activity')}${pt(f('Responsible Manager', v('Site manager'), 'ro' + x), 'phase manager value (F01 mgr)', 'OBS name from the import (obs_id kept, P6BP-149), read-only box')}${nw(f('Primary Resource', v(ms ? '' : '◉ PIL Piling rig'), 'pk' + (ms || o.wbs ? ' off' : '')))}</div>`;
    return grp('General', top + bot) + (ms ? '<div class="nbanner">Milestone: Duration Type disabled, no primary resource (P6BP-027).</div>' : '') + (o.wbs ? '<div class="nbanner">WBS band selected (Groundworks & foundations): header blank, every field and button greyed and disabled; nothing writes.</div>' : ''); };
  board({ code: 'PB04', slug: 'general', name: 'General tab',
    ext: 'Dock General tab (BottomBody.jsx General: six read-only key-values)', lives: 'Dock > General (P6 default tab, opens first after Customize > Default)',
    views: [V('before', 'Before', before('general', 'General is six read-only lines: Activity, Duration, Calendar, WBS, Type (task or milestone), Constraint.')),
      V('after', 'Task', dock('general', gen() + note('Pick Finish Milestone', 'in Activity Type: duration becomes 0, Duration Type greys out, Primary Resource empties; one undo step.') + note('Click "..." on Activity Calendar', 'to open the project calendar list; picking one commits and CPM re-solves.') + note('Click "..." on Primary Resource', 'to pick among the activity\'s assignments; it ticks Primary on that row in Resources.'))),
      V('ms', 'Milestone', dock('general', gen({ ms: true }), { id: 'A20', name: 'Handover milestone' })), V('wbs', 'WBS row', dock('general', gen({ wbs: true }), { blank: true })), V('viewer', 'Viewer', dock('general', gen(), { ro: true }))],
    must: ['Seven fields in P6 order: Activity Type, Duration Type, % Complete Type, Activity Calendar (…), WBS (…), Responsible Manager (read-only), Primary Resource (…)', 'Enums exactly as P6: six activity types, four duration types, four % complete types', 'Duration Type carries "stored, not scheduled" (D6)', 'Milestone: Duration Type disabled, Primary Resource empty', 'WBS band or no selection: every field blank and disabled', 'Each edit is one undo step through editActivity then api.commit (D5)'],
    motion: motionStd([['Dropdown', 'list opens 120 ms fade; picking closes at once']]),
    ids: ['P6BP-020', 'P6BP-021', 'P6BP-022', 'P6BP-023', 'P6BP-024', 'P6BP-025', 'P6BP-026', 'P6BP-027', 'P6BP-008', 'P6BP-140', 'P6BP-149'],
    today: { _: 'dock General tab and the Inspector General section', 'P6BP-023': 'inspector calendar select', 'P6BP-024': 'WBS shown read-only', 'P6BP-025': 'F01 mgr on the phase', 'P6BP-027': 'type word task / milestone in BottomBody.jsx General', 'P6BP-140': 'XER import keeps task_type on the stripped p6 bag only' },
    where: '<span><b>Body:</b> BottomBody.jsx General, reusing InspectorBody.jsx fields and inspectorDetail.js (D1)</span><span><b>Data:</b> p6Type, durType, pctType on the activity (P6BP-140); io XER / P6 XML import and export</span>',
    refs: [['PB04-1', 'P6 General on a task: seven fields, three dropdowns, three pickers'], ['PB04-2', 'P6 General on a start milestone: Duration Type greyed, Primary Resource empty'], ['PB04-3', 'P6 General on a WBS band: every field blank and greyed']] });
}

// ================================================================= PB05 Status
{
  const st = (o = {}) => { const s = o.started, ms = o.ms, w = o.wbs, v = (x) => (w ? '' : x), off = w ? ' off' : '';
    const dur = grp('Duration', `<div class="kvr"><span>Original</span><span class="in num${off}">${v(ms ? 0 : A.dur)}</span><span>Actual</span><span class="in num ro${off}">${v(ms ? 0 : s ? 3 : 0)}</span><span>Remaining</span><span class="in num${off}">${v(ms ? 0 : s ? 6 : A.dur)}</span><span>At Complete</span><span class="in num ro${off}">${v(ms ? 0 : A.dur)}</span></div><div class="kvr" style="border-top:1px solid var(--line);padding-top:8px"><span>Total Float</span><span class="in num ro${off}">${v(ms ? '' : A.tf)}</span><span>Free Float</span><span class="in num ro${off}">${v(ms ? '' : A.ff)}</span></div>`);
    const stat = grp('Status', `<div class="kvr"><span><label>${ck(s, w)} Started</label></span><span class="in pk${off}${o.err ? '' : ''}">${v(s ? '12-Aug-24' : A.start)}</span><span><label>${ck(o.err, w)} Finished</label></span><span class="in pk${off}${o.err ? ' bad' : ''}">${v(o.err ? '08-Aug-24' : A.finish)}</span><span>Exp Finish</span>${nw(`<span class="in pk${off}">${v(s ? '23-Aug-24' : '')}</span>`)}<span>${o.pct || 'Physical %'}</span><span class="in num${off}">${v(s ? '35%' : '0%')}</span><span>Suspend</span>${nw(`<span class="in pk${s && !w ? '' : ' off'}">${s && o.susp ? '14-Aug-24' : ''}</span>`)}<span>Resume</span><span class="in pk${s && !w ? '' : ' off'}">${s && o.susp ? '16-Aug-24' : ''}</span></div>${o.err ? '<div class="ebanner">Finish date 08-Aug-24 is before the start 12-Aug-24. Pick a later date.</div>' : ''}${!w ? '<span class="dimt" style="font-size:10.5px">Exp Finish, Suspend and Resume: stored, not scheduled (D6)</span>' : ''}`);
    const cstr = grp('Constraints', `<div class="kvr"><span>Primary</span><span class="in dd${off}">${v(o.cstr ? 'Start On or After' : '&lt; None &gt;')}</span><span>Date</span><span class="in pk${o.cstr ? '' : ' off'}">${o.cstr ? '09-Aug-24' : ''}</span><span>Secondary</span><span class="in dd${o.cstr ? '' : ' off'}">${o.cstr ? '&lt; None &gt;' : ''}</span><span>Date</span><span class="in pk off"></span></div>`);
    const units = nw(grp(`Labor Units ▾`, `<div class="kvr"><span>Budgeted</span><span class="in num${off}">${v(ms ? 0 : 18)}</span><span>Actual</span><span class="in num ro${off}">${v(ms ? 0 : s ? 6 : 0)}</span><span>Remaining</span><span class="in num${off}">${v(ms ? 0 : s ? 12 : 18)}</span><span>At Complete</span><span class="in num ro${off}">${v(ms ? 0 : 18)}</span></div>`));
    return `<div style="display:grid;grid-template-columns:1fr 1.25fr 1fr 1fr;gap:10px;align-items:start">${pt(dur, 'Original duration in the dock and Inspector; TF and FF in the Inspector', 'Remaining and At Complete boxes, one undo step each')}${pt(stat, 'progress fields in the Inspector Status section', 'Started / Finished tick boxes with dates, Exp Finish, Suspend / Resume')}${pt(cstr, 'constraint select in the Inspector (a.cstr)', 'the ten P6 values, secondary constraint (a.cstr2), date greyed for None / ALAP')}${units}</div>${o.menu ? menu('position:absolute;left:770px;top:38px', [['✓ Labor Units', 'on'], ['Nonlabor Units'], ['Labor Cost'], ['Nonlabor Cost'], ['Material Cost']]) : ''}${ms ? '<div class="nbanner">Milestone: durations and units 0, float blank (P6BP-040).</div>' : ''}${w ? '<div class="nbanner">WBS band selected: every box blank and disabled, Started / Finished disabled.</div>' : ''}`; };
  board({ code: 'PB05', slug: 'status', name: 'Status tab (with the Labor Units header menu)',
    ext: 'Dock Status tab (BottomBody.jsx Status: % complete, state, dates, float, read-only)', lives: 'Dock > Status',
    views: [V('before', 'Before', before('status', 'Status shows % complete, state, early / late dates and floats, read-only.')),
      V('after', 'Not started', dock('status', st({ menu: true }) + note('Click the Labor Units header', 'to switch the four values to Nonlabor Units, Labor Cost, Nonlabor Cost or Material Cost; the choice is remembered per user.') + note('Tick Started', 'to set the actual start to the shown date; status becomes In Progress, CPM re-solves, one undo step. Untick clears it.') + note('Suspend and Resume', 'are greyed until the activity has started.'))),
      V('started', 'Started', dock('status', st({ started: true, susp: true, cstr: true }))), V('error', 'Error', dock('status', st({ started: true, err: true }))), V('ms', 'Milestone', dock('status', st({ ms: true }), { id: 'A20', name: 'Handover milestone' })), V('wbs', 'WBS row', dock('status', st({ wbs: true }), { blank: true }))],
    must: ['Four group boxes: Duration (Original, Actual, Remaining, At Complete + Total / Free Float), Status, Constraints, Labor Units', 'Started / Finished tick boxes write actual dates; Finished before Started is refused with a message', 'Physical % label follows % Complete Type (Duration % / Units %)', 'Constraint list has the ten P6 values; Date greyed for None and As Late As Possible; Secondary greyed while Primary is None', 'Labor Units header is a menu of five measures', 'Milestone: zeros and blank float; WBS row: all blank and disabled'],
    motion: motionStd([['Units menu', 'opens 120 ms fade under the header; values swap at once']]),
    ids: ['P6BP-030', 'P6BP-031', 'P6BP-032', 'P6BP-033', 'P6BP-034', 'P6BP-035', 'P6BP-036', 'P6BP-037', 'P6BP-038', 'P6BP-039', 'P6BP-040', 'P6BP-143'],
    today: { _: 'dock Status tab and Inspector Status section (read-only floats, progress)', 'P6BP-035': 'phys kept on the stripped p6 bag only; Gantt progress field phys', 'P6BP-037': 'importer maps P6 constraints onto a.cstr', 'P6BP-038': 'a.cstr2 imported, not editable', 'P6BP-040': 'milestone shows 0 d' },
    where: '<span><b>Body:</b> BottomBody.jsx Status, sharing inspectorDetail.js progress editors</span><span><b>Data:</b> expFinish, suspendDay, resumeDay on the activity (P6BP-143); engine.js does not read them (D6)</span>',
    refs: [['PB05-1', 'P6 Status on a task: four group boxes, Suspend / Resume greyed'], ['PB05-2', 'P6 Status on a milestone: zeros, float blank'], ['PB05-3', 'P6 Status on a WBS band: all greyed (same capture as General in the evidence)']] });
}

// ================================================================= PB06 Resources + Assign Resources window
{
  const H = ['Resource ID Name', 'Primary', 'Resource Type', 'Units / Time', 'Original Lag', 'Start', 'Finish', 'Budgeted Units', 'Actual Regular Units', 'Remaining Early Units', 'Role'];
  const rows = [['PIL Piling rig', ck(true), 'Nonlabor', '1/d', 0, A.start, A.finish, 9, 0, 9, '—'], ['LAB Laborers', ck(false), 'Labor', '2/d', 0, A.start, A.finish, 18, 0, 18, 'Ground crew'], ['LAB Laborers', ck(false), 'Labor', '1/d', 2, '13-Aug-24', A.finish, 7, 0, 7, 'Banksman']];
  const g = (sel) => nw(grid(H, rows, { sel }));
  const b = (sel) => pt(btns(btn('Add Resource'), btn('Add Role'), btn('Assign by Role'), btn('Remove', { dis: sel == null })), 'Inspector Edit resources adds or removes a resource on a.req', 'Add Role, Assign by Role, Remove of one assignment row, Assign Resources window', 'padding:3px');
  const asg = dlg('position:static;width:330px;height:330px', 'Assign Resources', `<div style="display:flex;flex-direction:column;gap:6px;flex:1;min-width:0"><span class="dimt">▾ Display: Current Project's Resources</span><span class="in">Search: pil</span>${lst('Resource ID · Resource Name', ['EXC · Excavator', ['PIL · Piling rig', 'sel'], 'LAB · Laborers', 'CON · Concrete gang', 'STL · Steel erectors'])}</div><div class="mv"><i title="Assign">+</i><i title="Remove">−</i><i title="Replace">⇄</i><i title="Close">✕</i></div>`);
  board({ code: 'PB06', slug: 'resources', name: 'Resources tab and Assign Resources window',
    ext: 'Dock Assignments tab (BottomBody.jsx Assignments: one summed row per resource + usage chart)', lives: 'Dock > Resources (replaces Assignments; stored id assign opens it)',
    views: [V('before', 'Before', before('assign', 'Assignments: one summed row per resource (demand, limit, peak, over-capacity days, window) and a usage chart.')),
      V('after', 'After', dock('resources', g(1) + b(1) + note('Tick Primary', 'on one row: the other rows untick and General > Primary Resource shows it.') + note('Edit Units / Time', 'in the grid (8/d style); the histogram follows after the commit; one undo step.') + note('Right-click the grid', 'for Customize Resource Columns... (PB03); editors per column: text, picker, date, combo, check box.'), { h: 500 })),
      V('assign', 'Assign window', dock('resources', g(null) + b(null) + note('Add Resource', 'opens the floating Assign Resources window: search filters by ID and name; + assigns at 1 unit/d; one undo step per assign.'), { h: 500, over: nw(asg, 'position:absolute;left:600px;top:40px;z-index:7') })),
      V('empty', 'Empty', dock('resources', grid(H, [], { empty: 'No resources assigned. Add Resource or Add Role.' }) + btns(btn('Add Resource'), btn('Add Role'), btn('Assign by Role', { dis: true }), btn('Remove', { dis: true })), { id: 'A20', name: 'Handover milestone' })),
      V('viewer', 'Viewer', dock('resources', g(null) + b(null), { ro: true }))],
    must: ['One row per assignment, not one per resource (two rows for LAB here)', 'Eleven default columns in P6 order, Resource ID Name first, Role last', 'Primary is a single choice per activity', 'Add Resource, Add Role, Assign by Role, Remove; Remove greyed until a row is picked', 'Assign Resources window: Display menu, Search, ID / Name list, assign / remove / replace / close', 'Engine view a.req stays the sum of the rows, so the schedule does not change (43 / 227)'],
    motion: motionStd([['Assign window', 'floats in 140 ms fade; stays open while you assign']]),
    ids: ['P6BP-045', 'P6BP-046', 'P6BP-047', 'P6BP-048', 'P6BP-049', 'P6BP-050', 'P6BP-051', 'P6BP-052', 'P6BP-053', 'P6BP-054', 'P6BP-055', 'P6BP-056', 'P6BP-057', 'P6BP-058', 'P6BP-059', 'P6BP-141', 'P6BP-144'],
    today: { _: 'dock Assignments tab (summed per resource)', 'P6BP-055': 'Inspector Edit resources section adds a resource to a.req', 'P6BP-058': 'Inspector Edit resources removes one from a.req', 'P6BP-141': 'TASKRSRC rows summed into a.req on import' },
    where: '<span><b>Body:</b> BottomBody.jsx Assignments becomes Resources; the usage chart moves under the grid or to the Resources histogram tab</span><span><b>Data:</b> a.asg[] per TASKRSRC row (P6BP-141), project roles (P6BP-144); a.req derived</span>',
    refs: [['PB06-1', 'P6 Resources grid: two assignment rows of one resource, eleven columns'], ['PB06-2', 'P6 Assign Resources window: Display menu, Search, ID / Name list, icon buttons']] });
}

// ================================================================= PB07 Predecessors + Assign Predecessors window
{
  const H = ['Activity ID', 'Activity Name', 'Relationship Type', 'Lag', 'Activity Status', 'Primary Resource'];
  const rows = (s) => PRED.map((r, i) => [r[0], r[1], i === s ? '<span class="in dd" style="width:64px">FS</span>' : r[2], r[3], r[4], r[5]]);
  const asg = dlg('position:static;width:340px;height:330px', 'Assign Predecessors', `<div style="display:flex;flex-direction:column;gap:6px;flex:1;min-width:0"><span class="dimt">▾ Display: All Activities</span><span class="in">Search</span>${lst('Activity ID · Activity Name', [['Riverside Depot — new build', 'g'], ['Set-up & enabling', 'g'], ['A1 · Notice to proceed', 'i'], ['A2 · Mobilise & site setup', 'i sel'], ['Groundworks & foundations', 'g'], ['A4 · Bulk excavation — zone A', 'i']])}</div><div class="mv"><i>+</i><i>−</i><i>✕</i></div>`);
  board({ code: 'PB07', slug: 'predecessors', name: 'Predecessors tab and Assign Predecessors window',
    ext: 'Dock Predecessors tab (BottomBody.jsx Links preds: ID, activity, type, editable lag, dates, float, status + logic sketch)', lives: 'Dock > Predecessors',
    views: [V('before', 'Before', before('pred', 'Predecessors: one row per link with an editable lag, dates, float, status, and the logic sketch on the right.')),
      V('after', 'After', dock('pred', pt(grid(H, rows(0), { sel: 0 }), 'Links grid with editable lag and the driving dot (BottomBody.jsx Links)', 'P6 default columns (Status words, Primary Resource), type combo in the grid, sorted by ID') + btns(btn('Assign'), btn('Remove'), btn('GoTo')) + note('Change FS to SS', 'in the grid\'s combo: one undo step, CPM re-solves.') + note('GoTo', 'selects the linked activity in the table; the panel then shows its predecessors.') + note('Driving and Critical', 'are optional Yes/No columns from the chooser (PB03), computed from the CPM result.'))),
      V('assign', 'Assign window', dock('pred', grid(H, rows(-1)) + btns(btn('Assign'), btn('Remove', { dis: true }), btn('GoTo', { dis: true })) + note('Assign', 'opens the floating window grouped by WBS bands; + adds an FS 0 link.'), { over: nw(asg, 'position:absolute;left:600px;top:40px;z-index:7') })),
      V('error', 'Loop refused', dock('pred', grid(H, rows(-1)) + '<div class="ebanner">A9 Pile caps &amp; beams A cannot be a predecessor of A7: it would make a loop (A7 → A9 → A7). Nothing was changed.</div>' + btns(btn('Assign'), btn('Remove', { dis: true }), btn('GoTo', { dis: true })))),
      V('empty', 'Empty', dock('pred', grid(H, [], { empty: 'No predecessors. Assign one, or this activity starts at the project start.' }) + btns(btn('Assign'), btn('Remove', { dis: true }), btn('GoTo', { dis: true })), { id: 'A1', name: 'Notice to proceed' }))],
    must: ['Six default columns: Activity ID, Activity Name, Relationship Type, Lag, Activity Status, Primary Resource; sorted by ID', 'Type is a combo (FS SS FF SF) and Lag a box, in the grid', 'Assign, Remove, GoTo; Remove and GoTo greyed until a row is picked', 'Assign window grouped by WBS bands with Search', 'A link that makes a loop is refused with a message, nothing changes', 'Start, Finish and Float leave the default set but stay in the chooser'],
    motion: motionStd([['GoTo', 'table scrolls to the row, 160 ms ease-out; panel swaps at once']]),
    ids: ['P6BP-060', 'P6BP-061', 'P6BP-062', 'P6BP-063', 'P6BP-064', 'P6BP-065', 'P6BP-066', 'P6BP-148'],
    today: { _: 'dock Predecessors tab (BottomBody.jsx Links)', 'P6BP-061': 'lag editable in the grid; type only in the link editor', 'P6BP-064': 'row click selects the linked activity', 'P6BP-065': 'driving dot on the row', 'P6BP-148': 'driving computed for the dot, critical on the Gantt' },
    where: '<span><b>Body:</b> BottomBody.jsx Links (kind preds); logic sketch moves behind a fold, not removed</span><span><b>Writes:</b> link editor validation (loop refusal) reused; editActivity then api.commit</span>',
    refs: [['PB07-1', 'P6 Predecessors after GoTo: six columns, Assign Remove GoTo'], ['PB07-2', 'P6 Assign Predecessors window: WBS bands, Search'], ['PB07-3', 'P6 Customize Predecessor Columns']] });
}

// ================================================================= PB08 Successors
{
  const H = ['Activity ID', 'Activity Name', 'Relationship Type', 'Lag', 'Activity Status', 'Resource Name'];
  board({ code: 'PB08', slug: 'successors', name: 'Successors tab',
    ext: 'Dock Successors tab (BottomBody.jsx Links succs)', lives: 'Dock > Successors',
    views: [V('before', 'Before', before('succ', 'Successors: same grid as Predecessors with the logic sketch.')),
      V('after', 'After', dock('succ', pt(grid(H.slice(0, 5).concat([nw('<span style="padding:0 4px">Resource Name</span>', 'display:inline-block')]), SUCC, { sel: 0 }), 'Links grid (BottomBody.jsx Links succs)', 'P6 default columns, the Resource Name column, type combo') + btns(btn('Assign'), btn('Remove'), btn('GoTo')) + note('Resource Name', 'shows the successor\'s primary resource, else its first one.') + note('Right-click', 'for Customize Successor Columns...; Edit Column... is enabled here, as in P6.'))),
      V('empty', 'Empty', dock('succ', grid(H, [], { empty: 'No successors. This activity is an open end (Problems lists it).' }) + btns(btn('Assign'), btn('Remove', { dis: true }), btn('GoTo', { dis: true })), { id: 'A30', name: 'Handover' })),
      V('viewer', 'Viewer', dock('succ', grid(H, SUCC) + btns(btn('Assign'), btn('Remove'), btn('GoTo')), { ro: true }))],
    must: ['Same grid as Predecessors with Resource Name in place of Primary Resource', 'Assign, Remove, GoTo on the successor side', 'Customize Successor Columns with groups Dates, Durations, General, Multiple Float Paths, Percent Completes', 'Empty state names the open end', 'Viewer: grid read-only, buttons disabled'],
    motion: motionStd(),
    ids: ['P6BP-067', 'P6BP-068', 'P6BP-069', 'P6BP-070'],
    today: { _: 'dock Successors tab (BottomBody.jsx Links)', 'P6BP-069': 'row click selects the successor; no Assign / Remove in the dock' },
    where: '<span><b>Body:</b> BottomBody.jsx Links (kind succs)</span>',
    refs: [['PB08-1', 'P6 Successors: Resource Name column'], ['PB08-2', 'P6 Customize Successor Columns: Edit Column... enabled']] });
}

// ================================================================= PB09 Relationships
{
  const H = ['Project ID', 'WBS', 'Activity ID', 'Activity Name', 'Type', 'Lag', 'Status', 'Primary Resource'];
  const r = (x) => ['RD-01', 'Groundworks', x[0], x[1], x[2], x[3], x[4], x[5]];
  const two = (ro) => `<div class="split">${nw(`<div class="pane" style="padding:6px"><span class="ptl">Predecessors</span>${grid(H, PRED.map(r), { sel: 0 })}${btns(btn('Assign'), btn('Remove'), btn('GoTo'))}</div>`, 'flex:1;min-width:0;display:flex')}<div class="bar6" role="separator" aria-label="Resize panes"></div>${nw(`<div class="pane" style="padding:6px"><span class="ptl">Successors</span>${grid(H, SUCC.map(r))}${btns(btn('Assign'), btn('Remove', { dis: true }), btn('GoTo', { dis: true }))}</div>`, 'flex:1;min-width:0;display:flex')}</div>`;
  board({ code: 'PB09', slug: 'relationships', name: 'Relationships tab (both sides at once)',
    ext: 'New: today Predecessors and Successors are separate tabs', lives: 'Dock > Relationships (Available Tabs; off by default)',
    views: [V('before', 'Before', before('pred', 'No Relationships tab: predecessors and successors are two tabs.')), V('after', 'After', dock('rel', two() + note('Drag the bar', 'between the grids to change their widths; the ratio is kept per user.') + note('Each button row', 'acts on its own grid only; each grid has its own Customize ... Columns menu.'), { shown: [...DEF, 'rel'] })), V('viewer', 'Viewer', dock('rel', two(), { shown: [...DEF, 'rel'], ro: true }))],
    must: ['Two grids side by side: Predecessors left, Successors right', 'Eight columns each: Project ID, WBS, Activity ID, Activity Name, Relationship Type, Lag, Activity Status, Primary Resource', 'Each grid has its own Assign, Remove, GoTo', 'Inner splitter drags; ratio kept per user'],
    motion: motionStd([['Splitter', 'follows the pointer, no easing']]),
    ids: ['P6BP-071', 'P6BP-072'],
    where: '<span><b>Body:</b> new Relationships body in BottomBody.jsx reusing the Links grids</span>',
    refs: [['PB09-1', 'P6 Relationships: two grids, eight columns each']] });
}

// ================================================================= PB10 Codes
{
  const rows = [['Phase', 'GRW', 'Groundworks'], ['Trade', 'PIL', 'Piling'], ['Responsibility', 'SM', 'Site manager']];
  const body = (sel) => pt(grid(['Activity Code', 'Code Value', nw('<span style="padding:0 4px">Description</span>', 'display:inline-block')], rows, { sel }), 'Inspector Codes section (codeRows, ext.F16 and the soft code)', 'the grid in the dock and the Description column (XER actv_code_name)') + btns(btn('Assign'), btn('Remove', { dis: sel == null }));
  board({ code: 'PB10', slug: 'codes', name: 'Codes tab',
    ext: 'Inspector > Codes section (InspectorBody.jsx, codeRows)', lives: 'Dock > Codes (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No Codes tab in the dock; codes sit in the Inspector\'s Codes section (right side, folded).')), V('after', 'After', dock('codes', body(1) + note('Assign', 'opens a picker of code type then value; one row added through commitCode, one undo step.') + note('Right-click', 'shows only Hide Detail Window and Customize Activity Details... (no column menu, as P6).'), { shown: [...DEF, 'codes'] })), V('empty', 'Empty', dock('codes', grid(['Activity Code', 'Code Value', 'Description'], [], { empty: 'No codes assigned.' }) + btns(btn('Assign'), btn('Remove', { dis: true })), { shown: [...DEF, 'codes'] })), V('viewer', 'Viewer', dock('codes', body(null), { shown: [...DEF, 'codes'], ro: true }))],
    must: ['Grid: Activity Code, Code Value, Description; one row per assigned code type', 'Assign (type, then value) and Remove; Remove greyed until a row is picked', 'No column menu on this grid', 'Descriptions shown when the import kept them'],
    motion: motionStd(),
    ids: ['P6BP-090', 'P6BP-091', 'P6BP-092', 'P6BP-147'],
    today: { _: 'Inspector Codes section (codeRows, commitCode)', 'P6BP-147': 'XER codes and UDFs into ext.F16; P6 XML skips them' },
    where: '<span><b>Body:</b> new Codes body reusing InspectorBody.jsx codeRows and commitCode</span>',
    refs: [['PB10-1', 'P6 Codes: Activity Code, Code Value, Description'], ['PB10-2', 'P6 Codes right-click: two items only']] });
}

// ================================================================= PB11 Discussion
{
  const posts = [['Site manager', '07-Aug-24 16:10', 'Rig delivery moved to Fri 09-Aug, gate 2.'], ['You', '07-Aug-24 15:42', 'Can piling start Friday if the mat is ready Thursday?']];
  const d = (o = {}) => `<div class="btns"><span class="dimt">Show</span>${nw(`<span class="in dd" style="width:150px">${o.sent ? 'Sent' : 'All'}</span>`)}<span class="dimt" style="margin-left:12px">Sort</span>${pt('<span class="in dd" style="width:170px">Newest to Oldest</span>', 'Inspector notes list, newest first (I.notesOf)', 'Oldest to Newest choice')}</div><div class="split">${pt(`<div class="memo" style="height:220px">${(o.empty ? [] : posts.filter(p => !o.sent || p[0] === 'You')).map(p => `<div class="post"><b>${p[0]}</b><time>${p[1]}</time><span>${p[2]}</span></div>`).join('') || '<span class="dimt">No comments on this activity yet.</span>'}</div>`, 'activity notes in the Inspector (author-less)', 'author and time per post on ext.P6BP, Show filter', 'flex:1;min-width:0')}<div class="bar6"></div><div class="pane" style="max-width:330px"><div class="memo" style="height:180px"><span class="dimt">Write a comment…</span></div>${btns('<span class="sp"></span>', btn('Post', { dis: true }))}</div></div>`;
  board({ code: 'PB11', slug: 'discussion', name: 'Discussion tab',
    ext: 'Inspector activity notes (I.notesOf / addNote) and the dock Notes tab (project notes)', lives: 'Dock > Discussion (Available Tabs)',
    views: [V('before', 'Before', before('menu', 'No Discussion tab; the dock\'s Notes (in More) holds project notes, the Inspector holds activity notes.')), V('after', 'After', dock('disc', d() + note('Post', 'adds the comment with author (signed-in name or "You") and time; empty text cannot be posted (Post greyed).') + note('Show Sent', 'keeps only your posts; Received keeps the others (D7, stored on the project).'), { shown: [...DEF, 'disc'] })), V('sent', 'Show: Sent', dock('disc', d({ sent: true }), { shown: [...DEF, 'disc'] })), V('empty', 'Empty', dock('disc', d({ empty: true }), { shown: [...DEF, 'disc'] }))],
    must: ['Show: All, Sent, Received; Sort: Newest to Oldest (default), Oldest to Newest', 'Post list left, write box right with Post; inner splitter', 'Post greyed while the text is empty', 'Author = signed-in name or "You"; stored on the project (ext.P6BP), travels with it'],
    motion: motionStd([['Post', 'new post appears at the top, 160 ms fade']]),
    ids: ['P6BP-110', 'P6BP-111', 'P6BP-112', 'P6BP-145'],
    today: { _: 'Inspector activity notes (I.notesOf)', 'P6BP-112': 'Inspector note box with Add (no author)' },
    where: '<span><b>Body:</b> new Discussion body; store ext.P6BP per activity through api.setExt (undo, no re-solve)</span><span><b>Open question (owner):</b> sync between users through the server (PRD question 2).</span>',
    refs: [['PB11-1', 'P6 Discussion: Show and Sort, list left, Post right']] });
}

// ================================================================= PB12 Expenses
{
  const H = ['Expense Item', 'Expense Category', 'Accrual Type', 'Budgeted Units', 'Price / Unit', 'Budgeted Cost', 'Actual Cost', 'Remaining Cost', 'Vendor', 'Auto Compute Actuals'];
  const rows = [['Rig mobilisation', 'Plant', 'Start of Activity', 1, '£4,500', '£4,500', '£0', '£4,500', 'Northside Piling', ck(false)], ['Pile testing', 'Testing', '<span class="in dd" style="width:150px">Uniform over Activity</span>', 4, '£650', '£2,600', '£0', '£2,600', 'GeoTest Lab', ck(true)]];
  board({ code: 'PB12', slug: 'expenses', name: 'Expenses tab',
    ext: 'Inspector More dates and cost (one actual cost per activity, a.actCost)', lives: 'Dock > Expenses (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No Expenses tab; cost is one actual cost in the Inspector\'s More dates and cost section.')), V('after', 'After', dock('exp', pt(grid(H, rows, { sel: 1 }), 'one actual cost per activity, a.actCost (Inspector More dates and cost)', 'expense lines a.exp[] with the ten P6 columns') + nw(btns(btn('Add'), btn('Delete')), 'padding:3px') + note('Accrual Type', 'combo: Start of Activity, End of Activity, Uniform over Activity.') + note('Budgeted Cost', '= Budgeted Units x Price / Unit unless typed; a.actCost stays the sum of Actual Cost.'), { shown: [...DEF, 'exp'] })), V('cols', 'Columns', dock('exp', grid(H, rows), { shown: [...DEF, 'exp'], h: 520, over: nw(chooser('Customize Expense Columns', [['Costs', 'g'], ['At Completion Cost', 'i'], ['General', 'g'], ['Cost Account', 'i'], ['Document Number', 'i'], ['Expense % Complete', 'i'], ['Over Budget', 'i'], ['Unit of Measure', 'i'], ['Units', 'g'], ['Actual Units', 'i'], ['Remaining Units', 'i']], H.slice(0, 7), { style: 'position:static;width:700px;height:380px' }), 'position:absolute;left:150px;top:50px;z-index:7') })), V('empty', 'Empty', dock('exp', grid(H, [], { empty: 'No expenses on this activity.' }) + btns(btn('Add'), btn('Delete', { dis: true })), { shown: [...DEF, 'exp'] }))],
    must: ['Ten default columns as P6, Expense Item sorted', 'Add and Delete; Delete greyed until a row is picked; one undo step each', 'Accrual Type has three values', 'Budgeted Cost computed unless typed', 'Customize Expense Columns lists Costs, General and Units groups'],
    motion: motionStd(),
    ids: ['P6BP-115', 'P6BP-116', 'P6BP-117', 'P6BP-118', 'P6BP-142'],
    today: { _: 'a.actCost, one sum per activity', 'P6BP-142': 'PROJCOST summed into a.actCost on import' },
    where: '<span><b>Body:</b> new Expenses body; data a.exp[] (P6BP-142), XER PROJCOST round trip</span>',
    refs: [['PB12-1', 'P6 Expenses: ten columns, Add, Delete greyed'], ['PB12-2', 'P6 Customize Expense Columns']] });
}

// ================================================================= PB13 Feedback
{
  const fb = (empty) => `<div class="split"><div class="pane"><span class="ptl">Notes to Resources</span><div class="memo" style="height:180px">${empty ? '' : '<div class="post"><time>07-Aug-24 09:00</time><span>Rig arrives Fri 09-Aug, 07:00 at gate 2. Mat must be signed off first.</span></div>'}</div><div class="memo" style="height:60px;flex:none"><span class="dimt">Write a note to the resources…</span></div>${btns(btn('Add'))}</div><div class="bar6"></div><div class="pane"><span class="ptl">Feedback from Resources <span class="sp" style="flex:1"></span><label class="dimt">${ck(!empty)} New</label></span><div class="memo" style="height:180px">${empty ? '' : '<div class="post"><time>12-Aug-24 17:30</time><span>Day 1: 6 of 42 piles done; obstruction at pile 5, moved 300 mm.</span></div>'}</div><div class="memo" style="height:60px;flex:none"><span class="dimt">Write feedback…</span></div>${btns(btn('Add'))}</div></div>`;
  board({ code: 'PB13', slug: 'feedback', name: 'Feedback tab',
    ext: 'New (the app has no notes-to-resources exchange)', lives: 'Dock > Feedback (Available Tabs)',
    views: [V('before', 'Before', before('menu', 'No Feedback tab; the closest is the project Notes tab in More.')), V('after', 'After', dock('fb', nw(fb(false)) + note('Add (right)', 'appends the feedback and ticks New; the New flag round-trips XER rev_fdbk_flag.') + note('Drag the bar', 'between the panes; ratio kept per user.'), { shown: [...DEF, 'fb'] })), V('empty', 'Empty', dock('fb', fb(true), { shown: [...DEF, 'fb'] }))],
    must: ['Left: Notes to Resources, read area, entry, Add', 'Right: Feedback from Resources, New check box, read area, entry, Add', 'Stored per activity on ext.P6BP', 'New flag imported from and exported to rev_fdbk_flag'],
    motion: motionStd(),
    ids: ['P6BP-113', 'P6BP-114'],
    where: '<span><b>Body:</b> new Feedback body; ext.P6BP per activity (P6BP-145)</span>',
    refs: [['PB13-1', 'P6 Feedback: Notes to Resources left, Feedback from Resources with New right']] });
}

// ================================================================= PB14 Notebook
{
  const nb = (sel) => `<div class="split"><div class="pane" style="max-width:260px">${pt(grid(['Notebook Topic'], [['Method statement'], ['Ground conditions']], { sel }), 'one flattened note per activity from TASKMEMO (Inspector notes)', 'topics kept as topic + text, Add (topic picker) and Delete')}${btns(btn('Add'), btn('Delete', { dis: sel == null }))}</div><div class="bar6"></div><div class="pane">${nw(`<div style="display:flex;flex-direction:column;gap:8px;height:100%"><span class="ptl">${sel == null ? '(No Notebook Topic selected)' : 'Detail: Ground conditions'}</span><div class="memo" style="height:230px">${sel == null ? '' : 'Made ground to 1.8 m over firm clay. Obstructions likely along the old drain line (pile row 1). Probe before each pile in rows 1-2.'}</div>${btns(btn('Modify', { dis: sel == null }), btn('Print', { dis: sel == null }), btn('Copy', { dis: sel == null }))}</div>`, 'flex:1;display:flex')}</div></div>`;
  board({ code: 'PB14', slug: 'notebook', name: 'Notebook tab',
    ext: 'Inspector activity notes (imported TASKMEMO flattened to one note)', lives: 'Dock > Notebook (Available Tabs)',
    views: [V('before', 'Before', before('menu', 'No Notebook tab; imported memos become one flat note in the Inspector.')), V('after', 'After', dock('nb', nb(1) + note('Modify', 'edits the topic text, one undo step; Copy puts it on the clipboard; Print opens the print view.') + note('Imported HTML memos', 'show as text: tags are reduced to an allow-list, scripts never run.'), { shown: [...DEF, 'nb'] })), V('empty', 'None picked', dock('nb', nb(null), { shown: [...DEF, 'nb'] }))],
    must: ['Topic list with Add (topic picker) and Delete', 'Right pane header Detail, or "(No Notebook Topic selected)"', 'Modify, Print, Copy greyed until a topic is picked', 'HTML memo text sanitised to safe text'],
    motion: motionStd(),
    ids: ['P6BP-093', 'P6BP-094', 'P6BP-146'],
    today: { _: 'Inspector notes; XER TASKMEMO flattened into one note' },
    where: '<span><b>Body:</b> new Notebook body; topics + text from TASKMEMO / MEMOTYPE (P6BP-146)</span>',
    refs: [['PB14-1', 'P6 Notebook: topic list, "(No Notebook Topic selected)", Modify Print Copy greyed']] });
}

// ================================================================= PB15 Risks
{
  const H = ['Risk ID', 'Risk Name', 'Risk Category', 'Risk Type', 'Risk Status', 'Risk Owner'];
  const rows = [['R-012', 'Obstructions in pile line', 'Ground', 'Threat', 'Open', 'Site manager'], ['R-019', 'Rig breakdown', 'Plant', 'Threat', 'Open', 'Planner']];
  board({ code: 'PB15', slug: 'risks', name: 'Risks tab',
    ext: 'SolvaRisk register (project level, Risk screen)', lives: 'Dock > Risks (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No Risks tab; risks live in the project register on the Risk screen.')), V('after', 'After', dock('risks', nw(grid(H, rows, { sel: 0 })) + btns(btn('Assign'), btn('Remove')) + note('Assign', 'picks an existing risk from the project register and links it to A7; the register itself is not changed.') + note('Remove', 'unlinks the picked risk; greyed until a row is picked.'), { shown: [...DEF, 'risks'] })), V('empty', 'Empty', dock('risks', grid(H, [], { empty: 'No risks linked. Assign one from the register.' }) + btns(btn('Assign'), btn('Remove', { dis: true })), { shown: [...DEF, 'risks'] }))],
    must: ['Six columns: Risk ID, Risk Name (sorted), Category, Type, Status, Owner', 'Assign from the register, Remove unlinks only', 'Remove greyed until a row is picked'],
    motion: motionStd(),
    ids: ['P6BP-119', 'P6BP-121'],
    where: '<span><b>Body:</b> new Risks body reading the project risk register entries linked to the activity</span>',
    refs: [['PB15-1', 'P6 Risks: six columns, Assign, Remove greyed']] });
}

// ================================================================= PB16 Steps
{
  const rows = [['Set out pile positions', ck(true)], ['Install piles rows 1-3', ck(false)], ['Install piles rows 4-6', ck(false)], ['Cut down and test', ck(false)]];
  const s = (sel, m) => `<div class="split"><div class="pane" style="max-width:420px">${pt(grid(['Step Name', 'Completed'], rows, { sel }), 'imported XER steps on ext.F16 (read-only list)', 'Completed tick, Step % / Weight columns, Physical % from weighted steps')}${nw(btns(btn('Add'), btn('Add from Template'), btn('Delete', { dis: sel == null }), btn('▲', { dis: sel == null }), btn('▼', { dis: sel == null })), 'padding:3px')}</div><div class="bar6"></div><div class="pane"><span class="ptl">${sel == null ? '(No Step Name selected)' : 'Step Description'}</span><div class="memo" style="height:220px">${sel == null ? '' : 'Rows 1-3 (21 piles). Probe first along the old drain line (see Notebook: Ground conditions).'}</div>${btns(btn('Modify', { dis: sel == null }), btn('Print', { dis: sel == null }), btn('Copy', { dis: sel == null }))}</div></div>${m ? menu('position:absolute;left:120px;top:110px', [['Customize Steps Columns...'], ['Copy', '', 'Ctrl+C'], ['Paste', 'dis', 'Ctrl+V'], ['Create Template...', 'on']]) : ''}`;
  board({ code: 'PB16', slug: 'steps', name: 'Steps tab',
    ext: 'Imported XER steps (ext.F16), shown nowhere as a list today', lives: 'Dock > Steps (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No Steps tab; imported steps are kept but not listed.')), V('after', 'After', dock('steps', s(1, true) + note('Tick Completed', 'sets the step to 100 %; with % Complete Type Physical, Physical % = weighted step completion.') + note('Create Template...', 'saves these steps; Add from Template inserts them on another activity; Copy / Paste moves steps between activities.'), { shown: [...DEF, 'steps'] })), V('empty', 'None picked', dock('steps', s(null), { shown: [...DEF, 'steps'] }))],
    must: ['Grid Step Name + Completed; chooser adds Step % Complete, Step Weight, Step Weight Percent', 'Buttons Add, Add from Template, Delete, ▲ ▼, Modify, Print, Copy', 'Right-click: Customize Steps Columns..., Copy, Paste, Create Template...', 'Right pane Step Description or "(No Step Name selected)"'],
    motion: motionStd(),
    ids: ['P6BP-095', 'P6BP-096'],
    today: { _: 'XER steps imported into ext.F16' },
    where: '<span><b>Body:</b> new Steps body; step templates stored per user</span>',
    refs: [['PB16-1', 'P6 Steps: Step Name, Completed, "(No Step Name selected)"']] });
}

// ================================================================= PB17 Summary
{
  const t = (mode) => { const H = ['', 'Budgeted', 'Actual', 'Remaining', '% Complete', 'At Completion', 'Complete Variance'];
    const rows = mode === 'cost' ? [['Labor Cost', '£5,040', '£0', '£5,040', '0%', '£5,040', '£0'], ['Nonlabor Cost', '£9,900', '£0', '£9,900', '0%', '£9,900', '£0'], ['Expenses', '£7,100', '£0', '£7,100', '0%', '£7,100', '£0']] : mode === 'dates' ? [['Start', A.start, '—', A.start, '', A.start, '0 d'], ['Finish', A.finish, '—', A.finish, '', A.finish, '0 d']] : [['Labor Units', 18, 0, 18, '0%', 18, 0], ['Nonlabor Units', 9, 0, 9, '0%', 9, 0], ['Duration', 9, 0, 9, '0%', 9, 0]];
    return nw(grid(H, rows)) + `<div class="btns">${['units', 'cost', 'dates'].map(k => `<label style="display:flex;gap:5px;align-items:center;margin-right:14px"><span class="rd6${k === mode ? ' on' : ''}"></span>Display ${k}</label>`).join('')}</div>`; };
  board({ code: 'PB17', slug: 'summary', name: 'Summary tab',
    ext: 'New (Report tile and Inspector show pieces of these numbers)', lives: 'Dock > Summary (Available Tabs)',
    views: [V('before', 'Before', before('status', 'No Summary tab; durations and floats are spread over Status and the Inspector.')), V('after', 'Units', dock('sum', t('units') + note('Display cost', 'switches the rows to labor, nonlabor and expense cost; Display dates to planned / actual / remaining dates.') + note('Values', 'sum the activity\'s assignment rows by type (PB06), so they always match Resources.'), { shown: [...DEF, 'sum'] })), V('cost', 'Cost', dock('sum', t('cost'), { shown: [...DEF, 'sum'] })), V('dates', 'Dates', dock('sum', t('dates'), { shown: [...DEF, 'sum'] }))],
    must: ['Rows Labor Units, Nonlabor Units, Duration', 'Columns Budgeted, Actual, Remaining, % Complete, At Completion, Complete Variance', 'Radios Display units / cost / dates', 'Labor Units row equals the sum of the labor assignment rows'],
    motion: motionStd(),
    ids: ['P6BP-099', 'P6BP-100'],
    where: '<span><b>Body:</b> new Summary body computed from a.asg[] and a.exp[]</span>',
    refs: [['PB17-1', 'No shot shows Summary: bottom-summary.png in the evidence holds the WPs & Docs view; the Summary rows and radios come from the live notes']] });
}

// ================================================================= PB18 User Defined Fields
{
  const rows = (hide) => [['Pile count', 'Integer', '42'], ['Permit ref', 'Text', 'PTW-0815'], ...(hide ? [] : [['Inspection date', 'Start Date', '']])];
  const u = (hide) => pt(grid(['User Defined Field', 'Data Type', 'Value'], rows(hide), { sel: 0 }), 'F49 fields and imported UDF values on ext.F16 (Inspector UDFs section)', 'the grid in the dock, edits through api.setExt') + nw(btns(btn('Customize User Defined Fields'), `<label style="display:flex;gap:5px;align-items:center">${ck(hide)} Hide empty rows</label>`), 'padding:3px');
  board({ code: 'PB18', slug: 'udf', name: 'User Defined Fields tab',
    ext: 'Inspector > UDFs section and F49 field manager', lives: 'Dock > User Defined Fields (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No UDF tab in the dock; UDFs sit in the Inspector\'s UDFs section (right side).')), V('after', 'After', dock('udf', u(false) + note('Customize User Defined Fields', 'opens the F49 field manager.') + note('Hide empty rows', 'hides fields with no value; remembered per user.'), { shown: [...DEF, 'udf'] })), V('hide', 'Hide empty', dock('udf', u(true), { shown: [...DEF, 'udf'] }))],
    must: ['Grid User Defined Field, Data Type, Value', 'Values from F49 and imported XER UDFs', 'Customize User Defined Fields button and Hide empty rows check box', 'Edit writes through api.setExt (undo, no re-solve)'],
    motion: motionStd(),
    ids: ['P6BP-097', 'P6BP-098'],
    today: { _: 'Inspector UDFs section (F49, ext.F16)' },
    where: '<span><b>Body:</b> new UDF body reading F49 and ext.F16</span>',
    refs: [['PB18-1', 'P6 User Defined Fields: three columns, Customize button, Hide empty rows']] });
}

// ================================================================= PB19 WPs & Docs
{
  const rows = [['Piling method statement', 'Approved', ck(true)], ['Pile layout drawing rev C', 'For review', ck(false)]];
  const det = dlg('position:static;width:380px;height:250px', 'Document details', `<div class="frm c2" style="flex:1;align-content:start">${f('Title', 'Pile layout drawing rev C', '', 2)}${f('Status Code', 'For review', 'dd')}${f('Work Product', ck(false) + ' no', '')}${f('Link', 'https://docs.example/riverside/PL-201C', '', 2)}</div>`, btn('OK', { pri: true }) + btn('Cancel'));
  board({ code: 'PB19', slug: 'wps-docs', name: 'WPs & Docs tab',
    ext: 'New (documents are not linked to activities today)', lives: 'Dock > WPs & Docs (Available Tabs)',
    views: [V('before', 'Before', before('general', 'No WPs & Docs tab; activities carry no documents.')), V('after', 'After', dock('docs', nw(grid(['Title', 'Status Code', 'Work Product'], rows, { sel: 1 })) + btns(btn('Assign'), btn('Remove'), btn('Details...')) + note('Assign', 'adds a document: title, status, work-product flag, optional link.') + note('A link', 'opens in a new tab with rel="noopener"; Remove and Details are greyed until a row is picked.'), { shown: [...DEF, 'docs'] })), V('details', 'Details', dock('docs', grid(['Title', 'Status Code', 'Work Product'], rows, { sel: 1 }) + btns(btn('Assign'), btn('Remove'), btn('Details...')), { shown: [...DEF, 'docs'], over: nw(det, 'position:absolute;left:300px;top:60px;z-index:7') })), V('empty', 'Empty', dock('docs', grid(['Title', 'Status Code', 'Work Product'], [], { empty: 'No documents assigned.' }) + btns(btn('Assign'), btn('Remove', { dis: true }), btn('Details...', { dis: true })), { shown: [...DEF, 'docs'] }))],
    must: ['Grid Title, Status Code, Work Product', 'Assign, Remove, Details...; Remove and Details greyed until a row is picked', 'Details shows title, status, work product, link', 'Links open in a new tab with rel=noopener'],
    motion: motionStd(),
    ids: ['P6BP-122', 'P6BP-123'],
    where: '<span><b>Body:</b> new WPs & Docs body; documents on ext.P6BP (P6BP-145)</span>',
    refs: [['PB19-1', 'P6 WPs & Docs: Title, Status Code, Work Product; Assign, Remove and Details greyed']] });
}

// ================================================================= PB20 Tasks + Contract Management Docs (off by default)
{
  const tasks = grid(['Task Name', 'Status', 'Owner', 'Due', 'Done'], [], { empty: 'No Lean tasks: the Lean integration is not connected.' }) + '<div class="nbanner">Tasks come from a Lean task integration that Solvarium does not have. The tab exists so P6 layouts that list it still open; it has no buttons.</div>';
  const cmd = (msg) => grid(['Document Name', 'Type', 'BIC', 'BICINI', 'Status'], [], { empty: 'No contract documents.' }) + btns(btn('View', { dis: true }), btn('Refresh')) + (msg ? '<div class="ebanner">Refresh: contract management is not connected. Nothing was fetched.</div>' : '');
  board({ code: 'PB20', slug: 'tasks-cm-docs', name: 'Tasks and Contract Management Docs (off by default)',
    ext: 'New: listed in Customize Activity Details, not shown until added (D2)', lives: 'Dock > Customize Activity Details > Available Tabs (marked not connected)',
    views: [V('before', 'Before', before('menu', 'Neither tab exists; the Customise list has today\'s 12 tabs only.')), V('after', 'Tasks', dock('tasks', nw(tasks) + note('Add Tasks', 'in Customize Activity Details: the empty grid with the P6 columns and the not-connected note; no buttons.') + note('Right-click', 'on Tasks offers Customize Task Columns...'), { shown: [...DEF, 'tasks'] })), V('cmd', 'CM Docs', dock('cmd', nw(cmd(false)) + note('Refresh', 'is the one live button: it reports "not connected"; View stays greyed until a row exists.'), { shown: [...DEF, 'cmd'] })), V('refresh', 'Refresh', dock('cmd', cmd(true), { shown: [...DEF, 'cmd'] }))],
    must: ['Both tabs listed in Available Tabs, off by default, marked not connected', 'Tasks: empty grid with the P6 columns and a note; no buttons', 'Contract Management Docs: grid Document Name, Type, BIC, BICINI, Status; View greyed, Refresh enabled', 'Refresh reports "not connected" and sends nothing'],
    motion: motionStd(),
    ids: ['P6BP-120', 'P6BP-125'],
    where: '<span><b>Body:</b> two small bodies in BottomBody.jsx</span><span><b>Open question (owner):</b> is a contract-management link wanted at all, or should the tab stay hidden (PRD question 3)?</span>',
    refs: [['PB20-1', 'P6 Customize dialog: neither Tasks nor Contract Management Docs appears without the integration']] });
}

// ================================================================= PB21 status bar segments
{
  const segs = (o = {}) => `<div class="sbx">${nw('<span>Portfolio: <b>All projects</b></span>', 'display:flex;height:100%')}${nw('<span>Access Mode: <b>Exclusive</b></span>', 'display:flex;height:100%')}<span>Data Date: <b>15-Jul-24</b></span>${nw(`<span>Baseline: <b>${o.nobl ? 'none' : 'BL1 contract'}</b></span>`, 'display:flex;height:100%')}${pt('<span>User: <b>You</b></span>', 'signed-in name on the title row avatar', 'User segment in the status bar')}${nw('<span>DB: <b>Local (browser)</b></span>', 'display:flex;height:100%')}</div>`;
  const body = (o) => `<div style="display:flex;flex-direction:column;gap:8px"><span class="ptl">Today\'s status bar (real, kept), left and right halves</span>${['0', '-610px'].map(m => `<div style="width:990px;overflow:hidden;border:1px solid var(--line)"><img src="img/c-status.png" width="1600" height="24" alt="Real status bar on main: selection, duration, BAC, overload, finish, data date, baseline flags, recalc state" style="display:block;margin-left:${m}"></div>`).join('')}<span class="ptl">P6 reference segments, added at its right end</span>${segs(o)}</div>`;
  board({ code: 'PB21', slug: 'status-bar', name: 'Status bar: P6 reference segments',
    ext: 'Workspace status bar (ws-status, ws-sb-date)', lives: 'Bottom edge of every main view',
    views: [V('before', 'Before', before('general', 'Status bar: selection, DUR, BAC, OVERLOAD, FINISH, data date, baseline flags, recalc state.')), V('after', 'After', dock('general', body({}) + note('Hover a segment', 'for its full value; Baseline names the baseline picked for the Gantt compare.') + note('A narrow window', 'drops the new segments first, then today\'s, right to left; nothing overlaps.'))), V('nobl', 'No baseline', dock('general', body({ nobl: true })))],
    must: ['Segments Portfolio, Access Mode, Data Date, Baseline, User, DB in P6 order', 'Data Date reuses ws-sb-date', 'Baseline = the Gantt compare baseline, "none" when unset', 'User = signed-in name, else "You"', 'Today\'s segments stay'],
    motion: motionStd(),
    ids: ['P6BP-130', 'P6BP-131', 'P6BP-132', 'P6BP-133', 'P6BP-134', 'P6BP-135'],
    today: { _: 'workspace status bar', 'P6BP-134': 'signed-in name shown on the title row' },
    where: '<span><b>Shell:</b> the workspace status bar component (ws-status)</span>',
    refs: [['PB21-1', 'P6 status bar: Portfolio, Access Mode, Data Date, Baseline, User, DB']] });
}

// ================================================================= PB22 Open Layout dialog (P6BP-230, 231, 305)
{
  // the 31 activity layouts P6 ships in its Global group, names as P6 ships them (owner shot 2026-11-07; "Classis" is P6's own spelling)
  const GLOBAL = ['Activities/Activity Usage Spreadsheet', 'Baseline vs. Current', 'Calendar and Ordinal Timescale', 'Classic EPS/WBS Layout', 'Classic Schedule Layout', 'Classic Schedule Layout with Line Number', 'Classis WBS Layout', 'Cost Analysis', 'Costs - Actual', 'Costs - Budgeted', 'Costs - Earned Value', 'Costs - Planned', 'Critical Path - Logic view', 'Earned Value - Costs', 'Earned Value - Variance', 'Earned Value Analysis', 'Float Path Layout', 'Future Period Planning', 'Gantt Chart', 'Past Period Actuals for Labor Layout', 'Predecessor/Successor Analysis', 'Resource Availability Spreadsheet', 'Resource Cost Profile', 'Resource Cost Spreadsheet', 'Resource Overallocation Profile', 'Resource Overallocation Spreadsheet', 'Resource Units Profile', 'Resource Units Spreadsheet', 'Resources - Allocated Limits', 'Standard Activity Status', 'Workload Analysis'];
  if (GLOBAL.length !== 31) throw new Error('PB22: Global must list 31 layouts');
  const USER = ['My piling look', 'Weekly review'], PROJ = ['Riverside lookahead'], SOLV = ['Today', 'Planner', 'Reviewer', 'Presenting'];
  const grpRow = (t, n, open) => `<div class="r g${open ? '' : ' shut'}">${t}<span class="n">${n}</span></div>`;
  const rows = (names, sel) => names.map(x => `<div class="r${x === sel ? ' sel' : ''}">${x}</div>`).join('');
  // the list: Global (P6), then User and Project; Solvarium's own four presets stay as their own group (rule 5: nothing removed)
  const list = (sel, o = {}) => `<div class="olist" role="listbox" aria-label="Layouts"><div class="olh">Layout</div><div class="sc">${grpRow('Global', 31, true)}${rows(GLOBAL, sel)}${grpRow('User - You', USER.length, true)}${rows(USER, sel)}${grpRow('Project - Riverside Depot', PROJ.length, true)}${rows(PROJ, sel)}${grpRow('Solvarium presets', SOLV.length, o.solvOpen)}${o.solvOpen ? rows(SOLV, sel) : ''}</div></div>`;
  const side = (del) => `<div class="obtn">${btn('Open', { pri: true })}${btn('Cancel')}${btn('Apply')}${btn('Delete', { dis: !del })}${pt(btn('Import...') + btn('Export...'), 'Import P6 layout (.plf)... and Export in the layout menu (LayoutPresets.jsx hdr-layout-import, hdr-layout-export)', 'the same two commands as buttons of this dialog', 'display:flex;flex-direction:column;gap:6px;margin-top:8px')}${btn('Help')}</div>`;
  const dialog = (sel, o = {}) => `<div class="dlg ol" role="dialog" aria-label="Open Layout"><div class="dt">Open Layout<span class="sp"></span><span class="x">✕</span></div><div class="db">${list(sel, o)}${side(o.del)}</div>${o.err ? '<div class="ebanner" role="alert" style="margin:0 12px 12px">This layout file could not be read. Nothing was imported; the list is unchanged.</div>' : ''}</div>`;
  const ask = `<div class="dlg ask" role="alertdialog" aria-label="Save the layout"><div class="db" style="flex-direction:column;gap:14px"><span style="font-size:12.5px">Would you like to save the changes to this layout?</span><div class="btns" style="justify-content:flex-end">${btn('Yes', { pri: true })}${btn('No')}${btn('Cancel')}</div></div></div>`;
  // the window: the real app (c-app.jpg, :33101 capture, Gantt with A7 and the dock) under a scrim, the drawn dialog on top
  const win = (inner, o = {}) => { const v = `<div class="v"><div class="olw"${o.dark ? ' style="filter:invert(1) hue-rotate(180deg)"' : ''}><img src="img/c-app.jpg" width="1015" height="634" alt="Real Solvarium window behind the dialog: Gantt, Riverside demo, A7 selected, Activity Details open"><div class="scrim"></div>${inner}</div>${o.cap ? `<div class="cap">${o.cap}</div>` : ''}${NOTES.length ? `<div class="nflow">${NOTES.join('')}</div>` : ''}</div>`; NOTES = []; return v; };
  const after = win(nw(dialog('Gantt Chart'), 'position:absolute;left:215px;top:34px;z-index:7')
    + note('Where it opens:', 'the layout button in the ribbon tab row (today "Today ▾") gets "Open Layout..." as its first item, and File > Layout > Open Layout... opens the same dialog. Ctrl+Shift+L is not taken (keys.js) but is not proposed here.')
    + note('Open vs Apply:', 'Open applies the picked layout and closes the dialog. Apply applies it and keeps the dialog open, so you can try several. Double-click or Enter on a row = Open; Esc = Cancel.')
    + note('Delete', 'is greyed on Global layouts (shipped, read-only) and Solvarium presets; it works on User and Project layouts and asks first, the P6BP-200 way (default No).')
    + note('Import / Export', 'are the .plf commands that already work in the layout menu: Import reads a P6 .plf into a new User layout; Export writes the picked layout as a .plf P6 opens.')
    + note('Global', 'lists all 31 layouts P6 ships, made by the .plf importer into Solvarium settings (columns, widths, grouping, bars, timescale, panel tabs). No Oracle file sits in the repo (D10).'));
  const user = win(nw(dialog('My piling look', { del: true }), 'position:absolute;left:215px;top:34px;z-index:7') + note('User layouts', 'are the signed-in user\'s saved layouts ("You" when nobody is signed in), the same store as today\'s custom layouts in the menu. Delete is live here; rename stays in the menu.'));
  const prompt = win(`<div style="position:absolute;left:215px;top:34px;z-index:7">${dialog('Earned Value Analysis')}</div><div class="scrim" style="z-index:7"></div><div style="position:absolute;left:330px;top:250px;z-index:8">${ask}</div>`
    + note('Unsaved changes:', 'Open or Apply on another layout first asks this P6 question (built today in the layout menu, P6BP-305). Yes saves into the current layout, No drops the changes, Cancel keeps the current layout and the dialog.'));
  const err = win(nw(dialog('Gantt Chart', { err: true }), 'position:absolute;left:215px;top:34px;z-index:7') + note('Import with a bad .plf', '(not a P6 layout, damaged, or over 5 MB: "This layout file is larger than 5 MB."): the dialog stays, shows the message in red, and no layout is added or changed.'));
  const solv = win(nw(dialog('Today', { solvOpen: true }), 'position:absolute;left:215px;top:34px;z-index:7') + note('Open question (owner):', 'Solvarium\'s own presets Today, Planner, Reviewer, Presenting are not P6 layouts. Drawn as a fourth group so nothing is lost; the owner may move them to Global or keep them only in the menu.'));
  const dark = win(nw(dialog('Gantt Chart'), 'position:absolute;left:215px;top:34px;z-index:7'), { dark: true, cap: 'Dark: the app\'s own dark theme (a11y.js themeCss: invert(1) hue-rotate(180deg) on the page) applied to this view, chrome screenshot included, as the running app shows it.' });
  board({ code: 'PB22', slug: 'open-layout', name: 'Open Layout dialog (31 P6 Global layouts)', tier: 'P0 · LAYOUTS',
    ext: 'The layout menu in the ribbon tab row (LayoutPresets.jsx: presets, custom layouts, Import P6 layout (.plf), Export, Save Layout As, the save prompt)', lives: 'Ribbon tab row layout button > Open Layout..., and File > Layout > Open Layout...',
    views: [V('before', 'Before', `<div class="v bef"><img src="img/b-layout.jpg" width="1015" height="634" alt="Before: the layout menu open"><div class="cap">Before: real capture on main (:33101, Riverside demo, A7 selected), 2026-11-07. The layout button ("Today ▾") opens a menu headed Open Layout: seven presets, Save current as template, Import P6 layout (.plf), Export, Save Layout As. No dialog.</div></div>`),
      V('after', 'After', after), V('user', 'User layout', user), V('prompt', 'Save prompt', prompt), V('err', 'Import error', err), V('solv', 'Solvarium presets', solv), V('dark', 'Dark', dark)],
    must: ['Title "Open Layout"; one list with the column header "Layout"', 'Groups in order: Global (31 P6 layouts), User - &lt;signed-in name&gt;, Project - &lt;project name&gt;; each group folds', 'Buttons on the right: Open, Cancel, Apply, Delete, Import..., Export..., Help', 'Open = apply and close; Apply = apply and stay; double-click and Enter open; Esc cancels', 'Delete only on User and Project layouts, with the P6 prompt (default No)', 'Before Open / Apply with unsaved changes: "Would you like to save the changes to this layout?" Yes / No / Cancel', 'Import / Export are the .plf commands; a bad file shows an error and changes nothing', 'Light and dark (the app\'s theme filter)'],
    motion: [['Open', 'dialog fades in 140 ms, scale .98 to 1, ease-out'], ['Apply', 'the table and panel change behind the dialog at once'], ['Prompt', 'appears over the dialog, fade 120 ms; focus on Yes'], ['Reduce Motion', 'fade only, no scale']],
    ids: ['P6BP-230', 'P6BP-231', 'P6BP-305'],
    where: '<span><b>Dialog:</b> new, next to LayoutPresets.jsx (app/src/workspace/shell), reusing its requestOpen, import, export and save-prompt code</span><span><b>Data:</b> Global = 31 layouts generated by a script from the P6 corpus when AIRL_PLF_DIR is set (as the three W7 presets, P6BP-306); User = today\'s custom layouts; Project = layouts saved with the project</span><span><b>Strings:</b> ws.p6bp11.* (open, prompt, yes, no, cancel exist) and ws.p6bp10.import_err / import_big</span><span><b>Reference:</b> the owner\'s P6 "Open Layout" screenshot was not in this run\'s files, so no reference strip</span>' });
}

// ================================================================= PB23 decisions D1-D10 in plain words (owner asked: the D-codes were unclear)
{
  const crop = (img, x, y, w, h, alt) => `<div class="crop" style="width:${w}px;height:${h}px"><img src="img/${img}.jpg" width="1600" height="1000" style="margin-left:-${x}px;margin-top:-${y}px" alt="${alt}"></div>`;
  const sk = (b, a) => `<div class="ba"><div><span class="bal">Before</span>${b}</div><div><span class="bal">After</span>${a}</div></div>`;
  const mini = (inner, w = 470) => `<div class="mini6" style="width:${w}px">${inner}</div>`;
  const pill = (id) => { const st = ST[ROWS[id].st]; return `<span class="wst ${st}" style="margin-left:0">${id} · ${STAT[st]}</span>`; };
  const D = [
    ['D1', 'Where does the P6 Activity Details panel live?', 'In the dock under the activity table, the one that already follows the selected row. Its tabs become P6\'s sixteen tabs, built from the same pieces as the Inspector, so there is no second copy. The project tabs (Problems, Log, Report, Resources) stay after them.',
      sk(crop('b-general', 270, 637, 600, 28, 'Real dock tab strip today'), mini(strip('general').replace('class="ws-bp-tabs"', 'class="ws-bp-tabs" style="zoom:.8;overflow:hidden"'), 600)), 'Hide the new tabs in Customize; the old tab ids still open the right tab.'],
    ['D2', 'P6 has two tabs that need an outside system (Tasks, Contract Management Docs). Do we show them?', 'They are listed in Customize Activity Details but switched off. If you add one, it shows an empty grid with P6\'s columns and a "not connected" note.',
      mini(`<div class="lst" style="flex:none"><div class="lh">Available Tabs</div><div>Steps</div><div>Summary</div><div class="na">Tasks (not connected)</div><div class="na">Contract Management Docs (not connected)</div></div>`, 300), 'Remove the two tabs from the list.'],
    ['D3', 'P6\'s table layouts (Classic WBS, Gantt Chart, Classic Schedule) change the table, not the panel. Same plan or a new one?', 'Same plan, as their own rows, built last. They are done now (P6BP-150 to 173) and PB22 adds the dialog that lists all 31.', '', 'Move those rows to their own plan.'],
    ['D4', 'Which tab opens first?', 'Nothing changes for people already using Solvarium. Customize > Default gives P6\'s set (General, Status, Resources, Predecessors, Successors) and opens on General.', mini(`<div class="btns">${btn('OK', { pri: true })}${btn('Cancel')}${btn('Apply')}<span class="isnew" style="display:inline-flex"><span class="newtag">P6 SET</span>${btn('Default')}</span>${btn('Help')}</div>`, 360), 'Change the default in panels.js.'],
    ['D5', 'Where do edits go?', 'Schedule fields (type, calendar, dates, links) go through the one edit path: one undo step, then the schedule recalculates. Notes, discussion, feedback and documents are saved with the project: undo works, nothing recalculates. Viewers can read but not edit.', mini(`<div class="vbanner">Viewer: read only. Every box and button is disabled; nothing writes.</div>`, 420), 'None needed.'],
    ['D6', 'P6 fields that move dates (Duration Type, Expected Finish, Suspend / Resume, % complete type): does the engine use them?', 'First decision: store them, show them, import and export them, but do not schedule with them; the panel says "stored, not scheduled".',
      sk(mini(`${f('Expected Finish', '23-Aug-24', 'pk')}<span class="dimt" style="font-size:10.5px">stored, not scheduled</span>`, 220), mini(`${f('Expected Finish', '23-Aug-24', 'pk')}<span style="font-size:10.5px;color:var(--accent-2)">scheduled: aliased to the Spider / AIRL field; the P6 minute CPM reads it too</span>`, 220)), 'Drop the alias reader (P6BP-220): the fields stay stored and shown, not scheduled.',
      'Spider Project already has these fields under other names, and the engines we have read them. So a P6 import maps each P6 field onto its Spider / AIRL field and the current engines schedule with it (P6BP-220). Correction (owner, 11:50): a P6 minute CPM already exists too. Scheduling options (F19) offers three engines: the Solvarium day-grid CPM, the Spider minute CPM and the P6 minute CPM (it needs an XER in the version). The P6 minute CPM will read the same four fields, so its dates can be compared with P6 (P6BP-221). No second engine is built.', ['P6BP-220', 'P6BP-221']],
    ['D7', 'Discussion and Feedback: how do other people see them without a server user list?', 'They are saved in the project. The author is the signed-in name, or "You". Show All / Sent / Received filters by author.',
      mini(`<div class="post"><b>You</b><span>Rig arrives Monday; piling starts 12-Aug.</span><time>Less than 1 minute ago</time></div><div class="nbanner" style="margin-top:6px">Server sync: coming soon</div>`, 340), 'Move to the server store later.',
      'Discussion and Feedback reach other people through the project file (already so). Live sync through the server is a coming-soon feature (P6BP-222).', ['P6BP-222']],
    ['D8', 'Every grid in P6 has its own column dialog. One dialog or many?', 'One shared column dialog for every grid: Available and Selected lists, groups, move and order buttons, OK / Cancel / Apply / Default. Each grid has its own column list and remembers your choice.', mini(`<div style="display:flex;gap:6px;height:96px">${lst('Available Options', [['Dates', 'gc'], ['General', 'g'], ['Driving', 'i']])}${mv.replace('class="mv"', 'class="mv" style="zoom:.7"')}${lst('Selected Options', ['Activity ID', 'Relationship Type'])}</div>`, 420), 'None needed.'],
    ['D9', 'The old dock and the new panel: what are they called?', 'The new one is "Activity Details" (P6\'s own name; "Detail Aktivitas" in Indonesian) and opens by default. The old dock stays, unchanged, as "Bottom panel". A switch in the dock moves between them, and each project reopens the one you left open.', crop('b-layout', 270, 598, 420, 26, 'Real dock switch today: Activity Details and Bottom panel'), 'Rename the panel string.'],
    ['D10', 'Can P6\'s 31 shipped layouts ship in Solvarium?', 'Yes. Our .plf importer turns each one into Solvarium settings (columns, grouping, bars, timescale, panel tabs). The P6 files themselves never go into the repo. They appear in the Global group of the Open Layout dialog (PB22).', mini(`<div class="olist" style="height:118px"><div class="olh">Layout</div><div class="sc"><div class="r g">Global<span class="n">31</span></div><div class="r">Baseline vs. Current</div><div class="r sel">Gantt Chart</div><div class="r">Workload Analysis</div></div></div>`, 300), 'Ship only the three presets.'],
  ];
  const card = ([code, q, dec, look, undo, ans, ids]) => `<div class="dec${ans ? ' ans' : ''}"><div class="dch"><span class="dcode">${code}</span><h3>${q}</h3></div><div class="dcb"><div class="dct"><p><b>Decided:</b> ${dec}</p>${ans ? `<p class="oa"><b>Owner answer, 7 Nov 2026:</b> ${ans}</p><div style="display:flex;gap:6px;margin-bottom:6px">${ids.map(pill).join('')}</div>` : ''}<p class="undo"><b>If this is wrong:</b> ${undo}</p></div>${look ? `<div class="dlook"><span class="bal">What it looks like</span>${look}</div>` : ''}</div></div>`;
  const ids = ['P6BP-220', 'P6BP-221', 'P6BP-222'];
  ids.forEach(id => { if (!ROWS[id]) throw new Error('PB23: unknown PRD row ' + id); STORIES.push({ id, code: 'PB23', today: '' }); });
  const file = 'PB23-decisions.dc.html', h = SIZES[file] || 2600, name = 'Decisions D1-D10 in plain words';
  writeFileSync(`${R}/${file}`, page('PB23 ' + name, `<div class="cvr" style="gap:20px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">P6BP</span>PB23 · DECISIONS</span><h1>${name}</h1></div><p class="lead">The PRD settled ten questions so work could go on (table "Decided for owner"). Each card says the question, what was decided, what it looks like in the app, and what would undo it. D6 and D7 carry the owner\'s answers of 7 November 2026; they change the plan and add rows P6BP-220 to 222.</p><div class="decs">${D.map(card).join('')}</div></div>`, 'renderVals() { return {}; }', 1640, h));
  BOARDS.push({ file, code: 'PB23', name, h });
}

// ---------------------------------------------------------------- coverage self-check: every PRD row on a board or OUT with its reason
const onBoard = new Set(STORIES.map(s => s.id));
const lost = Object.keys(ROWS).filter(id => !onBoard.has(id) && !OUT.includes(id));
if (lost.length) throw new Error('PRD rows on no board: ' + lost.join(', '));
if (Object.keys(ROWS).length < 100) throw new Error('PRD parse looks short: ' + Object.keys(ROWS).length + ' rows');

// ---------------------------------------------------------------- cover, index, canvas.json
const cnt = (s) => STORIES.filter(x => ST[ROWS[x.id].st] === s).length;
const MH = SIZES['Main.dc.html'] || 1200;
writeFileSync(R + '/Main.dc.html', page('P6BP canvas', `<div class="cvr" style="min-height:1100px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">P6BP</span>canvas version 1 · 7 Nov 2026 · Before and After · reference strip</span><h1>P6 Activity Details in the Solvarium dock</h1></div><p class="lead">One board per part of the P6 Activity Details panel: the dock frame, the two dialogs, sixteen tabs, the two integration tabs and the status bar. Before = real capture of the U05 dock on main; After = drawn with the app's own tokens and dock CSS between real chrome slices. PRD docs/requirements/p6-bottom-panel.prd.md; roadmap docs/roadmap/p6-bottom-panel.md. Sample project: Riverside Depot demo (synthetic), activity A7 Piling — zone A.</p>
<div class="stl"><div><b>${BOARDS.length}</b><span>boards (PB01-PB23)</span></div><div><b>${STORIES.length}</b><span>PRD rows on boards (${OUT.length} more out: layouts, wave 7)</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new (${cnt('new')}) + partial (${cnt('partial')})</span></div></div>
<div class="two"><div class="blk"><h2>Tiers</h2><ul><li><b>P0, frame and the five P6 default tabs:</b> PB01 dock, PB02 Customize, PB03 column chooser, PB04 General, PB05 Status, PB06 Resources, PB07 Predecessors, PB08 Successors</li><li><b>P1, the other tabs:</b> PB09 Relationships, PB10 Codes, PB11 Discussion, PB12 Expenses, PB13 Feedback, PB14 Notebook, PB15 Risks, PB16 Steps, PB17 Summary, PB18 UDF, PB19 WPs & Docs</li><li><b>P2:</b> PB20 Tasks and Contract Management Docs (off by default), PB21 status bar</li><li><b>Layouts and decisions:</b> PB22 Open Layout dialog (31 P6 Global layouts), PB23 decisions D1-D10 in plain words with the owner answers</li><li><b>Not drawn:</b> P6BP-150 to 173, the activity-table layouts (the table above the panel, wave 7, D3)</li></ul></div>
<div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="display:inline-block;padding:0 6px"><span class="newtag">NEW</span>yellow outline</span> = the app has nothing like it</li><li><span class="part" style="display:inline-block;padding:0 6px"><span class="parttag">PARTIAL</span>amber dashed</span> = part exists; its note says where (Exists) and what is missing</li><li>Dark notes under the window = behaviour a still cannot show: <b>bold trigger</b>, then the result</li><li>Pills: <span class="wst built">Built</span> <span class="wst partial">Partial</span> <span class="wst new">New</span>, read from the PRD status column by build.mjs</li><li>Header buttons: Before (real capture), After, then every state (empty, error, viewer, milestone, WBS row)</li><li>Reference strip: cropped P6 Professional shots of the same screen</li></ul></div></div>
<div class="blk"><h2>Sources</h2><ul><li>PRD rows P6BP-001 to 307, decisions D1-D10 and the owner answers to D6 and D7 (docs/requirements/p6-bottom-panel.prd.md)</li><li>P6 evidence: live notes, static form evidence, gap audit, 26 shots (PrimaveraP6 workspace, read-only)</li><li>Before: capture.mjs on :33101, main at 29cc0c9b3, 1600 x 1000</li><li>Tokens: app/src/styles.css :root; dock CSS: app/src/workspace/shell/shell-bottom.css (both read by build.mjs)</li></ul></div></div>`, 'renderVals() { return {}; }', 1640, MH));
const IH = SIZES['Index.dc.html'] || 4000;
const outRows = OUT.map(id => `<tr><td><b>${id}</b></td><td>${short(ROWS[id].req, 120)}</td><td><span class="wst out">Out</span></td><td>Not drawn: activity-table layout, wave 7 (D3)</td></tr>`).join('');
writeFileSync(R + '/Index.dc.html', page('Index of stories', `<div class="cvr"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every PRD row and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Row</th><th>What</th><th style="width:90px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.slice().sort((a, b) => a.id.localeCompare(b.id)).map(s => { const r = ROWS[s.id], st = ST[r.st]; return `<tr><td><b>${s.id}</b></td><td>${short(r.req, 120)}${st === 'partial' ? `<br><span class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${short(r.acc, 140)}</span>` : ''}</td><td><span class="wst ${st}">${STAT[st]}</span></td><td>${s.code} · ${BOARDS.find(b => b.code === s.code).name}</td></tr>`; }).join('')}${outRows}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, gx = 80, gy = 120, b = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: MH, title: 'Cover: P6 Activity Details bottom panel' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every PRD row and its board' } };
const top = 300 + Math.max(MH, IH) + 400;
let y = top;
for (let i = 0; i < BOARDS.length; i += 4) { const row = BOARDS.slice(i, i + 4), rh = Math.max(...row.map(x => x.h)); row.forEach((x, j) => { b[x.file] = { x: j * (Wb + gx), y, w: Wb, h: x.h, title: `${x.code} · ${x.name}`, is_interactive: x.code !== 'PB23' }; }); y += rh + gy; }
const notes = { 'n-start': { x: 0, y: 0, text: 'P6 Activity Details bottom panel: start here', kind: 'title1', maxW: 3360 }, 'n-boards': { x: 0, y: top - 300, text: 'Boards PB01-PB23: Before (real), After and every state', kind: 'title1', maxW: 6800 } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-07T00:00:00Z' }, title: 'Solvarium P6 Activity Details bottom panel', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log('boards', BOARDS.length, 'stories', STORIES.length, 'out', OUT.length, 'built', cnt('built'), 'partial', cnt('partial'), 'new', cnt('new'), Object.keys(SIZES).length ? '(heights from renders/sizes.json)' : '(default heights: run render.mjs, then build again)');
