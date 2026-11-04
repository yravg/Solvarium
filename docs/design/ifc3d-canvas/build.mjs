// Writes the IFC / BIM 3D canvas (BIM boards BM01..BM11) into project/: PRD docs/requirements/ifc-bim-3d.prd.md, matrix
// docs/requirements/ifc-bim-3d.coverage.md, roadmap docs/roadmap/ifc-bim-3d.md, handoff docs/handoff/ifc-bim-3d.md. Design source, not part of the app.
// Board format: the Milestone feature-windows format through ../dash-canvas/kit.mjs (page shell, real chrome, markers, aside), as the IS and ALICE canvases.
// Before = real screenshots of :33033 taken by capture.mjs (F12 IFC 4D tab: empty, schematic tiles, 3D boxes) and the Assure ribbon from ../is-canvas.
// After bodies use the app's own component CSS (project/app.css, dumped from the running app: c7-btn, c7-chip, c7-tabs, c7-seg) and the
// app's full-colour toolbar icons (app/src/workspace/logic/p6Icons.js). Layout follows the reference product's arrangement (element tree left, 3D
// in the middle, properties right, schedule strip below) in Solvarium's own windows. Clean room: no vendor text, logos or images.
// Sample: one synthetic two-storey frame (2 levels x 4 columns + 2 walls + slab, and a roof slab; 15 elements), the same file capture.mjs loads.
// Run: node capture.mjs && node build.mjs && node ../dash-canvas/render.mjs <this>/project <this>/renders
import { writeFileSync, readFileSync, copyFileSync } from 'fs';
import { fileURLToPath } from 'url';
import * as K from '../dash-canvas/kit.mjs';
import { GCSS, GSTEPS, iconOf } from '../is-canvas/gtab.mjs';
import { P6_ICONS } from '../../../app/src/workspace/logic/p6Icons.js';
const { nw, pt, sn, flow, chrome, shot, pill, tbl } = K;
const HERE = (f) => fileURLToPath(new URL(f, import.meta.url));
const R = process.argv[2] || HERE('project');
// REFS=1 (publish build only; output dir = argv[2] in the scratchpad, never git): under every board, a strip of reference frames from the
// webinar (ZVbCkgO2hOE). The frames live only in the canvas's private asset store (/_blob/ ids copied from the IS canvas, 4 Nov); the
// time is the frame's time as the IS canvas recorded it. Boards with no matching frame say so.
const F = { tree4d: ['540be532d0fe99799aa484cc4caf99dc', '0:16:40', 'spatial tree, schedule viewer and schedule animation panel'], qto: ['1f9ef61c070f95b9c5d429240212a91d', '0:13:02', 'spatial tree with a storey selected, 3D view, quantity takeoff panel'],
  sets4d: ['2d377a5d78aa09b25f403e0a98000aed', '0:35:36', 'selection sets tree, 4D view coloured by phase, completed cost and %'], cost: ['79dff8a98f5567b9fda3758b19b39ffc', '0:10:10', 'groups of works sets, 3D view, cost items assigned to elements'] };
const REF_OF = { BM01: ['qto', 'tree4d'], BM02: ['tree4d', 'qto'], BM03: ['sets4d', 'cost'], BM04: [], BM05: ['cost', 'sets4d'], BM06: ['tree4d', 'sets4d'], BM07: ['sets4d'], BM08: ['qto', 'sets4d'], BM09: [], BM10: [], BM11: ['cost', 'qto'] };
const NOREF = { BM04: 'no section or measure screen in the recorded frames', BM09: 'no clash screen in the recorded frames (the reference ribbon has a Clash Detection tab, frame 0:13:02)', BM10: 'no federated-model screen in the recorded frames' };
const REFS = !!process.env.REFS, RH = 460;
const refStrip = (code) => { const l = REF_OF[code] || [];
  const fig = (k) => { const [id, at, what] = F[k]; return `<figure style="margin:0;display:flex;flex-direction:column;gap:6px;width:520px"><img src="/_blob/${id}" alt="Reference frame at ${at}: ${what}" style="width:520px;height:293px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px"><figcaption style="font-size:12px;color:#525252">Reference: webinar ZVbCkgO2hOE at ${at} · ${what}</figcaption></figure>`; };
  return `<section style="flex:none;height:${RH - 40}px;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box"><h3 style="margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252">Reference: the original UI <span style="text-transform:none;font-weight:400;color:#737373;letter-spacing:0">private canvas only, never in git</span></h3><div style="display:flex;gap:16px">${l.length ? l.map(fig).join('') : `<div style="width:1060px;height:293px;display:flex;align-items:center;justify-content:center;background:#F5F5F5;border:1px dashed #D4D4D4;border-radius:6px;color:#737373">Reference: ${NOREF[code]}</div>`}</div></section>`; };
const withRefs = (f, s) => { const code = (f.match(/\/(BM\d\d)-[^/]*\.dc\.html$/) || [])[1]; if (!REFS || !code) return s;
  return s.replace('<div class="board">', `<div class="board" style="height:${1600 + RH}px">`).replace('"height":1600}', `"height":${1600 + RH}}`).replace(/<\/div>\n<\/x-dc>/, refStrip(code) + '</div>\n</x-dc>'); };
const write = (f, s) => writeFileSync(f, withRefs(f, s).replace(/· (MVP|MILESTONES 5-7) · DASHBOARD/g, '· IFC / BIM 3D').replace(/class="src">DSH</g, 'class="src">BIM<').replace(/dash\.css/g, 'bim.css').replace('<link rel="stylesheet" href="a2.css">', '<link rel="stylesheet" href="a2.css">\n<link rel="stylesheet" href="app.css">'));
const board = (o) => K.board(R, write, o);
for (const f of ['support.js', 'a2.css']) copyFileSync(HERE('../dash-canvas/project/' + f), R + '/' + f);

