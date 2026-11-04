// Writes the Intelligent Scheduling (SOLIS) canvas, stage S2 board, into project/: roadmap docs/roadmap/intelligent-scheduling.md, handoff
// docs/handoff/intelligent-scheduling.md. Design source, not part of the app. Board format and helpers: the Milestone feature-windows format via
// ../dash-canvas/kit.mjs (page shell, real chrome, markers, aside). Before = real screenshots of :33033 taken by capture.mjs (Recipes window F185,
// Zones tab; 1km road demo chrome). The BoQ on the After views is one synthetic road BoQ (5 sections x 5 items), never client data.
// Run: node capture.mjs && node slice.mjs && node build.mjs && node ../dash-canvas/render.mjs <this>/project <this>/renders
import { writeFileSync, readFileSync, copyFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import * as K from '../dash-canvas/kit.mjs';
import { CSS as BCSS, drawAll } from './boards.mjs';
import { GCSS, drawGen } from './gtab.mjs';
const { nw, pt, sn, flow, chrome, shot, b2, pill, tbl } = K;
const HERE = (f) => fileURLToPath(new URL(f, import.meta.url));
const R = process.argv[2] || HERE('project');
// the kit labels its header and stories for the Dashboard; this canvas is SOLIS
// REFS=1 (publish build, output in the scratchpad only): under every board, stacked, the webinar frame (ref/<code>.jpg, never in git)
// and today's build (the board's own Before screenshot of the running app). Owner, 4 Nov: "Both, stacked".
const REF_AT = { IS01: '0:24:55', IS02: '0:09:30', IS03: '0:11:14', IS04: '0:11:52', IS05: '0:13:02', IS06: '0:15:14', IS07: '0:15:50', IS08: '0:16:15', IS09: '1:03:50', IS10: '0:46:50', IS11: '0:27:49', IS12: '0:56:15', IS13: '0:45:35', IS14: '0:54:50', IS15: '0:29:00', IS16: '1:02:20', IS17: '1:05:20', IS18: '0:16:40', IS19: '0:57:00', IS21: '0:10:10', IS22: '0:14:41', IS23: '0:11:52', IS24: '0:17:30', IS25: '0:23:35', IS26: '0:45:35', IS27: '1:03:50', IS28: '0:35:36' }; // the times of the frames actually used (checked on screen)
const REFS = !!process.env.REFS, RH = 1420, SHA = REFS ? execSync('git rev-parse --short HEAD').toString().trim() : '';
const refStrip = (code, s) => {
  const today = (s.match(/img\/(b-[a-z0-9-]+)\.png/) || [])[1], at = REF_AT[code], have = at && existsSync(R + '/ref/' + code + '.jpg');
  const fig = (img, cap) => `<figure style="margin:0;display:flex;flex-direction:column;gap:6px">${img ? `<img src="${img}" alt="${cap}" style="width:1100px;height:619px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px">` : `<div style="width:1100px;height:619px;display:flex;align-items:center;justify-content:center;background:#F5F5F5;border:1px dashed #D4D4D4;border-radius:6px;color:#737373">${cap}</div>`}<figcaption style="font-size:12.5px;color:#525252">${cap}</figcaption></figure>`;
  return `<section style="flex:none;height:${RH - 40}px;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box"><h3 style="margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252">Snapshots <span style="text-transform:none;font-weight:400;color:#737373;letter-spacing:0">reference above, today's build below; private canvas only</span></h3>`
    + fig(have ? `ref/${code}.jpg` : '', at ? `Reference: BEXEL Learn Live Day 04 webinar (youtube ZVbCkgO2hOE) at ${at}${have ? '' : ' (frame pending)'}` : 'Reference: none (Solvarium-only feature)')
    + fig(today ? `img/${today}.png` : '', today ? `Today's build: Solvarium at commit ${SHA}, localhost:33033, light theme (the screen this board changes; the board's own feature is not built yet unless its stories say built)` : 'Today\'s build: not built yet') + '</section>';
};
const withRefs = (f, s) => { const code = (f.match(/\/(IS\d\d)-[^/]*\.dc\.html$/) || [])[1]; if (!REFS || !code) return s;
  return s.replace('<div class="board">', `<div class="board" style="height:${1600 + RH}px">`).replace('"height":1600}', `"height":${1600 + RH}}`).replace(/<\/div>\n<\/x-dc>/, refStrip(code, s) + '</div>\n</x-dc>'); };
const write = (f, s) => writeFileSync(f, withRefs(f, s.replace(/· (MVP|MILESTONES 5-7) · DASHBOARD/g, '· INTELLIGENT SCHEDULING').replace(/class="src">DSH</g, 'class="src">SOLIS<').replace(/dash\.css/g, 'is.css')));
const board = (o) => K.board(R, write, o);
for (const f of ['support.js', 'a2.css']) copyFileSync(HERE('../dash-canvas/project/' + f), R + '/' + f);
writeFileSync(R + '/is.css', readFileSync(HERE('../dash-canvas/base.css'), 'utf8') + String.raw`
.cap{padding:12px 16px;font-size:13px;line-height:19px;color:#404040;border-top:1px solid #E5E5E5;background:#FAFAFA}
.fw{background:#fff;border:1px solid var(--line-strong);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);display:flex;flex-direction:column;min-width:0}
.fw>.wt{height:34px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-size:13px}.fw>.wt b{font-weight:600}.fw>.wt .sp{flex:1}.fw>.wt i{font-style:normal;color:var(--ink-faint)}
.fw>.wb{padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.sec{display:flex;flex-direction:column;gap:6px}.sec>h4{margin:0;font-size:13px;font-weight:600}.sec>p{margin:0;font-size:12px;color:var(--ink-dim)}
.zrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px}.zrow .z{height:22px;padding:0 8px;border:1px solid var(--line-strong);border-radius:4px;display:inline-flex;align-items:center;background:#fff}.zrow .ar{color:var(--ink-faint)}
.sel{height:24px;border:1px solid var(--line-strong);border-radius:4px;padding:0 6px;display:inline-flex;align-items:center;gap:6px;background:#fff;font-size:12px;min-width:150px;justify-content:space-between}
.alert{border:1px solid #F5C2C2;background:#FDECEC;border-radius:6px;padding:8px 10px;font-size:12px;display:flex;flex-direction:column;gap:2px}.alert b{color:#B91C1C}
.kvs{display:flex;gap:18px;font-size:12px}.kvs b{font-size:15px;font-weight:600;display:block}
.acts{display:flex;gap:8px;flex-wrap:wrap}
${BCSS}
${GCSS}
.empty{border:1px dashed var(--line-strong);border-radius:6px;padding:22px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--ink-dim)}
`);

// ---------------------------------------------------------------- the one sample: a synthetic road BoQ, 5 sections x 5 items
const SECS = ['Km 0+000', 'Km 0+200', 'Km 0+400', 'Km 0+600', 'Km 0+800'];
const ITEMS = [['CLR', 'Clearing and grubbing', 4000, 'm2', 1.2], ['EXC', 'Excavation to formation', 1600, 'm3', 6.5], ['SUB', 'Granular subbase 200 mm', 800, 'm3', 28], ['BAS', 'Crushed stone base 150 mm', 600, 'm3', 41], ['ASP', 'Asphalt wearing course 50 mm', 3600, 'm2', 9.8]];
const COST = ITEMS.reduce((t, i) => t + i[2] * i[4], 0) * SECS.length; // every section has every item
const gbp = (v) => '£ ' + Math.round(v).toLocaleString('en-GB');
const sel = (v) => `<span class="sel">${v}<i style="font-style:normal">▾</i></span>`;
const mapTbl = tbl(['Field', 'Column in the BoQ', 'First value'], [['Code', sel('Item Code'), 'CLR'], ['Description', sel('Description'), 'Clearing and grubbing'], ['Quantity', sel('Qty'), '4000'], ['Unit', sel('Unit'), 'm2'], ['Unit rate', sel('Unit Rate'), '1.20'], ['Zone columns', '<label><input type="checkbox" checked> Section</label>', 'Km 0+000']], [130, 220, 220]);
const scopeTbl = (bad) => tbl(['Row', 'Code', 'Description', 'Qty', 'Unit', 'Section'], [...ITEMS.slice(0, 4).map((it, i) => ['R' + (i + 2), it[0], it[1], it[2].toLocaleString('en-GB'), it[3], SECS[0]]), ...(bad ? [['R14', 'BAS', 'Crushed stone base 150 mm', '<b style="color:#B91C1C">tbc</b>', 'm3', SECS[2]]] : [])], [50, 60, 230, 70, 50, 90]);
const zones = (rel) => `<div class="zrow"><b style="min-width:70px">Section</b>${SECS.map((s, i) => `${i && rel ? '<span class="ar">→ FS</span>' : ''}<span class="z">${s}</span>`).join('')}</div>`;
const head = (file, extra = '') => `<div class="kvs"><div><span>File</span><b>${file}</b></div><div><span>Sheet</span><b>BoQ</b></div><div><span>Rows</span><b>27</b></div>${extra}</div>`;
const win = (v) => `<div class="fw" style="width:760px;margin:14px auto"><div class="wt"><b>BoQ to zones</b><span class="dim">· Intelligent Scheduling</span><span class="sp"></span><i>☆</i><i>⤢</i><i>✕</i></div><div class="wb">
${v === 'empty' ? `<div class="empty"><b style="color:var(--ink);font-size:13px">No bill of quantities yet</b>Open a .csv or .xlsx bill of quantities. The columns are found by their header names; building, level, zone or section columns become zone sets.${b2('Open a BoQ', true)}</div>`
  : `${head('Road works BoQ.xlsx', v === 'rel' ? '<div><span>Saved mapping</span><b>found</b></div>' : '')}
<div class="sec"><h4>Columns</h4>${v === 'rel' ? '<p>Mapping saved for this BoQ layout; it is used again when a BoQ with the same headers is opened.</p>' : ''}${mapTbl}</div>
<div class="sec"><h4>Scope</h4><div class="kvs"><div><span>Scope items</span><b>${v === 'bad' ? 24 : 25}</b></div><div><span>Skipped (no code)</span><b>1</b></div><div><span>Errors</span><b${v === 'bad' ? ' style="color:#B91C1C"' : ''}>${v === 'bad' ? 1 : 0}</b></div><div><span>Cost</span><b>${gbp(v === 'bad' ? COST - 600 * 41 : COST)}</b></div></div>
${v === 'bad' ? '<div class="alert" role="alert"><b>1 row left out</b><span>row 14: quantity "tbc" is not a number</span></div>' : ''}${scopeTbl(v === 'bad')}</div>
${pt(`<div class="sec"><h4>Zone sets</h4><p>In the order the BoQ lists them. Create relations chains them finish-to-start, copied to every activity in the zone.</p>${zones(v === 'rel')}
<div class="acts">${v === 'rel' ? `${pill('ok', '4 relations')}${b2('Remove relations')}` : b2('Create relations')}</div></div>`, 'placeholder levels x sections typed by hand (F185 Zones, analysis/alice/zones.js)', 'zone sets from BoQ columns, their order, relations between zones')}
<div class="acts" style="border-top:1px solid var(--line);padding-top:10px">${b2('Save as generator input', true)}<span class="dim" style="font-size:12px;align-self:center">${v === 'rel' ? 'Saved: 25 scope items, 1 zone set, 4 relations (one undo step).' : 'One undo step; the generator window (S3) reads it.'}</span></div>`}
</div></div>`;

board({
  file: 'IS02-boq-zones', code: 'IS02', tier: 'S2', name: 'BoQ to zones: scope items, zone sets and relations from a bill of quantities',
  ext: 'Recipes window (F185) Zones tab: levels x sections typed by hand (analysis/alice/zones.js); xlsx / csv readers (io/xlsxGantt.js, alice csvRows)',
  lives: '<b>Plan</b> feature list and command search: <b>BoQ to zones</b> (new window, category Plan); later the generator wizard (S3) opens from it.',
  views: [
    { id: 'before', label: 'Before', html: shot('b-f185-zones-light', 'Recipes window, Zones tab today', 'Today: zones exist only as a placeholder model typed by hand in Recipes (F185) Zones tab: a number of levels and section names. No bill of quantities is read, no zone set comes from a column, and zones have no relations of their own.') },
    { id: 'empty', label: 'Empty', html: chrome(nw(win('empty')), [flow(sn('<b>Open a BoQ</b>: the browser file chooser takes .csv, .xlsx or .xlsm; a file over the upload limit or a broken workbook gives a message, nothing is changed.'), sn('<b>No project open</b>: the window says to open one first; the button stays off.'))]) },
    { id: 'mapped', label: 'Mapped', html: chrome(nw(win('mapped')), [flow(sn('<b>Open "Road works BoQ.xlsx"</b>: Code, Description, Qty, Unit and Unit Rate are found by header name; Section is ticked as a zone column.'), sn('<b>Change a column</b>: scope, cost and zone sets recount at once.'))]) },
    { id: 'bad', label: 'Errors', html: chrome(nw(win('bad')), [flow(sn('<b>A row with a quantity that is not a number</b>: it is listed by row number and left out; the rest is kept.'), sn('Rows without a code (subtotals, notes) are skipped and counted, not reported as errors.'))]) },
    { id: 'rel', label: 'Relations', html: chrome(nw(win('rel')), [flow(sn('<b>Create relations</b>: Km 0+000 → Km 0+200 → … finish-to-start; an unknown, repeated or looping zone is refused with a message.'), sn('<b>Save as generator input</b>: scope, unit costs, zone sets and the mapping are stored on the project in one undo step; reopening the window shows them.'))]) },
  ],
  side: {
    must: ['Open .csv / .xlsx BoQ; size limit and broken file give a message', 'Columns found by header name, each one changeable', 'Saved mapping found again for the same headers', 'Scope count, skipped rows, errors by row number, total cost', 'One zone set per location column, in BoQ order', 'Create relations: FS chain copied to children; unknown, repeated, looping refused', 'Save as generator input: one undo step; read back on reopen', 'Light and dark, keyboard, 1024 px, no project open'],
    motion: [['Open', 'counts appear when the file is read; no animation'], ['Reduce Motion', 'same, nothing moves']],
    stories: [['SOLIS-002', 'new', 'Scope items from a BoQ with a saved column mapping'], ['SOLIS-030', 'partial', 'Zone sets from location columns', 'placeholder levels x sections typed by hand (F185 Zones)', 'zone sets from BoQ columns, order, stored as generator input'], ['SOLIS-031', 'new', '"Create relations": FS chain between the zones of a set']],
    where: '<span><b>Screen:</b> new window BoQ to zones (Plan).</span><span><b>Code:</b> analysis/gen/boq.js (logic, test:gen), windows/F186Window.jsx.</span><span><b>Open:</b> the methodology and template editors are S3; the generator is not run from this window yet.</span>',
  },
});

drawAll({ board, K });
drawGen({ board, K });
K.BOARDS.sort((a, b) => a.code.localeCompare(b.code));

// ---------------------------------------------------------------- cover, index, canvas.json
const S = K.STORIES, B = K.BOARDS, cnt = (s) => S.filter(x => x.st === s).length;
const STG = { S2: 'S2 BoQ to zones (built)', S3: 'S3 wizard and editors', S4: 'S4 regeneration', S5: 'S5 views and export', S6: 'S6 4D stand-in', S7: 'S7 proposed: cost, activities, levelling, library, update' };
write(R + '/Main.dc.html', K.page('Intelligent Scheduling canvas', `<div class="cvr" style="height:1100px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">FULL SCOPE</span>canvas version 2 · 4 Nov 2026</span><h1>Intelligent Scheduling: a schedule generated from scope, a methodology and zones</h1></div><p class="lead">Every screen of the coverage matrix (docs/requirements/intelligent-scheduling.coverage.md: 43 requirements, 24 behaviour rules, 5 workflows, 7 acceptance tests, 45 webinar features, 44 recorded commands). Each editor keeps the reference's arrangement (object list left, work area middle, properties right, commands on top, counts below) inside Solvarium's own windows. Before = real screenshots of the app today. Clean room: no vendor text, icons or images.</p>
<div class="stl"><div><b>${B.length}</b><span>boards</span></div><div><b>${S.length}</b><span>stories</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new ${cnt('new')} + partial ${cnt('partial')}</span></div></div>
<div class="two"><div class="blk"><h2>Boards by stage</h2><ul>${Object.keys(STG).map(k => `<li><b>${STG[k]}</b>: ${B.filter(b => b.tier === k).map(b => b.code).join(', ')}</li>`).join('')}</ul></div><div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: the app has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says <b>Exists</b> where and what is <b>Missing</b></li><li>Dark note = behaviour: <b>trigger</b> then result</li><li>Pills: <span class="stat built">Built</span> <span class="stat partial">Partial</span> <span class="stat new">New</span></li><li><b>Before</b> = real screenshot (4 Nov 2026); samples are synthetic (2 buildings x 6 levels, a 5-section road)</li></ul></div></div>
<div class="blk"><h2>Workflow order</h2><ul><li>BoQ to zones (IS02) → Scope sets (IS05) → Methodology (IS03) → Zones (IS04) → Settings (IS06) → Wizard (IS07) → Preview (IS08) → Gantt (IS01)</li><li>Then: Line of balance (IS11), Activity properties (IS10), Levelling (IS13), Look-ahead (IS12), Custom fields (IS14), Period map (IS18), Export (IS19), Skedy (IS20)</li><li>Change: Scope update (IS16) → Cost versions (IS17) → Regenerate (IS09); Library (IS15) moves methodologies between projects</li></ul></div>
<div class="blk"><h2>Open for the owner</h2><ul><li>Q3 cost versions behind BAC (IS17) · Q5 where libraries live (IS15) · Q12 ALICE recipe as a methodology item (not drawn)</li><li>S7 is a proposed stage for the rows no stage named yet</li></ul></div></div>`, 'renderVals() { return {}; }', 1640, 1100));
const IH = 260 + S.length * 40 + cnt('partial') * 30;
write(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${S.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<div class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</div>` : ''}</td><td><span class="stat ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${B.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, H = 1600 + (REFS ? RH : 0), gx = 80;
const boards = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1100, title: 'Cover: Intelligent Scheduling' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' } };
B.forEach((b, i) => { boards[b.file] = { x: (i % 6) * (Wb + gx), y: 300 + Math.max(1100, IH) + 200 + Math.floor(i / 6) * (H + 200), w: Wb, h: H, title: b.title, is_interactive: true }; });
const notes = { 'n-start': { x: 0, y: 0, text: 'Intelligent Scheduling canvas: start here (every screen, stages S2 to S7)', kind: 'title1', maxW: 3 * Wb + 2 * gx } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'Solvarium Intelligent Scheduling: BoQ, zones and the generator', launch: { view: 'canvas' }, pages: [], boards, order: Object.keys(boards), notes, designSystems: [] }));
console.log(Object.keys(boards).length + ' boards, ' + S.length + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
