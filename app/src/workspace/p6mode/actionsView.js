// P6 Mode View menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M3).
import { runAct } from '../shell/barActions.js';

export default {
  // Layout
  dxBarButtonLayoutOpen: (app) => { if (app && app.wsOpen) runAct(app, { do: 'layout-open' }); },
  dxBarButtonLayoutSave: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  dxBarButtonLayoutNew: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  dxBarButtonLayoutSaveAs: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  // Show on Top / Bottom
  dxBarButtonShowOnBottomNoBottomLayout: (app) => { if (app) runAct(app, { do: 'panel', sec: 'bottom' }); },
  dxBarButtonShowOnBottomDetails: (app) => { if (app && app.wsOpen) app.wsOpen('U04'); },
  dxBarButtonShowOnBottomActUsgSprdSheet: (app) => { if (app && app.wsOpen) app.wsOpen('F14'); },
  dxBarButtonShowOnBottomRsrcUsgSprdsheet: (app) => { if (app) runAct(app, { do: 'gantt-view', view: 'res' }); },
  dxBarButtonShowOnBottomActUsgProf: (app) => { if (app && app.wsOpen) app.wsOpen('F14'); },
  dxBarButtonShowOnBottomRsrcUsgProf: (app) => { if (app && app.wsOpen) app.wsOpen('F14'); },
  dxBarButtonShowOnBottomTraceLogic: (app) => { if (app && app.wsOpen) app.wsOpen('F53'); },
  dxBarButtonShowOnTopTable: (app) => { if (app) app.setState({ tab: 'data', menu: null }); },
  dxBarButtonShowOnTopGanttChart: (app) => { if (app) app.setState({ tab: 'gantt', menu: null }); },
  dxBarButtonShowOnTopChartView: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  dxBarButtonShowOnTopActivityUsgSprdSheet: (app) => { if (app && app.wsOpen) app.wsOpen('F14'); },
  dxBarButtonShowOnTopRsrcUsgSprdSheet: (app) => { if (app) runAct(app, { do: 'gantt-view', view: 'res' }); },
  dxBarButtonShowOnTopActivityNetWork: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  dxBarButtonBottomLayoutOptions: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  // Bars / Columns / Time Scale
  dxBarButtonBars: (app) => { if (app) runAct(app, { do: 'gantt-panel', tab: 'bars' }); },
  dxBarSubItemColumns: (app) => { if (app) runAct(app, { do: 'gantt-columns' }); },
  dxBarButtonTimeScale: (app) => { if (app) runAct(app, { do: 'gantt-panel', tab: 'time' }); },
  // Filter / Group and Sort
  dxBarSubItemFilterBy: (app) => { if (app && app.wsOpen) app.wsOpen('F24'); },
  dxBarSubItemGroupSort: (app) => { if (app) runAct(app, { do: 'group-dialog' }); },
  // Status Bar / Hints
  mnuStatusBar: (app) => { if (app) runAct(app, { do: 'status-bar' }); },
  dxBarButtonHintHelp: (app) => { if (app) runAct(app, { do: 'help' }); },
  // Zoom
  dxBarSubItemZoom: (app) => { if (app) runAct(app, { do: 'gantt-zoom', to: 'fit' }); },
  dxBarButton2: (app) => { if (app) runAct(app, { do: 'gantt-zoom', to: 'in' }); },
  dxBarButton9: (app) => { if (app) runAct(app, { do: 'gantt-zoom', to: 'out' }); },
  dxBarButtonZoomToBestFit: (app) => { if (app) runAct(app, { do: 'gantt-zoom', to: 'fit' }); },
  // Expand / Collapse
  dxBarButtonExpandAll: (app) => { if (app) runAct(app, { do: 'cmd', id: 'wbs-expand-all' }); },
  dxBarButtonCollapseAll: (app) => { if (app) runAct(app, { do: 'cmd', id: 'wbs-collapse-all' }); },
  dxBarButtonCollapseTo: (app) => { if (app) runAct(app, { do: 'cmd', id: 'wbs-level-3' }); },
  // Toolbars
  dxBarToolbarsListItem1: (app) => { if (app && app.wsOpen) app.wsOpen('F40'); },
  // Tab Groups
  dxBarSubItemTabGroups: (app) => { if (app) runAct(app, { do: 'dock', zone: 'bottom' }); },
  dxBarButtonNewHorizTabGroup: (app) => { if (app) runAct(app, { do: 'dock', zone: 'bottom' }); },
  dxBarButtonNewVerticalTabGroup: (app) => { if (app) runAct(app, { do: 'dock', zone: 'right' }); },
  dxBarButtonMergeAllTabGroups: (app) => { if (app) runAct(app, { do: 'dock', zone: 'center' }); },
  // Critical Path
  dxBarButtonRCBoth: (app) => { if (app) runAct(app, { do: 'cmd', id: 'critical-path' }); },
  dxBarButtonRCBackward: (app) => { if (app && app.wsOpen) app.wsOpen('F53'); },
  dxBarButtonRCForeward: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  // Table Font and Row
  dxBarButtonTableFontRow: (app) => { if (app && app.wsOpen) app.wsOpen('F40'); },
  // Activity Network
  dxBarButtonActivityNetworkoptions: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  dxBarSubItemChartBoxTemplate: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  dxBarButtonChartFontAndColors: (app) => { if (app && app.wsOpen) app.wsOpen('F55'); },
  // Launch docs
  dxBarButtonLaunchPrivateDocs: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  dxBarButtonLaunchPublicDocs: (app) => { if (app && app.wsOpen) app.wsOpen('F20'); },
  // Schedule Check
  // Reset Toolbars is a plain row with no id in menu.js; skip (no id)
};
