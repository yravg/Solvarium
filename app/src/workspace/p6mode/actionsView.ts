// P6 Mode View menu actions: P6 item id (or mechanics.ts alias) -> (app) => void (docs/roadmap/p6-mode.md, waves M3).
import { runAct } from '../shell/barActions.ts';
import { getPanels } from '../logic/panels.js';
import { readRibbon, setRibbon } from '../logic/ribbonPref.js';
import { P6_BARS } from '../logic/p6Toolbars.ts';
import { filterState } from '../logic/filterMenu.ts';
import { savedOf } from '../logic/filterBuilder.ts';
import { bus } from '../logic/viewBus.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { computeActivityCriticalPath } from '../../analysis/p6edit/p6EditOps.ts';
import { selectedIds } from '../shell/adapter.js';
import { ask } from './ask.ts';

export interface P6ViewApp {
  project?: { activities?: Array<{ id: string }>; dataDate?: number } | null;
  state?: {
    gantt?: {
      progressLine?: boolean;
      lineNumbers?: boolean;
      curtains?: Array<Record<string, unknown>>;
      textAttachments?: Array<Record<string, unknown>>;
      [k: string]: unknown;
    };
  };
  gtSet?: (key: string, value: unknown) => void;
  setState?: (patch: Record<string, unknown>) => void;
  wsApi?: () => { cpm: () => unknown; engine: () => unknown };
  showInGantt?: (ids: string[], label: string) => void;
  startUTC?: () => number;
}

export interface P6PresetEntry {
  key: string;
  label: string;
  on?: boolean;
  run: () => void;
}

const open = (id: string, props?: Record<string, unknown>) => (app: any): void => {
  if (app) runAct(app, props ? { do: 'open', id, props } : { do: 'open', id });
};
const act = (a: any) => (app: any): void => {
  if (app) runAct(app, a);
};
const bottom = (patch: Record<string, unknown>) => (): void => { getPanels().patch('bottom', patch); };
const bottomMode = (mode: string) => (): void => {
  const P = getPanels();
  const cur = P.get('bottom');
  P.patch('bottom', { open: true, panel: 'p6', p6: { ...(cur.p6 || {}), mode } });
};

const runAcp = (mode: string | null, delta: number) => (app: P6ViewApp | null | undefined): void => {
  if (!app || !app.project) return;
  const prev = bus.get('p6.acp', null) || { mode: 'backward', maxPaths: 1, groupByPath: false };
  const nextMode = mode || prev.mode || 'backward';
  const nextMax = Math.max(1, Math.min(10, (prev.maxPaths || 1) + (delta || 0)));
  const nextGroup = mode === 'toggleGroup' ? !prev.groupByPath : !!prev.groupByPath;
  const sel = selectedIds(app);
  const acts = app.project.activities || [];
  const targetId = sel[0] || (acts[acts.length - 1] && acts[acts.length - 1].id) || '';
  const cpm = (() => { try { return app.wsApi ? app.wsApi().cpm() : {}; } catch { return {}; } })() as any;
  const res = computeActivityCriticalPath(app.project, targetId, mode === 'toggleGroup' ? prev.mode : nextMode, { cpm, maxPaths: nextMax, groupByPath: nextGroup });
  bus.set('p6.acp', res);
  if (res.ids.length && app.showInGantt) app.showInGantt(res.ids, `ACP (${res.mode}, ${res.maxPaths} path${res.maxPaths > 1 ? 's' : ''})`);
};
const check = open('F85');

const toolbar = (id: string) => (): void => {
  const rp = readRibbon(), key = 'p6.' + id;
  setRibbon({ hidden: rp.hidden.includes(key) ? rp.hidden.filter((x: string) => x !== key) : [...rp.hidden, key] });
};

const toolbarEntries: Array<[string, () => void]> = (P6_BARS as Array<[string]>).map(([id]) => ['p6Toolbar:' + id, toolbar(id)]);

