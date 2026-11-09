// P6 Mode View menu actions: P6 item id (or mechanics.js alias) -> (app) => void (docs/roadmap/p6-mode.md, waves M3).
// Every action runs an existing Solvarium command; a View row with no Solvarium equivalent has no entry and stays grey.
import { runAct } from '../shell/barActions.js';
import { getPanels } from '../logic/panels.js';
import { readRibbon, setRibbon } from '../logic/ribbonPref.js';
import { P6_BARS } from '../logic/p6Toolbars.js';
import { filterState } from '../logic/filterMenu.js';
import { savedOf } from '../logic/filterBuilder.js';
import { bus } from '../logic/viewBus.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { ask } from './ask.js';

const open = (id, props) => (app) => { if (app) runAct(app, props ? { do: 'open', id, props } : { do: 'open', id }); };
const act = (a) => (app) => { if (app) runAct(app, a); };
const bottom = (patch) => () => getPanels().patch('bottom', patch);
const check = open('F85'); // the health checks window lists every Schedule Check check (same target as the P6 Check Schedule toolbar)

const toolbar = (id) => () => {
  const rp = readRibbon(), key = 'p6.' + id;
  setRibbon({ hidden: rp.hidden.includes(key) ? rp.hidden.filter(x => x !== key) : [...rp.hidden, key] });
};

export default {
  // Layout
  dxBarButtonLayoutOpen: act({ do: 'layout-open' }), // the P6BP-305 save prompt runs inside the layout flow
  dxBarButtonLayoutSave: open('F20'),
  dxBarButtonLayoutNew: open('F20'),
  dxBarButtonLayoutSaveAs: open('F20'),
  // Show on Top / Show on Bottom (one-of groups, mechanics.js pickOf)
  dxBarButtonShowOnTopTable: act({ do: 'tab', tab: 'data' }),
  dxBarButtonShowOnTopGanttChart: act({ do: 'gantt-view', view: 'act' }),
  dxBarButtonShowOnTopChartView: open('F55', { view: 'wbs' }),
  dxBarButtonShowOnTopActivityUsgSprdSheet: open('F14'),
  dxBarButtonShowOnTopRsrcUsgSprdSheet: act({ do: 'gantt-view', view: 'res' }),
  dxBarButtonShowOnTopActivityNetWork: open('F55'),
  dxBarButtonShowOnBottomNoBottomLayout: bottom({ open: false }),
  dxBarButtonShowOnBottomDetails: bottom({ open: true, panel: 'p6' }),
  dxBarButtonShowOnBottomActUsgSprdSheet: open('F14'),
  dxBarButtonShowOnBottomRsrcUsgSprdsheet: act({ do: 'gantt-view', view: 'res' }),
  dxBarButtonShowOnBottomActUsgProf: open('F14', { tab: 'hist' }), // the profile tab, as the P6 Bottom Layout toolbar
  dxBarButtonShowOnBottomRsrcUsgProf: open('F14', { tab: 'hist' }),
  dxBarButtonShowOnBottomTraceLogic: open('F53'),
  dxBarButtonBottomLayoutOptions: () => { getPanels().patch('bottom', { open: true, panel: 'p6' }); bus.set('p6bp.customize', Date.now()); }, // P6 'Activity Details' dialog = Customize Activity Details (BottomPanel opens it)
  // Bars / Columns / Time Scale
  dxBarButtonBars: act({ do: 'gantt-panel', tab: 'bars' }),
  dxBarSubItemColumns: act({ do: 'gantt-columns' }),
  dxBarButtonTimeScale: act({ do: 'gantt-panel', tab: 'time' }),
  // Filter / Group and Sort (split items: the caption opens the dialog, PRESETS below fill the arrow)
  dxBarSubItemFilterBy: open('F24'),
  dxBarSubItemGroupSort: act({ do: 'group-dialog' }),
  // Activity Critical Path
  dxBarButtonRCBoth: act({ do: 'cmd', id: 'critical-path' }),
  dxBarButtonRCBackward: open('F53'),
  dxBarButtonRCForeward: open('F55'),
  // Schedule Check (no P6 ids: mechanics.js ALIAS); the same targets as the ribbon's P6 Check Schedule toolbar
  p6CheckOptions: open('F85', { tab: 'own' }),
  p6CheckRelType: check,
  p6CheckLogic: act({ do: 'sub', tab: 'assurance', sub: 'cleanse' }),
  p6CheckNegLags: check,
  p6CheckPosLags: check,
  p6CheckLongLags: check,
  p6CheckHard: check,
  p6CheckSoft: check,
  p6CheckLargeFloat: check,
  p6CheckNegFloat: check,
  p6CheckLargeDur: check,
  p6CheckInvBefore: check,
  p6CheckInvAfter: check,
  p6CheckResCost: check,
  p6CheckLate: check,
  p6CheckNoBaseline: check,
  p6CheckOos: open('F111'),
  // Table Font and Row
  dxBarButtonTableFontRow: open('F40'),
  // Activity Network
  dxBarButtonActivityNetworkoptions: open('F55'),
  dxBarSubItemChartBoxTemplate: open('F55'),
  dxBarButtonChartFontAndColors: open('F55'),
  // Launch
  dxBarButtonLaunchPrivateDocs: open('F20'),
  dxBarButtonLaunchPublicDocs: open('F20'),
  // Status Bar
  mnuStatusBar: act({ do: 'status-bar' }),
  // Zoom
  dxBarButton2: act({ do: 'gantt-zoom', to: 'in' }),
  dxBarButton9: act({ do: 'gantt-zoom', to: 'out' }),
  dxBarButtonZoomToBestFit: act({ do: 'gantt-zoom', to: 'fit' }),
  // Expand / Collapse
  dxBarButtonExpandAll: act({ do: 'cmd', id: 'wbs-expand-all' }),
  dxBarButtonCollapseAll: act({ do: 'cmd', id: 'wbs-collapse-all' }),
  dxBarButtonCollapseTo: act({ do: 'cmd', id: 'wbs-level-3' }),
  // Toolbars: each P6 toolbar shows or hides (the ribbon's Toolbars list); Customize opens that list; Reset asks first (PM-022)
  ...Object.fromEntries(P6_BARS.map(([id]) => ['p6Toolbar:' + id, toolbar(id)])),
  p6ToolbarsCustomize: (app) => { if (app) app.setState({ menu: 'layout', exportOpen: false, twOpen: false }); },
  p6ResetToolbars: () => ask('p6.resetToolbars', () => setRibbon({ order: [], hidden: [], off: [], edges: {} })),
  // Tab Groups
  dxBarButtonNewHorizTabGroup: act({ do: 'dock', zone: 'bottom' }),
  dxBarButtonNewVerticalTabGroup: act({ do: 'dock', zone: 'right' }),
  dxBarButtonMergeAllTabGroups: act({ do: 'dock', zone: 'center' }),
};

