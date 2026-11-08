// Writes docs/design/site-canvas/index.html. Design source for G36, not app code.
// Chrome slices in assets/ are copied from optimize-canvas. The site plan is a synthetic SVG, not a client drawing.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const OUT = fileURLToPath(new URL('index.html', import.meta.url));

const CREW = { Earthworks: 'var(--accent)', Concrete: 'var(--warn)', Steel: 'var(--ok)', Utilities: 'var(--yellow)' };
const neu = (h) => `<div class="new">${h}<span class="newtag">NEW</span></div>`;
const part = (h) => `<div class="part">${h}<span class="parttag">PARTIAL</span></div>`;
const smp = `<span class="pl smp" title="Synthetic sample">SAMPLE</span>`;
const notes = (rows) => `<div class="ns">${rows.map((t, i) => `<div class="note"><i class="nb">${i + 1}</i><span>${t}</span></div>`).join('')}</div>`;

const BLOCKS = [
  { id: 'trench', name: 'Services trench', x: 24, y: 24, w: 170, h: 86, crew: 'Utilities', wd: 8, cd: 11 },
  { id: 'shed', name: 'Shed frame', x: 250, y: 24, w: 200, h: 100, crew: 'Steel', wd: 14, cd: 18 },
  { id: 'ya', name: 'Yard A slab', x: 210, y: 150, w: 190, h: 120, crew: 'Concrete', wd: 12, cd: 16 },
  { id: 'yb', name: 'Yard B slab', x: 420, y: 150, w: 190, h: 100, crew: 'Concrete', wd: 10, cd: 14 },
  { id: 'gate', name: 'Gate and access', x: 24, y: 200, w: 166, h: 100, crew: 'Earthworks', wd: 6, cd: 8 },
];
const CRANE = { id: 'crane', name: 'Crane pad', x: 470, y: 24, w: 146, h: 100, crew: 'Steel', wd: 4, cd: 6, custom: true };
const ROWS = [
  { id: 'A-110', name: 'Clear the gate', block: 'Gate and access', bid: 'gate', left: 4, w: 10, crew: 'Earthworks' },
  { id: 'A-120', name: 'Lay the access', block: 'Gate and access', bid: 'gate', left: 14, w: 16, crew: 'Earthworks' },
  { id: 'B-210', name: 'Pour yard A', block: 'Yard A slab', bid: 'ya', left: 30, w: 12, crew: 'Concrete' },
  { id: 'B-220', name: 'Cure yard A', block: 'Yard A slab', bid: 'ya', left: 42, w: 24, crew: 'Concrete' },
  { id: 'C-310', name: 'Pour yard B', block: 'Yard B slab', bid: 'yb', left: 32, w: 26, crew: 'Concrete' },
  { id: 'D-410', name: 'Stand the shed', block: 'Shed frame', bid: 'shed', left: 50, w: 32, crew: 'Steel' },
  { id: 'E-510', name: 'Dig the trench', block: 'Services trench', bid: 'trench', left: 6, w: 18, crew: 'Utilities' },
  { id: 'E-520', name: 'Lay the duct', block: 'Services trench', bid: 'trench', left: 24, w: 14, crew: 'Utilities' },
];


