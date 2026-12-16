// Boards P6-06 through P6-10 (Wave 3 & Wave 4).
import { SAMPLE_PROJECT, SAMPLE_ACTIVITIES, SAMPLE_DCMA, SAMPLE_REPORTS, SAMPLE_CHANGESET } from './sample-p6.js';

export const BOARDS_B = [
  // =========================================================================
  // P6-06: P6BP Docked Bottom Pane Switcher
  // =========================================================================
  {
    file: 'P6-06-docked-bottom-panes.dc.html',
    code: 'P6-06',
    screen: 'P6BP',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'DOCKED BOTTOM PANES',
    title: 'Docked Bottom Pane Switcher — Details, Trace Logic & Usage',
    extendsText: 'P6 Bottom Panel (app/src/workspace/p6bp/) & ClassicBody.jsx (keeps F14/F53/F55 windows intact)',
    livesIn: 'P6 Mode > View > Show on Bottom > Activity Details / Trace Logic / Resource Usage Profile / Usage Spreadsheets',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Today P6BP only switches between 16-tab Activity Details and RemainingGrid; Trace Logic (F53/F55) and Resource Usage Profile (F14) live in separate windows.',
    mustShow: [
      '[PXO51] Bottom pane switcher pill bar hosting Activity Details, Trace Logic, Usage Profile, Usage Spreadsheets, and 2nd Gantt.',
      '[PXO53] Synchronized Trace Logic mini-network showing predecessors/successors of MT-1050 with driving critical links in red.',
      '[PXO35] Docked Resource Usage Profile histogram with cumulative S-curve overlay and dashed resource availability limit line.',
      '[PXO36] Docked Activity/Resource Usage Spreadsheets with selectable Budgeted/Actual/Remaining/Cumulative rows and inline manual period edits.',
      '[PXO52] Split-window tab group toggle opening a second editable Activities view with independent layout.',
    ],
    motion: [
      ['Pane Switch', 'Bottom dock cross-fades 140ms while preserving selected activity MT-1050 and splitter height.'],
      ['Trace Node Click', 'Clicking a predecessor node pans Trace Logic smoothly (200ms) and scrolls top Gantt to that row.'],
    ],
    stories: [
      {
        id: 'PXO51', src: 'PRD W3', status: 'partial',
        summary: 'Bottom pane switcher hosting Details, Trace Logic, Network, Usage Profile, Usage Spreadsheets, and 2nd Gantt.',
        exists: '16-tab Activity Details & RemainingGrid in app/src/workspace/p6bp/.',
        missing: 'Unified P6 Show on Bottom switcher embedding Trace Logic, Usage Profile, Spreadsheets, and 2nd Gantt.',
        location: 'app/src/workspace/p6bp/BottomDockSwitcher.jsx & ClassicBody.jsx.',
        does: 'Swaps the bottom dock pane live from toolbar or View > Show on Bottom while keeping top Gantt selection synced.',
        blockedBy: 'None',
        accept: 'Switch bottom pane Details -> Trace Logic -> Usage Profile -> Spreadsheet; MT-1050 stays selected across all 4 panes.',
      },
      {
        id: 'PXO53', src: 'PRD W3', status: 'partial',
        summary: 'Synchronized Trace Logic bottom pane (interactive pred/succ mini-network, critical path red).',
        exists: 'Separate Why? trace (F53) and Network window (F55).',
        missing: 'Docked selection-synced Trace Logic bottom pane with red driving links and click-to-navigate nodes.',
        location: 'app/src/workspace/p6bp/TraceLogicPane.jsx.',
        does: 'Renders predecessor and successor chains around selected activity; clicking any node moves selection in both panes.',
        blockedBy: 'PXO16',
        accept: 'Select MT-1050; Trace Logic shows MT-1020/MT-1040 (red driving) -> MT-1050 -> MT-1060 -> MT-1070.',
      },
      {
        id: 'PXO35', src: 'PRD W3', status: 'partial',
        summary: 'Docked Resource Usage Profile with histogram bars, cumulative curve, and limit line.',
        exists: 'Standalone histogram window F14Window.jsx.',
        missing: 'Docked bottom-pane profile synced with Gantt timescale, cumulative S-curve overlay, and limit line.',
        location: 'app/src/workspace/p6bp/UsageProfilePane.jsx.',
        does: 'Draws time-phased labor bars, red overload caps above limit line, and cumulative S-curve aligned to Gantt columns.',
        blockedBy: 'PXO32',
        accept: 'Select WELD-NIGHT; profile shows 140% overload peak in W48 above 48h/wk limit line with cumulative curve.',
      },
      {
        id: 'PXO36', src: 'PRD W3', status: 'partial',
        summary: 'Docked Activity & Resource Usage Spreadsheets with inline manual period-unit editing.',
        exists: 'RemainingGrid.jsx showing remaining labor units.',
        missing: 'Budgeted/Actual/Remaining/Cumulative selectable rows and inline manual future-period unit editing.',
        location: 'app/src/workspace/p6bp/UsageSpreadsheetPane.jsx.',
        does: 'Renders time-phased grid per activity/resource; editing a future bucket saves manual_units and updates totals.',
        blockedBy: 'PXO33',
        accept: 'Edit MT-1050 W48 cell from 120h to 140h; Remaining Units and Cumulative row recalculate live.',
      },
      {
        id: 'PXO52', src: 'PRD W3', status: 'partial',
        summary: 'Split window tab groups and second editable Activities view with independent layout.',
        exists: 'U02 Dockable windows & side-by-side version compare.',
        missing: 'Second editable Activities view with independent filter/group layout synced to the same store.',
        location: 'app/src/workspace/shell/SplitTabGroup.jsx.',
        does: 'Opens a second Activities tab/split pane with its own filter and column set while edits sync immediately.',
        blockedBy: 'PXO51',
        accept: 'Edit MT-1050 duration in Split View B; Split View A updates immediately while keeping its own filter.',
      },
    ],
    where: [
      ['Bottom Dock', 'app/src/workspace/p6bp/BottomDockSwitcher.jsx (PXO51)'],
      ['New Panes', 'TraceLogicPane.jsx (PXO53), UsageProfilePane.jsx (PXO35), UsageSpreadsheetPane.jsx (PXO36)'],
      ['Window Shell', 'app/src/workspace/shell/ClassicBody.jsx & SplitTabGroup.jsx (PXO52)'],
      ['Tests', 'npm run test:p6bp, Playwright bottom-pane switcher E2E'],
    ],
    refs: [
      { img: 'ref-trace-logic.png', cap: 'OpenXER Trace Logic bottom pane showing driving predecessor/successor chain.' },
      { img: 'ref-resource-usage.png', cap: 'OpenXER Resource Usage Profile & Spreadsheet docked below the Activity Gantt.' },
    ],
    notesHtml: `<div class="note"><b>Click any Trace Logic node</b> (e.g. MT-1020) to center the mini-network on that activity and scroll the top Gantt table to the matching row.</div>
<div class="note pn"><b>Exists:</b> P6BP 16-tab Activity Details &amp; standalone F53/F55 windows. <b>Missing:</b> Unified Show-on-Bottom switcher (PXO51) and docked Trace Logic pane (PXO53).</div>
<div class="note pn"><b>Exists:</b> Standalone F14 histogram &amp; RemainingGrid. <b>Missing:</b> Docked Usage Profile + cumulative curve (PXO35) and editable Usage Spreadsheet (PXO36).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > Activity Gantt with today\'s P6BP Details panel',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Trace Logic Pane',
        entry: 'P6 Mode > View > Show on Bottom > Trace Logic (select MT-1050)',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[1..6]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">P6BP</span><span>Activity Gantt + Docked Bottom Pane Switcher</span><span class="pill acc">Selected: MT-1050</span></div>
  <div class="w-acts">
    <div class="part" data-feature="PXO51"><span class="parttag">PARTIAL · PXO51 · BOTTOM SWITCHER</span>
      <button type="button" class="btn" data-does="Switches bottom dock to 16-tab Activity Details" data-feature="PXO51">Details</button>
      <button type="button" class="btn pri" data-does="Switches bottom dock to Trace Logic mini-network" data-feature="PXO53">Trace Logic</button>
      <button type="button" class="btn" data-does="Switches bottom dock to Resource Usage Profile" data-feature="PXO35">Usage Profile</button>
      <button type="button" class="btn" data-does="Switches bottom dock to Activity/Resource Usage Spreadsheet" data-feature="PXO36">Usage Sheet</button>
    </div>
    <button type="button" class="btn" data-does="Opens second editable Activities view in a split tab group" data-feature="PXO52">Split 2nd View</button>
  </div>
</div>
<div class="pad">
  <div class="panel">
    <div class="ptitle"><span>Top Pane — Activity Table &amp; Gantt (Synced)</span><span class="mono">MRTI-U14 · 148 rows</span></div>
    <table class="tbl">
      <thead><tr><th style="width:76px">ID</th><th>Activity Name</th><th style="width:62px" class="num">Rem</th><th style="width:90px">Start</th><th style="width:90px">Finish</th><th style="width:52px" class="num">TF</th></tr></thead>
      <tbody>
        ${SAMPLE_ACTIVITIES.slice(1, 6).map((a) => `<tr class="${a.id === 'MT-1050' ? 'hi crit' : a.tf < 0 ? 'crit' : ''}"><td class="mono">${a.id}</td><td>${a.name}</td><td class="num mono">${a.remDur}d</td><td class="mono">${a.start}</td><td class="mono">${a.finish}</td><td class="num mono">${a.tf}d</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
  <div class="panel part" data-feature="PXO53">
    <span class="parttag">PARTIAL · PXO53 · TRACE LOGIC BOTTOM PANE</span>
    <div class="ptitle"><span>Trace Logic — Predecessors (2) → MT-1050 → Successors (2)</span><span class="pill bad">Red = Driving Critical (TF -5d)</span></div>
    <div class="grid3" style="align-items:center">
      <div style="display:flex;flex-direction:column;gap:8px">
        <div style="border:2px solid var(--bad);border-radius:6px;padding:8px;background:var(--bad-soft)"><div class="mono"><b>MT-1020</b> · FS 0d · Driving</div><div>24-inch Spool Prefab (Rem 6d · TF -5d)</div></div>
        <div style="border:1px solid var(--line-2);border-radius:6px;padding:8px;background:var(--surface)"><div class="mono"><b>MT-1030</b> · FS 0d · Rel FF 16h</div><div>Pipe Support Galvanizing (Rem 5d · TF +4d)</div></div>
      </div>
      <div style="border:2px solid var(--accent);border-radius:8px;padding:12px;background:var(--accent-soft);text-align:center">
        <div class="mono"><b>MT-1050 (ACTIVE)</b></div>
        <div style="font-weight:600;margin:3px 0">Night-Shift Hot-Tap Tie-In</div>
        <div class="mono">25-Nov → 29-Nov · 4d · TF -5d</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <div style="border:2px solid var(--bad);border-radius:6px;padding:8px;background:var(--bad-soft)"><div class="mono"><b>MT-1060</b> · FS 0d · Driving</div><div>Hydrotest &amp; Reinstatement (8d · TF -5d)</div></div>
        <div style="border:2px solid var(--bad);border-radius:6px;padding:8px;background:var(--bad-soft)"><div class="mono"><b>MT-1070</b> · FS 0d · Milestone</div><div>Mechanical Completion (10-Dec · TF -5d)</div></div>
      </div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'usage', label: 'Usage Profile & Sheet',
        entry: 'P6BP switcher: click Usage Profile / Usage Sheet',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[1..5] (WELD-NIGHT weekly hours)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">P6BP</span><span>Docked Resource Usage Profile &amp; Editable Spreadsheet</span><span class="pill bad">W48 Overload: 140%</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Toggles cumulative S-curve overlay on Usage Profile" data-feature="PXO35">Cumulative Curve: ON</button>
    <button type="button" class="btn" data-does="Saves inline manual future-period unit edits" data-feature="PXO36">Save Manual Units</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO35">
    <span class="parttag">PARTIAL · PXO35 · USAGE PROFILE + LIMIT LINE</span>
    <div class="ptitle"><span>WELD-NIGHT Weekly Histogram (Limit: 48 h/wk · Cumulative S-Curve)</span><span class="mono">W45 → W50</span></div>
    <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:end;height:120px;padding:10px;background:var(--panel);border:1px solid var(--line);border-radius:6px">
      ${[['W45', 32, false], ['W46', 44, false], ['W47', 48, false], ['W48', 68, true], ['W49', 46, false], ['W50', 24, false]].map(([w, h, ov]) => `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span class="mono" style="font-size:10.5px">${h}h</span><div style="width:100%;height:${h}px;background:${ov ? 'var(--bad)' : 'var(--accent)'};border-radius:3px 3px 0 0"></div><span class="mono" style="font-size:10.5px;color:var(--muted)">${w}</span></div>`).join('')}
    </div>
  </div>
  <div class="panel part" data-feature="PXO36">
    <span class="parttag">PARTIAL · PXO36 · EDITABLE USAGE SPREADSHEET</span>
    <div class="ptitle"><span>Time-Phased Units (Budgeted / Actual / Remaining / Cumulative)</span><span class="mono">Click future cell to edit</span></div>
    <table class="tbl">
      <thead><tr><th>Row / Metric</th><th class="num">W45</th><th class="num">W46</th><th class="num">W47</th><th class="num">W48 (Edit)</th><th class="num">W49</th><th class="num">Total</th></tr></thead>
      <tbody>
        <tr><td>Budgeted Labor Units</td><td class="num mono">32</td><td class="num mono">44</td><td class="num mono">48</td><td class="num mono">48</td><td class="num mono">48</td><td class="num mono">220 h</td></tr>
        <tr><td>Actual Labor Units</td><td class="num mono">32</td><td class="num mono">44</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">76 h</td></tr>
        <tr class="hi"><td><b>Remaining Units (Manual)</b></td><td class="num mono">0</td><td class="num mono">0</td><td class="num mono">48</td><td class="num mono"><b>68 *</b></td><td class="num mono">46</td><td class="num mono"><b>162 h</b></td></tr>
        <tr><td>Cumulative Remaining</td><td class="num mono">0</td><td class="num mono">0</td><td class="num mono">48</td><td class="num mono">116</td><td class="num mono">162</td><td class="num mono">162 h</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-07: F24 + Gantt Filters, Grouping & Overlays
  // =========================================================================
  {
    file: 'P6-07-filters-grouping-gantt.dc.html',
    code: 'P6-07',
    screen: 'F24',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'FILTERS & GANTT UI',
    title: 'Nested All/Any Filters (DD+3W), Grouping Intervals & Gantt Overlays',
    extendsText: 'F24 Filter Builder (F24Window.jsx) + Activity Gantt (GanttTab.jsx)',
    livesIn: 'P6 Mode > View > Filter By (F24) · View > Group and Sort By · View > Attachments / Curtains / Sight Lines',
    menuActive: 'View',
    beforeImg: 'b-f24.png',
    beforeCaption: 'F24 today supports flat AND/OR rules with fixed ISO dates; lacks nested All/Any groups, relative Data Date tokens (DD+3W), weekly/monthly Group & Sort intervals, curtains, sight lines, and line numbers.',
    mustShow: [
      '[PXO49] Nested All/Any filter group builder with live relative date tokens (DD, DD+3W, DD-2W, PS, PF) showing resolved dates.',
      '[PXO48] Group & Sort interval selector (Week / Month / Quarter) with band rollup totals and per-band page breaks.',
      '[PXO50] Gantt Overlays bar toggling Shaded Curtains (e.g. Monsoon Window), Horizontal/Vertical Sight Lines, Text Attachments, and Row Line Numbers.',
      '[PXO47] Active .plf layout badge confirming all 212+ P6 columns and autofit stay preserved.',
    ],
    motion: [
      ['Token Resolve', 'Typing DD+3W displays resolved chip "07-Dec-26" with 120ms fade-in.'],
      ['Curtain Toggle', 'Shaded curtain bands fade to 18% opacity over 160ms without shifting Gantt rows.'],
    ],
    stories: [
      { id: 'PXO47', src: 'PRD W3', status: 'built', summary: 'Full P6 columns (212+ fields), .plf layout round-trip, and content-based column autofit.' },
      {
        id: 'PXO49', src: 'PRD W3', status: 'partial',
        summary: 'Nested All/Any filter groups with relative-to-Data-Date tokens (DD, DD+3W, PS, PF).',
        exists: 'Flat AND/OR filter builder in F24Window.jsx & filterBuilder.js.',
        missing: 'Nested All/Any sub-groups and dynamic relative date tokens evaluated against Data Date.',
        location: 'app/src/workspace/windows/F24Window.jsx & app/src/workspace/logic/filterBuilder.js.',
        does: 'Builds recursive All/Any filter ASTs and resolves DD±nD/W/M, PS, and PF dynamically whenever Data Date moves.',
        blockedBy: 'None',
        accept: 'Apply (All: Critical AND Start <= DD+3W) OR (Any: Float < 0); matching count updates to 23 activities and re-evaluates after F9.',
      },
      {
        id: 'PXO48', src: 'PRD W3', status: 'partial',
        summary: 'Group & Sort weekly/monthly date intervals, band totals, and per-band page breaks.',
        exists: 'WBS/field grouping and Collapse To dialog in GanttTab.jsx.',
        missing: 'Date-interval grouping (Week/Month) and per-band print page breaks.',
        location: 'app/src/views/GanttTab.jsx & GroupSortDialog.',
        does: 'Groups rows by Start/Finish Week or Month with rollup duration/cost totals and emits page-break markers for F47 print.',
        blockedBy: 'None',
        accept: 'Group by Early Start (Month); bands "Nov 2026" and "Dec 2026" render with totals and optional page breaks.',
      },
      {
        id: 'PXO50', src: 'PRD W3', status: 'partial',
        summary: 'Gantt curtains, text attachments, horizontal/vertical sight lines, and row line numbers.',
        exists: 'Bar/link drag and anchored timescale zoom in GanttInteract.jsx.',
        missing: 'Date-window curtains, pinned text callouts, sight lines, and row line-number gutter.',
        location: 'app/src/views/GanttTab.jsx & app/src/analysis/gantt/settings.js.',
        does: 'Renders shaded date curtains (e.g. Shutdown Window), sight lines every 5 rows, text attachments, and # line numbers.',
        blockedBy: 'None',
        accept: 'Add curtain "Hot-Tap Outage 25-Nov..29-Nov" + enable Sight Lines & Line Numbers; all render with 0 overlap.',
      },
    ],
    where: [
      ['Filter Builder', 'app/src/workspace/windows/F24Window.jsx & logic/filterBuilder.js (PXO49)'],
      ['Gantt & Grouping', 'app/src/views/GanttTab.jsx & analysis/gantt/settings.js (PXO48, PXO50)'],
      ['Tests', 'npm run test:gantt-parity, test:p6bp-fix2, Playwright F24 nested filter E2E'],
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'OpenXER grouped Activity Gantt with sight lines, column bands, and Data Date line.' },
    ],
    notesHtml: `<div class="note"><b>Type DD+3W in any date value box</b>: F24 resolves it live to 07-Dec-26 against current Data Date and updates automatically on every weekly update.</div>
<div class="note pn"><b>Exists:</b> F24 flat AND/OR filters &amp; WBS grouping. <b>Missing:</b> Nested All/Any groups + DD+3W tokens (PXO49) and weekly/monthly date grouping + page breaks (PXO48).</div>
<div class="note pn"><b>Exists:</b> Gantt bar/link drag &amp; .plf layouts. <b>Missing:</b> Shaded curtains, sight lines, text attachments, and row line numbers (PXO50).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > View > Filter By (today\'s F24)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Nested Filter + Tokens',
        entry: 'P6 Mode > View > Filter By (F24)',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[0..6]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F24</span><span>Filter Builder — 3-Week Critical Lookahead (Nested All/Any)</span><span class="pill ok">23 / 148 Match</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Adds a nested All/Any condition group" data-feature="PXO49">+ Add Group</button>
    <button type="button" class="btn" data-does="Opens Group and Sort interval and page-break dialog" data-feature="PXO48">Group &amp; Sort (Month)</button>
    <button type="button" class="btn pri" data-does="Applies nested DD+3W filter to the Activity Gantt" data-feature="PXO49">Apply Filter</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO49">
    <span class="parttag">PARTIAL · PXO49 · NESTED ALL/ANY + DD+3W TOKENS</span>
    <div class="ptitle"><span>Root Group: Match <span class="fld">Any (OR)</span></span><span class="mono">DD = 16-Nov-26 · DD+3W = 07-Dec-26</span></div>
    <div style="border-left:3px solid var(--accent);padding-left:12px;display:flex;flex-direction:column;gap:6px">
      <div class="frow"><span><b>Sub-Group 1: Match All (AND)</b></span><span class="pill acc">Lookahead Window</span></div>
      <div class="frow"><span class="mono">Activity Status</span><span>is not equal to</span><span class="fld mono">Complete</span></div>
      <div class="frow"><span class="mono">Early Start</span><span>is less than or equals</span><span class="fld mono">DD+3W (07-Dec-26)</span></div>
      <div class="frow"><span><b>Sub-Group 2: Match Any (OR)</b></span><span class="pill bad">Risk Override</span></div>
      <div class="frow"><span class="mono">Total Float</span><span>is less than</span><span class="fld mono">0d</span></div>
    </div>
  </div>
  <div class="grid2">
    <div class="panel part" data-feature="PXO48">
      <span class="parttag">PARTIAL · PXO48 · DATE-INTERVAL GROUPING</span>
      <div class="ptitle"><span>Group &amp; Sort By</span><span class="mono">Page Break per Band</span></div>
      <div class="frow"><span>Group By Field</span><span class="fld">Early Start</span></div>
      <div class="frow"><span>Group Interval</span><span class="fld">Month (Nov 2026 / Dec 2026)</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Show Group Totals &amp; Page Break per Band</span><span class="pill ok">On</span></div>
    </div>
    <div class="panel part" data-feature="PXO50">
      <span class="parttag">PARTIAL · PXO50 · CURTAINS &amp; SIGHT LINES</span>
      <div class="ptitle"><span>Gantt Overlays &amp; Table Gutter</span><span class="mono">.plf saved (PXO47)</span></div>
      <div class="frow"><span>Curtain #1</span><span class="fld">Hot-Tap Outage (25-Nov → 29-Nov)</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Horizontal &amp; Vertical Sight Lines (every 5 rows)</span><span class="mono">On</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Row Line Numbers (#1..#148) &amp; Text Attachments</span><span class="mono">On</span></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'overlays', label: 'Gantt Grouped + Curtains',
        entry: 'F24: click Apply Filter -> view grouped Gantt with Curtains',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[1..6]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F24</span><span>Activity Gantt — Grouped by Month + Curtain &amp; Line Numbers</span><span class="pill acc">Filter: DD+3W</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Adds or edits a Gantt shaded curtain date window" data-feature="PXO50">Curtains (1)</button>
    <button type="button" class="btn" data-does="Toggles table row line numbers and sight lines" data-feature="PXO50">Sight Lines: ON</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO50">
    <span class="parttag">PARTIAL · PXO50 · LINE NUMBERS &amp; CURTAIN BAND</span>
    <div class="ptitle"><span>Band: November 2026 (4 activities · Page Break below)</span><span class="mono">Curtain: 25-Nov..29-Nov</span></div>
    ${SAMPLE_ACTIVITIES.slice(1, 5).map((a, i) => `<div class="gantt-row"><span class="mono">#${i + 1} ${a.id}</span><span>${a.name}</span><span class="num mono">${a.remDur}d</span><span class="num mono">${a.tf}d</span><div class="gtrack"><div class="spot" style="left:60%;width:18%"></div><div class="gbar ${a.tf < 0 ? 'crit' : ''}" style="left:${12 + i * 12}%;width:28%"></div></div></div>`).join('')}
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-08: F85 + P6 Menus Logic, Health, Dissolve, Renumber & Wizards
  // =========================================================================
  {
    file: 'P6-08-logic-health-edits.dc.html',
    code: 'P6-08',
    screen: 'F85',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'LOGIC, HEALTH & EDITS',
    title: 'Activity Critical Path, Check Schedule Filter, Dissolve & Wizards',
    extendsText: 'F85 Schedule Quality (F85Window.jsx), F36 Schedule Comparison, and P6 Edit/Tools menus',
    livesIn: 'P6 Mode > Tools > Check Schedule (F85) / Schedule Comparison (F36) · Edit > Dissolve / Renumber Activity IDs · View > Activity Critical Path',
    menuActive: 'Tools',
    beforeImg: 'b-f85.png',
    beforeCaption: 'F85 runs DCMA-14 checks today, but cannot filter the main Gantt in-place to offenders; Activity Critical Path (6 cmds), Edit > Dissolve, Renumber IDs, Wizards, and Tools > Schedule Comparison menu wire are disabled.',
    mustShow: [
      '[PXO55] Check Schedule DCMA-14 table where clicking any failing metric filters the Activity Gantt in-place to offending rows.',
      '[PXO54] Activity Critical Path toolbar (Backward/Forward driving paths + Float Path 1..5 selector powered by PXO15).',
      '[PXO57] Edit > Dissolve Activity (bridge predecessors to successors with lag option) & Renumber Activity IDs modal.',
      '[PXO58] New Activity & New Resource Wizards honouring project Defaults auto-numbering (MT-1090, +10).',
      '[PXO46] Active Tools > Schedule Comparison menu action wired directly to existing F36 diff window.',
    ],
    motion: [
      ['Filter Offenders', 'Clicking a failing DCMA row highlights the Gantt filter banner in 150ms and scrolls to row #1.'],
      ['Dissolve Preview', 'Bridged pred -> succ links preview in accent-soft before atomic commit.'],
    ],
    stories: [
      { id: 'PXO46', src: 'PRD W1', status: 'built', summary: 'Schedule Comparison wired from P6 Tools > Schedule Comparison directly to existing F36.' },
      {
        id: 'PXO54', src: 'PRD W3', status: 'new',
        summary: 'Activity Critical Path 6 commands (backward/forward driving paths + multi-path count switcher).',
        location: 'p6mode/menu.js, p6Toolbars.js & GanttTab.jsx highlight layer.',
        does: 'Highlights backward/forward driving predecessors/successors and switches between Float Paths 1..N computed by PXO15.',
        blockedBy: 'PXO15',
        accept: 'Select MT-1070 and click Backward Critical Path; exact driving chain MT-1010..MT-1070 highlights on Gantt.',
      },
      {
        id: 'PXO55', src: 'PRD W3', status: 'partial',
        summary: 'Check Schedule health targets with one-click Filter Activity Gantt to offenders.',
        exists: 'DCMA-14 metrics in F85Window.jsx & app/src/agent/dcma.js.',
        missing: 'Click-to-filter main Activity Gantt table in-place to failing activity IDs with clear banner.',
        location: 'app/src/workspace/windows/F85Window.jsx & GanttTab.jsx filter store.',
        does: 'Clicking any metric row applies an ID-set filter on the Activity Gantt and shows an active "Filtered by F85" chip.',
        blockedBy: 'None',
        accept: 'Click "Out-of-Sequence Progress (3)"; Gantt filters to MT-1030, MT-1040, MT-1052 and Clear restores 148 rows.',
      },
      {
        id: 'PXO57', src: 'PRD W3', status: 'new',
        summary: 'Edit > Dissolve Activity and Edit > Renumber Activity IDs.',
        location: 'app/src/workspace/logic/editOps.js & p6mode/actionsEdit.js.',
        does: 'Dissolve bridges all pred->succ links (with optional lag retention) and deletes the task; Renumber bulk-renames selected IDs preserving logic.',
        blockedBy: 'None',
        accept: 'Dissolve MT-1030; predecessors link directly to MT-1050. Renumber 4 rows with prefix MT-2000 step 10; all links stay intact.',
      },
      {
        id: 'PXO58', src: 'PRD W3', status: 'new',
        summary: 'New Activity Wizard and New Resource Wizard with project Defaults auto-numbering.',
        location: 'app/src/workspace/p6mode/Wizards.jsx & p6mode/actionsEdit.js.',
        does: 'Guides user through ID (auto-numbered MT-1090), WBS, Type, Duration, and initial links/resources.',
        blockedBy: 'None',
        accept: 'Complete New Activity Wizard; MT-1090 is created under WBS 1.4 with FS link from MT-1060.',
      },
      {
        id: 'PXO59', src: 'PRD W3', status: 'partial',
        summary: 'EPS hierarchy editor and multi-project side-by-side Activities view (Decision D5).',
        exists: 'Portfolio list in F21/F75 and U13 Project tree.',
        missing: 'Editable EPS node hierarchy and simultaneous multi-project Activities editing.',
        location: 'F21/F75 EPS tab (deferred to post-Wave 4 per Decision D5 unless prioritized).',
        does: 'Allows adding/reordering EPS nodes and opening multiple projects in one Activities view.',
        blockedBy: 'PXO08',
        accept: 'Add EPS node "Offshore Campaigns" and move MRTI-U14 beneath it.',
      },
    ],
    where: [
      ['Quality Window', 'app/src/workspace/windows/F85Window.jsx (PXO55) & F36Window.jsx (PXO46)'],
      ['Edit Ops & Wizards', 'app/src/workspace/logic/editOps.js (PXO57) & p6mode/Wizards.jsx (PXO58)'],
      ['Critical Path', 'app/src/workspace/p6mode/menu.js & GanttTab.jsx (PXO54)'],
      ['Tests', 'npm run test:p6mode, test:p6-toolbars, Playwright F85 filter-in-place E2E'],
    ],
    refs: [
      { img: 'ref-check-schedule.png', cap: 'OpenXER Check Schedule health scorecard with click-to-filter Gantt.' },
      { img: 'ref-trace-logic.png', cap: 'OpenXER driving path highlighting and relationship inspection.' },
    ],
    notesHtml: `<div class="note"><b>Click any red metric row in F85</b> (e.g. Out-of-Sequence: 3) to filter the Activity Gantt in-place to the exact offending IDs with a one-click Clear chip.</div>
<div class="note pn"><b>Exists:</b> F85 DCMA-14 scoring &amp; F36 Schedule Comparison. <b>Missing:</b> F85 click-to-filter Gantt, Activity Critical Path 6 commands, Dissolve, Renumber IDs, Wizards, and EPS multi-project view.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > Tools > Check Schedule (today\'s F85)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Check Schedule + Filter',
        entry: 'P6 Mode > Tools > Check Schedule (F85)',
        data: 'sample-p6.js → SAMPLE_DCMA[0..4]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F85</span><span>Check Schedule (DCMA-14) &amp; Activity Critical Path</span><span class="pill warn">2 Targets Exceeded</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Opens F36 Schedule Comparison directly from P6 Tools menu" data-feature="PXO46">Schedule Comparison (F36)</button>
    <button type="button" class="btn" data-does="Highlights backward driving critical path from selected activity" data-feature="PXO54">Backward Critical Path</button>
    <button type="button" class="btn" data-does="Opens Edit - Dissolve Activity bridge dialog" data-feature="PXO57">Dissolve</button>
    <button type="button" class="btn" data-does="Opens Edit - Renumber Activity IDs dialog" data-feature="PXO57">Renumber IDs</button>
    <button type="button" class="btn pri" data-does="Launches step-by-step New Activity Wizard with auto-ID MT-1090" data-feature="PXO58">+ New Activity Wizard</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO55">
    <span class="parttag">PARTIAL · PXO55 · CLICK-TO-FILTER GANTT</span>
    <div class="ptitle"><span>DCMA-14 Health Scorecard — Click Any Row to Filter Activity Gantt</span><span class="mono">MRTI-U14 · 148 activities</span></div>
    <table class="tbl">
      <thead><tr><th>Health Metric</th><th style="width:90px">Target</th><th style="width:120px">Actual</th><th style="width:76px">Status</th><th style="width:140px">Gantt Action</th></tr></thead>
      <tbody>
        ${SAMPLE_DCMA.map((m) => `<tr class="${!m.pass ? 'hi' : ''}"><td>${m.metric}</td><td class="mono">${m.target}</td><td class="mono"><b>${m.actual}</b></td><td><span class="pill ${m.pass ? 'ok' : 'bad'}">${m.pass ? 'Pass' : 'Fail'}</span></td><td><button type="button" class="btn" data-does="Filters Activity Gantt in-place to ${m.filterIds.join(', ')}" data-feature="PXO55">Filter Gantt (${m.filterIds.length})</button></td></tr>`).join('')}
      </tbody>
    </table>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="PXO54">
      <span class="newtag">NEW · PXO54 · ACTIVITY CRITICAL PATH</span>
      <div class="ptitle"><span>Driving Path Controls (6 Commands)</span><span class="pill acc">Path #1 of 5</span></div>
      <div class="frow"><span>Target Activity</span><span class="fld mono">MT-1070 · Mechanical Completion</span></div>
      <div class="frow"><span>Direction &amp; Multi-Path Count</span><span class="fld">Backward + Forward · Top 3 Paths</span></div>
      <div class="frow"><span>EPS Multi-Project (PXO59)</span><button type="button" class="btn" data-later="Opens multi-project EPS hierarchy editor (Decision D5)" disabled>EPS Editor<span class="latertag">LATER</span></button></div>
    </div>
    <div class="panel new" data-feature="PXO57">
      <span class="newtag">NEW · PXO57 · DISSOLVE &amp; RENUMBER</span>
      <div class="ptitle"><span>Quick Logic &amp; ID Edits</span><span class="mono">Undoable</span></div>
      <div class="frow"><span>Dissolve MT-1030</span><span class="mono">Bridges MT-1010 → MT-1050 (Retain Lag: On)</span></div>
      <div class="frow"><span>Renumber Selected (4)</span><span class="mono">Prefix MT- · Start 2000 · Step 10</span></div>
      <div class="frow"><span>New Activity Wizard (PXO58)</span><span class="mono">Next Auto-ID: MT-1090 (WBS 1.4)</span></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'dissolve', label: 'Dissolve & Wizard Modal',
        entry: 'P6 Mode > Edit > Dissolve Activity (or + New Activity Wizard)',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[2..4]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F85</span><span>Edit > Dissolve Activity — Bridge Preview (MT-1030)</span><span class="pill warn">1 Activity Removed · 2 Links Bridged</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Dissolves MT-1030 and bridges predecessors directly to successors" data-feature="PXO57">Confirm Dissolve</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="PXO57">
    <span class="newtag">NEW · PXO57 · BRIDGE PREVIEW</span>
    <div class="ptitle"><span>Predecessor → Successor Bridge Plan</span><span class="mono">Retain Lag: Enabled</span></div>
    <div class="frow"><span>Removed Activity</span><span class="mono">MT-1030 · Pipe Support Steel Galvanizing (5d rem)</span></div>
    <div class="frow"><span>New Bridged Link #1</span><span class="mono"><b>MT-1010 → MT-1050</b> (FS, Lag 0d)</span></div>
    <div class="frow"><span>New Bridged Link #2</span><span class="mono"><b>MT-1020 → MT-1060</b> (FS, Lag 0d)</span></div>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-09: F47 Reports Pack, .rpt Importer, Batch Reports & S-Curve XLSX
  // =========================================================================
  {
    file: 'P6-09-reports-scurve.dc.html',
    code: 'P6-09',
    screen: 'F47',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'REPORTS & S-CURVE XLSX',
    title: 'Starter P6 Reports Pack, .rpt Importer, Batch & S-Curve XLSX',
    extendsText: 'F47 Reports & Print Preview (app/src/workspace/windows/F47Window.jsx)',
    livesIn: 'P6 Mode > Tools > Reports > Reports / Report Wizard / Batch Reports · File > Print Preview (?r=47)',
    menuActive: 'Tools',
    beforeImg: 'b-f47.png',
    beforeCaption: 'F47 today has vector PDF print preview and template packs, but lacks a Starter P6 Reports Pack, P6 .rpt importer, Batch Reports runner, and one-click S-Curve / Cumulative Earned Hours XLSX.',
    mustShow: [
      '[PXO61] Starter P6 Reports Pack (3-Week Lookahead, Critical/Near-Critical, Baseline Variance, Open Ends) + Import .rpt button.',
      '[PXO61] Batch Reports queue allowing multiple reports to run in one click to a combined PDF/ZIP pack.',
      '[PXO07] One-click S-Curve XLSX and Cumulative Earned Hours XLSX buttons generating openpyxl/SheetJS-valid workbooks.',
      '[PXO60] Existing Page Setup (paper, margins, fit-to-N, headers/footers) and vector PDF preview preserved intact.',
    ],
    motion: [
      ['Batch Run', 'Per-report status chips transition Queued -> Running -> Done over 180ms each.'],
      ['XLSX Export', 'Toast confirms workbook sheet count and download size in 140ms.'],
    ],
    stories: [
      { id: 'PXO60', src: 'PRD W3', status: 'built', summary: 'Print Preview, Page Setup (paper, margins, fit-to-N, legend), and vector PDF export.' },
      {
        id: 'PXO61', src: 'PRD W3', status: 'partial',
        summary: 'Starter P6 Reports Pack, .rpt importer, Report Wizard, and Batch Reports.',
        exists: 'Report designer and print preview in F47Window.jsx & F99Window.jsx.',
        missing: 'Starter P6 scheduling report pack, .rpt file importer, Report Wizard, and Batch Reports runner.',
        location: 'app/src/workspace/windows/F47Window.jsx & app/src/analysis/reports/p6Pack.js.',
        does: 'Bundles starter P6 reports, imports .rpt definitions, and executes multi-report batches to PDF/XLSX.',
        blockedBy: 'PXO49',
        accept: 'Select 3 starter reports and click Run Batch; all 3 render and export cleanly with 0 console errors.',
      },
      {
        id: 'PXO07', src: 'PRD W3', status: 'partial',
        summary: 'One-click S-Curve & Cumulative Earned Hours XLSX workbooks.',
        exists: 'SVG S-curves in analysis/reports/charts.js & xlsxPatch.js.',
        missing: 'Dedicated one-click S-Curve and Cumulative Earned Hours XLSX workbook generators.',
        location: 'app/src/io/scurveXlsx.js & F47Window.jsx export bar.',
        does: 'Builds multi-sheet Excel workbooks with weekly Planned/Earned/Actual/Forecast series and embedded chart data.',
        blockedBy: 'PXO45',
        accept: 'Click Export S-Curve XLSX; downloaded workbook opens cleanly in openpyxl with Weekly and Cumulative sheets.',
      },
    ],
    where: [
      ['Reports Window', 'app/src/workspace/windows/F47Window.jsx (PXO60, PXO61, PXO07)'],
      ['XLSX & Pack Core', 'app/src/io/scurveXlsx.js & app/src/analysis/reports/p6Pack.js'],
      ['Tests', 'npm run test:fast, openpyxl external verification of XLSX output'],
    ],
    refs: [
      { img: 'ref-print-preview.png', cap: 'OpenXER Print Preview & P6 Reports output with headers, footers, and fit-to-page.' },
    ],
    notesHtml: `<div class="note"><b>Click Export S-Curve XLSX</b> to download a multi-sheet Excel workbook (Weekly + Cumulative Earned Hours) directly from MRTI-U14 without manual pivot setup.</div>
<div class="note pn"><b>Exists:</b> F47 Page Setup &amp; vector PDF export. <b>Missing:</b> Starter P6 Reports Pack, .rpt importer, and Batch Reports queue (PXO61).</div>
<div class="note pn"><b>Exists:</b> SVG S-curves &amp; period pivot exports. <b>Missing:</b> One-click S-Curve &amp; Cumulative Earned Hours XLSX generator (PXO07).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > Tools > Reports (today\'s F47)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'P6 Pack & S-Curve XLSX',
        entry: 'P6 Mode > Tools > Reports > Reports (F47)',
        data: 'sample-p6.js → SAMPLE_REPORTS[0..4]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F47</span><span>Reports — Starter P6 Pack, .rpt Import &amp; S-Curve XLSX</span><span class="pill ok">5 Ready</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Imports a Primavera P6 .rpt report definition file" data-feature="PXO61">Import .rpt</button>
    <button type="button" class="btn" data-does="Opens Page Setup and vector PDF Print Preview" data-feature="PXO60">Print Preview (PDF)</button>
    <button type="button" class="btn" data-does="Exports S-Curve and Cumulative Earned Hours Excel workbook" data-feature="PXO07">Export S-Curve XLSX</button>
    <button type="button" class="btn pri" data-does="Runs all checked reports in one Batch Reports job" data-feature="PXO61">Run Batch (3)</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO61">
    <span class="parttag">PARTIAL · PXO61 · STARTER P6 PACK &amp; BATCH REPORTS</span>
    <div class="ptitle"><span>Report Catalog &amp; Batch Queue</span><span class="mono">Source: MRTI-U14</span></div>
    <table class="tbl">
      <thead><tr><th style="width:44px">Batch</th><th style="width:74px">ID</th><th>Report Name</th><th style="width:120px">Pack</th><th style="width:94px">Format</th><th style="width:120px">Last Run</th></tr></thead>
      <tbody>
        ${SAMPLE_REPORTS.map((r, i) => `<tr class="${i === 3 ? 'hi' : ''}"><td><span class="box ${i < 3 ? '' : 'off'}">✓</span></td><td class="mono">${r.id}</td><td>${r.name}</td><td><span class="pill acc">${r.group}</span></td><td class="mono">${r.format}</td><td class="mono">${r.lastRun}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
  <div class="panel part" data-feature="PXO07">
    <span class="parttag">PARTIAL · PXO07 · S-CURVE &amp; EARNED HOURS XLSX</span>
    <div class="ptitle"><span>One-Click S-Curve Workbook Preview (Planned vs Earned vs Actual Hours)</span><span class="mono">Sheets: Summary, Weekly, Cumulative</span></div>
    <div class="grid4">
      <div class="kpi"><span>Planned Hours (BL-00)</span><b>14,200 h</b><small>100% at 19-Mar-27</small></div>
      <div class="kpi"><span>Earned Hours (To DD)</span><b>7,668 h</b><small>54.0% Physical</small></div>
      <div class="kpi"><span>Actual Hours (To DD)</span><b>7,990 h</b><small>CPI-Hours: 0.96</small></div>
      <div class="kpi"><span>Forecast EAC Hours</span><b>14,792 h</b><small>+592 h variance</small></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'batch', label: 'Batch Run Complete',
        entry: 'F47: select 3 reports -> click Run Batch (3)',
        data: 'sample-p6.js → SAMPLE_REPORTS[0..2]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F47</span><span>Batch Reports — 3 / 3 Completed</span><span class="pill ok">Ready to Download</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Downloads combined PDF/XLSX batch archive" data-feature="PXO61">Download Batch ZIP</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO61">
    <span class="parttag">PARTIAL · PXO61 · BATCH EXECUTION LOG</span>
    <div class="ptitle"><span>Completed Outputs · 16-Nov-26 09:34</span><span class="mono">Elapsed: 1.4 s</span></div>
    ${SAMPLE_REPORTS.slice(0, 3).map((r) => `<div class="frow"><span><b>${r.id}</b> · ${r.name}</span><span class="pill ok">Done (${r.format})</span></div>`).join('')}
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-10: F173 Agent P6 CRUD, Transactional Batches, Playbooks & Interchange
  // =========================================================================
  {
    file: 'P6-10-agent-p6-crud.dc.html',
    code: 'P6-10',
    screen: 'F173',
    waveClass: 'w4',
    waveLabel: 'WAVE 4',
    eyebrow: 'AI AGENTS, MCP & XER',
    title: 'Transactional P6 CRUD MCP/CLI, Playbooks & Lossless XER',
    extendsText: 'F173 Agents & MCP (F173Window.jsx), server/bridge/, F16 XER Import, and F206 Skills',
    livesIn: 'Workspace > F173 Agents & MCP (?r=173) · CLI solv.mjs · P6 Mode > File > Import / Undo Last Import',
    menuActive: 'File',
    beforeImg: 'b-f173.png',
    beforeCaption: 'F173 today exposes 48+ solv.* analysis/optimization tools and OAuth setup, but lacks transactional solvarium-changes/1 batch apply, granular P6 CRUD tools, playbooks, one-click client config writer, and lossless Rust XER store.',
    mustShow: [
      '[PXO65] Transactional solvarium-changes/1 batch inspector with --dry-run diff, per-op meta provenance, and --recalculate false raw mode.',
      '[PXO66] Granular P6 CRUD solv.* catalog (activity, assignment, calendar, step, progress, baseline, globalchange, export) + CI coverage gate [PXO68].',
      '[PXO67] One-click Connect AI Agents cards (Claude Desktop, Claude Code, Codex, ChatGPT) with config backup + live ping test.',
      '[PXO64] Structured Playbooks (solv.playbook.list/get) beside existing Home Chat [PXO62] and F206 Skills [PXO63].',
      '[PXO01] Lossless Rust XER round-trip & Replace/Merge import modes [PXO03] + Undo Last Import [PXO04] status strip.',
    ],
    motion: [
      ['Connect Ping', 'Clicking Connect writes config backup and animates status dot Pending -> Connected in 220ms.'],
      ['Dry-Run Diff', 'Expanding a changeset batch reveals per-op provenance rows over 160ms ease-out.'],
    ],
    stories: [
      { id: 'PXO02', src: 'PRD W4', status: 'built', summary: 'Multi-project XER picker listing all PROJECT rows with activity counts.' },
      { id: 'PXO05', src: 'PRD W4', status: 'built', summary: 'P6 XML (APIBusinessObjects) import and export with cross-project link warnings.' },
      { id: 'PXO62', src: 'PRD W4', status: 'built', summary: 'Built-in AI Chat with live tools, clickable IDs, edit proposals, and BYO AI.' },
      { id: 'PXO63', src: 'PRD W4', status: 'built', summary: 'Prebuilt Markdown scheduling skills library in F206.' },
      {
        id: 'PXO65', src: 'PRD W4', status: 'partial',
        summary: 'Transactional solv.changes.apply (solvarium-changes/1) with --dry-run, meta provenance, and --recalculate false.',
        exists: 'solv.changeset.validate and .preview in server/bridge/tools.mjs.',
        missing: 'All-or-nothing solvarium-changes/1 file batch apply with per-op meta provenance and raw-write mode.',
        location: 'server/bridge/changesApply.mjs & F173Window.jsx Changesets tab.',
        does: 'Validates and applies multi-op P6 batches atomically (100% rollback on error) with dry-run field diff and provenance log.',
        blockedBy: 'PXO66',
        accept: 'Submit 4-op batch with --dry-run; diff prints all 4 ops; commit applies atomically and records meta tags.',
      },
      {
        id: 'PXO66', src: 'PRD W4', status: 'partial',
        summary: 'Granular P6 entity CRUD solv.* MCP/CLI tools (activity, assignment, calendar, step, progress, baseline, globalchange).',
        exists: '48+ analysis/optimization solv.* tools in server/bridge/.',
        missing: 'Granular P6 CRUD tools matching every P6 UI edit action.',
        location: 'server/bridge/p6CrudTools.mjs, solv.mjs, stdio.mjs, http.mjs.',
        does: 'Exposes schema-validated CRUD tools over both CLI and MCP stdio/HTTP.',
        blockedBy: 'None',
        accept: 'Run solv.assignment.set and solv.progress.update via MCP stdio; schedule updates and returns verified JSON.',
      },
      {
        id: 'PXO64', src: 'PRD W4', status: 'partial',
        summary: 'Structured scheduling playbooks exposed via solv.playbook.list and solv.playbook.get.',
        exists: 'UI guided workflows (F42) and 100 workflow tutorials (F201).',
        missing: 'Machine-readable solv.playbook.* MCP/CLI tool returning step-by-step tool recipes.',
        location: 'server/bridge/playbooks.mjs & F173 Playbooks tab.',
        does: 'Returns structured step-by-step tool recipes for external AI agents (weekly update, DCMA audit, baseline setup).',
        blockedBy: 'PXO66',
        accept: 'Call solv.playbook.get("weekly-update"); returns ordered tool calls with parameter schemas.',
      },
      {
        id: 'PXO67', src: 'PRD W4', status: 'partial',
        summary: 'One-click Connect AI Agents local config writer (backup + live connection test).',
        exists: 'Manual MCP instructions and OAuth in F173Window.jsx.',
        missing: 'One-click config writer with automatic backup and live ping test for Claude Desktop / Code / Codex / ChatGPT.',
        location: 'F173Window.jsx Connect tab & server/bridge/connectCli.mjs.',
        does: 'Backs up client config JSON, writes solvarium MCP server block, and runs a live ping check.',
        blockedBy: 'None',
        accept: 'Click Connect Claude Desktop; backup file created, MCP entry written, and live ping shows green Connected.',
      },
      {
        id: 'PXO68', src: 'PRD W4', status: 'partial',
        summary: 'Automated App-to-CLI/MCP coverage gate failing CI on unmapped P6 edit commands.',
        exists: 'test-bridge-catalog.mjs & test-shell-map.mjs.',
        missing: 'CI assertion failing whenever a P6 UI edit command has no matching solv.* operation.',
        location: 'app/scripts/test-bridge-catalog.mjs.',
        does: 'Compares registered P6 edit actions against server/bridge tool catalog and fails CI on any gap.',
        blockedBy: 'PXO66',
        accept: 'npm run test:bridge-catalog prints 100% P6 UI-to-MCP coverage and fails if a dummy unmapped edit is added.',
      },
      {
        id: 'PXO01', src: 'PRD W4', status: 'partial',
        summary: 'Lossless Rust XER unknown tables & columns preserved verbatim on round-trip.',
        exists: 'JS writeBackXER (IMP-001) in app/src/io/xer.js.',
        missing: 'Pure Rust XER table store preserving all unknown tables/columns/rows without day-grid rounding.',
        location: 'engine-rs/crates/solvarium-xer/ & app/src/io/xerExport.js.',
        does: 'Retains every unknown %T table and column verbatim across load -> edit -> export.',
        blockedBy: 'PXO22',
        accept: 'npm run test:xer-roundtrip-real reports 0 dropped tables and 0 altered unknown columns.',
      },
      {
        id: 'PXO03', src: 'PRD W4', status: 'partial',
        summary: 'Explicit XER import modes: Create New, Replace Existing, Merge with per-dictionary rules.',
        exists: 'New + Sync/Re-import in F16Xer.jsx.',
        missing: 'Explicit Replace mode and per-dictionary keep/update/copy conflict actions.',
        location: 'app/src/workspace/windows/F16Xer.jsx & xerSync.js.',
        does: 'Lets user pick New / Replace / Merge and per-dictionary policy before applying import.',
        blockedBy: 'PXO01',
        accept: 'Import XER with Merge + Calendars=Keep; activities update while local night calendar stays intact.',
      },
      {
        id: 'PXO04', src: 'PRD W4', status: 'partial',
        summary: 'Dedicated transactional Undo Last Import.',
        exists: 'General Undo & F05 snapshots in appOps.js.',
        missing: 'Dedicated File > Undo Last Import rollback restoring pre-import tasks and dictionaries.',
        location: 'app/src/workspace/logic/appOps.js & p6mode/actionsFile.js.',
        does: 'Snapshots pre-import state and restores it in one click from File > Undo Last Import.',
        blockedBy: 'PXO03',
        accept: 'Import XER then click File > Undo Last Import; exact prior schedule and dictionaries are restored.',
      },
      {
        id: 'PXO06', src: 'PRD W4', status: 'partial',
        summary: 'P6 multi-sheet XLSX (TASK, TASKPRED, TASKRSRC) round-trip workbook with diff preview.',
        exists: 'Excel Gantt importer in xlsxGantt.js.',
        missing: 'P6 multi-sheet TASK/TASKPRED/TASKRSRC round-trip with field-diff preview.',
        location: 'app/src/io/xlsxP6Roundtrip.js & F12/F16.',
        does: 'Exports/re-imports structured P6 sheets and previews cell diffs before applying.',
        blockedBy: 'None',
        accept: 'Export XLSX, edit 2 durations in Excel, re-import; preview shows exact 2 diffs and applies cleanly.',
      },
      {
        id: 'PXO08', src: 'PRD W4', status: 'new',
        summary: 'Shared workspace enterprise dictionaries with cross-project usage tracking (Decision D5).',
        location: 'app/src/projects/store.js & F21/F173 (deferred post-Wave 4 per Decision D5).',
        does: 'Shares calendars, resources, codes, and UDFs across projects and blocks deletion while referenced.',
        blockedBy: 'PXO01',
        accept: 'Edit shared calendar once; linked projects reflect updated workdays on reload.',
      },
      {
        id: 'PXO09', src: 'PRD W4', status: 'partial',
        summary: 'Export XER carrying assigned baselines (Project + User Baselines).',
        exists: 'Single baseline export to TASK.target_* in xerExport.js.',
        missing: 'Exporting assigned multi-baseline metadata alongside Project Baseline target dates.',
        location: 'app/src/io/xerExport.js & F12.',
        does: 'Writes Project Baseline to TASK.target_* and preserves assigned User Baseline references.',
        blockedBy: 'PXO42',
        accept: 'Export MRTI-U14 to XER and re-import; Project Baseline dates match BL-00 exactly.',
      },
    ],
    where: [
      ['MCP & CLI', 'server/bridge/changesApply.mjs, p6CrudTools.mjs, playbooks.mjs, connectCli.mjs'],
      ['UI Window', 'app/src/workspace/windows/F173Window.jsx (Connect, Changesets, Playbooks, Coverage)'],
      ['Interchange', 'engine-rs/crates/solvarium-xer/, app/src/workspace/windows/F16Xer.jsx'],
      ['Tests', 'npm run test:bridge, test:bridge-catalog, test:mcp, test:xer-roundtrip-real'],
    ],
    refs: [
      { img: 'ref-ai-chat.png', cap: 'OpenXER built-in AI Chat with live schedule tools and clickable Activity IDs.' },
      { img: 'ref-ai-skills.png', cap: 'OpenXER prebuilt scheduling skills & interactive playbooks library.' },
    ],
    notesHtml: `<div class="note"><b>Click Dry-Run Batch</b> to validate all 4 solvarium-changes/1 operations atomically; any single schema or logic error rolls back 100% with zero partial writes.</div>
<div class="note pn"><b>Exists:</b> 48+ solv.* analysis tools &amp; F173 OAuth. <b>Missing:</b> Atomic solvarium-changes/1 apply (PXO65), granular P6 CRUD (PXO66), playbooks (PXO64), and one-click Connect writer (PXO67).</div>
<div class="note pn"><b>Exists:</b> JS writeBackXER &amp; F16 Sync. <b>Missing:</b> Lossless Rust XER store (PXO01), Replace/Merge modes (PXO03), and Undo Last Import (PXO04).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Workspace > F173 Agents & MCP (today\'s screen)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Changeset & Connect',
        entry: 'Workspace > F173 Agents & MCP',
        data: 'sample-p6.js → SAMPLE_CHANGESET',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F173</span><span>Agents, P6 CRUD MCP/CLI &amp; Transactional Changesets</span><span class="pill ok">Coverage Gate: 100% (PXO68)</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Lists structured scheduling playbooks via solv.playbook.list" data-feature="PXO64">Playbooks (11)</button>
    <button type="button" class="btn" data-does="Runs atomic dry-run validation on solvarium-changes/1 batch" data-feature="PXO65">Dry-Run Batch</button>
    <button type="button" class="btn pri" data-does="Commits all 4 changeset operations atomically with meta provenance" data-feature="PXO65">Apply Batch (4)</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="PXO67">
      <span class="parttag">PARTIAL · PXO67 · ONE-CLICK CONNECT AI AGENTS</span>
      <div class="ptitle"><span>Local MCP Client Config Writer (Backup + Ping)</span><span class="pill ok">stdio + HTTP</span></div>
      <div class="frow"><span><b>Claude Desktop</b> · ~/.config/claude_desktop_config.json</span><button type="button" class="btn pri" data-does="Backs up Claude Desktop config, writes solvarium MCP entry, and pings" data-feature="PXO67">Connected ✓</button></div>
      <div class="frow"><span><b>Claude Code CLI</b> · ~/.claude.json</span><button type="button" class="btn" data-does="Backs up Claude Code config, writes solvarium MCP entry, and pings" data-feature="PXO67">Connect</button></div>
      <div class="frow"><span><b>Codex / ChatGPT</b> · ~/.codex/config.toml</span><button type="button" class="btn" data-does="Backs up Codex config, writes solvarium MCP entry, and pings" data-feature="PXO67">Connect</button></div>
    </div>
    <div class="panel part" data-feature="PXO01">
      <span class="parttag">PARTIAL · PXO01 · LOSSLESS XER &amp; IMPORT MODES</span>
      <div class="ptitle"><span>Interchange Parity (PXO03 / PXO04 / PXO06 / PXO09)</span><span class="pill acc">Rust XER Store</span></div>
      <div class="frow"><span>XER Import Mode</span><span class="fld">Merge · Calendars: Keep · Resources: Update</span></div>
      <div class="frow"><span>Last Import Rollback (PXO04)</span><button type="button" class="btn" data-does="Rolls back the last XER/XML/XLSX import transactionally" data-feature="PXO04">Undo Last Import</button></div>
      <div class="frow new pad-row" data-feature="PXO08"><span class="newtag">NEW · PXO08 · SHARED DICTS</span><span>Shared Enterprise Dicts (PXO08)</span><button type="button" class="btn" data-later="Enables cross-project shared enterprise dictionaries (Decision D5)" disabled>Shared Dicts<span class="latertag">LATER</span></button></div>
    </div>
  </div>
  <div class="panel part" data-feature="PXO65">
    <span class="parttag">PARTIAL · PXO65 · TRANSACTIONAL SOLVARIUM-CHANGES/1</span>
    <div class="ptitle"><span>Batch Inspector · Schema: ${SAMPLE_CHANGESET.schema} · --dry-run · --recalculate true</span><span class="mono">P6 CRUD Tools (PXO66)</span></div>
    <table class="tbl">
      <thead><tr><th style="width:140px">Operation</th><th style="width:155px">Target</th><th>Field Diff Preview</th><th style="width:130px">Meta Provenance</th></tr></thead>
      <tbody>
        ${SAMPLE_CHANGESET.ops.map((o) => `<tr><td class="mono"><b>${o.op}</b></td><td class="mono">${o.target}</td><td class="mono">${o.fields}</td><td class="mono">${o.meta}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'playbooks', label: 'Playbooks & Coverage',
        entry: 'F173: click Playbooks (11)',
        data: 'sample-p6.js → SAMPLE_CHANGESET.ops',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F173</span><span>Structured Scheduling Playbooks (solv.playbook.*)</span><span class="pill acc">11 Recipes</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Runs CI coverage check mapping all P6 UI edits to solv.* tools" data-feature="PXO68">Verify Coverage Gate</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO64">
    <span class="parttag">PARTIAL · PXO64 · PLAYBOOKS MCP/CLI</span>
    <div class="ptitle"><span>Available Agent Recipes (solv.playbook.get)</span><span class="mono">JSON + Markdown</span></div>
    <div class="frow"><span><b>weekly-update</b> · Advance Data Date -> Update Progress -> Apply Actuals -> F9 -> Diff</span><span class="pill ok">5 tools</span></div>
    <div class="frow"><span><b>baseline-recovery</b> · Maintain BL -> Selective Update Preview -> Recompute EVM</span><span class="pill ok">4 tools</span></div>
    <div class="frow"><span><b>dcma-14-cleanup</b> · Check Schedule -> Dissolve / Fix OOS -> Re-run F9 -> Export PDF</span><span class="pill ok">4 tools</span></div>
  </div>
</div>`,
      },
    ],
  },
];