// ---------------------------------------------------------------- icons: the app's full-colour set (owner's global rule)
const ic = (id, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" style="flex:none">${P6_ICONS[id] || P6_ICONS.activities}</svg>`;
// viewer toolbar: [icon id, label]; groups split by '|'
const TOOL = [['project-open', 'Open'], ['add', 'Add model'], '|', ['zoom-fit', 'Fit'], ['zoom-in', 'Zoom in'], ['zoom-out', 'Zoom out'], ['refresh', 'Home'], ['spotlight', 'Walk'], '|',
  ['select-all', 'Select'], ['filter', 'Isolate'], ['hide-left', 'Hide'], ['stored-image', 'X-ray'], '|', ['box-template', 'Section box'], ['tabs-h', 'Plane'], ['timescale', 'Measure'], '|',
  ['chart-view', 'Colour by'], ['progress-line', '4D'], ['curves', '5D'], ['checker', 'Clash'], '|', ['print', 'Snapshot']];
const toolbar = (on = [], dim = []) => `<div class="tbar">${TOOL.map(t => t === '|' ? '<i class="tsep"></i>' : `<span class="tb${on.includes(t[1]) ? ' on' : ''}${dim.includes(t[1]) ? ' off' : ''}" title="${t[1]}">${ic(t[0])}<em>${t[1]}</em></span>`).join('')}</div>`;

// ---------------------------------------------------------------- the one sample: a synthetic two-storey frame
// element: [id, class, name, level, lo xyz, size xyz, activity]
const ELS = [];
for (const [lv, z] of [[1, 0], [2, 4]]) {
  [[0.5, 0.5], [10.5, 0.5], [0.5, 6.5], [10.5, 6.5]].forEach(([x, y], i) => ELS.push([`C${lv}${i + 1}`, 'IfcColumn', `Column L${lv}-${i + 1}`, lv, [x, y, z], [1, 1, 4], `A${lv}10`]));
  ELS.push([`W${lv}1`, 'IfcWall', `Wall L${lv} south`, lv, [1.5, 0, z], [9, 0.4, 3], `A${lv}20`], [`W${lv}2`, 'IfcWall', `Wall L${lv} west`, lv, [0, 1.5, z], [0.4, 5, 3], `A${lv}20`]);
  ELS.push([`S${lv}`, 'IfcSlab', `Slab L${lv}`, lv, [0, 0, z + 4 - 0.3], [12, 8, 0.3], `A${lv}30`]);
}
ELS.push(['RF', 'IfcSlab', 'Roof slab', 3, [0, 0, 8], [12, 8, 0.4], 'A400']);
const ACTS = [['A110', 'Columns L1', '15-Jul', '26-Jul'], ['A120', 'Walls L1', '22-Jul', '02-Aug'], ['A130', 'Slab L2 pour', '05-Aug', '16-Aug'], ['A210', 'Columns L2', '19-Aug', '30-Aug'],
  ['A220', 'Walls L2', '26-Aug', '06-Sep'], ['A230', 'Roof slab pour', '09-Sep', '20-Sep'], ['A400', 'Roof finishes', '23-Sep', '04-Oct']];
// 4D state of an activity id at date step `at` 0..6 (one activity finishes per step, in order)
const ORDER = ['A110', 'A120', 'A130', 'A210', 'A220', 'A230', 'A400'];
const stOf = (act, at) => { const i = ORDER.indexOf(act); return i < 0 ? 'unbound' : i < at ? 'done' : i === at ? 'progress' : 'notstarted'; };
const COLOR = { done: ['#0A7473', '#075453'], progress: ['url(#hatch)', '#8A5A00'], notstarted: ['#E5E5E5', '#A3A3A3'], unbound: ['none', '#A3A3A3'], ghost: ['#F2F2F2', '#D4D4D4'], sel: ['#2563EB', '#1E3A8A'], late: ['#FCA5A5', '#B91C1C'] };
// isometric drawing of the frame; paint(el) -> COLOR key; o.clip = max z shown (section box), o.extra = svg overlay
function iso(w, h, paint, o = {}) {
  const S = o.s || 22, ox = w / 2 + 20, oy = h - 40;
  const P = ([x, y, z]) => [ox + (x - y) * 0.866 * S, oy - (x + y) * 0.5 * S - z * S];
  const list = ELS.filter(e => !o.clip || e[4][2] < o.clip).map(e => ({ e, d: e[4][2] + e[5][2] / 2 - (e[4][0] + e[5][0] / 2 + e[4][1] + e[5][1] / 2) * 0.35 })).sort((a, b) => a.d - b.d);
  let g = '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#FDF3DC"/><line x1="0" y1="0" x2="0" y2="6" stroke="#C98A2B" stroke-width="2.4"/></pattern></defs>';
  for (const { e } of list) {
    const [x, y, z] = e[4], [a, b, c] = e[5], top = Math.min(z + c, o.clip || 99), st = paint(e), [fill, line] = COLOR[st] || COLOR.notstarted;
    const q = (pts) => pts.map(P).map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
    const dash = st === 'unbound' ? ' stroke-dasharray="4 3"' : '', op = st === 'ghost' ? ' opacity=".55"' : '';
    g += `<g${op}><polygon points="${q([[x, y, z], [x + a, y, z], [x + a, y, top], [x, y, top]])}" fill="${fill}" stroke="${line}"${dash} fill-opacity=".92"/>`
      + `<polygon points="${q([[x, y, z], [x, y + b, z], [x, y + b, top], [x, y, top]])}" fill="${fill}" stroke="${line}"${dash} fill-opacity=".78"/>`
      + `<polygon points="${q([[x, y, top], [x + a, y, top], [x + a, y + b, top], [x, y + b, top]])}" fill="${fill}" stroke="${line}"${dash}/></g>`;
  }
  if (o.clip) g += `<text x="12" y="20" font-size="11" fill="#B45309" font-family="Inter">section box: top at +${o.clip.toFixed(1)} m</text>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${o.label || '3D view of the two-storey frame'}">${g}${o.extra || ''}</svg>`;
}
const cube = '<div class="vcube" aria-label="View cube"><b>TOP</b><span>FRONT</span><span>LEFT</span></div>';
const legend = (rows) => `<div class="lgd">${rows.map(([k, l, n]) => `<span><i class="sw ${k}"></i>${l}${n != null ? ` <b>${n}</b>` : ''}</span>`).join('')}</div>`;
const count = (at) => { const c = { done: 0, progress: 0, notstarted: 0, unbound: 0 }; ELS.forEach(e => c[stOf(e[6], at)]++); return c; };

// ---------------------------------------------------------------- the viewer window (one layout for every board)
const tabs3 = (on) => `<div class="c7-tabs" role="tablist">${['Spatial', 'Class', 'Sets'].map(t => `<button type="button" class="c7-tab" role="tab" aria-selected="${t === on}">${t}</button>`).join('')}</div>`;
const TREE = (sel = '', mode = 'Spatial') => {
  const lv = (n, kids) => `<li><span class="tw">▾</span>${ic('wbs', 14)}<b>${n}</b><ul>${kids}</ul></li>`;
  const it = (e) => `<li class="${e[0] === sel ? 'on' : ''}"><span class="tw"></span><input type="checkbox" checked aria-label="Show ${e[2]}">${ic(e[1] === 'IfcColumn' ? 'bars' : e[1] === 'IfcWall' ? 'table' : 'layout-new', 14)}${e[2]}<em>${e[1]}</em></li>`;
  const byLv = (l) => ELS.filter(e => e[3] === l);
  const spatial = lv('Two-storey frame.ifc', lv('Site', lv('Building A', lv('Level 1', byLv(1).slice(0, 4).map(it).join('') + `<li class="more">+ ${byLv(1).length - 4} more</li>`) + lv('Level 2', byLv(2).slice(0, 3).map(it).join('') + `<li class="more">+ ${byLv(2).length - 3} more</li>`) + lv('Roof', byLv(3).map(it).join('')))));
  const byClass = ['IfcColumn', 'IfcWall', 'IfcSlab'].map(c => `<li><span class="tw">▸</span>${ic('group', 14)}<b>${c}</b><em>${ELS.filter(e => e[1] === c).length}</em></li>`).join('');
  return `<div class="pane tree">${tabs3(mode)}<div class="srch">${ic('find', 14)}<span>Find element</span></div><ul class="tr">${mode === 'Class' ? byClass : spatial}</ul></div>`;
};
const actOf = (id) => ACTS.find(a => a[0] === id) || ['', '', '', ''];
const PROPS = (e) => !e ? `<div class="pane props"><h5>Properties</h5><p class="c7-note">Click an element in the 3D view or the tree.</p></div>` : `<div class="pane props"><h5>${e[2]}</h5><span class="c7-chip info">${e[1]}</span>
<table class="kv"><tr><th colspan="2">Identity</th></tr><tr><td>GlobalId</td><td class="c7-mono">2f${e[0]}x9QkLm0</td></tr><tr><td>Name</td><td>${e[2]}</td></tr><tr><td>Level</td><td>${e[3] === 3 ? 'Roof' : 'Level ' + e[3]}</td></tr>
<tr><th colspan="2">Pset_${e[1].slice(3)}Common</th></tr><tr><td>LoadBearing</td><td>${e[1] === 'IfcWall' ? 'False' : 'True'}</td></tr><tr><td>FireRating</td><td>REI 90</td></tr>
<tr><th colspan="2">Quantities</th></tr><tr><td>Height</td><td>${e[5][2].toFixed(2)} m</td></tr><tr><td>Volume</td><td>${(e[5][0] * e[5][1] * e[5][2]).toFixed(2)} m³</td></tr>
<tr><th colspan="2">Schedule</th></tr><tr><td>Activity</td><td><b>${e[6]}</b> ${actOf(e[6])[1]}</td></tr><tr><td>Planned</td><td>${actOf(e[6])[2]} → ${actOf(e[6])[3]}</td></tr></table></div>`;
const viewer = ({ left = TREE(), right = PROPS(null), center, bottom = '', title = 'Model viewer', on = [], dim = [], status = '' }) => `<div class="fw bim"><div class="wt"><b>${title}</b><span class="dim">· Two-storey frame.ifc · IFC4</span><span class="sp"></span><i>☆</i><i>⤢</i><i>✕</i></div>
${toolbar(on, dim)}<div class="vb">${left}<div class="cv">${center}</div>${right}</div>${bottom}<div class="vst">${status || '15 elements · 3 levels · 3 classes · units m · 0 hidden'}</div></div>`;
const frame = (paint, o = {}) => `${cube}${iso(560, 400, paint, o)}${o.over || ''}`;
const all = (st) => () => st;
const pick = (id) => (e) => e[0] === id ? 'sel' : 'notstarted';
const el = (id) => ELS.find(e => e[0] === id);
const page = (inner, notes) => chrome(inner, [flow(...notes.map(sn))]);
const ALLTOOLS = TOOL.filter(t => t !== '|').map(t => t[1]);

writeFileSync(R + '/bim.css', readFileSync(HERE('../dash-canvas/base.css'), 'utf8') + String.raw`
.cap{padding:12px 16px;font-size:13px;line-height:19px;color:#404040;border-top:1px solid #E5E5E5;background:#FAFAFA}
.fw{background:#fff;border:1px solid var(--line-strong);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);display:flex;flex-direction:column;min-width:0;margin:10px auto}
.fw>.wt{height:32px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-size:13px}.fw>.wt b{font-weight:600}.fw>.wt .sp{flex:1}.fw>.wt i{font-style:normal;color:var(--ink-faint)}
.bim{width:1060px}
.tbar{display:flex;align-items:center;gap:2px;padding:4px 8px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.tbar .tb{display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:46px;padding:3px 0;border-radius:5px;font-size:10px;color:#404040}.tbar .tb em{font-style:normal;white-space:nowrap}
.tbar .tb.on{background:#E6F2F1;box-shadow:inset 0 0 0 1px #0A7473;color:#0A3F3E;font-weight:600}.tbar .tb.off{color:#A3A3A3}.tbar .tb.off svg{filter:grayscale(1);opacity:.5}.tbar .tsep{width:1px;height:30px;background:var(--line);margin:0 3px}
.vb{display:grid;grid-template-columns:230px 1fr 250px;height:430px;min-height:0}
.pane{border-right:1px solid var(--line);padding:6px 8px;overflow:hidden;font-size:12px;display:flex;flex-direction:column;gap:6px}.pane.props{border-right:0;border-left:1px solid var(--line)}
.pane h5{margin:0;font-size:13px;font-weight:600}
.srch{display:flex;align-items:center;gap:6px;height:24px;border:1px solid var(--line-strong);border-radius:5px;padding:0 6px;color:#737373}
.tr,.tr ul{list-style:none;margin:0;padding:0}.tr ul{padding-left:12px}.tr li{display:block;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tr li>svg,.tr li>input{vertical-align:-3px;margin-right:4px}.tr li>input{width:12px;height:12px;margin:0 4px 0 0}.tr .tw{display:inline-block;width:12px;color:#737373}.tr em{font-style:normal;color:#A3A3A3;margin-left:6px;font-size:11px}
.tr li.on{background:#DBEAFE;border-radius:3px}.tr .more{color:#737373;padding-left:28px}
.kv{border-collapse:collapse;width:100%;font-size:11.5px}.kv th{text-align:left;font-weight:600;padding:6px 0 2px;color:#404040;border-bottom:1px solid var(--line)}.kv td{padding:2px 0;vertical-align:top}.kv td:first-child{color:#737373;width:44%}
.cv{position:relative;background:linear-gradient(#FAFAFA,#F0F0F0);display:flex;align-items:center;justify-content:center;overflow:hidden}
.vcube{position:absolute;right:10px;top:10px;width:54px;height:54px;border:1px solid #D4D4D4;background:#fff;border-radius:4px;display:grid;grid-template-rows:1fr 1fr;grid-template-columns:1fr 1fr;font:600 8px Inter;color:#525252;text-align:center;align-items:center}.vcube b{grid-column:span 2;border-bottom:1px solid #E5E5E5}
.vst{height:24px;display:flex;align-items:center;padding:0 10px;border-top:1px solid var(--line);font-size:11.5px;color:#525252;background:#FAFAFA}
.lgd{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;align-items:center}.lgd span{display:inline-flex;align-items:center;gap:5px}.sw{width:12px;height:12px;border-radius:2px;display:inline-block;border:1px solid #A3A3A3}
.sw.done{background:#0A7473;border-color:#075453}.sw.progress{background:repeating-linear-gradient(45deg,#FDF3DC 0 3px,#C98A2B 3px 5px)}.sw.notstarted{background:#E5E5E5}.sw.unbound{border-style:dashed}.sw.sel{background:#2563EB}.sw.late{background:#FCA5A5;border-color:#B91C1C}.sw.early{background:#15803D}
.strip{border-top:1px solid var(--line);padding:6px 10px;display:flex;flex-direction:column;gap:6px;font-size:12px}
.strip .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.track{position:relative;height:8px;border-radius:4px;background:#E5E5E5;flex:1;min-width:260px}.track b{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#0A7473}.track u{position:absolute;top:-4px;width:2px;height:16px;background:#B91C1C}
.mini-g{width:100%;border-collapse:collapse;font-size:11.5px}.mini-g td{padding:2px 4px;border-bottom:1px solid #F2F2F2;white-space:nowrap}.mini-g .bar{position:relative;height:10px;background:#F5F5F5;width:360px}.mini-g .bar i{position:absolute;top:1px;height:8px;border-radius:2px;background:#0A7473}
.mini-g tr.on td{background:#DBEAFE}
.ovl{position:absolute;left:12px;bottom:12px;background:#fff;border:1px solid #D4D4D4;border-radius:6px;padding:6px 8px;font-size:11.5px;box-shadow:0 4px 10px rgba(0,0,0,.08)}
.empty{border:1px dashed var(--line-strong);border-radius:6px;padding:22px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--ink-dim);margin:30px}
.alert{border:1px solid #F5C2C2;background:#FDECEC;border-radius:6px;padding:8px 10px;font-size:12px;display:flex;flex-direction:column;gap:2px}.alert b{color:#B91C1C}
.acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rule{display:flex;gap:6px;align-items:center;font-size:12px;flex-wrap:wrap}.sel{height:24px;border:1px solid var(--line-strong);border-radius:4px;padding:0 6px;display:inline-flex;align-items:center;gap:6px;background:#fff;min-width:96px;justify-content:space-between;font-size:12px}
${GCSS}
`);
const sel = (v) => `<span class="sel">${v}<i style="font-style:normal">▾</i></span>`;
const btn = (t, k = '') => `<button type="button" class="c7-btn${k ? ' ' + k : ''}"${k === 'disabled' ? ' disabled' : ''}>${t}</button>`;
const chip = (k, t) => `<span class="c7-chip ${k}">${t}</span>`;

// ---------------------------------------------------------------- BM01 3D viewer window
board({ file: 'BM01-viewer', code: 'BM01', tier: 'B1', name: '3D model viewer: open an IFC model and navigate it',
  ext: 'IFC 4D binding tab of Export (F12): reads STEP text, draws one box per element with a simple orbit (windows/F12Ifc3d.jsx, logic/ifcView.js, logic/ifcBind.js readIfc)',
  lives: 'New window <b>Model viewer</b> (category Plan), opened from the Model tab steps 1 and 7 and from F12 "Open in viewer"; the F12 tab keeps its schematic and box views.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-3d', 'F12 IFC 4D tab, 3D box view today', 'Today: the IFC 4D tab of Export draws each element as one box (extruded rectangles, circles and bounding boxes only), orbit and zoom with mouse or keys, no pan, no element tree, no properties, no real geometry. Elements with other geometry are counted as "no box".') },
    { id: 'after', label: 'After', html: page(pt(viewer({ center: frame(all('notstarted')), on: ['Select'] }), 'box view with orbit, zoom and keyboard orbit in F12 (F12Ifc3d.jsx, ifcView.js)', 'real geometry, pan, fit, view cube, walk, tree, properties, own window'), ['<b>Drag with the left button</b>: orbit; <b>right or middle button</b>: pan; <b>wheel</b>: zoom at the cursor; <b>F</b> or Fit: the whole model fits; Home view: back to the iso view.', '<b>Click a face of the view cube</b>: the camera turns to Top, Front or Left; the tree and properties keep the selection.', '<b>Keyboard</b>: arrow keys orbit, Shift + arrows pan, + / − zoom, Tab moves into the tree.']) },
    { id: 'loading', label: 'Loading', html: page(nw(viewer({ center: `<div class="empty" style="background:#fff"><b style="color:var(--ink)">Reading Two-storey frame.ifc (48 MB)</b><progress class="c7-prog" max="100" value="62" style="width:320px"></progress>Geometry is built in the background; the tree fills first. ${btn('Cancel')}</div>`, dim: ALLTOOLS, status: 'reading 62 % · 9,412 of 15,180 elements' })), ['<b>Open a large model</b>: the tree and counts appear first, the geometry streams in; the app stays usable.', '<b>Cancel</b>: nothing is kept; the previous model, if any, stays open.']) },
    { id: 'error', label: 'Error', html: page(nw(viewer({ center: `<div class="empty" style="background:#fff"><div class="alert" role="alert"><b>This file could not be opened</b><span>Schema IFC2X2_FINAL is not supported. Supported: IFC2X3, IFC4, IFC4X3.</span></div>${btn('Open another file', 'primary')}</div>`, left: `<div class="pane tree">${tabs3('Spatial')}<p class="c7-note">No model open.</p></div>`, dim: ALLTOOLS.filter(t => t !== 'Open'), status: 'no model' })), ['<b>Open an unsupported schema, a broken file or one over the size limit</b>: the message names the reason and the supported list; the project is untouched.', '<b>No project open</b>: the window opens and models can be viewed; linking is off with "Open a project to link activities".']) },
  ],
  side: { must: ['Real geometry (all IFC body types), not one box per element', 'Orbit, pan, zoom at cursor, fit, home view, view cube; walk mode', 'Toolbar with the app\'s full-colour icons', 'Tree left, 3D middle, properties right, status line with counts and units', 'Loading with progress and cancel; tree first', 'Clear error: schema, broken file, size; supported list shown', 'Keyboard navigation; 1024 px; light and dark', 'Geometry never stored in the project; only links and view state'],
    motion: [['Fit / view cube', 'camera eases in 250 ms'], ['Reduce Motion', 'camera jumps, no easing']],
    stories: [['BIM-001', 'partial', 'Open an IFC model in a 3D viewer', 'F12 IFC tab reads STEP text and draws boxes (F12Ifc3d.jsx)', 'real geometry, own window, toolbar, status line'], ['BIM-002', 'partial', 'Navigate: orbit, pan, zoom, fit, views', 'orbit + zoom + keyboard orbit (logic/ifcView.js)', 'pan, zoom at cursor, fit, view cube, walk'], ['BIM-003', 'new', 'Load large models in the background with progress and cancel']],
    where: '<span><b>Screen:</b> new window Model viewer (F187 proposed).</span><span><b>Engine:</b> the pinned CadCraft build (roadmap step 1), consumed like GridCraft: built into a gitignored output, never edited.</span><span><b>Keeps:</b> F12 IFC tab, its testids (f12-ifc-*) and test:ifc3d / test-ifc3d-ui.</span>' } });