function siteDrawing(labels) {
  const fence = `<rect x="12" y="12" width="616" height="376" fill="none" stroke="var(--text-2)" stroke-width="1.4"/>`;
  const road = `<rect x="12" y="332" width="616" height="56" fill="var(--card-2)"/><text x="24" y="364" fill="var(--muted)" font-size="12">Access road</text><text x="520" y="364" fill="var(--muted)" font-size="12">0 to 40 m</text>`;
  const north = `<polygon points="96,128 103,148 89,148" fill="var(--text)"/><text x="96" y="162" text-anchor="middle" fill="var(--text)" font-size="11">N</text>`;
  const marks = labels ? [['Trench', 36, 70], ['Shed', 262, 78], ['Yard A', 224, 214], ['Yard B', 434, 214], ['Gate', 36, 252]].map(([t, x, y]) => `<text x="${x}" y="${y}" fill="var(--muted)" font-size="13">${t}</text>`).join('') : '';
  return fence + road + north + marks;
}
function grid() {
  let s = '';
  for (let x = 20; x < 640; x += 20) s += `<line x1="${x}" y1="12" x2="${x}" y2="388" stroke="var(--line)" stroke-width="0.6"/>`;
  for (let y = 20; y < 400; y += 20) s += `<line x1="12" y1="${y}" x2="628" y2="${y}" stroke="var(--line)" stroke-width="0.6"/>`;
  return s;
}
function shapePath(b) {
  if (!b.custom) return '';
  const x = b.x, y = b.y, w = b.w, h = b.h;
  return `${x},${y} ${x + w},${y} ${x + w},${y + h * 0.42} ${x + w * 0.46},${y + h * 0.42} ${x + w * 0.46},${y + h} ${x},${y + h}`;
}
function blocksSvg(uid, list, o) {
  return list.map((b) => {
    const fill = o.colour ? CREW[b.crew] : 'var(--accent)';
    const dim = o.dim && o.dim.has(b.id);
    const sel = o.selected === b.id;
    const p = o.progress ? (o.progress[b.id] || 0) : null;
    const name = b.name;
    const line2 = p != null ? (p >= 1 ? 'Done' : p <= 0 ? 'Not started' : Math.round(p * 100) + '%') : (o.days ? `${b.wd} wd` : '');
    const line3 = o.days === 'both' ? `${b.cd} calendar days` : '';
    const fs = o.fs || 13;
    const common = `fill="${fill}" fill-opacity="${p != null ? 0.16 : 0.4}" stroke="${sel ? 'var(--text)' : fill}" stroke-width="${sel ? 2.4 : 1.3}" opacity="${dim ? 0.28 : 1}"`;
    const body = b.custom ? `<polygon points="${shapePath(b)}" ${common}/>` : `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.round ? 16 : 0}" ${common}/>`;
    const prog = p > 0 ? `<rect x="${b.x}" y="${b.y}" width="${Math.max(0, b.w * Math.min(1, p))}" height="${b.h}" fill="${fill}" fill-opacity="0.72" clip-path="url(#${uid}-${b.id})" opacity="${dim ? 0.28 : 1}"/>` : '';
    const clip = p > 0 && b.custom ? `<clipPath id="${uid}-${b.id}"><polygon points="${shapePath(b)}"/></clipPath>` : (p > 0 ? `<clipPath id="${uid}-${b.id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.round ? 16 : 0}"/></clipPath>` : '');
    const label = `<text x="${b.x + 8}" y="${b.y + fs + 4}" fill="var(--text)" font-size="${fs}" font-weight="600" opacity="${dim ? 0.28 : 1}">${name}</text>`
      + (line2 ? `<text x="${b.x + 8}" y="${b.y + fs + 20}" fill="var(--text-2)" font-size="${Math.max(11, fs - 2)}" opacity="${dim ? 0.28 : 1}">${line2}</text>` : '')
      + (line3 ? `<text x="${b.x + 8}" y="${b.y + fs + 36}" fill="var(--text-2)" font-size="${Math.max(11, fs - 2)}" opacity="${dim ? 0.28 : 1}">${line3}</text>` : '');
    const handles = sel && o.handles ? [[0, 0], [1, 0], [0, 1], [1, 1]].map(([hx, hy]) => `<rect x="${b.x + hx * b.w - 4}" y="${b.y + hy * b.h - 4}" width="8" height="8" fill="var(--surface)" stroke="var(--text)"/>`).join('') : '';
    return clip + body + prog + label + handles;
  }).join('');
}
function plan(uid, o) {
  const list = o.blocks || [];
  const links = (o.paths || []).map((d) => `<path d="${d}" fill="none" stroke="var(--text)" stroke-width="1.8" marker-end="url(#${uid}-arr)"/>`).join('');
  const lead = o.lead ? `<rect x="${o.lead.x}" y="${o.lead.y}" width="${o.lead.w}" height="${o.lead.h}" fill="var(--surface)" stroke="var(--accent)"/><text x="${o.lead.x + 8}" y="${o.lead.y + 16}" fill="var(--text)" font-size="${o.lead.size}">${o.lead.text}</text>` : '';
  const label = o.alt || 'Synthetic sample site plan';
  return `<svg class="plan" viewBox="0 0 640 400" role="img" aria-label="${label}" style="font-family:var(--font-sans)"><defs><marker id="${uid}-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--text)"/></marker></defs>${o.grid ? grid() : ''}${siteDrawing(!list.length)}${blocksSvg(uid, list, o)}${links}${lead}</svg>`;
}

function rowHtml(r, on) {
  const mark = on && on.has(r.id) ? ' on' : '';
  return `<div class="gr${mark}"><span class="nm"><b>${r.id}</b> ${r.name}</span><div class="gl" role="img" aria-label="${r.id} ${r.name}"><i style="left:${r.left}%;width:${r.w}%;background:${CREW[r.crew]}"></i></div></div>`;
}
function gantt(o = {}) {
  const rows = o.rows || ROWS;
  const on = o.on ? new Set(o.on) : null;
  let body;
  if (o.grouped) {
    const names = [...new Set(rows.map((r) => r.block))];
    body = names.map((g) => {
      const rs = rows.filter((r) => r.block === g);
      return `<div class="gh"><i class="swatch" style="background:${CREW[rs[0].crew]}"></i><b>${g}</b><small>${rs.length === 1 ? '1 activity' : rs.length + ' activities'}</small></div>${rs.map((r) => rowHtml(r, on)).join('')}`;
    }).join('');
  } else body = rows.map((r) => rowHtml(r, on)).join('');
  const banner = o.zoom ? `<div class="zoom">Table zoomed to ${o.zoom}</div>` : '';
  return `${o.ctrl || ''}${banner}<div class="gt">${body}</div>${o.analyse || ''}`;
}
function seg(label, items, on) {
  return `<span class="seg" role="group" aria-label="${label}">${items.map((n) => `<button type="button" aria-pressed="${n === on ? 'true' : 'false'}">${n}</button>`).join('')}</span>`;
}
function toolbar(o = {}) {
  const up = `<button type="button" class="b">Upload</button>`;
  const lock = `<button type="button" class="tgl" aria-pressed="${o.locked ? 'true' : 'false'}" ${o.lockDis ? 'disabled' : ''}><span class="tg${o.locked ? ' on' : ''}"></span> Lock image</button>`;
  const gen = `<button type="button" class="b">Generate blocks</button>`;
  const block = `<button type="button" class="b${o.tool === 'block' ? ' on' : ''}" aria-pressed="${o.tool === 'block' ? 'true' : 'false'}">Block</button>`;
  const text = `<button type="button" class="b${o.tool === 'text' ? ' on' : ''}" aria-pressed="${o.tool === 'text' ? 'true' : 'false'}">Text</button>`;
  const snap = `<button type="button" class="tgl" aria-pressed="${o.snap ? 'true' : 'false'}"><span class="tg${o.snap ? ' on' : ''}"></span> Snap</button>`;
  const mark = (html, k) => (k === 'new' ? neu(html) : k === 'part' ? part(html) : html);
  const extra = o.colour ? mark(seg('Colour by', ['Crew', 'Equipment', 'Material', 'Status'], o.colour) + seg('On the block', ['Working days', 'Calendar days'], o.daysLead || 'Working days'), 'new') : '';
  const draw = mark(block + text + snap, o.mDraw);
  return `<div class="tb" role="toolbar" aria-label="Canvas tools">${mark(up, o.mUp)}${mark(lock, o.mLock)}${mark(gen, o.mGen)}${o.mDraw ? draw : block + text + snap}${extra}</div>`;
}
const head = (sub) => `<header class="oh"><b>Canvas</b><span>Sample yard</span>${smp}<span class="bim" title="F187 is already built. This canvas sits beside the Gantt, next to that window.">BIM window</span><span class="stp">${sub || ''}</span></header>`;
const drop = `<div class="drop" role="status"><b>No site plan</b><p>Upload a PNG, JPG, SVG or PDF. A PDF can have up to 10 pages. Lock stays off until an image is here.</p></div>`;

