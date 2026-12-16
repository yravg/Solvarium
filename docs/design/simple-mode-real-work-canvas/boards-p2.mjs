// Feature boards SMW-04..SMW-06 (Pillars 4-6: Reports & Export, Live + Tabs, Actionable Skedy Copilot).
import { SAMPLE_EPCI as S } from './sample-epci-ti.js';
import { esc } from './kit.mjs';

function miniBar() {
  return `<div class="smw-top">
    <span class="smw-logo"><span class="smw-logo-tile">S</span>Solvarium</span>
    <span class="pill acc">${esc(S.name)} · DD ${S.dataDateDisplay}</span>
    <span class="pill ok" style="margin-left:auto">${S.engineBadge}</span>
  </div>`;
}

export const BOARDS_P2 = [
  {
    code: 'SMW-04',
    file: 'SMW-04-reports-export.dc.html',
    screen: 'S04',
    waveClass: 'w2',
    waveLabel: 'WAVE 4',
    eyebrow: 'PILLAR 4 · CLIENT & BOSS-READY REPORTS',
    title: 'Executive Status Brief PDF, 2W/3W/4W Lookahead, S-Curve Excel & Native XER/XML/CSV',
    extendsText: 'scurveXlsx.js, xerExport.js, p6xmlWrite.js, offlineHtml.js, analysis/lookahead/',
    livesIn: 'app/src/views/simple/SimpleReportsTab.jsx + app/src/analysis/reports/simpleBrief.js',
    beforeImg: 'before-simple-report.png',
    beforeCaption: 'Current Progress report tab is a 6-sentence pipeline summary; Export only prints those 6 sentences or exports a pipeline node list. Missing Executive Brief, Lookahead, S-Curve .xlsx, and .xer/.xml/.csv.',
    notesHtml: `<div class="note"><b>100% Live Project Math:</b> Every KPI, Critical Driver, Lookahead row, and S-Curve total is computed live from app.project, app.baseline, and runHealth() — zero stub text.</div>
      <div class="note"><b>Boss-Ready Deliverables:</b> Export clean printable HTML/PDF Briefs, Excel (.xlsx) workbooks, and round-trip .xer/.xml/.csv files directly from Simple Mode.</div>`,
    mustShow: [
      '[SMW19] Live Reports tab studio with curated template switcher driven 100% by active schedule state.',
      '[SMW20] Executive Status Brief printable HTML/PDF with KPI variance, Critical Path top drivers, Overloads, DCMA score, and Milestones.',
      '[SMW21] 2W / 3W / 4W Lookahead Report generator with horizon toggle, WBS/Resource grouping, PDF & .xlsx download.',
      '[SMW22] S-Curve & Baseline Variance Excel (.xlsx) workbook export reusing scurveXlsx.js / writeXlsx.',
      '[SMW23] Native Schedule File Exports (.xer, P6 .xml, .csv) directly from Simple Mode.',
      '[SMW24] Offline HTML Package, preserved Pipeline Trace .xlsx, and plain-HTTP-safe Copy Share Link.',
    ],
    motion: [
      ['Template Card Switch', '120ms cross-fade preview pane update'],
      ['Lookahead Horizon Pill', 'Instant table re-filter (14d / 21d / 28d)'],
      ['File Export Download', 'Toast confirmation with exact filename'],
    ],
    where: [
      ['Reports Studio Tab', 'app/src/views/simple/SimpleReportsTab.jsx'],
      ['Brief & Lookahead Builder', 'app/src/analysis/reports/simpleBrief.js'],
      ['Exporters Reused', 'app/src/io/xerExport.js, p6xmlWrite.js, scurveXlsx.js, offlineHtml.js'],
      ['Preserved Exports', 'Pipeline Trace .xlsx and Copy Link remain available'],
    ],
    stories: [
      { id: 'SMW19', prdId: 'SMW-19', status: 'new', summary: 'Live Reports Studio tab with curated client/boss-ready templates.', location: 'SimpleReportsTab.jsx', does: 'Replaces static 6-sentence summary with interactive template selector and live preview driven by active project.', blockedBy: 'SMW01', accept: 'Switching templates updates preview live from app.project with zero static stub copy.' },
      { id: 'SMW20', prdId: 'SMW-20', status: 'new', summary: 'Executive Status Brief printable HTML/PDF report.', location: 'SimpleReportsTab.jsx + analysis/reports/simpleBrief.js', does: 'Compiles Finish vs Baseline variance, Top-10 Critical Path, Resource Overloads, DCMA-14 score, and Key Milestones into printable HTML/PDF.', blockedBy: 'SMW19', accept: 'Print/PDF opens clean formatted report matching live project KPIs.' },
      { id: 'SMW21', prdId: 'SMW-21', status: 'new', summary: '2W / 3W / 4W Lookahead Report (HTML/PDF + Excel .xlsx).', location: 'SimpleReportsTab.jsx + analysis/lookahead/', does: 'Filters upcoming activities from Data Date by 14d/21d/28d, groups by WBS or Resource, and exports PDF or .xlsx.', blockedBy: 'SMW19', accept: 'Switching 2W/3W/4W updates row count accurately and exports valid .xlsx.' },
      { id: 'SMW22', prdId: 'SMW-22', status: 'new', summary: 'S-Curve & Baseline Variance Excel (.xlsx) workbook export.', location: 'SimpleReportsTab.jsx + io/scurveXlsx.js', does: 'Generates multi-sheet .xlsx with time-phased Planned/Earned/Actual S-Curve and activity-level variance.', blockedBy: 'SMW05, SMW19', accept: 'Downloaded .xlsx opens cleanly with totals matching live project BAC.' },
      { id: 'SMW23', prdId: 'SMW-23', status: 'new', summary: 'Native .xer, P6 .xml, and .csv schedule exports from Simple Mode.', location: 'SimpleReportsTab.jsx + SimpleTopBar Export menu', does: 'Invokes xerExport.js, p6xmlWrite.js, and CSV serializer directly on active project.', blockedBy: 'SMW19', accept: 'Exported .xer, .xml, and .csv re-import cleanly into Solvarium.' },
      { id: 'SMW24', prdId: 'SMW-24', status: 'new', summary: 'Offline HTML Package, preserved Pipeline Trace .xlsx, and HTTP-safe Copy Link.', location: 'SimpleReportsTab.jsx + io/offlineHtml.js', does: 'Packages standalone offline HTML report, keeps Trace .xlsx, and copies URL with textarea execCommand fallback.', blockedBy: 'SMW19', accept: 'Offline HTML opens standalone; Copy Link works on plain HTTP origins.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): click Progress report tab.',
        data: 'app/src/workspace/logic/simpleData.js -> before-simple-report.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Executive Brief',
        entry: 'Simple Mode: click Reports tab.',
        data: 'sample-epci-ti.js -> Executive Brief live preview',
        bodyHtml: `${miniBar()}
        <div class="smw-tabs">
          <button type="button" class="smw-tab" data-feature="SMW19" data-does="Switch to Gantt tab">Gantt</button>
          <button type="button" class="smw-tab" data-feature="SMW19" data-does="Switch to Resources tab">Resources</button>
          <button type="button" class="smw-tab on" data-feature="SMW19" data-does="Active Reports Studio tab">Reports</button>
          <button type="button" class="smw-tab" data-feature="SMW19" data-does="Switch to Checks tab">Checks</button>
          <span class="smw-tab-r"><button type="button" class="btn" data-feature="SMW19" data-does="Open Reports in Full Mode">Open in Full ↗</button></span>
        </div>
        <div class="smw-shell" style="padding:14px;gap:14px">
          <div style="width:270px;flex:none;display:flex;flex-direction:column;gap:8px" class="new" data-feature="SMW19">
            <span class="newtag">NEW · SMW19 · TEMPLATES</span>
            <button type="button" class="btn on" style="height:34px;justify-content:space-between" data-feature="SMW20" data-does="Preview Executive Status Brief"><b>Executive Status Brief</b><span class="pill acc">PDF</span></button>
            <button type="button" class="btn" style="height:34px;justify-content:space-between" data-feature="SMW21" data-does="Preview 2W/3W/4W Lookahead Report"><b>2W / 3W / 4W Lookahead</b><span class="pill acc">PDF/XLSX</span></button>
            <button type="button" class="btn" style="height:34px;justify-content:space-between" data-feature="SMW22" data-does="Preview S-Curve & Baseline Variance workbook"><b>S-Curve &amp; Variance</b><span class="pill ok">XLSX</span></button>
            <div style="border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:6px" class="new" data-feature="SMW23">
              <span class="newtag">NEW · SMW23 · SCHEDULE FILES</span>
              <button type="button" class="btn" data-feature="SMW23" data-does="Export Primavera P6 .xer file">Export Primavera P6 (.xer)</button>
              <button type="button" class="btn" data-feature="SMW23" data-does="Export Primavera P6 .xml file">Export P6 XML (.xml)</button>
              <button type="button" class="btn" data-feature="SMW23" data-does="Export Activities & Links .csv">Export Activities (.csv)</button>
            </div>
            <div style="border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:6px" class="new" data-feature="SMW24">
              <span class="newtag">NEW · SMW24 · SHARE &amp; OFFLINE</span>
              <button type="button" class="btn" data-feature="SMW24" data-does="Download self-contained Offline HTML package">Offline HTML Package</button>
              <button type="button" class="btn" data-feature="SMW24" data-does="Copy shareable link with HTTP fallback">Copy Share Link</button>
            </div>
          </div>
          <div class="pop-panel new" data-feature="SMW20" style="flex:1">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <div><span class="newtag">NEW · SMW20 · EXECUTIVE BRIEF</span><b>${esc(S.name)} — Weekly Executive Status Brief</b></div>
              <button type="button" class="btn pri" data-feature="SMW20" data-does="Open print-ready Executive Status Brief PDF">Print / Save PDF</button>
            </div>
            <div class="grid4">
              <div class="kpi-box"><span>Forecast Finish</span><b>${S.currentFinish}</b><small>${S.varianceDays} vs BL1</small></div>
              <div class="kpi-box"><span>SPI / CPI</span><b>${S.spi} / ${S.cpi}</b><small>SV ${S.sv} · CV ${S.cv}</small></div>
              <div class="kpi-box"><span>DCMA-14 Score</span><b>${S.dcmaPass}/${S.dcmaTotal}</b><small>2 checks need action</small></div>
              <div class="kpi-box"><span>Overloads</span><b style="color:var(--bad)">${S.overloadCount}</b><small>WELD-CRW, CRN-400T</small></div>
            </div>
            <div style="font-size:12px;color:var(--text-2);line-height:1.5">
              <b>Top Critical Path Drivers:</b> A2010 Topside Deck Structural Welding (TF -11d) → A2030 SPMT Loadout &amp; Seafastening → M2040 Sailaway Readiness (10-Aug-26) → A3010 HLV Mobilisation &amp; Jacket Lift.
            </div>
          </div>
        </div>`,
      },
      {
        id: 'lookahead', label: '3W Lookahead',
        entry: 'Simple Reports: select 2W/3W/4W Lookahead template.',
        data: 'sample-epci-ti.js -> 21-day horizon from 15-Jun-26',
        bodyHtml: `${miniBar()}
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="gt-tb new" data-feature="SMW21" style="border:1px solid var(--line-2);border-radius:var(--radius-m)">
            <span class="newtag">NEW · SMW21 · LOOKAHEAD</span>
            <button type="button" class="btn" data-feature="SMW21" data-does="Filter to 14-day lookahead">2W (14d)</button>
            <button type="button" class="btn on" data-feature="SMW21" data-does="Filter to 21-day lookahead">3W (21d)</button>
            <button type="button" class="btn" data-feature="SMW21" data-does="Filter to 28-day lookahead">4W (28d)</button>
            <span style="margin-left:auto;display:inline-flex;gap:6px">
              <button type="button" class="btn" data-feature="SMW21" data-does="Download Lookahead as Excel .xlsx">Download .xlsx</button>
              <button type="button" class="btn pri" data-feature="SMW21" data-does="Print Lookahead PDF">Print PDF</button>
            </span>
          </div>
          <div class="pop-panel">
            <b>Upcoming Activities (15-Jun-26 to 06-Jul-26 · Grouped by WBS)</b>
            <div class="where">
              <span>• <b>A1020</b> Heavy Lift Rigging &amp; Seafastening Design · Rem 6d · Finish 24-Jun-26 · Critical</span>
              <span>• <b>A1030</b> Subsea Spool &amp; Valve Package Delivery · Rem 14d · Finish 07-Jul-26 · TF 5d</span>
              <span>• <b>A2010</b> Topside Deck Structural Welding · Rem 18d · WELD-CRW Overloaded</span>
              <span>• <b>A2020</b> Piping Spool Hydrotest &amp; NDT · Starts 29-Jun-26 · WELD-CRW Overloaded</span>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'scurve', label: 'S-Curve & Variance XLSX',
        entry: 'Simple Reports: select S-Curve & Variance template.',
        data: 'sample-epci-ti.js -> BAC $14.8M, SPI 0.93, CPI 0.96',
        bodyHtml: `${miniBar()}
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="pop-panel new" data-feature="SMW22">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <div><span class="newtag">NEW · SMW22 · S-CURVE &amp; VARIANCE XLSX</span><b>Time-Phased Planned vs Earned vs Actual Workbook</b></div>
              <button type="button" class="btn pri" data-feature="SMW22" data-does="Export multi-sheet S-Curve and Baseline Variance .xlsx">Download S-Curve (.xlsx)</button>
            </div>
            <div class="grid3">
              <div class="kpi-box"><span>Budget at Completion (BAC)</span><b>${S.bac}</b><small>Sheet 1: Period S-Curve</small></div>
              <div class="kpi-box"><span>Schedule Variance (SV)</span><b style="color:var(--bad)">${S.sv}</b><small>SPI ${S.spi} · Sheet 2: EV Summary</small></div>
              <div class="kpi-box"><span>Cost Variance (CV)</span><b style="color:var(--warn)">${S.cv}</b><small>CPI ${S.cpi} · Sheet 3: Activity Variance</small></div>
            </div>
          </div>
        </div>`,
      },
    ],
  },
  {
    code: 'SMW-05',
    file: 'SMW-05-live-tabs.dc.html',
    screen: 'S05',
    waveClass: 'w3',
    waveLabel: 'WAVE 5',
    eyebrow: 'PILLAR 5 · LIVE + TABS (CHECKS, DASHBOARD, TIMELINE, DATA)',
    title: 'Interactive DCMA-14 Checks, Live KPI Dashboard, Timeline & Data Grid Inside Simple',
    extendsText: 'ValidationTab.jsx, DashboardTab.jsx, TimelineView.jsx, DataTab.jsx, simpleMode.js',
    livesIn: 'app/src/views/simple/SimpleChecksTab.jsx, SimpleDashTab.jsx, SimpleTimelineTab.jsx, SimpleDataTab.jsx',
    beforeImg: 'before-simple-newtab.png',
    beforeCaption: 'In commit 3f2209ee1, every card on the + New tab page (Resources, Timeline, Dashboard, Data, Checks, Pipeline) says "Full mode" and exits Simple Mode on click.',
    notesHtml: `<div class="note"><b>Click any failing DCMA-14 check</b> (e.g. Excessive Lags: 4 activities) to jump straight to those offending rows highlighted in Simple Gantt.</div>
      <div class="note"><b>Zero Stub Data:</b> Dashboard CPI/SPI/SV/CV, Timeline phases, and Data grid cells are wired 1:1 to live app.project state and persist open tabs per project.</div>`,
    mustShow: [
      '[SMW25] Upgraded + New Tab picker opening Resources, Checks, Dashboard, Timeline, Data, and Pipeline as native Simple Mode tabs.',
      '[SMW26] Live DCMA-14 Checks tab wired to runHealth() with pass/warn/fail gauges and click-to-focus in Simple Gantt.',
      '[SMW27] Live KPI Dashboard tab with CPI, SPI, SV, CV, Critical %, Float distribution, and Milestone tracker.',
      '[SMW28] Live Milestone & Phase Timeline tab with zoom and click-to-inspect details.',
      '[SMW29] Live tabular Data tab (Activities, Relationships, Resources, Calendars) synced to Gantt/CPM.',
      '[SMW30] Per-project persisted tab strip plus working Tab Rename and Pin controls (removing stub toasts).',
    ],
    motion: [
      ['DCMA Click-to-Focus', 'Switches to Gantt tab + highlights offending rows (200ms)'],
      ['Tab Pin / Rename', 'Instant tab strip update persisted to localStorage per project'],
      ['Data Grid Cell Edit', 'Immediate CPM & KPI Dashboard recompute'],
    ],
    where: [
      ['New Tab & Persistence', 'app/src/workspace/logic/simpleMode.js + SimpleWorkbench.jsx'],
      ['DCMA-14 Checks Tab', 'app/src/views/simple/SimpleChecksTab.jsx -> agent/dcma.js'],
      ['Dashboard / Timeline / Data', 'SimpleDashTab.jsx, SimpleTimelineTab.jsx, SimpleDataTab.jsx'],
      ['Preserved Escape Hatch', 'Every tab keeps Open in Full ↗ landing on exact Full view'],
    ],
    stories: [
      { id: 'SMW25', prdId: 'SMW-25', status: 'new', summary: '+ New Tab picker opens all core views natively inside Simple Mode.', location: 'SimpleWorkbench.jsx New Tab picker', does: 'Opens Resources, Checks, Dashboard, Timeline, Data, and Pipeline as live Simple tabs instead of kicking out to Full.', blockedBy: 'SMW01', accept: 'Clicking any view in + New tab keeps simple.on === true.' },
      { id: 'SMW26', prdId: 'SMW-26', status: 'new', summary: 'Live DCMA-14 Checks tab with click-to-focus offending activities in Gantt.', location: 'SimpleChecksTab.jsx + agent/dcma.js', does: 'Displays live DCMA-14 pass/warn/fail checks; clicking any row switches to Gantt and focuses offending activity IDs.', blockedBy: 'SMW25', accept: 'All 14 metrics compute live; clicking a failed check focuses exact rows in Simple Gantt.' },
      { id: 'SMW27', prdId: 'SMW-27', status: 'new', summary: 'Live KPI Dashboard tab (CPI, SPI, SV, CV, Critical %, Float, Milestones).', location: 'SimpleDashTab.jsx + DashboardTab.jsx math', does: 'Computes live EV/schedule KPIs and charts with zero static stubs, updating after every edit.', blockedBy: 'SMW25', accept: 'Dashboard KPIs match Full Mode Dashboard 1:1 after any duration/progress edit.' },
      { id: 'SMW28', prdId: 'SMW-28', status: 'new', summary: 'Live interactive Milestone & Phase Timeline tab.', location: 'SimpleTimelineTab.jsx + TimelineView.jsx', does: 'Renders WBS phase swimlanes and milestone diamonds with zoom and click-to-inspect details.', blockedBy: 'SMW25', accept: 'Timeline tab renders live project phases and milestones with 0 console errors.' },
      { id: 'SMW29', prdId: 'SMW-29', status: 'new', summary: 'Live tabular Data grid tab (Activities, Links, Resources, Calendars).', location: 'SimpleDataTab.jsx + DataTab.jsx', does: 'Provides searchable, sortable, inline-editable schedule tables synced immediately to Gantt and CPM.', blockedBy: 'SMW25', accept: 'Editing a duration in Simple Data tab immediately updates Gantt bars and Health strip.' },
      { id: 'SMW30', prdId: 'SMW-30', status: 'new', summary: 'Per-project persisted tab strip + working Tab Rename and Pin.', location: 'simpleMode.js + SimpleWorkbench.jsx', does: 'Saves open tabs, pinned tabs, active tab, and custom tab names per project key (eliminating stub toasts).', blockedBy: 'SMW25', accept: 'Reloading or switching projects restores exact per-project tabs and pinned state.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): click + New tab.',
        data: 'app/src/views/simple/e/gen/engine.js -> before-simple-newtab.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Checks (DCMA-14)',
        entry: 'Simple Mode: click Checks tab (or open Checks from + New tab).',
        data: 'sample-epci-ti.js -> SAMPLE_EPCI.dcma',
        bodyHtml: `${miniBar()}
        <div class="smw-tabs new" data-feature="SMW30">
          <span class="newtag">NEW · SMW30 · PINNED &amp; PERSISTED</span>
          <button type="button" class="smw-tab" data-feature="SMW30" data-does="Pinned Gantt tab">[Pin] Gantt</button>
          <button type="button" class="smw-tab" data-feature="SMW25" data-does="Native Resources tab">Resources</button>
          <button type="button" class="smw-tab on" data-feature="SMW26" data-does="Active DCMA-14 Checks tab">Checks (12/14)</button>
          <button type="button" class="smw-tab" data-feature="SMW27" data-does="Native KPI Dashboard tab">Dashboard</button>
          <button type="button" class="smw-tab" data-feature="SMW28" data-does="Native Timeline tab">Timeline</button>
          <button type="button" class="smw-tab" data-feature="SMW29" data-does="Native Data grid tab">Data</button>
          <button type="button" class="smw-tab" data-feature="SMW25" data-does="Open New Tab picker">+</button>
        </div>
        <div style="padding:14px;display:flex;flex-direction:column;gap:10px" class="new" data-feature="SMW26">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <div><span class="newtag">NEW · SMW26 · LIVE DCMA-14</span><b>Schedule Quality Audit (${S.dcmaPass}/${S.dcmaTotal} Passing)</b></div>
            <button type="button" class="btn" data-feature="SMW26" data-does="Re-run DCMA-14 health checks on current schedule">Re-check Now</button>
          </div>
          ${S.dcma.map((c) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border:1px solid var(--line);border-radius:var(--radius-s);background:var(--surface)">
            <span><b>#${c.no} ${esc(c.name)}</b> <span style="color:var(--muted)">(Threshold ${c.limit})</span></span>
            <span style="display:inline-flex;align-items:center;gap:8px">
              <span class="pill ${c.status === 'pass' ? 'ok' : c.status === 'warn' ? 'warn' : 'bad'}">${c.val} · ${c.status.toUpperCase()}</span>
              ${c.hits > 0 ? `<button type="button" class="btn" data-feature="SMW26" data-does="Focus ${c.hits} offending activities in Simple Gantt">Focus ${c.hits} in Gantt →</button>` : ''}
            </span>
          </div>`).join('')}
        </div>`,
      },
      {
        id: 'dashboard', label: 'Live KPI Dashboard',
        entry: 'Simple Mode: click Dashboard tab.',
        data: 'sample-epci-ti.js -> live EV & float KPIs',
        bodyHtml: `${miniBar()}
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px" class="new" data-feature="SMW27">
          <div><span class="newtag">NEW · SMW27 · LIVE KPI DASHBOARD</span><b>Project Performance &amp; Earned Value (Zero Stub Data)</b></div>
          <div class="grid4">
            <div class="kpi-box"><span>CPI (Cost Perf.)</span><b>${S.cpi}</b><small>CV ${S.cv}</small></div>
            <div class="kpi-box"><span>SPI (Sched. Perf.)</span><b>${S.spi}</b><small>SV ${S.sv}</small></div>
            <div class="kpi-box"><span>Critical Ratio</span><b>22.9%</b><small>${S.criticalCount} of ${S.totalActivities} acts</small></div>
            <div class="kpi-box"><span>BAC</span><b>${S.bac}</b><small>31% Complete</small></div>
          </div>
          <div class="grid2">
            <div class="pop-panel"><b>Total Float Distribution</b><div class="hist" style="height:90px"><div class="hist-col"><div class="hist-bar over" style="height:80%"></div><span class="hist-lbl">&lt;0d</span></div><div class="hist-col"><div class="hist-bar" style="height:55%"></div><span class="hist-lbl">0-10d</span></div><div class="hist-col"><div class="hist-bar" style="height:40%"></div><span class="hist-lbl">11-44d</span></div><div class="hist-col"><div class="hist-bar" style="height:25%"></div><span class="hist-lbl">&gt;44d</span></div></div></div>
            <div class="pop-panel"><b>Key Milestones</b><div class="where"><span>• M1010 AFC Structural Release — 05-Jun-26 (Done)</span><span>• M2040 Sailaway Readiness — 10-Aug-26 (-11d)</span><span>• M3050 First Oil Ready — 29-Dec-26 (-11d)</span></div></div>
          </div>
        </div>`,
      },
      {
        id: 'timeline_data', label: 'Timeline & Data Tabs',
        entry: 'Simple Mode: open Timeline or Data from + New tab.',
        data: 'sample-epci-ti.js -> phases + editable activity grid',
        bodyHtml: `${miniBar()}
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="pop-panel new" data-feature="SMW28">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="newtag">NEW · SMW28 · TIMELINE</span><b>Phase &amp; Milestone Swimlanes</b></span>
              <button type="button" class="btn" data-feature="SMW28" data-does="Toggle WBS phase visibility on Timeline">Phases ▾</button>
            </div>
            <div class="where">
              <span>1.0 Engineering &amp; Procurement: 04-May-26 ━━━━━━━━━━ 23-Jul-26 (76%)</span>
              <span>2.0 Onshore Fab &amp; Loadout: 10-Jun-26 ━━━━━━━━━━━━ ◆ 10-Aug-26 Sailaway</span>
              <span>3.0 Offshore T&amp;I Heavy Lift: 11-Aug-26 ━━━━━━━━━━━━━━ ◆ 29-Dec-26 First Oil</span>
            </div>
          </div>
          <div class="pop-panel new" data-feature="SMW29">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="newtag">NEW · SMW29 · LIVE DATA GRID</span><b>Editable Schedule Tables (Synced to Gantt &amp; CPM)</b></span>
              <div style="display:flex;gap:4px">
                <button type="button" class="btn on" data-feature="SMW29" data-does="Show Activities table">Activities (48)</button>
                <button type="button" class="btn" data-feature="SMW29" data-does="Show Relationships table">Links (55)</button>
                <button type="button" class="btn" data-feature="SMW29" data-does="Show Resources table">Resources (4)</button>
                <button type="button" class="btn" data-feature="SMW29" data-does="Show Calendars table">Calendars (3)</button>
              </div>
            </div>
          </div>
        </div>`,
      },
    ],
  },
  {
    code: 'SMW-06',
    file: 'SMW-06-skedy-playbooks.dc.html',
    screen: 'S06',
    waveClass: 'w3',
    waveLabel: 'WAVE 6',
    eyebrow: 'PILLAR 6 · ACTIONABLE SKEDY COPILOT',
    title: '6 Daily Playbooks, Proposal/Diff Cards, Deterministic Offline Engine & Resizable Chat',
    extendsText: 'agentChat.js, simpleRun.js, realRun.js, SimpleSwitch.jsx',
    livesIn: 'app/src/agent/simplePlaybooks.js + app/src/views/simple/SimpleChatPane.jsx',
    beforeImg: 'before-simple-home.png',
    beforeCaption: 'Current Skedy chat has fixed non-resizable width, no one-click daily planning playbooks, no structured Apply/Undo proposal cards for logic/progress/TIA edits, and lacks guaranteed offline playbook execution.',
    notesHtml: `<div class="note"><b>Deterministic Local Engine Fallback:</b> Even with zero external LLM API keys configured, all 6 playbooks execute locally against Rust WASM CPM/Leveling so demos never dead-end.</div>
      <div class="note"><b>Drag Chat Splitter (280–520px) or Collapse</b> to give 100% full width to Gantt/Reports during client presentations; Simple ↔ Full preserves full state.</div>`,
    mustShow: [
      '[SMW31] 6 one-click daily planning playbooks in Skedy left pane (Logic, Level, Progress, What-If TIA, Weekly Brief, Baseline Variance).',
      '[SMW32] Structured Proposal / Diff cards with before/after metrics, expandable change list, and inline Preview / Apply / Undo buttons.',
      '[SMW33] Deterministic local/offline execution fallback badged Skedy · Local Engine when no external LLM key is configured.',
      '[SMW34] Collapsible and resizable left chat pane (280px..520px splitter + 1-click collapse to full-width demo mode).',
      '[SMW35] Preserved live Source chips, Take Over / Hand Back / Stop controls, and right References drawer.',
      '[SMW36] Zero-loss Simple <-> Full state continuity preserving project, selection, baseline, undo stack, and Skedy thread.',
    ],
    motion: [
      ['Chat Splitter Drag', '60fps width resize clamped 280px..520px'],
      ['Chat Collapse Toggle', '150ms collapse to 36px icon rail for full-width demo'],
      ['Proposal Card Apply', 'Commits with undo snapshot + updates card status pill to Applied'],
    ],
    where: [
      ['Deterministic Playbooks', 'app/src/agent/simplePlaybooks.js'],
      ['Chat Pane & Proposals', 'app/src/views/simple/SimpleChatPane.jsx + SimpleProposalCard.jsx'],
      ['State Continuity', 'app/src/state/simple.js + app/src/workspace/logic/simpleMode.js'],
      ['Preserved Controls', 'Ask before changes, Take Over / Hand Back / Stop, Source chips'],
    ],
    stories: [
      { id: 'SMW31', prdId: 'SMW-31', status: 'new', summary: '6 one-click daily planning playbooks in Skedy left pane.', location: 'SimpleChatPane.jsx playbook launcher + simplePlaybooks.js', does: 'Runs Check & Fix Logic, Level Overloads, Update Progress to DD, What-If Delay/TIA, Weekly Brief, and Baseline Variance with 1 click.', blockedBy: 'SMW01', accept: 'All 6 playbook chips execute immediately against active project and post structured output.' },
      { id: 'SMW32', prdId: 'SMW-32', status: 'new', summary: 'Structured Proposal / Diff cards with inline Preview, Apply, and Undo.', location: 'SimpleProposalCard.jsx', does: 'Displays before/after metrics and affected activity list; respects Ask before changes; commits with undo snapshot on Apply.', blockedBy: 'SMW31', accept: 'Mutating playbooks never alter project until Apply; Undo reverts cleanly.' },
      { id: 'SMW33', prdId: 'SMW-33', status: 'new', summary: 'Deterministic local/offline execution fallback (Skedy · Local Engine).', location: 'app/src/agent/simplePlaybooks.js', does: 'Executes all 6 playbooks and schedule Q&A deterministically without external LLM keys, clearly badged Skedy · Local Engine.', blockedBy: 'SMW31', accept: 'With no API keys and offline network, all 6 playbooks succeed in < 500ms.' },
      { id: 'SMW34', prdId: 'SMW-34', status: 'new', summary: 'Collapsible & resizable left chat pane (280–520px + full-width collapse).', location: 'SimpleWorkbench.jsx splitter + SimpleChatPane.jsx', does: 'Allows dragging chat width 280..520px and collapsing to a 36px rail for full-width client demos, persisted in state.', blockedBy: 'SMW01', accept: 'Resize and collapse produce 0 horizontal overflow at 1024px and 1600px.' },
      { id: 'SMW35', prdId: 'SMW-35', status: 'new', summary: 'Live Source chips, Take Over / Hand Back / Stop, and References drawer.', location: 'SimpleChatPane.jsx + SimpleRefsDrawer.jsx', does: 'Preserves agent execution controls and opens right References drawer linking cited activities/DCMA checks to Gantt.', blockedBy: 'SMW31', accept: 'Clicking any Source chip opens References drawer and focuses cited row in Gantt.' },
      { id: 'SMW36', prdId: 'SMW-36', status: 'new', summary: 'Zero-loss Simple <-> Full state continuity preserving all live work.', location: 'app/src/state/simple.js + App.jsx', does: 'Switching Simple | Full or clicking Open in Full preserves project, edits, selection, baseline, undo stack, and Skedy messages.', blockedBy: 'SMW01', accept: 'Round-tripping Simple -> Full -> Simple loses zero edits, undo steps, or chat messages.' },
    ],
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Simple Mode (commit 3f2209ee1): default landing view with fixed 360px chat.',
        data: 'app/src/views/simple/e/SimpleReal.jsx -> before-simple-home.png',
        bodyHtml: '',
      },
      {
        id: 'after', label: 'After · Playbooks & Proposal',
        entry: 'Simple Mode: click What-If Delay / TIA playbook in Skedy left pane.',
        data: 'sample-epci-ti.js -> SAMPLE_EPCI.playbooks + Proposal card',
        bodyHtml: `${miniBar()}
        <div class="smw-shell">
          <div class="smw-chat wide">
            <div class="smw-chat-hd">
              <span>Skedy Copilot</span>
              <span class="pill ok new" data-feature="SMW33"><span class="newtag">NEW · SMW33</span>Local Engine</span>
              <button type="button" class="btn" style="height:22px;padding:0 6px" data-feature="SMW34" data-does="Collapse left chat pane for full-width client demo">«</button>
            </div>
            <div class="smw-chat-body">
              <div class="new" data-feature="SMW31" style="padding:4px">
                <div style="margin-bottom:4px"><span class="newtag">NEW · SMW31 · 6 DAILY PLAYBOOKS</span></div>
                <div class="pb-grid">
                  ${S.playbooks.map((p) => `<button type="button" class="pb-chip" data-feature="SMW31" data-does="${esc(p.desc)}">${esc(p.label)}<small>${esc(p.desc)}</small></button>`).join('')}
                </div>
              </div>
              <div class="prop-card new" data-feature="SMW32">
                <div><span class="newtag">NEW · SMW32 · PROPOSAL CARD</span><b>Level Overloads Proposal</b></div>
                <div style="font-size:11.5px;color:var(--text-2)">Finish: <b>${S.currentFinish}</b> → <b>${S.levelledFinish}</b> · Overloads: <b>4 → 0</b> · 14 acts moved</div>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn" data-feature="SMW32" data-does="Open inline Now vs Levelled diff tab">Preview Diff</button>
                  <button type="button" class="btn pri" data-feature="SMW32" data-does="Apply proposed levelling with undo snapshot">Apply</button>
                  <button type="button" class="btn" data-feature="SMW32" data-does="Undo applied proposal">Undo</button>
                </div>
              </div>
              <div class="new" data-feature="SMW35" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <span class="newtag">NEW · SMW35 · SOURCES</span>
                <button type="button" class="btn" data-feature="SMW35" data-does="Open References drawer for WELD-CRW overloads">Source: WELD-CRW (9)</button>
                <button type="button" class="btn" data-feature="SMW35" data-does="Pause Skedy execution and take manual control">Take over</button>
              </div>
            </div>
            <div class="smw-chat-foot">
              <input type="text" aria-label="Ask Skedy" placeholder="Ask Skedy or pick a playbook…" style="height:28px;padding:0 8px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--surface)" data-feature="SMW33" data-does="Send schedule question to Skedy (LLM or Local Engine fallback)" />
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px">
                <span class="pill acc">Ask before changes</span>
                <button type="button" class="btn pri" data-feature="SMW33" data-does="Submit message to Skedy">Send</button>
              </div>
            </div>
          </div>
          <div class="smw-main" style="padding:14px;gap:12px">
            <div class="pop-panel new" data-feature="SMW34">
              <div><span class="newtag">NEW · SMW34 · RESIZABLE SPLITTER</span><b>Draggable 280px–520px Chat Pane + Full-Width Collapse</b></div>
              <div style="font-size:12px;color:var(--text-2)">Drag the vertical divider between Skedy and the active tab, or click « to collapse Skedy to a 36px rail for client presentations.</div>
            </div>
            <div class="pop-panel new" data-feature="SMW36">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span><span class="newtag">NEW · SMW36 · CONTINUITY</span><b>Zero-Loss Simple ↔ Full State Continuity</b></span>
                <button type="button" class="btn" data-feature="SMW36" data-does="Switch to Full Mode preserving exact project, selection, undo stack, and Skedy thread">Switch to Full (Ctrl+Shift+M)</button>
              </div>
              <div class="where">
                <span>• Active Project: ${esc(S.name)} (${S.code}) · Selected: A2010 · Baseline: BL1</span>
                <span>• Undo Stack: 4 snapshots preserved · Skedy Thread: 6 messages preserved</span>
              </div>
            </div>
          </div>
        </div>`,
      },
      {
        id: 'collapsed', label: 'Collapsed Demo Mode',
        entry: 'Simple Mode: click « collapse button in Skedy chat header.',
        data: 'sample-epci-ti.js -> 36px collapsed rail + full-width workspace',
        bodyHtml: `${miniBar()}
        <div class="smw-shell">
          <div class="smw-chat collapsed new" data-feature="SMW34">
            <button type="button" class="btn" style="padding:0 6px" data-feature="SMW34" data-does="Expand Skedy chat pane">»</button>
          </div>
          <div class="smw-main" style="padding:18px;gap:12px">
            <div class="pill ok">Full-Width Client Presentation Mode (Chat Collapsed · 0 Overflow)</div>
            <div class="pop-panel"><b>Active Tab occupies 100% of remaining viewport width (1072px at 1108px frame / 1564px at 1600px).</b></div>
          </div>
        </div>`,
      },
      {
        id: 'offline', label: 'Offline Local Engine',
        entry: 'Simple Mode (no API keys / offline): click Weekly Status Brief playbook.',
        data: 'sample-epci-ti.js -> simplePlaybooks.js deterministic output',
        bodyHtml: `${miniBar()}
        <div style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <div class="pop-panel new" data-feature="SMW33">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="newtag">NEW · SMW33 · OFFLINE FALLBACK</span><b>Skedy · Local Engine (Zero API Key Required)</b></span>
              <span class="pill ok">Deterministic · 38ms</span>
            </div>
            <div class="chat-msg">
              <b>Weekly Status Brief (${esc(S.name)}, DD ${S.dataDateDisplay}):</b> Forecast finish is <b>${S.currentFinish}</b> (${S.varianceDays} vs BL1 ${S.baselineFinish}). <b>${S.criticalCount}</b> critical activities, <b>${S.overloadCount}</b> resource overloads (WELD-CRW, CRN-400T), DCMA-14 score <b>${S.dcmaPass}/${S.dcmaTotal}</b>. Recommended next step: run <b>Level Overloads</b> to clear 4 conflicts.
            </div>
          </div>
        </div>`,
      },
    ],
  },
];
