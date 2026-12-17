// Three buildable /spec-to-canvas boards (S01..S03) covering CPS01..CPS24.
import { esc } from './kit.mjs';
import { SAMPLE_DATA } from './sample-cps.js';

const P = SAMPLE_DATA.activeProject;

function statusBar(proj = P.code, ver = P.activeVersion, view = 'Activities & Gantt', tabId = 'tab-a91f') {
  return `<div class="sv-status">
    <span><b>${esc(proj)}</b> · ${esc(ver)}</span>
    <span>Data Date: <b>${esc(P.dataDate)}</b></span>
    <span>Active View: <b>${esc(view)}</b></span>
    <span class="r">Tab Session: <b>${esc(tabId)}</b> · Solvarium WASM</span>
  </div>`;
}

function passiveHeader({ classic = false, demo = false, activeVer = P.activeVersion }) {
  const cls = classic ? ' classic' : '';
  const name = demo ? 'DEMO-MEUPREDIO · MeuPredio 2022' : `${P.code} · ${P.name}`;
  const kind = demo ? 'demo' : 'real';
  return `<div class="sv-hdr${cls}">
    <span class="sv-brand"><span class="sv-brand-dot"></span>Solvarium</span>
    <span class="sv-vrule"></span>
    <span class="cps-sw-grp">
      <span class="cps-proj-btn${demo ? ' demo' : ''}"><span class="cps-kind-pill ${kind}">${kind.toUpperCase()}</span><span>${esc(name)}</span><span>▾</span></span>
      <span class="cps-ver-btn"><span>${esc(activeVer)}</span><span>▾</span></span>
    </span>
    <span class="sv-hdr-sp"></span>
    <span class="sv-hdr-chip">${classic ? 'Classic P6' : 'Modern'}</span>
    <span class="sv-hdr-chip">Search F2</span>
    <span class="sv-hdr-cta">Level (AIRL)</span>
  </div>`;
}

function passiveMenuBar(classic = false) {
  const items = classic
    ? ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'AI Agents', 'Admin', 'Help']
    : ['Home', 'Projects', 'Plan', 'Schedule', 'Resources', 'Analyse', 'Reports', 'AI Agents'];
  return `<div class="sv-mbar${classic ? ' classic' : ''}">
    ${items.map((m, i) => `<span class="sv-mi${i === 3 ? ' on' : ''}">${esc(m)}</span>`).join('')}
    <span class="sv-mbar-meta">1-Project Focus · Tab Isolated</span>
  </div>`;
}

function miniGantt() {
  const rows = [
    { id: 'WBS-1', name: 'Harbour Viaduct — Deck & Piers', dur: '84d', wbs: true, left: 4, w: 86 },
    { id: 'A1010', name: 'Pier 3 Caisson & Pile Cap', dur: '18d', crit: true, left: 6, w: 22 },
    { id: 'A1020', name: 'Precast Segment Erection', dur: '26d', crit: true, left: 28, w: 32 },
    { id: 'A1030', name: 'Post-Tensioning & Grouting', dur: '14d', crit: false, left: 54, w: 18 },
    { id: 'A1040', name: 'Deck Waterproofing & Handover', dur: '16d', crit: true, left: 60, w: 28 },
  ];
  return `<div class="cps-gantt">
    <div class="cps-gth"><span>ID</span><span>Activity Name</span><span>Dur</span><span>Schedule Bars (Sep - Dec 2026)</span></div>
    ${rows.map((r) => `<div class="cps-gtr${r.wbs ? ' wbs' : ''}">
      <span class="cps-mono">${esc(r.id)}</span>
      <span>${esc(r.name)}</span>
      <span class="cps-mono">${esc(r.dur)}</span>
      <span><div class="cps-bar-track"><div class="cps-bar${r.wbs ? ' wbs' : r.crit ? ' crit' : ''}" style="left:${r.left}%;width:${r.w}%"></div></div></span>
    </div>`).join('')}
  </div>`;
}

// ============================================================================
// BOARD 1 (S01): Top-Left Real/Demo Project Switcher & Version Dropdown/Menu
// ============================================================================
function b1Header({ classic = false, demo = false, markPartial = false }) {
  const cls = classic ? ' classic' : '';
  const name = demo ? 'DEMO-MEUPREDIO · MeuPredio 2022' : `${P.code} · ${P.name}`;
  const kind = demo ? 'demo' : 'real';
  return `<div class="sv-hdr${cls}">
    <span class="sv-brand"><span class="sv-brand-dot"></span>Solvarium</span>
    <span class="sv-vrule"></span>
    <div class="cps-sw-grp${markPartial ? ' part' : ''}"${markPartial ? ' data-feature="CPS01"' : ''}>
      ${markPartial ? '<span class="parttag">PARTIAL · CPS01</span>' : ''}
      <button type="button" class="cps-proj-btn${demo ? ' demo' : ''}" data-feature="CPS01" data-does="Open the top-left Real vs Demo Project Switcher menu for this browser tab">
        <span class="cps-kind-pill ${kind}">${kind.toUpperCase()}</span>
        <span>${esc(name)}</span>
        <span>▾</span>
      </button>
      <button type="button" class="cps-ver-btn" data-feature="CPS04" data-does="Open the Version dropdown listing only cut-offs of the active project">
        <span>${esc(P.activeVersion)}</span>
        <span>▾</span>
      </button>
    </div>
    <span class="sv-hdr-sp"></span>
    <button type="button" class="sv-hdr-chip" data-feature="CPS07" data-does="Toggle between Modern and Classic P6 chrome while preserving the switcher and version pill">${classic ? 'Classic P6' : 'Modern'}</button>
    <span class="sv-hdr-chip">AI Agents</span>
    <span class="sv-hdr-cta">Level (AIRL)</span>
  </div>`;
}

