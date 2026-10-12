// UI-002 view state in the URL hash (workspace/logic/viewState.js does the encoding). Mixed into App.
// Written (replaceState, no history entry per click) and read at start and on hashchange: main tab, open project + version, active scenario,
// left view (which Gantt table: resources, timeline, materials; activities is the default and stays out), right view (the workspace window in
// front), sort and columns of the Gantt table, the open agent thread, the wiki page open in the knowledge base (F87).
// Every value of a link passes a validator before it is used: normalizeSettings (gtSet), the feature registry, the session and wiki stores.
import { encodeView, decodeView, shareUrl } from '../workspace/logic/viewState.js';
import { reportFailure } from '../util/safe.js';
import { tr } from '../i18n/index.js';

const TABS = ['projects', 'dash', 'gantt', 'data', 'agent', 'models', 'team', 'sim', 'how', 'drag', 'valid', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'planlab', 'mobile']; // mobile: the phone digest (FEAT-10, views/MobileDigest.jsx); team: Settings > Team (T-13-04), reached by link and menu, not a ribbon tab

// UX-08: names people type or bookmark for a screen (the Fuse strip says "Dashboard"); an unknown name opens the Gantt with a toast
export const TAB_ALIAS = { dashboard: 'dash', home: 'projects', project: 'projects', validation: 'valid', dcma: 'valid', simulate: 'sim', schedule: 'gantt', timeline: 'gantt', report: 'reports', settings: 'team', 'time-cost': 'timecost' };
export const resolveTab = (t) => { const k = String(t || '').toLowerCase(); return TABS.includes(k) ? { tab: k } : TAB_ALIAS[k] ? { tab: TAB_ALIAS[k] } : { tab: 'gantt', unknown: true }; };

const frontWin = (ws) => { const w = ws && ws.focus && ws.wins && ws.wins[ws.focus]; return w && w.id !== 'U01' ? w.id : null; };

export const viewUrlActions = {
  viewColsKey() { return typeof this.spiderOn === 'function' && this.spiderOn() ? 'spiderCols' : 'reserveCols'; },
  currentView() {
    const pr = this._custom && this._custom.proj, st = this.state, g = st.gantt || {}, right = frontWin(st.ws), cols = g[this.viewColsKey()];
    const v = { tab: st.tab, project: pr ? pr.code : null, version: pr ? pr.label : null, scenario: this.activeScenarioId || null };
    if (g.view && g.view !== 'act') v.left = g.view;
    if (right) v.right = right;
    if (g.sortKey) v.sort = g.sortKey + (g.sortDir === 'desc' ? ':desc' : '');
    if (Array.isArray(cols) && cols.length) v.cols = cols;
    if (st.agent && st.agent.sessionId) v.thread = st.agent.sessionId;
    if (right === 'F87' && this._viewWiki) v.wiki = this._viewWiki;
    return v;
  },
  viewWiki(id) { this._viewWiki = id || null; this.viewUrlWrite(); }, // F87 reports the page it shows
  viewUrlWrite() {
    if (typeof window === 'undefined' || !window.history || !this._viewUrlLive) return;
    const h = encodeView(this.currentView());
    if (h !== window.location.hash) { try { window.history.replaceState(null, '', window.location.pathname + window.location.search + h); } catch { /* sandboxed frame: the link just is not updated */ } }
  },
  viewShareUrl(view) { return shareUrl(typeof window !== 'undefined' ? window.location.href : '', view || this.currentView()); },
  // Apply a decoded view: tab at once, project + version when it differs from the open one, scenario once the schedule is ready.
  viewUrlApply(view) {
    if (!view) return Promise.resolve();
    if (view.tab) {
      const r = resolveTab(view.tab);
      this.setState({ tab: r.tab, tour: -1 });
      if (r.unknown && this.toastUndo) this.toastUndo(tr('ws.rvux.unknown_tab', { tab: String(view.tab).slice(0, 40) }));
    }
    const pr = this._custom && this._custom.proj;
    if (view.project && this.projApi && !(pr && pr.code === view.project && (!view.version || pr.label === view.version))) {
      return this.projLoad().then(rows => {
        const p = rows.find(r => r.code === view.project), c = p && (p.cutoffs.find(x => x.label === view.version) || null);
        return p ? this.projOpen(p, c ? c.id : null) : false;
      }).then(() => this.viewUrlRest(view)).catch(e => reportFailure(this, tr('ws.act.failed_link'), e));
    }
    this.viewUrlRest(view);
    return Promise.resolve();
  },
  // once the schedule is open: scenario, Gantt table / sort / columns, agent thread, the window in front (with its wiki page)
  viewUrlRest(view) {
    this.viewUrlScenario(view.scenario);
    if (view.left) this.gtSet('view', view.left);
    if (view.sort) { const [k, d] = view.sort.split(':'); this.gtSet('sortKey', k); this.gtSet('sortDir', d); }
    if (view.cols) this.gtSet(this.viewColsKey(), view.cols);
    if (view.thread) this.agentSessionOpen(view.thread);
    if (view.wiki) this._viewWiki = view.wiki;
    if (view.right && this.wsFeature(view.right) && (frontWin(this.state.ws) !== view.right || view.wiki)) this.wsOpen(view.right);
  },
  viewUrlScenario(id) {
    if (id && (this.scenarios || []).some(s => s.id === id) && this.activeScenarioId !== id) this.restoreScenario(id);
  },
  viewUrlStart() {
    if (typeof window === 'undefined') return;
    const view = decodeView(window.location.hash);
    // the address is rewritten only once a link's project and scenario are open, so the first render cannot wipe them
    if (Object.keys(view).length) this.viewUrlApply(view).finally(() => { this._viewUrlLive = true; this.viewUrlWrite(); }); else this._viewUrlLive = true;
    this._onHash = () => this.viewUrlApply(decodeView(window.location.hash));
    window.addEventListener('hashchange', this._onHash);
  },
  viewUrlStop() { if (typeof window !== 'undefined' && this._onHash) window.removeEventListener('hashchange', this._onHash); },
};
