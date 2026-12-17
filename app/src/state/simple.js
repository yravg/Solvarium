import { getPanels } from '../workspace/logic/panels.js'; // Simple mode actions (App mixin); the pure tab model is workspace/logic/simpleMode.js
import { tr, addStrings } from '../i18n/index.js';
import simpleStrings from '../i18n/ws/simple.json' with { type: 'json' };
import * as SM from '../workspace/logic/simpleMode.js';

addStrings(simpleStrings);

export const simpleSampleBoot = (search = typeof location !== 'undefined' ? location.search : '') => { const h = getPanels().get('header'); return /[?&]simple=sample(&|$)/.test(search || '') || (h.simple === true && h.simpleSample === true); };
export const simpleBoot = () => {
  const sample = simpleSampleBoot();
  const demo = typeof window !== 'undefined' && !!window.__SOLV_DEMO__;
  const wantSimple = typeof location !== 'undefined' && (/(^|[?&])mode=simple(&|$)/.test(location.search || '') || /(^|[#&])mode=simple(&|$)/.test(location.hash || ''));
  return { ...SM.initial(sample || wantSimple || (!demo && getPanels().get('header').simple === true)), sample };
};

export const simpleActions = {
  simpleOn() { return !!(this.state.simple && this.state.simple.on); },
  simplePatch(fn) { this.setState(s => { const next = SM.sanitize(fn(SM.sanitize(s.simple))); const t = SM.activeTab(next); const view = t && t.id !== (s.simple && s.simple.active) ? SM.appStateFor(t.kind, s.gantt) : null; return { simple: next, menu: null, ...(view || {}) }; }); },
  simpleSet(on) {
    const want = on === true;
    getPanels().patch('header', { simple: want });
    this.setState(s => { const cur = SM.sanitize(s.simple), t = SM.activeTab(cur); return { simple: { ...cur, on: want }, menu: null, ...(want && t ? SM.appStateFor(t.kind, s.gantt) || {} : {}) }; }, () => { if (this.viewUrlWrite) this.viewUrlWrite(true); });
    return want;
  },
  simpleToggle() { return this.simpleSet(!this.simpleOn()); },
  simpleSampleRO() { return !!(this.state.simple && this.state.simple.sample) && this.state.datasetKey === 'construction'; },
  simpleSampleOpen() {
    return this.wsGuard(() => {
      getPanels().patch('header', { simple: true, simpleSample: true });
      if (this.state.datasetKey !== 'construction' || !this.simpleSampleRO()) this.initDataset('construction', false);
      this.setState(s => ({ simple: { ...SM.sanitize(s.simple), on: true, sample: true }, menu: null, tab: 'gantt' }));
      return true;
    });
  },
  simpleSampleReset() {
    this.initDataset('construction', false);
    this.setState(s => { const cur = SM.sanitize(s.simple); return { simple: { ...cur, sample: true, sampleGen: cur.sampleGen + 1 } }; });
  },
  simpleSampleLeave() {
    getPanels().patch('header', { simple: false, simpleSample: false });
    this.setState(s => ({ simple: { ...SM.sanitize(s.simple), on: false, sample: false }, menu: null, tab: 'projects' }));
    this.startBlank(false);
  },
  simpleActivate(id) { this.simplePatch(s => SM.activate(s, id)); },
  simpleSync() { this.setState(s => { const t = SM.activeTab(SM.sanitize(s.simple)), want = t ? SM.appStateFor(t.kind, s.gantt) : null; if (!want) return null; const same = s.tab === want.tab && (!want.gantt || (s.gantt && s.gantt.view) === want.gantt.view); return same ? null : want; }); },
  simpleOpen(kind, by = 'user') { this.simplePatch(s => SM.openTab(s, kind, by)); },
  simpleClose(id) { if (id === 'compare') return this.simpleLevelReject(); return this.simplePatch(s => SM.closeTab(s, id)); },
  simpleOpenFull(id) {
    const t = SM.tabOf(SM.sanitize(this.state.simple), id);
    if (!t) return;
    const f = SM.fullTarget(t.kind);
    this.simpleSet(false);
    if (f.window) { if (this.wsOpen) this.wsOpen(f.window); return; }
    this.setState(s => SM.appStateFor(t.kind, s.gantt));
  },
  simpleRefs(key) { this.simplePatch(s => SM.toggleRefs(s, key)); },
  simpleTakeOver(id) { if (this.state.agent && this.state.agent.busy && this.agentStop) this.agentStop(); this.simplePatch(s => SM.setHold(s, id, 'user')); },
  simpleHandBack(id) { this.simplePatch(s => SM.setHold(s, id, 'agent')); },
  simpleLevel() { return this._simpleLevel || null; },
  simpleLevelStale() { const L = this._simpleLevel; return !L || L.project !== this.project || L.order !== this.order; },
  simpleLevelPropose(res, now, before) {
    const moved = this.project.activities.filter(a => res.S && now.S && a.id in res.S && res.S[a.id] !== now.S[a.id]).length;
    const compare = { before, after: this.span(res), unit: this.unit(), moved, overNow: (now.overloads || []).length, overLev: (res.overloads || []).length };
    this._simpleLevel = { res, now, before, project: this.project, order: this.order };
    this.setState(s => ({ simple: SM.sanitize({ ...SM.openTab(SM.sanitize(s.simple), 'compare', 'agent'), compare }) }));
    return { text: tr('ws.simple.proposed', { before: before + compare.unit, after: compare.after + compare.unit, moved }), proposedTab: 'compare' };
  },
  simpleProjects() { this.simpleSet(false); this.setState({ tab: 'projects', menu: null }); },
  simpleLevelApply() {
    if (this.simpleLevelStale() || (this.gtIsViewer && this.gtIsViewer())) return false;
    const L = this._simpleLevel; this._simpleLevel = null;
    if (this.snapUndo) this.snapUndo('Level resources'); // the chat's own commit takes no snapshot; Simple's Apply is undoable from the Gantt tab
    this.agentLevelCommit(L.res, L.before);
    this.simplePatch(s => { const c = SM.closeTab(s, 'compare'), g = c.tabs.find(t => t.kind === 'gantt'); return { ...(g ? SM.activate(c, g.id) : SM.openTab(c, 'gantt')), undo: true }; });
    this.agentPush({ role: 'agent', text: tr('ws.simple.applied'), chips: [], refs: [], mode: 'rules' });
    return true;
  },
  simpleLevelReject() {
    const had = !!this._simpleLevel; this._simpleLevel = null;
    this.simplePatch(s => SM.closeTab(s, 'compare'));
    if (had) this.agentPush({ role: 'agent', text: tr('ws.simple.rejected'), chips: [], refs: [], mode: 'rules' });
  },
  simpleUndo() { if (this._undo) this.undo(); this.simplePatch(s => ({ ...s, undo: false })); },
};
