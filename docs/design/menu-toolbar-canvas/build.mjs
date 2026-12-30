import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [captureDir, interFont] = process.argv.slice(2);
assert(interFont, 'Usage: node build.mjs CAPTURE_DIR INTER_WOFF2');
const src = new URL('./', import.meta.url);
const capture = JSON.parse(await readFile(join(captureDir, 'capture.json'), 'utf8'));
const js = await readFile(new URL('board.js', src), 'utf8');
const css = await readFile(new URL('board.css', src), 'utf8');
const font = (await readFile(interFont)).toString('base64');
const tokenCss = Object.entries(capture.viewports[2040].tokens).map(([name, value]) => '--' + name + ':' + value).join(';');

capture.toolbars = {
  file: [
    ['Project files', [['f:F190', 'New Schedule', true], ['file:projects', 'Open / Projects'], ['file:save', 'Save Version']]],
    ['Interchange', [['f:F16', 'Import Schedule'], ['f:F12', 'Export Schedule'], ['file:recent-exports', 'Recent Exports']]],
  ],
  edit: [
    ['Edit history', [['edit:undo', 'Undo'], ['edit:redo', 'Redo']]],
    ['Activities', [['edit:add', 'Add Activity', true], ['f:F01', 'Activity Properties'], ['f:F15', 'Links'], ['f:F26', 'Bulk Editing']]],
  ],
  view: [
    ['Views', [['view:gantt', 'Activity Gantt', true], ['view:data', 'Activities Table'], ['f:F20', 'Layouts & Columns'], ['f:F24', 'Filters & Sort'], ['view:crit', 'Critical Path Filter']]],
    ['Panels', [['title-bar', 'Title bar'], ['view:p-insp', 'Inspector Dock']]],
  ],
  project: [
    ['Project setup', [['f:F23', 'Project Properties', true], ['f:F03', 'Calendars & Shifts'], ['f:F214', 'Multi-Project Workspace']]],
    ['Reference plan', [['f:F209', 'Baselines'], ['f:F36', 'Compare Versions']]],
  ],
  schedule: [
    ['Calculate', [['sched:cpm', 'Schedule (F9)', true], ['sched:level', 'Level'], ['f:F19', 'Scheduling Options'], ['f:F10', 'Calculation Report']]],
    ['Track', [['f:F218', 'Update Progress'], ['sched:lookahead', 'Look-Ahead']]],
  ],
  resources: [
    ['People & assignments', [['f:F17', 'Resources Dictionary', true], ['f:F11', 'Assignments Grid'], ['f:F51', 'Crews, Skills & Teams']]],
    ['Demand & cost', [['f:F14', 'Resource Usage'], ['f:F44', 'Levelling Results'], ['f:F32', 'Cost Components']]],
  ],
  analysis: [
    ['Quality & logic', [['f:F85', 'DCMA Check', true], ['f:F06', 'Float & Criticality'], ['f:F53', 'Logic Trace']]],
    ['Risk & comparison', [['f:F66', 'Monte Carlo'], ['f:F112', 'As-Planned vs As-Built'], ['f:F113', 'Time Impact Analysis']]],
  ],
  reports: [
    ['Publish', [['rep:tab', 'Reports Workspace', true], ['f:F47', 'Print Preview'], ['rep:recent', 'Recent Exports']]],
    ['Progress reporting', [['f:F116', 'RAG Status Pack'], ['f:F46', 'Earned Value'], ['rep:lookahead-xls', 'Look-Ahead Excel']]],
  ],
  tools: [
    ['Assist & automate', [['f:F217', 'Skedy (F8)', true], ['f:F206', 'Skills & Playbooks'], ['f:F173', 'MCP Clients']]],
    ['Setup', [['f:F216', 'Check Setup'], ['f:F171', 'Add-ins'], ['f:F28', 'Palette & Hotkeys']]],
  ],
  help: [
    ['Learn', [['f:F220', 'How-to Center', true], ['f:F221', 'Practice Lessons'], ['help:glossary', 'Glossary'], ['help:tour', 'Guided Tour']]],
    ['Support', [['f:F92', 'Help & Hotkeys'], ['f:F102', 'What’s New']]],
  ],
};

for (const menu of capture.menus) {
  assert(capture.toolbars[menu.id]?.length);
  for (const [, shortcuts] of capture.toolbars[menu.id]) {
    for (const [key] of shortcuts) {
      assert(key === 'title-bar' || menu.items.some(item => item.id === key), menu.id + ' has an unmatched command ' + key);
    }
  }
}

const inlineImage = async file => 'data:image/png;base64,' + (await readFile(join(captureDir, file))).toString('base64');
for (const [width, v] of Object.entries(capture.viewports)) {
  v.before = await inlineImage('before-' + width + '.png');
  v.old = await inlineImage('old-' + width + '.png');
}
const captured = JSON.stringify(capture).replaceAll('<', '\\u003c');
const glyph = key => capture.fixedToolbar.find(item => item.id === 'oe-tb-tb-' + key)?.svg ||
  capture.menus.find(menu => menu.id === 'tools').items.find(item => item.id === 'f:F28').svg;