function screen(uid, o) {
  const canvas = `<div class="planw">${o.chip || ''}${o.image === false ? (o.empty || drop) : plan(uid, o)}${o.under || ''}${o.float || ''}</div>`;
  const cols = o.cols || '1.25fr .85fr';
  return `<div class="cv">${head(o.sub)}${o.banner || ''}${toolbar(o.tools || {})}${o.play || ''}<div class="split" style="grid-template-columns:${cols}">${canvas}<div class="gtw">${o.gantt || gantt()}</div></div></div>`;
}
const win = (inner) => `<div class="win" style="width:1528px;height:860px"><div class="v"><div class="topw"><img src="assets/c-L-top.png" width="1528" height="80" alt="Real title row and tab row"></div><div class="mid"><div class="railw"><img src="assets/c-L-rail.png" width="25" height="856" alt="Real icon rail"></div><main class="pg">${inner}</main></div><div class="stw"><img src="assets/c-L-status.png" width="1528" height="24" alt="Real status bar"></div></div></div>`;

const B = [];
const board = (id, title, code, picture, note) => B.push({ id, title, code, picture, note });

board('SC01', 'Empty canvas', 'C-01, C-09', win(screen('e', {
  sub: 'No image', image: false, tools: { lockDis: true, mUp: 'new' },
  empty: neu(drop),
})), [
  '<b>NEW. C-01.</b> The whiteboard is empty. The drop target takes a PNG, JPG, SVG or PDF, and it states the 10 page limit. Lock stays disabled until an image is on the board. The Gantt stays beside it.',
  '<b>BUILT. C-09.</b> The BIM window is already the model view, the element tree and 4D (<code>F187Window.jsx:1</code>, states in <code>fourd.js:8</code>). The chip on this header is only where the canvas sits next to that window.',
  '<b>Lives in</b> a Canvas pane beside the Gantt on the open project. F72 2D zones stay on the time-location chart (<code>F72Window.jsx:151</code>).',
]);

const chip = neu('<div class="filechip"><b>sample-yard.svg</b><span>SVG · 1 page · image locked</span></div>');
board('SC02', 'Upload and lock', 'C-01', win(screen('u', {
  sub: 'Image locked', tools: { locked: true, mUp: 'new', mLock: 'new' }, chip,
  alt: 'Synthetic sample site plan, locked, with no blocks yet',
  under: '<p class="hint">Page 1 of 1. A PDF uses this same pager, up to 10 pages. Locked, the image does not move while blocks are drawn.</p>',
})), [
  '<b>NEW. C-01.</b> The sample SVG is the background, and the lock is on, so the image cannot be dragged. Upload accepts PNG, JPG, SVG and PDF.',
  '<b>NEW</b> the page limit. More than 10 pages is refused on SC10. Nothing in the app stores a site-plan image today.',
  '<b>Lives in</b> the Canvas pane. The Gantt beside it is the open schedule, unchanged by the upload.',
]);

const genMenu = part(`<div class="menu"><b>Make blocks from</b><div class="rk on"><b>WBS level 2</b><small>One block per name at that level</small></div><div class="rk"><b>Custom property</b><small>Zone</small></div><div class="rk"><b>PDF markups</b><small>One block per markup</small></div><button type="button" class="b p">Make blocks</button></div>`);
board('SC03', 'Auto-generate blocks', 'C-02', win(screen('g', {
  sub: '5 blocks', tools: { locked: true }, blocks: BLOCKS,
  alt: 'Five blocks made from WBS level 2 on the sample site plan',
  gantt: genMenu + gantt(),
  under: '<p class="hint">WBS level 2 produced the five blocks. Activities were not edited.</p>',
})), [
  '<b>PARTIAL. C-02.</b> Zone sets already come from a BoQ column whose header is a zone word (<code>boq.js:4</code>, <code>boq.js:26</code>, <code>boq.js:71</code>), saved from the BoQ window (<code>F186Window.jsx:1</code>). Placeholder elements and re-zoning rebuild sections (<code>zones.js:14</code>, <code>zones.js:37</code>). Neither draws a block.',
  '<b>NEW</b> the three sources on this pane: a WBS level, a custom property, and PDF markups. PDF markups have no reader. Making the blocks does not change the activities.',
  '<b>Lives in</b> Generate blocks on the Canvas pane. The BoQ window and the F185 Zones tab keep their own data.',
]);

