import {getPanels} from '../workspace/logic/panels.js';
// UI-002 view state in the URL hash (workspace/logic/viewState.ts does the encoding). Mixed into App.
// Written (pushState for a new screen, replaceState for any other change: viewState.js urlStep) and read at start and on hashchange: main tab, open project + version, active scenario,
// left view (which Gantt table: resources, timeline, materials; activities is the default and stays out), right view (the workspace window in
// front), sort and columns of the Gantt table, the open agent thread, the wiki page open in the knowledge base (F87).
// Every value of a link passes a validator before it is used: normalizeSettings (gtSet), the feature registry, the session and wiki stores.
import { encodeView, decodeView, shareUrl, urlStep } from '../workspace/logic/viewState.ts';
import { DEFAULT_MODE, MODE_IDS, currentMode, setMode } from '../workspace/logic/modes.js';
import { reportFailure } from '../util/safe.ts';
import { tr } from '../i18n/index.js';
import { CATALOG } from '../projects/store.ts';
import { openDemoProject } from '../projects/demo.ts';
import { buildNewTabUrl, openUrlInNewTab } from '../workspace/logic/projectSwitcher.ts';
import { getTabIsolationStore } from '../workspace/logic/tabIsolation.ts';
import { VIEW_TAB_DOCK_MODE } from '../workspace/logic/viewTabs.ts';
import { requireAgentWasm, wasmEngineViewUrl } from '../engine/agentWasmBridge.ts';
import type { MethodGroup } from './mixin.ts';

export interface ResolvedTab {
  tab: string;
  sub?: string;
  unknown?: boolean;
}

export interface ViewUrlState {
  tab?: string;
  project?: string | null;
  version?: string | null;
  scenario?: string | null;
  mode?: string;
  left?: string;
  right?: string;
  sort?: string;
  cols?: string[];
  thread?: string;
  wiki?: string;
  cm?: string;
}

export const TABS: readonly string[] = ['home', 'projects', 'dash', 'gantt', 'data', 'agent', 'models', 'settings', 'team', 'sim', 'how', 'drag', 'valid', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'planlab', 'benchmark', 'contract', 'addins', 'community', 'tutorials', 'teamchat', 'mobile']; // mobile: the phone digest (FEAT-10, views/MobileDigest.jsx); settings: the Settings page (chat-shell CH07-CH14; #tab=models opens it on AI Provider Accounts); team: Settings > Team (T-13-04), reached by link and menu, not a ribbon tab; teamchat: the Teams group (ADR 0010), never the Settings > Team route

// UX-08 / AUD2-A5: the address names a screen as its label does (HASH_NAME); the internal keys, the names people type or bookmark and the
// header group names (first screen of the group) stay accepted, so old links keep working
export const HASH_NAME: Record<string, string> = { dash: 'dashboard', valid: 'validation', sim: 'simulate', how: 'how-it-works', drag: 'solvadrag', assurance: 'solvahealth', forensics: 'solvaforensic', risk: 'solvarisk', timecost: 'solvacost' };
export const hashName = (tab: string): string => {
  const w = requireAgentWasm(
    'hashName',
    wasmEngineViewUrl<{ hashNames?: string[] }>({ hashInputs: [String(tab || '')], resolveInputs: [] }),
    () => ({ hashNames: [HASH_NAME[tab] || tab] }),
  );
  return w.hashNames?.[0] ?? (HASH_NAME[tab] || tab);
};
export const TAB_ALIAS: Record<string, string> = { project: 'projects',
  dcma: 'valid', timeline: 'gantt', 'time-cost': 'timecost',
  schedule: 'gantt', plan: 'projects', resources: 'timecost', analyse: 'assurance', assist: 'agent', report: 'reports',
  ...Object.fromEntries(Object.entries(HASH_NAME).map(([k, v]) => [v, k])) };
export const SUB_ALIAS: Record<string, [string, string]> = { portfolio: ['projects', 'portfolio'], weather: ['risk', 'weather'], network: ['timecost', 'network'], compare: ['forensics', 'compare'], tia: ['forensics', 'tia'] };
export const resolveTab = (t: unknown): ResolvedTab => {
  const k = String(t || '').toLowerCase();
  const w = requireAgentWasm(
    'resolveTab',
    wasmEngineViewUrl<{ resolved?: ResolvedTab[] }>({ hashInputs: [], resolveInputs: [t == null ? null : String(t)] }),
    () => ({ resolved: [TABS.includes(k) ? { tab: k } : TAB_ALIAS[k] ? { tab: TAB_ALIAS[k] } : SUB_ALIAS[k] ? { tab: SUB_ALIAS[k][0], sub: SUB_ALIAS[k][1] } : { tab: 'notfound', unknown: true }] }),
  );
  return w.resolved?.[0] ?? { tab: 'notfound', unknown: true };
};

const frontWin = (ws: Record<string, any> | null | undefined): string | null => { const w = ws && ws.focus && ws.wins && ws.wins[ws.focus]; return w && w.id !== 'U01' ? w.id : null; };