// ---------------------------------------------------------------- BM02 element tree + properties
board({ file: 'BM02-tree-properties', code: 'BM02', tier: 'B1', name: 'Element tree and properties: spatial and class breakdown, property sets, quantities',
  ext: 'F12 IFC tab element-group table (class + name groups, counts) and ALICE baseline element props (analysis/alice/ifcModel.js: Length, Width, Height, Volume, Level)',
  lives: '<b>Model viewer</b> window, left and right panes; the same tree feeds selection sets (BM03) and linking (BM05).',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-tiles', 'F12 IFC 4D tab, group table and tiles today', 'Today: one flat table of element groups (class + name with the number cut off), counts, the bound activity and its state. No project / site / building / storey tree, no element-level row, no property sets or quantities.') },
    { id: 'after', label: 'Spatial', html: page(pt(viewer({ left: TREE('C21'), right: PROPS(el('C21')), center: frame(pick('C21')) }), 'class + name group table (F12) and box-derived Length / Width / Height / Volume / Level (ifcModel.js)', 'spatial tree, element rows, property sets, quantity sets, find'), ['<b>Click "Column L2-1" in the tree</b>: it is selected in 3D (blue) and its properties show on the right: identity, property sets, quantities, linked activity.', '<b>Untick a level</b>: its elements hide in 3D; the status line counts hidden elements.', '<b>Double-click a tree row</b>: the camera fits that element or branch.']) },
    { id: 'class', label: 'By class', html: page(nw(viewer({ left: TREE('', 'Class'), right: PROPS(el('W11')), center: frame((e) => e[1] === 'IfcWall' ? 'sel' : 'ghost') })), ['<b>Tab "Class"</b>: the same elements grouped by IFC class with counts; clicking a class selects all its elements.', '<b>Find element</b>: type a name, GlobalId or property value; matches highlight in tree and 3D.']) },
    { id: 'empty', label: 'No selection', html: page(nw(viewer({ center: frame(all('notstarted')) })), ['<b>Nothing selected</b>: the properties pane says how to select; no pane is empty without a reason.', '<b>Element with no property sets</b>: Identity and Quantities still show; missing sets are not invented.']) },
  ],
  side: { must: ['Tree tabs: Spatial (project, site, building, storey, element), Class, Sets', 'Visibility tick per node; hidden count in status', 'Find by name, GlobalId or property value', 'Properties: identity, every property set, quantities, linked activity', 'Tree and 3D selection always in step', 'Large trees virtualised (10 000+ rows)'],
    motion: [['Select', 'highlight at once; fit eases 250 ms'], ['Reduce Motion', 'no easing']],
    stories: [['BIM-010', 'partial', 'Spatial element tree', 'flat class + name group table in F12', 'spatial hierarchy, per-element rows, visibility ticks'], ['BIM-011', 'new', 'Tree by IFC class with counts'], ['BIM-012', 'partial', 'Properties: identity, property sets, quantities', 'ALICE baseline derives Length / Width / Height / Volume / Level from boxes', 'read IfcPropertySet and IfcElementQuantity; show them'], ['BIM-013', 'new', 'Find element by name, GlobalId or property']],
    where: '<span><b>Screen:</b> Model viewer left and right panes.</span><span><b>Data:</b> the engine\'s spatial structure and property reader; the project keeps only GlobalIds in links.</span>' } });

