// Projects workspace: the projects collection, open/leave, create, import as version, save version, the AI schedule builder hand-off. Mixed into App (T-08-01).
import { CATALOG, isTutorial, latestCutoff } from '../projects/store.js';
import { activeProvider, providerReady } from '../agent/models.js';
import { openBuilt, trIn } from '../agent/scheduleBuilder.js';
import { saveScheduleModel } from '../projects/p6schedule.js';

export const projectActions = {
  projErr(err) { return (this.setState(s => ({ projUi: { ...s.projUi, error: (err && err.message) || String(err) } }))); },
  projUiSet(patch) { return (this.setState(s => ({ projUi: { ...s.projUi, error: '', ...patch } }))); },
  projLoad() { return this.projApi.projects().then(rows => { this.setState({ projRows: rows }); return rows; }); },
  projActive() {
    const c = this._custom && this._custom.proj;
    if (!c || this.state.datasetKey !== 'custom') return null;
    const project = this.state.projRows.find(p => p.id === c.id);
    const cutoff = project && project.cutoffs.find(x => x.id === c.cutoffId);
    return cutoff ? { project, cutoff } : null;
  },
  async projOpen(p, cutoffId) {
    try {
      const cutoff = p.cutoffs.find(c => c.id === cutoffId) || latestCutoff(p);
      if (!cutoff) throw new Error(p.code + ' has no version');
      const { project, startDate } = await this.projApi.loadVersion(cutoff.id);
      this.setCustom('PRJ', project.name, project, {});
      this._custom.proj = { id: p.id, cutoffId: cutoff.id, code: p.code, label: cutoff.label };
      this.setState(s => ({ customName: project.name, customKind: 'PRJ', importError: '', startDate: startDate || s.startDate, projUi: { ...s.projUi, error: '' } }));
      this.initDataset('custom', false);
      this.projApi.setSession(p.id, cutoff.id);
      return true;
    } catch (err) { this.projErr(err); return false; }
  },
  // Open and leave the Projects home for the schedule views.
  projGo(p, cutoffId) { return (this.projOpen(p, cutoffId).then(ok => { if (ok && this.state.tab === 'projects') this.setState({ tab: 'dash', tour: -1 }); return ok; })); },
  projRequestOpen(p) { return (isTutorial(p) ? this.projUiSet({ tourFor: p }) : this.projGo(p)); },
  async projCreateFrom(key) {
    try {
      const p = await this.projApi.createProject({ from_template: key });
      await this.projLoad();
      this.projUiSet({ new: false, nav: false, tourFor: key === 'blank' ? null : p });
      if (key === 'blank') this.projGo(p);
    } catch (err) { this.projErr(err); }
  },
  // Project folders shelf: stream the file from its folder (library.mjs) and import it in place;
  // toProject also saves a My-projects copy, like Import.
  async projOpenLibraryFile(f, toProject) {
    try {
      // A folder picked in the browser (static build) carries its File; the dev server streams the rest.
      const r = f.file ? null : await fetch('/api/library/file?' + new URLSearchParams({ root: f.root, rel: f.rel }));
      if (r && !r.ok) throw new Error(f.name + ': ' + (await r.text() || r.status));
      const err = await this.importFile(f.file ? new File([f.file], f.name) : new File([await r.blob()], f.name), { toProject });
      if (err) throw new Error(err);
    } catch (err) { this.projErr(err); }
  },
  async projOnTour(mode) {
    const p = this.state.projUi.tourFor;
    this.projUiSet({ tourFor: null });
    if (!p || !(await this.projOpen(p))) return;
    const tab = { 'general-watch': 'sim', 'general-practise': 'agent', 'planner-watch': 'how', 'planner-practise': 'gantt' }[mode] || 'dash';
    this.setState({ tab, tour: mode === 'general-watch' ? 0 : -1 });
  },
  // AI schedule builder (T-61-13): the configured model builds the schedule; no model → templates.
  builderView() {
    const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    const ready = !!prov && providerReady(prov) && !!this.modelStore;
    return {
      chat: ready ? (system, messages) => this.modelStore.chat(prov.id, prov.model, system, messages) : null,
      modelName: ready ? prov.name + ' · ' + prov.model : '',
      templates: CATALOG.filter(c => c.shelf === 'templates').map(c => ({ key: c.key, label: c.name, onClick: () => { this.setState({ tab: 'projects' }); this.projCreateFrom(c.key); } })),
      canVersion: !!this.projActive(),
      onOpen: this.builderOpen,
    };
  },
  // T-61-14: open on the Gantt tab; Undo (10 s) removes the project or version and returns to the previous screen.
  async builderOpen(res, mode, lang) {
    const a = this.projActive(), prevTab = this.state.tab, prevDs = this.state.datasetKey;
    const r = await openBuilt(this.projApi, res, mode, { cutoffId: a && a.cutoff.id, today: new Date().toISOString().slice(0, 10) });
    const rows = await this.projLoad();
    if (!(await this.projOpen(rows.find(p => p.id === r.projectId), r.cutoffId))) throw new Error(this.state.projUi.error || 'Open failed');
    this.setState(s => ({ tab: 'gantt', tour: -1, gantt: { ...(s.gantt || {}), view: 'act' } }));
    this._undo = { label: 'AI build', run: async () => {
      await r.undo();
      const back = await this.projLoad();
      const prev = a && back.find(p => p.id === a.project.id);
      if (prev) await this.projOpen(prev, a.cutoff.id);
      else { this._custom = null; this.setState({ customName: null, customKind: null }); this.initDataset(prevDs === 'custom' ? 'construction' : prevDs, false); }
      this.setState({ tab: prevTab });
    } };
    this.toastUndo(trIn(lang, 'builder.opened', { name: res.project.name }), 10000);
  },
  async projFromImport(kind, name, project, meta) {
    const c = this._custom;
    const base = String(name).replace(/\.[^.]*$/, '');
    const day0 = meta && meta.day0 && /^\d{4}-\d{2}-\d{2}/.test(String(meta.day0)) ? String(meta.day0).slice(0, 10) : null;
    try {
      const p = await this.projApi.createProject({ project, code: base, name: project.name && project.name !== name ? project.name : base, industry: kind + ' import', startDate: day0 });
      if (this._custom === c) { c.proj = { id: p.id, cutoffId: p.cutoffs[0].id, code: p.code, label: p.cutoffs[0].label }; this.projApi.setSession(p.id, p.cutoffs[0].id); }
      this.projKeepP6Model(p.cutoffs[0].id, c);
      this.projUiSet({ new: false });
      await this.projLoad();
    } catch (err) { this.projErr(err); }
  },
  // T-18-04: a P6 source keeps its minute calendars and scheduling options on the version (projects/p6schedule.js).
  projKeepP6Model(cid, c) {
    if (c && c.xer) try { saveScheduleModel(this.projApi, cid, c.xer); } catch { /* not a readable P6 file: the day grid stays */ }
  },
  // Imported file (XER, P6 / MS Project XML, …) saved as the next version of an existing project (T-21-11).
  async projVersionFromImport(cid, project, meta) {
    const c = this._custom;
    const day0 = meta && meta.day0 && /^\d{4}-\d{2}-\d{2}/.test(String(meta.day0)) ? String(meta.day0).slice(0, 10) : null;
    try {
      const v = await this.projApi.saveVersion(cid, { project, startDate: day0 });
      this.projKeepP6Model(v.id, c);
      const p = (await this.projLoad()).find(r => r.id === v.project_id);
      if (this._custom === c && p) { c.proj = { id: p.id, cutoffId: v.id, code: p.code, label: v.label }; this.projApi.setSession(p.id, v.id); }
      if (p) this.pushUpdate('version', 'Saved ' + p.code + ' · ' + v.label, 'imported · ' + v.activity_count + ' activities');
    } catch (err) { this.projErr(err); }
  },
  async projDuplicate(p) {
    try { const d = await this.projApi.duplicateProject(p.id); await this.projLoad(); this.projGo(d); } catch (err) { this.projErr(err); }
  },
  async projConfirmDelete(p, code) {
    try {
      await this.projApi.deleteProject(p.id, code);
      this.projUiSet({ deleteFor: null });
      if (this._custom && this._custom.proj && this._custom.proj.id === p.id) {
        this._custom = null;
        this.setState({ customName: null, customKind: null });
        this.initDataset('construction', false);
      }
      await this.projLoad();
    } catch (err) { this.projErr(err); }
  },
  // Save version: the open version snapshots the working schedule (edits, start date); any other row clones its stored payload.
  async projSaveVersion(cutoffId) {
    try {
      const a = this.projActive();
      const isOpen = !!a && a.cutoff.id === cutoffId;
      const c = await this.projApi.saveVersion(cutoffId, isOpen ? { project: this.project, startDate: this.state.startDate } : {});
      if (isOpen) {
        this._custom.project = (await this.projApi.loadVersion(c.id)).project;
        Object.assign(this._custom.proj, { cutoffId: c.id, label: c.label });
        this.projApi.setSession(a.project.id, c.id);
        this.pushUpdate('version', 'Saved ' + a.project.code + ' · ' + c.label, 'data date ' + c.cutoff_date + ' · ' + c.activity_count + ' activities');
      }
      await this.projLoad();
      return c;
    } catch (err) { this.projErr(err); return null; }
  },
  async projPatchCutoff(cid, body, closeProps) {
    try {
      const c = await this.projApi.patchCutoff(cid, body);
      if (this._custom && this._custom.proj && this._custom.proj.cutoffId === cid) this._custom.proj.label = c.label;
      await this.projLoad();
      if (closeProps) this.projUiSet({ props: false });
    } catch (err) { this.projErr(err); }
  },
  async projSaveNavMeta(pid, projBody, cid, notes) {
    try {
      if (projBody) {
        const p = await this.projApi.patchProject(pid, projBody);
        if (this._custom && this._custom.proj && this._custom.proj.id === pid) this._custom.proj.code = p.code;
      }
      if (notes !== null) await this.projApi.patchCutoff(cid, { notes });
      if (projBody || notes !== null) await this.projLoad();
    } catch (err) { this.projErr(err); }
  },
  onProjEsc(e) {
    if (e.key !== 'Escape') return;
    if (this.state.menu || this.state.exportOpen || this.state.twOpen) { this.setState({ menu: null, exportOpen: false, twOpen: false }); return; }
    const u = this.state.projUi;
    const top = u.deleteFor ? { deleteFor: null } : u.tourFor ? { tourFor: null } : u.props ? { props: false } : u.new ? { new: false } : u.nav ? { nav: false } : null;
    if (top) this.projUiSet(top);
  },
  projVals() {
    const u = this.state.projUi, a = this.projActive();
    return {
      rows: this.state.projRows, error: u.error,
      activeId: a ? a.project.id : null, activeProject: a ? a.project : null, activeCutoff: a ? a.cutoff : null,
      navOpen: u.nav, newOpen: u.new, propsOpen: u.props, tourFor: u.tourFor, deleteFor: u.deleteFor,
      setNav: (b) => this.projUiSet({ nav: b }), setNew: (b) => this.projUiSet({ new: b }), setProps: (b) => this.projUiSet({ props: b }),
      open: this.projGo, requestOpen: this.projRequestOpen, createFrom: this.projCreateFrom, openLibraryFile: this.projOpenLibraryFile, onTour: this.projOnTour,
      duplicate: this.projDuplicate, askDelete: (p) => this.projUiSet({ deleteFor: p }), cancelDelete: () => this.projUiSet({ deleteFor: null }),
      confirmDelete: this.projConfirmDelete, saveVersion: this.projSaveVersion, exportXer: (cid, projectId) => this.openXerDialog(cid, projectId), patchCutoff: this.projPatchCutoff, saveNavMeta: this.projSaveNavMeta,
      importClick: () => { this._projTarget = null; if (this.projFileRef.current) this.projFileRef.current.click(); }, projFileRef: this.projFileRef,
      importVersionClick: (cid) => { this._projTarget = cid; if (this.projFileRef.current) this.projFileRef.current.click(); },
      onProjFile: (e) => { const f = e.target.files && e.target.files[0], cid = this._projTarget; this._projTarget = null; if (f) this.importFile(f, cid ? { toVersion: cid } : { toProject: true }); e.target.value = ''; },
    };
  },
};