const controls = (feature, intent) => 'data-feature="' + feature + '" data-does="' + intent + '"';
const restore = controls('MTC02', 'Restore the top title bar');
const select = controls('MTC03', 'Preview Old UI or New UI');
const customize = controls('MTC04', 'Customize the visible buttons and pinned screens');

const options = [
  {
    id: 'a', name: 'A · Split menus', recommendation: 'Recommended. Switch to the toolbar in one click and open the command menu with the adjacent arrow.',
    tryIt: 'Click Schedule, Resources or Reports. Open the complete command list with the arrow beside the menu name.',
    accepts: 'Click a label to switch the toolbar with the dropdown closed. Click its arrow or press the menu accelerator to open all commands.',
  },
  {
    id: 'b', name: 'B · Menus that switch the toolbar', recommendation: 'A single menu click opens the existing command list and selects its toolbar. Escape closes the list and keeps the toolbar selected.',
    tryIt: 'Click Schedule, Resources or Reports. The command list opens under the toolbar, and the toolbar stays selected after Escape.',
    accepts: 'Click a menu once to open its dropdown below the toolbar. Escape closes the dropdown and leaves the toolbar selected.',
  },
];

function story(id, kind, summary, location, does, accept, gap) {
  return '<div class="st" data-feature="' + id + '"><span class="sid">' + id + '</span><span class="stat ' + kind + '">' +
    (kind === 'partial' ? 'Partial' : 'New') + '</span><div class="stt">' + summary + '</div>' +
    '<span class="src">' + location + '</span>' + (gap ? '<span class="gap">' + gap + '</span>' : '') +
    '<div class="tkt"><span><b>Location:</b> ' + location + '</span><span><b>Does:</b> ' + does +
    '</span><span><b>Blocked by:</b> Owner selection</span><span><b>Accept:</b> ' + accept + '</span></div></div>';
}

for (const option of options) {
  const filename = option.id === 'a' ? 'A-split-menus.dc.html' : 'B-linked-menus.dc.html';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Solvarium toolbar · ${option.name}</title>
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900;font-display:swap}:root{${tokenCss}}
${css}</style>
</head>
<body>
<main class="board" data-screen="S05" data-option="${option.id}">
<header class="intro">
  <h1>${option.name}</h1>
  <p>${option.recommendation}</p>
  <p><b>Extends:</b> S05 New UI navigation · <b>Lives in:</b> Solvarium mode, Riverside Depot demo</p>
  <div class="controls">
    <div class="vw"><div class="segment" role="group" aria-label="Design comparison">
      <button type="button" data-compare="before" data-state="before">Before</button>
      <button type="button" data-compare="after" data-state="toolbar">After</button>
    </div></div>
    <div class="segment" role="group" aria-label="Interface version">
      <button type="button" data-interface="old" ${select}>Old UI</button>
      <button type="button" data-interface="new" ${select}>New UI</button>
    </div>
    <label for="width">Viewport <select id="width">
      <option value="2040">2040 × 1000</option><option value="1440">1440 × 900</option>
      <option value="1024">1024 × 768</option>
    </select></label>
  </div>
  <p>${option.tryIt}</p>
</header>
<div class="viewport">
  <div class="frame option-${option.id}" aria-label="Riverside Depot toolbar prototype">
    <img class="still" alt="Riverside Depot before the proposed toolbar change" hidden>
    <div class="after-view slice top-slice" aria-hidden="true"></div>
    <div class="after-view nav">
      <div class="menubar">
        <div class="menu-strip" role="${option.id === 'a' ? 'tablist' : 'menubar'}" aria-label="File through Help"></div>
        <button class="icon-action restore" type="button" ${restore} hidden>Show title bar</button>
        <button class="icon-action find" type="button" ${controls('MTC02', 'Search existing menu commands and F-numbers')}>${glyph('search')}<span>Search menus &amp; F# (Ctrl+K)</span></button>
      </div>
      <div class="tools" role="toolbar" aria-label="Schedule toolbar">
        <div class="tool-scroll"></div>
        <button class="gear" type="button" aria-label="Customize toolbar" title="Customize toolbar" ${customize}>${glyph('customize')}<span>Customize…</span></button>
      </div>
    </div>
    <div class="after-view workspace" role="img" aria-label="Riverside Depot Gantt with the planner workflow bar, activity dates and schedule bars"><div class="slice"></div></div>
    <div class="after-view slice status-slice" aria-hidden="true"></div>
    <div class="popup" role="menu" hidden></div>
    <div class="toast" role="status" hidden></div>
  </div>
