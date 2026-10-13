// Menu bar and toolbar of the project shell (F02 SP-04-02): the 11 groups of the board (Project, Gantt, Action, Filter, Calculation,
// Risk analysis, Reports and diagrams, Comparison, View, Window, Help) and the toolbar (F9 / Ctrl+F9 / Ctrl+F8 / F8, Undo, Save, Dock).
// Pure: every entry is data { key, label, hint, act, disabled, reason, sep, on }; ShellBar.jsx runs `act` through runAct.
//
//   act = { do: 'open', id }          open a feature window (or run its open())
//         { do: 'tab', tab, sub? }    go to a main view          { do: 'gantt-view', view }  Activities / Resources / Timeline
//         { do: 'calc', cmd }         cpm | level | peaks | costs (the F10 / F19 command path)
//         { do: 'undo' | 'redo' | 'save' | 'home' | 'close-project' | 'new-project' | 'next-view' | 'prev-view' | 'close-all' | 'help' | 'clear-filter' | 'view-menu' | 'maximise-ui' }
//         { do: 'focus', key }  { do: 'panel', sec }  { do: 'dock', zone }  { do: 'status-bar' }
//
// ctx = { t, features: Map(id -> descriptor), nameOf(id), role, canUndo, canRedo, windows: [{ key, id, name, on }], panels, tab, focusKey }
import { canOpen, ROLES } from '../registry.js';

export const GROUP_IDS = ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help'];
export const CALC = [['cpm', 'F9'], ['level', 'Ctrl+F9'], ['peaks', 'Ctrl+F8'], ['costs', 'F8']];
const canEdit = (role) => ROLES.indexOf(role) >= ROLES.indexOf('planner');

function mk(ctx) {
  const { t } = ctx;
  const feature = (id, hint) => {
    const f = ctx.features.get(id), name = ctx.nameOf(id);
    if (!f) return { key: 'f:' + id, label: name, act: { do: 'open', id }, disabled: true, reason: t('ws.shell.not_available'), ...(hint ? { hint } : {}) };
    const g = canOpen(f, ctx.role);
    return { key: 'f:' + id, label: name, act: { do: 'open', id }, ...(hint ? { hint } : {}), ...(g.ok ? {} : { disabled: true, reason: g.reason }) };
  };
  const tab = (k, label, hint) => ({ key: 'tab:' + k, label, act: { do: 'tab', tab: k }, on: ctx.tab === k, ...(hint ? { hint } : {}) });
  const cmd = ([c, hint]) => ({ key: 'calc:' + c, label: t('ws.bar.c_' + c), hint, act: { do: 'calc', cmd: c } });
  const undo = () => (!canEdit(ctx.role) ? { disabled: true, reason: t('ws.bar.viewer_ro') } : !ctx.canUndo ? { disabled: true, reason: t('ws.bar.nothing_undo') } : {});
  const redo = () => (!canEdit(ctx.role) ? { disabled: true, reason: t('ws.bar.viewer_ro') } : !ctx.canRedo ? { disabled: true, reason: t('ws.bar.nothing_redo') } : {});
  return { feature, tab, cmd, undo, redo, sep: (it) => ({ ...it, sep: true }) };
}

// Options entry for one calculation. Opens that algorithm's dialog (F19 page, or F18 for levelling). Greyed when the feature is not registered.
function optOf(m, t, family, id, page) {
  const it = m.feature(id);
  return { ...it, key: 'opt:' + family, label: t('ws.bar.opt_' + family), act: { do: 'open', id, ...(page ? { props: { page } } : {}) } };
}
// L-09 report entries of the Calculation menu: an existing window opened on one view; greyed with its reason when that window is not registered.
// ASSUMED targets (the mock leaves them open): phase -> F55 WBS view, department -> F55 OBS view, resource dates -> F17 (start / finish per resource), workloads -> F14 history tab (its default histogram type is resource).
const REPORTS = [['phase', 'F55', { view: 'wbs' }], ['dept', 'F55', { view: 'obs' }], ['resdates', 'F17'], ['workloads', 'F14', { tab: 'hist' }]];
const repOf = (m, t, [k, id, props]) => ({ ...m.feature(id), key: 'rep:' + k, label: t('ws.bar.rep_' + k), badge: t('ws.bar.new'), act: { do: 'open', id, ...(props ? { props } : {}) } });
function cmdOf(t, c, hint) {
  return { key: 'calc:' + c, label: t('ws.bar.m_' + c), hint, act: { do: 'calc', cmd: c } };
}