// ---------------------------------------------------------------- BM03 selection sets, isolate, x-ray
const setsPane = `<div class="pane tree">${tabs3('Sets')}
<ul class="tr"><li><span class="tw">▾</span>${ic('filter', 14)}<b>Smart sets</b><ul><li class="on">${ic('filter', 14)}Load-bearing L2<em>5</em></li><li>${ic('filter', 14)}Walls, all levels<em>4</em></li></ul></li><li><span class="tw">▾</span>${ic('assignments', 14)}<b>Manual sets</b><ul><li>${ic('assignments', 14)}Crane lifts week 6<em>3</em></li></ul></li></ul>
<div class="acts">${btn('New smart set')}${btn('Save selection')}</div></div>`;
const ruleBox = (n) => `<div class="pane props"><h5>Smart set: Load-bearing L2</h5><p class="c7-note">Elements that match every rule; it recounts when the model changes.</p>
<div class="rule">${sel('Level')}${sel('is')}${sel('Level 2')}</div><div class="rule">${sel('LoadBearing')}${sel('is')}${sel(n ? 'True' : 'False')}</div><div class="rule" style="color:#737373">+ Add rule</div>
<div class="acts">${n ? chip('good', n + ' elements') : chip('warn', '0 elements')}${btn('Isolate')}${btn('X-ray others')}</div></div>`;
board({ file: 'BM03-selection-sets', code: 'BM03', tier: 'B2', name: 'Selection sets: smart sets by rule, manual sets, isolate, hide and x-ray',
  ext: 'Nothing for models; the IS canvas board IS05 (scope sets by rule) draws the same rule editor for schedule scope',
  lives: '<b>Model viewer</b>, tree tab Sets; sets are reused by linking (BM05), colouring (BM07), quantities (BM08) and clash tests (BM09).',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-tiles', 'F12 IFC 4D tab today', 'Today: no sets. The only grouping is the automatic class + name group of the IFC 4D table; nothing can be hidden, isolated or saved.') },
    { id: 'after', label: 'Smart set', html: page(nw(viewer({ left: setsPane, right: ruleBox(5), center: frame((e) => e[3] === 2 && e[1] !== 'IfcWall' ? 'sel' : 'ghost'), on: ['Isolate', 'X-ray'] })), ['<b>New smart set</b>: pick a property, an operator and a value; the count and the 3D highlight update as you type.', '<b>X-ray others</b>: elements outside the set turn light grey and see-through; Isolate hides them; Esc shows all.', '<b>Save selection</b>: the elements selected by hand become a manual set (GlobalIds), kept on the project.']) },
    { id: 'none', label: 'No match', html: page(nw(viewer({ left: setsPane, right: ruleBox(0), center: frame(all('ghost')) })), ['<b>A rule that matches nothing</b>: the set shows 0 and stays saved; linking and clash tests that use it warn "empty set".', '<b>A property the model does not have</b>: listed greyed with "not in this model".']) },
  ],
  side: { must: ['Smart sets: rules over class, level, any property; AND within a set', 'Manual sets from a selection', 'Live count and highlight', 'Isolate, hide, x-ray, show all (Esc)', 'Sets kept on the project by rule or GlobalIds, never geometry', 'Empty-set and missing-property states'],
    motion: [['X-ray', 'fade 150 ms'], ['Reduce Motion', 'at once']],
    stories: [['BIM-020', 'new', 'Smart selection sets by property rules'], ['BIM-021', 'new', 'Manual selection sets'], ['BIM-022', 'new', 'Isolate, hide, x-ray and show all']],
    where: '<span><b>Screen:</b> Model viewer, Sets tab.</span><span><b>Data:</b> project ext (sets by rule or GlobalId list).</span><span><b>Reuse:</b> the IS05 rule editor of the IS canvas, one component for scope and model sets.</span><span><b>Reference:</b> webinar ZVbCkgO2hOE 0:21:26 (zone items from smart selection sets), IS matrix V13.</span>' } });

