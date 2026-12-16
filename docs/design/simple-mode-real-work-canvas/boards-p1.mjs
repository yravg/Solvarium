// Feature boards SMW-01..SMW-03 (Pillars 1-3: Project Lifecycle, Simple Gantt, Resources + Now <-> Levelled).
import { SAMPLE_EPCI as S } from './sample-epci-ti.js';
import { esc } from './kit.mjs';

function miniBar() {
  return `<div class="smw-top">
    <span class="smw-logo"><span class="smw-logo-tile">S</span>Solvarium</span>
    <span class="pill acc">${esc(S.name)} · DD ${S.dataDateDisplay}</span>
    <span class="pill ok" style="margin-left:auto">${S.engineBadge}</span>
  </div>`;
}

function topBar(active = 'gantt', { popOpen = false, blOpen = false } = {}) {
  return `
  <div class="smw-top">
    <span class="smw-logo"><span class="smw-logo-tile">S</span>Solvarium</span>
    <div class="new" data-feature="SMW01">
      <span class="newtag">NEW · SMW01 · SWITCHER</span>
      <button type="button" class="btn on" data-feature="SMW01" data-does="Open in-place Project Switcher popover without leaving Simple Mode">${esc(S.name)} · DD ${S.dataDateDisplay} ▾</button>
    </div>
    <div class="seg" role="group" aria-label="Mode switch">
      <button type="button" class="sb on" data-feature="SMW01" data-does="Stay in Simple Mode workbench">Simple</button>
      <button type="button" class="sb" data-feature="SMW01" data-does="Switch to Full Mode preserving active project and view (Ctrl+Shift+M)">Full</button>
    </div>
    <div class="new" data-feature="SMW03">
      <span class="newtag">NEW · SMW03 · IMPORT</span>
      <button type="button" class="btn" data-feature="SMW03" data-does="Import .xer, .xml, .xlsx, or .csv schedule directly into Simple Mode">Import ▾</button>
    </div>
    <div class="new" data-feature="SMW04">
      <span class="newtag">NEW · SMW04 · LIFECYCLE</span>
      <button type="button" class="btn" data-feature="SMW04" data-does="Create new blank or template project inside Simple Mode">+ New</button>
      <button type="button" class="btn" data-feature="SMW04" data-does="Save a named version snapshot checkpoint">Snapshot</button>
    </div>
    <div class="new" data-feature="SMW05">
      <span class="newtag">NEW · SMW05 · BASELINE</span>
      <button type="button" class="btn ${blOpen ? 'on' : ''}" data-feature="SMW05" data-does="Set current schedule as Baseline or compare saved baselines">Baseline: BL1 ▾</button>
    </div>
    <div class="part" data-feature="SMW06" style="margin-left:auto;display:inline-flex;gap:4px;align-items:center">
      <span class="parttag">PARTIAL · SMW06 · UNDO</span>
      <button type="button" class="btn" data-feature="SMW06" data-does="Undo last schedule change (Ctrl+Z, 4 steps)">↶ Undo (4)</button>
      <button type="button" class="btn" data-feature="SMW06" data-does="Redo reverted schedule change (Ctrl+Y)">↷ Redo</button>
    </div>
  </div>
  <div class="smw-health part" data-feature="SMW06">
    <span class="parttag">PARTIAL · SMW06 · HEALTH STRIP</span>
    <span>Finish <b>${S.currentFinish}</b> (${S.varianceDays} vs BL1)</span>
    <span>Critical <b>${S.criticalCount}</b> / ${S.totalActivities}</span>
    <span>Overloads <b class="pill bad">${S.overloadCount}</b></span>
    <span>Data Date <b>${S.dataDateDisplay}</b></span>
    <span class="pill ok">${S.engineBadge}</span>
    ${popOpen ? '<span class="pill acc">Switcher Open</span>' : ''}
  </div>`;
}

function ganttRowsHtml({ classic = true, filtered = false, editing = false } = {}) {
  const list = filtered ? S.activities.filter((a) => a.type === 'wbs' || a.crit) : S.activities;
  const rows = list.map((a) => {
    const isSel = editing && a.id === 'A2010';
    const cls = a.type === 'wbs' ? `p6c-row wbs-${a.lvl}` : `p6c-row${isSel ? ' sel' : ''}`;
    const indent = a.lvl * 10;
    const prefix = a.type === 'wbs' ? '[-] ' : a.type === 'mile' ? '◆ ' : '';
    return `<div class="${cls}">
      <div class="p6c-td mono" style="width:62px">${a.id}</div>
      <div class="p6c-td grow" style="padding-left:${6 + indent}px">${prefix}${esc(a.name)}</div>
      <div class="p6c-td num${isSel ? ' editing' : ''}" style="width:46px">${a.dur}</div>
      <div class="p6c-td num" style="width:44px">${a.pct}</div>
      <div class="p6c-td mono" style="width:72px">${a.finish}</div>
      <div class="p6c-td num" style="width:42px">${a.tf}</div>
    </div>`;
  }).join('');

  const bars = list.map((a) => {
    if (a.type === 'wbs') {
      return `<div class="g-track"><div class="g-wbs" style="left:${a.left}%;width:${a.w}%"></div></div>`;
    }
    if (a.type === 'mile') {
      return `<div class="g-track"><div class="g-mile" style="left:${a.left}%"></div></div>`;
    }
    const act = a.actW ? `<div class="g-bar-act" style="width:${Math.round((a.actW / a.w) * 100)}%"></div>` : '';
    const bl = a.blW ? `<div class="g-bar-bl" style="left:${a.blLeft}%;width:${a.blW}%"></div>` : '';
    return `<div class="g-track"><div class="g-bar${a.crit ? ' crit' : ''}" style="left:${a.left}%;width:${a.w}%">${act}</div>${bl}</div>`;
  }).join('');

  return `<div class="p6c-split">
    <div class="p6c-tbl">
      <div class="p6c-thead">
        <div class="p6c-th" style="width:62px">ID</div>
        <div class="p6c-th grow">Activity Name (${classic ? 'Classic P6' : 'Modern'})</div>
        <div class="p6c-th" style="width:46px">Dur</div>
        <div class="p6c-th" style="width:44px">%</div>
        <div class="p6c-th" style="width:72px">Finish</div>
        <div class="p6c-th" style="width:42px">TF</div>
      </div>
      ${rows}
    </div>
    <div class="p6c-gantt">
      <div class="p6c-thead">
        <div class="p6c-th" style="width:25%">May 26</div>
        <div class="p6c-th" style="width:25%">Jun 26</div>
        <div class="p6c-th" style="width:25%">Jul 26</div>
        <div class="p6c-th" style="width:25%">Aug-Dec 26</div>
      </div>
      ${bars}
      <div class="g-dd"></div>
    </div>
  </div>`;
}

