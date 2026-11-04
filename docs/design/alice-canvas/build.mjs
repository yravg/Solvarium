// Writes the ALICE canvas v2 into project/: one board per ALICE screen, matched in function, labels, order and states (sources:
// the ALICE training videos and brochures, notes kept outside the repo; docs/roadmap/alice-parity.md G1-G30), drawn in the uiux A2
// Ledger direction (dense tool: 32 px rows, hairlines, radius 4 / 6, a toolbar row with a count and kbd hints, one accent;
// yravgUIUX docs/roadmap/pro-templates.md "A2 – Ledger"). ALICE's brand and visual skin are not copied; Solvarium tokens and chrome.
// Recipe Matrix workbooks also round-trip through GridCraft (F182, docs/roadmap/gridcraft-link.md). After only (skill default).
// Chrome slices: real :33033 chrome (docs/design/dash-canvas capture, 2026-11-04). Sample project: Harbour Office Block, synthetic.
// Run: node build.mjs && node render.mjs
import { writeFileSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import * as K from './kit.mjs';
const { nw, pt, sn, flow, chrome, STORIES, BOARDS } = K;
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));
const board = (o) => K.board(R, writeFileSync, { tier: 'CORE', ...o });

// ---------------------------------------------------------------- A2 Ledger, on the Solvarium neutral skin with the teal accent
const CSS = String.raw`
/* ---- ALICE boards (A2 Ledger) */
.lg{--acc:#0A7473;--acc-soft:#EEF7F6;--ok:#15803D;--warn:#B45309;--bad:#B91C1C;font:13px/1.4 Inter,system-ui,sans-serif;color:#0A0A0A;display:flex;flex-direction:column;gap:12px}
.lg *{box-sizing:border-box}
.lg code,.lg .mono{font-family:"JetBrains Mono",ui-monospace,Consolas,monospace;font-size:12px}
.lgw{border:1px solid #D4D4D4;border-radius:6px;background:#fff;display:flex;flex-direction:column;min-width:0}
.lgh{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #E5E5E5}
.lgh h3{margin:0;font-size:15px;font-weight:600;white-space:nowrap}.lgh .sub{color:#737373;font-size:12px}
.lgtb{min-height:32px;display:flex;align-items:center;gap:8px;padding:2px 12px;border-bottom:1px solid #E5E5E5;font-size:12px;color:#525252;flex-wrap:wrap}
.lgtb .sp{flex:1}.lgtb b{color:#0A0A0A;font-weight:600}
kbd{font:500 10.5px/1 "JetBrains Mono",ui-monospace,monospace;padding:3px 5px;border:1px solid #D4D4D4;border-bottom-width:2px;border-radius:4px;background:#FAFAFA;color:#404040}
.lgb{height:28px;padding:0 10px;border:1px solid #D4D4D4;border-radius:4px;background:#fff;font:500 12.5px Inter,system-ui,sans-serif;color:#0A0A0A;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.lgb.pri{background:var(--acc);border-color:var(--acc);color:#fff}
.lgb.dan{color:var(--bad);border-color:#F1C4C4}
.lgb[aria-disabled=true]{opacity:.45}
.lgt{width:100%;border-collapse:collapse;font-size:12.5px}
.lgt th{height:30px;text-align:left;font-weight:600;font-size:11.5px;color:#525252;border-bottom:1px solid #D4D4D4;padding:0 8px;white-space:nowrap;background:#FAFAFA}
.lgt td{height:32px;border-bottom:1px solid #EDEDED;padding:0 8px;white-space:nowrap}
.lgt tr.sel td{background:var(--acc-soft)}
.lgt .n{text-align:right;font-variant-numeric:tabular-nums}
.lgtabs{display:flex;gap:0;border-bottom:1px solid #E5E5E5;padding:0 8px;flex-wrap:wrap}
.lgtabs span{height:34px;display:flex;align-items:center;gap:6px;padding:0 10px;font:600 11px/1 Inter,system-ui,sans-serif;letter-spacing:.06em;color:#737373;border-bottom:2px solid transparent}
.lgtabs span.on{color:#0A0A0A;border-bottom-color:var(--acc)}
.lgtabs i{width:7px;height:7px;border-radius:50%;display:inline-block}.lgtabs i.y{background:#EAB308}.lgtabs i.r{background:var(--bad)}
.lgbody{padding:12px;display:flex;flex-direction:column;gap:10px}
.lgf{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:#525252;min-width:0}
.lgi{height:32px;border:1px solid #D4D4D4;border-radius:4px;padding:0 9px;display:flex;align-items:center;background:#fff;color:#0A0A0A;font-size:12.5px;gap:6px;white-space:nowrap;overflow:hidden}
.lgi.ph{color:#A3A3A3}.lgi.dd::after{content:"";margin-left:auto;border:4px solid transparent;border-top-color:#737373;margin-top:4px}
.lrow{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}.lrow>.lgf{flex:1}
.lg2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start}
.lg3{display:grid;grid-template-columns:220px minmax(0,1fr) 280px;gap:12px;align-items:start}
.tag{font:600 10.5px/1 Inter,system-ui,sans-serif;padding:4px 7px;border-radius:4px;border:1px solid #E5E5E5;background:#F5F5F5;color:#404040;white-space:nowrap}
.tag.c{background:#ECF8F0;border-color:#BBE3C8;color:#166534}.tag.t{background:#F3E8FF;border-color:#DDC7F5;color:#6B21A8}.tag.d{background:#FEF3C7;border-color:#F3D27A;color:#92400E}
.tag.r{background:#FDECEC;border-color:#F5C2C2;color:#B91C1C}.tag.w{background:#FEF3C7;border-color:#F3D27A;color:#92400E}
.ico{font:700 11px/1 Inter;display:inline-flex;width:16px;height:16px;border-radius:50%;align-items:center;justify-content:center}
.ico.w{background:#FEF3C7;color:#92400E}.ico.r{background:#FDECEC;color:#B91C1C}
.tog{width:30px;height:16px;border-radius:99px;background:#D4D4D4;position:relative;display:inline-block;flex:none}.tog::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff}
.tog.on{background:var(--acc)}.tog.on::after{left:16px}.tog.off{opacity:.45}
.ltl{display:flex;align-items:center;gap:6px;font-size:12px}
.chipv{display:inline-flex;border:1px solid #D4D4D4;border-radius:4px;overflow:hidden;font-size:11.5px}.chipv span{padding:4px 7px}.chipv span+span{border-left:1px solid #D4D4D4;color:var(--acc);font-variant-numeric:tabular-nums;font-family:"JetBrains Mono",ui-monospace,monospace}
.lchips{display:flex;gap:6px;flex-wrap:wrap}
.lres{display:grid;grid-template-columns:minmax(0,1fr) 300px;border:1px solid #D4D4D4;border-radius:6px;overflow:hidden}
.lresv{padding:10px 10px 0;min-height:120px;border-right:1px solid #E5E5E5;font:13px "JetBrains Mono",ui-monospace,monospace;display:flex;flex-direction:column;justify-content:space-between}
.lresv b{display:block;text-align:center;padding:8px;background:#FAFAFA;border-top:1px solid #E5E5E5;margin:0 -10px;font:600 18px Inter}.lresv b small{display:block;font:400 11px Inter;color:#737373}
.lresv.err b{background:#FDECEC;color:var(--bad)}
.graph{position:relative;height:420px;background:#FAFAFA;background-image:radial-gradient(#E5E5E5 1px,transparent 1px);background-size:16px 16px;overflow:hidden}
.gn{position:absolute;width:150px;border:1px solid #D4D4D4;border-radius:6px;background:#fff;padding:6px 8px;font-size:11.5px;display:flex;flex-direction:column;gap:3px}
.gn b{font-size:12px}.gn .cr{color:#737373}.gn .ic{display:flex;gap:8px;color:#525252;font:11px "JetBrains Mono",monospace}.gn .du{display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}
.gn .sdot{width:7px;height:7px;border-radius:50%;background:#2563EB}.gn .sdot.y{background:#EAB308}.gn .sdot.r{background:var(--bad)}
.gn.lterm{width:170px;flex-direction:row;align-items:center;justify-content:center;gap:6px;background:#EFF6FF;border-color:#BFDBFE;font-weight:600}
.gn.link{background:#ECF8F0;border-color:#BBE3C8}.gn.err{border-color:var(--bad)}.gn.err .du{color:var(--bad);font-weight:700}
.gn.selg{outline:2px solid var(--acc);outline-offset:1px}
.glab{position:absolute;font:600 10.5px "JetBrains Mono",monospace;background:#fff;border:1px solid #D4D4D4;border-radius:4px;padding:2px 5px}
.glab.w{border-color:#EAB308;background:#FEF9C3}
.dlg{border:1px solid #D4D4D4;border-radius:6px;background:#fff;box-shadow:0 12px 32px -12px rgba(0,0,0,.25);display:flex;flex-direction:column}
.lsteps{display:flex;gap:0;padding:10px 12px;border-bottom:1px solid #E5E5E5;font-size:12px}
.lsteps span{display:flex;align-items:center;gap:6px;color:#737373;flex:1}.lsteps span i{width:20px;height:20px;border-radius:50%;border:1px solid #D4D4D4;display:inline-flex;align-items:center;justify-content:center;font:600 11px Inter;font-style:normal}
.lsteps span.on{color:#0A0A0A;font-weight:600}.lsteps span.on i{background:var(--acc);border-color:var(--acc);color:#fff}.lsteps span.dn i{background:#ECF8F0;border-color:#BBE3C8;color:#166534}
.ldrop{border:1px dashed #A3A3A3;border-radius:6px;padding:28px;text-align:center;color:#525252;background:#FAFAFA}
.ltree{display:flex;flex-direction:column;font-size:12.5px}.ltree div{height:30px;display:flex;align-items:center;gap:8px;border-bottom:1px solid #F0F0F0}
.cb{width:14px;height:14px;border:1px solid #A3A3A3;border-radius:3px;display:inline-block;flex:none;position:relative;background:#fff}
.cb.on{background:var(--acc);border-color:var(--acc)}.cb.on::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.cb.mid{background:var(--acc);border-color:var(--acc)}.cb.mid::after{content:"";position:absolute;left:3px;top:6px;width:6px;height:2px;background:#fff}
.okl,.wrl,.erl{padding:8px 10px;border-radius:4px;font-size:12.5px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.okl{background:#ECF8F0;border:1px solid #BBE3C8;color:#14532D}.wrl{background:#FEF3C7;border:1px solid #F3D27A;color:#713F12}.erl{background:#FDECEC;border:1px solid #F5C2C2;color:#7F1D1D}
.xl{border-collapse:collapse;font:11.5px/1.2 "JetBrains Mono",ui-monospace,Consolas,monospace;width:100%}
.xl th{background:#F2F2F2;border:1px solid #D4D4D4;padding:3px 5px;font-weight:600;text-align:left;color:#404040;white-space:nowrap}
.xl td{border:1px solid #E0E0E0;padding:3px 5px;white-space:nowrap}.xl .rh{background:#F7F7F7;color:#737373;text-align:right;width:24px}
.xl th.y{background:#FEF9C3}.xl th.o{background:#FFEDD5}.xl td.chg{background:#DCF5E5;outline:1px solid #16A34A}.xl td.g{background:#EDEDED}
.vp{position:relative;height:300px;background:#F5F5F4;border-radius:0 0 6px 6px;overflow:hidden}
.blk3{position:absolute;border:1px solid #A8A29E;background:#E7E5E4}.blk3.y{background:#FDE68A;border-color:#CA8A04}.blk3.s{outline:2px solid var(--acc)}
.ldot{position:absolute;width:12px;height:12px;border-radius:50%;background:#2563EB;border:2px solid #fff;box-shadow:0 0 0 1px #2563EB}.ldot.sdot{background:#EAB308;box-shadow:0 0 0 1px #CA8A04}
.lbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.lgfoot{min-height:28px;display:flex;align-items:center;padding:2px 12px;border-top:1px solid #E5E5E5;font-size:12px;color:#737373;gap:8px;flex-wrap:wrap}
.mut{color:#737373}
`;
const base = readFileSync(R + '/alice.css', 'utf8').split('/* ---- ALICE boards')[0];
writeFileSync(R + '/alice.css', base.trimEnd() + '\n' + CSS);

