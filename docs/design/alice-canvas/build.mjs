// Writes the ALICE placement canvas into project/: where every ALICE capability (docs/roadmap/alice-parity.md G1-G30) lives in
// Solvarium, the traditional version kept beside it, Recipe Matrix and Task Continuity first, Recipe Matrix workbooks through GridCraft
// (docs/roadmap/gridcraft-link.md, F182). Design source, not part of the app. After only (owner did not pick Before / After; skill default).
// Chrome slices: the real :33033 chrome captured 2026-11-04 for the Dashboard canvas (docs/design/dash-canvas/capture.mjs, slice.mjs).
// Every number on the views is the one synthetic sample project below (Harbour Office Block). Run: node build.mjs && node render.mjs
import { writeFileSync, appendFileSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import * as K from './kit.mjs';
const { nw, pt, sn, spn, flow, chrome, b2, fld, pill, box, tbl, STORIES, BOARDS } = K;
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));
const board = (o) => K.board(R, writeFileSync, o);

const CSS = String.raw`
/* ---- ALICE boards */
.xl{border-collapse:collapse;font:12px/1.2 ui-monospace,Consolas,monospace;width:100%}
.xl th{background:#F2F2F2;border:1px solid #D4D4D4;padding:4px 6px;font-weight:600;text-align:left;color:#404040}
.xl td{border:1px solid #E0E0E0;padding:4px 6px;white-space:nowrap}
.xl .rh{background:#F7F7F7;color:#737373;text-align:right;width:28px}
.xl td.chg{background:#DCF5E5;outline:1px solid #16A34A}
.xl td.bad{background:#FDECEC;color:#B91C1C}
.warnline{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 10px;border:1px solid #F3D27A;background:#FEF3C7;border-radius:6px;font-size:12.5px;color:#713F12}
.errline{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 10px;border:1px solid #F5C2C2;background:#FDECEC;border-radius:6px;font-size:12.5px;color:#7F1D1D}
.okline{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 10px;border:1px solid #BBE3C8;background:#ECF8F0;border-radius:6px;font-size:12.5px;color:#14532D}
.rib{display:flex;gap:2px;align-items:stretch;border:1px solid var(--line);border-radius:6px;background:#FAFAFA;padding:4px;font-size:11.5px;flex-wrap:wrap}
.rib .cl{display:flex;flex-direction:column;gap:3px;padding:2px 8px;border-right:1px solid var(--line)}
.rib .cl:last-child{border-right:0}
.rib .cl>b{font:600 9.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;color:var(--ink-dim);text-transform:uppercase}
.rib .bt{display:flex;gap:4px}.rib .bt span{border:1px solid var(--line-strong);border-radius:4px;background:#fff;padding:4px 7px;white-space:nowrap}
.rib .bt span.hl{border-color:#0A7473;background:#EEF7F6;font-weight:600}
.wtabs{display:flex;gap:2px;border-bottom:1px solid var(--line);font-size:12.5px}
.wtabs span{padding:6px 10px;border-bottom:2px solid transparent;color:var(--ink-dim)}.wtabs span.on{border-bottom-color:var(--accent);color:var(--ink);font-weight:600}
.col2e{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start}
.stack{display:flex;flex-direction:column;gap:10px}
.gbar{height:12px;border-radius:2px;background:#7FB9B7;display:inline-block}
.gbar.c{background:#0A7473}.gbar.s{background:repeating-linear-gradient(90deg,#D97706 0 18px,transparent 18px 24px)}
.mk{font:700 10px/1 ui-monospace,Consolas,monospace;padding:2px 5px;border-radius:4px;background:#1E3A8A;color:#fff;margin-left:4px;white-space:nowrap}
.mk.w{background:#D97706}
.mapt td,.mapt th{font-size:12px;line-height:16px;vertical-align:top}
.mapt td:first-child{font:600 11.5px ui-monospace,Consolas,monospace;white-space:nowrap}
`;
const base = readFileSync(R + '/alice.css', 'utf8').split('/* ---- ALICE boards */')[0];
writeFileSync(R + '/alice.css', base.trimEnd() + '\n' + CSS);