function b1SwitcherDropdown() {
  return `<div class="cps-drop cps-drop-proj part" data-feature="CPS02">
    <span class="parttag">PARTIAL · CPS02</span>
    <div class="cps-dg">
      <div class="cps-dgn"><span class="cps-dot real"></span>Real Projects</div>
      ${SAMPLE_DATA.realProjects.map((pr) => `<div class="cps-di-row${pr.active ? ' on' : ''}">
        <button type="button" class="cps-di-main" data-feature="CPS02" data-does="Switch this browser tab to real project ${esc(pr.code)}">
          <span class="cps-di-chk">${pr.active ? '✓' : ''}</span>
          <span class="cps-di-lbl">${esc(pr.code)} · ${esc(pr.name)}</span>
          <span class="cps-kind-pill real">REAL</span>
        </button>
        <button type="button" class="cps-newtab-btn new" data-feature="CPS03" data-does="Open project ${esc(pr.code)} in a separate isolated browser tab">↗ Tab</button>
      </div>`).join('')}
    </div>
    <div class="cps-dg">
      <div class="cps-dgn"><span class="cps-dot demo"></span>Demo Projects (Clean-Room + MeuPredio)</div>
      ${SAMPLE_DATA.demoProjects.map((pr) => `<div class="cps-di-row">
        <button type="button" class="cps-di-main" data-feature="CPS02" data-does="Switch this browser tab to clean-room demo project ${esc(pr.code)}">
          <span class="cps-di-chk"></span>
          <span class="cps-di-lbl">${esc(pr.code)} · ${esc(pr.name)}</span>
          <span class="cps-kind-pill demo">DEMO</span>
        </button>
        <button type="button" class="cps-newtab-btn" data-feature="CPS03" data-does="Open demo project ${esc(pr.code)} in a separate isolated browser tab">↗ Tab</button>
      </div>`).join('')}
    </div>
    <div class="cps-drop-foot">
      <button type="button" class="cps-foot-btn" data-feature="CPS08" data-does="Open Projects Home window showing all real and demo projects with keyboard focus support">View all projects (#tab=projects)</button>
    </div>
  </div>`;
}

function b1VersionAndCtx() {
  return `<div class="cps-grid2">
    <div class="cps-drop cps-drop-ver part" data-feature="CPS04">
      <span class="parttag">PARTIAL · CPS04</span>
      <div class="cps-dgn"><span class="cps-dot real"></span>${esc(P.code)} Versions (Same Project Only)</div>
      ${P.versions.map((ver) => `<div class="cps-di-row${ver.current ? ' on' : ''}">
        <button type="button" class="cps-di-main" data-feature="CPS04" data-does="Switch active version of ${esc(P.code)} to ${esc(ver.label)} in this tab">
          <span class="cps-di-chk">${ver.current ? '✓' : ''}</span>
          <span class="cps-di-lbl">${esc(ver.label)}</span>
          <span class="cps-di-meta">${esc(ver.date)}</span>
        </button>
        <button type="button" class="cps-newtab-btn new" data-feature="CPS05" data-does="Open ${esc(P.code)} ${esc(ver.label)} in a new browser tab for side-by-side comparison">↗ Tab</button>
      </div>`).join('')}
    </div>
    <div class="cps-drop cps-drop-ctx new" data-feature="CPS05">
      <span class="newtag">NEW · CPS05</span>
      <div class="cps-dgn">Right-Click Active Project / Version</div>
      <button type="button" class="cps-ctx-item hi" data-feature="CPS05" data-does="Open the Switch version submenu for the active project"><span>Switch version...</span><span class="cps-ctx-kb">▸</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS05" data-does="Open the chosen version of this project in a new isolated browser tab"><span>Open version in new browser tab</span><span class="cps-ctx-kb">↗</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS04" data-does="Compare active version against pinned Baseline in U08 side-by-side window"><span>Compare with Baseline (U08)</span><span class="cps-ctx-kb">U08</span></button>
      <div class="cps-ctx-sep"></div>
      <button type="button" class="cps-ctx-item" data-feature="CPS06" data-does="Save a new forward cut-off version of the active project"><span>Save new version...</span><span class="cps-ctx-kb">Ctrl+S</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS08" data-does="Open Project properties modal for the active project"><span>Project properties</span><span class="cps-ctx-kb">F01</span></button>
    </div>
  </div>`;
}

function b1UnsavedGuard() {
  return `<div class="cps-warn-modal" data-feature="CPS06">
    <div class="cps-panel-hd"><span>Unsaved edits in ${esc(P.code)} · ${esc(P.activeVersion)}</span><span class="cps-kind-pill real">GUARD</span></div>
    <div>Switching this browser tab to <b>PRJ-ST · Subsea Tie-In Phase 2</b> will replace the open schedule. Choose what to do with 4 unsaved activity edits, or open PRJ-ST in a new browser tab instead.</div>
    <div class="cps-btn-row">
      <button type="button" class="cps-btn pri" data-feature="CPS06" data-does="Save a new version before switching this browser tab to the selected project">Save version &amp; switch</button>
      <button type="button" class="cps-btn" data-feature="CPS06" data-does="Discard unsaved edits and switch this browser tab immediately">Discard</button>
      <button type="button" class="cps-btn" data-feature="CPS03" data-does="Cancel in-tab switch and open target project in a new browser tab instead">Open in new tab ↗</button>
      <button type="button" class="cps-btn" data-feature="CPS06" data-does="Cancel project switch and stay on the current schedule">Cancel</button>
    </div>
  </div>`;
}