// ---------------------------------------------------------------- BM04 sections and clipping, measure
board({ file: 'BM04-sections', code: 'BM04', tier: 'B2', name: 'Sections and clipping: section box, section planes and measure',
  ext: 'Nothing: the box view in F12 has no clipping or measuring',
  lives: '<b>Model viewer</b> toolbar group Section box / Plane / Measure.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-3d', 'F12 3D box view today', 'Today: no section box, no plane, no measuring; the only way to look inside is to orbit.') },
    { id: 'after', label: 'Section box', html: page(nw(viewer({ center: frame(all('notstarted'), { clip: 6.2, label: '3D view cut by a section box at +6.2 m', over: '<div class="ovl"><b>Section box</b> · drag a face handle · <b>Reset</b> · <b>Fit to selection</b></div>' }), on: ['Section box'] })), ['<b>Section box</b>: a box around the model with six face handles; dragging a face cuts the model live.', '<b>Fit to selection</b>: the box shrinks to the selected elements (a level, a set).', '<b>Reset</b>: the box returns to the whole model.']) },
    { id: 'measure', label: 'Measure', html: page(nw(viewer({ center: frame(all('notstarted'), { extra: '<line x1="232" y1="290" x2="420" y2="198" stroke="#B91C1C" stroke-width="2"/><circle cx="232" cy="290" r="4" fill="#B91C1C"/><circle cx="420" cy="198" r="4" fill="#B91C1C"/><rect x="290" y="226" width="64" height="20" rx="4" fill="#fff" stroke="#B91C1C"/><text x="322" y="240" font-size="11" text-anchor="middle" fill="#B91C1C" font-family="Inter">10.00 m</text>' }), on: ['Measure'], right: PROPS(el('C11')) })), ['<b>Measure</b>: click two points; distance in model units, snapping to vertices and edges; Esc ends.', '<b>Plane</b>: click a face to cut along it; the plane moves by its arrow.']) },
  ],
  side: { must: ['Section box with six handles, reset, fit to selection', 'Section planes from a face, movable', 'Point-to-point measure with snapping, units shown', 'Cut state kept in the view, not in the model'],
    motion: [['Drag handle', 'cut follows the pointer'], ['Reduce Motion', 'same (direct manipulation)']],
    stories: [['BIM-030', 'new', 'Section box'], ['BIM-031', 'new', 'Section planes'], ['BIM-032', 'new', 'Measure distance']],
    where: '<span><b>Screen:</b> Model viewer toolbar.</span><span><b>Engine:</b> clipping and measuring from the pinned CadCraft build if it has them (see the matrix); otherwise our own layer.</span>' } });

// ---------------------------------------------------------------- BM05 schedule-to-element linking
const gRows = (on) => `<table class="mini-g">${ACTS.map((a, i) => `<tr class="${a[0] === on ? 'on' : ''}"><td><b>${a[0]}</b></td><td>${a[1]}</td><td>${a[2]}</td><td>${a[3]}</td><td>${chip(ELS.some(e => e[6] === a[0]) ? 'good' : 'warn', ELS.filter(e => e[6] === a[0]).length + ' el.')}</td><td><div class="bar"><i style="left:${i * 46}px;width:${i === 6 ? 46 : 70}px"></i></div></td></tr>`).join('')}</table>`;
board({ file: 'BM05-linking', code: 'BM05', tier: 'B1', name: 'Link schedule to elements: activity ⇄ elements, by hand, by set and by rule',
  ext: 'F12 IFC 4D binding: group-to-activity binding by hand or "Auto-bind by name" (logic/ifcBind.js autoBind, bindRows; kept in ext.F12.ifc)',
  lives: '<b>Model viewer</b> bottom strip (activities of the open project); the same links show in the Gantt as a column "Elements".',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-tiles', 'F12 IFC 4D binding today', 'Today: a whole element group (class + name) binds to one activity, from a drop-down or by matching words of the names. No element-level link, no link from a set, no link by rule, nothing in the Gantt.') },
    { id: 'after', label: 'Linked', html: page(pt(viewer({ left: TREE('C21'), right: PROPS(el('C21')), center: frame((e) => e[6] === 'A210' ? 'sel' : 'ghost'), bottom: `<div class="strip"><div class="row"><b>Activities</b>${chip('good', '15 of 15 elements linked')}${btn('Link selection to A210', 'primary')}${btn('Unlink')}${btn('Link by rule…')}</div>${gRows('A210')}</div>` }), 'group-to-activity binding by hand or by name words (F12, ifcBind.js autoBind)', 'element-level links, link from a set, link rules, both-way highlight, Gantt column'), ['<b>Click activity A210 Columns L2</b>: its four columns light up in 3D and in the tree; everything else is x-rayed.', '<b>Select elements, then "Link selection to A210"</b>: one undo step; an element moving from another activity gets a warning.', '<b>Click an element</b>: its activity row is highlighted in the strip and in an open Gantt.']) },
    { id: 'rule', label: 'By rule', html: page(nw(viewer({ center: frame((e) => e[1] === 'IfcColumn' ? 'sel' : 'ghost'), right: `<div class="pane props"><h5>Link by rule</h5><div class="rule">${sel('Activity name')}${sel('contains')}${sel('Class word')}</div><div class="rule">${sel('Activity name')}${sel('ends with')}${sel('Level')}</div>
<table class="kv"><tr><th colspan="2">Preview</th></tr><tr><td>A110 Columns L1</td><td>4 columns</td></tr><tr><td>A210 Columns L2</td><td>4 columns</td></tr><tr><td>A120 Walls L1</td><td>2 walls</td></tr><tr><td>A400 Roof finishes</td><td>${chip('warn', 'no match')}</td></tr></table><div class="acts">${btn('Apply 6 links', 'primary')}${btn('Cancel')}</div></div>` })), ['<b>Apply</b>: the preview\'s links are made in one undo step; activities without a match are listed, never guessed.', '<b>Re-open a changed model</b>: links follow GlobalIds; links to elements that vanished are listed as stale (as F12 does for groups today).']) },
    { id: 'none', label: 'No project', html: page(nw(viewer({ center: frame(all('unbound')), bottom: `<div class="strip"><div class="row"><b>Activities</b><span class="c7-note">Open a project to link activities. The model can be viewed without one.</span></div></div>`, status: '15 elements · no project open · links off' })), ['<b>No project open</b>: the strip says so; link buttons are off; the viewer works.', '<b>Viewer role</b>: links show but cannot change (same rule as F12 today).']) },
  ],
  side: { must: ['Activity ⇄ element highlight, both ways', 'Link selection or a set to an activity; unlink', 'Link by rule with a preview; unmatched listed', 'Links by GlobalId; stale links listed after a model change', 'Gantt column "Elements" (count) and filter "has no elements"', 'One undo step per action; viewer role read-only', 'No project open state'],
    motion: [['Highlight', 'at once'], ['Reduce Motion', 'same']],
    stories: [['BIM-040', 'partial', 'Link activities to model elements', 'group-to-activity binding in F12 (ifcBind.js)', 'element-level and set links, both-way highlight'], ['BIM-041', 'partial', 'Automatic linking', '"Auto-bind by name" words match (autoBind)', 'rules over properties and levels with a preview'], ['BIM-042', 'new', 'Elements column and filter in the Gantt'], ['BIM-043', 'partial', 'Links survive a model update', 'stale state for vanished groups (bindRows)', 'GlobalId links, element-level stale list']],
    where: '<span><b>Screen:</b> Model viewer bottom strip; Gantt column.</span><span><b>Data:</b> ext.F12.ifc grows from group binds to element / set links (migration keeps today\'s binds).</span><span><b>Rule:</b> nothing here changes dates; edits go through the normal undo path.</span>' } });

