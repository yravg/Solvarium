// UI-002 view state in the URL hash (workspace/logic/viewState.js does the encoding). Mixed into App.
// Written (replaceState, no history entry per click): main tab, open project + version, active scenario. Read once at start: the same three.
// Not in the URL because this app has no such view yet: left / right view, thread, wiki page (decoded and kept, never invented); sort and columns
// of the Gantt table are not wired either, so those rows of UI-002 stay open (docs/prds/planlabai.prd.md).
import { encodeView, decodeView, shareUrl } from '../workspace/logic/viewState.js';

const TABS = ['projects', 'dash', 'gantt', 'data', 'agent', 'models', 'sim', 'how', 'drag', 'valid', 'assurance', 'forensics', 'risk', 'timecost', 'reports'];

export const viewUrlActions = {
  currentView() {
    const pr = this._custom && this._custom.proj;
    return { tab: this.state.tab, project: pr ? pr.code : null, version: pr ? pr.label : null, scenario: this.activeScenarioId || null, ...(this._viewExtra || {}) };
  },
  viewUrlWrite() {
    if (typeof window === 'undefined' || !window.history || !this._viewUrlLive) return;
    const h = encodeView(this.currentView());
    if (h !== window.location.hash) { try { window.history.replaceState(null, '', window.location.pathname + window.location.search + h); } catch { /* sandboxed frame: the link just is not updated */ } }
  },
  viewShareUrl(view) { return shareUrl(typeof window !== 'undefined' ? window.location.href : '', view || this.currentView()); },
  // Apply a decoded view: tab at once, project + version when it differs from the open one, scenario once the schedule is ready.
  viewUrlApply(view) {
    if (!view) return Promise.resolve();
    this._viewExtra = { left: view.left, right: view.right, sort: view.sort, cols: view.cols, thread: view.thread, wiki: view.wiki };
    if (view.tab && TABS.includes(view.tab)) this.setState({ tab: view.tab, tour: -1 });
    const pr = this._custom && this._custom.proj;
    if (view.project && this.projApi && !(pr && pr.code === view.project && (!view.version || pr.label === view.version))) {
      return this.projLoad().then(rows => {
        const p = rows.find(r => r.code === view.project), c = p && (p.cutoffs.find(x => x.label === view.version) || null);
        return p ? this.projOpen(p, c ? c.id : null) : false;
      }).then(() => this.viewUrlScenario(view.scenario)).catch(() => {});
    }
    this.viewUrlScenario(view.scenario);
    return Promise.resolve();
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
