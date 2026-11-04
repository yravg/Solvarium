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
import { BIM_RIBBON, APP_MENU, DOCKS, VIEW_TABS, VIEW_TOOLS, PALETTE_TOOLS, TASK_EDITOR_TABS, TASK_REPORT_TABS, SCHEDULE_SETTINGS_TABS } from './ribbon.mjs';
const { nw, pt, sn, flow, chrome, shot, pill, tbl } = K;
const HERE = (f) => fileURLToPath(new URL(f, import.meta.url));
const R = process.argv[2] || HERE('project');
// REFS=1 (publish build only; output dir = argv[2] in the scratchpad, never git): under every board, a strip of reference frames from the
// webinar (ZVbCkgO2hOE). The frames live only in the canvas's private asset store (/_blob/ ids copied from the IS canvas, 4 Nov); the
// time is the frame's time as the IS canvas recorded it. Boards with no matching frame say so.
const F = { tree4d: ['540be532d0fe99799aa484cc4caf99dc', '0:16:40', 'spatial tree, schedule viewer and schedule animation panel'], qto: ['1f9ef61c070f95b9c5d429240212a91d', '0:13:02', 'spatial tree with a storey selected, 3D view, quantity takeoff panel'],
  sets4d: ['2d377a5d78aa09b25f403e0a98000aed', '0:35:36', 'selection sets tree, 4D view coloured by phase, completed cost and %'], cost: ['79dff8a98f5567b9fda3758b19b39ffc', '0:10:10', 'groups of works sets, 3D view, cost items assigned to elements'],
  sedit: ['88013b02046afac8bc18d66ce6d652a0', '0:24:55', 'schedule editor with the column picker'], schtab: ['97ec1022d14c42637d111117b631fae4', '0:09:30', 'Schedule tab, selection sets, 3D view, assigned items'],
  method: ['66bccbab234247206e324dedbdff47eb', '0:11:14', 'methodology editor graph'], zone: ['0c1fbacd119ace36ef654c4210177e8e', '0:11:52', 'zone editor'],
  ssettings: ['5af6a5bfcc11ab514d05d47ada0bafa6', '0:15:14', 'Manage tab, Building Explorer spatial structure, schedule settings'], wizard: ['dfb2f1823baee0178f55f9458577d52a', '0:15:50', 'creation wizard'],
  manage: ['67ba4b5714f9e0e40f69bfb7aceece52', '0:16:15', 'Manage tab, Building Explorer, 3D toolbar, schedule editor toolbar'], update: ['6b70d9afea74c2e418609540add1f320', '1:03:50', 'Update Selection Sets folder: added, missing, changed'],
  sviewer: ['a5df47ff5880bc63409fbb5e6643a6fe', '0:46:50', 'schedule viewer overlay and new task'], scost: ['faa55776c44e53a05d33ec1c4c70c55e', '0:27:49', 'schedule editor with total cost'],
  console: ['db7ed8550a8a7ce587e902df456dfb84', '0:56:15', 'API console with scripts and output'], anim: ['9965bccb53492d4694b2afb9c4d2254f', '0:45:35', 'schedule viewer and schedule animation pane'],
  taskeditor: ['104645684c5bc238f15ada86f1a19d13', '0:54:50', 'task editor, properties tab'], exchange: ['7260d42d5b9e4936f120d11090401bd8', '0:29:00', 'File menu, Exchange page'],
  costeditor: ['ba562c4c3646900490288c5e55f907eb', '1:02:20', 'cost editor palette, update selection sets'], taskreport: ['406d3d24477ef13e248918de13323262', '1:05:20', 'task report chart'],
  issues: ['b92503c6b1102b9b5e54395acdb5b6b3', '0:57:00', 'import issues from set folders'], costver: ['f728836fa1d3d87f2b228b5dfa111998', '0:14:41', 'edit cost version, assigned items'],
  method2: ['a4ef83e32bd4b8394c188797bfdacfac', '0:17:30', 'methodology editor graph, full'], seq: ['6e705cd38f8d736a29dd41c30a2df046', '0:23:35', 'selection sets construction sequence, schedule animation'] };
const REF_OF = { BM01: ['qto', 'tree4d'], BM02: ['tree4d', 'qto'], BM03: ['sets4d', 'cost'], BM04: [], BM05: ['cost', 'sets4d'], BM06: ['tree4d', 'sets4d'], BM07: ['sets4d'], BM08: ['qto', 'sets4d'], BM09: [], BM10: [], BM11: ['cost', 'qto'],
  BM12: ['manage', 'exchange', 'schtab'], BM13: ['ssettings', 'costver'], BM14: ['seq', 'update', 'schtab'], BM15: ['sets4d'], BM16: ['manage', 'qto'], BM17: [], BM18: ['ssettings', 'wizard', 'manage'],
  BM19: ['schtab', 'sedit', 'sviewer', 'anim', 'taskeditor', 'method2'], BM20: ['qto'], BM21: ['costeditor', 'costver', 'cost'], BM22: [], BM23: ['issues'], BM24: ['console', 'taskreport'], BM25: ['exchange'] };
const NOREF = { BM04: 'no section or measure screen in the recorded frames', BM09: 'no clash screen in the recorded frames (the reference ribbon has a Clash Detection tab, frame 0:13:02)', BM10: 'no federated-model screen in the recorded frames', BM17: 'no right-dock screen in the recorded frames (public help only)', BM22: 'no clash screen in the recorded frames (public help only)' };
const REFS = !!process.env.REFS, RHOF = (code) => 120 + Math.max(1, Math.ceil((REF_OF[code] || []).length / 3)) * 340;
const refStrip = (code) => { const l = REF_OF[code] || [];
  const fig = (k) => { const [id, at, what] = F[k]; return `<figure style="margin:0;display:flex;flex-direction:column;gap:6px;width:520px"><img src="/_blob/${id}" alt="Reference frame at ${at}: ${what}" style="width:520px;height:293px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px"><figcaption style="font-size:12px;color:#525252">Reference: webinar ZVbCkgO2hOE at ${at} · ${what}</figcaption></figure>`; };
  return `<section style="flex:none;height:${RHOF(code) - 40}px;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box"><h3 style="margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252">Reference: the original UI <span style="text-transform:none;font-weight:400;color:#737373;letter-spacing:0">private canvas only, never in git</span></h3><div style="display:flex;gap:16px;flex-wrap:wrap">${l.length ? l.map(fig).join('') : `<div style="width:1060px;height:293px;display:flex;align-items:center;justify-content:center;background:#F5F5F5;border:1px dashed #D4D4D4;border-radius:6px;color:#737373">Reference: ${NOREF[code]}</div>`}</div></section>`; };
const withRefs = (f, s) => { const code = (f.match(/\/(BM\d\d)-[^/]*\.dc\.html$/) || [])[1]; if (!REFS || !code) return s;
  const RH = RHOF(code); return s.replace('<div class="board">', `<div class="board" style="height:${1600 + RH}px">`).replace('"height":1600}', `"height":${1600 + RH}}`).replace(/<\/div>\n<\/x-dc>/, refStrip(code) + '</div>\n</x-dc>'); };