// ---------------------------------------------------------------- small parts
const B = (t, k = '', dis) => `<button type="button" class="lgb${k ? ' ' + k : ''}"${dis ? ' aria-disabled="true"' : ''}>${t}</button>`;
const F = (l, v, k = '') => `<div class="lgf"><span>${l}</span><span class="lgi ${k}">${v}</span></div>`;
const T = (h, rows, o = {}) => `<table class="lgt"><thead><tr>${h.map((x, i) => `<th${o.n && o.n.includes(i) ? ' class="n"' : ''}>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r, j) => `<tr${o.sel && o.sel.includes(j) ? ' class="sel"' : ''}>${r.map((c, i) => `<td${o.n && o.n.includes(i) ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const tb = (left, keys = ['↑↓', '↵', 'esc'], right = '') => `<div class="lgtb">${left}<span class="sp"></span>${right}${keys.map(k => `<kbd>${k}</kbd>`).join('')}</div>`;
const tabs = (list, on, dots = {}) => `<div class="lgtabs" role="tablist">${list.map(t => `<span role="tab" aria-selected="${t === on}" class="${t === on ? 'on' : ''}">${t}${dots[t] ? `<i class="${dots[t]}"></i>` : ''}</span>`).join('')}</div>`;
const W = (head, inner, foot = '') => `<section class="lgw">${head}${inner}${foot}</section>`;
const H = (title, sub = '', right = '') => `<div class="lgh"><h3>${title}</h3>${sub ? `<span class="sub">${sub}</span>` : ''}<span style="flex:1"></span>${right}</div>`;
const tog = (l, on, dis) => `<span class="ltl"><span class="tog${on ? ' on' : ''}${dis ? ' off' : ''}" role="switch" aria-checked="${on}" aria-label="${l}"></span>${l}</span>`;
const cv = (k, v) => `<span class="chipv"><span>${k}</span><span>${v}</span></span>`;
const cb = (s = '') => `<span class="cb ${s}" aria-hidden="true"></span>`;
const typeTag = (t) => `<span class="tag ${t === 'Construction' ? 'c' : t === 'Temporary' ? 't' : 'd'}">${t}</span>`;
const lock = (what) => `<div class="lock" role="status"><b>Read only</b> — you are a viewer on this project. ${what}</div>`;
const greyed = (h) => h.replace(/class="lgb( pri| dan)?"/g, 'class="lgb" aria-disabled="true"');
const L = (...n) => flow(...n.map(sn));

// ---------------------------------------------------------------- the one sample project (synthetic): Harbour Office Block
const PROJ = 'Harbour Office Block';
const RECIPES = [['Columns', 6, 304, '1 plan', 'Construction', '08-Jul-2026 @ 13:33', 'w'], ['Slabs', 5, 20, '1 plan', 'Construction', '08-Jul-2026 @ 13:33', 'w'], ['Core Walls', 6, 80, '1 plan', 'Temporary', '08-Jul-2026 @ 13:35', ''], ['Foundations', 6, 420, '1 plan', 'Construction', '08-Jul-2026 @ 13:35', ''], ['Fit-out', 10, 0, '0 plans', 'Demolition', '08-Jul-2026 @ 13:35', 'r']];
const recRows = (sel) => RECIPES.map(([n, t, e, u, ty, d, s], i) => [cb(sel.includes(i) ? 'on' : ''), `<a href="#r" style="color:var(--acc)">${n}</a>`, s === 'w' ? '<span class="ico w" title="1 Warning">!</span>' : s === 'r' ? '<span class="ico r" title="Incomplete">!</span>' : '', t, e, u, typeTag(ty), d, B('Copy') + ' ' + B('Delete', 'dan')]);
const recHead = [cb('mid'), 'Name', '', 'Tasks', 'Elements', 'Used By', 'Type', 'Last Update', ''];

// ================================================================ A01 Project Recipes · Recipe List (BEST: Recipe Matrix)
const A01list = (sel) => W(H('Project Recipes', 'Edit and assign the Recipes available to all plans for this project. Recipes describe the steps and resources required to build an element.'),
  tb(`<b>Selected ${sel.length} from 5 Recipes</b>${B('Export to Excel file', '', !sel.length)}${nw(B('Edit in GridCraft'), 'display:inline-flex')}<span class="lgi ph" style="height:28px;width:150px">Filter</span><span class="lgi" style="height:28px;width:44px">0</span>–<span class="lgi ph" style="height:28px;width:64px">Max El</span>`, ['↑↓', 'space', '↵'], `${B('+ New Recipe', 'pri')}${B('Import Excel file')}`) + T(recHead, recRows(sel), { n: [3, 4], sel }),
  `<div class="lgfoot"><span class="ico r">!</span> Incomplete: not assigned to elements · <span class="ico w">!</span> Warning: exact link type (FaS, SaS, FaF, SaF) or a continuity check</div>`);
const A01empty = W(H('Project Recipes', 'Edit and assign the Recipes available to all plans for this project.'), tb('<b>0 Recipes</b>', ['↵'], `${B('+ New Recipe', 'pri')}${B('Import Excel file')}`) + `<div class="lgbody"><div class="ldrop"><b>No recipes yet.</b><br>Import a Recipe Matrix (.xlsx, .csv) or create a recipe. The schedule keeps working as it is.</div><div class="lbar">${B('Give every task a crew range')}${B('Durations from production rates')}<span class="mut" style="font-size:12px">Solvarium extras: they work on any schedule without recipes</span></div></div>`);
board({
  file: 'A01-recipe-list', code: 'A01', name: 'Project Recipes: the Recipe List', ext: 'F185 Recipes window, tab Recipes (windows/F185Window.jsx, f185-list)', lives: '<b>Schedule ribbon · Method · Recipes</b> (new cluster) and the palette ("recipe matrix"); F185 stays where it is.',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg">${pt(A01list([0, 2, 3]), 'F185 list: name, type, operations, used by, status, Copy, Delete (9a6ea47d1)', 'select column, Elements, Last Update, Filter with element range, Export of the selected rows')}</div>`, [L('<b>Tick rows</b> then <b>Export to Excel file</b>: only those recipes go into <code>recipes-matrix-export_&lt;n&gt;.xlsx</code> (sheets Recipes and Resource pool).', '<b>Click a name</b> to open its graph (A03); <b>Copy</b> makes "Columns (copy)"; <b>Delete</b> asks first and is one undo step.', '<b>Hover a status icon</b>: red = Incomplete (not assigned to elements), amber = Warning, with the operation named.')]) },
    { id: 'empty', label: 'Empty', html: chrome(`<div class="lg">${A01empty}</div>`, [L('<b>No recipes</b>: Import Excel file opens Import Recipes (A02); nothing in the schedule changes.', 'The two Solvarium extras stay offered on a plain schedule.')]) },
    { id: 'locked', label: 'Locked', html: chrome(`<div class="lg">${lock('Recipes and status read; Import, Copy, Delete and New are greyed.')}${greyed(A01list([]))}</div>`, [L('<b>Viewer</b>: list, status and the graph open read-only.', 'Export for a viewer follows the project download setting.')]) },
  ],
  side: {
    must: ['Title, subtitle, + New Recipe, Import Excel file', 'Toolbar: "Selected N from M Recipes", Export to Excel file (greyed with no selection), Edit in GridCraft, Filter, 0 – Max El', 'Columns: select, Name, status, Tasks, Elements, Used By, Type, Last Update, Copy, Delete', 'Type badge Construction / Temporary / Demolition', 'Red Incomplete, amber Warning with the cause on hover', '32 px rows, numbers right-aligned'],
    motion: [['Row select', 'tint 120 ms ease-out'], ['Delete', 'row collapses 160 ms after confirm'], ['Reduce Motion', 'instant']],
    stories: [['G23', 'built', 'Recipe status, Used by, Copy, Delete (9a6ea47d1)'], ['A01-1', 'partial', 'Recipe List table as in ALICE', 'F185 list with status and Copy / Delete', 'select column, Elements, Last Update, Filter + element range'], ['G22', 'built', 'Export of selected recipes, selective import'], ['A01-2', 'new', 'Schedule ribbon Method cluster and Edit in GridCraft']],
    where: '<span><b>Window:</b> F185 · Recipes.</span><span><b>Code:</b> <code>alice/recipeEdit.js</code>, <code>recipeMatrix.js</code> exportRecipeMatrix.</span>',
  },
});

