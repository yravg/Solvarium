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
import { lockOf } from './editions.js';
import { unseenCount } from './whatsNewLazy.ts';

export const GROUP_IDS = ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help'];
export const CALC = [['cpm', 'F9'], ['level', 'Ctrl+F9'], ['peaks', 'Ctrl+F8'], ['costs', 'F8']];
const canEdit = (role?: any) => ROLES.indexOf(role) >= ROLES.indexOf('planner');

function mk(ctx?: any) {
  const { t } = ctx;
  const feature = (id?: any, hint?: any) => {
    const f = ctx.features.get(id), name = ctx.nameOf(id);
    if (!f) return { key: 'f:' + id, label: name, act: { do: 'open', id }, disabled: true, reason: t('ws.shell.not_available'), ...(hint ? { hint } : {}) };
    const g = canOpen(f, ctx.role), lk = g.edition ? lockOf(id, name) : null; // E-01: an edition-locked entry stays focusable and opens the locked screen
    return { key: 'f:' + id, label: name, act: { do: 'open', id }, ...(hint ? { hint } : {}), ...(lk ? { locked: lk.tag, reason: lk.tip } : g.ok ? {} : { disabled: true, reason: g.reason }) };
  };
  const tab = (k?: any, label?: any, hint?: any) => ({ key: 'tab:' + k, label, act: { do: 'tab', tab: k }, on: ctx.tab === k, ...(hint ? { hint } : {}) });
  const cmd = ([c, hint]: any) => ({ key: 'calc:' + c, label: t('ws.bar.c_' + c), hint, act: { do: 'calc', cmd: c } });
  const undo = () => (!canEdit(ctx.role) ? { disabled: true, reason: t('ws.bar.viewer_ro') } : !ctx.canUndo ? { disabled: true, reason: t('ws.bar.nothing_undo') } : {});
  const redo = () => (!canEdit(ctx.role) ? { disabled: true, reason: t('ws.bar.viewer_ro') } : !ctx.canRedo ? { disabled: true, reason: t('ws.bar.nothing_redo') } : {});
  return { feature, tab, cmd, undo, redo, sep: (it?: any) => ({ ...it, sep: true }) };
}

// Options entry for one calculation. Opens that algorithm's dialog (F19 page, or F18 for levelling). Greyed when the feature is not registered.
function optOf(m?: any, t?: any, family?: any, id?: any, page?: any) {
  const it = m.feature(id);
  return { ...it, key: 'opt:' + family, label: t('ws.bar.opt_' + family), act: { do: 'open', id, ...(page ? { props: { page } } : {}) } };
}
// L-09 report entries of the Calculation menu: an existing window opened on one view; greyed with its reason when that window is not registered.
// ASSUMED targets (the mock leaves them open): phase -> F55 WBS view, department -> F55 OBS view, resource dates -> F17 (start / finish per resource), workloads -> F14 history tab (its default histogram type is resource).
const REPORTS = [['phase', 'F55', { view: 'wbs' }], ['dept', 'F55', { view: 'obs' }], ['resdates', 'F17'], ['workloads', 'F14', { tab: 'hist' }]];
// A report entry says why it is off under its label (`note`): no project open, or no window registered in this build.
const repOf = (m: any, t: any, [k, id, props]: any, ctx?: any) => {
  const it = { ...m.feature(id), key: 'rep:' + k, label: t('ws.bar.rep_' + k), badge: t('ws.bar.new'), act: { do: 'open', id, ...(props ? { props } : {}) } };
  const why = ctx.noProject ? t('ws.bar.rep_no_project') : !ctx.features.get(id) ? t('ws.bar.rep_na') : null;
  return why ? { ...it, disabled: true, reason: why, note: why } : it;
};
// The calculate commands change the plan: a viewer sees them greyed (reports stay open to every role).
export const calcOff = (ctx?: any) => (canEdit(ctx.role) ? {} : { disabled: true, reason: ctx.t('ws.bar.viewer_cant_edit') });
function cmdOf(t?: any, c?: any, hint?: any, ctx?: any) {
  return { key: 'calc:' + c, label: t('ws.bar.m_' + c), hint, act: { do: 'calc', cmd: c }, ...calcOff(ctx) };
}