export function buildMenuBar(ctx) {
  const { t } = ctx, m = mk(ctx), P = ctx.panels || {};
  const sep = m.sep;
  const noWin = (ctx.windows || []).length ? {} : { disabled: true, reason: t('ws.bar.no_windows') };
  const groups = {
    project: [
      { key: 'home', label: t('ws.bar.projects_home'), hint: 'F11', act: { do: 'home' } },
      { key: 'new', label: t('ws.bar.new_project'), act: { do: 'new-project' } },
      m.feature('F05'), m.feature('F23'),
      sep(m.feature('F16')), m.feature('F12'),
      sep({ key: 'close', label: t('ws.bar.close_project'), act: { do: 'close-project' } }),
    ],
    gantt: [
      { key: 'gv:act', label: t('ws.bar.gantt_act'), act: { do: 'gantt-view', view: 'act' } },
      { key: 'gv:res', label: t('ws.bar.gantt_res'), act: { do: 'gantt-view', view: 'res' } },
      { key: 'gv:tl', label: t('ws.bar.gantt_tl'), act: { do: 'gantt-view', view: 'tl' } },
      sep(m.feature('F07')), m.feature('F06'), m.feature('F22'), m.feature('F52'),
      sep({ key: 'gtopts', label: t('ws.rb.c_gtopts'), act: { do: 'gantt-opts' } }),
    ],
    action: [
      { key: 'undo', label: t('ws.bar.undo'), hint: 'Ctrl+Z', act: { do: 'undo' }, ...m.undo() },
      { key: 'redo', label: t('ws.bar.redo'), hint: 'Ctrl+Y', act: { do: 'redo' }, ...m.redo() },
      sep(m.feature('F26')), m.feature('F09'), m.feature('F01'), m.feature('F15'), m.feature('F21'), m.feature('F49'), m.feature('F31'),
    ],
    filter: [m.feature('F24'), m.feature('F20'), { key: 'clear', label: t('ws.bar.clear_filter'), act: { do: 'clear-filter' } }],
    // Spider's Calculation menu: each algorithm has its options, then the command that runs it.
    calc: [
      optOf(m, t, 'cpm', 'F19', 'cpm'), cmdOf(t, 'cpm', 'F9'),
      sep(optOf(m, t, 'level', 'F18')), cmdOf(t, 'level', 'Ctrl+F9'),
      sep(optOf(m, t, 'costs', 'F19', 'costs')), cmdOf(t, 'costs', 'F8'),
      sep(optOf(m, t, 'peaks', 'F19', 'peaks')), cmdOf(t, 'peaks', 'Ctrl+F8'),
      sep(m.feature('F10')), m.feature('F44'), m.feature('F25'),
      ...REPORTS.map((r, i) => (i ? repOf(m, t, r) : sep(repOf(m, t, r)))),
    ],
    risk: [m.tab('risk', t('ws.bar.risk_view')), sep(m.feature('F43')), m.feature('F66'), m.feature('F60'), m.feature('F63'), m.feature('F61')],
    reports: [m.tab('reports', t('ws.bar.reports_view')), sep(m.feature('F47')), m.feature('F55'), m.feature('F72'), m.feature('F53'), m.feature('F46')],
    compare: [m.feature('F36'), m.feature('F62'), m.feature('F54')],
    view: [
      { key: 'pw', label: t('ws.view.project_window'), hint: 'F2', act: { do: 'open', id: 'U01' } },
      { key: 'vm', label: t('ws.bar.view_menu'), act: { do: 'view-menu' } },
      { key: 'p:nav', label: t('ws.bar.nav'), hint: 'Alt+1', on: !!P.nav, act: { do: 'panel', sec: 'nav' } },
      { key: 'p:insp', label: t('ws.bar.insp'), hint: 'Alt+I', on: !!P.insp, act: { do: 'panel', sec: 'insp' } },
      { key: 'p:bottom', label: t('ws.bar.bottom'), hint: 'Ctrl+J', on: !!P.bottom, act: { do: 'panel', sec: 'bottom' } },
      { key: 'p:status', label: t('ws.view.status_bar'), on: P.status !== false, act: { do: 'status-bar' } },
      sep({ key: 'max', label: P.max ? t('ws.bar.restore_ui') : t('ws.bar.maximise_ui'), hint: 'F5', act: { do: 'maximise-ui' } }),
      m.feature('U02'),
    ],
    window: [
      ...(ctx.windows || []).map(w => ({ key: 'w:' + w.key, label: w.name, hint: w.id, on: !!w.on, act: { do: 'focus', key: w.key } })),
      { key: 'next', label: t('ws.bar.next_view'), hint: 'F6', act: { do: 'next-view' }, sep: !!(ctx.windows || []).length },
      { key: 'prev', label: t('ws.bar.prev_view'), hint: 'Shift+F6', act: { do: 'prev-view' } },
      { key: 'home', label: t('ws.bar.projects_home'), hint: 'F11', act: { do: 'home' } },
      { key: 'closeall', label: t('ws.bar.close_all'), act: { do: 'close-all' }, ...noWin },
      { key: 'cascade', label: t('ws.bar.cascade'), act: { do: 'cascade' }, ...noWin },
      { key: 'tile', label: t('ws.bar.tile'), act: { do: 'tile' }, ...noWin },
    ],
    help: [
      { key: 'help', label: t('ws.bar.help'), act: { do: 'help' } },
      // A-05: Hotkeys opens F28 on its Hotkeys tab; API description, What's new and Support are tabs of the F92 Help pages window.
      { ...m.feature('F28'), key: 'hk', label: t('ws.uiam.hotkeys'), act: { do: 'open', id: 'F28', props: { tab: 'keys' } } },
      { ...m.feature('F92'), ...(ctx.features.get('F30') ? {} : { disabled: true, reason: t('ws.shell.not_available') }), key: 'hp:api', label: t('ws.uiam.api'), act: { do: 'open', id: 'F92', props: { page: 'api' } } },
      { ...m.feature('F92'), key: 'hp:news', label: t('ws.uiam.news'), act: { do: 'open', id: 'F92', props: { page: 'news' } } },
      { ...m.feature('F92'), key: 'hp:support', label: t('ws.uiam.support'), act: { do: 'open', id: 'F92', props: { page: 'support' } } },
      sep(m.feature('F27')), m.feature('F38'), m.feature('F42'), m.feature('F28'), m.feature('F29'),
    ],
  };
  return GROUP_IDS.map(id => ({ id, label: t('ws.bar.g_' + id), items: groups[id].filter(Boolean) }));
}