// ============================================================================
// BOARD 2 (S02): 1-Project Multi-Tab View Strip Under Menubar (.wq-toprow)
// ============================================================================
function b2ViewStrip({ classic = false, overflow = false }) {
  const tabs = overflow ? SAMPLE_DATA.openViewTabs : SAMPLE_DATA.openViewTabs.slice(0, 6);
  return `<div class="cps-toprow${classic ? ' classic' : ''} new" data-feature="CPS09">
    <span class="newtag">NEW · CPS09</span>
    <div class="cps-tabs-list" role="tablist" aria-label="Open project view tabs">
      ${tabs.map((t) => `<span class="cps-vtab${t.active ? ' on' : ''}">
        <button type="button" class="cps-vtab-btn" data-feature="CPS11" data-does="Activate ${esc(t.label)} view tab inside active project ${esc(P.code)}">
          <span class="cps-vtab-code ${t.tone}">${esc(t.code)}</span>
          <span>${esc(t.label)}</span>
          ${t.dirty ? '<span class="cps-dirty" title="Unsaved edits"></span>' : ''}
        </button>
        <button type="button" class="cps-vtab-x" data-feature="CPS12" data-does="Close ${esc(t.label)} tab while keeping at least one view tab open">×</button>
      </span>`).join('')}
      <button type="button" class="cps-add-btn" data-feature="CPS14" data-does="Open searchable Add View Tab picker popover for the active project">+</button>
    </div>
    ${overflow ? `<button type="button" class="cps-ovf-btn new" data-feature="CPS15" data-does="Open overflow tab list showing hidden open view tabs when strip exceeds width">◂ ▸ +3</button>` : ''}
    <div class="cps-ctx-trail part" data-feature="CPS10">
      <span class="parttag">PARTIAL · CPS10</span>
      <span>WBS: Piers &amp; Deck</span>
      <span class="cps-sum-chip">Σ 3 acts · 58 wd</span>
    </div>
  </div>`;
}

function b2PickerAndCtx() {
  return `<div class="cps-grid2">
    <div class="cps-drop cps-drop-pick new" data-feature="CPS14">
      <span class="newtag">NEW · CPS14</span>
      <div class="cps-dgn">Open View or Screen in ${esc(P.code)}</div>
      <input type="text" class="cps-srch" value="Schedule" aria-label="Search project views and screens" readonly />
      <div class="cps-pills">
        <button type="button" class="cps-pill on" data-feature="CPS14" data-does="Filter add-tab picker to show all project views and F-screens">All</button>
        <button type="button" class="cps-pill" data-feature="CPS14" data-does="Filter add-tab picker to schedule views only">Views</button>
        <button type="button" class="cps-pill" data-feature="CPS14" data-does="Filter add-tab picker to AI, Skills and Compare F-screens">Tools &amp; AI</button>
      </div>
      ${SAMPLE_DATA.pickerViews.slice(0, 6).map((v) => `<div class="cps-di-row">
        <button type="button" class="cps-di-main" data-feature="CPS14" data-does="Open or focus ${esc(v.label)} tab inside active project ${esc(P.code)}">
          <span class="cps-vtab-code ${v.cat === 'ai' ? 'ai' : 'plan'}">${esc(v.code)}</span>
          <span class="cps-di-lbl">${esc(v.label)}</span>
          ${v.open ? '<span class="cps-open-tag">Open</span>' : ''}
        </button>
      </div>`).join('')}
      <div class="cps-drop-foot">
        <button type="button" class="cps-foot-btn" data-feature="CPS13" data-does="Close all view tabs except the currently active tab">Close other tabs</button>
      </div>
    </div>
    <div class="cps-drop cps-drop-ctx new" data-feature="CPS13">
      <span class="newtag">NEW · CPS13</span>
      <div class="cps-dgn">Right-Click Tab: F217 Schedule Chat</div>
      <button type="button" class="cps-ctx-item hi" data-feature="CPS12" data-does="Open F217 Schedule Chat in a new browser tab pinned to PRJ-HV Update 2"><span>Open in new browser tab</span><span class="cps-ctx-kb">⌘+Click</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS16" data-does="Float F217 Schedule Chat as a draggable Solvarium workspace window"><span>Float window (F217)</span><span class="cps-ctx-kb">F8</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS16" data-does="Toggle F217 Schedule Chat favourite star on the left rail"><span>Pin to favourites ★</span><span class="cps-ctx-kb">★</span></button>
      <div class="cps-ctx-sep"></div>
      <button type="button" class="cps-ctx-item" data-feature="CPS13" data-does="Close this view tab in the current browser tab"><span>Close tab</span><span class="cps-ctx-kb">Mid-click</span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS13" data-does="Close every other view tab except this tab"><span>Close others</span><span class="cps-ctx-kb"></span></button>
      <button type="button" class="cps-ctx-item" data-feature="CPS13" data-does="Close all view tabs positioned to the right of this tab"><span>Close tabs to right</span><span class="cps-ctx-kb"></span></button>
    </div>
  </div>`;
}

