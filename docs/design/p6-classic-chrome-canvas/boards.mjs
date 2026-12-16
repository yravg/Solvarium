// All 4 focused feature boards for Classic Primavera P6 / OpenXER Full Chrome in P6 Mode.
// Covers 100% of PRD rows P6R-01..P6R-24 (PRR01..PRR24).
import { SAMPLE_PROJECT as S } from './sample-p6-chrome.js';
import { esc } from './kit.mjs';

function classicStatusBar(markFeature = false) {
  const wrap = markFeature ? ' class="p6c-status new" data-feature="PRR12"' : ' class="p6c-status"';
  const tag = markFeature ? '<span class="newtag">NEW · PRR12 · ETCHED STATUS BAR</span>' : '';
  return `<div${wrap}>${tag}
    <span class="p6c-scell"><span class="k">Project</span> <b>${esc(S.code)}</b></span>
    <span class="p6c-scell"><span class="k">User</span> <b>${esc(S.user)}</b></span>
    <span class="p6c-scell"><span class="k">DD</span> <b>${esc(S.dataDateDisplay)}</b></span>
    <span class="p6c-scell"><span class="k">DUR</span> <b>${esc(S.duration)}</b></span>
    <span class="p6c-scell"><span class="k">BAC</span> <b>${esc(S.bac)}</b></span>
    <span class="p6c-scell"><span class="k">Overloads</span> <b>${esc(S.overloads)}</b></span>
    <span class="p6c-scell"><span class="k">Finish</span> <b>${esc(S.finishDate)}</b></span>
    <span class="p6c-scell"><span class="p6c-wasm">${esc(S.engine)}</span> <b>Ready</b></span>
  </div>`;
}

function miniTableGantt(rows = S.activities) {
  const tRows = rows.map((r) => {
    const cls = r.kind === 'wbs' ? `l${r.lvl}` : r.selected ? 'sel' : '';
    const pre = r.kind === 'wbs' ? `<span class="p6c-tbox">-</span> ` : '';
    return `<div class="p6c-tr ${cls}"><span class="mono">${esc(r.id)}</span><span>${pre}${esc(r.name)}</span><span class="mono">${esc(r.orig)}</span><span class="mono">${esc(r.start)}</span><span class="mono">${esc(r.finish)}</span></div>`;
  }).join('');
  const gRows = rows.map((r, i) => {
    let bar = '';
    if (r.kind === 'wbs') bar = `<div class="p6c-bar wbs" style="left:${6 + i * 4}%;width:${76 - i * 10}%"></div>`;
    else if (r.kind === 'ms') bar = `<div class="p6c-ms"></div>`;
    else if (r.status === 'done') bar = `<div class="p6c-bar act" style="left:16%;width:18%"></div>`;
    else if (r.status === 'inprog') bar = `<div class="p6c-bar act" style="left:32%;width:10%"></div><div class="p6c-bar crit" style="left:42%;width:18%"></div>`;
    else if (r.crit) bar = `<div class="p6c-bar crit" style="left:60%;width:16%"></div>`;
    else bar = `<div class="p6c-bar rem" style="left:66%;width:18%"></div>`;
    return `<div class="p6c-grow">${bar}</div>`;
  }).join('');
  return `<div class="p6c-split">
    <div class="p6c-tbl">
      <div class="p6c-th"><span>ID</span><span>Activity Name</span><span>Orig</span><span>Start</span><span>Finish</span></div>
      ${tRows}
    </div>
    <div class="p6c-gantt">
      <div class="p6c-scale"><span>OCT 26</span><span>NOV 26</span><span>DEC 26</span><span>JAN 27</span><span>FEB 27</span></div>
      ${gRows}
      <div class="p6c-dd"></div>
    </div>
  </div>`;
}

function classicMenuBar(activeMenu = 'View', mark = false, interactive = true) {
  const items = [
    ['File', 'F'], ['Edit', 'E'], ['View', 'V'], ['Project', 'P'],
    ['Enterprise', 'N'], ['Tools', 'T'], ['Admin', 'A'], ['Help', 'H'], ['Solvarium', 'S'],
  ];
  const cls = mark ? 'p6c-menubar new' : 'p6c-menubar';
  const tag = mark ? '<span class="newtag">NEW · PRR03 · 24PX MENU BAR</span>' : '';
  return `<div class="${cls}"${mark ? ' data-feature="PRR03"' : ''}>${tag}
    ${items.map(([name, acc]) => {
      const lbl = name === activeMenu ? `<u>${name[0]}</u>${name.slice(1)}` : name;
      return interactive
        ? `<button type="button" class="p6c-mi${name === activeMenu ? ' open' : ''}" data-feature="PRR03" data-does="Open P6 ${name} menu (Alt+${acc})">${lbl}</button>`
        : `<span class="p6c-mi${name === activeMenu ? ' open' : ''}">${lbl}</span>`;
    }).join('')}
    <span class="r">P6 Mode · Classic Chrome · ${esc(S.code)}</span>
  </div>`;
}

