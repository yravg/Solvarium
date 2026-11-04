// Model tab boards (owner change, 4 Nov; named Model by the owner, first proposed as Generate): one ribbon tab for ALICE and Intelligent Scheduling, built like the Assure tab
// (numbered workflow strip, the active step's views beside it, Tools, then menu toolbars). Replaces the Schedule-tab Intelligent group.
// The entry list is the one the app will keep (workspace/logic/ribbon.js); ALICE entries come from the ALICE session (deep link 59a73b001).
// Before = the real Assure ribbon (img/b-ribbon-assure.png, captured from the app at 1528 px).

// [label, source, opens (window and tab), stage ('built' or the stage that brings it), element it lands on inside the window]
// Each entry gets its own ribbon id rb-model-<slug>; ALICE entries open with openFeature('F185', { tab, token }) (deep link 59a73b001).
// F90 entries open F90 only: landing on the row needs a props.row in F90Window (scroll and highlight), not built yet.
export const GSTEPS = [
  ['Scope', [['BoQ to zones', 'IS02', 'F186', 'built', 'rb-f-F186'], ['Scope sets and location check', 'IS05', '', 'S3'], ['IFC model as scope', 'IS05', '', 'S6'],
    ['Open Recipe Matrix', 'ALICE', 'F185 recipes', 'built', 'f185-open'], ['Import recipes (selective)', 'ALICE', 'F185 recipes', 'built', 'f185-import'], ['Export Recipe Matrix', 'ALICE', 'F185 recipes', 'built', 'f185-export'], ['Recipe library', 'ALICE', 'F185 library', 'built', 'f185-library']]],
  ['Zones', [['Zone editor', 'IS04', '', 'S3'], ['Placeholder model', 'ALICE', 'F185 zones', 'built', 'f185-zones'], ['Baseline from IFC', 'ALICE', 'F185 zones', 'built', 'f185-ifc'], ['Re-zoning sweep', 'ALICE', 'F185 zones', 'built', 'f185-rezone']]],
  ['Methods', [['Methodology editor', 'IS03', '', 'S3'], ['Recipes: list, graph, operations', 'ALICE', 'F185 recipes', 'built', 'f185-list'], ['Crew ranges', 'ALICE', 'F185 recipes', 'built', 'f185-autoparam'], ['Durations from rates', 'ALICE', 'F185 recipes', 'built', 'f185-rates'],
    ['Adjacency groups', 'ALICE', 'F185 adjacency', 'built', 'f185-adjacency'], ['Kept sequences', 'ALICE', 'F185 adjacency', 'built', 'f185-sequences'], ['Continuity check', 'ALICE', 'F90', 'built', 'f90-row-alice-continuity'], ['Reusable materials', 'ALICE', 'F90', 'built', 'f90-row-alice-materials']]],
  ['Generate', [['Generate from template', 'IS07', '', 'S3'], ['Preview and cycle check', 'IS08', '', 'S3'], ['Generated schedule in the Gantt', 'IS01', '', 'S3'], ['Strategy generator', 'ALICE', 'F185 whatif', 'built', 'f185-generate']]],
  ['Optimize', [['Ranked objectives', 'ALICE', 'F90', 'built', 'f90-row-alice-ranked'], ['Fewest crews, trickle down', 'ALICE', 'F90', 'built', 'f90-row-alice-crews'], ['Adjacency fronts in search', 'ALICE', 'F90', 'built', 'f90-row-alice-adjacency'], ['Level a range', 'IS13', '', 'S7'], ['Activities and daily output', 'IS10', '', 'S7']]],
  ['Compare', [['Regenerate', 'IS09', '', 'S4'], ['What If and saturate', 'ALICE', 'F185 whatif', 'built', 'f185-whatif'], ['Scenarios', 'ALICE', 'F185 whatif', 'built', 'f185-scenarios'], ['Solutions scatter', 'ALICE', 'F185 whatif', 'built', 'f185-scatter'],
    ['Cost report', 'ALICE', 'F90', 'built', 'f90-row-alice-cost'], ['Apply (re-plans work left)', 'ALICE', 'F185 recipes', 'built', 'f185-apply'], ['Update scope', 'IS16', '', 'S7'], ['Cost versions and snapshots', 'IS17', '', 'S7']]],
  ['4D / Dashboard', [['4D in the IFC window', 'IFC', 'F12 ifc', 'built', 'f12-ifc'], ['Period map (4D)', 'IS18', '', 'S6'], ['Line of balance by zone', 'IS11', '', 'S5'], ['Look-ahead', 'IS12', '', 'S5'], ['Custom fields, bulk set', 'IS14', '', 'S5'], ['Export codes and BI', 'IS19', '', 'S5']]],
];
const STEP_FULL = ['Scope', 'Zones', 'Methods', 'Generate', 'Optimize', 'Compare and Regenerate', '4D / Dashboard'];
// Tools beside the strip: screens used at any step
export const GTOOLS = [['Generator options', 'IS06', '', 'S3'], ['Library', 'IS15', '', 'S7'], ['Skedy', 'IS20', '', 'S3']];
// Coloured toolbar icons (owner's global rule): the app's own full-colour set, the one the Assure toolbars use (logic/p6Icons.js).
import { P6_ICONS } from '../../../app/src/workspace/logic/p6Icons.js';
// keyword in the entry label -> icon id; first match wins
const ICON_BY = [['boq', 'import'], ['scope sets', 'filter'], ['ifc', 'stored-image'], ['open recipe', 'project-open'], ['import', 'import'], ['export recipe', 'export'], ['library', 'portfolios'],
  ['zone editor', 'wbs'], ['placeholder', 'box-template'], ['baseline', 'baselines'], ['re-zoning', 'reorganize'], ['methodology', 'trace-logic'], ['recipes', 'steps'], ['crew ranges', 'assign-resource'],
  ['durations', 'timescale'], ['adjacency', 'network'], ['sequences', 'rel-lines'], ['continuity', 'integrity'], ['materials', 'assignments'], ['template', 'project-new'], ['preview', 'print-preview'],
  ['gantt', 'gantt'], ['strateg', 'schedule'], ['ranked', 'sc-settings'], ['fewest crews', 'assign-by-role'], ['level', 'level'], ['activities', 'activities'], ['regenerate', 'refresh'], ['what if', 'global-change'],
  ['scenarios', 'layout-open'], ['scatter', 'chart-view'], ['cost report', 'report-run'], ['apply', 'commit'], ['update scope', 'update-progress'], ['cost versions', 'baseline-assign'], ['4d in', 'progress-line'],
  ['period map', 'timescaled'], ['line of balance', 'bars'], ['look-ahead', 'zoom-fit'], ['custom fields', 'udf'], ['codes', 'code-activity'], ['generator options', 'user-prefs'], ['skedy', 'hints'], ['p6', 'send-project'], ['crews', 'assign-by-role']];