// ---------------------------------------------------------------- the one sample project (synthetic): Harbour Office Block
// 3 levels x 3 sections (A, B, C); recipes Column, Slab, Wall; 8 h days.
const PROJ = 'Harbour Office Block (sample)';
const POOL = [['Steel Crew', 'Crew', 2, '$60/h', '4 people'], ['Carpenters', 'Crew', 3, '$50/h', '3 people'], ['Rebar Crew', 'Crew', 2, '$55/h', '3 people'], ['Concrete Crew', 'Crew', 2, '$80/h', '5 people'], ['Tower crane TC1', 'Crane', 1, '$140/h', 'radius 50 m'], ['Formwork shutters', 'Material, reusable', 4, '$0', 'sets'], ['Concrete C32', 'Material, consumable', 900, '$135/m3', 'm3']];
const OPS = [ // recipe, n, op, precedence, crew, min, max, duration formula (h), continuous, calendar
  ['Column', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 2, '8', false, 'Default Calendar'],
  ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 3, 'el.$.Area/25', false, 'Default Calendar'],
  ['Slab', 2, 'Rebar', '1FS', 'Rebar Crew', 1, 2, 'el.$.Area/30', false, 'Default Calendar'],
  ['Slab', 3, 'Pour', '2FS', 'Concrete Crew', 1, 2, 'el.$.Area/50', true, 'Default Calendar'],
  ['Slab', 4, 'Cure', '3FS+24.0,$FS', '(none)', 1, 1, '24', false, 'Default Calendar'],
  ['Wall', 1, 'Form + pour', '^FS,$FS', 'Concrete Crew', 1, 2, 'el.$.Length*3/12', false, 'Default Calendar'],
];
const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews', 'Max. Crews', 'ALICE duration (hours)'];
const xl = (rows, o = {}) => `<table class="xl"><thead><tr><th class="rh"></th>${'ABCDEFGH'.slice(0, rows[0].length).split('').map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr><td class="rh">${i + 1}</td>${r.map((c, j) => `<td${o.cell && o.cell[0] === i && o.cell[1] === j ? ` class="${o.cell[2]}"` : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const wtabs = (on) => `<div class="wtabs">${['Recipes', 'Adjacency', 'Library', 'What if', 'Zones'].map(t => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
const winHead = (name, right = '') => `<div class="band"><h2>${name} · ${PROJ}</h2><span class="tag">F185</span>${right}</div>`;
const cl = (n, b, hl) => `<b>${n}</b><div class="bt">${b.map(x => `<span${x === hl ? ' class="hl"' : ''}>${x}</span>`).join('')}</div>`;
const rib = (hl) => `<div class="rib"><div class="cl">${cl('Calculate', ['Calculate', 'Level', 'Optimize', 'Reset'], hl)}</div><div class="cl isnew" style="border-radius:4px">${K.NEW}${cl('Method', ['Recipes', 'Continuity', 'What if'], hl)}</div><div class="cl">${cl('Layout', ['Columns', 'Rows', 'Sort', 'Filter'], hl)}</div><div class="cl">${cl('Display', ['Activities', 'Time-location', 'Resources'], hl)}</div></div>`;
const lockV = (what) => `<div class="lock" role="status"><b>Read only</b> — you are a viewer on this project. ${what} Ask the owner for edit access.</div>`;
const greyed = (html) => html.replace(/class="b2( go)?"/g, 'class="b2" aria-disabled="true"');

// ================================================================ A01 Recipe Matrix: open and import (BEST)
const A01after = `${pt(rib('Recipes'), 'F185 opens from the palette and the Features submenu (ribbon.js CAT_GROUP plan to schedule)', 'the Method cluster button on the Schedule ribbon')}
${winHead('Recipes', `${b2('Import Recipe Matrix')}${b2('Export')}${b2('Edit in GridCraft')}`)}${wtabs('Recipes')}
<div class="col2e"><div class="stack">${box('Recipes (3) from Harbour Recipe Matrix.xlsx', tbl(['Recipe', 'Type', 'Ops', 'Used by', 'Status', ''], [['<b>Column</b>', 'Construction', '1', '9 elements', pill('ok', 'Complete'), b2('Copy') + b2('Delete')], ['<b>Slab</b>', 'Construction', '4', '9 elements', pill('warn', '1 warning'), b2('Copy') + b2('Delete')], ['<b>Wall</b>', 'Construction', '1', '6 elements', pill('ok', 'Complete'), b2('Copy') + b2('Delete')]]))}</div>
<div class="stack">${box('Open a file', `<span class="dim">File · Open reads the book and routes it by its header. A Recipe Matrix (CSV or XLSX) opens as recipes; any other sheet opens as today.</span>${fld('Detected layout', 'recipes (8 of 8 headers)')}${fld('Elements', '24')}${fld('Operations built', '81 activities, 104 links')}`)}
${nw(box('Recipe Matrix from GridCraft', `<span class="dim">A workbook accepted in GridCraft (F182) that has the Recipe Matrix header shows <b>Use as Recipe Matrix</b>; it lands here as a selective import (A03).</span>`))}</div></div>
${box('Resource pool (sheet 2)', tbl(['Name', 'Kind', 'Qty', 'Rate', 'Note'], POOL))}`;
const A01empty = `${rib('Recipes')}${winHead('Recipes')}${wtabs('Recipes')}<div class="okline">This schedule was not built from recipes. Its activities keep working as they are.</div>
${box('Start with recipes', `<div class="acts">${b2('Open a Recipe Matrix', true)}${b2('New recipe')}${b2('From the library')}</div><span class="dim">Or, on any schedule with no recipe:</span><div class="acts">${b2('Give every task a crew range')}${b2('Durations from rates')}</div>`)}`;
const A01err = `${rib('Recipes')}${winHead('Recipes')}${wtabs('Recipes')}<div class="errline"><b>Not imported.</b> Row 5, column D: precedence <code>3XS</code> is not a link type. Use FS, SS, FF, SF, FaS, SaS, FaF or SaF, with an optional lag in hours (<code>3FS+24.0</code>).</div>
${box('Harbour Recipe Matrix.xlsx · sheet Recipes', xl([H.slice(0, 5), ...OPS.slice(1, 5).map((o, i) => i === 3 ? [o[0], o[1], o[2], '3XS', o[4]] : o.slice(0, 5))], { cell: [4, 3, 'bad'] }))}<div class="acts">${b2('Open the file again')}${b2('Edit in GridCraft', true)}</div>`;
board({
  file: 'A01-recipe-matrix', code: 'A01', name: 'Recipe Matrix: open, import, recipe list', ext: 'File · Open (io/readSchedule.js routes layout <code>recipes</code>), F185 Recipes window (windows/F185Window.jsx)', lives: '<b>File · Open</b> for the book; <b>Schedule ribbon · Method · Recipes</b> (new cluster) opens F185; the palette "recipe matrix" still finds it.',
  views: [
    { id: 'after', label: 'After', html: chrome(A01after, [flow(sn('<b>Open a Recipe Matrix</b> (CSV or XLSX) from File · Open: the header decides; the book becomes recipes, elements, operations and the resource pool in one step.'), sn('<b>Click a status pill</b>: the list jumps to the operation with the warning (Slab Pour, continuity, A04).'))]) },
    { id: 'empty', label: 'Empty', html: chrome(A01empty, [flow(sn('<b>No recipes</b>: the window says the schedule works as it is; opening it changes nothing.'), sn('<b>Give every task a crew range</b> and <b>Durations from rates</b> work on a plain schedule too (A06).'))]) },
    { id: 'error', label: 'Error', html: chrome(A01err, [flow(sn('<b>A bad cell</b> stops the import with row, column and the allowed values; nothing is half imported.'), sn('<b>Edit in GridCraft</b> opens the same book to fix the cell (A03).'))]) },
    { id: 'locked', label: 'Locked', html: chrome(lockV('Recipes are shown; Import, Copy, Delete and Apply are greyed.') + greyed(A01after), [flow(sn('<b>Viewer</b>: list, status and the pool stay readable; every change control is greyed with the reason.'), sn('<b>Export</b> still writes the Recipe Matrix, so a viewer can take it to Excel.'))]) },
  ],
  side: {
    must: ['File · Open reads a Recipe Matrix CSV / XLSX by its header; other books open as today', 'Recipe list: name, type, operations, used by, status (Complete / warnings / Incomplete)', 'Resource pool sheet: crews, cranes, materials with qty and rate', 'Copy, Delete per recipe; Save to library', 'Import refuses a bad cell with row, column and allowed values', 'Direct Method cluster on the Schedule ribbon; palette entry stays'],
    motion: [['Import', 'list rows fade in 150 ms in book order'], ['Status jump', 'scroll to the operation 200 ms ease-out, row flashes once'], ['Reduce Motion', 'no flash; scroll is instant']],
    stories: [['G1', 'built', 'Recipe Matrix import and export (a2cb1c7e2)'], ['G6', 'built', 'Resource pool sheet: crews, equipment, cranes, materials'], ['G23', 'built', 'Recipe status, Used by, Copy, Delete'], ['P-01', 'partial', 'One-click entry on the ribbon', 'palette and Features submenu (ribbon.js CAT_GROUP)', 'Method cluster on the Schedule ribbon']],
    where: '<span><b>Open:</b> File · Open, <code>io/readSchedule.js</code> + <code>analysis/alice/recipeMatrix.js</code>.</span><span><b>Window:</b> F185 Recipes, tab Recipes.</span><span><b>Ribbon:</b> <code>workspace/logic/ribbon.js</code> EXTRA.schedule gets a <code>method</code> cluster: f:F185, f:F69.</span>',
  },
});

// ================================================================ A02 Recipe editor
const node = (n, x, y, c, w = 80) => `<rect x="${x}" y="${y}" width="${w}" height="30" rx="5" fill="${c}" stroke="#A3A3A3"/><text x="${x + w / 2}" y="${y + 19}" font-size="11" text-anchor="middle" fill="#262626">${n}</text>`;
const graph = `<svg width="500" height="130" viewBox="0 0 500 130" role="img" aria-label="Slab recipe graph: previous element, Form, Rebar, Pour, Cure, next element"><defs><marker id="a" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#525252"/></marker></defs>${node('Previous', 4, 50, '#E5E5E5', 60)}${node('Form', 84, 50, '#C9E2E0')}${node('Rebar', 184, 50, '#C9E2E0')}${node('Pour', 284, 50, '#FDE68A')}${node('Cure', 384, 50, '#C9E2E0', 60)}${node('Next', 444, 4, '#E5E5E5', 52)}<path d="M64 65H82M164 65H182M264 65H282M364 65H382M444 65H470V36" stroke="#525252" fill="none" marker-end="url(#a)"/><text x="284" y="100" font-size="10" fill="#92400E">continuous · 1-2 crews</text><text x="384" y="100" font-size="10" fill="#737373">+24 h lag</text></svg>`;
const ck = (on) => `<input type="checkbox"${on ? ' checked' : ''} aria-label="continuous">`;
const opsRows = OPS.filter(o => o[0] === 'Slab').map(o => [o[1], `<b>${o[2]}</b>`, `<code>${o[3]}</code>`, o[4], `${o[5]}..${o[6]}`, `<code>${o[7]}</code>`, ck(o[8]), o[9]]);
const A02after = `${winHead('Recipes', `${b2('Apply to schedule', true)}${b2('Export')}${b2('Edit in GridCraft')}`)}${wtabs('Recipes')}
${box('Slab · 4 operations · used by 9 elements', tbl(['#', 'Operation', 'Precedence', 'Crew', 'Crews', 'Duration (h)', 'Continuous', 'Calendar'], opsRows))}
<div class="col2e">${box('Recipe graph', graph)}${box('Hours on the elements', tbl(['Element', 'Area', 'Form', 'Rebar', 'Pour', 'Cure'], [['L1-A', '240 m2', '9.6 h', '8 h', '4.8 h', '24 h'], ['L2-B', '500 m2', '20 h', '16.7 h', '<b>10 h</b>', '24 h'], ['L3-C', '240 m2', '9.6 h', '8 h', '4.8 h', '24 h']]))}</div>
${pt(box('Formula check', `<span><code>el.$.Area/50</code> on L2-B = <b>10 h</b>. Names: <code>el.*</code>, <code>el.$.&lt;prop&gt;</code>, <code>pr.*</code>, <code>mat.*</code>, <code>eq.*</code>, <code>num_crews</code>.</span>`), 'formula.js evaluates and flags #VALUE; F185 shows hours per element', 'names offered while typing in the cell')}`;
const A02err = `${winHead('Recipes', b2('Apply to schedule', false, true))}${wtabs('Recipes')}<div class="errline"><b>DURATION ERROR</b> on Slab · Rebar: <code>el.$.Aera/30</code> — <code>Aera</code> is not a property of these elements (Area, Length, Width, Height, Volume, Level).</div>
${box('Slab · 4 operations', tbl(['#', 'Operation', 'Duration (h)', 'Result'], [[1, 'Form', '<code>el.$.Area/25</code>', '9.6 h'], [2, 'Rebar', '<code>el.$.Aera/30</code>', pill('bad', '#VALUE')], [3, 'Pour', '<code>el.$.Area/50</code>', '4.8 h'], [4, 'Cure', '<code>24</code>', '24 h']]))}`;
board({
  file: 'A02-recipe-editor', code: 'A02', name: 'Recipe editor: operations, graph, formulas, Apply', ext: 'F185 Recipes tab (logic analysis/alice/recipeEdit.js, formula.js)', lives: '<b>Schedule ribbon · Method · Recipes</b> · tab Recipes · click a recipe.',
  views: [
    { id: 'after', label: 'After', html: chrome(A02after, [flow(sn('<b>Edit a cell</b> (precedence, crews, formula, continuity, calendar): hours on the elements recompute at once; nothing reaches the schedule yet.'), sn('<b>Apply to schedule</b> rebuilds the operations and commits once through <code>api.commit</code>: one undo step; progress and the data date stay (G27).'), sn('<b>Hover a graph node</b> to light its row; the Pour node is amber because it is continuous.'))]) },
    { id: 'error', label: 'Error', html: chrome(A02err, [flow(sn('<b>A formula with an unknown name</b> shows #VALUE on that row and DURATION ERROR on top; Apply is greyed until it is fixed.'), sn('The message lists the names the elements have.'))]) },
  ],
  side: {
    must: ['Operations table per recipe: precedence, crew, min..max crews, duration formula, continuity, calendar', 'Graph with Previous / Next element nodes', 'Hours per element from the formula', '#VALUE / DURATION ERROR blocks Apply', 'Apply = one commit, one undo, progress kept'],
    motion: [['Recompute', 'hours cross-fade 120 ms'], ['Hover node', 'row tint 100 ms'], ['Reduce Motion', 'no fade']],
    stories: [['G2', 'built', 'Recipe library, recipe per element type (9a6ea47d1)'], ['G3', 'built', 'Recipe graph with Previous / Next nodes'], ['G18', 'built', 'Duration formula language with #VALUE'], ['G27', 'built', 'Apply keeps progress and the data date'], ['P-02', 'partial', 'Formula names offered while typing', 'formula.js names; the error lists them', 'autocomplete in the cell']],
    where: '<span><b>Window:</b> F185 · Recipes.</span><span><b>Code:</b> <code>alice/recipeEdit.js</code> rebuild, <code>alice/formula.js</code>.</span>',
  },
});

// ================================================================ A03 Recipe Matrix in GridCraft (NEW round trip)
const gcFrame = (chg) => `<div class="frame"><div class="band" style="padding:6px 10px;border-bottom:1px solid var(--line)"><b>GridCraft</b><span class="tag">Harbour Recipe Matrix.xlsx</span><span class="tag">sheet Recipes</span><span class="sp" style="flex:1"></span>${chg ? pill('warn', 'unsaved') : pill('ok', 'ready')}</div><div style="padding:8px">${xl([H, ...OPS.slice(0, 5).map(o => o.slice(0, 8)).map((r, i) => chg && i === 3 ? [...r.slice(0, 6), 3, r[7]] : r)], chg ? { cell: [4, 6, 'chg'] } : {})}</div></div>`;
const A03after = `${box('F185 Recipes · Export', `<div class="acts">${b2('Export Recipe Matrix (.xlsx)')}${nw(b2('Edit in GridCraft', true))}</div><span class="dim">Download stays as today. Edit in GridCraft opens the same bytes in the spreadsheet window.</span>`)}
${gcFrame(true)}
${pt(box('GridCraft save · review', `<div class="diff"><span class="c">Recipes!G5  Max. Crews  2 → 3  (Slab · Pour)</span></div><div class="acts">${b2('Accept', true)}${b2('Reject')}${b2('Undo last accept')}</div>`), 'F182 reviewed save with cell diff, Accept / Reject / undo (logic/gridcraftBridge.js)', 'the diff names the recipe and operation for a Recipe Matrix')}
${nw(box('Accepted workbook', `<span>This workbook has the Recipe Matrix header.</span><div class="acts">${b2('Use as Recipe Matrix', true)}${b2('Download')}</div><span class="dim">Opens Recipes · Import with 1 changed recipe (Slab) ticked; New or Existing by name.</span>`))}`;
const A03needs = `${gcFrame(false)}${nw(box('Use as Recipe Matrix · pick recipes', tbl(['', 'Recipe', 'In this schedule', 'Change'], [['<input type="checkbox" checked aria-label="Slab">', '<b>Slab</b>', 'Existing', 'Pour max crews 2 → 3'], ['<input type="checkbox" aria-label="Column">', 'Column', 'Existing', 'none'], ['<input type="checkbox" aria-label="Wall">', 'Wall', 'Existing', 'none']]) + `<div class="acts">${b2('Import ticked', true)}${b2('Cancel')}</div>`))}`;
const A03err = `${gcFrame(false)}<div class="errline"><b>Not a Recipe Matrix.</b> Sheet 1 has no "Operation name" or "Precedence" column. The workbook stays in GridCraft; nothing is imported.</div>`;
const A03missing = `${box('F185 Recipes · Export', `<div class="acts">${b2('Export Recipe Matrix (.xlsx)', true)}${b2('Edit in GridCraft', false, true)}</div><div class="warnline">GridCraft is not built on this server (no <code>gridcraft/index.html</code>). Export, edit in Excel, then Import Recipe Matrix.</div>`)}`;
board({
  file: 'A03-recipe-gridcraft', code: 'A03', name: 'Recipe Matrix in GridCraft: edit, review, import back', ext: 'F182 GridCraft window (windows/F182Window.jsx, ?host=parent bridge) + F185 Export and selective import (G22)', lives: '<b>Recipes · Export · Edit in GridCraft</b>; <b>Plan ribbon · Project · GridCraft</b> (kept); back through <b>Use as Recipe Matrix</b> in F182.',
  views: [
    { id: 'after', label: 'After', html: chrome(A03after, [flow(sn('<b>Edit in GridCraft</b>: F185 writes the Recipe Matrix bytes and opens F182 with <code>props {name, bytes}</code>, the same path F115 and F127 use.'), sn('<b>Save in GridCraft</b>: the change is a pending diff; Accept keeps it in F182; the schedule is never edited silently.'), sn('<b>Use as Recipe Matrix</b> shows only when the accepted book passes <code>isRecipeMatrix(header)</code>; it hands the bytes to F185 selective import.'))]) },
    { id: 'needs', label: 'Needs input', html: chrome(A03needs, [flow(sn('<b>Pick recipes</b>: changed ones are ticked; New or Existing by name; untouched recipes stay unticked.'), sn('<b>Import ticked</b>, then Apply in F185: one commit, one undo step.'))]) },
    { id: 'error', label: 'Error', html: chrome(A03err, [flow(sn('<b>A book without the Recipe Matrix header</b>: the message says why; the workbook stays in GridCraft.'), sn('Upstream GridCraft is not edited; the check runs in our layer (gridcraft-link rule 2).'))]) },
    { id: 'locked', label: 'Not built', html: chrome(A03missing, [flow(sn('<b>No GridCraft build</b> on the server: Edit in GridCraft is greyed with the reason; Export and Import still work.'), sn('Same probe as F182 (<code>gridcraft.build.json</code>).'))]) },
  ],
  side: {
    must: ['Edit in GridCraft from F185 opens the Recipe Matrix bytes in F182', 'Save returns a cell diff naming recipe and operation; Accept / Reject / undo', 'Use as Recipe Matrix only for a book with the header', 'Selective import with changed recipes ticked', 'Export to .xlsx and Import from a file stay (traditional route)', 'GridCraft missing: greyed with the reason'],
    motion: [['Open', 'F182 opens beside F185, 200 ms'], ['Diff', 'changed cell pulses green once 600 ms'], ['Reduce Motion', 'no pulse; green fill only']],
    stories: [['A03-1', 'new', 'Edit in GridCraft button in F185 Export'], ['A03-2', 'partial', 'Reviewed save for a Recipe Matrix', 'F182 cell diff, Accept / Reject / undo (gridcraftBridge.js)', 'recipe and operation names in the diff'], ['A03-3', 'new', 'Use as Recipe Matrix in F182, into F185 selective import'], ['G22', 'built', 'Selective import and export of recipes (9a6ea47d1)']],
    where: '<span><b>From:</b> F185 Export (<code>exportRecipeMatrix</code>, <code>recipeWorkbook</code>).</span><span><b>Host:</b> F182, props <code>{name, bytes}</code>; upstream untouched.</span><span><b>Back:</b> F185 Import with bytes. Tailoring stays in our layer (CLAUDE.md, GridCraft upstream).</span>',
  },
});

// ================================================================ A04 Task Continuity Constraint (BEST)
const gRow = ([n, c, x, w, m]) => `<div style="display:grid;grid-template-columns:150px 1fr;align-items:center"><span>${n}</span><span style="position:relative;height:16px"><i class="${c}" style="position:absolute;left:${x}px;width:${w}px;top:2px"></i><span style="position:absolute;left:${x + w + 6}px;top:0">${m}</span></span></div>`;
const gantt = (fix) => `<div class="stack" style="gap:6px;font-size:12px">${[['L2-B · Rebar', 'gbar', 0, 70, ''], ['L2-B · Pour', fix ? 'gbar c' : 'gbar s', 72, fix ? 50 : 86, fix ? '<span class="mk">CONT</span>' : '<span class="mk w">CONT · 10 h &gt; 8 h</span>'], ['L2-B · Cure', 'gbar', fix ? 124 : 160, 70, ''], ['L1-A · Pour', 'gbar c', 20, 24, '<span class="mk">CONT</span>']].map(gRow).join('')}</div>`;
const A04after = `${rib('Continuity')}
<div class="warnline"><b>1 continuity warning.</b> Slab L2-B · Pour: 10 h continuous does not fit in one 8 h working day. ${b2('Use Overtime Calendar (10 h)')}${b2('Allow split')}${b2('Show in Recipes')}</div>
<div class="col2e">${box('Gantt · Slab L2-B', gantt(false))}${box('Interruptions (F69) · traditional, kept', tbl(['Activity', 'Mode', 'Pieces'], [['Slab L2-B · Pour', '<b>Continuous</b>', '1'], ['Wall L1 · Form + pour', 'Interruptible', 'any'], ['Fit-out L1', 'Restrict', '3']]) + '<span class="dim">Per activity, any schedule, engine flag <code>a.intr.continuous</code>.</span>')}</div>
${nw(box('Activities grid · column Continuous', tbl(['ID', 'Activity', 'Dur', 'Continuous', 'Source'], [['L2-B.3', 'Slab L2-B · Pour', '2 d', `${ck(true)} <span class="mk w">10 h &gt; 8 h</span>`, 'Recipe Slab op 3'], ['L1-A.3', 'Slab L1-A · Pour', '1 d', ck(true), 'Recipe Slab op 3'], ['W-L1', 'Wall L1 · Form + pour', '3 d', ck(false), 'Recipe Wall op 1']])))}
${pt(box('Validation · Solvarium extras', `<span>Continuity fits its calendar: <b>1 FAIL</b> (Slab L2-B · Pour). Click opens the row.</span>`), 'continuityCheck(project) in alice/operations.js, shown in F185', 'the same check in the Validation list and as a mark on the Gantt bar')}`;
const A04fixed = `${rib('Continuity')}<div class="okline"><b>No continuity warnings.</b> Slab L2-B · Pour runs on the Overtime Calendar (10 h); the crew keeps its Default Calendar on other work.</div>${box('Gantt · Slab L2-B', gantt(true))}
${box('Change made', `<div class="diff"><span class="c">Slab · Pour on L2-B: calendar Default → Overtime (10 h); 2 d → 1 d; finish −1 wd</span></div><span class="dim">One commit, one undo step. Premium hours: 2 h at 1.5 (reported, not added to the engine cost).</span>`)}`;
const A04empty = `${rib('Continuity')}<div class="okline">No activity is marked continuous. Mark one in the Activities grid, in Interruptions (F69) or per operation in a recipe.</div>${box('Interruptions (F69)', tbl(['Activity', 'Mode'], [['Excavation', 'Interruptible'], ['Piling', 'Interruptible']]))}`;
board({
  file: 'A04-task-continuity', code: 'A04', name: 'Task Continuity Constraint: continuous work that must fit its day', ext: 'F69 Interruptions (traditional, kept), F185 operation Continuous (G9), engine <code>a.intr.continuous</code>', lives: '<b>Schedule ribbon · Method · Continuity</b> (opens F69); <b>Activities grid · column Continuous</b> (new); mark on the Gantt bar and a row in <b>Validation</b>.',
  views: [
    { id: 'after', label: 'After', html: chrome(A04after, [flow(sn('<b>Tick Continuous</b> in the grid, in F69 or on a recipe operation: all three write the same flag; the engine never splits that bar across non-working time.'), sn('<b>A continuous operation longer than one working day</b> of its calendar raises the warning with three fixes; nothing changes until you pick one.'), sn('<b>Hover CONT on a bar</b>: the tooltip gives hours, calendar and fix, and links F69 like the existing gt-intr note.'))]) },
    { id: 'fixed', label: 'Fixed', html: chrome(A04fixed, [flow(sn('<b>Use Overtime Calendar</b>: only that operation changes calendar (G19); the crew keeps its own on other work.'), sn('Finish, cost and premium hours show at once; Undo restores in one step.'))]) },
    { id: 'empty', label: 'Empty', html: chrome(A04empty, [flow(sn('<b>Nothing continuous</b>: no warning, no CONT marks; F69 lists activities as today.'), sn('Continuity works on any schedule, with or without recipes.'))]) },
    { id: 'locked', label: 'Locked', html: chrome(lockV('Continuity flags and warnings are shown; ticks and fixes are greyed.') + greyed(A04after), [flow(sn('<b>Viewer</b>: sees CONT marks and the warning text; cannot tick or fix.'), sn('<b>Export to P6</b> carries the flag where the target format has one.'))]) },
  ],
  side: {
    must: ['One continuity flag shared by the grid column, F69 and recipe operations', 'Continuous bar never split; CONT mark on the Gantt bar', 'Warning when hours exceed one working day of the operation calendar, with three fixes', 'A fix = one commit, one undo; finish and cost delta shown', 'F69 Interruptions stays as the traditional editor (Interruptible, Restrict pieces)', 'Same check in Validation (Solvarium extras)'],
    motion: [['Warning', 'slides in under the ribbon 160 ms'], ['Fix', 'bar shortens 200 ms ease-out; mark turns navy'], ['Reduce Motion', 'instant swap']],
    stories: [['G9', 'built', 'Operation Continuity + too-long warning (569d5895f)'], ['ENG-016', 'built', 'Un-interruptible activities (F69, engine)'], ['A04-1', 'new', 'Activities grid column Continuous'], ['A04-2', 'partial', 'Warning on the Gantt bar and in Validation', 'continuityCheck in alice/operations.js, shown in F185; Gantt gt-intr note links F69', 'CONT mark and Validation row'], ['A04-3', 'new', 'Three one-click fixes (Overtime, Allow split, Show in Recipes)']],
    where: '<span><b>Traditional:</b> F69 Interruptions (<code>windows/F69Window.jsx</code>), Gantt link <code>gt-intr-f69</code>.</span><span><b>ALICE:</b> F185 op Continuous, <code>alice/operations.js</code> continuityCheck, setContinuity.</span><span><b>Engine:</b> unchanged (<code>a.intr.continuous</code>).</span>',
  },
});

// ================================================================ A05 Calendar override and overtime per operation
const A05after = `${winHead('Recipes')}${wtabs('Recipes')}
${box('Slab · operation calendars', tbl(['#', 'Operation', 'Crew', 'Calendar', 'Hours / day'], [[1, 'Form', 'Carpenters', 'Default Calendar', '8'], [3, 'Pour', 'Concrete Crew', '<b>Overtime Calendar</b>', '10'], [4, 'Cure', '(none)', 'Default Calendar', '24 h lag']]))}
${pt(box('Overtime lever · one crew', `<span>Concrete Crew on Overtime: 6 operations, premium 12 h at 1.5. Finish −2 wd.</span><div class="acts">${b2('Apply overtime')}${b2('Compare in What if')}</div>`), 'overtimeFor(project, resId) in alice/operations.js and the What If RATES lever', 'a date range for the overtime (today: every operation of that crew)')}
${box('Project calendars (traditional, kept)', tbl(['Calendar', 'Workweek', 'Used by'], [['Default Calendar', 'Mon-Fri 8 h', 'all crews'], ['Night Shift Calendar', 'Sun-Thu 8 h', 'none'], ['Overtime Calendar', 'Mon-Fri 10 h', '1 operation']]))}`;
board({
  file: 'A05-calendars-overtime', code: 'A05', name: 'Calendar per operation and overtime as a lever', ext: 'Project calendars (kept), F185 operation Calendar (G19), overtime (G14)', lives: '<b>Recipes · operation · Calendar</b>; overtime in <b>Recipes · What if · RATES</b>; calendars stay in the project calendar editor.',
  views: [
    { id: 'after', label: 'After', html: chrome(A05after, [flow(sn('<b>Pick a calendar on one operation</b>: its hours are re-cut into days with that workweek; the crew keeps its own calendar elsewhere.'), sn('<b>Apply overtime</b> to a crew: every one of its operations moves to Overtime; premium hours are reported, not added to engine cost (stated shortcut).'))]) },
  ],
  side: {
    must: ['Calendar override per operation (Default / Night Shift / Overtime)', 'Hours re-cut to days with that calendar', 'Overtime for one crew as a lever with premium hours', 'Project calendar editor unchanged'],
    motion: [['Change', 'days cell cross-fade 120 ms'], ['Reduce Motion', 'instant']],
    stories: [['G19', 'built', 'Calendar override per operation (569d5895f)'], ['G14', 'partial', 'Overtime for a crew as a lever', 'overtimeFor in alice/operations.js, What If levers', 'a date range for the overtime']],
    where: '<span><b>Window:</b> F185 · Recipes and What if.</span><span><b>Code:</b> <code>alice/operations.js</code> WORKWEEKS (ASSUMED Overtime = 10 h).</span>',
  },
});

// ================================================================ A06 Crews, rates and auto ranges
const A06after = `${winHead('Recipes')}<div class="col2e">
${box('Give every task a crew range', `<span class="dim">Any schedule: half to double the crew, duration scaled. Existing modes are kept.</span>${tbl(['Task', 'Crew', 'Modes'], [['Slab L2-B · Form', 'Carpenters 2', '1:20 h · 2:10 h · 3:7 h · 4:5 h'], ['Wall L1', 'Concrete Crew 1', '1:3 d · 2:2 d']])}<div class="acts">${b2('Give every task a crew range', true)}</div>`)}
${box('Durations from production rates', `${tbl(['Crew', 'Qty per crew-day'], [['Concrete Crew', '<span class="inp">50 m3</span>'], ['Carpenters', '<span class="inp">25 m2</span>']])}<span class="dim">dur = ceil(quantity / (rate x crews)); fixed, done and started tasks keep theirs.</span><div class="acts">${b2('Set durations', true)}</div>`)}</div>
${box('Trickle down · fewest crews that keep the finish', tbl(['Crew type', 'Unlimited (CPM)', 'Fewest', 'Finish'], [['Carpenters', '6', '3', '62 d (same)'], ['Concrete Crew', '4', '2', '62 d (same)'], ['Rebar Crew', '3', '2', '62 d (same)']]))}
${pt(box('Search levers in Optimize', `<span>Crews per operation min..max are search dimensions; the objective <b>minimize number of crews</b> can be ranked (A08).</span>`), 'ext.OPT.cfg.modes and the crew-count objective (objective.js)', 'a column in Optimize that shows each lever range')}`;
const A06needs = `${winHead('Recipes')}${box('Durations from production rates', `<div class="warnline">Enter a rate for at least one crew. Tasks need a quantity (volume, or the cost entries) to change.</div>${tbl(['Crew', 'Qty per crew-day'], [['Concrete Crew', '<span class="inp"> </span>'], ['Carpenters', '<span class="inp"> </span>']])}<div class="acts">${b2('Set durations', false, true)}</div>`)}`;
board({
  file: 'A06-crews-rates', code: 'A06', name: 'Crew ranges, production rates, trickle down', ext: 'Optimize modes (<code>ext.OPT.cfg.modes</code>), F185 empty-state actions, F90 row alice-crews; F140 / F141 rate reports kept', lives: '<b>Recipes</b> (empty state and levers); <b>Assist · PlanLab parity · alice-crews</b>; rate reports stay in F140 / F141.',
  views: [
    { id: 'after', label: 'After', html: chrome(A06after, [flow(sn('<b>Give every task a crew range</b>: every crew-like task gets modes; Optimize then has levers without manual setup.'), sn('<b>Set durations</b> from rates: changed tasks are listed with old and new duration before commit.'))]) },
    { id: 'needs', label: 'Needs input', html: chrome(A06needs, [flow(sn('<b>No rate typed</b>: Set durations is greyed with the reason.'), sn('A rate of 0 or below changes nothing.'))]) },
  ],
  side: {
    must: ['Auto crew ranges on any schedule, existing modes kept', 'Durations from rates: ceil(qty / (rate x crews))', 'Trickle down: unlimited, fewest, same finish', 'Crew range as an Optimize dimension'],
    motion: [['Apply', 'changed rows tint 300 ms'], ['Reduce Motion', 'no tint animation']],
    stories: [['G11', 'built', 'Automatic crew ranges (d8a3d5ddf)'], ['G5', 'built', 'Durations from production rates (7b3e3851f)'], ['G4', 'built', 'Min / max crews as a search variable'], ['G24', 'built', 'Trickle down'], ['A06-1', 'partial', 'Lever ranges visible in Optimize', 'modes stored in ext.OPT', 'a column in the Optimize window']],
    where: '<span><b>Code:</b> <code>alice/autoParam.js</code>, <code>rateDur.js</code>, <code>crews.js</code>.</span>',
  },
});

// ================================================================ A07 Adjacency and kept sequences
const A07after = `${winHead('Recipes')}${wtabs('Adjacency')}<div class="col2e">
${box('Adjacency group · Level 1 slabs', `${tbl(['Element', 'Links', 'Start'], [['Slab L1-A', 'L1-B', '<input type="checkbox" checked aria-label="start">'], ['Slab L1-B', 'L1-A, L1-C', '<input type="checkbox" aria-label="start">'], ['Slab L1-C', 'L1-B', '<input type="checkbox" aria-label="start">']])}<div class="okline">Work fronts: L1-A → L1-B → L1-C</div>`)}
${box('Kept sequences', `<span class="inp" style="display:block;height:auto;padding:6px">Column_L1 &gt; Slab_L1-A<br>Slab_L1-A &gt; Slab_L2-A</span><div class="acts">${b2('Save sequences', true)}</div><span class="dim">Every search keeps them; the best order replays through <code>airl</code>.</span>`)}</div>
${box('Exclusion groups (traditional, kept)', tbl(['Group', 'Members', 'Rule'], [['Crane zone 1', 'Lifts L1-L3', 'one at a time']]))}`;
const A07err = `${winHead('Recipes')}${wtabs('Adjacency')}<div class="errline"><b>Not saved.</b> <code>Slab_L2-A &gt; Slab_L1-A</code> makes a loop with the recipe links (L1-A supports L2-A).</div><div class="errline"><b>Infeasible group.</b> Level 2 slabs have 0 starting points.</div>`;
board({
  file: 'A07-adjacency-sequences', code: 'A07', name: 'Adjacency groups and kept sequences', ext: 'F185 Adjacency tab; exclusion groups (<code>ext.OPT.exclusion</code>) kept', lives: '<b>Recipes · Adjacency</b>; exclusion groups stay in Optimize.',
  views: [
    { id: 'after', label: 'After', html: chrome(A07after, [flow(sn('<b>Tick a starting point</b>: fronts open from it; a slab starts only when a linked neighbour is done (OR precedence).'), sn('<b>Type a sequence</b> <code>A &gt; B</code>: saved as extra supports; removable.'))]) },
    { id: 'error', label: 'Error', html: chrome(A07err, [flow(sn('<b>A loop or an unknown name</b> is refused with the reason; nothing is saved.'), sn('<b>0 starting points</b> marks the group infeasible.'))]) },
  ],
  side: {
    must: ['Groups with undirected links and starting points', 'Fronts listed after solve', 'Kept sequences kept by every search', 'Loop / unknown / repeat refused', 'Exclusion groups unchanged'],
    motion: [['Solve', 'fronts draw in order 200 ms each'], ['Reduce Motion', 'list appears at once']],
    stories: [['G8', 'built', 'Adjacency constraint (569d5895f)'], ['G16', 'built', 'Kept sequences (8b3fa0332)']],
    where: '<span><b>Code:</b> <code>alice/adjacency.js</code>, <code>recipeEdit.setSequences</code>.</span>',
  },
});

// ================================================================ A08 Ranked objectives and cost report
const A08after = `${rib('Optimize')}<div class="col2e">
${box('Optimize · objectives in rank order', `${tbl(['Rank', 'Objective', 'Plain rule', 'Ranked search'], [['1', 'Finish', '64 d', '<b>61 d</b>'], ['2', 'Number of crews', '11', '9'], ['3', 'Idle cost', '$18.2k', '$9.4k']])}${fld('Preset', 'ALICE Default')}${fld('Max run time', '30 s')}`)}
${box('Cost report · direct vs idle', tbl(['Kind', 'Direct', 'Idle', 'Utilization'], [['Crews', '$412k', '$21k', '95 %'], ['Cranes', '$68k', '$12k', '85 %'], ['Materials', '$122k', '-', '-']]))}</div>
${pt(box('Weighted objectives (traditional, kept)', `<span>Weights stay for a blend; ranked order is a mode beside them.</span>`), 'weighted objective.js and F90 rows alice-ranked, alice-cost', 'a Ranked / Weighted switch in the Optimize window itself')}`;
board({
  file: 'A08-objectives-cost', code: 'A08', name: 'Ranked objectives and the cost report', ext: 'Optimize (<code>analysis/optimize/objective.js</code>), F90 rows alice-ranked, alice-cost', lives: '<b>Schedule ribbon · Calculate · Optimize</b>; <b>Assist · PlanLab parity</b> rows.',
  views: [
    { id: 'after', label: 'After', html: chrome(A08after, [flow(sn('<b>Drag an objective</b> to rank it: the first decides, the next only breaks ties.'), sn('<b>Max run time</b> stops the search; the best so far is kept and replays through <code>airl</code>.'))]) },
  ],
  side: {
    must: ['Ranked objectives with presets and run time', 'Cost report direct vs idle with utilization', 'Weighted mode kept'],
    motion: [['Drag rank', 'row follows the pointer, settles 160 ms'], ['Reduce Motion', 'keyboard move only, no slide']],
    stories: [['G10', 'built', 'Ranked objectives (a2cb1c7e2)'], ['G13', 'built', 'Cost report'], ['A08-1', 'partial', 'Ranked mode inside Optimize', 'F90 row alice-ranked', 'a switch in the Optimize window']],
    where: '<span><b>Code:</b> <code>objective.js</code>, <code>alice/costReport.js</code>, <code>planlabFeatures.js</code>.</span>',
  },
});

// ================================================================ A09 What If and the solutions scatter
const sc = `<svg width="440" height="160" viewBox="0 0 440 160" role="img" aria-label="Solutions: working days against cost"><line x1="40" y1="140" x2="430" y2="140" stroke="#D4D4D4"/><line x1="40" y1="10" x2="40" y2="140" stroke="#D4D4D4"/>${[[80, 40], [120, 60], [150, 90], [200, 70], [240, 110], [300, 100], [350, 125], [400, 115]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 2 ? 7 : 4}" fill="${i === 2 ? '#0A7473' : '#7FB9B7'}"/>`).join('')}<text x="44" y="20" font-size="10" fill="#737373">cost</text><text x="360" y="155" font-size="10" fill="#737373">working days</text></svg>`;
const A09after = `${winHead('Recipes')}${wtabs('What if')}<div class="col2e">
${box('Levers', `${fld('LABOR', 'Carpenters 3 → 4')}${fld('EQUIPMENT', '+1 tower crane')}${fld('MATERIALS', 'shutters 4 → 6 sets')}${fld('RATES', 'Concrete 50 → 60 m3')}<label style="font-size:12.5px"><input type="checkbox"> Saturate all resources</label><div class="acts">${b2('Generate solutions', true)}</div>`)}
${box('Solutions', sc + `<div class="okline"><b>What if I add an extra crane?</b> 58 wd (−4), $1.21m (+$46k). ${b2('Apply')}</div>`)}</div>
${box('Scenarios (copies, kept as generated)', tbl(['Scenario', 'Days', 'Cost'], [['Current', '62', '$1.16m'], ['+ crane', '58', '$1.21m'], ['Overtime, Concrete Crew', '60', '$1.18m']]))}`;
board({
  file: 'A09-what-if', code: 'A09', name: 'What If card and the solutions scatter', ext: 'Scenarios window (kept), <code>agent/generative.js</code>, F185 What if tab', lives: '<b>Schedule ribbon · Method · What if</b> (opens the F185 tab); scenarios stay in the Scenarios window.',
  views: [
    { id: 'after', label: 'After', html: chrome(A09after, [flow(sn('<b>Click a point</b>: the card shows days, cost and deltas; Apply commits that scenario as one step.'), sn('<b>Generated scenarios</b> keep their own resource snapshot; later pool changes do not touch them (G29).'))]) },
  ],
  side: {
    must: ['Levers LABOR / EQUIPMENT / MATERIALS / RATES / saturate', 'Scatter days vs cost, one cost basis', 'Card with deltas and Apply', 'Scenario list of copies'],
    motion: [['Point', 'grows 120 ms on hover'], ['Reduce Motion', 'outline only']],
    stories: [['G12', 'built', 'Solutions scatter (06bcba547)'], ['G25', 'built', 'What If card'], ['G29', 'built', 'Generated schedules keep their snapshot']],
    where: '<span><b>Code:</b> <code>alice/whatIf.js</code>, <code>windows/F185WhatIf.jsx</code>.</span>',
  },
});

// ================================================================ A10 Zones, placeholder model, IFC
const A10after = `${winHead('Recipes')}${wtabs('Zones')}<div class="col2e">
${box('Placeholder model (no BIM yet)', `${fld('Levels', '3')}${fld('Sections per level', '3')}${fld('Recipes', 'Column, Slab, Wall')}${fld('Quantities', 'Area = 1200')}<div class="acts">${b2('Build model', true)}</div>`)}
${box('Re-zoning sweep', tbl(['Sections', 'Days', 'Cost'], [['1', '78', '$1.09m'], ['2', '66', '$1.13m'], ['<b>3</b>', '<b>62</b>', '<b>$1.16m</b>'], ['4', '61', '$1.19m']]))}</div>
${box('From a BIM model (IFC)', tbl(['IFC class', 'Elements', 'Recipe'], [['IfcColumn', '27', '<span class="inp">Column</span>'], ['IfcSlab', '9', '<span class="inp">Slab</span>'], ['IfcWall', '18', '<span class="inp">Wall</span>']]) + `<span class="dim">Size and level from each element box; supports from what each element stands on. 4D playback stays in the IFC window.</span>`)}`;
board({
  file: 'A10-zones-ifc', code: 'A10', name: 'Zones, placeholder model and baseline from IFC', ext: 'IFC reader and 4D playback (<code>workspace/logic/ifcBind.js</code>), F72 time-location kept, F185 Zones tab', lives: '<b>Recipes · Zones</b>; 4D stays in its IFC window; time-location in F72.',
  views: [
    { id: 'after', label: 'After', html: chrome(A10after, [flow(sn('<b>Build model</b>: levels x sections x recipes with quantities split; each level stands on the one below.'), sn('<b>Drop an .ifc</b>: classes map to recipes by name; Build makes the baseline from the model.'))]) },
  ],
  side: {
    must: ['Placeholder model when there is no BIM', 'Re-zoning sweep 1..6 sections with Apply', 'IFC class to recipe mapping', '4D playback unchanged'],
    motion: [['Sweep', 'rows fill as each run ends'], ['Reduce Motion', 'table appears at once']],
    stories: [['G26', 'built', 'Placeholder model and re-zoning (9dc193e91)'], ['G15', 'built', 'Baseline from IFC (b3d317f72)']],
    where: '<span><b>Code:</b> <code>alice/zones.js</code>, <code>alice/ifcModel.js</code>.</span>',
  },
});

// ================================================================ A11 Materials, progress, owner decisions
const A11after = `${winHead('Recipes')}<div class="col2e">
${box('Materials', tbl(['Material', 'Kind', 'Stock', 'Use'], [['Formwork shutters', 'reusable', '4 sets', 'Form takes, Cure returns'], ['Concrete C32', 'consumable', '900 m3', 'Pour requires el.$.Area*0.25']]))}
${box('Manage update', `<span>Data date day 18: 14 done, 3 started. Apply and What If re-plan only the work left; actual dates stay.</span>`)}</div>
${nw(box('Waiting for the owner', tbl(['Row', 'What', 'Why it waits'], [['G17', 'Binary .mpp import', 'dependency or server converter (MPXJ); MS Project XML is read'], ['G20', 'Subcontractor pooled capacity', 'engine change in levelling'], ['G28', 'Exact ties FaS / SaS / FaF / SaF', 'engine change to force a zero gap'], ['G21', 'Crane rules (radius, move time)', 'no source shows the behaviour'], ['G30', 'Elastic Min / Max', 'no source explains it']])))}
${pt(box('Exact ties today', `<span><code>3FaS</code> reads as <code>3SS</code> flagged <code>exact</code>.</span>`), 'recipeMatrix parsePrecedence keeps the exact flag', 'a zero gap forced by the engine (owner decision)')}`;
board({
  file: 'A11-materials-owner', code: 'A11', tier: 'LATER', name: 'Materials, manage update and the owner decisions', ext: 'Materials (<code>alice/materials.js</code>), data date in the engine, upload guard IMP-004', lives: '<b>Recipes</b> (materials per operation); <b>Assist · PlanLab parity · alice-materials</b>.',
  views: [
    { id: 'after', label: 'After', html: chrome(A11after, [flow(sn('<b>A reusable material</b>: one operation takes it, another returns it; stock repairs the order.'), sn('<b>Waiting rows</b> are drawn, not hidden: each says which decision unblocks it.'))]) },
  ],
  side: {
    must: ['Reusable and consumable materials with stock', 'Manage update keeps actuals', 'Owner rows listed with the reason'],
    motion: [['None', 'static board'], ['Reduce Motion', 'static']],
    stories: [['G7', 'built', 'Materials (569d5895f)'], ['G27', 'built', 'Manage update'], ['G28', 'partial', 'Exact ties', 'read as SS / FF flagged exact (recipeMatrix.js)', 'zero gap in the engine'], ['G21', 'partial', 'Crane rules', 'fields kept on the resource', 'behaviour (no source)'], ['G17', 'new', 'Binary .mpp import (owner)'], ['G20', 'new', 'Subcontractor pooled capacity (owner)'], ['G30', 'new', 'Elastic Min / Max (no source)']],
    where: '<span><b>Decisions:</b> docs/handoff/alice-parity.md, Open questions (GEN-001).</span>',
  },
});

// ================================================================ A00 placement map (workflow page; lint skips *-workflow)
const MAP = [
  ['G1 G6 G22 G23', 'Recipe Matrix import / export, pool, selective import, status', 'File · Open (other books as today); P6 / XLSX export', 'F185 Recipes; Edit in GridCraft (F182) and back', 'A01 A03'],
  ['G2 G3 G18', 'Recipe library, graph, formulas', 'Activity grid and Gantt editing', 'F185 Recipes tab', 'A02'],
  ['G9', 'Task Continuity Constraint', 'F69 Interruptions per activity', 'Grid column Continuous, F185 op flag, warning + fixes', 'A04'],
  ['G19 G14', 'Calendar per operation, overtime', 'Project calendars', 'F185 op Calendar, What If RATES', 'A05'],
  ['G4 G5 G11 G24', 'Crew ranges, rates, trickle down', 'F140 / F141 rate reports; resource cap', 'F185 actions, Optimize levers, F90 alice-crews', 'A06'],
  ['G8 G16', 'Adjacency, kept sequences', 'Exclusion groups, links', 'F185 Adjacency tab', 'A07'],
  ['G10 G13', 'Ranked objectives, cost report', 'Weighted objectives', 'Optimize ranked mode, F90 rows', 'A08'],
  ['G12 G25 G29', 'What If, scatter, snapshots', 'Scenarios window, generative chat', 'F185 What if tab', 'A09'],
  ['G15 G26', 'IFC baseline, placeholder, re-zoning', 'IFC 4D window, F72 time-location', 'F185 Zones tab', 'A10'],
  ['G7 G27', 'Materials, manage update', 'Data date, progress', 'F185 operations; Apply keeps progress', 'A11'],
  ['G17 G20 G21 G28 G30', 'Owner or no-source rows', 'MS Project XML, resources', 'drawn as waiting', 'A11'],
];
const lane = (tag, t, steps) => `<section class="lane"><h2><span>${tag}</span>${t}</h2><div class="steps">${steps.map(([a, b], i) => (i ? '<span class="arr" aria-hidden="true">→</span>' : '') + `<div class="stp"><div class="n"><i>${i + 1}</i>${a}</div><span>${b}</span></div>`).join('')}</div></section>`;
writeFileSync(R + '/A00-workflow.dc.html', K.page('A00 Placement map', `<div class="wf"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">WORKFLOW</span>A00 · START HERE</span><h1>Where every ALICE feature lives</h1><p class="ext">Rule: add, never replace. Each ALICE capability sits beside the traditional screen that already does the job; that screen stays as it is. Two features lead: <b>Recipe Matrix</b> (A01-A03, with GridCraft) and <b>Task Continuity</b> (A04).</p></div>
<div class="card"><span class="lbl">Ribbon placement (one new cluster)</span>${rib('Recipes')}<span class="dim" style="font-size:12.5px">The Schedule ribbon gets <b>Method</b>: Recipes (F185), Continuity (F69), What if (F185 tab). The Plan ribbon keeps GridCraft (F182) in Project. Every feature stays in the palette and the Features submenu.</span></div>
<div class="card"><span class="lbl">Map: ALICE rows, traditional version kept, ALICE version, board</span><table class="tbl mapt"><thead><tr><th style="width:150px">Rows</th><th>Capability</th><th>Traditional (kept)</th><th>ALICE version</th><th style="width:70px">Board</th></tr></thead><tbody>${MAP.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
${lane('PLANNER', 'The planner', [['Open book', 'File · Open, recipes detected'], ['Check recipes', 'status, formulas'], ['Mark continuity', 'grid, F69 or recipe'], ['Fix warnings', 'Overtime or split'], ['Optimize, What if', 'ranked, scatter']])}
${lane('EXCEL', 'Recipe Matrix with GridCraft', [['Export', 'F185 Export or Edit in GridCraft'], ['Edit', 'F182 grid; save = pending diff'], ['Accept', 'reviewed, undo kept'], ['Use as Recipe Matrix', 'F185 selective import'], ['Apply', 'one commit']])}
</div>`, 'renderVals() { return {}; }', 1640, 1600));

// ---------------------------------------------------------------- cover, index, canvas.json
const nS = STORIES.length, cnt = (s) => STORIES.filter(x => x.st === s).length;
const tiers = [['Recipe Matrix and Task Continuity (best features, 4 boards)', ['A01', 'A02', 'A03', 'A04']], ['Method levers: calendars, crews, adjacency, objectives (4 boards)', ['A05', 'A06', 'A07', 'A08']], ['Scenarios, model, materials and owner rows (3 boards)', ['A09', 'A10', 'A11']]];
writeFileSync(R + '/Main.dc.html', K.page('ALICE canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">ALICE PARITY</span>canvas version 1 · 4 Nov 2026 · After only</span><h1>ALICE in Solvarium: where every feature lives</h1></div><p class="lead">Gap list docs/roadmap/alice-parity.md (G1-G30), live state docs/handoff/alice-parity.md, GridCraft link docs/roadmap/gridcraft-link.md. Every ALICE feature sits beside the traditional screen that does the job today; nothing is replaced. Sample project: ${PROJ}, synthetic.</p>
<div class="stl"><div><b>${BOARDS.length + 1}</b><span>boards (incl. map)</span></div><div><b>${nS}</b><span>stories</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new ${cnt('new')} + partial ${cnt('partial')}</span></div></div>
<div class="two">${tiers.map(([tt, codes]) => `<div class="blk"><h2>${tt}</h2><ul>${codes.map(c => `<li><b>${c}</b> ${BOARDS.find(x => x.code === c).name}</li>`).join('')}</ul></div>`).join('')}<div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: the app has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says where it exists and what is missing</li><li>Navy note = behaviour a picture cannot show</li><li>Built / Partial / New pills in Stories come from the gap list</li><li>Chrome: real :33033 slices (2026-11-04)</li></ul></div>
<div class="blk"><h2>Sources</h2><ul><li>ALICE Core / Pro / One Pager, Optimization and Intelligent Sequencing brochures</li><li>Recipe Matrix sample books (read, never copied)</li><li>ALICE training videos: recipes, constraints, task continuity, import / export</li><li>TCM paper: duration = work / (rate x crews)</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 1180));
const IH = 220 + nS * 40 + cnt('partial') * 30;
writeFileSync(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<br><span class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</span>` : ''}</td><td><span class="wst ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${BOARDS.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const Wb = 1640, BH = 1600, gx = 80, gy = 120;
const b = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1180, title: 'Cover: ALICE in Solvarium' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' }, 'A00-workflow.dc.html': { x: 2 * (Wb + gx), y: 300, w: Wb, h: BH, title: 'A00 · Placement map: where every ALICE feature lives' } };
const notes = { 'n-start': { x: 0, y: 0, text: 'ALICE canvas: start here', kind: 'title1', maxW: 3 * Wb + 2 * gx } };
let y = 300 + Math.max(BH, IH) + 420;
tiers.forEach(([tt, codes], k) => {
  notes['n-t' + k] = { x: 0, y: y - 300, text: tt, kind: 'title1', maxW: 4 * Wb + 3 * gx };
  codes.forEach((c, i) => { const x = BOARDS.find(q => q.code === c); b[x.file] = { x: i * (Wb + gx), y, w: Wb, h: BH, title: x.title, is_interactive: true }; });
  y += BH + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'ALICE in Solvarium: Recipe Matrix, Task Continuity and every feature placed', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards, ' + nS + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