// Action > Script (board S-05): New script, Execute from file / from project (F100), Run favourite, Open Script editor (F71). An item that cannot be used says why under its label (`note`).
function scriptMenu(m?: any, ctx?: any) {
  const t = ctx.t, s5 = (k?: any, v?: any) => t('ws.s5.' + k, v), sc = ctx.script || { n: 0, fav: null, pick: true }, viewer = !canEdit(ctx.role), sep = m.sep, fav = sc.fav;
  const it = (key?: any, label?: any, note?: any, act?: any) => ({ key, label, note, act });
  const off = (x?: any, why?: any) => ({ ...x, disabled: true, reason: why, note: why });
  const dlg = (key?: any, label?: any, note?: any, d?: any) => it(key, label, note, { do: 'open', id: 'F100', props: { dlg: d } });
  const favIt = !fav ? off(it('as:fav', s5('m_fav0'), '', { do: 'script', what: 'fav' }), s5('n_fav_off'))
    : !fav.canRun ? off(it('as:fav', s5('m_fav', { name: fav.name }), '', { do: 'script', what: 'fav' }), s5('n_fav_role', { r: fav.needs }))
      : { ...it('as:fav', s5('m_fav', { name: fav.name }), s5('n_fav'), { do: 'script', what: 'fav' }), hint: 'F10' };
  return {
    key: 'as:script', label: s5('m_script'), badge: t('ws.bar.new'), act: { do: 'submenu' }, sub: [
      viewer ? off(it('as:new', s5('m_new'), '', { do: 'script', what: 'new' }), s5('n_new_off')) : it('as:new', s5('m_new'), s5('n_new'), { do: 'script', what: 'new' }),
      sep(sc.pick ? dlg('as:file', s5('m_file'), s5('n_file'), 'file') : off(dlg('as:file', s5('m_file'), '', 'file'), s5('n_file_off'))),
      sc.n ? dlg('as:proj', s5('m_proj'), s5('n_proj'), 'project') : off(dlg('as:proj', s5('m_proj'), '', 'project'), s5('n_proj_off')),
      sep(favIt),
      { ...m.feature('F71', 'F71'), label: s5('m_editor') },
    ],
  };
}

// Project > Send notifications / Create standard reference books (board S-06): two dialogs of F101, in a group after Export. Notify is off when nobody has an address.
function projectItems(m?: any, ctx?: any) {
  const t = ctx.t, s6 = (k?: any) => t('ws.s6.' + k), ppl = ctx.proj ? ctx.proj.people : 1, it = (key?: any, label?: any, note?: any, dlg?: any) => ({ key, label, note, badge: t('ws.bar.new'), act: { do: 'open', id: 'F101', props: { dlg } } });
  const nf = it('pj:notify', s6('m_notify'), s6('n_notify'), 'notify');
  return [m.sep(ppl ? nf : { ...nf, disabled: true, reason: s6('n_notify_off'), note: s6('n_notify_off') }), it('pj:books', s6('m_books'), s6('n_books'), 'books')];
}

// E-01: an item that opens a risk window of an edition without the risk flag stays focusable and opens the locked screen (the lock wins over the off state)
function edLock(ctx?: any, it?: any, id?: any) {
  const f = ctx.features.get(id), g = f && canOpen(f, ctx.role), lk = g && g.edition ? lockOf(id, it.label) : null;
  if (!lk) return it;
  const { disabled, note, ...rest } = it;
  return { ...rest, locked: lk.tag, reason: lk.tip, act: { do: 'open', id } };
}