</div>
<dialog aria-labelledby="dialog-title">
  <header><h2 id="dialog-title">Search menus &amp; F#</h2><button type="button" class="done" ${controls('MTC02', 'Close the review dialog')}>Done</button></header>
  <input type="search" aria-label="Search commands or screens">
  <div class="choices"></div>
  <footer><button type="button" class="reset" ${controls('MTC04', 'Restore toolbar defaults and clear review pins')} hidden>Reset defaults</button></footer>
</dialog>
<aside class="details">
  <h2>What it must show</h2>
  <section class="part" data-feature="MTC01"><span class="parttag">PARTIAL · MTC01 · Menu-specific toolbars</span>
    <p class="note pn"><b>Open any menu.</b> Its full command list and shortcuts are still available. The visible shortcuts change with the selected menu.</p>
  </section>
  <section class="new" data-feature="MTC02"><span class="newtag">NEW · MTC02 · Visible title-bar recovery</span>
    <p class="note"><b>View › Hide title bar.</b> The title bar folds. Show title bar stays next to Search menus &amp; F#. Search for “title bar” to restore it by keyboard.</p>
  </section>
  <h2>Motion</h2>
  <p>The command row changes in place. Left and Right step through menus, Up and Down move through commands, and Escape closes the dropdown. Search, restore and Customize stay within the desktop viewport.</p>
  <h2>Stories</h2>
  ${story('MTC01', 'partial', 'Each of the ten menus has a useful toolbar.', 'app/src/workspace/nav/OptionENavBar.tsx and optionEModel.ts', 'Reuse the existing action IDs, checks, accelerators and F-numbers in each menu. Start on Schedule.', option.accepts + ' Check all ten toolbars and all registered F-numbers through the existing palette.', 'Exists: complete dropdowns and a fixed toolbar. Missing: toolbar selection by menu.')}
  ${story('MTC02', 'new', 'Restore the title bar while it is folded.', 'OptionENavBar.tsx beside oe-search-btn and the existing fold-header palette action', 'Expose Show title bar only while the title bar is folded. Reuse the existing panel fold state and action.', 'Fold from View, restore from the visible button and the command palette, and verify after reload.')}
  ${story('MTC03', 'partial', 'Keep the interface version picker and planner workflow placement.', 'app/src/views/Header.tsx, workspace/shell/UiModeToggle.tsx and WorkflowBar.tsx', 'Gate the proposed toolbar to New UI in Solvarium mode. Keep the existing mode and workflow integration.', 'Switch Old UI and New UI, then enter and exit SDPM and Classic. Reopen an F-number and confirm its title, favourite, dock and deep link.', 'Exists: interface modes and workflow. Missing: integration of the selected toolbar design.')}
  ${story('MTC04', 'partial', 'Customize current-menu buttons and keep shared pins.', 'app/src/workspace/nav/OptionECustomizeModal.tsx and readOptionECustomPrefs', 'Reuse existing pinned F-numbers across all ten toolbars. Migrate hidden settings by action identity and allow a per-menu override. Keep Customize reachable.', 'Hide Update Progress, switch menus, pin F214 and reload. The hidden command stays in the dropdown, and the pin stays visible.', 'Exists: persisted hidden buttons and global pins. Missing: per-menu visibility.')}
  <h2>Where it lives</h2>
  <p>Before and Old UI are actual disposable Aside captures. After replaces the navigation strip at its native scale and keeps the captured workspace, planner stages, Gantt and status bar. Project commands report the selected action and F-number in this board preview.</p>
  <h2>States</h2>
  <ul>
    <li class="state" data-state="before">Before · Entry: Open the Riverside demo → Settings → New UI → Full. · Data: DEMO-RIV / Update 1 and the existing fixed toolbar.</li>
    <li class="state" data-state="toolbar">After · Entry: Open Riverside → Settings → New UI → any File–Help menu. · Data: DEMO-RIV / Update 1 and captured command IDs.</li>
    <li class="state" data-state="dropdown">Dropdown · Entry: Open any of the ten menus via ${option.id === 'a' ? 'its arrow' : 'its label'} or its Alt accelerator. · Data: Existing Option E commands and shortcuts.</li>
    <li class="state" data-state="folded">Title bar hidden · Entry: View → Hide title bar → Show title bar or search “title bar”. · Data: Existing header fold state.</li>
    <li class="state" data-state="customize">Customize · Entry: Toolbar → Customize → toggle a button or search for an F-number to pin. · Data: Current menu defaults and shared pins.</li>
    <li class="state" data-state="old">Old UI · Entry: Settings → Interface version → Old UI. · Data: DEMO-RIV / Update 1 and current grouped ribbon.</li>
  </ul>
</aside>
</main>
<script type="application/json" id="capture">${captured}</script>
<script>${js}</script>
</body>
</html>
`;
  await writeFile(new URL(filename, src), html);
  console.log(filename, html.length, 'bytes');
}
