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
import { spiderOpt } from '../util/userPrefs.ts';
import { canOpen, runtimeFeatures } from '../workspace/registry.js';
import { makeApi } from '../workspace/api.js';
import { getPanels } from '../workspace/logic/panels.js';
import { paneRoute } from '../workspace/logic/homePane.js';
import { tr } from '../i18n/index.js';
import { isDemoSandbox, savedOrg } from '../projects/account.js';
import { toasts } from '../workspace/shell/toastStore.ts';
import { readTenant, saveTenant, ALERTS_FEATURE } from '../workspace/logic/tenantConfig.js';
import { linkFilterText } from '../workspace/logic/ganttPanes.js';
import { bindingsOf, comboOf, normCombo } from '../workspace/logic/bindingsCore.js';
import { activeProjectId, isFeatureHidden } from '../workspace/logic/memberHidden.js';
import type { MethodGroup } from './mixin.ts';

export interface WsOpenResult {
  ok: boolean;
  key?: string;
  queued?: boolean;
  error?: string;
}

export interface WsShellInfo {
  code: string;
  version: string;
  name: string;
  count: number;
  dataDate: string;
  start: string;
  stamp: string;
  dirty: boolean;
  saved: boolean;
  saveState: 'dirty' | 'saved' | 'draft';
  role: string;
  selected: number;
  tab: string;
  links: string;
}