// Risk menu (board S-04): Three scenarios / Monte Carlo / Risk impact submenus. A write item is off for a viewer; an item that has nothing to work on says so under its label (`note`).
function riskMenu(m?: any, ctx?: any) {
  const t = ctx.t, s4 = (k?: any, v?: any) => t('ws.s4.' + k, v), r = ctx.risk || {}, viewer = !canEdit(ctx.role), sep = m.sep;
  const off = (it?: any, why?: any) => ({ ...it, disabled: true, reason: why, note: why });
  const dlg = (key?: any, label?: any, note?: any, d?: any, extra?: any) => ({ key, label, note, act: { do: 'open', id: 'F98', props: { dlg: d, ...extra } } });
  const write = (it?: any, ok?: any, why?: any) => (viewer ? off(it, s4('n_viewer')) : ok ? it : off(it, why));
  const nw = t('ws.bar.new'), sub = (key?: any, label?: any, items?: any) => ({ key, label, badge: nw, act: { do: 'submenu' }, sub: items });
  const lock = (it?: any, id?: any) => edLock(ctx, it, id), setTo = (w?: any) => lock(write({ key: 'rk:set' + w, label: s4('m_set' + w), note: s4('n_set' + w), act: { do: 'risk-set', which: w } }, r[w], s4('n_set' + w + '_off')), 'F60');
  return [
    sub('rk:scen', s4('m_scen'), [
      { ...m.feature('F60', 'F60'), label: s4('m_scen_win') },
      sep(lock(write(dlg('rk:import', s4('m_import'), s4('n_import'), 'import'), true), 'F98')),
      lock(r.scen ? dlg('rk:export', s4('m_export'), s4('n_export'), 'export') : off(dlg('rk:export', s4('m_export')), s4('n_export_off')), 'F98'),
      sep(setTo('opt')), setTo('pes'),
    ]),
    sub('rk:mc', s4('m_mc'), [
      m.feature('F66', 'F66'),
      sep(lock(write({ ...dlg('rk:setvals', s4('m_setvals'), s4('n_setvals'), 'setvalues'), badge: nw }, r.runs > 0, s4('n_setvals_off')), 'F98')),
      sep(lock(write({ ...dlg('rk:delmc', s4('m_delmc'), s4('n_delmc', { n: r.runs | 0 }), 'delete', { only: 'mc' }), badge: nw }, r.runs + r.trends > 0, s4('n_delmc_off')), 'F98')),
    ]),
    sub('rk:impact', s4('m_impact'), [
      { ...m.feature('F43', 'F43'), key: 'rk:imp', label: s4('m_impwin'), act: { do: 'open', id: 'F43', props: { tab: 'analyze' } } },
      { ...m.feature('F36'), key: 'rk:cmp', label: s4('m_cmpbase'), note: s4('n_cmpbase') },
      sep(lock(write(dlg('rk:delimp', s4('m_delimp'), s4('dl_imp_n'), 'delete', { only: 'impact' }), r.impact > 0, s4('n_delimp_off')), 'F98')),
    ]),
  ];
}

function delAll(ctx?: any) {
  const t = ctx.t, it = { key: 'rk:delall', label: t('ws.s4.m_delall'), badge: t('ws.bar.new'), note: t('ws.s4.n_delall'), act: { do: 'open', id: 'F98', props: { dlg: 'delete' } } };
  const why = !canEdit(ctx.role) ? t('ws.s4.n_viewer') : (ctx.risk || {}).stored > 0 ? '' : t('ws.s4.n_delall_off');
  return edLock(ctx, why ? { ...it, disabled: true, reason: why, note: why } : it, 'F98');
}

