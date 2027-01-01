import { sessionMode, spiderProjectCode } from '../analysis/gantt/spiderView.ts';
// Projects workspace: the projects collection, open/leave, create, import as version, save version, the AI schedule builder hand-off. Mixed into App (T-08-01).
import { tr as trWs } from '../i18n/index.js';
import { CATALOG, isTutorial, latestCutoff, blankProject } from '../projects/store.ts';
import { openDemoProject, openBenchmark } from '../projects/demo.ts';
import { activeProvider, providerReady } from '../agent/models.js';
import { saveScheduleModel } from '../projects/p6schedule.ts';
import { saveSourceXer, loadSourceXer } from '../projects/sourceXer.ts';
import { saveSourceXlsx, loadSourceXlsx } from '../projects/sourceXlsx.ts';
import { readSchedule } from '../io/readSchedule.js';
import { findParent, idsOf, newSchedmateId } from '../projects/parentMatch.ts';
import { startTab, spiderOpt, lastTab } from '../util/userPrefs.ts';
import { logAudit, createAuditLog } from '../projects/auditLog.ts';
import { bestEffort } from '../util/safe.js';
import { saveRefusal } from '../workspace/logic/editions.js';
import { recordSpreadDays } from '../analysis/forensics/spread.ts';
import { validateProject, issueText } from '../engine/validate.ts';
import { getTabIsolationStore } from '../workspace/logic/tabIsolation.ts';

// 'yyyy-mm-dd' from an ISO date or date-time ('2025-02-03T08:00'), else null
const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);