export const wsInitial = (): Record<string, any> => D.emptyWs();
const store = (): Storage | null => (typeof localStorage !== 'undefined' ? localStorage : null);
const RECENT_KEY = 'airl.ws.U01.recent', FAVS_KEY = 'airl.ws.U01.favs'; // the same keys api.prefs('U01') reads
const lsGet = <T,>(k: string, d: T): T => { try { const v = store()!.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k: string, v: unknown): void => { try { store()!.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: kept for this session only */ } };

export const wsWindowActions: MethodGroup = {
  // ---------- features ----------
  // The descriptors: WindowHost hands over the Vite-collected list (workspace/features.js); wsRegister adds one at run time (tests).
  // WindowHost is lazy, so an open can come before it hands the list over (wsOpen queues it); the queue runs right after, outside the render
  wsSetFeatureList(this: any, list?: Record<string, any>[]): void {
    this._wsFeatureList = list || [];
    const q: any[][] = this._wsQueued || []; this._wsQueued = null;
    if (q.length) Promise.resolve().then(() => { q.forEach(a => this.wsOpen(...a)); if (this.viewUrlWrite) this.viewUrlWrite(true); });
  },
  wsRegister(this: any, desc: Record<string, any>): void { this._wsExtra = [...(this._wsExtra || []).filter((d: Record<string, any>) => d.id !== desc.id), desc]; },
  wsFeatures(this: any): Record<string, any>[] {
    const m = new Map<string, Record<string, any>>(), pid = activeProjectId(this);
    for (const d of [...(this._wsFeatureList || []), ...(this._wsExtra || []), ...runtimeFeatures()]) if (!isFeatureHidden(d, pid as any)) m.set(d.id, d); // PLG-003: installed extensions' x: windows last
    if (this.tenantCfg().alerts === false) m.delete(ALERTS_FEATURE); // UI-004: Alerts appears only when the tenant enables it
    return [...m.values()];
  },
  // UI-004 / WS-002: what this tenant sees (tab set, checks name, Optimize, Alerts, home sections). Per organisation; this browser when none.
  tenantKey(this: any): string { const s = store(); return (s && savedOrg(s)) || 'local'; },
  tenantCfg(this: any): Record<string, any> { const s = store(); return s ? readTenant(s, this.tenantKey()) : readTenant({ getItem: () => null }, 'local'); },
  tenantSave(this: any, cfg: Record<string, any>): Record<string, any> { const c = saveTenant(store(), this.tenantKey(), cfg); this.setState((s: Record<string, any>) => ({ tenantRev: (s.tenantRev || 0) + 1 })); return c; },
  // PLG-003: an extension window registered or left (workspace/registry.js onRuntimeChange): close its window when it left, re-render the lists
  wsRuntimeChanged(this: any, ev?: Record<string, any>): void {
    if (ev && ev.type === 'unregister' && Object.values((this.state.ws || D.emptyWs()).wins || {}).some((w: any) => w.id === ev.id)) this.wsClose(ev.id);
    this.setState((s: Record<string, any>) => ({ wsRuntimeRev: (s.wsRuntimeRev || 0) + 1 }));
  },
  wsFeature(this: any, id: string): Record<string, any> | null { return this.wsFeatures().find((f: Record<string, any>) => f.id === id) || null; },
  wsFeatureName(this: any, id: string): string { const f = this.wsFeature(id); return f ? f.name : id; },
  wsApi(this: any): Record<string, any> { return this._wsApi || (this._wsApi = makeApi(this)); },
  wsRole(this: any): string { return (this.state && this.state.role) || 'planner'; },
  wsUser(this: any): string { return this._wsUser || 'local'; },
  wsProjectKey(this: any): string {
    const c = this._custom && this._custom.proj;
    return c && this.state.datasetKey === 'custom' ? 'p:' + c.id : 'ds:' + this.state.datasetKey;
  },
  wsHostSize(this: any): { w: number; h: number } { return (this._wsHostSize && this._wsHostSize()) || { w: 1400, h: 800 }; },
  wsToast(this: any, text: string): void { if (this.toastUndo) this.toastUndo(text); },
  // An error toast with Details (the technical message) and, when the raiser gives a retry action, Retry (U11 SP-UX-11-02).
  toastCalcFailed(this: any, error: unknown, retry?: () => void): void { this.toastError(tr('ws.act.failed_calc'), { details: error, retry }); },
  toastError(this: any, text: string, extra?: Record<string, any>): void { toasts.attach(text, extra || {}); if (this.toastUndo) this.toastUndo(text); },

  // ---------- state + persistence ----------
  wsSet(this: any, fn: (ws: Record<string, any>) => Record<string, any>): void { this.setState((s: Record<string, any>) => ({ ws: fn(s.ws || D.emptyWs()) }), () => this.wsPersist()); },
  wsPersist(this: any): void {
    if (!this._wsLoadedFor) this._wsLoadedFor = this.wsProjectKey();
    L.saveCurrent(store(), this.wsUser(), this._wsLoadedFor, this.state.ws || D.emptyWs());
  },
  wsKnown(this: any): string[] | null { const f = this.wsFeatures(); return f.length ? f.map((d: Record<string, any>) => d.id) : null; },
  // The project changed (or first mount): bring that project's last layout for this user.
  wsLoadFor(this: any, key: string): void {
    if (key === this._wsLoadedFor) return;
    const prev = this.state && this.state.ws;
    this._wsLoadedFor = key;
    let ws = isDemoSandbox() && key === 'ds:custom' ? D.emptyWs() : D.fitToHost(L.loadCurrent(store(), this.wsUser(), key, this.wsKnown()), this.wsHostSize());
    if (typeof window !== 'undefined' && window.location) {
      const h = String(window.location.hash || ''), q = String(window.location.search || '');
      const hasTab = /(?:^|[#&])tab=/.test(h), hasRight = /(?:^|[?&])r=/.test(q) || /(?:^|[#&])r=/.test(h);
      if (hasTab && !hasRight && Array.isArray(ws.groups) && ws.groups.some((g: Record<string, any>) => g && g.mode === 'dock' && g.zone === 'center' && !g.min)) {
        ws = { ...ws, groups: ws.groups.map((g: Record<string, any>) => (g && g.mode === 'dock' && g.zone === 'center' ? { ...g, min: true } : g)) };
      }
    }
    const prevHome = prev && this.state && this.state.tab === 'home' && (prev.groups || []).find((g: Record<string, any>) => g.mode === 'dock' && g.zone === 'home' && g.keys.length);
    if (prevHome && !(ws.groups || []).some((g: Record<string, any>) => g.mode === 'dock' && g.zone === 'home')) {
      const wins = { ...ws.wins };
      for (const k of prevHome.keys) if (prev.wins && prev.wins[k]) wins[k] = prev.wins[k];
      ws = { ...ws, wins, groups: [...ws.groups, { ...prevHome, keys: [...prevHome.keys] }], dock: { ...ws.dock, home: prev.dock && prev.dock.home ? prev.dock.home : ws.dock.home } };
    }
    this.setState({ ws });
  },

  // ---------- open / close ----------
  // mode: 'float' (default) | 'dock-right' | 'dock-left' | 'dock-bottom' | 'dock-center' | 'dock-home' | 'tab' (join the group of the latest other window): the U01 Click / Ctrl+Click / Shift+Click.
  // On Home a plain open lands in the work pane, the dock zone `home` (home-hub HUB-002); 'dock-home' asks for it from any caller.
  wsOpen(this: any, id: string, props?: Record<string, any>, mode?: string): WsOpenResult {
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
    if (isFeatureHidden(f || id, activeProjectId(this) as any)) { this.wsToast(tr('ws.w1.cannot_open', { name: f ? f.name : id, reason: 'Hidden by People & Access' })); return { ok: false, error: 'hidden feature' }; }
    if (!f) { this.wsToast(tr('ws.w1.unknown_feature', { id })); return { ok: false, error: 'unknown feature' }; }
    const g = canOpen(f, this.wsRole());
    if (!g.ok && !g.edition) { this.wsToast(tr('ws.w1.cannot_open', { name: f.name, reason: g.reason })); return { ok: false, error: g.reason }; }
    if (id !== 'U01') lsSet(RECENT_KEY, pushRecent(lsGet(RECENT_KEY, []), id, Math.max(0, Math.min(50, +spiderOpt('recentLen', RECENT_MAX) || 0)))); // the launcher itself is not a "recent screen"
    if (typeof f.load !== 'function') {
      try { f.open(this.wsApi(), props); } catch (e: any) { this.wsToast(tr('ws.w1.open_failed', { name: f.name, reason: (e && e.message) || String(e) })); return { ok: false, error: String(e) }; }
      this.wsBind({ trigger: 'win_open', window: id });
      return { ok: true };
    }
    const key: string = D.nextKey((this.state && this.state.ws) || D.emptyWs(), f);
    this.wsSet((wsCur: Record<string, any>) => {
      let ws = D.openWin(wsCur, f, props, this.wsHostSize());
      const grp = D.groupOf(ws, key);
      if ((mode === 'dock-right' || mode === 'dock-left' || mode === 'dock-bottom' || mode === 'dock-center' || mode === 'dock-home') && grp) {
        ws = D.dockGroup(ws, grp.gid, mode.slice(5));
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
        const other = D.visibleOrder(ws).filter((k: string) => k !== key && ws.wins[k].id !== 'U01').pop(), tg = other && D.groupOf(ws, other);
        if (tg && tg.gid !== gNow.gid) ws = D.joinGroup(ws, key, tg.gid);
      }
      return ws;
    });
    this.wsBind({ trigger: 'win_open', window: id });
    return { ok: true, key };
  },
  // Script bindings (S-03): an event happened; the bindings that match run their script as a proposal. The runtime (and the script engine under it) loads only when the
  // project has an enabled binding for this trigger, so a project without bindings pays nothing.
  wsBind(this: any, ev: Record<string, any>): Promise<any[]> | null {
    if (ev.trigger === 'calc_after') this.wsHook('cpm.solved');
    if (!bindingsOf(this.project).some((b: Record<string, any>) => b.enabled && b.trigger === ev.trigger)) return null;
    return import('../workspace/logic/bindingsRuntime.js').then(m => m.fireEvent(this.wsApi(), ev)).catch(() => []);
  },
  // PLG-042: an extension hook point (cpm.solved, project.saved); plugins/hooks.js loads only when a started extension has a hook (boot.js sets _xHooks).
  // Never awaited by the caller: a hook only warns, it never holds back the save or the calculation.
  wsHook(this: any, point: string, ev?: Record<string, any>): Promise<any[]> | null {
    if (this._xMods && this._xMods.size) import('../plugins/modHost.js').then(m => m.modEvent(point)).catch(() => null); // MOD-008: mod bands / status items refresh
    if (!this._xHooks || !this._xHooks.size) return null;
    return import('../plugins/hooks.js').then(m => m.fireHooks(this.wsApi(), point, ev)).catch(() => []);
  },
  // a keydown that is a bound key combination: swallowed here, the binding runs (WindowHost calls this before the shell keys). Returns true when it took the key.
  wsBindKey(this: any, e: KeyboardEvent): boolean {
    if (!(e.ctrlKey || e.altKey)) return false;
    const combo = comboOf(e), hit = bindingsOf(this.project).some((b: Record<string, any>) => b.enabled && b.trigger === 'key' && normCombo(b.arg) === combo);
    if (!hit) return false;
    e.preventDefault();
    const ws = this.state.ws, win = ws && ws.focus && ws.wins[ws.focus];
    this.wsBind({ trigger: 'key', key: combo, window: win ? win.id : '' });
    return true;
  },
  wsKeyOf(this: any, idOrKey: string): string | null {
    const ws = this.state.ws || D.emptyWs();
    if (ws.wins[idOrKey]) return idOrKey;
    const all = Object.keys(ws.wins).filter(k => ws.wins[k].id === idOrKey);
    return all.includes(ws.focus) ? ws.focus : all[all.length - 1] || null;
  },
  wsClose(this: any, idOrKey: string): void { const k = this.wsKeyOf(idOrKey); if (k) { const w = this.state.ws.wins[k]; this.wsSet((ws: Record<string, any>) => D.closeWin(ws, k)); if (w) this.wsBind({ trigger: 'win_close', window: w.id }); } },
  // Window > Close all: the windows only. The edits live in the open project, so nothing is lost and no prompt is raised (wsGuard is for leaving the project).
  wsCloseAll(this: any): void { this.wsSet((ws: Record<string, any>) => Object.keys(ws.wins).reduce((w, k) => D.closeWin(w, k), ws)); },
  wsGroupOfKey(this: any, key: string): Record<string, any> | null { const ws = this.state.ws; return ws && key ? D.groupOf(ws, key) : null; },
  wsIsOpen(this: any, id: string): boolean { return !!this.wsKeyOf(id); },
  wsRecent(this: any): string[] { return lsGet(RECENT_KEY, []); },
  wsFavs(this: any): string[] { return lsGet(FAVS_KEY, []); },

  // ---------- window manager ----------
  wsFocus(this: any, key: string): void { this.wsSet((ws: Record<string, any>) => D.focusWin(ws, key)); },
  wsSetActive(this: any, gid: string, key: string): void { this.wsSet((ws: Record<string, any>) => D.setActive(ws, gid, key)); },
  wsMove(this: any, gid: string, x: number, y: number): void { this.wsSet((ws: Record<string, any>) => D.moveGroup(ws, gid, x, y, this.wsHostSize())); },
  wsResize(this: any, gid: string, rect: Record<string, number>): void { this.wsSet((ws: Record<string, any>) => D.resizeGroup(ws, gid, rect, this.wsHostSize())); },
  wsDock(this: any, gid: string, zone: string): void { this.wsSet((ws: Record<string, any>) => D.dockGroup(ws, gid, zone)); },
  wsFloat(this: any, key: string, rect?: Record<string, number> | null): void { this.wsSet((ws: Record<string, any>) => D.floatWin(ws, key, rect, this.wsHostSize())); },
  wsJoin(this: any, key: string, gid: string): void { this.wsSet((ws: Record<string, any>) => D.joinGroup(ws, key, gid)); },
  wsDrop(this: any, gid: string, target: Record<string, any>, key?: string): void { this.wsSet((ws: Record<string, any>) => D.applyDrop(ws, gid, target, this.wsHostSize(), key ? { key } : {})); },
  wsToggleMax(this: any, gid: string): void { this.wsSet((ws: Record<string, any>) => D.toggleMax(ws, gid)); },
  wsArrange(this: any, how: string): void { this.wsSet((ws: Record<string, any>) => D.arrange(ws, how, this.wsHostSize())); }, // Window > Cascade / Tile
  wsMin(this: any, gid: string, on: boolean): void { this.wsSet((ws: Record<string, any>) => D.setMin(ws, gid, on)); },
  // UX-13: a screen switch tucks the floating windows that were already open into the tray (one click brings each back); docked windows
  // and a window opened by the same click stay. `before` = the window keys open before the switch.
  wsTuckFloats(this: any, before?: string[]): void {
    const old = new Set(before || []);
    this.wsSet((ws: Record<string, any>) => ws.groups.filter((g: Record<string, any>) => g.mode === 'float' && !g.max && !g.min && g.keys.every((k: string) => old.has(k)) && !g.keys.some((k: string) => (ws.wins[k] || {}).id === 'U01')).reduce((w: Record<string, any>, g: Record<string, any>) => D.setMin(w, g.gid, true), ws));
  },
  wsDockSize(this: any, zone: string, px: number): void { this.wsSet((ws: Record<string, any>) => D.setDockSize(ws, zone, px, this.wsHostSize())); },
  wsSetPanel(this: any, k: string, on: boolean): void { this.wsSet((ws: Record<string, any>) => D.setPanel(ws, k, on)); },
  wsKeySnap(this: any, dir: string): void {
    const ws = this.state.ws, g = ws && ws.focus && D.groupOf(ws, ws.focus);
    if (g) this.wsSet((w: Record<string, any>) => D.keySnap(w, g.gid, dir, this.wsHostSize()));
  },
  wsFocusIndex(this: any, n: number): void { this.wsSet((ws: Record<string, any>) => D.focusIndex(ws, n)); },
  wsFitHost(this: any): void { this.setState((s: Record<string, any>) => ({ ws: D.fitToHost(s.ws || D.emptyWs(), this.wsHostSize()) })); },

  // ---------- layouts ----------
  wsLk(this: any): [Storage | null, string, string] { return [store(), this.wsUser(), this._wsLoadedFor || this.wsProjectKey()]; },
  wsBump(this: any): void { this.setState((s: Record<string, any>) => ({ wsRev: (s.wsRev || 0) + 1 })); },
  // The layout before a Reset / preset / named restore is kept once, for "Restore last auto-saved layout".
  wsKeepPrev(this: any): void { L.keepPrevious(...this.wsLk()); },
  wsLayoutName(this: any): string { return L.currentName(...this.wsLk()); },
  wsNameLayout(this: any, n: string): void { L.setCurrentName(...this.wsLk(), n); this.wsBump(); },
  wsLastAuto(this: any): Record<string, any> | null { return L.loadPrevious(...this.wsLk(), this.wsKnown()); },
  wsAutoInfo(this: any): Record<string, any> | null { return L.currentInfo(...this.wsLk()); },
  wsResetLayout(this: any): void { this.wsKeepPrev(); this.wsSet(() => D.emptyWs()); this.wsNameLayout(''); },
  wsRestorePrevious(this: any): boolean {
    const p = this.wsLastAuto();
    if (!p) return false;
    this.wsKeepPrev(); this.wsSet(() => D.fitToHost(p.ws, this.wsHostSize())); this.wsNameLayout('');
    return true;
  },
  wsLayouts(this: any): Record<string, any>[] { return L.listNamed(...this.wsLk()); },
  wsSaveLayout(this: any, name: string): boolean {
    const ok = L.saveNamed(...this.wsLk(), name, this.state.ws || D.emptyWs());
    if (ok) L.setCurrentName(...this.wsLk(), String(name).trim());
    this.wsBump();
    return ok;
  },
  // Ctrl+Alt+S: save over the layout in use; with none named yet, the header Layout menu opens so it can be named.
  wsSaveCurrentLayout(this: any): boolean {
    const n = this.wsLayoutName();
    if (n && this.wsSaveLayout(n)) { this.wsToast(tr('ws.lay.saved', { name: n })); return true; }
    this.setState({ menu: 'ws-layout', exportOpen: false, twOpen: false });
    return false;
  },
  wsRestoreLayout(this: any, name: string): boolean {
    const ws = L.loadNamed(...this.wsLk(), name, this.wsKnown());
    if (ws) { this.wsKeepPrev(); this.wsSet(() => D.fitToHost(ws, this.wsHostSize())); this.wsNameLayout(name); }
    return !!ws;
  },
  wsDeleteLayout(this: any, name: string): void { L.deleteNamed(...this.wsLk(), name); if (this.wsLayoutName() === name) L.setCurrentName(...this.wsLk(), ''); this.wsBump(); },
  // Role presets (Planner, Cost controller, Risk analyst, Reviewer, Viewer): windows + the shell panels that role works with.
  wsApplyPreset(this: any, id: string): boolean {
    const b = L.buildPreset(id, { featureOf: (f: string) => this.wsFeature(f), host: this.wsHostSize(), role: this.wsRole() });
    if (!b) return false;
    this.wsKeepPrev();
    this.wsSet(() => D.fitToHost(b.ws, this.wsHostSize()));
    const P = getPanels(), panels = b.panels as Record<string, Record<string, any>>;
    P.patch('nav', panels.nav);
    for (const sec of ['insp', 'bottom']) { P.patch(sec, panels[sec]); if (panels[sec].tab) P.patchView(sec, b.tab, { tab: panels[sec].tab }); }
    this.setState({ tab: b.tab, menu: null });
    this.wsNameLayout(tr('ws.lay.p_' + id));
    return true;
  },
  // "Save current layout..." from the View menu: the Windows window (U02) has the name field.
  wsSaveLayoutPrompt(this: any): void { this.wsOpen('U02', { save: true }); },

  // ---------- shell info (status bar, health strip, window title) ----------
  wsDirty(this: any): boolean {
    const c = this._custom && this._custom.proj;
    const cur = { cutoffId: c && this.state.datasetKey === 'custom' ? c.cutoffId : 'ds:' + this.state.datasetKey, rev: this.state.editRev };
    if (!this._wsClean || this._wsClean.cutoffId !== cur.cutoffId) this._wsClean = cur;
    return SH.isDirty(this._wsClean, cur);
  },

  // Project > Close project: back to the Projects home with the demo dataset loaded; unsaved edits ask first.
  wsCloseProject(this: any): Promise<any> {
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
  wsGuard(this: any, run: () => any): Promise<any> {
    if (isDemoSandbox() || !this.wsDirty()) return Promise.resolve(run());
    if (this._wsPending) return Promise.resolve(false);
    return new Promise(res => { this._wsPending = { run, res }; this.setState({ wsUnsaved: this.wsUnsavedInfo() }); });
  },
  wsUnsavedInfo(this: any): Record<string, any> {
    const ws = this.state.ws || { wins: {} }, tabs = this._wsTabLabel ? this._wsTabLabel() : '';
    const views = [tabs, ...Object.values(ws.wins || {}).map((w: any) => this.wsFeatureName(w.id))];
    const a = this.projActive ? this.projActive() : null, i = this.wsShellInfo();
    return { ...UN.unsavedModel({ dirty: this.wsDirty(), views, accepts: this._wsAccepts | 0 }), code: i.code, version: i.version, name: i.name, canSave: !!a };
  },
  wsUnsavedChoice(this: any, choice: UN.UnsavedChoice): Promise<any> {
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
  wsInstallUnloadGuard(this: any): void {
    if (isDemoSandbox() || this._wsUnload || typeof window === 'undefined') return;
    this._wsUnload = (e: BeforeUnloadEvent) => { UN.unloadGuard(this.state && this.state.ready && this.wsDirty(), e); };
    window.addEventListener('beforeunload', this._wsUnload);
  },
  wsShellInfo(this: any): WsShellInfo {
    const p = this.project, c = this._custom && this._custom.proj && this.state.datasetKey === 'custom' ? this._custom.proj : null;
    const a = this.projActive ? this.projActive() : null;
    let stamp = '';
    try { stamp = this.calcStamp ? this.calcStamp() : ''; } catch { stamp = ''; }
    const dirty = this.wsDirty(), saved = !!a, saveState: 'dirty' | 'saved' | 'draft' = dirty ? 'dirty' : (saved ? 'saved' : 'draft');
    return {
      code: c ? c.code : '', version: c ? c.label : '', name: p ? p.name : '', count: p && p.activities ? p.activities.length : 0,
      dataDate: a && a.cutoff ? a.cutoff.cutoff_date : p && p.dataDate > 0 && this.fmtDate ? this.fmtDate(p.dataDate) : '', start: this.state.startDate || '', stamp, dirty, saved, saveState, role: this.wsRole(),
      selected: SH.selectionCount(this.state.selection), tab: this.state.tab,
      // the Gantt link filter (beam of the selected activity / driving links only), shown on the Gantt tab only
      links: this.state.tab === 'gantt' && this.state.gantt ? linkFilterText({ linkBeam: this.state.gantt.linkBeam ? this.state.selection || '—' : null, drivingOnly: this.state.gantt.linkDrivingOnly }) : '',
    };
  },
};