export const viewUrlActions: MethodGroup = {
  viewColsKey(this: any): string { return typeof this.spiderOn === 'function' && this.spiderOn() ? 'spiderCols' : 'reserveCols'; },
  currentView(this: any): ViewUrlState {
    const pr = this._custom && this._custom.proj, st = this.state, g = st.gantt || {}, right = frontWin(st.ws), cols = g[this.viewColsKey()];
    const v: ViewUrlState = { tab: st.tab === 'notfound' ? st.notFound : hashName(st.tab), project: pr ? pr.code : null, version: pr ? pr.label : null, scenario: this.activeScenarioId || null };
    const mode = typeof this.simpleOn === 'function' && this.simpleOn() ? 'simple' : currentMode();
    if (mode && mode !== DEFAULT_MODE && !getPanels().previewing()) v.mode = mode;
    if (g.view && g.view !== 'act') v.left = g.view;
    if (right) v.right = right;
    if (g.sortKey) v.sort = g.sortKey + (g.sortDir === 'desc' ? ':desc' : '');
    if (Array.isArray(cols) && cols.length) v.cols = cols;
    if (st.agent && st.agent.sessionId) v.thread = st.agent.sessionId;
    if (right === 'F87' && this._viewWiki) v.wiki = this._viewWiki;
    if ((right === 'F174' || right === 'F175') && this._viewCm) v.cm = this._viewCm;
    return v;
  },
  viewWiki(this: any, id?: string | null): void { this._viewWiki = id || null; this.viewUrlWrite(); }, // F87 reports the page it shows
  viewCommunity(this: any, s?: string | null): void { this._viewCm = s || null; this.viewUrlWrite(); }, // F174 / F175 report the channel, tab, search and post they show
  viewUrlWrite(this: any, settle?: boolean): void {
    if (typeof window === 'undefined' || !window.history || !this._viewUrlLive) return;
    if (this._wsQueued && this._wsQueued.length) return;
    const h = encodeView(this.currentView());
    if (h === window.location.hash) return;
    const fresh = this._navPass && this._navPass !== this._urlNavUsed ? this._navPass : 0; // a group click marks only the screen it lands on
    const u = settle ? { step: 'replace', passAt: 0, moved: false } : urlStep(window.location.hash, h, { passAt: this._urlPassAt || 0, navPass: fresh });
    this._urlPassAt = u.passAt;
    if (u.moved) this._urlNavUsed = this._navPass;
    try { window.history[u.step === 'push' ? 'pushState' : 'replaceState'](null, '', window.location.pathname + window.location.search + h); } catch { /* sandboxed frame: the link just is not updated */ }
  },
  viewShareUrl(this: any, view?: ViewUrlState): string { return shareUrl(typeof window !== 'undefined' ? window.location.href : '', view || this.currentView()); },
  openInNewTab(this: any, target: Record<string, any> = {}): boolean {
    if (typeof window === 'undefined') return false;
    const url = buildNewTabUrl(window.location.href, target);
    return openUrlInNewTab(url, window);
  },
  // Apply a decoded view: tab at once, project + version when it differs from the open one, scenario once the schedule is ready.
  viewUrlApply(this: any, view: ViewUrlState | null | undefined, { deferMissing = false }: { deferMissing?: boolean } = {}): Promise<any> {
    if (!view) return Promise.resolve();
    if (view.mode === 'simple') { if (this.simpleSet && !this.simpleOn()) this.simpleSet(true); }
    else if (view.mode && MODE_IDS.includes(view.mode)) { if (this.simpleSet && this.simpleOn()) this.simpleSet(false); if (currentMode() !== view.mode) setMode(view.mode); }
    if (view.tab) {
      const r = resolveTab(view.tab);
      const next = { tab: r.tab, tour: -1, notFound: r.unknown ? String(view.tab).slice(0, 40) : null };
      this.setState(r.sub ? ((s: Record<string, any>) => ({ ...next, sub: { ...s.sub, [r.tab]: r.sub } })) : next);
    }
    const pr = this._custom && this._custom.proj;
    if (view.project && this.projApi && !(pr && pr.code === view.project && (!view.version || pr.label === view.version))) {
      const open = (rows: Record<string, any>[]) => {
        const p = rows.find(r => r.code === view.project), c = p && (p.cutoffs.find((x: Record<string, any>) => x.label === view.version) || null);
        return p ? this.projOpen(p, c ? c.id : null) : null;
      };
      // AUD2-A2: a shared link to a demo this browser has not cloned yet opens the demo first; any other missing project is said
      const demo = CATALOG.find((e: Record<string, any>) => e.shelf === 'demos' && e.code === view.project);
      return this.projLoad().then((rows: Record<string, any>[]) => open(rows) || (deferMissing ? false : (demo ? openDemoProject(this, { key: demo.key }).then(() => this.projLoad()).then((r2: Record<string, any>[]) => {
        const cur = this._custom && this._custom.proj;
        return cur && cur.code === view.project && (!view.version || cur.label === view.version) ? true : open(r2);
      }) : (this.toastUndo && this.toastUndo(tr('ws.rvux.link_no_project', { code: String(view.project).slice(0, 40) })), false))))
        .then(() => {
          if (!view.right || !this.wsLoadFor) return this.viewUrlRest(view);
          return new Promise<void>((resolve) => this.setState(() => null, () => {
            this.wsLoadFor(this.wsProjectKey());
            this.setState(() => null, () => {
              this.viewUrlRest(view);
              resolve();
            });
          }));
        }).catch((e: unknown) => reportFailure(this, tr('ws.act.failed_link'), e));
    }
    this.viewUrlRest(view);
    return Promise.resolve();
  },
  // once the schedule is open: scenario, Gantt table / sort / columns, agent thread, the window in front (with its wiki page)
  viewUrlRest(this: any, view: ViewUrlState): void {
    if (view.mode === 'simple') { if (this.simpleSet && !this.simpleOn()) this.simpleSet(true); }
    else if (view.mode && MODE_IDS.includes(view.mode)) { if (this.simpleSet && this.simpleOn()) this.simpleSet(false); if (currentMode() !== view.mode) setMode(view.mode); }
    this.viewUrlScenario(view.scenario);
    if (view.left) this.gtSet('view', view.left);
    if (view.sort) { const [k, d] = view.sort.split(':'); this.gtSet('sortKey', k); this.gtSet('sortDir', d); }
    if (view.cols) this.gtSet(this.viewColsKey(), view.cols);
    if (view.thread) this.agentSessionOpen(view.thread);
    if (view.wiki) this._viewWiki = view.wiki;
    if (view.cm) this._viewCm = view.cm;
    const canOpenRight = view.right && (this.wsFeature(view.right) || (typeof this.wsFeatures === 'function' && !this.wsFeatures().length && /^[A-Z]\d{2,3}$/.test(view.right)));
    if (canOpenRight && (frontWin(this.state.ws) !== view.right || view.wiki || view.cm)) this.wsOpen(view.right, view.cm ? { cm: view.cm } : undefined, VIEW_TAB_DOCK_MODE); // R-links dock like the strip click
    else if (!view.right && view.tab && this.state.ws && typeof this.wsMin === 'function') {
      const cg = (this.state.ws.groups || []).find((g: Record<string, any>) => g && g.mode === 'dock' && g.zone === 'center' && !g.min);
      if (cg) this.wsMin(cg.gid, true);
    }
    const feat = view.right && this.wsFeature ? this.wsFeature(view.right) : null;
    getTabIsolationStore().syncFromRoute({ tab: this.state.tab, right: view.right || frontWin(this.state.ws), rightLabel: feat ? feat.name : '' });
  },
  viewUrlScenario(this: any, id?: string | null): void {
    if (id && (this.scenarios || []).some((s: Record<string, any>) => s.id === id) && this.activeScenarioId !== id) this.restoreScenario(id);
  },
  viewUrlStart(this: any): void {
    if (typeof window === 'undefined') return;
    this._viewUrlStarted = true;
    const view: ViewUrlState = (this._bootView && Object.keys(this._bootView).length) ? this._bootView : decodeView(window.location.hash, window.location.search);
    if (Object.keys(view).length) {
      this._bootView = view;
      const waitRemote = !!view.project && !this._storageReady;
      this.viewUrlApply(view, { deferMissing: waitRemote }).finally(() => {
        const pr = this._custom && this._custom.proj;
        const settled = !waitRemote || this._storageReady || (pr && pr.code === view.project);
        if (settled) { this._viewUrlLive = true; this.viewUrlWrite(); }
      });
    } else this._viewUrlLive = true;
    this._onHash = () => {
      this._viewUrlLive = false;
      return this.viewUrlApply(decodeView(window.location.hash)).finally(() => { this._viewUrlLive = true; this.viewUrlWrite(true); });
    };
    window.addEventListener('hashchange', this._onHash);
  },
  viewUrlOnStorageReady(this: any): Promise<void> {
    this._storageReady = true;
    if (!this._viewUrlStarted) return Promise.resolve();
    const bv: ViewUrlState | undefined = this._bootView;
    if (bv && bv.project) {
      const pr = this._custom && this._custom.proj;
      if (!(pr && pr.code === bv.project && (!bv.version || pr.label === bv.version))) {
        this._viewUrlLive = false;
        return this.viewUrlApply(bv).finally(() => { this._viewUrlLive = true; this.viewUrlWrite(true); });
      }
    }
    this._viewUrlLive = true;
    this.viewUrlWrite(true);
    return Promise.resolve();
  },
  viewUrlStop(this: any): void { if (typeof window !== 'undefined' && this._onHash) window.removeEventListener('hashchange', this._onHash); },
};
