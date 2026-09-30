// Gantt settings panel + layouts state (SPG-10/13/30, F48/F49/F53). Mixed into App next to ganttViewActions.
// Settings live in st.gantt (linkStyle, progressField, layoutId); layouts persist per (user, project) in localStorage.
import { readAccount } from '../projects/account.js';
import { DEFAULT_SETTINGS, normalizeSettings, makeLayout, saveLayout, listLayouts, deleteLayout, exportLayout, importLayout } from '../analysis/gantt/layouts.js';

const SAVED_KEYS = Object.keys(DEFAULT_SETTINGS);

export const ganttLayoutActions = {
  gtUser() { return this._gtUser || 'local'; },
  gtProjectKey() { const p = this.project || {}; return String(p.key || p.name || ''); },
  gtScope() { return { user: this.gtUser(), project: this.gtProjectKey() }; },
  gtLayouts() { try { return listLayouts(localStorage, this.gtScope()); } catch { return []; } },
  gtSettingsNow() { const g = (this.state && this.state.gantt) || {}; const o = {}; for (const k of SAVED_KEYS) if (g[k] !== undefined) o[k] = g[k]; return normalizeSettings(o); },

  async gtResolveUser() {
    if (this._gtUserTried) return; this._gtUserTried = true;
    try { const a = await readAccount({}); if (a && a.state === 'signed-in' && a.me && a.me.user) { this._gtUser = a.me.user.id || a.me.user.email; this.setState({ gtRev: (this.state.gtRev || 0) + 1 }); } } catch { /* stay local */ }
  },
  gtOpenPanel() { this.gtResolveUser(); this.setState(s => ({ gantt: { ...(s.gantt || {}), panel: 'show' } })); },
  gtClosePanel() { this.setState(s => ({ gantt: { ...(s.gantt || {}), panel: null } })); },
  gtSetTab(tab) { this.setState(s => ({ gantt: { ...(s.gantt || {}), panel: tab } })); },
  gtSet(key, value) { this.setState(s => ({ gantt: { ...(s.gantt || {}), [key]: normalizeSettings({ [key]: value })[key] } })); },
  gtApplyLayout(id) {
    const l = this.gtLayouts().find(x => x.id === id); if (!l) return;
    this.setState(s => ({ gantt: { ...(s.gantt || {}), ...l.settings, layoutId: l.id } }));
  },
  gtResetSettings() { this.setState(s => ({ gantt: { ...(s.gantt || {}), ...DEFAULT_SETTINGS, layoutId: null } })); },
  gtSaveLayout(asNew) {
    const g = (this.state.gantt || {}), cur = this.gtLayouts().find(l => l.id === g.layoutId);
    try {
      const base = cur && !cur.builtin && cur.owner === this.gtUser() && !asNew ? cur : makeLayout({ name: asNew || !cur ? (this.gtNamePrompt('Layout name', cur ? cur.name + ' copy' : 'My layout')) : cur.name, settings: {}, owner: this.gtUser(), project: this.gtProjectKey() });
      if (!base) return;
      const rec = saveLayout(localStorage, { ...base, settings: this.gtSettingsNow() });
      this.setState(s => ({ gantt: { ...(s.gantt || {}), layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 }));
    } catch (e) { this.gtToast(e.message); }
  },
  gtDeleteLayout() {
    const id = (this.state.gantt || {}).layoutId; if (!id) return;
    if (deleteLayout(localStorage, id, this.gtUser())) this.setState(s => ({ gantt: { ...(s.gantt || {}), layoutId: null }, gtRev: (s.gtRev || 0) + 1 }));
  },
  gtExportLayout() {
    const l = this.gtLayouts().find(x => x.id === (this.state.gantt || {}).layoutId) || { name: 'Current view', owner: this.gtUser(), scope: 'user', settings: this.gtSettingsNow() };
    const url = URL.createObjectURL(new Blob([exportLayout({ ...l, settings: this.gtSettingsNow() })], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = String(l.name).replace(/[^\w.-]+/g, '_') + '.gantt-layout.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  gtImportLayout(file) {
    if (!file) return;
    file.text().then(t => { const rec = importLayout(localStorage, t, this.gtScope()); this.setState(s => ({ gantt: { ...(s.gantt || {}), ...rec.settings, layoutId: rec.id }, gtRev: (s.gtRev || 0) + 1 })); }).catch(e => this.gtToast(e.message));
  },
  gtNamePrompt(msg, def) { try { return (typeof window !== 'undefined' && window.prompt(msg, def)) || def; } catch { return def; } },
  gtToast(m) { try { this.setState({ toast: m }); } catch { /* ignore */ } },

  ganttPanelVals(gt) {
    const tabs = [['show', 'Show'], ['links', 'Links']];
    const set = (k, v) => () => this.gtSet(k, v);
    const eva = this.project && this.project.activities.some(a => a.cost > 0);
    const layouts = this.gtLayouts(), cur = layouts.find(l => l.id === gt.layoutId);
    const S = this.gtSettingsNow();
    return {
      gtPanelOpen: !!gt.panel, gtPanelTab: gt.panel || 'show',
      gtPanelOpenFn: () => this.gtOpenPanel(), gtPanelClose: () => this.gtClosePanel(),
      gtPanelTabs: tabs.map(([k, label]) => ({ key: k, label, on: gt.panel === k, onClick: () => this.gtSetTab(k) })),
      gtLinkStyleOpts: [['spider', 'Spider (default)'], ['p6', 'P6 elbow arrows']].map(([k, label]) => ({ key: k, label, on: S.linkStyle === k, onClick: set('linkStyle', k) })),
      gtProgressOpts: [['phys', 'Physical % (default)', true], ['dur', 'Duration %', true], ['eva', 'EVA %', !!eva]].map(([k, label, en]) => ({ key: k, label: en ? label : label + ' — cost not set up (F42)', on: S.progressField === k, disabled: !en, onClick: set('progressField', k) })),
      gtLayoutOpts: layouts.map(l => ({ id: l.id, label: (l.builtin ? '' : l.scope === 'project' ? 'Shared · ' : '') + l.name })),
      gtLayoutId: gt.layoutId || '', gtLayoutPick: id => this.gtApplyLayout(id),
      gtLayoutCanDelete: !!(cur && !cur.builtin && cur.owner === this.gtUser()),
      gtLayoutSave: () => this.gtSaveLayout(false), gtLayoutSaveNew: () => this.gtSaveLayout(true), gtLayoutReset: () => this.gtResetSettings(),
      gtLayoutDelete: () => this.gtDeleteLayout(), gtLayoutExport: () => this.gtExportLayout(), gtLayoutImport: f => this.gtImportLayout(f),
    };
  },
};
