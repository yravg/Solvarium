// Window manager actions mixed into App (U02 + U01 + F02): state.ws holds the open windows (workspace/logic/dock.js shape),
// every change goes through wsSet (functional setState) and is auto-saved per user and project (logic/layouts.js).
// workspace/api.js calls wsOpen / wsClose; WindowHost.jsx renders state.ws and calls the rest.
//
//   wsOpen(featureId, props) -> { ok, key?, error? }   open (or focus) a feature window; props reach the window as `props`
//   wsClose(featureIdOrKey)   wsFocus(key)   wsDrop(gid, target, key?)   wsKeySnap(dir)   wsToggleMax(gid)   wsMin(gid, on)
//   wsSaveLayout(name) / wsRestoreLayout(name) / wsDeleteLayout(name) / wsLayouts() / wsResetLayout()
//   wsShellInfo() -> { code, version, name, count, dataDate, stamp, dirty, role, selected, view }
import * as D from '../workspace/logic/dock.js';
import * as L from '../workspace/logic/layouts.js';
import * as SH from '../workspace/logic/shell.js';
import { pushRecent } from '../workspace/logic/projectWindow.js';
import { canOpen } from '../workspace/registry.js';
import { makeApi } from '../workspace/api.js';
import { tr } from '../i18n/index.js';

