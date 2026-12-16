// Boards P6-01 through P6-05 (Wave 1 & Wave 2 + Global Change F211).
import { SAMPLE_PROJECT, SAMPLE_ACTIVITIES, SAMPLE_BASELINES, SAMPLE_UPDATE_BL_DIFF, SAMPLE_CURVES, SAMPLE_FIN_PERIODS, SAMPLE_GLOBAL_CHANGE } from './sample-p6.js';

export const BOARDS_A = [
  // =========================================================================
  // P6-01: F110 Schedule Options & Rust P6 CPM
  // =========================================================================
  {
    file: 'P6-01-cpm-options.dc.html',
    code: 'P6-01',
    screen: 'F110',
    waveClass: 'w1',
    waveLabel: 'WAVE 1',
    eyebrow: 'CPM & CALENDARS',
    title: 'Schedule Options & Rust P6 CPM Engine',
    extendsText: 'F110 Calculation Options (app/src/workspace/windows/F110Window.jsx)',
    livesIn: 'P6 Mode > Tools > Schedule (F9) > Options · Workspace window F110 (?r=110)',
    menuActive: 'Tools',
    beforeImg: 'b-f110.png',
    beforeCaption: 'F110 today supports Retained Logic vs Progress Override and Longest Path, but lacks Actual Dates OOS, native Expected Finish, Multiple Float Paths, overnight shifts, and Auto-Schedule toggle.',
    mustShow: [
      '[PXO13] Out-of-sequence radio group with Retained Logic, Progress Override, and new Actual Dates (REL-8..9).',
      '[PXO15] Multiple Float Paths section (TF vs FF mode, target activity picker, path count 1..20).',
      '[PXO11] Active calendar summary confirming overnight shift 22:00-06:00 support in Rust WorkCalendar.',
      '[PXO20] Explicit Auto-Schedule toggle in header toolbar so F9 defers recalculation when off.',
      '[PXO22] Engine pill showing Rust WASM (solvarium-p6-cpm) active with 0 JS fallback and F9 duration in ms.',
    ],
    motion: [
      ['F9 Schedule', 'Progress bar sweep 180ms ease-out; updated date cells highlight 400ms.'],
      ['Float Path Toggle', 'Target activity & count controls expand 160ms ease-out.'],
    ],
    stories: [
      { id: 'PXO12', src: 'PRD W1', status: 'built', summary: 'Retained Logic and Progress Override out-of-sequence modes.' },
      { id: 'PXO14', src: 'PRD W1', status: 'built', summary: 'Longest Path critical-activity calculation.' },
      { id: 'PXO17', src: 'PRD W1', status: 'built', summary: 'Must Finish By and all 9 P6 primary + secondary constraints.' },
      { id: 'PXO18', src: 'PRD W1', status: 'built', summary: 'Level of Effort (TT_LOE) and WBS Summary (TT_WBS) spanning.' },
      { id: 'PXO21', src: 'PRD W1', status: 'built', summary: 'Schedule Log per F9 run in F10.' },
      {
        id: 'PXO11', src: 'PRD W1', status: 'new',
        summary: 'Overnight shifts spanning midnight (22:00-06:00) in Rust WorkCalendar (CAL-1).',
        location: 'engine-rs/crates/solvarium-p6-cpm/src/calendar.rs & F110 calendar badge.',
        does: 'Splits midnight-crossing shift intervals into evening + next-morning work segments so 8h night shifts advance accurately.',
        blockedBy: 'None',
        accept: 'Schedule MT-1050 (4d on 22:00-06:00 calendar); finish lands on 29-Nov-26 06:00 with 0 dropped hours.',
      },
      {
        id: 'PXO13', src: 'PRD W1', status: 'new',
        summary: 'Actual Dates out-of-sequence mode (REL-8..9) in F110 and Rust CPM.',
        location: 'F110Window.jsx Out-of-Sequence radio group & solvarium-p6-cpm/src/cpm.rs.',
        does: 'Computes OOS successor early dates from predecessor actual dates without falling back to Retained Logic.',
        blockedBy: 'PXO22',
        accept: 'Select Actual Dates and click Schedule (F9); OOS activities MT-1030/MT-1040 recalculate per REL-8..9.',
      },
      {
        id: 'PXO15', src: 'PRD W1', status: 'new',
        summary: 'Multiple Float Paths (Total Float / Free Float, target activity, path count).',
        location: 'F110Window.jsx Float Paths card & solvarium-p6-cpm/src/float_paths.rs.',
        does: 'Calculates up to N ranked float paths ending at project finish or a selected target activity and writes floatPath/floatPathOrder.',
        blockedBy: 'PXO22',
        accept: 'Enable Multiple Float Paths (count=5, TF); Gantt shows Float Path 1..5 on MT-1010..MT-1070.',
      },
      {
        id: 'PXO10', src: 'PRD W1', status: 'partial',
        summary: 'Minute-level P6 calendars (CAL-1..10) in Rust.',
        exists: 'JS WorkCalendar in app/src/analysis/parity/timeCpm.js.',
        missing: 'Rust minute-level WorkCalendar used directly by engineApi.',
        location: 'engine-rs/crates/solvarium-p6-cpm/src/calendar.rs.',
        does: 'Executes multi-shift weekday calendars and dated exceptions in O(1) cumulative minute math.',
        blockedBy: 'None',
        accept: 'Matches all 62 P6 golden files to the exact minute in cargo test --release.',
      },
      {
        id: 'PXO16', src: 'PRD W1', status: 'partial',
        summary: 'Per-link driving flag and relationship free float in Rust CPM.',
        exists: 'Day-grid driving preds in app/src/workspace/logic/whyTrace.js.',
        missing: 'Minute-level driving boolean and relationship free float hours per link.',
        location: 'solvarium-p6-cpm/src/cpm.rs & P6BP Predecessors/Successors grids.',
        does: 'Populates link.driving and link.freeFloatHours on every F9 run.',
        blockedBy: 'PXO22',
        accept: 'MT-1020 -> MT-1050 shows Driving=Yes, Rel FF=0h; MT-1030 -> MT-1050 shows Driving=No, Rel FF=16h.',
      },
      {
        id: 'PXO19', src: 'PRD W1', status: 'partial',
        summary: 'TT_Rsrc resource-dependent scheduling & Duration Type coupling.',
        exists: 'Fields stored and round-tripped in p6TaskFields.js.',
        missing: 'Solver enforcement of resource calendars on TT_Rsrc and duration-type equations.',
        location: 'solvarium-p6-cpm/src/cpm.rs & p6bp/generalStatus.js.',
        does: 'Schedules TT_Rsrc activities using assigned resource calendars and enforces Fixed Duration/Units/Rate coupling.',
        blockedBy: 'PXO22',
        accept: 'MT-1040 (TT_Rsrc) uses assigned crew calendar dates after F9.',
      },
      {
        id: 'PXO20', src: 'PRD W1', status: 'partial',
        summary: 'Explicit Auto-Schedule on/off toggle deferring CPM until F9.',
        exists: 'F9 Schedule action in actionsTools.js.',
        missing: 'Persistent Auto-Schedule switch and dirty-schedule indicator.',
        location: 'F110Window.jsx header bar & workspace toolbar.',
        does: 'When Auto-Schedule is off, edits mark schedule dirty without moving Gantt bars until F9 is clicked.',
        blockedBy: 'None',
        accept: 'Toggle Auto-Schedule Off, edit MT-1020 duration, confirm bars hold until clicking Schedule (F9).',
      },
      {
        id: 'PXO22', src: 'PRD W1', status: 'new',
        summary: 'Pure Rust P6 CPM engine (solvarium-p6-cpm + WASM) eliminating JS fallback.',
        location: 'engine-rs/crates/solvarium-p6-cpm & app/src/engine/engineApi.js.',
        does: 'Runs real P6 schedules (progress, Data Date, constraints, LOE, minute calendars) in Rust WASM with ?engine=js fallback.',
        blockedBy: 'PXO10',
        accept: 'engineApi reports engine="rust" on MRTI-U14 with 0 fallback warnings and < 25ms solve time.',
      },
    ],
    where: [
      ['UI Window', 'app/src/workspace/windows/F110Window.jsx (PXO13, PXO15, PXO20)'],
      ['Rust Engine', 'engine-rs/crates/solvarium-p6-cpm/ + solvarium-wasm/ (PXO10, PXO11, PXO16, PXO19, PXO22)'],
      ['Engine Door', 'app/src/engine/engineApi.js (?engine=js opt-out preserved)'],
      ['Tests', 'cargo test --release, npm run test:engine-wasm, test:p6-parity-gaps'],
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'OpenXER main P6 schedule view with critical path, Data Date line, and F9 recalculation.' },
      { img: 'ref-leveled.png', cap: 'OpenXER post-schedule / leveled Gantt showing minute-accurate bars and float columns.' },
    ],
    notesHtml: `<div class="note"><b>Click Schedule (F9)</b> to run Rust WASM P6 CPM (148 tasks in ~14ms) and refresh Float Path columns + F10 Schedule Log.</div>
<div class="note pn"><b>Exists:</b> F110 Retained Logic / Progress Override &amp; JS timeCpm.js. <b>Missing:</b> Actual Dates OOS, Multiple Float Paths, overnight shifts, Rust WASM path, and Auto-Schedule switch.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > Tools > Schedule > Options (today\'s F110)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'After (Options)',
        entry: 'P6 Mode > Tools > Schedule (F9) > Options',
        data: 'sample-p6.js → SAMPLE_PROJECT + SAMPLE_ACTIVITIES[0..5]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F110</span><span>Schedule Options — ${SAMPLE_PROJECT.name}</span><span class="pill ok">Rust WASM · 14 ms</span></div>
  <div class="w-acts">
    <div class="part" data-feature="PXO20"><span class="parttag">PARTIAL · PXO20 · AUTO-SCHED</span><button type="button" class="btn" data-does="Toggles Auto-Schedule on or off so edits wait for F9" data-feature="PXO20">Auto-Schedule: ON</button></div>
    <button type="button" class="btn pri" data-does="Runs Rust WASM P6 CPM forward and backward pass" data-feature="PXO22">Schedule Now (F9)</button>
  </div>
</div>
<div class="pad">
  <div class="grid4">
    <div class="kpi"><span>Data Date</span><b>${SAMPLE_PROJECT.dataDateDisplay}</b><small>Must Finish: ${SAMPLE_PROJECT.mustFinishBy}</small></div>
    <div class="kpi"><span>Forecast Finish</span><b>${SAMPLE_PROJECT.forecastFinish}</b><small>${SAMPLE_PROJECT.varianceDays}d variance (TF -5d)</small></div>
    <div class="kpi"><span>Out-of-Sequence</span><b>${SAMPLE_PROJECT.oosCount} activities</b><small>Mode: Actual Dates</small></div>
    <div class="kpi"><span>Overnight Calendar</span><b>22:00–06:00</b><small>CAL-1 Rust verified</small></div>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="PXO13">
      <span class="newtag">NEW · PXO13 · ACTUAL DATES OOS</span>
      <div class="ptitle"><span>Out-of-Sequence Progress Logic</span><span class="pill acc">REL-8..9</span></div>
      <div class="frow"><span class="chk"><span class="box off">✓</span> Retained Logic (wait for unfinished predecessor)</span><span class="mono">P6 Default</span></div>
      <div class="frow"><span class="chk"><span class="box off">✓</span> Progress Override (ignore broken link)</span><span class="mono">REL-7</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> <b>Actual Dates (drive from predecessor actuals)</b></span><span class="pill ok">Active</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Use Expected Finish Dates (native Rust pass)</span><span class="mono">EXP-1..2</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Ignore relationships to and from other projects</span><span class="mono">Off</span></div>
    </div>
    <div class="panel new" data-feature="PXO15">
      <span class="newtag">NEW · PXO15 · MULTIPLE FLOAT PATHS</span>
      <div class="ptitle"><span>Multiple Float Paths (FEAT-2)</span><span class="pill acc">5 Paths</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Calculate Multiple Float Paths</span><span class="pill ok">Enabled</span></div>
      <div class="frow"><span>Calculate using</span><span class="fld">Total Float (TF)</span></div>
      <div class="frow"><span>Display multiple float paths ending with</span><span class="fld">MT-1070 · Mechanical Completion</span></div>
      <div class="frow"><span>Number of paths to calculate</span><span class="fld mono">5</span></div>
      <div class="frow"><span>Define Critical Activities</span><span class="fld">Longest Path (19 tasks)</span></div>
    </div>
  </div>
  <div class="panel new" data-feature="PXO11">
    <span class="newtag">NEW · PXO11 · OVERNIGHT &amp; RUST CPM OUTPUT</span>
    <div class="ptitle"><span>Live CPM Verification Preview — ${SAMPLE_PROJECT.code}</span><span class="mono">engine: ${SAMPLE_PROJECT.engineMode}</span></div>
    <table class="tbl">
      <thead><tr><th style="width:76px">ID</th><th>Activity Name</th><th style="width:76px">Type</th><th style="width:94px">Early Start</th><th style="width:94px">Early Finish</th><th style="width:52px" class="num">TF</th><th style="width:56px" class="num">Path</th><th style="width:74px">Driving</th></tr></thead>
      <tbody>
        ${SAMPLE_ACTIVITIES.slice(0, 6).map((a) => `<tr class="${a.tf < 0 ? 'crit' : ''}"><td class="mono">${a.id}</td><td>${a.name}</td><td class="mono">${a.type}</td><td class="mono">${a.start}</td><td class="mono">${a.finish}</td><td class="num mono">${a.tf}d</td><td class="num mono">#${a.fp}</td><td><span class="pill ${a.driving ? 'bad' : 'ok'}">${a.driving ? 'Driving' : 'Non-Drv'}</span></td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'log', label: 'Schedule Log (F9)',
        entry: 'F110: click Schedule Now (F9) -> View Schedule Log',
        data: 'sample-p6.js → SAMPLE_PROJECT + SAMPLE_ACTIVITIES',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F110</span><span>F9 Schedule Log — Rust WASM Parity Check</span><span class="pill ok">0 Fallbacks</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Opens full F10 Schedule Log window" data-feature="PXO21">Open F10 Log</button>
    <button type="button" class="btn pri" data-does="Re-runs Rust CPM calculation" data-feature="PXO22">Re-Run F9</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="PXO22">
    <span class="newtag">NEW · PXO22 · RUST WASM ENGINE</span>
    <div class="ptitle"><span>Run Summary · 16-Nov-26 09:30:12</span><span class="mono">14.2 ms · 0 JS fallbacks</span></div>
    <div class="frow"><span>Calendar Engine (PXO10 / PXO11)</span><span class="mono">4 calendars loaded · 1 overnight shift (22:00–06:00) active</span></div>
    <div class="frow"><span>Out-of-Sequence Mode (PXO13)</span><span class="mono">Actual Dates · 3 OOS activities resolved (MT-1030, MT-1040, MT-1052)</span></div>
    <div class="frow"><span>Float Paths Computed (PXO15)</span><span class="mono">5 paths to MT-1070 · Path #1 TF = -5d (19 activities)</span></div>
    <div class="frow"><span>Driving Relationships (PXO16)</span><span class="mono">214 links evaluated · 38 driving · Rel FF populated in hours</span></div>
    <div class="frow"><span>Resource-Dependent Activities (PXO19)</span><span class="mono">12 TT_Rsrc tasks scheduled on assigned crew calendars</span></div>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-02: F209 Baselines Manager
  // =========================================================================
  {
    file: 'P6-02-baselines-f209.dc.html',
    code: 'P6-02',
    screen: 'F209',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'BASELINES & EVM',
    title: 'Baselines Manager — Maintain, Assign & Update',
    extendsText: 'New permanent screen F209 (replaces single project.ext.F23.baseline flag; preserves F05 Versions)',
    livesIn: 'P6 Mode > Project > Maintain Baselines / Assign Baselines · Workspace window F209 (?r=209)',
    menuActive: 'Project',
    beforeImg: 'b-f05.png',
    beforeCaption: 'Today Solvarium only has F05 Version Snapshots and a single baseline flag; no Project + 3 User Baseline slots, no Update Baseline diff preview, and no dynamic multi-baseline EVM.',
    mustShow: [
      '[PXO41] Maintain Baselines table supporting Add copy of current project, Convert existing project, Restore, Delete, and Baseline Type.',
      '[PXO42] Assign Baselines panel with 4 independent slots: Project Baseline, Primary, Secondary, and Tertiary User Baselines.',
      '[PXO43] Update Baseline modal/tab with selective category checkboxes and field-by-field diff preview before Commit.',
      '[PXO44] Gantt baseline bar toggle showing Project + Primary + Secondary bars aligned to variance columns.',
      '[PXO45] Multi-baseline EVM summary strip switching BCWS/BCWP/ACWP/SPI/CPI live when target baseline changes.',
    ],
    motion: [
      ['Slot Change', 'EVM KPI tiles cross-fade 160ms; Gantt baseline bars morph 220ms ease-out.'],
      ['Update Preview', 'Diff rows highlight added/modified/deleted with 140ms stagger.'],
    ],
    stories: [
      { id: 'PXO44', src: 'PRD W2', status: 'built', summary: 'Baseline bars on Gantt and start/finish/duration variance columns.' },
      {
        id: 'PXO41', src: 'PRD W2', status: 'partial',
        summary: 'Maintain Baselines (copy, convert, restore, delete, baseline types).',
        exists: 'Version snapshots in F05Window.jsx and single flag in F23.',
        missing: 'P6 Maintain Baselines CRUD with Baseline Types, Convert-from-Project, and Restore-to-Project.',
        location: 'app/src/workspace/windows/F209Window.jsx (Maintain tab) & app/src/analysis/baselines/.',
        does: 'Stores immutable baseline snapshots with type labels; supports Save Copy, Convert Project, Restore, and Delete with Undo.',
        blockedBy: 'None',
        accept: 'Click Add > Save Copy of Current Project; MRTI-BL04 appears with 148 activities and persists across reload.',
      },
      {
        id: 'PXO42', src: 'PRD W2', status: 'new',
        summary: 'Assign Baselines supporting Project Baseline + 3 User Baselines (Primary, Secondary, Tertiary).',
        location: 'F209Window.jsx (Assign tab) & project.ext.baselines schema.',
        does: 'Assigns any stored baseline to Project, Primary, Secondary, or Tertiary slots independently.',
        blockedBy: 'PXO41',
        accept: 'Assign BL-00 to Project and BL-01 to Primary; Gantt renders both bars and BL1 Start/Finish Variance columns populate.',
      },
      {
        id: 'PXO43', src: 'PRD W2', status: 'new',
        summary: 'Update Baseline engine with selective options and field-by-field diff preview.',
        location: 'F209Window.jsx (Update Baseline tab) & app/src/analysis/baselines/updateBaseline.js.',
        does: 'Computes selective diff (add new, delete removed, update dates/assignments/codes) and previews every changed cell before Commit.',
        blockedBy: 'PXO41',
        accept: 'Uncheck Delete Removed, click Preview, confirm MT-1018 is excluded and 3 changes apply cleanly on Commit.',
      },
      {
        id: 'PXO45', src: 'PRD W2', status: 'partial',
        summary: 'Earned Value (EVM) switchable across Project vs Primary/Secondary/Tertiary baselines.',
        exists: 'Single-baseline BCWS/BCWP/ACWP calculation in ganttPanes.js.',
        missing: 'Dynamic baseline target selector and per-WBS EV technique switching.',
        location: 'F209Window.jsx EVM bar & app/src/analysis/reports/evm.js.',
        does: 'Recomputes BCWS, BCWP, SPI, and CPI immediately against the chosen baseline slot.',
        blockedBy: 'PXO42',
        accept: 'Switch EVM target from BL-00 (SPI 0.92) to BL-01 (SPI 0.95); all WBS EVM rows update live.',
      },
    ],
    where: [
      ['New Window', 'app/src/workspace/windows/F209Window.jsx (permanent ID F209 in catalog.js + fid-lock.json)'],
      ['Pure Core', 'app/src/analysis/baselines/store.js, updateBaseline.js, evm.js'],
      ['P6 Menu', 'Project > Maintain Baselines & Project > Assign Baselines -> F209'],
      ['Tests', 'npm run test:baselines, test:registry, Playwright F209 E2E'],
    ],
    refs: [
      { img: 'ref-baseline.png', cap: 'OpenXER Baseline manager and baseline bar comparison on the Activity Gantt.' },
    ],
    notesHtml: `<div class="note"><b>Change Primary User Baseline</b> in the Assign panel: Gantt baseline bars, variance columns, and EVM SPI/CPI recalculate live in under 40ms.</div>
<div class="note pn"><b>Exists:</b> F05 Version snapshots &amp; single baseline bars. <b>Missing:</b> F209 Maintain/Assign 4 baseline slots, selective Update Baseline diff preview, and multi-baseline EVM switching.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Workspace > F05 Versions (today\'s baseline flow)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Maintain & Assign',
        entry: 'P6 Mode > Project > Maintain Baselines (opens F209)',
        data: 'sample-p6.js → SAMPLE_BASELINES[0..3]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F209</span><span>Baselines Manager — ${SAMPLE_PROJECT.name}</span><span class="pill acc">4 Stored Baselines</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Saves a copy of the current schedule as a new baseline" data-feature="PXO41">+ Add Baseline</button>
    <button type="button" class="btn" data-does="Converts another project into a baseline of MRTI-U14" data-feature="PXO41">Convert Project</button>
    <button type="button" class="btn" data-does="Restores selected baseline as an editable project" data-feature="PXO41">Restore</button>
    <button type="button" class="btn warn" data-does="Opens selective Update Baseline preview for selected baseline" data-feature="PXO43">Update Baseline...</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel new" data-feature="PXO42">
      <span class="newtag">NEW · PXO42 · 4 BASELINE SLOTS</span>
      <div class="ptitle"><span>Assign Baselines (Project + 3 User Slots)</span><span class="pill ok">Live Sync</span></div>
      <div class="frow"><span><b>Project Baseline</b> (EVM Default)</span><span class="fld">MRTI-BL00 — Contract Approved Rev 0</span></div>
      <div class="frow"><span><b>Primary User Baseline</b> (BL1 Bar)</span><span class="fld">MRTI-BL01 — Mid-Term Recovery Rev 1</span></div>
      <div class="frow"><span><b>Secondary User Baseline</b> (BL2 Bar)</span><span class="fld">MRTI-BL02 — Update 13 Snapshot</span></div>
      <div class="frow"><span><b>Tertiary User Baseline</b> (BL3 Bar)</span><span class="fld">MRTI-BL03 — What-If Night Crew</span></div>
    </div>
    <div class="panel part" data-feature="PXO45">
      <span class="parttag">PARTIAL · PXO45 · MULTI-BASELINE EVM</span>
      <div class="ptitle"><span>Earned Value vs Selected Baseline</span><span class="fld">Target: Project (BL-00)</span></div>
      <div class="grid2">
        <div class="kpi"><span>Planned Value (BCWS)</span><b>$1,420,000</b><small>BL-00 · 01-Sep-26</small></div>
        <div class="kpi"><span>Earned Value (BCWP)</span><b>$1,306,400</b><small>SPI: 0.92 (-8%)</small></div>
        <div class="kpi"><span>Actual Cost (ACWP)</span><b>$1,360,800</b><small>CPI: 0.96 (-4%)</small></div>
        <div class="kpi"><span>Finish Variance</span><b>-5 workdays</b><small>BL: 19-Mar vs 26-Mar</small></div>
      </div>
    </div>
  </div>
  <div class="panel part" data-feature="PXO41">
    <span class="parttag">PARTIAL · PXO41 · MAINTAIN BASELINES</span>
    <div class="ptitle"><span>Stored Baselines Register</span><span class="mono">Project: ${SAMPLE_PROJECT.code}</span></div>
    <table class="tbl">
      <thead><tr><th style="width:68px">Code</th><th>Baseline Name</th><th style="width:130px">Baseline Type</th><th style="width:155px">Assigned Slot</th><th style="width:86px">Data Date</th><th style="width:86px">Finish</th><th style="width:52px" class="num">SPI</th><th style="width:52px" class="num">CPI</th></tr></thead>
      <tbody>
        ${SAMPLE_BASELINES.map((bl, idx) => `<tr class="${idx === 0 ? 'hi' : ''}"><td class="mono">${bl.id}</td><td>${bl.name}</td><td>${bl.type}</td><td><span class="pill ${idx === 0 ? 'acc' : 'ok'}">${bl.slot}</span></td><td class="mono">${bl.dataDate}</td><td class="mono">${bl.finish}</td><td class="num mono">${bl.spi.toFixed(2)}</td><td class="num mono">${bl.cpi.toFixed(2)}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'update', label: 'Update Baseline Diff',
        entry: 'F209: select BL-01 -> click Update Baseline...',
        data: 'sample-p6.js → SAMPLE_UPDATE_BL_DIFF[0..3]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F209</span><span>Update Baseline Preview — MRTI-BL01 (Mid-Term Recovery)</span><span class="pill warn">Dry-Run Diff</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Cancels Update Baseline without modifying BL-01" data-feature="PXO43">Cancel</button>
    <button type="button" class="btn pri" data-does="Applies the 3 checked changes to MRTI-BL01 atomically" data-feature="PXO43">Commit 3 Selected Changes</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="PXO43">
    <span class="newtag">NEW · PXO43 · SELECTIVE UPDATE OPTIONS</span>
    <div class="ptitle"><span>Update Scope Checkboxes</span><span class="mono">Source: Current MRTI-U14</span></div>
    <div class="grid3">
      <span class="chk"><span class="box">✓</span> Add new activities (1)</span>
      <span class="chk"><span class="box">✓</span> Update dates &amp; durations (2)</span>
      <span class="chk"><span class="box off">✓</span> Delete removed activities (1 skipped)</span>
    </div>
  </div>
  <div class="panel">
    <div class="ptitle"><span>Field-by-Field Diff Preview</span><span class="pill ok">3 Apply · 1 Excluded</span></div>
    <table class="tbl">
      <thead><tr><th style="width:46px">Apply</th><th style="width:82px">ID</th><th style="width:88px">Action</th><th style="width:170px">Field</th><th>Baseline (Before)</th><th>Current (After)</th></tr></thead>
      <tbody>
        ${SAMPLE_UPDATE_BL_DIFF.map((d) => `<tr><td><span class="box ${d.selected ? '' : 'off'}">✓</span></td><td class="mono">${d.id}</td><td><span class="pill ${d.action === 'Added' ? 'ok' : d.action === 'Deleted' ? 'bad' : 'warn'}">${d.action}</span></td><td>${d.field}</td><td class="mono">${d.before}</td><td class="mono"><b>${d.after}</b></td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-03: F34 + Gantt Progress Automation, Spotlight & Progress Line
  // =========================================================================
  {
    file: 'P6-03-progress-spotlight.dc.html',
    code: 'P6-03',
    screen: 'F34',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'PROGRESS & SPOTLIGHT',
    title: 'Progress Suite — Update Progress, Apply Actuals & Spotlight',
    extendsText: 'F34 Performance Input (F34Window.jsx) + Activity Gantt (GanttTab.jsx)',
    livesIn: 'P6 Mode > Tools > Update Progress / Apply Actuals / Recalculate Assignment Costs · View > Progress Spotlight / Progress Line',
    menuActive: 'Tools',
    beforeImg: 'b-f34.png',
    beforeCaption: 'F34 today provides manual period input and version snapshotting; no Update Progress auto-estimation to Data Date, no Apply Actuals, and no Gantt Progress Spotlight or Progress Line.',
    mustShow: [
      '[PXO24] Update Progress dialog advancing all or selected activities to the new Data Date with preview count and Undo.',
      '[PXO25] Apply Actuals tab honouring Auto Compute Actuals flags on activities, resources, and expenses.',
      '[PXO26] Gantt Progress Spotlight yellow shaded band [DD, DD+1W] plus jagged Progress Line showing ahead/behind vertices.',
      '[PXO28] Native Expected Finish indicator (single Rust pass) and Suspend/Resume markers on in-progress bars [PXO29].',
      '[PXO39] Recalculate Assignment Costs action with active_only and sync_overtime checkboxes.',
    ],
    motion: [
      ['Spotlight Drag', 'Dragging right edge of Data Date band smoothly resizes [DD, DD+n] and highlights touched rows.'],
      ['Progress Line', 'Jagged SVG polyline animates stroke-dashoffset 240ms ease-out on toggle.'],
    ],
    stories: [
      { id: 'PXO23', src: 'PRD W2', status: 'built', summary: 'Activity table and P6BP Status tab editing parity.' },
      {
        id: 'PXO24', src: 'PRD W2', status: 'partial',
        summary: 'Tools > Update Progress auto-advancing activities to new Data Date.',
        exists: 'Manual period advance in F34Window.jsx & perfApply.js.',
        missing: 'P6 Update Progress auto-estimation (Actual Start/Finish, Remaining Duration, % Complete) for all or selected activities.',
        location: 'app/src/workspace/windows/F34Window.jsx & app/src/analysis/progress/updateProgress.js.',
        does: 'Computes estimated progress to target Data Date, previews touched activities, and applies with single Undo.',
        blockedBy: 'PXO22',
        accept: 'Set Data Date to 23-Nov-26 and click Apply; 14 activities advance with exact remaining durations.',
      },
      {
        id: 'PXO25', src: 'PRD W2', status: 'partial',
        summary: 'Tools > Apply Actuals honouring Auto Compute Actuals flags.',
        exists: 'Resource actual unit fields in p6bp/Resources.jsx.',
        missing: 'Batch Apply Actuals engine respecting activity/resource/expense Auto Compute Actuals flags.',
        location: 'F34Window.jsx (Apply Actuals tab) & app/src/analysis/progress/applyActuals.js.',
        does: 'Updates actual units/costs for flagged assignments and logs skipped unflagged records.',
        blockedBy: 'PXO24',
        accept: 'Run Apply Actuals; 19 flagged assignments update and 4 unflagged assignments are reported as skipped.',
      },
      {
        id: 'PXO26', src: 'PRD W2', status: 'new',
        summary: 'Gantt Progress Spotlight shaded band and jagged Progress Line overlay.',
        location: 'app/src/views/GanttTab.jsx, app/src/analysis/gantt/settings.js & p6Toolbars.js.',
        does: 'Draws a draggable shaded Spotlight window after Data Date selecting touched activities, and a jagged Progress Line connecting bar progress vertices.',
        blockedBy: 'None',
        accept: 'Toggle Progress Spotlight and Progress Line; shaded band [16-Nov, 23-Nov] and jagged SVG line render with 0 overlap.',
      },
      {
        id: 'PXO27', src: 'PRD W2', status: 'partial',
        summary: 'Enterprise Step Templates dictionary and multi-activity Assign > Steps.',
        exists: 'Per-activity Steps tab in app/src/workspace/p6bp/Steps.jsx.',
        missing: 'Global Step Templates dictionary and bulk Assign > Steps across selected activities.',
        location: 'app/src/workspace/p6bp/Steps.jsx & F34/P6BP toolbar.',
        does: 'Lets planners save reusable weighted step templates and bulk-assign them to multiple activities.',
        blockedBy: 'None',
        accept: 'Select 3 piping activities and assign Hydrotest Step Template; weighted % complete rolls up.',
      },
      {
        id: 'PXO28', src: 'PRD W1', status: 'partial',
        summary: 'Native Use Expected Finish Dates (EXP-1..2, REL-10) in Rust CPM.',
        exists: '357-round iterative loop in app/src/io/p6Alias.js.',
        missing: 'Single-pass native Expected Finish computation in Rust CPM.',
        location: 'solvarium-p6-cpm/src/cpm.rs & F34/Status tab.',
        does: 'Recomputes remaining duration from Expected Finish in one pass (< 25ms).',
        blockedBy: 'PXO22',
        accept: 'Set MT-1020 Expected Finish to 23-Nov-26; F9 completes in < 25ms with remDur=5d.',
      },
      {
        id: 'PXO29', src: 'PRD W2', status: 'partial',
        summary: 'Suspend & Resume dates enforced in Rust CPM and day-grid engine.',
        exists: 'Editable fields in p6bp/Status.jsx.',
        missing: 'Remaining-start floor enforcement in day-grid engine.js and Gantt split-bar rendering.',
        location: 'solvarium-p6-cpm/src/cpm.rs, engine.js & GanttTab.jsx.',
        does: 'Renders split bar gap between Suspend (09-Nov) and Resume (12-Nov) on MT-1040.',
        blockedBy: 'PXO22',
        accept: 'MT-1040 displays Suspend/Resume neck on Gantt and shifts remaining work after 12-Nov-26.',
      },
      {
        id: 'PXO39', src: 'PRD W2', status: 'partial',
        summary: 'Tools > Recalculate Assignment Costs with active_only and sync_overtime.',
        exists: 'Programme cost calculation in F32.',
        missing: 'Dedicated P6 Recalculate Assignment Costs dialog and options.',
        location: 'F34Window.jsx & app/src/analysis/progress/recalcCosts.js.',
        does: 'Recomputes budgeted/actual/remaining costs for matching assignments using current rate tables.',
        blockedBy: 'None',
        accept: 'Click Recalculate Assignment Costs (active_only=true); 28 in-progress assignments refresh.',
      },
    ],
    where: [
      ['Dialog & Tabs', 'app/src/workspace/windows/F34Window.jsx (Update Progress, Apply Actuals, Recalc Costs)'],
      ['Gantt Overlay', 'app/src/views/GanttTab.jsx (Progress Spotlight & Progress Line)'],
      ['Pure Core', 'app/src/analysis/progress/updateProgress.js, applyActuals.js, recalcCosts.js'],
      ['Tests', 'npm run test:progress-rules, Playwright Progress Spotlight E2E'],
    ],
    refs: [
      { img: 'ref-update-progress.png', cap: 'OpenXER Update Progress dialog and Gantt Progress Spotlight shading after Data Date.' },
    ],
    notesHtml: `<div class="note"><b>Drag the Spotlight edge</b> right of Data Date (16-Nov) to 23-Nov: all 5 activities touching the 1-week window highlight for rapid weekly updating.</div>
<div class="note pn"><b>Exists:</b> F34 manual period input &amp; P6BP Status/Steps tabs. <b>Missing:</b> Auto Update Progress (PXO24) and Apply Actuals (PXO25).</div>
<div class="note pn"><b>Exists:</b> F32 programme cost calc &amp; p6Alias Expected Finish loop. <b>Missing:</b> Recalculate Assignment Costs (PXO39), Spotlight &amp; Progress Line (PXO26).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'P6 Mode > Tools > Update Progress (today\'s F34)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Spotlight + Update',
        entry: 'P6 Mode > View > Progress Spotlight + Tools > Update Progress',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[0..6]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F34</span><span>Progress Suite — Update Progress &amp; Gantt Spotlight</span><span class="pill warn">Spotlight: 16-Nov → 23-Nov</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Toggles Gantt Progress Spotlight shaded band" data-feature="PXO26">Spotlight: ON</button>
    <button type="button" class="btn" data-does="Toggles jagged Gantt Progress Line overlay" data-feature="PXO26">Progress Line: ON</button>
    <button type="button" class="btn" data-does="Runs Tools - Apply Actuals using Auto Compute Actuals flags" data-feature="PXO25">Apply Actuals</button>
    <button type="button" class="btn" data-does="Runs Tools - Recalculate Assignment Costs" data-feature="PXO39">Recalc Costs</button>
    <button type="button" class="btn pri" data-does="Auto-progresses selected spotlight activities to 23-Nov-26" data-feature="PXO24">Apply Update Progress</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="PXO24">
      <span class="parttag">PARTIAL · PXO24 · UPDATE PROGRESS</span>
      <div class="ptitle"><span>Auto-Progress to New Data Date</span><span class="pill acc">5 Touched</span></div>
      <div class="frow"><span>New Data Date</span><span class="fld mono">23-Nov-26 08:00 (+1 Week)</span></div>
      <div class="frow"><span>Apply to</span><span class="fld">Selected / Spotlight Activities (5)</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Auto-estimate Actual Start / Finish &amp; Remaining Dur</span><span class="mono">P6 Rule</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Honour Expected Finish Dates (PXO28)</span><span class="mono">MT-1020</span></div>
    </div>
    <div class="panel part" data-feature="PXO25">
      <span class="parttag">PARTIAL · PXO25 · APPLY ACTUALS &amp; COSTS</span>
      <div class="ptitle"><span>Apply Actuals &amp; Cost Sync</span><span class="pill ok">19 Flagged</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Compute actual units where Auto Compute Actuals = On</span><span class="mono">19 / 23</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Recalculate Assignment Costs (active_only)</span><span class="mono">PXO39</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Sync overtime factors on active assignments</span><span class="mono">1.5x Night</span></div>
      <div class="frow"><span>Bulk Step Template (PXO27)</span><button type="button" class="btn" data-does="Assigns selected Enterprise Step Template to checked activities" data-feature="PXO27">Assign Steps...</button></div>
    </div>
  </div>
  <div class="panel new" data-feature="PXO26">
    <span class="newtag">NEW · PXO26 · PROGRESS SPOTLIGHT &amp; LINE</span>
    <div class="ptitle"><span>Activity Gantt — Progress Spotlight [16-Nov → 23-Nov] + Jagged Progress Line</span><span class="mono">Suspend/Resume on MT-1040 (PXO29)</span></div>
    ${SAMPLE_ACTIVITIES.slice(0, 6).map((a, i) => `<div class="gantt-row"><span class="mono">${a.id}</span><span>${a.name}</span><span class="num mono">${a.pct}%</span><span class="num mono">${a.remDur}d</span><div class="gtrack"><div class="spot" style="left:46%;width:16%"></div><div class="gbar ${a.tf < 0 ? 'crit' : ''}" style="left:${10 + i * 10}%;width:${26 + (i % 3) * 8}%"></div><div class="gbar bl" style="left:${8 + i * 10}%;width:${24 + (i % 3) * 8}%"></div></div></div>`).join('')}
  </div>
</div>`,
      },
      {
        id: 'actuals', label: 'Apply Actuals Preview',
        entry: 'F34: click Apply Actuals',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[1..4]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F34</span><span>Apply Actuals — Preview Before Commit</span><span class="pill ok">19 Flagged · 4 Skipped</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Commits computed actual units and costs to project store" data-feature="PXO25">Commit Actuals</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO25">
    <span class="parttag">PARTIAL · PXO25 · AUTO COMPUTE ACTUALS</span>
    <div class="ptitle"><span>Assignment Actuals Computed to 23-Nov-26</span><span class="mono">Undoable batch</span></div>
    <table class="tbl">
      <thead><tr><th style="width:78px">Activity</th><th>Resource / Expense</th><th style="width:92px">Auto Flag</th><th style="width:88px" class="num">Actual Hrs</th><th style="width:92px" class="num">Actual Cost</th><th style="width:80px">Result</th></tr></thead>
      <tbody>
        <tr><td class="mono">MT-1020</td><td>Shop B Welding Crew (6-man)</td><td><span class="pill ok">On</span></td><td class="num mono">420 h</td><td class="num mono">$46,200</td><td><span class="pill ok">Updated</span></td></tr>
        <tr><td class="mono">MT-1030</td><td>Galvanizing Subcontractor</td><td><span class="pill warn">Off</span></td><td class="num mono">140 h</td><td class="num mono">$16,800</td><td><span class="pill warn">Skipped</span></td></tr>
        <tr><td class="mono">MT-1040</td><td>Civil Grout Crew (Suspend 09-Nov)</td><td><span class="pill ok">On</span></td><td class="num mono">288 h</td><td class="num mono">$31,680</td><td><span class="pill ok">Updated</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-04: F210 Resource Curves, Financial Periods & P6 Leveling
  // =========================================================================
  {
    file: 'P6-04-curves-periods-f210.dc.html',
    code: 'P6-04',
    screen: 'F210',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'RESOURCES & PERIODS',
    title: 'Resource Curves (RSRCCURVDATA), Financial Periods & Leveling',
    extendsText: 'New permanent screen F210 (links with F17 Resources, F77 Period Pivot, F18/F44 Leveling, and p6bp/Resources)',
    livesIn: 'P6 Mode > Enterprise > Resource Curves / Financial Periods · Tools > Store Period Performance / Top-Down Estimation (?r=210)',
    menuActive: 'Enterprise',
    beforeImg: 'b-f77.png',
    beforeCaption: 'Today F77 is a read-only period pivot, Enterprise > Resource Curves is greyed out (only 4 fixed shapes in Inspector), and assignments lack lag/rate-source/overtime.',
    mustShow: [
      '[PXO32] 21-point RSRCCURVDATA curve editor (5% intervals summing to 100%) with bar preview and preset/custom CRUD.',
      '[PXO30] Editable Financial Period Calendars table and Store Period Performance action writing TASKFIN/TRSRCFIN.',
      '[PXO33] Assignment editor columns for Lag, Rate Source (resource/role/override), and Overtime Factor.',
      '[PXO31] 5-tier effective-dated RSRCRATE price/unit matrix + per-resource shift calendar selector.',
      '[PXO37] P6-exact minute-level Resource Leveling mode card + Top-Down Estimation trigger [PXO40].',
    ],
    motion: [
      ['Curve Edit', 'Editing any 5% bucket animates SVG bar height 120ms ease-out and updates 100.0% sum badge live.'],
      ['Store Period', 'Period row transitions Open -> Stored with 180ms badge fade and immutable lock icon.'],
    ],
    stories: [
      { id: 'PXO38', src: 'PRD W2', status: 'built', summary: 'Leveling Log in F44/F53 showing moved activities, overloads, and delay reasons.' },
      {
        id: 'PXO30', src: 'PRD W2', status: 'partial',
        summary: 'Editable Financial Period Calendars & Store Period Performance (TASKFIN/TRSRCFIN).',
        exists: 'Read-only period pivot in F77Window.jsx.',
        missing: 'Editable Financial Period dictionary and Store Period Performance snapshot writer.',
        location: 'F210Window.jsx (Financial Periods tab) & F77Window.jsx.',
        does: 'Creates/edits financial period date ranges and stores immutable period actuals into TASKFIN/TRSRCFIN.',
        blockedBy: 'None',
        accept: 'Click Store Period Performance for 2026-11 Nov; status changes to Stored and F77 displays 980h / $102,900.',
      },
      {
        id: 'PXO31', src: 'PRD W2', status: 'partial',
        summary: 'Resources & Roles dictionaries with per-resource shift calendars and 5-tier RSRCRATE.',
        exists: 'F17 Resources, F51 Availability, F57 Overtime.',
        missing: 'P6 Role dictionary, per-resource shift calendars, and 5-tier effective-dated RSRCRATE editor.',
        location: 'F210Window.jsx / F17Window.jsx Rates & Roles sub-tab.',
        does: 'Edits 5 price/unit tiers by effective date and links shift calendars to individual resources.',
        blockedBy: 'None',
        accept: 'Set Tier 2 rate ($118/h) effective 01-Nov-26; Recalculate Assignment Costs applies new rate.',
      },
      {
        id: 'PXO32', src: 'PRD W2', status: 'partial',
        summary: '21-point RSRCCURVDATA Resource Curves dictionary assignable per assignment.',
        exists: '4 fixed shapes in app/src/workspace/logic/curves.js.',
        missing: 'Enterprise 21-point curve CRUD dictionary and per-assignment curve spreading.',
        location: 'app/src/workspace/windows/F210Window.jsx & logic/curves.js.',
        does: 'Creates/edits 21-point curves (0%..100% in 5% steps), validates sum=100%, and spreads assignment units.',
        blockedBy: 'None',
        accept: 'Create custom curve NIGHT-TRAP (sum=100%), assign to MT-1050; Usage Profile reflects trapezoidal spread.',
      },
      {
        id: 'PXO33', src: 'PRD W2', status: 'partial',
        summary: 'Assignment lag, rate_source (resource/role/override), overtime factor & manual units.',
        exists: 'Basic resource/role assignment in p6bp/Resources.jsx.',
        missing: 'Lag, rate_source selector, overtime factor, and typed manual period units.',
        location: 'app/src/workspace/p6bp/Resources.jsx & F210 assignment preview.',
        does: 'Offsets assignment start by lag, computes cost from selected rate_source, and applies overtime multiplier.',
        blockedBy: 'PXO31',
        accept: 'Set MT-1050 WELD-NIGHT lag=0.5d, rate_source=override ($135/h), overtime=1.5x; cost updates live.',
      },
      {
        id: 'PXO34', src: 'PRD W2', status: 'partial',
        summary: 'Hierarchical P6 Cost Accounts (ACCOUNT) dictionary & project-wide Expenses register.',
        exists: 'Per-activity Expenses in p6bp/Expenses.jsx, F58 Cost Centres, F64 Currencies.',
        missing: 'Hierarchical Cost Accounts tree and project-wide Expenses rollup register.',
        location: 'F210Window.jsx (Cost Accounts sub-tab) & F32.',
        does: 'Manages parent/child Cost Account codes and rolls up labor + expense costs by account.',
        blockedBy: 'None',
        accept: 'Add Cost Account 04.20 Offshore Tie-In and assign to MT-1050; F32 rolls up total.',
      },
      {
        id: 'PXO37', src: 'PRD W2', status: 'partial',
        summary: 'P6-exact minute-level Resource Leveling mode (priorities, resource calendars, within-float).',
        exists: 'Day-grid AIRL/RCPSP/Spider levellers in F18/F44 and engine-rs.',
        missing: 'P6-exact minute-level leveling mode matching P6 priority rules and leveled XERs.',
        location: 'engine-rs/crates/solvarium-p6-cpm/src/level.rs & F18/F210.',
        does: 'Levels overloaded resources minute-by-minute respecting priority sort, resource calendars, and within-float option.',
        blockedBy: 'PXO22',
        accept: 'Run P6 Leveling on MRTI-U14; peak welding crew overload drops from 140% to <= 100% with log in F44.',
      },
      {
        id: 'PXO40', src: 'PRD W2', status: 'new',
        summary: 'Tools > Top-Down Estimation distributing budgeted labor units by WBS/activity weights.',
        location: 'F210Window.jsx (Top-Down tab) & P6 Tools > Top-Down Estimation.',
        does: 'Distributes entered total labor units proportionally by WBS/activity weights with preview and Undo.',
        blockedBy: 'None',
        accept: 'Enter 4,000h for WBS 1.4 Installation; child activities receive weighted shares summing to 4,000h.',
      },
    ],
    where: [
      ['New Window', 'app/src/workspace/windows/F210Window.jsx (permanent ID F210 in catalog.js + fid-lock.json)'],
      ['Core & Rust', 'app/src/workspace/logic/curves.js, engine-rs/crates/solvarium-p6-cpm/src/level.rs'],
      ['Linked Screens', 'F17 Resources, F77 Period Pivot, F18/F44 Leveling, p6bp/Resources.jsx'],
      ['Tests', 'npm run test:curves, test:registry, Playwright F210 E2E'],
    ],
    refs: [
      { img: 'ref-resource-usage.png', cap: 'OpenXER Resource Usage & curve-driven spread across periods.' },
      { img: 'ref-leveled.png', cap: 'OpenXER P6-exact Resource Leveling output respecting priorities and limits.' },
    ],
    notesHtml: `<div class="note"><b>Click Prorate</b> after editing any 5% curve point to normalize all 21 buckets back to exactly 100.0% without rounding drift.</div>
<div class="note pn"><b>Exists:</b> 4 fixed curves in curves.js &amp; F77 read-only pivot. <b>Missing:</b> 21-point RSRCCURVDATA editor (PXO32) and editable Financial Periods + Store Period Performance (PXO30).</div>
<div class="note pn"><b>Exists:</b> p6bp/Resources.jsx &amp; F18/F44 AIRL/RCPSP leveling. <b>Missing:</b> Assignment lag/rate_source/overtime (PXO33) and P6-exact minute-level leveling mode (PXO37).</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Workspace > F77 Period Pivot (today\'s period view)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Curves & Periods',
        entry: 'P6 Mode > Enterprise > Resource Curves (opens F210)',
        data: 'sample-p6.js → SAMPLE_CURVES[0..3] + SAMPLE_FIN_PERIODS[0..3]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F210</span><span>Resource Curves (RSRCCURVDATA) &amp; Financial Periods</span><span class="pill ok">Sum: 100.0%</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Creates a new custom 21-point resource curve" data-feature="PXO32">+ New Curve</button>
    <button type="button" class="btn" data-does="Normalizes the 21 curve buckets so total equals 100.0%" data-feature="PXO32">Prorate to 100%</button>
    <button type="button" class="btn" data-does="Stores current period actuals into TASKFIN and TRSRCFIN" data-feature="PXO30">Store Period Performance</button>
    <button type="button" class="btn" data-does="Opens Top-Down Estimation weight distributor" data-feature="PXO40">Top-Down Estimate</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="PXO32">
      <span class="parttag">PARTIAL · PXO32 · 21-POINT RSRCCURVDATA</span>
      <div class="ptitle"><span>Curve: ${SAMPLE_CURVES[3].name} (${SAMPLE_CURVES[3].code})</span><span class="mono">21 buckets (5% steps)</span></div>
      <div style="display:flex;align-items:flex-end;gap:4px;height:110px;padding:8px 6px;background:var(--panel);border:1px solid var(--line);border-radius:6px">
        ${SAMPLE_CURVES[3].points.map((pt, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px"><div style="width:100%;height:${Math.max(4, pt * 11)}px;background:var(--accent);border-radius:2px 2px 0 0"></div><span style="font-size:8.5px;color:var(--muted)">${i * 5}</span></div>`).join('')}
      </div>
      <div class="frow"><span>Preset Library</span><span class="mono">Linear · Bell · Front · Back · Trapezoidal · Custom</span></div>
    </div>
    <div class="panel part" data-feature="PXO30">
      <span class="parttag">PARTIAL · PXO30 · FINANCIAL PERIODS</span>
      <div class="ptitle"><span>Financial Period Calendar (TASKFIN / TRSRCFIN)</span><span class="pill acc">Monthly</span></div>
      <table class="tbl">
        <thead><tr><th>Period</th><th style="width:80px">Start</th><th style="width:80px">End</th><th style="width:94px">Status</th><th style="width:76px" class="num">Act Cost</th></tr></thead>
        <tbody>
          ${SAMPLE_FIN_PERIODS.map((p) => `<tr class="${p.status.startsWith('Open') ? 'hi' : ''}"><td class="mono">${p.name}</td><td class="mono">${p.start}</td><td class="mono">${p.end}</td><td><span class="pill ${p.status === 'Stored' ? 'ok' : p.status.startsWith('Open') ? 'warn' : 'acc'}">${p.status}</span></td><td class="num mono">${p.actCost}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
  <div class="grid2">
    <div class="panel part" data-feature="PXO33">
      <span class="parttag">PARTIAL · PXO33 · ASSIGNMENT LAG &amp; RATES</span>
      <div class="ptitle"><span>Assignment Controls (p6bp/Resources.jsx)</span><span class="mono">MT-1050 Night Tie-In</span></div>
      <div class="frow"><span>Resource / Role</span><span class="mono">WELD-NIGHT · Offshore Welder (5-tier RSRCRATE PXO31)</span></div>
      <div class="frow"><span>Curve &amp; Lag</span><span class="fld mono">TRAP · Lag 0.5d</span></div>
      <div class="frow"><span>Rate Source &amp; Overtime</span><span class="fld mono">Override ($135/h) · OT 1.5x</span></div>
      <div class="frow"><span>Cost Account (PXO34)</span><span class="fld mono">04.20 · Offshore Tie-In</span></div>
    </div>
    <div class="panel part" data-feature="PXO37">
      <span class="parttag">PARTIAL · PXO37 · P6 MINUTE LEVELING</span>
      <div class="ptitle"><span>P6-Exact Leveling &amp; Top-Down (PXO40)</span><span class="pill ok">F44 Log Ready</span></div>
      <div class="frow"><span>Leveling Engine Mode</span><span class="fld">P6 Minute-Level (Priorities + Resource Cal)</span></div>
      <div class="frow"><span class="chk"><span class="box">✓</span> Level resources only within activity Total Float</span><span class="mono">LVL-4</span></div>
      <div class="frow"><span>Priority Sort</span><span class="mono">1. Activity Priority Asc · 2. Total Float Asc</span></div>
      <div class="frow"><span>Action</span><button type="button" class="btn pri" data-does="Runs P6 minute-level resource leveling and opens F44 Leveling Log" data-feature="PXO37">Level Resources (Shift+F9)</button></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'topdown', label: 'Top-Down Estimation',
        entry: 'F210: click Top-Down Estimate',
        data: 'sample-p6.js → SAMPLE_ACTIVITIES[4..6]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F210</span><span>Top-Down Estimation — WBS 1.4 Installation</span><span class="pill acc">4,000 Labor Hours</span></div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Applies weighted labor hours distribution to WBS 1.4 activities" data-feature="PXO40">Apply Estimate</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="PXO40">
    <span class="newtag">NEW · PXO40 · TOP-DOWN ESTIMATION</span>
    <div class="ptitle"><span>WBS &amp; Activity Weight Distribution Preview</span><span class="mono">Total: 4,000 h</span></div>
    <table class="tbl">
      <thead><tr><th style="width:82px">ID</th><th>Activity Name</th><th style="width:84px" class="num">Est Weight</th><th style="width:84px" class="num">Share %</th><th style="width:100px" class="num">New Budget Hrs</th></tr></thead>
      <tbody>
        <tr><td class="mono">MT-1050</td><td>Night-Shift Hot-Tap Tie-In Window (22:00–06:00)</td><td class="num mono">60</td><td class="num mono">60.0%</td><td class="num mono"><b>2,400 h</b></td></tr>
        <tr><td class="mono">MT-1060</td><td>Hydrotest &amp; Reinstatement Loop A</td><td class="num mono">40</td><td class="num mono">40.0%</td><td class="num mono"><b>1,600 h</b></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
  },

  // =========================================================================
  // P6-05: F211 Global Change
  // =========================================================================
  {
    file: 'P6-05-global-change-f211.dc.html',
    code: 'P6-05',
    screen: 'F211',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'BULK LOGIC & RULES',
    title: 'Global Change — If/Then/Else Rule Builder & Dry-Run Diff',
    extendsText: 'New permanent screen F211 (cross-linked from F108 Formulas; F108 stays untouched)',
    livesIn: 'P6 Mode > Tools > Global Change · Workspace window F211 (?r=211)',
    menuActive: 'Tools',
    beforeImg: 'b-f108.png',
    beforeCaption: 'F108 today supports single Target = expr formulas without P6\'s structured If All/Any -> Then/Else rule builder, dry-run diff table, or exception log.',
    mustShow: [
      '[PXO56] Saved Global Change specifications list (Activities, Resource Assignments, Expenses) with New/Modify/Copy/Delete.',
      '[PXO56] Structured If (All/Any) condition table supporting relative date tokens (DD+3W) alongside Then and Else assignment tables.',
      '[PXO56] Mandatory Dry-Run Preview showing exact Old Value -> New Value per activity and Warning/Exception rows before Commit.',
      '[PXO56] Atomic Commit Changes with single-step Undo and exportable Change Log.',
    ],
    motion: [
      ['Dry-Run Report', 'Preview drawer slides up 180ms ease-out; modified cells flash accent-soft 350ms.'],
      ['Commit', 'Confirmation banner fades in 150ms with Undo shortcut link.'],
    ],
    stories: [
      {
        id: 'PXO56', src: 'PRD W3', status: 'partial',
        summary: 'P6 Global Change (If All/Any -> Then / Else rule builder, dry-run diff report, exception log, atomic Commit).',
        exists: 'Single-expression formula runner in F108Window.jsx & bulk edit in F26Window.jsx.',
        missing: 'Structured If All/Any -> Then/Else rule builder, saved specs, dry-run diff table, and exception log.',
        location: 'app/src/workspace/windows/F211Window.jsx (permanent ID F211) & app/src/analysis/globalChange.js.',
        does: 'Evaluates If All/Any predicates against Activities/Assignments/Expenses, generates a non-mutating old->new diff + exception list, and commits atomically with Undo.',
        blockedBy: 'PXO49',
        accept: 'Run "Shift Unstarted Night-Tie-In Calendar"; Dry-Run lists 3 OK edits and 1 Warning (MT-1070 Milestone); Commit updates 3 cells and Undo reverts all 3.',
      },
    ],
    where: [
      ['New Window', 'app/src/workspace/windows/F211Window.jsx (permanent ID F211 in catalog.js + fid-lock.json)'],
      ['Pure Core', 'app/src/analysis/globalChange.js (evaluator + diff builder + exception logger)'],
      ['Cross-Link', 'P6 Mode > Tools > Global Change -> F211; F108 keeps direct link to F211'],
      ['Tests', 'npm run test:fast, test:registry, Playwright F211 dry-run & commit E2E'],
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'OpenXER Activities view after bulk Global Change calendar & UDF updates.' },
    ],
    notesHtml: `<div class="note"><b>Click Preview (Dry-Run)</b> before committing: every affected field shows Old Value -> New Value and flags read-only/milestone exceptions without mutating the schedule.</div>
<div class="note pn"><b>Exists:</b> F108 single-expression formulas &amp; F26 bulk edit. <b>Missing:</b> F211 structured If All/Any -> Then/Else builder, dry-run diff report, and exception log.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Workspace > F108 Formulas (today\'s bulk formula screen)',
        data: 'sample-p6.js → SAMPLE_PROJECT (today\'s app screenshot)',
      },
      {
        id: 'after', label: 'Rule Builder',
        entry: 'P6 Mode > Tools > Global Change (opens F211)',
        data: 'sample-p6.js → SAMPLE_GLOBAL_CHANGE',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F211</span><span>Global Change — ${SAMPLE_GLOBAL_CHANGE.ruleName}</span><span class="pill acc">${SAMPLE_GLOBAL_CHANGE.subject}</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Creates a new Global Change rule specification" data-feature="PXO56">+ New Rule</button>
    <button type="button" class="btn" data-does="Imports or exports Global Change rules as JSON" data-feature="PXO56">Import / Export</button>
    <button type="button" class="btn pri" data-does="Evaluates rule in dry-run mode and opens Diff Report" data-feature="PXO56">Preview (Dry-Run)</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO56">
    <span class="parttag">PARTIAL · PXO56 · IF / THEN / ELSE BUILDER</span>
    <div class="ptitle"><span>If — Match <span class="fld">${SAMPLE_GLOBAL_CHANGE.ifMode} of the following</span></span><button type="button" class="btn" data-does="Adds a new If condition row" data-feature="PXO56">+ Add Condition</button></div>
    <table class="tbl">
      <thead><tr><th style="width:180px">Parameter</th><th style="width:180px">Is</th><th>Value / Relative Token</th></tr></thead>
      <tbody>
        ${SAMPLE_GLOBAL_CHANGE.ifRows.map((r) => `<tr><td class="mono">${r.field}</td><td>${r.op}</td><td class="mono"><b>${r.val}</b></td></tr>`).join('')}
      </tbody>
    </table>
  </div>
  <div class="grid2">
    <div class="panel">
      <div class="ptitle"><span>Then (When If Matches)</span><button type="button" class="btn" data-does="Adds a Then assignment row" data-feature="PXO56">+ Add Then</button></div>
      <table class="tbl">
        <thead><tr><th style="width:140px">Parameter</th><th style="width:36px">=</th><th>Parameter / Expression</th></tr></thead>
        <tbody>
          ${SAMPLE_GLOBAL_CHANGE.thenRows.map((r) => `<tr><td class="mono">${r.target}</td><td class="mono">${r.eq}</td><td class="mono"><b>${r.expr}</b></td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="panel">
      <div class="ptitle"><span>Else (Optional Fallback)</span><button type="button" class="btn" data-does="Adds an Else assignment row" data-feature="PXO56">+ Add Else</button></div>
      <table class="tbl">
        <thead><tr><th style="width:140px">Parameter</th><th style="width:36px">=</th><th>Parameter / Expression</th></tr></thead>
        <tbody>
          ${SAMPLE_GLOBAL_CHANGE.elseRows.map((r) => `<tr><td class="mono">${r.target}</td><td class="mono">${r.eq}</td><td class="mono">${r.expr}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>`,
      },
      {
        id: 'dryrun', label: 'Dry-Run Diff Report',
        entry: 'F211: click Preview (Dry-Run)',
        data: 'sample-p6.js → SAMPLE_GLOBAL_CHANGE.preview[0..3]',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F211</span><span>Global Change Dry-Run Report — 3 Updates, 1 Warning</span><span class="pill warn">No Changes Saved Yet</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Exports dry-run diff and exception log to CSV" data-feature="PXO56">Save Log</button>
    <button type="button" class="btn" data-does="Discards dry-run preview without modifying schedule" data-feature="PXO56">Cancel</button>
    <button type="button" class="btn pri" data-does="Commits all 3 valid edits atomically with single Undo" data-feature="PXO56">Commit Changes (3)</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="PXO56">
    <span class="parttag">PARTIAL · PXO56 · DRY-RUN DIFF &amp; EXCEPTIONS</span>
    <div class="ptitle"><span>Field-by-Field Preview</span><span class="mono">Evaluated 148 activities in 4 ms</span></div>
    <table class="tbl">
      <thead><tr><th style="width:82px">Activity</th><th style="width:140px">Field</th><th>Old Value</th><th>New Value</th><th style="width:92px">Status</th></tr></thead>
      <tbody>
        ${SAMPLE_GLOBAL_CHANGE.preview.map((p) => `<tr><td class="mono">${p.id}</td><td class="mono">${p.field}</td><td class="mono">${p.oldVal}</td><td class="mono"><b>${p.newVal}</b></td><td><span class="pill ${p.status === 'OK' ? 'ok' : 'warn'}">${p.status}</span></td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
  },
];