const write = (f, s) => writeFileSync(f, withRefs(f, s).replace(/· (MVP|MILESTONES 5-7) · DASHBOARD/g, '· IFC / BIM 3D').replace(/class="src">DSH</g, 'class="src">BIM<').replace(/dash\.css/g, 'bim.css').replace('<link rel="stylesheet" href="a2.css">', '<link rel="stylesheet" href="a2.css">\n<link rel="stylesheet" href="app.css">'));
// ---------------------------------------------------------------- states on every board (owner, 5 Nov 2026): Empty, Error, Locked, Needs input
// [empty: title, body, action], [error: title, body, action], [locked: reason], [needs: dialog title, field label, value, OK label]; a board that
// already draws a view with the same id keeps its own. Notes say the trigger and the result (board-anatomy section 3).
const ST = {
  BM01: [['No model open', 'Open an IFC file (IFC2X3, IFC4, IFC4X3) or drop it on the window.', 'Open IFC model'], null, 'Project is read-only (shared demo): the model opens to view; Link and Save stay off.', ['Units not found', 'Length unit of this file', 'Metre', 'Open']],
  BM02: [['Nothing selected', 'Click an element in the 3D view or the tree to see its properties.', 'Select all'], ['Properties could not be read', 'Pset_WallCommon on W12 refers to a missing entity (#4411). Other sets are shown.', 'Copy details'], 'Properties are read-only: they come from the IFC file.', ['Add to Favorite Properties', 'Property', 'FireRating', 'Add']],
  BM03: [['No selection sets yet', 'Make a set from the current selection or from rules.', 'New Smart Set'], ['Rule matches 0 elements', 'Category Beams has no elements in this model.', 'Edit rule'], 'Set is locked: unlock it to edit or re-sort.', ['New Selection Set', 'Name', 'Slab L2', 'OK']],
  BM04: [['No section yet', 'Add a section box or a plane from the toolbar.', 'Section box'], ['Section outside the model', 'The box does not touch any element. Reset it to the model bounds.', 'Reset box'], 'Sections are view-only on a shared demo; saving a view is off.', ['Measure', 'Snap to', 'Vertex', 'Start']],
  BM05: [['No links yet', 'Select elements, pick an activity, then Link Selection; or Link by Rule.', 'Link by Rule'], ['3 links point to deleted activities', 'A130, A131 and A132 are gone from the schedule. Relink or unlink them.', 'Show stale links'], 'Links are read-only: this project version is a baseline.', ['Link by Rule', 'Activity name contains', 'Level 2', 'Preview']],
  BM06: [['Nothing to play', 'No activity is linked to an element yet. Link first (BM05).', 'Open Schedule Editor'], ['Schedule has no dates', 'Run Schedule (F9) first: the animation needs early dates.', 'Schedule now'], 'Playback only: the date line cannot change the data date on a baseline.', ['Play range', 'From', '15-Jul', 'Play']],
  BM07: [['No colour scheme', 'Pick Status, Float, Zone or a property to colour the model.', 'Colour by Status'], ['Property not on any element', 'FireRating is empty on all 15 elements; nothing to colour.', 'Pick another property'], 'Colours of a shared view are read-only; Save view is off.', ['Colour by property', 'Property', 'Pset_WallCommon.FireRating', 'Apply']],
  BM08: [['No quantities', 'This model carries no IfcElementQuantity. Compute from geometry?', 'Compute quantities'], ['Unit mismatch', 'Cost item rate is per m²; the takeoff is in m³ (Slab L2).', 'Pick quantity'], 'Cost is locked: the cost version is approved.', ['Assign cost item', 'Cost item', 'RC slab 300 (£ 82 / m²)', 'Assign']],
  BM09: [['No clash jobs', 'Make a job: test set A against set B.', 'New Job'], ['Job failed', 'Set B (MEP) is empty in this model.', 'Edit job'], 'Results are read-only for viewers; status changes need the editor role.', ['New Job', 'Tolerance', '10 mm', 'Run']],
  BM10: [['One model only', 'Add a second IFC model to federate (structure + architecture).', 'Add model'], ['Model update changed 12 elements', '3 links lost their element. Review the update folder.', 'Review update'], 'Federated view is read-only while another user replaces a model.', ['Replace model', 'New version', 'Two-storey frame v2.ifc', 'Replace']],
  BM11: [['No model in the project', 'Step 1 of the Model tab: Open IFC model.', 'Open IFC model'], ['Model tab not on main', 'The Model tab (IS21 to IS28) is parked; BIM entries wait for it.', 'Open F187'], 'Step locked until step 1 is done.', ['Model step 1', 'IFC file', 'Two-storey frame.ifc', 'Open']],
  BM12: [['No BIM project open', 'File > New from IFC, or Open a saved BIM project.', 'New from IFC'], ['Engine could not start', 'The model engine did not load (worker blocked). The F12 box view still works.', 'Retry'], 'Viewer role: ribbon commands that change data are greyed with the reason in the tooltip.', ['Save', 'Version name', 'Version 2', 'Save']],
  BM13: [['Tree is empty', 'The file has no IfcBuildingStorey. Elements show under Elements.', 'Show Elements tab'], ['Filter matches nothing', 'No element name contains "beam".', 'Clear filter'], 'Node is locked: visibility of this storey cannot change.', ['Rename Project', 'Name', 'Two-storey frame', 'OK']],
  BM14: [['No selection sets yet', 'New Set from the selection, or New Smart Set by rules.', 'New Smart Set'], ['2 sets need Update', 'The model changed; Construction Sequence / Frame L2 is out of date.', 'Update All'], 'Set is locked: edit, delete and re-sort are off.', ['New Selection Set Folder', 'Name', 'Look-ahead', 'OK']],
  BM15: [['No breakdowns yet', 'New breakdown: group by source, property, level or range.', 'New breakdown'], ['Range overlaps', 'Rule 2 (3 to 6 m) overlaps rule 1 (0 to 4 m).', 'Edit rules'], 'Breakdown templates are read-only for viewers.', ['Edit Legend', 'Colour of Level 2', '#2563EB', 'OK']],
  BM16: [['Nothing selected', 'Window select: drag left to right (inside) or right to left (touching).', 'Select all'], ['Screenshot failed', 'The view is larger than the browser canvas limit (8192 px).', 'Use 1x'], 'Walk and Measure are off on a phone-size window.', ['Screenshot', 'Format', 'PNG', 'Save']],
  BM17: [['Nothing selected', 'Properties, Selection Info and Materials fill from the selection.', 'Select all'], ['No materials in the file', 'IfcMaterial is missing on 15 of 15 elements.', 'Show elements'], 'Documents are read-only: attach needs the editor role.', ['Attach document', 'Link', '[DOCUMENT URL]', 'Attach']],
  BM18: [['No project information', 'This IFC file has no IfcProject name or author.', 'Edit information'], ['Colour reset failed', 'Source colours are missing for 4 elements; default colours used.', 'Show elements'], 'Modify tools are off: the project version is locked.', ['Element Colors', 'Colour', '#0A7473', 'Apply']],
  BM19: [['No schedule', 'New Schedule, or import XER / MPP / Excel.', 'Import XER'], ['Import failed', 'Road update.xer: 2 relations point to missing activities (A900, A901).', 'Show log'], 'Schedule is a baseline: edit, new task and relink are off.', ['New Task', 'Name', 'Columns L3', 'Add']],
  BM20: [['No takeoff', 'New Quantity Takeoff from a selection set or breakdown.', 'New takeoff'], ['Formula error', 'Area * Thickness: Thickness is not a quantity on IfcSlab.', 'Edit formula'], 'Approved takeoff: rows are read-only.', ['New takeoff', 'Group by', 'Level', 'Create']],
  BM21: [['No cost version', 'New cost version, then assign cost items to sets.', 'New cost version'], ['3 elements without cost', 'Roof slab, Wall L2 south, Wall L2 west have no item.', 'Assign'], 'Cost version approved: rates are locked.', ['New cost version', 'Name', 'Tender 1', 'Create']],
  BM22: [['No clash results', 'Run a job to see results.', 'Run job'], ['Job stopped', 'Stopped at 62 % (cancelled).', 'Run again'], 'Results are read-only: status and assignee need the editor role.', ['Clash Report', 'Group by', 'Level', 'Export']],
  BM23: [['No issues', 'Import a BCF file or make an issue from a clash.', 'Import BCF'], ['BCF file could not be read', 'Version 1.0 is not supported. Supported: BCF 2.1 and 3.0.', 'Pick another file'], 'Issues are read-only for viewers.', ['Import Issues', 'From set folder', 'Clash Groups', 'Import']],
  BM24: [['No reports', 'Pick a report template or run a console script.', 'New report'], ['Script error', 'line 3: sets.folder is not a function', 'Show console'], 'Console is off: scripts need the admin role.', ['Run script', 'Script', 'Look-ahead sets', 'Run']],
  BM25: [['Not signed in', 'Online projects need an account; local projects work without one.', 'Sign in'], ['Export to IFC failed', 'IFC writer: 2 elements have no geometry to write.', 'Show elements'], 'Settings are managed by the organisation admin.', ['Units', 'Length', 'Metre', 'OK']],
};
const LBL = { empty: 'Empty', error: 'Error', locked: 'Locked', needs: 'Needs input' };
const stateViews = (code, have) => { const s = ST[code]; if (!s) return [];
  const TAB = { BM14: 'Selection Sets', BM15: 'View', BM16: 'View', BM19: 'Schedule', BM20: 'Cost', BM21: 'Cost', BM22: 'Clash Detection', BM24: 'Add-ins', BM25: 'Settings' };
  const shell = (mid, dim) => +code.slice(2) >= 12 ? ws({ tab: TAB[code] || 'Manage', mid: center(mid) }) : viewer({ center: mid, dim: dim ? ALLTOOLS.slice(2) : [] });
  const box = (inner) => `<div class="empty" style="background:#fff">${inner}</div>`;
  const out = [];
  if (s[0]) out.push({ id: 'empty', html: shell(box(`<b style="color:var(--ink)">${s[0][0]}</b><span>${s[0][1]}</span>${btn(s[0][2], 'primary')}`)), notes: [`<b>${s[0][2]}</b>: starts the first step; the empty text names what is missing.`, '<b>No project open</b>: the window says so and every command that needs one is greyed with the reason.'] });
  if (s[1]) out.push({ id: 'error', html: shell(box(`<div class="alert" role="alert"><b>${s[1][0]}</b><span>${s[1][1]}</span></div>${btn(s[1][2])}`)), notes: [`<b>${s[1][2]}</b>: the error names the item and the cause; nothing changes until the user acts.`, '<b>Right-click the message</b>: Copy details puts the text on the clipboard for a report.'] });
  if (s[2]) out.push({ id: 'locked', html: shell(`${frame(all('ghost'))}<div class="ovl" role="status">${ic('security', 14)} <b>Locked</b> · ${s[2]}</div>`, true), notes: ['<b>Hover a greyed command</b>: the tooltip gives the lock reason shown in the view.', '<b>Locked</b> never hides data: view, select and copy still work.'] });
  if (s[3]) out.push({ id: 'needs', html: shell(`${frame(all('notstarted'))}<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.08)"><div role="dialog" aria-label="${s[3][0]}" style="width:360px;background:#fff;border:1px solid #A3A3A3;border-radius:6px;box-shadow:0 12px 30px rgba(0,0,0,.18);font-size:12px"><div style="display:flex;align-items:center;height:30px;padding:0 10px;border-bottom:1px solid #E5E5E5"><b>${s[3][0]}</b></div><div style="padding:12px;display:flex;flex-direction:column;gap:10px"><label style="display:flex;flex-direction:column;gap:4px">${s[3][1]}<input type="text" value="${s[3][2]}" style="height:26px;border:1px solid #A3A3A3;border-radius:4px;padding:0 6px"></label><div class="acts" style="justify-content:flex-end">${btn(s[3][3], 'primary')}${btn('Cancel')}</div></div></div></div>`), notes: [`<b>${s[3][3]}</b> stays off until the field is valid; Enter confirms, Esc cancels and changes nothing.`, '<b>Every confirmed change</b> is one undo step.'] });
  return out.filter(v => !have.includes(v.id)).map(v => ({ id: v.id, label: LBL[v.id], html: page(nw(v.html), v.notes) }));
};
const MX = readFileSync(HERE('../../requirements/ifc-bim-3d.coverage.md'), 'utf8').split('\n').filter(l => /^\| BIM-\d+ /.test(l)).map(l => l.split('|').map(c => c.trim()));
// a hand-written story (BM01..BM11) takes its status from its matrix row (rule 6: status is computed); its text stays the board's own
const syncSt = (stories) => stories.map(([id, st, ...r]) => { const c = MX.find(x => x[1] === id); const m = c && ({ built: 'built', partial: 'partial', missing: 'new' })[c[6]];
  if (!m || m === st) return [id, st, ...r]; if (m !== 'partial') return [id, m, r[0]]; const x = c[5].match(/Exists: (.*?)\. Missing: (.*)$/); return [id, m, r[0], x ? x[1] : c[5], x ? x[2] : '']; });
// matrix rows that name this board but are not in its hand-written list are added, so no row is left off a board (rule 2)
const extraSt = (code, have) => MX.filter(c => c[7].split(/,\s*/).includes(code) && c[6] !== 'out' && !have.includes(c[1])).map(c => [c[1], 'missing', c[2]]);
// a hand-drawn PARTIAL note (BM01..BM11) is rewritten from the matrix rows of its board; with no partial row left the marker goes
const fixPart = (code, html) => { const p = MX.filter(c => c[7].split(/,\s*/).includes(code) && c[6] === 'partial').map(c => c[5].match(/Exists: (.*?)\. Missing: (.*)$/)).filter(Boolean);
  const rows = MX.filter(c => c[7].split(/,\s*/).includes(code) && c[6] !== 'out');
  if (rows.length && rows.every(c => c[6] === 'built')) html = html.replaceAll('<span class="newtag">NEW</span>', '').replaceAll('class="isnew"', 'class="isbuilt"');
  // a NEW block on a board that now has partial rows becomes PARTIAL, its note carrying Exists / Missing (anatomy section 2)
  if (!html.includes('class="note pn" data-pin>') && p.length && html.includes('<span class="newtag">NEW</span>'))
    html = html.replace(/<div class="isnew" style="([^"]*)"><span class="newtag">NEW<\/span>/, '<div class="part" style="$1"><span class="parttag">PARTIAL</span><div class="note pn" data-pin></div>');
  if (!html.includes('class="note pn" data-pin>')) return html;
  if (!p.length) return html.replace('<div class="part" style="', '<div style="').replace('<span class="parttag">PARTIAL</span>', '').replace(/<div class="note pn" data-pin>.*?<\/div>/, '');
  const more = p.length > 2 ? ` (+${p.length - 2} more rows, see Stories)` : '';
  return html.replace(/<div class="note pn" data-pin>.*?<\/div>/, `<div class="note pn" data-pin><b>Exists:</b> ${p.slice(0, 2).map(m => m[1]).join('; ')} · <b>Missing:</b> ${p.slice(0, 2).map(m => m[2]).join('; ')}${more}</div>`); };
const board = (o) => K.board(R, write, { ...o, side: { ...o.side, stories: syncSt([...o.side.stories, ...extraSt(o.code, o.side.stories.map(s => s[0]))]) },
  views: [...o.views.map(v => +o.code.slice(2) < 12 ? { ...v, html: fixPart(o.code, v.html) } : v), ...stateViews(o.code, o.views.map(v => v.id))] });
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

