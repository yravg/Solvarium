import {diagramOrder} from '../analysis/gantt/diagramActions.ts';
import {enterPresentation,leavePresentation} from '../analysis/gantt/spiderPresentation.ts';
// Gantt settings panel + layouts state (F47-F54). Mixed into App next to ganttViewActions.
// Every option lives in st.gantt (analysis/gantt/settings.js); layouts persist per (user, project) in localStorage,
// project-scope layouts (F54) beside them, written only with an admin (owner) role.
import { spiderView, sessionMode } from '../analysis/gantt/spiderView.ts';
import { readAccount } from '../projects/account.ts';
import { INTR_BUSY_ACTS } from '../analysis/gantt/interrupt.ts';
import { getRole, canManage } from '../projects/role.ts';
import { loadRevisions } from '../views/analysis/forensics/useRevisions.ts';
import * as E from '../engine/engine.js';
import { dateIdx } from '../analysis/timecost/model.ts';
import { tr } from '../i18n/index.js';
import { promptDialog } from '../util/appDialog.ts';
import { signalsOf } from '../workspace/logic/signals.js';
import { DEFAULT_SETTINGS, normalizeSettings } from '../analysis/gantt/settings.js';
import { makeLayout, saveLayout, listLayouts, deleteLayout, exportLayout, importLayout, publishLayout, renameShared, retireShared, copyToUser, unsupportedSettings } from '../analysis/gantt/layouts.ts';
import { paneEdit, withPanes } from '../analysis/gantt/diagrams.js';
import { paneDescription, placeInDashboard, modesOf, stackPanes } from '../dashboard/panes.js';
import { comparedSchedule, compareOptions } from '../analysis/gantt/layers.ts';
import { evaAvailable } from '../analysis/gantt/progress.ts';
import { structuresAvailable, expandOneLevel } from '../analysis/gantt/filters.ts';
import { addAnnotation, removeAnnotation } from '../analysis/gantt/svgExport.ts';
import { reportFailure } from '../util/safe.js';
import type { MethodGroup } from './mixin.ts';

export interface GanttLayoutScope {
  user: string;
  project: string;
}

export interface GanttPanelOpts {
  hasBac?: boolean;
  hasWbs?: boolean;
  p?: { activities: any[]; [key: string]: any };
}

const T = (k: string, v?: Record<string, unknown>): string => tr('gs.' + k, v);
const trOr = (k: string): string => { const s = tr(k); return s === k ? '' : s; }; // '' when the key has no string (the older built-in layouts keep their plain name)
// everything a layout saves (SPG-30): all settings keys plus the table-side state
const SAVED_KEYS = Object.keys(DEFAULT_SETTINGS);
const TABS = ['show', 'time', 'links', 'colors', 'labels', 'rows', 'diagrams'] as const;

