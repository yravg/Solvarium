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
import * as U from './alice-ui.mjs';
const { nw, pt, sn, flow, chrome, STORIES, BOARDS } = K;
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));
// reference snapshots of the original ALICE UI (refs.py crops them into project/ref/, gitignored, private canvas only)
const REFCAP = {A01: ['Project Recipes list with selected rows (Export Recipe Matrix video)'], A02: ['Import Recipes, step 1: upload', 'Import Recipes, step 2: select recipes', 'Import Recipes, step 3: finish and reload'], A03: ['Recipe editor graph with Recipe Link nodes (Recipes video)'], A04: ['Task card, EQUIPMENT tab with Movable Crane question', 'Recipe graph with equipment glyphs on nodes'], A05: ['DURATION tab, Operation Continuity on (8 h)', 'Task Duration 10 h: does not fit 8 h days', 'Calendar override: Overtime Calendar'], A06: ['Recipe Matrix template, sheet Recipes (Excel)', 'Exported Recipe Matrix workbook'], A07: ['Project Resources, LABOR', 'Project Resources, EQUIPMENT with crane row', 'Project Resources, RATES'], A08: ['Create Your Plan: tree, model, 29 selected, Assign Recipe', 'Choose A Recipe To Assign'], A09: ['Adjacent Groups, feasible with 1 start', 'Group by custom property, 0 starts: infeasible', 'Finished group: 29 elements, 2 starts'], A10: ['Explore Scenarios with the What If card open', 'Explore Scenarios: 4 scenarios on Cost vs Time'], A11: ['Scenario chart (the only source for Solutions; objectives are never shown)']};
const REFS = (c) => REFCAP[c] && { note: 'ALICE training videos, cropped frames, for parity only (not a skin to copy)', shots: REFCAP[c].map((cap, i) => ({ img: `ref/${c}-${i + 1}.jpg`, cap })) };
const board = (o) => K.board(R, writeFileSync, { tier: 'CORE', refs: REFS(o.code), ...o });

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

