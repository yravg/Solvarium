export const BOARDS = [
  {
    code: 'SLV-01',
    file: 'SLV-01-interchange-conflict-xlsx.dc.html',
    screen: 'F12/F16',
    waveClass: 'wb',
    waveLabel: 'WAVE A + B',
    eyebrow: 'UNIVERSAL .SLV · CONFLICT POLICY · UNDO IMPORT · MULTI-SHEET XLSX',
    title: 'Universal .slv Import/Export, Conflict Policy & Multi-Sheet XLSX Diff',
    extendsText: 'F12 Export, F16 Import, F05 Versions & P6 File/View/Tools Menus',
    livesIn: 'app/src/workspace/windows/F12Window.jsx, F16Window.jsx, p6mode/menu.js',
    menuActive: 'File',
    beforeImg: 'b-f05.png',
    beforeCaption: 'Current F16 Import / F12 Export supports XER/XML/JSON/XLSX per-format without canonical SLV1, per-dictionary conflict policy, or dedicated Undo Last Import.',
    height: 2040,
    mustShow: [
      'Unified .slv (SLV1) open/save/import/export alongside .sprj, .xer, P6 XML, MSPDI XML, JSON, and multi-sheet XLSX with SourceEnvelope badge.',
      'Explicit Import Modes (Create New, Replace Existing, Merge/Update) with per-dictionary keep/update/copy conflict table.',
      'One-click File > Undo Last Import restoring pre-import project + workspace dictionary rollback snapshot.',
      'Multi-sheet XLSX (TASK, TASKPRED, TASKRSRC, SLV/SPRJ) field-diff preview and multi-baseline export toggles.',
    ],
    motion: [
      ['Mode Switch', 'Switching Create New / Replace / Merge cross-fades conflict table in 150ms.'],
      ['Undo Banner', 'Post-import rollback pill slides in 180ms; Undo restores state atomically.'],
    ],
    where: [
      ['Rust Core', 'engine-rs/crates/solvarium-core (slv_ir.rs, slv_codec.rs, source_envelope.rs)'],
      ['In-Place IO', 'engine-rs/crates/solvarium-sprj & solvarium-xer (to_slv/from_slv, merge_policy, xlsx_multi)'],
      ['UI Surfaces', 'app/src/workspace/windows/F12Window.jsx, F16Window.jsx, p6mode/menu.js'],
    ],
    notesHtml: `<div class="note"><b>Click Merge/Update:</b> Inspects colliding calendars, resources, codes, and UDFs across any format and applies keep/update/copy atomically.</div>
<div class="note pn"><b>Exists:</b> XER Sync/New import, version snapshots, and single-baseline XER export. <b>Missing:</b> Explicit Replace mode, per-dictionary conflict modal, Undo Last Import menu item, and multi-baseline PROJECT rows.</div>
<div class="note pn"><b>Exists:</b> Excel Gantt/table import and S-Curve XLSX export. <b>Missing:</b> Multi-sheet P6/SLV XLSX round-trip workbook with field-by-field diff preview.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click File > Import (F16) on active project',
        data: 'app/public/uploads/MRTI-U14.slv',
      },
      {
        id: 'after',
        label: 'After · Conflict Modal',
        entry: 'Click File > Import > select any .slv/.sprj/.xer/.xml/.xlsx > choose Merge/Update',
        data: 'fixtures/slv-merge-conflict.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F16</span>Universal Import · MRTI-U14.slv <span class="pill ok">SLV1 Envelope: 148 Spider + 24 XER tables</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Auto-detect format and encoding" data-feature="SLV12">Auto-Detect: UTF-8</button>
    <button type="button" class="btn warn" data-does="Rollback last import snapshot" data-feature="SLV08">Undo Last Import</button>
    <button type="button" class="btn pri" data-does="Commit import with conflict policy" data-feature="SLV07">Apply Import</button>
  </div>
</div>
<div class="pad">
  <div class="grid4">
    <div class="kpi"><span>Canonical Format</span><b>SLV1 (.slv)</b><small>Spider + P6 + MSPDI superset</small></div>
    <div class="kpi"><span>Source Preservation</span><b>100% Lossless</b><small>0 unknown tables dropped</small></div>
    <div class="kpi"><span>Import Mode</span><b>Merge / Update</b><small>Create New · Replace · Merge</small></div>
    <div class="kpi"><span>Rollback Snapshot</span><b>Armed</b><small>File &gt; Undo Last Import</small></div>
  </div>
  <div class="panel part" data-feature="SLV07">
    <span class="parttag">PARTIAL · SLV07 · PER-DICTIONARY CONFLICT POLICY (CLOSES PXO-03)</span>
    <div class="ptitle"><span>Dictionary Collisions (7 Formats Unified)</span><span>Action per Dictionary</span></div>
    <table class="tbl">
      <thead><tr><th style="width:150px">Dictionary</th><th style="width:110px">Collisions</th><th style="width:240px">Sample Entities</th><th style="width:160px">Policy</th></tr></thead>
      <tbody>
        <tr class="hi"><td><b>Calendars</b></td><td class="mono">3 items</td><td>24x7 Offshore, 5d-8h Night Shift</td><td><span class="pill acc">update</span></td></tr>
        <tr><td><b>Resources &amp; Roles</b></td><td class="mono">5 items</td><td>HLV Crane Crew, Welding Team A</td><td><span class="pill ok">keep</span></td></tr>
        <tr><td><b>Activity Codes &amp; UDFs</b></td><td class="mono">4 items</td><td>Area, Discipline, Subcontractor</td><td><span class="pill warn">copy (~2)</span></td></tr>
        <tr><td><b>Cost Accounts &amp; Steps</b></td><td class="mono">2 items</td><td>CA-2100 Fabrication, Hydrotest Steps</td><td><span class="pill acc">update</span></td></tr>
      </tbody>
    </table>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="SLV01">
      <span class="newtag">NEW · SLV01..SLV06 · SLV1 CODEC &amp; ENVELOPE</span>
      <div class="ptitle"><span>Lossless Multi-Format Round-Trip</span><span>Rust WASM</span></div>
      <div class="where">
        <span><b>Supported:</b> .slv (native) · .sprj (solvarium-sprj) · .xer / P6 XML / MSPDI XML / .mpp probe / .xlsx (solvarium-xer)</span>
        <span><b>Oracle Fallback:</b> ?engine=js preserved in engineApi.js (SLV05)</span>
      </div>
    </div>
    <div class="panel part" data-feature="SLV10">
      <span class="parttag">PARTIAL · SLV10 · MULTI-BASELINE EXPORT (CLOSES PXO-09)</span>
      <div class="ptitle"><span>Export Baselines &amp; P6 Menu Wire</span><span>F12 / P6 Menu</span></div>
      <div class="where">
        <span><b>Baselines:</b> Include Project + Primary + Secondary + Tertiary in .slv / XER PROJECT rows / P6 XML.</span>
        <span><b>Menu Loose Ends (SLV11):</b> Progress Line, Lock Toolbars, Refresh Data, Summarize wired.</span>
      </div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'xlsx',
        label: 'Multi-Sheet XLSX Diff',
        entry: 'Click File > Import > select multi-sheet MRTI-U14.xlsx > inspect Field Diff Preview',
        data: 'fixtures/slv-xlsx-diff.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F16</span>Multi-Sheet XLSX Round-Trip Diff Preview <span class="pill acc">4 Tabs: TASK · TASKPRED · TASKRSRC · SLV</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Export multi-sheet universal XLSX" data-feature="SLV09">Export Template XLSX</button>
    <button type="button" class="btn pri" data-does="Commit checked XLSX field diffs" data-feature="SLV09">Commit 14 Changes</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="SLV09">
    <span class="parttag">PARTIAL · SLV09 · MULTI-SHEET XLSX FIELD-DIFF PREVIEW (CLOSES PXO-06)</span>
    <div class="ptitle"><span>Field-by-Field Diff Preview (TASK / TASKPRED / TASKRSRC / SLV)</span><span>11 Modified · 2 Added · 1 Deleted</span></div>
    <table class="tbl">
      <thead><tr><th style="width:90px">Sheet</th><th style="width:90px">Entity ID</th><th style="width:120px">Field</th><th style="width:150px">Before</th><th style="width:150px">After</th><th style="width:80px">Change</th></tr></thead>
      <tbody>
        <tr class="hi"><td class="mono">TASK</td><td class="mono">A1040</td><td>rem_dur_hr</td><td class="num">80.0 h</td><td class="num">64.0 h</td><td><span class="pill warn">MOD</span></td></tr>
        <tr><td class="mono">TASKPRED</td><td class="mono">A1040-&gt;A1050</td><td>lag_hr_cnt</td><td class="num">0.0 h</td><td class="num">16.0 h</td><td><span class="pill warn">MOD</span></td></tr>
        <tr><td class="mono">TASKRSRC</td><td class="mono">A1040/CRN</td><td>target_qty</td><td class="num">120.0</td><td class="num">144.0</td><td><span class="pill ok">ADD</span></td></tr>
        <tr><td class="mono">SLV</td><td class="mono">A1040</td><td>vol_plan</td><td class="num">450 m3</td><td class="num">480 m3</td><td><span class="pill warn">MOD</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SLV01', src: 'Wave A', status: 'new', summary: 'Canonical .slv (SLV1) ZIP+JSON container & Spider-superset IR in solvarium-core.', location: 'engine-rs/crates/solvarium-core', does: 'Encode/decode full Spider+P6+MSPDI IR with SHA-256 checksums', accept: 'Zero field loss in cargo test --release.' },
      { id: 'SLV02', src: 'Wave A', status: 'new', summary: 'Lossless Source Preservation Envelope (envelope/) preserving untouched foreign payloads.', location: 'solvarium-core/src/source_envelope.rs', does: 'Embed raw .sprj tags, .xer %T tables, XML DOM, JSON extensions', accept: '0 unknown tables/tags lost on round-trip.' },
      { id: 'SLV03', src: 'Wave A', status: 'new', summary: 'In-place solvarium-sprj lossless .sprj <-> .slv parser & writer bridge.', location: 'engine-rs/crates/solvarium-sprj', does: 'Decode/encode .sprj directly to/from SlvProject without parallel parser', accept: 'All Spider tables and tags round-trip losslessly.' },
      { id: 'SLV04', src: 'Wave A', status: 'new', summary: 'In-place solvarium-xer .xer / P6 XML / MSPDI XML / .mpp probe / XLSX <-> .slv bridges.', location: 'engine-rs/crates/solvarium-xer', does: 'Decode/encode 5 foreign formats into SlvProject', accept: 'All 5 formats pass corpus round-trip.' },
      { id: 'SLV05', src: 'Wave A', status: 'new', summary: 'solvarium-wasm + engineApi.js universal .slv door keeping ?engine=js fallback.', location: 'solvarium-wasm + app/src/engine/engineApi.js', does: 'Route .slv codec and CPM to Rust WASM with JS oracle switch', accept: 'WASM default green; ?engine=js fallback green.' },
      { id: 'SLV06', src: 'Wave B', status: 'new', summary: 'Wire .slv Open/Save/Import/Export into File menu, F12, and F16.', location: 'F12Window.jsx, F16Window.jsx, p6mode/menu.js', does: 'First-class .slv file operations in desktop/web UI', accept: 'Open/edit/save/reopen .slv with 0 pageerrors.' },
      { id: 'SLV07', src: 'Wave B', status: 'partial', summary: 'Explicit Create New / Replace / Merge import modes with per-dictionary keep/update/copy policy (PXO-03).', exists: 'XER New and Sync/Re-import exist in F16Xer.jsx', missing: 'Explicit Replace mode and per-dictionary conflict modal across all formats', location: 'F16Window.jsx + solvarium-xer/merge_policy.rs', does: 'Resolve dictionary collisions per category', accept: 'keep/update/copy policies verified on all formats.' },
      { id: 'SLV08', src: 'Wave B', status: 'partial', summary: 'Dedicated transactional File > Undo Last Import rollback command (PXO-04).', exists: 'Version snapshots and generic Undo exist in F05', missing: 'Dedicated File > Undo Last Import restoring project + dictionaries in one click', location: 'p6mode/menu.js + appOps.js', does: 'Restore pre-import snapshot atomically', accept: 'One click reverts project and dictionary mutations.' },
      { id: 'SLV09', src: 'Wave B', status: 'partial', summary: 'Multi-sheet universal/P6 XLSX (TASK/TASKPRED/TASKRSRC/SLV) round-trip with field-diff preview (PXO-06).', exists: 'Excel Gantt/table import and S-Curve XLSX export exist', missing: 'Multi-sheet P6/SLV round-trip workbook with field-by-field diff preview', location: 'F12/F16 + solvarium-xer/xlsx_multi.rs', does: 'Preview and commit per-cell diffs across 4 sheets', accept: 'Modified XLSX shows exact diffs and commits with Undo.' },
      { id: 'SLV10', src: 'Wave B', status: 'partial', summary: 'Multi-baseline export in .slv and multi-baseline PROJECT rows in XER/XML/JSON (PXO-09).', exists: 'Writes single Project Baseline TASK.target_* dates', missing: 'Exporting Primary/Secondary/Tertiary baselines as PROJECT rows', location: 'F12 + F209 + solvarium-xer/multi_baseline.rs', does: 'Emit all assigned baseline slots on export', accept: 'Re-imported XER/SLV restores all 4 baseline slots.' },
      { id: 'SLV11', src: 'Wave B', status: 'partial', summary: 'Wire remaining P6 menubar loose ends (Progress Line, Lock Toolbars, Refresh Data, Summarize).', exists: 'Progress Line logic and toolbar lock state exist partially', missing: 'Live menu bindings for dxBarButtonProgressLine, Lock Toolbars, Refresh Data, Summarize', location: 'app/src/workspace/p6mode/menu.js & actionsView.js', does: 'Activate all 4 remaining P6 menu commands', accept: 'All 4 commands pass test:p6mode with live state updates.' },
      { id: 'SLV12', src: 'Wave A', status: 'new', summary: 'Universal format auto-detection and encoding sniff (UTF-8, Win-1252/1251, GB18030).', location: 'solvarium-core + solvarium-xer', does: 'Detect container format and legacy encodings automatically', accept: 'Zero mojibake across multilingual fixtures.' },
    ],
  },
  {
    code: 'SLV-02',
    file: 'SLV-02-enterprise-dictionaries-f213.dc.html',
    screen: 'F213',
    waveClass: 'wb',
    waveLabel: 'WAVE B + C',
    eyebrow: 'NEW PERMANENT SCREEN F213 · STEP TEMPLATES · 5-TIER RATES · COST ACCOUNTS · SHARED STORE',
    title: 'Enterprise Dictionaries (F213) & Shared Workspace Store',
    extendsText: 'F17 Resources, F32 Costs, F58 Cost Centres, P6BP Steps & Workspace Store',
    livesIn: 'app/src/workspace/windows/F213Window.jsx, features/F213.js, projects/store.js',
    menuActive: 'Enterprise',
    beforeImg: 'b-f77.png',
    beforeCaption: 'Currently steps live only per activity, resources lack a 5-tier effective-dated RSRCRATE editor, Cost Accounts lack a tree editor, and dictionaries are isolated per project.',
    height: 1960,
    mustShow: [
      'Permanent screen F213 with floating window, favourite star, r=F213 URL restore, and 5 enterprise dictionary tabs.',
      'Step Templates dictionary + bulk Assign > Steps across multiple selected activities (PXO-27).',
      '5-tier effective-dated RSRCRATE & Spider multi-component cost rates + Role/Shift calendar editor (PXO-31).',
      'Hierarchical Cost Accounts (ACCOUNT) tree + project-wide Expenses register (PXO-34).',
      'Shared Workspace Dictionaries (schema 3) with Where-Used project counts, safe-delete guards, and migration tool (PXO-08).',
    ],
    motion: [
      ['Tab Switch', 'Dictionary tabs switch content with 120ms cross-fade and preserve active filter.'],
      ['Safe Delete Guard', 'Deleting a referenced shared dictionary highlights Where-Used drawer in 150ms.'],
    ],
    where: [
      ['Permanent Screen', 'F213 registered in app/src/workspace/catalog.js & fid-lock.json (Wave B)'],
      ['Shared Store', 'solvarium-core/src/shared_dicts.rs + app/src/projects/store.js (Wave C)'],
      ['Menu Entry', 'Enterprise > Step Templates / Cost Accounts / Shared Dictionaries'],
    ],
    notesHtml: `<div class="note"><b>Click Assign &gt; Steps:</b> Applies chosen Step Template weights to all selected activities in one atomic Undo step.</div>
<div class="note pn"><b>Exists:</b> F17 single resource rate/overtime and F58 flat cost centres. <b>Missing:</b> 5-tier effective-dated RSRCRATE editor, Role/Shift calendars, and hierarchical ACCOUNT tree editor.</div>
<div class="note pn"><b>Exists:</b> Per-activity Steps tab and per-project dictionary store. <b>Missing:</b> Standalone F213 Step Templates window, bulk Assign &gt; Steps, and Shared Workspace Dictionaries (schema 3).</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click Enterprise menu > inspect Resources (F17) and Period Pivot (F77)',
        data: 'app/public/uploads/MRTI-U14.slv',
      },
      {
        id: 'after',
        label: 'After · Rates & Accounts',
        entry: 'Click Enterprise > Enterprise Dictionaries (F213) > open 5-Tier Rates & Cost Accounts',
        data: 'fixtures/slv-dictionaries-f213.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F213</span>Enterprise Dictionaries <span class="pill acc">Workspace Scope (Shared)</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Toggle favourite star on F213" data-feature="SLV13">Star F213</button>
    <button type="button" class="btn" data-does="Assign Step Template to selected activities" data-feature="SLV15">Assign &gt; Steps</button>
    <button type="button" class="btn pri" data-does="Migrate local dictionaries to Shared Workspace" data-feature="SLV21">Migrate to Shared</button>
  </div>
</div>
<div class="tabs">
  <span class="tab">Step Templates</span>
  <span class="tab act">5-Tier Rates &amp; Roles</span>
  <span class="tab">Cost Accounts (Tree)</span>
  <span class="tab">Project Expenses</span>
  <span class="tab">Shared Workspace</span>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="SLV16">
      <span class="parttag">PARTIAL · SLV16..SLV17 · 5-TIER EFFECTIVE-DATED RSRCRATE (CLOSES PXO-31)</span>
      <div class="ptitle"><span>HLV Crane Crew · Effective-Dated Rates</span><span>Role: Offshore Lift</span></div>
      <table class="tbl">
        <thead><tr><th style="width:95px">Effective</th><th style="width:65px">Tier 1</th><th style="width:65px">Tier 2</th><th style="width:65px">Tier 3</th><th style="width:65px">OT x</th></tr></thead>
        <tbody>
          <tr class="hi"><td class="mono">2026-01-01</td><td class="num">$185/h</td><td class="num">$220/h</td><td class="num">$260/h</td><td class="num">1.5x</td></tr>
          <tr><td class="mono">2027-01-01</td><td class="num">$198/h</td><td class="num">$235/h</td><td class="num">$278/h</td><td class="num">1.5x</td></tr>
        </tbody>
      </table>
      <div class="where"><span><b>Shift Calendar (SLV17):</b> 24h Offshore 2-Shift · Linked to TT_Rsrc &amp; rate_source</span></div>
    </div>
    <div class="panel part" data-feature="SLV18">
      <span class="parttag">PARTIAL · SLV18..SLV19 · HIERARCHICAL COST ACCOUNTS &amp; EXPENSES (CLOSES PXO-34)</span>
      <div class="ptitle"><span>ACCOUNT Hierarchy &amp; Budget Rollup</span><span>Project-Wide</span></div>
      <table class="tbl">
        <thead><tr><th style="width:90px">Code</th><th>Account / Cost Centre</th><th style="width:95px">Budget</th></tr></thead>
        <tbody>
          <tr class="hi"><td class="mono">CA-1000</td><td><b>EPCI Package Root</b></td><td class="num"><b>$14.8M</b></td></tr>
          <tr><td class="mono">&nbsp;&nbsp;CA-1100</td><td>Onshore Fabrication</td><td class="num">$6.2M</td></tr>
          <tr><td class="mono">&nbsp;&nbsp;CA-1200</td><td>Offshore T&amp;I Marine Spread</td><td class="num">$8.6M</td></tr>
        </tbody>
      </table>
    </div>
  </div>
  <div class="panel new" data-feature="SLV20">
    <span class="newtag">NEW · SLV20..SLV21 · SHARED WORKSPACE DICTIONARIES (SCHEMA 3, CLOSES PXO-08)</span>
    <div class="ptitle"><span>Cross-Project Usage Index ("Where Used") &amp; Safe-Delete Guards</span><span>3 Linked Projects</span></div>
    <table class="tbl">
      <thead><tr><th style="width:130px">Kind</th><th>Dictionary Entry</th><th style="width:110px">Projects</th><th style="width:110px">References</th><th style="width:110px">Delete Guard</th></tr></thead>
      <tbody>
        <tr><td class="mono">Calendar</td><td>24x7 Offshore Marine</td><td class="num">3</td><td class="num">1,240 acts</td><td><span class="pill warn">Protected</span></td></tr>
        <tr><td class="mono">Step Template</td><td>Pipeline Hydrotest (6 steps)</td><td class="num">2</td><td class="num">48 acts</td><td><span class="pill warn">Protected</span></td></tr>
        <tr><td class="mono">Resource Curve</td><td>Front-Loaded Bell 21-pt</td><td class="num">0</td><td class="num">0 assigns</td><td><span class="pill ok">Safe Delete</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'steps',
        label: 'Step Templates & Expenses',
        entry: 'Click Enterprise > Enterprise Dictionaries (F213) > select Step Templates tab',
        data: 'fixtures/slv-step-templates.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F213</span>Step Templates &amp; Project-Wide Expenses Register</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Create new Step Template" data-feature="SLV14">+ New Template</button>
    <button type="button" class="btn" data-does="Bulk assign template steps to selected activities" data-feature="SLV15">Bulk Assign to 12 Activities</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="SLV14">
      <span class="parttag">PARTIAL · SLV14 · ENTERPRISE STEP TEMPLATES (CLOSES PXO-27)</span>
      <div class="ptitle"><span>Template: Subsea Spool Fabrication</span><span>Total Weight: 100%</span></div>
      <table class="tbl">
        <thead><tr><th>Step Name</th><th style="width:70px">Weight</th><th style="width:90px">Default %</th></tr></thead>
        <tbody>
          <tr><td>Material Receipt &amp; NDT</td><td class="num">15</td><td class="num">0%</td></tr>
          <tr><td>Fit-up &amp; Welding</td><td class="num">45</td><td class="num">0%</td></tr>
          <tr><td>Hydrotest &amp; Coating</td><td class="num">40</td><td class="num">0%</td></tr>
        </tbody>
      </table>
    </div>
    <div class="panel new" data-feature="SLV19">
      <span class="newtag">NEW · SLV19 · PROJECT-WIDE EXPENSES REGISTER</span>
      <div class="ptitle"><span>All Project Expenses (Editable Register)</span><span>$1,420,000</span></div>
      <table class="tbl">
        <thead><tr><th style="width:76px">Act ID</th><th>Expense Item</th><th style="width:82px">Account</th><th style="width:90px">Budget</th></tr></thead>
        <tbody>
          <tr><td class="mono">A1040</td><td>Mobilization Port Fee</td><td class="mono">CA-1200</td><td class="num">$320,000</td></tr>
          <tr><td class="mono">A1080</td><td>3rd-Party Warranty Survey</td><td class="mono">CA-1200</td><td class="num">$180,000</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SLV13', src: 'Wave B', status: 'new', summary: 'Register permanent screen F213 (Enterprise Dictionaries) with floating window, star, and r=F213.', location: 'app/src/workspace/catalog.js & F213Window.jsx', does: 'Host all enterprise dictionary tabs in one workspace window', accept: 'F213 opens via menu or ?r=F213 and passes test:registry.' },
      { id: 'SLV14', src: 'Wave B', status: 'partial', summary: 'Enterprise Step Templates dictionary in F213 persisted in .slv (PXO-27).', exists: 'Per-activity Steps tab and single template save exist in P6BP', missing: 'Standalone Enterprise Step Templates CRUD dictionary window', location: 'F213Window.jsx (Step Templates tab)', does: 'Create/edit/duplicate/delete weighted step templates', accept: 'Templates persist across reload and .slv/.xer round-trip.' },
      { id: 'SLV15', src: 'Wave B', status: 'partial', summary: 'Bulk Assign > Steps applying a Step Template to multiple selected activities (PXO-27).', exists: 'Single-activity step apply exists', missing: 'Multi-activity Assign > Steps batch command with single Undo', location: 'F213Window.jsx + Gantt context menu', does: 'Apply step template to all selected activities atomically', accept: 'All N selected activities receive steps and Undo reverts all N.' },
      { id: 'SLV16', src: 'Wave B', status: 'partial', summary: '5-tier effective-dated RSRCRATE & Spider multi-component cost-rate editor (PXO-31).', exists: 'F17 supports single resource rate and overtime', missing: '5-tier effective-dated RSRCRATE / Rate Tables A-E editor', location: 'F213Window.jsx / F17Window.jsx', does: 'Edit Price/Unit 1..5 with effective date windows', accept: 'Cost rollups switch rates on effective date boundary.' },
      { id: 'SLV17', src: 'Wave B', status: 'partial', summary: 'Role dictionary & per-resource shift calendar editor wired to TT_Rsrc (PXO-31).', exists: 'Basic role assignment exists in RoleAssign.jsx', missing: 'Dedicated Role dictionary and per-resource shift calendar editor', location: 'F213Window.jsx / F17Window.jsx', does: 'Bind shift calendars and roles to TT_Rsrc scheduling', accept: 'TT_Rsrc uses resource shift calendar on F9.' },
      { id: 'SLV18', src: 'Wave B', status: 'partial', summary: 'Hierarchical Cost Accounts (ACCOUNT / Spider Cost Centres) tree editor (PXO-34).', exists: 'Flat cost centres exist in F58', missing: 'Hierarchical ACCOUNT tree editor with indent/outdent and rollups', location: 'F213Window.jsx (Cost Accounts tab)', does: 'Manage nested cost account hierarchy and rollups', accept: 'Nested accounts round-trip through .slv and .xer.' },
      { id: 'SLV19', src: 'Wave B', status: 'new', summary: 'Project-wide Expenses register aggregating activity expenses across cost accounts (PXO-34).', location: 'F213Window.jsx (Project Expenses tab)', does: 'Filter, inspect, and bulk-edit expenses project-wide', accept: 'Inline edits update activity expenses and BAC/ACWP live.' },
      { id: 'SLV20', src: 'Wave C', status: 'new', summary: 'Shared Workspace Enterprise Dictionaries (schema 3 equivalent in .slv store, closes PXO-08).', location: 'solvarium-core/shared_dicts.rs + projects/store.js', does: 'Share calendars, resources, codes, UDFs, accounts, templates, curves across projects', accept: 'Updating shared entry reflects across all linked projects.' },
      { id: 'SLV21', src: 'Wave C', status: 'new', summary: 'Cross-project Where-Used usage index, safe-delete guards, and local-to-shared migration (PXO-08).', location: 'F213Window.jsx (Shared Workspace tab)', does: 'Block unsafe deletes and migrate project-local dictionaries to shared store', accept: 'Referenced entries cannot be deleted without reassignment.' },
    ],
  },
  {
    code: 'SLV-03',
    file: 'SLV-03-eps-multiproject-dualview.dc.html',
    screen: 'F214/P6BP',
    waveClass: 'wc',
    waveLabel: 'WAVE B + C',
    eyebrow: 'NEW PERMANENT SCREEN F214 · EPS HIERARCHY · MULTI-PROJECT · 2ND EDITABLE ACTIVITIES VIEW',
    title: 'EPS Hierarchy (F214), Multi-Project Editing & 2nd Editable Activities View',
    extendsText: 'F21 Projects, F75 Portfolio, U02 Dockable Windows, P6BP Bottom Pane & GanttTab',
    livesIn: 'app/src/workspace/windows/F214Window.jsx, p6bp/, views/GanttTab.jsx',
    menuActive: 'Project',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Currently only one editable project is open at a time, Split 2nd View opens read-only F36 comparison, and P6BP lacks docked Activity Table / Gantt Chart panes.',
    height: 1960,
    mustShow: [
      'Permanent screen F214 with EPS hierarchy tree editor, responsible manager defaults, and portfolio KPI rollups (PXO-59).',
      'Multi-project open & side-by-side editable Activities workspace across .slv/.sprj/.xer/XML/MSPDI/JSON with cross-project external link badges.',
      'Independent-layout 2nd editable Activities view with horizontal/vertical split tab groups synchronized live to the active model (PXO-52).',
      'Bottom-dock Activity Table and Gantt Chart panes inside P6BP switcher alongside Details, Trace Logic, Usage Profile, and Usage Spreadsheets.',
    ],
    motion: [
      ['Split Resize', 'Dragging horizontal/vertical split divider resizes both editable grids smoothly at 60fps.'],
      ['Multi-Project F9', 'Portfolio progress bar updates EPS rollup rows in 160ms on completion.'],
    ],
    where: [
      ['Permanent Screen', 'F214 registered in app/src/workspace/catalog.js & fid-lock.json (Wave C)'],
      ['Dual View & P6BP', 'app/src/views/GanttTab.jsx & app/src/workspace/p6bp/ (Wave B)'],
      ['Menu Entry', 'Enterprise > EPS & Multi-Project (F214) · View > Split Activities / Show on Bottom'],
    ],
    notesHtml: `<div class="note"><b>Click Open Multi-Project:</b> Loads 2+ heterogeneous projects (.slv + .xer + .sprj) into one editable Activities workspace with cross-project link badges.</div>
<div class="note pn"><b>Exists:</b> F21/F75 portfolio list and Split 2nd View to read-only F36 compare. <b>Missing:</b> Editable EPS tree (F214), simultaneous multi-project editing, independent-layout 2nd editable Activities view, and P6BP bottom Activity Table / Gantt panes.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Open main Activity Gantt in P6 Mode',
        data: 'app/public/uploads/MRTI-U14.slv',
      },
      {
        id: 'after',
        label: 'After · EPS & Multi-Project',
        entry: 'Click Enterprise > EPS & Multi-Project (F214) > select 2 projects > click Open Side-by-Side',
        data: 'fixtures/slv-eps-portfolio.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F214</span>EPS Hierarchy &amp; Multi-Project Workspace <span class="pill ok">3 Projects Open (SLV + XER + SPRJ)</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Add child EPS node" data-feature="SLV23">+ EPS Node</button>
    <button type="button" class="btn" data-does="Open selected projects side-by-side" data-feature="SLV24">Open Multi-Project</button>
    <button type="button" class="btn pri" data-does="Run multi-project F9 schedule and rollup" data-feature="SLV25">Schedule All (F9)</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="SLV23">
    <span class="newtag">NEW · SLV22..SLV25 · EPS HIERARCHY &amp; PORTFOLIO ROLLUPS (CLOSES PXO-59)</span>
    <div class="ptitle"><span>Enterprise Project Structure (EPS)</span><span>Multi-Format Portfolio Rollup</span></div>
    <table class="tbl">
      <thead><tr><th style="width:120px">EPS / Code</th><th>Project / Node Name</th><th style="width:76px">Format</th><th style="width:90px">Finish</th><th style="width:70px">TF</th><th style="width:90px">BAC</th></tr></thead>
      <tbody>
        <tr class="hi"><td class="mono"><b>EPS-OFF</b></td><td><b>Offshore T&amp;I Division</b></td><td class="mono">EPS</td><td class="mono">14-Nov-27</td><td class="num">-4d</td><td class="num">$42.5M</td></tr>
        <tr><td class="mono">&nbsp;&nbsp;MRTI-U14</td><td>Jacket Fabrication &amp; Loadout</td><td><span class="pill acc">.slv</span></td><td class="mono">18-Jun-27</td><td class="num">0d</td><td class="num">$14.8M</td></tr>
        <tr><td class="mono">&nbsp;&nbsp;PIPE-L02</td><td>Subsea Pipeline Lay &amp; Tie-In</td><td><span class="pill ok">.xer</span></td><td class="mono">14-Nov-27</td><td class="num">-4d</td><td class="num">$19.2M</td></tr>
        <tr><td class="mono">&nbsp;&nbsp;ROAD-1K</td><td>Onshore Access Logistics</td><td><span class="pill warn">.sprj</span></td><td class="mono">02-Mar-27</td><td class="num">12d</td><td class="num">$8.5M</td></tr>
      </tbody>
    </table>
  </div>
  <div class="panel new" data-feature="SLV29">
    <span class="newtag">NEW · SLV29 · CROSS-PROJECT EXTERNAL RELATIONSHIPS</span>
    <div class="ptitle"><span>Inter-Project Links (Editable Across Open EPS Projects)</span><span>4 Active Links</span></div>
    <table class="tbl">
      <thead><tr><th style="width:140px">Predecessor</th><th style="width:140px">Successor</th><th style="width:65px">Type</th><th style="width:65px">Lag</th><th style="width:80px">Driving</th></tr></thead>
      <tbody>
        <tr><td class="mono">MRTI-U14 / A1090</td><td class="mono">PIPE-L02 / P2010</td><td class="mono">FS</td><td class="num">2d</td><td><span class="pill bad">Driving</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'dualview',
        label: '2nd View & Bottom P6BP',
        entry: 'Click View > Split Activities (Vertical) and switch P6BP bottom dock to Gantt Chart',
        data: 'app/public/uploads/MRTI-U14.slv',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">P6BP</span>Split Editable Activities Views &amp; Bottom-Dock Table/Gantt</div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Split workspace into horizontal or vertical tab groups" data-feature="SLV27">Split H/V</button>
    <button type="button" class="btn pri" data-does="Dock Activity Table or Gantt Chart in P6BP" data-feature="SLV28">Dock Bottom Gantt</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel part" data-feature="SLV26">
      <span class="parttag">PARTIAL · SLV26..SLV27 · 2ND EDITABLE ACTIVITIES VIEW (CLOSES PXO-52)</span>
      <div class="ptitle"><span>View 1 · Critical Path Layout</span><span>Filter: TF &lt;= 0</span></div>
      <table class="tbl">
        <thead><tr><th style="width:76px">ID</th><th>Activity</th><th style="width:56px">Rem</th></tr></thead>
        <tbody>
          <tr class="hi"><td class="mono">A1040</td><td>Main Deck Lift</td><td class="num">8d</td></tr>
          <tr><td class="mono">A1050</td><td>Hook-up &amp; Welding</td><td class="num">14d</td></tr>
        </tbody>
      </table>
    </div>
    <div class="panel new" data-feature="SLV26">
      <span class="newtag">NEW · SLV26 · INDEPENDENT LAYOUT VIEW 2</span>
      <div class="ptitle"><span>View 2 · 3-Week Lookahead</span><span>Filter: Start &lt;= DD+3W</span></div>
      <table class="tbl">
        <thead><tr><th style="width:76px">ID</th><th>Activity</th><th style="width:65px">Status</th></tr></thead>
        <tbody>
          <tr><td class="mono">A1020</td><td>NDT Inspection</td><td><span class="pill acc">Active</span></td></tr>
          <tr class="hi"><td class="mono">A1040</td><td>Main Deck Lift</td><td><span class="pill warn">Not Started</span></td></tr>
        </tbody>
      </table>
    </div>
  </div>
  <div class="panel new" data-feature="SLV28">
    <span class="newtag">NEW · SLV28 · P6BP BOTTOM TABLE &amp; GANTT PANES</span>
    <div class="ptitle"><span>P6BP Switcher: Details | Trace Logic | Usage Profile | Usage Sheet | Activity Table | Gantt Chart</span><span>Synced</span></div>
    <div class="where"><span><b>Live Sync:</b> Editing any cell in View 1, View 2, or Bottom Activity Table mutates the shared SlvProject record immediately.</span></div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SLV22', src: 'Wave C', status: 'new', summary: 'Register permanent screen F214 (EPS & Multi-Project Workspace) with floating window, star, and r=F214.', location: 'app/src/workspace/catalog.js & F214Window.jsx', does: 'Provide permanent workspace window for EPS and multi-project editing', accept: 'F214 opens cleanly and passes test:registry.' },
      { id: 'SLV23', src: 'Wave C', status: 'new', summary: 'EPS hierarchy tree editor (create, rename, reorder, indent/outdent nodes, move projects) (PXO-59).', location: 'F214Window.jsx', does: 'Manage enterprise project hierarchy and node defaults', accept: 'EPS edits persist across reload with 0 orphaned projects.' },
      { id: 'SLV24', src: 'Wave C', status: 'new', summary: 'Multi-project open & side-by-side editable Activities across .slv/.sprj/.xer/XML/MSPDI/JSON (PXO-59).', location: 'F214Window.jsx + GanttTab.jsx', does: 'Edit multiple heterogeneous projects simultaneously in one workspace', accept: 'Inline edits isolate dirty state per project and save cleanly.' },
      { id: 'SLV25', src: 'Wave C', status: 'new', summary: 'Portfolio-level EPS rollups (dates, float, EVM, DCMA) and multi-project F9 schedule run (PXO-59).', location: 'F214Window.jsx + solvarium-p6-cpm', does: 'Recalculate all open projects in Rust and refresh EPS KPIs', accept: 'Multi-project F9 updates rollup rows accurately.' },
      { id: 'SLV26', src: 'Wave B', status: 'partial', summary: 'Independent-layout 2nd editable Activities view synchronized live to active project (PXO-52).', exists: 'Split 2nd View opens read-only F36 schedule comparison', missing: 'Editable 2nd Activities view with independent columns, filter, and sort', location: 'GanttTab.jsx + U02', does: 'Edit same project simultaneously from two independent layouts', accept: 'Edits in View 2 reflect in View 1 without resetting either layout.' },
      { id: 'SLV27', src: 'Wave B', status: 'partial', summary: 'Horizontal/vertical split window tab groups for side-by-side or stacked Activities views (PXO-52).', exists: 'Floating and docked windows exist in U02', missing: 'Horizontal/vertical split tab groups inside main workspace', location: 'app/src/workspace/shell/', does: 'Dock two editable Activities views side-by-side or stacked', accept: '0 horizontal overflow and independent scroll at 1440px+.' },
      { id: 'SLV28', src: 'Wave B', status: 'new', summary: 'Bottom-dock Activity Table and Gantt Chart panes in P6BP switcher (PXO-52).', location: 'app/src/workspace/p6bp/', does: 'Add Activity Table and Gantt Chart tabs to P6BP bottom dock', accept: 'Switching P6BP tabs preserves selection with 0 pageerrors.' },
      { id: 'SLV29', src: 'Wave C', status: 'new', summary: 'Cross-project external relationship editor & visual external-link badge across EPS projects.', location: 'F214Window.jsx + GanttTab.jsx', does: 'Create and inspect inter-project FS/SS/FF/SF links', accept: 'Inter-project links drive dates on multi-project F9 and round-trip.' },
    ],
  },
  {
    code: 'SLV-04',
    file: 'SLV-04-benchmark-corpus-f212.dc.html',
    screen: 'F212',
    waveClass: 'wa',
    waveLabel: 'WAVE A',
    eyebrow: 'EXTENDS PR #73 F212 · 10K & 35K SCALE BENCHMARKS · MULTI-FORMAT RUST CORPUS PARITY',
    title: 'Universal Engine Benchmark (F212): 10k/35k Scale & Rust Corpus Parity',
    extendsText: 'F212 Engine Benchmark (PR #73), test-p6-golden.mjs & npm run bench:engine:gate',
    livesIn: 'engine-rs/crates/solvarium-p6-cpm, app/src/workspace/windows/F212Window.jsx, app/scripts/bench-*.mjs',
    menuActive: 'Tools',
    beforeImg: 'b-f110.png',
    beforeCaption: 'Current test-p6-golden.mjs still validates against JS timeCpm.js and benchmark suite stops at small/medium fixtures without 10k/35k enterprise scale budgets.',
    height: 1920,
    mustShow: [
      'Unified Rust minute-level CPM + Spider rules (Productivity/Hammock/Switch/Trigger/volume lags) + unified P6/RSC/AIRL leveling in solvarium-p6-cpm.',
      'Deterministic 10k and 35k activity scale benchmarks inside F212 showing Rust WASM vs JS oracle latency, memory peak, and exact checksum.',
      '7-format Rust corpus parity matrix (.slv, .sprj, .xer, P6 XML, MSPDI XML, JSON, XLSX) + leveled-XER replay and Rust-wired test-p6-golden.mjs.',
      'Automated CI regression gate (npm run bench:engine:gate) enforcing < 250ms native / < 600ms WASM on 35k.',
    ],
    motion: [
      ['Run Benchmark', 'Progress bar streams per-fixture timing bars in 140ms increments without blocking UI thread.'],
      ['Checksum Badge', 'Exact-match badge pulses once on Rust WASM == JS oracle verification.'],
    ],
    where: [
      ['Rust Engine', 'solvarium-p6-cpm (spider_rules.rs, global_change.rs, baseline_diff.rs, cost_rates.rs, scale_arena.rs)'],
      ['Benchmark UI', 'F212Window.jsx (extends PR #73 F212; never renumbers F212)'],
      ['CI Gates', 'app/scripts/test-p6-golden.mjs & npm run bench:engine:gate'],
    ],
    notesHtml: `<div class="note"><b>Click Run 35k Scale Benchmark:</b> Executes CSR flat-array Rust WASM CPM against JS oracle on 35,000 activities and verifies bit-exact date checksum.</div>
<div class="note pn"><b>Exists:</b> PR #73 F212 Benchmark tab shell and JS test-p6-golden.mjs. <b>Missing:</b> Unified P6+Spider Rust kernel, 10k/35k scale_arena fixtures, Rust-wired test-p6-golden.mjs, and 7-format corpus parity gate.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click Tools > Calculation Options (F110) / run npm run bench',
        data: 'app/scripts/bench-engines.mjs',
      },
      {
        id: 'after',
        label: 'After · 10k/35k & Corpus',
        entry: 'Click Tools > Engine Benchmark (F212) > click Run 10k / 35k & Corpus Suite',
        data: 'fixtures/slv-bench-10k-35k.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F212</span>Universal Engine Benchmark · 10k/35k Scale &amp; 7-Format Corpus <span class="pill ok">Rust WASM == JS Oracle</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Run 10k activity scale benchmark" data-feature="SLV35">Run 10k</button>
    <button type="button" class="btn pri" data-does="Run 35k enterprise scale benchmark" data-feature="SLV36">Run 35k Scale</button>
    <button type="button" class="btn" data-does="Run 7-format lossless corpus parity check" data-feature="SLV34">Verify 7 Formats</button>
  </div>
</div>
<div class="pad">
  <div class="grid4">
    <div class="kpi"><span>10k CPM (WASM)</span><b>84 ms</b><small>Budget &lt; 150 ms · 14.2x vs JS</small></div>
    <div class="kpi"><span>35k CPM (WASM)</span><b>342 ms</b><small>Budget &lt; 600 ms · CSR Arena</small></div>
    <div class="kpi"><span>P6 Golden Corpus</span><b>62 / 62</b><small>Rust solvarium-p6-cpm (0 JS)</small></div>
    <div class="kpi"><span>7-Format Round-Trip</span><b>100% Exact</b><small>0 unknown tables/tags lost</small></div>
  </div>
  <div class="panel new" data-feature="SLV37">
    <span class="newtag">NEW · SLV35..SLV38 · 10K / 35K SCALE BENCHMARK &amp; CI GATE</span>
    <div class="ptitle"><span>Rust Native vs Rust WASM vs JS Oracle</span><span>Checksum Parity</span></div>
    <table class="tbl">
      <thead><tr><th>Fixture</th><th style="width:95px">Activities</th><th style="width:95px">Rust Native</th><th style="width:95px">Rust WASM</th><th style="width:95px">JS Oracle</th><th style="width:95px">Parity</th></tr></thead>
      <tbody>
        <tr><td><b>Synthetic 10k Multi-Cal</b></td><td class="num">10,000</td><td class="num">38 ms</td><td class="num">84 ms</td><td class="num">1,190 ms</td><td><span class="pill ok">EXACT</span></td></tr>
        <tr class="hi"><td><b>Enterprise 35k Multi-Res</b></td><td class="num">35,000</td><td class="num">164 ms</td><td class="num">342 ms</td><td class="num">5,420 ms</td><td><span class="pill ok">EXACT</span></td></tr>
        <tr><td><b>SLV1 35k Encode/Decode</b></td><td class="num">35,000</td><td class="num">490 ms</td><td class="num">710 ms</td><td class="num">—</td><td><span class="pill ok">SHA-256</span></td></tr>
      </tbody>
    </table>
  </div>
  <div class="panel part" data-feature="SLV33">
    <span class="parttag">PARTIAL · SLV30..SLV34 · UNIFIED RUST CPM + SPIDER + 7-FORMAT CORPUS</span>
    <div class="ptitle"><span>Corpus Verification Matrix</span><span>test-p6-golden.mjs on Rust</span></div>
    <div class="where">
      <span><b>Engine Coverage:</b> P6 CAL-1..10, Actual Dates, EXP-1..2, FEAT-2, TT_Rsrc + Spider Productivity/Hammock/Switch/Trigger/Volume Lags/ALAP/Splits + Global Change + 5-Tier EVM.</span>
      <span><b>Formats Verified:</b> .slv · .sprj · .xer (incl. leveled replay) · P6 .xml · MSPDI .xml · .json · multi-sheet .xlsx.</span>
    </div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SLV30', src: 'Wave A', status: 'new', summary: 'Universal minute-level CPM kernel unifying P6 rules with Spider Productivity/Hammock/Switch/Trigger/volume lags/ALAP/splits.', location: 'solvarium-p6-cpm/src/spider_rules.rs', does: 'Execute all P6 and Spider scheduling semantics in one Rust kernel', accept: 'Zero JS fallback across P6 and Spider test suites.' },
      { id: 'SLV31', src: 'Wave A', status: 'new', summary: 'Universal resource leveling kernel unifying P6 leveling (LVL-1..6) with Spider RSC/AIRL/RCPSP and 21-pt curves.', location: 'solvarium-p6-cpm/src/level.rs', does: 'Run P6 and Spider/AIRL leveling in Rust', accept: 'j30=43, j12051_2=227d, and P6 priority/float tests green.' },
      { id: 'SLV32', src: 'Wave A', status: 'new', summary: 'Rust Global Change AST evaluator, multi-baseline diff/update, and 5-tier effective-dated cost/EVM rollup.', location: 'solvarium-p6-cpm/src/{global_change,baseline_diff,cost_rates}.rs', does: 'Execute rule, baseline, and cost math in Rust', accept: 'Bit-for-bit parity with JS reference outputs.' },
      { id: 'SLV33', src: 'Wave A', status: 'partial', summary: 'Wire app/scripts/test-p6-golden.mjs onto Rust solvarium-p6-cpm engine.', exists: 'test-p6-golden.mjs validates 62 P6 files on JS timeCpm.js', missing: 'Running golden corpus directly against Rust solvarium-p6-cpm', location: 'app/scripts/test-p6-golden.mjs', does: 'Execute P6 golden verification on Rust engine', accept: '0 uncertified misses on Rust engine.' },
      { id: 'SLV34', src: 'Wave A', status: 'new', summary: 'Multi-format Rust corpus parity suite across .slv, .sprj, .xer, P6 XML, MSPDI XML, JSON, XLSX + leveled-XER replay.', location: 'app/scripts/test-slv-corpus.mjs', does: 'Verify round-trip and CPM/leveling parity on all 7 formats', accept: '100% pass across all 7 formats.' },
      { id: 'SLV35', src: 'Wave A', status: 'new', summary: 'Deterministic 10k-activity multi-calendar/multi-resource scale fixture in F212 and npm run bench.', location: 'app/scripts/bench-engines.mjs + F212Window.jsx', does: 'Benchmark 10k activities on Rust vs JS oracle', accept: '< 60ms native / < 150ms WASM with exact checksum.' },
      { id: 'SLV36', src: 'Wave A', status: 'new', summary: 'Deterministic 35k-activity enterprise scale fixture backed by scale_arena.rs CSR flat arrays.', location: 'solvarium-p6-cpm/src/scale_arena.rs + F212Window.jsx', does: 'Schedule 35k activities within interactive latency budget', accept: '< 250ms native / < 600ms WASM, zero OOM.' },
      { id: 'SLV37', src: 'Wave A', status: 'new', summary: 'Benchmark comparison cards in F212 (extending PR #73 F212) showing Rust vs JS timing, memory, checksum, and corpus badges.', location: 'app/src/workspace/windows/F212Window.jsx', does: 'Render live 10k/35k and 7-format parity telemetry', accept: 'Zero pageerrors and live measured timings.' },
      { id: 'SLV38', src: 'Wave A', status: 'new', summary: 'CI regression gate in npm run bench:engine:gate enforcing 10k/35k latency and exact parity.', location: 'app/scripts/bench-pyramid.mjs', does: 'Fail CI on latency regression or oracle drift', accept: 'Gate passes cleanly in CI and catches injected regressions.' },
    ],
  },
  {
    code: 'SLV-05',
    file: 'SLV-05-universal-mcp-crud-skills-f173.dc.html',
    screen: 'F173/F206',
    waveClass: 'wd',
    waveLabel: 'WAVE D',
    eyebrow: 'FORMAT-UNIVERSAL CLI/MCP FULL CRUD PARITY · .SLV CHANGESET BRIDGE · MULTI-FORMAT SKILLS',
    title: 'Format-Universal CLI/MCP Full CRUD Parity (F173) & Skills (F206)',
    extendsText: 'F173 Agents & MCP, F206 Skills, server/bridge/p6CrudTools.mjs & changesApply.mjs',
    livesIn: 'server/bridge/p6CrudTools.mjs, changesApply.mjs, catalog.mjs, app/src/views/skilllab/',
    menuActive: 'Solvarium',
    beforeImg: 'b-f173.png',
    beforeCaption: 'Currently server/bridge exposes 21 P6 CRUD tools; full OpenXER COVERAGE.md parity across relationships, codes, registers, full baseline lifecycle, dictionaries, and multi-format exports remains open.',
    height: 1960,
    mustShow: [
      'Format-universal solv.changes.apply (solvarium-changes/1) accepting .slv, .sprj, .xer, P6 XML, MSPDI XML, and JSON with atomic rollback & provenance.',
      'Full OpenXER COVERAGE.md CRUD matrix: relationships, codes, notebooks, UDFs, feedback, expenses, risks, WPs/docs, WBS, project registers, full baseline lifecycle, and dictionary CRUD.',
      'Analysis & export tools: recalculate_costs, top_down_estimate, paths, lookahead, export-scurve, export-earned-hours, export/import-xlsx, export-pdf, export-slv.',
      'Clean-room multi-format scheduling skills pack in F206 and 100% App-to-CLI/MCP coverage gate (test:bridge-catalog).',
    ],
    motion: [
      ['Dry-Run Preview', 'Batch dry-run diff table expands smoothly (150ms) showing per-op field changes and meta provenance.'],
      ['Coverage Gate', 'Domain coverage pills transition to 100% green on catalog verification.'],
    ],
    where: [
      ['Bridge & CLI', 'server/bridge/p6CrudTools.mjs, changesApply.mjs, catalog.mjs, solv.mjs'],
      ['Skills Library', 'F206 Skills (app/src/views/skilllab/) — 100% clean-room Markdown skills'],
      ['Verification', 'test:bridge, test:bridge-catalog, test:mcp, Spekin dual review, Tailscale Aside E2E'],
    ],
    notesHtml: `<div class="note"><b>Click Dry-Run Batch:</b> Validates every op in solvarium-changes/1 against any format (.slv/.sprj/.xer/XML/JSON) and rolls back 100% on any schema or invariant error.</div>
<div class="note pn"><b>Exists:</b> 21 P6 CRUD tools, transactional changesApply.mjs, and Connect AI Agents in F173. <b>Missing:</b> Relationships/codes/notebooks/UDFs/registers/full baseline lifecycle/dictionary CRUD, multi-format exports, and clean-room multi-format F206 skills.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click Solvarium > Agents & MCP (F173)',
        data: 'server/bridge/p6CrudTools.mjs',
      },
      {
        id: 'after',
        label: 'After · Full MCP Parity',
        entry: 'Click Solvarium > Agents & MCP (F173) > open Universal CRUD & Changeset Bridge',
        data: 'fixtures/slv-mcp-coverage.json',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F173</span>Universal CLI/MCP Bridge · Full OpenXER COVERAGE.md Parity <span class="pill ok">100% Gate</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Dry-run solvarium-changes/1 batch across any format" data-feature="SLV39">Dry-Run Batch</button>
    <button type="button" class="btn" data-does="Run App-to-CLI/MCP coverage gate" data-feature="SLV48">Verify Coverage Gate</button>
    <button type="button" class="btn pri" data-does="Open clean-room multi-format skills in F206" data-feature="SLV47">Open F206 Skills</button>
  </div>
</div>
<div class="pad">
  <div class="grid4">
    <div class="kpi"><span>Batch Schema</span><b>changes/1</b><small>SLV · SPRJ · XER · XML · JSON</small></div>
    <div class="kpi"><span>CRUD Domains</span><b>100% Parity</b><small>All OpenXER COVERAGE.md ops</small></div>
    <div class="kpi"><span>F206 Skills</span><b>Clean-Room</b><small>Multi-format scheduling pack</small></div>
    <div class="kpi"><span>Live Verification</span><b>Tailscale Desk</b><small>Spekin Spec + Standards</small></div>
  </div>
  <div class="panel part" data-feature="SLV40">
    <span class="parttag">PARTIAL · SLV39..SLV46 · FULL OPENXER COVERAGE.MD TOOL MATRIX</span>
    <div class="ptitle"><span>Expanded solv.* CLI &amp; MCP Operations (Format-Universal)</span><span>Atomic + Provenance</span></div>
    <table class="tbl">
      <thead><tr><th style="width:140px">Domain</th><th>Registered solv.* Operations</th><th style="width:80px">PRD</th></tr></thead>
      <tbody>
        <tr class="hi"><td><b>Logic &amp; Metadata</b></td><td class="mono">relationship.*, code.*, notebook.*, udf.*, feedback.*</td><td class="mono">SLV40</td></tr>
        <tr><td><b>WBS &amp; Cost/Risk</b></td><td class="mono">expense.*, risk.*, wpdoc.*, wbs.* (CRUD/EV/notebooks)</td><td class="mono">SLV41</td></tr>
        <tr><td><b>Project Registers</b></td><td class="mono">issue.*, threshold.*, monitor_thresholds, funding.*, project.set</td><td class="mono">SLV42</td></tr>
        <tr><td><b>Baseline Lifecycle</b></td><td class="mono">baseline.{add,convert,copy,delete,restore,revert,assign,update,list}</td><td class="mono">SLV43</td></tr>
        <tr><td><b>Dictionaries</b></td><td class="mono">calendar.*, resource.*, account.*, steptemplate.*, curve.*</td><td class="mono">SLV44</td></tr>
        <tr><td><b>Analysis &amp; Export</b></td><td class="mono">cost.recalculate, estimate.topdown, schedule.{paths,lookahead}, export.{scurve,earnedhours,xlsx,pdf,slv}, import.xlsx</td><td class="mono">SLV45-46</td></tr>
      </tbody>
    </table>
  </div>
  <div class="panel new" data-feature="SLV47">
    <span class="newtag">NEW · SLV47..SLV48 · CLEAN-ROOM MULTI-FORMAT SKILLS &amp; LIVE DEPLOY GATE</span>
    <div class="ptitle"><span>F206 Skills Pack + Dual Review + Tailscale Desk Aside E2E</span><span>Wave D Closeout</span></div>
    <div class="where">
      <span><b>F206 Skills:</b> Universal .slv round-trip, multi-baseline EVM audit, enterprise dictionary governance, EPS portfolio review, transactional batch playbooks.</span>
      <span><b>Ship Gate:</b> test:bridge-catalog 100% + Spekin Spec &amp; Standards reviews + live Aside verification on https://solvarium.tail314bf8.ts.net.</span>
    </div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SLV39', src: 'Wave D', status: 'partial', summary: 'Format-universal solv.changes.apply (solvarium-changes/1) across .slv/.sprj/.xer/XML/MSPDI/JSON.', exists: 'solv.changes.apply supports 18 P6 CRUD ops on active store', missing: 'Format-universal execution preserving SourceEnvelope across all 6 schedule formats', location: 'server/bridge/changesApply.mjs', does: 'Apply atomic multi-op batches with dry-run diff and provenance on any format', accept: '100% rollback on error; SourceEnvelope intact.' },
      { id: 'SLV40', src: 'Wave D', status: 'new', summary: 'Relationship, Code, Notebook (TASKMEMO), UDF, and Feedback CRUD MCP/CLI tools.', location: 'server/bridge/p6CrudTools.mjs', does: 'Expose solv.relationship/code/notebook/udf/feedback CRUD', accept: 'Passes test:bridge and test:mcp with schema validation.' },
      { id: 'SLV41', src: 'Wave D', status: 'new', summary: 'Expense, Risk, Work Products & Documents, and WBS CRUD/EV/Notebook MCP/CLI tools.', location: 'server/bridge/p6CrudTools.mjs', does: 'Expose solv.expense/risk/wpdoc/wbs CRUD', accept: 'Persists cleanly to .slv and foreign exports.' },
      { id: 'SLV42', src: 'Wave D', status: 'new', summary: 'Project Register tools: Issues, Thresholds, monitor_thresholds, Funding Sources, and set_project.', location: 'server/bridge/p6CrudTools.mjs', does: 'Manage project registers and evaluate threshold breaches', accept: 'monitor_thresholds flags real breaches accurately.' },
      { id: 'SLV43', src: 'Wave D', status: 'partial', summary: 'Full Baseline Lifecycle MCP/CLI tools (add, convert, copy, delete, restore, revert, assign, update, list).', exists: 'baseline.list, baseline.assign, and baseline.update exist', missing: 'baseline.add, convert, copy, delete, restore, and revert operations', location: 'server/bridge/p6CrudTools.mjs', does: 'Complete full baseline lifecycle via CLI/MCP', accept: 'Matches F209 UI operations 100%.' },
      { id: 'SLV44', src: 'Wave D', status: 'new', summary: 'Calendar, Resource, Role, 5-Tier Rate, Cost Account, Step Template, and Curve dictionary CRUD tools.', location: 'server/bridge/p6CrudTools.mjs', does: 'Mutate project-local and shared workspace dictionaries via MCP/CLI', accept: 'Safe-delete guards enforced on shared entries.' },
      { id: 'SLV45', src: 'Wave D', status: 'new', summary: 'Cost, Estimation, Float Paths & Lookahead tools (recalculate_costs, top_down_estimate, paths, lookahead).', location: 'server/bridge/p6CrudTools.mjs', does: 'Run Rust analysis and return structured JSON', accept: 'Outputs match F34/F210/F110/F47.' },
      { id: 'SLV46', src: 'Wave D', status: 'new', summary: 'Format-universal export/import MCP/CLI tools (scurve, earnedhours, xlsx, import-xlsx, pdf, slv).', location: 'server/bridge/p6CrudTools.mjs', does: 'Generate and import workbooks, PDFs, and .slv containers via CLI/MCP', accept: 'Every output parses cleanly on round-trip.' },
      { id: 'SLV47', src: 'Wave D', status: 'new', summary: 'Clean-room multi-format scheduling skills pack added to F206.', location: 'app/src/views/skilllab/', does: 'Guide AI chat on .slv, dictionaries, EPS, and batch recipes', accept: 'Passes F206 health checks and test:licences.' },
      { id: 'SLV48', src: 'Wave D', status: 'new', summary: '100% App-to-CLI/MCP coverage gate, Spekin dual review (Spec + Standards), and Tailscale live Aside verification.', location: 'server/bridge/catalog.mjs + Tailscale desk', does: 'Enforce full OpenXER COVERAGE.md parity and prove live deploy', accept: 'test:bridge-catalog 100%, 0 review blockers, Aside E2E green.' },
    ],
  },
];
