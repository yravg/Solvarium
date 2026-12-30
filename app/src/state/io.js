// Import (.sm / .xer / P6 and MS Project XML / Spider / Excel) and every export of the open schedule. Mixed into App (T-08-01).
import { jobs as wsJobs } from '../workspace/shell/jobStore.ts';
import { fileLocalView } from '../analysis/gantt/spiderView.ts';
import { tr as trWs } from '../i18n/index.js';
import { writeBackXER, markSoftLinks, parseXER, xerWithDataDate } from '../io/xer.js';
import { exportVersionXER, exportVersionP6XML, exportVersionMSP, roundTripCheck, xerToP6XML } from '../io/xerExport.ts';
import { planFor, applyPlan } from '../io/xerPlan.ts';
import { preExportDcma } from '../analysis/quality/preExport.ts';
import { writeMSPXML } from '../io/mspxml.ts';
import * as fflate from 'fflate';
import { activeProvider, providerReady } from '../agent/models.js';
import { SHIPPED_TEMPLATES } from '../io/shippedTemplates.ts';
import { aiMapWorkbook, loadLearned, saveLearned } from '../io/xlsxAiMap.js';
import { getAskSheet } from '../io/importPrefs.ts';
import { projectToGanttWorkbook, listWorkbookSheets } from '../io/xlsxGantt.js';
import { isUniversalXlsxWorkbook } from '../io/xlsxUniversal.js';
import { sizeProblem } from '../io/uploadGuard.js';
import { planBatch, compareEntry } from '../workspace/logic/homeDrop.js';
import { offlineIndexHtml } from '../io/offlineHtml.ts';
import { projectToSpiderJSON, projectToSpiderTabText, setSpiderDataDate } from '../io/spider.js';
import { tickOnboarding } from '../onboarding/checklist.js';
import { trialExpired } from '../projects/role.ts';
import { logAudit } from '../projects/auditLog.ts';
import { tr } from '../i18n/index.js';
import { readSchedule, completeRead, localToday } from '../io/readSchedule.js';
import { extractTabularSource, analyzeTabularGrid, buildTabularProject } from '../io/tabularImport.ts';
import { isSprj, sprjAccess } from '../io/sprj.js';
import { IMPORT_CODES, isImportError } from '../io/importError.ts';
import { bestEffort } from '../util/safe.js';
import { validateProject, issueLines } from '../engine/validate.ts';
import { engineApi } from '../engine/engineApi.js';
import { downloadFile } from '../util/download.ts';
import { normalizeWarnings, buildSkippedAndChanged, buildImportLogText, buildImportErrorSummary } from '../io/importSummary.ts';
import { attachRecordedDates } from '../views/calcProfileTypes.ts';

export function importedProjectName(project, meta, filename) {
  const root = String((project && project.wbsRootName) || '').trim();
  if (root) return root;
  const pName = String((project && project.name) || '').trim();
  if (pName && pName !== filename) return pName;
  return String(filename || '').replace(/\.[^.]*$/, '').trim() || 'Imported project';
}

async function withExportBaseline(E, projApi, projRows, cid, report) {
  const project = report && report.project;
  if (!project || !projApi || (project.activities || []).some(a => a.blStart != null || a.blFinish != null)) return project;
  const rows = Array.isArray(projRows) && projRows.length ? projRows : await projApi.projects();
  const p = rows.find(x => (x.cutoffs || []).some(c => c.id === cid));
  const cur = p && p.cutoffs.find(c => c.id === cid);
  const bref = project.ext && project.ext.F23 && project.ext.F23.baseline;
  const bc = p && bref && bref.version && (!bref.code || bref.code === p.code) ? p.cutoffs.find(x => String(x.ver) === String(bref.version) && x.id !== cid) : null;
  if (!bc) return project;
  const bv = await projApi.loadVersion(bc.id);
  const bcpm = bv && bv.project ? E.solveCPM(bv.project) : null;
  if (!bcpm || !bcpm.ok) return project;
  const curLoad = await projApi.loadVersion(cid);
  const curStart = (curLoad && curLoad.startDate) || (cur && cur.cutoff_date) || null;
  const blStartIso = bv.startDate || bc.cutoff_date || curStart;
  const off = curStart && blStartIso ? Math.round((Date.parse(blStartIso + 'T00:00:00Z') - Date.parse(curStart + 'T00:00:00Z')) / 86400000) : 0;
  return {
    ...project,
    activities: project.activities.map(a => (bcpm.ES[a.id] != null && bcpm.EF[a.id] != null ? { ...a, blStart: bcpm.ES[a.id] + off, blFinish: bcpm.EF[a.id] + off } : a)),
  };
}