const actionsView: Record<string, (app: any) => unknown> = {
  dxBarButtonLayoutOpen: act({ do: 'layout-open' }),
  dxBarButtonLayoutSave: open('F20'),
  dxBarButtonLayoutNew: open('F20'),
  dxBarButtonLayoutSaveAs: open('F20'),
  dxBarButtonShowOnTopTable: act({ do: 'tab', tab: 'data' }),
  dxBarButtonShowOnTopGanttChart: act({ do: 'gantt-view', view: 'act' }),
  dxBarButtonShowOnTopChartView: open('F55', { view: 'wbs' }),
  dxBarButtonShowOnTopActivityUsgSprdSheet: open('F14'),
  dxBarButtonShowOnTopRsrcUsgSprdSheet: act({ do: 'gantt-view', view: 'res' }),
  dxBarButtonShowOnTopActivityNetWork: open('F55'),
  dxBarButtonShowOnBottomNoBottomLayout: bottom({ open: false }),
  dxBarButtonShowOnBottomDetails: bottomMode('details'),
  dxBarButtonShowOnBottomActivityTable: bottomMode('table'),
  dxBarButtonShowOnBottomGanttChart: bottomMode('gantt'),
  dxBarButtonShowOnBottomActUsgSprdSheet: bottomMode('sheet'),
  dxBarButtonShowOnBottomRsrcUsgSprdsheet: bottomMode('sheet'),
  dxBarButtonShowOnBottomActUsgProf: bottomMode('profile'),
  dxBarButtonShowOnBottomRsrcUsgProf: bottomMode('profile'),
  dxBarButtonShowOnBottomTraceLogic: bottomMode('trace'),
  dxBarButtonProgressLine: (app) => { if (app && app.gtSet) app.gtSet('progressLine', !(app.state && app.state.gantt && app.state.gantt.progressLine)); },
  dxBarButtonLineNumbers: (app) => { if (app && app.gtSet) app.gtSet('lineNumbers', !(app.state && app.state.gantt && app.state.gantt.lineNumbers)); },
  dxBarButtonAddCurtain: (app) => {
    if (!app || !app.gtSet) return;
    const cur = (app.state && app.state.gantt && Array.isArray(app.state.gantt.curtains)) ? app.state.gantt.curtains : [];
    const dd = Number(app.project && app.project.dataDate) || 5;
    app.gtSet('curtains', [...cur, { id: 'curt-' + (cur.length + 1), label: 'Curtain ' + (cur.length + 1), startDay: dd, endDay: dd + 5, visible: true }]);
  },
  dxBarButtonCurtainShowAll: (app) => { if (app && app.gtSet) app.gtSet('curtains', ((app.state && app.state.gantt && app.state.gantt.curtains) || []).map((c: any) => ({ ...c, visible: true }))); },
  dxBarButtonCurtainHideAll: (app) => { if (app && app.gtSet) app.gtSet('curtains', ((app.state && app.state.gantt && app.state.gantt.curtains) || []).map((c: any) => ({ ...c, visible: false }))); },
  dxBarButtonAttachementText: (app) => {
    if (!app || !app.gtSet) return;
    const cur = (app.state && app.state.gantt && Array.isArray(app.state.gantt.textAttachments)) ? app.state.gantt.textAttachments : [];
    const dd = Number(app.project && app.project.dataDate) || 5;
    app.gtSet('textAttachments', [...cur, { id: 'ta-' + (cur.length + 1), text: 'Note ' + (cur.length + 1), day: dd + 2, rowIdx: cur.length }]);
  },
  dxBarButtonBottomLayoutOptions: () => { getPanels().patch('bottom', { open: true, panel: 'p6' }); bus.set('p6bp.customize', Date.now()); },
  dxBarButtonBars: act({ do: 'gantt-panel', tab: 'bars' }),
  dxBarSubItemColumns: act({ do: 'gantt-columns' }),
  dxBarButtonTimeScale: act({ do: 'gantt-panel', tab: 'time' }),
  dxBarSubItemFilterBy: open('F24'),
  dxBarSubItemGroupSort: act({ do: 'group-dialog' }),
  dxBarButtonRCBoth: runAcp('both', 0),
  dxBarButtonRCBackward: runAcp('backward', 0),
  dxBarButtonRCForeward: runAcp('forward', 0),
  dxBarButtonRCBackward_res: runAcp('resource_backward', 0),
  dxBarButtonRC_Inc_mp_count: runAcp(null, 1),
  dxBarButtonRC_Dec_mp_count: runAcp(null, -1),
  dxBarButtonRC_Select_mp_count: runAcp('backward', 0),
  dxBarButtonRC_MP_count: runAcp('backward', 0),
  dxBarButtonRCEnable_groupby: runAcp('toggleGroup', 0),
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
  dxBarButtonTableFontRow: open('F40'),
  dxBarButtonActivityNetworkoptions: open('F55'),
  dxBarSubItemChartBoxTemplate: open('F55'),
  dxBarButtonChartFontAndColors: open('F55'),
  mnuStatusBar: act({ do: 'status-bar' }),
  dxBarButton2: act({ do: 'gantt-zoom', to: 'in' }),
  dxBarButton9: act({ do: 'gantt-zoom', to: 'out' }),
  dxBarButtonZoomToBestFit: act({ do: 'gantt-zoom', to: 'fit' }),
  dxBarButtonExpandAll: act({ do: 'cmd', id: 'wbs-expand-all' }),
  dxBarButtonCollapseAll: act({ do: 'cmd', id: 'wbs-collapse-all' }),
  dxBarButtonCollapseTo: act({ do: 'collapse-to' }),
  ...Object.fromEntries(toolbarEntries),
  p6ToolbarsCustomize: (app) => { if (app && app.setState) app.setState({ menu: 'layout', exportOpen: false, twOpen: false }); },
  p6LockToolbars: () => { const rp = readRibbon() as any; setRibbon({ locked: !rp.locked }); },
  p6ResetToolbars: () => ask('p6.resetToolbars', () => setRibbon({ order: [], hidden: [], off: [], edges: {} })),
  dxBarButtonNewHorizTabGroup: (app) => { bus.set('gantt.splitView', 'horizontal'); if (app) runAct(app, { do: 'dock', zone: 'bottom' }); },
  dxBarButtonNewVerticalTabGroup: (app) => { bus.set('gantt.splitView', 'vertical'); if (app) runAct(app, { do: 'dock', zone: 'right' }); },
  dxBarButtonMergeAllTabGroups: (app) => { bus.set('gantt.splitView', 'off'); if (app) runAct(app, { do: 'dock', zone: 'center' }); },
};