const drawMenu = neu(`<div class="menu"><b>Crane pad</b><div class="sh">Shape</div><div class="rk">Rectangle</div><div class="rk">Circle</div><div class="rk on"><b>Custom</b></div><div class="sh">Text</div><div class="rk on"><b>Stand here</b><small>Size 14</small></div><p class="hint">Changing the shape keeps the tasks on the block.</p></div>`);
board('SC04', 'Draw, text, snap', 'C-03', win(screen('d', {
  sub: 'Snap on', tools: { locked: true, snap: true, tool: 'block', mDraw: 'new' },
  blocks: BLOCKS.concat([CRANE]), selected: 'crane', handles: true, grid: true,
  alt: 'Hand-drawn crane pad on the sample site plan, snap on',
  lead: { x: 430, y: 268, w: 130, h: 28, size: 14, text: 'Stand here' },
  gantt: drawMenu + gantt({ rows: ROWS.slice(0, 4) }),
})), [
  '<b>NEW. C-03.</b> Draw a block, pick Rectangle, Circle or Custom, and change that shape later without dropping its tasks. Text has a size. Snap is on, so the new block sits on the grid. Turn snap off to place it freely.',
  '<b>PARTIAL</b> elsewhere only. The time-location chart already draws a rectangle (<code>F72Window.jsx:157</code>) and snaps it (<code>F72Window.jsx:175</code>). That chart is not a site plan, and it has no shape change and no text size.',
  '<b>Lives in</b> the Block, Text and Snap tools on the Canvas pane.',
]);

const tieMenu = part(`<div class="menu"><b>Right-click · Yard A slab</b><div class="sh">Tied tasks</div><button type="button" class="rk"><b>B-210 Pour yard A</b></button><button type="button" class="rk"><b>B-220 Cure yard A</b><small>Also on Shed frame</small></button><button type="button" class="b p">Zoom table to these</button></div>`);
board('SC05', 'Tie tasks', 'C-04', win(screen('t', {
  sub: 'Yard A slab', tools: { locked: true }, blocks: BLOCKS, selected: 'ya',
  alt: 'Yard A slab selected on the sample site plan',
  gantt: tieMenu + gantt({ zoom: 'Yard A slab', rows: ROWS.filter((r) => r.bid === 'ya'), on: ['B-210', 'B-220'] }),
})), [
  '<b>PARTIAL. C-04.</b> An IFC element stores one activity (<code>links.js:2</code>, <code>links.js:46</code> <code>linkTo</code>, <code>ifcBind.js:167</code> <code>bindRows</code>). There is no right-click on a drawn block, and the table does not zoom to those rows.',
  '<b>NEW</b> on this pane: a block holds one or many tasks, a task can sit on more than one block (B-220 is also on Shed frame), and the right-click lists them and zooms the table.',
  '<b>Lives in</b> the block menu on the Canvas pane. IFC links stay on the BIM window.',
]);

const seq = part('<div class="menu"><b>Drawn sequence</b><div class="rk on"><b>Gate and access → Yard A slab → Shed frame</b></div><div class="rk on"><b>Gate and access → Yard B slab</b></div><p class="hint">The lines are the sequence. The open plan is not replaced until the reader keeps it.</p></div>');
board('SC06', 'Block links', 'C-05', win(screen('k', {
  sub: '2 sequences', tools: { locked: true }, blocks: BLOCKS,
  paths: ['M 130 200 L 130 178 L 200 178', 'M 320 150 L 320 132', 'M 190 270 Q 300 318 420 230'],
  alt: 'Sequence lines between blocks on the sample site plan',
  gantt: seq + gantt(),
})), [
  '<b>PARTIAL. C-05.</b> Adjacency is an undirected group used by exploration (<code>adjacency.js:1</code>, <code>adjacency.js:60</code> <code>solveAdjacency</code>). Kept sequences are typed text (<code>recipeEdit.js:90</code> <code>setSequences</code>, Adjacency tab <code>F185Window.jsx:125</code>, apply <code>F185Window.jsx:214</code>). Nothing draws a line between areas.',
  '<b>NEW</b> the arrows on the plan. They are the ordered sequence the exploration keeps. Drawing a line does not by itself change the open schedule.',
  '<b>Lives in</b> on the Canvas pane. The Adjacency tab keeps the typed sequences.',
]);