export function buildMenuBar(ctx?: any) {
  const { t } = ctx, m = mk(ctx), P = ctx.panels || {};
  const sep = m.sep;
  const noWin = (ctx.windows || []).length ? {} : { disabled: true, reason: t('ws.bar.no_windows') };
  const groups = {
    project: [
      { key: 'home', label: t('ws.bar.projects_home'), hint: 'F11', act: { do: 'home' } },
      { key: 'new', label: t('ws.bar.new_project'), act: { do: 'new-project' } },
      m.feature('F190'),
      m.feature('F05'), m.feature('F23'),
      sep(m.feature('F16')), m.feature('F12'),
      ...projectItems(m, ctx),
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
      sep(m.feature('F26')), m.feature('F09'), m.feature('F01'), m.feature('F15'), m.feature('F21'), m.feature('F49'), m.feature('F108'), m.feature('F31'),
      sep(scriptMenu(m, ctx)),
    ],
    filter: [m.feature('F24'), m.feature('F20'), { key: 'clear', label: t('ws.bar.clear_filter'), act: { do: 'clear-filter' } }],
    // Spider's Calculation menu: each algorithm has its options, then the command that runs it.
    calc: [
      optOf(m, t, 'cpm', 'F19', 'cpm'), cmdOf(t, 'cpm', 'F9', ctx),
      sep(optOf(m, t, 'level', 'F18')), cmdOf(t, 'level', 'Ctrl+F9', ctx),
      sep(optOf(m, t, 'costs', 'F19', 'costs')), cmdOf(t, 'costs', 'F8', ctx),
      sep(optOf(m, t, 'peaks', 'F19', 'peaks')), cmdOf(t, 'peaks', 'Ctrl+F8', ctx),
      sep(m.feature('F10')), m.feature('F44'), m.feature('F25'),
      ...REPORTS.map((r?: any, i?: any) => (i ? repOf(m, t, r, ctx) : sep(repOf(m, t, r, ctx)))),
    ],
    risk: [m.tab('risk', t('ws.bar.risk_view')), { key: 'sub:risk.weather', label: t('shell.sub_risk_weather'), act: { do: 'sub', tab: 'risk', sub: 'weather' } }, sep({ ...m.feature('F43', 'F43'), label: t('ws.s4.m_analyze') }), ...riskMenu(m, ctx), sep(m.feature('F63', 'F63')), m.feature('F61', 'F61'), sep(delAll(ctx))],
    reports: [m.tab('reports', t('ws.bar.reports_view')), sep(m.feature('F47')), m.feature('F99'), m.feature('F55'), m.feature('F72'), m.feature('F53'), m.feature('F46')],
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
      ...(ctx.windows || []).map((w?: any) => ({ key: 'w:' + w.key, label: w.name, hint: w.id, on: !!w.on, act: { do: 'focus', key: w.key } })),
      { key: 'next', label: t('ws.bar.next_view'), hint: 'F6', act: { do: 'next-view' }, sep: !!(ctx.windows || []).length },
      { key: 'prev', label: t('ws.bar.prev_view'), hint: 'Shift+F6', act: { do: 'prev-view' } },
      { key: 'home', label: t('ws.bar.projects_home'), hint: 'F11', act: { do: 'home' } },
      { key: 'closeall', label: t('ws.bar.close_all'), act: { do: 'close-all' }, ...noWin },
      { key: 'cascade', label: t('ws.bar.cascade'), act: { do: 'cascade' }, ...noWin },
      { key: 'tile', label: t('ws.bar.tile'), act: { do: 'tile' }, ...noWin },
    ],
    help: [
      { ...m.feature('F220'), key: 'hp:howto', badge: t('ws.bar.new'), label: t('ws.ph.menu_howto_center'), act: { do: 'open', id: 'F220' } },
      { ...m.feature('F221'), key: 'hp:learn', badge: t('ws.bar.new'), label: t('learn.menu_label'), act: { do: 'open', id: 'F221' } },
      { key: 'hp:glossary', label: t('ws.ph.menu_glossary_item'), act: { do: 'glossary' } },
      { key: 'help', label: t('ws.bar.help'), act: { do: 'help' } },
      // A-05: Hotkeys opens F28 on its Hotkeys tab; API description, What's new and Support are tabs of the F92 Help pages window.
      { ...m.feature('F28'), key: 'hk', sep: true, badge: t('ws.bar.new'), hint: t('ws.uiam.hk_opens'), label: t('ws.uiam.hotkeys'), act: { do: 'open', id: 'F28', props: { tab: 'keys' } } },
      { ...m.feature('F92'), ...(ctx.features.get('F30') ? {} : { disabled: true, reason: t('ws.shell.not_available') }), key: 'hp:api', badge: t('ws.bar.new'), label: t('ws.uiam.api'), act: { do: 'open', id: 'F92', props: { page: 'api' } } },
      { ...m.feature('F92'), key: 'hp:news', badge: t('ws.bar.new'), label: t('ws.uiam.news'), act: { do: 'open', id: 'F92', props: { page: 'news' } } },
      { ...m.feature('F92'), key: 'hp:support', badge: t('ws.bar.new'), label: t('ws.uiam.support'), act: { do: 'open', id: 'F92', props: { page: 'support' } } },
      { ...m.feature('F102'), key: 'hp:tour', badge: unseenCount() ? String(unseenCount()) : t('ws.bar.new'), label: t('ws.wn.menu'), act: { do: 'open', id: 'F102' } },
      m.feature('F174'), // COM-002 Community
      sep(m.feature('F27')), m.feature('F38'), m.feature('F42'), m.feature('F28'), m.feature('F29'),
    ],
  };
  // items an admin bound to a script (S-03 Bindings): added at the end of their menu; a viewer sees them off
  const bound = (ctx.bound || []).map((b?: any, i?: any) => ({ g: b.where, it: { key: 'bind:' + b.id, label: b.arg, sep: ctx.bound.findIndex((x?: any) => x.where === b.where) === i, act: { do: 'binding', menu: b.where, label: String(b.arg).trim() }, ...(canEdit(ctx.role) ? {} : { disabled: true, reason: t('ws.bar.viewer_ro') }) } }));
  return GROUP_IDS.map((id?: any) => ({ id, label: t('ws.bar.g_' + id), items: [...(groups as Record<string, any>)[id].filter(Boolean), ...bound.filter((x?: any) => x.g === id).map((x?: any) => x.it)] }));
}