export const ganttLayoutActions: MethodGroup = {
  /** G-02: the Interruptions chips. A large project is slow to draw in Pieces / Detailed: show "Reading stages and pieces..." for a frame first (the mock's Loading state). */
  gtIntrPick(this: any, k: string, nActs: number): void {
    if (k === 'bar' || nActs < INTR_BUSY_ACTS) return this.gtSet('interruptions', k);
    this.setState({ gtIntrBusy: true });
    setTimeout(() => { this.gtSet('interruptions', k); this.setState({ gtIntrBusy: false }); }, 50);
  },
  gtUser(this: any): string { return this._gtUser || 'local'; },
  gtProjectKey(this: any): string { const p = this.project || {}; const c = this._custom; return String((c && c.proj && c.proj.id) || p.key || p.name || ''); },
  gtScope(this: any): GanttLayoutScope { return { user: this.gtUser(), project: this.gtProjectKey() }; },
  gtRole(): string { return canManage(getRole()) ? 'owner' : getRole(); },
  gtIsAdmin(): boolean { return canManage(getRole()); },
  gtLayouts(this: any): Array<Record<string, any>> { try { return listLayouts(localStorage, this.gtScope()); } catch { return []; } },
  gtSettingsNow(this: any): Record<string, any> { const g = (this.state && this.state.gantt) || {}; const o: Record<string, unknown> = {}; for (const k of SAVED_KEYS) if (g[k] !== undefined) o[k] = g[k]; return normalizeSettings(o); },
  gtBump(this: any): void { this.setState((s: any) => ({ gtRev: (s.gtRev || 0) + 1 })); },

  async gtResolveUser(this: any): Promise<void> {
    if (this._gtUserTried) return; this._gtUserTried = true;
    try { const a = await readAccount({}); if (a && a.state === 'signed-in' && a.me && a.me.user) { this._gtUser = a.me.user.id || a.me.user.email; this.gtBump(); } } catch { /* stay local */ }
  },
  // stored revisions for the compared schedule (SPG-09) and the trend panel (SPG-29)
  gtLoadRevs(this: any): void {
    const p = this.project; if (!p || this._gtRevsFor === p) return; this._gtRevsFor = p; this._gtRevs = null;
    const st = this.state;
    loadRevisions({ E: this.E, project: p, meta: { name: this.gtProjectKey(), rev: (this._custom && this._custom.proj && this._custom.proj.label) || '—' }, startDate: st.startDate })
      .then((revs: any[]) => {
        if (this.project !== p) return;
        this._gtRevs = revs; this._gtCmpCache = {};
        this._gtTrend = revs.filter(r => !r.tia).map(r => { try { const c = E.solveCPM(r.project); const sh = dateIdx(st.startDate, r.startDate) || 0; return c.ok ? { label: r.label, finishDay: c.makespan + sh } : null; } catch { return null; } }).filter(Boolean);
        this.gtBump();
      }).catch((e: unknown) => reportFailure(this, tr('ws.act.failed_revisions'), e));
  },
  gtCompared(this: any, key: string, p: Record<string, any>, startDate: string): any {
    this.gtLoadRevs();
    const revs = this._gtRevs; if (!revs) return null;
    const cache = this._gtCmpCache || (this._gtCmpCache = {});
    if (cache[key] !== undefined) return cache[key];
    const r = revs.find((x: any) => String(x.key) === String(key)); // stored versions have numeric ids, the setting is a string
    return (cache[key] = r ? comparedSchedule(p, r, dateIdx(startDate, r.startDate) || 0) : null);
  },

  gtOpenPanel(this: any): void { this.gtResolveUser(); this.gtLoadRevs(); this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), panel: (s.gantt || {}).panel || 'show' } })); },
  gtClosePanel(this: any): void { this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), panel: null } })); },
  gtSetTab(this: any, tab: string): void { this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), panel: tab } })); },
  gtSet(this: any, key: string, value: unknown): void {
    this.setState((s: any) => { const g = s.gantt || {}; const n = normalizeSettings({ ...g, [key]: value }); return { gantt: { ...g, [key]: n[key] === undefined ? value : n[key] } }; });
  },
  // one edit of the diagram strip (analysis/gantt/diagrams.js paneEdit): panels + the "Show diagrams" switch in one setState
  gtPaneEdit(this: any, isSpider: boolean, action: string, arg?: unknown): void {
    const e = paneEdit(normalizeSettings(this.state.gantt || {}), isSpider, action, arg);
    if (e) this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), ...e } }),()=>diagramOrder(this,this.state.gantt));
  },
  gtUpdatePaneParams(this: any, key: string, patch: { period?: string; cumulative?: boolean; histBucket?: string; histMode?: string }): void {
    const gs = normalizeSettings(this.state.gantt || {});
    const isSpider = !!(this.project && this.project.spiderSource);
    const list = withPanes(gs, isSpider).panels;
    const hit = list.find((e: any) => typeof e !== 'string' && 'd:' + e.desc?.id === key);
    if (hit && hit.desc) {
      const nextDesc = {
        ...hit.desc,
        query: {
          ...hit.desc.query,
          ...(patch.period ? { period: patch.period } : {}),
          ...(patch.cumulative !== undefined ? { cumulative: !!patch.cumulative } : {}),
        },
      };
      this.gtPaneEdit(isSpider, 'add', nextDesc);
      return;
    }
    if (patch.histBucket) this.gtSet('histBucket', patch.histBucket);
    if (patch.histMode) this.gtSet('histMode', patch.histMode);
  },
  gtRecalcDiagram(this: any, _key?: string): void {
    if (this.project && (!this.baseline || this.baseline.ok === false)) {
      try { const solved = E.solveCPM(this.project); if (solved && solved.ok !== false) this.baseline = solved; } catch { /* keep existing */ }
    }
    this._gtCmpCache = {};
    this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1, gtRev: (s.gtRev || 0) + 1 }));
    if (typeof this.toastUndo === 'function') this.toastUndo(tr('ws.panes.menu_recalculate'), 2200);
  },
  // DSH step 3: the panes (all the Gantt shows, or the given entries) as widgets of the dashboard, through api.setExt (one undo step, refused for a viewer);
  // all the panes of a Mode that share source and period go as one stacked tile (D05)
  gtPlacePanes(this: any, entries?: any[], titles: string[] = []): Record<string, any> {
    const p = this.project, gs = normalizeSettings(this.state.gantt || {}), list = entries || withPanes(gs, !!(p && p.spiderSource)).panels;
    if (!p || !list.length) { if (this.toastUndo) this.toastUndo(tr('ws.panes.place_none')); return { ok: false, error: tr('ws.panes.place_none') }; }
    const each = list.map((e: any, i: number) => paneDescription(e, gs, p, titles[i]));
    const descs = entries ? each : stackPanes(each, (modesOf(p).find((m: any) => 'm:' + m.code === gs.layoutId) || {}).name), label = tr('ws.panes.placed', { n: descs.length });
    const r = this.wsApi().setExt('DASH', placeInDashboard(p.ext && p.ext.DASH, descs), label);
    if (r.ok && this.toastUndo) this.toastUndo(label);
    return r;
  },
  /** a Spider Mode (ext.SPMODES): its panes and the Gantt bits that map (dashboard/panes.js modeSettings) */
  gtApplyMode(this: any, code: string, restore=false): void {
    const m = modesOf(this.project).find((x: any) => x.code === code);
    if (!m || m.gantt.view === 'table') return;
    enterPresentation(this,restore);
    sessionMode(this, code);
    this.setState({ gantt: diagramOrder(this,spiderView(m, this.project),restore) });
  },
  gtToggleIn(this: any, key: string, item: string): void {
    const cur: string[] = normalizeSettings(this.state.gantt || {})[key] || [];
    this.gtSet(key, cur.includes(item) ? cur.filter(x => x !== item) : [...cur, item]);
  },
  // zoom preset: clears the continuous slider so the preset wins
  gtSetZoom(this: any, z: string): void { this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), zoom: z, ppd: null } })); },
  gtExpandOne(collapsed: unknown, key: string, keys: string[]): unknown { return expandOneLevel(collapsed, key, keys); },
  gtApplyLayout(this: any, id: string): void {
    leavePresentation(this);
    const spiderDefaults = !id && !!this.project?.spiderSource && !!modesOf(this.project).length;
    sessionMode(this, spiderDefaults ? '' : null);
    if (!id) { this.setState({ gantt: { ...DEFAULT_SETTINGS, layoutId: null, spiderDefaults } }); return; }
    const l = this.gtLayouts().find((x: any) => x.id === id);
    if (!l) { this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: null } })); return; }
    this.setState((s: any) => ({ gantt: { ...(s.gantt?.layoutId?.startsWith('m:') || s.gantt?.spiderDefaults ? {} : s.gantt || {}), ...l.settings, layoutId: l.id, links: l.settings.links } }));
    const gone = unsupportedSettings(l.settings, this.project);
    if (gone.length) this.gtToast(T('notSupported', { list: gone.join(', ') }));
  },
  gtResetSettings(this: any): void { leavePresentation(this); sessionMode(this, null); this.setState((s: any) => ({ gantt: { ...DEFAULT_SETTINGS, layoutId: null, panel: (s.gantt || {}).panel } })); },
  async gtSaveLayout(this: any, asNew?: boolean): Promise<void> {
    const g = this.state.gantt || {}, layouts = this.gtLayouts(), cur = layouts.find((l: any) => l.id === g.layoutId);
    try {
      let base = cur && !cur.builtin && cur.scope === 'user' && cur.owner === this.gtUser() && !asNew ? cur : null;
      if (!base) {
        const name = await this.gtNamePrompt(T('namePrompt'), cur ? cur.name + ' (copy)' : 'My layout'); if (!name) return;
        base = makeLayout({ name, settings: {}, owner: this.gtUser(), project: this.gtProjectKey(), id: undefined });
      }
      const rec = saveLayout(localStorage, { ...base, settings: this.gtSettingsNow() }, { role: this.gtRole() });
      this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 }));
    } catch (e) { this.gtToast(e instanceof Error ? e.message : String(e)); }
  },
  gtDeleteLayout(this: any): void {
    const id = (this.state.gantt || {}).layoutId; if (!id) return;
    if (deleteLayout(localStorage, id, this.gtUser())) this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: null }, gtRev: (s.gtRev || 0) + 1 }));
  },
  // F54: admin publishes / renames / retires shared layouts; users copy one to edit
  async gtPublish(this: any): Promise<void> {
    try {
      const name = await this.gtNamePrompt(T('namePrompt'), 'Team layout'); if (!name) return;
      const rec = publishLayout(localStorage, { name, settings: this.gtSettingsNow(), owner: this.gtUser(), project: this.gtProjectKey() }, { role: this.gtRole() });
      this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 }));
    } catch (e) { this.gtToast(e instanceof Error ? e.message : String(e)); }
  },
  async gtRenameShared(this: any): Promise<void> {
    const id = (this.state.gantt || {}).layoutId, cur = this.gtLayouts().find((l: any) => l.id === id); if (!cur || cur.scope !== 'project' || cur.builtin) return;
    try { const name = await this.gtNamePrompt(T('namePrompt'), cur.name); if (!name) return; renameShared(localStorage, id, name, { role: this.gtRole() }); this.gtBump(); } catch (e) { this.gtToast(e instanceof Error ? e.message : String(e)); }
  },
  gtRetireShared(this: any): void {
    const id = (this.state.gantt || {}).layoutId; if (!id) return;
    try { retireShared(localStorage, id, { role: this.gtRole() }); this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: null }, gtRev: (s.gtRev || 0) + 1 })); } catch (e) { this.gtToast(e instanceof Error ? e.message : String(e)); }
  },
  gtCopyShared(this: any): void {
    const cur = this.gtLayouts().find((l: any) => l.id === (this.state.gantt || {}).layoutId); if (!cur) return;
    try { const rec = copyToUser(localStorage, cur, this.gtScope()); this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 })); } catch (e) { this.gtToast(e instanceof Error ? e.message : String(e)); }
  },
  gtExportLayout(this: any): void {
    const l = this.gtLayouts().find((x: any) => x.id === (this.state.gantt || {}).layoutId) || { name: 'Current view', owner: this.gtUser(), scope: 'user' };
    const url = URL.createObjectURL(new Blob([exportLayout({ ...l, settings: this.gtSettingsNow() })], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = String(l.name).replace(/[^\w.-]+/g, '_') + '.gantt-layout.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  gtImportLayout(this: any, file: File | null | undefined): void {
    if (!file) return;
    file.text().then(t => {
      const rec = importLayout(localStorage, t, this.gtScope());
      this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), ...rec.settings, layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 }));
      const gone = unsupportedSettings(rec.settings, this.project);
      if (gone.length) this.gtToast(T('notSupported', { list: gone.join(', ') }));
    }).catch(e => this.gtToast(e instanceof Error ? e.message : String(e)));
  },
  gtAddNote(this: any, text: string, date?: string): void {
    const g = this.state.gantt || {}, s = normalizeSettings(g);
    const iso = date || this.gtDataDateIso();
    this.gtSet('annotations', addAnnotation(s.annotations, { text, date: iso, row: this.state.selection || null }));
  },
  gtRemoveNote(this: any, id: string): void { this.gtSet('annotations', removeAnnotation(normalizeSettings(this.state.gantt || {}).annotations, id)); },
  gtDataDateIso(this: any): string { const d = new Date(this.startUTC() + ((this.project && this.project.dataDate) | 0) * 86400000); return d.toISOString().slice(0, 10); },
  async gtNamePrompt(msg: string, def: string): Promise<string | null> { const v = await promptDialog({ title: tr('ws.dlg.layout_name_title'), message: msg, defaultValue: def, confirmLabel: tr('ws.dlg.save'), testid: 'gantt-layout-name' }); return v && v.trim() ? v.trim() : null; },
  gtToast(this: any, m: string): void { try { this.toastUndo ? this.toastUndo(m) : this.setState({ toast: m }); } catch { /* ignore */ } },

  // The panel is described as data (tabs -> sections -> controls); GanttTab renders it generically.
  ganttPanelVals(this: any, gt: Record<string, any>, { hasBac = false, p }: GanttPanelOpts = {}): Record<string, any> {
    const s = normalizeSettings(gt), set = (k: string, v: unknown) => () => this.gtSet(k, v);
    const eva = hasBac || (!!p && evaAvailable(p));
    const layouts = this.gtLayouts(), cur = layouts.find((l: any) => l.id === gt.layoutId);
    const struct = structuresAvailable(p);
    const choice = (key: string, label: string, opts: Array<[any, string, boolean?]>, extra?: Record<string, unknown>) => ({ type: 'choice', key, label: T(label), options: opts.map(([v, l, dis]) => ({ value: v, label: l, on: s[key] === v, disabled: !!dis, onClick: set(key, v) })), ...(extra || {}) });
    const toggle = (key: string, label: string, extra?: Record<string, unknown>) => ({ type: 'toggle', key, label: T(label), on: !!s[key], onClick: () => this.gtSet(key, !s[key]), ...(extra || {}) });
    const num = (key: string, label: string, min: number, max: number, step?: number) => ({ type: 'number', key, label: T(label), value: s[key] == null ? '' : s[key], min, max, step: step || 1, onChange: (v: string) => this.gtSet(key, v === '' ? null : +v) });
    const date = (key: string, label: string) => ({ type: 'date', key, label: T(label), value: s[key] || '', onChange: (v: string) => this.gtSet(key, v || null) });
    const multi = (key: string, label: string, opts: Array<[string, string]>, max?: number) => ({ type: 'multi', key, label: T(label), options: opts.map(([v, l]) => ({ value: v, label: l, on: s[key].includes(v), disabled: !s[key].includes(v) && !!max && s[key].length >= max, onClick: () => this.gtToggleIn(key, v) })) });
    const fieldOpts: Array<[string, string]> = ['name', 'id', 'dur', 'tf', 'ff', 'sd', 'fd', 'pct', 'res', 'wbs'].map((f): [string, string] => [f, T('f.' + f)]).concat([['code', tr('ws.f22.f_code')]]); // F22: the code is a label field too
    const tipOpts: Array<[string, string]> = fieldOpts.concat([['es', T('f.es')], ['ls', T('f.ls')], ['drv', tr('ws.f22.f_drv')]]); // F22: ... and the driving predecessor a tooltip field
    const rOpts: Array<[string, string]> = [['', T('filterResAny')], ...((p && p.resources) || []).map((r: any): [string, string] => [r.id, r.name])];
    const cmpOpts: Array<[string, string]> = compareOptions(this._gtRevs, 'open').map((o: any): [string, string] => [o.key, o.key === 'baseline' ? T('cmpBaseline') : o.label]);
    const sections: Record<string, any[]> = {
      show: [
        choice('progressField', 'progressField', [['phys', T('pf.phys')], ['dur', T('pf.dur')], ['eva', eva ? T('pf.eva') : T('pf.eva') + ' — ' + T('pf.evaOff'), !eva]]),
        toggle('twoTone', 'twoTone'), toggle('showAlap', 'showAlap'), toggle('showFlex', 'showFlex'),
        choice('floatKind', 'floatKind', [['tf', T('fl.tf')], ['ff', T('fl.ff')], ['tff', T('fl.tff')]]),
        toggle('showCompared', 'showCompared'),
        { type: 'select', key: 'compareKey', label: T('compareKey'), value: s.compareKey, options: cmpOpts.map(([v, l]) => ({ value: v, label: l })), onChange: (v: string) => this.gtSet('compareKey', v) },
        toggle('showOnlyInCompared', 'showOnlyInCompared'),
        toggle('showMilestones', 'showMilestones'), toggle('showConstraints', 'showConstraints'), toggle('showGroupBars', 'showGroupBars'),
        num('minGap', 'minGap', 0, 240),
        { type: 'toggle', key: 'whyClick', label: tr('ws.f53.gantt_click'), on: s.whyClick !== false, onClick: () => this.gtSet('whyClick', !(s.whyClick !== false)) },
        { type: 'toggle', key: 'whyCol', label: tr('ws.f53.gantt_col'), on: !!s.whyCol, onClick: () => this.gtSet('whyCol', !s.whyCol) },
        { type: 'toggle', key: 'elmCol', label: tr('ws.bim.gantt_elm'), on: !!s.elmCol, onClick: () => this.gtSet('elmCol', !s.elmCol) },
        { type: 'toggle', key: 'msgCol', label: tr('ws.e2.gantt_msgs'), on: !!s.msgCol, onClick: () => this.gtSet('msgCol', !s.msgCol) },
        { type: 'toggle', key: 'mgrCol', label: tr('ws.e2.gantt_mgr'), on: !!s.mgrCol, onClick: () => this.gtSet('mgrCol', !s.mgrCol) },
        { type: 'note', text: this.gtCpmSourceText() },
      ],
      time: [
        choice('zoom', 'zoom', [['hour', T('z.hour')], ['day', T('z.day')], ['week', T('z.week')], ['month', T('z.month')], ['quarter', T('z.quarter')], ['year', T('z.year')], ['whole', T('z.whole')], ['fromDD', T('z.fromDD')]].map(([v, l]): [string, string] => [v, l])),
        num('ppd', 'ppd', 0.2, 200, 0.1), date('rangeFrom', 'rangeFrom'), date('rangeTo', 'rangeTo'), toggle('autoFit', 'autoFit'),
        choice('align', 'align', [['none', T('al.none')], ['day', T('al.day')], ['week', T('al.week')], ['month', T('al.month')]]),
        choice('weekNumbering', 'weekNumbering', [['date', T('wn.date')], ['project', T('wn.project')]]),
        choice('monthNumbering', 'monthNumbering', [['calendar', T('mn.calendar')], ['project', T('mn.project')]]),
        toggle('shadeNonWork', 'shadeNonWork'), toggle('dataDateLine', 'dataDateLine'), { type: 'toggle', key: 'showMarkers', label: tr('ws.wc.mk_title'), on: !!s.showMarkers, onClick: () => this.gtSet('showMarkers', !s.showMarkers) },
      ],
      links: [
        { type: 'toggle', key: 'links', label: T('linksOn'), on: gt.links == null ? (p ? p.activities.length <= 60 : false) : !!gt.links, onClick: () => this.gtSet('links', !(gt.links == null ? (p ? p.activities.length <= 60 : false) : gt.links)) },
        choice('linkStyle', 'linkStyle', [['spider', T('ls.spider')], ['p6', T('ls.p6')]]),
        toggle('shiftLags', 'shiftLags'), toggle('drivingBold', 'drivingBold'), toggle('longestPath', 'longestPath'), toggle('linksCollapsed', 'linksCollapsed'), toggle('resDeps', 'resDeps'),
      ],
      colors: [
        choice('colorPreset', 'colorPreset', [['none', T('cp.none')], ['criticality', T('cp.criticality')], ['float', T('cp.float')], ['wbs', T('cp.wbs')], ['resource', T('cp.resource')]]),
        choice('colorField', 'colorField', [['none', T('cf.none')], ['tf', T('cf.tf')], ['wbs', T('cf.wbs')], ['res', T('cf.res')], ['type', T('cf.type')], ['cal', T('cf.cal')], ['pct', T('cf.pct')]]),
        { type: 'select', key: 'colorSignal', label: tr('ws.f52.gantt_signal'), value: s.colorSignal, options: [{ value: '', label: '—' }, ...Object.keys(signalsOf(p && p.ext)).map(c => ({ value: c, label: c }))], onChange: (v: string) => this.gtSet('colorSignal', v) },
        { type: 'toggle', key: 'signalMarkers', label: tr('ws.f52.gantt_markers'), on: !!s.signalMarkers, onClick: () => this.gtSet('signalMarkers', !s.signalMarkers) },
        choice('groupInsight', 'groupInsight', [['critical', T('gi.critical')], ['children', T('gi.children')], ['off', T('gi.off')]]), toggle('groupTint', 'groupTint'),
        { type: 'legend', label: T('legend') },
      ],
      labels: [
        multi('labelFields', 'labelFields', fieldOpts, 3),
        choice('labelPos', 'labelPos', [['beside', T('lp.beside')], ['above', T('lp.above')], ['inside', T('lp.inside')]]),
        choice('rowsPerCell', 'rowsPerCell', [[1, '1'], [2, '2'], [3, '3']]),
        multi('tipFields', 'tipFields', tipOpts),
      ],
      rows: [
        choice('structure', 'structure', [['wbs', T('st.wbs') + (struct.wbs ? '' : ' — ' + T('st.na')), !struct.wbs], ['code', T('st.code') + (struct.code ? '' : ' — ' + T('st.na')), !struct.code], ['obs', T('st.obs') + (struct.obs ? '' : ' — ' + T('st.na')), !struct.obs], ['block', T('st.block') + (struct.block ? '' : ' — ' + T('st.na')), !struct.block]]),
        num('expandLevel', 'expandLevel', 0, 12), num('hideFrom', 'hideFrom', 1, 12), num('hideUpTo', 'hideUpTo', 1, 12),
        { type: 'note', text: T('grp.head') }, // Group and sort (P6): analysis/gantt/groupSort.js
        choice('groupShow', 'groupShow', [['name', T('grp.name')], ['code', T('grp.code')], ['both', T('grp.both')]]), num('groupToLevel', 'groupToLevel', 1, 12),
        toggle('groupAlpha', 'groupAlpha'), toggle('groupHideEmpty', 'groupHideEmpty'), toggle('groupIndent', 'groupIndent'), toggle('groupTotals', 'groupTotals'), toggle('summariesOnly', 'summariesOnly'), toggle('bandColors', 'bandColors'),
        choice('sortKey', 'sortKey', [[null, T('grp.unsorted')], ['id', T('f.id')], ['name', T('f.name')], ['dur', T('f.dur')], ['sd', T('f.sd')], ['fd', T('f.fd')], ['tf', T('f.tf')]]),
        choice('sortDir', 'sortDir', [['asc', T('grp.asc')], ['desc', T('grp.desc')]]),
        { type: 'toggle', key: 'phaseComments', label: tr('ws.f07.phase_comments'), on: !!s.phaseComments, onClick: () => this.gtSet('phaseComments', !s.phaseComments) },
        { type: 'note', text: tr('ws.f07.phase_comments_hint') },
        choice('openFilter', 'openFilter', [['none', T('of.none')], ['normal', tr('ws.p6bp7.filter_normal')], ['noPred', T('of.noPred')], ['noSucc', T('of.noSucc')], ['danglingStart', T('of.danglingStart')], ['danglingFinish', T('of.danglingFinish')]]),
        { type: 'note', text: T('of.note') },
        { type: 'select', key: 'filterRes', label: T('filterRes'), value: s.filterRes, options: rOpts.map(([v, l]) => ({ value: v, label: l })), onChange: (v: string) => this.gtSet('filterRes', v) },
        toggle('invertFilter', 'invertFilter'),
        choice('selMode', 'selMode', [['all', T('sm.all')], ['only', T('sm.only')], ['hide', T('sm.hide')]]),
      ],
      diagrams: [
        multi('panels', 'panels', [['cost', T('pn.cost')], ['scurve', T('pn.scurve')], ['eva', T('pn.eva')], ['workload', T('pn.workload')], ['overload', tr('ws.wc.ov_pane')], ['trend', T('pn.trend')], ['trendscen', tr('ws.f07.pane_trendscen')], ['trendprob', tr('ws.f07.pane_trendprob')], ['trendmc', tr('ws.f07.pane_trendmc')], ['material', tr('ws.f07.pane_material')], ['userfield', tr('ws.f07.pane_userfield')], ['cashflow', tr('ws.f07.pane_cashflow')]]),
        num('panelH', 'panelH', 20, 600, 4),
        choice('histMode', 'histMode', [['units', T('hm.units')], ['hours', T('hm.hours')]]),
        choice('histBucket', 'histBucket', [['day', T('hb.day')], ['week', T('hb.week')], ['month', T('hb.month')]]),
        toggle('histAvail', 'histAvail'), toggle('histCentre', 'histCentre'), toggle('highlightOver', 'highlightOver'),
        { type: 'select', key: 'panelRes', label: T('panelRes'), value: s.panelRes, options: [{ value: '', label: T('panelResFirst') }, ...((p && p.resources) || []).map((r: any) => ({ value: r.id, label: r.name }))], onChange: (v: string) => this.gtSet('panelRes', v) },
        { type: 'select', key: 'panelMat', label: tr('ws.f07.panelMat'), value: s.panelMat, options: [{ value: '', label: tr('ws.f07.panelMatAll') }, ...(Array.isArray(p?.ext?.F59?.materials) ? p.ext.F59.materials : []).map((m: any) => ({ value: m.id, label: m.name || m.id }))], onChange: (v: string) => this.gtSet('panelMat', v) },
        { type: 'select', key: 'panelField', label: tr('ws.f07.panelField'), value: s.panelField, options: [{ value: '', label: tr('ws.f07.panelFieldFirst') }, ...((((p && p.ext && p.ext.F49) || {}).fields) || []).filter((f: any) => f.type === 'number' || f.type === 'signal').map((f: any) => ({ value: f.code, label: f.name || f.code }))], onChange: (v: string) => this.gtSet('panelField', v) },
        choice('pageSize', 'pageSize', [['none', T('ps.none')], ['A3', T('ps.A3')], ['A1', T('ps.A1')]]),
        { type: 'notes', label: T('notes'), items: s.annotations.map((a: any) => ({ id: a.id, text: a.text, date: a.date, row: a.row, onRemove: () => this.gtRemoveNote(a.id) })), empty: T('noteNone'), add: (text: string, d?: string) => this.gtAddNote(text, d), textLabel: T('noteText'), dateLabel: T('noteDate'), addLabel: T('noteAdd') },
      ],
    };
    return {
      gtPanelOpen: !!gt.panel, gtPanelTab: gt.panel || 'show', gtPanelSections: sections[gt.panel || 'show'] || [],
      gtPanelOpenFn: () => this.gtOpenPanel(), gtPanelClose: () => this.gtClosePanel(),
      gtPanelTabs: TABS.map(k => ({ key: k, label: T('tab.' + (k === 'diagrams' ? 'diagrams' : k)), on: (gt.panel || 'show') === k, onClick: () => this.gtSetTab(k) })),
      gtLayoutOpts: layouts.map((l: any) => ({ id: l.id, label: (l.scope === 'project' && !l.builtin ? T('shared') + ' · ' : '') + (l.builtin && trOr('ws.rvux.lay_' + l.id.replace(/^b:/, '').replace(/-/g, '_')) || l.name), title: l.builtin ? trOr('ws.rvux.layd_' + l.id.replace(/^b:/, '').replace(/-/g, '_')) : '' })),
      gtLayoutId: gt.layoutId || '', gtLayoutPick: (id: string) => this.gtApplyLayout(id),
      gtLayoutMine: !!(cur && !cur.builtin && cur.scope === 'user' && cur.owner === this.gtUser()),
      gtLayoutShared: !!(cur && cur.scope === 'project' && !cur.builtin), gtIsAdmin: this.gtIsAdmin(),
      gtLayoutSave: () => this.gtSaveLayout(false), gtLayoutSaveNew: () => this.gtSaveLayout(true), gtLayoutReset: () => this.gtResetSettings(),
      gtLayoutDelete: () => this.gtDeleteLayout(), gtLayoutExport: () => this.gtExportLayout(), gtLayoutImport: (f: File) => this.gtImportLayout(f),
      gtLayoutPublish: () => this.gtPublish(), gtLayoutRename: () => this.gtRenameShared(), gtLayoutRetire: () => this.gtRetireShared(), gtLayoutCopy: () => this.gtCopyShared(),
    };
  },
  gtCpmSourceText(this: any): string { const mv = this._custom && this._custom.xer ? this.minuteView() : null; return T(mv && mv.passed ? 'cpmSrc.min' : 'cpmSrc.day'); },
};