export const projectActions = {
  projErr(err) { if (this.toastError) this.toastError(trWs('ws.act.failed_project'), { details: (err && err.message) || String(err) }); return (this.setState(s => ({ projUi: { ...s.projUi, error: (err && err.message) || String(err) } }))); },
  projUiSet(patch) { return (this.setState(s => ({ projUi: { ...s.projUi, error: '', ...patch } }))); },
  projLoad() {
    if (!this._redated) { this._redated = true; return this.projRedate().then(() => this.projLoad()); } // WF-T21: once per session, before the first read
    const rowsP = this.projApi.projects();
    const foldP = this.projApi.folders ? this.projApi.folders().catch((err) => { this.projErr(err); return []; }) : Promise.resolve([]);
    return Promise.all([rowsP, foldP]).then(([rows, folders]) => { this.setState({ projRows: rows, projFolders: folders }); return rows; });
  },
  // WF-T21 · a first version an import stored under the save date (before WF-T04) is re-dated by its data date, once (projects/redate.js);
  // the evidence is the audit row the import wrote. Says what changed; a failure leaves the dates as they are.
  async projRedate() {
    if (!this.projApi.redateImports) return [];
    try {
      const fx = await this.projApi.redateImports(this.projAuditRows ? this.projAuditRows() : createAuditLog().list());
      const rows = fx.length ? await this.projApi.projects() : [];
      for (const f of fx) { const p = rows.find(r => r.id === f.projectId), c = p && p.cutoffs.find(x => x.id === f.cid); if (p && c) this.pushUpdate('version', trWs('ws.wfver.redated_title', { code: p.code, v: c.label }), trWs('ws.wfver.redated_detail', { from: f.from, to: f.to })); }
      return fx;
    } catch (e) { bestEffort('projects: the one-time re-date of imported first versions did not run')(e); return []; }
  },
  async projFolderAct(fn) {
    try { const r = await fn(); await this.projLoad(); this.projUiSet({}); return r; }
    catch (err) { this.projErr(err); throw err; }
  },
  projActive() {
    const c = this._custom && this._custom.proj;
    if (!c || this.state.datasetKey !== 'custom') return null;
    const project = this.state.projRows.find(p => p.id === c.id);
    const cutoff = project && project.cutoffs.find(x => x.id === c.cutoffId);
    return cutoff ? { project, cutoff } : null;
  },
  // The page's start schedule (owner 2026-11-09): an empty plan held in memory, not saved, so nothing is added to Projects until a file
  // is dropped or a project opened. Same shape as a new project (projects/store.js blankProject).
  startBlank(firstLoad) {
    const p = blankProject(this.E);
    this.setCustom('PRJ', p.name, p, {});
    this.setState({ customName: p.name, customKind: 'PRJ' });
    this.initDataset('custom', !!firstLoad);
  },
  // Reopen the last session's project (startup, or Continue in the "Continue from ...?" prompt); Projects home gives way to the dashboard.
  projResume(p, cutoffId) {
    this.setState({ resumeAsk: null });
    return this.projOpen(p, cutoffId).then(ok => { if (ok) this.setState(st => (st.tab === 'projects' ? { tab: 'dash' } : null)); return ok; });
  },
  async projOpen(p, cutoffId) {
    const prevCustom = this._custom;
    try {
      const cutoff = p.cutoffs.find(c => c.id === cutoffId) || latestCutoff(p);
      if (!cutoff) throw new Error(p.code + ' has no version');
      const { project, startDate } = await this.projApi.loadVersion(cutoff.id);
      if (p.name) project.name = p.name; // the library row owns the name (Project properties, Save as); a version's stored copy keeps its old one
      this.setCustom('PRJ', project.name, project, {});
      this._custom.proj = { id: p.id, cutoffId: cutoff.id, code: p.code, label: cutoff.label };
      // the file this version was imported from, kept with it: Assurance · Parity reads it again after a reload
      const src = loadSourceXer(this.projApi, cutoff.id);
      if (src && src.xer) this._custom.xer = src.xer;
      // XLG-238: a vessel workbook kept with the version gives back the workbook layout (Excel sync, workbook view, write-back); the stored activities stay
      const book = loadSourceXlsx(this.projApi, cutoff.id);
      if (book) {
        try {
          const read = readSchedule(book.buf, book.name, { sheet: book.sheet, linkAcrossVessels: book.linked });
          if (read.meta && read.meta.layout) this.setCustom('XLSX', book.name, project, read.meta, book.buf);
        } catch { /* the workbook no longer reads: the version opens as a plain project */ }
        this._custom.proj = { id: p.id, cutoffId: cutoff.id, code: p.code, label: cutoff.label };
      }
      this.setState(s => ({ customName: project.name, customKind: 'PRJ', importError: '', startDate: startDate || s.startDate, projUi: { ...s.projUi, error: '' } }));
      this.initDataset('custom', false);
      const mode = sessionMode(this);
      if (mode === '') this.gtApplyLayout(''); else if (mode) this.gtApplyMode(mode,true);
      const found = this.project && validateProject(this.project, { cpm: this.baseline }); // D2: a saved version with invalid values opens, and says so
      if (found && !found.ok && this.toastUndo) this.toastUndo('Opened with problems: ' + issueText(found.errors, 3, found.nErrors), 12000);
      this.projApi.setSession(p.id, cutoff.id);
      getTabIsolationStore().setActiveProject({ projectId: p.id, projectCode: p.code, cutoffId: cutoff.id, versionLabel: cutoff.label });
      if (this.histCheckRecovery) this.histCheckRecovery(); // crash recovery offer for this version (state/history.js, F05)
      return true;
    } catch (err) { this._custom = prevCustom; this.projErr(err); return false; }
  },
  // Open and leave the Projects home for the schedule views.
  // Unsaved edits of the open version raise the Save / Discard / Cancel prompt first (F02, state/wsWindows.js wsGuard); a cancel resolves false.
  projGo(p, cutoffId) { return this.wsGuard(() => this.projOpen(p, cutoffId).then(ok => { if (ok && this.state.tab === 'projects') this.setState({ tab: (spiderOpt('openProjects', false) ? 'projects' : spiderOpt('openLastWindow', false) && p && lastTab(p.id)) || startTab(), tour: -1 }); return ok; })); },
  projRequestOpen(p) { return (isTutorial(p) ? this.projUiSet({ tourFor: p }) : this.projGo(p)); },
  // A clone / new project replaces the open one: ask about unsaved edits before anything is created (F02).
  projCreateFrom(key) { return this.wsGuard(() => this.projCreateFromNow(key)); },
  async projCreateFromNow(key) {
    try {
      const p = await this.projApi.createProject({ from_template: key });
      await this.projLoad();
      this.projUiSet({ new: false, nav: false, tourFor: key === 'blank' ? null : p });
      if (key === 'blank') this.projGo(p);
    } catch (err) { this.projErr(err); }
  },
  // Development shelf (projects/devFolder.js): a stored project from a built reference schedule, not opened → the new row or null.
  async projCreateDev({ project, startDate, name, code, notes, versions = [] }) {
    const iso = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : undefined;
    try {
      const p = await this.projApi.createProject({ project, name, code, notes, industry: 'Skedy scenario', startDate: iso(startDate) });
      // more versions (the road's cut-offs): v1 stays the baseline, each next one a week later
      let c = p.cutoffs[0], at = new Date(c.cutoff_date + 'T00:00:00Z');
      for (const v of versions) { at = new Date(at.getTime() + 7 * 864e5); c = await this.projApi.saveVersion(c.id, { project: v.project, startDate: iso(v.startDate), cutoff_date: at.toISOString().slice(0, 10) }); }
      await this.projLoad();
      return p;
    } catch (err) { this.projErr(err); return null; }
  },
  // Save of the built-in Riverside demo on screen: a My project of the schedule as it is now, edits included (a template clone would drop them).
  async projSaveDemo() {
    try {
      const created = await this.projApi.createProject({ from_template: 'demo-riv', project: this.project, startDate: /^\d{4}-\d{2}-\d{2}$/.test(this.state.startDate || '') ? this.state.startDate : undefined });
      this.projUiSet({ new: false });
      await this.projLoad();
      return created;
    } catch (err) { this.projErr(err); }
  },
  // Project folders shelf: stream the file from its folder (library.mjs) and import it in place;
  // toProject also saves a My-projects copy, like Import.
  async projOpenLibraryFile(f, toProject) {
    try {
      // A folder picked in the browser (static build) carries its File; a demo file has its url (DemoFolders.jsx); the dev server streams the rest.
      const r = f.file ? null : await fetch(f.url || '/api/library/file?' + new URLSearchParams({ root: f.root, rel: f.rel }));
      if (r && !r.ok) throw new Error(f.name + ': ' + (await r.text() || r.status));
      const err = await this.importFile(f.file ? new File([f.file], f.name) : new File([await r.blob()], f.name), { toProject, privateFolder: f.privateFolder, trainingDemo: f.trainingDemo === true, ...(f.login ? { sprjLogin: f.login } : {}) });
      if (err) throw new Error(err);
    } catch (err) { this.projErr(err); }
  },
  async projOnTour(mode) {
    const p = this.state.projUi.tourFor;
    this.projUiSet({ tourFor: null });
    if (!p || !(await this.wsGuard(() => this.projOpen(p)))) return;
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
    const { openBuilt, trIn } = await import('../agent/scheduleBuilder.js'); // the builder and its two language tables load with it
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
  // A file imported into the library: first the parent proposal (activity-ID overlap with the library's latest
  // versions, PRD US-EN01), then either a new revision of that project (no slot) or a new project (a slot).
  async projFromImport(kind, name, project, meta) {
    const c = this._custom;
    let match = null;
    try {
      const st = this.projApi.planStatus ? this.projApi.planStatus() : null;
      match = this.state.projUi.parentFor ? null : await findParent({ ids: idsOf(project), rows: this.state.projRows, loadVersion: (cid) => this.projApi.loadVersion(cid), readOnlyIds: st ? st.readOnlyIds : [] });
    } catch { match = null; } // no proposal is no reason to refuse the import
    if (!match) return this.projCreateImported(kind, name, project, meta, c);
    this._parentPending = { kind, name, project, meta, c, match };
    this.projUiSet({ parentFor: { name, code: match.project.code, projectName: match.project.name, next: match.next, shared: match.shared, total: match.total, ratio: match.ratio, blocked: match.blocked } });
  },
  // The prompt's answer: 'attach' = Update N of the proposed project, 'new' = a project of its own, anything else = keep the file open, unsaved.
  async projParentChoose(choice) {
    const f = this._parentPending, after = this._afterParent; this._parentPending = null; this._afterParent = null;
    this.projUiSet({ parentFor: null });
    const r = !f ? null : choice === 'new' ? await this.projCreateImported(f.kind, f.name, f.project, f.meta, f.c)
      : choice === 'attach' && !f.match.blocked ? await this.projVersionFromImport(f.match.cutoff.id, f.project, f.meta, f.c) : null;
    if (after) after(); // WF-T01: the question Home's Send held while the prompt was open
    return r || undefined;
  },
  // WF-T01: Home's Send asks once the import is filed: at once, or after the parent prompt is answered (Attach / New / Keep open)
  async projAfterFiling(fn) {
    if (this._filing) await this._filing;
    if (this.state.projUi.parentFor) this._afterParent = fn; else fn();
  },
  async projCreateImported(kind, name, project, meta, c) {
    const base = String(name).replace(/\.[^.]*$/, '');
    const day0 = isoDay(meta && meta.day0), dd = isoDay(meta && meta.dataDate);
    try {
      // schedmateId: this project is known by its own ID from now on, never by proj_short_name (it changes every month)
      // WF-T04: the first version is dated by the file's data date (not today), so a later file attached as Update 2 sorts after it
      const title = (project.wbsRootName && project.wbsRootName.trim()) || (project.name && project.name !== name ? project.name : base);
      const p = await this.projApi.createProject({ project, code: spiderProjectCode(project, base), name: title, industry: kind + ' import', startDate: day0, schedmateId: newSchedmateId(), ...(dd ? { cutoff_date: dd } : {}) });
      if (this._custom === c) { c.proj = { id: p.id, cutoffId: p.cutoffs[0].id, code: p.code, label: p.cutoffs[0].label }; this.projApi.setSession(p.id, p.cutoffs[0].id); getTabIsolationStore().setActiveProject({ projectId: p.id, projectCode: p.code, cutoffId: p.cutoffs[0].id, versionLabel: p.cutoffs[0].label }); if (this.agentSessionRetag) this.agentSessionRetag('custom'); }
      this.projKeepP6Model(p.cutoffs[0].id, c, project, p.cutoffs[0].label);
      logAudit('save', { project: p.code, version: p.cutoffs[0].label, subject: name, message: 'new project from ' + kind + ' import', kind, activities: project.activities.length });
      this.projUiSet({ new: false });
      await this.projLoad();
      return p;
    } catch (err) { this.projErr(err); return null; }
  },
  // T-18-04: a P6 source keeps its minute calendars and scheduling options on the version (projects/p6schedule.js),
  // and the file itself (projects/sourceXer.js, size-guarded) so parity survives a reload.
  projKeepP6Model(cid, c, project, label) {
    // an XLSX vessel Gantt also keeps its marine spread days on the version (analysis/forensics/spread.js); null for any other import
    if (c && c.kind === 'XLSX' && project) { try { recordSpreadDays(this.projApi, cid, project, c.meta, label); } catch { /* the spread is optional */ } }
    if (c && c.kind === 'XLSX' && c.raw && c.meta && c.meta.layout) saveSourceXlsx(this.projApi, cid, c.raw, { name: c.name, sheet: c.meta.sheetName, linked: c.meta.linked });
    if (!c || !c.xer) return;
    try { saveScheduleModel(this.projApi, cid, c.xer); } catch { /* not a readable P6 file: the day grid stays */ }
    const r = saveSourceXer(this.projApi, cid, c.xer, { name: c.name, meta: c.meta });
    if (r.saved !== 'xer' && this.pushUpdate) this.pushUpdate('import', 'Source file not kept in full', (r.saved === 'dates' ? 'only its P6 dates were kept: ' : 'nothing was kept: ') + (r.reason || ''));
  },
  // Imported file (XER, P6 / MS Project XML, …) saved as the next version of an existing project (T-21-11).
  // The version takes the file's data date when no other version has it, else the next period.
  async projVersionFromImport(cid, project, meta, c0) {
    const c = c0 === undefined ? this._custom : c0; // null: a file that is not the open schedule
    const day0 = isoDay(meta && meta.day0), dd = isoDay(meta && meta.dataDate);
    try {
      const owner = this.state.projRows.find(r => r.cutoffs.some(x => x.id === cid));
      const free = dd && owner && !owner.cutoffs.some(x => x.cutoff_date === dd);
      const v = await this.projApi.saveVersion(cid, { project, startDate: day0, ...(free ? { cutoff_date: dd } : {}) });
      this.projKeepP6Model(v.id, c, project, v.label);
      const p = (await this.projLoad()).find(r => r.id === v.project_id);
      if (c && this._custom === c && p) { const was = this.agentSessionRetag ? this.agentProjectTag().project : ''; c.proj = { id: p.id, cutoffId: v.id, code: p.code, label: v.label }; this.projApi.setSession(p.id, v.id); getTabIsolationStore().setActiveProject({ projectId: p.id, projectCode: p.code, cutoffId: v.id, versionLabel: v.label }); if (was === 'custom') this.agentSessionRetag('custom'); }
      if (p) { this.pushUpdate('version', 'Saved ' + p.code + ' · ' + v.label, 'imported · ' + v.activity_count + ' activities'); logAudit('save', { project: p.code, version: v.label, subject: c && c.name, message: 'imported as ' + v.label, activities: v.activity_count }); }
      return v;
    } catch (err) { this.projErr(err); return null; }
  },
  // WF-T04 · the open schedule as an import: its file meta with the data date it has now (the file's, else the open data day)
  projOpenMeta() {
    const c = this._custom || {}, m = c.meta || {};
    return { ...m, day0: isoDay(this.state.startDate) || m.day0, dataDate: isoDay(m.dataDate) || this.projOpenDataIso() };
  },
  // the open schedule's data date as 'yyyy-mm-dd' (day 0 + data day), or null when it has none
  projOpenDataIso() {
    const p = this.project;
    return p && p.dataDate > 0 && this.startUTC ? new Date(this.startUTC() + p.dataDate * 86400000).toISOString().slice(0, 10) : null;
  },
  // WF-T04 · Save version for whatever is open (Ctrl+S, the forensic screens): a stored version gets its next version; an unsaved
  // schedule (a Home import, a file opened) is filed as a project dated by its data date, or offered as Update N of the library
  // project it matches (the parent prompt). An empty start plan is not stored. → the saved version, the new project, or null.
  async projSaveOpen() {
    const a = this.projActive();
    if (a) return this.projSaveVersion(a.cutoff.id);
    const c = this._custom, p = this.project;
    if (!c || !p || !(p.activities || []).length) { this.toastUndo(trWs('ws.wfver.nothing_to_save')); return null; }
    const row = await this.projFromImport(c.kind || 'file', c.name || p.name || 'Schedule', p, this.projOpenMeta());
    if (row && row.cutoffs) this.toastUndo(trWs('ws.wfver.saved_new', { code: row.code, v: row.cutoffs[0].label, d: row.cutoffs[0].cutoff_date }));
    return row || null;
  },
  // WF-T04 · for the chat: the library project the open schedule (or `project`) is a later update of, by activity-ID overlap
  // (projects/parentMatch.js) → { projectId, code, name, next: 'Update N', shared, total, ratio, blocked } or null.
  async projUpdateMatch(project = this.project) {
    if (!project || !(project.activities || []).length) return null;
    const st = this.projApi.planStatus ? this.projApi.planStatus() : null;
    const m = await findParent({ ids: idsOf(project), rows: this.state.projRows, loadVersion: (cid) => this.projApi.loadVersion(cid), readOnlyIds: st ? st.readOnlyIds : [] });
    return m ? { projectId: m.project.id, code: m.project.code, name: m.project.name, next: m.next, shared: m.shared, total: m.total, ratio: m.ratio, blocked: m.blocked } : null;
  },
  // WF-T04 · "Add as Update N of <project>" (the chat asked first, so no prompt): the open schedule, or src = { project, meta },
  // saved as the next version of that project, dated by its data date. → the new version, or null (projErr says why).
  async projAddAsUpdate(projectId, src) {
    const row = this.state.projRows.find(r => r.id === projectId), last = row && latestCutoff(row);
    if (!last) { this.projErr(new Error(trWs('ws.wfver.no_project', { id: projectId }))); return null; }
    return src ? this.projVersionFromImport(last.id, src.project, src.meta, null) : this.projVersionFromImport(last.id, this.project, this.projOpenMeta(), this._custom);
  },
  // WF-T04 · "Import a version file…" on the forensic screens: pick the next update of the open project. The file picker opens at once
  // (it needs the click); onProjFile then saves an unsaved open schedule as a project first and imports the file as its next version.
  projImportNextClick() { this._projTarget = 'next'; if (this.projFileRef && this.projFileRef.current) this.projFileRef.current.click(); },
  async projImportNext(f) {
    const a = this.projActive(), c = this._custom;
    let cid = a ? a.cutoff.id : null;
    if (!cid && c && this.project && (this.project.activities || []).length) {
      const p = await this.projCreateImported(c.kind || 'file', c.name || this.project.name || 'Schedule', this.project, this.projOpenMeta(), c);
      cid = p ? p.cutoffs[0].id : null;
    }
    return this.importFile(f, cid ? { toVersion: cid } : { toProject: true });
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
    if (this._savingVersion) return null;
    this._savingVersion = true;
    try {
      const autoId = this.histAutoId ? this.histAutoId() : null;
      const a = this.projActive();
      const isOpen = !!a && a.cutoff.id === cutoffId;
      const why = saveRefusal(isOpen ? this.project : null);
      if (why) { this.toastUndo(why); return null; }
      this.toastUndo('Saving version…', 60000);
      const c = isOpen && this.projApi.saveInPlace
        ? await this.projApi.saveInPlace(cutoffId, { project: this.project, startDate: this.state.startDate })
        : await this.projApi.saveVersion(cutoffId, isOpen ? { project: this.project, startDate: this.state.startDate } : {});
      if (isOpen) {
        this._custom.project = (await this.projApi.loadVersion(c.id)).project;
        Object.assign(this._custom.proj, { cutoffId: c.id, label: c.label });
        this._wsClean = { cutoffId: c.id, rev: this.state.editRev };
        this.projApi.setSession(a.project.id, c.id);
        getTabIsolationStore().setActiveProject({ projectId: a.project.id, projectCode: a.project.code, cutoffId: c.id, versionLabel: c.label });
        this.pushUpdate('version', 'Saved ' + a.project.code + ' · ' + c.label, 'data date ' + c.cutoff_date + ' · ' + c.activity_count + ' activities');
      }
      await this.projLoad();
      if (this.histSaved) await this.histSaved(c, isOpen, autoId);
      if (isOpen && this.wsHook) this.wsHook('project.saved', { id: c.id });
      this.toastUndo('Saved ' + c.label + ' · data date ' + c.cutoff_date);
      return c;
    } catch (err) { this.projErr(err); return null; } finally { this._savingVersion = false; }
  },
  async projNewUpdate(cutoffId, opts = {}) {
    if (this._savingVersion) return null;
    this._savingVersion = true;
    try {
      const autoId = this.histAutoId ? this.histAutoId() : null;
      const a = this.projActive();
      const isOpen = !!a && a.cutoff.id === cutoffId;
      const why = saveRefusal(isOpen ? this.project : null);
      if (why) { this.toastUndo(why); return null; }
      this.toastUndo('Creating update…', 60000);
      const dd = !opts.cutoff_date && isOpen ? this.projOpenDataIso() : null;
      const free = dd && !(a.project.cutoffs || []).some(x => x.cutoff_date === dd);
      const body = {
        ...(isOpen ? { project: this.project, startDate: this.state.startDate } : {}),
        ...(opts.cutoff_date ? { cutoff_date: opts.cutoff_date } : free ? { cutoff_date: dd } : {}),
        ...(opts.label ? { label: opts.label } : {}),
        ...(opts.notes != null ? { notes: opts.notes } : {}),
      };
      const c = await this.projApi.saveVersion(cutoffId, body);
      if (isOpen) {
        this._custom.project = (await this.projApi.loadVersion(c.id)).project;
        Object.assign(this._custom.proj, { cutoffId: c.id, label: c.label });
        this.projApi.setSession(a.project.id, c.id);
        getTabIsolationStore().setActiveProject({ projectId: a.project.id, projectCode: a.project.code, cutoffId: c.id, versionLabel: c.label });
        this.pushUpdate('version', 'Created ' + a.project.code + ' · ' + c.label, 'data date ' + c.cutoff_date + ' · ' + c.activity_count + ' activities');
      }
      this.projUiSet({ newUpdateFor: null, error: null });
      await this.projLoad();
      if (this.histSaved) await this.histSaved(c, isOpen, autoId);
      if (isOpen && this.wsHook) this.wsHook('project.saved', { id: c.id });
      this.toastUndo('Created ' + c.label + ' · data date ' + c.cutoff_date);
      return c;
    } catch (err) { this.projErr(err); return null; } finally { this._savingVersion = false; }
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
    const top = u.deleteFor ? { deleteFor: null } : u.newUpdateFor ? { newUpdateFor: null } : u.parentFor ? { parentFor: null } : u.tourFor ? { tourFor: null } : u.props ? { props: false } : u.new ? { new: false } : u.nav ? { nav: false } : null;
    if (top) this.projUiSet(top);
  },
  projVals() {
    const u = this.state.projUi, a = this.projActive();
    return {
      rows: this.state.projRows, folders: this.state.projFolders || [], error: u.error, calc: a ? this.spiderVals(this.state) : null, // the calculation profile of the open version (state/spider.js)
      store: this.projApi, createDev: this.projCreateDev, // records for the Development shelf and the update cycle
      activeId: a ? a.project.id : null, activeProject: a ? a.project : null, activeCutoff: a ? a.cutoff : null,
      // UX-11: the schedule on screen, saved or not (the demo opened on first visit is not a stored row)
      current: this.state.ready && this.project ? { name: this.project.name || this.state.customName || '', n: (this.project.activities || []).length, start: this.state.startDate || '', code: a ? a.project.code : null } : null,
      goGantt: () => this.setState({ tab: 'gantt', tour: -1 }),
      // an unsaved import is stored as a new My project (same path as Import); the built-in Riverside demo as a stored copy of its catalog entry
      saveCurrent: a ? null : this._custom ? () => this.projCreateImported(this.state.customKind || 'file', this.state.customName || this.project.name || 'Schedule', this.project, this.projOpenMeta(), this._custom)
        : this.state.datasetKey === 'construction' ? () => this.projSaveDemo() : null,
      navOpen: u.nav, newOpen: u.new, propsOpen: u.props, tourFor: u.tourFor, deleteFor: u.deleteFor, newUpdateFor: u.newUpdateFor || null, parentFor: u.parentFor || null, chooseParent: this.projParentChoose,
      demoLoading: u.demoLoading || null, openDemo: () => openDemoProject(this), openBenchmark: () => openBenchmark(this), openSample: () => this.simpleSampleOpen(),
      setNav: (b) => this.projUiSet({ nav: b }), setNew: (b) => this.projUiSet({ new: b }), setProps: (b) => this.projUiSet({ props: b }),
      open: this.projGo, requestOpen: this.projRequestOpen, createFrom: this.projCreateFrom, openLibraryFile: this.projOpenLibraryFile, onError: this.projErr, onTour: this.projOnTour,
      duplicate: this.projDuplicate, askDelete: (p) => this.projUiSet({ deleteFor: p }), cancelDelete: () => this.projUiSet({ deleteFor: null }),
      askNewUpdate: (p, c) => this.projUiSet({ newUpdateFor: { project: p, cutoff: c }, error: null }), cancelNewUpdate: () => this.projUiSet({ newUpdateFor: null, error: null }), newUpdate: this.projNewUpdate,
      createFolder: (name) => this.projFolderAct(() => this.projApi.createFolder({ name })),
      renameFolder: (id, name) => this.projFolderAct(() => this.projApi.renameFolder(id, name)),
      deleteFolder: (id) => this.projFolderAct(() => this.projApi.deleteFolder(id)),
      moveProject: (id, folderId) => this.projFolderAct(() => this.projApi.moveProject(id, folderId)),
      shareFolder: (id, grant) => this.projFolderAct(() => this.projApi.shareFolder(id, grant)),
      confirmDelete: this.projConfirmDelete, saveVersion: this.projSaveVersion, exportXer: (cid, projectId) => this.openXerDialog(cid, projectId), patchCutoff: this.projPatchCutoff, saveNavMeta: this.projSaveNavMeta,
      newSchedule: () => this.wsOpen && this.wsOpen('F190'),
      importClick: () => { this._projTarget = null; if (this.projFileRef.current) this.projFileRef.current.click(); }, projFileRef: this.projFileRef,
      importVersionClick: (cid) => { this._projTarget = cid; if (this.projFileRef.current) this.projFileRef.current.click(); },
      onProjFile: (e) => { const f = e.target.files && e.target.files[0], cid = this._projTarget; this._projTarget = null; if (f) { if (cid === 'next') this.projImportNext(f); else this.importFile(f, cid ? { toVersion: cid } : { toProject: true }); } e.target.value = ''; },
    };
  },
};