/** Toolbar: the four calculation commands, Undo, Save and the Dock menu of the focused window. */
export function toolbarModel(ctx?: any) {
  const { t } = ctx, m = mk(ctx);
  const viewer = !canEdit(ctx.role);
  const focused = (ctx.windows || []).length > 0;
  return [
    ...CALC.map(([c, hint]: any) => ({ key: 'calc:' + c, label: t('ws.bar.c_' + c), hint, act: { do: 'calc', cmd: c }, ...calcOff(ctx) })),
    { key: 'sep1', sep: true },
    { key: 'undo', label: t('ws.bar.undo'), act: { do: 'undo' }, hint: 'Ctrl+Z', ...m.undo() },
    { key: 'save', label: t('ws.bar.save'), act: { do: 'save' }, ...(viewer ? { disabled: true, reason: t('ws.bar.viewer_ro') } : ctx.saveOff ? { locked: true, reason: ctx.saveOff } : {}) }, // E-03: over the cap Save stays focusable (aria-disabled) and the refusal text is its reason
    { key: 'dock', label: t('ws.bar.dock'), menu: 'dock', ...(focused ? {} : { disabled: true, reason: t('ws.bar.no_windows') }) },
  ];
}

/** The Dock menu of the toolbar: dock the focused window, or float it. */
export function dockItems(ctx?: any) {
  const { t } = ctx;
  return [['left', 'ws.win.dock_left'], ['right', 'ws.win.dock_right'], ['bottom', 'ws.win.dock_bottom'], ['center', 'ws.win.dock_center'], ['float', 'ws.win.float']]
    .map(([zone, k]: any) => ({ key: 'dock:' + zone, label: t(k), act: { do: 'dock', zone, key: ctx.focusKey || null } }));
}