// ---------------------------------------------------------------- BM06 4D playback
const DATES = ['15-Jul', '29-Jul', '12-Aug', '26-Aug', '09-Sep', '23-Sep', '07-Oct'];
const play = (at, extra = '') => `<div class="strip"><div class="row">${btn('⏮')}${btn('⏸ Pause', 'primary')}${btn('⏭')}<b>${DATES[at]}</b><div class="track"><b style="width:${(at + 0.5) * 14}%"></b><u style="left:${(at + 0.5) * 14}%"></u></div><span class="c7-seg" role="radiogroup"><label><input type="radio" checked>Week</label><label><input type="radio">Day</label></span>${sel('Speed 1 week / s')}</div>
<div class="row">${legend([['done', 'Done', count(at).done], ['progress', 'In progress', count(at).progress], ['notstarted', 'Not started', count(at).notstarted], ['unbound', 'Not linked', count(at).unbound]])}${extra}</div></div>`;
board({ file: 'BM06-4d-playback', code: 'BM06', tier: 'B1', name: '4D playback: play the schedule on the model, by week or day',
  ext: 'F12 IFC 4D: a 4D date slider colours groups done / in progress / not started at that date (ifcBind.js stateAt, fourD); no play, no real geometry',
  lives: '<b>Model viewer</b> bottom strip, toolbar <b>4D</b>; Model tab step 7 "4D / Dashboard" opens here.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-3d', 'F12 4D date and 3D boxes today', 'Today: one 4D date slider and counts (Done, In progress, Not started); boxes take the state colour of their group\'s activity. No play, no step, no speed, no planned vs actual, no recording.') },
    { id: 'after', label: 'Playing', html: page(pt(viewer({ center: frame((e) => stOf(e[6], 3)), bottom: play(3), on: ['4D'] }), '4D date slider, done / progress / not started counts (F12, ifcBind.js fourD)', 'play / pause / step, speed, day or week step, legend in the view, real geometry'), ['<b>Play</b>: the date moves one step per tick; elements appear hatched as their activity starts and turn solid when it finishes.', '<b>Drag the date</b>: the view follows at once; the Gantt\'s date line moves with it when both are open.', '<b>Space</b> plays or pauses; arrow keys step.']) },
    { id: 'actual', label: 'Planned vs actual', html: page(nw(viewer({ center: frame((e) => e[6] === 'A130' ? 'late' : stOf(e[6], 3)), bottom: play(3, `<span class="lgd"><span><i class="sw late"></i>Behind baseline <b>1</b></span><span><i class="sw early"></i>Ahead <b>0</b></span></span>${sel('Compare: Baseline 1')}`), on: ['4D'] })), ['<b>Compare with a baseline</b>: elements whose activity is behind its baseline at the date turn red; ahead green.', '<b>Data date</b>: before it, colours come from actuals; after it, from the forecast.']) },
    { id: 'unlinked', label: 'Nothing linked', html: page(nw(viewer({ center: frame(all('unbound')), bottom: `<div class="strip"><div class="row">${btn('▶ Play', 'disabled')}<span class="c7-note">No element is linked to an activity yet. Link them first.</span>${btn('Open linking', 'primary')}</div></div>`, on: ['4D'] })), ['<b>Play with nothing linked</b>: Play is off and the strip points to linking; no empty animation.', '<b>Reduce Motion</b>: Play steps one date per second without fades.']) },
  ],
  side: { must: ['Play, pause, step, speed; week or day step', 'Date drag in step with the Gantt date line', 'Legend with counts in the view', 'Planned vs actual / baseline colouring', 'States from the CPM dates (as stateAt today)', 'Nothing-linked state', 'Keyboard: Space, arrows'],
    motion: [['Play', 'one step per tick; element fade-in 150 ms'], ['Reduce Motion', 'steps without fades']],
    stories: [['BIM-050', 'partial', '4D simulation on the model', '4D date slider + state colours on boxes (F12)', 'play controls, speed, real geometry'], ['BIM-051', 'new', 'Planned vs actual and baseline colouring in 4D'], ['BIM-052', 'new', '4D date in step with the Gantt'], ['BIM-053', 'new', 'Export the 4D run as a video or image sequence']],
    where: '<span><b>Screen:</b> Model viewer strip; Model tab step 7.</span><span><b>Logic:</b> ifcBind.js stateAt / fourD stay the source of states.</span><span><b>Reference:</b> webinar ZVbCkgO2hOE 0:16:20 (4D / 5D view with legend and animation), IS matrix V09.</span>' } });

// ---------------------------------------------------------------- BM07 colour by status / property
const colourPane = (by) => `<div class="pane props"><h5>Colour by</h5><span class="c7-seg" role="radiogroup">${['Status', 'Float', 'Zone', 'Property'].map(x => `<label><input type="radio"${x === by ? ' checked' : ''}>${x}</label>`).join('')}</span>
${by === 'Float' ? legend([['late', 'Critical (0 d)', 7], ['progress', '1 to 5 d', 4], ['done', 'over 5 d', 4]]) : legend([['done', 'Done', count(3).done], ['progress', 'In progress', count(3).progress], ['notstarted', 'Not started', count(3).notstarted], ['unbound', 'Not linked', 0]])}
<p class="c7-note">Colour is never the only cue: in progress is hatched, not linked is dashed.</p>${btn('Save as view')}</div>`;
board({ file: 'BM07-colour-by', code: 'BM07', tier: 'B2', name: 'Colour by status, float, zone or property, with a legend',
  ext: 'F12 3D box view colours by schedule state only (done solid, in progress hatched, not started plain, unbound dashed; F12Ifc3d.jsx palette)',
  lives: '<b>Model viewer</b> toolbar <b>Colour by</b>; right pane shows the scheme and legend.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-3d', 'F12 3D box view today', 'Today: four fixed schedule-state looks from the theme tokens. No float, zone or property colouring, no legend in the view, no saved views.') },
    { id: 'after', label: 'Status', html: page(pt(viewer({ right: colourPane('Status'), center: frame((e) => stOf(e[6], 3)), on: ['Colour by'] }), 'schedule-state colouring with non-colour cues (F12Ifc3d.jsx palette)', 'scheme picker, legend with counts, saved views'), ['<b>Colour by Status</b>: same four states as today\'s F12 palette, with counts in the legend.', '<b>Click a legend row</b>: selects those elements; Shift-click adds.']) },
    { id: 'float', label: 'Float', html: page(nw(viewer({ right: colourPane('Float'), center: frame((e) => e[1] === 'IfcWall' ? 'progress' : ['A110', 'A130', 'A210', 'A230', 'A400'].includes(e[6]) ? 'late' : 'done'), on: ['Colour by'] })), ['<b>Colour by Float</b>: total float of the linked activity in bands; critical red.', '<b>Property</b>: any property of the model (FireRating, material, phase); values listed with counts.', '<b>Save as view</b>: scheme, camera, section box and visibility saved by name on the project.']) },
  ],
  side: { must: ['Schemes: schedule status, total float, zone, any property', 'Legend with counts; click to select', 'Non-colour cues kept (hatch, dash)', 'Saved views: scheme + camera + section + visibility', 'Light and dark palettes from theme tokens'],
    motion: [['Scheme change', 'colours swap at once'], ['Reduce Motion', 'same']],
    stories: [['BIM-060', 'partial', 'Colour elements by schedule status', 'four state looks in F12 3D', 'legend with counts, click to select'], ['BIM-061', 'new', 'Colour by float, zone or property'], ['BIM-062', 'new', 'Saved viewpoints']],
    where: '<span><b>Screen:</b> Model viewer right pane.</span><span><b>Palette:</b> F12Ifc3d.jsx palette() moves into a shared module; float bands use the Gantt\'s critical colour.</span>' } });

// ---------------------------------------------------------------- BM08 quantities and 5D cost
const qtyTbl = tbl(['Set / class', 'Count', 'Volume m³', 'Area m²', 'Cost item', 'Cost'], [['IfcColumn', 8, '32.00', '—', 'C-201 Concrete columns', '£ 9,280'], ['IfcWall', 4, '23.28', '58.20', 'W-110 Blockwork walls', '£ 2,430'], ['IfcSlab', 3, '96.00', '288.00', 'S-301 RC slabs', '£ 21,600'], ['<b>Total</b>', '<b>15</b>', '<b>151.28</b>', '<b>346.20</b>', '', '<b>£ 33,310</b>']], [140, 50, 80, 70, 200, 80]);
board({ file: 'BM08-quantities-5d', code: 'BM08', tier: 'B3', name: 'Quantity takeoff and 5D cost: quantities by set, linked to cost items and the cash flow',
  ext: 'ALICE baseline from IFC computes box Volume per element (ifcModel.js); BoQ to zones (F186) carries quantities and unit rates; cost curves in Reports',
  lives: '<b>Model viewer</b> toolbar <b>5D</b> (a Quantities pane) and Model tab step 1 Scope "IFC model as scope" (IS05, stage S6).',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-tiles', 'F12 IFC tab today', 'Today: element counts per group only. The ALICE baseline derives a box volume per element for recipes, not shown as a takeoff; no area, no cost item link, no 5D view.') },
    { id: 'after', label: 'Takeoff', html: page(pt(`<div class="fw" style="width:1060px"><div class="wt"><b>Quantities</b><span class="dim">· Two-storey frame.ifc · by class</span><span class="sp"></span><i>✕</i></div><div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px"><div class="acts">${sel('Group by: Class')}${sel('Quantity source: model quantity sets')}${btn('Link to cost items')}${btn('Export xlsx')}</div>${qtyTbl}<p class="c7-note">Quantities come from the model's own quantity sets; when a set is missing, geometry gives volume and area, marked "from geometry".</p></div></div>`, 'box Volume per element in the ALICE baseline (ifcModel.js); BoQ quantities and rates (F186)', 'quantity sets read from the model, area, grouping, cost-item link, export'), ['<b>Group by</b> class, level, set or property; totals per group.', '<b>Link to cost items</b>: a class or set maps to a BoQ cost item; cost = quantity × unit rate; one undo step.', '<b>Export xlsx</b>: the table as shown, checked with an outside reader.']) },
    { id: 'cash', label: '5D playback', html: page(nw(viewer({ center: frame((e) => stOf(e[6], 3)), bottom: play(3, `<span class="lgd"><span>Cost to date <b>£ 14,560</b></span><span>of <b>£ 33,310</b></span></span>${K.spark([0, 3, 6, 10, 14.5, 22, 30, 33.3], '#0A7473', 120, 22)}`), on: ['4D', '5D'] })), ['<b>5D on</b>: the 4D strip adds cost to date and a cumulative cost curve from the linked cost items.', '<b>No cost link</b>: the strip says "Link quantities to cost items for 5D"; 4D still plays.']) },
  ],
  side: { must: ['Takeoff from model quantity sets; geometry fallback marked', 'Group by class, level, set, property', 'Link class / set to a BoQ cost item; cost = qty × rate', '5D: cost to date and cumulative curve in the 4D strip', 'Export xlsx'],
    motion: [['5D curve', 'grows with the date'], ['Reduce Motion', 'steps']],
    stories: [['BIM-070', 'partial', 'Quantity takeoff from the model', 'box Volume per element for ALICE (ifcModel.js)', 'quantity sets, area, grouping, table, export'], ['BIM-071', 'partial', 'Link quantities to cost items', 'BoQ items with unit rates (F186, gen/boq.js)', 'model class / set to cost item mapping'], ['BIM-072', 'new', '5D cost during 4D playback']],
    where: '<span><b>Screen:</b> Model viewer Quantities pane; 4D strip.</span><span><b>Link:</b> IS matrix SOLIS-003 (IFC elements with qty per cost item, S6).</span><span><b>Reference:</b> webinar 0:36:40 (5D cash flow and % complete legend), IS matrix V27.</span>' } });

