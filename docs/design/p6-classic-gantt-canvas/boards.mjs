// Four /spec-to-canvas boards for Classic Primavera P6 Visual Style (P6C-01..P6C-24 -> PCC01..PCC24).
import { esc } from './kit.mjs';
import { SAMPLE_PROJECT, SAMPLE_ROWS, SAMPLE_TIMESCALE, SAMPLE_BAND_PALETTES } from './sample-p6-classic.js';

function renderToolbar({ skin = 'classic', showLineNums = false, showBaseline = true, showLinks = true, showSpotlight = false, fidSkin = 'PCC20', fidAux = 'PCC06' } = {}) {
  return `<div class="gt-tb">
    <div class="seg" role="group" aria-label="P6 table and Gantt skin">
      <button type="button" class="sb ${skin === 'classic' ? 'on' : ''}" data-feature="${fidSkin}" data-does="Activate Classic P6 visual skin for Activity Table and Gantt Chart">Classic P6</button>
      <button type="button" class="sb ${skin === 'modern' ? 'on' : ''}" data-feature="${fidSkin}" data-does="Switch back to Modern Solvarium B1 table and Gantt look">Modern Solvarium</button>
    </div>
    <button type="button" class="btn ${showLineNums ? 'on' : ''}" data-feature="${fidAux}" data-does="Toggle spreadsheet line numbers column in Activity Table">Line #</button>
    <button type="button" class="btn ${showBaseline ? 'on' : ''}" data-feature="${fidAux}" data-does="Toggle thin gold baseline bar beneath each activity bar">Baseline</button>
    <button type="button" class="btn ${showLinks ? 'on' : ''}" data-feature="${fidAux}" data-does="Toggle orthogonal relationship arrows on Gantt chart">Links</button>
    <button type="button" class="btn ${showSpotlight ? 'on' : ''}" data-feature="${fidAux}" data-does="Toggle Progress Spotlight window after Data Date">Spotlight</button>
    <span class="pill acc" style="margin-left:auto">DD ${esc(SAMPLE_PROJECT.dataDateDisplay)}</span>
  </div>`;
}

function renderClassicTable(rows, {
  width = 560,
  showLineNums = false,
  editId = null,
  multiIds = [],
  showCost = false,
  labelMode = 'name',
  collapsedLevels = [],
  highlightBandHeader = false,
} = {}) {
  const visibleRows = rows.filter((r) => !(r.kind === 'wbs' && collapsedLevels.includes(r.level)) && !(r.kind !== 'wbs' && collapsedLevels.includes(3) && r.wbs.startsWith('1.1.2.1')));
  const thLine = showLineNums ? `<div class="p6c-th num" style="width:30px">#</div>` : '';
  const thCost = showCost ? `<div class="p6c-th num" style="width:74px">Budg Cost</div>` : '';
  const head = `<div class="p6c-thead">
    ${thLine}
    <div class="p6c-th" style="width:70px">Act ID</div>
    <div class="p6c-th grow">Activity Name</div>
    <div class="p6c-th num" style="width:44px">Orig</div>
    <div class="p6c-th num" style="width:44px">Rem</div>
    <div class="p6c-th num" style="width:76px">Start</div>
    <div class="p6c-th num" style="width:76px">Finish</div>
    <div class="p6c-th num" style="width:40px">TF</div>
    ${thCost}
  </div>`;

  const body = visibleRows.map((r) => {
    if (r.kind === 'wbs') {
      const glyph = collapsedLevels.includes(r.level + 1) ? '+' : '-';
      const indent = r.level * 12;
      const lbl = labelMode === 'code' ? r.code : labelMode === 'both' ? `${r.code}  ${r.name}` : r.name;
      const tdLine = showLineNums ? `<div class="p6c-td num" style="width:30px"></div>` : '';
      const tdCost = showCost ? `<div class="p6c-td num" style="width:74px">${esc(r.cost)}</div>` : '';
      return `<div class="p6c-row wbs-${r.level}">
        ${tdLine}
        <div class="p6c-td mono" style="width:70px">${esc(r.code)}</div>
        <div class="p6c-td grow" style="padding-left:${6 + indent}px"><span class="p6c-tree">${glyph}</span><span>${esc(lbl)}</span></div>
        <div class="p6c-td num" style="width:44px">${esc(r.origDur)}</div>
        <div class="p6c-td num" style="width:44px">${esc(r.remDur)}</div>
        <div class="p6c-td num" style="width:76px">${esc(r.start)}</div>
        <div class="p6c-td num" style="width:76px">${esc(r.finish)}</div>
        <div class="p6c-td num" style="width:40px">${esc(r.tf)}</div>
        ${tdCost}
      </div>`;
    }
    const isSel = r.selected || multiIds.includes(r.id);
    const isEdit = editId === r.id;
    const rowCls = isSel ? (multiIds.length > 1 ? 'p6c-row multi' : 'p6c-row sel') : 'p6c-row';
    const tdLine = showLineNums ? `<div class="p6c-td num" style="width:30px">${r.rowNum || ''}</div>` : '';
    const tdCost = showCost ? `<div class="p6c-td num" style="width:74px">${esc(r.cost)}</div>` : '';
    return `<div class="${rowCls}">
      ${tdLine}
      <div class="p6c-td mono" style="width:70px">${esc(r.id)}</div>
      <div class="p6c-td grow" style="padding-left:22px">${esc(r.name)}</div>
      <div class="p6c-td num" style="width:44px">${esc(r.origDur)}</div>
      <div class="p6c-td num ${isEdit ? 'editing' : ''}" style="width:44px">${isEdit ? '5d|' : esc(r.remDur)}</div>
      <div class="p6c-td num" style="width:76px">${esc(r.start)}</div>
      <div class="p6c-td num" style="width:76px">${esc(r.finish)}</div>
      <div class="p6c-td num" style="width:40px">${esc(r.tf)}</div>
      ${tdCost}
    </div>`;
  }).join('');

  return `<div class="p6c-tbl-pane" style="width:${width}px">${highlightBandHeader ? `<div class="new" data-feature="PCC02"><span class="newtag">NEW · PCC02 · BEVEL HEADER</span>${head}</div>` : head}${body}</div>`;
}