export const iconOf = (label) => { const l = label.toLowerCase(), hit = ICON_BY.find(([k]) => l.includes(k)); return hit ? hit[1] : 'activities'; };
const ico = (label, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" style="flex:none">${P6_ICONS[iconOf(label)] || ''}</svg>`;
// the menu toolbars (behind More, Import shown): [toolbar, [entries]]; same screens as the steps, kept both ways (owner, 4 Nov)
const TOOLBARS = [['Import', ['BoQ', 'IFC model', 'Recipe Matrix']], ['IFC', ['Placeholder model', 'Baseline from IFC', '4D in the IFC window']], ['Methods', ['Methodology editor', 'Recipes', 'Adjacency groups']],
  ['Generate', ['Generate from template', 'Strategy generator', 'Preview and cycle check']], ['Optimize', ['Strategies', 'Fewest crews', 'Level a range']], ['Export', ['Export Recipe Matrix', 'Export codes and BI', 'Export to P6']]];
// The screen each step lands on today (a real screenshot from capture.mjs)
const ALICE_B = ['A01, A02, A06', 'A08', 'A03, A04, A05, A07, A09', '', 'A10, A11', 'A10, A11', ''];
const LAND = [['b-f186', 'BoQ to zones (F186)'], ['b-f185-zones-light', 'Recipes, Zones tab (F185)'], ['b-f185-recipes', 'Recipes, Recipes tab (F185)'], ['b-f185-whatif', 'Recipes, What if tab (F185)'], ['b-f90', 'PlanLab parity (F90), ALICE rows'], ['b-f185-whatif', 'Recipes, What if tab (F185)'], ['b-f12-ifc', 'Export and 4D binding, IFC 4D tab (F12)']];

export const GCSS = String.raw`
.gt{position:relative;width:1528px;height:340px;background-color:transparent;background:url(img/b-ribbon-assure.png) 0 0/1528px 200px no-repeat;font-family:Inter,system-ui,sans-serif}
.gt-sc{transform:scale(.7198);transform-origin:0 0;width:1528px;height:200px}
.gt .gtabs{position:absolute;left:128px;top:46px;width:800px;height:30px;background:#fff;display:flex;align-items:center;gap:11px;font-size:14px;white-space:nowrap;color:#262626}
.gt .gtabs span{height:30px;display:inline-flex;align-items:center}.gt .gtabs .on{font-weight:600;box-shadow:inset 0 -2px #171717}
.gt .gbody{position:absolute;left:0;top:0;width:1004px;height:98px;background:#fff;display:flex}
.gt .ggrp{flex:none;display:flex;flex-direction:column;border-right:1px solid #E5E5E5;padding:4px 10px 0}.gt .gcap{margin-top:auto;padding-bottom:4px;text-align:center;font-size:11px;color:#737373}
.gt .gsteps{display:flex;align-items:flex-start;padding-top:6px}
.gt .gst{width:60px;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:#525252;position:relative}
.gt .gst b{width:24px;height:24px;border-radius:12px;border:1.5px solid #D4D4D4;background:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:600;color:#525252;z-index:1}
.gt .gst:not(:last-child)::after{content:'';position:absolute;top:12px;left:42px;width:36px;border-top:1.5px solid #D4D4D4}
.gt .gst.on b{background:#0A7473;border-color:#0A7473;color:#fff}.gt .gst.on{color:#171717;font-weight:600}.gt .gst.dn b{border-color:#0A7473;color:#0A7473}
.gt .gvs{display:grid;grid-auto-flow:column;grid-template-rows:repeat(4,16px);gap:1px 10px;padding-top:2px;font-size:11.5px}
.gt .gvs span{display:flex;align-items:center;gap:5px;white-space:nowrap}.gt .gvs .off{color:#A3A3A3}.gt .off svg{filter:grayscale(1);opacity:.55}.gt .gvs kbd{font:600 9.5px ui-monospace,monospace;border:1px solid #D4D4D4;border-radius:3px;padding:0 3px;color:#737373}
.gt .gtb{display:flex;gap:8px;padding-top:4px;font-size:12.5px;white-space:nowrap}.gt .gtb .big{display:flex;flex-direction:column;align-items:center;gap:3px;width:40px}.gt .gtb .sm{display:flex;flex-direction:column;gap:4px}.gt .gtb .sm span{display:flex;align-items:center;gap:5px}
.gt .gpop{position:absolute;left:330px;top:150px;background:#fff;border:1px solid #D4D4D4;border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,.18);padding:8px 12px;display:grid;grid-template-columns:repeat(6,auto);gap:4px 22px;z-index:3;font-size:12.5px}
.gt .gpop h6{margin:0 0 4px;font:600 10.5px ui-monospace,monospace;letter-spacing:.06em;color:#737373}.gt .gpop div{display:flex;flex-direction:column;gap:5px}.gt .gpop span{display:flex;align-items:center;gap:6px;white-space:nowrap}
.gt .gmore{position:absolute;left:1200px;top:117px;font-size:12.5px;border:1px solid #D4D4D4;border-radius:5px;padding:3px 7px;background:#fff;color:#404040}
.gt .gtip{position:absolute;background:#171717;color:#fff;font-size:12px;border-radius:5px;padding:5px 8px;white-space:nowrap;z-index:3}
/* the sub-tab strip under the ribbon, same look as the app's .an-strip (Projects / Portfolio / Setup, Parity / Fuse / Cleanse ...) */
.mst{display:flex;align-items:stretch;gap:2px;min-height:33px;padding:0 12px;background:#fff;border-bottom:1px solid #E5E5E5;font:450 12.5px/16px Inter,system-ui,sans-serif;color:#525252}
.mst span{display:inline-flex;align-items:center;gap:5px;padding:0 10px;height:33px;white-space:nowrap}.mst .on{color:#171717;font-weight:600;box-shadow:inset 0 -2px 0 #0A7473}.mst .off{color:#A3A3A3}.mst .off svg{filter:grayscale(1);opacity:.55}
.mst kbd{font:600 9.5px ui-monospace,monospace;border:1px solid #D4D4D4;border-radius:3px;padding:0 3px;color:#737373}.mst .dd{margin-left:auto;font:400 10.5px ui-monospace,Consolas,monospace;color:#737373;display:inline-flex;align-items:center}
`;

export function drawGen({ board, K }) {
  const { nw, sn, flow, shot, tbl } = K;
  const pill = (s) => s === 'built' ? '<span class="pill ok">built</span>' : `<span class="pill warn">${s}</span>`;
  const ent = (e) => e[3] === 'built' ? `<span>${ico(e[0])}${e[0]}</span>` : `<span class="off">${ico(e[0])}${e[0]}<kbd>${e[3]}</kbd></span>`;
  const TABS = ['File', 'Home', 'Assist', 'Plan', 'Schedule', 'Resources', 'Analyse', 'Risk', 'Report', 'PlanLab', 'Assure', 'Model', 'Add-ins', 'Community', 'New'];
  // the Model ribbon at the app's 1528 px, scaled to the board; on = active step (0-based); tip = [x, y, text]
  const ribbon = (on, tip, more) => {
    const body = `<div class="gbody">
<div class="ggrp"><div class="gsteps">${STEP_FULL.map((n, i) => `<div class="gst${i === on ? ' on' : i < on ? ' dn' : ''}"><b>${i + 1}</b><span>${GSTEPS[i][0]}</span></div>`).join('')}</div><span class="gcap">Model-based scheduling</span></div>
<div class="ggrp" ><div class="gvs">${GSTEPS[on][1].map(ent).join('')}</div><span class="gcap">${GSTEPS[on][0]} views</span></div>
<div class="ggrp"><div class="gvs">${GTOOLS.map(ent).join('')}</div><span class="gcap">Tools</span></div></div>`;
    return `<div style="width:1100px;height:${more ? 250 : 144}px;overflow:hidden;position:relative"><div class="gt-sc"><div class="gt">
<div class="gtabs">${TABS.map(t => `<span class="${t === 'Model' ? 'on' : ''}">${t}</span>`).join('')}</div>
${nw(body, 'position:absolute;left:192px;top:78px;width:1004px;height:98px')}
<div class="gmore">More › 6</div>${more ? `<div class="gpop">${TOOLBARS.map(([n, l]) => `<div><h6>${n.toUpperCase()}</h6>${l.map(x => `<span>${ico(x)}${x}</span>`).join('')}</div>`).join('')}</div>` : ''}${tip ? `<div class="gtip" style="left:${tip[0]}px;top:${tip[1]}px">${tip[2]}</div>` : ''}</div></div></div>`;
  };
  // sub-tab strip for step i: one pill per view of the step; the first built one is on (as Fuse is on under Diagnose)
  const strip = (i) => { const list = GSTEPS[i][1], cur = list.findIndex(e => e[3] === 'built');
    return nw(`<div class="mst">${list.map((e, j) => `<span class="${j === cur ? 'on' : e[3] !== 'built' ? 'off' : ''}">${ico(e[0], 14)}${e[0].replace(/ \(.*\)/, '')}${e[3] !== 'built' ? `<kbd>${e[3]}</kbd>` : ''}</span>`).join('')}<span class="dd">Update 1 · step ${i + 1} ${STEP_FULL[i]}</span></div>`.replace('<div class="mst">', '<div style="width:1100px;height:24px;overflow:hidden"><div style="width:1528px;transform:scale(.7198);transform-origin:0 0"><div class="mst">') + '</div></div>', 'width:1100px'); };
  const slug = (l) => 'rb-model-' + l.toLowerCase().replace(/\(.*?\)/g, '').split(/[^a-z0-9]+/).filter(w => w && !['and', 'the', 'a', 'in', 'of', 'from', 'as'].includes(w)).slice(0, 3).join('-');
  const opens = (e) => !e[2] ? '—' : e[2].startsWith('F90') ? 'F90 (row link not built)' : e[2].replace(' ', ' · tab ');
  const rows = (list) => tbl(['Entry (from)', 'Opens', 'Stage', 'Ribbon id', 'Lands on'], list.map(e => [`${e[0]} <span style="color:#737373">· ${e[1]}</span>`, opens(e), pill(e[3]), `<code style="font-size:11px">${slug(e[0])}</code>`, e[4] ? `<code style="font-size:11px">${e[4]}</code>` : '—']), [260, 150, 60, 300, 230]);
  const view = (inner) => `<div class="v" style="background:#fff;position:relative;display:flex;flex-direction:column;gap:12px;padding-bottom:16px">${inner}</div>`;
  const pad = (h) => `<div style="padding:0 16px;display:flex;flex-direction:column;gap:10px">${h}</div>`;

  // ---------------------------------------------------------------- IS21 the Model tab (Before / After of the ribbon)
  const all = GSTEPS.flatMap(([s, l]) => l.map(e => [s, ...e])).concat(GTOOLS.map(e => ['Tools', ...e]));
  const notes = flow(sn('<b>Click a step</b>: its views show beside the strip and its first built screen opens; the step stays lit while you work there.'), sn('<b>Hover a grey entry</b>: tooltip "Coming in S3" (its stage); a click does nothing, the entry never hides.'), sn('<b>Click More › 6</b>: the Import, IFC, Methods, Generate, Optimize and Export toolbars, the same menu as on Assure.'));
  board({ file: 'IS21-model-tab', code: 'IS21', tier: 'S2', name: 'Model tab: one workflow tab for ALICE and Intelligent Scheduling, built like Assure',
    ext: 'Assure tab (shell/Ribbon.jsx AssureFlow, logic/ribbon.js assureFlow): numbered workflow strip, Diagnose views, Tools, Application Menu and Get External Data toolbars',
    lives: 'A new <b>Model</b> tab after Assure (tooltip and strip caption "Model-based scheduling: ALICE and Intelligent Scheduling"; nothing on it points to AI models). The Assure strip becomes a template: one descriptor per workflow tab, so Assure and Model share the code. The Schedule tab stays as it is.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-ribbon-assure', 'Assure tab today', 'Today: Assure is the only workflow tab (5 steps, Diagnose views, Tools, Application Menu, Get External Data). ALICE screens open from PlanLab and the Recipes window; Intelligent Scheduling has only BoQ to zones, reached through Features or search. No tab walks the generative workflow.') },
      { id: 'after', label: 'Model tab', html: view(ribbon(0) + strip(0) + pad(notes + tbl(['Step', 'Entry', 'From', 'Stage'], all.map(e => [e[0], e[1], e[2], pill(e[4])]), [140, 320, 80, 90]))) },
      { id: 'more', label: 'More open', html: view(ribbon(0, null, true) + `<div style="height:40px"></div>` + pad(flow(sn('<b>Click More › 6</b>: the Import, IFC, Methods, Generate, Optimize and Export toolbars; each entry opens the same screen as its step view (both kept, owner 4 Nov).'), sn('<b>Every icon</b> is the full-colour set the Assure toolbars use; not-built entries are greyed.')))) },
      { id: 'tip', label: 'Grey entry', html: view(ribbon(0, [560, 150, 'Scope sets and location check · Coming in S3']) + pad(notes)) },
    ],
    side: { must: ['Model tab after Assure; tooltip "Model-based scheduling: ALICE and Intelligent Scheduling", no AI-model wording', 'Seven numbered steps: Scope, Zones, Methods, Generate, Optimize, Compare and Regenerate, 4D / Dashboard', 'Active step lit, done steps outlined, as on Assure', 'The active step\'s views beside the strip, and again as a sub-tab strip under the ribbon (Assure pattern: every step has its own sub-tabs)', 'Tools: Generator options, Library, Skedy', 'Import, IFC, Methods, Generate, Optimize, Export toolbars behind More (6), coloured icons as on Assure', 'Every IS01..IS20 screen and every ALICE screen has exactly one entry', 'Not-built entries visible, greyed, stage tag and "Coming in S<n>" tooltip', 'Assure looks and tests the same (shared template)'],
      motion: [['Step click', 'views swap at once'], ['Reduce Motion', 'same']],
      stories: [['MOD-TAB', 'new', 'Model workflow tab for ALICE and Intelligent Scheduling']],
      where: '<span><b>Code:</b> logic/ribbon.js (one workflow descriptor each for Assure and Model; strings ws.model.*, testids model-*), shell/Ribbon.jsx (AssureFlow becomes a shared strip).</span><span><b>Test:</b> Assure ribbon suites unchanged; new test: every Model entry opens its window or shows its stage.</span>' } });

  // ---------------------------------------------------------------- IS22..IS28 one board per step
  GSTEPS.forEach(([s, list], i) => {
    const code = 'IS' + (22 + i), [img, where] = LAND[i], open = list.find(e => e[3] === 'built'), grey = list.filter(e => e[3] !== 'built');
    board({ file: code + '-model-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), code, tier: 'S2', name: `Model step ${i + 1}: ${STEP_FULL[i]}`,
      ext: `Model tab (IS21); lands on ${where}`,
      lives: `<b>Model</b> tab, step ${i + 1}. ${list.length - grey.length} of ${list.length} entries open a screen today; the rest show their stage.`,
      views: [
        { id: 'before', label: 'Before', html: shot(img, where + ' today', `Today: ${where} opens from its own menu or window, not from a workflow step.${grey.length ? ' Not built yet: ' + grey.map(e => e[0]).join(', ') + '.' : ''}`) },
        { id: 'after', label: `Step ${i + 1} on`, html: view(ribbon(i) + strip(i) + pad(flow(sn(`<b>Click ${s}</b>: step ${i + 1} lights and its views show beside the strip; ${open ? '"' + open[0] + '" opens' : 'nothing opens yet (no screen built)'}.`), sn('<b>Click a sub-tab</b> in the strip under the ribbon (as Fuse / Cleanse / Benchmark under Diagnose): its screen opens in place; ALICE ones open Recipes on their tab (deep link) or the PlanLab row; grey ones show their stage.')) + rows(list))) },
      ],
      side: { must: [`Step ${i + 1} lit, steps before it outlined`, `Sub-tab strip under the ribbon with the step's ${list.length} views, the open one underlined (as Assure: Parity / Fuse / Cleanse)`, `${list.length} entries in the views group, one per screen`, 'Built entries open their screen; grey ones show the stage', `Lands on ${where}`],
        motion: [['Step click', 'at once'], ['Reduce Motion', 'same']],
        stories: [['MOD-S' + (i + 1), 'new', `Model step ${i + 1} ${STEP_FULL[i]} and its views`]],
        where: `<span><b>Entries from:</b> ${[...new Set(list.map(e => e[1]))].join(', ')}.</span>${ALICE_B[i] ? `<span><b>ALICE boards:</b> ${ALICE_B[i]} on the ALICE canvas (claude.ai/artifact/JAaMKWfTBe1xbVh4yFhTon).</span>` : ''}${list.some(e => (e[2] || '').startsWith('F90')) ? '<span><b>Open:</b> F90 entries open F90 only; landing on the row needs props.row in F90Window.</span>' : ''}` } });
  });
}