function classicRibbon(mark = false, dark = false, interactive = true) {
  const mk = (tag, cls, feat, does, inner) => interactive
    ? `<button type="button" class="${cls}" data-feature="${feat}" data-does="${does}">${inner}</button>`
    : `<span class="${cls}">${inner}</span>`;
  const tabRow = `<div class="p6c-tabs">
    ${mk('tab', 'p6c-tab', 'PRR01', 'Switch to File ribbon group', 'File')}
    ${mk('tab', 'p6c-tab', 'PRR01', 'Switch to Home ribbon group', 'Home')}
    ${mk('tab', 'p6c-tab', 'PRR01', 'Switch to Plan ribbon group', 'Plan')}
    ${mk('tab', 'p6c-tab on', 'PRR01', 'Active Schedule ribbon group', 'Schedule')}
    ${mk('tab', 'p6c-tab', 'PRR01', 'Switch to Analyse ribbon group', 'Analyse')}
    ${mk('tab', 'p6c-tab', 'PRR01', 'Switch to Report ribbon group', 'Report')}
    ${mk('tab', 'p6c-tab', 'PRR06', 'Switch to Add-ins ribbon group', 'Add-ins')}
    <span class="p6c-rib-note">Ribbon 66px (saves 32px vs 98px modern)</span>
  </div>`;
  const rCls = mark ? 'p6c-ribbon new' : 'p6c-ribbon';
  const rTag = mark ? '<span class="newtag">NEW · PRR01 · COMPACT 66PX RIBBON</span>' : '';
  const gCls = mark ? 'p6c-rgrp new' : 'p6c-rgrp';
  const gTag = mark ? '<span class="newtag">NEW · PRR02 · DENSE COMMANDS</span>' : '';
  const pCls = mark ? 'p6c-rgrp part' : 'p6c-rgrp';
  const pTag = mark ? '<span class="parttag">PARTIAL · PRR06 · ZERO REMOVALS</span>' : '';
  return `${tabRow}<div class="${rCls}"${mark ? ' data-feature="PRR01"' : ''}>${rTag}
    <div class="${gCls}"${mark ? ' data-feature="PRR02"' : ''}>${gTag}
      <div class="p6c-rcmds">
        ${mk('btn', 'p6c-rbtn act', 'PRR02', 'Open Classic Gantt View', '<span class="ico-sq g">G</span><span>Gantt</span>')}
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR06', 'Open SolvaCost view', '<span class="ico-sq n">$</span>SolvaCost')}
          ${mk('btn', 'p6c-rmini', 'PRR06', 'Open Simulate view', '<span class="ico-sq g">S</span>Simulate')}
        </div>
      </div>
      <div class="p6c-rglbl">Screens</div>
    </div>
    <div class="p6c-rgrp">
      <div class="p6c-rcmds">
        ${mk('btn', 'p6c-rbtn bev', 'PRR02', 'Add new activity row', '<span class="ico-sq n">+</span><span>Add</span>')}
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Delete selected activity', '<span class="ico-sq r">×</span>Delete')}
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Link selected activities', '<span class="ico-sq n">L</span>Link')}
        </div>
      </div>
      <div class="p6c-rglbl">Edit</div>
    </div>
    <div class="p6c-rgrp">
      <div class="p6c-rcmds">
        ${mk('btn', 'p6c-rbtn bev', 'PRR02', 'Run CPM Schedule (F9)', '<span class="ico-sq n">F9</span><span>Schedule</span>')}
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Open Level Resources (Shift+F9)', '<span class="ico-sq a">Lv</span>Level')}
          ${mk('btn', 'p6c-rmini', 'PRR06', 'Open Schedule Options', '<span class="ico-sq n">Op</span>Options')}
        </div>
      </div>
      <div class="p6c-rglbl">Calculate</div>
    </div>
    <div class="p6c-rgrp">
      <div class="p6c-rcmds">
        ${mk('btn', 'p6c-rbtn bev', 'PRR02', 'Open Columns dialog', '<span class="ico-sq n">Cl</span><span>Columns</span>')}
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Open Group & Sort', '<span class="ico-sq n">Gr</span>Group')}
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Open Filters', '<span class="ico-sq a">Fl</span>Filters')}
        </div>
      </div>
      <div class="p6c-rglbl">Layout</div>
    </div>
    <div class="${pCls}"${mark ? ' data-feature="PRR06"' : ''}>${pTag}
      <div class="p6c-rcmds">
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Open Bars & Chart Details', '<span class="ico-sq g">Br</span>Bars')}
          ${mk('btn', 'p6c-rmini', 'PRR02', 'Open Timescale settings', '<span class="ico-sq n">Ts</span>Timescale')}
        </div>
        <div class="p6c-rstack">
          ${mk('btn', 'p6c-rmini', 'PRR06', 'Toggle Relationship Lines', '<span class="ico-sq r">Lg</span>Logic')}
          ${mk('btn', 'p6c-rmini', 'PRR06', 'Open Baselines Manager (F209)', '<span class="ico-sq a">BL</span>Baselines')}
        </div>
      </div>
      <div class="p6c-rglbl">Display</div>
    </div>
    <div class="p6c-rgrp p6c-ml-auto">
      <div class="p6c-rcmds">
        ${mk('btn', 'p6c-rbtn act', 'PRR07', 'Switch Chrome / Ribbon Style between Classic and Modern', '<span class="ico-sq n">P6</span><span>Chrome: Classic</span>')}
      </div>
      <div class="p6c-rglbl">Chrome</div>
    </div>
  </div>`;
}

function classicQuickBar(mark = false, interactive = true) {
  const mk = (cls, feat, does, inner) => interactive
    ? `<button type="button" class="${cls}" data-feature="${feat}" data-does="${does}">${inner}</button>`
    : `<span class="${cls}">${inner}</span>`;
  const cls = mark ? 'p6c-qbar new' : 'p6c-qbar';
  const tag = mark ? '<span class="newtag">NEW · PRR05 · CLASSIC QUICK BAR</span>' : '';
  return `<div class="${cls}"${mark ? ' data-feature="PRR05"' : ''}>${tag}
    ${mk('p6c-qbtn', 'PRR05', 'Open Filters', 'Filters')}
    ${mk('p6c-qbtn', 'PRR05', 'Open Sort', 'Sort')}
    ${mk('p6c-qbtn on', 'PRR05', 'Group by WBS', 'WBS')}
    <span class="p6c-qsep"></span>
    ${mk('p6c-qbtn', 'PRR05', 'Select timescale zoom', 'Week ▾')}
    ${mk('p6c-qbtn', 'PRR05', 'Zoom out', '-')}
    ${mk('p6c-qbtn', 'PRR05', 'Zoom in', '+')}
    <span class="p6c-qsep"></span>
    ${mk('p6c-qbtn', 'PRR06', 'Open Diagrams menu', 'Diagrams ▾')}
    ${mk('p6c-qbtn', 'PRR06', 'Open Formulas', 'Formulas')}
    <span class="p6c-qright">
      ${mk('p6c-qbtn on', 'PRR07', 'Activate Classic P6 skin & chrome', 'Classic')}
      ${mk('p6c-qbtn', 'PRR07', 'Switch to Modern Solvarium skin & chrome', 'Modern')}
      ${mk('p6c-qbtn', 'PRR05', 'Open Visual Template & Layout Switcher', 'Theme: P6 Default ▾')}
    </span>
  </div>`;
}

function classicDropdownMenu(mark = false) {
  const cls = mark ? 'p6c-menu new' : 'p6c-menu';
  const tag = mark ? '<span class="newtag">NEW · PRR04 · DENSE DROPDOWN</span>' : '';
  const rows = [
    { ico: 'F9', lbl: 'Schedule...', kb: 'F9', hov: true },
    { ico: 'Lv', lbl: 'Level Resources...', kb: 'Shift+F9' },
    { ico: 'Up', lbl: 'Update Progress...', kb: 'F24' },
    { sep: true },
    { ico: 'Fn', lbl: 'Find Activity...', kb: 'Ctrl+F' },
    { ico: 'Gr', lbl: 'Group and Sort...', kb: 'Ctrl+G' },
    { ico: 'Fl', lbl: 'Filter By...', kb: 'Ctrl+L' },
    { sep: true },
    { ico: 'BL', lbl: 'Maintain Baselines...', kb: 'F209' },
    { ico: 'GC', lbl: 'Global Change...', kb: 'F211' },
    { sep: true },
    { ico: '✓', lbl: 'Chrome Style: Classic P6', kb: '' },
  ];
  return `<div class="${cls}"${mark ? ' data-feature="PRR04"' : ''}>${tag}
    ${rows.map((r) => r.sep
      ? '<div class="p6c-msep"></div>'
      : `<div class="p6c-mrow${r.hov ? ' hov' : ''}"><span class="gut">${r.ico}</span><span class="lbl">${esc(r.lbl)}</span><span class="kb">${esc(r.kb)}</span></div>`
    ).join('')}
  </div>`;
}

