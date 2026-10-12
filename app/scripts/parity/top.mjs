// TOP panel: header row, ribbon tabs row, Fuse strip, tool row. 'folded' = Icons mode, ribbon folded; 'icons' = Icons mode, ribbon open
// (adds the ribbon body between the Fuse strip and the tool row). Data (project name, KPI values, dates, model) sets the width of some boxes, so
// those rows skip w / text and compare x with `rel` (distance from the previous element, so the gaps are still compared).
const header = [
  // header row
  ['hdr', '.hdr', '.gt-row', 'x y w h font color bg bd'],
  ['logo', '.hdr .logo', '[data-testid=brand-logo]', 'x y w h font color text'],
  ['logo-mark', '.hdr .logo i', '[data-testid=brand-mark]', 'x y w h'],
  ['switcher', '.hdr > .pill:not(.search)', '[data-testid=switcher]', 'x y h font color bg rad bd', { t: 'skip' }],
  ['search', '.hdr .pill.search', '[data-testid=hdr-search]', 'x y w h font color bg rad bd', { rel: 'switcher', t: 'skip' }],
  ['search-kbd', '.hdr .pill.search kbd', '[data-testid=hdr-search] kbd', 'x y w h font color bg rad text', { rel: 'search:left' }],
  ['quick', '.hdr .qa', '[data-testid=hdr-quick]', 'x y w h bg rad', { rel: 'search', t: 'skip' }],
  ['quick-label', '.hdr .qa .lbl', '.qa-lbl', 'x y w h font color text', { rel: 'quick:left' }],
  ['quick-btn', '.hdr .qa > button', '[data-testid=hdr-quick] > button', 'x y w h color bg rad', { list: true, rel: 'quick:left' }],
  // the layout pill (Today / Planner / Reviewer / Presenting) is live-only: it sits right after QUICK, so the mock side reuses the QUICK box and the KPIs are measured from the pill's right edge
  ['layouts', '.hdr .qa', '[data-testid=hdr-layouts]', '', { rel: 'quick' }],
  ['kpis', '.hdr .kpis', '[data-testid=kpi-chips]', 'x y h', { rel: 'layouts' }],
  ['kpi', '.hdr .kpis > div', '[data-testid=kpi-chips] > button', 'y h font color', { list: true }],
  ['kpi-value', '.hdr .kpis b', '[data-testid=kpi-chips] .v', 'y h font', { list: true }],
  ['level', '.hdr .btn-go', '[data-testid=level-airl]', 'x y w h font color bg rad bd text', { rel: 'kpis' }],
  ['hbtn', '.hdr > button.hbtn', '[data-testid=optimize],[data-testid=search-settings],[data-testid=share-toggle],[data-testid=export-toggle],[data-testid=more-toggle]', 'x y w h font color bg rad bd', { list: true, rel: 'level' }],
  ['model', '.hdr > span.pill:nth-of-type(1)', '[data-testid=model-readout]', 'x y h font color bg rad bd', { rel: 'hbtn', t: 'skip' }],
  ['lang', '.hdr > span.pill:nth-of-type(2)', '[data-testid=header-lang-toggle]', 'x y w h font color bg rad bd text', { rel: 'model' }],
  ['avatar', '.hdr .av', '[data-testid=settings-toggle]', 'x y w h font color bg rad text', { rel: 'lang' }],
  // ribbon tabs row
  ['rtabs', '.rtabs', '.gt-tabs', 'x y w h bg bd'],
  ['rtab-lead', '.rtabs > button:nth-of-type(-n+2)', '.gt-tabs > button.ws-hbtn:nth-of-type(-n+2)', 'x y w h font color bg rad bd', { list: true }],
  ['rtab-sep', '.rtabs .grp', '.ws-hsep', 'x y w h bg'],
  ['rtab-group', ['.rtabs > button', 0, '^(Plan|Schedule|Resources|Analyse|Risk|Assist|Report)$'], '.hdr-groups > button', 'x y w h font color bg bd text', { list: true }],
  ['rtab-menus', '.rtabs .menusbtn', '[data-testid=rb-controls],[data-testid=rb-menus-btn]', 'x y w h font color bg rad bd', { list: true }],
  ['rseg', '.rtabs .rseg', '[data-testid=rb-seg]', 'x y w h bg rad bd'],
  ['rseg-btn', '.rtabs .rseg button', '[data-testid=rb-seg] button', 'x y w h font color bg rad text', { list: true }],
  ['rfold', '.rtabs .fold', '[data-testid=rb-collapse]', 'x y w h color bg rad bd'],
  ['chip-date', ['.rtabs .chip', 0, '^[0-9]'], '.start-date', 'y h', { t: 'skip' }],
  // the text names the engine of the open project (BASELINE · SPIDER CPM on a Spider file), so w and text are data like the date chip
  ['chip-baseline', ['.rtabs .chip', 0, '^BASELINE'], ['.hdr-meta .tchip', 0, '^BASELINE'], 'y h font color bg rad bd'],
  // the mock writes the separator as text with spaces, the live one as a glyph span with the same rendered width (113.8 both)
  ['chip-stages', '.rtabs .chip.acc', '[data-testid=stages]', 'y w h font color bg rad bd', {}],
  ['chip-calc', ['.rtabs .chip', 0, '^Calculation'], '[data-testid=calc-chip]', 'y h font color bg rad bd', { t: 'skip' }],
  ['chip-layout', ['.rtabs .chip', 0, '^Layout'], '[data-testid=ws-layout-chip]', 'y w h font color bg rad bd text'],
  // Fuse strip
  ['fuse', '.fuse', '[data-testid=fuse-strip]', 'x y w h font color bg bd'],
  ['fuse-label', '.fuse > span', '[data-testid=fuse-strip] .cl', 'x y w h font color text'],
  ['fuse-btn', '.fuse > button', '[data-testid=fuse-strip] > button', 'x y w h font color text', { list: true }],
];