// ================================================================ reference parity (owner, 4 Nov 2026): BM12..BM25
// Ribbon, docks and palette toolbars from ./ribbon.mjs (frames + public help). Stories are read from the matrix rows of each
// board (docs/requirements/ifc-bim-3d.coverage.md sections K to T), so status is computed, not typed.
const storiesOf = (code) => MX.filter(c => c[7] === code && c[6] !== 'out').map(c => {
  const st = c[6] === 'partial' ? 'partial' : c[6] === 'built' ? 'built' : 'new', m = c[5].match(/Exists: (.*?)\. Missing: (.*)$/);
  return st === 'partial' ? [c[1], st, c[2], m ? m[1] : c[5], m ? m[2] : ''] : [c[1], st, c[2]]; });
const partsOf = (code) => { const p = storiesOf(code).filter(s => s[1] === 'partial'); const k = p.slice(0, 2), more = p.length > 2 ? ` (+${p.length - 2} more rows, see Stories)` : ''; return p.length ? [k.map(s => s[3]).join('; '), k.map(s => s[4]).join('; ') + more] : null; };
const ribTab = (name) => BIM_RIBBON.find(t => t[0] === name);
const cmd = ([l, i, , st]) => `<span class="rc" title="${l} (${st})">${ic(i, 22)}<em>${l}</em></span>`;
const BEST_FIT = '<span class="rq">contents not in any public source: our best fit</span>';
const ribbonBody = (name, mark = true) => { const t = ribTab(name); return `<div class="rb">${t[1].map(([g, cs]) => `<div class="rg"><div class="rcs">${cs.map(cmd).join('')}</div><span class="rgc">${g}</span></div>`).join('')}${t[2] === '?' && mark ? BEST_FIT : ''}</div>`; };
const ribbon = (on) => `<div class="rtabs"><span class="appb">${ic('projects', 14)}File</span>${BIM_RIBBON.map(t => `<span class="${t[0] === on ? 'on' : ''}">${t[0]}</span>`).join('')}</div>${ribbonBody(on)}`;
const PSEL = { '#schedule': 'Two-storey frame plan', '#version': 'Auto-assigned 04-Nov', '#classification': 'Uniformat II', '#methodology': 'Frame by level', '#zone': 'Levels', '#search': 'Search' };
const ptool = (name) => `<div class="ptb">${PALETTE_TOOLS[name].map(r => `<div>${r.map(x => x === '|' ? '<i class="tsep" style="height:14px"></i>' : x[0] === '#' ? sel(PSEL[x]) : `<span class="pc">${x}</span>`).join('')}</div>`).join('')}</div>`;
const dockTabs = (side, on) => `<div class="dtabs">${DOCKS.filter(d => d[1] === side).map(d => `<span class="${d[0] === on ? 'on' : ''}">${d[0]}</span>`).join('')}</div>`;
const vtabs = (on = '3D View') => `<div class="vtabs">${VIEW_TABS.map(t => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
const vtools = `<div class="vtl">${VIEW_TOOLS.map(([l, i]) => `<span title="${l}">${ic(i, 14)}</span>`).join('')}</div>`;
const dot = (k) => `<i class="vd ${k}" aria-label="${k === 'on' ? 'visible' : k === 'part' ? 'partly visible' : 'hidden'}"></i>`;
const TB_ICON = { show: 'add', hide: 'delete', lock: 'security', isolate: 'filter', expand: 'expand', collapse: 'collapse', filter: 'find', newset: 'add', smart: 'filter', folder: 'wbs', templates: 'step-templates', manage: 'details', update: 'refresh', settings: 'user-prefs' };
const ptoolRow = (keys) => `<div class="itb">${keys.map(k => `<span title="${k}">${ic(TB_ICON[k], 14)}</span>`).join('')}</div>`;
const BE_TABS = ['Elements', 'Spatial Structure', 'Systems', 'Workset Structure'];
const beTree = (tab = 'Spatial Structure', selId = '') => {
  const lvl = (n, l) => `<li>${dot('on')}${ic('wbs', 14)}<b>${n}</b><em>(${ELS.filter(e => e[3] === l).length} elements)</em><ul>${ELS.filter(e => e[3] === l).slice(0, 3).map(e => `<li class="${e[0] === selId ? 'on' : ''}">${dot('on')}${ic('table', 14)}${e[2]}</li>`).join('')}</ul></li>`;
  const fam = { IfcColumn: 'Concrete column 400x400', IfcWall: 'Blockwork 200', IfcSlab: 'RC slab 300' };
  const body = tab === 'Elements' ? ['IfcColumn', 'IfcWall', 'IfcSlab'].map((c, i) => `<li>${dot(i === 1 ? 'part' : 'on')}${ic('group', 14)}<b>${c.slice(3)}s</b><em>(${ELS.filter(e => e[1] === c).length})</em><ul><li>${dot('on')}${ic('code-activity', 14)}${fam[c]}<em>(${ELS.filter(e => e[1] === c).length})</em></li></ul></li>`).join('')
    : tab === 'Spatial Structure' ? `<li>${dot('on')}${ic('wbs', 14)}<b>Building A</b><em>(3 groups)</em><ul>${lvl('Level 1', 1)}${lvl('Level 2', 2)}${lvl('Roof', 3)}</ul></li>`
    : `<li class="more" style="white-space:normal">${tab === 'Systems' ? 'This model has no MEP systems. Systems from an IFC file show here; elements can be added or removed.' : 'Worksets come from the authoring tool and are read-only. This IFC file carries none.'}</li>`;
  return `<div class="pane tree">${ptoolRow(['show', 'hide', 'lock', 'isolate', 'expand', 'collapse', 'filter'])}<div class="mt" role="tablist">${BE_TABS.map(t => `<span role="tab" aria-selected="${t === tab}">${t}</span>`).join('')}</div><ul class="tr"><li><b>Structure</b><ul>${body}</ul></li></ul></div>`;
};
const SETS = [['Check Applicable Elements Results', 2, 'app'], ['Clash Groups', 3, 'app'], ['Construction Sequence', 4], ['Groups of works', 3], ['Levels', 3], ['Update Selection Sets', 1, 'app']];
const setsTree = (open = 'Construction Sequence') => `<div class="pane tree">${ptoolRow(['newset', 'smart', 'folder', 'templates', 'filter', 'manage', 'update', 'settings'])}<ul class="tr"><li><b>Structure</b><ul><li>${dot('on')}${ic('wbs', 14)}<b>Selection Sets</b><em>(${SETS.length} groups)</em><ul>${SETS.map(([n, c, k]) => `<li>${dot('on')}${ic(k ? 'job-services' : 'wbs', 14)}${n}<em>(${c} groups)</em><span class="rr">${ic('security', 12)}<i class="sd ok"></i></span>${n === open ? `<ul>${['Columns L1', 'Walls L1', 'Slab L2', 'Frame L2'].map((s, i) => `<li class="${i === 2 ? 'on' : ''}">${dot(i < 2 ? 'on' : 'off')}${ic('filter', 14)}${s}<em>(${[4, 2, 1, 7][i]} elements)</em><span class="rr">${ic('security', 12)}<i class="sd ${i === 3 ? 'warn' : 'ok'}"></i></span></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></li></ul></li></ul></div>`;
const leftDock = (inner, on = 'Building Explorer') => `<div class="dock l">${inner}${dockTabs('left', on)}</div>`;
const rightDock = (inner, on = 'Properties') => `<div class="dock r">${dockTabs('right', on)}${inner}</div>`;
const bottomDock = (name, inner, h = 132) => `<div class="dock b" style="height:${h}px"><div class="dh"><b>${name}</b>${dockTabs('bottom', name)}</div>${PALETTE_TOOLS[name] ? ptool(name) : ''}${inner}</div>`;
const center = (inner, on) => `<div class="cv2">${vtabs(on)}${vtools}<div class="cvb">${inner}</div></div>`;
const flatProps = (e) => PROPS(e).replace('<div class="pane props">', '<div class="pane props flat">');
const ws = ({ tab = 'Manage', left = leftDock(beTree()), mid, right = rightDock(flatProps(null)), bottom = '' }) => { const bh = +((bottom.match(/height:(d+)px/) || [0, 0])[1]); return `<div class="fw bimw"><div class="wt"><b>BIM workspace</b><span class="dim">· Two-storey frame : Version 1 *</span><span class="sp"></span><i>☆</i><i>⤢</i><i>✕</i></div>${ribbon(tab)}<div class="wsb" style="height:${Math.max(240, 400 - bh)}px">${left}${mid || center(frame(all('notstarted')))}${right}</div>${bottom}</div>`; };
const scheduleRows = (on) => `<table class="mini-g"><tr><th>Name</th><th>Duration</th><th>Start</th><th>Finish</th><th>Total Cost</th><th></th></tr>${ACTS.slice(0, 4).map((a, i) => `<tr class="${a[0] === on ? 'on' : ''}"><td><b>${a[0]}</b> ${a[1]}</td><td>10 d</td><td>${a[2]}</td><td>${a[3]}</td><td>£ ${[9280, 2430, 21600, 9280][i].toLocaleString('en-GB')}</td><td><div class="bar" style="width:300px"><i style="left:${i * 46}px;width:70px"></i></div></td></tr>`).join('')}</table>`;
const dlg = (title, inner, w = 420) => `<div class="dlg" style="width:${w}px" role="dialog" aria-label="${title}"><div class="dt"><b>${title}</b><span class="sp"></span><i>✕</i></div><div class="db">${inner}</div></div>`;
const over = (inner) => `<div class="ovr">${inner}</div>`;
const fldR = (l, v) => `<div class="rule"><span style="width:130px;color:#525252">${l}</span>${v}</div>`;
// first non-Before view carries the board's PARTIAL marker (Exists / Missing from the matrix); the others are NEW
// a board whose stories are all built draws its views plain (rule 11: built = no marker)
const parity = (o) => { const p = partsOf(o.code), done = storiesOf(o.code).every(s => s[1] === 'built');
  const views = o.views.map((v, i) => v.inner == null ? v : { id: v.id, label: v.label, html: page(done ? v.inner : i === 1 && p ? pt(v.inner, p[0], p[1]) : nw(v.inner), v.notes) });
  board({ ...o, views, side: { ...o.side, stories: storiesOf(o.code) } }); };
const shotB = (f, cap) => ({ id: 'before', label: 'Before', html: shot(f, 'Today in Solvarium', cap) });

writeFileSync(R + '/bim.css', readFileSync(R + '/bim.css', 'utf8') + String.raw`
.bimw{width:1080px}.rtabs{display:flex;gap:2px;align-items:flex-end;height:26px;padding:0 6px;background:#F5F5F5;border-bottom:1px solid var(--line);font-size:12px}
.rtabs span{padding:4px 8px;border-radius:5px 5px 0 0;color:#404040;white-space:nowrap}.rtabs span.on{background:#fff;box-shadow:inset 0 2px 0 #0A7473;font-weight:600;color:#0A3F3E}.rtabs .appb{background:#0A7473;color:#fff;display:inline-flex;gap:4px;align-items:center;border-radius:5px;margin:0 6px 2px 0;padding:2px 10px}
.rb{display:flex;align-items:stretch;padding:4px 6px 0;border-bottom:1px solid var(--line);min-height:84px;flex-wrap:wrap;position:relative;background:#fff}
.rg{display:flex;flex-direction:column;border-right:1px solid var(--line);padding:0 3px}.rcs{display:flex;gap:1px;flex:1}.rgc{font-size:10px;color:#737373;text-align:center;padding:2px 0}
.rc{display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:50px;padding:2px 0;border-radius:4px;font-size:9.5px;line-height:11px;color:#262626;text-align:center}.rc em{font-style:normal;max-width:50px}
.rq{position:absolute;right:8px;bottom:4px;font-size:10px;color:#B45309;background:#FEF3C7;border-radius:3px;padding:1px 6px}
.wsb{display:grid;grid-template-columns:240px 1fr 240px;height:380px;min-height:0}
.dock{display:flex;flex-direction:column;min-height:0;font-size:12px;min-width:0}.dock.l{border-right:1px solid var(--line)}.dock.r{border-left:1px solid var(--line)}.dock .pane{flex:1;border:0;min-height:0}
.dtabs{display:flex;gap:1px;flex-wrap:wrap;background:#F5F5F5;border-top:1px solid var(--line);padding:2px}.dock.r .dtabs{border-top:0;border-bottom:1px solid var(--line)}.dtabs span{font-size:10.5px;padding:2px 6px;border-radius:3px;color:#525252}.dtabs span.on{background:#0A7473;color:#fff;font-weight:600}
.dock.b{border-top:1px solid var(--line);overflow:hidden}.dh{display:flex;align-items:center;gap:10px;padding:2px 8px;background:#FAFAFA;border-bottom:1px solid var(--line)}.dh .dtabs{background:none;padding:0;border:0}
.ptb{display:flex;flex-direction:column;gap:1px;padding:2px 8px;border-bottom:1px solid var(--line)}.ptb>div{display:flex;gap:4px;align-items:center;flex-wrap:wrap}.pc{font-size:11px;padding:1px 4px;border-radius:3px;color:#262626;white-space:nowrap}.pc::before{content:'';display:inline-block;width:9px;height:9px;border-radius:2px;background:#0A7473;opacity:.55;margin-right:4px;vertical-align:-1px}
.itb{display:flex;gap:3px;padding:2px 0;border-bottom:1px solid var(--line)}.itb span{width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border-radius:3px}
.vd{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 4px 0 0;vertical-align:-1px;border:1px solid #A3A3A3;background:#fff}.vd.on{background:#FACC15;border-color:#CA8A04}.vd.part{background:#FB923C;border-color:#C2410C}
.rr{margin-left:6px;display:inline-flex;vertical-align:-1px;gap:4px;align-items:center}.sd{display:inline-block;width:9px;height:9px;border-radius:50%}.sd.ok{background:#22C55E}.sd.warn{background:#F59E0B}
.cv2{display:flex;flex-direction:column;min-width:0;min-height:0}.vtabs{display:flex;gap:1px;font-size:10.5px;background:#F5F5F5;border-bottom:1px solid var(--line);overflow:hidden}.vtabs span{padding:3px 7px;white-space:nowrap;color:#525252}.vtabs span.on{background:#fff;font-weight:600;color:#0A3F3E;box-shadow:inset 0 -2px 0 #0A7473}
.vtl{display:flex;gap:1px;padding:2px 4px;border-bottom:1px solid var(--line);flex-wrap:wrap}.vtl span{width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border-radius:3px}
.cvb{position:relative;flex:1;background:linear-gradient(#FAFAFA,#ECECEC);display:flex;align-items:center;justify-content:center;overflow:hidden;min-height:0}.cvb>svg{max-width:100%;max-height:100%}
.ovr{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.08)}
.dlg{background:#fff;border:1px solid #A3A3A3;border-radius:6px;box-shadow:0 12px 30px rgba(0,0,0,.18);font-size:12px;display:flex;flex-direction:column}.dlg .dt{display:flex;align-items:center;height:28px;padding:0 10px;border-bottom:1px solid var(--line)}.dlg .dt .sp{flex:1}.dlg .dt i{font-style:normal;color:#737373}.dlg .db{padding:8px 10px;display:flex;flex-direction:column;gap:6px}.dlg p{margin:0}
.pane.flat{border:0}.ctx{position:absolute;background:#fff;border:1px solid #A3A3A3;border-radius:5px;box-shadow:0 8px 20px rgba(0,0,0,.15);font-size:11.5px;padding:4px 0;min-width:190px}.ctx div{padding:2px 12px;display:flex;justify-content:space-between;gap:10px}.ctx div.hd{font-weight:600;color:#737373;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;padding-top:5px}.ctx div.on{background:#DBEAFE}
.lst{list-style:none;margin:0;padding:0;font-size:12px}.lst li{padding:3px 8px;border-radius:3px}.lst li.on{background:#0A7473;color:#fff}
.mt{display:flex;gap:2px;flex-wrap:wrap;border-bottom:1px solid var(--line);font-size:11px}.mt span{padding:3px 6px;border-radius:4px 4px 0 0;color:#525252;white-space:nowrap}.mt span[aria-selected="true"]{background:#E6F2F1;color:#0A3F3E;font-weight:600;box-shadow:inset 0 -2px 0 #0A7473}
.part>.note.pn{position:static;max-width:none;margin:6px 4px 2px}
.ribs{zoom:.84;display:flex;flex-direction:column;gap:4px;padding:8px;background:#fff;width:1080px;box-sizing:border-box}.ribs .rb{border:1px solid var(--line);border-radius:6px;min-height:0}.ribs h6{margin:2px 0 0;font-size:12px;display:flex;gap:8px;align-items:center}.ribs .rq{position:static}
`);

// ---------------------------------------------------------------- BM12 workspace shell
parity({ file: 'BM12-workspace', code: 'BM12', tier: 'B1', name: 'BIM workspace: ten-tab ribbon, File menu, docks and view tabs as the reference',
  ext: 'The Model viewer window of BM01 (tree, 3D, properties) and the app workspace (floating, docking and saved layouts of windows, docs/WORKSPACE.md)',
  lives: 'New screen <b>BIM workspace</b> (window F187, opens maximised) from the Model tab steps 1 and 7, Features and F12 "Open in viewer"; owner question Q7 (own screen or a top tab).',
  views: [shotB('b-ribbon-assure', 'Today: the app ribbon has no BIM tab and no BIM workspace; BIM reaches the user only through Export (F12), tab IFC 4D binding (box view).'),
    { id: 'after', label: 'Manage tab', inner: ws({ bottom: bottomDock('Schedule Editor', scheduleRows('A130'), 120) }), notes: ['<b>Click a ribbon tab</b> (Manage, Selection, Clash Detection, Cost, Schedule, View, Settings, Online, Add-ins, Selection Sets): its groups show in the reference order and names, each command with our coloured icon of the same meaning.', '<b>Drag a dock tab</b> (Building Explorer, Properties, Schedule Editor and the rest) to another side or out as a floating window; View > Workspace > Reset Layout puts all back.', '<b>A command not built yet</b> shows disabled with its stage (B2 to B5) in the tooltip; it never hides.'] },
    { id: 'tabs', label: 'All ten tabs', inner: `<div class="ribs">${BIM_RIBBON.map(t => `<h6>${t[0]}${t[2] === '?' ? BEST_FIT : ''}</h6>${ribbonBody(t[0], false)}`).join('')}</div>`, notes: ['<b>Every command of every tab</b>, in reference order: ' + BIM_RIBBON.reduce((n, t) => n + t[1].reduce((m, g) => m + g[1].length, 0), 0) + ' commands. The icon is ours (p6Icons.js); the place, name and meaning are the reference\'s (owner question Q9).', '<b>Hover a command</b>: tooltip with its name, matrix row and shortcut.'] },
    { id: 'menu', label: 'File menu', inner: `<div class="fw bimw" style="height:470px"><div class="wt"><b>BIM workspace</b><span class="dim">· File</span></div><div style="display:grid;grid-template-columns:200px 1fr;flex:1"><ul class="lst" style="background:#F5F5F5;padding:8px">${APP_MENU.map(m => `<li class="${m === 'Exchange' ? 'on' : ''}">${m}</li>`).join('')}</ul><div style="padding:16px 24px;display:flex;flex-direction:column;gap:14px"><h3 style="margin:0;font:600 22px Inter">Exchange</h3><div style="display:flex;gap:20px">${['Exchange data with another BIM project', 'Exchange data with an IFC file'].map(t => `<div class="dlg" style="width:300px;height:180px;box-shadow:none;border-top:3px solid #0A7473"><div class="db" style="align-items:center;gap:10px"><b>${t}</b>${btn('Export')}${btn('Import')}</div></div>`).join('')}</div><p class="c7-note">Exchange moves sets, breakdowns, takeoffs, schedules, cost and animations between projects; geometry stays in the IFC.</p></div></div></div>`, notes: ['<b>File</b>: ' + APP_MENU.join(', ') + ', as the reference list.', '<b>Exchange > Export</b>: writes a data file with the project\'s sets, breakdowns, takeoffs, schedules and cost; Import merges one in with a preview.'] },
  ],
  side: { must: ['Ten ribbon tabs in the reference order; groups and commands in the reference order and names', 'Our coloured icon of the same meaning on every command (Q9)', 'File menu list and Exchange page', 'Left / right / bottom docks with tabs; drag, group, float, reset', 'Five centre view tabs; drag to reorder, split', 'Title: project : version, * when unsaved', 'Disabled-with-stage for commands not built; nothing hidden', '1024 px: ribbon scrolls by group, docks collapse to tabs'],
    motion: [['Tab switch', 'at once'], ['Dock drag', 'drop target shows'], ['Reduce Motion', 'same, no fades']],
    where: '<span><b>Screen:</b> F187 BIM workspace (Q7).</span><span><b>Data:</b> ribbon list docs/design/ifc3d-canvas/ribbon.mjs, moves to app/src/workspace/logic/bimRibbon.js with the build.</span><span><b>Frames:</b> 0:16:15 (Manage), 0:29:00 (File, Exchange), 0:09:30 (Schedule tab).</span>' } });

// ---------------------------------------------------------------- BM13 Building Explorer
parity({ file: 'BM13-building-explorer', code: 'BM13', tier: 'B1', name: 'Building Explorer: Elements, Spatial Structure, Systems and Workset Structure',
  ext: 'BM02 tree (spatial, class) of the Model viewer and the F12 group table',
  lives: '<b>BIM workspace</b> left dock, first tab <b>Building Explorer</b>.',
  views: [shotB('b-f12-tiles', 'Today: one flat table of element groups in F12; no building > storey tree, no visibility dots, no systems or worksets.'),
    { id: 'after', label: 'Spatial Structure', inner: ws({ left: leftDock(beTree('Spatial Structure', 'C21')), right: rightDock(flatProps(el('C21'))), mid: center(frame(pick('C21'))) }), notes: ['<b>Click a dot</b>: white = hidden, yellow = visible, orange = partly visible; the click shows or hides that branch in every view.', '<b>Click a node</b>: it is selected in every view; the root "Structure" selects all.', '<b>Right-click a node</b>: Select, Add to Selection, Isolate, Hide, Show, Zoom To (ours: no public source shows this menu).'] },
    { id: 'elements', label: 'Elements', inner: ws({ left: leftDock(beTree('Elements')), mid: center(frame((e) => e[1] === 'IfcWall' ? 'sel' : 'notstarted')) }), notes: ['<b>Tab Elements</b>: category > family (count) > element; Walls is orange because one wall is hidden.', '<b>Toolbar</b>: show, hide, lock, isolate, expand all, collapse all, filter.'] },
    { id: 'systems', label: 'Systems', inner: ws({ left: leftDock(beTree('Systems')) }), notes: ['<b>Tab Systems</b> with a model that has none: the pane says why it is empty.', '<b>Tab Workset Structure</b>: read-only, from the authoring tool.'] },
  ],
  side: { must: ['Four tabs: Elements, Spatial Structure, Systems, Workset Structure', 'Group counts on every node', 'Three-state dot per node (hidden, visible, partly)', 'Toolbar: show, hide, lock, isolate, expand, collapse, filter', 'Select a node selects in every view; root selects all', 'Virtualised for 100 000 elements', 'Keyboard: arrows move, Space toggles the dot, Enter selects'],
    motion: [['Expand', 'at once'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> BIM workspace left dock.</span><span><b>Data:</b> engine spatial structure, IfcRelAssignsToGroup (systems), worksets from properties.</span><span><b>Frames:</b> 0:15:14, 0:14:41.</span>' } });

// ---------------------------------------------------------------- BM14 Selection Sets and Find Elements
const ruleDlg = dlg('Create Selection Set', `${fldR('Path', sel('Selection Sets / Construction Sequence'))}${fldR('Name', '<span class="sel" style="min-width:200px">Slab L2</span>')}${fldR('Description', '<span class="sel" style="min-width:200px">Slabs on level 2</span>')}<b>Rules</b><div class="rule">${sel('Inclusive')}${sel('Category')}${sel('Slabs')}</div><div class="rule">${sel('Intersect')}${sel('Buildings')}${sel('Level 2')}</div><div class="rule">${sel('Inclusive')}${sel('Property')}${sel('LoadBearing')}${sel('Equal')}<span class="sel">True</span></div><div class="acts">${btn('New Rule')}<span style="flex:1"></span>${btn('OK', 'primary')}${btn('Cancel')}</div><p class="c7-note">1 element matches · smart set: it re-sorts after a model update when you press Update.</p>`, 460);
const findDlg = dlg('Find Elements', `${fldR('Source', sel('Entire Project'))}${fldR('Category', sel('All'))}<div class="rule">${sel('Has Property')}${sel('Name')}${sel('Contains')}<span class="sel">Column</span></div><div class="acts">${btn('New Search')}${btn('Find', 'primary')}${btn('Create Selection Set')}</div><table class="kv"><tr><th colspan="2">8 found</th></tr>${ELS.filter(e => e[1] === 'IfcColumn').slice(0, 4).map(e => `<tr><td>${e[2]}</td><td>Level ${e[3]}</td></tr>`).join('')}</table>`, 420);
const manageDlg = dlg('Manage Selection Sets', `<div class="acts">${['New Selection Set', 'New Selection Set Folder', 'Edit', 'Delete', 'Copy', 'Paste'].map(x => btn(x)).join('')}</div><div class="rule"><span class="sel" style="min-width:220px">Search</span><label><input type="checkbox"> Allow Moving</label></div>${tbl(['Selection set', 'Element Count'], SETS.map(s => [s[0], s[1] * 3]), [300, 100])}`, 520);
parity({ file: 'BM14-selection-sets', code: 'BM14', tier: 'B2', name: 'Selection Sets pane, smart set rules, Manage window and Find Elements',
  ext: 'BM03 smart and manual sets drawn in the Model viewer; F12 "Auto-bind by name" word match',
  lives: '<b>BIM workspace</b> left dock tab <b>Selection Sets</b>; ribbon tabs Selection (Find Elements) and Selection Sets.',
  views: [shotB('b-f12-tiles', 'Today: no selection sets of any kind; F12 binds whole element groups by name words only.'),
    { id: 'after', label: 'Pane', inner: ws({ tab: 'Selection Sets', left: leftDock(setsTree(), 'Selection Sets'), mid: center(frame((e) => e[0] === 'S2' ? 'sel' : 'notstarted')) }), notes: ['<b>Click a set</b>: its elements are selected in every view; the count is in the row.', '<b>Lock</b>: the set cannot be edited or re-sorted. <b>Right dot</b>: green = up to date, amber = needs Update after a model change (ours: the reference does not document the dot).', '<b>App-made folders</b> (Check results, Clash Groups, Update Selection Sets) are filled by those tools and carry a gear icon.'] },
    { id: 'rules', label: 'Smart set', inner: ws({ tab: 'Selection Sets', left: leftDock(setsTree(), 'Selection Sets'), mid: center(frame((e) => e[0] === 'S2' ? 'sel' : 'ghost') + over(ruleDlg)) }), notes: ['<b>New Smart Set</b>: rules of mode Inclusive / Intersect / Exclude on Buildings, Category or a property condition; the count updates as rules change.', '<b>Update All / Update Selected</b>: smart sets re-sort by hand (auto refresh off).'] },
    { id: 'find', label: 'Find Elements', inner: ws({ tab: 'Selection', mid: center(frame((e) => e[1] === 'IfcColumn' ? 'sel' : 'ghost') + over(findDlg)) }), notes: ['<b>Selection > Find Elements</b>: source, category, property conditions; Find lists and selects the result; <b>Create Selection Set</b> saves it as a regular set.'] },
    { id: 'manage', label: 'Manage', inner: ws({ tab: 'Selection Sets', left: leftDock(setsTree(''), 'Selection Sets'), mid: center(over(manageDlg)) }), notes: ['<b>Manage Selection Sets</b>: new, folder, edit, delete, copy, paste, search; drag to move only with Allow Moving ticked.', '<b>Model update</b>: a folder "Update Selection Sets / Elements updated on [date]" holds Added elements, Elements missing in source and Elements with changed properties (frame 1:03:50).'] },
  ],
  side: { must: ['Tree: Structure > Selection Sets (N groups) > folders > sets with element counts', 'Dot, lock and status dot per row', 'Toolbar: new set, smart set, folder, templates, filter, manage, update, settings', 'Smart set rules with a live count', 'Manage window; Find Elements dialog', 'App-made folders: update, clash, checks', 'Excel import / export (B3)', 'Every change one undo step'],
    motion: [['Update All', 'progress in the status line'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> BIM workspace left dock.</span><span><b>Data:</b> sets stored in the project as rules or GlobalId lists (app/src/bim/sets.js).</span><span><b>Frames:</b> 0:23:35, 1:03:50, 0:09:30.</span>' } });

// ---------------------------------------------------------------- BM15 Custom Breakdowns, colour-coded views
const cbs = `<div class="pane tree">${ptoolRow(['newset', 'manage', 'templates'])}<ul class="tr"><li><b>Breakdown: Works by level</b><ul>${[['Level 1', '#0A7473', 7], ['Level 2', '#C98A2B', 7], ['Roof', '#2563EB', 1]].map(([n, c, k]) => `<li><i class="sw" style="background:${c};border-color:${c}"></i> ${n}<em>(${k})</em></li>`).join('')}</ul></li></ul><div class="rule">${btn('Edit Legend')}${sel('Group by Building Level')}</div></div>`;
parity({ file: 'BM15-breakdowns', code: 'BM15', tier: 'B2', name: 'Custom Breakdowns and the colour-coded views',
  ext: 'BM07 colour by status / float / zone / property in the Model viewer',
  lives: '<b>BIM workspace</b> left dock tab <b>Custom Breakdowns</b>; view tabs 3D Color Coded View and Orthographic Color Coded View.',
  views: [shotB('b-f12-3d', 'Today: elements are coloured only by 4D state at one date; no breakdown, no legend.'),
    { id: 'after', label: 'Colour coded', inner: ws({ tab: 'View', left: leftDock(cbs, 'Custom Breakdowns'), mid: center(frame((e) => e[3] === 1 ? 'done' : e[3] === 2 ? 'progress' : 'sel') + `<div class="ovl">${sel('Viewer Mode: Custom Breakdowns')} <label><input type="checkbox" checked> Show Only Colored Elements</label></div>`, '3D Color Coded View') }), notes: ['<b>New breakdown</b>: rules group by source, property (with substring), building level or property range; Generate fills the tree with counts.', '<b>Edit Legend</b>: change a colour; the colour-coded view repaints at once.', '<b>Viewer Mode</b>: Custom Breakdowns, Quantity Takeoffs or a classification.'] },
  ],
  side: { must: ['Breakdown tree with counts and colours', 'Rules: source, property (substring), level, property range', 'Discrete and gradient colour rules', 'Colour-coded perspective and ortho views with legend', 'Show only coloured elements', 'Templates (save, load)'],
    motion: [['Repaint', 'at once'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> left dock + centre view tabs.</span><span><b>Frame:</b> 0:35:36.</span>' } });

// ---------------------------------------------------------------- BM16 3D toolbar and viewport menu
const ctxMenu = `<div class="ctx" style="right:20px;top:14px"><div class="hd">Select</div><div>Entire Family</div><div>Entire Category</div><div>Previous / Next Selection</div><div>Invert Selection</div><div class="hd">Visibility</div><div>Show All / Hide All</div><div class="on">Isolate <span>▸ Selected</span></div><div>Isolate With Dim</div><div>Undo Visibility Change <span>Ctrl+Z</span></div><div class="hd">Appearance</div><div>Change Color</div><div>Change Opacity</div><div>Render Type</div><div class="hd">Viewport Options</div><div>Background &amp; Grid</div><div>Tooltip Options</div></div>`;
parity({ file: 'BM16-view-tools', code: 'BM16', tier: 'B1', name: '3D view toolbar in the reference order and the viewport right-click menu',
  ext: 'BM01 viewer toolbar and the F12 box view (orbit, zoom, keyboard orbit)',
  lives: '<b>BIM workspace</b> centre, under the view tabs; right-click in any 3D or ortho view.',
  views: [shotB('b-f12-3d', 'Today: orbit and zoom only; no toolbar, no select modes, no render modes, no context menu.'),
    { id: 'after', label: 'Toolbar', inner: ws({ mid: center(frame(pick('W11')) + `<div class="ovl" style="right:12px">${VIEW_TOOLS.map(t => t[0]).join(' · ')}</div>`) }), notes: ['<b>Selection Mode</b>: drag left-to-right takes elements fully inside; right-to-left takes anything touched; Ctrl adds, Alt removes.', '<b>Render Mode</b>: wireframe, shaded, shaded with edges; <b>Opacity</b> 10 to 100 %.', '<b>Predefined Views</b>: top, bottom, front, back, left, right, iso; also the view cube.'] },
    { id: 'menu', label: 'Right-click', inner: ws({ mid: center(frame((e) => e[0] === 'W11' ? 'sel' : 'ghost') + ctxMenu) }), notes: ['<b>Right-click</b>: four groups Select, Visibility, Appearance, Viewport Options as the reference; each change has its own undo.', '<b>Isolate With Dim</b>: the rest stays as wireframe or transparent at a chosen %.'] },
  ],
  side: { must: [VIEW_TOOLS.length + ' tools in reference order (toolbar note)', 'Window select inside / touching; new, add, intersect, subtract', 'Render mode and opacity', 'Predefined views and view cube', 'Right-click: Select, Visibility, Appearance, Viewport Options', 'Screenshot PNG / JPG with options (B2)', 'Keyboard for every tool'],
    motion: [['View change', 'eases 250 ms'], ['Reduce Motion', 'jumps']],
    where: '<span><b>Screen:</b> centre view.</span><span><b>Frames:</b> 0:16:15, 0:13:02 (toolbar row).</span>' } });

// ---------------------------------------------------------------- BM17 right dock
const propTabs = (on) => `<div class="mt" role="tablist">${['Properties', 'Favorite Properties', 'Relations', 'Sub-element Properties'].map(t => `<span role="tab" aria-selected="${t === on}">${t}</span>`).join('')}</div>`;
const selInfo = `<div class="pane props flat"><h5>Selection Info</h5><p style="margin:0">4 elements selected</p><div class="acts">${btn('Select Elements')}${btn('Select Structure')}</div><table class="kv"><tr><th colspan="2">By family</th></tr><tr><td>Concrete column 400x400</td><td>4</td></tr><tr><th colspan="2">By spatial</th></tr><tr><td>Level 2</td><td>4</td></tr><tr><th colspan="2">By selection set</th></tr><tr><td>Frame L2</td><td>4</td></tr></table></div>`;
const levelMap = `<div class="pane props flat"><h5>Level Map</h5><div class="rule">${sel('Building A')}${sel('Level 2')}</div><svg width="200" height="140" role="img" aria-label="Plan of level 2 with the camera"><rect x="10" y="10" width="180" height="120" fill="#F5F5F5" stroke="#737373"/>${[[14, 14], [176, 14], [14, 116], [176, 116]].map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="10" fill="#525252"/>`).join('')}<rect x="24" y="10" width="150" height="5" fill="#A3A3A3"/><circle cx="120" cy="90" r="6" fill="#2563EB"/><path d="M120 90 L150 70 L150 110 Z" fill="#2563EB" opacity=".25"/></svg><p class="c7-note">Drag the blue dot to move the camera, also through walls.</p></div>`;
parity({ file: 'BM17-right-dock', code: 'BM17', tier: 'B1', name: 'Right dock: Properties, Selection Info, Materials, Documents and Level Map',
  ext: 'BM02 properties pane (identity, property sets, quantities, linked activity)',
  lives: '<b>BIM workspace</b> right dock tabs.',
  views: [shotB('b-f12-tiles', 'Today: name and class only; ALICE derives box sizes; no property sets, no favourites, no relations.'),
    { id: 'after', label: 'Properties', inner: ws({ right: rightDock(`<div class="pane props flat">${propTabs('Properties')}${PROPS(el('C21')).replace('<div class="pane props">', '<div>')}</div>`), mid: center(frame(pick('C21'))) }), notes: ['<b>Right-click a property</b>: Add to Favorites (Sum, Avg), Select Elements With this Property, Select by Value, View Values, Copy Value (Avg, Min, Max, Sum), Create Selection Set or Add Rule.', '<b>Relations</b>: host and contained elements; <b>Sub-element Properties</b>: layers with thickness and material.'] },
    { id: 'info', label: 'Selection Info', inner: ws({ right: rightDock(selInfo, 'Selection Info'), mid: center(frame((e) => e[1] === 'IfcColumn' && e[3] === 2 ? 'sel' : 'notstarted')) }), notes: ['<b>Selection Info</b>: count and the selection by family, spatial, sets, systems, worksets, materials; Select Structure picks a whole group.'] },
    { id: 'map', label: 'Level Map', inner: ws({ right: rightDock(levelMap, 'Level Map') }), notes: ['<b>Level Map</b>: pick building and storey; the camera dot drives the 3D view; clashes can be shown on the plan.'] },
  ],
  side: { must: ['Four property tabs', 'Property right-click menu', 'Custom property with formula (B3)', 'Selection Info', 'Materials, Documents (B3)', 'Level Map with camera dot', 'Values edited here say they are lost on a model update; added properties survive'],
    motion: [['Tab change', 'at once'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> right dock.</span><span><b>Reference:</b> public help only (no frame shows the right dock).</span>' } });

// ---------------------------------------------------------------- BM18 Manage tab
const projInfo = dlg('Project Information', `<div class="mt" role="tablist">${['General', 'Project Information', 'Statistics', 'Cost'].map(t => `<span role="tab" aria-selected="${t === 'Statistics'}">${t}</span>`).join('')}</div><table class="kv"><tr><td>Sources</td><td>1 (Two-storey frame.ifc, IFC4)</td></tr><tr><td>Elements</td><td>15</td></tr><tr><td>Buildings / storeys</td><td>1 / 3</td></tr><tr><td>Categories / families</td><td>3 / 3</td></tr><tr><td>Selection sets</td><td>14</td></tr><tr><td>Schedules</td><td>1 (7 tasks)</td></tr></table>`, 380);
const moveDlg = dlg('Move to Building/Storey', `${fldR('Selected', '2 elements (Wall L2 south, Wall L2 west)')}${fldR('Building', sel('Building A'))}${fldR('Storey', sel('Level 2'))}<div class="acts">${btn('OK', 'primary')}${btn('Cancel')}</div><p class="c7-note">Auto Distribute Elements does this for the whole selection from each element's height.</p>`, 400);
parity({ file: 'BM18-manage', code: 'BM18', tier: 'B1', name: 'Manage tab: information, appearance, modify and spatial tools',
  ext: 'Project properties window of the app; BM03 auto-distribute story (BIM-023)',
  lives: '<b>BIM workspace</b> ribbon tab <b>Manage</b>.',
  views: [shotB('b-ribbon-assure', 'Today: no model-level information, colours, families or spatial editing.'),
    { id: 'after', label: 'Project Information', inner: ws({ mid: center(frame(all('notstarted')) + over(projInfo)) }), notes: ['<b>Project Information</b>: general, project fields, statistics of the model and schedule, cost totals.', '<b>Rename Project</b>: renames the version shown in the title.'] },
    { id: 'spatial', label: 'Spatial', inner: ws({ left: leftDock(beTree('Spatial Structure')), mid: center(frame((e) => e[1] === 'IfcWall' && e[3] === 2 ? 'sel' : 'ghost') + over(moveDlg)) }), notes: ['<b>Edit Spatial Structure</b>: create, rename or delete buildings and storeys; set storey elevation.', '<b>Move to Building/Storey, Move Above/Below Storey</b>: one undo step; the Building Explorer updates.', '<b>Element Colors</b>: reset to saved, default or source colours; <b>Texture Editor</b>: textures and mappings.'] },
  ],
  side: { must: ['Groups Information, Appearance, Modify, Spatial, Review, Report, Scripting in reference order', 'Project Information window with statistics', 'Element Colors with three resets', 'Sources, Families (rename, merge), Delete Elements, Set Relation, Systems (B3)', 'Spatial edits with undo', 'Edits are project data, never written back into the IFC file unless exported'],
    motion: [['Move', 'elements re-file at once'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> Manage tab.</span><span><b>Frames:</b> 0:15:14, 0:15:50, 0:16:15.</span>' } });

// ---------------------------------------------------------------- BM19 Schedule tab, Schedule Viewer, Schedule Animation
const taskEd = dlg('Task Editor', `${fldR('Name', '<span class="sel" style="min-width:200px">Slab L2 pour</span>')}${fldR('Task Type', sel('Regular Task'))}<div class="mt" role="tablist">${TASK_EDITOR_TABS.map(t => `<span role="tab" aria-selected="${t === 'Properties'}">${t}</span>`).join('')}</div><table class="kv"><tr><td>Duration</td><td>10 d</td></tr><tr><td>Element Count</td><td>1</td></tr><tr><td>Total Cost</td><td>£ 21,600</td></tr><tr><td>Constraint</td><td>As Soon As Possible</td></tr></table>`, 540);
const anim = `<div style="padding:2px 8px"><ul class="tr"><li><b>Two-storey frame plan</b><ul>${ACTS.slice(0, 2).map(a => `<li>${ic('activities', 14)}${a[0]} ${a[1]}</li>`).join('')}</ul></li></ul></div>`;
const viewerOvl = `<div class="ovl">Week 5, Month 2 · Completed Cost: £ 33,310 · Completed Percentage: 42.1 %</div>`;
const mgraph = `<svg width="560" height="200" role="img" aria-label="Methodology graph"><defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#C98A2B"/></marker></defs>${['Columns', 'Walls', 'Slab', 'Roof'].map((n, i) => `<g><rect x="${20 + i * 135}" y="78" width="110" height="44" rx="8" fill="#E6F2F1" stroke="#0A7473"/><text x="${75 + i * 135}" y="105" font-size="12" text-anchor="middle" font-family="Inter">${n}</text>${i ? `<path d="M${i * 135 - 5} 100 L${18 + i * 135} 100" stroke="#C98A2B" stroke-width="2" marker-end="url(#ar)"/>` : ''}</g>`).join('')}</svg>`;
parity({ file: 'BM19-schedule', code: 'BM19', tier: 'B1', name: 'Schedule tab, Schedule Editor, Schedule Viewer and Schedule Animation',
  ext: 'Solvarium Gantt, XER / XML / Excel import and schedule settings; F12 4D date slider; Model tab steps Zones, Methods, Generate (IS matrix)',
  lives: '<b>BIM workspace</b> ribbon tab <b>Schedule</b> (Zone Editor, Methodology Editor, Creation Template), bottom docks Schedule Editor and Schedule Animation, view tab Schedule Viewer.',
  views: [shotB('b-f12-3d', 'Today: the Gantt lives in the main app; F12 has a date slider; no schedule palette in a model view, no Schedule Viewer overlay.'),
    { id: 'after', label: 'Schedule Viewer', inner: ws({ tab: 'Schedule', mid: center(frame((e) => stOf(e[6], 3)) + viewerOvl, 'Schedule Viewer'), bottom: bottomDock('Schedule Editor', scheduleRows('A210'), 150) }), notes: ['<b>Select a task in the Schedule Editor</b>: its elements highlight in the view; select elements: their tasks highlight.', '<b>Schedule Viewer</b>: the overlay shows week, month, completed cost and completed % at the animation date.', '<b>Schedule Editor toolbar</b>: New Schedule, Edit, Delete, Duplicate, Export, Report, Import (XER, MPP / XML, Excel); New Task, New Relation, Creation Wizard, Task Editor, Task Report, Selection, Find In.'] },
    { id: 'anim', label: 'Animation', inner: ws({ tab: 'Schedule', mid: center(frame((e) => stOf(e[6], 4)) + viewerOvl, 'Schedule Viewer'), bottom: bottomDock('Schedule Animation', anim + play(4), 150) }), notes: ['<b>Schedule Animation</b>: Display Tasks, Selection, task tree; play, pause, step and speed (BM06).', '<b>Schedule Settings</b>: tabs ' + SCHEDULE_SETTINGS_TABS.join(', ') + ' (first day of week, project start and finish, lag calendar, constraint priority, default duration).'] },
    { id: 'task', label: 'Task Editor', inner: ws({ tab: 'Schedule', mid: center(frame((e) => e[0] === 'S2' ? 'sel' : 'ghost') + over(taskEd)), bottom: bottomDock('Schedule Editor', scheduleRows('A130'), 110) }), notes: ['<b>Task Editor</b>: tabs ' + TASK_EDITOR_TABS.join(', ') + '; edits go through the normal undo and CPM.', '<b>Task Report</b>: period, compare with, tabs ' + TASK_REPORT_TABS.join(', ') + ' with a chart (B3).'] },
    { id: 'method', label: 'Methodology', inner: ws({ tab: 'Schedule', mid: center(mgraph), bottom: bottomDock('Schedule Editor', ptool('Methodology Editor'), 90) }), notes: ['<b>Methodology Editor</b>: New Methodology, Edit, Delete, Duplicate; graph of work steps; Auto Arrange; Select Items picks the cost items.', '<b>Zone Editor</b>: New Zone, Rename, Delete, Duplicate, Select Items, Select Relations. <b>Creation Template</b> and the Creation Wizard build the schedule from sets (Model tab steps 2 to 4).'] },
  ],
  side: { must: ['Schedule tab: Zone Editor, Methodology Editor, Creation Template (frame 0:09:30)', 'Schedule Editor palette with its three toolbar rows', 'Task to elements both ways', 'Schedule Viewer overlay: week, month, completed cost, %', 'Schedule Animation pane', 'Task Editor nine tabs; Task Report (B3)', 'Every date from the engine (CPM); the model never changes dates'],
    motion: [['Play', 'one step per tick at the chosen speed'], ['Reduce Motion', 'steps, no fades']],
    where: '<span><b>Screen:</b> Schedule tab and bottom docks.</span><span><b>Engine:</b> the existing day-grid engine and ifcBind stateAt / fourD.</span><span><b>Frames:</b> 0:09:30, 0:11:14, 0:11:52, 0:24:55, 0:45:35, 0:46:50, 0:54:50.</span>' } });

// ---------------------------------------------------------------- BM20 Quantity Takeoff
const qtoP = `<div style="display:grid;grid-template-columns:200px 1fr;min-height:0"><ul class="tr" style="padding:4px 8px;border-right:1px solid var(--line)"><li><b>Takeoffs</b><ul><li class="on">${ic('table', 14)}Frame by level</li><li>${ic('table', 14)}Slabs by area</li></ul></li></ul><div>${tbl(['Structure', 'Count', 'Volume (Sum)', 'Area (Sum)'], [['Level 1', 7, '56.64 m³', '96.00 m²'], ['Level 2', 7, '56.64 m³', '96.00 m²'], ['Roof', 1, '38.40 m³', '96.00 m²'], ['<b>Total</b>', '<b>15</b>', '<b>151.68 m³</b>', '<b>288.00 m²</b>']], [160, 60, 110, 110])}</div></div>`;
parity({ file: 'BM20-quantity-takeoff', code: 'BM20', tier: 'B3', name: 'Quantity Takeoff palette, editor and reports',
  ext: 'BM08 quantities table; ALICE box volumes; the XLSX writer of io/',
  lives: '<b>BIM workspace</b> bottom dock <b>Quantity Takeoff</b>.',
  views: [shotB('b-f12-tiles', 'Today: no takeoff; only ALICE box volumes.'),
    { id: 'after', label: 'Takeoff', inner: ws({ mid: center(frame((e) => e[3] === 2 ? 'sel' : 'notstarted')), bottom: bottomDock('Quantity Takeoff', qtoP, 150) }), notes: ['<b>New</b>: scope (buildings, storeys, categories, families, sets), breakdown rules (building, level, category, family, material, property, range) and quantities (sum, count, discrete); Generate.', '<b>Click a row</b>: its elements are selected. <b>Export</b>: XLSX flat, breakdown or styled.'] },
    { id: 'editor', label: 'Editor', inner: ws({ mid: center(frame(all('ghost')) + over(dlg('Quantity Takeoff Editor', `${fldR('Name', '<span class="sel" style="min-width:200px">Frame by level</span>')}${fldR('Scope', sel('Categories: Columns, Walls, Slabs'))}<b>Breakdown rules</b><div class="rule">${sel('Building Level')}${btn('Move Up')}${btn('Remove')}</div><b>Quantities</b><div class="rule">${sel('Add Quantity: Volume (Sum)')}${sel('Add Count')}</div><label><input type="checkbox" checked> Enable Elements Multiposition</label><p class="c7-note">An element in two positions is counted twice when "Display Elements Distributed in Multiple Positions" is on.</p><div class="acts">${btn('Reset Tree')}${btn('Generate', 'primary')}</div>`, 460))) }), notes: ['<b>Generate</b>: the takeoff tab fills with the breakdown and quantities; Load refreshes it after a model update.', '<b>Templates</b>: save and reuse a takeoff on another project.'] },
  ],
  side: { must: ['Tree of takeoffs in folders; one tab per takeoff', 'Toolbar as the reference', 'Editor with scope, rules, quantities', 'Multi-position options with the double-count warning', 'XLSX reports, checked with an outside reader', 'Quantities from IfcElementQuantity first, geometry second, with the source shown'],
    motion: [['Generate', 'progress'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> bottom dock.</span><span><b>Frame:</b> 0:13:02.</span>' } });

// ---------------------------------------------------------------- BM21 Cost
const costTbl = tbl(['Cost item', 'Code', 'Elements', 'Unit', 'Rate', 'Cost'], [['Concrete columns', 'B1010', 8, 'm³', '£ 290', '£ 9,280'], ['Blockwork walls', 'B2010', 4, 'm²', '£ 42', '£ 2,430'], ['RC slabs', 'B1020', 3, 'm³', '£ 225', '£ 21,600']], [180, 70, 70, 50, 70, 90]);
parity({ file: 'BM21-cost', code: 'BM21', tier: 'B3', name: 'Cost tab, Cost Editor and Assigned Items',
  ext: 'BoQ items and unit rates (F186, gen/boq.js); BM08 5D strip',
  lives: '<b>BIM workspace</b> ribbon tab <b>Cost</b>; bottom docks <b>Cost Editor</b> and <b>Assigned Items</b>.',
  views: [shotB('b-f12-tiles', 'Today: BoQ items exist in F186 but are not linked to model elements.'),
    { id: 'after', label: 'Cost Editor', inner: ws({ tab: 'Cost', mid: center(frame((e) => e[1] === 'IfcSlab' ? 'sel' : 'notstarted')), bottom: bottomDock('Cost Editor', `<div class="mt" role="tablist">${['Classification Editor', 'Cost Item Definitions', 'Resources'].map((t, i) => `<span role="tab" aria-selected="${!i}">${t}</span>`).join('')}</div>${costTbl}`, 150) }), notes: ['<b>Auto Assign</b>: classification codes are matched to elements by rule; <b>Check Applicable Elements</b> puts the result in a selection-set folder.', '<b>Hide Assigned / Filter Applicable</b>: narrow the list to what is left.'] },
    { id: 'assigned', label: 'Assigned Items', inner: ws({ tab: 'Cost', mid: center(frame((e) => e[1] === 'IfcColumn' ? 'sel' : 'notstarted')), bottom: bottomDock('Assigned Items', costTbl, 150) }), notes: ['<b>New Cost Version</b>: a named version (for example "Auto-assigned 04-Nov"); edit, duplicate, export, import, report.', '<b>Select Elements</b>: the elements of a cost assignment; <b>Filter by Element Selection</b> works the other way.'] },
  ],
  side: { must: ['Cost tab commands (our fit: no public source)', 'Cost Editor three tabs and two toolbar rows', 'Assigned Items with cost versions', 'Element to cost item both ways', 'Totals feed the 5D strip and Task Report', 'Money in project currency; no hidden rounding'],
    motion: [['Auto Assign', 'progress'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> Cost tab, bottom docks.</span><span><b>Frames:</b> 0:10:10, 0:14:41, 1:02:20.</span>' } });

// ---------------------------------------------------------------- BM22 Clash palette
const clashJobs = tbl(['Name', 'Total', 'High', 'Medium', 'Low', 'New', 'Active', 'Solved'], [['Walls vs Columns', 2, 1, 1, 0, 1, 1, 0], ['Slabs vs Columns', 0, 0, 0, 0, 0, 0, 0]], [180, 50, 50, 60, 50, 50, 55, 55]);
const clashTools = ['Templates', 'New Job', 'Rename', 'Delete', 'Duplicate', '|', 'Update', 'Update All', 'Overview', 'Export', 'Clash Report', '|', 'Collapse All', 'Expand All', 'Filter', 'Clash View Mode', 'Options'];
parity({ file: 'BM22-clash', code: 'BM22', tier: 'B4', name: 'Clash Detection tab and palette: jobs, results, view mode, reports',
  ext: 'BM09 clash test drawn in the Model viewer',
  lives: '<b>BIM workspace</b> ribbon tab <b>Clash Detection</b> and bottom dock <b>Clash Detection</b>.',
  views: [shotB('b-f12-3d', 'Today: no clash test of any kind.'),
    { id: 'after', label: 'Jobs', inner: ws({ tab: 'Clash Detection', mid: center(frame((e) => ['W12', 'C11'].includes(e[0]) ? 'late' : 'ghost')), bottom: bottomDock('Clash Detection', `<div class="ptb"><div>${clashTools.map(x => x === '|' ? '<i class="tsep" style="height:14px"></i>' : `<span class="pc">${x}</span>`).join('')}</div></div>${clashJobs}`, 150) }), notes: ['<b>New Job</b>: left and right groups (selection, sources, systems, sets, worksets), type hard, hard conservative, clearance, duplicate or containment, tolerance; Run.', '<b>Double-click a clash</b>: Clash View Mode shows the pair, the rest hidden or dimmed.', '<b>Update All</b>: re-runs; earlier clashes become Active or Solved.'] },
  ],
  side: { must: ['Job list columns as the reference', 'Palette toolbar as the reference', 'Five job types and tolerance', 'Statuses and priorities; custom statuses', 'Group, filter, details, viewpoint', 'PDF / HTML report; BCF export'],
    motion: [['Fit to clash', 'eases 250 ms'], ['Reduce Motion', 'jumps']],
    where: '<span><b>Stage:</b> B4 (owner Q4).</span><span><b>Reference:</b> public help only (no frame).</span>' } });

// ---------------------------------------------------------------- BM23 BCF Manager
const importDlg = dlg('Import Issues', `<p>The selection contains selection set folders. Create an issue for each selection set inside the folders?</p><p class="c7-note">No = one issue per selected folder.</p><div class="acts"><span style="flex:1"></span>${btn('Yes', 'primary')}${btn('No')}${btn('Cancel')}</div>`, 420);
parity({ file: 'BM23-bcf', code: 'BM23', tier: 'B4', name: 'BCF Manager and Import Issues',
  ext: 'BM09 BCF export of clashes',
  lives: '<b>BIM workspace</b> Manage > Review > <b>BCF Manager</b>; bottom dock BCF Manager.',
  views: [shotB('b-f12-3d', 'Today: no issues on the model.'),
    { id: 'after', label: 'Import Issues', inner: ws({ tab: 'Manage', left: leftDock(setsTree('Groups of works'), 'Selection Sets'), mid: center(frame(all('ghost')) + over(importDlg)), bottom: bottomDock('BCF Manager', tbl(['Issue', 'Status', 'Elements', 'Viewpoint'], [['Walls L2 not started', 'Open', 2, 'yes'], ['Slab L2 late', 'Open', 1, 'yes']], [260, 80, 80, 80]), 120) }), notes: ['<b>Drag a set onto the BCF Manager</b> or <b>Import Issues</b>: one issue per set or per folder, with a viewpoint and the GlobalIds.', '<b>Export BCF 2.1</b>: issues open in other BIM tools; import reads them back.'] },
  ],
  side: { must: ['BCF Manager palette with issues list', 'Import Issues from set folders (dialog as drawn)', 'Viewpoint per issue', 'BCF 2.1 import and export, checked with an outside reader', 'No server: file exchange only until owner Q3'],
    motion: [['Open issue', 'camera eases to the viewpoint'], ['Reduce Motion', 'jumps']],
    where: '<span><b>Stage:</b> B4.</span><span><b>Frame:</b> 0:57:00.</span>' } });

// ---------------------------------------------------------------- BM24 reports, console, add-ins
const consoleP = `<div style="display:grid;grid-template-columns:200px 1fr;min-height:0"><ul class="tr" style="padding:4px 8px;border-right:1px solid var(--line)"><li><b>Local Scripts</b><ul><li>Add total cost to elements</li><li class="on">Monthly look-ahead sets</li><li>Interval activity sets</li></ul></li></ul><pre class="c7-mono" style="margin:0;padding:6px 8px;font-size:11px;background:#FAFAFA;white-space:pre-wrap">// BIM console (sandboxed)
for (const m of months(project.schedule)) sets.folder('Look-ahead').add(m.name, m.elements);
<span style="color:#15803D">Script executed successfully.</span></pre></div>`;
parity({ file: 'BM24-reports-console-addins', code: 'BM24', tier: 'B3', name: 'Reports (the Power BI command), API Console and the Add-ins tab',
  ext: 'Reports, Dashboard and DCMA 14 (built); Skedy agent in Assist; the app Add-ins tab and community add-ins',
  lives: 'Manage > Report and Scripting; ribbon tab <b>Add-ins</b>; bottom dock <b>Console</b>.',
  views: [shotB('b-ribbon-assure', 'Today: reports and checks exist in the app but read no model data; no model console.'),
    { id: 'after', label: 'Console', inner: ws({ tab: 'Add-ins', left: leftDock(setsTree('Levels'), 'Selection Sets'), bottom: bottomDock('Console', consoleP, 150) }), notes: ['<b>Execute</b>: runs the script in a sandbox with read access to model, sets and schedule; writes go through undo; Output shows the result.', '<b>Power BI</b> (Manage > Report): publishes the report data (schedule analysis, DCMA 14, look-ahead, clash) as Solvarium Dashboard pages and an export file for outside BI tools.', '<b>Add-ins</b>: Import Properties from Excel, IFC Model Checker, Property Checker (IDS 1.0); Unreal, GAEB and Portfolio are stage B5 (Q8).'] },
    { id: 'checker', label: 'Property Checker', inner: ws({ tab: 'Add-ins', mid: center(frame((e) => e[1] === 'IfcWall' ? 'late' : 'done') + over(dlg('Property Checker', `${fldR('Rules', sel('Site handover IDS 1.0'))}${tbl(['Rule', 'Passed', 'Failed'], [['Walls have FireRating', 0, 4], ['Slabs have LoadBearing', 3, 0]], [220, 70, 70])}<div class="acts">${btn('Run', 'primary')}${btn('Create Selection Sets')}</div><p class="c7-note">Failed elements go to the folder "Check Applicable Elements Results".</p>`, 440))) }), notes: ['<b>Run</b>: every IDS rule is checked; failed elements turn red and land in a selection-set folder.', '<b>Import Properties from Excel</b>: writes properties from a rule sheet and makes smart sets of the touched elements.'] },
  ],
  side: { must: ['Power BI command in Manage > Report, mapped to our Reports / Dashboard', 'API Console: scripts list, editor, Execute, Output', 'Scripts run sandboxed; no network', 'Add-ins tab groups as drawn', 'B5 add-ins drawn, disabled'],
    motion: [['Execute', 'progress'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> Manage tab, Add-ins tab, bottom dock.</span><span><b>Frames:</b> 0:56:15, 1:05:20.</span>' } });

// ---------------------------------------------------------------- BM25 settings, online, export
const unitsDlg = dlg('Units', tbl(['Quantity', 'Unit', 'Decimals'], [['Length', 'm', 2], ['Area', 'm²', 2], ['Volume', 'm³', 2], ['Mass', 'kg', 0]], [140, 80, 80]) + `<div class="rule">${sel('Metric')}</div>`, 360);
parity({ file: 'BM25-settings-online', code: 'BM25', tier: 'B1', name: 'Settings tab, Online tab and Export to IFC',
  ext: 'App settings; the server project store with versions and users (server/)',
  lives: 'Ribbon tabs <b>Settings</b> and <b>Online</b>; File > Export to IFC.',
  views: [shotB('b-ribbon-assure', 'Today: app settings have no viewport or unit settings for models; server versions hold no model data.'),
    { id: 'after', label: 'Settings', inner: ws({ tab: 'Settings', mid: center(frame(all('notstarted')) + over(unitsDlg)) }), notes: ['<b>Units</b>: metric or imperial per quantity, decimals; every pane and report follows.', '<b>General / Viewport Settings</b>: select sub-elements on selection, background, selection colour, tooltip.'] },
    { id: 'online', label: 'Online', inner: ws({ tab: 'Online', mid: center(`<div class="empty" style="background:#fff"><b style="color:var(--ink)">Not connected</b>Commit Changes, Get Latest, Revisions History and Manage Users use the project server (owner question Q3). Nothing is sent until it is set up.</div>`) }), notes: ['<b>Commit Changes / Get Latest / Revisions History / Manage Users</b>: the project server store (owner Q3); without a server the tab shows "Not connected" and sends nothing.', '<b>Export to IFC</b>: all, selected or visible elements; split by source, category or set (B3).'] },
  ],
  side: { must: ['Settings tab: General, Viewport, Units', 'Online tab: the server project store; visible "not connected" state', 'Export to IFC with filter and split (B3)', 'No data leaves the machine without the owner\'s server'],
    motion: [['Save settings', 'at once'], ['Reduce Motion', 'same']],
    where: '<span><b>Screen:</b> Settings and Online tabs.</span><span><b>Frame:</b> 0:29:00 (File).</span>' } });

K.BOARDS.sort((a, b) => a.code.localeCompare(b.code));

// ---------------------------------------------------------------- cover, index, canvas.json
const S = K.STORIES, B = K.BOARDS, cnt = (s) => S.filter(x => x.st === s).length;
const STG = { B1: 'B1 workspace shell, viewer, Building Explorer, properties, linking, 4D, Model tab (first build)', B2: 'B2 sets, sections, colour by', B3: 'B3 quantities, 5D, federated', B4: 'B4 clash and BCF' };
write(R + '/Main.dc.html', K.page('IFC / BIM 3D canvas', `<div class="cvr" style="height:1100px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">B1 IN BUILD</span>version 2 · reference parity · 4 Nov 2026</span><h1>IFC / BIM 3D: view the model, link it to the schedule, play it in 4D</h1></div><p class="lead">Every 3D and BIM capability the reference model-based scheduling product shows, mapped in docs/requirements/ifc-bim-3d.coverage.md against the CadCraft project and Solvarium today; PRD docs/requirements/ifc-bim-3d.prd.md. Layout follows the reference: element tree left, 3D in the middle, properties right, schedule strip below, toolbar on top with the app's full-colour icons. Before = real screenshots of the app (F12 IFC 4D tab, Assure ribbon). Sample: one synthetic two-storey frame (15 elements, 7 activities). Clean room: no vendor text, logos or images.</p>
<div class="stl"><div><b>${B.length}</b><span>boards</span></div><div><b>${S.length}</b><span>stories</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new ${cnt('new')} + partial ${cnt('partial')}</span></div></div>
<div class="two"><div class="blk"><h2>Boards by stage</h2><ul>${Object.keys(STG).map(k => `<li><b>${STG[k]}</b>: ${B.filter(b => b.tier === k).map(b => b.code).join(', ')}</li>`).join('')}</ul></div><div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: the app has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says <b>Exists</b> where and what is <b>Missing</b></li><li>Dark note = behaviour: <b>trigger</b> then result</li><li>Pills: <span class="stat built">Built</span> <span class="stat partial">Partial</span> <span class="stat new">New</span></li><li><b>Before</b> = real screenshot of localhost:33033 (4 Nov 2026)</li></ul></div></div>
<div class="blk"><h2>Workflow</h2><ul><li>Open model (BM01) → tree and properties (BM02) → sets (BM03) → link to activities (BM05) → 4D playback (BM06) → colour by (BM07)</li><li>Then: sections and measure (BM04), quantities and 5D (BM08), federated models and versions (BM10), clash (BM09)</li><li>Entry points: Model tab steps 1, 2 and 7 (BM11); Export (F12) IFC 4D tab stays</li><li>Reference parity (BM12 to BM25): workspace shell and ten-tab ribbon (BM12), Building Explorer (BM13), Selection Sets (BM14), breakdowns (BM15), 3D toolbar (BM16), right dock (BM17), Manage (BM18), Schedule (BM19), takeoff (BM20), cost (BM21), clash (BM22), BCF (BM23), console and add-ins (BM24), settings and online (BM25)</li></ul></div>
<div class="blk"><h2>Open for the owner</h2><ul><li>Q1 and Q2 answered (go, 4 Nov): CadCraft engine pinned, B1 first</li><li>Q3 where model files live · Q4 clash in scope · Q5 BIM edition flag · Q6 pre-1.0 engine</li><li>Q7 BIM workspace as its own screen or a top tab · Q8 region / vendor add-ins (B5) · Q9 icons: same place, name and meaning in our own set, never the reference's artwork</li></ul></div></div>`, 'renderVals() { return {}; }', 1640, 1100));
const IH = 260 + S.length * 40 + cnt('partial') * 30;
write(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${S.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<div class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</div>` : ''}</td><td><span class="stat ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${B.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, gx = 80, hOf = (b) => 1600 + (REFS ? RHOF(b.code) : 0);
const boards = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1100, title: 'Cover: IFC / BIM 3D' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' } };
let y0 = 300 + Math.max(1100, IH) + 200;
for (let i = 0; i < B.length; i += 4) { const row = B.slice(i, i + 4), rh = Math.max(...row.map(hOf)); row.forEach((b, j) => { boards[b.file] = { x: j * (Wb + gx), y: y0, w: Wb, h: hOf(b), title: b.title, is_interactive: true }; }); y0 += rh + 120; }
const notes = { 'n-start': { x: 0, y: 0, text: 'IFC / BIM 3D canvas: start here (stages B1 to B5; reference parity BM12 to BM25; B1 in build)', kind: 'title1', maxW: 3 * Wb + 2 * gx } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'Solvarium IFC / BIM 3D: viewer, linking and 4D', launch: { view: 'canvas' }, pages: [], boards, order: Object.keys(boards), notes, designSystems: [] }));
console.log(Object.keys(boards).length + ' boards, ' + S.length + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
