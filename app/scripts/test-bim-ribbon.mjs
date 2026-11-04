// BIM workspace ribbon list (F187, docs/roadmap/ifc-bim-3d.md step 3, board BM12): the ten reference tabs in order, every command with an
// icon from our own coloured set and a matrix row that exists in docs/requirements/ifc-bim-3d.coverage.md, stages known, the canvas reads
// the same list, and the stored / imported layout is cleaned field by field. Node only (fast gate).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BIM_RIBBON, APP_MENU, DOCKS, VIEW_TABS, VIEW_TOOLS, allCommands, cleanLayout, DEFAULT_LAYOUT } from '../src/workspace/logic/bimRibbon.js';
import { P6_ICONS } from '../src/workspace/logic/p6Icons.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

ok(BIM_RIBBON.map(t => t[0]).join() === 'Manage,Selection,Clash Detection,Cost,Schedule,View,Settings,Online,Add-ins,Selection Sets', 'ten tabs in the reference order');
const cmds = allCommands();
ok(cmds.length === 96, 'every command of every tab: ' + cmds.length + ' (96 drawn on BM12)');
const badIcon = [...cmds.map(c => c[3]), ...VIEW_TOOLS.map(t => t[1])].filter(i => !P6_ICONS[i]);
ok(!badIcon.length, 'every icon is in our coloured set (owner Q9)' + (badIcon.length ? ': ' + badIcon.join() : ''));
const STAGES = ['built', 'B1', 'B2', 'B3', 'B4', 'B5'];
ok(cmds.every(c => STAGES.includes(c[5])) && VIEW_TOOLS.every(t => STAGES.includes(t[2])) && DOCKS.every(d => STAGES.includes(d[3])), 'every stage is built or B1..B5');
let matrix = '';
try { matrix = fs.readFileSync(ROOT + 'docs/requirements/ifc-bim-3d.coverage.md', 'utf8'); } catch { /* sparse checkout without docs */ }
const rows = new Set([...matrix.matchAll(/^\| (BIM-\d{3}) \|/gm)].map(m => m[1]));
if (rows.size) { const miss = [...new Set([...cmds.map(c => c[4]), ...DOCKS.map(d => d[2])])].filter(r => !rows.has(r)); ok(!miss.length, 'every command and dock names a matrix row' + (miss.length ? ': ' + miss.join() : '')); }
else console.log('  skip matrix rows (docs/ not checked out)');
ok(BIM_RIBBON.every(([, gs]) => { const l = gs.flatMap(g => g[1].map(c => c[0])); return new Set(l).size === l.length; }), 'no command twice in one tab');
ok(BIM_RIBBON.find(t => t[0] === 'Schedule')[1].flatMap(g => g[1].map(c => c[0])).join() === 'Zone Editor,Methodology Editor,Creation Template', 'Schedule tab as the frame at 0:09:30');
ok(cmds.filter(c => c[5] === 'built').map(c => c[2]).join() === 'Project Information,Rename Project,Element Colors,Texture Editor,Edit Spatial Structure,Move to Building/Storey,Move Above/Below Storey,Find Elements,Select Previous,Select Next,Invert Selection,By Type,By Color,Entire Family,Entire Category,Copy GUIDs,Copy Source IDs,AI Assistant,Zone Editor,Methodology Editor,Perspective,Ortho,Schedule,Perspective Color Coded,Ortho Color Coded,Level Map,Assignment,Baseline Schedule,Enable Sectioning,Splitting Planes,Windows,Export Layout,Import Layout,Reset Layout,General Settings,Viewport Settings,Units,New Selection Set,New Smart Set,New Folder,Manage Selection Sets,Update All,Update Selected', 'built: Information, Find Elements and Settings (step 4), View > Workspace (step 3), View > Schedule viewer (step 6), Perspective / Ortho, the Selection tab, the Selection Sets tab and the colour-coded views, sectioning, Element Colors and the Texture Editor, View > Level Map, Assignment and Baseline Schedule, Manage > Spatial, Schedule > Zone Editor and Methodology Editor, Selection > AI Assistant (B2)');
ok(APP_MENU.length === 11 && APP_MENU.includes('Exchange') && VIEW_TABS.length === 5, 'File menu 11 entries, 5 view tabs');
ok(['left', 'right', 'bottom'].every(s => DOCKS.some(d => d[1] === s)), 'docks on the left, right and bottom');
ok(['Walk Mode', 'Animation Viewpoint', 'Animation Scene'].every(l => VIEW_TOOLS.find(t => t[0] === l)[2] === 'built'), 'Walk Mode (BIM-005), Animation Viewpoint and Animation Scene (BIM-062) are built (B2)');
ok(DOCKS.filter(d => d[3] === 'built').map(d => d[0]).join() === 'Building Explorer,Selection Sets,Custom Breakdowns,Properties,Selection Info,Level Map,Schedule Editor,Schedule Animation', 'built docks: Building Explorer, Selection Sets and Custom Breakdowns (B2), Properties, Selection Info and Level Map (B2) (step 4), Schedule Editor (step 5 links), Schedule Animation (step 6)');

// layout: a file is a trust boundary
const bad = cleanLayout({ tab: 'Hack', view: 3, left: 'Properties', right: '<img>', bottom: 'Console', show: { left: false, right: 'no' } });
ok(bad.tab === 'Manage' && bad.view === DEFAULT_LAYOUT.view && bad.left === 'Building Explorer' && bad.right === 'Properties' && bad.bottom === 'Console', 'unknown or wrong-side names fall back to the default');
ok(bad.show.left === false && bad.show.right === true && bad.show.bottom === true, 'show keeps booleans only');
ok(JSON.stringify(cleanLayout(null)) === JSON.stringify(cleanLayout(DEFAULT_LAYOUT)), 'nothing stored = the default layout');

// the canvas reads the same list
const canvas = fs.existsSync(ROOT + 'docs/design/ifc3d-canvas/ribbon.mjs') ? fs.readFileSync(ROOT + 'docs/design/ifc3d-canvas/ribbon.mjs', 'utf8') : null;
if (canvas !== null) ok(/app\/src\/workspace\/logic\/bimRibbon\.js/.test(canvas), 'the canvas ribbon re-exports the app list (one source)');

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