.ap{border:1px solid #D4D4D4;border-radius:6px;background:#fff;display:flex;flex-direction:column;overflow:hidden}
.ap-top{height:50px;flex:none;display:flex;align-items:center;gap:12px;padding:0 14px;border-bottom:1px solid #E5E5E5}
.ap-top>b{font-size:17px;font-weight:600}
.ico.i{background:#EEF7F6;color:var(--acc);font-style:italic}
.ap-sg{display:flex;align-items:center;gap:8px;color:#525252;font-size:16px}.ap-sg span{display:flex;flex-direction:column;align-items:center;font:600 11px Inter,sans-serif;border:1px solid #D4D4D4;border-radius:4px;padding:2px 8px;color:#0A0A0A}.ap-sg small{font:600 8px Inter,sans-serif;letter-spacing:.06em;color:#737373}
.ap-sl{flex:1;height:4px;background:var(--acc);border-radius:2px;position:relative}.ap-sl i{position:absolute;right:0;top:-6px;width:16px;height:16px;border-radius:50%;background:#fff;border:1px solid #A3A3A3}
.ap-pill{height:28px;padding:0 12px;border-radius:99px;background:var(--acc);color:#fff;font:600 12px Inter,sans-serif;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ap-body{display:grid;grid-template-columns:230px minmax(0,1fr);height:640px}
.ap-left{border-right:1px solid #E5E5E5;display:flex;flex-direction:column;min-width:0}
.ap-card .lgtabs span,.sc-card .lgtabs span,.ap-left .lgtabs span{white-space:nowrap;padding:0 7px;letter-spacing:0;font-size:11.5px}
.ap-card .lgtabs,.sc-card .lgtabs,.ap-left .lgtabs{flex-wrap:nowrap;overflow:hidden;padding:0 4px}
.ap-tree div{height:30px;display:flex;align-items:center;gap:7px;padding:0 10px;font-size:12.5px;white-space:nowrap}.ap-tree div.on{background:#FEF9C3}
.ap-view{position:relative;background:#FAFAFA;overflow:hidden}.ap-view svg{position:absolute;left:10px;top:40px}
.ap-cube{position:absolute;left:14px;top:12px;font:600 9px Inter,sans-serif;border:1px solid #D4D4D4;background:#fff;padding:6px 7px;border-radius:3px;color:#737373}
.bay{fill:#E7E5E4;stroke:#A8A29E;stroke-width:1}.bay.rec{fill:#FDE68A;stroke:#CA8A04}.bay.sel{stroke:var(--acc);stroke-width:3}
.ap-card{position:absolute;right:12px;top:12px;width:300px;background:#fff;border:1px solid #D4D4D4;border-radius:6px;box-shadow:0 8px 24px -12px rgba(0,0,0,.25)}
.ap-tools{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px}
.ap-cnt{font-size:12px;color:#525252}.ap-cnt b{background:#FEF9C3;font-weight:600;padding:1px 4px;border-radius:3px;color:#0A0A0A}
.ap-ic{display:flex;gap:3px;background:#fff;border:1px solid #D4D4D4;border-radius:6px;padding:3px}.ap-ic span{width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;font-size:14px;color:#404040}.ap-ic span.on{background:#FEF9C3;outline:1px solid #EAB308}
.ap-row{display:flex;align-items:center;gap:8px;border:1px solid #E5E5E5;border-radius:4px;padding:8px 10px;font-size:12.5px}
.ap-ro{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--acc)}.ap-ro b{font-weight:600}.okt{color:var(--ok)}.badt{color:var(--bad)}
.ap-menu{border:1px solid #D4D4D4;border-radius:4px;box-shadow:0 6px 16px -8px rgba(0,0,0,.25);font-size:12.5px}.ap-menu div{height:30px;display:flex;align-items:center;padding:0 10px}.ap-menu div.on{background:#FEF9C3}
.ap-scrim{position:absolute;inset:0;background:rgba(10,10,10,.28);display:flex;align-items:flex-start;justify-content:center;padding-top:30px}
.es-body{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;padding:14px}
.es-right{display:flex;flex-direction:column;gap:8px}
.sc-card{border:1px solid #D4D4D4;border-radius:6px;padding:10px;display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:start;background:#fff}.sc-card.on{outline:2px solid var(--acc)}
.sc-m{display:flex;align-items:center;gap:6px;font-size:12px;margin-top:6px;font-variant-numeric:tabular-nums}
.sc-dot{width:22px;height:22px;border-radius:50%;display:inline-block}.sc-g{grid-column:2;font-size:11px;color:#737373;justify-self:end}
.refs{flex:none;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.refs h3{margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252}.refs h3 span{text-transform:none;font-weight:400;color:#737373;margin-left:8px;letter-spacing:0}
.refg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.refg figure{margin:0;display:flex;flex-direction:column;gap:6px}.refg img{width:100%;height:270px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px}.refg figcaption{font-size:12px;color:#525252}
`;
const base = readFileSync(R + '/alice.css', 'utf8').split('/* ---- ALICE boards')[0];
writeFileSync(R + '/alice.css', base.trimEnd() + '\n' + CSS + U.CSS);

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

// ================================================================ ALICE geometry for A01-A07 (alice-ui.mjs): drawers over the model, icon tabs, task card
const sel = (v) => `<span class="lgi dd" style="height:28px">${v}</span>`;
const dd = (v, w = 150, k = '') => `<span class="al-i dd ${k}" style="width:${w}px">${v}</span>`;
// faded building behind every drawer (own drawing): 3 storeys of frames
const bgModel = `<svg viewBox="0 0 1040 780" width="1040" height="780" aria-hidden="true">${[0, 1, 2].map(l => `<path d="M120 ${560 - l * 120}l180 -90l180 90l-180 90z" fill="#C8C8C8" stroke="#8A8A8A"/>${[[120, 0], [300, -90], [480, 0], [300, 90]].map(([x, dy]) => `<line x1="${x}" y1="${560 - l * 120 + dy}" x2="${x}" y2="${560 - l * 120 + dy + 110}" stroke="#7A7A7A" stroke-width="5"/>`).join('')}`).join('')}</svg>`;
const listHead = U.head('rec', 'Project Recipes', 'Edit and assign the Recipes available to all plans for this project. Recipes describe the steps and resources required to build an element.');
const tri = (s) => s === 'w' ? '<span class="al-tri" title="1 Warning"></span>' : s === 'r' ? '<span class="al-tri r" title="Incomplete: not assigned to elements"></span>' : '';
const badge = (t) => `<span class="al-badge ${t === 'Construction' ? 'c' : t === 'Temporary' ? 't' : 'd'}">${t}</span>`;
const listTable = (sel, ro) => `<table class="al-t"><thead><tr><th>${U.cbx(sel.length ? 'mid' : '')}</th><th>Name<span class="s">⌕ ▾</span></th><th></th><th class="n">Tasks</th><th class="n">Elements</th><th>Used By<span class="s">▾</span></th><th>Type<span class="s">▾</span></th><th>Last Update<span class="s">▾</span></th><th></th><th></th></tr></thead><tbody>${RECIPES.map(([n, t, e, u, ty, d, s], i) => `<tr><td>${U.cbx(sel.includes(i) ? 'on' : '')}</td><td><a href="#r">${n}</a></td><td>${tri(s)}</td><td class="n">${t}</td><td class="n">${e}</td><td>${u}</td><td>${badge(ty)}</td><td>${d}</td><td>${U.btn('Copy', 'o', ro)}</td><td>${ro ? '' : '<span class="al-del">Delete</span>'}</td></tr>`).join('')}</tbody></table>`;
const listPage = (sel, ro, gc = (x) => x) => `<div class="al-in">${listHead}<div style="display:flex;justify-content:flex-end;gap:8px">${U.btn('+ New Recipe', '', ro)}${U.btn('⇪ Import Excel file', 'q', ro)}</div><div class="al-row" style="align-items:center"><b style="font-size:14px">Selected ${sel.length} from 5 Recipes</b>${U.btn('⇩ Export to Excel file', 'q', !sel.length)}${gc(U.btn('⊞ Edit in GridCraft', 'q', !sel.length))}<span style="flex:1"></span><span class="al-i ph" style="width:150px">Filter</span><span class="al-i c" style="width:50px">0</span>–<span class="al-i ph" style="width:70px">Max El</span></div>${listTable(sel, ro)}</div>`;

// ================================================================ A01 Project Recipes · Recipe List (BEST: Recipe Matrix)
board({
  file: 'A01-recipe-list', code: 'A01', name: 'Project Recipes: the Recipe List', ext: 'F185 Recipes window, tab Recipes (windows/F185Window.jsx, f185-list)', lives: '<b>Recipes</b> (drawer over the plan, A08 top bar) and the palette ("recipe matrix"); the F185 window stays.',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg">${pt(U.drawer(bgModel, listPage([0, 2, 3], false, (b) => nw(b, 'display:inline-flex'))), 'F185 list: name, type, operations, used by, status, Copy, Delete (9a6ea47d1)', 'drawer layout, select column, Elements, Last Update, Filter with element range, Export of the selected rows')}</div>`, [L('<b>Tick rows</b> then <b>Export to Excel file</b>: only those recipes go into <code>recipes-matrix-export_&lt;n&gt;.xlsx</code> (sheets Recipes and Resource pool).', '<b>Click a name</b> to open its graph (A03); <b>Copy</b> makes "Columns (copy)"; <b>Delete</b> asks first and is one undo step.', '<b>Hover a triangle</b>: red = Incomplete (not assigned to elements), orange = Warning, with the operation named.')]) },
    { id: 'empty', label: 'Empty', html: chrome(`<div class="lg">${U.drawer(bgModel, `<div class="al-in">${listHead}<div style="display:flex;justify-content:flex-end;gap:8px">${U.btn('+ New Recipe')}${U.btn('⇪ Import Excel file', 'q')}</div><div class="al-drop" style="padding:60px"><b>No recipes yet.</b><br>Import a Recipe Matrix (.xlsx, .csv) or create a recipe. The schedule keeps working as it is.</div><div class="al-row">${U.btn('Give every task a crew range', 'q')}${U.btn('Durations from production rates', 'q')}<span class="al-lbl">Solvarium extras: they work on any schedule without recipes</span></div></div>`)}</div>`, [L('<b>No recipes</b>: Import Excel file opens Import Recipes (A02); nothing in the schedule changes.', 'The two Solvarium extras stay offered on a plain schedule.')]) },
    { id: 'locked', label: 'Locked', html: chrome(`<div class="lg">${lock('Recipes and status read; Import, Copy, Delete and New are greyed.')}${U.drawer(bgModel, listPage([], true), { h: 720 })}</div>`, [L('<b>Viewer</b>: list, status and the graph open read-only.', 'Export for a viewer follows the project download setting.')]) },
  ],
  side: {
    must: ['Drawer over the faded model with the round × tab', 'Recipes illustration, title, subtitle; + New Recipe, Import Excel file', '"Selected N from M Recipes", Export to Excel file (greyed with no selection), Edit in GridCraft, Filter, 0 – Max El', 'Columns: select, Name, status triangle, Tasks, Elements, Used By, Type, Last Update, Copy, Delete', 'Type badge Construction / Temporary / Demolition'],
    motion: [['Drawer', 'slides in from the right 180 ms'], ['Delete', 'row collapses 160 ms after confirm'], ['Reduce Motion', 'instant']],
    stories: [['G23', 'built', 'Recipe status, Used by, Copy, Delete (9a6ea47d1)'], ['A01-1', 'partial', 'Recipe List as in ALICE', 'F185 list with status and Copy / Delete', 'drawer layout, select column, Elements, Last Update, Filter + element range'], ['G22', 'built', 'Export of selected recipes, selective import'], ['A01-2', 'new', 'Edit in GridCraft from the list']],
    where: '<span><b>Window:</b> F185 · Recipes.</span><span><b>Code:</b> <code>alice/recipeEdit.js</code>, <code>recipeMatrix.js</code> exportRecipeMatrix.</span>',
  },
});

// ================================================================ A02 Import Recipes dialog (3 steps), over the Recipe List
const over = (dlg) => U.drawer(bgModel, listPage([], false), { over: dlg });
const tree2 = `<div class="al-tree" style="border:1px solid #EDEDED;padding:6px 10px;height:170px;overflow:hidden"><div>▾ ${U.cbx('mid')} All Recipes</div><div style="padding-left:16px">▾ ${U.cbx('on')} New Recipes</div><div style="padding-left:36px">${U.cbx('on')} Stair Cores</div><div style="padding-left:16px">▾ ${U.cbx('mid')} Existing Recipes</div><div style="padding-left:36px">${U.cbx('on')} Slabs <span class="al-lbl">· Pour Concrete: max crews 2 → 3</span></div>${['Columns', 'Core Walls', 'Foundations', 'Fit-out'].map(r => `<div style="padding-left:36px">${U.cbx()} ${r}</div>`).join('')}</div>`;
const d1 = U.dialog('Import Recipes', 1, `<a href="#t" style="color:var(--acc);font-size:11.5px">Click here for Recipe Matrix instructions and latest template.</a><div class="al-drop" style="padding:40px">⇪<br>Click or drag excel file to this area to upload.</div>`, U.btn('Cancel', 'q'));
const d2 = U.dialog('Import Recipes', 2, `<span style="font-size:11.5px">Choose which recipes from harbour-recipes.xlsx you want to import to your project</span><div class="al-info"><span style="color:var(--acc)">ⓘ</span>For resources that already exist in your project, the new data will override the existing.</div>${tree2}`, `${U.btn('Cancel', 'q')}${U.btn('Back', 'q')}${U.btn('Import Recipes')}`);
const d3 = U.dialog('Import Recipes', 3, `<div class="al-ok">The Excel file <b>harbour-recipes.xlsx</b> has been imported successfully.<br>NOTE: Solvarium needs no reload; the import is one commit and Undo restores it.</div>${nw(`<table class="al-t"><tbody>${[['Recipes added', 1], ['Recipes updated', 1], ['Operations', '+5'], ['Resources updated', 4]].map(([a, b]) => `<tr><td>${a}</td><td class="n">${b}</td></tr>`).join('')}</tbody></table>`)}`, U.btn('OK'));
const d4 = U.dialog('Import Recipes', 1, `<div class="al-err"><b>Not imported.</b> Sheet Recipes, row 5, column E (Precedence): <code>3XS</code> is not a link type. Use FS, SS, FF, SF, FaS, SaS, FaF, SaF with an optional lag in hours (<code>3FS+24.0</code>).</div><div class="al-drop">Click or drag excel file to this area to upload.</div>`, `${U.btn('Cancel', 'q')}${U.btn('Open in GridCraft')}`);
board({
  file: 'A02-import-recipes', code: 'A02', name: 'Import Recipes: upload, select, finish', ext: 'F185 Import Recipe Matrix with selective import (G22), File · Open routing (<code>io/readSchedule.js</code>)', lives: '<b>Project Recipes · Import Excel file</b>; also <b>File · Open</b> on a Recipe Matrix book, and <b>Use as Recipe Matrix</b> from GridCraft (A06).',
  views: [
    { id: 'upload', label: 'Upload', html: chrome(`<div class="lg">${pt(over(d1), 'Import Recipe Matrix button and File · Open (G1)', 'the three-step dialog with drop zone and template link')}</div>`, [L('<b>Drop a .xlsx or .csv</b> on the zone or click to pick; the header decides it is a Recipe Matrix (three header versions, trimmed).', '<b>Click the template link</b>: downloads the empty Recipe Matrix with both sheets.')]) },
    { id: 'select', label: 'Select Recipes', html: chrome(`<div class="lg">${pt(over(d2), 'selective import: tick recipes, New vs Existing by name (G22)', 'tri-state tree and the override note')}</div>`, [L('<b>Tick recipes</b>: the tree is tri-state; changed Existing recipes show the change; Import Recipes stays greyed until one is ticked.', '<b>Existing Recipes</b> replace that recipe\'s content; resources with the same name are overwritten.')]) },
    { id: 'done', label: 'Finish', html: chrome(`<div class="lg">${over(d3)}</div>`, [L('<b>OK</b> closes; the import is one commit with one undo step (NEW: the summary of what changed).', 'Crew calendars and workweeks are not in the book; they stay as set (A07).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${over(d4)}</div>`, [L('<b>A bad cell</b> stops the import with sheet, row, column and the allowed values; nothing is half imported.', '<b>Open in GridCraft</b> opens the book to fix it (A06).')]) },
  ],
  side: {
    must: ['Dialog over the Recipe List: title, ×, three steps Upload Excel File / Select Recipes / Finish and Reload', 'Template link and drop zone', 'Info line: existing resources are overridden', 'Tree All / New / Existing, tri-state boxes', 'Cancel, Back, Import Recipes; success text; OK', 'Error names sheet, row, column and allowed values'],
    motion: [['Step change', 'content cross-fades 160 ms'], ['Reduce Motion', 'instant']],
    stories: [['G1', 'built', 'Recipe Matrix import (a2cb1c7e2)'], ['G22', 'built', 'Selective import by name'], ['A02-1', 'partial', 'Three-step Import Recipes dialog', 'F185 Import with recipe ticks', 'step header, drop zone, tri-state tree, override note'], ['A02-2', 'new', 'Import summary (added, updated, operations, resources)']],
    where: '<span><b>Window:</b> F185 · Import.</span><span><b>Code:</b> <code>recipeMatrix.js</code> parseRecipeMatrix, recipeWorkbook, csvRows.</span>',
  },
});

// ================================================================ A03 Recipe editor graph (drawer with the ‹ tab)
const gNodes = (mode, dim) => `<div class="al-graph" style="${dim ? 'opacity:.35;filter:blur(1px)' : ''}">${U.arrows(780, 640, [['M380 72L250 128'], ['M248 198L248 266'], ['M300 302L546 302'], ['M600 112L600 266', 1], ['M600 336L600 408'], ['M248 336L248 410']])}
${U.term(342, 36, 'Previous Elements')}${U.node(196, 130, 'Form Slab', 'Carpenters', '1 - 3', '16.00 - 48.00 hrs')}
${U.node(196, 268, 'Pour Concrete', 'Concrete Crew', '1 - 2', mode === 'err' ? 'DURATION ERROR' : '10.00 hrs', (mode === 'err' ? 'er' : 'yd') + (mode === 'sel' ? ' sel' : ''))}
${U.node(548, 44, 'Columns / Erect', 'Erect Columns', null, 'Recipe Link', 'lk')}${U.node(548, 268, 'Strip Formwork', 'Carpenters', '1 - 1', '8.00 hrs')}
${U.term(210, 412, 'Next Elements')}<div class="al-node loe" style="left:548px;top:410px"><b>LOE Formwork in use</b>level of effort<span class="h">0 - ∞ hrs</span></div>
${U.lab(300, 92, 'FS')}${U.lab(256, 226, 'FS')}${U.lab(398, 290, 'SS', '24')}${U.lab(606, 182, 'FaS', '0 ⚠', true)}${U.lab(606, 362, 'FS')}${U.lab(256, 366, 'FS')}</div>`;
const editor = (mode, dim = false) => `<div class="al-in" style="padding:12px 18px;gap:8px"><div class="al-row">${U.fi('Recipe Name <span style="color:var(--acc)">ⓘ</span>', 'Slabs', 330)}${U.fi('Notes', 'Floor slabs poured in bays', 330)}</div><div class="al-gtb">${dd('View Everything', 150)}<span class="al-lbl" style="margin-left:6px">Construction ▾</span><span style="flex:1"></span><span title="Auto Layout">⧉</span>${U.btn('⇄ Connect Task ▾', 'o')}${U.btn('Create Task', 'g')}</div>${gNodes(mode, dim)}</div>`;
board({
  file: 'A03-recipe-graph', code: 'A03', name: 'Recipe editor: the task graph', ext: 'F185 recipe graph and operations table (G3, recipeEdit.js)', lives: '<b>Project Recipes · click a recipe</b> (drawer with the ‹ tab back to the list).',
  views: [
    { id: 'after', label: 'After', html: chrome(`<div class="lg">${pt(U.drawer(bgModel, editor(''), { tab: '‹' }), 'F185 recipe graph with Previous / Next nodes, ops table edits (9a6ea47d1)', 'drag-to-link, label editing, View Everything filter, Connect Task, zoom')}${nw('<div class="lgfoot">Recipe Link node (green) = an External link to another recipe · LOE node (dashed) = level of effort spanning tasks</div>')}</div>`, [L('<b>Drag from a task edge</b> to another task: a link FS 0 appears; <b>click the type cell</b> to pick FS SS FF SF FaS SaS FaF SaF; <b>click the lag cell</b> to type hours.', '<b>Exact types</b> show a yellow type cell: read as FS / SS / FF / SF flagged exact (G28, owner decision).', '<b>Double-click a task</b> to open its card (A04); the yellow dot on Pour Concrete is the continuity mark (A05).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${U.drawer(bgModel, editor('err'), { tab: '‹' })}<div class="erl"><b>DURATION ERROR</b> on Pour Concrete: <code>el.$.Aera/50</code> uses a name the elements do not have.</div></div>`, [L('<b>A task whose duration cannot be computed</b> turns red with DURATION ERROR; Apply is greyed until it is fixed.', 'The recipe gets the red triangle in the list (A01).')]) },
  ],
  side: {
    must: ['Drawer with ‹ back tab; Recipe Name ⓘ and Notes pill fields', 'Grey toolbar: View Everything ▾, auto layout icon, Connect Task ▾, Create Task (green)', 'Previous Elements and Next Elements terminals', 'Task node: name, crew, crew icon with range, hours, status dot bottom right', 'Link label as two cells (type | lag); yellow type cell for exact types', 'Recipe Link (green) and LOE (dashed) nodes, green arrows for recipe links'],
    motion: [['Drag link', 'line follows the pointer; snaps on a node 120 ms'], ['Reduce Motion', 'nodes jump']],
    stories: [['G3', 'built', 'Recipe graph with Previous / Next nodes'], ['A03-1', 'partial', 'Editable graph as in ALICE', 'graph drawn from the ops table in F185', 'drag-to-link, label edit, View filter, Connect Task, zoom'], ['A03-2', 'new', 'Recipe Link and LOE nodes from External links'], ['G28', 'partial', 'Exact link types', 'read as SS / FF flagged exact (recipeMatrix.js)', 'zero gap in the engine (owner)']],
    where: '<span><b>Window:</b> F185 · recipe.</span><span><b>Code:</b> <code>recipeMatrix.parsePrecedence</code>, <code>recipeEdit.js</code>.</span>',
  },
});

// ================================================================ A04 / A05 floating task card over the graph
const TT = ['INFO', 'LABOR', 'EQUIPMENT', 'CRANES', 'MATERIALS', 'RATES', 'DURATION'];
const tcard = (on, body, o = {}) => U.drawer(bgModel, editor('sel', true), { tab: '‹', over: `<div class="al-tc" style="left:${o.x || 150}px;top:${o.y || 40}px;width:${o.w || 600}px"><div class="al-tch"><span>Assigned Resources</span><b>−</b></div>${U.itabs(TT, on, { badge: o.badge, ydot: o.ydot })}<div class="al-tcb">${body}</div><div style="display:flex;justify-content:flex-end;padding:0 12px 10px;color:#525252;font-size:12px">⚙ ▾</div></div>` });
const xr = '<span style="color:var(--bad);font-size:16px">×</span>';
const tLabor = `<span class="al-h3">Assigned Crew</span><div class="al-card al-row">${U.fi('Subcontractor', 'Concrete Company', 170, 'dd pl')}${U.fi('Type', 'Concrete Crew', 160, 'dd pl')}${U.fi('Min', '1', 60, 'c')}${U.fi('Max', '2', 60, 'c')}</div>`;
const tEquip = `<div style="text-align:center">${U.btn('+ Assign Equipment')}</div><span class="al-h3">Assigned Equipment</span>${[['Concrete pump', 'num_crews'], ['Select Equipment', '']].map(([t, q]) => `<div class="al-card al-row" style="align-items:center">${U.fi('Type', t, 190, 'dd' + (q ? '' : ' ph'))}${U.fi('Qty Required', q || 'Equation', 160, q ? '' : 'ph')}<span style="margin-left:auto">${xr}</span></div>`).join('')}<label class="al-row" style="align-items:center;font-size:12px">${U.cbx()} Does this operation require a Movable Crane?</label>`;
const tCrane = `<div style="text-align:center">${U.btn('Assign Crane')}</div><div class="al-card al-row" style="align-items:center">${U.fi('Type', 'Tower crane TC1', 200, 'dd')}<span style="margin-left:auto">${xr}</span></div><div class="al-err">No locations specified for this crane.</div>`;
const tMat = `<div style="text-align:center">${U.btn('+ Assign Material')}</div>${[['Concrete C32', 'Requires', 'el.volume'], ['Formwork shutters', 'Supplies', '1']].map(([m, a, q]) => `<div class="al-card al-row" style="align-items:center">${U.fi('Material', m, 170, 'dd')}${U.fi('Action', a, 120, 'dd')}${U.fi('Qty Required', q, 130)}<span style="margin-left:auto">${xr}</span></div>`).join('')}`;
const tRates = `<div style="text-align:center">${U.btn('+ Assign PR')}</div><span class="al-h3">Assigned Production Rates</span><div class="al-card al-row" style="align-items:center">${U.fi('Name', 'Concrete pour', 200, 'dd')}${U.fi('Qty / Hr', '25.00', 90, 'c')}<span style="margin-left:auto">${xr}</span></div>`;
const tInfo = `<div class="al-row">${U.fi('Operation Name', 'Pour Concrete', 220)}${U.fi('Number', '3', 70, 'c')}${U.fi('Precedence', '2FS', 120)}</div><span class="al-lbl">Precedence uses the Recipe Matrix grammar: number + type + lag in hours; ^ = previous element, $ = next element.</span>`;
const A04v = (on, body) => chrome(`<div class="lg">${pt(tcard(on, body, { badge: { CRANES: 1 }, ydot: 'DURATION' }), 'per-operation edits in the F185 operations table: precedence, crews, formula, continuity, calendar; resources from the book', 'the floating card with icon tabs and per-tab editing of equipment, cranes, materials, rates')}</div>`, [L(`<b>Click ${on}</b>: the tab shows only what this task uses; a red badge on a tab means rows in it are incomplete (CRANES: no location).`, '<b>Type → New …</b> in a dropdown opens Project Resources (A07) on that tab and assigns the new item here.')]);
board({
  file: 'A04-task-resources', code: 'A04', name: 'Task card: Assigned Resources', ext: 'F185 operations table (crew min / max, formula, continuity, calendar); resource pool from the Recipe Matrix (G6)', lives: '<b>Recipe graph · double-click a task</b> (card floats over the graph).',
  views: [
    { id: 'labor', label: 'LABOR', html: A04v('LABOR', tLabor) },
    { id: 'equip', label: 'EQUIPMENT', html: A04v('EQUIPMENT', tEquip) },
    { id: 'crane', label: 'CRANES', html: A04v('CRANES', tCrane) },
    { id: 'mat', label: 'MATERIALS', html: A04v('MATERIALS', tMat) },
    { id: 'rates', label: 'RATES', html: A04v('RATES', tRates) },
    { id: 'info', label: 'INFO', html: A04v('INFO', tInfo) },
  ],
  side: {
    must: ['Card floats over the dimmed graph: "Assigned Resources", − minimise, ⚙ ▾ at the foot', 'Icon tabs INFO, LABOR, EQUIPMENT, CRANES, MATERIALS, RATES, DURATION; red count badge, yellow dot', 'EQUIPMENT: + Assign Equipment, Type ▾, Qty Required (number or equation), red ×, Movable Crane question', 'CRANES: Assign Crane, "No locations specified for this crane."', 'MATERIALS Requires / Supplies; RATES + Assign PR, Qty / Hr'],
    motion: [['Card', 'opens 160 ms from the node'], ['Reduce Motion', 'instant']],
    stories: [['G4', 'built', 'Min / max crews per operation'], ['G6', 'built', 'Pool: crews, equipment, cranes, materials, rates'], ['G7', 'built', 'Materials Requires / Supplies'], ['A04-1', 'partial', 'Floating task card with icon tabs', 'F185 ops table edits', 'card layout, per-tab editing of equipment, cranes, materials, rates'], ['G21', 'partial', 'Crane locations and movable crane', 'fields kept on the resource', 'behaviour (no source)']],
    where: '<span><b>Window:</b> F185 · recipe · task card.</span><span><b>Code:</b> <code>recipeMatrix.js</code>, <code>materials.js</code>, <code>operations.js</code>.</span>',
  },
});

const chart2 = (err) => `<svg viewBox="0 0 250 168" width="100%" height="168" role="img" aria-label="Hours against number of crews"><text x="6" y="16" font-size="9" fill="#737373">9</text><text x="6" y="84" font-size="9" fill="#737373">8</text><text x="6" y="150" font-size="9" fill="#737373">7</text><rect x="24" y="12" width="218" height="134" fill="none" stroke="#DADADA"/>${[1, 2, 3].map(i => `<line x1="24" y1="${12 + i * 33.5}" x2="242" y2="${12 + i * 33.5}" stroke="#F0F0F0"/>`).join('')}${err ? '<rect x="25" y="13" width="216" height="132" fill="#EDEDED"/><text x="133" y="82" font-size="10.5" text-anchor="middle" fill="#525252">Invalid Duration Formula</text>' : '<line x1="24" y1="79" x2="242" y2="79" stroke="#0A7473" stroke-width="2"/>'}<text x="24" y="160" font-size="9" fill="#737373">1</text><text x="236" y="160" font-size="9" fill="#737373">2</text><text x="133" y="164" font-size="9" text-anchor="middle" font-style="italic" fill="#525252">Num Crews</text></svg>`;
const durBody = (f, v, o = {}) => `<span class="al-lbl">Task Duration <span style="color:var(--acc)">ⓘ</span></span><div class="al-res"><div class="fx${o.err ? ' er' : ''}"><code>${f}</code><div>${v}<small>${o.err ? 'Invalid Duration Formula' : 'duration hours'}</small></div></div><div style="padding:4px 6px">${chart2(o.err)}</div></div>
<div class="al-row" style="align-items:flex-end;gap:22px"><span class="al-f">Elastic Min${U.tg(false, true)}</span><span class="al-f">Elastic Max${U.tg(false, true)}</span><span class="al-f">Operation Continuity${U.tg(o.cont)}</span><span style="flex:1"></span><span class="al-f" style="width:200px;position:relative">Calendar<span class="al-i dd pl ${o.cal ? '' : 'ph'}">${o.cal || 'Override calendar'}</span>${o.open ? '<span class="al-card" style="position:absolute;top:52px;left:0;right:0;padding:4px 0;z-index:2;font-size:12px;color:#171717"><div style="padding:5px 12px">Default Calendar</div><div style="padding:5px 12px">Night Shift Calendar</div><div style="padding:5px 12px;background:#E6F2F1">Overtime Calendar</div></span>' : ''}</span></div>${o.warn || ''}
<span class="al-lbl">Selected Element Parameters <span style="color:var(--acc)">ⓘ</span></span><div>${U.chip('el.lateral_surface_area', '141.32 - 2317.68 ft²')}${U.chip('el.num_elements', '1 - 22')}${U.chip('el.surface_area', '1505.18 - 19444.66 ft²')}${U.chip('el.volume', '894.93 - 11450.16 ft³')}</div>
<span class="al-lbl">Resource Parameters</span><div>${U.chip('num_crews', '1 - 2')}${U.chip('num_crew_size', '5')}${U.chip('mat.concrete', '894.93 - 11450.16')}${U.chip('eq.concrete_pump', '1.00')}${U.chip('pr.concrete_pour', '25')}</div>`;
const fitWarn = nw(`<div class="al-err" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>Does not fit.</b> 10.00 h continuous, but the crew's Default Calendar has 8 h days. ${U.btn('Use Overtime Calendar (10 h)', 'o')}${U.btn('Turn continuity off', 'q')}</div>`);
const dcard = (f, v, o) => tcard('DURATION', durBody(f, v, o), { ydot: o.err ? null : 'DURATION', badge: o.err || o.warn ? { DURATION: 1 } : null, y: 16, w: 640 });
const gridCol = nw(W(H('Activities grid · column Continuous', 'Solvarium, same flag'), T(['Activity', 'Dur', 'Continuous', 'Calendar'], [['Slabs L2-B · Pour Concrete', '2 d', `${cb('on')} <span class="tag r">10 h &gt; 8 h</span>`, 'Default'], ['Slabs L1-A · Pour Concrete', '1 d', cb('on'), 'Default']])));
const f69 = W(H('Interruptions (F69)', 'traditional, kept'), T(['Activity', 'Mode', 'Pieces'], [['Slabs L2-B · Pour Concrete', '<b>Continuous</b>', '1'], ['Fit-out L1', 'Restrict', '3']]));
board({
  file: 'A05-task-continuity', code: 'A05', name: 'Task Continuity: the DURATION tab', ext: 'F185 op Continuous and calendar (G9, G19); F69 Interruptions and engine <code>a.intr.continuous</code> (kept)', lives: '<b>Task card · DURATION</b>; <b>Generate · Methods · Continuity</b> opens F69; Activities grid column <b>Continuous</b>.',
  views: [
    { id: 'on', label: 'Continuity on', html: chrome(`<div class="lg">${pt(dcard('1*8', '8.00', { cont: true }), 'continuity, formula and calendar per operation in the F185 ops table; continuityCheck (alice/operations.js)', 'this tab layout: result box, Hours vs Num Crews chart, toggles, parameter chips, yellow dots')}<div class="lg2">${gridCol}${f69}</div></div>`, [L('<b>Turn on Operation Continuity</b>: the task may not be split across non-working time; a yellow dot marks the DURATION tab and the node (A03).', '<b>One flag in three places</b>: this toggle, the grid column, F69. F69 keeps Interruptible and Restrict pieces.')]) },
    { id: 'nofit', label: 'Does not fit', html: chrome(`<div class="lg">${dcard('10', '10.00', { cont: true, warn: fitWarn })}</div>`, [L('<b>Type 10</b> with 8 h days: the warning says the task cannot be placed and offers two fixes; nothing changes until one is clicked.', 'The same check is a Validation row (Solvarium extras) and turns the recipe triangle orange (A01).')]) },
    { id: 'fixed', label: 'Override calendar', html: chrome(`<div class="lg">${dcard('10', '10.00', { cont: true, cal: 'Overtime Calendar', open: true })}</div>`, [L('<b>Open Calendar</b> and pick Overtime Calendar: only this task changes; one commit, one undo step.', 'Premium hours (factor 1.5 from the workweek) are reported, not added to engine cost (stated shortcut).')]) },
    { id: 'error', label: 'Error', html: chrome(`<div class="lg">${dcard('mat.concrete / pr.pouring', '#VALUE', { err: true })}</div>`, [L('<b>A formula that does not evaluate</b> shows #VALUE and greys the chart with "Invalid Duration Formula".', '<b>Elastic Min / Elastic Max</b> are drawn greyed: no source explains them (G30).')]) },
  ],
  side: {
    must: ['Task Duration ⓘ formula box, yellow result "duration hours", Hours vs Num Crews chart', 'Elastic Min, Elastic Max (greyed, no source), Operation Continuity toggles', 'Calendar: Override calendar (Default / Night Shift / Overtime)', 'Selected Element Parameters ⓘ and Resource Parameters chips', 'Yellow dot on DURATION and on the node; red badge when it cannot fit', 'Grid column Continuous and F69 write the same flag'],
    motion: [['Toggle', 'knob 140 ms ease-out'], ['Reduce Motion', 'instant']],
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

// ================================================================ A07 Project Resources (drawer, icon tabs)
const RT = ['LABOR', 'EQUIPMENT', 'CRANES', 'MILESTONES', 'MATERIALS', 'RATES', 'WORKWEEKS'];
const resPage = (on, body) => U.drawer(bgModel, `<div class="al-in">${U.head('res', 'Project Resources', 'Create and Edit the resources available to all plans for this project.', 'Note: Changing these will not impact any schedules previously generated.')}${U.itabs(RT, on)}${body}</div>`, { w: 72 });
const gear = '<span class="al-gear">⚙ ▾</span>';
const crewCard = (co, rows) => `<div class="al-card" style="display:flex;flex-direction:column;gap:8px"><a href="#c" style="color:var(--acc);font-weight:600;font-size:12.5px">${co}</a><div class="al-row" style="align-items:center"><span class="al-seg"><span class="on">${rows.length} Crews</span><span>Info</span></span><span style="flex:1"></span>${U.btn('+ Add Crew', 'sq')}</div>${rows.map(([c, n, r, cal]) => `<div class="al-card al-row" style="align-items:center">${U.fi('Crew', c, 180)}${U.fi('# Available', n, 70, 'c')}${U.fi('$ / hr', r, 70, 'c')}${U.fi('Calendar', cal, 120, 'dd')}${gear}</div>`).join('')}<div style="text-align:right">${gear}</div></div>`;
const pLabor = `<div style="display:flex;justify-content:flex-end;gap:8px">${U.btn('Create Crew')}${U.btn('Create Subcontractor', 'g')}</div><b style="font-size:13px">3 Subcontractors</b>${crewCard('Concrete Company', [['Concrete Crew', 2, '80', '1 Workweek'], ['Pump Crew', 1, '65', 'Night Shift']])}${crewCard('Formwork Co', [['Carpenters', 3, '50', '1 Workweek']])}<span class="al-lbl">1 Crew with Unassigned Subcontractors</span>`;
const pEquip = `<span class="al-h3">Create Equipment</span><div class="al-card al-row" style="align-items:center">${U.fi('Name', 'Excavator', 190, 'fill')}${U.fi('Quantity', '2', 70, 'c')}${U.fi('Cost / Hr', '500', 70, 'c')}<span style="flex:1"></span>${U.btn('Create Equipment', 'g')}</div><hr style="border:0;border-top:1px solid #EDEDED;width:60%"><span class="al-h3">3 Equipment</span>${[['Concrete pump', 2, '140'], ['Concrete truck', 4, '90'], ['Excavator', 2, '500']].map(([n, q, c]) => `<div class="al-card al-row">${U.fi('Equipment', n, 190)}${U.fi('Quantity', q, 70, 'c')}${U.fi('Cost / Hr', c, 70, 'c')}</div>`).join('')}`;
const pCrane = `<div style="display:flex;justify-content:flex-end">${U.btn('+ Create Crane')}</div><span class="al-h3">1 Crane</span>${pt(`<div class="al-card" style="display:flex;flex-direction:column;gap:8px"><div class="al-row" style="align-items:center"><span class="al-seg"><span class="on">Properties</span><span>Locations</span></span></div><div class="al-row">${U.fi('Name', 'Tower crane TC1', 160, 'dd')}${U.fi('Type', 'Moveable', 100, 'fill')}${U.fi('Radius - ft', '160', 70, 'c')}${U.fi('Move Time - hrs', '0', 80, 'c')}${U.fi('Qty of Cranes', '1', 70, 'c')}${U.fi('$ / Hr', '140', 70, 'c')}</div></div>`, 'crane fields kept on the resource from the Resource pool sheet', 'Locations tab and crane behaviour (no source shows it)')}`;
const pMat = `<span class="al-h3">Create Material</span><div class="al-card al-row" style="align-items:center">${U.fi('Name', 'Material name', 170, 'ph')}${U.fi('Type', 'Reusable', 110, 'dd pl')}${U.fi('Qty Available', '#', 80, 'c ph')}${U.fi('$ / Unit', '$', 70, 'c ph')}<span style="flex:1"></span>${U.btn('Create Material', 'g', true)}</div><span class="al-h3">3 Materials</span>${[['Formwork shutters', 'Reusable', 4, '0'], ['Concrete C32', 'Consumable', 900, '135'], ['Rebar', 'Consumable', 60, '980']].map(([n, t, q, c]) => `<div class="al-card al-row">${U.fi('Material', n, 170)}${U.fi('Type', t, 110, 'dd pl')}${U.fi('Qty Available', q, 80, 'c')}${U.fi('$ / Unit', c, 70, 'c')}</div>`).join('')}`;
const pRates = `<span class="al-h3">Create Production Rate</span><div class="al-card al-row" style="align-items:center">${U.fi('Name', 'PR name', 190, 'ph')}${U.fi('Qty / Hr', '#', 70, 'c ph')}<span style="flex:1"></span>${U.btn('Create Production Rate', 'g', true)}</div><span class="al-h3">2 PRs</span>${[['Concrete pour', '25'], ['Formwork', '12']].map(([n, q]) => `<div class="al-card al-row">${U.fi('Name', n, 190)}${U.fi('Qty / Hr', q, 70, 'c')}</div>`).join('')}`;
const pWeek = `<span class="al-h3">Create Workweek</span><div class="al-card al-row" style="align-items:center">${U.fi('Name', 'Workweek name', 190, 'ph')}<span style="flex:1"></span>${U.btn('Create Workweek', 'g', true)}</div><span class="al-h3">3 Assigned Workweeks</span><div class="al-card" style="display:flex;flex-direction:column;gap:10px"><b style="font-size:12.5px">Default workweek</b><span class="al-lbl">Total Weekly Work: 40 Working Hours</span><div class="al-row" style="gap:16px">${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => `<span class="al-f" style="align-items:center">${d}${U.tg(i < 5)}</span>`).join('')}</div><div class="al-row">${U.fi('Work Hours - 24hr time', '07:00 - 15:00', 160)}${U.fi('Overtime factor', '1.5', 90, 'c')}${U.btn('Overtime Hours', 'o')}</div></div>`;
const pMile = `<div class="al-drop" style="padding:50px">MILESTONES: the source shows the tab name only. Solvarium keeps milestones in the schedule; nothing new is drawn here.</div>`;
board({
  file: 'A07-project-resources', code: 'A07', name: 'Project Resources: labor, equipment, cranes, materials, rates, workweeks', ext: 'Resources tab and calendars (traditional, kept); Recipe Matrix Resource pool (G6)', lives: '<b>Resources</b> (drawer over the plan, A08 top bar); crews and calendars also stay in <b>Resources</b> and the calendar editor.',
  views: [
    { id: 'labor', label: 'LABOR', html: chrome(`<div class="lg">${pt(resPage('LABOR', pLabor), 'crews with cap and rate in Resources; subcontractor kept from the pool', 'subcontractor cards with their crews; pooled capacity (G20, engine change)')}</div>`, [L('<b>Create Subcontractor</b> groups crews; each crew keeps # Available, $ / hr and its workweek.', 'Pooled subcontractor capacity across crews needs an engine change (G20, owner).')]) },
    { id: 'equip', label: 'EQUIPMENT', html: chrome(`<div class="lg">${resPage('EQUIPMENT', pEquip)}</div>`, [L('<b>Type a Name</b> (autocomplete lists existing names): Create Equipment turns active; Quantity blank = ∞.', 'Equipment is held for the whole task (ALICE rule); levelling treats it as a resource.')]) },
    { id: 'crane', label: 'CRANES', html: chrome(`<div class="lg">${resPage('CRANES', pCrane)}</div>`, [L('<b>Locations</b> tab: drawn, not built (no source shows how locations act).', 'A task with a crane but no location shows the red line in its card (A04).')]) },
    { id: 'mat', label: 'MATERIALS', html: chrome(`<div class="lg">${resPage('MATERIALS', pMat)}</div>`, [L('<b>Reusable</b> stock is taken by Requires and returned by Supplies; <b>Consumable</b> is used up.', 'Stock repairs the order (G7, built).')]) },
    { id: 'rates', label: 'RATES', html: chrome(`<div class="lg">${resPage('RATES', pRates)}</div>`, [L('<b>Create Production Rate</b>: name + Qty / Hr; tasks use it as <code>pr.&lt;name&gt;</code>.', 'Rates are What If levers (A10).')]) },
    { id: 'week', label: 'WORKWEEKS', html: chrome(`<div class="lg">${resPage('WORKWEEKS', pWeek)}</div>`, [L('<b>Toggle days</b> and set hours; overtime factor 1.5 prices Overtime Hours.', 'Workweeks map to Solvarium calendars; the calendar editor stays the traditional place.')]) },
    { id: 'mile', label: 'MILESTONES', html: chrome(`<div class="lg">${resPage('MILESTONES', pMile)}</div>`, [L('<b>MILESTONES</b> tab: content not in any source.', 'Drawn as a pointer to the schedule\'s own milestones.')]) },
  ],
  side: {
    must: ['Drawer with × tab; resources illustration, title, subtitle, note pill', 'Icon tabs LABOR, EQUIPMENT, CRANES, MILESTONES, MATERIALS, RATES, WORKWEEKS (active = ringed icon + filled label)', 'Create forms as pill fields in a card with a green Create button, greyed until valid', 'Subcontractor cards: N Crews | Info segment, + Add Crew, crew rows with ⚙ ▾', 'Crane Properties / Locations; workweek day toggles, hours, overtime factor'],
    motion: [['Tab', 'ring moves 140 ms'], ['Reduce Motion', 'instant']],
    stories: [['G6', 'built', 'Resource pool from the book'], ['G29', 'built', 'Generated schedules keep their snapshot'], ['A07-1', 'partial', 'Project Resources drawer with icon tabs', 'Resources tab and calendars; pool imported', 'one drawer with icon tabs and create forms'], ['G20', 'partial', 'Subcontractor groups', 'subcontractor kept on the crew', 'pooled capacity (engine change)'], ['G14', 'built', 'Workweek with overtime']],
    where: '<span><b>Traditional:</b> Resources tab, calendar editor.</span><span><b>Code:</b> <code>recipeMatrix.js</code> pool, <code>operations.js</code> WORKWEEKS.</span>',
  },
});

// ================================================================ ALICE page frames (A08-A11): Create Your Plan, Explore Scenarios
const pill = (t, dis) => `<span class="ap-pill"${dis ? ' aria-disabled="true" style="opacity:.45"' : ''}>${t}</span>`;
const apTop = `<div class="ap-top"><b>Create Your Plan</b><span class="ico i" title="Plan help">i</span><span class="ap-sg">‹<span>6 / 6<small>SUPPORT GROUP</small></span>›</span><div class="ap-sl" role="slider" aria-label="Build-up of the model" aria-valuenow="6"><i></i></div>${pill('Recipes')}${pill('Resources')}${pill('Solutions')}</div>`;
const TREE = { Family: ['Floors (27)', 'Structural Columns (36)', 'Walls (8)'], Level: ['Level 1 (9)', 'Level 2 (9)', 'Level 3 (9)'], Recipe: ['Columns', 'Slabs', 'Core Walls', 'Foundations', 'Fit-out', 'No Recipe'], Properties: ['Custom', '· element_alice_zone', '· · North', '· · Centre', '· · South', '· element_alice_pour'] };
const apLeft = (tab, on) => `<div class="ap-left">${tabs(['Family', 'Level', 'Recipe', 'Properties', '…'], tab)}<div style="padding:8px"><span class="lgi ph">Search</span></div><div class="ap-tree">${TREE[tab].map((t, i) => `<div class="${i === on ? 'on' : ''}"><span class="mut">▸</span>${cb(i === on ? 'on' : '')}${t.startsWith('·') ? t : '⛓ ' + t}</div>`).join('')}</div></div>`;
// isometric 3 levels x 3 x 3 slab bays = 27 elements; st(L,i,j) gives the bay classes ('', 'rec', 'sel')
const isoP = (L, i, j) => [330 + (i - j) * 52, 70 + (i + j) * 30 + (2 - L) * 110];
const bay = (L, i, j, k) => { const p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, c]) => isoP(L, a, c).join(',')).join(' '); return `<polygon points="${p}" class="bay ${k}"/>`; };
const iso = (st, over = '') => `<svg viewBox="0 0 660 470" width="660" height="470" role="img" aria-label="Model: 3 levels of 9 slab bays">${[0, 1, 2].map(L => [[0, 0], [3, 0], [3, 3], [0, 3]].map(([a, c]) => { const [x, y] = isoP(L, a, c); return L ? `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 110}" stroke="#A8A29E"/>` : ''; }).join('') + [0, 1, 2].map(i => [0, 1, 2].map(j => bay(L, i, j, st(L, i, j))).join('')).join('')).join('')}${over}</svg>`;
const ctr = (L, i, j) => isoP(L, i + .5, j + .5);
const TOOLS = [['⬉', 'Select'], ['✋', 'Pan'], ['⬚', 'Box select'], ['✲', 'Explode'], ['⚙', 'Settings'], ['⚑', 'Milestones'], ['⛫', 'Cranes'], ['P', 'Properties'], ['G', 'Groups'], ['?', 'Help'], ['⇄', 'Adjacency Constraint']];
const apTools = (n) => `<div class="ap-tools">${n === 'adj' ? '' : `<span class="ap-cnt"><b>${n} selected</b> of 27 elements</span>`}<div class="ap-ic">${TOOLS.map(([g, t], i) => `<span class="${(n === 'adj' ? i === 10 : i === 0) ? 'on' : ''}" title="${t}">${g}</span>`).join('')}</div></div>`;
const apPage = (left, view, card, n) => `<div class="ap">${apTop}<div class="ap-body">${left}<div class="ap-view"><span class="ap-cube">TOP</span>${view}${card ? `<div class="ap-card">${card}</div>` : ''}${apTools(n)}</div></div></div>`;

// ================================================================ A08 Create Your Plan: elements, supports, assign a recipe
const L2sel = (L, i, j) => L === 2 && j === 0 ? 'sel rec' : L === 0 || (L === 1 && i < 2) ? 'rec' : '';
const L2none = (L, i, j) => L === 2 && j === 0 ? 'sel' : L === 0 || (L === 1 && i < 2) ? 'rec' : '';
const dashT = (on) => `<div class="lgtabs">${['1 Recipes', 'Supports', '3 Groups', 'Properties'].map(t => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
const cRec = `${dashT('1 Recipes')}<div class="lgbody"><div class="lbar" style="justify-content:flex-end">${B('▤ Assign Recipe')}</div><div class="ap-row"><a href="#r" style="color:var(--acc)">Slabs</a><span class="mut" style="margin-left:auto">3 elements</span></div></div>`;
const cSup = `${dashT('Supports')}<div class="lgbody"><span class="mut" style="font-size:12px">Elements this selection stands on. They are built first; the recipe's ^ links point at them.</span>${T(['Supported by', ''], [['⛓ Level 2 · bays A1-A3', B('×', 'dan')], ['⛓ Columns L2-L3 · grid A', B('×', 'dan')]])}${B('+ Add support')}</div>`;
const cMiss = `${dashT('1 Recipes')}<div class="lgbody"><div class="ldrop" style="padding:14px;text-align:left"><b>Missing Recipe</b><br>Create or assign a recipe describing the tasks required to build this element. Save time by assigning an existing recipe that has the same tasks.</div><div class="lbar" style="justify-content:flex-end">${B('▤ Assign Recipe', 'pri')}</div></div>`;
const chooseA = `<div class="dlg" style="width:720px;margin:24px auto">${H('Choose A Recipe To Assign', '', B('×'))}<div class="lgbody"><span class="mut" style="font-size:12px">Assign a recipe below for the currently selected elements. Or Create a new recipe using their attributes to calculate Duration.</span>${tb('<b>5 Recipes</b><span class="lgi ph" style="height:26px;width:150px">Filter</span><span class="lgi" style="height:26px;width:40px">0</span>–<span class="lgi ph" style="height:26px;width:60px">Max El</span>', ['↑↓', '↵'], B('+ New Recipe', 'pri'))}${T(['', 'Recipe', 'Tasks', 'Elements', 'Used By', 'Last Update'], [[B('Assign', 'pri'), 'Slabs', 5, '20 <b style="color:var(--acc)">+3</b>', '1 plan', '08-Jul-2026 @ 13:33'], [B('Assign'), 'Columns', 6, 304, '1 plan', '08-Jul-2026 @ 13:33'], [B('Assign'), 'Core Walls', 6, 80, '1 plan', '08-Jul-2026 @ 13:35'], [B('Assign'), 'Foundations', 6, 420, '1 plan', '08-Jul-2026 @ 13:35']], { n: [2, 3] })}</div></div>`;
board({
  file: 'A08-elements-supports', code: 'A08', name: 'Create Your Plan: elements, supports, assign a recipe', ext: 'IFC window with 4D (ifcBind.js), F185 Zones (placeholder model, IFC baseline G15 / G26), kept sequences (G16)', lives: '<b>Recipes · Plan</b> (new full-width page in F185); the IFC window stays for 4D.',
  views: [
    { id: 'recipes', label: '1 Recipes', html: chrome(`<div class="lg">${nw(apPage(apLeft('Level', 2), iso(L2sel), cRec, 3))}</div>`, [L('<b>Click a bay, Shift-click more</b>, or tick a tree node: the counter reads "3 selected of 27 elements" and the card lists the recipes on the selection.', '<b>Yellow</b> = has a recipe; teal outline = selected. The slider builds the model up support group by support group (6 / 6).', '<b>Recipes / Resources / Solutions</b> open A01, A07, A10.')]) },
    { id: 'supports', label: 'Supports', html: chrome(`<div class="lg">${apPage(apLeft('Level', 2), iso(L2sel), cSup, 3)}</div>`, [L('<b>Supports tab</b>: what this selection stands on; removing one frees the order.', 'Kept sequences (G16) are the same supports typed as text; both are kept by every search.')]) },
    { id: 'missing', label: 'Missing Recipe', html: chrome(`<div class="lg">${apPage(apLeft('Recipe', 5), iso(L2none), cMiss, 3)}</div>`, [L('<b>Selection with no recipe</b>: the card explains and offers Assign Recipe; the tree lists it under No Recipe.', 'A schedule run skips elements without a recipe and says how many.')]) },
    { id: 'choose', label: 'Choose a recipe', html: chrome(`<div class="lg"><div style="position:relative">${apPage(apLeft('Level', 2), iso(L2none), '', 3)}<div class="ap-scrim">${nw(chooseA)}</div></div></div>`, [L('<b>Assign</b> on a row adds the selection; Elements reads "20 +3" (already + would add).', '<b>+ New Recipe</b> starts a recipe whose formulas use the selected elements\' properties (el.volume, el.area).')]) },
  ],
  side: {
    must: ['Top bar: Create Your Plan, support group stepper 6 / 6, build-up slider, Recipes / Resources / Solutions', 'Left tree tabs Family / Level / Recipe / Properties (custom properties), search', 'Viewer: elements yellow when they have a recipe, selection outlined', 'Bottom: "N selected of M elements" and the tool row (select, pan, box, explode, settings, milestones, cranes, P, G, help, adjacency)', 'Card tabs N Recipes, Supports, N Groups, Properties; Assign Recipe', 'Missing Recipe; Choose A Recipe To Assign with "+3"'],
    motion: [['Select', 'outline 120 ms'], ['Slider', 'support groups fade in 160 ms'], ['Reduce Motion', 'instant']],
    stories: [['G15', 'built', 'Baseline from an IFC model (b3d317f72)'], ['G26', 'built', 'Placeholder model, re-zoning'], ['G16', 'built', 'Supports kept by every search'], ['A08-1', 'new', 'Create Your Plan page: tree, viewer, tool row, element card'], ['A08-2', 'new', 'Choose A Recipe To Assign']],
    where: '<span><b>Code:</b> <code>alice/zones.js</code>, <code>ifcModel.js</code>, <code>recipeEdit.setSequences</code>.</span><span><b>Viewer:</b> reuse the IFC window renderer, not a second one.</span>',
  },
});

// ================================================================ A09 Adjacent Groups (on the plan page)
const CH = [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2], [2, 2]];
const adjOver = (starts, links = 8) => { const p = CH.map(([i, j]) => ctr(2, i, j)); return `${links ? `<path d="M${p.slice(0, links + 1).map(q => q.join(' ')).join('L')}" stroke="#DC2626" stroke-width="3" fill="none"/>` : ''}${p.map((q, k) => starts.includes(k) ? `<text x="${q[0]}" y="${q[1] + 7}" text-anchor="middle" font-size="22" fill="#CA8A04">★</text>` : `<circle cx="${q[0]}" cy="${q[1]}" r="6" fill="#fff" stroke="#DC2626" stroke-width="2.5"/>`).join('')}`; };
const adjSt = (L) => L === 2 ? 'rec' : '';
const adjCard = (grp, n, st, feas, open) => `<div class="lgbody"><h3 style="margin:0;font-size:16px;font-weight:600">Adjacent Groups</h3><span class="lgi dd">${grp}</span>${open ? '<div class="ap-menu"><div>North</div><div>Centre</div><div class="on">Create New</div></div>' : ''}<div class="lrow" style="align-items:center">${F('Name', grp)}<a href="#d" style="color:var(--acc);font-size:12px;padding-top:16px">Delete</a></div><div class="ap-ro"><span>Number of elements: <b>${n}</b></span><span>Number of starting points: <b>${st}</b></span><span>Infeasibility check: <b class="${feas ? 'okt' : 'badt'}">${feas ? 'feasible' : 'infeasible'}</b></span></div><span style="font-size:12px">Point and Line size:</span><div class="ap-sl" style="flex:none;width:140px;height:3px"><i style="right:60px;top:-6px"></i></div><div class="ap-ic" style="width:max-content">${[['±', 'Add or remove elements'], ['✎', 'Link: click dot to dot, Shift-drag to chain'], ['⌫', 'Erase links'], ['★', 'Starting point']].map(([g, t], i) => `<span class="${i === 1 ? 'on' : ''}" title="${t}">${g}</span>`).join('')}</div></div>`;
board({
  file: 'A09-adjacency', code: 'A09', name: 'Adjacency constraint: Adjacent Groups', ext: 'F185 Adjacency tab (groups typed as a table, solveAdjacency, G8)', lives: '<b>Create Your Plan · tool row · Adjacency Constraint</b> (last tool on the A08 page); the F185 Adjacency table stays.',
  views: [
    { id: 'feas', label: 'Feasible', html: chrome(`<div class="lg">${pt(apPage(apLeft('Properties', 2), iso(adjSt, adjOver([0, 8])), adjCard('North', 9, 2, true), 'adj'), 'groups, links and starting points typed in the F185 Adjacency tab; work fronts solved (569d5895f)', 'drawing on the model: ± pen eraser star, the panel read-outs and toasts')}<div class="okl">Two work fronts from bays 1 and 9 meet in the middle; a bay starts when one linked neighbour is done.</div></div>`, [L('<b>Pick the group</b> in the dropdown (or Create New), then <b>✎ click dot to dot</b>; hold Shift and drag through dots to chain them; <b>⌫</b> erases links.', '<b>★</b> marks a starting point; links never join two groups. Toasts: "New adjacency group created", "Adjacency group was deleted".')]) },
    { id: 'create', label: 'Create New', html: chrome(`<div class="lg">${apPage(apLeft('Properties', 2), iso(adjSt, adjOver([], 0)), adjCard('Untitled', 0, 0, false, true), 'adj')}</div>`, [L('<b>Create New</b>: an empty group named Untitled; add elements with ± (here by the custom property element_alice_zone = North in the tree).', 'Number of elements counts as you add them.')]) },
    { id: 'infeas', label: 'Infeasible', html: chrome(`<div class="lg">${apPage(apLeft('Properties', 2), iso(adjSt, adjOver([])), adjCard('North', 9, 0, false), 'adj')}</div>`, [L('<b>0 starting points</b>: Infeasibility check reads infeasible and the search skips the group with that reason.', 'Also infeasible (Solvarium check): a linked part with no start.')]) },
  ],
  side: {
    must: ['Panel on the plan page: Adjacent Groups, group dropdown with Create New, Name, Delete', 'Number of elements, Number of starting points, Infeasibility check', 'Point and Line size slider', 'Tools ±, pen (Shift to chain), eraser, star', 'Red links and dots on the model, stars for starts', 'Toasts on create and delete'],
    motion: [['Link', 'line draws 120 ms'], ['Reduce Motion', 'line appears']],
    stories: [['G8', 'built', 'Adjacency constraint (569d5895f)'], ['A09-1', 'partial', 'Adjacent Groups drawn on the model', 'groups typed in the F185 Adjacency table', 'panel, drawing tools and model overlay']],
    where: '<span><b>Code:</b> <code>alice/adjacency.js</code> solveAdjacency.</span>',
  },
});

// ================================================================ A10 / A11 Explore Scenarios
const SCN = [['Unlimited', '#EAB308', '54 - 58', '$1,240k - $1,310k', [[54, 1310], [56, 1284], [58, 1240]]], ['Concrete Crew 3', '#EF4444', '57 - 60', '$1,196k - $1,214k', [[57, 1214], [60, 1196]]], ['Extra crane', '#9333EA', '57 - 59', '$1,200k - $1,222k', [[57, 1222], [58, 1210], [59, 1200]]], ['Base Parameters', '#2563EB', '61 - 64', '$1,150k - $1,180k', [[61, 1180], [62, 1166], [64, 1150]]]];
const sx = (d) => 70 + (d - 52) * 38, sy = (c) => 310 - (c - 1130) * 1.45;
const scat = (sel, many) => `<svg viewBox="0 0 640 370" width="640" height="370" role="img" aria-label="Cost against time in calendar days, one colour per scenario">${[52, 54, 56, 58, 60, 62, 64, 66].map(d => `<line x1="${sx(d)}" y1="20" x2="${sx(d)}" y2="310" stroke="#EDEDED"/><text x="${sx(d)}" y="330" font-size="11" text-anchor="middle" fill="#737373">${d}</text>`).join('')}${[1150, 1200, 1250, 1300].map(c => `<line x1="70" y1="${sy(c)}" x2="610" y2="${sy(c)}" stroke="#EDEDED"/><text x="62" y="${sy(c) + 4}" font-size="11" text-anchor="end" fill="#737373">$${c.toLocaleString('en')}</text>`).join('')}<text x="340" y="360" font-size="12" text-anchor="middle" fill="#525252" font-style="italic">Time in Calendar Days</text><text x="18" y="170" font-size="12" text-anchor="middle" fill="#525252" font-style="italic" transform="rotate(-90 18 170)">Cost x $1000</text>${(many || SCN.flatMap(([, c, , , p]) => p.map(q => [q, c]))).map(([[d, k], c], i) => `<circle cx="${sx(d)}" cy="${sy(k)}" r="${sel === i ? 8 : 6}" fill="${c}"${sel === i ? ' stroke="#0A0A0A" stroke-width="2"' : ''}/>`).join('')}</svg>`;
const scCards = (hl) => `<b style="font-size:13px">4 Scenarios</b>${SCN.map(([n, c, d, k], i) => `<div class="sc-card${hl === i ? ' on' : ''}"><div><a href="#s" style="color:var(--acc);font-weight:600">${n}</a>${n === 'Base Parameters' ? '<div class="mut" style="font-size:12px">These parameters are everything you have defined on the Plan page.</div>' : ''}<div class="sc-m"><span class="ico w">!</span>${d} Days<span class="mut">${k}</span></div></div><span class="sc-dot" style="background:${c}"></span><span class="sc-g">⚙ ▾</span></div>`).join('')}`;
const esHead = (cmp) => `<div class="ap-top"><b>Explore Scenarios</b><span class="ico i">i</span><span style="flex:1"></span>${B('⇪ Compare Solutions', cmp ? 'pri' : '', !cmp)}${pill('+ What If')}</div>`;
const esPage = (left, right, cmp) => `<div class="ap" style="height:auto">${esHead(cmp)}<div class="es-body"><div><span style="font-size:12px;color:#525252">Plot / Hide Solutions</span><div class="lbar" style="margin:6px 0 4px">${SCN.map(([n, c]) => `<span class="sc-dot" style="background:${c};width:14px;height:14px" title="${n}"></span>`).join('')}</div>${left}</div><div class="es-right">${right}</div></div></div>`;
const LEV = { LABOR: [['Concrete Crew', '2', '3'], ['Carpenters', '3', '3']], EQUIPMENT: [['Tower crane TC1', '1', '2'], ['Concrete pump', '2', '2']], MATERIALS: [['Formwork shutters', '4', '4']], RATES: [] };
const wiCard = (tab) => `<div class="sc-card" style="display:block;padding:0">${H('What If', '', B('×'))}<div class="lgbody">${F('Name', 'Extra crane')}${F('Describe What\'s Different', 'IE. Available Carpenter crews changed from 2 to 3', 'ph')}<div class="lbar">${B('Reset')}${B('Create Solution', 'pri')}<span style="flex:1"></span>${tog('Saturate all resources', false)}</div><div class="lgtabs">${Object.keys(LEV).map(t => `<span class="${t === tab ? 'on' : ''}">${t}</span>`).join('')}</div>${LEV[tab].length ? T(['Resource', 'Now', 'What if'], LEV[tab].map(([r, a, b]) => [r, a, sel(b)]), { n: [1] }) : '<div class="ldrop" style="padding:16px">No Production Rates Assigned</div>'}</div></div>`;
board({
  file: 'A10-what-if', code: 'A10', name: 'Explore Scenarios: What If', ext: 'F185 What if tab (whatIf.js), Scenarios window and generative chat (kept)', lives: '<b>Create Your Plan · Solutions</b> (A08 top bar) and <b>Schedule ribbon · Method · What if</b>; the Scenarios window stays.',
  views: [
    { id: 'list', label: 'Scenarios', html: chrome(`<div class="lg">${pt(esPage(scat(), scCards(2)), 'What if levers, saturate and the scenario list with day and cost ranges in F185 (06bcba547)', 'this page: Plot / Hide Solutions dots, Cost vs Time in Calendar Days chart, scenario cards with colour and gear menu')}</div>`, [L('<b>Click a colour dot</b> under Plot / Hide Solutions to hide or show that scenario on the chart.', '<b>Gear ▾</b> on a card: Rename, Duplicate, Delete. Base Parameters is the plan as set on Create Your Plan.')]) },
    { id: 'whatif', label: '+ What If', html: chrome(`<div class="lg">${esPage(scat(), wiCard('EQUIPMENT') + scCards(-1))}</div>`, [L('<b>+ What If</b> opens the card on top of the list: name it, describe it, change caps per tab, then <b>Create Solution</b>; the new scenario gets its own colour.', '<b>Saturate all resources</b> lifts every cap at once; <b>Reset</b> returns to Base Parameters.')]) },
    { id: 'empty', label: 'No rates', html: chrome(`<div class="lg">${esPage(scat(), wiCard('RATES') + scCards(-1))}</div>`, [L('<b>RATES with no rate</b> on any task: "No Production Rates Assigned".', 'Add a rate in Project Resources · RATES (A07).')]) },
  ],
  side: {
    must: ['Title Explore Scenarios, Compare Solutions (greyed until two are ticked), + What If', 'Plot / Hide Solutions colour dots', 'Chart Cost x $1000 against Time in Calendar Days, one colour per scenario', 'N Scenarios cards: name, colour, warning mark, day range, cost range, gear menu', 'What If card: Name, Describe What\'s Different, Reset, Create Solution, Saturate all resources, tabs LABOR / EQUIPMENT / MATERIALS / RATES'],
    motion: [['New scenario', 'card slides in 160 ms, dots fade in'], ['Reduce Motion', 'instant']],
    stories: [['G25', 'built', 'What If levers'], ['G29', 'built', 'Scenarios keep their snapshot'], ['A10-1', 'partial', 'Explore Scenarios page', 'levers and list in F185 What if', 'chart page, colour per scenario, card fields Name / Describe / Reset']],
    where: '<span><b>Code:</b> <code>alice/whatIf.js</code>, <code>windows/F185WhatIf.jsx</code>.</span>',
  },
});

const MANY = [[57, 1222], [57.5, 1216], [58, 1210], [58, 1206], [58.5, 1203], [59, 1200], [59, 1197], [60, 1196]].map(q => [q, '#9333EA']);
const solCard = `<div class="sc-card" style="display:block;padding:0">${H('Extra crane', '8 solutions')}<div class="lgbody">${T(['', 'Days', 'Cost', 'Crews'], [[cb(), '57', '$1,222k', '7'], [cb('on'), '58', '$1,206k', '6'], [cb('on'), '59', '$1,200k', '6'], [cb(), '60', '$1,196k', '5']], { n: [1, 2, 3], sel: [1, 2] })}<div class="lbar">${B('Analyze solution', 'pri')}${B('Apply to schedule')}</div></div></div>`;
const cmp = `<div class="sc-card" style="display:block;padding:0">${H('Compare Solutions', '2 ticked')}${T(['', 'Extra crane #2', 'Extra crane #3', 'Δ'], [['Working days', '58', '59', '+1'], ['Cost', '$1,206k', '$1,200k', '−$6k'], ['Peak crews', '6', '6', '0'], ['Crane idle h', '41', '28', '−13'], ['Finish', '07-Oct-2026', '08-Oct-2026', '+1 d']], { n: [1, 2, 3] })}</div>`;
const obj = W(H('Optimize settings', 'Solvarium (no ALICE screen shows this)'), tb('<b>5 objectives</b> · drag to rank', ['↑↓', 'alt+↑↓']) + T(['Rank', 'Objective', 'Target'], [['1', 'Minimize duration', 'end 30-Sep-2026'], ['2', 'Minimize number of crews', '-'], ['3', 'Minimize idle cost', 'Concrete Crew'], ['4', 'Maximize compactness by area', 'Level'], ['5', 'Minimize constraint tardiness', '-']], { n: [0] }) + `<div class="lgbody"><div class="lrow">${F('Preset', 'ALICE Default', 'dd')}${F('Max run time', '30 s')}</div>${tog('Prioritize precedence logic over resource logic', true)}</div>`);
const owner = W(H('Waiting for the owner'), T(['Row', 'What', 'Why it waits'], [['G17', 'Binary .mpp import', 'dependency or server converter; MS Project XML is read'], ['G20', 'Subcontractor pooled capacity', 'engine change'], ['G28', 'Exact ties FaS / SaS / FaF / SaF', 'engine change'], ['G21', 'Crane rules', 'no source'], ['G30', 'Elastic Min / Max', 'no source']]));
board({
  file: 'A11-optimize-solutions', code: 'A11', name: 'Solutions: pick, compare, optimize', ext: 'Optimize (objective.js, weighted, kept), F90 rows alice-ranked / alice-cost, F185 scatter', lives: '<b>Explore Scenarios · click a scenario</b>; ranked objectives in <b>Schedule ribbon · Calculate · Optimize</b>.',
  views: [
    { id: 'sols', label: 'Solutions', html: chrome(`<div class="lg">${pt(esPage(scat(1, MANY), solCard, true), 'solutions scatter and pick in F185 What if (06bcba547)', 'one scenario\'s solutions on this page, tick to compare, Apply to schedule')}</div>`, [L('<b>Click a scenario name</b>: the chart shows only its solutions; <b>click a dot</b> or a row to select it, <b>tick two</b> to enable Compare Solutions.', '<b>Analyze solution</b> opens it as a schedule version; <b>Apply to schedule</b> is one undo step.')]) },
    { id: 'compare', label: 'Compare Solutions', html: chrome(`<div class="lg">${esPage(scat(1, MANY), nw(cmp), true)}</div>`, [L('<b>Compare Solutions</b>: two ticked solutions side by side with the deltas.', 'ALICE shows the button; its contents are not in any source, so this table is drawn (NEW).')]) },
    { id: 'optimize', label: 'Optimize (Solvarium)', html: chrome(`<div class="lg"><div class="lg2">${pt(obj, 'ranked objectives with presets and run time as F90 row alice-ranked (a2cb1c7e2); weighted Optimize kept', 'the ranked list inside the Optimize window')}${owner}</div></div>`, [L('<b>Drag an objective</b> (or Alt+↑↓): the first decides, the next only breaks ties; weighted mode stays as a switch.', 'No ALICE frame shows objectives; this is Solvarium\'s own screen, kept apart.')]) },
  ],
  side: {
    must: ['Scenario solutions on the Explore Scenarios chart', 'Solution list with days, cost, crews; tick to compare', 'Analyze solution, Apply to schedule', 'Compare Solutions table with deltas', 'Ranked objectives (Solvarium) and owner rows with the reason'],
    motion: [['Select dot', 'ring 120 ms'], ['Reduce Motion', 'instant']],
    stories: [['G10', 'built', 'Ranked objectives (a2cb1c7e2)'], ['G12', 'built', 'Solutions scatter (06bcba547)'], ['G13', 'built', 'Cost report'], ['A11-1', 'partial', 'Solutions on the Explore Scenarios page', 'scatter and pick in F185 What if', 'per-scenario list, tick to compare, Apply'], ['A11-2', 'new', 'Compare Solutions table'], ['G17', 'new', 'Binary .mpp import (owner)']],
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
writeFileSync(R + '/Main.dc.html', K.page('ALICE canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">ALICE PARITY</span>canvas version 4 · 4 Nov 2026 · A2 Ledger · After only</span><h1>ALICE in Solvarium: every screen, matched</h1></div><p class="lead">One board per ALICE screen from the training videos and brochures: same panels, fields, labels, order and states. Drawn in the A2 Ledger direction (32 px rows, hairlines, toolbar with count and keys, one accent) on Solvarium tokens; ALICE's brand and skin are not copied. Gap list docs/roadmap/alice-parity.md; GridCraft link docs/roadmap/gridcraft-link.md. Sample project: ${PROJ} (synthetic).</p>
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
  let rh = BH;
  codes.forEach((c, i) => { const x = BOARDS.find(q => q.code === c); rh = Math.max(rh, x.h); b[x.file] = { x: i * (Wb + gx), y, w: Wb, h: x.h, title: x.title, is_interactive: true }; });
  y += rh + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-04T00:00:00Z' }, title: 'ALICE in Solvarium: every screen, A2 Ledger', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards, ' + nS + ' stories (' + cnt('built') + ' built, ' + cnt('partial') + ' partial, ' + cnt('new') + ' new)');