// The arrow of a split item: the saved Solvarium presets, then Customize... (the caption's dialog). [{ key, label, run, on? }]
const GROUP_KEYS = ['groupTotals', 'summariesOnly', 'groupIndent', 'groupNoIndent', 'groupToLevel', 'groupHideEmpty', 'groupAlpha', 'groupShow', 'bandColors', 'sortKey', 'sortDir']; // GroupSortDialog.jsx KEYS
export const PRESETS = {
  dxBarSubItemColumns: (app) => [{ key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'gantt-columns' }) }],
  dxBarSubItemFilterBy: (app) => {
    const project = app && app.project, cur = bus.get('filter', null);
    return [
      { key: 'all', label: 'All Activities', on: !cur, run: () => runAct(app, { do: 'clear-filter' }) },
      ...savedOf(project).map(s => ({ key: 'saved:' + s.name, label: s.name, on: !!(cur && cur.label === s.name), run: () => { // the saved filter is evaluated when picked, as the Filters menu does
        const api = app.wsApi(), fs = filterState(project, s.def, { E: api.engine(), cpm: api.cpm(), day0: app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) }, s.name);
        if (fs) { bus.set('filter', fs); bus.set('filterDef', { ...s.def }); } else runAct(app, { do: 'clear-filter' }); // a filter that hides nothing = All Activities
      } })),
      { key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'open', id: 'F24' }) },
    ];
  },
  dxBarSubItemGroupSort: (app) => {
    const D = normalizeSettings({}), g = normalizeSettings((app && app.state && app.state.gantt) || {});
    return [
      { key: 'default', label: 'Default', on: GROUP_KEYS.every(k => JSON.stringify(g[k]) === JSON.stringify(D[k])), run: () => { if (app.gtSet) for (const k of GROUP_KEYS) app.gtSet(k, D[k]); } },
      { key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'group-dialog' }) },
    ];
  },
};
