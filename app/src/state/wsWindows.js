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
import * as UN from '../workspace/logic/unsaved.ts';
import { pushRecent, RECENT_MAX } from '../workspace/logic/projectWindow.js';
import { spiderOpt } from '../util/userPrefs.js';
import { canOpen, runtimeFeatures } from '../workspace/registry.js';
import { makeApi } from '../workspace/api.js';
import { getPanels } from '../workspace/logic/panels.js';
import { paneRoute } from '../workspace/logic/homePane.js';
import { tr } from '../i18n/index.js';
import { isDemoSandbox } from '../projects/account.js';
import { toasts } from '../workspace/shell/toastStore.js';
import { readTenant, saveTenant, ALERTS_FEATURE } from '../workspace/logic/tenantConfig.js';
import { savedOrg } from '../projects/account.js';
import { linkFilterText } from '../workspace/logic/ganttPanes.js';
import { bindingsOf, comboOf, normCombo } from '../workspace/logic/bindingsCore.js';
import { activeProjectId, isFeatureHidden } from '../workspace/logic/memberHidden.js';

export const wsInitial = () => D.emptyWs();
const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const RECENT_KEY = 'airl.ws.U01.recent', FAVS_KEY = 'airl.ws.U01.favs'; // the same keys api.prefs('U01') reads
const lsGet = (k, d) => { try { const v = store().getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { store().setItem(k, JSON.stringify(v)); } catch { /* storage blocked: kept for this session only */ } };

export const wsWindowActions = {
  // ---------- features ----------
  // The descriptors: WindowHost hands over the Vite-collected list (workspace/features.js); wsRegister adds one at run time (tests).
  // WindowHost is lazy, so an open can come before it hands the list over (wsOpen queues it); the queue runs right after, outside the render
  wsSetFeatureList(list) {
    this._wsFeatureList = list || [];
    const q = this._wsQueued || []; this._wsQueued = null;
    if (q.length) Promise.resolve().then(() => { q.forEach(a => this.wsOpen(...a)); if (this.viewUrlWrite) this.viewUrlWrite(true); });
  },
  wsRegister(desc) { this._wsExtra = [...(this._wsExtra || []).filter(d => d.id !== desc.id), desc]; },
  wsFeatures() {
    const m = new Map(), pid = activeProjectId(this);
    for (const d of [...(this._wsFeatureList || []), ...(this._wsExtra || []), ...runtimeFeatures()]) if (!isFeatureHidden(d, pid)) m.set(d.id, d); // PLG-003: installed extensions' x: windows last
    if (this.tenantCfg().alerts === false) m.delete(ALERTS_FEATURE); // UI-004: Alerts appears only when the tenant enables it
    return [...m.values()];
  },
  // UI-004 / WS-002: what this tenant sees (tab set, checks name, Optimize, Alerts, home sections). Per organisation; this browser when none.
  tenantKey() { const s = store(); return (s && savedOrg(s)) || 'local'; },
  tenantCfg() { const s = store(); return s ? readTenant(s, this.tenantKey()) : readTenant({ getItem: () => null }, 'local'); },
  tenantSave(cfg) { const c = saveTenant(store(), this.tenantKey(), cfg); this.setState(s => ({ tenantRev: (s.tenantRev || 0) + 1 })); return c; },
  // PLG-003: an extension window registered or left (workspace/registry.js onRuntimeChange): close its window when it left, re-render the lists
  wsRuntimeChanged(ev) {
    if (ev && ev.type === 'unregister' && Object.values((this.state.ws || D.emptyWs()).wins || {}).some(w => w.id === ev.id)) this.wsClose(ev.id);
    this.setState(s => ({ wsRuntimeRev: (s.wsRuntimeRev || 0) + 1 }));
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
  // An error toast with Details (the technical message) and, when the raiser gives a retry action, Retry (U11 SP-UX-11-02).
  toastCalcFailed(error, retry) { this.toastError(tr('ws.act.failed_calc'), { details: error, retry }); },
  toastError(text, extra) { toasts.attach(text, extra); if (this.toastUndo) this.toastUndo(text); },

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
    const prev = this.state && this.state.ws;
    this._wsLoadedFor = key;
    let ws = isDemoSandbox() && key === 'ds:custom' ? D.emptyWs() : D.fitToHost(L.loadCurrent(store(), this.wsUser(), key, this.wsKnown()), this.wsHostSize());
    if (typeof window !== 'undefined' && window.location) {
      const h = String(window.location.hash || ''), q = String(window.location.search || '');
      const hasTab = /(?:^|[#&])tab=/.test(h), hasRight = /(?:^|[?&])r=/.test(q) || /(?:^|[#&])r=/.test(h);
      if (hasTab && !hasRight && Array.isArray(ws.groups) && ws.groups.some(g => g && g.mode === 'dock' && g.zone === 'center' && !g.min)) {
        ws = { ...ws, groups: ws.groups.map(g => (g && g.mode === 'dock' && g.zone === 'center' ? { ...g, min: true } : g)) };
      }
    }
    const prevHome = prev && this.state && this.state.tab === 'home' && (prev.groups || []).find(g => g.mode === 'dock' && g.zone === 'home' && g.keys.length);
    if (prevHome && !(ws.groups || []).some(g => g.mode === 'dock' && g.zone === 'home')) {
      const wins = { ...ws.wins };
      for (const k of prevHome.keys) if (prev.wins && prev.wins[k]) wins[k] = prev.wins[k];
      ws = { ...ws, wins, groups: [...ws.groups, { ...prevHome, keys: [...prevHome.keys] }], dock: { ...ws.dock, home: prev.dock && prev.dock.home ? prev.dock.home : ws.dock.home } };
    }
    this.setState({ ws });
  },

  // ---------- open / close ----------
  // mode: 'float' (default) | 'dock-right' | 'dock-left' | 'dock-bottom' | 'dock-center' | 'dock-home' | 'tab' (join the group of the latest other window): the U01 Click / Ctrl+Click / Shift+Click.
  // On Home a plain open lands in the work pane, the dock zone `home` (home-hub HUB-002); 'dock-home' asks for it from any caller.
  wsOpen(id, props, mode) {
    // the window layer is a lazy chunk (bundle plan step 4): a window asked for before the list arrives is queued, and
    // whichever hands the list over first (WindowHost or this import) runs the queue. Browser only: node tests keep the plain refusal.
    if (!this._wsFeatureList && !this.wsFeature(id) && typeof window !== 'undefined') {
      (this._wsQueued = this._wsQueued || []).push([id, props, mode]);
      // a failed chunk load is left to WindowHost, which hands the list over when it mounts
      import('../workspace/features.js').then(m => { if (!this._wsFeatureList) this.wsSetFeatureList(m.FEATURES); }, () => {});
      return { ok: true, queued: true };
    }
    const f = this.wsFeature(id);
    const ws0 = (this.state && this.state.ws) || D.emptyWs(), route = paneRoute({ tab: this.state && this.state.tab, mode, feature: f, paneW: ws0.dock.home || D.DOCK_DEFAULT.home });
    if (route === 'pane') mode = 'dock-home';
    else if (route === 'float-note') { mode = 'float'; this.wsToast(tr('ws.hub.too_narrow', { name: f.name })); } // Q6: a window too wide for the pane
    if (isFeatureHidden(f || id, activeProjectId(this))) { this.wsToast(tr('ws.w1.cannot_open', { name: f ? f.name : id, reason: 'Hidden by People & Access' })); return { ok: false, error: 'hidden feature' }; }
    if (!f) { this.wsToast(tr('ws.w1.unknown_feature', { id })); return { ok: false, error: 'unknown feature' }; }
    const g = canOpen(f, this.wsRole());
    if (!g.ok && !g.edition) { this.wsToast(tr('ws.w1.cannot_open', { name: f.name, reason: g.reason })); return { ok: false, error: g.reason }; }
    if (id !== 'U01') lsSet(RECENT_KEY, pushRecent(lsGet(RECENT_KEY, []), id, Math.max(0, Math.min(50, +spiderOpt('recentLen', RECENT_MAX) || 0)))); // the launcher itself is not a "recent screen"
    if (typeof f.load !== 'function') {
      try { f.open(this.wsApi(), props); } catch (e) { this.wsToast(tr('ws.w1.open_failed', { name: f.name, reason: (e && e.message) || String(e) })); return { ok: false, error: String(e) }; }
      this.wsBind({ trigger: 'win_open', window: id });
      return { ok: true };
    }
    const key = D.nextKey((this.state && this.state.ws) || D.emptyWs(), f);
    this.wsSet(ws0 => {
      let ws = D.openWin(ws0, f, props, this.wsHostSize());
      const g = D.groupOf(ws, key);
      if ((mode === 'dock-right' || mode === 'dock-left' || mode === 'dock-bottom' || mode === 'dock-center' || mode === 'dock-home') && g) {
        ws = D.dockGroup(ws, g.gid, mode.slice(5));
      }
      const gNow = D.groupOf(ws, key);
      if (mode === 'float' && gNow && gNow.mode === 'dock') {
        ws = D.floatWin(ws, key, null, this.wsHostSize());
      }
      // the work pane shows on Home only: a window already in it, opened again from another tab, floats so it is seen
      if (mode !== 'dock-home' && gNow && gNow.zone === 'home' && this.state && this.state.tab !== 'home') {
        ws = D.floatWin(ws, key, null, this.wsHostSize());
      }
      if (mode === 'dock-home' && gNow) {
        const hg = D.groupOf(ws, key);
        if (hg && hg.min) ws = D.setMin(ws, hg.gid, false);
      } // a collapsed pane opens again
      else if (mode === 'tab' && gNow) {
        const other = D.visibleOrder(ws).filter(k => k !== key && ws.wins[k].id !== 'U01').pop(), tg = other && D.groupOf(ws, other);
        if (tg && tg.gid !== gNow.gid) ws = D.joinGroup(ws, key, tg.gid);
      }
      return ws;
    });
    this.wsBind({ trigger: 'win_open', window: id });
    return { ok: true, key };
  },
  // Script bindings (S-03): an event happened; the bindings that match run their script as a proposal. The runtime (and the script engine under it) loads only when the
  // project has an enabled binding for this trigger, so a project without bindings pays nothing.
  wsBind(ev) {
    if (ev.trigger === 'calc_after') this.wsHook('cpm.solved');
    if (!bindingsOf(this.project).some(b => b.enabled && b.trigger === ev.trigger)) return null;
    return import('../workspace/logic/bindingsRuntime.js').then(m => m.fireEvent(this.wsApi(), ev)).catch(() => []);
  },
  // PLG-042: an extension hook point (cpm.solved, project.saved); plugins/hooks.js loads only when a started extension has a hook (boot.js sets _xHooks).
  // Never awaited by the caller: a hook only warns, it never holds back the save or the calculation.
  wsHook(point, ev) {
    if (this._xMods && this._xMods.size) import('../plugins/modHost.js').then(m => m.modEvent(point)).catch(() => null); // MOD-008: mod bands / status items refresh
    if (!this._xHooks || !this._xHooks.size) return null;
    return import('../plugins/hooks.js').then(m => m.fireHooks(this.wsApi(), point, ev)).catch(() => []);
  },
  // a keydown that is a bound key combination: swallowed here, the binding runs (WindowHost calls this before the shell keys). Returns true when it took the key.
  wsBindKey(e) {
    if (!(e.ctrlKey || e.altKey)) return false;
    const combo = comboOf(e), hit = bindingsOf(this.project).some(b => b.enabled && b.trigger === 'key' && normCombo(b.arg) === combo);
    if (!hit) return false;
    e.preventDefault();
    const ws = this.state.ws, win = ws && ws.focus && ws.wins[ws.focus];
    this.wsBind({ trigger: 'key', key: combo, window: win ? win.id : '' });
    return true;
  },
  wsKeyOf(idOrKey) {
    const ws = this.state.ws || D.emptyWs();
    if (ws.wins[idOrKey]) return idOrKey;
    const all = Object.keys(ws.wins).filter(k => ws.wins[k].id === idOrKey);
    return all.includes(ws.focus) ? ws.focus : all[all.length - 1] || null;
  },
  wsClose(idOrKey) { const k = this.wsKeyOf(idOrKey); if (k) { const w = this.state.ws.wins[k]; this.wsSet(ws => D.closeWin(ws, k)); if (w) this.wsBind({ trigger: 'win_close', window: w.id }); } },
  // Window > Close all: the windows only. The edits live in the open project, so nothing is lost and no prompt is raised (wsGuard is for leaving the project).
  wsCloseAll() { this.wsSet(ws => Object.keys(ws.wins).reduce((w, k) => D.closeWin(w, k), ws)); },
  wsGroupOfKey(key) { const ws = this.state.ws; return ws && key ? D.groupOf(ws, key) : null; },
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
  wsArrange(how) { this.wsSet(ws => D.arrange(ws, how, this.wsHostSize())); }, // Window > Cascade / Tile
  wsMin(gid, on) { this.wsSet(ws => D.setMin(ws, gid, on)); },
  // UX-13: a screen switch tucks the floating windows that were already open into the tray (one click brings each back); docked windows
  // and a window opened by the same click stay. `before` = the window keys open before the switch.
  wsTuckFloats(before) {
    const old = new Set(before || []);
    this.wsSet(ws => ws.groups.filter(g => g.mode === 'float' && !g.max && !g.min && g.keys.every(k => old.has(k)) && !g.keys.some(k => (ws.wins[k] || {}).id === 'U01')).reduce((w, g) => D.setMin(w, g.gid, true), ws));
  },
  wsDockSize(zone, px) { this.wsSet(ws => D.setDockSize(ws, zone, px, this.wsHostSize())); },
  wsSetPanel(k, on) { this.wsSet(ws => D.setPanel(ws, k, on)); },
  wsKeySnap(dir) {
    const ws = this.state.ws, g = ws && ws.focus && D.groupOf(ws, ws.focus);
    if (g) this.wsSet(w => D.keySnap(w, g.gid, dir, this.wsHostSize()));
  },
  wsFocusIndex(n) { this.wsSet(ws => D.focusIndex(ws, n)); },
  wsFitHost() { this.setState(s => ({ ws: D.fitToHost(s.ws || D.emptyWs(), this.wsHostSize()) })); },

  // ---------- layouts ----------
  wsLk() { return [store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey()]; },
  wsBump() { this.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); },
  // The layout before a Reset / preset / named restore is kept once, for "Restore last auto-saved layout".
  wsKeepPrev() { L.keepPrevious(...this.wsLk()); },
  wsLayoutName() { return L.currentName(...this.wsLk()); },
  wsNameLayout(n) { L.setCurrentName(...this.wsLk(), n); this.wsBump(); },
  wsLastAuto() { return L.loadPrevious(...this.wsLk(), this.wsKnown()); },
  wsAutoInfo() { return L.currentInfo(...this.wsLk()); },
  wsResetLayout() { this.wsKeepPrev(); this.wsSet(() => D.emptyWs()); this.wsNameLayout(''); },
  wsRestorePrevious() {
    const p = this.wsLastAuto();
    if (!p) return false;
    this.wsKeepPrev(); this.wsSet(() => D.fitToHost(p.ws, this.wsHostSize())); this.wsNameLayout('');
    return true;
  },
  wsLayouts() { return L.listNamed(...this.wsLk()); },
  wsSaveLayout(name) {
    const ok = L.saveNamed(...this.wsLk(), name, this.state.ws || D.emptyWs());
    if (ok) L.setCurrentName(...this.wsLk(), String(name).trim());
    this.wsBump();
    return ok;
  },
  // Ctrl+Alt+S: save over the layout in use; with none named yet, the header Layout menu opens so it can be named.
  wsSaveCurrentLayout() {
    const n = this.wsLayoutName();
    if (n && this.wsSaveLayout(n)) { this.wsToast(tr('ws.lay.saved', { name: n })); return true; }
    this.setState({ menu: 'ws-layout', exportOpen: false, twOpen: false });
    return false;
  },
  wsRestoreLayout(name) {
    const ws = L.loadNamed(...this.wsLk(), name, this.wsKnown());
    if (ws) { this.wsKeepPrev(); this.wsSet(() => D.fitToHost(ws, this.wsHostSize())); this.wsNameLayout(name); }
    return !!ws;
  },
  wsDeleteLayout(name) { L.deleteNamed(...this.wsLk(), name); if (this.wsLayoutName() === name) L.setCurrentName(...this.wsLk(), ''); this.wsBump(); },
  // Role presets (Planner, Cost controller, Risk analyst, Reviewer, Viewer): windows + the shell panels that role works with.
  wsApplyPreset(id) {
    const b = L.buildPreset(id, { featureOf: (f) => this.wsFeature(f), host: this.wsHostSize(), role: this.wsRole() });
    if (!b) return false;
    this.wsKeepPrev();
    this.wsSet(() => D.fitToHost(b.ws, this.wsHostSize()));
    const P = getPanels();
    P.patch('nav', b.panels.nav);
    for (const sec of ['insp', 'bottom']) { P.patch(sec, b.panels[sec]); if (b.panels[sec].tab) P.patchView(sec, b.tab, { tab: b.panels[sec].tab }); }
    this.setState({ tab: b.tab, menu: null });
    this.wsNameLayout(tr('ws.lay.p_' + id));
    return true;
  },
  // "Save current layout..." from the View menu: the Windows window (U02) has the name field.
  wsSaveLayoutPrompt() { this.wsOpen('U02', { save: true }); },

  // ---------- shell info (status bar, health strip, window title) ----------
  wsDirty() {
    const c = this._custom && this._custom.proj;
    const cur = { cutoffId: c && this.state.datasetKey === 'custom' ? c.cutoffId : 'ds:' + this.state.datasetKey, rev: this.state.editRev };
    if (!this._wsClean || this._wsClean.cutoffId !== cur.cutoffId) this._wsClean = cur;
    return SH.isDirty(this._wsClean, cur);
  },

  // Project > Close project: back to the Projects home with the demo dataset loaded; unsaved edits ask first.
  wsCloseProject() {
    return this.wsGuard(() => {
      this._custom = null;
      this.setState({ customName: null, customKind: null });
      this.initDataset('construction', false);
      this.setState({ tab: 'projects', menu: null });
      return true;
    });
  },

  // ---------- unsaved-changes prompt (F02 SP-04-10) ----------
  // wsGuard(run): run() at once when nothing changed since the last save, else raise the Save / Discard / Cancel prompt; resolves with
  // run()'s value, or false when cancelled / refused. One prompt at a time.
  wsGuard(run) {
    if (isDemoSandbox() || !this.wsDirty()) return Promise.resolve(run());
    if (this._wsPending) return Promise.resolve(false);
    return new Promise(res => { this._wsPending = { run, res }; this.setState({ wsUnsaved: this.wsUnsavedInfo() }); });
  },
  wsUnsavedInfo() {
    const ws = this.state.ws || { wins: {} }, tabs = this._wsTabLabel ? this._wsTabLabel() : '';
    const views = [tabs, ...Object.values(ws.wins || {}).map(w => this.wsFeatureName(w.id))];
    const a = this.projActive ? this.projActive() : null, i = this.wsShellInfo();
    return { ...UN.unsavedModel({ dirty: this.wsDirty(), views, accepts: this._wsAccepts | 0 }), code: i.code, version: i.version, name: i.name, canSave: !!a };
  },
  wsUnsavedChoice(choice) {
    const p = this._wsPending;
    if (!p) return Promise.resolve();
    this._wsPending = null;
    this.setState({ wsUnsaved: null });
    const a = this.projActive ? this.projActive() : null;
    if (choice !== 'cancel') this._wsAccepts = 0;
    return UN.resolveUnsaved(choice, {
      save: async () => !!(a && (await this.projSaveVersion(a.cutoff.id))),
      discard: () => { this._wsClean = { cutoffId: this._wsClean ? this._wsClean.cutoffId : 'x', rev: this.state.editRev }; },
      proceed: p.run,
    }).then(r => p.res(r.ran ? r.value : false), () => p.res(false));
  },
  // The browser's own confirm on tab close / reload while there are unsaved edits (installed once by the window host).
  wsInstallUnloadGuard() {
    if (isDemoSandbox() || this._wsUnload || typeof window === 'undefined') return;
    this._wsUnload = (e) => { UN.unloadGuard(this.state && this.state.ready && this.wsDirty(), e); };
    window.addEventListener('beforeunload', this._wsUnload);
  },
  wsShellInfo() {
    const p = this.project, c = this._custom && this._custom.proj && this.state.datasetKey === 'custom' ? this._custom.proj : null;
    const a = this.projActive ? this.projActive() : null;
    let stamp = '';
    try { stamp = this.calcStamp ? this.calcStamp() : ''; } catch { stamp = ''; }
    const dirty = this.wsDirty(), saved = !!a, saveState = dirty ? 'dirty' : (saved ? 'saved' : 'draft');
    return {
      code: c ? c.code : '', version: c ? c.label : '', name: p ? p.name : '', count: p && p.activities ? p.activities.length : 0,
      dataDate: a && a.cutoff ? a.cutoff.cutoff_date : p && p.dataDate > 0 && this.fmtDate ? this.fmtDate(p.dataDate) : '', start: this.state.startDate || '', stamp, dirty, saved, saveState, role: this.wsRole(),
      selected: SH.selectionCount(this.state.selection), tab: this.state.tab,
      // the Gantt link filter (beam of the selected activity / driving links only), shown on the Gantt tab only
      links: this.state.tab === 'gantt' && this.state.gantt ? linkFilterText({ linkBeam: this.state.gantt.linkBeam ? this.state.selection || '—' : null, drivingOnly: this.state.gantt.linkDrivingOnly }) : '',
    };
  },
};