export default actionsView;

const GROUP_KEYS = ['groupTotals', 'summariesOnly', 'groupIndent', 'groupNoIndent', 'groupToLevel', 'groupHideEmpty', 'groupAlpha', 'groupShow', 'bandColors', 'sortKey', 'sortDir'] as const;

export const PRESETS: Record<string, (app: any) => P6PresetEntry[]> = {
  dxBarSubItemColumns: (app) => [{ key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'gantt-columns' }) }],
  dxBarSubItemFilterBy: (app) => {
    const project = app && app.project, cur = bus.get('filter', null);
    return [
      { key: 'all', label: 'All Activities', on: !cur, run: () => runAct(app, { do: 'clear-filter' }) },
      ...(savedOf(project) as Array<{ name: string; def: Record<string, unknown> }>).map((s) => ({
        key: 'saved:' + s.name,
        label: s.name,
        on: !!(cur && cur.label === s.name),
        run: () => {
          const api = app!.wsApi!();
          const fs = filterState(project, s.def, { E: api.engine(), cpm: api.cpm(), day0: app && app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) }, s.name);
          if (fs) { bus.set('filter', fs); bus.set('filterDef', { ...s.def }); } else runAct(app, { do: 'clear-filter' });
        },
      })),
      { key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'open', id: 'F24' }) },
    ];
  },
  dxBarSubItemGroupSort: (app) => {
    const D = normalizeSettings({}) as Record<string, unknown>;
    const g = normalizeSettings((app && app.state && app.state.gantt) || {}) as Record<string, unknown>;
    return [
      { key: 'default', label: 'Default', on: GROUP_KEYS.every((k) => JSON.stringify(g[k]) === JSON.stringify(D[k])), run: () => { if (app && app.gtSet) for (const k of GROUP_KEYS) app.gtSet(k, D[k]); } },
      { key: 'customize', label: 'Customize...', run: () => runAct(app, { do: 'group-dialog' }) },
    ];
  },
};