export const wsInitial = () => D.emptyWs();
const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const RECENT_KEY = 'airl.ws.U01.recent', FAVS_KEY = 'airl.ws.U01.favs'; // the same keys api.prefs('U01') reads
const lsGet = (k, d) => { try { const v = store().getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { store().setItem(k, JSON.stringify(v)); } catch { /* storage blocked: kept for this session only */ } };

export const wsWindowActions = {
  // ---------- features ----------
  // The descriptors: WindowHost hands over the Vite-collected list (workspace/features.js); wsRegister adds one at run time (tests).
  wsSetFeatureList(list) { this._wsFeatureList = list || []; },
  wsRegister(desc) { this._wsExtra = [...(this._wsExtra || []).filter(d => d.id !== desc.id), desc]; },
  wsFeatures() {
    const m = new Map();
    for (const d of [...(this._wsFeatureList || []), ...(this._wsExtra || [])]) m.set(d.id, d);
    return [...m.values()];
  },
  wsFeature(id) { return this.wsFeatures().find(f => f.id === id) || null; },
  wsFeatureName(id) { const f = this.wsFeature(id); return f ? f.name : id; },
  wsApi() { return this._wsApi || (this._wsApi = makeApi(this)); },
  wsRole() { return (this.state && this.state.role) || 'planner'; },
  wsUser() { return this._wsUser || 'local'; },
  wsProjectKey() {
    const c = this._custom && this._custom.proj;
    return c && this.state.datasetKey === 'custom' ? 'p:' + c.id : 'ds:' + this.state.datasetKey;
  },
  wsHostSize() { return (this._wsHostSize && this._wsHostSize()) || { w: 1400, h: 800 }; },
  wsToast(text) { if (this.toastUndo) this.toastUndo(text); },

  // ---------- state + persistence ----------
  wsSet(fn) { this.setState(s => ({ ws: fn(s.ws || D.emptyWs()) }), () => this.wsPersist()); },
  wsPersist() {
    if (!this._wsLoadedFor) this._wsLoadedFor = this.wsProjectKey();
    L.saveCurrent(store(), this.wsUser(), this._wsLoadedFor, this.state.ws || D.emptyWs());
  },
  wsKnown() { const f = this.wsFeatures(); return f.length ? f.map(d => d.id) : null; },
  // The project changed (or first mount): bring that project's last layout for this user.
  wsLoadFor(key) {
    if (key === this._wsLoadedFor) return;
    this._wsLoadedFor = key;
    const ws = D.fitToHost(L.loadCurrent(store(), this.wsUser(), key, this.wsKnown()), this.wsHostSize());
    this.setState({ ws });
  },

  // ---------- open / close ----------
  wsOpen(id, props) {
    const f = this.wsFeature(id);
    if (!f) { this.wsToast(tr('ws.w1.unknown_feature', { id })); return { ok: false, error: 'unknown feature' }; }
    const g = canOpen(f, this.wsRole());
    if (!g.ok) { this.wsToast(tr('ws.w1.cannot_open', { name: f.name, reason: g.reason })); return { ok: false, error: g.reason }; }
    if (id !== 'U01') lsSet(RECENT_KEY, pushRecent(lsGet(RECENT_KEY, []), id)); // the launcher itself is not a "recent screen"
    if (typeof f.load !== 'function') {
      try { f.open(this.wsApi(), props); } catch (e) { this.wsToast(tr('ws.w1.open_failed', { name: f.name, reason: (e && e.message) || String(e) })); return { ok: false, error: String(e) }; }
      return { ok: true };
    }
    const key = D.nextKey((this.state && this.state.ws) || D.emptyWs(), f);
    this.wsSet(ws => D.openWin(ws, f, props, this.wsHostSize()));
    return { ok: true, key };
  },
  wsKeyOf(idOrKey) {
    const ws = this.state.ws || D.emptyWs();
    if (ws.wins[idOrKey]) return idOrKey;
    const all = Object.keys(ws.wins).filter(k => ws.wins[k].id === idOrKey);
    return all.includes(ws.focus) ? ws.focus : all[all.length - 1] || null;
  },
  wsClose(idOrKey) { const k = this.wsKeyOf(idOrKey); if (k) this.wsSet(ws => D.closeWin(ws, k)); },
  wsIsOpen(id) { return !!this.wsKeyOf(id); },
  wsRecent() { return lsGet(RECENT_KEY, []); },
  wsFavs() { return lsGet(FAVS_KEY, []); },

  // ---------- window manager ----------
  wsFocus(key) { this.wsSet(ws => D.focusWin(ws, key)); },
  wsSetActive(gid, key) { this.wsSet(ws => D.setActive(ws, gid, key)); },
  wsMove(gid, x, y) { this.wsSet(ws => D.moveGroup(ws, gid, x, y, this.wsHostSize())); },
  wsResize(gid, rect) { this.wsSet(ws => D.resizeGroup(ws, gid, rect, this.wsHostSize())); },
  wsDock(gid, zone) { this.wsSet(ws => D.dockGroup(ws, gid, zone)); },
  wsFloat(key, rect) { this.wsSet(ws => D.floatWin(ws, key, rect, this.wsHostSize())); },
  wsJoin(key, gid) { this.wsSet(ws => D.joinGroup(ws, key, gid)); },
  wsDrop(gid, target, key) { this.wsSet(ws => D.applyDrop(ws, gid, target, this.wsHostSize(), key ? { key } : {})); },
  wsToggleMax(gid) { this.wsSet(ws => D.toggleMax(ws, gid)); },
  wsMin(gid, on) { this.wsSet(ws => D.setMin(ws, gid, on)); },
  wsDockSize(zone, px) { this.wsSet(ws => D.setDockSize(ws, zone, px, this.wsHostSize())); },
  wsSetPanel(k, on) { this.wsSet(ws => D.setPanel(ws, k, on)); },
  wsKeySnap(dir) {
    const ws = this.state.ws, g = ws && ws.focus && D.groupOf(ws, ws.focus);
    if (g) this.wsSet(w => D.keySnap(w, g.gid, dir, this.wsHostSize()));
  },
  wsFocusIndex(n) { this.wsSet(ws => D.focusIndex(ws, n)); },
  wsFitHost() { this.setState(s => ({ ws: D.fitToHost(s.ws || D.emptyWs(), this.wsHostSize()) })); },

  // ---------- layouts ----------
  wsResetLayout() { this.wsSet(() => D.emptyWs()); },
  wsLayouts() { return L.listNamed(store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey()); },
  wsSaveLayout(name) {
    const ok = L.saveNamed(store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey(), name, this.state.ws || D.emptyWs());
    this.setState(s => ({ wsRev: (s.wsRev || 0) + 1 }));
    return ok;
  },
  wsRestoreLayout(name) {
    const ws = L.loadNamed(store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey(), name, this.wsKnown());
    if (ws) this.wsSet(() => D.fitToHost(ws, this.wsHostSize()));
    return !!ws;
  },
  wsDeleteLayout(name) { L.deleteNamed(store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey(), name); this.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); },
  // "Save current layout..." from the View menu: the Windows window (U02) has the name field.
  wsSaveLayoutPrompt() { this.wsOpen('U02', { save: true }); },

  // ---------- shell info (status bar, health strip, window title) ----------
  wsDirty() {
    const c = this._custom && this._custom.proj;
    const cur = { cutoffId: c && this.state.datasetKey === 'custom' ? c.cutoffId : 'ds:' + this.state.datasetKey, rev: this.state.editRev };
    if (!this._wsClean || this._wsClean.cutoffId !== cur.cutoffId) this._wsClean = cur;
    return SH.isDirty(this._wsClean, cur);
  },
  wsShellInfo() {
    const p = this.project, c = this._custom && this._custom.proj && this.state.datasetKey === 'custom' ? this._custom.proj : null;
    const a = this.projActive ? this.projActive() : null;
    let stamp = '';
    try { stamp = this.calcStamp ? this.calcStamp() : ''; } catch { stamp = ''; }
    return {
      code: c ? c.code : '', version: c ? c.label : '', name: p ? p.name : '', count: p && p.activities ? p.activities.length : 0,
      dataDate: a && a.cutoff ? a.cutoff.cutoff_date : '', start: this.state.startDate || '', stamp, dirty: this.wsDirty(), role: this.wsRole(),
      selected: SH.selectionCount(this.state.selection), tab: this.state.tab,
    };
  },
};