const legend = `<div class="leg">${Object.entries(CREW).map(([k, c]) => `<span><i class="swatch" style="background:${c}"></i>${k}</span>`).join('')}</div>`;
board('SC07', 'Colour and days', 'C-06', win(screen('c', {
  sub: 'By crew', tools: { locked: true, colour: 'Crew', daysLead: 'Working days' },
  blocks: BLOCKS, colour: true, days: 'both',
  alt: 'Blocks coloured by crew, with working days and calendar days',
  under: legend + '<p class="hint">Working days leads. Calendar days stays on the block. Equipment, material and status use the same legend.</p>',
})), [
  '<b>NEW. C-06.</b> Colour the blocks by crew, equipment, material or status, and show working days or calendar days on each block. This sample leads with working days and still prints the calendar days.',
  '<b>PARTIAL</b> elsewhere. Gantt bars already take a colour rule, including resource (<code>colors.js:38</code>, <code>colors.js:42</code>). BIM elements take done, in progress, not started and unlinked (<code>fourd.js:8</code>, <code>fourd.js:11</code>). Neither paints a site-plan block.',
  '<b>Lives in</b> the colour and days controls on the Canvas pane. Gantt bar colours stay on the Gantt.',
]);

const play = part(`<div class="play"><button type="button" class="b">Back</button><button type="button" class="b">Play</button><button type="button" class="b">Forward</button><input type="range" min="0" max="100" value="48" aria-label="Date" aria-valuetext="2026-04-06"><b>2026-04-06</b><span class="seg" role="group" aria-label="Solution"><button type="button" aria-pressed="true">Current plan</button><button type="button" aria-pressed="false">Solution 2</button></span><span class="seg" role="group" aria-label="Step"><button type="button" aria-pressed="false">Day</button><button type="button" aria-pressed="true">Week</button><button type="button" aria-pressed="false">Month</button></span></div>`);
board('SC08', 'Timelapse', 'C-07', win(screen('p', {
  sub: 'Week · 2026-04-06', tools: { locked: true }, play,
  blocks: BLOCKS, progress: { gate: 1, trench: 0.55, ya: 0.4, yb: 0, shed: 0 },
  alt: 'Sample site plan on 2026-04-06, gate done, trench and yard A in progress',
  under: '<p class="hint">Week steps 7 days. Day steps 1. Month steps 30. Solution 2 uses its own dates. The open plan is unchanged.</p>',
})), [
  '<b>PARTIAL. C-07.</b> The Gantt already plays Day, Week and Month (<code>GanttPlay.jsx:15</code>, <code>GanttPlay.jsx:42</code>). BIM 4D uses that same clock and the same three steps (<code>BimAnimation.jsx:1</code>, <code>BimAnimation.jsx:35</code>, <code>BimAnimation.jsx:38</code>). Neither fills a block on a site plan, and neither is per canvas solution.',
  '<b>NEW</b> the fill on the plan, and the solution switch. Week is selected. Changing the step or the solution only moves this playback.',
  '<b>Lives in</b> the playback bar of the Canvas pane. The Gantt play bar and the BIM animation keep the shared clock they have today.',
]);

const keep = new Set(['ya', 'shed']);
const groupCtrl = neu(`<div class="gctrl"><span>Group by <b>Canvas block</b></span><span class="chips" role="group" aria-label="Filter blocks">${BLOCKS.map((b) => `<button type="button" class="chip${keep.has(b.id) ? ' on' : ''}" aria-pressed="${keep.has(b.id)}">${b.name}</button>`).join('')}</span></div>`);
const analyse = `<div class="an"><b class="sh">Analyse, same blocks</b><div class="rk"><i class="swatch" style="background:${CREW.Concrete}"></i><span>Yard A slab</span><small>2 activities</small></div><div class="rk"><i class="swatch" style="background:${CREW.Steel}"></i><span>Shed frame</span><small>1 activity</small></div></div>`;
board('SC09', 'Group by block', 'C-08', win(screen('f', {
  sub: '2 blocks', tools: { locked: true }, cols: '.8fr 1.2fr',
  blocks: BLOCKS, dim: new Set(['gate', 'yb', 'trench']),
  alt: 'Sample site plan filtered to Yard A slab and Shed frame',
  gantt: gantt({
    grouped: true, ctrl: groupCtrl, analyse,
    rows: ROWS.filter((r) => keep.has(r.bid)),
  }),
})), [
  '<b>NEW. C-08.</b> Group the Gantt by canvas block, and filter to the blocks the reader ticks. Yard A slab and Shed frame are on. The same two groups are the Analyse list under the bars.',
  '<b>NEW</b> for analysis views as well. The Gantt colour module has no group-by-block. Filtering here does not delete activities.',
  '<b>Lives in</b> the group and filter on the Gantt beside the canvas, and on the analysis views that list activities.',
]);

const bad = '<div class="alert" role="alert"><b>Cannot use this file.</b> notes.txt is not a PNG, JPG, SVG or PDF. Nothing was added.</div>';
const pages = '<div class="alert" role="alert"><b>Too many pages.</b> sample-notes.pdf has 14 pages. A background can have at most 10. Nothing was added.</div>';
const err = (uid, banner) => screen(uid, { sub: 'Not added', banner, image: false, tools: { lockDis: true } });
board('SC10', 'Error', 'error', `<div class="stack">${win(err('x1', bad))}${win(err('x2', pages))}</div>`, [
  '<b>NEW</b> as a state of this pane. A file that is not PNG, JPG, SVG or PDF is refused. A PDF over 10 pages is refused. In both cases nothing is added and the plan already on the pane is left as it was.',
  '<b>NEW</b> the wording. The empty pane on these two boards is the "nothing was added" result, starting from no image.',
  '<b>Lives in</b> the Canvas pane until the reader uploads a file that fits.',
]);

