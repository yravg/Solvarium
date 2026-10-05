// The workspace API: what a feature window may use of the app. A window never touches App internals directly; it calls
// these functions, so the app can change underneath and a feature can be tested against a stub app (scripts/test-workspace.mjs).
// `app` is the App instance (state/workspace.js adds wsCommit / wsSetExt / wsOpen ... to it). Build with makeApi(app).
//
//   api.project()            the day-grid project in the open version (never mutate it: build a copy and api.commit it)
//   api.cpm()                the CPM the screens show (Spider profile when on, else the day grid); null until ready
//   api.unit()               'wd' | 'd'
//   api.commit(project, label)   the ONE way to change the schedule: same path as Data-tab Apply and the agent's Accept
//                                (undo snapshot, Spider source follows, CPM re-solved, plan re-levelled, update feed, toast).
//                                Returns { ok, error?, cpm? }. Not ok = nothing changed. A viewer is refused (commit and setExt).
//   api.ext(featureId)       data a feature keeps ON the project (saved with every version, cloned by Save version)
//   api.setExt(featureId, data, label)   write it (undo snapshot, no re-solve). Use for notes, user fields, layouts, ...
//   api.prefs(featureId)     { get(key, def), set(key, value) } per-user settings in localStorage (airl.ws.<featureId>.<key>)
//   api.selection()          selected activity ids (Gantt / Data selection) ; api.select(ids)
//   api.open(featureId, props) / api.close(featureId) / api.goTab(tab)   open another feature window, close, switch main tab
//   api.toast(text) / api.log(kind, title, detail)   toast and the updates feed
//   api.role()               'viewer' | 'planner' | 'admin' ('viewer' also when the project role is viewer)
//   api.t(key, vals)         i18n (keys ws.<area>.<slug> in src/i18n/ws/<cluster>.js, English + Indonesian)
//   api.tip(text, keys)      props for any element: spread on it ({...api.tip('Export', ['Ctrl+E'])}); the shared tooltip (quick/TipLayer.jsx) shows
//                            the text and the keys after 500 ms of hover or on keyboard focus
//   api.contextMenu(scope, items)   add right-click items: scope 'window:<featureId>' | 'css:<selector>' | 'any'; items [{ key, label, hint?, onClick(ctx),
//                            disabled?, reason? }] or (ctx) => items. Returns the off() function. "What is this?" and window actions are added for you.
//   api.contextMenu({ x, y, items: [{ id, label, run }] })   open a menu now at a point (the form the window kit's onCtx uses); same look as the registered ones
//   data-tip / data-help      attributes on any element: data-tip='text' (+ data-tip-keys) is the tooltip, data-help='<scope>' (a feature id, a main tab, 'F18:run',
//                            'term:hammock') is what "What is this?" opens through logic/helpFor.js. Without them the tooltip falls back to title / aria-label /
//                            label / placeholder / visible text (logic/ctrlName.js), and the help scope to data-ctx, then the window or tab. One delegated listener in quick/TipLayer.jsx.
//   api.engine()             the engine module (Engine.solveCPM ...). Read-only use: engine.js is trusted math.
//   api.app                  escape hatch for what is not listed here; prefer adding a function here.
import { tr } from '../i18n/index.js';
import { registerContextMenu, menuFromItems } from './logic/tips.js';
import { getQuick } from './logic/quick.js';
import { getRole, canEdit, trialExpired } from '../projects/role.js';

const openMenuAt = ({ x, y, title, items }) => { const m = menuFromItems(items); if (m.length) getQuick().menu({ x, y, title: title || '', items: m }); return m.length > 0; };
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked: the value stays in memory only */ } };

export function makeApi(app) {
  // a viewer by the workspace role or by the project role (signed in as one, F74 "View as"); every write of a window is refused here, with the reason
  const role = () => (canEdit(getRole()) ? (app.state && app.state.role) || 'planner' : 'viewer');
  const write = (go) => { if (role() !== 'viewer') return go(); const error = tr(trialExpired() ? 'trial.reason_expired' : 'ws.cmd.reason_viewer'); if (app.toastUndo) app.toastUndo(error); return { ok: false, error }; }; // T-15-03: the expired trial names itself
  return {
    app,
    project: () => app.project,
    cpm: () => (app.cpmForView ? app.cpmForView() : app.baseline),
    unit: () => (app.unit ? app.unit() : 'd'),
    commit: (project, label) => write(() => app.wsCommit(project, label)),
    ext: (id) => ((app.project && app.project.ext && app.project.ext[id]) || null),
    setExt: (id, data, label) => write(() => app.wsSetExt(id, data, label)),
    prefs: (id) => ({ get: (k, d) => lsGet('airl.ws.' + id + '.' + k, d), set: (k, v) => lsSet('airl.ws.' + id + '.' + k, v) }),
    selection: () => ((app.state && app.state.selection) ? (Array.isArray(app.state.selection) ? app.state.selection : [app.state.selection]) : []),
    select: (ids) => app.setState({ selection: ids && ids.length ? (ids.length === 1 ? ids[0] : ids) : null }),
    open: (id, props, mode) => (app.wsOpen ? app.wsOpen(id, props, mode) : undefined),
    close: (id) => (app.wsClose ? app.wsClose(id) : undefined),
    goTab: (tab) => app.setState({ tab }),
    toast: (text, ms) => (app.toastUndo ? app.toastUndo(text, ms) : undefined),
    log: (kind, title, detail) => (app.pushUpdate ? app.pushUpdate(kind, title, detail) : undefined),
    role,
    t: (key, vals) => tr(key, vals),
    tip: (text, keys = []) => ({ 'data-tip': text, 'data-tip-keys': keys.join('|') }),
    contextMenu: (scope, items) => (scope && typeof scope === 'object' && !items ? openMenuAt(scope) : registerContextMenu(scope, items)),
    engine: () => app.E,
  };
}
