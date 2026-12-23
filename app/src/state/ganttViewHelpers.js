// Gantt tab helpers moved out of ganttView.js (size cap): memo, cost plan, fitted name column, reserve-column drag, resource-tree model. Mixed into App with ganttViewActions.
import { tr } from '../i18n/index.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { revealActivity } from '../workspace/logic/appOps.js';
import { priceProject, pricedOrRated } from '../analysis/timecost/costs.js';
import { inputsFor } from '../analysis/timecost/model.js';
import { fitNameWidth } from '../workspace/logic/ganttPanes.js';
import { readTeams } from '../workspace/logic/crews.js';
import { daygridDrag } from '../workspace/logic/reserveView.js';
import { asgTarget, deleteAsg, colorAsg, replaceAsg, removeFromSkill, cutAsg, pasteAsg, targetResources, ASG_COLORS } from '../workspace/logic/ganttAsgMenu.js';

const asgClip = { color: null, cut: null }; // Copy colour / Cut of an assignment row live for the session, like the Spider clipboard

export const ganttViewHelpers = {
  /** IMP-007: one value per key, rebuilt only when a dependency is another object (a project edit replaces the project and the CPM result) */
  memo(key, deps, fn) {
    const m = this._memo || (this._memo = {}), c = m[key];
    return c && c.d.length === deps.length && c.d.every((x, i) => x === deps[i]) ? c.v : (m[key] = { d: deps, v: fn() }).v;
  },
  /** memo for a value read from the CPM: while the CPM of a large edited project is still in the worker (wsSolveBig) the last value stays */
  memoCpm(key, deps, fn) { const c = this._memo && this._memo[key]; return c && this._bigJob === this.project ? c.v : this.memo(key, deps, fn); },
  actMap() { const p = this.project; return this.memo('actMap', [p], () => new Map(p.activities.map(a => [a.id, a]))); },
  /** The cost plan the EVA panes read ({ activityId: { td, fixed } }), or null when no activity has a cost (shared by the Gantt panes and the F07 Panes list). */
  gtCostPlan(p, bl) {
    let priced = null;
    try { priced = pricedOrRated(p, priceProject(p, bl, inputsFor(this._tcBase || { project: p, day0: this.state.startDate, projectId: 'project', rev: 'current', demo: false, cid: null }), null).per); } catch { priced = null; }
    if (p.ext?.SPMODES?.trainingVersion && !Object.keys(priced || {}).length) {
      priced = Object.create(null);
      for (const e of p.ext.F32?.entries || []) {
        if (e.kind !== 'activity' || !(e.fix > 0) || p.ext.F32.components.some(c => c.id === e.comp && c.funding)) continue;
        priced[e.obj] = { fixed: (priced[e.obj]?.fixed || 0) + e.fix / 1000 };
      }
    }
    return priced && Object.keys(priced).length > 0 ? priced : null;
  },
  /** F07 splitter double-click: the name column that shows the longest activity name, so the table is the sum of its fitted columns (saved with the layout) */
  gtFitName(names, lvl = 0) {
    const w = fitNameWidth(names, { indent: lvl * 12 });
    this.setState(s => { const g = s.gantt || {}; return { gantt: { ...g, colW: { ...(g.colW || {}), name: w } } }; });
    return w;
  },
  /** DRAG of a day grid project's reserve columns (F06), computed a moment after the first paint like the Spider drag (one CPM solve per activity) */
  dgDragState(a) {
    const cal = normalizeSettings(this.state.gantt || {}).dragCal, d = this._dgDrag;
    if (d && d.a === a && d.cal === cal) return d;
    const st = { a, cal, map: null, pending: true };
    this._dgDrag = st;
    setTimeout(() => {
      try { st.map = daygridDrag(a, cal); } catch { st.map = new Map(); }
      st.pending = false;
      if (this._dgDrag === st) this.forceUpdate();
    }, 0);
    return st;
  },
  /** E2 (help 272-273, 278-284, 298): right-click on an assignment, crew, skill pool or team row: Properties (F104), Color, Copy / Paste colour, Filter, Replace, Remove from skill, Cut / Paste, Delete */
  gtAsgMenu(e, actId, q) {
    const t = asgTarget(actId, q, this.project); if (!t) return;
    e.preventDefault();
    const api = this.wsApi(), L = (k) => tr('ws.e2.' + k);
    const apply = (r, label) => { if (r.error) api.toast(r.error); else api.commit(r.project, label); };
    const colorNow = () => (t.kind === 'team' ? (readTeams(this.project, t.act).find(x => x.id === t.team) || {}).color : (this.project.resources.find(x => x.id === targetResources(this.project, t)[0]) || {}).color) || null;
    const colors = t.kind === 'member' || t.skill ? [] : [
      { id: 'asg-color', label: L('asg_color'), sub: ASG_COLORS.map(c => ({ id: 'asg-color-' + c.slice(1), label: c, run: () => apply(colorAsg(this.project, t, c), L('asg_color')) })) },
      { id: 'asg-copycolor', label: L('asg_copycolor'), run: () => { asgClip.color = colorNow(); } },
      { id: 'asg-pastecolor', label: L('asg_pastecolor'), disabled: !asgClip.color, run: () => apply(colorAsg(this.project, t, asgClip.color), L('asg_color')) }];
    const res = t.res || targetResources(this.project, t)[0];
    const items = [
      ...(t.key ? [{ id: 'asg-props', label: L('asg_props'), run: () => this.wsOpen('F104', { kind: t.kind, ids: [t.key] }) }] : []),
      ...colors,
      ...(res ? [{ id: 'asg-filter', label: L('asg_filter'), run: () => this.wsOpen('F24', { field: 'resource', value: res }) }] : []),
      ...(t.kind === 'asg' ? [
        { id: 'asg-replace', label: L('asg_replace'), sub: this.project.resources.filter(x => x.id !== t.res).map(x => ({ id: 'asg-rep-' + x.id, label: x.id + ' ' + x.name, run: () => apply(replaceAsg(this.project, t, x.id), L('asg_replace')) })) },
        { id: 'asg-cut', label: L('asg_cut'), run: () => { const r = cutAsg(this.project, t); if (r.error) api.toast(r.error); else { asgClip.cut = r.clip; api.commit(r.project, L('asg_cut')); } } }] : []),
      ...(t.kind === 'member' ? [{ id: 'asg-rmskill', label: L('asg_rmskill'), run: () => apply(removeFromSkill(this.project, t.skill, t.res), L('asg_rmskill')) }] : []),
      ...(asgClip.cut ? [{ id: 'asg-paste', label: L('asg_paste'), run: () => apply(pasteAsg(this.project, actId, asgClip.cut), L('asg_paste')) }] : []),
      ...(t.canDelete || t.kind === 'team' ? [{ id: 'asg-del', label: t.kind === 'team' ? L('team_del') : L('asg_del'), run: () => apply(deleteAsg(this.project, t), t.kind === 'team' ? L('team_del') : L('asg_del_label')) }] : [])];
    api.contextMenu({ x: e.clientX, y: e.clientY, title: q.name, items });
  },
  /** A child row of the Resource / Material Gantt shows its activity in the Activity Gantt (the existing reveal helper selects it and scrolls to its row). */
  gtRevealActivity(id) {
    this.setState(s => ({ gantt: { ...(s.gantt || {}), view: 'act' } }));
    revealActivity(this, id, { tab: 'gantt' });
  },
  /** The switch "Show activities under resources / materials" and Expand all / Collapse all of the Resource and Material Gantt (display only; gantt.resActs / gantt.resFold are saved with the layout). */
  gtResXModel({ matx, view, gs, rows, mats }) {
    const on = gs.resActs !== false, tree = view === 'res' && on;
    const keys = !tree ? [] : mats ? mats.map(m => 'm:' + m.row.matId) : rows.filter(r => r.expandable).map(r => r.foldKey);
    return { on, tree, kind: matx ? 'mat' : 'res', label: tr('ws.gt.rx_switch'), help: tr('ws.gt.rx_switch_help'), treeLabel: tr('ws.gt.rx_tree_' + (matx ? 'mat' : 'res')), hint: tr('ws.gt.rx_tree_hint'),
      onToggle: () => this.gtSet('resActs', !on),
      expandAll: () => this.gtSet('resFold', {}),
      collapseAll: () => this.gtSet('resFold', Object.fromEntries(keys.map(k => [k, true]))) };
  },
};