const narrowPlan = plan('n', { blocks: BLOCKS.filter((b) => ['gate', 'ya', 'shed'].includes(b.id)), fs: 18, alt: 'Sample site plan at a narrow width' });
const narrow = `<div class="narpg">${head('Sample yard')}${toolbar({ locked: true, snap: true })}<div class="planw">${narrowPlan}</div>${gantt({ rows: ROWS.filter((r) => ['gate', 'ya'].includes(r.bid)).slice(0, 3) })}</div>`;
board('SC11', 'Narrow, 390 px', 'layout', `<div class="phone"><div class="topw sm"><img src="assets/c-L-top.png" alt=""></div><div class="mid sm"><div class="railw sm"><img src="assets/c-L-rail.png" alt=""></div><main class="pg">${narrow}</main></div><div class="stw sm"><img src="assets/c-L-status.png" alt=""></div></div>`, [
  '<b>NEW</b> layout only. At 390 px the tools, the plan and the tasks stack. Nothing scrolls sideways. The lock and the sample plan stay reachable.',
  '<b>PARTIAL</b> the chrome only. The slices are the real 1528 px images, cropped into this frame, the same way the wide boards use them at full size.',
  '<b>Lives in</b> the same Canvas pane.',
]);

if (B.length !== 11) throw new Error('expected 11 boards, got ' + B.length);

const COV = [
  ['C-01', 'Whiteboard beside the Gantt. Upload a PNG, JPG, SVG or PDF, up to 10 pages, and lock the image.', 'SC02', 'NEW. The empty canvas is <a href="#SC01">SC01</a>.'],
  ['C-02', 'Blocks from a WBS level, a custom property, or PDF markups.', 'SC03', 'PARTIAL BoQ zone columns (<code>boq.js:4</code>, <code>boq.js:71</code>, <code>F186Window.jsx:1</code>) and placeholder re-zoning (<code>zones.js:14</code>, <code>zones.js:37</code>).'],
  ['C-03', 'Draw blocks, change the shape, text with a size, snap on or off.', 'SC04', 'NEW on the site plan. F72 draws a rectangle and snaps it (<code>F72Window.jsx:157</code>, <code>F72Window.jsx:175</code>).'],
  ['C-04', 'Tie tasks to one or many blocks. Right-click lists them and zooms the table.', 'SC05', 'PARTIAL one activity per IFC element (<code>links.js:2</code>, <code>links.js:46</code>, <code>ifcBind.js:167</code>).'],
  ['C-05', 'Draw the sequence between blocks.', 'SC06', 'PARTIAL adjacency (<code>adjacency.js:60</code>) and kept sequences (<code>recipeEdit.js:90</code>, <code>F185Window.jsx:214</code>).'],
  ['C-06', 'Colour by crew, equipment, material or status. Working days or calendar days on each block.', 'SC07', 'NEW on blocks. Gantt rules (<code>colors.js:38</code>) and BIM states (<code>fourd.js:8</code>).'],
  ['C-07', 'Timelapse at Day, Week and Month, on the plan and per solution.', 'SC08', 'PARTIAL Gantt play (<code>GanttPlay.jsx:15</code>, <code>GanttPlay.jsx:42</code>) and BIM 4D (<code>BimAnimation.jsx:38</code>).'],
  ['C-08', 'Group and filter the Gantt and analysis views by canvas block.', 'SC09', 'NEW.'],
  ['C-09', '3D and 2D model, element tree, and 4D. Where the canvas sits next to it.', 'SC01', 'BUILT. F187 BIM workspace (<code>F187Window.jsx:1</code>).'],
];

const cover = () => `<section class="cov" id="cover"><div class="ey">G36 · SITE CANVAS · DESIGN CANVAS · DRAFT</div>
<h2>A whiteboard on the sample site plan</h2>
<p>The pane sits beside the Gantt. From an empty board: upload and lock a drawing, make blocks, draw and snap, tie tasks, draw the sequence, colour the blocks, play the plan, and group the Gantt by block. The BIM window is already built and is only shown as the neighbour. Figures use a synthetic yard. No app code until the owner has looked at this canvas.</p>
<table class="cm"><thead><tr><th>Id</th><th>Behaviour</th><th>Board</th><th>NEW or PARTIAL</th></tr></thead><tbody>${COV.map(([a, b, c, d]) => `<tr><td>${a}</td><td>${b}</td><td><a href="#${c}">${c}</a></td><td>${d}</td></tr>`).join('')}</tbody></table>
<p class="mn">SC10 is the error. SC11 is the same pane at 390 px. They are states, not extra inventory ids.</p></section>`;

const boardHtml = (b) => `<section class="board" id="${b.id}"><div class="hd"><div><span class="tier">${b.id}</span><h3>${b.title}</h3><small>${b.code}</small></div></div><div class="fit-in">${b.picture}</div>${notes(b.note)}</section>`;