// ---------------------------------------------------------------- BM09 clash detection
board({ file: 'BM09-clash', code: 'BM09', tier: 'B4', name: 'Clash detection: test set against set, review and export issues',
  ext: 'Nothing for models (the "buffer clash" of the Time x Location chart is a schedule clash, not a geometry one)',
  lives: '<b>Model viewer</b> toolbar <b>Clash</b>; a later stage (B4), drawn so it is not lost.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-3d', 'F12 3D today', 'Today: no clash test of any kind.') },
    { id: 'after', label: 'Results', html: page(nw(viewer({ right: `<div class="pane props"><h5>Clash test: Walls vs Columns</h5><div class="rule">${sel('Set A: Walls, all levels')}</div><div class="rule">${sel('Set B: IfcColumn')}</div><div class="rule">${sel('Hard, tolerance 10 mm')}</div><div class="acts">${btn('Run', 'primary')}</div>
<table class="kv"><tr><th colspan="2">2 clashes</th></tr><tr><td>#1 Wall L1 west × Column L1-1</td><td>${chip('warn', 'new')}</td></tr><tr><td>#2 Wall L2 west × Column L2-1</td><td>${chip('good', 'approved')}</td></tr></table>${btn('Export BCF')}</div>`, center: frame((e) => ['W12', 'C11'].includes(e[0]) ? 'late' : 'ghost'), on: ['Clash'] })), ['<b>Run</b>: every element of set A is tested against set B; hard (overlap beyond tolerance) or clearance; results listed with status new / active / approved / resolved.', '<b>Click a clash</b>: the camera fits the two elements, both red, the rest x-rayed.', '<b>Export BCF</b>: issues with viewpoint and GlobalIds for other BIM tools.']) },
  ],
  side: { must: ['Test between two sets; hard or clearance; tolerance', 'Result list with status and grouping', 'Click to fit the pair', 'BCF export', 'Re-run keeps statuses by element pair'],
    motion: [['Fit to clash', 'camera eases 250 ms'], ['Reduce Motion', 'jumps']],
    stories: [['BIM-080', 'new', 'Clash detection between selection sets'], ['BIM-081', 'new', 'Clash review statuses and BCF export']],
    where: '<span><b>Screen:</b> Model viewer right pane.</span><span><b>Stage:</b> B4 (after the owner\'s go on B1 to B3).</span><span><b>Engine:</b> needs exact geometry (mesh intersection); see the matrix for what CadCraft gives.</span>' } });

// ---------------------------------------------------------------- BM10 federated models and IFC versions
const models = `<div class="pane tree"><h5>Models</h5><ul class="tr"><li><input type="checkbox" checked aria-label="Show">${ic('layout-new', 14)}<b>Two-storey frame.ifc</b><em>IFC4 · 15</em></li><li><input type="checkbox" checked aria-label="Show">${ic('layout-new', 14)}<b>Services L1.ifc</b><em>IFC2X3 · 42</em></li><li><input type="checkbox" aria-label="Show">${ic('layout-new', 14)}<b>Site levels.ifc</b><em>IFC4X3 · 6</em></li></ul>
<div class="acts">${btn('Add model')}${btn('Replace with new version')}</div><table class="kv"><tr><th colspan="2">Services L1.ifc</th></tr><tr><td>Schema</td><td>IFC2X3</td></tr><tr><td>Units</td><td>mm → m</td></tr><tr><td>Offset</td><td>0, 0, 0</td></tr><tr><td>Links</td><td>18 elements</td></tr></table></div>`;
board({ file: 'BM10-federated', code: 'BM10', tier: 'B3', name: 'Federated models and IFC versions: several models in one view, replace with a new version',
  ext: 'F12 IFC tab holds one model per project; readIfc accepts IFC2X3, IFC4 and IFC4X3 (schemaSupported) and refuses the rest',
  lives: '<b>Model viewer</b> left pane tab Models; "Replace with new version" also from F12.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f12-empty', 'F12 IFC tab with no model', 'Today: one IFC file per project, STEP text only (no IFCZIP, no ifcXML), IFC2X3 / IFC4 / IFC4X3. Opening another file replaces the first; groups that vanished keep their binding as "stale".') },
    { id: 'after', label: 'Federated', html: page(pt(viewer({ left: models, center: frame(all('notstarted')), status: '2 of 3 models shown · 57 elements · units m' }), 'one model per project; IFC2X3 / IFC4 / IFC4X3 STEP text (readIfc, schemaSupported); stale binds after a new file', 'several models at once, units and offset per model, .ifczip, GlobalId version compare'), ['<b>Add model</b>: another IFC joins the same view and tree, with its own schema, units and offset; each can be hidden.', '<b>Replace with new version</b>: the new file is matched by GlobalId; a summary lists added, changed and removed elements and which links became stale; nothing is lost silently.', '<b>.ifczip</b>: opened like .ifc.']) },
    { id: 'diff', label: 'New version', html: page(nw(viewer({ left: models, center: frame((e) => e[0] === 'RF' ? 'late' : e[0] === 'S2' ? 'progress' : 'ghost'), right: `<div class="pane props"><h5>Version compare</h5>${legend([['early', 'Added', 1], ['progress', 'Changed', 1], ['late', 'Removed', 1]])}<table class="kv"><tr><td>Removed</td><td>Roof slab (linked to A400)</td></tr><tr><td>Changed</td><td>Slab L2: thickness 0.30 → 0.35 m</td></tr><tr><td>Added</td><td>Stair core</td></tr></table><div class="acts">${btn('Keep links and replace', 'primary')}${btn('Cancel')}</div></div>` })), ['<b>Keep links and replace</b>: links follow GlobalIds; the link to the removed roof slab is listed stale on A400.', '<b>Cancel</b>: the old version stays.']) },
  ],
  side: { must: ['Several models in one view and tree, each with show / hide', 'Per model: schema, units, offset, link count', 'IFC2X3, IFC4, IFC4X3; .ifc and .ifczip', 'Replace with new version: added / changed / removed and stale links', 'Federated tree under one project'],
    motion: [['Add model', 'appears when read'], ['Reduce Motion', 'same']],
    stories: [['BIM-090', 'new', 'Federated models in one view'], ['BIM-091', 'partial', 'IFC versions supported', 'IFC2X3 / IFC4 / IFC4X3 STEP text (ifcBind.js schemaSupported)', '.ifczip, real geometry for every schema'], ['BIM-092', 'partial', 'Model version update keeps links', 'stale state for vanished groups (F12)', 'GlobalId compare, added / changed / removed summary']],
    where: '<span><b>Screen:</b> Model viewer Models tab.</span><span><b>Storage:</b> models live in the browser session or the project server file store (owner question Q3), never in git.</span>' } });