export const BOARDS_P1 = [
  {
    code: 'SMW-01',
    file: 'SMW-01-project-lifecycle.dc.html',
    screen: 'S01',
    waveClass: 'w1',
    waveLabel: 'WAVE 1',
    eyebrow: 'PILLAR 1 · PROJECT & DATA LIFECYCLE',
    title: 'In-Place Project Switcher, Curated EPCI/T&I Demos, Drag-Drop Import & Health Strip',
    extendsText: 'SimpleReal.jsx top bar, simple.js state, readSchedule.js importers',
    livesIn: 'app/src/views/simple/SimpleTopBar.jsx + SimpleWorkbench.jsx + data/demoEpciTi.js',
    beforeImg: 'before-simple-project-pop.png',
    beforeCaption: 'Project chip popover only shows current project, read-only Riverside Depot sample, and "Your projects" (which exits Simple Mode). No import, no EPCI demo, no baseline, no Undo/Redo toolbar.',
    notesHtml: `<div class="note"><b>Drop .xer/.xml/.xlsx/.csv anywhere</b> onto the Simple workspace to parse via readSchedule.js and reload live without leaving Simple Mode.</div>
      <div class="note"><b>Click Project chip</b> to switch projects, load curated industry demos (EPCI/T&I, Construction, Turnaround), rename in place, or restore a saved snapshot.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · Undo/Redo:</b> Exists: post-apply Undo on levelling only. Missing: persistent Undo/Redo stack buttons in top bar.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · Health Strip:</b> Exists: basic StatusBar DUR/OVERLOAD/FINISH. Missing: live Health strip with Critical count, Data Date, and WASM badge.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · Import Health Sync:</b> Exists: live StatusBar. Missing: instant Health strip recompute on drag-drop import.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · Snapshot Undo:</b> Exists: StatusBar. Missing: persistent Undo/Redo stack across snapshot restores.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · Baseline Variance:</b> Exists: StatusBar finish. Missing: live +/- variance vs active baseline in Health strip.</div>
      <div class="note pn"><b>PARTIAL · SMW06 · WASM Badge:</b> Exists: Rust WASM engine active in PR #55. Missing: visible WASM engine status pill in Simple Mode.</div>`,
    mustShow: [
      '[SMW01] In-place Project Switcher popover listing open projects, saved snapshots, and preserved Your projects / Open in Full controls.',
      '[SMW02] Curated industry demos including North Star Offshore EPCI & T&I (48 activities, real overloads, baseline, zero real client names).',
      '[SMW03] Drag-and-drop overlay and 1-click Import button supporting .xer, .xml, .xlsx, and .csv.',
      '[SMW04] + New Project, live persisted Project Rename (fixing no-op), and Save Snapshot checkpoint.',
      '[SMW05] Baseline popover (Set Current as Baseline, Compare BL1, Clear) wired to live schedule variance.',
      '[SMW06] Persistent Undo/Redo buttons with stack count and live Schedule Health strip with WASM Rust engine badge.',
    ],
    motion: [
      ['Project Switcher Popover', '120ms opacity + translateY(4px) drop-in'],
      ['Drag-Drop Import Overlay', '150ms dashed border highlight on dragenter'],
      ['Health Strip KPI Update', 'Instant numeric tabular update on CPM finish'],
    ],
    where: [
      ['Top Bar & Popovers', 'app/src/views/simple/SimpleTopBar.jsx'],
      ['EPCI/T&I Demo Data', 'app/src/data/demoEpciTi.js (shared with sample-epci-ti.js)'],
      ['Importers Reused', 'app/src/io/readSchedule.js, xer.js, p6xml.js, xlsx'],
      ['Preserved Controls', 'Simple | Full switch, Ctrl+Shift+M, StatusBar, Riverside sample'],
    ],
    stories: [
      { id: 'SMW01', prdId: 'SMW-01', status: 'new', summary: 'In-place Project Switcher popover without exiting Simple Mode.', location: 'SimpleTopBar.jsx project chip popover [data-testid="smw-project-pop"]', does: 'Lists recent projects, saved snapshots, and curated demos; switches active project in-place while preserving Your projects and Open in Full.', blockedBy: 'None', accept: 'Switching projects keeps simple.on === true and updates Gantt/Health strip in < 300ms.' },
      { id: 'SMW02', prdId: 'SMW-02', status: 'new', summary: 'Curated industry demos including Offshore EPCI / T&I Platform Installation.', location: 'app/src/data/demoEpciTi.js + SimpleTopBar demo picker', does: 'Loads 48-activity L0-L4 EPCI/T&I schedule with crane/welding overloads, baseline dates, and progress alongside Construction and Turnaround demos.', blockedBy: 'SMW01', accept: 'EPCI/T&I demo loads >= 40 activities with real overloads and zero client names.' },
      { id: 'SMW03', prdId: 'SMW-03', status: 'new', summary: 'Drag-and-drop & 1-click .xer/.xml/.xlsx/.csv import in Simple Mode.', location: 'SimpleWorkbench.jsx drop zone + SimpleTopBar Import button', does: 'Routes dropped or picked files through readSchedule.js / xer.js / p6xml.js and refreshes CPM, DCMA, and tabs in place.', blockedBy: 'SMW01', accept: 'Importing .xer, .xml, .xlsx, or .csv updates active schedule without leaving Simple Mode.' },
      { id: 'SMW04', prdId: 'SMW-04', status: 'new', summary: 'New Project creation, persisted Rename, and Save Snapshot version.', location: 'SimpleTopBar.jsx + state/simple.js', does: 'Creates blank/template project, persists project rename (replacing no-op), and stores named version snapshots per project.', blockedBy: 'SMW01', accept: 'Renamed project and saved snapshot survive page reload and appear in switcher.' },
      { id: 'SMW05', prdId: 'SMW-05', status: 'new', summary: 'Set Baseline & Compare Baseline switcher in Simple Mode.', location: 'SimpleTopBar.jsx Baseline popover + analysis/baselines/', does: 'Snapshots current schedule as BL1 or picks imported baseline, toggling baseline bars and variance across Gantt/Dashboard/Reports.', blockedBy: 'SMW04', accept: 'Set Current as Baseline immediately enables gold baseline bars and variance readout.' },
      { id: 'SMW06', prdId: 'SMW-06', status: 'partial', summary: 'Persistent Undo/Redo toolbar + live Schedule Health Strip with WASM badge.', exists: 'StatusBar shows basic DUR/OVERLOAD/FINISH; Undo appears only briefly after levelling apply.', missing: 'Persistent Undo/Redo stack buttons in top bar and dedicated Health strip with Critical count, Data Date, and WASM engine indicator.', location: 'SimpleTopBar.jsx + SimpleHealthStrip.jsx', does: 'Displays live Finish, Variance, Critical count, Overloads, Data Date, WASM badge, and Undo/Redo stack buttons.', blockedBy: 'None', accept: 'Editing any duration updates Health strip live and Undo/Redo restores exact prior state.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): click top-bar project chip.',
        data: 'app/src/views/simple/e/SimpleReal.jsx -> before-simple-project-pop.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Switcher',
        entry: 'Simple Mode: click Project chip in top bar.',
        data: 'sample-epci-ti.js -> SAMPLE_EPCI.demos',
        bodyHtml: `${topBar('gantt', { popOpen: true })}
        <div class="smw-shell" style="padding:14px;gap:14px">
          <div class="pop-panel new" data-feature="SMW02" style="width:420px">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="newtag">NEW · SMW02 · INDUSTRY DEMOS</span>
              <span class="pill acc">In-Place Switch</span>
            </div>
            <div style="font-weight:600;font-size:13px">Curated Industry Demos (Ready for Client Demo)</div>
            ${S.demos.map((d) => `<button type="button" class="btn${d.key === 'epci-ti' ? ' on' : ''}" style="justify-content:space-between;height:32px" data-feature="SMW02" data-does="Load ${esc(d.name)} directly inside Simple Mode"><span><b>${esc(d.name)}</b></span><span class="pill acc">${d.acts} acts · ${d.tag}</span></button>`).join('')}
            <div style="display:flex;gap:6px;padding-top:4px;border-top:1px solid var(--line)">
              <button type="button" class="btn" data-feature="SMW04" data-does="Rename active project and persist to project store">Rename Project</button>
              <button type="button" class="btn" data-feature="SMW01" data-does="Open Full Mode Projects gallery (preserved control)">Your projects ↗</button>
            </div>
          </div>
          <div style="flex:1;display:flex;flex-direction:column;gap:12px">
            <div class="drop-zone new" data-feature="SMW03">
              <div><span class="newtag">NEW · SMW03 · DRAG &amp; DROP</span> Drop <b>.xer</b>, <b>.xml</b>, <b>.xlsx</b>, or <b>.csv</b> anywhere to open live in Simple Mode</div>
              <button type="button" class="btn pri" data-feature="SMW03" data-does="Open OS file picker for .xer/.xml/.xlsx/.csv">Choose File…</button>
            </div>
            <div class="pop-panel new" data-feature="SMW05">
              <div style="display:flex;align-items:center;justify-content:space-between">
                <span><span class="newtag">NEW · SMW05 · BASELINES</span><b>Active Baseline Comparison</b></span>
                <button type="button" class="btn pri" data-feature="SMW05" data-does="Save current schedule dates and costs as new Baseline">Set Current as Baseline</button>
              </div>
              <div class="grid3">
                <div class="kpi-box"><span>Baseline BL1 Finish</span><b>${S.baselineFinish}</b><small>Approved Contract Rev 0</small></div>
                <div class="kpi-box"><span>Current Forecast</span><b>${S.currentFinish}</b><small>Variance: ${S.varianceDays}</small></div>
                <div class="kpi-box"><span>Snapshots Saved</span><b>3</b><small>Last: 15-Jun-26 14:20</small></div>
              </div>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'importing', label: 'Drag-Drop Import',
        entry: 'Simple Mode: drag a .xer or .xlsx file over the browser window.',
        data: 'sample-epci-ti.js -> readSchedule.js parse summary',
        bodyHtml: `${topBar('gantt')}
        <div style="padding:28px;display:flex;flex-direction:column;gap:16px">
          <div class="drop-zone new" data-feature="SMW03" style="padding:36px;flex-direction:column;text-align:center">
            <span class="newtag">NEW · SMW03 · ACTIVE DROP TARGET</span>
            <div style="font-size:18px;font-weight:700">Release to Import Schedule into Simple Mode</div>
            <div style="font-size:13px;color:var(--text-2)">Supported: Primavera P6 (.xer, .xml), MS Project (.xml), Excel (.xlsx), Activity CSV (.csv)</div>
            <div style="display:flex;gap:8px;margin-top:6px">
              <span class="pill ok">Instant Rust WASM CPM</span>
              <span class="pill acc">Auto DCMA-14 Check</span>
              <span class="pill acc">Preserves Baseline if present</span>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'snapshot', label: 'Snapshots & Baseline',
        entry: 'Simple Mode: click Snapshot or Baseline button in top bar.',
        data: 'sample-epci-ti.js -> BL1 + 3 saved version snapshots',
        bodyHtml: `${topBar('gantt', { blOpen: true })}
        <div style="padding:18px;display:flex;flex-direction:column;gap:14px">
          <div class="grid2">
            <div class="pop-panel new" data-feature="SMW04">
              <div><span class="newtag">NEW · SMW04 · SNAPSHOTS</span><b>Project Version Snapshots</b></div>
              <div class="kpi-box"><span>v3 · 15-Jun-26 14:20</span><b>${S.currentFinish}</b><small>Before HLV crane levelling · 48 acts</small></div>
              <div class="kpi-box"><span>v2 · 08-Jun-26 09:15</span><b>24-Dec-26</b><small>Weekly progress update W23</small></div>
              <button type="button" class="btn pri" data-feature="SMW04" data-does="Capture new immutable version snapshot of current schedule">+ Save Snapshot Now</button>
            </div>
            <div class="pop-panel new" data-feature="SMW05">
              <div><span class="newtag">NEW · SMW05 · BASELINE MANAGER</span><b>Compare Baseline</b></div>
              <div class="kpi-box"><span>BL1 · Contract Baseline (Active)</span><b>${S.baselineFinish}</b><small>Finish Variance: ${S.varianceDays} · Cost BAC ${S.bac}</small></div>
              <div style="display:flex;gap:8px">
                <button type="button" class="btn pri" data-feature="SMW05" data-does="Assign current schedule as active baseline">Set Current as BL</button>
                <button type="button" class="btn" data-feature="SMW05" data-does="Clear baseline comparison overlay">Clear Comparison</button>
              </div>
            </div>
          </div>
        </div>`,
      },
    ],
  },
  {
    code: 'SMW-02',
    file: 'SMW-02-simple-gantt.dc.html',
    screen: 'S02',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'PILLAR 2 · WORKABLE SIMPLE GANTT',
    title: 'Authoring, Inline Edit, Link/Unlink, Quick Filters, F9 WASM Schedule & Themes',
    extendsText: 'GanttTab.jsx, Classic P6 / Modern + 5 Themes (PR #56), solvarium-wasm F9 (PR #55)',
    livesIn: 'app/src/views/simple/SimpleGanttTab.jsx + app/src/views/GanttTab.jsx',
    beforeImg: 'before-simple-gantt.png',
    beforeCaption: 'Current Simple Mode mounts GanttTab over .sme-xt without a Simple authoring toolbar, quick filter pills, 1-click F9 WASM Schedule button, or clean Classic/Modern + 5-Theme switcher.',
    notesHtml: `<div class="note"><b>Click Schedule (F9)</b> to run Rust WASM P6 CPM directly inside Simple Mode and update Finish Date, Critical Path, and Health strip live.</div>
      <div class="note"><b>Right-click Gantt canvas</b> to open the viewport-clamped Chart Details menu (Skin, 5 Themes, Baseline, Links, Spotlight) without leaving Simple Mode.</div>
      <div class="note pn"><b>PARTIAL · SMW08 · Inline Edit:</b> Exists: GanttTab cell editing in Full mode. Missing: consistent Predecessors inline edit and live Health strip sync in Simple Gantt.</div>
      <div class="note pn"><b>PARTIAL · SMW12 · Style &amp; Themes:</b> Exists: Classic P6 / Modern + 5 Themes in Full P6 Mode (PR #56). Missing: compact Style switcher &amp; context menu wired inside Simple Gantt.</div>
      <div class="note pn"><b>PARTIAL · SMW12 · Visual Switcher:</b> Exists: GanttVisualSwitcher in Full mode. Missing: Simple Gantt popover binding without ribbon clutter.</div>`,
    mustShow: [
      '[SMW07] + Activity, + Milestone, + WBS buttons creating real project rows with undo snapshots.',
      '[SMW08] Inline cell editing for Activity Name, Duration, % Complete, Start, and Predecessors.',
      '[SMW09] Quick Link / Unlink actions with FS/SS/FF/SF lag support and cycle validation.',
      '[SMW10] Instant Search input + 1-click Quick Filter pills (All, Critical, Overloaded, Delayed, 2W/4W Lookahead) and Timescale Zoom.',
      '[SMW11] 1-click Schedule (F9 Rust WASM) button, Data Date picker, Baseline bar & Progress Spotlight toggles.',
      '[SMW12] Compact Classic P6 / Modern + 5-Theme & Layout switcher popover and right-click Gantt Chart Details menu.',
    ],
    motion: [
      ['Inline Edit Commit', 'Instant bar recalculation + subtle row flash (180ms)'],
      ['Quick Filter Pill Toggle', 'Immediate row filter with live count badge'],
      ['F9 Schedule Run', 'WASM pulse + finish-date delta toast (2.5s)'],
    ],
    where: [
      ['Simple Gantt Wrapper', 'app/src/views/simple/SimpleGanttTab.jsx'],
      ['Core Gantt & Themes', 'app/src/views/GanttTab.jsx + analysis/gantt/settings.js'],
      ['Rust WASM CPM', 'app/src/engineApi.js -> solvarium-wasm (PR #55)'],
      ['Classic/Modern Switcher', 'GanttVisualSwitcher + gantt-chart-ctx-menu (PR #56)'],
    ],
    stories: [
      { id: 'SMW07', prdId: 'SMW-07', status: 'new', summary: '+ Activity, + Milestone, and + WBS direct authoring in Simple Gantt.', location: 'SimpleGanttTab.jsx authoring toolbar', does: 'Inserts real activity, 0d milestone, or WBS band into app.project under selected parent with undo snapshot.', blockedBy: 'SMW01', accept: 'Clicking + Activity / + Milestone / + WBS adds row live and Ctrl+Z reverts it.' },
      { id: 'SMW08', prdId: 'SMW-08', status: 'partial', summary: 'Inline edit of Name, Duration, % Complete, Start, and Predecessors.', exists: 'GanttTab supports cell editing in Full mode.', missing: 'Consistent inline edit focus, Predecessors quick editor, and Health strip sync in Simple Mode.', location: 'SimpleGanttTab.jsx + GanttTab.jsx', does: 'Double-click or Enter/F2 opens inset editor without shifting 24px row height and commits directly to app.project.', blockedBy: 'SMW07', accept: 'Editing Duration or % Complete updates Gantt bar, TF, and Health strip immediately.' },
      { id: 'SMW09', prdId: 'SMW-09', status: 'new', summary: 'Quick Link / Unlink (FS/SS/FF/SF + lag) with cycle validation.', location: 'SimpleGanttTab.jsx toolbar + engineApi logic check', does: 'Links selected rows in chain (Ctrl+L) or opens quick relation popover; blocks circular loops with inline warning.', blockedBy: 'SMW07', accept: 'Linking two rows draws orthogonal arrow; circular link attempt is rejected safely.' },
      { id: 'SMW10', prdId: 'SMW-10', status: 'new', summary: 'Search + Quick Filter pills (Critical, Overloaded, Delayed, 2W/4W) & Zoom.', location: 'SimpleGanttTab.jsx filter bar', does: 'Filters visible rows against live CPM/resource state with live match counts and Day/Week/Month/Quarter/Fit zoom.', blockedBy: 'SMW07', accept: 'Each filter pill matches live schedule calculations with zero row/bar misalignment.' },
      { id: 'SMW11', prdId: 'SMW-11', status: 'new', summary: '1-click Schedule (F9 Rust WASM) + Data Date + Baseline & Spotlight toggles.', location: 'SimpleGanttTab.jsx Schedule action cluster', does: 'Executes Rust WASM P6 CPM, shows finish-date delta toast, and toggles Baseline bars and Progress Spotlight.', blockedBy: 'SMW05, SMW06', accept: 'F9 button updates dates/critical path via solvarium-wasm and toggles Baseline/Spotlight live.' },
      { id: 'SMW12', prdId: 'SMW-12', status: 'partial', summary: 'Reuse Classic/Modern + 5-Theme/Layout switcher & right-click Gantt Details menu.', exists: 'Classic P6 skin, 5 themes, visual switcher, and context menu exist in Full P6 Mode (PR #56).', missing: 'Compact launcher and context menu enabled cleanly inside Simple Gantt without exposing Full ribbon clutter.', location: 'SimpleGanttTab.jsx + GanttVisualSwitcher', does: 'Switches Classic P6 / Modern Solvarium, 5 themes, and 8 chart toggles cleanly inside Simple Gantt.', blockedBy: 'None', accept: 'Switching skin/theme in Simple Gantt passes test:design-tokens with 0 page errors.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): click Gantt tab.',
        data: 'app/src/views/simple/e/SimpleSample.jsx -> before-simple-gantt.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Simple Gantt',
        entry: 'Simple Mode: land on default active Gantt tab.',
        data: 'sample-epci-ti.js -> SAMPLE_EPCI.activities',
        bodyHtml: `${miniBar()}
        <div class="smw-tabs">
          <button type="button" class="smw-tab on" data-feature="SMW07" data-does="Active Simple Gantt workbench tab">Gantt</button>
          <button type="button" class="smw-tab" data-feature="SMW07" data-does="Switch to Resources tab">Resources (4)</button>
          <button type="button" class="smw-tab" data-feature="SMW07" data-does="Switch to Reports tab">Reports</button>
          <button type="button" class="smw-tab" data-feature="SMW07" data-does="Switch to DCMA-14 Checks tab">Checks (12/14)</button>
          <button type="button" class="smw-tab" data-feature="SMW07" data-does="Switch to Pipeline tab">Pipeline</button>
          <button type="button" class="smw-tab" data-feature="SMW07" data-does="Open New Tab picker for Dashboard, Timeline, Data">+</button>
          <span class="smw-tab-r"><button type="button" class="btn" data-feature="SMW12" data-does="Open current Gantt view in Full Mode">Open in Full ↗</button></span>
        </div>
        <div class="gt-tb">
          <div class="new" data-feature="SMW07" style="display:inline-flex;gap:4px;align-items:center">
            <span class="newtag">NEW · SMW07 · AUTHOR</span>
            <button type="button" class="btn" data-feature="SMW07" data-does="Insert new activity row">+ Activity</button>
            <button type="button" class="btn" data-feature="SMW07" data-does="Insert 0-day milestone">+ Milestone</button>
            <button type="button" class="btn" data-feature="SMW07" data-does="Insert WBS summary band">+ WBS</button>
          </div>
          <div class="new" data-feature="SMW09" style="display:inline-flex;gap:4px;align-items:center">
            <span class="newtag">NEW · SMW09 · LOGIC</span>
            <button type="button" class="btn" data-feature="SMW09" data-does="Link selected rows (FS/SS/FF/SF)">Link</button>
            <button type="button" class="btn" data-feature="SMW09" data-does="Remove link between selected rows">Unlink</button>
          </div>
          <div class="new" data-feature="SMW11" style="display:inline-flex;gap:4px;align-items:center">
            <span class="newtag">NEW · SMW11 · F9 WASM</span>
            <button type="button" class="btn pri" data-feature="SMW11" data-does="Run Rust WASM P6 CPM schedule calculation (F9)">▶ Schedule (F9)</button>
            <button type="button" class="btn on" data-feature="SMW11" data-does="Toggle gold baseline variance bars">Baseline</button>
            <button type="button" class="btn" data-feature="SMW11" data-does="Toggle Progress Spotlight band">Spotlight</button>
          </div>
          <div class="part" data-feature="SMW12" style="margin-left:auto;display:inline-flex;gap:4px;align-items:center">
            <span class="parttag">PARTIAL · SMW12 · STYLE</span>
            <button type="button" class="btn" data-feature="SMW12" data-does="Open Classic P6 / Modern + 5-Theme & Layout switcher popover">Style: Classic P6 ▾</button>
          </div>
        </div>
        <div class="gt-tb new" data-feature="SMW10">
          <span class="newtag">NEW · SMW10 · FILTERS &amp; ZOOM</span>
          <input type="text" aria-label="Search activities" value="" placeholder="Search ID or Activity…" style="height:24px;padding:0 8px;border:1px solid var(--line-2);border-radius:var(--radius-s);width:170px;background:var(--surface)" data-feature="SMW10" data-does="Filter activities by ID, name, or resource" />
          <button type="button" class="btn on" data-feature="SMW10" data-does="Show all 48 activities">All (48)</button>
          <button type="button" class="btn" data-feature="SMW10" data-does="Filter to critical path activities only">Critical (11)</button>
          <button type="button" class="btn" data-feature="SMW10" data-does="Filter to resource-overloaded activities">Overloaded (4)</button>
          <button type="button" class="btn" data-feature="SMW10" data-does="Filter to activities delayed vs Baseline">Delayed (6)</button>
          <button type="button" class="btn" data-feature="SMW10" data-does="Filter to next 2-week lookahead window">2W Lookahead</button>
          <button type="button" class="btn" data-feature="SMW10" data-does="Filter to next 4-week lookahead window">4W Lookahead</button>
          <span style="margin-left:auto" class="seg"><button type="button" class="sb" data-feature="SMW10" data-does="Zoom timescale to Days">D</button><button type="button" class="sb on" data-feature="SMW10" data-does="Zoom timescale to Weeks">W</button><button type="button" class="sb" data-feature="SMW10" data-does="Zoom timescale to Months">M</button><button type="button" class="sb" data-feature="SMW10" data-does="Fit entire project span">Fit</button></span>
        </div>
        <div class="part" data-feature="SMW08">
          <span class="parttag">PARTIAL · SMW08 · INLINE EDITABLE GRID</span>
          ${ganttRowsHtml({ classic: true, editing: true })}
        </div>`,
      },
      {
        id: 'filtered', label: 'Critical Filter Active',
        entry: 'Simple Gantt: click Critical (11) quick filter pill.',
        data: 'sample-epci-ti.js -> critical subset',
        bodyHtml: `${miniBar()}
        <div class="gt-tb">
          <span class="pill bad">Filter: Critical Path (11 activities)</span>
          <button type="button" class="btn" data-feature="SMW10" data-does="Clear active filter and show all activities">Clear Filter</button>
          <button type="button" class="btn pri" data-feature="SMW11" data-does="Recalculate CPM after edits">▶ Schedule (F9)</button>
        </div>
        ${ganttRowsHtml({ classic: true, filtered: true })}`,
      },
      {
        id: 'theme_pop', label: 'Style & 5-Theme Switcher',
        entry: 'Simple Gantt: click Style: Classic P6 button or right-click Gantt canvas.',
        data: 'sample-epci-ti.js -> PR #56 Classic/Modern + 5 themes',
        bodyHtml: `${miniBar()}
        <div class="gt-tb">
          <button type="button" class="btn on" data-feature="SMW12" data-does="Toggle Visual Style & Theme Switcher">Style: Classic P6 ▾</button>
          <span class="pill ok">5 WCAG AA/AAA Themes · 5 Layouts</span>
        </div>
        <div style="padding:14px" class="grid2">
          <div class="pop-panel part" data-feature="SMW12">
            <div><span class="parttag">PARTIAL · SMW12 · VISUAL SWITCHER</span><b>Skin &amp; Theme Preset</b></div>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn on" data-feature="SMW12" data-does="Apply Classic Primavera P6 table & bar skin">Classic P6</button>
              <button type="button" class="btn" data-feature="SMW12" data-does="Apply Modern Solvarium B1 skin">Modern Solvarium</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn on" data-feature="SMW12" data-does="Select P6 Default theme">P6 Default</button>
              <button type="button" class="btn" data-feature="SMW12" data-does="Select Print High-Contrast theme">Print HC</button>
              <button type="button" class="btn" data-feature="SMW12" data-does="Select Ocean theme">Ocean</button>
              <button type="button" class="btn" data-feature="SMW12" data-does="Select Sand theme">Sand</button>
              <button type="button" class="btn" data-feature="SMW12" data-does="Select Dark Slate theme">Dark Slate</button>
            </div>
          </div>
          <div class="pop-panel">
            <b>Right-Click Gantt Chart Details (Zero Ribbon Clutter)</b>
            <div class="where">
              <span>• Baseline Bars (ON) · Relationship Arrows (ON)</span>
              <span>• Weekend Shading (ON) · Data Date Line (ON)</span>
              <span>• Progress Spotlight (OFF) · Sight Lines (ON)</span>
            </div>
          </div>
        </div>`,
      },
    ],
  },
  {
    code: 'SMW-03',
    file: 'SMW-03-resources-levelled.dc.html',
    screen: 'S03',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'PILLAR 3 · RESOURCES & NOW ↔ LEVELLED',
    title: 'Interactive Resource Overload Histogram, Inline Capacity & Inline Now ↔ Levelled',
    extendsText: 'SimpleCompare.jsx (F208), realRun.js, engineApi levelAsync (Rust WASM)',
    livesIn: 'app/src/views/simple/SimpleResourcesTab.jsx + SimpleCompare.jsx',
    beforeImg: 'before-simple-newtab.png',
    beforeCaption: 'Clicking Resources in + New tab or "Side by side" after Run currently exits Simple Mode and dumps the user into Full Mode instead of opening native Simple tabs.',
    notesHtml: `<div class="note"><b>Edit Max Units inline</b> on any overloaded resource to test adding a second welding crew or crane and watch overloads recompute immediately.</div>
      <div class="note"><b>Click Level Resources (WASM)</b> to compute a levelled copy and open Now ↔ Levelled as an inline Simple tab with undo-safe Apply/Discard.</div>
      <div class="note pn"><b>PARTIAL · SMW16 · 1-Click Level:</b> Exists: levelAsync inside Pipeline Run. Missing: direct 1-click Level Resources button in Resources tab.</div>
      <div class="note pn"><b>PARTIAL · SMW17 · Inline Now ↔ Levelled:</b> Exists: SimpleCompare in Full window F208. Missing: native inline Simple tab mount.</div>
      <div class="note pn"><b>PARTIAL · SMW18 · Apply / Discard:</b> Exists: simpleLevelApply/Reject in state/simple.js. Missing: inline Apply/Discard bar and Open in Full (F208) on the Simple tab.</div>
      <div class="note pn"><b>PARTIAL · SMW18 · Undo Banner:</b> Exists: transient Undo in pipeline summary. Missing: clear post-apply Undo banner in Simple Gantt.</div>`,
    mustShow: [
      '[SMW13] Native Resources tab inside Simple Mode with live KPI cards (Total, Overloaded, Peak vs Limit, Affected Activities).',
      '[SMW14] Interactive Resource Overload Histogram with red limit line, overloaded period peaks, and driving activity list.',
      '[SMW15] Inline Max Units/Day capacity editor and quick Activity Resource Assignment picker with undo support.',
      '[SMW16] 1-click Level Resources (WASM) button running levelAsync on a copy without mutating the active schedule.',
      '[SMW17] Native inline Now ↔ Levelled diff tab inside Simple Mode showing finish delta, overload reduction, and side-by-side bars.',
      '[SMW18] Undo-safe Apply Levelled / Discard / Open in Full (F208) controls with stale-schedule guard and post-apply Undo banner.',
    ],
    motion: [
      ['Histogram Bar Selection', '120ms highlight + driving activity list filter'],
      ['WASM Leveling Run', 'Progress pill -> auto-switch to inline Now <-> Levelled tab'],
      ['Apply Levelled', 'Commits via simpleLevelApply -> switches to Gantt with Undo banner'],
    ],
    where: [
      ['Resources Tab', 'app/src/views/simple/SimpleResourcesTab.jsx'],
      ['Inline Diff Tab', 'app/src/views/simple/SimpleCompare.jsx (mounted inside Simple)'],
      ['Leveling Engine', 'app/src/engineApi.js -> schedule().levelAsync (Rust WASM)'],
      ['Full Mode Target', 'F208Window.jsx preserved via Open in Full (F208)'],
    ],
    stories: [
      { id: 'SMW13', prdId: 'SMW-13', status: 'new', summary: 'Native live Resources tab inside Simple Mode with KPI cards.', location: 'SimpleResourcesTab.jsx', does: 'Renders live resource list and 4 summary KPIs directly inside Simple Mode without kicking out to Full.', blockedBy: 'SMW01', accept: 'Clicking Resources keeps simple.on === true and matches project resource counts.' },
      { id: 'SMW14', prdId: 'SMW-14', status: 'new', summary: 'Interactive Resource Overload Histogram with threshold line and activity drill-down.', location: 'SimpleResourcesTab.jsx histogram panel', does: 'Plots period demand vs capacity limit; clicking an overloaded period filters driving concurrent activities.', blockedBy: 'SMW13', accept: 'Overloaded periods render red above limit line and list exact concurrent activities.' },
      { id: 'SMW15', prdId: 'SMW-15', status: 'new', summary: 'Inline Max Units/Day editing and quick Activity Resource Assignment.', location: 'SimpleResourcesTab.jsx capacity & assignment controls', does: 'Edits resource max units or activity req map with undo snapshot and immediate overload recalculation.', blockedBy: 'SMW13', accept: 'Increasing WELD-CRW limit from 12 to 18 drops its overloads to 0 immediately.' },
      { id: 'SMW16', prdId: 'SMW-16', status: 'partial', summary: '1-click Level Resources (WASM) action on a safe copy.', exists: 'realRun.js runs levelAsync inside the full Pipeline Run.', missing: 'Direct 1-click Level Resources button in Resources tab and top bar opening inline diff.', location: 'SimpleResourcesTab.jsx + realRun.js', does: 'Runs Rust WASM leveling on a copy without mutating live project until Apply.', blockedBy: 'SMW13', accept: 'Live schedule finish stays unchanged until user clicks Apply Levelled.' },
      { id: 'SMW17', prdId: 'SMW-17', status: 'partial', summary: 'Native inline Now ↔ Levelled diff tab inside Simple Mode.', exists: 'SimpleCompare.jsx renders side-by-side comparison in Full window F208.', missing: 'Mounting SimpleCompare as an inline Simple Mode tab instead of calling app.simpleSet(false).', location: 'SimpleWorkbench.jsx + SimpleCompare.jsx', does: 'Shows Finish delta, Overload reduction (4 -> 0), Moved count (14), and side-by-side Gantt bars inline.', blockedBy: 'SMW16', accept: 'Now <-> Levelled opens as a Simple tab with moved activities sorted first.' },
      { id: 'SMW18', prdId: 'SMW-18', status: 'partial', summary: 'Undo-safe Apply / Discard / Open in Full (F208) with stale guard.', exists: 'simpleLevelApply, simpleLevelReject, simpleLevelStale exist in state/simple.js.', missing: 'Inline post-apply Undo banner in Simple Gantt and Open in Full (F208) button on the inline diff tab.', location: 'SimpleCompare.jsx + SimpleGanttTab.jsx', does: 'Applies levelled dates with undo snapshot, guards against stale edits, and offers one-click Undo.', blockedBy: 'SMW17', accept: 'Apply updates Gantt finish; Undo restores exact pre-level finish; Discard leaves schedule untouched.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): click + New tab -> Resources says "Full mode".',
        data: 'app/src/views/simple/e/gen/engine.js -> before-simple-newtab.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Resources',
        entry: 'Simple Mode: click Resources tab.',
        data: 'sample-epci-ti.js -> SAMPLE_EPCI.resources',
        bodyHtml: `${miniBar()}
        <div class="smw-tabs">
          <button type="button" class="smw-tab" data-feature="SMW13" data-does="Switch to Gantt tab">Gantt</button>
          <button type="button" class="smw-tab on" data-feature="SMW13" data-does="Active native Resources tab">Resources (4)</button>
          <button type="button" class="smw-tab" data-feature="SMW13" data-does="Switch to Reports tab">Reports</button>
          <button type="button" class="smw-tab" data-feature="SMW13" data-does="Switch to Checks tab">Checks</button>
          <span class="smw-tab-r">
            <span class="part" data-feature="SMW16"><span class="parttag">PARTIAL · SMW16 · 1-CLICK LEVEL</span><button type="button" class="btn pri" data-feature="SMW16" data-does="Run Rust WASM resource leveling on a copy and open Now vs Levelled">Level Resources (WASM)</button></span>
            <button type="button" class="btn" data-feature="SMW18" data-does="Open Resources view in Full Mode">Open in Full ↗</button>
          </span>
        </div>
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="grid4 new" data-feature="SMW13" style="padding:6px">
            <div class="kpi-box"><span><span class="newtag">NEW · SMW13</span>Total Resources</span><b>4</b><small>Crews &amp; Heavy Equipment</small></div>
            <div class="kpi-box"><span>Overloaded Resources</span><b style="color:var(--bad)">2</b><small>WELD-CRW, CRN-400T</small></div>
            <div class="kpi-box"><span>Peak Demand vs Limit</span><b>18 / 12</b><small>Structural Welding Crew (+50%)</small></div>
            <div class="kpi-box"><span>Affected Activities</span><b>14</b><small>Ready for WASM leveling</small></div>
          </div>
          <div class="grid2">
            <div class="pop-panel new" data-feature="SMW14">
              <div><span class="newtag">NEW · SMW14 · HISTOGRAM</span><b>WELD-CRW · Structural Welding Crew (Peak 18 vs Limit 12)</b></div>
              <div class="hist">
                <div class="hist-limit">Limit: 12/d</div>
                <div class="hist-col"><div class="hist-bar" style="height:40%"></div><span class="hist-lbl">W24</span></div>
                <div class="hist-col"><div class="hist-bar" style="height:58%"></div><span class="hist-lbl">W25</span></div>
                <div class="hist-col"><div class="hist-bar over" style="height:88%"></div><span class="hist-lbl">W26</span></div>
                <div class="hist-col"><div class="hist-bar over" style="height:95%"></div><span class="hist-lbl">W27</span></div>
                <div class="hist-col"><div class="hist-bar over" style="height:78%"></div><span class="hist-lbl">W28</span></div>
                <div class="hist-col"><div class="hist-bar" style="height:50%"></div><span class="hist-lbl">W29</span></div>
              </div>
              <div style="font-size:12px;color:var(--text-2)"><b>W27 Driving Activities:</b> A2010 Topside Deck Welding (10/d) + A2020 Piping Spool Hydrotest (8/d) = <b>18/d</b></div>
            </div>
            <div class="pop-panel new" data-feature="SMW15">
              <div><span class="newtag">NEW · SMW15 · INLINE CAPACITY &amp; ASSIGN</span><b>Resource Limits &amp; Quick Assign</b></div>
              ${S.resources.map((r) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border:1px solid var(--line);border-radius:var(--radius-s)">
                <div><b>${esc(r.id)}</b> · ${esc(r.name)}<div style="font-size:11.5px;color:var(--muted)">Peak ${r.peak}/d · ${r.acts} activities</div></div>
                <div style="display:flex;align-items:center;gap:6px">
                  <input type="text" value="${r.maxUnits}/d" aria-label="Max units for ${r.id}" style="width:52px;height:24px;text-align:right;border:1px solid var(--line-2);border-radius:4px;padding:0 5px;font-family:var(--font-mono)" data-feature="SMW15" data-does="Edit daily capacity limit for ${r.id} with instant overload recalculation" />
                  <span class="pill ${r.status === 'over' ? 'bad' : 'ok'}">${r.status === 'over' ? r.overPeriods + ' over' : 'OK'}</span>
                </div>
              </div>`).join('')}
              <button type="button" class="btn" data-feature="SMW15" data-does="Open quick resource assignment picker for selected activity">+ Assign Resource to Activity…</button>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'compare', label: 'Inline Now ↔ Levelled',
        entry: 'Simple Resources: click Level Resources (WASM) button.',
        data: 'sample-epci-ti.js -> Before 29-Dec-26 vs Levelled 08-Jan-27',
        bodyHtml: `${miniBar()}
        <div class="smw-tabs">
          <button type="button" class="smw-tab" data-feature="SMW17" data-does="Switch to Gantt tab">Gantt</button>
          <button type="button" class="smw-tab" data-feature="SMW17" data-does="Switch to Resources tab">Resources</button>
          <button type="button" class="smw-tab on" data-feature="SMW17" data-does="Active inline Now vs Levelled diff tab">Now ↔ Levelled</button>
          <span class="smw-tab-r"><button type="button" class="btn" data-feature="SMW18" data-does="Open comparison in Full window F208">Open in Full (F208) ↗</button></span>
        </div>
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="gt-tb part" data-feature="SMW18" style="border-radius:var(--radius-m);border:1px solid var(--line-2)">
            <span class="parttag">PARTIAL · SMW18 · APPLY / DISCARD</span>
            <span>Finish: <b>${S.currentFinish}</b> → <b>${S.levelledFinish}</b> (+8 wd)</span>
            <span>Overloads: <b class="pill bad">${S.overloadCount}</b> → <b class="pill ok">${S.overloadsAfterLevel}</b></span>
            <span>Moved: <b>${S.movedOnLevel} activities</b></span>
            <span style="margin-left:auto;display:inline-flex;gap:6px">
              <button type="button" class="btn" data-feature="SMW18" data-does="Discard levelled copy without changing schedule">Discard</button>
              <button type="button" class="btn pri" data-feature="SMW18" data-does="Commit levelled dates with undo snapshot and switch to Gantt">Apply Levelled</button>
            </span>
          </div>
          <div class="grid2 part" data-feature="SMW17" style="padding:8px">
            <div class="pop-panel">
              <div><span class="parttag">PARTIAL · SMW17 · NOW PLAN</span><b>Schedule in Force (${S.makespanWd} wd)</b></div>
              <div class="g-track"><div class="g-bar crit" style="left:22%;width:24%"></div></div>
              <div class="g-track"><div class="g-bar crit" style="left:32%;width:18%"></div></div>
              <div class="g-track"><div class="g-bar" style="left:46%;width:16%"></div></div>
            </div>
            <div class="pop-panel">
              <div><b>Levelled Proposal (${S.levelledWd} wd · 0 overloads)</b></div>
              <div class="g-track"><div class="g-bar crit" style="left:22%;width:24%"></div></div>
              <div class="g-track"><div class="g-bar" style="left:46%;width:18%"></div></div>
              <div class="g-track"><div class="g-bar" style="left:64%;width:16%"></div></div>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'applied', label: 'Post-Apply Undo Banner',
        entry: 'Now <-> Levelled tab: click Apply Levelled.',
        data: 'sample-epci-ti.js -> Levelled schedule applied with undo snapshot',
        bodyHtml: `${miniBar()}
        <div class="gt-tb part" data-feature="SMW18" style="background:var(--ok-soft);border-bottom-color:var(--ok-line)">
          <span class="parttag">PARTIAL · SMW18 · UNDO BANNER</span>
          <span style="color:var(--ok);font-weight:600">Levelled schedule applied: 14 activities moved, overloads 4 → 0, Finish ${S.levelledFinish}.</span>
          <button type="button" class="btn" style="margin-left:auto" data-feature="SMW18" data-does="Revert levelled dates back to pre-level snapshot">↶ Undo Apply</button>
        </div>
        ${ganttRowsHtml({ classic: true })}`,
      },
    ],
  },
];