const CSS = `:root{--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--ok:#16A34A;--ok-ink:#166534;--ok-soft:#ECF8F0;--warn:#CA8A04;--warn-ink:#854D0E;--warn-soft:#FDF6E3;--bad:#DC2626;--bad-ink:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--note:#171717;--note-t:#FAFAFA;--yellow:#FFC91B;--on-yellow:#171717;--amber:#8A5300;--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04);--imgf:none}
:root[data-theme=dark]{color-scheme:dark;--panel:#1A1A1A;--card:#101010;--card-2:#262626;--line:#2E2E2E;--line-2:#3A3A3A;--surface:#171717;--accent:#2DB3B0;--accent-soft:rgba(45,179,176,.16);--on-accent:#04201F;--accent-ink:#4FD1CD;--text:#F2F2F2;--text-2:#D0D0D0;--muted:#A8A8A8;--ok:#34D399;--ok-ink:#6EE7A0;--ok-soft:#12281A;--warn:#F2C45B;--warn-ink:#F2C45B;--warn-soft:#2B2410;--bad:#F87171;--bad-ink:#FF9A9A;--bad-soft:#2D1515;--bad-line:#5E2626;--note:#2A2A2A;--note-t:#F2F2F2;--yellow:#FFC91B;--on-yellow:#171717;--imgf:invert(.92) hue-rotate(180deg);--shadow-win:0 0 0 .5px rgba(255,255,255,.12),0 8px 24px -8px rgba(0,0,0,.6)}
*{box-sizing:border-box}html{background:var(--card)}body{margin:0;background:var(--card);color:var(--text);font-family:var(--font-sans);font-size:13px;line-height:1.45}
button,input,select{font:inherit;color:inherit}button{cursor:pointer}a{color:var(--accent-ink)}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
img{filter:var(--imgf);display:block}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;padding:10px 24px;background:var(--surface);border-bottom:1px solid var(--line-2)}.top h1{margin:0;font-size:15px;font-weight:600}.top nav{display:flex;gap:4px;flex:1;overflow-x:auto}.top nav a{flex:none;padding:3px 8px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:12px}
.tg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:rgba(127,127,127,.14)}.tg button{height:26px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--muted)}.tg button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.fit{transform-origin:0 0;width:1640px}.cov,.board{width:1640px;padding:28px 40px 36px;display:flex;flex-direction:column;gap:14px;border-top:1px solid var(--line-2)}
.cov h2{margin:0;font-size:28px;font-weight:600}.cov p{margin:0;color:var(--muted);max-width:980px}.ey{font-size:12px;letter-spacing:.06em;color:var(--muted)}
.tier{display:inline-block;background:var(--text);color:var(--surface);border-radius:4px;padding:1px 7px;font-size:12px;font-weight:600;margin-right:8px}
.hd h3{display:inline;margin:0;font-size:20px}.hd small{display:block;color:var(--muted);margin-top:4px}
table.cm{width:100%;border-collapse:collapse;background:var(--surface)}table.cm th,table.cm td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.win{background:var(--surface);box-shadow:var(--shadow-win);border-radius:4px;overflow:hidden}.v{height:100%;display:flex;flex-direction:column}.topw,.stw{flex:none;overflow:hidden;height:80px}.stw{height:24px}.mid{flex:1;display:flex;min-height:0}.railw{width:25px;overflow:hidden;border-right:1px solid var(--line)}.pg{flex:1;position:relative;background:var(--panel);min-width:0;overflow:hidden}
.b{height:30px;padding:0 12px;border:1px solid var(--line-2);border-radius:8px;background:var(--card);font-weight:600;font-size:12px;display:inline-flex;gap:6px;align-items:center}.b.p{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}.b.on{background:var(--text);color:var(--surface);border-color:var(--text)}
.oh{display:flex;gap:10px;align-items:center;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--line)}.oh b{font-size:15px}.stp{margin-left:auto;color:var(--muted)}
.bim{font-size:12px;color:var(--muted);border:1px solid var(--line-2);border-radius:99px;padding:2px 8px;background:var(--card)}
.cv{height:100%;display:flex;flex-direction:column;min-height:0}.tb{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;background:var(--surface);border-bottom:1px solid var(--line)}
button.tgl{border:0;background:transparent;padding:0;display:inline-flex;gap:8px;align-items:center;font-size:12px;font-weight:600}button.tgl:disabled{opacity:.45}
.tgl .tg{width:30px;height:18px;border-radius:99px;background:var(--line-2);position:relative;flex:none}.tgl .tg::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff}.tgl .tg.on{background:var(--accent)}.tgl .tg.on::after{left:14px}
.seg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:rgba(127,127,127,.14)}.seg button{height:26px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--muted);font-weight:600}.seg button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.split{flex:1;display:grid;min-height:0}.planw,.gtw{min-width:0;min-height:0;position:relative;overflow:auto}.planw{padding:8px;display:flex;flex-direction:column;gap:6px}.gtw{background:var(--surface);border-left:1px solid var(--line);padding:8px;display:flex;flex-direction:column;gap:6px}
.plan{display:block;width:100%;height:400px;background:var(--surface);border-radius:8px;box-shadow:var(--shadow-card)}
.drop{flex:1;margin:8px;padding:28px 16px;border:1.5px dashed var(--line-2);border-radius:10px;background:var(--surface);text-align:center}.drop b{display:block;margin-bottom:4px}.drop p{margin:0;color:var(--muted)}
.filechip{display:flex;gap:8px;align-items:baseline;padding:6px 8px;background:var(--surface);border:1px solid var(--line);border-radius:8px}.filechip span{color:var(--muted);font-size:12px}
.hint{margin:0;color:var(--muted);font-size:12px}.pl{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--card-2)}.pl.smp{color:var(--muted)}
.gt{display:flex;flex-direction:column;gap:4px}.gh,.gr{display:flex;align-items:center;gap:8px}.gh{padding:4px 2px 2px}.gr{padding:3px 4px;border-radius:6px}.gr.on{background:var(--accent-soft);outline:1px solid var(--accent)}
.nm{width:46%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.nm b{margin-right:4px}.gl{position:relative;flex:1;height:14px;background:var(--panel);border-radius:3px}.gl i{position:absolute;top:3px;height:8px;border-radius:2px}
.gh small,.rk small{color:var(--muted);font-weight:400}.zoom{padding:6px 8px;border-radius:8px;background:var(--accent-soft);color:var(--accent-ink);font-weight:600;font-size:12px}
.sh{font-size:12px;color:var(--muted)}.rk{display:flex;gap:8px;align-items:center;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--panel);margin-bottom:4px;text-align:left;width:100%}.rk b{display:block}.rk.on{border-color:var(--accent);background:var(--accent-soft)}
.swatch{display:inline-block;width:10px;height:10px;border-radius:50%;flex:none}.leg{display:flex;gap:12px;flex-wrap:wrap;font-size:12px}.leg span{display:inline-flex;gap:6px;align-items:center}
.play{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;background:var(--surface);border-bottom:1px solid var(--line)}.play input[type=range]{flex:1;min-width:80px}
.gctrl{display:flex;flex-direction:column;gap:6px;padding:4px}.chips{display:flex;gap:4px;flex-wrap:wrap}.chip{padding:3px 8px;border:1px solid var(--line-2);border-radius:99px;font-size:12px;background:var(--surface);font-weight:600}.chip.on{background:var(--text);color:var(--surface);border-color:var(--text)}
.an{margin-top:6px}.alert{margin:8px;padding:8px 12px;background:var(--bad-soft);color:var(--bad-ink);border:1px solid var(--bad-line);border-radius:8px}
.new,.part{position:relative;outline:2px solid var(--yellow);outline-offset:3px;border-radius:8px}.part{outline-style:dashed;outline-color:var(--amber)}.newtag,.parttag{position:absolute;top:-9px;left:8px;font-size:11px;font-weight:700;background:var(--yellow);color:var(--on-yellow);padding:0 4px;border-radius:3px;z-index:2}.parttag{background:var(--amber);color:#fff}
.menu{background:var(--surface);border-radius:10px;padding:12px;box-shadow:var(--shadow-win);display:flex;flex-direction:column;gap:8px;width:280px}
.float{position:absolute;z-index:4;top:64px;right:16px}.float.low{top:auto;bottom:24px;right:16px}
.stack{display:flex;flex-direction:column;gap:16px}
.phone{width:390px;height:760px;background:var(--surface);box-shadow:var(--shadow-win);border-radius:8px;overflow:hidden;display:flex;flex-direction:column}
.phone .topw.sm,.phone .stw.sm{height:22px;overflow:hidden}.phone .topw.sm img,.phone .stw.sm img{width:390px;height:22px;object-fit:cover;object-position:left top}
.phone .mid.sm{flex:1;display:flex;min-height:0;min-width:0}.phone .railw.sm{width:18px;overflow:hidden;flex:none}.phone .railw.sm img{width:18px;height:100%;object-fit:cover}.phone .pg{flex:1;min-width:0}
.narpg{padding:8px;display:flex;flex-direction:column;gap:8px;height:100%;overflow-x:hidden;overflow-y:auto;min-width:0}.narpg .oh{flex-wrap:wrap}.narpg .stp,.narpg .bim{margin-left:0}.narpg .plan{height:210px}
.ns{display:grid;gap:6px}.note{display:flex;gap:8px}.nb{flex:none;width:20px;height:20px;border-radius:50%;background:var(--note);color:var(--note-t);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:600}
code{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:var(--card-2);padding:0 4px;border-radius:3px}.mn{font-size:12px}
.fit-in{overflow:auto}`;