// ---------------------------------------------------------------- BM11 Model tab placement
const STEP_FULL = ['Scope', 'Zones', 'Methods', 'Generate', 'Optimize', 'Compare and Regenerate', '4D / Dashboard'];
const BIM_IN = { 0: [['Model viewer', 'BM01', 'B1'], ['IFC model as scope', 'BM08', 'B3']], 1: [['Zones from levels', 'BM02', 'B2']], 6: [['Model viewer: 4D', 'BM06', 'B1'], ['Link schedule to elements', 'BM05', 'B1'], ['Colour by', 'BM07', 'B2']] };
const mtab = (on) => {
  const list = GSTEPS[on][1].filter(e => !(BIM_IN[on] || []).some(b => b[0] === e[0])).map(e => [e[0], e[1], e[3]]).concat((BIM_IN[on] || []).map(([l, c, s]) => [l, c, s, 1]));
  const ent = ([l, , s, n]) => { const g = `<span class="${s === 'built' ? '' : 'off'}">${ic(n ? 'stored-image' : iconOf(l))}${l}${s === 'built' ? '' : `<kbd>${s}</kbd>`}</span>`; return n ? g.replace('<span class="off">', '<span class="off" style="outline:2px solid #FACC15;outline-offset:1px;border-radius:2px">') : g; };
  const TABS = ['File', 'Home', 'Assist', 'Plan', 'Schedule', 'Resources', 'Analyse', 'Risk', 'Report', 'PlanLab', 'Assure', 'Model', 'Add-ins', 'Community', 'New'];
  return nw(`<div style="width:1100px;height:144px;overflow:hidden;position:relative"><div class="gt-sc"><div class="gt">
<div class="gtabs">${TABS.map(t => `<span class="${t === 'Model' ? 'on' : ''}">${t}</span>`).join('')}</div>
<div style="position:absolute;left:192px;top:78px;width:1004px;height:98px"><div class="gbody">
<div class="ggrp"><div class="gsteps">${STEP_FULL.map((n, i) => `<div class="gst${i === on ? ' on' : i < on ? ' dn' : ''}"><b>${i + 1}</b><span>${GSTEPS[i][0]}</span></div>`).join('')}</div><span class="gcap">Model-based scheduling</span></div>
<div class="ggrp"><div class="gvs">${list.map(ent).join('')}</div><span class="gcap">${GSTEPS[on][0]} views</span></div></div></div></div></div></div>`);
};
const entTbl = tbl(['Step', 'New entry', 'Board', 'Stage'], Object.entries(BIM_IN).flatMap(([i, l]) => l.map(([n, c, s]) => [`${+i + 1} ${STEP_FULL[i]}`, n, c, pill('warn', s)])), [220, 300, 80, 80]);
const tabView = (on, notes) => `<div class="v" style="background:#fff;display:flex;flex-direction:column;gap:12px;padding-bottom:16px">${mtab(on)}<div style="padding:0 16px;display:flex;flex-direction:column;gap:10px">${flow(...notes.map(sn))}${entTbl}</div></div>`;
board({ file: 'BM11-model-tab', code: 'BM11', tier: 'B1', name: 'Where it sits: BIM entries in the Model tab (7 steps)',
  ext: 'Model tab design of the IS canvas (boards IS21 to IS28; entry list docs/design/is-canvas/gtab.mjs), built on the Assure tab; step 7 already lists "4D in the IFC window" (F12)',
  lives: 'The <b>Model</b> tab after Assure: step 1 Scope gains Model viewer (IFC model as scope moves to stage B3), step 2 Zones gains Zones from levels, step 7 4D / Dashboard gains Model viewer: 4D, Link schedule to elements and Colour by. Nothing moves out of other tabs.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-ribbon-assure', 'Assure ribbon today', 'Today: the served app has the Assure workflow tab; the Model tab is designed (IS21 to IS28) and parked, not on main. BIM reaches the user only through Export (F12), tab IFC 4D binding.') },
    { id: 'step1', label: 'Step 1 Scope', html: tabView(0, ['<b>Click Model viewer</b> (yellow, new): the BM01 window opens with the project\'s model, or the file chooser when none is open.', '<b>Hover a grey entry</b>: its stage (B1 to B4) shows; a click does nothing; the entry never hides (same rule as IS21).']) },
    { id: 'step7', label: 'Step 7 4D', html: tabView(6, ['<b>Click Model viewer: 4D</b>: the viewer opens with the 4D strip on (BM06) at the project\'s data date.', '<b>"4D in the IFC window" stays</b>: it keeps opening F12, so no control is lost.']) },
  ],
  side: { must: ['Entries added to steps 1, 2 and 7 of the Model tab; none removed', 'New entries outlined yellow; grey with stage until built', 'Coloured icons from p6Icons.js (stored-image for BIM)', 'Same sub-tab strip under the ribbon as IS22 to IS28', 'F12 "4D in the IFC window" kept'],
    motion: [['Step click', 'at once'], ['Reduce Motion', 'same']],
    stories: [['BIM-100', 'new', 'BIM entries in the Model tab steps 1, 2 and 7']],
    where: '<span><b>Code (when built):</b> logic/ribbon.js Model descriptor (held by the IS session while the Model tab is parked), gtab.mjs entry list.</span><span><b>Depends on:</b> the Model tab landing on main.</span>' } });

K.BOARDS.sort((a, b) => a.code.localeCompare(b.code));

// ---------------------------------------------------------------- cover, index, canvas.json
const S = K.STORIES, B = K.BOARDS, cnt = (s) => S.filter(x => x.st === s).length;
const STG = { B1: 'B1 viewer, tree, linking, 4D, Model tab (first build)', B2: 'B2 sets, sections, colour by', B3: 'B3 quantities, 5D, federated', B4: 'B4 clash and BCF' };
write(R + '/Main.dc.html', K.page('IFC / BIM 3D canvas', `<div class="cvr" style="height:1100px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">CANVAS ONLY</span>version 1 · 4 Nov 2026</span><h1>IFC / BIM 3D: view the model, link it to the schedule, play it in 4D</h1></div><p class="lead">Every 3D and BIM capability the reference model-based scheduling product shows, mapped in docs/requirements/ifc-bim-3d.coverage.md against the CadCraft project and Solvarium today; PRD docs/requirements/ifc-bim-3d.prd.md. Layout follows the reference: element tree left, 3D in the middle, properties right, schedule strip below, toolbar on top with the app's full-colour icons. Before = real screenshots of the app (F12 IFC 4D tab, Assure ribbon). Sample: one synthetic two-storey frame (15 elements, 7 activities). Clean room: no vendor text, logos or images.</p>
<div class="stl"><div><b>${B.length}</b><span>boards</span></div><div><b>${S.length}</b><span>stories</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new ${cnt('new')} + partial ${cnt('partial')}</span></div></div>
<div class="two"><div class="blk"><h2>Boards by stage</h2><ul>${Object.keys(STG).map(k => `<li><b>${STG[k]}</b>: ${B.filter(b => b.tier === k).map(b => b.code).join(', ')}</li>`).join('')}</ul></div><div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: the app has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says <b>Exists</b> where and what is <b>Missing</b></li><li>Dark note = behaviour: <b>trigger</b> then result</li><li>Pills: <span class="stat built">Built</span> <span class="stat partial">Partial</span> <span class="stat new">New</span></li><li><b>Before</b> = real screenshot of localhost:33033 (4 Nov 2026)</li></ul></div></div>
<div class="blk"><h2>Workflow</h2><ul><li>Open model (BM01) → tree and properties (BM02) → sets (BM03) → link to activities (BM05) → 4D playback (BM06) → colour by (BM07)</li><li>Then: sections and measure (BM04), quantities and 5D (BM08), federated models and versions (BM10), clash (BM09)</li><li>Entry points: Model tab steps 1, 2 and 7 (BM11); Export (F12) IFC 4D tab stays</li></ul></div>
<div class="blk"><h2>Open for the owner</h2><ul><li>Q1 take CadCraft as the 3D engine (new dependency) · Q2 B1 scope first · Q3 where model files live · Q4 clash in scope · Q5 BIM edition flag for the viewer</li><li>Build waits for the owner's go</li></ul></div></div>`, 'renderVals() { return {}; }', 1640, 1100));
const IH = 260 + S.length * 40 + cnt('partial') * 30;
write(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${S.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<div class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</div>` : ''}</td><td><span class="stat ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${B.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, H = 1600 + (REFS ? RH : 0), gx = 80;
const boards = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1100, title: 'Cover: IFC / BIM 3D' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' } };
B.forEach((b, i) => { boards[b.file] = { x: (i % 4) * (Wb + gx), y: 300 + Math.max(1100, IH) + 200 + Math.floor(i / 4) * (H + 120), w: Wb, h: H, title: b.title, is_interactive: true }; });
const notes = { 'n-start': { x: 0, y: 0, text: 'IFC / BIM 3D canvas: start here (stages B1 to B4; build waits for the owner)', kind: 'title1', maxW: 3 * Wb + 2 * gx } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'Solvarium IFC / BIM 3D: viewer, linking and 4D', launch: { view: 'canvas' }, pages: [], boards, order: Object.keys(boards), notes, designSystems: [] }));
console.log(Object.keys(boards).length + ' boards, ' + S.length + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