function renderClassicGantt(rows, {
  showBaseline = true,
  showLinks = true,
  showSpotlight = false,
  bandTint = true,
  collapsedLevels = [],
} = {}) {
  const visibleRows = rows.filter((r) => !(r.kind === 'wbs' && collapsedLevels.includes(r.level)) && !(r.kind !== 'wbs' && collapsedLevels.includes(3) && r.wbs.startsWith('1.1.2.1')));
  const ts = `<div class="p6c-ts">
    <div class="p6c-ts-maj">${SAMPLE_TIMESCALE.major.map((m) => `<span style="width:${m.widthPct}%">${esc(m.label)}</span>`).join('')}</div>
    <div class="p6c-ts-min">${SAMPLE_TIMESCALE.minor.map((d) => `<span>${esc(d)}</span>`).join('')}</div>
  </div>`;

  const wknds = SAMPLE_TIMESCALE.weekends.map((x) => `<div class="p6c-wknd" style="left:${x}%"></div>`).join('');
  const spot = showSpotlight ? `<div class="p6c-spot" style="left:${SAMPLE_PROJECT.dataDatePct}%;width:16%"></div>` : '';
  const ddLine = `<div class="p6c-dd" style="left:${SAMPLE_PROJECT.dataDatePct}%"></div>`;

  // Orthogonal FS relationship lines (SVG over 24px rows)
  const totalH = visibleRows.length * 24;
  const linksSvg = showLinks && visibleRows.length >= 10 ? `<svg class="p6c-svg" viewBox="0 0 480 ${totalH}" preserveAspectRatio="none">
    <defs>
      <marker id="arr-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L8,4 L0,7 Z" fill="#1E3A5F"/></marker>
      <marker id="arr-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L8,4 L0,7 Z" fill="#C81E1E"/></marker>
    </defs>
    <polyline points="106,56 115,56 115,104 115,104" fill="none" stroke="#1E3A5F" stroke-width="1.3" marker-end="url(#arr-b)"/>
    <polyline points="298,104 306,104 306,184 302,184 302,200" fill="none" stroke="#C81E1E" stroke-width="1.5" marker-end="url(#arr-r)"/>
    <polyline points="346,200 354,200 354,224 350,224" fill="none" stroke="#C81E1E" stroke-width="1.5" marker-end="url(#arr-r)"/>
    <polyline points="422,224 434,224 434,274" fill="none" stroke="#C81E1E" stroke-width="1.5" marker-end="url(#arr-r)"/>
    <polyline points="278,128 312,128 312,248" fill="none" stroke="#1E3A5F" stroke-width="1.3" marker-end="url(#arr-b)"/>
  </svg>` : '';

  const gRows = visibleRows.map((r) => {
    if (r.kind === 'wbs') {
      const tintCls = bandTint ? ` tint-${r.level}` : '';
      return `<div class="p6c-grow${tintCls}">
        <div class="p6c-wbs-bar" style="left:${r.xStart}%;width:${Math.max(4, r.xEnd - r.xStart)}%"></div>
      </div>`;
    }
    if (r.kind === 'mile') {
      return `<div class="p6c-grow">
        <div class="p6c-mile" style="left:${r.xStart}%"></div>
        ${showBaseline ? `<div class="p6c-bl" style="left:${r.xBlStart}%;width:1.4%"></div>` : ''}
      </div>`;
    }
    let bars = '';
    if (r.status === 'complete') {
      bars = `<div class="p6c-bar act" style="left:${r.xStart}%;width:${Math.max(3, r.xEnd - r.xStart)}%"></div>`;
    } else if (r.status === 'in_progress') {
      const actW = Math.max(2, r.xActEnd - r.xStart);
      const remW = Math.max(2, r.xEnd - r.xActEnd);
      const remCls = r.critical ? 'crit' : 'rem';
      bars = `<div class="p6c-bar act" style="left:${r.xStart}%;width:${actW}%"></div><div class="p6c-bar ${remCls}" style="left:${r.xActEnd}%;width:${remW}%"></div>`;
    } else {
      const remCls = r.critical ? 'crit' : 'rem';
      bars = `<div class="p6c-bar ${remCls}" style="left:${r.xStart}%;width:${Math.max(3, r.xEnd - r.xStart)}%"></div>`;
    }
    const bl = showBaseline ? `<div class="p6c-bl" style="left:${r.xBlStart}%;width:${Math.max(2, r.xBlEnd - r.xBlStart)}%"></div>` : '';
    return `<div class="p6c-grow${r.selected ? ' sel' : ''}">${bars}${bl}</div>`;
  }).join('');

  return `<div class="p6c-gantt-pane">${ts}<div class="p6c-gbody">${wknds}${spot}${linksSvg}${gRows}${ddLine}</div></div>`;
}

function renderDockedBottomPane(activeTab = 'Status') {
  const tabs = ['General', 'Status', 'Resources', 'Relationships', 'Predecessors', 'Successors', 'Trace Logic', 'Usage Profile'];
  return `<div class="p6c-bp">
    <div class="p6c-bp-tabs">
      ${tabs.map((t) => `<button type="button" class="p6c-bp-tab ${t === activeTab ? 'on' : ''}" data-feature="PCC23" data-does="Switch docked P6BP bottom pane tab to ${t}">${esc(t)}</button>`).join('')}
    </div>
    <div class="p6c-bp-body">
      <div class="p6c-kv"><span>Selected Activity</span><b>MT-1020 · 24-in Spool Prefab</b></div>
      <div class="p6c-kv"><span>Duration (Orig / Rem)</span><b>18d / 6d (67% Phys)</b></div>
      <div class="p6c-kv"><span>Dates (Actual S / Early F)</span><b>26-Oct-26 A / 24-Nov-26</b></div>
      <div class="p6c-kv"><span>Float / Criticality</span><b>TF -5d · FF 0d · Critical</b></div>
    </div>
  </div>`;
}