const JS = `(function(){var fit=document.querySelector('.fit'),sp=document.getElementById('sp');function rs(){var s=Math.min(1,innerWidth/1640);fit.style.transform='scale('+s+')';sp.style.height=fit.offsetHeight*s+'px'}addEventListener('resize',rs);addEventListener('load',rs);rs();document.querySelectorAll('.tgt [data-t]').forEach(function(x){x.onclick=function(){document.documentElement.dataset.theme=x.dataset.t;document.querySelectorAll('.tgt [data-t]').forEach(function(y){y.setAttribute('aria-pressed',String(y===x))})}});})();`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Site canvas</title><meta name="description" content="Design canvas of the ALICE site-plan whiteboard beside the Solvarium Gantt."><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"><style>${CSS}</style></head><body>
<div class="top"><h1>Site canvas</h1><nav aria-label="Boards"><a href="#cover">Cover</a>${B.map((b) => `<a href="#${b.id}">${b.id}</a>`).join('')}</nav><span class="tg tgt" role="group" aria-label="Theme"><button type="button" data-t="light" aria-pressed="true">Light</button><button type="button" data-t="dark" aria-pressed="false">Dark</button></span></div>
<div id="sp"><div class="fit">${cover()}${B.map(boardHtml).join('')}</div></div><script>${JS}</script></body></html>`;
writeFileSync(OUT, html);
console.log('wrote', OUT, B.length, 'boards', Math.round(html.length / 1024) + ' KB');