// ============================================================================
// BOARD 3 (S03): Multi-Browser-Tab Isolation & Projects Window Integration
// ============================================================================
function b3IsolationCards() {
  return `<div class="cps-ok-banner new" data-feature="CPS19">
    <span class="newtag">NEW · CPS19</span>
    <span>Isolation Proof: Opening Tab 2 (PRJ-HV Update 2) and Tab 3 (DEMO-MEUPREDIO) writes only each tab's sessionStorage["solv.tabState.v1"] + URL hash. Tab 1 never clobbers on reload.</span>
    <span class="cps-mono">0 clobbers</span>
  </div>
  <div class="cps-grid3">
    ${SAMPLE_DATA.browserTabs.map((bt) => `<div class="cps-btab${bt.tabNum === 1 ? ' part' : ' new'}" data-feature="${bt.tabNum === 1 ? 'CPS18' : bt.tabNum === 2 ? 'CPS21' : 'CPS17'}">
      <span class="${bt.tabNum === 1 ? 'parttag' : 'newtag'}">${bt.tabNum === 1 ? 'PARTIAL · CPS18' : bt.tabNum === 2 ? 'NEW · CPS21' : 'NEW · CPS17'}</span>
      <div class="cps-btab-bar${bt.kind === 'demo' ? ' demo' : ''}">
        <span>Browser Tab ${bt.tabNum} · ${esc(bt.projectCode)}</span>
        <span class="cps-kind-pill ${bt.kind}">${bt.kind.toUpperCase()}</span>
      </div>
      <div class="cps-btab-url">${esc(bt.url)}</div>
      <div class="cps-btab-bd">
        <div class="cps-kv"><span class="k">Project</span><span class="v">${esc(bt.projectName)}</span></div>
        <div class="cps-kv"><span class="k">Version</span><span class="v">${esc(bt.version)}</span></div>
        <div class="cps-kv"><span class="k">Active View</span><span class="v">${esc(bt.activeView)}</span></div>
        <div class="cps-chip-row">
          ${bt.openViews.map((vw, idx) => `<span class="cps-mini-tab${idx === 0 ? ' on' : ''}">${esc(vw)}</span>`).join('')}
        </div>
        <div class="cps-store-box">${esc(bt.storageKey)}</div>
        <div class="cps-btn-row">
          <button type="button" class="cps-btn" data-feature="CPS20" data-does="Reload Browser Tab ${bt.tabNum} and restore exact project, version, r=F code and open view tabs">Simulate Reload (F5)</button>
        </div>
      </div>
    </div>`).join('')}
  </div>`;
}

function b3ProjectsWindow() {
  return `<div class="cps-grid2">
    <div class="cps-panel part" data-feature="CPS22">
      <span class="parttag">PARTIAL · CPS22</span>
      <div class="cps-panel-hd"><span><span class="cps-dot real"></span> Real Projects (Projects Window #tab=projects)</span><span class="cps-kind-pill real">REAL</span></div>
      ${SAMPLE_DATA.realProjects.map((pr) => `<div class="cps-pcard">
        <div class="cps-pcard-top"><b>${esc(pr.code)} · ${esc(pr.name)}</b><span class="cps-di-meta">${pr.versions} versions · ${esc(pr.dataDate)}</span></div>
        <div class="cps-pcard-acts">
          <button type="button" class="cps-btn pri" data-feature="CPS22" data-does="Open real project ${esc(pr.code)} in the current browser tab">Open here</button>
          <button type="button" class="cps-btn" data-feature="CPS22" data-does="Open real project ${esc(pr.code)} in a new isolated browser tab synchronously">Open in new browser tab ↗</button>
          <button type="button" class="cps-btn" data-feature="CPS23" data-does="Compare latest version of ${esc(pr.code)} against Baseline in U08 side-by-side">Compare U08</button>
        </div>
      </div>`).join('')}
    </div>
    <div class="cps-panel">
      <div class="cps-panel-hd"><span><span class="cps-dot demo"></span> Demo Projects (Clean-Room + MeuPredio)</span><span class="cps-kind-pill demo">DEMO</span></div>
      ${SAMPLE_DATA.demoProjects.map((pr) => `<div class="cps-pcard">
        <div class="cps-pcard-top"><b>${esc(pr.code)} · ${esc(pr.name)}</b><span class="cps-di-meta">${pr.versions} version(s) · ${esc(pr.dataDate)}</span></div>
        <div class="cps-pcard-acts">
          <button type="button" class="cps-btn" data-feature="CPS22" data-does="Open clean-room demo project ${esc(pr.code)} in the current browser tab">Open here</button>
          <button type="button" class="cps-btn" data-feature="CPS22" data-does="Open clean-room demo project ${esc(pr.code)} in a new isolated browser tab">Open in new browser tab ↗</button>
        </div>
      </div>`).join('')}
      <div class="cps-store-box">Migration Gate (CPS24): Legacy #p=&amp;v=&amp;tab=&amp;r= deep links stay 100% valid; U08 compare &amp; test-ws-w3 / u08.mjs migrated cleanly.</div>
    </div>
  </div>`;
}