// ================================================================ A02 Import Recipes dialog (3 steps)
const steps = (n) => `<div class="lsteps">${['Upload Excel File', 'Select Recipes', 'Finish and Reload'].map((s, i) => `<span class="${i + 1 === n ? 'on' : i + 1 < n ? 'dn' : ''}"><i>${i + 1 < n ? '✓' : i + 1}</i>${s}</span>`).join('')}</div>`;
const dlg = (n, body, foot) => `<div class="dlg" style="width:720px;margin:0 auto">${H('Import Recipes')}${steps(n)}<div class="lgbody">${body}</div><div class="lgtb" style="border-top:1px solid #E5E5E5;border-bottom:0;height:44px"><span class="sp"></span>${foot}</div></div>`;
const tree = `<div class="ltree"><div>${cb('mid')}<b>All Recipes</b></div><div style="padding-left:20px">${cb('on')}New Recipes <span class="tag">1</span></div><div style="padding-left:40px">${cb('on')}Stair Cores</div><div style="padding-left:20px">${cb('mid')}Existing Recipes <span class="tag">5</span></div><div style="padding-left:40px">${cb('on')}Slabs <span class="mut">· Pour Concrete: max crews 2 → 3</span></div>${['Columns', 'Core Walls', 'Foundations', 'Fit-out'].map(r => `<div style="padding-left:40px">${cb()}${r}</div>`).join('')}</div>`;
const A02s1 = dlg(1, `<a href="#t" style="color:var(--acc)">Click here for Recipe Matrix instructions and latest template.</a><div class="ldrop" style="padding:48px">Click or drag excel file to this area to upload.<br><span class="mut">.xlsx or .csv · sheets Recipes and Resource pool</span></div>`, B('Cancel'));
const A02s2 = dlg(2, `<span>Choose which recipes from <b>harbour-recipes.xlsx</b> you want to import to your project</span><div class="wrl">For resources that already exist in your project, the new data will override the existing.</div>${tree}`, `${B('Cancel')}${B('Back')}${B('Import Recipes', 'pri')}`);
const A02s3 = dlg(3, `<div class="okl">The Excel file <b>harbour-recipes.xlsx</b> has been imported successfully.</div>${nw(T(['Change', 'Count'], [['Recipes added', '1'], ['Recipes updated', '1'], ['Operations', '+5'], ['Resources updated', '4']], { n: [1] }))}<span class="mut" style="font-size:12px">Solvarium needs no reload: the import is one commit; Undo restores it.</span>`, B('OK', 'pri'));
const A02err = dlg(1, `<div class="erl"><b>Not imported.</b> Sheet Recipes, row 5, column E (Precedence): <code>3XS</code> is not a link type. Use FS, SS, FF, SF, FaS, SaS, FaF, SaF with an optional lag in hours (<code>3FS+24.0</code>).</div><div class="ldrop">Click or drag excel file to this area to upload.</div>`, `${B('Cancel')}${B('Open in GridCraft', 'pri')}`);
board({
  file: 'A02-import-recipes', code: 'A02', name: 'Import Recipes: upload, select, finish', ext: 'F185 Import Recipe Matrix with selective import (G22), File · Open routing (<code>io/readSchedule.js</code>)', lives: '<b>Recipes · Import Excel file</b>; also <b>File · Open</b> on a Recipe Matrix book, and <b>Use as Recipe Matrix</b> from GridCraft (A06).',
  views: [
    { id: 'upload', label: 'Upload', html: chrome(`<div class="lg">${pt(A02s1, 'Import Recipe Matrix button and File · Open (G1)', 'the three-step dialog with drop zone and template link')}</div>`, [L('<b>Drop a .xlsx or .csv</b> on the zone or click to pick; the header decides it is a Recipe Matrix (three header versions, trimmed).', '<b>Click the template link</b>: downloads the empty Recipe Matrix with both sheets.')]) },
    { id: 'select', label: 'Needs input', html: chrome(`<div class="lg">${pt(A02s2, 'selective import: tick recipes, New vs Existing by name (G22)', 'tri-state tree and the override note')}</div>`, [L('<b>Tick recipes</b>: the tree is tri-state; changed Existing recipes show the change; Import Recipes stays greyed until one is ticked.', '<b>Existing Recipes</b> replace that recipe\'s content; resources with the same name are overwritten.')]) },
    { id: 'done', label: 'Finish', html: chrome(`<div class="lg">${A02s3}</div>`, [L('<b>OK</b> closes; the import is one commit with one undo step (NEW: a summary of what changed).', 'Crew calendars and workweeks are not in the book; they stay as set (A07).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${A02err}</div>`, [L('<b>A bad cell</b> stops the import with sheet, row, column and the allowed values; nothing is half imported.', '<b>Open in GridCraft</b> opens the book to fix it (A06).')]) },
  ],
  side: {
    must: ['Three steps: Upload Excel File, Select Recipes, Finish and Reload', 'Template link and drop zone', 'Tree All / New / Existing with tri-state boxes; changes shown per Existing recipe', 'Override note for existing resources', 'Import Recipes greyed until one is ticked', 'Error names sheet, row, column and allowed values'],
    motion: [['Step change', 'content slides 12 px, 160 ms ease-out'], ['Reduce Motion', 'cross-fade only']],
    stories: [['G1', 'built', 'Recipe Matrix import (a2cb1c7e2)'], ['G22', 'built', 'Selective import by name'], ['A02-1', 'partial', 'Three-step Import Recipes dialog', 'F185 Import with recipe ticks', 'step header, drop zone, tri-state tree, override note'], ['A02-2', 'new', 'Import summary (added, updated, operations, resources)']],
    where: '<span><b>Window:</b> F185 · Import (dialog over the Recipes window).</span><span><b>Code:</b> <code>recipeMatrix.js</code> parseRecipeMatrix, recipeWorkbook, csvRows.</span>',
  },
});

// ================================================================ A03 Recipe editor graph
const N = (x, y, name, crew, crews, eq, dur, st = '', k = '') => `<div class="gn ${k}" style="left:${x}px;top:${y}px"><b>${name}</b><span class="cr">${crew}</span><span class="ic"><span>C ${crews}</span>${eq}</span><span class="du"><span class="sdot ${st}"></span>${dur}</span></div>`;
const term = (x, y, t) => `<div class="gn lterm" style="left:${x}px;top:${y}px"><span class="sdot"></span>${t}</div>`;
const lab = (x, y, t, w = '') => `<span class="glab ${w}" style="left:${x}px;top:${y}px">${t}</span>`;
const edges = (p) => `<svg width="1040" height="420" style="position:absolute;inset:0" aria-hidden="true"><defs><marker id="ar" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L6 3L0 6z" fill="#64748B"/></marker></defs>${p.map(d => `<path d="${d}" fill="none" stroke="#64748B" stroke-width="1.4" marker-end="url(#ar)"/>`).join('')}</svg>`;
const graph = (mode) => `<div class="graph">${edges(['M520 50V78', 'M445 120H300V168', 'M595 120H715V168', 'M300 232V260', 'M715 232V260', 'M375 296H643', 'M300 324V354', 'M720 324V354'])}
${term(435, 16, 'Previous Elements')}${N(445, 80, 'Form Slab', 'Carpenters', '1 - 3', '<span>E 1</span>', '16.00 - 48.00 hrs')}
${N(225, 168, 'Fix Rebar', 'Rebar Crew', '1 - 2', '', '16.00 - 32.00 hrs')}<div class="gn link" style="left:640px;top:168px"><b>Columns / Erect</b><span class="cr">Recipe Link</span><span class="du"><span class="sdot" style="background:#16A34A"></span>FS 0</span></div>
${N(225, 260, 'Pour Concrete', 'Concrete Crew', '1 - 2', '<span>E 2</span><span>M 1</span>', mode === 'err' ? 'DURATION ERROR' : '10.00 hrs', mode === 'err' ? 'r' : 'y', mode === 'err' ? 'err' : 'selg')}
${N(645, 260, 'Strip Formwork', 'Carpenters', '1 - 1', '<span>M 1</span>', '8.00 hrs')}
${term(215, 356, 'Next Elements')}<div class="gn" style="left:645px;top:356px;border-style:dashed"><b>LOE Formwork in use</b><span class="du">0 - ∞ hrs · M 1</span></div>
${lab(340, 108, 'FS 0')}${lab(640, 108, 'FS 0')}${lab(384, 236, 'FS 0')}${lab(486, 284, 'SS 24')}${lab(722, 238, 'FaS 0 ⚠', 'w')}${lab(384, 330, 'FS 0')}</div>`;
const A03view = (mode) => W(H('Recipe Name', '', `<span class="lgi" style="width:200px">Slabs</span><span class="lgi ph" style="width:240px">Notes · description</span>`),
  tb(`<span class="lgi dd" style="height:26px;width:130px">Construction</span><span class="tag">Incoming ×</span><span class="tag">Outgoing ×</span>${B('Connect Task')}${B('Auto Layout')}${B('+ Create Task', 'pri')}<span class="mut">5 tasks · 6 links</span>`, ['+', '−', 'del'], '<span class="lgi" style="height:26px;width:60px">100%</span>') + graph(mode) + nw(`<div class="lgfoot">Recipe Link node (green) = an External link to another recipe · LOE node (dashed) = level of effort spanning tasks</div>`));
board({
  file: 'A03-recipe-graph', code: 'A03', name: 'Recipe editor: the task graph', ext: 'F185 recipe graph and operations table (G3, recipeEdit.js)', lives: '<b>Recipes · click a recipe</b> (opens in the F185 window, full width).',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg">${pt(A03view(''), 'F185 recipe graph with Previous / Next nodes, ops table edits (9a6ea47d1)', 'drag-to-link, label editing, Auto Layout, Incoming / Outgoing filters, zoom')}</div>`, [L('<b>Drag from a task edge</b> to another task: a link FS 0 appears; <b>click the label</b> to pick FS SS FF SF FaS SaS FaF SaF and type the lag in calendar hours.', '<b>Exact types</b> show ⚠: read as FS / SS / FF / SF flagged exact (G28, owner decision).', '<b>Double-click a task</b> to open its card (A04); the yellow dot on Pour Concrete is the continuity mark (A05).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${A03view('err')}<div class="erl"><b>DURATION ERROR</b> on Pour Concrete: <code>el.$.Aera/50</code> uses a name the elements do not have.</div></div>`, [L('<b>A task whose duration cannot be computed</b> turns red with DURATION ERROR; Apply to schedule is greyed until it is fixed.', 'The recipe gets the red Incomplete status in the list (A01).')]) },
  ],
  side: {
    must: ['Recipe Name, Notes, Phase (Construction / Demolition / Temporary)', 'Toolbar: Incoming × / Outgoing ×, Connect Task, Auto Layout, + Create Task, zoom', 'Previous Elements and Next Elements nodes', 'Task node: name, crew, crew range, equipment / material counts, hours, status dot', 'Link label type + lag; ⚠ on exact types', 'Recipe Link (green) and LOE (dashed) nodes'],
    motion: [['Drag link', 'line follows the pointer; snaps on a node 120 ms'], ['Auto Layout', 'nodes move 180 ms ease-out'], ['Reduce Motion', 'nodes jump']],
    stories: [['G3', 'built', 'Recipe graph with Previous / Next nodes'], ['A03-1', 'partial', 'Editable graph as in ALICE', 'graph drawn from the ops table in F185', 'drag-to-link, label edit, Auto Layout, filters, zoom'], ['A03-2', 'new', 'Recipe Link and LOE nodes from External links'], ['G28', 'partial', 'Exact link types', 'read as SS / FF flagged exact (recipeMatrix.js)', 'zero gap in the engine (owner)']],
    where: '<span><b>Window:</b> F185 · recipe.</span><span><b>Code:</b> <code>recipeMatrix.parsePrecedence</code>, <code>recipeEdit.js</code>.</span>',
  },
});

// ================================================================ A04 Task card: Assigned Resources (INFO .. RATES)
const TT = ['INFO', 'LABOR', 'EQUIPMENT', 'CRANES', 'MATERIALS', 'RATES', 'DURATION'];
const card = (on, body, dots = {}) => `<div class="dlg" style="width:860px">${H('Assigned Resources', 'Pour Concrete · Slabs', B('Minimize'))}${tabs(TT, on, dots)}<div class="lgbody">${body}</div><div class="lgfoot"><span style="flex:1"></span>${B('⚙ ▾')}</div></div>`;
const sel = (v) => `<span class="lgi dd" style="height:28px">${v}</span>`;
const tLabor = `<b style="font-size:12px">Assigned Crew</b><div class="lrow">${F('Subcontractor', 'Concrete Company', 'dd')}${F('Type', 'Concrete Crew', 'dd')}${F('Min', '1')}${F('Max', '2')}</div>`;
const tEquip = `${B('+ Assign Equipment')}${T(['Type', 'Qty Required', 'Selected Element Parameters', ''], [[sel('Concrete pump'), sel('num_crews'), cv('el.num_elements', '1 - 22'), B('×', 'dan')], [sel('Concrete truck'), sel('2'), '', B('×', 'dan')]])}<span class="ltl">${cb()}Does this operation require a Movable Crane?</span>`;
const tCrane = `${B('Assign Crane')}${T(['Type', ''], [[sel('Tower crane TC1'), B('×', 'dan')]])}<div class="erl">No locations specified for this crane.</div>`;
const tMat = `${B('+ Assign Material')}${T(['Material', 'Action', 'Qty Required'], [[sel('Concrete C32'), sel('Requires'), sel('el.volume')], [sel('Formwork shutters'), sel('Supplies'), sel('1')]])}`;
const tRates = `${B('+ Assign PR')}<b style="font-size:12px">Assigned Production Rates</b>${T(['Name', 'Qty / Hr', ''], [[sel('Concrete pour'), '25.00', B('×', 'dan')]], { n: [1] })}`;
const tInfo = `<div class="lrow">${F('Operation Name', 'Pour Concrete')}${F('Number', '3')}${F('Precedence', '2FS')}</div><span class="mut" style="font-size:12px">Precedence uses the Recipe Matrix grammar: number + type + lag in hours; ^ = previous element, $ = next element.</span>`;
const A04v = (on, body) => chrome(`<div class="lg">${pt(card(on, body, { DURATION: 'y', CRANES: 'r' }), 'per-operation edits in the F185 operations table: precedence, crews, formula, continuity, calendar; resources from the book', 'the tabbed card with LABOR / EQUIPMENT / CRANES / MATERIALS / RATES editing')}</div>`, [L(`<b>Click ${on}</b>: the tab shows only what this task uses; a red dot on a tab means something in it is incomplete (CRANES: no location).`, '<b>Type → New …</b> in a dropdown opens Project Resources (A07) on that tab and assigns the new item here.')]);
board({
  file: 'A04-task-resources', code: 'A04', name: 'Task card: Assigned Resources', ext: 'F185 operations table (crew min / max, formula, continuity, calendar); resource pool from the Recipe Matrix (G6)', lives: '<b>Recipes · recipe graph · double-click a task</b>.',
  views: [
    { id: 'labor', label: 'LABOR', html: A04v('LABOR', tLabor) },
    { id: 'equip', label: 'EQUIPMENT', html: A04v('EQUIPMENT', tEquip) },
    { id: 'crane', label: 'CRANES', html: A04v('CRANES', tCrane) },
    { id: 'mat', label: 'MATERIALS', html: A04v('MATERIALS', tMat) },
    { id: 'rates', label: 'RATES', html: A04v('RATES', tRates) },
    { id: 'info', label: 'INFO', html: A04v('INFO', tInfo) },
  ],
  side: {
    must: ['Tabs INFO, LABOR, EQUIPMENT, CRANES, MATERIALS, RATES, DURATION; dot on a tab with a problem', 'LABOR: Subcontractor, Type, Min, Max', 'EQUIPMENT: Type, Qty Required (number or equation), Movable Crane question', 'CRANES: Assign Crane, "No locations specified for this crane."', 'MATERIALS: Requires / Supplies with a qty formula', 'RATES: + Assign PR, rate with Qty / Hr'],
    motion: [['Tab', 'underline slides 140 ms'], ['Reduce Motion', 'underline jumps']],
    stories: [['G4', 'built', 'Min / max crews per operation'], ['G6', 'built', 'Pool: crews, equipment, cranes, materials, rates'], ['G7', 'built', 'Materials Requires / Supplies'], ['A04-1', 'partial', 'Tabbed task card', 'F185 ops table edits', 'per-tab editing of equipment, cranes, materials, rates'], ['G21', 'partial', 'Crane locations and movable crane', 'fields kept on the resource', 'behaviour (no source)']],
    where: '<span><b>Window:</b> F185 · recipe · task card.</span><span><b>Code:</b> <code>recipeMatrix.js</code>, <code>materials.js</code>, <code>operations.js</code>.</span>',
  },
});

// ================================================================ A05 DURATION tab and Task Continuity (BEST)
const chart = (flat, err) => `<svg width="280" height="130" viewBox="0 0 280 130" role="img" aria-label="Hours against number of crews"><line x1="30" y1="10" x2="30" y2="110" stroke="#D4D4D4"/><line x1="30" y1="110" x2="270" y2="110" stroke="#D4D4D4"/><text x="2" y="14" font-size="9" fill="#737373">Hours</text><text x="220" y="124" font-size="9" fill="#737373">Num Crews</text><text x="34" y="124" font-size="9" fill="#737373">1</text><text x="262" y="124" font-size="9" fill="#737373">2</text>${err ? '<rect x="31" y="10" width="239" height="99" fill="#E5E5E5"/><text x="150" y="64" font-size="11" text-anchor="middle" fill="#525252">Invalid Duration Formula</text>' : flat ? '<line x1="30" y1="60" x2="270" y2="60" stroke="#0A7473" stroke-width="2"/>' : '<path d="M30 30L270 80" stroke="#0A7473" stroke-width="2" fill="none"/>'}</svg>`;
const dur = (f, val, sub, o = {}) => `<span style="font-size:11.5px;color:#525252">Task Duration</span><div class="lres"><div class="lresv${o.err ? ' err' : ''}">${f}<b>${val}<small>${sub}</small></b></div><div style="padding:8px">${chart(true, o.err)}</div></div>
<div class="lrow" style="align-items:center;gap:18px">${tog('Elastic Min', false, true)}${tog('Elastic Max', false, true)}${tog('Operation Continuity', !!o.cont)}<span style="flex:1"></span><div style="width:220px">${F('Calendar', o.cal || 'Override calendar', o.cal ? 'dd' : 'ph dd')}</div></div>
${o.warn || ''}<span style="font-size:11.5px;color:#525252">Selected Element Parameters</span><div class="lchips">${cv('el.lateral_surface_area', '141.32 - 2317.68 ft²')}${cv('el.num_elements', '1 - 22')}${cv('el.surface_area', '1505.18 - 19444.66 ft²')}${cv('el.volume', '894.93 - 11450.16 ft³')}</div>
<span style="font-size:11.5px;color:#525252">Resource Parameters</span><div class="lchips">${cv('num_crews', '1 - 2')}${cv('num_crew_size', '5')}${cv('mat.concrete', '894.93 - 11450.16')}${cv('eq.concrete_pump', '1.00')}${cv('pr.concrete_pour', '25')}</div>`;
const warnFit = `<div class="wrl"><b>Does not fit.</b> 10.00 h continuous, but the crew's Default Calendar has 8 h working days: this task cannot be placed in any day. ${B('Use Overtime Calendar (10 h)')}${B('Turn continuity off')}</div>`;
const A05ok = card('DURATION', dur('1*8', '8.00', 'duration hours', { cont: true }), { DURATION: 'y' });
const A05bad = card('DURATION', dur('10', '10.00', 'duration hours', { cont: true, warn: nw(warnFit) }), { DURATION: 'r' });
const A05fix = card('DURATION', dur('10', '10.00', 'duration hours', { cont: true, cal: 'Overtime Calendar' }), { DURATION: 'y' });
const A05err = card('DURATION', dur('mat.concrete / pr.pouring', '#VALUE', 'Invalid Duration Formula', { err: true }), { DURATION: 'r' });
const gridCol = nw(W(H('Activities grid · column Continuous', 'Solvarium, same flag'), T(['Activity', 'Dur', 'Continuous', 'Calendar'], [['Slabs L2-B · Pour Concrete', '2 d', `${cb('on')} <span class="tag r">10 h &gt; 8 h</span>`, 'Default'], ['Slabs L1-A · Pour Concrete', '1 d', cb('on'), 'Default']])));
const f69 = W(H('Interruptions (F69)', 'traditional, kept'), T(['Activity', 'Mode', 'Pieces'], [['Slabs L2-B · Pour Concrete', '<b>Continuous</b>', '1'], ['Fit-out L1', 'Restrict', '3']]));
board({
  file: 'A05-task-continuity', code: 'A05', name: 'Task Continuity: the DURATION tab', ext: 'F185 op Continuous and calendar (G9, G19); F69 Interruptions and engine <code>a.intr.continuous</code> (kept)', lives: '<b>Task card · DURATION</b>; <b>Schedule ribbon · Method · Continuity</b> opens F69; Activities grid column <b>Continuous</b>.',
  views: [
    { id: 'on', label: 'Continuity on', html: chrome(`<div class="lg">${pt(A05ok, 'continuity, formula and calendar per operation in the F185 ops table; continuityCheck (alice/operations.js)', 'this tab layout: result box, Hours vs Num Crews chart, parameter chips, yellow dots')}<div class="lg2">${gridCol}${f69}</div></div>`, [L('<b>Turn on Operation Continuity</b>: the task may not be split across non-working time; a yellow dot marks the DURATION tab and the node (A03).', '<b>One flag in three places</b>: this toggle, the grid column, F69. F69 keeps Interruptible and Restrict pieces.')]) },
    { id: 'nofit', label: 'Does not fit', html: chrome(`<div class="lg">${A05bad}</div>`, [L('<b>Type 10 h</b> with 8 h days: the warning says the task cannot be placed and offers two fixes; nothing changes until one is clicked.', 'The same check is a Validation row (Solvarium extras) and turns the recipe status amber (A01).')]) },
    { id: 'fixed', label: 'Override calendar', html: chrome(`<div class="lg">${A05fix}<div class="okl">Fits: Pour Concrete uses the Overtime Calendar (10 h) on this task only; the Concrete Crew keeps its Default Calendar elsewhere.</div></div>`, [L('<b>Pick Overtime Calendar</b> in Calendar: only this task changes; one commit, one undo step.', 'Premium hours (factor 1.5 from the workweek) are reported, not added to engine cost (stated shortcut).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${A05err}</div>`, [L('<b>A formula that does not evaluate</b> shows #VALUE and greys the chart with "Invalid Duration Formula".', '<b>Elastic Min / Elastic Max</b> are drawn greyed: no source explains them (G30).')]) },
  ],
  side: {
    must: ['Task Duration formula, result in duration hours, Hours vs Num Crews chart', 'Toggles Elastic Min, Elastic Max (greyed, no source), Operation Continuity', 'Calendar: Override calendar (Default / Night Shift / Overtime)', 'Selected Element Parameters and Resource Parameters chips with ranges', 'Yellow dot on DURATION and on the node; red when it cannot fit', 'Grid column Continuous and F69 write the same flag'],
    motion: [['Toggle', 'knob 140 ms ease-out'], ['Warning', 'slides in 160 ms'], ['Reduce Motion', 'instant']],
    stories: [['G9', 'built', 'Operation Continuity + too-long check (569d5895f)'], ['G19', 'built', 'Calendar override per operation'], ['G18', 'built', 'Formula language, #VALUE'], ['A05-1', 'partial', 'DURATION tab as in ALICE', 'formula, continuity, calendar edits in F185', 'result box, chart, parameter chips, yellow dots'], ['A05-2', 'new', 'Activities grid column Continuous and the two fixes'], ['G30', 'new', 'Elastic Min / Max (no source, drawn greyed)']],
    where: '<span><b>Traditional:</b> F69 (<code>windows/F69Window.jsx</code>).</span><span><b>ALICE:</b> <code>alice/operations.js</code> continuityCheck, setContinuity, setOperationCalendar.</span>',
  },
});

// ================================================================ A06 Recipe Matrix in GridCraft
const RH = ['Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'Subcontractor', 'Crew Type', 'Min. Crews', 'Max. Crews', 'Equipment type', 'Qty. Equipment'];
const RC = { 2: 'y', 4: 'y', 6: 'o', 7: 'o', 8: 'o' };
const RR = [['Slabs', 'Construction', 1, 'Form Slab', '^FS', 'Formwork Co', 'Carpenters', 1, 3, 'Concrete pump', 1], ['Slabs', 'Construction', 2, 'Fix Rebar', '1FS', 'Rebar Co', 'Rebar Crew', 1, 2, '', ''], ['Slabs', 'Construction', 3, 'Pour Concrete', '2FS', 'Concrete Company', 'Concrete Crew', 1, 2, 'Concrete pump;Concrete truck', 'num_crews;2'], ['Slabs', 'Construction', 4, 'Strip Formwork', '3SS+24.0,$FS', 'Formwork Co', 'Carpenters', 1, 1, '', '']];
const xl = (chg) => `<table class="xl"><thead><tr><th class="rh"></th>${RH.map((h, i) => `<th class="${RC[i] || ''}">${h}</th>`).join('')}</tr></thead><tbody>${RR.map((r, i) => `<tr><td class="rh">${i + 2}</td>${r.map((c, j) => `<td class="${chg && i === 2 && j === 8 ? 'chg' : c === '' ? 'g' : ''}">${chg && i === 2 && j === 8 ? 3 : c}</td>`).join('')}</tr>`).join('')}</tbody></table><span class="mut" style="font-size:11.5px">Columns continue: Crane type, Material, Action, Qty. Material Required, Production rate, ALICE duration (hours).</span>`;
const gc = (chg) => W(H('GridCraft', 'recipes-matrix-export_17.xlsx', `<span class="tag">Recipes</span><span class="tag">Resource pool</span>${chg ? '<span class="tag w">unsaved</span>' : ''}`), `<div style="padding:8px">${xl(chg)}</div>`);
const review = pt(W(H('GridCraft save · review'), `<div class="lgbody"><code style="color:#92400E">Recipes!I4  Max. Crews Required  2 → 3  (Slabs · Pour Concrete)</code><div class="lbar">${B('Accept', 'pri')}${B('Reject')}${B('Undo last accept')}</div></div>`), 'F182 reviewed save with cell diff, Accept / Reject / undo (gridcraftBridge.js)', 'recipe and operation named in the diff');
const useAs = nw(W(H('Accepted workbook'), `<div class="lgbody"><span>This workbook has the Recipe Matrix header.</span><div class="lbar">${B('Use as Recipe Matrix', 'pri')}${B('Download')}</div><span class="mut" style="font-size:12px">Opens Import Recipes at step 2 with Slabs ticked under Existing Recipes (A02).</span></div>`));
const POOLH = ['Subcontractor', 'Trade', 'Crew', 'Qty. Available', '$/ hour', '#people/crew', 'Equipment', 'Qty. Available', '$/ hour', 'Cranes', 'Radius (ft)', 'Move time (hrs)'];
const pool = W(H('GridCraft', 'sheet Resource pool'), `<div style="padding:8px"><table class="xl"><thead><tr><th class="rh"></th>${POOLH.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${[['Concrete Company', 'Concrete', 'Concrete Crew', 2, 80, 5, 'Concrete pump', 2, 140, 'Tower crane TC1', 160, 0], ['Formwork Co', 'Formwork', 'Carpenters', 3, 50, 3, 'Concrete truck', 4, 90, '', '', ''], ['Rebar Co', 'Rebar', 'Rebar Crew', 2, 55, 3, '', '', '', '', '', '']].map((r, i) => `<tr><td class="rh">${i + 2}</td>${r.map(c => `<td class="${c === '' ? 'g' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table><span class="mut" style="font-size:11.5px">Columns continue: Qty. Available, $/ hour, Material, Type, Qty. Available, $/ unit, Production rate, Qty/hr.</span></div>`);
board({
  file: 'A06-gridcraft-matrix', code: 'A06', name: 'Recipe Matrix in GridCraft: edit, review, import back', ext: 'F182 GridCraft window (?host=parent bridge, reviewed save) + F185 export and selective import', lives: '<b>Recipes · Edit in GridCraft</b>; <b>Plan ribbon · Project · GridCraft</b> (kept); back through <b>Use as Recipe Matrix</b>.',
  views: [
    { id: 'edit', label: 'Recipes sheet', html: chrome(`<div class="lg">${nw(gc(true))}${review}${useAs}</div>`, [L('<b>Edit in GridCraft</b> (A01) writes the selected recipes as the Recipe Matrix (both sheets, header colours kept: yellow keys, orange crew and duration, grey not applicable) and opens F182 with those bytes.', '<b>Save</b> in GridCraft becomes a pending diff; <b>Accept</b> keeps it in F182; the schedule is never edited silently.', '<b>Use as Recipe Matrix</b> shows only for a book that passes <code>isRecipeMatrix</code>; upstream GridCraft is not changed.')]) },
    { id: 'pool', label: 'Resource pool', html: chrome(`<div class="lg">${nw(pool)}</div>`, [L('<b>Switch to Resource pool</b>: side-by-side tables (crews, equipment, cranes, materials, rates); a row is not a relation.', 'Existing resources with the same name are overwritten on import (A02 note).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${gc(false)}<div class="erl"><b>Not a Recipe Matrix.</b> Sheet 1 has no "Operation name" or "Precedence" column. The workbook stays in GridCraft.</div></div>`, [L('<b>A book without the header</b>: the button is replaced by the reason.', 'Download still works.')]) },
    { id: 'locked', label: 'Not built', html: chrome(`<div class="lg"><div class="wrl">GridCraft is not built on this server (no gridcraft/index.html). Export to Excel file, edit in Excel, then Import Excel file.</div><div class="lbar">${greyed(B('Edit in GridCraft'))}${B('Export to Excel file')}${B('Import Excel file')}</div></div>`, [L('<b>No GridCraft build</b>: Edit in GridCraft is greyed with the reason; Export and Import keep working.', 'Same probe as F182 (gridcraft.build.json).')]) },
  ],
  side: {
    must: ['Edit in GridCraft opens the selected recipes as the full Recipe Matrix (17 columns + Resource pool)', 'Header colours as the template', 'Save = cell diff naming recipe and operation; Accept / Reject / undo', 'Use as Recipe Matrix only for a book with the header, into Import step 2', 'Excel export and import stay', 'Missing GridCraft: greyed with the reason'],
    motion: [['Open', 'F182 opens beside F185, 200 ms'], ['Diff', 'changed cell flashes once 600 ms'], ['Reduce Motion', 'no flash']],
    stories: [['A06-1', 'new', 'Edit in GridCraft from the Recipe List'], ['A06-2', 'partial', 'Reviewed save for a Recipe Matrix', 'F182 cell diff, Accept / Reject / undo', 'recipe and operation names in the diff'], ['A06-3', 'new', 'Use as Recipe Matrix into Import step 2'], ['G1', 'built', 'Round trip identical through export and import']],
    where: '<span><b>Host:</b> F182 props <code>{name, bytes}</code>; upstream untouched (CLAUDE.md GridCraft rules).</span><span><b>Code:</b> <code>exportRecipeMatrix</code>, <code>isRecipeMatrix</code>, <code>gridcraftBridge.js</code>.</span>',
  },
});

// ================================================================ A07 Project Resources
const RT = ['LABOR', 'EQUIPMENT', 'CRANES', 'MILESTONES', 'MATERIALS', 'RATES', 'WORKWEEKS'];
const pr = (on, body) => W(H('Project Resources', 'Create and Edit the resources available to all plans for this project.'), `<div class="lgtb"><span class="mut">Note: Changing these will not impact any schedules previously generated.</span></div>${tabs(RT, on)}<div class="lgbody">${body}</div>`);
const prLabor = `<div class="lbar">${B('Create Crew', 'pri')}${B('Create Subcontractor')}<span class="mut">3 Subcontractors</span></div>${['Concrete Company', 'Formwork Co'].map((s, i) => `<b style="font-size:12.5px">${s}</b>${tb(`<span class="tag">${i ? 1 : 2} Crews</span><span class="tag">Info</span>${B('+ Add Crew')}`, ['↑↓'])}${T(['Crew', '# Available', '$ / hr', 'Calendar', ''], i ? [['Carpenters', 3, '50.00', sel('1 Workweek'), B('⚙')]] : [['Concrete Crew', 2, '80.00', sel('1 Workweek'), B('⚙')], ['Pump Crew', 1, '65.00', sel('Night Shift'), B('⚙')]], { n: [1, 2] })}`).join('')}<span class="mut">1 Crew with Unassigned Subcontractors · Showing 2 of 3 · Show all</span>`;
const prEquip = `<div class="lrow">${F('Name', 'Equipment name', 'ph')}${F('Quantity', '∞', 'ph')}${F('Cost / Hr', '$', 'ph')}${B('Create Equipment', '', true)}</div>${tb('<b>2 Equipment</b>', ['↑↓'])}${T(['Equipment', 'Quantity', 'Cost / Hr'], [['Concrete pump', 2, '140.00'], ['Concrete truck', 4, '90.00']], { n: [1, 2] })}`;
const prCrane = `${B('+ Create Crane', 'pri')}${tb('<b>1 Crane</b>', ['↑↓'])}${pt(W(H('Tower crane TC1', '', '<span class="tag">Properties</span><span class="tag">Locations</span>'), `<div class="lgbody"><div class="lrow">${F('Name', 'Tower crane TC1')}${F('Type', 'Moveable', 'dd')}${F('Radius - ft', '160')}${F('Move Time - hrs', '0')}${F('Qty of Cranes', '1')}${F('$ / hr', '140.00')}</div></div>`), 'crane fields kept on the resource from the Resource pool sheet', 'Locations tab and crane behaviour (no source shows it)')}`;
const prMat = `<div class="lrow">${F('Name', 'Material name', 'ph')}${F('Type', 'Reusable', 'dd')}${F('Qty Available', '#', 'ph')}${F('$ / Unit', '$', 'ph')}${B('Create Material', '', true)}</div>${tb('<b>3 Materials</b>', ['↑↓'])}${T(['Material', 'Type', 'Qty Available', '$ / Unit'], [['Formwork shutters', 'Reusable', 4, '0.00'], ['Concrete C32', 'Consumable', 900, '135.00'], ['Rebar', 'Consumable', 60, '980.00']], { n: [2, 3] })}`;
const prRates = `<div class="lrow">${F('Name', 'PR name', 'ph')}${F('Qty / Hr', '#', 'ph')}${B('Create Production Rate', '', true)}</div>${tb('<b>2 PRs</b>', ['↑↓'])}${T(['Name', 'Qty / Hr'], [['Concrete pour', '25.00'], ['Formwork', '12.00']], { n: [1] })}`;
const prWeek = `<div class="lrow">${F('Name', 'Workweek name', 'ph')}${B('Create Workweek', '', true)}</div>${tb('<b>3 Assigned Workweeks</b>', ['↑↓'])}${W(H('Default workweek', 'Total Weekly Work 40 Working Hours'), `<div class="lgbody"><div class="lbar" style="gap:14px">${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => tog(d, i < 5)).join('')}</div><div class="lrow">${F('Work Hours - 24hr time', '07:00 – 15:00')}${F('Overtime factor', '1.5')}${B('Overtime Hours')}</div></div>`)}`;
const prMile = `<div class="wrl">MILESTONES: the source shows the tab name only. Solvarium keeps milestones in the schedule; nothing new is drawn here.</div>`;
board({
  file: 'A07-project-resources', code: 'A07', name: 'Project Resources: labor, equipment, cranes, materials, rates, workweeks', ext: 'Resources tab and calendars (traditional, kept); Recipe Matrix Resource pool (G6)', lives: '<b>Recipes · Resources</b> (opens over F185); crews and calendars also stay in <b>Resources</b> and the calendar editor.',
  views: [
    { id: 'labor', label: 'LABOR', html: chrome(`<div class="lg">${pt(pr('LABOR', prLabor), 'crews with cap and rate in Resources; subcontractor kept from the pool', 'subcontractor groups with their crews; pooled capacity (G20, engine change)')}</div>`, [L('<b>Create Subcontractor</b> groups crews; each crew keeps # Available, $ / hr and its workweek.', 'Pooled subcontractor capacity across crews needs an engine change (G20, owner).')]) },
    { id: 'equip', label: 'EQUIPMENT', html: chrome(`<div class="lg">${pr('EQUIPMENT', prEquip)}</div>`, [L('<b>Create Equipment</b> is greyed until Name is typed; Quantity blank = ∞.', 'Equipment is held for the whole task (ALICE rule); levelling treats it as a resource.')]) },
    { id: 'crane', label: 'CRANES', html: chrome(`<div class="lg">${pr('CRANES', prCrane)}</div>`, [L('<b>Locations</b> tab: drawn, not built (no source shows how locations act).', 'A task with a crane but no location shows the red line in its card (A04).')]) },
    { id: 'mat', label: 'MATERIALS', html: chrome(`<div class="lg">${pr('MATERIALS', prMat)}</div>`, [L('<b>Reusable</b> stock is taken by Requires and returned by Supplies; <b>Consumable</b> is used up.', 'Stock repairs the order (G7, built).')]) },
    { id: 'rates', label: 'RATES', html: chrome(`<div class="lg">${pr('RATES', prRates)}</div>`, [L('<b>Create Production Rate</b>: name + Qty / Hr; tasks use it as <code>pr.&lt;name&gt;</code>.', 'Rates are What If levers (A10).')]) },
    { id: 'week', label: 'WORKWEEKS', html: chrome(`<div class="lg">${pr('WORKWEEKS', prWeek)}</div>`, [L('<b>Toggle days</b> and set hours; overtime factor 1.5 prices Overtime Hours.', 'Workweeks map to Solvarium calendars; the calendar editor stays the traditional place.')]) },
    { id: 'mile', label: 'MILESTONES', html: chrome(`<div class="lg">${pr('MILESTONES', prMile)}</div>`, [L('<b>MILESTONES</b> tab: content not in any source.', 'Drawn as a pointer to the schedule\'s own milestones.')]) },
  ],
  side: {
    must: ['Title, subtitle, note that old generated schedules are not changed', 'Tabs LABOR, EQUIPMENT, CRANES, MILESTONES, MATERIALS, RATES, WORKWEEKS', 'Create forms greyed until valid', 'Crane Properties (Type, Radius, Move Time, Qty, $ / hr) and Locations', 'Workweek days, hours, overtime factor'],
    motion: [['Tab', 'underline slides 140 ms'], ['Reduce Motion', 'instant']],
    stories: [['G6', 'built', 'Resource pool from the book'], ['G29', 'built', 'Generated schedules keep their snapshot'], ['A07-1', 'partial', 'Project Resources window with tabs', 'Resources tab and calendars; pool imported', 'one tabbed window in F185'], ['G20', 'partial', 'Subcontractor groups', 'subcontractor kept on the crew', 'pooled capacity (engine change)'], ['G14', 'built', 'Workweek with overtime']],
    where: '<span><b>Traditional:</b> Resources tab, calendar editor.</span><span><b>Code:</b> <code>recipeMatrix.js</code> pool, <code>operations.js</code> WORKWEEKS.</span>',
  },
});

// ================================================================ A08 Plan view: elements, supports, assign a recipe
const vp = `<div class="vp">${[[40, 210, 'y'], [140, 210, 'y'], [240, 210, 'y'], [40, 150, ''], [140, 150, ''], [240, 150, ''], [40, 90, ''], [140, 90, ''], [240, 90, '']].map(([x, y, k], i) => `<div class="blk3 ${k}${i > 2 && i < 6 ? ' s' : ''}" style="left:${x + 20}px;top:${y - 40}px;width:92px;height:48px"></div>`).join('')}<span class="mut" style="position:absolute;left:10px;bottom:8px;font-size:12px">Yellow = has a recipe · outlined = selected</span></div>`;
const plan = (right) => `<div class="lg3">${W(H('Create Your Plan'), tabs(['Family', 'Level', 'Recipe'], 'Level') + `<div class="ltree" style="padding:0 10px">${['Level 1 (9)', 'Level 2 (9)', 'Level 3 (9)', 'No Recipe (6)'].map((t, i) => `<div>${cb(i === 1 ? 'on' : '')}${t}</div>`).join('')}</div>`)}${W(tb('<b>3 selected of 27 elements</b>', ['click', 'shift', 'esc']), vp)}${right}</div>`;
const dash = (on, body) => W(tabs(['1 Recipes', 'Supports', 'Group', 'Properties'], on), `<div class="lgbody">${body}</div>`);
const recTab = `${B('Assign Recipe', 'pri')}${T(['Recipe', 'Elements', ''], [['Slabs', '3', B('×', 'dan')]], { n: [1] })}`;
const supTab = `<div class="lbar"><span class="tag">1 Previous</span><span class="tag">2 Next</span></div>${T(['Supporting group', ''], [['Level 1 Slabs', B('×', 'dan')], ['Level 2 Columns', B('×', 'dan')]])}${B('+ Add support')}`;
const missing = `<div class="ldrop" style="padding:16px"><b>Missing Recipe</b><br>Create or assign a recipe describing the tasks required to build this element. Save time by assigning an existing recipe that has the same tasks.</div>${B('Assign Recipe', 'pri')}`;
const choose = `<div class="dlg" style="width:760px">${H('Choose A Recipe To Assign', '', B('+ New Recipe'))}<div class="lgbody"><span class="mut" style="font-size:12px">Assign a recipe below for the currently selected elements. Or Create a new recipe using their attributes to calculate Duration.</span>${tb('<b>5 Recipes</b><span class="lgi ph" style="height:26px;width:140px">Filter</span>', ['↑↓', '↵'])}${T(['Recipe', 'Tasks', 'Elements', 'Used By', ''], [['Slabs', 5, '20 +3', '1 plan', B('Assign', 'pri')], ['Columns', 6, '304', '1 plan', B('Assign')], ['Core Walls', 6, '80', '1 plan', B('Assign')]], { n: [1, 2] })}</div></div>`;
board({
  file: 'A08-elements-supports', code: 'A08', name: 'Plan view: elements, supports, assign a recipe', ext: 'IFC window with 4D (ifcBind.js), F185 Zones (placeholder model, IFC baseline G15 / G26), kept sequences (G16)', lives: '<b>Recipes · Zones</b> for the element set; the IFC window stays for 4D; selection drives Assign Recipe.',
  views: [
    { id: 'recipes', label: '1 Recipes', html: chrome(`<div class="lg">${pt(plan(dash('1 Recipes', recTab)), 'elements from the placeholder model or an IFC file, recipe per IFC class (F185 Zones, ifcModel.js)', 'a selectable plan view with element tree and Assign Recipe per selection')}</div>`, [L('<b>Click or Shift-click elements</b> (or tick a tree node): the counter reads "3 selected of 27 elements"; Assign Recipe applies to all selected.', '<b>Yellow</b> elements already have a recipe.')]) },
    { id: 'supports', label: 'Supports', html: chrome(`<div class="lg">${plan(dash('Supports', supTab))}</div>`, [L('<b>Previous / Next</b> lists the groups this selection stands on and carries; they become the ^ and $ links of each recipe.', 'Kept sequences (G16) are the same supports typed as text; both are kept by every search.')]) },
    { id: 'missing', label: 'Missing Recipe', html: chrome(`<div class="lg">${plan(dash('1 Recipes', missing))}</div>`, [L('<b>No recipe</b> on the selection: the empty state explains and offers Assign Recipe.', 'Elements without a recipe are listed under No Recipe in the tree.')]) },
    { id: 'choose', label: 'Choose a recipe', html: chrome(`<div class="lg">${nw(choose)}</div>`, [L('<b>Assign</b> on a row adds the selection; Elements reads "20 +3" (already + would add).', '<b>+ New Recipe</b> starts a recipe whose formulas can use the selected elements\' properties.')]) },
  ],
  side: {
    must: ['Left tree tabs Family / Level / Recipe with counts', 'Selection counter "N selected of M elements"', 'Element dashboard tabs: N Recipes, Supports, Group, Properties', 'Supports Previous / Next lists with add and remove', 'Missing Recipe empty state', 'Choose A Recipe To Assign with Elements "already +add"'],
    motion: [['Select', 'outline 120 ms'], ['Reduce Motion', 'instant']],
    stories: [['G15', 'built', 'Baseline from an IFC model (b3d317f72)'], ['G26', 'built', 'Placeholder model, re-zoning'], ['G16', 'built', 'Supports kept by every search'], ['A08-1', 'new', 'Selectable plan view with tree and element dashboard'], ['A08-2', 'new', 'Choose A Recipe To Assign']],
    where: '<span><b>Code:</b> <code>alice/zones.js</code>, <code>ifcModel.js</code>, <code>recipeEdit.setSequences</code>.</span>',
  },
});

// ================================================================ A09 Adjacent Groups
const adjV = (starts) => W(tb('<b>7 elements</b> · Reach R1', ['shift', 'esc']), `<div class="vp" style="height:300px">${[0, 1, 2, 3, 4, 5, 6].map(i => `<div class="ldot${starts.includes(i) ? ' sdot' : ''}" style="left:${50 + i * 90}px;top:${140 + (i % 2) * 30}px"></div>`).join('')}<svg width="700" height="300" style="position:absolute;inset:0" aria-hidden="true"><path d="${[0, 1, 2, 3, 4, 5].map(i => `M${56 + i * 90} ${146 + (i % 2) * 30}L${146 + i * 90} ${146 + ((i + 1) % 2) * 30}`).join('')}" stroke="#2563EB" stroke-width="2"/></svg><span class="mut" style="position:absolute;left:10px;bottom:8px;font-size:12px">Sections 1-7 · yellow = starting point</span></div>`);
const adjP = (n, st, feas) => W(H('Adjacent Groups'), `<div class="lgbody"><span class="lgi dd">Reach R1</span><div class="lrow">${F('* Name', 'Reach R1')}<a href="#d" style="color:var(--bad);font-size:12px;padding-bottom:8px">Delete</a></div>${T(['Read-out', ''], [['Number of elements', n], ['Number of starting points', st], ['Infeasibility check', feas ? '<span class="tag c">feasible</span>' : '<span class="tag r">infeasible</span>']], { n: [1] })}${F('Point and Line size:', '━━━━○━━━')}<div class="lbar">${B('±')}${B('Pen')}${B('Eraser')}${B('★ Start', 'pri')}</div></div>`);
board({
  file: 'A09-adjacency', code: 'A09', name: 'Adjacency constraint: Adjacent Groups', ext: 'F185 Adjacency tab (groups typed as a table, solveAdjacency, G8)', lives: '<b>Recipes · Adjacency</b>, drawn on the plan view of A08.',
  views: [
    { id: 'feas', label: 'Feasible', html: chrome(`<div class="lg"><div class="lg2" style="grid-template-columns:minmax(0,1fr) 300px">${nw(adjV([0, 6]))}${pt(adjP(7, 2, true), 'groups, links and starting points typed in the F185 Adjacency tab; fronts solved (569d5895f)', 'drawing tools on the plan view: ±, pen, eraser, star')}</div><div class="okl">Work fronts from 1 and 7 meet at 4: a section starts when one linked neighbour is done.</div></div>`, [L('<b>Pen</b>: click dot to dot to link; hold Shift and drag through dots to chain them. <b>Eraser</b> removes links.', '<b>★ Start</b> toggles a starting point; links never join two groups.')]) },
    { id: 'infeas', label: 'Infeasible', html: chrome(`<div class="lg"><div class="lg2" style="grid-template-columns:minmax(0,1fr) 300px">${adjV([])}${adjP(7, 0, false)}</div></div>`, [L('<b>0 starting points</b>: Infeasibility check reads infeasible and the search skips the group with the reason.', 'Also infeasible (ours): a linked part with no start.')]) },
  ],
  side: {
    must: ['Group dropdown with Create New, * Name, Delete', 'Number of elements, Number of starting points, Infeasibility check', 'Point and Line size slider', 'Tools: ±, pen (Shift to chain), eraser, star', 'Toasts on create and delete'],
    motion: [['Link', 'line draws 120 ms'], ['Reduce Motion', 'line appears']],
    stories: [['G8', 'built', 'Adjacency constraint (569d5895f)'], ['A09-1', 'new', 'Drawing tools on the plan view']],
    where: '<span><b>Code:</b> <code>alice/adjacency.js</code> solveAdjacency.</span>',
  },
});

// ================================================================ A10 Explore Scenarios: What If
const wi = W(H('What If', '', `${B('Reset')}${B('Create Solution', 'pri')}`), `<div class="lgbody">${F('Name', 'Extra crane')}${F('Describe What\'s Different', 'IE. Available Carpenter crews changed from 2 to 3', 'ph')}${tog('Saturate all resources', false)}${tabs(['LABOR', 'EQUIPMENT', 'MATERIALS', 'RATES'], 'EQUIPMENT')}${T(['Resource', 'Now', 'What if'], [['Tower crane', '1', sel('2')], ['Concrete pump', '2', sel('2')]], { n: [1] })}</div>`);
const scen = W(tb('<b>4 Scenarios</b>', ['↑↓', '↵'], B('+ What If')), T(['Scenario', 'Days', 'Cost'], [['Unlimited', '54 - 58', '$1.24m - $1.31m'], ['Current', '61 - 64', '$1.15m - $1.18m'], ['Extra crane', '57 - 59', '$1.20m - $1.22m'], ['Overtime week 3', '59 - 61', '$1.17m - $1.19m']], { n: [1, 2], sel: [2] }));
board({
  file: 'A10-what-if', code: 'A10', name: 'Explore Scenarios: What If', ext: 'F185 What if tab (whatIf.js), Scenarios window and generative chat (kept)', lives: '<b>Schedule ribbon · Method · What if</b>; scenarios also in the Scenarios window.',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg"><div class="lg2">${pt(wi, 'F185 What if levers labor / equipment / materials / rates / saturate (06bcba547)', 'Name and Describe What\'s Different fields, Reset')}${scen}</div></div>`, [L('<b>Create Solution</b> runs the search with these levers; the scenario joins the list with its day and cost range.', '<b>Saturate all resources</b> lifts every cap at once.')]) },
    { id: 'empty', label: 'Empty', html: chrome(`<div class="lg">${W(H('What If'), `<div class="lgbody">${tabs(['LABOR', 'EQUIPMENT', 'MATERIALS', 'RATES'], 'RATES')}<div class="ldrop">No Production Rates Assigned</div></div>`)}</div>`, [L('<b>RATES with no rate</b> on any task: the tab says so.', 'Add a rate in Project Resources (A07).')]) },
  ],
  side: {
    must: ['+ What If card: Name, Describe What\'s Different, Reset, Create Solution', 'Saturate all resources', 'Tabs LABOR, EQUIPMENT, MATERIALS, RATES', 'Scenario list with day and cost ranges'],
    motion: [['New row', 'highlights 600 ms'], ['Reduce Motion', 'no highlight']],
    stories: [['G25', 'built', 'What If card'], ['G29', 'built', 'Scenarios keep their snapshot'], ['A10-1', 'partial', 'Card fields as in ALICE', 'levers and list in F185', 'Name, Describe What\'s Different, Reset']],
    where: '<span><b>Code:</b> <code>alice/whatIf.js</code>, <code>windows/F185WhatIf.jsx</code>.</span>',
  },
});

// ================================================================ A11 Optimization and Solutions
const sc = `<svg width="440" height="210" viewBox="0 0 440 210" role="img" aria-label="Solutions: working days against cost"><line x1="40" y1="190" x2="430" y2="190" stroke="#D4D4D4"/><line x1="40" y1="10" x2="40" y2="190" stroke="#D4D4D4"/>${[[90, 50], [130, 80], [160, 120], [210, 100], [250, 150], [310, 140], [360, 170], [410, 160]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 2 ? 7 : 4}" fill="${i === 2 ? '#0A7473' : '#94A3B8'}"/>`).join('')}<text x="44" y="20" font-size="10" fill="#737373">Cost</text><text x="350" y="204" font-size="10" fill="#737373">Working days</text></svg>`;
const obj = W(H('Optimization settings'), tb('<b>5 objectives</b> · drag to rank', ['↑↓', 'alt+↑↓']) + T(['Rank', 'Objective', 'Target'], [['1', 'Minimize duration', 'end 30-Sep-2026'], ['2', 'Minimize number of crews', '-'], ['3', 'Minimize idle cost', 'Concrete Crew'], ['4', 'Maximize compactness by area', 'Level'], ['5', 'Minimize constraint tardiness', '-']], { n: [0] }) + `<div class="lgbody"><div class="lrow">${F('Preset', 'ALICE Default', 'dd')}${F('Max run time', '30 s')}</div>${tog('Prioritize precedence logic over resource logic', true)}</div>`);
const sol = W(H('Solutions', '8 solutions'), `<div class="lgbody">${sc}<div class="okl" style="flex-direction:column;align-items:flex-start"><b>What if I add an extra crane?</b><span>57 working days (−4) · $1.21m (+$46k)</span><span class="lbar">${B('Analyze solution', 'pri')}${B('Apply')}</span></div></div>`);
const owner = W(H('Waiting for the owner'), T(['Row', 'What', 'Why it waits'], [['G17', 'Binary .mpp import', 'dependency or server converter; MS Project XML is read'], ['G20', 'Subcontractor pooled capacity', 'engine change'], ['G28', 'Exact ties FaS / SaS / FaF / SaF', 'engine change'], ['G21', 'Crane rules', 'no source'], ['G30', 'Elastic Min / Max', 'no source']]));
board({
  file: 'A11-optimize-solutions', code: 'A11', name: 'Optimization settings and Solutions', ext: 'Optimize (objective.js, weighted, kept), F90 rows alice-ranked / alice-cost, F185 scatter', lives: '<b>Schedule ribbon · Calculate · Optimize</b>; solutions scatter in <b>Recipes · What if</b>.',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg"><div class="lg2">${pt(obj, 'ranked objectives with presets and run time as F90 row alice-ranked (a2cb1c7e2); weighted Optimize kept', 'the ranked list inside the Optimize window')}${sol}</div>${nw(owner)}</div>`, [L('<b>Drag an objective</b> (or Alt+↑↓): the first decides, the next only breaks ties; weighted mode stays as a switch.', '<b>Click a point</b>: the card gives days, cost and deltas; Analyze solution opens it as a scenario.')]) },
  ],
  side: {
    must: ['Ranked objectives with a target per row, preset, max run time', 'Prioritize precedence logic over resource logic', 'Solutions scatter, working days vs cost', 'Card with deltas, Analyze solution, Apply', 'Owner rows drawn with the reason'],
    motion: [['Drag rank', 'row settles 160 ms'], ['Reduce Motion', 'keyboard only']],
    stories: [['G10', 'built', 'Ranked objectives (a2cb1c7e2)'], ['G12', 'built', 'Solutions scatter (06bcba547)'], ['G13', 'built', 'Cost report'], ['A11-1', 'partial', 'Ranked list in the Optimize window', 'F90 row alice-ranked', 'the list in Optimize'], ['G17', 'new', 'Binary .mpp import (owner)']],
    where: '<span><b>Code:</b> <code>objective.js</code>, <code>costReport.js</code>, <code>whatIf.js</code>.</span>',
  },
});

// ================================================================ A00 placement map (workflow page; lint skips *-workflow)
const MAP = [
  ['Project Recipes · Recipe List', 'F185 Recipes list', 'A01', 'G1 G2 G22 G23'], ['Import Recipes (3 steps)', 'F185 Import, File · Open', 'A02', 'G1 G22'], ['Recipe editor graph', 'F185 recipe graph', 'A03', 'G3 G28'],
  ['Task card INFO .. RATES', 'F185 ops table', 'A04', 'G4 G6 G7 G21'], ['Task card DURATION, Operation Continuity', 'F185 op flag + F69 + grid column', 'A05', 'G9 G18 G19 G30'], ['Recipe Matrix in Excel', 'Export / Import + GridCraft F182', 'A06', 'G1'],
  ['Project Resources', 'Resources tab, calendars', 'A07', 'G6 G14 G20'], ['Create Your Plan: elements, Supports', 'IFC window, F185 Zones', 'A08', 'G15 G16 G26'], ['Adjacent Groups', 'F185 Adjacency', 'A09', 'G8'],
  ['Explore Scenarios · What If', 'F185 What if, Scenarios', 'A10', 'G25 G29'], ['Optimization settings, Solutions', 'Optimize, F90, F185 scatter', 'A11', 'G10 G12 G13'],
];
const lane = (tag, t, list) => `<section class="lane"><h2><span>${tag}</span>${t}</h2><div class="steps">${list.map(([a, b], i) => (i ? '<span class="arr" aria-hidden="true">→</span>' : '') + `<div class="stp"><div class="n"><i>${i + 1}</i>${a}</div><span>${b}</span></div>`).join('')}</div></section>`;
writeFileSync(R + '/A00-workflow.dc.html', K.page('A00 Placement map', `<div class="wf"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">WORKFLOW</span>A00 · START HERE</span><h1>Every ALICE screen and where it lives</h1><p class="ext">One board per ALICE screen, matched in function, labels, order and states; drawn in the A2 Ledger direction on Solvarium's own tokens and chrome (ALICE's brand and skin are not copied). The traditional Solvarium screen stays beside each one.</p></div>
<div class="card"><span class="lbl">Map</span><table class="tbl"><thead><tr><th>ALICE screen</th><th>Solvarium today (kept)</th><th style="width:80px">Board</th><th style="width:200px">Gap rows</th></tr></thead><tbody>${MAP.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<div class="card"><span class="lbl">Solvarium extras (no ALICE screen)</span><ul class="must"><li>Give every task a crew range (G11) and Durations from production rates (G5): A01 empty state</li><li>Trickle down fewest crews (G24), cost report (G13): F90 rows</li><li>Placeholder model and re-zoning sweep (G26): F185 Zones</li><li>Schedule ribbon Method cluster: Recipes, Continuity, What if</li></ul></div>
${lane('PLANNER', 'The ALICE path inside Solvarium', [['Import Recipes', 'A02'], ['Assign to elements', 'A08'], ['Edit tasks', 'A03-A05'], ['Constraints', 'A05, A09'], ['Optimize, What if', 'A10, A11']])}
${lane('EXCEL', 'Recipe Matrix with GridCraft', [['Select recipes', 'A01'], ['Edit in GridCraft', 'A06'], ['Accept', 'A06'], ['Use as Recipe Matrix', 'A02 step 2'], ['Import', 'one commit']])}
</div>`, 'renderVals() { return {}; }', 1640, 1600));

// ---------------------------------------------------------------- cover, index, canvas.json
const nS = STORIES.length, cnt = (s) => STORIES.filter(x => x.st === s).length;
const tiers = [['Recipe Matrix: list, import, graph, GridCraft (4 boards)', ['A01', 'A02', 'A03', 'A06']], ['Tasks and Task Continuity, resources (3 boards)', ['A04', 'A05', 'A07']], ['Model, constraints, scenarios, optimization (4 boards)', ['A08', 'A09', 'A10', 'A11']]];
writeFileSync(R + '/Main.dc.html', K.page('ALICE canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">ALICE PARITY</span>canvas version 2 · 4 Nov 2026 · A2 Ledger · After only</span><h1>ALICE in Solvarium: every screen, matched</h1></div><p class="lead">One board per ALICE screen from the training videos and brochures: same panels, fields, labels, order and states. Drawn in the A2 Ledger direction (32 px rows, hairlines, toolbar with count and keys, one accent) on Solvarium tokens; ALICE's brand and skin are not copied. Gap list docs/roadmap/alice-parity.md; GridCraft link docs/roadmap/gridcraft-link.md. Sample project: ${PROJ} (synthetic).</p>
<div class="stl"><div><b>${BOARDS.length + 1}</b><span>boards (incl. map)</span></div><div><b>${nS}</b><span>stories</span></div><div><b>${cnt('built')}</b><span>built today</span></div><div><b>${cnt('new') + cnt('partial')}</b><span>new ${cnt('new')} + partial ${cnt('partial')}</span></div></div>
<div class="two">${tiers.map(([tt, codes]) => `<div class="blk"><h2>${tt}</h2><ul>${codes.map(c => `<li><b>${c}</b> ${BOARDS.find(x => x.code === c).name}</li>`).join('')}</ul></div>`).join('')}<div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: Solvarium has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says where it exists and what is missing</li><li>Navy note = behaviour a picture cannot show</li><li>State buttons top right: each ALICE state of that screen</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 1180));
const IH = 220 + nS * 40 + cnt('partial') * 30;
writeFileSync(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<br><span class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</span>` : ''}</td><td><span class="wst ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${BOARDS.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const Wb = 1640, BH = 1600, gx = 80, gy = 120;
const b = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1180, title: 'Cover: ALICE in Solvarium' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' }, 'A00-workflow.dc.html': { x: 2 * (Wb + gx), y: 300, w: Wb, h: BH, title: 'A00 · Every ALICE screen and where it lives' } };
const notes = { 'n-start': { x: 0, y: 0, text: 'ALICE canvas: start here', kind: 'title1', maxW: 3 * Wb + 2 * gx } };
let y = 300 + Math.max(BH, IH) + 420;
tiers.forEach(([tt, codes], k) => {
  notes['n-t' + k] = { x: 0, y: y - 300, text: tt, kind: 'title1', maxW: 4 * Wb + 3 * gx };
  codes.forEach((c, i) => { const x = BOARDS.find(q => q.code === c); b[x.file] = { x: i * (Wb + gx), y, w: Wb, h: BH, title: x.title, is_interactive: true }; });
  y += BH + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'ALICE in Solvarium: every screen, A2 Ledger', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards, ' + nS + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