export const ioActions = {
  // ---------- universal import (.sm / .xer / Spider .json / .xlsx|.xlsm) · export menu ----------
  // this._custom = { kind:'SM'|'XER'|'P6XML'|'MSPXML'|'SPJ'|'XLSX', name, project, meta, raw } — loadProject('custom') deep-clones project.
  setCustom(kind, name, project, meta, raw) {
    this._custom = { kind, name, project, meta: meta || {}, raw: raw || null };
    // legacy fields kept for code paths that only check "is there a custom dataset"
    this._customText = kind === 'SM' ? raw : '(custom)'; this._customName = name;
  },
  loadUploadedSM() {
    const takeSM = (t) => { try { this.E.parseSM(t); this.setCustom('SM', 'j12051_2.sm', this.E.buildFromSMText(t, 'j12051_2.sm'), { warnings: [] }, t); this.setState({ customName: 'j12051_2.sm', customKind: 'SM' }); } catch (e) { bestEffort('bundled j12051_2.sm did not parse')(e); } };
    // single-file builds (artifact export) carry the data inline
    const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
    if (emb && emb.sm) { takeSM(emb.sm); return; }
    fetch('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null)).then(t => { if (t && !this._custom) takeSM(t); }).catch(bestEffort('bundled j12051_2.sm: optional asset, the demo datasets stay'));
  },
  importSM(text, name, opts) {
    try { this.E.parseSM(text); } catch (err) { const msg = name + ': ' + err.message; this.setState({ importError: msg }); return msg; }
    const project = this.E.buildFromSMText(text, name);
    const load = () => this.finishImport('SM', name, project, { warnings: [] }, text, opts);
    if (opts && opts.preview) return void this.setState({ importError: '', importPreview: { kind: 'SM', name, project, meta: { warnings: [] }, file: new File([text], name), opts, load } });
    load();
  },
  // Detect the format from name + content, build the project, and load it. Returns the error text on failure.
  // The import runs as a job in the activity centre; a failure raises an error toast with Details and Retry (U11).
  // On Home (HOM-022, HOM-060) the read and a failure live in state.homeImport { phase: 'reading' | 'failed', name, size, message, file, opts }:
  // the composer shows them (views/HomeImport.jsx) and no toast is raised there; every other tab keeps the toast.
  // Home (drop + ask): the file is saved as a new schedule in the Projects store (toProject) and a workbook with no task table is kept as a chat
  // reference (asRef, workspace/logic/chatRefs.js) instead of failing.
  async importFile(file, opts) {
    const home = this.state.tab === 'home', name = file.name || '', size = file.size || 0;
    if (home) opts = { toProject: true, asRef: true, ...opts };
    const homeFail = (message) => this.setState({ homeImport: { phase: 'failed', name, size, message, file, opts } });
    if (trialExpired()) { const err = trWs('trial.reason_expired'); if (home) homeFail(err); else if (this.toastError) this.toastError(trWs('ws.act.failed_import', { name }), { details: err }); return err; } // T-15-03: read-only after the trial
    const jid = 'import:' + Date.now() + ':' + name;
    if (home) this.setState({ homeImport: { phase: 'reading', name, size } });
    wsJobs.start({ id: jid, kind: 'import', label: name });
    let err;
    try {
      if (engineApi.enabled() && !engineApi.isIoLoaded()) await engineApi.load();
      err = await this.importFileCore(file, opts);
    } finally { wsJobs.done(jid); }
    if (home) { if (err && typeof err === 'string') homeFail(err); else this.setState({ homeImport: null }); }
    else if (err && typeof err === 'string' && this.toastError) this.toastError(trWs('ws.act.failed_import', { name }), { details: err, retry: () => this.importFile(file, opts) });
    if (!home && err && typeof err === 'string' && engineApi.enabled() && engineApi.isIoLoaded()) {
      this.setState({ importSummary: buildImportErrorSummary(name, err, { size }), importPanel: true });
    }
    return err;
  },
  async importFileCore(file, opts) {
    const name = file.name || 'import';
    const t0 = performance.now();
    try {
      const big = sizeProblem(file.size || 0); // refuse before reading the bytes
      if (big) throw new Error(big);
      let buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      // WF-T02 on Home: a letter, minutes, e-mail or a progress return is not a schedule; it becomes a chat reference before any import step,
      // and a workbook with no task table skips the sheet question (it becomes a reference when no layout fits)
      const role = opts && opts.asRef ? (await import('../agent/fileRole.js')).fileRole(name, { bytes }) : null;
      if (role === 'document' || role === 'progress' || role === 'photo') return this.chatRefAdd(file);
      // several sheets in a workbook: ask which to import (Settings toggle), same for the AI import
      if (bytes[0] === 0x50 && bytes[1] === 0x4B && !(opts && (opts.sheet || opts.sheetAsked)) && role !== 'table-context' && getAskSheet() && !isUniversalXlsxWorkbook(buf)) {
        let sheets = []; try { sheets = listWorkbookSheets(buf); } catch (e) { bestEffort('sheet list unreadable: the reader reports the broken workbook')(e); }
        if (sheets.length > 1) return void this.setState({ sheetPick: { file, opts: opts || {}, sheets, ai: !!(opts && opts.ai) } });
      }
      // a .sprj with users (access restrictions): Spider's Login window first (views/SprjLogin.jsx)
      if (isSprj(bytes) && !(opts && opts.sprjLogin)) {
        let access = null; try { access = sprjAccess(bytes); } catch (e) { bestEffort('sprj access unreadable: the reader reports the broken file')(e); }
        if (access) return void this.setState({ sprjLogin: { file: new File([buf], file.name, { type: file.type, lastModified: file.lastModified }), opts: opts || {}, access } });
      }
      // the one reader dispatch (io/readSchedule.js); a workbook with no known layout comes back as ImportError NO_TASK_TABLE and the
      // configured model maps its columns (the planner confirms in the preview)
      let read;
      const origBuf = buf;
      try { read = readSchedule(buf, name, { sheet: opts && opts.sheet, linkAcrossVessels: !!(opts && opts.linkAcrossVessels), learnedTemplates: loadLearned(globalThis.localStorage, SHIPPED_TEMPLATES), projId: opts && opts.projId, listStart: opts && opts.listStart }); }
      catch (err) {
        if (!isImportError(err, IMPORT_CODES.NO_TASK_TABLE)) throw err;
        if (opts && opts.asRef) return this.chatRefAdd(file);
        if (opts && opts.preview) {
          let src = null;
          try { src = extractTabularSource(bytes, origBuf, name, { sheet: opts.sheet }); } catch (_) {}
          if (src && src.grid && src.grid.length >= 2) {
            const analysis = analyzeTabularGrid(src.grid, { today: localToday(), name, sheetName: src.sheetName, start: opts.listStart });
            if (analysis && (analysis.ok || analysis.needsMapping)) {
              const built = analysis.ok ? buildTabularProject(analysis, { today: localToday(), sheetName: src.sheetName, sheetNames: src.sheetNames, encoding: src.encoding }) : null;
              const proj = built ? built.project : null;
              const meta = built ? { ...built.meta, parseMs: Math.round(performance.now() - t0) } : { warnings: analysis.warnings, diagnostics: analysis.diagnostics, detectedDateFormat: analysis.detectedDateFormat, tabular: analysis, parseMs: Math.round(performance.now() - t0) };
              const load = built ? () => this.finishImport(src.kind === 'CSV' ? 'CSV' : 'XLSX', name, proj, meta, null, opts) : null;
              return void this.setState({ importError: '', importPreview: { kind: src.kind === 'CSV' ? 'CSV' : 'XLSX', name, project: proj, meta, file, opts, load, tabular: { source: src, analysis } } });
            }
          }
        }
        read = completeRead('XLSX', await this.importAiMap(err, name), { buf: err.detail.buf });
      }
      if (opts?.onSpiderSibling) return opts.onSpiderSibling(read.project);
      if (read.kind === 'SM') return this.importSM(read.text, name, opts);
      let { kind, project, meta, xerText } = read;
      if (opts?.trainingDemo && project) {
        const { trainingDemo } = await import('../projects/demoTraining.ts');
        const domain = ['offshore', 'refinery', 'tower', 'road', 'hospital', 'fpso'].find(k => name.toLowerCase().includes(k));
        project = trainingDemo(project, domain || 'riverside', project.startDate || meta.startDate);
      }
      let tabular = null;
      if (opts && opts.preview && !opts.asRef && kind === 'XLSX' && read.layout !== 'gantt' && read.layout !== 'universal' && read.layout !== 'recipes') {
        try {
          const src = extractTabularSource(bytes, origBuf, name, { sheet: opts.sheet });
          if (src && src.grid && src.grid.length >= 2) {
            const analysis = analyzeTabularGrid(src.grid, { today: localToday(), name, sheetName: src.sheetName, start: opts.listStart });
            if (analysis && analysis.ok) {
              const built = buildTabularProject(analysis, { today: localToday(), sheetName: src.sheetName, sheetNames: src.sheetNames, encoding: src.encoding });
              if (built) {
                kind = src.kind === 'CSV' ? 'CSV' : 'XLSX';
                project = built.project;
                meta = built.meta;
                tabular = { source: src, analysis };
              }
            }
          }
        } catch (e) { bestEffort('tabular preview fallback')(e); }
      }
      if (read.buf) buf = read.buf; // the workbook read (a CSV converted)
      meta.parseMs = Math.round(performance.now() - t0);
      const load = () => {
        if (meta.aiTemplate) saveLearned(meta.aiTemplate, { file: name, model: meta.aiModel, rows: meta.importSummary && meta.importSummary.rows }); // learn only after the planner confirms
        this.finishImport(kind, name, project, meta, kind === 'XLSX' && !meta.taskSheet && !tabular ? buf : null, opts);
        if (xerText && this._custom) this._custom.xer = xerText; // parity reads the file's own dates and options (analysis/parity)
      };
      // a file the planner picked, dropped or attached is previewed first (T-21-01): nothing loads until Import
      if (opts && opts.preview) return void this.setState({ importError: '', importPreview: { kind, name, project, meta, file, opts, load, ...(tabular ? { tabular } : {}) } });
      if (opts?.privateFolder && project?.ext?.SPMODES?.baselineVersion) return await (await import('../io/spiderSibling.ts')).loadSibling(this, project, opts.privateFolder.folder, opts.privateFolder.files, load);
      load();
    } catch (err) {
      const msg = name + ': ' + (err && err.message || String(err));
      this.setState({ importError: msg });
      return msg;
    }
  },
  // One pick of several files (homeDrop.planBatch): the schedule imports; on Home the table and document files become chat references (a failure
  // shows in the composer) and a second schedule waits as the compare chip (WF-T01, agent/compareDrop.js)
  importPicked(fs) {
    if (!fs || !fs.length) return;
    const b = planBatch(fs.map(f => f.name));
    this.importFile(fs[b.schedule], { preview: true });
    if (this.state.tab !== 'home') return;
    b.refs.forEach(i => this.chatRefAdd(fs[i]).then(err => { if (err) this.setState({ homeImport: { phase: 'failed', name: fs[i].name, size: fs[i].size, message: err, file: fs[i], opts: { preview: true } } }); }));
    if (b.compare != null) this.setState({ homeCompare: compareEntry(fs[b.compare]) });
  },
  // A file kept as a chat reference on Home (state.homeRefs, the composer's chips): every sheet's rows as text. Returns the error text on failure.
  async chatRefAdd(file) {
    const name = file.name || '', size = file.size || 0;
    try {
      const big = sizeProblem(size); if (big) throw new Error(big);
      const u8 = new Uint8Array(await file.arrayBuffer());
      const [{ guardUpload }, R, X] = await Promise.all([import('../io/uploadGuard.js'), import('../workspace/logic/chatRefs.js'), import('../agent/contextRead.js')]);
      const c = await X.readContextFile(u8, name, { lastModified: file.lastModified }); if (!c.ok) throw new Error(c.reason); // WF-T02: a document or a progress return keeps its reader's reference; the reason names the path that works
      if (c.ref.kind === 'table') { const bad = guardUpload(u8, name); if (bad) throw new Error(bad); }
      const ref = c.ref.kind !== 'table' ? c.ref : u8[0] === 0x50 && u8[1] === 0x4B ? R.refFromBook(name, size, (await import('../io/xlsxDsvBook.ts')).readDsvBook(u8)) : R.refFromText(name, size, new TextDecoder('utf-8').decode(u8));
      if (!ref.sheets.length && ref.kind !== 'document' && ref.kind !== 'photo') throw new Error('no readable rows');
      this.setState(s => ({ homeRefs: [...(s.homeRefs || []).filter(r => R.refKey(r) !== R.refKey(ref)), ref] }));
    } catch (err) { return name + ': ' + (err && err.message || String(err)); }
  },
  // unknown workbook layout (err: ImportError NO_TASK_TABLE, detail { buf, sheet }): the configured model maps the columns
  async importAiMap(err, name = '') {
    const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    if (!prov || !providerReady(prov) || !this.modelStore) { // WF-T02: the refusal names the offline path first (Import wizard, Import from text, the chat on Home)
      const why = (await import('../agent/fileRole.js')).refusal(name, { bytes: new Uint8Array(err.detail.buf) });
      throw new Error(err.message + '. ' + (why || 'Map its columns in File > Import wizard.') + ' A model connected in Settings can map the layout too.');
    }
    const so = err.detail.sheet ? { sheet: err.detail.sheet } : {};
    const ai = await aiMapWorkbook(err.detail.buf, (system, messages) => this.modelStore.chat(prov.id, prov.model, system, messages), so);
    if (ai.error) throw new Error(err.message + ' — AI mapping failed: ' + ai.error);
    const t = ai.result; t.meta.aiTemplate = ai.template; t.meta.aiModel = prov.name + ' · ' + prov.model;
    t.meta.warnings.unshift('Columns mapped by AI (' + t.meta.aiModel + '): ' + Object.entries(ai.template.columns).map(([f, r]) => f).join(', ') + '. Import to save this layout as a learned template.');
    return t;
  },
  finishImport(kind, name, project, meta, raw, opts) {
    if (fileLocalView(kind, project, opts)) opts = { ...opts, toProject: true };
    if (kind === 'XER' && project && project.wbsRootName) project.name = importedProjectName(project, meta, name);
    const day0Init = meta && meta.day0 && /^\d{4}-\d{2}-\d{2}$/.test(String(meta.day0).slice(0, 10)) ? String(meta.day0).slice(0, 10) : (this.state && this.state.startDate) || '2024-07-15';
    project = attachRecordedDates(project, meta, day0Init, kind);
    this.setCustom(kind, name, project, meta, raw);
    tickOnboarding('import');
    logAudit('import', { subject: name, message: kind + ' · ' + project.activities.length + ' activities', kind, activities: project.activities.length, mode: opts && opts.toVersion ? 'version' : opts && opts.toProject ? 'project' : 'open' });
    if (opts && opts.toProject) this._filing = this.projFromImport(kind, name, project, meta); // agent/compareDrop.js waits for the filing
    if (opts && opts.toVersion) this.projVersionFromImport(opts.toVersion, project, meta);
    const day0 = meta && meta.day0 && /^\d{4}-\d{2}-\d{2}$/.test(String(meta.day0).slice(0, 10)) ? String(meta.day0).slice(0, 10) : null;
    // WF-T07: on Home the composer's import check already showed the counts; the summary panel does not pin itself over the chat
    this.setState(s => ({ customName: name, customKind: kind, importError: '', startDate: day0 || s.startDate, importPanel: s.tab !== 'home', tab: s.tab === 'projects' && !(opts && opts.toProject) ? 'dash' : s.tab }));
    this.initDataset('custom', false);
    const cpm = this.baseline;
    this.setState({ importSummary: this.buildImportSummary(kind, name, project, meta, cpm) });
    this.toastUndo(tr('import.rescheduled', { n: project.activities.length }), 4000); // IMP-006
  },
  buildImportSummary(kind, name, project, meta, cpm) {
    const m = meta || {};
    const cals = Object.values(project.calendars || {});
    const nLinks = project.activities.reduce((n, a) => n + (a.preds ? a.preds.length : 0), 0);
    const wbsSet = new Set(project.activities.map(a => a.wbs).filter(Boolean));
    const warnings = [...(m.warnings || []), ...issueLines(validateProject(project, { cpm }))]; // D2: invalid values and clipped input are shown, never silent
    const constraints = Array.isArray(m.constraints) ? m.constraints.length : 0;
    const cstrApplied = project.activities.reduce((n, a) => n + (a.cstr ? 1 : 0) + (a.cstr2 ? 1 : 0), 0);
    const actuals = m.actuals ? Object.keys(m.actuals).length : 0;
    const excDays = (m.calendars || []).reduce((n, c) => n + (c.exceptionsCount || c.exceptionDays || 0), 0);
    const skipped = Array.isArray(m.skipped) ? m.skipped.length : 0;
    const leads = project.activities.reduce((n, a) => n + (a.preds || []).filter(p => (p.lag || 0) < 0).length, 0);
    const calLine = cals.map(c => (c.name || c.id) + (c.hoursPerDay ? ' ' + c.hoursPerDay + 'h' : '') + ' ' + (c.week || []).filter(Boolean).length + 'd/wk').slice(0, 6).join(' · ') + (cals.length > 6 ? ' · +' + (cals.length - 6) : '');
    const projTotal = Array.isArray(m.projects) && m.projects.length ? m.projects.length : 1;
    const projLabel = projTotal > 1 ? `1 of ${projTotal}` + (m.projShortName ? ` (${m.projShortName})` : '') : '1' + (m.projShortName ? ` (${m.projShortName})` : '');
    const changes = buildSkippedAndChanged(kind, project, m);
    const warningItems = normalizeWarnings(warnings, m.diagnostics);
    const summary = {
      status: 'ok',
      kind, name, parseMs: m.parseMs || 0,
      encoding: m.encoding ? m.encoding.encoding : null,
      rows: [
        ['Projects', projLabel],
        ['WBS nodes', String(wbsSet.size)],
        ['Activities', project.activities.length + (m.tasks && m.tasks.byStatus ? '  (' + Object.entries(m.tasks.byStatus).map(([k, v]) => k.replace('TK_', '') + ' ' + v).join(', ') + ')' : '')],
        ['Relationships', String(nLinks) + (leads ? ' · ' + leads + ' leads' : '')],
        ['Resources', String(project.resources.length)],
        ['Calendars', cals.length + (calLine ? ' — ' + calLine : '')],
        ['Data date', m.dataDate || m.curTime || '—'],
        ['Day 0', m.day0 || '—'],
        ...(m.detectedDateFormat ? [['Date format', m.detectedDateFormat]] : []),
        ['CPM makespan', cpm ? cpm.makespan + ' d' : '—'],
      ],
      flags: [
        constraints ? tr('import.flag_constraints_applied', { n: cstrApplied }) : null,
        constraints && constraints > cstrApplied ? tr('import.flag_constraints_skipped', { n: constraints - cstrApplied }) : null,
        actuals ? actuals + ' progressed activities' : null,
        excDays ? excDays + ' calendar exception days' : null,
        skipped ? skipped + ' rows skipped' : null,
        kind === 'SPJ' ? (project.spiderSource ? tr('spider.import_kept', { kb: Math.round(JSON.stringify(project.spiderSource).length / 1024) }) : tr('spider.import_not_kept')) : null,
        kind === 'SPJ' && project.spiderSource ? tr('spider.import_profile', { profile: tr('spider.profile_spider') }) : null,
        m.linked ? (m.promotedLinks || []).length + ' cross-vessel links applied'
          : m.suggestedLinks && m.suggestedLinks.length ? m.suggestedLinks.length + ' cross-vessel links suggested' : null,
      ].filter(Boolean),
      changes,
      warningItems,
      warnings,
      action: kind === 'XLSX' && m.suggestedLinks && m.suggestedLinks.length ? (m.linked ? 'Unlink vessel handoffs' : 'Link ' + m.suggestedLinks.length + ' vessel handoffs') : null,
      ...((kind === 'SPJ' || kind === 'XER') && m.dataDateCheck && m.dataDateCheck.issue ? { action: tr('import.dd_use_latest', { d: new Date(m.dataDateCheck.latestActual).toISOString().slice(0, 16).replace('T', ' ') }), actionKind: 'dataDate', actionTitle: tr(kind === 'XER' ? 'import.dd_use_latest_xer' : 'import.dd_use_latest_spj') } : {}),
    };
    summary.logText = buildImportLogText(summary);
    return summary;
  },
  // The import panel's action button: the data date offer (audit v2 B1) or the workbook relink
  importAction() {
    const s = this.state.importSummary, c = this._custom, chk = c && c.meta && c.meta.dataDateCheck;
    if (!s || s.actionKind !== 'dataDate' || !chk || !chk.issue) return this.relinkImport();
    // XER: the same file with last_recalc_date at the latest actual, imported again (both the day grid and the P6 minute CPM read it; edits since the import are dropped)
    if (c.kind === 'XER') { if (c.xer) this.importFile(new File([xerWithDataDate(c.xer, c.meta.projId, chk.latestActual)], c.name)); return; }
    // Spider: CurTime in the source and the day grid statused from it, as one undoable edit
    const r = this.wsCommit(setSpiderDataDate(this.project, chk.latestActual), tr('import.dd_moved'));
    if (r.ok) { c.meta = { ...c.meta, dataDateCheck: { ...chk, issue: null } }; this.setState({ importSummary: { ...s, action: null, actionKind: null } }); }
  },
  // Re-import the same workbook with the cross-vessel handoff links on/off (edits since import are dropped, like Reset).
  relinkImport() {
    const c = this._custom;
    if (c && c.kind === 'XLSX' && c.raw) this.importFile(new File([c.raw], c.name), { sheet: c.meta.sheetName, sheetAsked: true, linkAcrossVessels: !c.meta.linked });
  },
  // Sheet picker result: one sheet → normal import; several → each becomes its own project (first one is shown).
  sprjLoginConfirm(user) {
    const p = this.state.sprjLogin; this.setState({ sprjLogin: null }); if (p) this.importFile(p.file, { ...p.opts, sprjLogin: user.login });
  },
  sheetPickConfirm(names) {
    const p = this.state.sheetPick; this.setState({ sheetPick: null }); if (!p) return;
    names.forEach(sheet => this.importFile(names.length > 1 ? new File([p.file], p.file.name.replace(/(\.[^.]+)?$/, ' - ' + sheet + '$1')) : p.file, { ...p.opts, sheet, sheetAsked: true, ...(names.length > 1 ? { toProject: true, preview: false } : {}) }));
  },
  previewConfirm() { const p = this.state.importPreview; if (!p || !p.load) return; this.setState({ importPreview: null }); p.load(); },
  previewPick(projId) { const p = this.state.importPreview; if (p) this.importFile(p.file, { ...p.opts, projId }); }, // another project of a multi-project XER
  previewRemap(newMapping) {
    const p = this.state.importPreview;
    if (!p || !p.tabular || !p.tabular.source) return;
    const src = p.tabular.source;
    const analysis = analyzeTabularGrid(src.grid, { mapping: newMapping, today: localToday(), name: p.name, sheetName: src.sheetName, start: p.opts && p.opts.listStart });
    const built = analysis && analysis.ok ? buildTabularProject(analysis, { today: localToday(), sheetName: src.sheetName, sheetNames: src.sheetNames, encoding: src.encoding }) : null;
    const project = built ? built.project : null;
    const meta = built ? { ...built.meta, parseMs: p.meta && p.meta.parseMs ? p.meta.parseMs : 0 } : { warnings: (analysis && analysis.warnings) || [], diagnostics: (analysis && analysis.diagnostics) || [], detectedDateFormat: analysis && analysis.detectedDateFormat, tabular: analysis };
    const load = built ? () => this.finishImport(p.kind, p.name, project, meta, null, p.opts) : null;
    this.setState({ importPreview: { ...p, project, meta, load, tabular: { ...p.tabular, analysis } } });
  },
  onImportFile(e) {
    const f = e.target.files && e.target.files[0];
    if (f) this.importFile(f, { preview: true });
    e.target.value = '';
  },
  onDragOver(e) { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); if (!this.state.dropOver) this.setState({ dropOver: true }); } },
  onDragLeave(e) { if (!e.relatedTarget || e.relatedTarget === document.documentElement) this.setState({ dropOver: false }); },
  onDrop(e) {
    e.preventDefault(); this.setState({ dropOver: false });
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) this.importFile(f, { preview: true });
  },
  downloadText(name, text, mime) { this.downloadBlob(name, new Blob([text], { type: mime || 'text/plain' })); },
  // every file the app saves: the shared download, with an audit 'export' row naming this schedule (F159 Export center, F160 Activity log)
  // GDS: run an export and keep the files it would download (Save to Google Drive reuses every exporter). Synchronous exporters only.
  captureFiles(run) { const got = []; this._captureTo = got; try { run(); } finally { this._captureTo = null; } return got; },
  downloadBlob(name, blob) { if (this._captureTo) { this._captureTo.push({ name, blob }); return; } downloadFile(name, blob, blob.type, { audit: { project: this.histProjectKey ? this.histProjectKey() : null, version: this.histVersionLabel ? this.histVersionLabel() : null } }); },
  exportBase() { return this.project.key === 'custom' ? String(this._customName || 'imported').replace(/\.[^.]*$/, '') : this.project.key; },
  exportRes() { return this.state.display === 'airl' && this.leveled && this.leveled.ok ? this.leveled : this.baseline; },
  day0ISO() { return new Date(this.startUTC()).toISOString().slice(0, 10); },
  onExportCSV() {
    if (!this.project || !this.E) return;
    const lev = this.leveled && this.leveled.ok ? this.leveled : null;
    this.downloadText(this.exportBase() + (lev ? '-leveled' : '-cpm') + '.csv', '# ' + this.calcStamp() + '\r\n' + this.E.scheduleCSV(this.project, this.baseline, lev), 'text/csv');
  },
  // ACC-P6: the P6 profile with parity passed writes the minute CPM's dates and floats (P6's own numbers); a levelled plan or the day grid writes the day grid's
  minuteOut() { const mv = this._custom && this._custom.xer && this.exportRes() === this.baseline ? this.minuteView() : null; return mv && mv.passed ? mv.a : null; },
  onExportXER(fmt) { // fmt 'xml' | 'msp' downloads the same file as P6 XML / MS Project XML; anything else (a click event) is .xer
    if (!this.project || !this.E) return;
    const xer = this.xerTextOpen(fmt === 'xml' || fmt === 'msp');
    if (fmt === 'xml') this.downloadText(this.exportBase() + '.xml', xerToP6XML(xer).text, 'application/xml');
    else if (fmt === 'msp') this.downloadText(this.exportBase() + '-msp.xml', writeMSPXML(parseXER(xer)), 'application/xml');
    else this.downloadText(this.exportBase() + '.xer', xer, 'application/octet-stream');
  },
  // the .xer text of the open schedule, as onExportXER writes it (WF-T18: agent/filesApp.js reads it back for the chat's round-trip check); noStamp leaves out the PLG-033 rule stamp
  xerTextOpen(noStamp = false) {
    const c = this._custom && this.project.key === 'custom' ? this._custom : null; // keep the source file's status, actuals, calendars and options (F03)
    const minute = this.minuteOut();
    let xer = markSoftLinks(writeBackXER(this.E.toXER(this.project, this.exportRes(), { cpm: this.baseline, start: new Date(this.startUTC()) }), this.project, { source: c && c.xer, taskIdMap: c && c.xer && c.meta ? c.meta.taskIdMap : null, minute }), this.project); // FEAT-23: soft links keep their marker
    // the plan on screen (xerPlan.js): Spider minute CPM / RSC, or the day grid's CPM / AIRL plan; the P6 profile with parity passed already writes P6's own numbers
    if (!minute) xer = applyPlan(xer, this.project, planFor(this.project, { profile: this.calcProfile(), level: this.calcState().level, res: this.exportRes(), cpm: this.baseline, start: this.day0ISO() }), { code: (c && c.meta && c.meta.projectCode) || this.exportBase() });
    const rs = this.ruleStamp ? this.ruleStamp() : ''; // PLG-033: after %E, where every XER reader stops
    if (rs && !noStamp) xer = xer.replace(/\s+$/, '') + '\r\n% ' + rs + '\r\n';
    return xer;
  },
  // Export to P6 dialog (F03): a saved version of a Projects-store project, checked before download.
  // No saved project open (a built-in dataset or an unsaved import): the open schedule downloads directly.
  openXerDialog(cid, projectId, format = 'xer') {
    const a = this.projActive();
    const p = projectId != null ? this.state.projRows.find(r => r.id === projectId) : a && a.project;
    if (!p || !this.projApi) { this.onExportXER(format); return; }
    const versions = [...p.cutoffs].sort((x, y) => (x.cutoff_date < y.cutoff_date ? -1 : 1)).map(c => ({ id: c.id, label: c.label, dataDate: c.cutoff_date }));
    const sel = typeof cid === 'number' ? cid : a && a.project.id === p.id ? a.cutoff.id : versions[versions.length - 1].id;
    this.setState({ xerDlg: { versions, selected: sel, format, report: null }, exportOpen: false });
    this.xerSelect(sel, format);
  },
  xerSelect(cid, format) {
    const fmt = format || (this.state.xerDlg && this.state.xerDlg.format) || 'xer';
    this.setState(s => (s.xerDlg ? { xerDlg: { ...s.xerDlg, selected: cid, format: fmt, report: null, check: null, dcma: null } } : null));
    const a = this.projActive(), open = a && a.cutoff && a.cutoff.id === cid; // the open version: an AIRL levelled plan on screen is the plan written
    const res = open && this.exportRes() !== this.baseline && !this.spiderRunOf(this.leveled) ? this.exportRes() : null;
    (fmt === 'xml' ? exportVersionP6XML : fmt === 'msp' ? exportVersionMSP : exportVersionXER)(this.E, this.projApi, cid, { res })
      .then(async report => {
        const dcmaProj = report.project ? await withExportBaseline(this.E, this.projApi, this.state.projRows, cid, report).catch(() => report.project) : null;
        const dcma = dcmaProj ? preExportDcma(dcmaProj, this.E.solveCPM(dcmaProj)) : null;
        this.setState(s => (s.xerDlg && s.xerDlg.selected === cid && s.xerDlg.format === fmt ? { xerDlg: { ...s.xerDlg, report, dcma } } : null));
      })
      .catch(e => { this.setState({ xerDlg: null }); this.toastUndo('Export to P6: ' + e.message); });
  },
  // Round trip: the .xer against the app's computed plan it was written from (decision #16); P6 / MS Project XML re-imported and diffed against the stored version.
  xerFormat(format) { this.xerSelect(this.state.xerDlg.selected, format); },
  xerRoundTrip() {
    const r = this.state.xerDlg && this.state.xerDlg.report;
    if (r && r.text) this.setState(s => ({ xerDlg: { ...s.xerDlg, check: roundTripCheck(r.project, r.text, r.plan) } }));
  },
  xerDownload() {
    const r = this.state.xerDlg && this.state.xerDlg.report;
    if (!r || !r.text) return;
    this.downloadText(r.name, r.text, r.name.endsWith('.xml') ? 'application/xml' : 'application/octet-stream');
    this.setState({ xerDlg: null });
  },
  onExportSpiderJSON() {
    if (!this.project) return;
    this.downloadText(this.exportBase() + '.spider.json', projectToSpiderJSON(this.project, this.exportRes(), { day0: this.day0ISO(), notes: 'Exported by AIRL Scheduling Engine. ' + this.calcStamp() }), 'application/json');
  },
  onExportSpiderTab() {
    if (!this.project) return;
    const out = projectToSpiderTabText(this.project, {});
    if (typeof out === 'string') {
      const i = out.indexOf('\r\nLINK'); const j = i >= 0 ? i : out.indexOf('\nLINK');
      const oper = j >= 0 ? out.slice(0, j).replace(/^OPER\r?\n/, '') : out, link = j >= 0 ? out.slice(j).replace(/^\r?\n?LINK\r?\n/, '') : '';
      this.downloadText(this.exportBase() + '-OPER.txt', oper, 'text/tab-separated-values');
      if (link) setTimeout(() => this.downloadText(this.exportBase() + '-LINK.txt', link, 'text/tab-separated-values'), 300);
    } else {
      this.downloadText(this.exportBase() + '-OPER.txt', out.oper || '', 'text/tab-separated-values');
      setTimeout(() => this.downloadText(this.exportBase() + '-LINK.txt', out.link || '', 'text/tab-separated-values'), 300);
    }
  },
  onExportXLSX() {
    if (!this.project) return;
    const c = this._custom && this.project.key === 'custom' ? this._custom : null;
    const template = c && c.kind === 'XLSX' && c.raw ? c.raw : null;
    const warnings = [];
    try {
      const buf = projectToGanttWorkbook(this.project, this.exportRes(), { day0: this.day0ISO(), meta: c ? c.meta : {}, template, sheetName: template ? undefined : 'REV', warnings });
      const mime = template ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      this.downloadBlob(this.exportBase() + (template ? '-schedmate.xlsm' : '-gantt.xlsx'), new Blob([buf], { type: mime }));
      if (warnings.length) this.pushUpdate('export', 'Excel export', warnings.join('; '));
    } catch (err) { this.pushUpdate('export', 'Excel export', err.message); }
  },
  // Minimal PSPLIB single-mode writer (one mode, renewable resources only); parseSM() reads it back.
  projectToSM(p) {
    const acts = p.activities, n = acts.length + 2, R = p.resources;
    const idx = new Map(acts.map((a, i) => [a.id, i + 2]));
    const succ = new Map(acts.map(a => [a.id, []]));
    const hasPred = new Set();
    for (const a of acts) for (const pr of a.preds || []) { if (succ.has(pr.id)) { succ.get(pr.id).push(idx.get(a.id)); hasPred.add(a.id); } }
    const sinks = acts.filter(a => !succ.get(a.id).length).map(a => idx.get(a.id));
    const sources = acts.filter(a => !hasPred.has(a.id)).map(a => idx.get(a.id));
    const horizon = acts.reduce((s, a) => s + a.dur, 0) + 1;
    const L = [];
    L.push('************************************************************************');
    L.push('file with basedata            : ' + (p.name || 'schedmate'));
    L.push('initial value random generator: 0');
    L.push('************************************************************************');
    L.push('projects                      :  1');
    L.push('jobs (incl. supersource/sink ):  ' + n);
    L.push('horizon                       :  ' + horizon);
    L.push('RESOURCES');
    L.push('  - renewable                 :  ' + R.length + '   R');
    L.push('  - nonrenewable              :  0   N');
    L.push('  - doubly constrained        :  0   D');
    L.push('************************************************************************');
    L.push('PROJECT INFORMATION:');
    L.push('pronr.  #jobs rel.date duedate tardcost  MPM-Time');
    L.push('    1     ' + acts.length + '      0       ' + horizon + '        0       ' + horizon);
    L.push('************************************************************************');
    L.push('PRECEDENCE RELATIONS:');
    L.push('jobnr.    #modes  #successors   successors');
    L.push('   1        1          ' + sources.length + '           ' + sources.join('  '));
    for (const a of acts) { const s = succ.get(a.id).length ? succ.get(a.id) : [n]; L.push('   ' + idx.get(a.id) + '        1          ' + s.length + '           ' + s.join('  ')); }
    L.push('   ' + n + '        1          0           ');
    L.push('************************************************************************');
    L.push('REQUESTS/DURATIONS:');
    L.push('jobnr. mode duration  ' + R.map((r, i) => 'R ' + (i + 1)).join('  '));
    L.push('------------------------------------------------------------------------');
    L.push('  1      1     0       ' + R.map(() => '0').join('    '));
    for (const a of acts) L.push('  ' + idx.get(a.id) + '      1     ' + Math.max(0, Math.round(a.dur)) + '       ' + R.map(r => String(Math.round((a.req || {})[r.id] || 0))).join('    '));
    L.push('  ' + n + '      1     0       ' + R.map(() => '0').join('    '));
    L.push('************************************************************************');
    L.push('RESOURCEAVAILABILITIES:');
    L.push('  ' + R.map((r, i) => 'R ' + (i + 1)).join('  '));
    L.push('   ' + R.map(r => String(r.cap)).join('   '));
    L.push('************************************************************************');
    return L.join('\n') + '\n';
  },
  onExportSM() {
    if (!this.project) return;
    const c = this._custom && this.project.key === 'custom' ? this._custom : null;
    if (c && c.kind === 'SM' && c.raw) { this.downloadText(this.exportBase() + '.sm', c.raw, 'text/plain'); return; }
    this.downloadText(this.exportBase() + '.sm', this.projectToSM(this.project), 'text/plain');
  },
  async onExportZip() {
    if (!this.project) return;
    try {
      const enc = (s) => new TextEncoder().encode(s);

      // project JSON
      const projectJson = JSON.stringify({
        project: this.project,
        baseline: { makespan: this.baseline.makespan },
        leveled: this.leveled ? { makespan: this.leveled.makespan } : null,
        exportedAt: new Date().toISOString(),
      }, null, 2);

      // README
      const readme = `# ARCL Studio — Offline Package\n\nGenerated: ${new Date().toISOString()}\nProject: ${this.project.name || 'Untitled'}\n\n## How to open offline\n\n1. Open \`index.html\` in a modern browser.\n2. The file is self-contained — no internet required.\n3. Data files are embedded via \`window.__AIRL_EMBED__\`.\n\n## Files\n\n- \`index.html\` — the full app (single file, engine embedded)\n- \`data/project.json\` — project data snapshot\n- \`README.md\` — this file\n`;

      // T-07-02: one self-contained index.html, inlined from the built assets (or from this single-file page itself).
      const { html: indexHtml } = await offlineIndexHtml({ doc: document, fetchText: async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ': ' + r.status); return r.text(); } });

      const files = {
        'README.md': [enc(readme), { level: 1 }],
        'index.html': [enc(indexHtml), { level: 1 }],
        'data/project.json': [enc(projectJson), { level: 6 }],
      };

      // Add uploaded SM file if present
      const c = this._custom && this.project.key === 'custom' ? this._custom : null;
      if (c && c.kind === 'SM' && c.raw) {
        files[`uploads/${this._customName || 'project.sm'}`] = [enc(c.raw), { level: 1 }];
      }

      fflate.zip(files, { level: 6 }, (err, data) => {
        if (err) { console.error('ZIP error', err); return; }
        this.downloadBlob(this.exportBase() + '-offline.zip', new Blob([data], { type: 'application/zip' }));
      });
    } catch (err) {
      console.error('ZIP export failed', err);
      this.pushUpdate('export', 'ZIP export', err && err.message || String(err));
    }
  },
  onExportReproducibility() {
    if (!this.project || !this.baseline) return;
    const tw = this.tw();
    const bk = this.bestKnown();
    const lev = this.leveled && this.leveled.ok ? this.leveled : null;

    // Build PSPLIB gap if applicable
    let psplibGap = null;
    const p = this.project;
    if (p.key === 'j30') {
      const best = bk ? bk.mk : (lev ? lev.makespan : this.baseline.makespan);
      psplibGap = { instance: 'j301_1', bks: 43, result: best, gap_pct: +((best - 43) / 43 * 100).toFixed(2) };
    } else if (p.key === 'j120') {
      const best = bk ? bk.mk : (lev ? lev.makespan : this.baseline.makespan);
      psplibGap = { instance: 'j1201_1', bks: null, result: best, gap_pct: null };
    }

    const pack = {
      timestamp: new Date().toISOString(),
      project: p,
      solve_params: {
        seed: tw.seed ?? 12,
        saIterations: tw.saIterations ?? null,
        saSamples: tw.saSamples ?? null,
        effort: tw.searchEffort ?? 'standard',
        rule: tw.rule || 'LST',
      },
      cpm_result: {
        makespan: this.baseline.makespan,
        critical_activities: [...(this.baseline.critical || [])],
      },
      leveled_result: lev ? {
        makespan: lev.makespan,
        overloaded_days: this.overloadCount({ usage: lev.usage, makespan: lev.makespan }),
      } : null,
      best_result: bk ? {
        makespan: bk.mk,
        order: bk.order,
        convergence_curve: this.conv ? this.conv.slice(-200) : [],
      } : null,
      psplib_gap: psplibGap,
    };

    this.downloadText(
      (p.name || 'project').replace(/[^\w.-]+/g, '_') + '-repro-' + new Date().toISOString().slice(0, 10) + '.json',
      JSON.stringify(pack, null, 2),
      'application/json',
    );
  },
  exportMenuItems() {
    const c = this._custom && this.project && this.project.key === 'custom' ? this._custom : null;
    return [
      { key: 'csv', label: 'CSV — activities + CPM + leveled', onClick: this.onExportCSV },
      { key: 'xer', label: 'Classic Layout .xer', onClick: () => this.openXerDialog() },
      { key: 'p6xml', label: 'Classic Layout XML (.xml)', onClick: () => this.openXerDialog(undefined, undefined, 'xml') },
      { key: 'msp', label: 'MS Project XML (.xml)', onClick: () => this.openXerDialog(undefined, undefined, 'msp') },
      { key: 'spj', label: 'SDPM Layout JSON', onClick: this.onExportSpiderJSON },
      { key: 'spt', label: 'Spider tab-text (OPER + LINK .txt)', onClick: this.onExportSpiderTab },
      { key: 'xlsx', label: c && c.kind === 'XLSX' ? 'Excel Gantt (.xlsm, into the imported workbook)' : 'Excel Gantt (.xlsx, daily grid)', onClick: this.onExportXLSX },
      { key: 'sm', label: 'PSPLIB .sm', onClick: this.onExportSM },
      { key: 'zip', label: 'ZIP — offline package (index.html + data)', onClick: this.onExportZip },
      { key: 'repro', label: 'Reproducibility pack (.json) for thesis', onClick: this.onExportReproducibility },
      { key: 'dialog', label: 'Export dialog: every format, fidelity report…', onClick: () => this.wsOpen('F12') }, // workspace windows F12 / F65 (cluster c07)
      { key: 'publish', label: 'Publish: page, offline ZIP, WEB…', onClick: () => this.wsOpen('F65') },
    ];
  },
};