export const BOARDS = [
  {
    code: 'CPS-01',
    screen: 'S01',
    file: 'CPS-01-switcher-version.dc.html',
    waveClass: 'w1',
    waveLabel: 'WAVE 2 · HEADER',
    eyebrow: 'TOP-LEFT REAL/DEMO SWITCHER & VERSION UX',
    title: 'Top-Left Project Switcher (Real vs Demo) & Version Dropdown / Right-Click',
    extendsText: 'Header.jsx (switcher + VersionPicker) & p6mode/Bar.jsx',
    livesIn: 'Top header left cluster (Modern Grouped/Flat & Classic/P6 chrome)',
    beforeImg: 'before-switcher.png',
    beforeCaption: 'Current flat switcher mixes datasets, projects, and import templates with no Real/Demo visual badges or Open in new browser tab action; sub-menubar strip also allows accidental project switching.',
    defaultStatusHtml: statusBar(),
    notesHtml: `
      <div class="note"><b>Click top-left project pill</b> to switch projects in this tab, or click <b>↗ Tab</b> / <b>Cmd+Click</b> / <b>Middle-click</b> to fire window.open(..., "_blank", "noopener") synchronously.</div>
      <div class="note"><b>Right-click active project or version pill</b> to open Switch version..., Open version in new browser tab, Compare with Baseline (U08), or Save new version.</div>
      <div class="note pn"><b>Exists:</b> Header.jsx switcher + VersionPicker + 3-item pill context menu. <b>Missing:</b> Clausarium Real/Demo group separation, DEMO pill styling, per-row Open in new tab, and version context actions.</div>
    `,
    mustShow: [
      'Top-left active project pill shows REAL or DEMO kind treatment (amber pill for DEMO).',
      'Switcher menu separates Real Projects and Demo Projects (clean-room + MeuPredio only, zero third-party client demos).',
      'Every project row has an explicit Open in new browser tab button plus Cmd/Ctrl-click and middle-click support.',
      'Compact Version dropdown beside the project pill lists ONLY versions of the active project, never other projects.',
      'Right-click on project/version pill offers Switch version..., Open version in new browser tab, Compare U08, Save version, Properties.',
      'Works identically in Modern and Classic/P6 chrome; F215..F217, F173, F206, F212..F214, Settings 9 pages, and Simple mode stay untouched.',
    ],
    motion: [
      ['Switcher / Version popover', 'Fade + 4px slide down, 140ms ease-out'],
      ['Context menu open', 'Instant anchor at pointer, 100ms fade'],
      ['Unsaved guard modal', 'Backdrop fade 120ms, dialog scale 0.98 to 1.0'],
    ],
    where: [
      ['Modern Header', 'app/src/views/Header.jsx (GroupedHeader & flat Header)'],
      ['Classic/P6 Header', 'app/src/workspace/p6mode/Bar.jsx'],
      ['Pure Switcher Model', 'app/src/workspace/logic/projectSwitcher.js (Clausarium projects-demo.js pattern)'],
      ['Styles (tokens only)', 'app/src/views/header-deck.css'],
    ],
    stories: [
      { id: 'CPS01', prdId: 'CPS-01', status: 'partial', summary: 'Top-left active project button displays REAL / DEMO visual kind styling (data-project-kind).', exists: 'Header.jsx switcher pill shows project name.', missing: 'REAL/DEMO kind badge and amber demo pill styling.' , location: 'Header.jsx, p6mode/Bar.jsx', does: 'Shows active project code, name, and REAL/DEMO kind treatment.', accept: 'Active demo project renders amber DEMO pill; real project renders accent REAL pill.' },
      { id: 'CPS02', prdId: 'CPS-02', status: 'partial', summary: 'Switcher dropdown separates Real Projects and Demo Projects (clean-room + MeuPredio only) + View all footer.', exists: 'Header.jsx switch-menu renders flat switchGroups.', missing: 'Clausarium projectSwitcherGroups Real vs Demo sections with colored dots, icons, and badges.', location: 'workspace/logic/projectSwitcher.js, Header.jsx', does: 'Groups real user/org projects above clean-room demo projects.', accept: 'Real and Demo groups appear with distinct dots/badges and zero proprietary demos.' },
      { id: 'CPS03', prdId: 'CPS-03', status: 'new', summary: 'Per-row Open in new browser tab button plus Cmd/Ctrl-click and middle-click support.', location: 'Header.jsx, projectSwitcher.js', does: 'Fires window.open(url, "_blank", "noopener") synchronously with #p=&v=.', accept: 'New browser tab opens target project without changing current tab.' },
      { id: 'CPS04', prdId: 'CPS-04', status: 'partial', summary: 'Compact Version dropdown beside project switcher lists ONLY versions of the active project.', exists: 'VersionPicker component in ProjectsTab.jsx.', missing: 'Per-version Open in new browser tab action and strict single-project scoping.', location: 'Header.jsx, ProjectsTab.jsx', does: 'Switches or pops out versions (Baseline, Update 1, Update 2) of the same project.', accept: 'Version dropdown never lists other projects.' },
      { id: 'CPS05', prdId: 'CPS-05', status: 'partial', summary: 'Right-click context menu on project/version pill offers Switch version..., Open version in new tab, Compare U08.', exists: '3-item switcher-context menu in Header.jsx:394.', missing: 'Switch version..., Open version in new browser tab, and Compare with Baseline (U08).', location: 'Header.jsx', does: 'Gives 1-click right-click version switching and side-by-side new-tab popout.', accept: 'Right-click opens 5-item menu; Escape returns focus to pill.' },
      { id: 'CPS06', prdId: 'CPS-06', status: 'built', summary: 'Unsaved-changes guard (Save / Discard / Cancel) protects in-tab switches while allowing Open in new tab.' },
      { id: 'CPS07', prdId: 'CPS-07', status: 'partial', summary: 'Consistent top-left switcher and version dropdown in both Modern and Classic/P6 chrome.', exists: 'Modern Header.jsx has switcher.', missing: 'Unified Classic/P6 header alignment preserving F215..F217, F173, F206, F212..F214.', location: 'Header.jsx, p6mode/Bar.jsx', does: 'Renders identical Real/Demo switcher & Version pill in Classic/P6 mode.', accept: 'Zero layout overflow in both Modern and Classic/P6.' },
      { id: 'CPS08', prdId: 'CPS-08', status: 'new', summary: 'Keyboard navigation (Arrow/Enter/Esc focus return), ARIA attributes, WCAG AA/AAA tokens only.', location: 'Header.jsx, header-deck.css', does: 'Supports full keyboard traversal and token-only contrast >= 4.5:1.', accept: 'test:design-tokens passes with 0 raw hex and 0 raw font-size px.' },
    ],
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Start app at /app?sample=1#tab=gantt and click top-left switcher pill.',
        data: 'Live Solvarium capture (before-switcher.png, commit ce4d25cad).',
      },
      {
        id: 'after',
        label: 'Switcher Open',
        entry: 'Click top-left [data-testid="switcher"] in Modern chrome.',
        data: 'sample-cps.js -> realProjects + demoProjects.',
        bodyHtml: `${b1Header({ classic: false, markPartial: true })}${passiveMenuBar(false)}<div class="cps-canvas"><div class="cps-grid2">${b1SwitcherDropdown()}<div class="cps-panel"><div class="cps-panel-hd"><span>Active Schedule Preview</span><span class="cps-mono">${esc(P.code)} · ${esc(P.activeVersion)}</span></div>${miniGantt()}</div></div></div>`,
      },
      {
        id: 'version',
        label: 'Version & Right-Click',
        entry: 'Click Version dropdown pill or right-click active project pill.',
        data: 'sample-cps.js -> activeProject.versions.',
        bodyHtml: `${b1Header({ classic: false })}${passiveMenuBar(false)}<div class="cps-canvas">${b1VersionAndCtx()}${miniGantt()}</div>`,
      },
      {
        id: 'classic',
        label: 'Classic/P6 + Demo Pill',
        entry: 'Switch chrome to Classic P6 and select DEMO-MEUPREDIO in switcher.',
        data: 'sample-cps.js -> demoProjects[1] (DEMO-MEUPREDIO).',
        statusHtml: statusBar('DEMO-MEUPREDIO', 'Update 1', 'Activities & Gantt', 'tab-e80d'),
        bodyHtml: `${b1Header({ classic: true, demo: true })}${passiveMenuBar(true)}<div class="cps-canvas">${b1UnsavedGuard()}${miniGantt()}</div>`,
      },
    ],
  },
  {
    code: 'CPS-02',
    screen: 'S02',
    file: 'CPS-02-view-tab-strip.dc.html',
    waveClass: 'w2',
    waveLabel: 'WAVE 3 · STRIP',
    eyebrow: '1-PROJECT MULTI-TAB VIEW STRIP (.WQ-TOPROW)',
    title: '1-Project Multi-Tab View Strip Under Menubar (No Cross-Project Switching)',
    extendsText: 'QuickCore.jsx (.wq-toprow), replacing cross-project DocTabs.jsx & QuickStrip project switcher',
    livesIn: 'Sub-menubar strip (.wq-toprow) in Modern and Classic/P6 chrome',
    beforeImg: 'before-strip.png',
    beforeCaption: 'Current .wq-toprow mounts multi-project DocTabs (wq-tab-*) and QuickStrip wq-bc-project, letting users accidentally switch projects under the menu bar with no multi-tab view strip.',
    defaultStatusHtml: statusBar(),
    notesHtml: `
      <div class="note"><b>Click a view tab</b> to switch screens inside ${esc(P.code)} (updates #tab= / r=F&lt;n&gt;). <b>Middle-click</b> closes the tab (at least 1 tab always remains open).</div>
      <div class="note"><b>Cmd/Ctrl-click or right-click a view tab</b> to open that view/F-screen in a new browser tab pinned to ${esc(P.code)} · ${esc(P.activeVersion)}, float it, or pin ★.</div>
      <div class="note pn"><b>Exists:</b> QuickStrip.jsx WBS/Activity trail and selection sum chip. <b>Missing:</b> Removal of wq-bc-project / DocTabs project switching and addition of Clausarium-style 1-project ViewTabs.</div>
    `,
    mustShow: [
      'Sub-menubar .wq-toprow holds open view/screen tabs ONLY for the 1 active project (GNT, WBS, RES, CPM, RSK, F217, F206, U08).',
      'Project switching is completely removed from .wq-toprow (no wq-bc-project dropdown, no cross-project DocTabs).',
      'Each view tab shows kind/F-code badge, label, active top accent bar, unsaved dot when dirty, and close × button.',
      '+ button opens searchable picker (All | Views | Tools & AI) with Open badges and Close other tabs footer.',
      'Right-click tab menu provides Open in new browser tab, Float window, Pin ★, Close, Close others, Close tabs to right.',
      'Horizontal overflow shows scroll chevrons / +N counter with 0 page horizontal overflow in Modern and Classic/P6 chrome.',
    ],
    motion: [
      ['Tab activate', 'Accent top indicator snap 100ms ease-out'],
      ['Tab close', 'Width collapse 120ms ease-in, neighbor activates'],
      ['Add-tab picker popover', 'Fade + 4px drop 140ms, search input auto-focused'],
    ],
    where: [
      ['View Tabs Strip', 'app/src/workspace/quick/ViewTabs.jsx (Clausarium CanvasTopTabs.jsx pattern)'],
      ['Pure Tab Core', 'app/src/workspace/logic/viewTabs.js (Clausarium top-tabs.js pattern, MAX=14)'],
      ['Strip Host', 'app/src/workspace/quick/QuickCore.jsx & QuickStrip.jsx (project switcher removed)'],
      ['Styles (tokens only)', 'app/src/workspace/quick/quick.css'],
    ],
    stories: [
      { id: 'CPS09', prdId: 'CPS-09', status: 'new', summary: 'Replace cross-project DocTabs in .wq-toprow with 1-project multi-tab ViewTabs strip.', location: 'QuickCore.jsx, ViewTabs.jsx, viewTabs.js', does: 'Manages multiple open view/screen tabs inside the 1 active project.', accept: 'Opening Gantt, Risk, and F217 shows 3 view tabs all scoped to the active project.' },
      { id: 'CPS10', prdId: 'CPS-10', status: 'partial', summary: 'Remove project switching from .wq-toprow; keep read-only WBS context and selection sum chip.', exists: 'QuickStrip.jsx renders WBS/Activity crumbs and selection sum chip.', missing: 'Removal of wq-bc-project projectMenu and cross-project DocTabs.', location: 'QuickStrip.jsx, QuickCore.jsx', does: 'Prevents accidental project switches from the sub-menubar strip.', accept: 'Zero project-switching controls exist inside .wq-toprow.' },
      { id: 'CPS11', prdId: 'CPS-11', status: 'new', summary: 'Tab anatomy: kind/F-code badge, label, active top accent bar, dirty dot, close × (min 1 tab kept).', location: 'ViewTabs.jsx, quick.css', does: 'Renders crisp Clausarium-style tabs with Solvarium F<n> codes.', accept: 'Last remaining tab hides/disables close × so workspace is never empty.' },
      { id: 'CPS12', prdId: 'CPS-12', status: 'new', summary: 'Click activates tab, middle-click closes tab, Cmd/Ctrl-click opens view in new browser tab.', location: 'ViewTabs.jsx', does: 'Supports fast mouse/keyboard tab workflows and synchronous new-tab popout.', accept: 'Middle-click closes inactive/active tab; Cmd+click opens new tab with #p=&v=&tab=.' },
      { id: 'CPS13', prdId: 'CPS-13', status: 'new', summary: 'Right-click tab context menu: Open in new browser tab, Float window, Pin ★, Close / Others / Right.', location: 'ViewTabs.jsx', does: 'Exposes full tab and Solvarium window actions from right-click.', accept: 'All 6 menu actions work and Escape closes menu cleanly.' },
      { id: 'CPS14', prdId: 'CPS-14', status: 'new', summary: '+ button opens searchable view/screen picker (All | Views | Tools & AI) with Open badges and Close others.', location: 'ViewTabs.jsx, viewTabs.js', does: 'Adds any project view or F-screen as a tab in 1 click.', accept: 'Search filters list live; already-open views show Open pill.' },
      { id: 'CPS15', prdId: 'CPS-15', status: 'new', summary: 'Horizontal overflow handling (cap 14 tabs, scroll/overflow controls) with 0 horizontal page overflow.', location: 'ViewTabs.jsx, quick.css', does: 'Keeps strip bounded at 1024px..1920px in Modern and Classic/P6 chrome.', accept: 'scrollWidth <= innerWidth + 2 with 10+ open view tabs.' },
      { id: 'CPS16', prdId: 'CPS-16', status: 'built', summary: 'Solvarium Workspace Screen Law (18-Nov-2026): permanent F<n> IDs, float/dock, ★ favourites, r=<n> URL.' },
    ],
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Open /app?sample=1#tab=gantt and inspect .wq-toprow under the menu bar.',
        data: 'Live Solvarium capture (before-strip.png, commit ce4d25cad).',
      },
      {
        id: 'after',
        label: 'Multi-Tab Strip (Modern)',
        entry: 'Open PRJ-HV and open Gantt, WBS, Resources, Critical Path, Risk, and F217.',
        data: 'sample-cps.js -> openViewTabs[0..5].',
        bodyHtml: `${passiveHeader({ classic: false })}${passiveMenuBar(false)}${b2ViewStrip({ classic: false, overflow: false })}<div class="cps-canvas">${miniGantt()}</div>`,
      },
      {
        id: 'picker',
        label: '+ Picker & Right-Click',
        entry: 'Click + button on ViewTabs strip or right-click F217 Schedule Chat tab.',
        data: 'sample-cps.js -> pickerViews + openViewTabs.',
        bodyHtml: `${passiveHeader({ classic: false })}${passiveMenuBar(false)}${b2ViewStrip({ classic: false, overflow: false })}<div class="cps-canvas">${b2PickerAndCtx()}</div>`,
      },
      {
        id: 'overflow',
        label: 'Classic/P6 + Overflow',
        entry: 'Switch to Classic P6 chrome with 8+ view tabs open in PRJ-HV.',
        data: 'sample-cps.js -> openViewTabs (all 8 tabs + overflow).',
        bodyHtml: `${passiveHeader({ classic: true })}${passiveMenuBar(true)}${b2ViewStrip({ classic: true, overflow: true })}<div class="cps-canvas">${miniGantt()}</div>`,
      },
    ],
  },
  {
    code: 'CPS-03',
    screen: 'S03',
    file: 'CPS-03-tab-isolation-projects.dc.html',
    waveClass: 'w3',
    waveLabel: 'WAVE 1 & 4 · ISOLATION',
    eyebrow: 'PER-BROWSER-TAB ISOLATION & PROJECTS WINDOW',
    title: 'Multi-Browser-Tab Isolation (No Clobbering) & Projects Window Integration',
    extendsText: 'App.jsx boot, state/viewUrl.js, projects/ProjectsTab.jsx & U08Window.jsx',
    livesIn: 'Browser tab sessionStorage["solv.tabState.v1"], URL hash (#p=&v=&tab=&r=), Projects window (#tab=projects)',
    beforeImg: 'before-projects.png',
    beforeCaption: 'Current global localStorage["airl.projects.v1.session"] and airl.ws.U08.tabs.v1 are shared across all browser tabs, so opening Project B in Tab 2 clobbers Tab 1 on reload; Projects cards lack Open in new browser tab.',
    defaultStatusHtml: statusBar('PRJ-HV', 'Baseline', 'Activities & Gantt', 'tab-a91f'),
    notesHtml: `
      <div class="note"><b>Boot precedence per browser tab:</b> 1. Explicit URL (#p=&amp;v=&amp;tab=&amp;r=) -> 2. This tab's sessionStorage["solv.tabState.v1"] -> 3. Global localStorage MRU hint (brand-new blank tab only).</div>
      <div class="note"><b>Zero cross-tab clobbering:</b> Tab 2 opening PRJ-HV Update 2 or DEMO-MEUPREDIO never mutates Tab 1's active project, version, or open view tabs, even after F5 reload.</div>
      <div class="note pn"><b>Exists:</b> viewUrl.js encodes #p=&amp;v=&amp;tab=&amp;r= and ProjectsTab.jsx lists projects. <b>Missing:</b> Per-tab sessionStorage isolation, boot race fix, and Projects window Open in new browser tab buttons.</div>
    `,
    mustShow: [
      'Tab 1 (PRJ-HV Baseline), Tab 2 (PRJ-HV Update 2), and Tab 3 (DEMO-MEUPREDIO) run simultaneously with independent URLs and sessionStorage.',
      'Reloading any browser tab restores its exact project, version, active view, r=F<n> front window, and openViewTabs[] list.',
      'Same-project multi-version side-by-side works cleanly across two browser tabs without overwriting each other.',
      'Projects window (#tab=projects) separates Real Projects and Demo Projects and adds Open in new browser tab on every card.',
      'U08 side-by-side comparison stays accessible via Version menu / Projects card without requiring cross-project DocTabs.',
      'Legacy #p=&v=&tab=&r= deep links remain 100% compatible; u08.mjs and test-ws-w3.mjs migrate cleanly.',
    ],
    motion: [
      ['New browser tab launch', 'Synchronous window.open(..., "_blank", "noopener") on click'],
      ['Reload restoration', 'Immediate sessionStorage hydrate before first paint (0 flash)'],
      ['Storage sync event', 'Refreshes project/version list silently; never switches active project'],
    ],
    where: [
      ['Tab Isolation Core', 'app/src/workspace/logic/tabIsolation.js (solv.tabState.v1 in sessionStorage)'],
      ['Boot & URL Sync', 'app/src/App.jsx, app/src/state/viewUrl.js, app/src/state/projects.js'],
      ['Projects Window', 'app/src/projects/ProjectsTab.jsx (Real vs Demo + Open in new tab)'],
      ['Compare & Tests', 'app/src/workspace/logic/compareVersion.js, app/scripts/test-clausarium-strip.mjs'],
    ],
    stories: [
      { id: 'CPS17', prdId: 'CPS-17', status: 'new', summary: 'Per-browser-tab sessionStorage["solv.tabState.v1"] stores project, version, active view, and openViewTabs[].', location: 'workspace/logic/tabIsolation.js', does: 'Isolates each browser tab state natively via HTML5 sessionStorage.', accept: 'Two tabs in same Playwright BrowserContext hold independent solv.tabState.v1 payloads.' },
      { id: 'CPS18', prdId: 'CPS-18', status: 'partial', summary: 'Deterministic boot precedence: URL hash -> tab sessionStorage -> global MRU fallback (eliminates boot race).', exists: 'App.jsx reopen() and viewUrlStart().', missing: 'URL-first and sessionStorage-second guard skipping global localStorage clobber.', location: 'App.jsx, state/viewUrl.js', does: 'Prevents global localStorage reopen() from overriding URL or tab session.', accept: 'Tab opened with #p=PRJ-HV&v=Update+2 boots directly to Update 2 with 0 race.' },
      { id: 'CPS19', prdId: 'CPS-19', status: 'new', summary: 'Switching project/version in Tab 2 never clobbers Tab 1 active project, version, or open view tabs.', location: 'state/projects.js, tabIsolation.js', does: 'Scopes active-project writes to current tab sessionStorage + URL.', accept: '2-page Playwright E2E proves Tab 1 stays on Project A after Tab 2 opens Project B and both reload.' },
      { id: 'CPS20', prdId: 'CPS-20', status: 'partial', summary: 'Reloading any browser tab restores its exact project, version, active screen (r=F<n>), and openViewTabs[].', exists: 'viewUrl.js restores #p=&v=&tab=&r=.', missing: 'Restoration of per-tab openViewTabs[] from sessionStorage.', location: 'tabIsolation.js, ViewTabs.jsx', does: 'Hydrates exact view tab strip on F5/Cmd+R reload.', accept: 'Reloading Tab 1 restores all 3 open view tabs and active r=F217.' },
      { id: 'CPS21', prdId: 'CPS-21', status: 'new', summary: 'Same-project multi-version isolation: Tab 1 on Baseline and Tab 2 on Update 2 run side by side.', location: 'tabIsolation.js, state/projects.js', does: 'Allows independent version pointers for the same project across browser tabs.', accept: 'Tab 1 shows Baseline and Tab 2 shows Update 2 after both reload.' },
      { id: 'CPS22', prdId: 'CPS-22', status: 'partial', summary: 'Projects window (#tab=projects) separates Real vs Demo projects and adds Open in new browser tab.', exists: 'ProjectsTab.jsx renders project shelves.', missing: 'Explicit Open in new browser tab button and Cmd/Ctrl/middle-click popout.', location: 'projects/ProjectsTab.jsx', does: 'Lets users launch any Real or Demo project in a new isolated browser tab.', accept: 'Clicking Open in new browser tab opens target project in new tab.' },
      { id: 'CPS23', prdId: 'CPS-23', status: 'built', summary: 'U08 side-by-side comparison preserved cleanly via Version menu, Projects card, and Compare view tab.' },
      { id: 'CPS24', prdId: 'CPS-24', status: 'partial', summary: 'Backward compatibility & test migration: legacy deep links kept; u08.mjs & test-ws-w3.mjs migrated cleanly.', exists: 'u08.mjs and test-ws-w3.mjs test old DocTabs.', missing: 'Migration to ViewTabs + tabIsolation + U08 compare contract.', location: 'app/scripts/ws-w3-ui/u08.mjs, app/scripts/test-ws-w3.mjs', does: 'Keeps CI fast gate 100% green with zero dead tests.', accept: 'All unit and UI suites pass after migration.' },
    ],
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Open /app?sample=1#tab=projects in two browser tabs.',
        data: 'Live Solvarium capture (before-projects.png, commit ce4d25cad).',
      },
      {
        id: 'after',
        label: 'Multi-Tab Isolation',
        entry: 'Open Tab 1 on PRJ-HV Baseline, pop out Tab 2 on PRJ-HV Update 2 and Tab 3 on DEMO-MEUPREDIO.',
        data: 'sample-cps.js -> browserTabs[0..2].',
        bodyHtml: `${passiveHeader({ classic: false })}${passiveMenuBar(false)}<div class="cps-canvas">${b3IsolationCards()}</div>`,
      },
      {
        id: 'projects',
        label: 'Projects Window',
        entry: 'Open Projects window (#tab=projects) from top-left switcher View all or menu bar.',
        data: 'sample-cps.js -> realProjects + demoProjects.',
        bodyHtml: `${passiveHeader({ classic: false })}${passiveMenuBar(false)}<div class="cps-canvas">${b3ProjectsWindow()}</div>`,
      },
    ],
  },
];