function classicBottomDetails(tab = 'General', dock = 'Details', mark = false) {
  const tabs = ['General', 'Status', 'Predecessors', 'Successors', 'Resources', 'Steps', 'Codes', 'Notebook', 'More ▾'];
  const docks = ['Details', 'Trace Logic', 'Usage Profile', 'Usage Sheet'];
  let body = '';
  if (dock === 'Details' && tab === 'General') {
    body = `<div class="${mark ? 'p6c-form-grid new' : 'p6c-form-grid'}"${mark ? ' data-feature="PRR10"' : ''}>
      ${mark ? '<span class="newtag">NEW · PRR10 · 3-COL INSET FORM</span>' : ''}
      <div class="p6c-fpair"><label>Activity ID</label><div class="p6c-in">${esc(S.selectedId)}</div></div>
      <div class="p6c-fpair"><label>Activity Name</label><div class="p6c-in">${esc(S.selectedName)}</div></div>
      <div class="p6c-fpair"><label>Project</label><div class="p6c-in ro">${esc(S.code)}</div></div>
      <div class="p6c-fpair"><label>Activity Type</label><div class="p6c-in">Task Dependent ▾</div></div>
      <div class="p6c-fpair"><label>Duration Type</label><div class="p6c-in">Fixed Duration &amp; Units ▾</div></div>
      <div class="p6c-fpair"><label>Calendar</label><div class="p6c-in">${esc(S.selectedCalendar)}</div></div>
      <div class="p6c-fpair"><label>WBS</label><div class="p6c-in ro">${esc(S.selectedWbs)}</div></div>
      <div class="p6c-fpair"><label>Orig / Rem Dur</label><div class="p6c-in">22d / 14d</div></div>
      <div class="p6c-fpair"><label>Total Float</label><div class="p6c-in crit">0d (Critical)</div></div>
    </div>`;
  } else if (dock === 'Details' && tab === 'Predecessors') {
    body = `<div class="p6c-grids2${mark ? ' new' : ''}"${mark ? ' data-feature="PRR11"' : ''}>
      ${mark ? '<span class="newtag">NEW · PRR11 · SPREADSHEET MINI-TABLES</span>' : ''}
      <div>
        <div class="p6c-gtit">Predecessors (${S.predecessors.length})</div>
        <table class="p6c-mini-tbl"><thead><tr><th>ID</th><th>Activity Name</th><th>Type</th><th>Lag</th><th>Drv</th></tr></thead><tbody>
          ${S.predecessors.map((p, i) => `<tr class="${i === 0 ? 'sel' : ''}"><td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${esc(p.rel)}</td><td>${esc(p.lag)}</td><td>${p.driving ? 'Yes' : 'No'}</td></tr>`).join('')}
        </tbody></table>
      </div>
      <div>
        <div class="p6c-gtit">Resource Assignments (${S.resources.length})</div>
        <table class="p6c-mini-tbl"><thead><tr><th>Resource</th><th>Role</th><th>Bud</th><th>Act</th><th>Rem</th></tr></thead><tbody>
          ${S.resources.map((r, i) => `<tr class="${i === 0 ? 'sel' : ''}"><td>${esc(r.id)}</td><td>${esc(r.role)}</td><td>${esc(r.budUnits)}</td><td>${esc(r.actUnits)}</td><td>${esc(r.remUnits)}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>`;
  } else {
    body = `<div class="p6c-trace-box${mark ? ' part' : ''}"${mark ? ' data-feature="PRR13"' : ''}>
      ${mark ? '<span class="parttag">PARTIAL · PRR13 · DOCKED TRACE &amp; USAGE</span>' : ''}
      <div class="p6c-tnode"><b>A1030</b><br/><span class="muted-desc">Vibro-Hammer (Done)</span></div>
      <span class="p6c-tarr">FS 0d →</span>
      <div class="p6c-tnode sel"><b>A1040 (Selected)</b><br/><span>Sheet Piling · TF 0d</span></div>
      <span class="p6c-tarr">FS 0d →</span>
      <div class="p6c-tnode crit"><b>A1050</b><br/><span class="muted-desc">Tie-Rod &amp; Anchor</span></div>
    </div>`;
  }

  return `<div class="p6c-bp">
    <div class="${mark ? 'p6c-bp-bar new' : 'p6c-bp-bar'}"${mark ? ' data-feature="PRR09"' : ''}>
      ${mark ? '<span class="newtag">NEW · PRR09 · BEVELED DOCK SWITCHER</span>' : ''}
      <b>Activity Details</b>
      <div class="p6c-bp-sw">
        ${docks.map((d) => `<button type="button" class="${d === dock ? 'on' : ''}" data-feature="PRR09" data-does="Switch bottom dock to ${d}">${d}</button>`).join('')}
      </div>
      <button type="button" class="p6c-qbtn p6c-h20" data-feature="PRR13" data-does="Split 2nd bottom view">Split 2nd View</button>
      <span class="p6c-bp-meta">${esc(S.selectedId)} · ${esc(S.selectedName)}</span>
      <button type="button" class="p6c-qbtn p6c-h20" data-feature="PRR10" data-does="Select previous activity">Prev</button>
      <button type="button" class="p6c-qbtn p6c-h20" data-feature="PRR10" data-does="Select next activity">Next</button>
    </div>
    <div class="${mark ? 'p6c-ftabs new' : 'p6c-ftabs'}"${mark ? ' data-feature="PRR08"' : ''}>
      ${mark ? '<span class="newtag">NEW · PRR08 · RAISED FOLDER TABS</span>' : ''}
      ${tabs.map((t) => `<button type="button" class="p6c-ftab${t === tab ? ' on' : ''}" data-feature="PRR08" data-does="Open ${t} activity detail tab">${t}</button>`).join('')}
    </div>
    <div class="p6c-bp-body">${body}</div>
  </div>`;
}

export const BOARDS = [
  {
    code: 'P6R-01',
    file: 'P6R-01-classic-ribbon-menus.dc.html',
    screen: 'F07',
    waveClass: 'w1',
    waveLabel: 'WAVE 1',
    eyebrow: 'CLASSIC P6 / OPENXER RIBBON & MENU BAR',
    title: 'Compact Silver-Slate Ribbon, 24px Menu Bar & Dense Dropdowns',
    extendsText: 'Ribbon.jsx + P6MenuBar (Bar.jsx / Menu.jsx) + Gantt quick toolbar',
    livesIn: 'app/src/workspace/shell/shell-top.css, app/src/workspace/p6mode/p6mode.css, app/src/design/b1-screens.css',
    beforeImg: 'b-p6-ribbon.png',
    beforeCaption: 'Current Primavera P6 Mode has Classic P6 Table/Gantt (PR #56) but still wraps it in a 98px airy Modern Ribbon with rounded cards, teal pills, and wide padding.',
    defaultStatusHtml: classicStatusBar(false),
    notesHtml: `
      <div class="note"><b>Vertical Space Reclaimed:</b> Classic Ribbon shrinks from 98px to 66px (~32.6% savings) while keeping every command group, 20 P6 toolbars, and quick-action reachable.</div>
      <div class="note"><b>Keyboard &amp; Mouse Parity:</b> Alt+F/E/V/P/N/T/A/H opens the 24px Menu Bar; hover highlights entire 22px row in solid #1D4E89 steel blue with right-aligned shortcuts (F9, Ctrl+F).</div>
      <div class="note pn"><b>PRR06 Parity Gate:</b> Exists: all Ribbon, Quick Pin, Search (Ctrl+K), Level, Optimize, and Add-in commands in Modern chrome. Missing: automated DOM inventory parity guard under data-p6-chrome="classic".</div>
    `,
    mustShow: [
      '[PRR01] Compact 66px silver-slate Ribbon (--p6c-chrome-bg) with 1px beveled group frames and sharp 2px corners',
      '[PRR02] Dense command tiles (16px icons, 11px labels, beveled hover/active states) across all Ribbon groups',
      '[PRR03] Classic 24px Menu Bar (File..Solvarium) with underlined Alt-accelerators and solid steel-blue active state',
      '[PRR04] Dense 22px desktop dropdown menus with 26px left icon gutter, right-aligned shortcuts, and #1D4E89 hover',
      '[PRR05] Harmonized 28px Gantt quick-toolbar with sharp 2px beveled buttons and dividers',
      '[PRR06] Zero controls removed — every existing Ribbon, Search, Quick Pin, and Add-in button stays mounted',
      '[PRR07] Persisted header.p6Chrome (Classic | Modern) state synced with panels.js sanitize()',
    ],
    motion: [
      ['Menu Dropdown Open', 'Instant snap (0ms) — classic desktop menu feel; no bounce'],
      ['Ribbon Tab Switch', '120ms subtle opacity cross-fade on command groups'],
      ['Bevel Button Press', '1px inset shadow swap on mousedown'],
    ],
    where: [
      ['Ribbon CSS', 'app/src/workspace/shell/shell-top.css + app/src/design/b1-screens.css'],
      ['Menu Bar & Dropdown', 'app/src/workspace/p6mode/Bar.jsx, Menu.jsx, p6mode.css'],
      ['Store & Persistence', 'app/src/workspace/logic/panels.js (header.p6Chrome) + WindowHost.jsx'],
      ['Tokens', 'app/src/styles.css :root (--p6c-chrome-*)'],
    ],
    stories: [
      { id: 'PRR01', prdId: 'P6R-01', status: 'new', summary: 'Compact 66px silver-slate beveled Ribbon cutting ~33% vertical height', location: '.ws-host[data-mode="p6"][data-p6-chrome="classic"] .ribbon in shell-top.css & b1-screens.css', does: 'Compacts Ribbon from 98px to <=68px with --p6c-chrome-bg, 1px beveled group frames, and 2px corners', blockedBy: 'PRR07', accept: 'Measured .ribbon height <= 68px at 1600x900 with 0 overflow' },
      { id: 'PRR02', prdId: 'P6R-02', status: 'new', summary: 'Dense grouped Ribbon command tiles with 1px beveled hover/active states', location: 'app/src/workspace/shell/Ribbon.jsx + shell-top.css', does: 'Renders 16px/18px crisp icons and 11px labels inside beveled groups without wrapping', blockedBy: 'PRR01', accept: 'All Schedule/Edit/Calculate/Layout/Display/Assign commands clickable without clipping' },
      { id: 'PRR03', prdId: 'P6R-03', status: 'new', summary: 'Classic 24px Menu Bar with Alt-accelerators & steel-blue active tab', location: 'app/src/workspace/p6mode/Bar.jsx + p6mode.css', does: 'Renders 24px --p6c-chrome-bar menu strip with File..Solvarium and #1D4E89 open state', blockedBy: 'PRR07', accept: '.p6bar height is 24px (±1px) and Alt+V opens View menu' },
      { id: 'PRR04', prdId: 'P6R-04', status: 'new', summary: 'Dense 22px desktop dropdown menus with 26px left icon gutter & shortcuts', location: 'app/src/workspace/p6mode/Menu.jsx + ContextMenu CSS', does: 'Renders 22px rows, #EEF1F5 left icon gutter, right-aligned monospace shortcuts, #1D4E89/#FFFFFF hover, 1px dividers', blockedBy: 'PRR03', accept: 'Dropdown rows measure 22px with >=8.39:1 AAA hover contrast and 0 floating pill shadows' },
      { id: 'PRR05', prdId: 'P6R-05', status: 'new', summary: 'Classic Gantt quick-toolbar harmonization (28px, sharp 2px beveled controls)', location: 'app/src/views/GanttTab.jsx + b1-screens.css', does: 'Styles Filter, Sort, WBS, Zoom, Diagrams, Formulas, Classic/Modern, and Theme picker with sharp 2px bevels', blockedBy: 'PRR07', accept: 'Single non-wrapping row at 1600x900; all controls interactive' },
      { id: 'PRR06', prdId: 'P6R-06', status: 'partial', exists: 'All Ribbon, Quick Pin, Search (Ctrl+K), Level, Optimize, and Add-in commands exist in Modern chrome', missing: 'DOM parity guard confirming zero controls drop when data-p6-chrome="classic" is enabled', summary: 'Zero controls removed invariant across Top Header, Ribbon & Menu Bar', location: 'app/src/workspace/shell/Ribbon.jsx + HeaderNav.jsx', does: 'Preserves 100% of existing data-testid buttons and menus under Classic P6 Chrome', blockedBy: 'PRR01', accept: 'Automated DOM inventory diff between Modern and Classic chrome returns 0 removed testids' },
      { id: 'PRR07', prdId: 'P6R-07', status: 'new', summary: 'Persisted independent header.p6Chrome (classic | modern) store field', location: 'app/src/workspace/logic/panels.js (sanitize) + WindowHost.jsx', does: 'Stores header.p6Chrome defaulting to classic in P6 mode when p6Skin=classic; exposes data-p6-chrome on .ws-host', blockedBy: 'None', accept: 'Reload preserves header.p6Chrome; invalid values sanitize safely' },
    ],
    states: [
      { id: 'before', label: 'Before (Today)', entry: 'Open Solvarium in Primavera P6 Mode (Ribbon active)', data: 'Live 1600×900 capture of origin/main 3f2209ee1' },
      {
        id: 'after', label: 'After · Classic Ribbon', entry: 'Primavera P6 Mode with Classic Chrome active (default)', data: 'sample-p6-chrome.js → HTE-2026',
        bodyHtml: `${classicMenuBar('', true)}${classicRibbon(true)}${classicQuickBar(true)}${miniTableGantt()}`,
      },
      {
        id: 'dropdown', label: 'Menu Dropdown Open', entry: 'Click Tools (or Alt+T) on Classic 24px Menu Bar', data: 'sample-p6-chrome.js → HTE-2026',
        bodyHtml: `${classicMenuBar('Tools', false)}<div class="p6c-rel">${classicRibbon(false)}${classicQuickBar(false)}${miniTableGantt()}<div class="p6c-dd-pos">${classicDropdownMenu(true)}</div></div>`,
      },
      {
        id: 'maintain', label: 'Maintain 20 P6 Toolbars', entry: 'Ribbon > All Toolbars (Maintain) in Classic Chrome', data: 'sample-p6-chrome.js → HTE-2026',
        bodyHtml: `${classicMenuBar('', false)}${classicRibbon(false)}<div class="p6c-qbar"><span class="p6c-qbtn on">20 P6 Toolbars Active</span><span class="p6c-qbtn">Standard</span><span class="p6c-qbtn">Directory</span><span class="p6c-qbtn">Navigation</span><span class="p6c-qbtn">Tools</span><span class="p6c-qbtn">Display</span><span class="p6c-qbtn">Edit</span><span class="p6c-qbtn">Enterprise</span></div>${miniTableGantt()}`,
      },
    ],
  },

  {
    code: 'P6R-02',
    file: 'P6R-02-classic-bottom-details.dc.html',
    screen: 'P6BP',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'CLASSIC BOTTOM ACTIVITY DETAILS & ETCHED STATUS BAR',
    title: 'Raised Folder Tabs, Dense 3-Col Form, Mini-Tables & Etched Status Bar',
    extendsText: 'P6BottomPane (Header, General, Status, Links, Resources, BottomDockSwitcher) + .ws-status',
    livesIn: 'app/src/workspace/shell/shell-bottom.css, app/src/workspace/p6bp/*.jsx, app/src/design/b1-screens.css',
    beforeImg: 'b-p6-bottom-details.png',
    beforeCaption: 'Current P6BP bottom details uses rounded teal pill dock buttons, rounded inputs, and a flat modern status bar without desktop etched vertical dividers.',
    defaultStatusHtml: classicStatusBar(true),
    notesHtml: `
      <div class="note"><b>Raised Folder Tabs:</b> Active tab connects flush into the #FFFFFF pane body with 0px bottom seam; all 16 Activity Details tabs remain accessible via More ▾.</div>
      <div class="note"><b>Etched Status Bar:</b> Classic 22px desktop bar with 1px sunken/beveled vertical dividers across Project, User, Data Date, Duration, BAC, Overloads, Finish Date, and WASM badge.</div>
      <div class="note pn"><b>PRR13 Docked Views:</b> Exists: Trace Logic, Usage Profile, Usage Sheet, Split 2nd View, and resize handle. Missing: Classic P6 beveled toolbar and frame harmony across all 4 dock views.</div>
    `,
    mustShow: [
      '[PRR08] Raised folder-style desktop tabs (General..More) with sharp 2px top corners and flush active connection',
      '[PRR09] Compact 22px beveled bottom dock switcher (Details | Trace Logic | Usage Profile | Usage Sheet)',
      '[PRR10] Dense 3-4 column Activity Details form grid with 22px 1px inset inputs and tabular alignment',
      '[PRR11] Compact 22px spreadsheet-grid mini-tables for Predecessors, Successors, and Resources',
      '[PRR12] Classic 22px etched-cell desktop Status Bar with 1px vertical dividers and WASM badge',
      '[PRR13] Full preservation of Trace Logic, Usage Profile, Usage Sheet, Split 2nd View & resize handle',
    ],
    motion: [
      ['Folder Tab Switch', 'Instant swap (0ms) — classic desktop tab response'],
      ['Bottom Splitter Drag', '1:1 cursor tracking with live row-count reflow'],
      ['Cell Inline Edit', '1px focus ring (#1D5BB8) without shifting 22px row height'],
    ],
    where: [
      ['Bottom Pane CSS', 'app/src/workspace/shell/shell-bottom.css + app/src/design/b1-screens.css'],
      ['P6BP Components', 'app/src/workspace/p6bp/Header.jsx, General.jsx, Status.jsx, Links.jsx, Resources.jsx, BottomDockSwitcher.jsx'],
      ['Status Bar', 'app/src/design/b1.css + app/src/design/b1-screens.css (.ws-status)'],
    ],
    stories: [
      { id: 'PRR08', prdId: 'P6R-08', status: 'new', summary: 'Raised folder-style desktop tabs for Bottom Activity Details (all 16 tabs)', location: '.ws-bottom[data-screen="P6BP"] .ws-bp-tabs in shell-bottom.css & b1-screens.css', does: 'Renders sharp 2px top-corner folder tabs; active tab merges flush with #FFFFFF body; inactive tabs use #D8DFE9', blockedBy: 'PRR07', accept: 'All 16 P6 detail tabs remain reachable; active tab shows 0px bottom seam' },
      { id: 'PRR09', prdId: 'P6R-09', status: 'new', summary: 'Compact beveled bottom dock switcher (Details | Trace Logic | Usage Profile | Usage Sheet)', location: 'app/src/workspace/p6bp/BottomDockSwitcher.jsx + shell-bottom.css', does: 'Replaces rounded teal pills with 22px sharp beveled buttons and solid #1D4E89 active state', blockedBy: 'PRR07', accept: 'All 4 dock views switch cleanly via click and keyboard' },
      { id: 'PRR10', prdId: 'P6R-10', status: 'new', summary: 'Dense 3-4 column Activity Details form grid with 22px 1px inset inputs', location: 'app/src/workspace/p6bp/Header.jsx, General.jsx, Status.jsx + shell-bottom.css', does: 'Compacts General & Status forms into a dense 3-4 col grid with 22px inset inputs and tabular numerics', blockedBy: 'PRR08', accept: 'Editing Activity ID/Name/Duration commits cleanly with 0 layout jump' },
      { id: 'PRR11', prdId: 'P6R-11', status: 'new', summary: 'Compact spreadsheet-grid mini-tables for Predecessors, Successors & Resources', location: 'app/src/workspace/p6bp/Links.jsx, Resources.jsx, Grid.jsx', does: 'Renders 22px rows, 1px cell gridlines, and beveled column headers on silver-slate chrome', blockedBy: 'PRR08', accept: 'Inline Lag/Type/Units editing works with 0 horizontal overflow' },
      { id: 'PRR12', prdId: 'P6R-12', status: 'new', summary: 'Classic 22px etched-cell desktop Status Bar with 1px vertical dividers & WASM badge', location: 'app/src/design/b1-screens.css (.ws-status under data-p6-chrome="classic")', does: 'Draws sunken 1px/highlight vertical dividers between Project, User, DD, DUR, BAC, Overloads, Finish, and WASM', blockedBy: 'PRR07', accept: 'Measured .ws-status height is 22px with all cells readable and 0 overflow at 1600x900' },
      { id: 'PRR13', prdId: 'P6R-13', status: 'partial', exists: 'Trace Logic, Usage Profile, Usage Sheet, Split 2nd View, and resize handle already work in P6BP', missing: 'Classic P6 chrome framing and beveled toolbar harmony for all 4 dock views', summary: 'Preservation of Trace Logic, Usage Profile, Usage Sheet & Split 2nd View', location: 'app/src/workspace/p6bp/TraceLogicPane.jsx, UsageProfilePane.jsx, UsageSpreadsheetPane.jsx', does: 'Keeps all 4 docked views and resize/maximize controls fully functional inside Classic chrome', blockedBy: 'PRR09', accept: 'Switching to Trace Logic, Usage Profile, Usage Sheet, and Split 2nd View renders with 0 pageerrors' },
    ],
    states: [
      { id: 'before', label: 'Before (Today)', entry: 'Select activity A4 in P6 Mode with Bottom Activity Details open', data: 'Live 1600×900 capture of origin/main 3f2209ee1' },
      {
        id: 'after', label: 'After · General + Status Bar', entry: 'Select A1040 with General tab active in Classic Chrome', data: 'sample-p6-chrome.js → HTE-2026 / A1040',
        bodyHtml: `${classicQuickBar(false, false)}${miniTableGantt(S.activities.slice(0, 6))}${classicBottomDetails('General', 'Details', true)}`,
        statusHtml: classicStatusBar(true),
      },
      {
        id: 'grids', label: 'Predecessors & Resources', entry: 'Click Predecessors or Resources folder tab in P6BP', data: 'sample-p6-chrome.js → A1040 links & resources',
        bodyHtml: `${classicQuickBar(false, false)}${miniTableGantt(S.activities.slice(0, 6))}${classicBottomDetails('Predecessors', 'Details', true)}`,
        statusHtml: classicStatusBar(false),
      },
      {
        id: 'trace', label: 'Trace Logic Dock', entry: 'Click Trace Logic in bottom dock switcher', data: 'sample-p6-chrome.js → A1030 -> A1040 -> A1050',
        bodyHtml: `${classicQuickBar(false, false)}${miniTableGantt(S.activities.slice(0, 6))}${classicBottomDetails('General', 'Trace Logic', true)}`,
        statusHtml: classicStatusBar(false),
      },
    ],
  },

  {
    code: 'P6R-03',
    file: 'P6R-03-classic-panes-dialogs.dc.html',
    screen: 'F07',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'CLASSIC LEFT NAVIGATOR, RIGHT PROPERTY GRID & P6 MODAL DIALOGS',
    title: 'On-Demand Classic Panes (Item 117 Default Closed) & Steel-Blue Dialogs',
    extendsText: 'NavPanel + LeftRail + InspectorPanel + P6 Modal Windows (F9, F44, F24, F209, F211)',
    livesIn: 'app/src/workspace/shell/shell-left.css, shell-right.css, app/src/design/b1-screens.css',
    beforeImg: 'b-p6-panes.png',
    beforeCaption: 'Current Left Navigator uses rounded dark-teal pill selection and 28px rows; Right Properties uses modern collapsible cards instead of a classic 2-column Property Grid.',
    defaultStatusHtml: classicStatusBar(false),
    notesHtml: `
      <div class="note pn"><b>Item 117 Respected:</b> Exists: clean sessions start with Left Navigator and Right Inspector closed by default. Missing: Classic Chrome regression guard proving data-p6-chrome="classic" never auto-opens closed panes.</div>
      <div class="note"><b>Steel-Blue Dialog Frames:</b> Pressing F9 (Schedule), Shift+F9 (Level), F24, F209, or F211 opens crisp 2px desktop dialogs with 28px #1B3B6F/#FFFFFF (11.04:1 AAA) title bars.</div>
    `,
    mustShow: [
      '[PRR14] Clean session keeps Left Navigator & Right Inspector closed by default (Item 117 compliance)',
      '[PRR15] Classic Left Navigator: 24px steel-slate header, boxed -/+ expanders, 22px rows, solid #1D4E89 selection',
      '[PRR16] Classic 1px beveled Left Rail & Right Icon Strip preserving every rail shortcut',
      '[PRR17] Classic Right Inspector dense 2-column Property Grid with collapsible steel-slate categories (Agent tab clean)',
      '[PRR18] Classic P6 Modal Dialogs (F9, F44, F24, F209, F211) with 28px #1B3B6F title bars & crisp 2px frames',
      '[PRR19] Classic right-click Context Menus (22px rows, icon gutter, #1D4E89 hover, viewport-clamped)',
    ],
    motion: [
      ['Pane Open / Close', '120ms crisp width transition; 0ms when prefers-reduced-motion'],
      ['Category Collapse', 'Instant toggle on steel-slate Property Grid header'],
      ['Modal Dialog Open', '100ms opacity fade; Escape closes and returns focus'],
    ],
    where: [
      ['Left Navigator & Rail', 'app/src/workspace/shell/NavPanel.jsx, NavBody.jsx, LeftRail.jsx, shell-left.css'],
      ['Right Property Grid', 'app/src/workspace/shell/InspectorPanel.jsx, InspectorBody.jsx, shell-right.css'],
      ['P6 Modal Dialogs', 'app/src/workspace/windows/F09*, F44Window.jsx, F24*, F209Window.jsx, F211Window.jsx'],
    ],
    stories: [
      { id: 'PRR14', prdId: 'P6R-14', status: 'partial', exists: 'Item 117 (fix/panes-closed-by-default) enforces closed panes on clean session', missing: 'Classic Chrome verification ensuring enabling Classic P6 Chrome never auto-opens closed panes', summary: 'Strict compliance with Item 117 (default-closed panes on clean session)', location: 'app/src/workspace/logic/panels.js + WindowHost.jsx', does: 'Keeps left and right panes closed on clean load; applies Classic styling only when user opens them', blockedBy: 'PRR07', accept: 'Fresh session audit confirms both panes start closed and open cleanly on rail click' },
      { id: 'PRR15', prdId: 'P6R-15', status: 'new', summary: 'Classic Left Navigator (24px header, boxed -/+ expanders, 22px rows, #1D4E89 selection)', location: 'app/src/workspace/shell/shell-left.css + b1-screens.css', does: 'Replaces soft rounded pills with crisp 22px tree rows, 12x12 boxed -/+ toggles, and solid #1D4E89/#FFFFFF selection', blockedBy: 'PRR14', accept: 'Opening Left Navigator shows 24px header, boxed -/+, 22px rows, and 8.39:1 AAA selection' },
      { id: 'PRR16', prdId: 'P6R-16', status: 'new', summary: 'Classic 1px beveled Left Rail & Right Icon Strip preserving all rail icons', location: 'app/src/workspace/shell/shell-left.css + shell-right.css', does: 'Styles rail icon buttons with 1px beveled frames and sharp 2px active inset state', blockedBy: 'PRR07', accept: 'Every rail icon remains clickable with visible pressed bevel state' },
      { id: 'PRR17', prdId: 'P6R-17', status: 'new', summary: 'Right Inspector dense 2-column Property Grid with collapsible steel-slate categories', location: 'app/src/workspace/shell/InspectorBody.jsx + shell-right.css', does: 'Formats activity properties into a 2-col 1px grid with collapsible #D8DFE9 category headers while keeping Agent tab clean', blockedBy: 'PRR14', accept: 'Properties tab renders 2-col grid with editable cells; Agent tab remains clean and readable' },
      { id: 'PRR18', prdId: 'P6R-18', status: 'new', summary: 'Classic P6 Modal Dialog Chrome (F9, F44, F24, F209, F211) with 28px steel-blue title bars', location: 'app/src/design/b1-screens.css + modal window frames', does: 'Applies 28px #1B3B6F/#FFFFFF title bars, crisp 2px frames, and beveled footer buttons to P6 dialogs', blockedBy: 'PRR07', accept: 'F9, F44, F24, F209, and F211 render 28px #1B3B6F title bars (11.04:1 AAA) and accessible actions' },
      { id: 'PRR19', prdId: 'P6R-19', status: 'new', summary: 'Classic right-click Context Menus (22px dense rows, icon gutter, #1D4E89 hover)', location: 'app/src/workspace/quick/LazyContextMenu.jsx + b1-screens.css', does: 'Applies Classic desktop menu styling to Activity Table, Gantt Canvas, and WBS context menus', blockedBy: 'PRR04', accept: 'Right-click menus clamp inside viewport, dismiss on Escape, and pass 8.39:1 AAA hover contrast' },
    ],
    states: [
      { id: 'before', label: 'Before (Today)', entry: 'Open Left Navigator and Right Properties in current P6 Mode', data: 'Live 1600×900 capture of origin/main 3f2209ee1' },
      {
        id: 'after', label: 'After · Panes Open', entry: 'Click Left Rail Navigator + Right Rail Properties in Classic Chrome', data: 'sample-p6-chrome.js → HTE-2026 / A1040',
        bodyHtml: `${classicQuickBar(false, false)}<div class="p6c-panes-wrap">
          <div class="p6c-nav new" data-feature="PRR15"><span class="newtag">NEW · PRR15 · CLASSIC NAV</span>
            <div class="p6c-panehd"><span>Navigator · WBS</span><button type="button" class="p6c-qbtn p6c-h18" data-feature="PRR15" data-does="Close Left Navigator">×</button></div>
            <div class="p6c-nav-flt"><div class="p6c-in ro">Filter by ID, name...</div></div>
            <div class="p6c-nav-list">
              <div class="p6c-nrow"><span class="p6c-tbox">-</span><b>HTE-2026 Harbor Terminal</b></div>
              <div class="p6c-nrow p6c-ind1"><span class="p6c-tbox">+</span>HTE.1 Site Mobilisation</div>
              <div class="p6c-nrow p6c-ind1"><span class="p6c-tbox">-</span><b>HTE.2.1 Marine Civil Works</b></div>
              <div class="p6c-nrow p6c-ind2">A1030 Vibro-Hammer</div>
              <div class="p6c-nrow sel p6c-ind2">A1040 Quay Wall Sheet Piling</div>
              <div class="p6c-nrow p6c-ind2">A1050 Tie-Rod &amp; Anchor</div>
              <div class="p6c-nrow p6c-ind2">A1060 Capping Beam</div>
              <div class="p6c-nrow p6c-ind2">M1070 Berth B Ready</div>
            </div>
          </div>
          <div class="p6c-mid-col">${miniTableGantt()}</div>
          <div class="p6c-prop new" data-feature="PRR17"><span class="newtag">NEW · PRR17 · PROPERTY GRID</span>
            <div class="p6c-panehd"><span>Properties · A1040</span><button type="button" class="p6c-qbtn p6c-h18" data-feature="PRR17" data-does="Switch to Agent tab">Agent</button></div>
            ${S.propertyGrid.map((cat) => `<div class="p6c-pcat"><span class="p6c-tbox">-</span>${esc(cat.category)}</div>${cat.rows.map(([k, v]) => `<div class="p6c-prow"><div class="pk">${esc(k)}</div><div class="pv">${esc(v)}</div></div>`).join('')}`).join('')}
          </div>
        </div>`,
      },
      {
        id: 'dialog', label: 'Default Closed + F9 Dialog', entry: 'Clean session (Item 117 panes closed), press F9 to open Schedule dialog', data: 'sample-p6-chrome.js → F9 Schedule (WASM)',
        bodyHtml: `${classicQuickBar(false, false)}<div class="p6c-rel">${miniTableGantt()}<div class="part p6c-badge-float" data-feature="PRR14"><span class="parttag">PARTIAL · PRR14 · ITEM 117 CLOSED</span>Left &amp; Right panes closed by default</div>
          <div class="p6c-scrim">
            <div class="p6c-dlg new" data-feature="PRR18"><span class="newtag">NEW · PRR18 · P6 MODAL CHROME</span>
              <div class="p6c-dlg-hd"><span>F9 — Schedule (Classic P6 CPM · WASM)</span><button type="button" class="p6c-bevbtn p6c-h20" data-feature="PRR18" data-does="Close F9 Schedule dialog">×</button></div>
              <div class="p6c-dlg-bd">
                <div class="p6c-fpair"><label>Current Data Date</label><div class="p6c-in">16-Nov-26 07:00</div></div>
                <div class="p6c-fpair"><label>Logic Mode</label><div class="p6c-in">Retained Logic ▾</div></div>
                <div class="p6c-fpair"><label>Critical Definition</label><div class="p6c-in">Total Float &lt;= 0h ▾</div></div>
                <div class="p6c-fpair"><label>Engine</label><div class="p6c-in ro">Rust P6 Minute-Level WASM</div></div>
              </div>
              <div class="p6c-dlg-ft">
                <button type="button" class="p6c-bevbtn" data-feature="PRR18" data-does="Open F9 Schedule Options">Options...</button>
                <button type="button" class="p6c-bevbtn pri" data-feature="PRR18" data-does="Run CPM Schedule now">Schedule</button>
                <button type="button" class="p6c-bevbtn" data-feature="PRR18" data-does="Cancel Schedule dialog">Cancel</button>
              </div>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'ctxmenu', label: 'Context Menu & Rail', entry: 'Right-click Activity row A1040 in Classic Chrome', data: 'sample-p6-chrome.js → A1040 context menu',
        bodyHtml: `${classicQuickBar(false, false)}<div class="p6c-rel">${miniTableGantt()}<div class="new p6c-ctx-pos" data-feature="PRR19"><span class="newtag">NEW · PRR19 · CLASSIC CONTEXT MENU</span>${classicDropdownMenu(false)}</div><div class="new p6c-badge-bot" data-feature="PRR16"><span class="newtag">NEW · PRR16 · BEVELED RAILS</span>Left Rail &amp; Right Strip use 1px beveled 28px desktop buttons</div></div>`,
      },
    ],
  },

  {
    code: 'P6R-04',
    file: 'P6R-04-classic-vs-modern-switch.dc.html',
    screen: 'F07',
    waveClass: 'w1',
    waveLabel: 'WAVE 1–3',
    eyebrow: 'CLASSIC ↔ MODERN CHROME SWITCHING, 5 THEMES & ISOLATION',
    title: 'Independent Chrome Switcher, 5-Theme Harmonization & Strict P6 Isolation',
    extendsText: 'Visual Template/Layout Switcher ([data-testid="gantt-visual-switcher"]) + panels.js + styles.css',
    livesIn: 'app/src/views/GanttTab.jsx, app/src/workspace/logic/panels.js, app/src/styles.css',
    beforeImg: 'b-p6-menu-dropdown.png',
    beforeCaption: 'Today only Table & Gantt skin (Classic | Modern) is switchable; Ribbon, Menu Bar, Panes, and Status Bar remain locked to Modern Solvarium chrome.',
    defaultStatusHtml: classicStatusBar(false),
    notesHtml: `
      <div class="note"><b>Independent Control Coupling:</b> Switching P6 Skin (Classic ↔ Modern) defaults Chrome to match, while Chrome / Ribbon Style (Classic | Modern) can be toggled independently and persists via panels.js sanitize().</div>
      <div class="note"><b>Strict Mode Isolation:</b> Standard, Spider, and Simple modes never receive data-p6-chrome="classic" — 0 CSS leakage outside Primavera P6 Mode.</div>
    `,
    mustShow: [
      '[PRR20] Instant Classic ↔ Modern Chrome switch inside Visual Template/Layout Switcher & Ribbon bar',
      '[PRR21] Independent p6Skin and p6Chrome coupling persisted safely in panels.js sanitize()',
      '[PRR22] Harmonization across all 5 Gantt Themes (p6-default, print-hc, ocean, sand, dark-slate)',
      '[PRR23] 100% --p6c-* semantic CSS tokens (0 raw hex) with WCAG AA/AAA contrast verified',
      '[PRR24] Strict P6-mode isolation — Standard, Spider, and Simple modes stay 100% untouched',
    ],
    motion: [
      ['Chrome Switch', 'Instant token swap (0ms) — zero page reload or scroll loss'],
      ['Theme Switch', 'Instant CSS custom property update across all 5 themes'],
      ['Popover Open', '100ms fade clamped cleanly inside viewport'],
    ],
    where: [
      ['Visual Switcher UI', 'app/src/views/GanttTab.jsx ([data-testid="gantt-visual-switcher"])'],
      ['Store & Sanitizer', 'app/src/workspace/logic/panels.js (header.p6Chrome) + WindowHost.jsx'],
      ['Semantic Tokens', 'app/src/styles.css :root (--p6c-chrome-* + dark-slate overrides)'],
    ],
    stories: [
      { id: 'PRR20', prdId: 'P6R-20', status: 'new', summary: 'One-click Classic ↔ Modern Chrome switching in Visual Switcher & Ribbon', location: 'app/src/views/GanttTab.jsx + app/src/workspace/shell/Ribbon.jsx', does: 'Adds Chrome / Ribbon Style (Classic | Modern) segmented control in Visual Switcher popover & Ribbon', blockedBy: 'PRR07', accept: 'Clicking Classic/Modern updates full shell chrome live with 0 pageerrors and 0 data loss' },
      { id: 'PRR21', prdId: 'P6R-21', status: 'new', summary: 'Independent p6Chrome override persisted cleanly alongside p6Skin', location: 'app/src/workspace/logic/panels.js (sanitize) + ganttView.js', does: 'Follows p6Skin by default when toggling skin, but respects explicit Classic Table + Modern Ribbon combinations across reloads', blockedBy: 'PRR20', accept: 'Mixed p6Skin=classic + p6Chrome=modern persists across page reload' },
      { id: 'PRR22', prdId: 'P6R-22', status: 'new', summary: 'Harmonization across all 5 Gantt Themes including dark-slate', location: 'app/src/styles.css ([data-gantt-theme="dark-slate"])', does: 'Overrides --p6c-chrome-* surface/ink tokens cleanly for dark-slate (#1E293B/#E2E8F0, 11.87:1 AAA)', blockedBy: 'PRR23', accept: 'All 5 themes maintain >=5.17:1 AA / >=8.57:1 AAA contrast with zero light-on-dark seams' },
      { id: 'PRR23', prdId: 'P6R-23', status: 'new', summary: '100% --p6c-* semantic CSS tokens with 0 raw hex violations', location: 'app/src/styles.css :root + app/scripts/test-design-tokens.mjs', does: 'Defines all Classic Chrome colors as --p6c-chrome-* tokens; zero raw hex in shell/screen CSS or JSX', blockedBy: 'None', accept: 'npm run test:design-tokens passes with 0 raw color violations' },
      { id: 'PRR24', prdId: 'P6R-24', status: 'new', summary: 'Strict P6-mode isolation (Standard, Spider, Simple 100% untouched)', location: 'app/src/workspace/WindowHost.jsx + b1-screens.css', does: 'Scopes all Classic Chrome CSS strictly under .ws-host[data-mode="p6"][data-p6-chrome="classic"]', blockedBy: 'PRR07', accept: 'Switching to Standard, Spider, or Simple removes data-p6-chrome="classic" with 0 CSS leakage' },
    ],
    states: [
      { id: 'before', label: 'Before (Today)', entry: 'Open Menus / Visual Switcher in current P6 Mode', data: 'Live 1600×900 capture of origin/main 3f2209ee1' },
      {
        id: 'after', label: 'After · Visual Switcher', entry: 'Click Theme/Style switcher in Classic P6 Mode', data: 'sample-p6-chrome.js → HTE-2026',
        bodyHtml: `${classicMenuBar('', false, false)}${classicRibbon(false, false, false)}${classicQuickBar(false, false)}<div class="p6c-rel">${miniTableGantt()}
          <div class="new p6c-pop" data-feature="PRR20">
            <span class="newtag">NEW · PRR20 · CHROME SWITCHER</span>
            <div class="p6c-pop-hd">Visual Template &amp; Chrome Style</div>
            <div class="new p6c-pop-sec" data-feature="PRR21">
              <span class="newtag">NEW · PRR21 · INDEPENDENT</span>
              <div class="p6c-pop-row"><span>Table &amp; Gantt Skin</span><div class="p6c-bp-sw"><button type="button" class="on" data-feature="PRR21" data-does="Select Classic P6 table/Gantt skin">Classic</button><button type="button" data-feature="PRR21" data-does="Select Modern Solvarium table/Gantt skin">Modern</button></div></div>
              <div class="p6c-pop-row"><span>Chrome / Ribbon Style</span><div class="p6c-bp-sw"><button type="button" class="on" data-feature="PRR20" data-does="Select Classic P6/OpenXER full chrome">Classic</button><button type="button" data-feature="PRR20" data-does="Select Modern Solvarium shell chrome">Modern</button></div></div>
            </div>
            <div class="new p6c-pop-th" data-feature="PRR23">
              <span class="newtag">NEW · PRR23 · 100% --P6C TOKENS</span>
              <span class="muted-desc">5 Harmonized Gantt Themes (WCAG AA/AAA)</span>
              <div class="p6c-pop-sw">
                <button type="button" class="p6c-qbtn on" data-feature="PRR22" data-does="Apply p6-default theme">P6 Default</button>
                <button type="button" class="p6c-qbtn" data-feature="PRR22" data-does="Apply print-hc theme">Print HC</button>
                <button type="button" class="p6c-qbtn" data-feature="PRR22" data-does="Apply ocean theme">Ocean</button>
                <button type="button" class="p6c-qbtn" data-feature="PRR22" data-does="Apply sand theme">Sand</button>
                <button type="button" class="p6c-qbtn" data-feature="PRR22" data-does="Apply dark-slate theme">Dark Slate</button>
              </div>
            </div>
            <div class="new p6c-pop-ok" data-feature="PRR24">
              <span class="newtag">NEW · PRR24 · MODE ISOLATION</span>
              Scoped strictly to Primavera P6 Mode — Standard, Spider &amp; Simple stay 100% untouched.
            </div>
          </div>
        </div>`,
      },
      {
        id: 'mixed', label: 'Mixed (Classic Table + Modern Chrome)', entry: 'Set Table Skin = Classic, Chrome / Ribbon = Modern', data: 'sample-p6-chrome.js → HTE-2026 (mixed)',
        bodyHtml: `<div class="p6c-mod-bar"><span class="p6c-gtit">Modern Solvarium Ribbon Chrome</span><span class="p6c-mod-pill">Level now</span><span class="p6c-bp-meta">p6Skin: classic · p6Chrome: modern (independent)</span></div>${miniTableGantt()}`,
      },
      {
        id: 'darkslate', label: 'Dark-Slate Harmonized', entry: 'Select Dark Slate theme while Classic P6 Chrome is active', data: 'sample-p6-chrome.js → HTE-2026 (dark-slate)',
        bodyHtml: `<div class="p6c-dark new" data-feature="PRR22"><span class="newtag">NEW · PRR22 · DARK-SLATE HARMONY</span>${classicMenuBar('View', false, false)}${classicRibbon(false, true, false)}</div>${miniTableGantt()}`,
        statusHtml: `<div class="p6c-dark">${classicStatusBar(false)}</div>`,
      },
    ],
  },
];