const tool = [
  // tool row (the live .seg also has a background the buttons fully cover, so bg is not compared; live: the breadcrumb replaces the mock's project name + chip, so the buttons after it are compared from its right edge)
  ['tool', '.tool', '[data-testid=wq-strip]', 'x y w h bg bd'],
  ['tool-navbtn', '.tool > .new-only:first-child > .ibt', '[data-testid=wq-back],[data-testid=wq-forward]', 'x y w h bg rad', { list: true }],
  ['tool-lead', '.tool > .new-only:first-child', '[data-testid=wq-breadcrumb]', ''],
  ['tool-modes', '.tool .seg', '[data-testid=gantt-modes]', 'x y h rad bd', { rel: 'tool-lead' }],
  // the mock's .seg is overflow:hidden and squeezed to 193 px at 1600, so Timeline / Materials are clipped there; the live app hides them (display:none)
  ['tool-mode-btn', '.tool .seg button:nth-of-type(-n+2)', '[data-testid=gantt-modes] button:nth-of-type(-n+2)', 'x y w h font color bg rad text', { list: true, rel: 'tool-modes:left' }],
  ['tool-filter', ['.tool > button.btn', 0, '^Filters'], '[data-testid=fs-f-open]', 'y w h font color bg rad bd text'],
  ['tool-sort', ['.tool > button.btn', 0, '^Sort'], '[data-testid=fs-s-open]', 'y w h font color bg rad bd text'],
  // live Critical path is a split button (chevron attached): its left corners match, the right ones are square
  ['tool-crit', ['.tool > button.btn', 0, '^Critical path'], '[data-testid=gantt-crit-path]', 'y w h font color bg bd text'],
  ['tool-btn', ['.tool > button.btn', 0, '^(Week|Playback|Risk criticality|WBS on)'], '[data-testid=gantt-zoom-select],[data-testid=gantt-play-strip],[data-testid=gantt-crit-toggle],[data-testid=gantt-wbs-toggle]', 'x y w h font color bg rad bd text', { list: true, rel: 'tool-crit' }],
  ['tool-share', '.tool > button.btn.pri', '[data-testid=wq-act-share]', 'x y w h font color bg rad bd text'],
  ['tool-act', '.tool > .new-only:last-of-type .btn.ghost', '[data-testid=wq-act-changes],[data-testid=wq-act-clone],[data-testid=wq-act-ai]', 'x y w h font color bg rad bd text', { list: true, rel: 'tool-share:left' }],
  ['tool-panes', ['.tool > button.btn', 0, '^Panes'], '[data-testid=wq-act-panes]', 'x y w h font color bg rad bd text', { rel: 'tool-share:left' }],
];

// the ribbon body (Icons mode, open): the groups hold different commands in the two apps (the mock is a sample), so group boxes compare y / h only
// and the buttons compare size, colour and shape; the tool row below it is the same rows as in the folded mode (both pages move down by the same 39 px)
const ribbon = [
  ['ribbon', '.rbody', '[data-testid=ribbon]', 'x y w h bg bd'],
  ['ribbon-group', '.rbody > .tbx', '.ribbon > .tbx', 'y h bg bd rad', { list: true }],
  ['ribbon-grip', '.rbody .tbx > .grip', '.ribbon .tbx > .grip', 'y w h', { list: true }],
  // colour and bg are not compared: the live app highlights the open screen (Gantt), the mock does not
  ['ribbon-btn', '.rbody .tbx > button.tbb', '.ribbon .tbx .rb-items > button', 'y w h rad', { list: true }],
  ['ribbon-caret', '.rbody .tbx > button.tbd', '.ribbon .tbx > button.tbd', 'y w h color bg rad', { list: true }],
  ['ribbon-more', '.rbody > button.tbd.on-all', '[data-testid=rb-ctx-more]', 'y h color bg rad'],
];
export default { folded: [...header, ...tool], icons: [...ribbon, ...tool] };