export const BOARDS = [
  // =========================================================================
  // BOARD 1: P6C-01 Classic P6 Activity Table
  // =========================================================================
  {
    code: 'P6C-01',
    file: 'P6C-01-classic-table.dc.html',
    screen: 'F07',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'CLASSIC P6 ACTIVITY TABLE',
    title: 'Classic P6 Activity Table — 1px Gridlines, Bevel Headers & 24px Density',
    extendsText: 'F07 Gantt Activity Table (app/src/views/GanttTab.jsx, app/src/state/ganttView.js)',
    livesIn: 'app/src/design/b1-screens.css, app/src/workspace/p6mode/p6mode.css, app/src/views/GanttTab.jsx',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Modern Solvarium B1 Gantt table with 28px airy rows, borderless vertical columns, and neutral grey headers.',
    mustShow: [
      '[PCC01] Dense 1px crisp horizontal and vertical spreadsheet cell gridlines (--p6c-grid-line).',
      '[PCC02] Flat grey/slate bevelled column header row (36px exact, 13.10:1 AAA) matching 2-tier timescale height.',
      '[PCC03] Compact 24px exact row height with monospace/tabular-nums alignment for ID, durations, dates, and TF.',
      '[PCC04] Crisp full-row selection highlight (--p6c-sel-bg / --p6c-sel-ink, 12.09:1 AAA) plus multi-row range select.',
      '[PCC05] Inset inline cell editing (Enter/F2/double-click) and Fill Down (Ctrl+E) without shifting 24px row height.',
      '[PCC06] Sticky frozen Activity ID column, optional line numbers, and zero removal of existing columns.',
    ],
    motion: [
      ['Row Selection', 'Instant background swap (0ms) for spreadsheet responsiveness; 100ms focus ring fade.'],
      ['Column Resize', '1px vertical guide tracks pointer live; double-click splitter auto-fits longest name.'],
      ['Inline Edit', 'Inset 2px blue focus box opens in place without reflowing adjacent 24px rows.'],
    ],
    stories: [
      {
        id: 'PCC01', prdId: 'P6C-01', status: 'new',
        summary: 'Dense 1px horizontal and vertical spreadsheet gridlines across every Activity Table cell.',
        location: 'app/src/design/b1-screens.css & app/src/views/GanttTab.jsx (scoped under [data-p6-skin="classic"])',
        does: 'Renders 1px solid var(--p6c-grid-line) right and bottom borders on every activity cell with box-sizing border-box so cell widths stay exact.',
        blockedBy: 'PCC24',
        accept: 'Every cell shows crisp 1px horizontal and vertical gridlines with 0px horizontal overflow.',
      },
      {
        id: 'PCC02', prdId: 'P6C-02', status: 'new',
        summary: 'Classic flat slate bevelled column header row (36px height) with resize grips and sort arrows.',
        location: 'app/src/views/GanttTab.jsx table header + app/src/design/b1-screens.css',
        does: 'Applies --p6c-hdr-bg fill, inset 1px highlight (--p6c-hdr-hi), 1px bottom/right edge (--p6c-hdr-lo), and 36px height locked to the 2-tier Gantt timescale.',
        blockedBy: 'PCC24',
        accept: 'Header height equals 36px and text contrast meets 13.10:1 AAA.',
      },
      {
        id: 'PCC03', prdId: 'P6C-03', status: 'new',
        summary: 'Compact 24px exact row height with tabular-nums/monospace alignment for ID, durations, dates, and TF.',
        location: 'app/src/state/ganttView.js (gtRowH) & app/src/views/GanttTab.jsx',
        does: 'Locks Classic P6 activity and WBS row height to 24px and right-aligns numeric/date columns with font-variant-numeric tabular-nums.',
        blockedBy: 'PCC20',
        accept: 'Measured height of every visible activity row is exactly 24px.',
      },
      {
        id: 'PCC04', prdId: 'P6C-04', status: 'partial',
        summary: 'Crisp full-row selection highlight (--p6c-sel-bg) with active cell ring and Shift/Ctrl multi-select.',
        exists: 'Single and multi-row selection state exists in app/src/state/ganttView.js.',
        missing: 'Classic P6 high-contrast full-row --p6c-sel-bg highlight and active-cell inset ring.',
        location: 'app/src/views/GanttTab.jsx row renderer + b1-screens.css',
        does: 'Paints selected row cells in --p6c-sel-bg (#D2E4F8) with --p6c-sel-ink (#0F2342) and preserves multi-row Shift/Ctrl highlight.',
        blockedBy: 'PCC24',
        accept: 'Selected row achieves 12.09:1 AAA contrast and highlights both table and Gantt row.',
      },
      {
        id: 'PCC05', prdId: 'P6C-05', status: 'partial',
        summary: 'Inset inline cell editing (Enter/F2/double-click) and Fill Down (Ctrl+E) with zero row-height shift.',
        exists: 'Inline editing and Fill Down exist in GanttTab.jsx and p6mode/actionsEdit.js.',
        missing: 'Zero-reflow 24px inset input styling matching the Classic P6 spreadsheet border.',
        location: 'app/src/views/GanttTab.jsx cell editor',
        does: 'Opens inset input inside the 24px cell with 2px --p6c-sel-ring outline; Enter commits and moves down, Esc cancels.',
        blockedBy: 'PCC03',
        accept: 'Opening inline edit keeps row height at 24px with 0px vertical jitter.',
      },
      {
        id: 'PCC06', prdId: 'P6C-06', status: 'built',
        summary: 'Sticky frozen Activity ID column, optional line numbers, and full preservation of existing P6/Spider columns.',
      },
    ],
    where: [
      ['Primary Screen', 'F07 Gantt Activity Table (app/src/views/GanttTab.jsx)'],
      ['State & Layout', 'app/src/state/ganttView.js, app/src/analysis/gantt/settings.js'],
      ['Tokens & CSS', 'app/src/styles.css (--p6c-*), app/src/design/b1-screens.css'],
      ['Sample Data', 'docs/design/p6-classic-gantt-canvas/sample-p6-classic.js'],
    ],
    notesHtml: `<div class="note"><b>Double-click or press F2:</b> opens inset 24px cell editor without shifting surrounding spreadsheet rows.</div>
      <div class="note pn"><b>Exists / Missing (PCC04, PCC05):</b> selection and inline edit logic already exist in GanttTab.jsx; Classic P6 adds full-row #D2E4F8 highlight and zero-jitter 24px inset input chrome.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Open P6 Mode on MRTI-U14 (today Modern Solvarium table)',
        data: 'sample-p6-classic.js -> MRTI-U14 (Before screenshot)',
      },
      {
        id: 'after', label: 'After — Classic Grid',
        entry: 'Open P6 Mode on MRTI-U14 (Classic P6 skin active by default)',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS (MT-1020 selected)',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC06', fidAux: 'PCC06' })}
          <div class="p6c-split">
            <div class="new" data-feature="PCC01" style="display:flex;flex-direction:column">
              <span class="newtag">NEW · PCC01 · 1PX SPREADSHEET GRID</span>
              ${renderClassicTable(SAMPLE_ROWS, { width: 590, highlightBandHeader: true })}
            </div>
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: true })}
          </div>
          <div class="pad">
            <div class="grid2">
              <div class="panel new" data-feature="PCC03">
                <span class="newtag">NEW · PCC03 · 24PX ROW DENSITY</span>
                <div class="lbl">Compact Spreadsheet Metrics</div>
                <div class="muted-desc">Row height locked to <b>24px</b> (vs 28px Modern B1), showing 17% more activities per viewport with crisp tabular-nums alignment.</div>
              </div>
              <div class="panel part" data-feature="PCC04">
                <span class="parttag">PARTIAL · PCC04 · SELECTION HIGHLIGHT</span>
                <div class="lbl">Full-Row Selection Token</div>
                <div class="muted-desc">Row <b>MT-1020</b> highlighted in <code>--p6c-sel-bg</code> (#D2E4F8) / <code>--p6c-sel-ink</code> (#0F2342, 12.09:1 AAA).</div>
              </div>
            </div>
          </div>`,
      },
      {
        id: 'edit', label: 'Inline Edit & Fill Down',
        entry: 'Double-click Remaining Duration cell on MT-1020 or press F2',
        data: 'sample-p6-classic.js -> MT-1020 (editing Rem Dur)',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC06', fidAux: 'PCC06' })}
          <div class="p6c-split">
            <div class="part" data-feature="PCC05" style="display:flex;flex-direction:column">
              <span class="parttag">PARTIAL · PCC05 · ZERO-JITTER INLINE EDIT</span>
              ${renderClassicTable(SAMPLE_ROWS, { width: 590, editId: 'MT-1020' })}
            </div>
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: false })}
          </div>`,
      },
      {
        id: 'multi', label: 'Multi-Select & Line #s',
        entry: 'Click Line # toolbar button, then Shift-click MT-1020 through MT-1050',
        data: 'sample-p6-classic.js -> MT-1020..MT-1050 with row numbers',
        bodyHtml: `${renderToolbar({ skin: 'classic', showLineNums: true, fidSkin: 'PCC06', fidAux: 'PCC06' })}
          <div class="p6c-split">
            ${renderClassicTable(SAMPLE_ROWS, { width: 610, showLineNums: true, multiIds: ['MT-1020', 'MT-1030', 'MT-1050'] })}
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: true })}
          </div>`,
      },
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'Classic P6 dense spreadsheet activity table paired with synchronized Gantt chart.' },
      { img: 'ref-baseline.png', cap: 'Column header density, tabular numeric dates, and selection highlight reference.' },
      { img: 'ref-print-preview.png', cap: 'Classic crisp 1px horizontal and vertical gridlines for print and screen.' },
    ],
  },

  // =========================================================================
  // BOARD 2: P6C-02 Hierarchical Color-Coded WBS Bands
  // =========================================================================
  {
    code: 'P6C-02',
    file: 'P6C-02-classic-wbs-bands.dc.html',
    screen: 'F07',
    waveClass: 'w2',
    waveLabel: 'WAVE 2',
    eyebrow: 'HIERARCHICAL WBS SUMMARY BANDS',
    title: 'Classic P6 WBS Summary Bands — L0–L4 Color Hierarchy & Tree Boxes',
    extendsText: 'Group & Sort Band Tree (app/src/analysis/gantt/groupSort.js, app/src/views/GanttTab.jsx)',
    livesIn: 'app/src/analysis/gantt/groupSort.js, app/src/styles.css, app/src/design/b1-screens.css',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Neutral grey WBS rows (or uncalibrated legacy bright bands) without Classic P6 L0-L4 WCAG AAA hierarchy.',
    mustShow: [
      '[PCC07] Five-tier WCAG AAA WBS color bands: L0 navy (#1B3B6F), L1 steel blue (#2E5B88), L2 cyan (#D6EEF8), L3 mint (#D9F2E1), L4 cream (#FCF3C6).',
      '[PCC08] Classic 12x12 boxed minus/plus tree expand/collapse toggles with keyboard Left/Right and Collapse To.',
      '[PCC09] Rolled-up band summary totals (Orig, Rem, Start, Finish, TF, Budgeted Cost) aligned in columns.',
      '[PCC10] Band label modes (Name, Code, Code + Name) and per-level indentation via Group and Sort.',
      '[PCC11] Optional horizontal WBS band tint continuation across the Gantt chart aligned 1:1 with table rows.',
      '[PCC12] Band palette selector: Classic P6 (default in Classic skin), High-Contrast P6, and Pastel.',
    ],
    motion: [
      ['Expand / Collapse', 'Instant tree toggle (0ms) with boxed glyph swap (- / +) and live Gantt bracket update.'],
      ['Palette Switch', 'Color band CSS variables transition smoothly in 120ms (0ms under reduced motion).'],
    ],
    stories: [
      {
        id: 'PCC07', prdId: 'P6C-07', status: 'new',
        summary: 'Five-tier WCAG AAA hierarchical WBS summary bands (L0 navy, L1 steel blue, L2 cyan, L3 mint, L4 cream).',
        location: 'app/src/analysis/gantt/groupSort.js (P6_CLASSIC_BANDS) & app/src/styles.css (--p6c-wbs-l0..l4)',
        does: 'Maps WBS depth 0..4 to verified WCAG AAA background/foreground tokens (>= 7.08:1) with bold text; depths 5+ cycle L4.',
        blockedBy: 'PCC24',
        accept: 'All five WBS levels render distinct classic bands with measured WCAG contrast >= 7.0:1.',
      },
      {
        id: 'PCC08', prdId: 'P6C-08', status: 'new',
        summary: 'Classic 12x12 boxed minus/plus tree expand/collapse glyphs with keyboard Left/Right support.',
        location: 'app/src/views/GanttTab.jsx WBS band row + b1-screens.css (.p6c-tree)',
        does: 'Renders a crisp white-filled 12x12 bordered square with - or + glyph so it reads clearly on both dark L0/L1 and light L2-L4 bands.',
        blockedBy: 'PCC07',
        accept: 'Clicking a box or pressing Left/Right collapses/expands child rows and updates Gantt bracket bars.',
      },
      {
        id: 'PCC09', prdId: 'P6C-09', status: 'built',
        summary: 'Rolled-up WBS band summary totals (durations, dates, TF, cost) aligned in matching table columns.',
      },
      {
        id: 'PCC10', prdId: 'P6C-10', status: 'built',
        summary: 'WBS band label display modes (Name, Code, Code + Name), indentation, and Group & Sort options.',
      },
      {
        id: 'PCC11', prdId: 'P6C-11', status: 'partial',
        summary: 'Horizontal WBS band tint continuation across the Gantt chart row aligned 1:1 with table bands.',
        exists: 'GanttTab.jsx applies r.band.bg + "2E" alpha tint when bandColors is enabled.',
        missing: 'Classic P6 tuned low-opacity tint tokens so black WBS bracket bars and weekend shading stay crisp.',
        location: 'app/src/views/GanttTab.jsx chart band cell + b1-screens.css',
        does: 'Applies subtle level-matched tint across Gantt band rows without washing out black WBS brackets or Data Date line.',
        blockedBy: 'PCC07',
        accept: 'WBS bracket bar keeps >= 10:1 contrast over every Gantt band tint level.',
      },
      {
        id: 'PCC12', prdId: 'P6C-12', status: 'partial',
        summary: 'Band palette selector adding Classic P6 default alongside existing High-Contrast P6 and Pastel.',
        exists: 'groupSort.js supports bandPalette "p6" and "pastel" (P6_BANDS, P6_PASTEL).',
        missing: '"classic" palette entry in groupSort.js and automatic default when p6Skin === "classic".',
        location: 'app/src/analysis/gantt/groupSort.js & Gantt Group and Sort dialog',
        does: 'Adds P6_CLASSIC_BANDS as bandPalette "classic" and selects it by default when Classic P6 skin is active.',
        blockedBy: 'PCC07',
        accept: 'Users can switch between Classic P6, High-Contrast P6, and Pastel in Group and Sort.',
      },
    ],
    where: [
      ['Band Logic', 'app/src/analysis/gantt/groupSort.js (P6_CLASSIC_BANDS, bandColor)'],
      ['Table & Gantt Rows', 'app/src/views/GanttTab.jsx, app/src/state/ganttView.js'],
      ['Tokens', 'app/src/styles.css (--p6c-wbs-l0-bg .. --p6c-wbs-l4-ink)'],
    ],
    notesHtml: `<div class="note"><b>Click any [-] / [+] box:</b> collapses or expands that WBS branch and rolls up the black Gantt summary bracket bar.</div>
      <div class="note pn"><b>Exists / Missing (PCC11, PCC12):</b> bandColor() and Gantt band tint exist; Classic P6 adds the WCAG AAA L0-L4 palette as default and tunes Gantt tint opacity.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Open P6 Mode on MRTI-U14 before Classic WBS bands',
        data: 'sample-p6-classic.js -> MRTI-U14 (Before screenshot)',
      },
      {
        id: 'after', label: 'After — L0–L4 Bands',
        entry: 'Open P6 Mode on MRTI-U14 with Classic P6 skin active',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS (all 5 WBS levels expanded)',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC12', fidAux: 'PCC08' })}
          <div class="p6c-split">
            <div class="new" data-feature="PCC07" style="display:flex;flex-direction:column">
              <span class="newtag">NEW · PCC07 · L0-L4 WCAG AAA WBS BANDS</span>
              ${renderClassicTable(SAMPLE_ROWS, { width: 630, showCost: true, labelMode: 'both' })}
            </div>
            <div class="p6c-splitter"></div>
            <div class="part" data-feature="PCC11" style="flex:1;display:flex;flex-direction:column;min-width:0">
              <span class="parttag">PARTIAL · PCC11 · GANTT BAND TINT</span>
              ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: false, bandTint: true })}
            </div>
          </div>
          <div class="pad">
            <div class="panel new" data-feature="PCC08">
              <span class="newtag">NEW · PCC08 · BOXED TREE GLYPHS + CONTRAST</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                ${SAMPLE_BAND_PALETTES.map((p, i) => `<span class="swatch wbs-${i}">${esc(p.level)} · ${esc(p.ratio)}</span>`).join('')}
              </div>
            </div>
          </div>`,
      },
      {
        id: 'collapsed', label: 'Collapsed to Level 2',
        entry: 'Click View menu, Collapse To, select Level 2 (or click [-] on WBS 1.1.2.1)',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS collapsed at L3/L4',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC12', fidAux: 'PCC08' })}
          <div class="p6c-split">
            ${renderClassicTable(SAMPLE_ROWS, { width: 630, showCost: true, collapsedLevels: [3, 4] })}
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: false, bandTint: true, collapsedLevels: [3, 4] })}
          </div>`,
      },
      {
        id: 'palette', label: 'Group & Sort Palette',
        entry: 'Click View menu, Group and Sort, inspect Band Palette selector',
        data: 'sample-p6-classic.js -> SAMPLE_BAND_PALETTES',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC12', fidAux: 'PCC08' })}
          <div class="pad">
            <div class="panel part" data-feature="PCC12">
              <span class="parttag">PARTIAL · PCC12 · BAND PALETTE SELECTOR</span>
              <div class="lbl">Group &amp; Sort — Classic P6 Band Palette (Default in P6 Mode)</div>
              <div style="display:flex;gap:8px;align-items:center">
                <button type="button" class="btn pri" data-feature="PCC12" data-does="Select Classic P6 WCAG AAA WBS band palette">Classic P6 (Default)</button>
                <button type="button" class="btn" data-feature="PCC12" data-does="Select legacy High-Contrast P6 WBS band palette">High-Contrast P6</button>
                <button type="button" class="btn" data-feature="PCC12" data-does="Select Pastel WBS band palette">Pastel</button>
              </div>
              <table class="tbl">
                <thead><tr><th style="width:170px">WBS Level</th><th style="width:170px">CSS Token</th><th style="width:120px">Preview</th><th>WCAG Contrast</th></tr></thead>
                <tbody>
                  ${SAMPLE_BAND_PALETTES.map((p, i) => `<tr><td><b>${esc(p.level)}</b></td><td class="mono">${esc(p.token)}</td><td><span class="swatch wbs-${i}">Sample Band</span></td><td class="mono">${esc(p.ratio)}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>`,
      },
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'Classic P6 hierarchical WBS color bands distinguishing Project, Phase, and Work Package levels.' },
      { img: 'ref-leveled.png', cap: 'Rolled-up band summary dates and durations aligned directly above child activity rows.' },
      { img: 'ref-update-progress.png', cap: 'Boxed tree expand/collapse controls preserving hierarchy visibility during progress updates.' },
    ],
  },

  // =========================================================================
  // BOARD 3: P6C-03 Classic P6 Gantt Chart Bars, Milestones, Logic & Timescale
  // =========================================================================
  {
    code: 'P6C-03',
    file: 'P6C-03-classic-gantt-bars.dc.html',
    screen: 'F07',
    waveClass: 'w3',
    waveLabel: 'WAVE 3',
    eyebrow: 'CLASSIC P6 GANTT CHART',
    title: 'Classic P6 Gantt Chart — Bars, Gold Baseline, Brackets, Diamonds & Logic',
    extendsText: 'F07 Gantt Renderer (app/src/state/ganttView.js, app/src/views/GanttTab.jsx, app/src/workspace/logic/ganttPanes.js)',
    livesIn: 'app/src/workspace/logic/ganttPanes.js, app/src/state/ganttView.js, app/src/views/GanttTab.jsx',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Modern Solvarium steel-blue/orange rounded bars, muted beige baseline, and burnt-orange Data Date line.',
    mustShow: [
      '[PCC13] Green non-critical (#167A35), red critical (#C81E1E), and dark-blue actual (#1D4E89) split bars.',
      '[PCC14] Thin 4px yellow/gold baseline bar (#EAB308 fill, #8A6500 border) tucked 1px beneath each activity bar.',
      '[PCC15] Black WBS summary bracket bars (#171717, 5px beam + downward triangular end-caps).',
      '[PCC16] Solid black diamond milestones (#171717, 10x10 rotated 45deg) aligned to exact milestone tick.',
      '[PCC17] Sharp 90deg orthogonal dark-blue (#1E3A5F) and driving-red (#C81E1E) relationship arrows with arrowheads.',
      '[PCC18] Classic 2-tier timescale header (36px exact) with 1px tick gridlines and #EEF1F5 weekend shading.',
      '[PCC19] Crisp 2px solid blue Data Date line (#1D5BB8) with aligned Progress Spotlight, Progress Line & Curtains.',
    ],
    motion: [
      ['Link Hover', 'Hovered relationship arrow thickens from 1.3px to 2.2px and highlights predecessor/successor endpoints.'],
      ['Zoom / Pan', 'Timescale ticks, weekend bands, bars, and Data Date line stay pixel-locked during horizontal pan.'],
    ],
    stories: [
      {
        id: 'PCC13', prdId: 'P6C-13', status: 'new',
        summary: 'Classic P6 bar tokens: green remaining (#167A35), red critical (#C81E1E), dark-blue actual (#1D4E89) with split rendering.',
        location: 'app/src/workspace/logic/ganttPanes.js (PALETTE_P6_CLASSIC) & app/src/views/GanttTab.jsx',
        does: 'Draws sharp-cornered 11px classic bars: dark-blue left of Data Date for actuals, green (non-critical) or red (critical) right of Data Date for remaining.',
        blockedBy: 'PCC24',
        accept: 'All three bar colors pass WCAG >= 4.79:1 on both white paper and #EEF1F5 weekend shading.',
      },
      {
        id: 'PCC14', prdId: 'P6C-14', status: 'new',
        summary: 'Thin 4px yellow/gold baseline bar tucked directly beneath each activity bar with variance tooltip.',
        location: 'app/src/views/GanttTab.jsx baseline bar layer & app/src/styles.css',
        does: 'Renders a 4px #EAB308 bar with 1px #8A6500 border positioned 1px below the primary bar inside the 24px row.',
        blockedBy: 'PCC13',
        accept: 'Baseline bar sits cleanly at y=16..20px inside every 24px row with zero overlap onto the next row.',
      },
      {
        id: 'PCC15', prdId: 'P6C-15', status: 'new',
        summary: 'Black WBS summary bracket bars (5px beam + downward triangular end-caps) on every WBS row.',
        location: 'app/src/views/GanttTab.jsx WBS summary bar renderer',
        does: 'Draws a crisp #171717 5px horizontal beam with downward 5px triangular caps at earliest child start and latest child finish.',
        blockedBy: 'PCC07',
        accept: 'Every WBS row displays black bracket bars with visible downward end-caps.',
      },
      {
        id: 'PCC16', prdId: 'P6C-16', status: 'partial',
        summary: 'Solid black diamond milestones (#171717) aligned cleanly to milestone date ticks.',
        exists: 'Milestone diamond rendering exists in GanttTab.jsx.',
        missing: 'Classic P6 solid #171717 diamond token and crisp gold baseline tick underneath.',
        location: 'app/src/views/GanttTab.jsx milestone glyph',
        does: 'Renders 10x10 rotated #171717 diamond centered on the milestone date with optional right-aligned label.',
        blockedBy: 'PCC24',
        accept: 'MT-1070 renders as a solid black diamond centered on 10-Dec-26.',
      },
      {
        id: 'PCC17', prdId: 'P6C-17', status: 'partial',
        summary: 'Sharp orthogonal dark-blue (#1E3A5F) and critical red (#C81E1E) relationship arrows with arrowheads.',
        exists: 'Orthogonal linkStyle "p6" path router exists in app/src/analysis/gantt/linkPath.js.',
        missing: 'Automatic linkStyle "p6" default in Classic P6 skin with classic #1E3A5F / #C81E1E stroke tokens.',
        location: 'app/src/state/ganttView.js & app/src/views/GanttTab.jsx link SVG',
        does: 'Defaults to sharp 90deg orthogonal links in Classic P6 skin, painting driving links in #C81E1E and non-driving in #1E3A5F.',
        blockedBy: 'PCC20',
        accept: 'All FS/SS/FF/SF links render crisp 90deg orthogonal segments with triangular arrowheads.',
      },
      {
        id: 'PCC18', prdId: 'P6C-18', status: 'new',
        summary: 'Classic 2-tier timescale header (36px) with 1px vertical tick gridlines and #EEF1F5 weekend shading.',
        location: 'app/src/views/GanttTab.jsx timescale header + b1-screens.css',
        does: 'Renders bevelled 18px major + 18px minor timescale rows (total 36px matching table header) and subtle #EEF1F5 weekend bands.',
        blockedBy: 'PCC02',
        accept: 'Timescale header height equals 36px and aligns pixel-for-pixel with table header bottom border.',
      },
      {
        id: 'PCC19', prdId: 'P6C-19', status: 'partial',
        summary: 'Crisp 2px solid blue vertical Data Date line (#1D5BB8) plus aligned Spotlight, Progress Line & Curtains.',
        exists: 'Data Date line, Progress Spotlight, Progress Line, and Curtains exist in GanttTab.jsx.',
        missing: 'Classic P6 #1D5BB8 blue Data Date line token default (replacing burnt orange in Classic P6 skin).',
        location: 'app/src/workspace/logic/ganttPanes.js & app/src/views/GanttTab.jsx',
        does: 'Draws a continuous 2px #1D5BB8 vertical line at Data Date while keeping Spotlight, Progress Line, and Curtains cleanly layered.',
        blockedBy: 'PCC24',
        accept: 'Data Date line renders 2px solid #1D5BB8 (6.48:1 AA) spanning full chart height.',
      },
    ],
    where: [
      ['Palette & Lines', 'app/src/workspace/logic/ganttPanes.js (PALETTE_P6_CLASSIC, LINE_P6_CLASSIC)'],
      ['Gantt Renderer', 'app/src/views/GanttTab.jsx, app/src/state/ganttView.js'],
      ['Link Router', 'app/src/analysis/gantt/linkPath.js'],
    ],
    notesHtml: `<div class="note"><b>Hover any bar or arrow:</b> displays baseline variance, float, and driving relationship details without cluttering the 24px row.</div>
      <div class="note pn"><b>Exists / Missing (PCC16, PCC17, PCC19):</b> diamond milestones, orthogonal P6 link router, and Data Date line exist; Classic P6 wires classic #171717 / #1E3A5F / #1D5BB8 tokens as P6 Mode defaults.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Open P6 Mode Gantt before Classic P6 bar palette',
        data: 'sample-p6-classic.js -> MRTI-U14 (Before screenshot)',
      },
      {
        id: 'after', label: 'After — Classic Bars & Logic',
        entry: 'Open P6 Mode Gantt with Classic P6 skin, Links, and Baseline enabled',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS (actual/rem split, critical, links, DD)',
        bodyHtml: `${renderToolbar({ skin: 'classic', showBaseline: true, showLinks: true, fidSkin: 'PCC13', fidAux: 'PCC17' })}
          <div class="p6c-split">
            ${renderClassicTable(SAMPLE_ROWS, { width: 420 })}
            <div class="p6c-splitter"></div>
            <div class="new" data-feature="PCC13" style="flex:1;display:flex;flex-direction:column;min-width:0">
              <span class="newtag">NEW · PCC13 · GREEN / RED / DARK-BLUE BARS + LOGIC</span>
              ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: true, bandTint: true })}
            </div>
          </div>
          <div class="pad">
            <div class="grid4">
              <div class="kpi new" data-feature="PCC14"><span class="newtag">NEW · PCC14 · GOLD BASELINE</span><span>Baseline Bar</span><b>4px #EAB308</b><small>1px #8A6500 edge (5.33:1)</small></div>
              <div class="kpi new" data-feature="PCC15"><span class="newtag">NEW · PCC15 · WBS BRACKET</span><span>WBS Summary</span><b>5px #171717</b><small>Downward triangular caps</small></div>
              <div class="kpi part" data-feature="PCC16"><span class="parttag">PARTIAL · PCC16 · DIAMOND</span><span>Milestone</span><b>10x10 #171717</b><small>Centered on date tick</small></div>
              <div class="kpi part" data-feature="PCC17"><span class="parttag">PARTIAL · PCC17 · ORTHO LINKS</span><span>Logic Arrows</span><b>#1E3A5F / #C81E1E</b><small>90deg orthogonal + heads</small></div>
            </div>
          </div>`,
      },
      {
        id: 'baseline', label: 'Baseline & Milestones',
        entry: 'Toggle Links off and inspect Gold Baseline bars & Black Diamond milestones',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS (links off, baseline emphasized)',
        bodyHtml: `${renderToolbar({ skin: 'classic', showBaseline: true, showLinks: false, fidSkin: 'PCC13', fidAux: 'PCC14' })}
          <div class="p6c-split">
            ${renderClassicTable(SAMPLE_ROWS, { width: 420 })}
            <div class="p6c-splitter"></div>
            <div class="new" data-feature="PCC18" style="flex:1;display:flex;flex-direction:column;min-width:0">
              <span class="newtag">NEW · PCC18 · 2-TIER TIMESCALE + WEEKEND SHADING</span>
              ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: false, bandTint: false })}
            </div>
          </div>`,
      },
      {
        id: 'spotlight', label: 'Spotlight & DD Line',
        entry: 'Click Spotlight toolbar button to highlight 2-week update window after blue Data Date line',
        data: 'sample-p6-classic.js -> DD 16-Nov-26 + 2W Progress Spotlight',
        bodyHtml: `${renderToolbar({ skin: 'classic', showBaseline: true, showLinks: true, showSpotlight: true, fidSkin: 'PCC13', fidAux: 'PCC19' })}
          <div class="p6c-split">
            ${renderClassicTable(SAMPLE_ROWS, { width: 420 })}
            <div class="p6c-splitter"></div>
            <div class="part" data-feature="PCC19" style="flex:1;display:flex;flex-direction:column;min-width:0">
              <span class="parttag">PARTIAL · PCC19 · BLUE DD LINE + SPOTLIGHT</span>
              ${renderClassicGantt(SAMPLE_ROWS, { showBaseline: true, showLinks: true, showSpotlight: true, bandTint: true })}
            </div>
          </div>`,
      },
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'Classic P6 green remaining, red critical, dark-blue actual bars, and black WBS brackets.' },
      { img: 'ref-baseline.png', cap: 'Thin yellow/gold baseline bar tucked cleanly beneath every primary activity bar.' },
      { img: 'ref-trace-logic.png', cap: 'Sharp 90-degree orthogonal relationship arrows with arrowheads and blue Data Date line.' },
    ],
  },

  // =========================================================================
  // BOARD 4: P6C-04 P6 Skin Toggle, 1px Splitter & Docked P6BP Harmony
  // =========================================================================
  {
    code: 'P6C-04',
    file: 'P6C-04-p6-skin-toggle.dc.html',
    screen: 'F07',
    waveClass: 'w1',
    waveLabel: 'WAVE 1-2',
    eyebrow: 'P6 SKIN TOGGLE & LAYOUT SYNC',
    title: 'Classic P6 vs Modern Solvarium Toggle, 1px Splitter & Docked P6BP Harmony',
    extendsText: 'F07 Gantt Shell + P6BP Docked Bottom Panes + P6 Mode View Menu',
    livesIn: 'app/src/analysis/gantt/settings.js, app/src/workspace/p6mode/menu.js, app/src/views/GanttTab.jsx, app/src/styles.css',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Single Modern Solvarium look with no Classic P6 skin toggle and wider modern splitter/bottom-pane styling.',
    mustShow: [
      '[PCC20] Clean Classic P6 vs Modern Solvarium toggle in Gantt toolbar and P6 View menu (default Classic P6 in P6 Mode).',
      '[PCC21] Strict mode isolation: Standard, Spider, and Simple modes stay 100% Modern Solvarium with zero leakage.',
      '[PCC22] Crisp 1px vertical splitter with 1:1 pixel-synchronized 24px row heights across scroll and zoom.',
      '[PCC23] Classic P6 bottom details panel (P6BP) 1px top splitter and flat classic tab strip keeping all 16 tabs & 4 pane views.',
      '[PCC24] 100% CSS semantic tokens (--p6c-*) in app/src/styles.css :root passing npm run test:design-tokens with 0 raw hex.',
    ],
    motion: [
      ['Skin Switch', 'Toggling Classic P6 / Modern Solvarium updates data-p6-skin attribute immediately with zero unmount or scroll loss.'],
      ['Splitter Drag', '1px vertical splitter tracks pointer at 60fps; double-click auto-fits activity name column.'],
    ],
    stories: [
      {
        id: 'PCC20', prdId: 'P6C-20', status: 'new',
        summary: 'Clean Classic P6 vs Modern Solvarium skin toggle (default Classic P6 in P6 Mode), persisted in gantt.p6Skin.',
        location: 'app/src/analysis/gantt/settings.js (p6Skin), GanttTab.jsx toolbar, p6mode/menu.js (View > Table & Gantt Style)',
        does: 'Defaults gantt.p6Skin to "classic" when active workspace mode is P6; clicking the toggle switches cleanly to "modern" and saves in layout settings.',
        blockedBy: 'PCC24',
        accept: 'P6 Mode opens in Classic P6; toggling to Modern Solvarium restores Modern B1 immediately and persists across reload.',
      },
      {
        id: 'PCC21', prdId: 'P6C-21', status: 'new',
        summary: 'Strict mode isolation: Standard, Spider, and Simple modes remain 100% untouched.',
        location: 'app/src/design/b1-screens.css & app/src/views/GanttTab.jsx',
        does: 'Scopes all Classic P6 CSS rules under html[data-mode="p6"][data-p6-skin="classic"] so Standard, Spider, and Simple modes never see --p6c-* overrides.',
        blockedBy: 'PCC20',
        accept: 'Switching from P6 Mode to Standard/Spider/Simple immediately restores Modern Solvarium B1 styling.',
      },
      {
        id: 'PCC22', prdId: 'P6C-22', status: 'partial',
        summary: 'Crisp 1px vertical splitter between Table and Gantt enforcing 1:1 pixel-synchronized 24px row heights.',
        exists: 'Draggable table/Gantt splitter and synchronized scroll exist in GanttTab.jsx.',
        missing: '1px classic splitter hairline and exact 36px header / 24px row pixel-lock assertion in Classic P6 skin.',
        location: 'app/src/views/GanttTab.jsx splitter + b1-screens.css',
        does: 'Renders 1px solid var(--p6c-splitter) divider with 6px invisible drag hit-target and keeps tableRow.top === ganttRow.top for every row.',
        blockedBy: 'PCC03',
        accept: 'Playwright geometry check confirms 0px vertical drift between table and Gantt rows.',
      },
      {
        id: 'PCC23', prdId: 'P6C-23', status: 'partial',
        summary: 'Classic P6 bottom details panel (P6BP) 1px top splitter and flat classic tab strip harmony.',
        exists: 'P6BP bottom pane with 16 Activity Details tabs, Trace Logic, Usage Profile, and Usage Spreadsheets exists.',
        missing: 'Classic P6 1px top border and flat classic tab strip styling when Classic P6 skin is active.',
        location: 'app/src/design/b1-screens.css (.ws-bp-tabs scoped to Classic P6 skin)',
        does: 'Styles P6BP bottom tabs with classic bevelled slate strip and crisp 1px top divider while keeping every existing P6BP tab and button intact.',
        blockedBy: 'PCC20',
        accept: 'All 16 Activity Details tabs and 4 docked pane views remain clickable with zero removed controls.',
      },
      {
        id: 'PCC24', prdId: 'P6C-24', status: 'new',
        summary: 'All Classic P6 colors strictly defined via --p6c-* CSS semantic tokens in app/src/styles.css :root.',
        location: 'app/src/styles.css (:root) & app/src/workspace/logic/ganttPanes.js (PALETTE_P6_CLASSIC)',
        does: 'Defines every Classic P6 surface, gridline, WBS band, bar, milestone, arrow, weekend, and DD line color as --p6c-* tokens so zero raw hex enters b1-screens.css.',
        blockedBy: 'None',
        accept: 'npm run test:design-tokens passes with 0 raw color violations.',
      },
    ],
    where: [
      ['Settings & Persistence', 'app/src/analysis/gantt/settings.js (p6Skin)'],
      ['P6 Menu & Toolbar', 'app/src/workspace/p6mode/menu.js, actionsView.js, app/src/views/GanttTab.jsx'],
      ['Tokens & Guard', 'app/src/styles.css (--p6c-*), npm run test:design-tokens'],
    ],
    notesHtml: `<div class="note"><b>Toggle Classic P6 / Modern Solvarium:</b> instant switch with zero lost selection, zero scroll reset, and zero controls removed.</div>
      <div class="note pn"><b>Exists / Missing (PCC22, PCC23):</b> table/Gantt splitter and P6BP docked panes already exist; Classic P6 adds 1px hairline precision, 24px row lock, and classic bottom tab styling.</div>`,
    states: [
      {
        id: 'before', label: 'Before',
        entry: 'Open P6 Mode before Classic P6 skin toggle exists',
        data: 'sample-p6-classic.js -> MRTI-U14 (Before screenshot)',
      },
      {
        id: 'after', label: 'After — Classic P6 (Default)',
        entry: 'Open P6 Mode on MRTI-U14 (Classic P6 active by default with docked P6BP)',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS + MT-1020 bottom details',
        bodyHtml: `<div class="new" data-feature="PCC20"><span class="newtag">NEW · PCC20 · CLASSIC P6 DEFAULT TOGGLE</span>${renderToolbar({ skin: 'classic', fidSkin: 'PCC20', fidAux: 'PCC22' })}</div>
          <div class="p6c-split part" data-feature="PCC22" style="max-height:328px">
            <span class="parttag">PARTIAL · PCC22 · 1PX SPLITTER + 1:1 ROW SYNC</span>
            ${renderClassicTable(SAMPLE_ROWS.slice(0, 10), { width: 520 })}
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS.slice(0, 10), { showBaseline: true, showLinks: true })}
          </div>
          <div class="part" data-feature="PCC23">
            <span class="parttag">PARTIAL · PCC23 · CLASSIC P6BP TAB HARMONY</span>
            ${renderDockedBottomPane('Status')}
          </div>`,
      },
      {
        id: 'modern', label: 'Modern Solvarium Toggle',
        entry: 'Click Modern Solvarium in the Gantt toolbar (or View, Table and Gantt Style, Modern Solvarium)',
        data: 'sample-p6-classic.js -> SAMPLE_ROWS rendered in Modern B1 skin',
        bodyHtml: `${renderToolbar({ skin: 'modern', fidSkin: 'PCC20', fidAux: 'PCC21' })}
          <div class="pad">
            <div class="panel new" data-feature="PCC21">
              <span class="newtag">NEW · PCC21 · STRICT MODE ISOLATION (MODERN B1 INTACT)</span>
              <div class="lbl">Modern Solvarium B1 Skin (Also 100% Default in Standard, Spider &amp; Simple Modes)</div>
              <div style="border:1px solid var(--line);border-radius:6px;overflow:hidden">
                ${SAMPLE_ROWS.slice(0, 6).map((r) => r.kind === 'wbs'
                  ? `<div class="mod-row wbs"><div class="mod-td mono" style="width:76px">${esc(r.code)}</div><div class="mod-td grow">${esc(r.name)}</div><div class="mod-td mono" style="width:60px">${esc(r.origDur)}</div><div class="mod-td mono" style="width:90px">${esc(r.start)}</div></div>`
                  : `<div class="mod-row"><div class="mod-td mono" style="width:76px">${esc(r.id)}</div><div class="mod-td grow">${esc(r.name)}</div><div class="mod-td mono" style="width:60px">${esc(r.origDur)}</div><div class="mod-td mono" style="width:90px">${esc(r.start)}</div></div>`
                ).join('')}
              </div>
            </div>
            <div class="panel new" data-feature="PCC24">
              <span class="newtag">NEW · PCC24 · 100% --P6C-* SEMANTIC TOKENS</span>
              <div class="lbl">Token Architecture &amp; Zero-Leakage Rule</div>
              <div class="muted-desc">All Classic P6 colors live in <code>app/src/styles.css :root</code> as <code>--p6c-*</code> tokens and activate only when <code>data-mode="p6"</code> and <code>data-p6-skin="classic"</code>.</div>
            </div>
          </div>`,
      },
      {
        id: 'docked', label: 'Docked P6BP Harmony',
        entry: 'Click Trace Logic tab in the docked P6BP bottom pane while in Classic P6 skin',
        data: 'sample-p6-classic.js -> MT-1020 Trace Logic docked pane',
        bodyHtml: `${renderToolbar({ skin: 'classic', fidSkin: 'PCC20', fidAux: 'PCC23' })}
          <div class="p6c-split" style="max-height:280px">
            ${renderClassicTable(SAMPLE_ROWS.slice(0, 8), { width: 520 })}
            <div class="p6c-splitter"></div>
            ${renderClassicGantt(SAMPLE_ROWS.slice(0, 8), { showBaseline: true, showLinks: true })}
          </div>
          ${renderDockedBottomPane('Trace Logic')}`,
      },
    ],
    refs: [
      { img: 'ref-hero.png', cap: 'Classic P6 split table + Gantt + docked bottom Activity Details pane harmony.' },
      { img: 'ref-trace-logic.png', cap: 'Docked bottom pane switcher (Activity Details / Trace Logic) aligned under 1px splitter.' },
      { img: 'ref-update-progress.png', cap: 'Zero-loss toggle preserving all toolbar controls and docked inspector panels.' },
    ],
  },
];