/** Toolbar: the four calculation commands, Undo, Save and the Dock menu of the focused window. */
export function toolbarModel(ctx) {
  const { t } = ctx, m = mk(ctx);
  const viewer = !canEdit(ctx.role);
  const focused = (ctx.windows || []).length > 0;
  return [
    ...CALC.map(([c, hint]) => ({ key: 'calc:' + c, label: t('ws.bar.c_' + c), hint, act: { do: 'calc', cmd: c } })),
    { key: 'sep1', sep: true },
    { key: 'undo', label: t('ws.bar.undo'), act: { do: 'undo' }, hint: 'Ctrl+Z', ...m.undo() },
    { key: 'save', label: t('ws.bar.save'), act: { do: 'save' }, ...(viewer ? { disabled: true, reason: t('ws.bar.viewer_ro') } : {}) },
    { key: 'dock', label: t('ws.bar.dock'), menu: 'dock', ...(focused ? {} : { disabled: true, reason: t('ws.bar.no_windows') }) },
  ];
}

/** The Dock menu of the toolbar: dock the focused window, or float it. */
export function dockItems(ctx) {
  const { t } = ctx;
  return [['left', 'ws.win.dock_left'], ['right', 'ws.win.dock_right'], ['bottom', 'ws.win.dock_bottom'], ['center', 'ws.win.dock_center'], ['float', 'ws.win.float']]
    .map(([zone, k]) => ({ key: 'dock:' + zone, label: t(k), act: { do: 'dock', zone, key: ctx.focusKey || null } }));
}
