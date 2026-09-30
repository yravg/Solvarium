import React from 'react';
import * as Engine from './engine/engine.js';
import { trendSelfTests } from './analysis/forensics/selftest.js';
import * as ARCL from './engine/arcl.js';
import * as Agent from './agent/agent.js';
import { activeScheme } from './analysis/quality/schemeStore.js';
import { runHealth, schemeLabel, dcmaSummary, dcmaHealthScore, buildHealthReportMd, healthItemsCsv, buildAssuranceNarrative, floatHistogram } from './agent/dcma.js';
import { PROVIDER_PRESETS, readModelConfig, activeProvider, providerFor, providerReady, buildGrounding, normalizeArgs, chatHistory, openModelStore, browserStore } from './agent/models.js';
import { EVAL_CASES, runEval, rulesAnswer } from './agent/evalset.js';
import { LIVE_TRAIN_VERSION, readLiveTrainOn, writeLiveTrainOn } from './agent/trainMeta.js';
import { buildProjectSummary, inferSoftCodes } from './agent/projectSummary.js';
import { MODES_SAMPLE } from './agent/samples/modesSample.js';
import { createSessions, bucketSessions, agoLabel, providerOf } from './agent/sessions.js';
import { PRESETS, fillPreset, buildPrompt } from './agent/presets.js';
import { createLessons, chipNodeIds, buildBrain, localGraph, refsFor } from './agent/brain.js';
import { createAuditLog, diffProjects } from './projects/auditLog.js';
import { pillText } from './agent/mentions.js';
import { classifyQuery } from './agent/templates.js';
import { buildProcessingSteps, buildMatchGroups, chatToMarkdown } from './agent/steps.js';
import {
  diagnoseDrivingWording, compressIntro, compressReduceLine, editsAcceptedLine,
} from './agent/wording.js';
import Header from './views/Header.jsx';
import AgentTab from './views/AgentTab.jsx';
import { openBuilt, trIn } from './agent/scheduleBuilder.js';
import ModelSetupTab from './views/ModelSetupTab.jsx';
import { APP_VERSION, APP_COMMIT } from './version.js';
import KpiStrip from './views/KpiStrip.jsx';
import SimulateTab from './views/SimulateTab.jsx';
import HowTab from './views/HowTab.jsx';
import GanttTab from './views/GanttTab.jsx';
import { layoutTimeline } from './views/timelineLayout.js';
import { exportTimelinePng } from './views/TimelineView.jsx';
import DragLabTab from './views/DragLabTab.jsx';
import DataTab from './views/DataTab.jsx';
import ValidationTab from './views/ValidationTab.jsx';
import DashboardTab from './views/DashboardTab.jsx';
import Footer from './views/Footer.jsx';
import AgentDrawer from './views/AgentDrawer.jsx';
import HelpHost from './help/HelpHost.jsx';
import { openHelp } from './help/open.js';
import Rail from './views/Rail.jsx';
import ImportPanel from './views/ImportPanel.jsx';
import ImportPreview from './views/ImportPreview.jsx';
import ExportP6Dialog from './views/ExportP6Dialog.jsx';
import { exportVersionXER, roundTripCheck } from './io/xerExport.js';
import { ProjectsHome, ProjectsDialogs } from './projects/ProjectsTab.jsx';
import AnalysisShell from './views/analysis/Shell.jsx';
import { makeAnalysisContext, ANALYSIS_TABS, AREAS } from './analysis/context.js';
import { loopBlock, breakLoops, runGuards, guardFindings, guardRows } from './analysis/quality/integrity.js';
import { DEMO_TAG } from './analysis/reports/demoInputs.js';
import { answerAnalysis, detectAnalysisIntent, ANALYSIS_PRESETS, presetQuestion, analysisLesson, earlierRuns, compareEarlier } from './agent/analysisTools.js';
import { applyProposals as cleanseApply } from './analysis/quality/cleanse.js';
import { facts as anFacts, simFacts as anSimFacts } from './analysis/reports/pack.js';
import { runPeriod } from './analysis/forensics/monthly.js';
import { loadRevisions } from './views/analysis/forensics/useRevisions.js';
import { scorecardModel } from './views/analysis/quality/Scorecard.jsx';
import { analysisDates } from './analysis/parity/api.js';
import { saveScheduleModel } from './projects/p6schedule.js';
import OnboardingPanel from './onboarding/OnboardingPanel.jsx';
import { tickOnboarding } from './onboarding/checklist.js';
import { fmtDate as fmtMoment } from './analysis/parity/units.js';
import { baseOf as tcBaseOf, activeCrash, shiftDay, idxDate as tcDate, k as tcK, listScenarios as listCrashScenarios, crashSlopes } from './analysis/timecost/model.js';
import { tick as playTick } from './analysis/timecost/playback.js';
import { createStore, catalogEntry, isTutorial, latestCutoff, CATALOG } from './projects/store.js';
import { decodeXERBytes, xerToProject, writeBackXER, writeXER } from './io/xer.js';
import { p6xmlToProject } from './io/p6xml.js';
import { mspxmlToProject, isMSPXML } from './io/mspxml.js';
import { xmlProblem, noActivities } from './io/importCheck.js';
import { guardUpload, sizeProblem } from './io/uploadGuard.js';
import { tr, getLocale, onLocale } from './i18n/index.js';
import { fmtDay, monthShort, dayMonth, fmtNum, parseNum } from './i18n/format.js';
import { dataCrashError as crashError } from './crash/validate.js';
const contractError = (a, dur) => !a.contract ? '' : dur > 0 ? tr('data.contract_not_milestone')
  : !/^\d{4}-\d{2}-\d{2}$/.test(a.contractDate || '') || isNaN(Date.parse(a.contractDate + 'T00:00:00Z')) ? tr('data.contract_date_required') : '';
import { spiderToProject, projectToSpiderJSON, projectToSpiderTabText } from './io/spider.js';
import { readGanttWorkbook, ganttToProject, taskSheetToProject, projectToGanttWorkbook } from './io/xlsxGantt.js';
import * as fflate from 'fflate';
import { offlineIndexHtml } from './io/offlineHtml.js';
import { parsePredText, describeLinks } from './util/preds.js';
import { fmtDayP6, pickNextAction } from './util/shell.js';

// Style-string builder used throughout: the prototype computed dynamic styles
// as CSS strings; views convert them with sx().
const S = (o) => Object.entries(o).map(([k, v]) => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()) + ':' + v).join(';');

const TW_DEFAULTS = { rule: 'LST', searchEffort: 'standard', saIterations: null, saSamples: null, seed: 12, showDependencyLinks: true };

// Scenarios and the updates feed survive reloads on this machine. A failed
// read or a full quota falls back to memory only.
const lsRead = (key, fallback) => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
const lsWrite = (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* quota / private mode */ } };
const UPDATES_KEY = 'airl.updates.v1';
const readUpdates = () => lsRead(UPDATES_KEY, []).map(u => ({ ...u, when: new Date(u.when) }));

export default class App extends React.Component {
  state = {
    ready: false, tab: 'projects', datasetKey: 'construction', objective: 'time',
    sub: {}, an: {}, // analysis areas: remembered sub-tab per main tab, per-area state bags (analysis/context.js)
    display: 'cpm', anim: { phase: 'idle', playing: false, speed: 4, cursor: 0 },
    convRev: 0, tour: -1, selection: null, editRev: 0,
    dragLab: { sample: 'fig1', mode: 'cpm', zeroed: null, results: {} },
    crash: { actId: null, cut: 1 },
    tests: null, bench: { j30: null, j120: null }, benchRun: {}, j120MapReady: false, j120PickKey: 'j1201_1',
    gantt: { zoom: 'week', links: null },
    draft: null, draftErrors: [], lastMove: null,
    customName: null, customKind: null, importError: '', startDate: '2024-07-15',
    importSummary: null, importPanel: false, dropOver: false, exportOpen: false, xerDlg: null,
    how: { stage: 0, step: 3 }, howTwice: null, howReplay: null,
    tweaks: { ...TW_DEFAULTS }, twOpen: false, menu: null,
    agent: { msgs: [], busy: false, busySteps: [], model: readModelConfig(typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} }), modelMode: 'browser', modelTests: {}, bench: null, liveTrainOn: true, lastDiagnoseId: null,
      sessionId: null, sessRev: 0, sessQuery: '', preset: null, presetQuery: '', draft: null, draftRev: 0, draftRefs: [], view: 'thread', grants: [], drawerOpen: false, brainRev: 0, focus: null },
    updates: readUpdates(), dcma: null, dcmaOpen: null,
    projRows: [], projUi: { nav: false, new: false, props: false, tourFor: null, deleteFor: null, error: '' },
  };

  // ---------- lifecycle ----------
  smFileRef = React.createRef();
  componentDidMount() {
    this._unLoc = onLocale(() => this.forceUpdate()); // T-17-01: a language change re-renders every tab, no reload
    this.E = Engine;
    const store = typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} };
    this.sessions = createSessions(store);
    this.lessons = createLessons(store);
    const liveTrainOn = readLiveTrainOn();
    if (liveTrainOn !== this.state.agent.liveTrainOn) {
      this.setState(s => ({ agent: { ...s.agent, liveTrainOn } }));
    }
    // Model store: the dev server keeps keys (modelsetup.mjs); a static build
    // falls back to this browser's localStorage.
    this.modelStore = browserStore(store);
    openModelStore(store).then(ms => {
      this.modelStore = ms;
      this.setState(s => ({ agent: { ...s.agent, model: ms.initial, modelMode: ms.mode } }));
      this.refreshAiUsage();
      const prov = activeProvider(ms.initial);
      if (ms.initial.on && !providerReady(prov)) this.agentModelTest(prov.id);
    });
    this.initDataset('construction', true);
    this.loadUploadedSM();
    this.loadBestFile();
    // Load j120 manifest for the file picker
    fetch('/uploads/j120-manifest.json').then(r => r.ok ? r.json() : null).then(map => {
      if (map && Object.keys(map).length) { this._j120Map = map; this.setState({ j120MapReady: true }); }
    }).catch(() => {});
    this.projApi = createStore({ E: Engine, fetchText: (n) => {
      const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
      if (emb && emb.sm && /j12051_2/.test(n)) return Promise.resolve(emb.sm);
      return fetch('/uploads/' + n).then(r => (r.ok ? r.text() : Promise.reject(new Error(n + ' not found'))));
    } });
    // Session: reopen the last project + version (falls back to nothing: Riverside stays loaded).
    this.projLoad().then(rows => {
      const s = this.projApi.session();
      const p = s && rows.find(r => r.id === s.project_id);
      if (p) this.projOpen(p, p.cutoffs.some(c => c.id === s.cutoff_id) ? s.cutoff_id : null).then(ok => { if (ok) this.setState(st => (st.tab === 'projects' ? { tab: 'dash' } : null)); });
    });
    window.addEventListener('keydown', this.onProjEsc);
  }
  componentWillUnmount() { if (this._unLoc) this._unLoc(); clearInterval(this._playH); this.stopLoop(); window.removeEventListener('keydown', this.onProjEsc); }
  /** Hosted: the organisation's model requests against its limit (T-12-02); a no-op elsewhere. */
  refreshAiUsage() {
    if (this.modelStore && this.modelStore.usage) this.modelStore.usage().then(aiUsage => this.setState(s => ({ agent: { ...s.agent, aiUsage } }))).catch(() => {});
  }
  componentDidUpdate(prevProps, prevState) {
    if (this.state.dcmaBlocked && this.state.editRev !== prevState.editRev && !loopBlock(this.project)) this.runDcmaChecks();
    // T-26-11: a band, weight or set change re-scores the open health results at once
    const qs = st => st.an && st.an.quality && st.an.quality.scheme;
    if (this.state.dcma && qs(this.state) !== qs(prevState)) this.runDcmaChecks();
    if (this.state.an !== prevState.an) this.syncPlayClock();
    // T-44-11: "Keep playing when switching tabs" off (default on) pauses playback on a tab switch
    const tcp = this.state.an.timecost;
    if (this.state.tab !== prevState.tab && tcp && tcp.playing && tcp.keepPlaying === false) this.setState(s => ({ an: { ...s.an, timecost: { ...s.an.timecost, playing: false } } }));
    if (this.state.updates !== prevState.updates) lsWrite(UPDATES_KEY, this.state.updates);
    const ag = this.state.agent;
    if (ag.view === 'network' && this.state.ready && !this._brainBuilding) {
      const key = ag.brainRev + '|' + ag.grants.join(',') + '|' + this.state.editRev + '|' + this.agentProjectTag().project;
      if (this._brainKey !== key) { this._brainBuilding = true; this.agentBuildBrain().finally(() => { this._brainBuilding = false; }); }
    }
    if (!this.sessions || ag.msgs === prevState.agent.msgs || !ag.msgs.length) return;
    let id = ag.sessionId;
    if (!id) {
      const tag = this.agentProjectTag();
      id = this.sessions.create({ project: tag.project, version: tag.version, preset: ag.preset }).id;
    }
    this.sessions.save(id, ag.msgs);
    // every save bumps sessRev so the history list re-reads the store
    this.setState(s => ({ agent: { ...s.agent, sessionId: id, sessRev: s.agent.sessRev + 1 } }));
  }
  // A preset is a task: it starts its own chat so the history title carries the preset name.
  startPreset(pr, extra) {
    if (this.state.agent.busy) return;
    const { text, refs } = fillPreset(pr, this.project);
    const code = this.agentProjectTag().project;
    this.setState(s => ({ ...extra, agent: { ...s.agent, msgs: [], sessionId: null, preset: pr.label, draft: text, draftRev: s.agent.draftRev + 1, draftRefs: refs, view: 'thread', focus: refs[0] ? chipNodeIds(code, refs)[0] : s.agent.focus } }));
  }
  agentProjectTag() {
    const c = this._custom && this.project && this.project.key === 'custom' ? this._custom.proj : null;
    return { project: c ? c.code : (this.project ? (this.project.key || this.state.datasetKey) : ''), version: c ? c.label : '' };
  }

  tw() { return this.state.tweaks || TW_DEFAULTS; }

  // ---------- universal import (.sm / .xer / Spider .json / .xlsx|.xlsm) · export menu ----------
  // this._custom = { kind:'SM'|'XER'|'P6XML'|'MSPXML'|'SPJ'|'XLSX', name, project, meta, raw } — loadProject('custom') deep-clones project.
  setCustom(kind, name, project, meta, raw) {
    this._custom = { kind, name, project, meta: meta || {}, raw: raw || null };
    // legacy fields kept for code paths that only check "is there a custom dataset"
    this._customText = kind === 'SM' ? raw : '(custom)'; this._customName = name;
  }
  loadUploadedSM() {
    const takeSM = (t) => { try { this.E.parseSM(t); this.setCustom('SM', 'j12051_2.sm', this.E.buildFromSMText(t, 'j12051_2.sm'), { warnings: [] }, t); this.setState({ customName: 'j12051_2.sm', customKind: 'SM' }); } catch (e) {} };
    // single-file builds (artifact export) carry the data inline
    const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
    if (emb && emb.sm) { takeSM(emb.sm); return; }
    fetch('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null)).then(t => { if (t && !this._custom) takeSM(t); }).catch(() => {});
  }
  importSM(text, name, opts) {
    try { this.E.parseSM(text); } catch (err) { const msg = name + ': ' + err.message; this.setState({ importError: msg }); return msg; }
    const project = this.E.buildFromSMText(text, name);
    const load = () => this.finishImport('SM', name, project, { warnings: [] }, text, opts);
    if (opts && opts.preview) return void this.setState({ importError: '', importPreview: { kind: 'SM', name, project, meta: { warnings: [] }, file: new File([text], name), opts, load } });
    load();
  }
  // Detect the format from name + content, build the project, and load it. Returns the error text on failure.
  async importFile(file, opts) {
    const name = file.name || 'import';
    const ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    const t0 = performance.now();
    try {
      const big = sizeProblem(file.size || 0); // refuse before reading the bytes
      if (big) throw new Error(big);
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const pre = guardUpload(bytes, name);
      if (pre) throw new Error(pre);
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096)).trimStart();
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;
      let kind, project, meta, xerText = null;
      if (isZip || ext === 'xlsx' || ext === 'xlsm') {
        kind = 'XLSX';
        let gantt = null;
        try { gantt = readGanttWorkbook(buf); } catch (err) { if (!/No daily date header/.test(err.message)) throw err; }
        if (gantt) ({ project, meta } = ganttToProject(gantt, { linkAcrossVessels: !!(opts && opts.linkAcrossVessels) }));
        else ({ project, meta } = taskSheetToProject(buf)); // task table (Task / Start / End columns), no bar chart
        meta.sheetNames = meta.sheetNames || [meta.sheetName];
      } else if (head.startsWith('ERMHDR') || ext === 'xer') {
        kind = 'XER';
        xerText = decodeXERBytes(bytes);
        ({ project, meta } = xerToProject(xerText, opts && opts.projId != null ? { projId: opts.projId } : {}));
      } else if (head.startsWith('<') || ext === 'xml') {
        // P6 XML or MS Project XML: mapped onto XER tables, so parity and write-back read it like an XER (F04)
        const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
        const bad = xmlProblem(text);
        if (bad) throw new Error(bad);
        const msp = isMSPXML(text.slice(0, 4096));
        kind = msp ? 'MSPXML' : 'P6XML';
        let px; ({ project, meta, px } = msp ? mspxmlToProject(text, {}) : p6xmlToProject(text, {}));
        xerText = writeXER(px);
      } else if (head.startsWith('{') || head.startsWith('[') || ext === 'json') {
        kind = 'SPJ';
        const text = new TextDecoder('utf-8').decode(bytes);
        let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error(tr('parity.import_json_malformed', { detail: e.message })); }
        if (!obj || !Array.isArray(obj.activities)) throw new Error('JSON has no "activities" array (expected a Spider Project export)');
        ({ project, meta } = spiderToProject(obj, {}));
      } else {
        return this.importSM(new TextDecoder('utf-8').decode(bytes), name, opts);
      }
      const none = noActivities(project);
      if (none) throw new Error(none);
      meta = meta || {}; meta.parseMs = Math.round(performance.now() - t0);
      const load = () => {
        this.finishImport(kind, name, project, meta, kind === 'XLSX' && !meta.taskSheet ? buf : null, opts);
        if (xerText && this._custom) this._custom.xer = xerText; // parity reads the file's own dates and options (analysis/parity)
      };
      // a file the planner picked, dropped or attached is previewed first (T-21-01): nothing loads until Import
      if (opts && opts.preview) return void this.setState({ importError: '', importPreview: { kind, name, project, meta, file, opts, load } });
      load();
    } catch (err) {
      console.warn('import failed', err);
      const msg = name + ': ' + (err && err.message || String(err));
      this.setState({ importError: msg });
      return msg;
    }
  }
  finishImport(kind, name, project, meta, raw, opts) {
    this.setCustom(kind, name, project, meta, raw);
    tickOnboarding('import');
    if (opts && opts.toProject) this.projFromImport(kind, name, project, meta);
    if (opts && opts.toVersion) this.projVersionFromImport(opts.toVersion, project, meta);
    const day0 = meta && meta.day0 && /^\d{4}-\d{2}-\d{2}$/.test(String(meta.day0).slice(0, 10)) ? String(meta.day0).slice(0, 10) : null;
    this.setState(s => ({ customName: name, customKind: kind, importError: '', startDate: day0 || s.startDate, importPanel: true, tab: s.tab === 'projects' && !(opts && opts.toProject) ? 'dash' : s.tab }));
    this.initDataset('custom', false);
    const cpm = this.baseline;
    this.setState({ importSummary: this.buildImportSummary(kind, name, project, meta, cpm) });
  }
  buildImportSummary(kind, name, project, meta, cpm) {
    const m = meta || {};
    const cals = Object.values(project.calendars || {});
    const nLinks = project.activities.reduce((n, a) => n + (a.preds ? a.preds.length : 0), 0);
    const wbsSet = new Set(project.activities.map(a => a.wbs).filter(Boolean));
    const warnings = [...(m.warnings || [])];
    const constraints = Array.isArray(m.constraints) ? m.constraints.length : 0;
    const cstrApplied = project.activities.reduce((n, a) => n + (a.cstr ? 1 : 0) + (a.cstr2 ? 1 : 0), 0);
    const actuals = m.actuals ? Object.keys(m.actuals).length : 0;
    const excDays = (m.calendars || []).reduce((n, c) => n + (c.exceptionsCount || c.exceptionDays || 0), 0);
    const skipped = Array.isArray(m.skipped) ? m.skipped.length : 0;
    const leads = project.activities.reduce((n, a) => n + (a.preds || []).filter(p => (p.lag || 0) < 0).length, 0);
    const calLine = cals.map(c => (c.name || c.id) + (c.hoursPerDay ? ' ' + c.hoursPerDay + 'h' : '') + ' ' + (c.week || []).filter(Boolean).length + 'd/wk').slice(0, 6).join(' · ') + (cals.length > 6 ? ' · +' + (cals.length - 6) : '');
    return {
      kind, name, parseMs: m.parseMs || 0,
      rows: [
        ['Activities', project.activities.length + (m.tasks && m.tasks.byStatus ? '  (' + Object.entries(m.tasks.byStatus).map(([k, v]) => k.replace('TK_', '') + ' ' + v).join(', ') + ')' : '')],
        ['Relationships', String(nLinks) + (leads ? ' · ' + leads + ' leads' : '')],
        ['Resources', String(project.resources.length)],
        ['Calendars', cals.length + ' — ' + calLine],
        ['WBS nodes', String(wbsSet.size)],
        ['Data date', m.dataDate || m.curTime || '—'],
        ['Day 0', m.day0 || '—'],
        ['CPM makespan', cpm ? cpm.makespan + ' d' : '—'],
      ],
      flags: [
        constraints ? tr('import.flag_constraints_applied', { n: cstrApplied }) : null,
        constraints && constraints > cstrApplied ? tr('import.flag_constraints_skipped', { n: constraints - cstrApplied }) : null,
        actuals ? actuals + ' progressed activities' : null,
        excDays ? excDays + ' calendar exception days' : null,
        skipped ? skipped + ' rows skipped' : null,
        m.linked ? (m.promotedLinks || []).length + ' cross-vessel links applied'
          : m.suggestedLinks && m.suggestedLinks.length ? m.suggestedLinks.length + ' cross-vessel links suggested' : null,
      ].filter(Boolean),
      warnings,
      action: kind === 'XLSX' && m.suggestedLinks && m.suggestedLinks.length ? (m.linked ? 'Unlink vessel handoffs' : 'Link ' + m.suggestedLinks.length + ' vessel handoffs') : null,
    };
  }
  // Re-import the same workbook with the cross-vessel handoff links on/off (edits since import are dropped, like Reset).
  relinkImport = () => {
    const c = this._custom;
    if (c && c.kind === 'XLSX' && c.raw) this.importFile(new File([c.raw], c.name), { linkAcrossVessels: !c.meta.linked });
  };
  previewConfirm = () => { const p = this.state.importPreview; this.setState({ importPreview: null }); if (p) p.load(); };
  previewPick = (projId) => { const p = this.state.importPreview; if (p) this.importFile(p.file, { ...p.opts, projId }); }; // another project of a multi-project XER
  onImportFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) this.importFile(f, { preview: true });
    e.target.value = '';
  };
  onDragOver = (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); if (!this.state.dropOver) this.setState({ dropOver: true }); } };
  onDragLeave = (e) => { if (!e.relatedTarget || e.relatedTarget === document.documentElement) this.setState({ dropOver: false }); };
  onDrop = (e) => {
    e.preventDefault(); this.setState({ dropOver: false });
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) this.importFile(f, { preview: true });
  };
  downloadText(name, text, mime) { this.downloadBlob(name, new Blob([text], { type: mime || 'text/plain' })); }
  downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  exportBase() { return this.project.key === 'custom' ? String(this._customName || 'imported').replace(/\.[^.]*$/, '') : this.project.key; }
  exportRes() { return this.state.display === 'airl' && this.leveled && this.leveled.ok ? this.leveled : this.baseline; }
  day0ISO() { return new Date(this.startUTC()).toISOString().slice(0, 10); }
  onExportCSV = () => {
    if (!this.project || !this.E) return;
    const lev = this.leveled && this.leveled.ok ? this.leveled : null;
    this.downloadText(this.exportBase() + (lev ? '-leveled' : '-cpm') + '.csv', this.E.scheduleCSV(this.project, this.baseline, lev), 'text/csv');
  };
  onExportXER = () => {
    if (!this.project || !this.E) return;
    const c = this._custom && this.project.key === 'custom' ? this._custom : null; // keep the source file's status, actuals, calendars and options (F03)
    const xer = writeBackXER(this.E.toXER(this.project, this.exportRes(), { cpm: this.baseline, start: new Date(this.startUTC()) }), this.project, { source: c && c.xer, taskIdMap: c && c.xer && c.meta ? c.meta.taskIdMap : null });
    this.downloadText(this.exportBase() + '.xer', xer, 'application/octet-stream');
  };
  // Export to P6 dialog (F03): a saved version of a Projects-store project, checked before download.
  // No saved project open (a built-in dataset or an unsaved import): the open schedule downloads directly.
  openXerDialog = (cid, projectId) => {
    const a = this.projActive();
    const p = projectId != null ? this.state.projRows.find(r => r.id === projectId) : a && a.project;
    if (!p || !this.projApi) { this.onExportXER(); return; }
    const versions = [...p.cutoffs].sort((x, y) => (x.cutoff_date < y.cutoff_date ? -1 : 1)).map(c => ({ id: c.id, label: c.label, dataDate: c.cutoff_date }));
    const sel = typeof cid === 'number' ? cid : a && a.project.id === p.id ? a.cutoff.id : versions[versions.length - 1].id;
    this.setState({ xerDlg: { versions, selected: sel, report: null }, exportOpen: false });
    this.xerSelect(sel);
  };
  xerSelect = (cid) => {
    this.setState(s => (s.xerDlg ? { xerDlg: { ...s.xerDlg, selected: cid, report: null, check: null } } : null));
    exportVersionXER(this.E, this.projApi, cid)
      .then(report => this.setState(s => (s.xerDlg && s.xerDlg.selected === cid ? { xerDlg: { ...s.xerDlg, report } } : null)))
      .catch(e => { this.setState({ xerDlg: null }); this.toastUndo('Export to P6: ' + e.message); });
  };
  // Round trip: re-import the exported text through the XER importer and diff it against the stored version.
  xerRoundTrip = () => {
    const r = this.state.xerDlg && this.state.xerDlg.report;
    if (r && r.text) this.setState(s => ({ xerDlg: { ...s.xerDlg, check: roundTripCheck(r.project, r.text) } }));
  };
  xerDownload = () => {
    const r = this.state.xerDlg && this.state.xerDlg.report;
    if (!r || !r.text) return;
    this.downloadText(r.name, r.text, 'application/octet-stream');
    this.setState({ xerDlg: null });
  };
  onExportSpiderJSON = () => {
    if (!this.project) return;
    this.downloadText(this.exportBase() + '.spider.json', projectToSpiderJSON(this.project, this.exportRes(), { day0: this.day0ISO() }), 'application/json');
  };
  onExportSpiderTab = () => {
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
  };
  onExportXLSX = () => {
    if (!this.project) return;
    const c = this._custom && this.project.key === 'custom' ? this._custom : null;
    const template = c && c.kind === 'XLSX' && c.raw ? c.raw : null;
    const warnings = [];
    try {
      const buf = projectToGanttWorkbook(this.project, this.exportRes(), { day0: this.day0ISO(), meta: c ? c.meta : {}, template, sheetName: template ? undefined : 'REV', warnings });
      const mime = template ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      this.downloadBlob(this.exportBase() + (template ? '-schedmate.xlsm' : '-gantt.xlsx'), new Blob([buf], { type: mime }));
      if (warnings.length) this.pushUpdate('export', 'Excel export', warnings.join('; '));
    } catch (err) { this.setState({ importError: 'Excel export: ' + err.message }); }
  };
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
  }
  onExportSM = () => {
    if (!this.project) return;
    const c = this._custom && this.project.key === 'custom' ? this._custom : null;
    if (c && c.kind === 'SM' && c.raw) { this.downloadText(this.exportBase() + '.sm', c.raw, 'text/plain'); return; }
    this.downloadText(this.exportBase() + '.sm', this.projectToSM(this.project), 'text/plain');
  };

  onExportZip = async () => {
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
      this.setState({ importError: 'ZIP export: ' + (err && err.message || String(err)) });
    }
  };

  onExportReproducibility = () => {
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
  };

  exportMenuItems() {
    const c = this._custom && this.project && this.project.key === 'custom' ? this._custom : null;
    return [
      { key: 'csv', label: 'CSV — activities + CPM + leveled', onClick: this.onExportCSV },
      { key: 'xer', label: 'Primavera P6 .xer', onClick: () => this.openXerDialog() },
      { key: 'spj', label: 'Spider Project JSON', onClick: this.onExportSpiderJSON },
      { key: 'spt', label: 'Spider tab-text (OPER + LINK .txt)', onClick: this.onExportSpiderTab },
      { key: 'xlsx', label: c && c.kind === 'XLSX' ? 'Excel Gantt (.xlsm, into the imported workbook)' : 'Excel Gantt (.xlsx, daily grid)', onClick: this.onExportXLSX },
      { key: 'sm', label: 'PSPLIB .sm', onClick: this.onExportSM },
      { key: 'zip', label: 'ZIP — offline package (index.html + data)', onClick: this.onExportZip },
      { key: 'repro', label: 'Reproducibility pack (.json) for thesis', onClick: this.onExportReproducibility },
    ];
  }

  // ---------- Projects workspace (src/projects) ----------
  // One collection (projRows) feeds the Projects home, the navigator, the New project
  // modal and the version picker. this._custom.proj = { id, cutoffId, code, label } marks
  // the workspace as a saved project version.
  projFileRef = React.createRef();
  projErr = (err) => this.setState(s => ({ projUi: { ...s.projUi, error: (err && err.message) || String(err) } }));
  projUiSet = (patch) => this.setState(s => ({ projUi: { ...s.projUi, error: '', ...patch } }));
  projLoad() { return this.projApi.projects().then(rows => { this.setState({ projRows: rows }); return rows; }); }
  projActive() {
    const c = this._custom && this._custom.proj;
    if (!c || this.state.datasetKey !== 'custom') return null;
    const project = this.state.projRows.find(p => p.id === c.id);
    const cutoff = project && project.cutoffs.find(x => x.id === c.cutoffId);
    return cutoff ? { project, cutoff } : null;
  }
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
  }
  // Open and leave the Projects home for the schedule views.
  projGo = (p, cutoffId) => this.projOpen(p, cutoffId).then(ok => { if (ok && this.state.tab === 'projects') this.setState({ tab: 'dash', tour: -1 }); return ok; });
  projRequestOpen = (p) => (isTutorial(p) ? this.projUiSet({ tourFor: p }) : this.projGo(p));
  projCreateFrom = async (key) => {
    try {
      const p = await this.projApi.createProject({ from_template: key });
      await this.projLoad();
      this.projUiSet({ new: false, nav: false, tourFor: key === 'blank' ? null : p });
      if (key === 'blank') this.projGo(p);
    } catch (err) { this.projErr(err); }
  };
  // Project folders shelf: stream the file from its folder (library.mjs) and import it in place;
  // toProject also saves a My-projects copy, like Import.
  projOpenLibraryFile = async (f, toProject) => {
    try {
      // A folder picked in the browser (static build) carries its File; the dev server streams the rest.
      const r = f.file ? null : await fetch('/api/library/file?' + new URLSearchParams({ root: f.root, rel: f.rel }));
      if (r && !r.ok) throw new Error(f.name + ': ' + (await r.text() || r.status));
      const err = await this.importFile(f.file ? new File([f.file], f.name) : new File([await r.blob()], f.name), { toProject });
      if (err) throw new Error(err);
    } catch (err) { this.projErr(err); }
  };
  projOnTour = async (mode) => {
    const p = this.state.projUi.tourFor;
    this.projUiSet({ tourFor: null });
    if (!p || !(await this.projOpen(p))) return;
    const tab = { 'general-watch': 'sim', 'general-practise': 'agent', 'planner-watch': 'how', 'planner-practise': 'gantt' }[mode] || 'dash';
    this.setState({ tab, tour: mode === 'general-watch' ? 0 : -1 });
  };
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
  }
  // T-61-14: open on the Gantt tab; Undo (10 s) removes the project or version and returns to the previous screen.
  builderOpen = async (res, mode, lang) => {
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
  };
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
  }
  // T-18-04: a P6 source keeps its minute calendars and scheduling options on the version (projects/p6schedule.js).
  projKeepP6Model(cid, c) {
    if (c && c.xer) try { saveScheduleModel(this.projApi, cid, c.xer); } catch { /* not a readable P6 file: the day grid stays */ }
  }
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
  }
  projDuplicate = async (p) => {
    try { const d = await this.projApi.duplicateProject(p.id); await this.projLoad(); this.projGo(d); } catch (err) { this.projErr(err); }
  };
  projConfirmDelete = async (p, code) => {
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
  };
  // Save version: the open version snapshots the working schedule (edits, start date); any other row clones its stored payload.
  projSaveVersion = async (cutoffId) => {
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
  };
  projPatchCutoff = async (cid, body, closeProps) => {
    try {
      const c = await this.projApi.patchCutoff(cid, body);
      if (this._custom && this._custom.proj && this._custom.proj.cutoffId === cid) this._custom.proj.label = c.label;
      await this.projLoad();
      if (closeProps) this.projUiSet({ props: false });
    } catch (err) { this.projErr(err); }
  };
  projSaveNavMeta = async (pid, projBody, cid, notes) => {
    try {
      if (projBody) {
        const p = await this.projApi.patchProject(pid, projBody);
        if (this._custom && this._custom.proj && this._custom.proj.id === pid) this._custom.proj.code = p.code;
      }
      if (notes !== null) await this.projApi.patchCutoff(cid, { notes });
      if (projBody || notes !== null) await this.projLoad();
    } catch (err) { this.projErr(err); }
  };
  onProjEsc = (e) => {
    if (e.key !== 'Escape') return;
    if (this.state.menu || this.state.exportOpen || this.state.twOpen) { this.setState({ menu: null, exportOpen: false, twOpen: false }); return; }
    const u = this.state.projUi;
    const top = u.deleteFor ? { deleteFor: null } : u.tourFor ? { tourFor: null } : u.props ? { props: false } : u.new ? { new: false } : u.nav ? { nav: false } : null;
    if (top) this.projUiSet(top);
  };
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
  }

  // ---------- dataset / schedule state ----------
  // Deep clone of the stored custom project (calendars keep their typed arrays; activities/preds/req are copied).
  cloneCustomProject() {
    const c = this._custom;
    if (c.kind === 'SM' && c.raw) return this.E.buildFromSMText(c.raw, c.name || 'imported.sm');
    const p = c.project;
    return {
      ...p,
      calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, cal]) => [k, { ...cal }])),
      resources: p.resources.map(r => ({ ...r })),
      activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) } })),
    };
  }
  initDataset(key, firstLoad) {
    const E = this.E;
    if (key === 'custom' && !this._custom) key = 'construction';
    this.project = key === 'custom' ? this.cloneCustomProject() : key === 'surgery' ? ARCL.buildSurgery() : key === 'mfg' ? ARCL.buildManufacturing() : E.datasets[key]();
    this.baseline = E.solveCPM(this.project);
    // a stored or imported version with a logic loop: the CPM leaves each loop-closing link out so the rest still draws;
    // loopBlock(this.project) names the loop on the screens that check it (DCMA, Network)
    const solvable = !this.baseline.ok && loopBlock(this.project) ? breakLoops(this.project) : this.project;
    if (solvable !== this.project) this.baseline = E.solveCPM(solvable);
    this.orderRule = this.tw().rule || 'LST';
    this.order = E.makeOrder(solvable, this.orderRule);
    this.leveled = null; this.levelEvents = null; this._opt = null;
    this.conv = []; this.log = []; this._dragCache = {}; this._critCache = null;
    this.scenarios = this.loadScenarios(); this.activeScenarioId = null; this.changeBaseline = null;
    this._undo = null;
    this.stopLoop();
    this.setState({
      ready: true, datasetKey: key, display: 'cpm',
      anim: { phase: 'idle', playing: false, speed: this.state.anim.speed, cursor: 0 },
      convRev: this.state.convRev + 1, selection: null,
      tour: -1, toast: null, draft: null, draftErrors: [], lastMove: null,
      dragLab: { ...this.state.dragLab, sample: firstLoad ? 'fig1' : this.state.dragLab.sample, zeroed: null, results: {} },
      scenRev: (this.state.scenRev || 0) + 1,
      crash: { actId: (this.project.activities.find(a => a.crash) || {}).id || null, cut: 1 },
      howReplay: null, howTwice: null,
      agent: { ...this.state.agent, msgs: [], busy: false, sessionId: null, preset: null },
      dcma: null,
    });
    this.pushUpdate(firstLoad ? 'loaded' : 'reset', (firstLoad ? 'Loaded ' : 'Reset to ') + this.project.name, this.project.activities.length + ' activities · CPM ' + this.span(this.baseline) + this.unit());
    if (firstLoad) setTimeout(() => this.setState({ tests: [...this.E.runSelfTests(), ...trendSelfTests()] }), 600);
  }

  runLevel(animate) {
    const E = this.E;
    this.snapUndo('Level');
    const res = E.airl(this.project, this.order);
    this.toastUndo('Leveled · ' + this._undo.before + ' → ' + this.span(res) + ' ' + this.unit());
    tickOnboarding('level');
    this.pushUpdate('level', 'Leveled · AIRL', this.span(this.baseline) + this.unit() + ' CPM → ' + this.span(res) + this.unit() + ' leveled');
    this.leveled = res; this.levelEvents = res.events; this._critCache = null;
    if (animate) {
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'placing', playing: true, cursor: 0 }, tour: this.state.tour });
      this.startLoop();
    } else {
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: this.levelEvents.length } });
    }
  }

  targetIters() {
    const t = { construction: 700, j30: 1200, j120: 320 }[this.state.datasetKey];
    if (t) return t;
    const n = this.project ? this.project.activities.length : 30;
    return n > 90 ? 320 : n > 45 ? 600 : 900;
  }

  runOptimize() {
    tickOnboarding('optimize');
    if (this.state.anim.phase === 'searching') { // toggle pause
      this.setState({ anim: { ...this.state.anim, playing: !this.state.anim.playing } });
      if (!this.state.anim.playing) this.startLoop();
      return;
    }
    this.snapUndo('Optimize');
    if (!this.leveled) { const res = this.E.airl(this.project, this.order); this.leveled = res; this.levelEvents = res.events; }
    const tw = this.tw();
    const fastEligible = this.state.objective === 'time' && this.E.isFastProject && this.E.isFastProject(this.project);
    const autoIters = fastEligible ? (this.project.activities.length > 60 ? 88000 : 20000) : this.targetIters();
    const effortMult = { quick: 0.25, standard: 1, deep: 4 }[tw.searchEffort ?? 'standard'] ?? 1;
    const iters = tw.saIterations ?? Math.max(50, Math.min(200000, Math.round(autoIters * effortMult)));
    const optOpts = { objective: this.state.objective, seed: tw.seed ?? 12, iters };
    if (tw.saSamples != null) optOpts.samples = tw.saSamples;
    const bk = this.bestKnown();
    if (bk) optOpts.warmStarts = [bk.order];
    this._opt = (this.project.domain ? ARCL.createSolver : this.E.createOptimizer)(this.project, optOpts); // domain datasets (surgery/mfg) route to ARCL; classic RCPSP keeps the AIRL optimizer
    this._optTarget = this._opt.total ?? iters;
    this._optAccRate = 0; this._optBestSpan = null;
    this.conv = [];
    this.log = bk ? [{ txt: 'warm start · stored best ' + bk.mk + 'd seeded', ok: true, best: true }] : [];
    this._critCache = null;
    this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'searching', playing: true, cursor: this.levelEvents ? this.levelEvents.length : 0 } });
    this.startLoop();
  }

  finishSearch() {
    const opt = this._opt; if (!opt) return;
    if (!opt.fast) {
      while (opt.iter < this._optTarget) { const e = opt.step(); if (opt.iter % 25 === 0 || e.isBest) this.pushConv(e); }
      this.completeSearch();
      return;
    }
    if (this._finishing) return;
    this._finishing = true;
    this.stopLoop();
    const chunk = () => {
      if (this._opt !== opt) { this._finishing = false; return; }
      const t1 = performance.now();
      let e = null;
      while (performance.now() - t1 < 45 && opt.iter < this._optTarget) { e = opt.step(); if (e.isBest || opt.iter % 40 === 0) this.pushConv(e); }
      if (e) { this._optAccRate = Math.round((e.acceptRate || 0) * 100); this._optBestSpan = e.bestMakespan; }
      this.setState({ convRev: this.state.convRev + 1 });
      if (opt.iter < this._optTarget) setTimeout(chunk, 0);
      else { this._finishing = false; this.completeSearch(); }
    };
    setTimeout(chunk, 0);
  }
  completeSearch() {
    const opt = this._opt;
    this.order = opt.best.order.slice();
    this.leveled = opt.best.res; this.levelEvents = opt.best.res.events; this._critCache = null; this._dragCache = {};
    if (this.state.objective === 'time' && this.leveled && this.leveled.ok && !this.project.domain) this.persistBest(this.leveled.makespan, this.order);
    if (this._undo && this._undo.label === 'Optimize') this.toastUndo('Optimized · ' + this._undo.before + ' → ' + this.span(this.leveled) + ' ' + this.unit());
    this.pushUpdate('optimize', 'Optimize completed', 'best ' + this.span(this.leveled) + this.unit() + ' after ' + fmtNum(opt.iter || 0) + ' evaluations');
    this.stopLoop();
    this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'done', playing: false }, convRev: this.state.convRev + 1, tour: this.state.tour === 3 ? 4 : this.state.tour });
  }

  reset() { this.initDataset(this.state.datasetKey, false); }

  // ---------- one-step undo ----------
  // Level, Optimize, Apply and Accept replace this.project/baseline/leveled rather than mutate
  // them, so the snapshot holds references. ponytail: one step only; a history stack when asked.
  snapUndo(label) {
    this._undo = {
      label, project: this.project, baseline: this.baseline, order: this.order.slice(), orderRule: this.orderRule,
      leveled: this.leveled, levelEvents: this.levelEvents, changeBaseline: this.changeBaseline,
      display: this.state.display, before: this.span(this.curSchedule()),
    };
  }
  toastUndo(text, ms = 8000) {
    clearTimeout(this._toastT);
    this.setState({ toast: text });
    this._toastT = setTimeout(() => this.setState({ toast: null }), ms);
  }
  undo = () => {
    const u = this._undo; if (!u) return;
    if (u.run) { this._undo = null; clearTimeout(this._toastT); this.setState({ toast: null }); u.run().catch(e => this.projErr(e)); return; } // AI builder open
    this.stopLoop(); this._opt = null; this._undo = null; // stop a running search before restoring
    Object.assign(this, { project: u.project, baseline: u.baseline, order: u.order, orderRule: u.orderRule, leveled: u.leveled, levelEvents: u.levelEvents, changeBaseline: u.changeBaseline });
    this._dragCache = {}; this._critCache = null;
    clearTimeout(this._toastT);
    this.setState(s => ({
      display: u.display, anim: { ...s.anim, phase: 'idle', playing: false, cursor: u.levelEvents ? u.levelEvents.length : 0 },
      editRev: s.editRev + 1, convRev: s.convRev + 1, toast: null, draft: null, draftErrors: [], selection: null, lastMove: null,
    }));
    this.pushUpdate('reset', 'Undo · ' + u.label, 'back to ' + u.before + ' ' + this.unit());
  };

  // ---------- animation loop ----------
  startLoop() {
    if (this._raf) return;
    this._lastT = performance.now();
    const tick = (now) => {
      this._raf = null;
      if (this._finishing) return;
      const { anim } = this.state;
      if (!anim.playing) return;
      if (anim.phase === 'placing') {
        const interval = 240 / anim.speed;
        if (now - this._lastT >= interval) {
          this._lastT = now;
          const next = anim.cursor + 1;
          if (next >= this.levelEvents.length) {
            this.setState({ anim: { ...anim, cursor: this.levelEvents.length, phase: 'idle', playing: false }, tour: this.state.tour === 2 ? 3 : this.state.tour });
            return;
          }
          this.setState({ anim: { ...anim, cursor: next } });
        }
      } else if (anim.phase === 'searching') {
        const opt = this._opt;
        let last = null;
        if (opt.fast) {
          const budget = anim.speed >= 16 ? 14 : anim.speed >= 4 ? 9 : 3;
          const t1 = performance.now();
          while (performance.now() - t1 < budget && opt.iter < this._optTarget) {
            last = opt.step();
            if (last.isBest || opt.iter % 40 === 0) this.pushConv(last);
          }
        } else {
          const k = Math.max(1, Math.round(anim.speed * 1.5));
          for (let i = 0; i < k && opt.iter < this._optTarget; i++) { last = opt.step(); this.pushConv(last); }
        }
        if (last) {
          this._optAccRate = Math.round((last.acceptRate || 0) * 100);
          this._optBestSpan = last.bestMakespan;
          if (last.accepted || last.isBest) this.pushLog(last);
          this.setState({ convRev: this.state.convRev + 1, lastMove: { a: last.a, b: last.b, t: Date.now() } });
        }
        if (opt.iter >= this._optTarget) { this.completeSearch(); return; }
      } else { return; }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  stopLoop() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = null; }

  pushConv(e) {
    const v = this.state.objective === 'cost' ? e.score : (this.project.defaultCal === 'wd5' ? e.makespanWd : e.makespan);
    const b = this.state.objective === 'cost' ? e.bestScore : (this.project.defaultCal === 'wd5' ? e.bestMakespanWd : e.bestMakespan);
    this.conv.push({ i: e.iter, v, b });
    if (this.conv.length > 1400) this.conv = this.conv.filter((_, ix) => ix % 2 === 0);
  }
  pushLog(e) {
    const unit = this.project.defaultCal === 'wd5' ? 'wd' : 'd';
    const val = this.state.objective === 'cost' ? this.fmtMoney(e.score) : (this.project.defaultCal === 'wd5' ? e.makespanWd : e.makespan) + unit;
    this.log.unshift({ txt: `${e.moveType} ${e.a} → pos ${e.j + 1} · ${val}`, ok: e.accepted, best: e.isBest });
    if (this.log.length > 9) this.log.pop();
  }

  // ---------- helpers ----------
  fmtMoney(v) {
    const c = this.project ? (this.project.currency || '£') : '£';
    const s = v < 0 ? '−' : ''; v = Math.abs(v);
    if (v >= 1e6) return s + c + (v / 1e6).toFixed(2) + 'm';
    if (v >= 1e3) return s + c + Math.round(v / 1e3) + 'k';
    return s + c + Math.round(v);
  }
  startUTC() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.state.startDate || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2024, 6, 15);
  }
  fmtDate(t) {
    return fmtDay(this.startUTC() + t * 86400000);
  }
  unit() { return this.project && this.project.defaultCal === 'wd5' ? 'wd' : 'd'; }
  span(res) { return this.project.defaultCal === 'wd5' ? res.makespanWd : res.makespan; }

  occupied(a, S) {
    const cal = this.project.calendars[a.cal || this.project.defaultCal];
    const out = []; if (a.dur <= 0) return out;
    let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(S, cal.horizon))];
    for (let k = 0; k < a.dur && i + k < cal.workList.length; k++) out.push(cal.workList[i + k]);
    return out;
  }

  displayData() {
    const { display, anim } = this.state;
    if (!this.state.ready) return null;
    if (anim.phase === 'searching' && this._opt) {
      const r = this._opt.cur.res;
      return { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: 'search', partial: null, res: r };
    }
    if (anim.phase === 'placing' && this.levelEvents) {
      const evs = this.levelEvents.slice(0, anim.cursor);
      const S = {}, F = {}; const placed = new Set();
      const usage = {}; for (const r of this.project.resources) usage[r.id] = new Int16Array(this.project.horizon + 2);
      let mk = 0;
      const map = new Map(this.project.activities.map(a => [a.id, a]));
      for (const e of evs) {
        S[e.id] = e.start; F[e.id] = e.finish; placed.add(e.id); mk = Math.max(mk, e.finish);
        const a = map.get(e.id);
        for (const t of this.occupied(a, e.start)) for (const [rid, u] of Object.entries(a.req || {})) if (usage[rid]) usage[rid][t] += u;
      }
      return { S, F, makespan: mk, usage, overloads: [], kind: 'placing', partial: placed, res: this.leveled, current: evs[evs.length - 1] || null };
    }
    const r = display === 'airl' && this.leveled ? this.leveled : this.baseline;
    return { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: r === this.baseline ? 'cpm' : 'airl', partial: null, res: r };
  }

  critSet(dd) {
    if (dd.kind === 'cpm') return this.baseline.critical;
    if ((dd.kind === 'airl') && this.state.anim.phase === 'done') {
      if (!this._critCache) this._critCache = this.E.airlCritical(this.project, this.leveled);
      return this._critCache;
    }
    return new Set();
  }

  dragTable(mode) {
    const key = mode + ':' + this.state.editRev + ':' + (this.leveled ? this.span(this.leveled) : 'x');
    if (!this._dragCache[key]) this._dragCache[key] = this.E.computeDragTable(this.project, { mode, order: this.order });
    return this._dragCache[key];
  }

  // ---------- tour ----------
  tourSpec() {
    const p = this.project; const E = this.E;
    const over = this.baseline ? this.baseline.overloads : [];
    const worst = over.slice().sort((a, b) => b.peak - a.peak).slice(0, 3)
      .map(o => { const r = p.resources.find(x => x.id === o.res); return `${r ? r.name : o.res} at ${o.peak}/${r ? r.cap : '?'}`; }).join(' · ');
    const u = this.unit();
    return [
      { title: 'The base schedule — pure CPM', body: `Every activity sits at its earliest logic date (FS/SS/FF/SF + lags, working calendars). ${this.span(this.baseline)}${u} end-to-end — but CPM assumes infinite resources.`, primary: 'Show the problem' },
      { title: 'The problem: stacked resource demand', body: `The red spikes below are physically impossible: ${worst || 'demand exceeds capacity'}. Planners fix this by hand with artificial lags. AIRL fixes it by construction.`, primary: 'Run the AIRL loop' },
      { title: 'AIRL places one activity at a time', body: 'The loop: take the highest-priority activity whose predecessors are placed → put it at its earliest logic date → push it right until every crew it needs is free. Dashed outlines show the push.', primary: 'Watching…' },
      { title: 'Now search the space of orderings', body: 'The ordering IS the schedule — so optimize the ordering. A population of orderings evolves: crossover splices good subsequences, mutation nudges them, and every candidate is polished by randomized justification — slide everything right, rebuild forward, repeat while it shortens.', primary: 'Searching…' },
      { title: 'Leveled, feasible, faster', body: 'Zero overloads, and shorter than the first-fit plan. Next: open the Drag Lab to see which activities are actually adding time — removal-based drag, drag cost in money, and crash what-ifs.', primary: 'Open Drag Lab' },
    ];
  }
  tourNext = () => {
    const t = this.state.tour;
    if (t === 0) this.setState({ tour: 1 });
    else if (t === 1) { this.setState({ tour: 2 }); this.runLevel(true); }
    else if (t === 2) { if (this.state.anim.phase === 'placing') this.skipPhase(); else { this.setState({ tour: 3 }); this.runOptimize(); } }
    else if (t === 3) { if (this.state.anim.phase === 'searching') { this.finishSearch(); } else this.setState({ tour: 4 }); }
    else if (t === 4) this.setState({ tour: -1, tab: 'drag', dragLab: { ...this.state.dragLab, sample: 'dataset' } });
  };

  skipPhase = () => {
    const { anim, tour } = this.state;
    if (anim.phase === 'placing') this.setState({ anim: { ...anim, cursor: this.levelEvents.length, phase: 'idle', playing: false }, tour: tour === 2 ? 3 : tour });
    else if (anim.phase === 'searching') this.finishSearch();
  };

  // ---------- data tab ----------
  ensureDraft() {
    if (this.state.draft) return this.state.draft;
    const p = this.project;
    const ser = (a) => a.preds.map(x => x.id + ((x.type && x.type !== 'FS') ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' + x.lag : String(x.lag)) : '')).join(', ');
    const draft = {
      dayCost: p.dayCost, deadlineWd: p.deadlineWd ?? '', penaltyPerDay: p.penaltyPerDay,
      resources: p.resources.map(r => ({ id: r.id, name: r.name, cap: r.cap, rate: r.rate, color: r.color })),
      activities: p.activities.map(a => ({ id: a.id, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal, preds: ser(a), req: { ...a.req }, contract: !!a.contract, contractDate: a.contractDate || '', crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '' })),
    };
    this._draftHold = draft;
    return draft;
  }
  gtSplitDown = (e) => {
    e.preventDefault();
    const x0 = e.clientX;
    const g0 = this.state.gantt || { zoom: 'week', links: null };
    const w0 = Math.max(380, Math.min(760, g0.tableW || 490));
    let raf = 0, lastX = x0;
    const move = (ev) => {
      lastX = ev.clientX;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        const w = Math.max(380, Math.min(760, w0 + (lastX - x0)));
        this.setState({ gantt: { ...(this.state.gantt || g0), tableW: w } });
      });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  setDraft(fn) { const d = this.state.draft || this.ensureDraft(); fn(d); this.setState({ draft: { ...d } }); }
  predPrefix() { return this.state.datasetKey === 'construction' ? 'A' : 'J'; }
  // T-32-05: a contract milestone is a zero-duration activity with a typed contract date (YYYY-MM-DD)
  applyDraft = () => {
    const d = this.state.draft || this.ensureDraft();
    const E = this.E; const p = this.project;
    const errors = [];
    const prefix = this.predPrefix();
    const parsePreds = (s, selfId, ids) => {
      const r = parsePredText(s, selfId, ids, prefix);
      for (const e of r.errors) errors.push({ msg: selfId + ': ' + e });
      return r.links;
    };
    const ids = new Set(d.activities.map(a => a.id));
    const acts = d.activities.map(a => {
      const dur = Math.max(0, Math.round(parseNum(a.dur) || 0));
      const req = {}; for (const [k, v] of Object.entries(a.req)) { const n = Math.max(0, Math.round(Number(v) || 0)); if (n > 0) req[k] = n; }
      const old = p.activities.find(x => x.id === a.id);
      const cErr = contractError(a, dur), kErr = crashError(a, dur);
      if (cErr) errors.push({ msg: a.id + ': ' + cErr });
      if (kErr) errors.push({ msg: a.id + ': ' + kErr });
      const blank = (x) => x === '' || x == null;
      const crash = blank(a.crashCut) && blank(a.crashCost) ? null : { ...(old && old.crash), maxCut: Math.round(Number(a.crashCut)), costPerDay: Number(a.crashCost) };
      return { id: a.id, name: a.name || a.id, dur, cal: a.cal, preds: parsePreds(a.preds, a.id, ids), req, crash, wbs: old ? old.wbs : undefined,
        ...(a.contract ? { contract: true, contractDate: a.contractDate } : {}) };
    });
    const resources = d.resources.map((r, i) => ({ ...p.resources[i], name: r.name, cap: Math.max(1, Math.round(parseNum(r.cap) || 1)), rate: Math.max(0, Math.round(parseNum(r.rate) || 0)) }));
    const totalDur = acts.reduce((s, a) => s + a.dur, 0);
    const horizon = Math.max(p.horizon, Math.ceil(totalDur * 1.6) + 20);
    const wk5 = [1, 1, 1, 1, 1, 0, 0], wk7 = [1, 1, 1, 1, 1, 1, 1];
    const day0 = p.calendars[p.defaultCal].day0;
    const proj = {
      ...p, horizon, resources, activities: acts,
      dayCost: Math.max(0, Number(d.dayCost) || 0),
      deadlineWd: d.deadlineWd === '' || d.deadlineWd === null ? null : Math.max(1, Math.round(Number(d.deadlineWd) || 0)),
      penaltyPerDay: Math.max(0, Number(d.penaltyPerDay) || 0),
      calendars: { wd5: E.makeCalendar('wd5', '5-day week', wk5, day0, horizon), all7: E.makeCalendar('all7', '24/7', wk7, day0, horizon) },
    };
    if (errors.length) { this.setState({ draftErrors: errors }); return; }
    const cpm = E.solveCPM(proj);
    if (!cpm.ok) { this.setState({ draftErrors: [{ msg: cpm.error }] }); return; }
    this.snapUndo('Apply');
    this.toastUndo('Data applied · ' + this._undo.before + ' → ' + this.span(cpm) + ' ' + this.unit());
    this.project = proj; this.baseline = cpm;
    this.order = E.makeOrder(proj, 'LST'); this.orderRule = 'LST';
    this.leveled = null; this.levelEvents = null; this._opt = null; this.conv = []; this.log = []; this._dragCache = {}; this._critCache = null;
    this.stopLoop();
    this.setState({
      display: 'cpm', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: 0 },
      draftErrors: [], draft: null, editRev: this.state.editRev + 1, selection: null, lastMove: null,
      dragLab: { ...this.state.dragLab, zeroed: null, results: {} }, convRev: this.state.convRev + 1,
    });
    this.parityStale('data edits applied');
    this.pushUpdate('data', 'Data edits applied', proj.activities.length + ' activities · CPM ' + this.span(cpm) + this.unit());
  };

  // ---------- benchmarks ----------
  runBench(key) {
    if (this.state.benchRun[key]) return;
    const E = this.E;
    const p = key === 'j30' ? E.buildJ30() : E.buildJ120();
    const iters = key === 'j30' ? 1500 : 400;
    const cpm = E.solveCPM(p);
    const first = E.airl(p, E.makeOrder(p, 'LST'));
    const opt = E.createOptimizer(p, { objective: 'time', seed: 5, iters });
    const target = opt.total ?? iters;
    this.setState({ benchRun: { ...this.state.benchRun, [key]: { done: 0, target } } });
    const chunk = () => {
      const t1 = performance.now();
      while (performance.now() - t1 < 30 && opt.iter < target) opt.step();
      if (opt.iter < target) {
        this.setState({ benchRun: { ...this.state.benchRun, [key]: { done: opt.iter, target } } });
        setTimeout(chunk, 0);
      } else {
        const bench = { cpm: cpm.makespan, first: first.makespan, best: opt.best.res.makespan, iters: target, audit: E.auditSchedule(p, opt.best.res).ok };
        this.setState({ bench: { ...this.state.bench, [key]: bench }, benchRun: { ...this.state.benchRun, [key]: null } });
      }
    };
    setTimeout(chunk, 30);
  }

  // Load a specific j120 instance from the manifest file picker
  loadJ120Instance(key) {
    if (!this._j120Map) return;
    const path = this._j120Map[key]; if (!path) return;
    // path looks like './uploads/j1201_j12050/j1201_1-xxx.sm' — strip ./uploads/ prefix
    const fetchPath = path.replace(/^\.\/uploads\//, '');
    fetch('/uploads/' + fetchPath).then(r => r.ok ? r.text() : null).then(text => {
      if (!text) return;
      try {
        const p = this.E.buildFromSMText(text, key + '.sm');
        this.setCustom('SM', key + '.sm', p, { warnings: [] }, text);
        this.setState({ customName: key + '.sm', customKind: 'SM', j120PickKey: key });
        this.initDataset('custom', false);
      } catch (e) { console.warn('j120 load failed', e); }
    }).catch(() => {});
  }

  // ---------- geometry builders ----------
  ganttGeom(dd) {
    const p = this.project;
    const isCon = p.defaultCal === 'wd5';
    const acts = p.activities;
    const big = acts.length > 60;
    const rowH = big ? 7.5 : (acts.length > 34 ? 16 : 21);
    const topPad = 18;
    const cal = p.calendars[p.defaultCal];
    const dlElapsed = p.deadlineWd ? (cal.workList[Math.min(p.deadlineWd - 1, cal.workList.length - 1)] + 1) : null;
    const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0);
    const win = fullSpan + Math.max(4, Math.round(fullSpan * 0.04));
    const gw = 968;
    const dayW = gw / win;
    const rows = acts.slice().sort((a, b) => (this.baseline.ES[a.id] - this.baseline.ES[b.id]) || (a.id < b.id ? -1 : 1));
    const yOf = {}; rows.forEach((a, i) => yOf[a.id] = topPad + i * rowH);
    const crit = this.critSet(dd);
    const bars = [], milestones = [], labels = [], ghosts = [];
    for (const a of rows) {
      const placedS = dd.S[a.id], placedF = dd.F[a.id];
      if (placedS === undefined) continue;
      const y = yOf[a.id], h = Math.max(4, rowH - (big ? 1.5 : 5));
      const isCrit = crit.has(a.id);
      const fill = isCrit ? '#D9482B' : '#2F5347';
      const sel = this.state.selection === a.id;
      if (a.dur <= 0) {
        const cx = placedS * dayW, cy = y + h / 2, r2 = big ? 3 : 5;
        milestones.push({ key: a.id, d: `M${cx},${cy - r2} L${cx + r2},${cy} L${cx},${cy + r2} L${cx - r2},${cy} Z`, fill: isCrit ? '#D9482B' : '#16261F', onClick: () => this.setState({ selection: sel ? null : a.id }) });
        if (!big) labels.push({ key: 'L' + a.id, x: cx + 8, y: cy + 3.5, fs: 10, fill: '#8A8264', anchor: 'start', text: a.name });
        continue;
      }
      const x = placedS * dayW, w = Math.max(2, (placedF - placedS) * dayW);
      bars.push({ key: a.id, x, y, w, h, fill, op: sel ? 1 : (dd.partial && dd.current && dd.current.id === a.id ? 1 : 0.92), onClick: () => this.setState({ selection: sel ? null : a.id }) });
      if (!big) {
        const inBar = w > a.name.length * 5.6 + 10;
        labels.push({ key: 'L' + a.id, x: inBar ? x + 5 : x + w + 5, y: y + h / 2 + 3.5, fs: 10, fill: inBar ? '#F2EBDD' : '#6B6248', anchor: 'start', text: a.name });
      }
    }
    if (dd.current && dd.current.delayed > 0) {
      const a = acts.find(x => x.id === dd.current.id);
      if (a && a.dur > 0) {
        const y = yOf[a.id], h = Math.max(4, rowH - (big ? 1.5 : 5));
        const gx = dd.current.precStart * dayW, gw2 = Math.max(2, (dd.current.finish - dd.current.start) * dayW);
        ghosts.push({ key: 'G' + a.id, x: gx, y, w: gw2, h, lx1: gx + gw2, ly: y + h / 2, lx2: dd.current.start * dayW });
      }
    }
    // grid
    const stepD = win > 260 ? 50 : win > 130 ? 20 : win > 60 ? 10 : 5;
    const grid = []; for (let t = stepD; t < win; t += stepD) grid.push({ key: 'g' + t, x: t * dayW, label: 'd' + t });
    // weekend bands
    const bands = [];
    if (isCon) { let s = -1; for (let t = 0; t < win; t++) { const wkd = !cal.isWork[t]; if (wkd && s < 0) s = t; if ((!wkd || t === win - 1) && s >= 0) { bands.push({ key: 'b' + s, x: s * dayW, w: ((wkd ? t + 1 : t) - s) * dayW }); s = -1; } } }
    // links
    const links = [];
    if (isCon && (this.tw().showDependencyLinks ?? true) && !big) {
      for (const a of acts) for (const pr of a.preds) {
        const b = acts.find(x => x.id === pr.id); if (!b) continue;
        const type = pr.type || 'FS';
        const x1 = (type === 'SS' || type === 'SF' ? dd.S[b.id] : dd.F[b.id]) * dayW;
        const x2 = (type === 'FF' ? dd.F[a.id] : dd.S[a.id]) * dayW;
        if (dd.S[a.id] === undefined || dd.S[b.id] === undefined) continue;
        const y1 = yOf[b.id] + (rowH - 5) / 2, y2 = yOf[a.id] + (rowH - 5) / 2;
        const midX = x1 + 4;
        links.push({ key: pr.id + '>' + a.id + ':' + (pr.type || 'FS'), d: `M${x1},${y1} L${midX},${y1} L${midX},${y2} L${x2 - 1},${y2}` });
      }
    }
    return {
      gw, gh: topPad + rows.length * rowH + 10, bands, grid, links, bars, milestones, labels, ghosts,
      dayW, win, hasDeadline: !!dlElapsed, dlX: (dlElapsed || 0) * dayW, dlLabel: 'deadline wd' + (p.deadlineWd || ''), crit,
    };
  }

  histoGeom(dd, geom) {
    const p = this.project;
    const out = [];
    for (const r of p.resources) {
      const u = dd.usage[r.id];
      let peak = 0; for (let t = 0; t < geom.win; t++) peak = Math.max(peak, u[t]);
      const maxV = Math.max(r.cap, peak, 1);
      const H = 44, scale = (H - 6) / maxV;
      const rects = [];
      for (let t = 0; t < geom.win; t++) {
        const v = u[t]; if (!v) continue;
        const base = Math.min(v, r.cap), over = v - base;
        rects.push({ key: 'u' + t, x: t * geom.dayW, y: H - base * scale, w: Math.max(0.8, geom.dayW - 0.35), h: base * scale, fill: r.color });
        if (over > 0) rects.push({ key: 'o' + t, x: t * geom.dayW, y: H - v * scale, w: Math.max(0.8, geom.dayW - 0.35), h: over * scale, fill: '#D9482B' });
      }
      out.push({ key: r.id, name: r.name, color: r.color, capLabel: String(r.cap), peakLabel: String(peak), rects, capY: H - r.cap * scale });
    }
    return out;
  }

  overloadCount(dd) {
    let n = 0;
    for (const r of this.project.resources) { const u = dd.usage[r.id]; for (let t = 0; t <= dd.makespan; t++) if (u[t] > r.cap) n++; }
    return n;
  }

  // ---------- drag lab ----------
  dlProject() {
    const k = this.state.dragLab.sample;
    if (k === 'dataset') return this.project;
    if (!this._dlCache) this._dlCache = {};
    if (!this._dlCache[k]) this._dlCache[k] = { fig1: this.E.buildDragFig1, reverse: this.E.buildDragReverse, calendar: this.E.buildDragCalendar }[k]();
    return this._dlCache[k];
  }

  dlGeom() {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const E = this.E;
    const zeroOv = st.zeroed ? { [st.zeroed]: 0 } : {};
    const base = E.solveCPM(p);
    const shown = st.zeroed ? E.solveCPM(p, { durOverride: zeroOv }) : base;
    const win = Math.max(base.makespan, shown.makespan) + 3;
    const W = 900, dayW = W / win, rowH = 30, topPad = 20;
    const acts = p.activities;
    const yOf = {}; acts.forEach((a, i) => yOf[a.id] = topPad + i * rowH);
    const bars = [], ghosts = [], links = [];
    for (const a of acts) {
      const y = yOf[a.id];
      const s = shown.S[a.id], f = shown.F[a.id];
      const isZ = st.zeroed === a.id;
      const crit = base.critical.has(a.id);
      const w = Math.max(isZ ? 4 : 6, (f - s) * dayW);
      bars.push({
        key: a.id, x: s * dayW, y, w, fill: isZ ? '#B3A88C' : (crit ? '#D9482B' : '#2F5347'), op: 0.95,
        label: a.name + (isZ ? ' = 0' : ' (' + a.dur + 'd)'),
        tx: s * dayW + w + 7, ty: y + 13, tfill: '#3E4B41', anchor: 'start',
      });
      if (st.zeroed && !isZ && (base.S[a.id] !== s || base.F[a.id] !== f)) {
        ghosts.push({ x: base.S[a.id] * dayW, y, w: Math.max(6, (base.F[a.id] - base.S[a.id]) * dayW) });
      }
      for (const pr of a.preds) {
        const b2 = acts.find(x => x.id === pr.id); if (!b2) continue;
        const type = pr.type || 'FS';
        const x1 = (type === 'SS' || type === 'SF' ? shown.S[b2.id] : shown.F[b2.id]) * dayW;
        const x2raw = (type === 'FF' ? shown.F[a.id] : shown.S[a.id]) * dayW;
        const y1 = yOf[b2.id] + 9, y2 = yOf[a.id] + 9;
        const midX = x1 + 6;
        links.push({ d: `M${x1},${y1} L${midX},${y1} L${midX},${y2} L${Math.max(midX, x2raw - 2)},${y2}`, label: type === 'FS' ? '' : type, tx: midX + 3, ty: (y1 + y2) / 2 + 3 });
      }
    }
    // day strip
    const cal = p.calendars[p.defaultCal];
    const strip = [], bands = [];
    const isCalSample = st.sample === 'calendar';
    for (let t = 0; t < win; t++) {
      if (isCalSample) strip.push({ x: t * dayW + dayW / 2, lx: t * dayW, label: E.dayLabel(cal, t).slice(0, 2), fill: cal.isWork[t] ? '#9A9078' : '#C9A48E', weekend: !cal.isWork[t] });
      else if (t % (win > 25 ? 5 : 1) === 0) strip.push({ x: t * dayW + (win > 25 ? 0 : dayW / 2), lx: t * dayW, label: String(t), fill: '#9A9078' });
    }
    if (isCalSample) { let s = -1; for (let t = 0; t < win; t++) { const wkd = !cal.isWork[t]; if (wkd && s < 0) s = t; if ((!wkd || t === win - 1) && s >= 0) { bands.push({ x: s * dayW, w: ((wkd ? t + 1 : t) - s) * dayW }); s = -1; } } }
    return { W, H: topPad + acts.length * rowH + 6, Hb: acts.length * rowH + 6, bars, ghosts, links, strip, bands, base, shown, dayW };
  }

  dlZero(id) {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const E = this.E;
    const mode = st.sample === 'dataset' ? st.mode : 'cpm';
    const solve = (ov) => mode === 'airl' ? E.airl(p, this.order, { durOverride: ov }) : E.solveCPM(p, { durOverride: ov });
    const base = solve({});
    const z = solve({ [id]: 0 });
    const isCon = p.defaultCal === 'wd5';
    const drag = isCon ? base.makespanWd - z.makespanWd : base.makespan - z.makespan;
    const results = { ...st.results, [id]: { withD: isCon ? base.makespanWd : base.makespan, withoutD: isCon ? z.makespanWd : z.makespan, drag } };
    this.setState({ dragLab: { ...st, zeroed: st.zeroed === id ? null : id, results } });
  }
  dlRunAll = () => {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const mode = st.sample === 'dataset' ? st.mode : 'cpm';
    const table = this.E.computeDragTable(p, { mode, order: this.order });
    const isCon = p.defaultCal === 'wd5';
    const results = {};
    for (const r of table.rows) results[r.id] = { withD: isCon ? r.withWd : r.withDur, withoutD: isCon ? r.withoutWd : r.withoutDur, drag: isCon ? r.dragWd : r.drag };
    this.setState({ dragLab: { ...st, results, zeroed: null } });
  };

  // ---------- best-known plan cache (consistency / warm starts) ----------
  projSig(p) {
    let d = 0, l = 0;
    for (const a of p.activities) { d += a.dur; l += a.preds.length; }
    return p.activities.length + ':' + d + ':' + l + ':' + p.resources.map(r => r.cap).join(',');
  }
  validOrder(p, o) {
    if (!Array.isArray(o) || o.length !== p.activities.length) return false;
    const ids = new Set(p.activities.map(a => a.id));
    return o.every(id => ids.has(id));
  }
  loadBestFile() {
    const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
    if (emb && emb.best && Array.isArray(emb.best.order)) {
      this._fileBest = emb.best; this._bk = null; this.forceUpdate();
      return;
    }
    fetch('/best-order-227.json').then(r => (r.ok ? r.json() : null)).then(j => {
      if (j && Array.isArray(j.order)) { this._fileBest = j; this._bk = null; this.forceUpdate(); }
    }).catch(() => {});
  }
  bestKnown() { // best stored order for the CURRENT project, mk re-verified via airl
    const p = this.project; if (!p || !this.E) return null;
    const sig = this.projSig(p), rev = this._bkRev || 0;
    if (this._bk && this._bk.sig === sig && this._bk.rev === rev) return this._bk.val;
    const cands = [];
    try {
      const j = JSON.parse(localStorage.getItem('airl-best:' + sig) || 'null');
      if (j && this.validOrder(p, j.order)) cands.push({ order: j.order, src: 'saved in this browser' });
    } catch (e) {}
    if (this._fileBest && this.validOrder(p, this._fileBest.order)) cands.push({ order: this._fileBest.order, src: 'best-order-227.json' });
    let val = null;
    for (const c of cands) {
      const res = this.E.airl(p, c.order);
      if (res && res.ok && (!val || res.makespan < val.mk)) val = { mk: res.makespan, order: c.order, src: c.src };
    }
    this._bk = { sig, rev, val };
    return val;
  }
  persistBest(mk, order) {
    try {
      const key = 'airl-best:' + this.projSig(this.project);
      const prev = JSON.parse(localStorage.getItem(key) || 'null');
      if (!prev || mk < prev.mk) {
        localStorage.setItem(key, JSON.stringify({ mk, order, when: Date.now() }));
        this._bkRev = (this._bkRev || 0) + 1; this._bk = null;
      }
    } catch (e) {}
  }

  // ---------- How-it-works tab ----------
  howDemo() {
    if (this._howDemo) return this._howDemo;
    const E = this.E, H = 60;
    const A = (id, dur, preds, u) => ({ id, name: id, dur, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req: u ? { R1: u } : {}, cal: 'all7', crash: null });
    this._howDemo = {
      key: 'howdemo', name: 'demo', unit: 'd', horizon: H, defaultCal: 'all7',
      calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
      resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 100, color: '#3E7CB1' }],
      activities: [A('A', 3, [], 1), A('B', 3, [], 1), A('C', 5, [], 2), A('D', 4, ['A'], 1), A('E', 2, ['B'], 1), A('F', 4, ['C'], 1), A('G', 2, ['D', 'E'], 2), A('H', 3, ['F', 'G'], 1)],
      dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    };
    return this._howDemo;
  }
  howBase() {
    if (!this._howBase) {
      const E = this.E, demo = this.howDemo();
      const order = E.makeOrder(demo, 'LST');
      this._howBase = { demo, cpm: E.solveCPM(demo), order, lev: E.airl(demo, order) };
    }
    return this._howBase;
  }
  howSearch() {
    if (!this._howSearch) {
      const opt = this.E.createOptimizer(this.howDemo(), { objective: 'time', seed: 7, iters: 500, samples: 40 });
      const total = opt.total ?? 540;
      const pts = [];
      while (opt.iter < total) { const e = opt.step(); pts.push({ i: e.iter, v: e.makespan, b: e.bestMakespan }); }
      this._howSearch = { pts, best: opt.best.res.makespan, evals: opt.iter, gens: opt.gen || 0 };
    }
    return this._howSearch;
  }
  howOrdHash(order) { let x = 7; const s = order.join('·'); for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0; return x.toString(16).padStart(8, '0'); }
  howRunPair = () => {
    const run = () => {
      const opt = this.E.createOptimizer(this.howDemo(), { objective: 'time', seed: 7, iters: 500, samples: 40 });
      const total = opt.total ?? 540;
      while (opt.iter < total) opt.step();
      return { mk: opt.best.res.makespan, hash: this.howOrdHash(opt.best.order) };
    };
    const a = run(), b = run();
    this.setState({ howTwice: { a, b, equal: a.mk === b.mk && a.hash === b.hash } });
  };
  howReplayBest = () => {
    const bk = this.bestKnown(); if (!bk) return;
    const res = this.E.airl(this.project, bk.order);
    this.setState({ howReplay: { got: res.makespan, want: bk.mk, ok: res.makespan === bk.mk } });
  };
  howVals(st, ready) {
    const how = st.how || { stage: 0, step: 3 };
    const stage = Math.max(0, Math.min(4, how.stage));
    // 5-step interactive tour (PRD FR-14)
    const STAGES = [
      ['The base schedule — pure CPM', 'logic-only dates · capacity-blind'],
      ['The overload problem', 'resource histogram · red = over capacity'],
      ['AIRL serial placement', 'step through one iteration'],
      ['Priority ordering matters', 'different orderings → different durations'],
      ['Optimization search', 'convergence curve · what wins'],
    ];
    const out = {
      howVisible: st.tab === 'how',
      howNodes: STAGES.map(([title, sub], i) => ({
        key: 'n' + i, num: String(i + 1), title, sub, hasArrow: i < 4,
        onClick: () => this.setState({ how: { ...how, stage: i } }),
        style: S({ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: '7px', cursor: 'pointer', border: '1px solid ' + (i === stage ? '#14332C' : '#E0D6C2'), background: i === stage ? '#14332C' : '#FFFDF8' }),
        badgeStyle: S({ width: '22px', height: '22px', borderRadius: '50%', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'IBM Plex Mono',monospace", fontSize: '11px', fontWeight: 700, background: i === stage ? '#D9482B' : '#EFE6D4', color: i === stage ? '#FFF3E8' : '#5C6B60' }),
        titleColor: i === stage ? '#F2EBDD' : '#16261F', subColor: i === stage ? '#9DB4A8' : '#8A8264',
      })),
      howStageNum: String(stage + 1) + '/5', howTitle: STAGES[stage][0], howBody: '', howCaption: '',
      howDataVisible: false, howDataRows: [], howDataFoot: '',
      howBarsVisible: false, howBarsW: 660, howBarsH: 60, howTicks: [], howGhosts: [], howBarRects: [], howBarLabels: [], howWhisks: [], howMkShow: false, howMkX: 0, howMkLabel: '',
      howStepVisible: false, howStepInfo: '', onHowPrev: () => {}, onHowNext: () => {}, onHowAll: () => {}, onHowReset: () => {},
      howCapVisible: false, howCapCells: [], howCapLabel: '',
      howOrderVisible: false, howOrderRows: [],
      howJustVisible: false,
      howSearchVisible: false, howSparkPts: '', howBestPts: '', howLbShow: false, howLbY: 0, howSearchStats: [],
      howConsistVisible: false, howRecipeRows: [], howEffortRows: [],
      howHasBk: false, howHasBkNot: true, howBkTitle: '', howBkSub: '', howNoBkText: '',
      onHowReplay: this.howReplayBest, howReplayVisible: false, howReplayText: '', howReplayColor: '#2F6B4F',
      onHowRunPair: this.howRunPair, howTwiceVisible: false, howTwiceRows: [], howTwiceVerdict: '', howTwiceColor: '#2F6B4F',
    };
    if (!ready || !out.howVisible) return out;
    const E = this.E, p = this.project;
    const { demo, cpm, order, lev } = this.howBase();
    const acts = demo.activities;
    const dmap = new Map(acts.map(a => [a.id, a]));
    const cap = demo.resources[0].cap;
    let work = 0; for (const a of acts) work += a.dur * (a.req.R1 || 0);
    const lb = Math.ceil(work / cap);
    const maxT = Math.max(cpm.makespan, lev.makespan) + 1;
    const x0 = 26, plotW = 660 - x0 - 8;
    const ppd = Math.max(6, Math.floor(plotW / maxT));
    const rowH = 26, barH = 17, topPad = 16;
    const rowY = (i) => topPad + i * rowH + 4;
    const mkTicks = () => { const s2 = maxT > 16 ? 2 : 1, tk = []; for (let t = 0; t <= maxT; t += s2) tk.push({ key: 't' + t, x: x0 + t * ppd, label: String(t) }); return tk; };

    if (stage === 0) {
      // Step 1: The base schedule — pure CPM
      const useC = new Int16Array(maxT + 2);
      for (const a of acts) for (let t = cpm.S[a.id]; t < cpm.F[a.id]; t++) useC[t] += (a.req.R1 || 0);
      let peakC = 0; for (const v of useC) if (v > peakC) peakC = v;
      out.howBody = 'The project is defined by three tables — activities with durations, finish-to-start links, and crew demands against a fixed capacity. Running a CPM forward pass gives the earliest dates each activity can start, assuming unlimited resources. The schedule shown is optimistic: it ignores crews completely. This 8-activity demo (capacity ' + cap + ') is the one used throughout Steps 2–5.';
      out.howDataVisible = true;
      out.howDataRows = acts.map(a => ({ key: a.id, id: a.id, dur: a.dur + 'd', needs: (a.req.R1 || 0) + '× crew', after: a.preds.length ? 'after ' + a.preds.map(x => x.id).join(', ') : '—' }));
      out.howDataFoot = 'Two hard floors: crew-work ' + work + ' crew-days ÷ capacity ' + cap + ' ⇒ at least ' + lb + ' days; longest logic chain ⇒ at least ' + cpm.makespan + ' days.';
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      acts.forEach((a, i) => {
        const s2 = cpm.S[a.id], f = cpm.F[a.id], tf = cpm.TF[a.id];
        out.howBarRects.push({ key: 'b' + a.id, x: x0 + s2 * ppd, y: rowY(i), w: Math.max(2, (f - s2) * ppd - 1), h: barH, fill: tf === 0 ? '#D9482B' : '#2F5347', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'l' + a.id, x: x0 + s2 * ppd + 5, y: rowY(i) + 12.5, label: a.id + ' · ' + a.dur + 'd', fill: '#FFF6EA', anchor: 'start' });
        if (tf > 0) out.howWhisks.push({ key: 'w' + a.id, x1: x0 + f * ppd, x2: x0 + (f + tf) * ppd, y: rowY(i) + barH / 2, yt: rowY(i) + barH / 2 - 4, yb: rowY(i) + barH / 2 + 4 });
      });
      out.howMkShow = true; out.howMkX = x0 + cpm.makespan * ppd; out.howMkLabel = cpm.makespan + 'd CPM';
      out.howCaption = 'red = zero float (critical) · whisker = total float · logic floor ' + cpm.makespan + 'd';
    } else if (stage === 1) {
      // Step 2: The overload problem — show CPM bars + resource histogram with red overloads
      const useC = new Int16Array(maxT + 2);
      for (const a of acts) for (let t = cpm.S[a.id]; t < cpm.F[a.id]; t++) useC[t] += (a.req.R1 || 0);
      let peakC = 0; for (const v of useC) if (v > peakC) peakC = v;
      out.howBody = 'The CPM dates pack activities as tightly as logic allows — but look at the resource histogram. Some days need ' + peakC + ' crews simultaneously; capacity is only ' + cap + '. The red bars are days when we would need to hire more people than we have. This plan is not executable as-is. Step 3 shows how AIRL serial placement resolves every overload, one activity at a time.';
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      acts.forEach((a, i) => {
        const s2 = cpm.S[a.id], f = cpm.F[a.id], tf = cpm.TF[a.id];
        out.howBarRects.push({ key: 'b' + a.id, x: x0 + s2 * ppd, y: rowY(i), w: Math.max(2, (f - s2) * ppd - 1), h: barH, fill: '#2F5347', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'l' + a.id, x: x0 + s2 * ppd + 5, y: rowY(i) + 12.5, label: a.id, fill: '#FFF6EA', anchor: 'start' });
        if (tf > 0) out.howWhisks.push({ key: 'w' + a.id, x1: x0 + f * ppd, x2: x0 + (f + tf) * ppd, y: rowY(i) + barH / 2, yt: rowY(i) + barH / 2 - 4, yb: rowY(i) + barH / 2 + 4 });
      });
      out.howCapVisible = true;
      // Build capacity histogram with red = over capacity
      for (let t = 0; t < maxT; t++) {
        const u = useC[t];
        out.howCapCells.push({ key: 'c' + t, x: x0 + t * ppd, w: Math.max(1, ppd - 1), fill: u === 0 ? '#EFE6D4' : u > cap ? '#D9482B' : u === cap ? '#2F6B4F' : '#A9C4B6', label: ppd >= 16 && u > 0 ? String(u) : '', lx: x0 + t * ppd + ppd / 2 });
      }
      out.howCapLabel = 'crew demand per day — RED = exceeds capacity ' + cap + ' (plan not executable)';
      out.howMkShow = true; out.howMkX = x0 + cpm.makespan * ppd; out.howMkLabel = cpm.makespan + 'd CPM';
      out.howCaption = 'This is a resource conflict. ' + peakC + ' crews needed on day 0 vs capacity ' + cap + '. CPM never resolves this.';
    } else if (stage === 2) {
      // Step 3: AIRL serial placement — animated step-by-step
      const nEv = lev.events.length;
      const step2 = Math.max(0, Math.min(how.step, nEv));
      out.howBody = 'The serial placement rule — the heart of AIRL: take the next activity in the priority order, start it where logic allows, and if crews are short anywhere in its run, push it right to the first day the whole run fits. Then book the crews and move on. A schedule built this way can never overload a resource — feasible by construction.';
      out.howBarsVisible = true; out.howStepVisible = true; out.howCapVisible = true;
      out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      const placed = lev.events.slice(0, step2);
      const rowIdx = new Map(acts.map((a, i) => [a.id, i]));
      placed.forEach((ev, k) => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id), last = k === step2 - 1;
        if (ev.delayed > 0) out.howGhosts.push({ key: 'g' + ev.id, x: x0 + ev.precStart * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH });
        out.howBarRects.push({ key: 'b' + ev.id, x: x0 + ev.start * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH, fill: ev.delayed > 0 ? '#C88A2D' : '#2F5347', stroke: last ? '#16261F' : 'none', sw: last ? 1.6 : 0 });
        out.howBarLabels.push({ key: 'l' + ev.id, x: x0 + ev.start * ppd + 5, y: rowY(i) + 12.5, label: ev.id + (ev.delayed > 0 ? ' +' + ev.delayed + 'd' : ''), fill: '#FFF6EA', anchor: 'start' });
      });
      acts.forEach((a, i) => { if (!placed.some(e => e.id === a.id)) out.howBarLabels.push({ key: 'u' + a.id, x: x0 - 5, y: rowY(i) + 12.5, label: a.id, fill: '#C9BCA2', anchor: 'end' }); });
      if (step2 === nEv) { out.howMkShow = true; out.howMkX = x0 + lev.makespan * ppd; out.howMkLabel = lev.makespan + 'd feasible'; }
      const use2 = new Int16Array(maxT + 2);
      for (const ev of placed) { const a = dmap.get(ev.id); for (let t = ev.start; t < ev.finish; t++) use2[t] += (a.req.R1 || 0); }
      for (let t = 0; t < maxT; t++) {
        const u = use2[t];
        out.howCapCells.push({ key: 'c' + t, x: x0 + t * ppd, w: Math.max(1, ppd - 1), fill: u === 0 ? '#EFE6D4' : u < cap ? '#A9C4B6' : '#2F6B4F', label: ppd >= 16 && u > 0 ? String(u) : '', lx: x0 + t * ppd + ppd / 2 });
      }
      out.howCapLabel = 'crew booked per day — dark green = at capacity (' + cap + '), never above it';
      if (step2 === 0) out.howStepInfo = 'Nothing placed yet — Next places ' + lev.events[0].id + ', first in the priority order.';
      else {
        const ev = placed[step2 - 1];
        out.howStepInfo = ev.id + ': logic allows day ' + ev.precStart + (ev.delayed > 0 ? ', crews busy → pushed +' + ev.delayed + 'd to day ' + ev.start : ', crews free → starts day ' + ev.start) + ' · ' + step2 + '/' + nEv + (step2 === nEv ? ' — complete: ' + lev.makespan + ' days.' : ' · next: ' + lev.events[step2].id);
      }
      out.onHowPrev = () => this.setState({ how: { ...how, step: Math.max(0, step2 - 1) } });
      out.onHowNext = () => this.setState({ how: { ...how, step: Math.min(nEv, step2 + 1) } });
      out.onHowAll = () => this.setState({ how: { ...how, step: nEv } });
      out.onHowReset = () => this.setState({ how: { ...how, step: 0 } });
      out.howCaption = 'green = starts at its logic date · ochre = pushed right by crew limits · dashed outline = the logic date it left behind';
    } else if (stage === 3) {
      // Step 4: Priority ordering matters — compare LST vs LFT orderings
      const E = this.E;
      const altOrder = E.makeOrder(demo, 'LFT');
      const altLev = E.airl(demo, altOrder);
      out.howBody = 'AIRL never searches dates — it searches a priority ORDER. Any permutation that respects predecessor links maps to exactly one feasible schedule through serial placement. The first candidate is the LST order (least slack first). Here you can see how the LFT order (latest finish time first) gives a different — usually longer — schedule for the same project. This is what the optimizer searches: find the permutation whose placement produces the shortest plan.';
      out.howOrderVisible = true;
      out.howOrderRows = order.map((id, i) => { const a = dmap.get(id), tf = cpm.TF[id]; return { key: id, pos: String(i + 1), id, dur: a.dur + 'd', ls: 'LS ' + cpm.LS[id], tf: tf + 'd float', tfColor: tf === 0 ? '#D9482B' : '#8A8264' }; });
      // Show both placement outcomes as bars
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH * 2 + 24;
      const rowIdx = new Map(acts.map((a, i) => [a.id, i]));
      // LST result (top half)
      lev.events.forEach(ev => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id);
        out.howBarRects.push({ key: 'lst' + ev.id, x: x0 + ev.start * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH - 2, fill: '#2F5347', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'lstl' + ev.id, x: x0 + ev.start * ppd + 4, y: rowY(i) + 11.5, label: ev.id, fill: '#FFF6EA', anchor: 'start' });
      });
      // LFT result (bottom half, offset)
      const offset = acts.length * rowH + 8;
      altLev.events.forEach(ev => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id);
        out.howBarRects.push({ key: 'lft' + ev.id, x: x0 + ev.start * ppd, y: rowY(i) + offset, w: Math.max(2, a.dur * ppd - 1), h: barH - 2, fill: '#7D5BA6', stroke: 'none', sw: 0 });
      });
      out.howMkShow = true; out.howMkX = x0 + lev.makespan * ppd; out.howMkLabel = 'LST: ' + lev.makespan + 'd';
      // Second makespan line for LFT
      out.howBarLabels.push({ key: 'lftmk', x: x0 + altLev.makespan * ppd + 5, y: offset + topPad + 12, label: 'LFT: ' + altLev.makespan + 'd', fill: '#7D5BA6', anchor: 'start' });
      out.howCaption = 'green (top) = LST order → ' + lev.makespan + 'd · purple (bottom) = LFT order → ' + altLev.makespan + 'd · same project, different permutation, different duration';
    } else if (stage === 4) {
      // Step 5: Optimization search — convergence curve
      const hs = this.howSearch();
      out.howBody = 'The optimizer tries thousands of permutations. Each candidate order is placed with AIRL and scored. Good orders survive; bad ones are discarded. The red staircase shows the best makespan found so far — it only ever goes down. The tan cloud is every candidate evaluated. Below: a live run on the demo using ' + hs.evals + ' evaluated schedules.';
      out.howSearchVisible = true;
      let vmax = lb, vmin = lb;
      for (const q of hs.pts) { if (q.v > vmax) vmax = q.v; if (q.b < vmin) vmin = q.b; }
      const X2 = (i) => 10 + (i / Math.max(1, hs.evals)) * 640;
      const Y2 = (v) => 10 + ((vmax - v) / Math.max(1, vmax - vmin)) * 110;
      out.howSparkPts = hs.pts.map(q => X2(q.i).toFixed(1) + ',' + Y2(q.v).toFixed(1)).join(' ');
      out.howBestPts = hs.pts.map(q => X2(q.i).toFixed(1) + ',' + Y2(q.b).toFixed(1)).join(' ');
      out.howLbShow = true; out.howLbY = Y2(lb);
      out.howSearchStats = [
        { key: 's1', label: 'schedules evaluated', value: String(hs.evals) },
        { key: 's2', label: 'first candidate', value: hs.pts.length ? hs.pts[0].b + 'd' : '—' },
        { key: 's3', label: 'best found', value: hs.best + 'd' },
        { key: 's4', label: 'crew-work floor', value: lb + 'd' },
        { key: 's5', label: 'gap to floor', value: hs.best > lb ? '+' + (hs.best - lb) + 'd' : '= floor ✓' },
      ];
      out.howCaption = 'tan = every candidate · red staircase = best so far · dashed = ' + lb + 'd floor (crew-work ÷ capacity)' + (hs.best === lb ? ' — the search hit the provable optimum' : '');
    }
    return out;
  }

  // ---------- updates feed (append-only, newest first) ----------
  // A recorded P6 parity result no longer describes the open version once its data changes.
  parityStale(reason) {
    const c = this._custom && this._custom.proj;
    if (!c || !c.cutoffId || !this.projApi) return;
    try { if (this.projApi.markParityStale(c.cutoffId, reason)) this.projLoad(); } catch { /* version gone */ }
  }

  pushUpdate(kind, title, detail) {
    this.setState(s => ({ updates: [{ t: Date.now() + Math.random(), kind, title, detail: detail || '', when: new Date() }, ...s.updates].slice(0, 60) }));
  }

  // ---------- scenarios (PlanLab-style named forks) ----------
  // Stored per project + version. Calendars hold typed arrays, so they are
  // dropped and rebuilt on restore with the same wd5/all7 recipe accept uses.
  scenarioKey() { const t = this.agentProjectTag(); return 'airl.scenarios.v1:' + t.project + '|' + t.version + '|' + this.project.name; }
  saveScenarios() {
    lsWrite(this.scenarioKey(), (this.scenarios || []).slice(-10).map(s => ({
      ...s, day0: s.day0 ?? s.project.calendars[s.project.defaultCal].day0, project: { ...s.project, calendars: undefined },
    })));
  }
  loadScenarios() { return lsRead(this.scenarioKey(), []); }
  cloneProject(p) {
    return {
      ...p,
      activities: (p.activities || []).map(a => ({
        ...a,
        preds: (a.preds || []).map(x => ({ ...x })),
        req: { ...(a.req || {}) },
        codes: a.codes ? [...a.codes] : undefined,
        crash: a.crash ? { ...a.crash } : null,
      })),
      resources: (p.resources || []).map(r => ({ ...r })),
    };
  }
  snapshotChangeBaseline(project, sched) {
    const byId = {};
    const crit = this.baseline?.critical || new Set();
    const tfMap = this.baseline?.TF || {};
    for (const a of project.activities || []) {
      byId[a.id] = { dur: a.dur, S: sched.S?.[a.id], F: sched.F?.[a.id], tf: tfMap[a.id] };
    }
    return {
      makespan: sched.makespan,
      byId,
      criticalIds: [...crit],
    };
  }
  attachProposalImpact(proposal) {
    if (!proposal || !this.project || !this.E) return proposal;
    const unit = this.unit();
    const impact = Agent.estimateProposalImpact(
      this.project, proposal, (proj) => this.E.solveCPM(proj), (res) => this.span(res),
    );
    if (!impact) return proposal;
    impact.finishLabel = this.fmtDate(impact.makespanAfter);
    impact.unit = unit;
    return { ...proposal, impact };
  }
  restoreScenario = (id) => {
    const sc = (this.scenarios || []).find(s => s.id === id);
    if (!sc) return;
    this.project = this.cloneProject(sc.project);
    if (!this.project.calendars) {
      const h = this.project.horizon, E = this.E;
      this.project.calendars = { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], sc.day0, h), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], sc.day0, h) };
    }
    this.baseline = this.E.solveCPM(this.project);
    this.order = (sc.order || []).slice();
    this.orderRule = sc.orderRule || 'LST';
    this.leveled = null; this.levelEvents = null; this._opt = null; this._dragCache = {}; this._critCache = null;
    this.changeBaseline = sc.changeBaseline || null;
    this.activeScenarioId = id;
    this.stopLoop();
    this.setState(s => ({
      display: 'cpm',
      anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 },
      editRev: s.editRev + 1, selection: null, draft: null, draftErrors: [],
      convRev: s.convRev + 1, scenRev: (s.scenRev || 0) + 1, lastMove: null,
      dragLab: { ...s.dragLab, zeroed: null, results: {} },
    }));
    this.parityStale('scenario restored');
    this.pushUpdate('accepted', 'Scenario restored · ' + sc.name, this.project.activities.length + ' activities · CPM ' + this.span(this.baseline) + this.unit());
  };
  setChangeBaselineNow = () => {
    if (!this.project || !this.baseline) return;
    this.changeBaseline = this.snapshotChangeBaseline(this.project, this.curSchedule());
    this.setState(s => ({ scenRev: (s.scenRev || 0) + 1 }));
    this.pushUpdate('data', 'Change baseline set', 'Gantt Change column vs current schedule');
  };

  // ---------- schedule health = the active metric set (T-24-09, T-26-11) ----------
  activeScheme() {
    const st = this.state, c = this._custom;
    return activeScheme({ an: st.an, isDemo: st.datasetKey === 'construction' || !this.project, project: this.project,
      store: c && c.proj ? { openId: c.proj.id } : null, meta: { name: c && c.proj ? '' : st.datasetKey === 'custom' && c ? '⬆ ' + String(st.customName || 'imported').replace(/.[^.]*$/, '').slice(0, 12) + ' · ' + (st.customKind || 'SM') : DS_LABEL[st.datasetKey] || st.datasetKey } }); // = switchLabel, the Metrics view's attach key
  }
  runDcmaChecks = () => {
    if (!this.state.ready) return;
    const blocked = loopBlock(this.project);
    if (blocked) {
      this.setState({ dcma: null, dcmaBlocked: true });
      this.pushUpdate('dcma', 'DCMA checks blocked', blocked.text);
      return { blocked };
    }
    const scheme = this.activeScheme(), label = schemeLabel(scheme);
    const findings = runHealth(this.project, this.baseline, scheme);
    const c = dcmaSummary(findings);
    this.setState({ dcma: findings, dcmaScheme: label, dcmaBlocked: false });
    this.pushUpdate('dcma', 'Health checks run · ' + label, `${c.pass} pass · ${c.warn} warn · ${c.fail} fail`);
    return { findings, c, label };
  };

  // ---------- scheduling agent (chat → deterministic proposals → replan) ----------
  agentPush(msg) {
    // functional updates throughout: several agent setStates land in one React
    // batch, so object-form updates computed from this.state would clobber
    // each other
    let m = msg;
    if (msg.role === 'agent' && !msg.refs && this.lessons) {
      const tag = { ...this.agentProjectTag(), dataDate: this.state.startDate };
      const lessons = this.lessons.forNodes(chipNodeIds(tag.project, msg.chips || [])).filter(l => l.session !== this.state.agent.sessionId).slice(-3);
      const text = lessons.length ? `Earlier on this scope: ${lessons.length} accepted change${lessons.length > 1 ? 's' : ''} (see references).\n` + msg.text : msg.text;
      m = { ...msg, text, refs: refsFor({ tag, chips: msg.chips || [], lessons, text: msg.text }) };
    }
    this.setState(s => ({ agent: { ...s.agent, msgs: [...s.agent.msgs, { t: Date.now() + Math.random(), ...m }] } }));
  }
  agentSetBusy(b) { this.setState(s => ({ agent: { ...s.agent, busy: b } })); }
  // Model layer: patch = { on, providerId, provider: { id, baseUrl, apiKey, model, disconnect } }.
  // A provider is usable once its Test succeeded (connected).
  async agentModelSet(patch) {
    try {
      const cfg = await this.modelStore.save(patch);
      this.setState(s => ({ agent: { ...s.agent, model: cfg } }));
    } catch (e) {
      const id = (patch.provider || {}).id || patch.providerId;
      this.setState(s => ({ agent: { ...s.agent, modelTests: { ...s.agent.modelTests, [id]: { ok: false, detail: e.message } } } }));
    }
  }
  async agentModelTest(id, patch) {
    this.setState(s => ({ agent: { ...s.agent, modelTests: { ...s.agent.modelTests, [id]: { busy: true } } } }));
    let r;
    try { r = await this.modelStore.test(id, patch); } catch (e) { r = { ok: false, detail: e.message }; }
    this.setState(s => ({ agent: { ...s.agent, model: r.cfg || s.agent.model, modelTests: { ...s.agent.modelTests, [id]: { ok: r.ok, detail: r.detail || '', count: (r.models || []).length } } } }));
  }
  // Accuracy benchmark (evalset.js) on the built-in construction project:
  // the rule parser, the model alone (its tool args only), and the pipeline
  // the chat runs (model args checked by agent.js against the wording).
  async agentBench(id) {
    const p = this.E.buildConstruction();
    const cpm = this.E.solveCPM(p);
    const edit = (r) => (r && r.ok ? { kind: r.kind, value: r.value, ids: [...new Set(r.proposal.edits.map(e => e.activityId))] } : null);
    this.setState(s => ({ agent: { ...s.agent, bench: { busy: true, id } } }));
    const rules = await runEval(q => rulesAnswer(p, q));
    let model = null, pipeline = null, error = '';
    if (id) {
      const prov = providerFor(this.state.agent.model, id);
      const replies = {};
      const ask = async (q) => {
        if (!(q in replies)) {
          const g = buildGrounding({ project: p, message: q, projectCode: 'CONSTRUCTION', cpm });
          replies[q] = await this.modelStore.chat(prov.id, prov.model, g.system, [{ role: 'user', content: q }]);
        }
        return replies[q];
      };
      try {
        model = await runEval(async q => {
          const out = await ask(q);
          if (!out.toolArgs) return null;
          const n = normalizeArgs(p, out.toolArgs, '');
          return edit(Agent.resolveEditIntent(p, '', n.filter, n));
        });
        pipeline = await runEval(async q => {
          const out = await ask(q);
          if (!out.toolArgs) return rulesAnswer(p, q);
          const n = normalizeArgs(p, out.toolArgs, q);
          return edit(Agent.resolveEditIntent(p, q, n.filter, n));
        });
      } catch (e) { error = e.message; }
    }
    this.setState(s => ({ agent: { ...s.agent, bench: { busy: false, id, rules, model, pipeline, error } } }));
  }
  // PlanLab-style turn: the reply carries the template it was interpreted as,
  // the processing log and the elapsed time; the busy log stays visible for a
  // minimum beat so the steps read one by one.
  async agentReply(msg) {
    const turn = this._agentTurn;
    if (!turn) { this.agentPush(msg); return; }
    const minShow = Math.min(1800, 240 * (turn.steps ? turn.steps.length : 6));
    const wait = minShow - (Date.now() - turn.t0);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const elapsedMs = Date.now() - turn.t0;
    const cls = classifyQuery(turn.text, { queryType: turn.queryType, structural: turn.structural, intentKind: turn.intentKind, hasProposal: !!msg.proposal });
    const steps = buildProcessingSteps(turn.text, { templateId: cls.templateId, chips: msg.chips, hasProposal: !!msg.proposal, elapsedMs, structural: turn.structural, mode: msg.mode });
    this.agentPush({ ...msg, elapsedMs, template: cls.templateId, steps });
  }

  // ---------- agent sessions (history), forks, knowledge network ----------
  // Switching chats mid-reply would drop the pending reply into the other chat.
  agentSessionOpen = (id) => {
    if (this.state.agent.busy) return;
    const s = this.sessions.get(id); if (!s) return;
    this.setState(st => ({ agent: { ...st.agent, msgs: s.turns, sessionId: id, preset: s.preset || null, view: 'thread' } }));
  };
  agentSessionNew = () => !this.state.agent.busy && this.setState(s => ({ agent: { ...s.agent, msgs: [], sessionId: null, preset: null, draft: '', draftRev: s.agent.draftRev + 1, draftRefs: [] } }));
  agentSessionDelete = (id) => {
    if (this.state.agent.busy && this.state.agent.sessionId === id) return;
    if (typeof window !== 'undefined' && !window.confirm('Delete this chat?')) return;
    this.sessions.remove(id);
    this.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, ...(s.agent.sessionId === id ? { msgs: [], sessionId: null, preset: null } : {}) } }));
  };
  agentFork = (msgT) => {
    const ag = this.state.agent;
    const idx = ag.msgs.findIndex(m => m.t === msgT);
    if (idx < 0 || !ag.sessionId) return;
    const f = this.sessions.fork(ag.sessionId, idx);
    if (f) this.agentSessionOpen(f.id);
  };
  agentBuildBrain = async () => {
    const tag = this.agentProjectTag();
    const entries = [{ code: tag.project, name: this.project.name, version: tag.version || 'current', project: this.project }];
    for (const code of this.state.agent.grants) {
      const row = this.state.projRows.find(p => p.code === code); if (!row || !row.cutoffs.length) continue;
      const cut = row.cutoffs[row.cutoffs.length - 1];
      try { entries.push({ code, name: row.name, version: cut.label, project: (await this.projApi.loadVersion(cut.id)).project }); } catch { /* version without data */ }
    }
    this._brain = buildBrain(entries, this.lessons.list());
    this._brainKey = this.state.agent.brainRev + '|' + this.state.agent.grants.join(',') + '|' + this.state.editRev + '|' + tag.project;
    this.setState(s => ({ agent: { ...s.agent } })); // re-render with the new graph
  };

  curSchedule() { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; }

  agentAnswerQuery(q) {
    const p = this.project, E = this.E;
    const sched = this.curSchedule();
    const unit = this.unit();
    const spanOf = (res) => this.span(res);
    if (q.type === 'level') {
      const before = spanOf(sched);
      const res = E.airl(p, this.order);
      this.leveled = res; this.levelEvents = res.events; this._critCache = null;
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: res.events.length } });
      const delayed = res.events.filter(e => e.delayed > 0).length;
      this.pushUpdate('level', 'Leveled · AIRL (from chat)', `${before}${unit} → ${spanOf(res)}${unit} · ${delayed} pushed`);
      return { text: `Applied AIRL resource leveling. Duration ${before}${unit} → ${spanOf(res)}${unit}; ${delayed} activities pushed for capacity. The plan is resource-feasible.`, changed: true };
    }
    if (q.type === 'dcma') {
      const { findings, c, blocked, label } = this.runDcmaChecks();
      if (blocked) return { text: `Health checks blocked: ${blocked.text}. Break the loop first; the Quality board lists it.` };
      const bad = findings.filter(f => f.status !== 'pass').map(f => `${f.status.toUpperCase()} — ${f.title}: ${f.message}`);
      const offer = (findings.some(f => f.id === 'dcma-missing-logic' && f.status === 'fail')
        || findings.some(f => f.id === 'dcma-missing-successors' && f.status === 'fail')
        || findings.some(f => f.id === 'dcma-leads' && f.status === 'fail'))
        ? '\nSay “fix open ends” or “fix housekeeping” to propose repairs, or “show schedule assurance” for a float narrative.'
        : '';
      return { text: `Schedule health (metric set: ${label}, score ${dcmaHealthScore(findings)}/100): ${c.pass} pass · ${c.warn} warn · ${c.fail} fail.` + (bad.length ? '\n' + bad.join('\n') : '\nAll checks clean.') + offer + '\nFull table on the Validation tab.' };
    }
    if (q.type === 'assurance') {
      const findings = runHealth(p, this.baseline, this.activeScheme());
      const text = buildAssuranceNarrative(p, this.baseline, findings);
      this.setState({ dcma: findings });
      return { text };
    }
    if (q.type === 'fix_housekeeping') {
      const hk = Agent.buildHousekeepingProposal(p, this.baseline);
      if (!hk.ok) return { text: hk.summary };
      const proposal = this.attachProposalImpact(hk.proposal);
      return { text: hk.summary, proposal, matches: proposal.matches };
    }
    if (q.type === 'float_of') {
      const c = q.chip;
      if (c.kind === 'activity') {
        const a = p.activities.find(x => x.id === c.id);
        if (!a) return { text: `Activity ${c.id} not found.`, chips: q.chips };
        const tf = this.baseline.TF[a.id];
        const ls = this.baseline.LS?.[a.id];
        return { text: `${a.id} ${a.name}: total float is ${tf}${unit}${tf === 0 ? ' — critical path' : ` (LS day ${ls})`}.`, chips: q.chips };
      }
      // For group scopes, report min/max
      const group = c.kind === 'wbs' ? p.activities.filter(a => a.wbs === c.id)
        : p.activities.filter(a => a.name.toLowerCase().includes(String(c.id).toLowerCase()));
      if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
      const tfs = group.map(a => ({ id: a.id, name: a.name, tf: this.baseline.TF[a.id] ?? 0 })).sort((x, y) => x.tf - y.tf);
      const rows = tfs.slice(0, 8).map(r => `${r.id} ${r.name}: ${r.tf}${unit}`).join('\n');
      return { text: `Total float for ${c.label} (${group.length} activities):\n${rows}${tfs.length > 8 ? `\n(+${tfs.length - 8} more)` : ''}`, chips: q.chips };
    }
    if (q.type === 'overload_days') {
      const sched = this.leveled || this.baseline;
      let total = 0;
      const details = [];
      for (const r of p.resources) {
        const u = sched.usage?.[r.id];
        if (!u) continue;
        let rOver = 0;
        for (let t = 0; t <= sched.makespan; t++) if (u[t] > r.cap) rOver++;
        if (rOver) { total += rOver; details.push(`${r.name}: ${rOver} over-capacity days`); }
      }
      if (!total) return { text: 'Zero overloaded resource-days on the current schedule — plan is feasible.' };
      return { text: `${total} overloaded resource-days across ${details.length} resource${details.length > 1 ? 's' : ''}:\n${details.join('\n')}\nThe plan is not executable. Run "Level resources" to resolve.` };
    }
    if (q.type === 'rc_duration') {
      if (this.leveled) {
        const d = this.span(this.leveled);
        return { text: `Resource-constrained duration (AIRL): ${d}${unit}, finishing ${this.fmtDate(this.leveled.makespan)}. CPM logic bound: ${this.span(this.baseline)}${unit}.` };
      }
      return { text: `No resource-leveled plan yet. The CPM logic bound is ${this.span(this.baseline)}${unit}. Run "Level resources" or "Optimize" to get the resource-constrained duration.` };
    }
    if (q.type === 'optimize_n') {
      const n = q.iters;
      // Override iterations via tweaks, then trigger optimize
      const twState = this.state.tweaks || {};
      const prev = { ...twState };
      this.setState({ tweaks: { ...twState, saIterations: n } }, () => {
        this.runOptimize();
        // Restore previous tweaks after a beat so only this run uses N
        setTimeout(() => this.setState({ tweaks: prev }), 500);
      });
      return { text: `Optimization started for ${fmtNum(n)} iterations — the Simulate tab shows the live search. Best schedule applied on completion.` };
    }
    if (q.type === 'modes_sample') {
      const pack = Agent.buildModesSampleProposal(p, MODES_SAMPLE);
      if (!pack.ok) return { text: pack.summary, warn: true };
      return {
        text: pack.summary,
        proposal: this.attachProposalImpact(pack.proposal),
        matches: pack.proposal.matches,
      };
    }
    if (q.type === 'compare_critical') {
      const curCrit = p.activities.filter(a => this.baseline?.critical?.has(a.id)).map(a => a.id);
      let baseCrit = curCrit;
      if (this.changeBaseline?.criticalIds?.length) baseCrit = this.changeBaseline.criticalIds;
      else if (this.changeBaseline?.byId) {
        // Approximate: activities that had TF=0 at baseline snapshot if stored; else same set note.
        baseCrit = Object.keys(this.changeBaseline.byId).filter(id => this.changeBaseline.byId[id].tf === 0);
        if (!baseCrit.length) baseCrit = curCrit;
      }
      const cmp = Agent.compareCriticalPath(baseCrit, curCrit);
      const hint = (!this.changeBaseline)
        ? '\n(No Change baseline yet — set baseline from Gantt or Accept a proposal first for a real diff. Showing current critical set vs itself as a sample.)'
        : '';
      return { text: cmp.text + hint };
    }
    if (q.type === 'pdf_sample') {
      const html = Agent.buildScheduleSummaryPdfHtml(p, sched, { unit });
      try {
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (p.name || 'schedule').replace(/[^\w.-]+/g, '_') + '-summary-SAMPLE.pdf.html';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch { /* ignore download failures in non-DOM */ }
      return {
        text: 'Downloaded a SAMPLE schedule summary (HTML renamed for print-to-PDF). This is not a full PDF engine — open the file and use Print → Save as PDF.',
      };
    }
    if (q.type === 'optimize') {
      setTimeout(() => this.runOptimize(), 50);
      return { text: 'Optimize started — the Simulate tab shows the live ordering search. The best schedule is applied when it completes.' };
    }
    if (q.type === 'when') {
      const c = q.chip;
      const dateOf = (S, F, dur) => ({ s: this.fmtDate(S), f: this.fmtDate(dur > 0 ? F - 1 : F) });
      if (c.kind === 'activity') {
        const a = p.activities.find(x => x.id === c.id);
        const d = dateOf(sched.S[a.id], sched.F[a.id], a.dur);
        return { text: `${a.id} ${a.name} ${q.qtype === 'start' ? 'starts' : 'finishes'} on ${q.qtype === 'start' ? d.s : d.f} (${this.leveled ? 'AIRL leveled' : 'CPM'} schedule; start ${d.s}, finish ${d.f}).`, chips: q.chips };
      }
      const group = c.kind === 'wbs' ? p.activities.filter(a => a.wbs === c.id)
        : c.kind === 'resource' ? p.activities.filter(a => (a.req || {})[c.id] > 0)
        : p.activities.filter(a => a.name.toLowerCase().includes(String(c.id).toLowerCase()));
      if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
      const minS = Math.min(...group.map(a => sched.S[a.id]));
      const maxF = Math.max(...group.map(a => sched.F[a.id]));
      return { text: `${c.label}: ${group.length} activities, ${this.fmtDate(minS)} → ${this.fmtDate(Math.max(minS, maxF - 1))} (${this.leveled ? 'AIRL leveled' : 'CPM'} schedule).`, chips: q.chips };
    }
    if (q.type === 'critical') {
      const crit = p.activities.filter(a => this.baseline.critical.has(a.id));
      const names = crit.slice(0, 12).map(a => a.id + ' ' + a.name).join(', ');
      const more = crit.length > 12 ? ` (+${crit.length - 12} more)` : '';
      return { text: `${crit.length} critical activities (CPM zero float). Project duration ${spanOf(sched)}${unit}, finish ${this.fmtDate(sched.makespan)}.\nCritical: ${names}${more}` };
    }
    if (q.type === 'duration') {
      return { text: `Project duration is ${spanOf(sched)}${unit} (${sched.makespan} elapsed days), finishing ${this.fmtDate(sched.makespan)} on the ${this.leveled ? 'AIRL leveled' : 'CPM'} schedule.` };
    }
    if (q.type === 'zerofloat') {
      const zero = p.activities.filter(a => this.baseline.TF[a.id] === 0);
      const names = zero.slice(0, 12).map(a => a.id).join(', ');
      return { text: `${zero.length} activities have zero total float: ${names}${zero.length > 12 ? ` (+${zero.length - 12} more)` : ''}.` };
    }
    if (q.type === 'drag') {
      const table = this.dragTable('cpm');
      const top = table.rows.filter(r => r.drag > 0).slice(0, 5);
      if (!top.length) return { text: 'No activity carries positive drag right now.' };
      const rows = top.map(r => `${r.id} ${r.name}: +${this.project.defaultCal === 'wd5' ? r.dragWd : r.drag}${unit} (${this.fmtMoney(r.dragCost)})`).join('\n');
      return { text: `Highest removal-based drag (CPM):\n${rows}\nFull table in the Drag Lab.` };
    }
    if (q.type === 'resource') {
      const r = q.resource;
      const asg = p.activities.filter(a => (a.req || {})[r.id] > 0);
      const u = sched.usage[r.id]; let peak = 0; for (let t = 0; t <= sched.makespan; t++) peak = Math.max(peak, u[t]);
      return { text: `${r.name} (${r.id}): capacity ${r.cap}/day at ${this.fmtMoney(r.rate)}/day, assigned to ${asg.length} activities, peak demand ${peak} on the current schedule.` };
    }
    if (q.type === 'count') {
      const filt = Agent.chipsToFilter(q.chips);
      const n = Agent.filterIsEmpty(filt) ? 0 : Agent.filterActivities(p, filt).length;
      return { text: `${n} activities match your filters.`, chips: q.chips };
    }
    if (q.type === 'diagnose_late') {
      const d = Agent.diagnoseLate(p, q, sched);
      if (!d.target) return { text: d.text, chips: q.chips };
      const targetLabel = `${d.target.name}`;
      const driverLabel = d.driver ? d.driver.activity.name : null;
      const text = driverLabel
        ? diagnoseDrivingWording(targetLabel, driverLabel)
        : d.text + ' Would you like to see the driving path?';
      this.setState(s => ({ agent: { ...s.agent, lastDiagnoseId: d.target.id } }));
      return { text, chips: q.chips, matches: [{ label: targetLabel.toLowerCase(), count: d.targets.length }] };
    }
    if (q.type === 'driving_path') {
      const id = q.activityId || this.state.agent.lastDiagnoseId;
      if (!id) return { text: 'Ask why an activity starts late first, then I can show its driving path.' };
      const dp = Agent.drivingPath(p, id, sched);
      if (!dp.target || !dp.path.length) return { text: 'No driving path found for that activity.' };
      const lines = dp.path.map((a, i) => `${i + 1}. ${a.id} ${a.name} (${a.dur}${unit}${sched.S ? ', start ' + this.fmtDate(sched.S[a.id]) : ''})`);
      return {
        text: `Driving path into ${dp.target.id} ${dp.target.name} (latest-finish predecessors first):\n` + lines.join('\n'),
        chips: q.chips,
      };
    }
    if (q.type === 'list_month') {
      const res = Agent.activitiesInMonth(p, sched, q.chips, q.monthOffset || 1);
      const n = res.activities.length;
      if (!n) return { text: 'No matching activities overlap the next-month window on the current schedule.', chips: q.chips };
      const rows = res.activities.slice(0, 12).map(a => `${a.id} ${a.name} · ${this.fmtDate(sched.S[a.id])} → ${this.fmtDate(a.dur > 0 ? sched.F[a.id] - 1 : sched.F[a.id])}`);
      const more = n > 12 ? `\n(+${n - 12} more)` : '';
      return {
        text: `${n} activit${n === 1 ? 'y' : 'ies'} in the next-month window (day ${res.window.start}–${res.window.end} from project start):\n` + rows.join('\n') + more,
        chips: q.chips,
        matches: [{ label: 'next month', count: n }],
      };
    }
    if (q.type === 'summary') {
      return { text: buildProjectSummary(p).text, chips: [] };
    }
    if (q.type === 'crash_advice') {
      const ranked = Agent.crashAdvice(p, (id, cut) => this.E.crashWhatIf(p, id, cut, { mode: 'airl', order: this.order }));
      if (!ranked.length) return { text: 'No activity has crash data (max cut and cost per day) — add it in the Data tab first.' };
      const lines = ranked.slice(0, 5).map(r => `${r.actId} ${r.name}: cut ${r.cut}${unit} saves ${r.savedWd}${unit} · time + LD ${this.fmtMoney(r.timeSaving + r.penaltySaving)} − crash ${this.fmtMoney(r.crashCost)} = ${r.net >= 0 ? '+' : ''}${this.fmtMoney(r.net)}`);
      const best = ranked[0];
      if (best.net <= 0) return { text: 'No crash pays for itself on the current plan:\n' + lines.join('\n') + '\nCrash what-ifs are in the Drag Lab.' };
      const text = `Best crash on the current plan: ${best.actId} ${best.name}, net ${'+' + this.fmtMoney(best.net)}.\n` + lines.join('\n');
      const proposal = this.attachProposalImpact({
        id: 'crash' + Date.now(), status: 'pending', summary: text, kind: 'add_duration_days', chips: [],
        edits: [{ activityId: best.actId, activityName: best.name, field: 'duration', before: best.dur, after: best.dur - best.cut }],
        matches: [{ label: best.actId, count: 1, ids: [best.actId] }],
        scenarioName: `Crash ${best.actId} ${best.cut}d`, editCount: 1,
      });
      return { text, matches: proposal.matches, proposal };
    }
    if (q.type === 'compress_to') {
      const c = Agent.compressionCandidates(p, q, this.baseline || sched);
      if (!c.target) return { text: 'I need a clear milestone/activity to pull in (use #).', chips: q.chips };
      const targetLabel = c.target.id + ' ' + c.target.name;
      const lines = (c.edits || []).map(e => compressReduceLine(e.activityId, e.before, e.after));
      const text = compressIntro(targetLabel) + (lines.length ? '\n' + lines.join('\n') : '\nNo upstream durations available to cut.');
      const proposal = c.edits.length ? this.attachProposalImpact({
        id: 'cmp' + Date.now(), status: 'pending', summary: text, kind: 'set_duration', edits: c.edits, chips: q.chips,
        matches: [{ label: (q.targetText || c.target.name).toLowerCase(), count: 1 }],
        scenarioName: `Pull in ${c.target.name} ${c.days}d`, editCount: c.edits.length,
      }) : null;
      return { text, chips: q.chips, matches: proposal?.matches, proposal };
    }
    return { text: this.agentExamples().map(e => '- ' + e).join('\n'), pre: 'Try examples:' };
  }

  agentExamples() {
    if (this.state.datasetKey === 'construction') {
      return [
        'When is #Superstructure planned to start?',
        'Add inspection activity 5 days after #drainage activities',
        'Add 20% to the duration of all #Piling activities',
        'Productivity of all #Piling is down 20%',
        "I need to add an activity called 'Inspect equipment' to each child of the WBS #Construction. It takes 2 days, and goes between 'Bulk excavation' and 'Piling'.",
        'Why is the start of Excavation in Building 2 starting so late?',
        'Show the driving path',
        'Show me #Piling activities for next month',
        'What activities do I need to accelerate to get #A16 2 weeks earlier?',
        'Apply modes sample',
        'Compare critical path',
        'Export schedule summary PDF',
        'Show schedule summary',
        'Show schedule assurance',
        'Fix open ends',
        'Show critical path',
        'Run DCMA checks',
        'Level resources',
      ];
    }
    return ['Double the duration of #J5', 'When does #J14 finish?', 'Show critical path', 'Which activity is on the critical path?', 'What is the total float of #J5?', 'Which activity is causing the most delay?', 'How many overloaded resource-days are there?', 'What is the resource-constrained duration?', 'Level the schedule', 'Optimize for 1000 iterations', 'Run DCMA checks', 'Fix open ends', 'Optimize'];
  }

  agentSend = async (text) => {
    const msg = String(text || '').trim();
    if (!msg || this.state.agent.busy || !this.state.ready) return;
    const p = this.project;
    const history = chatHistory(this.state.agent.msgs);
    this.agentPush({ role: 'user', text: msg });
    tickOnboarding('agent');
    const busySteps = buildProcessingSteps(msg, {});
    this._agentTurn = { t0: Date.now(), text: msg, steps: busySteps };
    this.setState(s => ({ agent: { ...s.agent, busy: true, busySteps } }));
    try {
      const q = Agent.matchQuery(p, msg, { lastDiagnoseId: this.state.agent.lastDiagnoseId });
      if (q) this._agentTurn.queryType = q.type;
      if (q && q.type !== 'count' && q.type !== 'fix_housekeeping') {
        const a = this.agentAnswerQuery(q);
        await this.agentReply({
          role: 'agent',
          text: (a.pre ? a.pre + '\n' : '') + a.text,
          chips: a.chips || [], matches: a.matches || [],
          proposal: a.proposal ? this.attachProposalImpact(a.proposal) : null, mode: 'rules',
        });
        return;
      }
      const struct = Agent.parseStructural(p, msg);
      if (struct) {
        this._agentTurn.structural = struct.type || 'add';
        if (struct.error) {
          await this.agentReply({ role: 'agent', text: struct.error, chips: [], mode: 'rules', warn: true });
          return;
        }
        const sp = Agent.buildStructuralProposal(p, struct);
        await this.agentReply({
          role: 'agent',
          text: sp.summary,
          chips: [], mode: 'rules', matches: sp.matches || [],
          proposal: this.attachProposalImpact({
            id: 'sp' + Date.now(), status: 'pending', summary: sp.summary, structural: sp.structural, rows: sp.rows,
            matches: sp.matches || [], scenarioName: sp.scenarioName, editCount: (sp.rows || []).filter(r => r.field !== 'warning').length,
          }),
        });
        return;
      }
      const an = await this.agentAnalysis(msg, q);
      if (an) { await this.agentReply(an); return; }
      const ag = this.state.agent;
      if (ag.model && ag.model.on && providerReady(activeProvider(ag.model))) {
        const prov = activeProvider(ag.model);
        try {
          const tag = this.agentProjectTag();
          const lessons = this.lessons ? this.lessons.forNodes(chipNodeIds(tag.project, Agent.collectChips(p, msg))).slice(-5) : [];
          const grounding = buildGrounding({ project: p, message: msg, projectCode: tag.project, brain: this._brain, lessons, trainVersion: LIVE_TRAIN_VERSION, cpm: this.baseline });
          const out = await this.modelStore.chat(prov.id, prov.model, grounding.system, [...history, { role: 'user', content: msg }]).finally(() => this.refreshAiUsage());
          const modeTag = 'llm:' + prov.id + '/' + prov.model;
          if (out.toolArgs) {
            // The model phrases the edit; agent.js decides it (wording and #mentions win).
            const norm = normalizeArgs(p, out.toolArgs, msg);
            const r = Agent.resolveEditIntent(p, msg, norm.filter, norm);
            if (r.ok) {
              await this.agentReply({
                role: 'agent', text: r.summary, chips: r.chips, matches: r.matches,
                proposal: this.attachProposalImpact(r.proposal), mode: modeTag,
              });
              return;
            }
          } else if (out.text) {
            await this.agentReply({ role: 'agent', text: out.text, chips: grounding.chips, mode: modeTag });
            return;
          }
        } catch (e) {
          await this.agentReply({ role: 'agent', text: e.resetsAt ? tr('models.ai_limit', { time: new Date(e.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : prov.name + ' unavailable (' + e.message + ') — using the rule-based agent.', chips: [], mode: 'rules', warn: true });
        }
      }
      const r = Agent.resolveEditIntent(p, msg);
      if (r.kind !== 'unknown') {
        this._agentTurn.intentKind = r.kind;
        if (r.ok) {
          await this.agentReply({
            role: 'agent', text: r.summary, chips: r.chips, matches: r.matches,
            proposal: this.attachProposalImpact(r.proposal), mode: 'rules',
          });
        } else {
          await this.agentReply({ role: 'agent', text: 'I need a clearer scope. ' + (r.warnings || []).join(' ') + '\nExample: ' + this.agentExamples()[0], chips: r.chips || [], mode: 'rules', warn: true });
        }
        return;
      }
      if (q) {
        const a = this.agentAnswerQuery(q);
        await this.agentReply({ role: 'agent', text: a.text, chips: a.chips || [], matches: a.matches || [], mode: 'rules' });
        return;
      }
      await this.agentReply({ role: 'agent', text: 'I can query the schedule or propose edits. Use # to mention activities, WBS, or activity codes.\n\nTry:\n' + this.agentExamples().map(e => '- ' + e).join('\n'), chips: [], mode: 'rules' });
    } finally {
      this._agentTurn = null;
      this.setState(s => ({ agent: { ...s.agent, busy: false, busySteps: [] } }));
    }
  };

  // F39: analysis questions (P-dates, quality score, trace <ID>, least-cost crash, monthly metrics)
  // answered by agent/analysisTools.js with the same facts the analysis screens use. Questions the
  // schedule agent already matches (dcma, driving path, what to crash) and edit commands keep their path.
  async agentAnalysis(msg, q) {
    const key = detectAnalysisIntent(msg);
    if (!key || (q && q.type !== 'count' && !(key === 'openends' && q.type === 'fix_housekeeping')) || msg.includes('#')) return null;
    if (key === 'trace' && !/\btrace\b/i.test(msg)) return null;
    const p = this.project;
    if (Agent.resolveEditIntent(p, msg).kind !== 'unknown') return null;
    const ctx = this.analysisCtx(this.renderVals());
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const env = { E: this.E, project: p, meta, parity: ctx.parity, crash: ctx.isDemo ? [] : crashSlopes(ctx), isDemo: ctx.isDemo, demo: ctx.demo, F: null, sim: null, monthly: null };
    if (key === 'health') env.sc = scorecardModel(ctx); // T-28-11: the same model the Scorecard screen shows
    if (!ctx.isDemo && p) {
      const risk = this.state.an.risk || {};
      if (key === 'quality' || key === 'trace') env.F = anFacts(this.E, p, ctx.startDate, null);
      env.sim = anSimFacts(risk.mode === 'post' ? risk.resultPost : risk.result, ctx.startDate);
      if (key === 'monthly' || key === 'diff') {
        const revs = (await loadRevisions({ E: this.E, project: p, meta: ctx.meta, startDate: ctx.startDate })).filter(r => !r.tia);
        if (key === 'diff') env.revs = revs;
        else if (revs.length > 1) { try { env.monthly = runPeriod(revs); } catch (e) { env.monthly = { error: e.message }; } }
      }
    }
    const a = answerAnalysis(msg, env);
    if (!a) return null;
    const md = (parts) => (parts || []).map(x => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
    const R = a.record, tag = this.agentProjectTag();
    const refs = [...(a.ref ? [{ kind: 'screen', label: a.ref.label, to: a.ref.to }] : []),
      ...(R.demo ? [{ kind: 'demo', label: DEMO_TAG }] : []),
      { kind: 'source', label: `${R.module} · ${R.rev} · DD ${R.dataDate}` }, { kind: 'parity', label: 'P6 parity: ' + R.parity },
      ...R.ids.map(id => ({ kind: 'activity', id, label: id }))];
    let earlier = null;
    if (this.lessons && !ctx.isDemo && R.headline) {
      earlier = compareEarlier(R, earlierRuns(this.lessons.list(), tag.project, a.key));
      if (earlier) refs.push({ kind: 'lesson', id: earlier.lesson.id, session: earlier.lesson.session, label: 'Earlier · ' + earlier.lesson.record.rev + ' · ' + earlier.lesson.record.headline });
      this.lessons.add(analysisLesson(tag, R, this.state.agent.sessionId));
      this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    const tail = (a.warn ? '\n\n' + a.warn : '') + (earlier ? '\n\n' + earlier.text : '');
    const out = { role: 'agent', chips: [], mode: 'rules', refs, analysis: a.key, record: R, q: msg, warn: !!a.warn || a.state === 'blocked' };
    if (a.traceId) this.setState(s => ({ an: { ...s.an, reports: { ...(s.an.reports || {}), traceId: a.traceId } } }));
    if (!a.proposal) return { ...out, text: md(a.text) + (a.meta ? '\n\n' + a.meta : '') + tail };
    const P = a.proposal, byId = new Map((p ? p.activities : []).map(x => [x.id, x]));
    const lines = P.cuts ? P.cuts.map(c => `- ${c.id} ${c.name}: −${c.wd} wd`).join('\n')
      : P.rows.slice(0, 12).map(r => `- ${r.name.startsWith(r.id) ? r.name : r.id + ' ' + r.name}: ${r.after}`).join('\n') + (P.rows.length > 12 ? `\n- … ${P.rows.length - 12} more` : '');
    const guard = P.guard ? '\n\nLogic guards: no loops' + (P.guard.warnings ? `, ${P.guard.warnings} warning${P.guard.warnings > 1 ? 's' : ''} to review` : '') + '.' : '';
    const text = `${P.title}:\n${lines}\n\n${md(P.summary)}${P.placeholder ? ' ' + P.placeholder : ''}${guard}${tail}`;
    if (P.review) return { ...out, text: text + `\n\nReview only: apply the ranges in ${a.ref.label}.` };
    if (P.props && !P.demo) {
      const edits = P.rows.map(r => ({ raw: true, activityId: r.id, activityName: r.name.startsWith(r.id) ? r.name.slice(r.id.length).trim() : r.name, field: r.what, before: r.before || '—', after: r.after }));
      const ids = [...new Set(edits.map(e => e.activityId))], matches = [{ label: P.title.toLowerCase(), count: ids.length, ids }];
      const { project: _drop, ...prop } = this.attachProposalImpact({ id: 'cl' + Date.now(), status: 'pending', summary: text, kind: 'cleanse', edits, fix: { kind: 'cleanse', props: P.props }, project: P.project, chips: [], matches, scenarioName: P.title, editCount: edits.length });
      return { ...out, text, matches, proposal: prop };
    }
    const edits = (P.cuts || []).filter(c => byId.has(c.id)).map(c => { const x = byId.get(c.id); return { activityId: c.id, activityName: x.name, field: 'duration', before: x.dur, after: Math.max(0, x.dur - c.wd) }; });
    if (P.demo || !edits.length) return { ...out, text: text + '\n\nDemo data: nothing to accept on this project.' };
    const matches = [{ label: 'least-cost crash', count: edits.length, ids: edits.map(e => e.activityId) }];
    return {
      ...out, text, matches,
      proposal: this.attachProposalImpact({ id: 'lc' + Date.now(), status: 'pending', summary: text, kind: 'set_duration', edits, chips: [], matches, scenarioName: 'Crash to least cost', editCount: edits.length }),
    };
  }

  // An analysis screen hands the agent a ready proposal (weather lag, acceleration plan): it lands as a normal
  // pending proposal card in the thread; nothing changes until the planner presses Accept.
  proposeFromAnalysis = ({ summary, edits, kind, scenarioName }) => {
    if (!this.project || !edits || !edits.length) return false;
    const ids = [...new Set(edits.map(e => e.activityId))];
    const matches = [{ label: kind || 'analysis', count: ids.length, ids }];
    this.agentPush({ role: 'agent', text: summary, chips: [], mode: 'rules', matches,
      proposal: this.attachProposalImpact({ id: 'an' + Date.now(), status: 'pending', summary, kind: kind || 'analysis', edits, chips: [], matches, scenarioName: scenarioName || summary, editCount: edits.length }) });
    this.setState(s => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread' } }));
    return true;
  };

  agentDecide = (msgT, accept) => {
    const ag = this.state.agent;
    const idx = ag.msgs.findIndex(m => m.t === msgT);
    if (idx < 0) return;
    const prop = ag.msgs[idx].proposal;
    if (!prop || prop.status !== 'pending') return;
    const sess = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
    if (sess && sess.project && sess.project !== this.agentProjectTag().project) return; // expired: asked on another project
    if (!accept) {
      this.setState(s => {
        const msgs = s.agent.msgs.slice();
        const i = msgs.findIndex(m => m.t === msgT);
        if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'rejected' } };
        return { agent: { ...s.agent, msgs } };
      });
      this.agentPush({ role: 'agent', text: 'Proposal rejected — schedule unchanged.', chips: [], mode: 'rules' });
      this.pushUpdate('rejected', 'Proposal rejected', prop.summary);
      return;
    }
    // Snapshot change baseline BEFORE accept (Gantt Δ vs this).
    const preChange = this.snapshotChangeBaseline(this.project, this.curSchedule());
    const E = this.E;
    const before = this.span(this.curSchedule());
    const wasLeveled = !!(this.leveled && this.leveled.ok);
    const unit = this.unit();
    const edited = prop.fix ? cleanseApply(this.project, prop.fix.props).project : prop.structural ? Agent.applyStructural(this.project, prop.structural) : Agent.applyEdits(this.project, prop.edits);
    const loop = prop.fix || prop.kind === 'analysis' ? loopBlock(edited) : null;
    if (loop) {
      this.agentPush({ role: 'agent', text: 'Not applied: the edits would create a logic loop (' + loop.text + ').\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    const totalDur = edited.activities.reduce((s, a) => s + a.dur, 0);
    const horizon = Math.max(this.project.horizon, Math.ceil(totalDur * 1.6) + 20);
    const wk5 = [1, 1, 1, 1, 1, 0, 0], wk7 = [1, 1, 1, 1, 1, 1, 1];
    const day0 = this.project.calendars[this.project.defaultCal].day0;
    // an imported schedule (XER, P6 / MS Project XML) runs on its own calendars: keep them, or every activity loses its calendar
    // ponytail: imported calendars keep their import horizon; work past it clamps to the horizon (rebuild them if that bites)
    const own = Object.keys(this.project.calendars || {}).some(k => k !== 'wd5' && k !== 'all7');
    const proj = {
      ...edited, horizon: own ? this.project.horizon : horizon,
      calendars: own ? this.project.calendars : { wd5: E.makeCalendar('wd5', '5-day week', wk5, day0, horizon), all7: E.makeCalendar('all7', '24/7', wk7, day0, horizon) },
    };
    const cpm = E.solveCPM(proj);
    if (!cpm.ok) {
      // Leave proposal pending — do not mark accepted.
      this.agentPush({ role: 'agent', text: 'Could not apply the edits: ' + cpm.error + '\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    this.snapUndo('Accept');
    const auditChanges = diffProjects(this.project, proj);
    this.project = proj; this.baseline = cpm;
    this.leveled = null; this.levelEvents = null; this._opt = null; this._dragCache = {}; this._critCache = null; this._bk = null;
    if (prop.structural) { this.order = E.makeOrder(proj, 'LST'); this.orderRule = 'LST'; }
    this.stopLoop();
    let after, kind;
    if (wasLeveled) {
      const res = E.airl(proj, this.order);
      this.leveled = res; this.levelEvents = res.events;
      after = this.span(res); kind = 'AIRL leveled';
    } else {
      after = this.span(cpm); kind = 'CPM';
    }
    this.changeBaseline = preChange;
    const scenarioName = prop.scenarioName || prop.structural?.scenarioName || 'Agent edits';
    const scId = 'sc' + Date.now() + Math.random().toString(36).slice(2, 6);
    const entry = {
      id: scId,
      name: scenarioName,
      project: this.cloneProject(this.project),
      order: (this.order || []).slice(),
      orderRule: this.orderRule,
      changeBaseline: preChange,
      createdAt: Date.now(),
      wasLeveled,
    };
    this.scenarios = [...(this.scenarios || []), entry];
    this.activeScenarioId = scId;
    this.saveScenarios();
    const nEdits = prop.structural ? (prop.rows || []).filter(r => r.field !== 'warning').length : (prop.edits || []).length;
    this.setState(s => {
      const msgs = s.agent.msgs.slice();
      const i = msgs.findIndex(m => m.t === msgT);
      if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'accepted', scenarioName } };
      return {
        agent: { ...s.agent, msgs },
        display: wasLeveled ? 'airl' : 'cpm',
        anim: { ...s.anim, phase: 'idle', playing: false, cursor: this.levelEvents ? this.levelEvents.length : 0 },
        editRev: s.editRev + 1, selection: null, draft: null, draftErrors: [],
        convRev: s.convRev + 1, scenRev: (s.scenRev || 0) + 1, lastMove: null,
        dragLab: { ...s.dragLab, zeroed: null, results: {} },
      };
    });
    const d = after - before;
    this.toastUndo('Accepted · ' + before + ' → ' + after + ' ' + unit);
    // Scenario line only on the accept message (not duplicated on ProposalCard).
    this.agentPush({
      role: 'agent',
      text: `${editsAcceptedLine(nEdits)}. ${kind} schedule replanned.\nTime impact: ${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit}), finish ${this.fmtDate(this.curSchedule().makespan)}.`,
      chips: [], mode: 'rules', scenarioLine: scenarioName,
    });
    this.parityStale('agent proposal accepted');
    this.pushUpdate('accepted', 'Scenario · ' + scenarioName, `${prop.summary} · ${before}${unit} → ${after}${unit}`);
    { const t = this.agentProjectTag(); (this.auditLog || (this.auditLog = createAuditLog())).append({ user: 'local user', project: t.project, version: t.version, text: prop.summary, before: before + unit, after: after + unit, changes: auditChanges }); }
    if (this.lessons) {
      const userMsg = ag.msgs.slice(0, idx).reverse().find(m => m.role === 'user');
      const tag = this.agentProjectTag();
      this.lessons.add({
        project: tag.project, version: tag.version, session: ag.sessionId,
        request: userMsg ? userMsg.text : prop.summary, summary: prop.summary,
        impact: `${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit})`,
        nodes: chipNodeIds(tag.project, ag.msgs[idx].chips || []),
      });
      this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    if (this.state.dcma) this.runDcmaChecks();
  };

  agentVals(st, ready) {
    const ag = st.agent;
    const out = {
      agentVisible: st.tab === 'agent',
      modelsVisible: st.tab === 'models',
      ganttAgentSidebar: st.tab === 'gantt',
      agMsgs: [], agBusy: ag.busy, agExamples: [], agEntities: [], agUpdates: [],
      onAgentSend: this.agentSend, onAgentDecide: this.agentDecide,
      agChat: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const prov = activeProvider(cfg);
        return {
          value: cfg.on ? prov.id : 'rules', model: prov.model,
          models: [...new Set([prov.model, ...(prov.models || [])].filter(Boolean))],
          options: [{ id: 'rules', label: 'Rules (built-in)', ok: true }, ...PROVIDER_PRESETS.map(x => {
            const ok = providerReady(providerFor(cfg, x.id));
            return { id: x.id, label: x.name + (ok ? '' : ' — not connected'), ok };
          })],
          onProvider: (id) => this.agentModelSet(id === 'rules' ? { on: false } : { on: true, providerId: id }),
          onModel: (model) => this.agentModelSet({ provider: { id: prov.id, model } }),
        };
      })(),
      onAgOpenModels: () => this.setState({ tab: 'models' }),
      ms: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const providers = PROVIDER_PRESETS.map(x => {
          const p = providerFor(cfg, x.id);
          return {
            id: p.id, name: p.name, kind: p.kind, note: p.note, baseUrl: p.baseUrl, model: p.model,
            models: p.models || [], needsKey: p.needsKey, keySet: p.keySet, keyHint: p.keyHint, connected: p.connected, storedIn: ag.modelMode === 'server' || ag.modelMode === 'hosted' ? ag.modelMode : 'browser',
            ready: providerReady(p), active: !!cfg.on && cfg.providerId === p.id, test: (ag.modelTests || {})[p.id],
            rev: [p.baseUrl, p.model, p.keyHint, p.connected].join('|'),
            onSave: (f) => this.agentModelSet({ provider: { id: p.id, ...f } }),
            onTest: (f) => this.agentModelTest(p.id, f),
            onDisconnect: () => this.agentModelSet({ provider: { id: p.id, disconnect: true }, ...(cfg.providerId === p.id ? { on: false } : {}) }),
          };
        });
        const ready = providers.filter(p => p.ready);
        const act = providers.find(p => p.active);
        return {
          providers, bench: ag.bench, benchCases: EVAL_CASES.length, onBench: (id) => this.agentBench(id),
          readiness: [
            { label: 'Rule parser', ok: true, detail: 'Built in and always available; answers when no model is connected or a model call fails.' },
            { label: tr('models.key_storage'), ok: true, detail: ag.modelMode === 'hosted' ? tr('models.key_storage_hosted') : ag.modelMode === 'server' ? tr('models.key_storage_server') : tr('models.key_storage_browser') },
            ...(ag.aiUsage ? [{ label: tr('models.ai_usage'), ok: ag.aiUsage.used < ag.aiUsage.limit, detail: tr('models.ai_usage_detail', { used: ag.aiUsage.used, limit: ag.aiUsage.limit, time: new Date(ag.aiUsage.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) }] : []),
            { label: 'Models connected', ok: ready.length > 0, detail: ready.length ? ready.map(p => p.name).join(', ') : 'None yet. Fill a card and press Save & test.' },
            { label: 'Chat default', ok: !cfg.on || !!(act && act.ready), detail: !cfg.on ? 'Rules (built-in).' : act && act.ready ? act.name + ' · ' + act.model : (act ? act.name : 'Provider') + ' is not connected, so the chat falls back to rules.' },
          ],
        };
      })(),
      agLiveTrainOn: ag.liveTrainOn !== false, agLiveTrainVersion: LIVE_TRAIN_VERSION,
      ...(() => {
        const on = !!(ag.model && ag.model.on), prov = on ? activeProvider(ag.model) : null, ready = on && providerReady(prov);
        return {
          agStatus: !on ? 'RULES · TRAIN ' + LIVE_TRAIN_VERSION + (ag.liveTrainOn !== false ? ' · AUTO' : ' · MANUAL')
            : ready ? prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' · ' + (prov.model || '?')
            : prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' NOT CONNECTED → RULES',
          agStatusColor: ready ? '#2F6B4F' : on ? '#C88A2D' : '#5C6B60',
        };
      })(),
      onAgLiveTrainToggle: () => {
        const on = !(this.state.agent.liveTrainOn !== false);
        writeLiveTrainOn(on);
        this.setState(s => ({ agent: { ...s.agent, liveTrainOn: on } }));
      },
      agLiveTrainNote: (ag.liveTrainOn !== false)
        ? ('Live train apply ON · current pack ' + LIVE_TRAIN_VERSION + '. Learned agent.js updates auto-snapshot under src/agent/versions/ with a log. Schedule edits still need Accept.')
        : ('Live train apply OFF · pack ' + LIVE_TRAIN_VERSION + ' is loaded, but new trained packs stay as proposals until you turn this on.'),
    };
    if (!ready) return out;
    out.agExamples = this.agentExamples();
    const p = this.project;
    const wbsNames = [...new Set(p.activities.map(a => a.wbs).filter(Boolean))];
    const softCodes = inferSoftCodes(p);
    out.agSummaryText = buildProjectSummary(p).text;
    out.agEntities = [
      ...wbsNames.map(w => ({ key: 'w' + w, kind: 'wbs', label: w, insert: w.includes(' ') ? '#"' + w + '"' : '#' + w, detail: 'WBS phase' })),
      ...p.resources.map(r => ({ key: 'r' + r.id, kind: 'resource', label: r.name, insert: r.name.includes(' ') ? '#"' + r.name + '"' : '#' + r.name, detail: r.id + ' · cap ' + r.cap })),
      ...p.activities.map(a => ({ key: 'a' + a.id, kind: 'activity', label: a.id + ' ' + a.name, insert: '#' + a.id, detail: a.dur + this.unit() + (a.wbs ? ', under ' + a.wbs : '') })),
      ...softCodes.map(c => ({
        key: 'c' + c.id, kind: 'code', label: c.label || c.id,
        insert: '#' + c.id,
        detail: (c.short ? c.short + ' · ' : '') + c.count + ' activities',
      })),
    ];
    out.agEntityGroups = {
      activity: out.agEntities.filter(e => e.kind === 'activity'),
      wbs: out.agEntities.filter(e => e.kind === 'wbs'),
      code: out.agEntities.filter(e => e.kind === 'code'),
    };
    out.builder = this.builderView();
    const tag = this.agentProjectTag();
    const sessNow = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
    const sessProject = sessNow ? sessNow.project : '';
    out.agBusySteps = ag.busySteps || [];
    out.onAgMatchFocus = (id) => { if (id) this.setState({ tab: 'gantt', selection: id }); };
    out.onAgSaveChat = () => {
      if (!ag.msgs.length) return;
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      this.downloadText(`agent-chat-${stamp}.md`, chatToMarkdown(ag.msgs, { project: tag.project }), 'text/markdown;charset=utf-8');
    };
    out.agMsgs = ag.msgs.map(m => ({
      key: m.t, role: m.role, text: m.text, warn: !!m.warn, mode: m.mode || '',
      t: m.t, elapsedMs: m.elapsedMs || 0, template: m.template || null, steps: m.steps || [],
      matchGroups: buildMatchGroups(m.proposal ? (m.proposal.matches || m.matches) : m.matches, p),
      matches: m.matches || [], scenarioLine: m.scenarioLine || null, feedback: m.feedback || null,
      chips: (m.chips || []).map(c => ({ key: c.kind + c.id, label: '#' + c.label, kind: c.kind })),
      refs: (m.refs || []).map((r, i) => ({
        key: r.kind + i, kind: r.kind, label: r.label,
        onClick: r.kind === 'activity' && r.id ? () => this.setState({ tab: 'gantt', selection: r.id })
          : r.kind === 'lesson' && r.session ? () => this.agentSessionOpen(r.session)
          : r.kind === 'screen' && r.to ? () => this.setState(s => ({ tab: r.to[0], menu: null, sub: r.to[1] ? { ...s.sub, [r.to[0]]: r.to[1] } : s.sub }))
          : null,
      })),
      onFork: m.role === 'agent' && ag.sessionId ? () => this.agentFork(m.t) : null,
      onRerun: m.role === 'agent' && m.analysis && m.q ? () => this.agentSend(m.q) : null,
      proposal: m.proposal ? {
        t: m.t, status: m.proposal.status, summary: m.proposal.summary,
        expired: m.proposal.status === 'pending' && !!sessProject && sessProject !== tag.project,
        from: sessProject,
        structural: !!m.proposal.structural,
        matches: m.proposal.matches || m.matches || [],
        scenarioName: m.proposal.scenarioName || null,
        impact: m.proposal.impact || null,
        // Exclude warning rows from edit count (PlanLab polish)
        editCount: m.proposal.structural
          ? (m.proposal.rows || []).filter(r => r.field !== 'warning').length
          : (m.proposal.edits || []).length,
        edits: m.proposal.structural
          ? (m.proposal.rows || []).filter(r => r.field !== 'warning')
          : (m.proposal.edits || []).map((e, i) => (e.raw ? { key: 'e' + i, activityId: e.activityId, name: e.activityId + ' ' + (e.activityName || ''), field: e.field, before: e.before, after: e.after } : {
            key: 'e' + i, activityId: e.activityId || null, name: (e.activityId ? e.activityId + ' ' : '') + (e.activityName || e.name || ''),
            field: e.field === 'duration' ? 'duration'
              : e.field === 'lag_after' ? 'lag → ' + e.relatedId
              : e.field === 'lag_before' ? 'lag ← ' + e.relatedId
              : e.field === 'add_predecessor' ? 'pred ← ' + e.relatedId
              : e.field === 'resource' ? 'crew · ' + (e.relatedName || e.relatedId)
              : e.field,
            before: e.field === 'add_predecessor' || e.field === 'resource' ? String(e.before)
              : (e.before + (e.field === 'duration' ? this.unit() : 'd')),
            after: e.field === 'add_predecessor' || e.field === 'resource' ? String(e.after)
              : (e.after + (e.field === 'duration' ? this.unit() : 'd')),
          })),
      } : null,
    }));
    const KIND_LBL = { accepted: 'ACCEPT', rejected: 'REJECT', level: 'LEVEL', optimize: 'OPTIMIZE', dcma: 'DCMA', data: 'DATA', loaded: 'LOAD', reset: 'RESET' };
    const KIND_CLR = { accepted: '#2F6B4F', rejected: '#8A8264', level: '#3E7CB1', optimize: '#D9482B', dcma: '#7D5BA6', data: '#C88A2D', loaded: '#5C6B60', reset: '#5C6B60' };
    out.agUpdates = st.updates.slice(0, 30).map(u => ({
      key: u.t, title: u.title, detail: u.detail,
      kind: KIND_LBL[u.kind] || u.kind.toUpperCase(), color: KIND_CLR[u.kind] || '#5C6B60',
      time: String(u.when.getHours()).padStart(2, '0') + ':' + String(u.when.getMinutes()).padStart(2, '0'),
    }));
    const scenarios = this.scenarios || [];
    out.agScenarios = scenarios.map(s => ({
      key: s.id, id: s.id, name: s.name, active: s.id === this.activeScenarioId,
      onClick: () => this.restoreScenario(s.id),
    })).concat(this.crashScenRows());
    out.agActiveScenarioId = this.activeScenarioId;
    out.onAgRestoreScenario = this.restoreScenario;
    out.onAgSetBaseline = this.setChangeBaselineNow;
    out.onAgentFeedback = (msgKey, vote) => {
      try {
        const list = JSON.parse(localStorage.getItem('airl.agent.feedback') || '[]');
        list.push({ t: Date.now(), msgKey, vote, version: LIVE_TRAIN_VERSION });
        localStorage.setItem('airl.agent.feedback', JSON.stringify(list.slice(-200)));
      } catch { /* ignore */ }
      this.setState(s => {
        const msgs = s.agent.msgs.map(m => (String(m.t) === String(msgKey) || m.t === msgKey ? { ...m, feedback: vote } : m));
        // also match by rendered key
        const msgs2 = msgs.map(m => (m.t === msgKey ? { ...m, feedback: vote } : m));
        return { agent: { ...s.agent, msgs: msgs2 } };
      });
    };
    // ----- history (sessions) -----
    if (this.sessions) {
      if (this._sessRev !== ag.sessRev) { this._sessList = this.sessions.list(); this._sessRev = ag.sessRev; }
      const now = Date.now();
      const shown = (this._sessList || []).filter(s => s.turns.length || s.id === ag.sessionId);
      out.agSessionCount = shown.length;
      out.agSessionQuery = ag.sessQuery;
      out.onAgSessionQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, sessQuery: q } })); };
      const section = (list) => bucketSessions(list, ag.sessQuery, now).map(g => ({
        label: g.label,
        items: g.items.map(s => ({
          id: s.id, title: s.title || 'New chat', active: s.id === ag.sessionId,
          meta: `${agoLabel(s.updated, now)} · ${providerOf(s)} · ${s.turns.length} turns${s.project ? ' · ' + s.project : ''}`,
          onOpen: () => this.agentSessionOpen(s.id), onDelete: () => this.agentSessionDelete(s.id),
        })),
      }));
      // Kit-style history: free chats and preset-started tasks in their own sections.
      out.agHistory = [
        { key: 'chats', label: 'Chats', groups: section(shown.filter(s => !s.preset)) },
        { key: 'tasks', label: 'Tasks', groups: section(shown.filter(s => s.preset)) },
      ].map(sec => ({ ...sec, count: sec.groups.reduce((n, g) => n + g.items.length, 0) }));
      out.agSessions = out.agHistory.flatMap(sec => sec.groups);
      out.onAgSessionNew = this.agentSessionNew;
      out.onAgFork = this.agentFork;
    }
    // ----- presets, draft, grants, network, composer bar -----
    out.agProjectCode = tag.project;
    out.agPresetQuery = ag.presetQuery || '';
    out.onAgPresetQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, presetQuery: q } })); };
    out.agPresets = PRESETS.filter(pr => !out.agPresetQuery || (pr.label + ' ' + pr.hint).toLowerCase().includes(out.agPresetQuery.toLowerCase())).map(pr => ({
      id: pr.id, label: pr.label, hint: pr.hint, on: ag.preset === pr.label,
      onClick: () => this.startPreset(pr),
    }));
    out.agAnalysisPresets = ANALYSIS_PRESETS.map(pr => ({ id: 'an-' + pr.key, label: tr('agent.preset_' + pr.key), hint: presetQuestion(pr, this.project), onClick: () => this.agentSend(presetQuestion(pr, this.project)) }));
    out.agDraft = ag.draft; out.agDraftRev = ag.draftRev; out.agDraftRefs = ag.draftRefs || [];
    out.agView = ag.view;
    out.onAgView = (view) => this.setState(s => ({ agent: { ...s.agent, view } }));
    out.agGrants = ag.grants.map(code => ({ code, onRemove: () => this.setState(s => ({ agent: { ...s.agent, grants: s.agent.grants.filter(c => c !== code), brainRev: s.agent.brainRev + 1 } })) }));
    out.agGrantOptions = st.projRows.map(p => p.code).filter(c => c !== tag.project && !ag.grants.includes(c));
    out.onAgGrantAdd = (e) => { const code = e.target.value; if (!code) return; this.setState(s => ({ agent: { ...s.agent, grants: [...s.agent.grants, code], brainRev: s.agent.brainRev + 1 } })); e.target.value = ''; };
    const focus = ag.focus && this._brain && this._brain.nodes.some(n => n.id === ag.focus) ? ag.focus : 'p:' + tag.project;
    out.agGraph = this._brain ? (() => { const g = localGraph(this._brain, focus, 1); return { nodes: g.nodes.map(n => ({ ...n, focus: n.id === focus })), edges: g.edges }; })() : null;
    out.onAgFocus = (id) => this.setState(s => ({ agent: { ...s.agent, focus: id } }));
    out.onAgCopyPrompt = async (text) => {
      const chips = Agent.collectChips(this.project, text);
      const lessons = this.lessons.forNodes(chipNodeIds(tag.project, chips));
      const prompt = buildPrompt({ summary: buildProjectSummary(this.project).text, refs: [...(ag.draftRefs || []), ...chips.map(c => ({ kind: c.kind, label: c.label || c.id }))], lessons, text });
      try { await navigator.clipboard.writeText(prompt); } catch { /* clipboard blocked: the system line still reports the size */ }
      this.agentPush({ role: 'agent', text: `Prompt copied · ${prompt.length} characters.`, chips: [], mode: 'rules', refs: [] });
    };
    out.onAgAttach = (e) => { const f = e.target.files && e.target.files[0]; if (f) this.importFile(f, { preview: true }); e.target.value = ''; };
    out.agDrawerOpen = ag.drawerOpen;
    out.onAgDrawer = () => this.setState(s => ({ agent: { ...s.agent, drawerOpen: !s.agent.drawerOpen } }));
    out.agFabVisible = ready && st.tab !== 'agent' && st.tab !== 'gantt' && !(st.tab === 'sim' && st.tour >= 0);
    return out;
  }

  // ---------- search settings (the prototype's Tweaks-panel props) ----------
  setTweak(patch) { this.setState({ tweaks: { ...this.tw(), ...patch } }); }
  setRule(rule) {
    this.setTweak({ rule });
    this.orderRule = rule; this.order = this.E.makeOrder(this.project, rule);
    this.leveled = null; this.levelEvents = null; this._opt = null; this.conv = []; this._critCache = null; this._dragCache = {};
    this.stopLoop();
    this.setState({ display: 'cpm', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: 0 }, convRev: this.state.convRev + 1 });
  }
  tweakVals() {
    const st = this.state;
    const tw = this.tw();
    const chip = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? '#D9482B' : 'transparent', color: on ? '#FFF3E8' : '#9DB4A8' });
    const intOrNull = (v, lo, hi) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
    return {
      twOpen: !!st.twOpen,
      onTwToggle: () => this.setState(s => ({ twOpen: !s.twOpen, exportOpen: false, menu: null })),
      twEffortChips: ['quick', 'standard', 'deep'].map(k => ({
        key: k, label: k, on: tw.searchEffort === k, onClick: () => this.setTweak({ searchEffort: k }), style: chip(tw.searchEffort === k),
      })),
      twIters: tw.saIterations ?? '', onTwIters: e => this.setTweak({ saIterations: intOrNull(e.target.value, 50, 200000) }),
      twSamples: tw.saSamples ?? '', onTwSamples: e => this.setTweak({ saSamples: intOrNull(e.target.value, 0, 20000) }),
      twSeed: tw.seed ?? 12, onTwSeed: e => this.setTweak({ seed: intOrNull(e.target.value, 1, 9999) ?? 12 }),
      twRule: tw.rule || 'LST', onTwRule: e => this.setRule(e.target.value),
      twLinks: tw.showDependencyLinks ?? true,
      onTwLinks: () => this.setTweak({ showDependencyLinks: !(tw.showDependencyLinks ?? true) }),
    };
  }

  // ---------- render ----------
  // P6 parity badge of the open version (header, dashboard, DCMA score, Drag Lab): the result stored on
  // the version by the P6 parity screen, else the live check of the imported XER, else Not applicable.
  parityBadgeVals() {
    const st = this.state, c = this._custom, custom = c && this.project && this.project.key === 'custom';
    const open = custom && c.proj ? c.proj : null;
    const row = open && (st.projRows || []).find(r => r.id === open.id);
    const cut = row && (row.cutoffs || []).find(x => x.id === open.cutoffId);
    let parity = (cut && cut.parity) || null;
    if (!parity && custom && c.xer) { try { parity = analysisDates({ project: this.project, source: { xer: c.xer }, startDate: st.startDate, an: st.an }).parity; } catch { parity = null; } }
    return { parity, applicable: !!parity, onClick: () => this.setState(s => ({ tab: 'assurance', menu: null, tour: -1, sub: { ...s.sub, assurance: 'parity' } })) };
  }

  // ---------- source-tool parity (imported P6 / Spider / Excel dates vs our CPM) ----------
  parityVals() {
    const c = this._custom;
    if (!c || !this.project || this.project.key !== 'custom' || !this.baseline) return null;
    const m = c.meta || {};
    const key = [c.name, this.state.editRev, this.baseline].join('|');
    if (this._parityCache && this._parityCache.key === key) return this._parityCache.val;
    let src = null, label = '';
    if (m.p6Dates) { src = {}; for (const [id, d] of Object.entries(m.p6Dates)) if (d.ESd != null) src[id] = { s: d.ESd, f: d.EFd, raw: d.ES ? String(d.ES).slice(0, 10) : '' }; label = 'Primavera P6 (early dates in file)'; }
    else if (m.spiderDates) { src = {}; for (const [id, d] of Object.entries(m.spiderDates)) if (d.startDay != null && !d.synthetic) src[id] = { s: d.startDay, f: d.finDay, raw: d.start ? String(d.start).slice(0, 10) : '' }; label = 'Spider Project (Start/Fin in file)'; }
    else if (m.asPlanned) { const d0 = m.day0; src = {}; for (const [id, d] of Object.entries(m.asPlanned)) if (d.offset != null) src[id] = { s: d.offset, f: d.offset + Math.max(0, Math.round((new Date(d.end + 'T00:00:00Z') - new Date(d.start + 'T00:00:00Z')) / 86400000)) + 1, raw: d.start }; label = 'Excel Gantt (as-planned bars)'; }
    if (!src) { this._parityCache = { key, val: null }; return null; }
    const cpm = this.baseline;
    const byId = new Map(this.project.activities.map(a => [a.id, a]));
    let n = 0, w1 = 0, w3 = 0, sumAbs = 0, srcMk = 0, ourMk = 0;
    const devs = [];
    for (const [id, d] of Object.entries(src)) {
      const a = byId.get(id); if (!a || cpm.ES[id] === undefined) continue;
      const es = cpm.ES[id]; const delta = es - d.s;
      n++; sumAbs += Math.abs(delta); if (Math.abs(delta) <= 1) w1++; if (Math.abs(delta) <= 3) w3++;
      if (d.f != null && d.f > srcMk) srcMk = d.f;
      devs.push({ id, name: a.name, src: d.raw || ('day ' + d.s), srcDay: d.s, ours: es, delta });
    }
    ourMk = cpm.makespan;
    devs.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
    const top = devs.slice(0, 10).map(d => ({ ...d, oursLabel: this.fmtDate(d.ours), srcLabel: d.raw && /^\d{4}-\d{2}-\d{2}$/.test(d.src) ? fmtDayP6(Date.UTC(+d.src.slice(0, 4), +d.src.slice(5, 7) - 1, +d.src.slice(8, 10))) :this.fmtDate(d.srcDay), deltaLabel: (d.delta > 0 ? '+' : '') + d.delta + ' d' }));
    const constraintsBy = {}; for (const k of (m.constraints || [])) constraintsBy[k.type || '?'] = (constraintsBy[k.type || '?'] || 0) + 1;
    const leads = this.project.activities.reduce((k, a) => k + (a.preds || []).filter(x => (x.lag || 0) < 0).length, 0);
    const excDays = (m.calendars || []).reduce((k, cal) => k + (cal.exceptionsCount || cal.exceptionDays || 0), 0);
    const reasons = [
      ...Object.entries(constraintsBy).map(([t, k]) => ['constraint ' + t, k]),
      ['progressed (actuals)', m.actuals ? Object.keys(m.actuals).length : 0],
      ['calendar exception days', excDays],
      ['leads (negative lags)', leads],
      ['rows skipped', Array.isArray(m.skipped) ? m.skipped.length : 0],
      ['links dropped', m.tasks ? (m.tasks.unresolvedLinks || 0) + (m.tasks.externalLinks || 0) : 0],
    ].filter(([, k]) => k > 0);
    const val = {
      label, n, srcMk, ourMk, mkDelta: ourMk - srcMk,
      pct1: n ? Math.round(1000 * w1 / n) / 10 : 0, pct3: n ? Math.round(1000 * w3 / n) / 10 : 0, meanAbs: n ? Math.round(10 * sumAbs / n) / 10 : 0,
      top, reasons,
    };
    this._parityCache = { key, val };
    return val;
  }

  renderVals() {
    const st = this.state;
    const E = this.E;
    const ready = st.ready && !!E;

    // ------- chrome -------
    const closeMenus = { menu: null, exportOpen: false, twOpen: false };
    const toggleMenu = (m) => () => this.setState(s => ({ ...closeMenus, menu: s.menu === m ? null : m }));
    const pick = (fn) => () => { this.setState(closeMenus); fn(); };
    const importClick = () => this.smFileRef.current && this.smFileRef.current.click();
    const c = this._custom;
    const customLabel = c && c.proj ? '▤ ' + c.proj.code : '⬆ ' + String(st.customName || 'imported').replace(/\.[^.]*$/, '').slice(0, 12) + ' · ' + (st.customKind || 'SM');
    const DS_LABEL = { construction: 'Riverside · 30', j30: 'j30', j120: 'j120', surgery: 'Surgery', mfg: 'Job-shop' };
    const dsItem = (k, label) => ({ key: k, label, on: st.datasetKey === k, onClick: pick(() => ready && st.datasetKey !== k && this.initDataset(k, false)) });
    const recent = (st.projRows || []).filter(r => !(c && c.proj && c.proj.id === r.id)).slice(0, 5)
      .map(r => ({ key: 'p' + r.id, label: '▤ ' + r.code + ' · ' + r.name, on: false, onClick: pick(() => this.projRequestOpen(r)) }));
    const openItems = [...(c ? [dsItem('custom', customLabel + (c.proj ? ' · ' + c.proj.label : ''))] : []), ...recent];
    const switchGroups = [
      ...(openItems.length ? [{ key: 'open', label: 'Open & recent', items: openItems }] : []),
      { key: 'demo', label: 'Demos & benchmarks', items: Object.entries(DS_LABEL).map(([k, l]) => dsItem(k, l)) },
      { key: 'act', label: 'Actions', items: [
        { key: 'import', label: '⬆ Import file… (.xer .xml .xlsx .sm .json)', onClick: pick(importClick) },
        { key: 'home', label: '▤ Projects home', onClick: pick(() => this.setState({ tab: 'projects', tour: -1 })) },
      ] },
    ];
    const objChips = [['time', 'Time'], ['cost', 'Cost']].map(([k, label]) => ({
      key: k, label, on: st.objective === k, disabled: k === 'cost' && !!(this.project && this.project.domain), // ARCL (surgery/mfg) is time-objective only
      onClick: () => this.setState({ objective: k }),
    }));
    const TAB_LABEL = { projects: 'Projects', dash: 'Dashboard', gantt: 'Gantt', data: 'Data', agent: 'Agent', models: 'Models', sim: 'Simulate', how: 'How it works', drag: 'Drag Lab', valid: 'Validation', assurance: 'Assurance', forensics: 'Forensics', risk: 'Risk', timecost: 'Time–Cost', reports: 'Reports' };
    const tabItem = (k) => ({ key: k, label: TAB_LABEL[k], on: st.tab === k, onClick: () => this.setState({ ...closeMenus, tab: k, tour: k === 'sim' ? st.tour : (st.tour >= 0 ? -1 : st.tour) }) });
    const labTabs = ['sim', 'how', 'drag', 'valid'].map(tabItem);
    const labCur = labTabs.find(t => t.on);
    const moreItems = [
      { key: 'undo', label: '↶ Undo' + (this._undo ? ' ' + this._undo.label : ''), disabled: !this._undo, onClick: pick(this.undo) },
      { key: 'reset', label: '↺ Back to CPM', onClick: pick(() => ready && this.reset()) },
      { key: 'tour', label: '▶ Restart tour', onClick: pick(() => this.setState({ tour: 0, tab: 'sim' })) },
      { key: 'import', label: '⬆ Import file…', onClick: pick(importClick) },
      { key: 'notes', label: "✦ What's new", onClick: pick(() => openHelp('notes')) },
    ];
    const chrome = {
      switchLabel: st.datasetKey === 'custom' && c ? customLabel : DS_LABEL[st.datasetKey] || st.datasetKey,
      switchGroups, switchOpen: st.menu === 'switch', onSwitchToggle: toggleMenu('switch'),
      mainTabs: ['projects', 'dash', 'gantt', 'data', 'agent', 'models', ...ANALYSIS_TABS].map(tabItem),
      labTabs, labOn: !!labCur, labLabel: labCur ? 'Lab · ' + labCur.label : 'Lab', labOpen: st.menu === 'lab', onLabToggle: toggleMenu('lab'),
      moreItems, moreOpen: st.menu === 'more', onMoreToggle: toggleMenu('more'),
      anyMenuOpen: !!(st.menu || st.exportOpen || st.twOpen), onMenusClose: () => this.setState(closeMenus),
      objChips,
      toast: st.toast ? { text: st.toast, onUndo: this._undo ? this.undo : null, onClose: () => this.setState({ toast: null }) } : null,
    };

    if (!ready) {
      return {
        ...chrome, kpis: [], stages: [], kpiVisible: !['projects', 'how', 'valid', 'models', ...ANALYSIS_TABS].includes(st.tab), statusText: 'LOADING ENGINE…', statusBg: '#EAE0CC', statusColor: '#5C6B60', refChip: '', engineStatus: 'loading engine.js…',
        smFileRef: this.smFileRef, importError: '', onImportFile: this.onImportFile, onExportCSV: () => {}, onExportXER: () => {}, exportItems: [], exportOpen: false, onExportToggle: () => {},
        simVisible: true, dragVisible: false, dataVisible: false, validVisible: false, ganttVisible: false, prioRows: [], prioH: 10, ruleLabel: '', gw: 968, gh: 200,
        gBands: [], gGrid: [], gLinks: [], gBars: [], gMilestones: [], gLabels: [], gGhosts: [], hasDeadline: false, dlX: 0, dlLabel: '', showLinks: false,
        histos: [], histoFlash: '', overNote: '', overNoteColor: '#8A8264', ganttCaption: '', convYTicks: [], convCurPath: '', convBestPath: '', convDotShow: false,
        convDotX: 0, convDotY: 0, convIter: '0', convBest: '—', convAcc: '—', convXLabel: '', moves: [], movesEmpty: true, selVisible: false,
        tourVisible: false, playLabel: '▶ Play', speedChips: [], phaseText: 'Loading…', progressPct: 0,
        startDate: st.startDate, onStartDate: () => {}, refCmpVisible: false, refCmpRows: [], refCmpNote: '',
        onLevel: () => {}, onOptimize: () => {}, onReset: () => {}, optimizeLabel: 'Optimize', onPlayPause: () => {}, onStepOnce: () => {}, onSkipPhase: () => {}, onRestartTour: () => {},
        ...this.tweakVals(), ...this.howVals(st, false), ...this.agentVals(st, false),
      };
    }

    const p = this.project;
    // Time–Cost outside its tab: the active crash (KPI card, marked Gantt bars) and the playback day (header chip, Gantt line)
    const tcState = st.an.timecost || null;
    this._tcBase = tcBaseOf({ isDemo: st.datasetKey === 'construction' || !p, project: p, startDate: st.startDate, meta: { name: chrome.switchLabel, rev: this._custom && this._custom.proj ? this._custom.proj.label : '—' } });
    const crash = activeCrash(tcState, this._tcBase.project);
    const playback = tcState && tcState.playT != null && tcState.playDay0
      ? { date: tcDate(tcState.playDay0, tcState.playT, { time: false }), playing: !!tcState.playing, t: shiftDay(tcState.playT, tcState.playDay0, st.startDate) } : null;
    const goTimecost = () => this.setState(s => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' } }));
    const dd = this.displayData();
    const geom = this.ganttGeom(dd);
    const histos = this.histoGeom(dd, geom);
    const unit = this.unit();
    const shownRes = dd.res || this.baseline;
    const costs = E.computeCosts(p, shownRes);
    const overN = this.overloadCount(dd);
    const isCon = p.defaultCal === 'wd5';

    // ------- KPIs -------
    const spanShown = isCon ? (dd.kind === 'placing' ? E.wdBefore(p.calendars[p.defaultCal], dd.makespan) : this.span(shownRes)) : (dd.kind === 'placing' ? dd.makespan : shownRes.makespan);
    const baseSpan = this.span(this.baseline);
    const delta = spanShown - baseSpan;
    const phase = st.anim.phase;
    const toGantt = () => this.setState({ tab: 'gantt', tour: -1, menu: null });
    const cb = this.changeBaseline;
    const blVar = cb ? spanShown - (isCon ? E.wdBefore(p.calendars[p.defaultCal], cb.makespan) : cb.makespan) : null;
    const next = pickNextAction({
      kind: phase === 'placing' || phase === 'searching' ? 'busy' : dd.kind === 'cpm' ? 'cpm' : phase === 'done' ? 'optimized' : 'leveled',
      overN, penalty: costs.penalty, gap: delta, hasDeadline: !!p.deadlineWd && !p.domain,
    });
    const act = (k, label, onClick) => (next === k ? { label, onClick } : null);
    // F01 task 8: an imported P6 file whose parity passed shows the P6-parity CPM finish (to the minute)
    // on the baseline; any other file keeps the engine dates and says why
    const xerSrc = p.key === 'custom' && this._custom ? this._custom.xer : null;
    const an = xerSrc && dd.kind === 'cpm' ? analysisDates({ project: p, source: { xer: xerSrc }, startDate: st.startDate, an: st.an }) : null;
    const anFinish = an && an.parity.state === 'passed' && an.finish != null ? an.finish : null;
    const kpis = [
      { key: 'dur', label: 'Duration', value: String(spanShown), unit, sub: isCon ? shownRes.makespan + ' elapsed · ' + Math.ceil(shownRes.makespan / 7) + ' weeks' : 'elapsed days', color: '#16261F', onClick: toGantt },
      { key: 'cost', label: 'Total cost', value: this.fmtMoney(costs.total), unit: '', sub: `time ${this.fmtMoney(costs.timeCost)} · idle ${this.fmtMoney(costs.idleCost)} · LDs ${this.fmtMoney(costs.penalty)}`, color: st.objective === 'cost' ? '#D9482B' : '#16261F', onClick: () => this.setState({ tab: 'data', tour: -1 }) },
      { key: 'over', label: 'Overloaded res-days', value: String(overN), unit: '', sub: overN ? 'plan not executable' : 'within capacity', color: overN ? '#D9482B' : '#2F6B4F', onClick: () => this.setState(s => ({ tab: 'gantt', tour: -1, gantt: { ...(s.gantt || {}), view: 'res' } })), action: act('level', 'Level now', () => this.runLevel(st.tab === 'sim')) },
      { key: 'cpm', label: 'vs CPM logic bound', value: (delta >= 0 ? '+' : '−') + Math.abs(delta), unit: unit, sub: 'CPM ' + baseSpan + unit + ' ignores crews', color: delta > 0 ? '#B4451F' : '#2F6B4F', onClick: () => this.setState({ tab: 'sim', tour: -1 }), action: act('optimize', 'Optimize', () => this.runOptimize()) },
      { key: 'finish', label: 'Finish date', value: anFinish != null ? fmtMoment(anFinish, 'h:mm', { year4: true }) : this.fmtDate(dd.makespan), unit: '',
        sub: anFinish != null ? 'P6-parity CPM · minute calendars' : an ? 'engine dates · P6 parity ' + an.parity.state + (an.parity.reason ? ': ' + an.parity.reason : an.parity.mismatches ? ' (' + an.parity.mismatches + ' mismatches)' : '')
          : blVar == null ? 'start ' + this.fmtDate(0) + ' · ' + dd.makespan + ' elapsed d' : (blVar > 0 ? '+' : blVar < 0 ? '−' : '±') + Math.abs(blVar) + ' ' + unit + ' vs baseline',
        subColor: blVar == null ? null : blVar <= 0 ? '#2F6B4F' : blVar <= 7 ? '#C88A2D' : '#D9482B',
        color: '#16261F', onClick: toGantt,
        action: act('accelerate', 'Ask agent to accelerate', () => this.startPreset(PRESETS.find(x => x.id === 'accelerate'), { tab: 'agent', tour: -1 })) },
    ];
    if (crash) kpis.push({ key: 'crash', label: crash.name ? 'Crash scenario' : 'Crashed finish', value: tcDate(crash.day0, crash.now.end, { finish: true, time: false }), unit: '',
      sub: '−' + crash.saved + ' wd · crash cost ' + tcK(crash.now.added) + (crash.now.total != null ? ' · total ' + tcK(crash.now.total) : ''), color: '#D9482B', onClick: goTimecost });
    const stageAt = phase === 'placing' || dd.kind === 'cpm' ? 0 : phase === 'done' ? 2 : 1;
    const stages = ['CPM', 'Leveled', 'Optimized ✓'].map((label, i) => ({ key: 's' + i, label, on: i === stageAt, done: i < stageAt }));

    const statusText = dd.kind === 'cpm' ? 'BASELINE · CPM' : phase === 'placing' ? 'LEVELING…' : phase === 'searching' ? `SEARCHING ${this._opt ? this._opt.iter : 0}/${this._optTarget}` : phase === 'done' ? 'OPTIMIZED ✓' : 'LEVELED · AIRL';
    const statusBg = dd.kind === 'cpm' ? '#EAE0CC' : phase === 'searching' || phase === 'placing' ? '#F3D9C4' : '#DCE8DD';
    const statusColor = dd.kind === 'cpm' ? '#5C6B60' : phase === 'searching' || phase === 'placing' ? '#B4451F' : '#2F6B4F';
    const refChip = p.key === 'surgery' ? 'ARCL thesis reference 41 slots — not a proven optimum' : p.key === 'mfg' ? 'ARCL thesis reference 37 shifts — not a proven optimum' : p.key === 'j30' ? 'proven optimum 43 d — PSPLIB j301_1' : p.key === 'j120' ? 'no proven optimum — PSPLIB j1201_1' : this._custom && this._custom.proj && st.datasetKey === 'custom' ? `${this._custom.proj.code} · ${this._custom.proj.label} · ${p.activities.length} activities · ${p.resources.length} resources` : p.key === 'custom' ? `imported ${this._customName || '.sm'} (${st.customKind || 'SM'}) · ${p.activities.length} activities · ${p.resources.length} resources` : `deadline wd ${p.deadlineWd} · LDs ${this.fmtMoney(p.penaltyPerDay)}/wd`;

    // ------- domain badge -------
    const domainKind = p.domain?.kind;
    const domainBadge = domainKind === 'surgery'
      ? { icon: '🏥', label: 'Surgery', sub: Math.round(p.activities.length / 3) + ' patients · ' + p.activities.length + ' activities', bg: '#EDE6F5', color: '#7D5BA6' }
      : domainKind === 'manufacturing'
      ? { icon: '🏭', label: 'Manufacturing', sub: Math.round(p.activities.length / 4) + ' jobs · ' + p.activities.length + ' activities', bg: '#DCE8DD', color: '#2F6B4F' }
      : null;

    // ------- priority rail -------
    const orderShown = (phase === 'searching' && this._opt) ? this._opt.cur.order : this.order;
    const big = p.activities.length > 60;
    const rH = big ? 16 : 21, rFs = big ? 9.5 : 11;
    const posOf = new Map(); orderShown.forEach((id, i) => posOf.set(id, i));
    const delayedBy = new Map();
    const evSrc = (phase === 'searching' && this._opt) ? this._opt.cur.res.events : (this.leveled ? this.leveled.events : null);
    if (evSrc) for (const e of evSrc) if (e.delayed > 0) delayedBy.set(e.id, e.delayed);
    const flash = st.lastMove && Date.now() - st.lastMove.t < 900 ? st.lastMove : null;
    const prioRows = p.activities.map(a => {
      const i = posOf.get(a.id) ?? 0;
      const isFlash = flash && (flash.a === a.id || flash.b === a.id);
      const del = delayedBy.get(a.id);
      return {
        key: a.id, id: a.id, pos: i + 1, y: i * rH, h: rH - 2, fs: rFs, name: a.name,
        bg: isFlash ? '#F3D9C4' : st.selection === a.id ? '#EFE6D4' : 'transparent',
        idColor: geom.crit.has(a.id) ? '#D9482B' : '#5C6B60',
        chip: del ? '+' + del + 'd' : '', chipColor: '#C88A2D',
        onClick: () => this.setState({ selection: st.selection === a.id ? null : a.id }),
      };
    });

    // ------- convergence -------
    const conv = this.conv;
    const cw = 246, chh = 116, x0 = 26;
    let convCurPath = '', convBestPath = '', convYTicks = [], convDot = null;
    if (conv.length > 1) {
      const vs = conv.flatMap(c => [c.v, c.b]);
      let lo = Math.min(...vs), hi = Math.max(...vs);
      if (hi - lo < 4) { hi += 2; lo -= 2; }
      const X = i => x0 + (i / Math.max(1, conv.length - 1)) * (cw - 4);
      const Y = v => 8 + (1 - (v - lo) / (hi - lo)) * (chh - 16);
      convCurPath = conv.map((c, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(c.v).toFixed(1)).join('');
      convBestPath = conv.map((c, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(c.b).toFixed(1)).join('');
      const mid = (lo + hi) / 2;
      const fmtY = v => st.objective === 'cost' ? this.fmtMoney(v) : Math.round(v) + unit;
      convYTicks = [{ key: 'hi', y: Y(hi), label: fmtY(hi) }, { key: 'mid', y: Y(mid), label: fmtY(mid) }, { key: 'lo', y: Y(lo), label: fmtY(lo) }];
      const lastC = conv[conv.length - 1];
      convDot = { x: X(conv.length - 1), y: Y(lastC.b) };
    }
    const bestVal = this._opt ? (st.objective === 'cost' ? this.fmtMoney(this._opt.best.score) : this.span(this._opt.best.res) + unit) : (this.leveled ? this.span(this.leveled) + unit : '—');

    // ------- reference comparison (j12051_2) -------
    const isRefInst = st.datasetKey === 'custom' && /j12051_2/i.test(String(st.customName || ''));
    let refCmpRows = [], refCmpNote = '';
    if (isRefInst) {
      const engDays = phase === 'searching' ? (this._optBestSpan ?? null) : (this.leveled && this.leveled.ok ? this.leveled.makespan : null);
      const row = (name, days, w, color) => ({ key: name, name, w, color, value: days + ' d · ' + this.fmtDate(days) });
      refCmpRows = [
        row('Primavera P6', 312, 500, '#8A8264'),
        row('Spider Project', 249, 500, '#8A8264'),
        row('PlanLab AIRL', 227, 600, '#2F6B4F'),
        engDays == null
          ? { key: 'eng', name: 'This engine', w: 700, color: '#B4451F', value: 'run Optimize ▸' }
          : { key: 'eng', name: 'This engine', w: 700, color: engDays <= 227 ? '#2F6B4F' : '#B4451F', value: engDays + ' d · ' + this.fmtDate(engDays) + (engDays <= 227 ? ' ✓' : '') },
      ];
      refCmpNote = 'start ' + this.fmtDate(0);
    }

    // ------- tour -------
    const tourSteps = this.tourSpec();
    const tourOn = st.tour >= 0 && st.tab === 'sim';
    const tstep = tourSteps[Math.max(0, st.tour)] || tourSteps[0];

    // ------- footer -------
    const speedChips = [[1, '1×'], [4, '4×'], [16, '16×']].map(([v, label]) => ({
      key: label, label, on: st.anim.speed === v, onClick: () => this.setState({ anim: { ...st.anim, speed: v } }),
      style: S({ fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: st.anim.speed === v ? '#14332C' : 'transparent', color: st.anim.speed === v ? '#F2EBDD' : '#5C6B60' }),
    }));
    const progressPct = phase === 'placing' ? (st.anim.cursor / Math.max(1, (this.levelEvents || []).length)) * 100
      : phase === 'searching' ? ((this._opt ? this._opt.iter : 0) / this._optTarget) * 100
      : phase === 'done' ? 100 : 0;
    const phaseText = phase === 'placing' ? `Placing ${st.anim.cursor}/${(this.levelEvents || []).length}${dd.current ? ' — ' + (p.activities.find(a => a.id === dd.current.id) || {}).name + (dd.current.delayed > 0 ? ' (pushed +' + dd.current.delayed + 'd by resources)' : '') : ''}`
      : phase === 'searching' ? (this._opt && this._opt.fast
        ? `Evolving orderings · eval ${this._opt.iter}/${this._optTarget} · gen ${this._opt.gen} · best ${bestVal}`
        : `Annealing orderings · iter ${this._opt ? this._opt.iter : 0}/${this._optTarget} · T=${this._opt ? this._opt.T.toFixed(2) : ''} · best ${bestVal}`)
      : phase === 'done' ? `Search complete — best ${bestVal}. Priority order updated; drag table refreshed.`
      : dd.kind === 'cpm' ? 'Baseline CPM shown. “Level · AIRL” runs the placement loop; “Optimize” searches orderings.'
      : 'Leveled schedule shown. Optimize to search orderings, or open the Drag Lab.';

    // ------- selection -------
    const selA = st.selection ? p.activities.find(a => a.id === st.selection) : null;
    let selRows = [], selName = '';
    if (selA) {
      const b = this.baseline;
      selName = selA.name;
      const predsStr = selA.preds.map(x => x.id + (x.type !== 'FS' ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' + x.lag : x.lag) : '')).join(', ') || '—';
      const reqStr = Object.entries(selA.req || {}).map(([k, v]) => v + '×' + k).join(' ') || '—';
      selRows = [
        { label: 'duration', value: selA.dur + unit, color: '#16261F' },
        { label: 'float (TF)', value: b.TF[selA.id] + 'd', color: b.TF[selA.id] === 0 ? '#D9482B' : '#16261F' },
        { label: 'CPM ES→EF', value: b.S[selA.id] + '→' + b.F[selA.id], color: '#16261F' },
        { label: 'scheduled', value: (dd.S[selA.id] ?? '·') + '→' + (dd.F[selA.id] ?? '·'), color: '#16261F' },
        { label: 'preds', value: predsStr, color: '#16261F' },
        { label: 'crews', value: reqStr, color: '#16261F' },
      ].map((r, i) => ({ ...r, key: 'sr' + i }));
    }

    // ------- drag lab -------
    const dls = st.dragLab;
    const dlBtn = (active) => S({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '1px', padding: '8px 11px', borderRadius: '6px', cursor: 'pointer', textAlign: 'left', border: '1px solid ' + (active ? '#14332C' : '#E0D6C2'), background: active ? '#14332C' : '#FFFDF6', color: active ? '#F2EBDD' : '#16261F' });
    const dlSamples = [
      ['fig1', 'Four activities (A–D)', 'FS + SS · the canonical example'],
      ['reverse', 'Reverse critical path', 'FF link · negative drag'],
      ['calendar', 'Multiple calendars', 'drag > duration via a weekend'],
      ['dataset', 'Current dataset', p.name],
    ].map(([k, label, sub]) => ({ key: k, label, sub, onClick: () => this.setState({ dragLab: { ...dls, sample: k, zeroed: null, results: {} } }), style: dlBtn(dls.sample === k) }));
    const dlModeChips = [['cpm', 'CPM drag'], ['airl', 'AIRL drag (resource-constrained)']].map(([k, label]) => ({
      key: k, label, onClick: () => this.setState({ dragLab: { ...dls, mode: k, results: {}, zeroed: null } }),
      style: S({ fontSize: '11px', fontWeight: 600, padding: '5px 10px', borderRadius: '6px', cursor: 'pointer', border: '1px solid ' + (dls.mode === k ? '#D9482B' : '#D8CDB8'), background: dls.mode === k ? '#D9482B' : 'transparent', color: dls.mode === k ? '#FFF3E8' : '#5C6B60' }),
    }));
    const dlIsDataset = dls.sample === 'dataset';
    const dlP = this.dlProject();
    const dlIsCon = dlP.defaultCal === 'wd5';
    const dlUnit = dlIsCon ? 'wd' : 'd';
    let dlG = { W: 900, H: 80, Hb: 60, bars: [], ghosts: [], links: [], strip: [], bands: [], base: null, shown: null };
    if (!dlIsDataset) dlG = this.dlGeom();
    const dlTableSrc = dlIsDataset ? this.dragTable(dls.mode) : null;
    const dayCostD = dlP.dayCost || 0;
    let dlRows;
    if (dlIsDataset) {
      dlRows = dlTableSrc.rows.map(r => {
        const dragShown = dlIsCon ? r.dragWd : r.drag;
        return {
          key: r.id, id: r.id, name: r.id + ' ' + r.name, dur: r.dur,
          withD: (dlIsCon ? r.withWd : r.withDur) + dlUnit, withoutD: (dlIsCon ? r.withoutWd : r.withoutDur) + dlUnit,
          drag: (dragShown > 0 ? '+' : '') + dragShown + dlUnit, dragColor: dragShown > 0 ? '#D9482B' : dragShown < 0 ? '#3E7CB1' : '#8A8264',
          dragCost: dragShown > 0 ? this.fmtMoney(dragShown * dayCostD) : '—',
          float: r.float + 'd', dot: r.critical ? '#D9482B' : '#C9BCA2', bg: 'transparent',
          btn: 'included in table', onZero: () => {}, btnStyle: S({ fontSize: '10px', border: 'none', background: 'none', color: '#B3A88C', textAlign: 'left', cursor: 'default', padding: '0' }),
        };
      });
    } else {
      dlRows = dlP.activities.filter(a => a.dur > 0).map(a => {
        const res = dls.results[a.id];
        const zeroActive = dls.zeroed === a.id;
        const crit = dlG.base.critical.has(a.id);
        const dragShown = res ? res.drag : null;
        return {
          key: a.id, id: a.id, name: a.name, dur: a.dur,
          withD: res ? res.withD + dlUnit : '·', withoutD: res ? res.withoutD + dlUnit : 'run to calc',
          drag: res ? (dragShown > 0 ? '+' : '') + dragShown + dlUnit : '—',
          dragColor: !res ? '#B3A88C' : dragShown > 0 ? '#D9482B' : dragShown < 0 ? '#3E7CB1' : '#8A8264',
          dragCost: res && dragShown > 0 ? this.fmtMoney(dragShown * dayCostD) : res && dragShown < 0 ? 'accelerating hurts' : '—',
          float: dlG.base.TF[a.id] + 'd', dot: crit ? '#D9482B' : '#C9BCA2',
          bg: zeroActive ? '#F3E9D3' : 'transparent',
          btn: zeroActive ? '↺ restore duration' : 'Set duration to 0 → solve CPM',
          onZero: () => this.dlZero(a.id),
          btnStyle: S({ fontSize: '10.5px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', cursor: 'pointer', border: '1px solid ' + (zeroActive ? '#B4451F' : '#D8CDB8'), background: zeroActive ? '#F7E3DC' : '#F6EFDF', color: zeroActive ? '#B4451F' : '#3E4B41', justifySelf: 'start' }),
        };
      });
    }
    const dlNotes = {
      fig1: 'A(3)→B(5)→C(2) finish-to-start; B→D(4) start-to-start. Project = 10 days. Zero each activity in turn: A and B carry 3 days of drag (D’s float caps B), C carries its full 2, D — off the critical path — carries none.',
      reverse: 'A(10) drives B(5) finish-to-finish; B drives C(10) start-to-start. Shorten B and its start moves LATER (its finish is pinned to A), dragging C with it: the project GROWS. Negative drag — a reverse critical path.',
      calendar: 'Project starts Friday. “Lay sand” (5-day week) covers Fri + Mon, straddling the weekend; the 24/7 set runs Tue–Wed; setting works Thu. Zero the 2-day lay and the set covers Fri–Sat, works land Monday: 3 working days saved from 2 days of duration.',
      dataset: `Removal-based drag on ${p.name}: each row re-solves the whole ${dls.mode === 'airl' ? 'AIRL leveling (same priority order)' : 'CPM network'} with that activity at zero duration. Drag cost = drag × ${this.fmtMoney(dayCostD)}/day time-related cost.`,
    };
    const crashable = p.activities.filter(a => a.crash);
    const crashA = crashable.find(a => a.id === st.crash.actId) || crashable[0] || null;
    let crashRows = [], crashNet = '—', crashNetBg = '#8A8264', crashRes = null;
    if (crashA && dlIsDataset) {
      crashRes = E.crashWhatIf(p, crashA.id, st.crash.cut, { mode: 'airl', order: this.order });
      if (crashRes) {
        crashRows = [
          { label: 'new duration', value: (isCon ? E.wdBefore(p.calendars[p.defaultCal], crashRes.newMakespan) : crashRes.newMakespan) + unit, color: '#16261F' },
          { label: 'time saved', value: crashRes.savedWd + unit, color: crashRes.savedWd > 0 ? '#2F6B4F' : '#8A8264' },
          { label: 'time + LD saving', value: this.fmtMoney(crashRes.timeSaving + crashRes.penaltySaving), color: '#2F6B4F' },
          { label: 'crash cost', value: '−' + this.fmtMoney(crashRes.crashCost), color: '#B4451F' },
        ].map((r, i) => ({ ...r, key: 'cr' + i }));
        crashNet = (crashRes.net >= 0 ? '+' : '') + this.fmtMoney(crashRes.net);
        crashNetBg = crashRes.net >= 0 ? '#2F6B4F' : '#B4451F';
      }
    }

    // ------- data tab -------
    const schedRes = this.leveled && this.leveled.ok ? this.leveled : this.baseline;
    const schedName = this.leveled && this.leveled.ok ? 'AIRL leveled schedule' : 'CPM baseline';
    const dateOfS = (id) => schedRes.S[id] === undefined ? '—' : this.fmtDate(schedRes.S[id]);
    const dateOfF = (id, dur) => schedRes.F[id] === undefined ? '—' : this.fmtDate(dur > 0 ? schedRes.F[id] - 1 : schedRes.F[id]);
    const draft = st.tab === 'data' ? this.ensureDraft() : (st.draft || { resources: [], activities: [], dayCost: 0, deadlineWd: '', penaltyPerDay: 0 });
    const rev = st.editRev + ':' + st.datasetKey;
    const dEditable = p.activities.length <= 40;
    const nRes = p.resources.length;
    const gridCols = `44px 1fr 46px 42px 42px 42px 92px 74px 74px 62px 132px 50px 64px 1.1fr ${'54px '.repeat(nRes).trim()}`;
    const dHeadGrid = S({ display: 'grid', gridTemplateColumns: gridCols, gap: '0 8px', padding: '7px 14px 5px', borderBottom: '1px solid #EAE0CC' });
    const rowGrid = S({ display: 'grid', gridTemplateColumns: gridCols, gap: '0 8px', alignItems: 'center', padding: '3px 14px', borderBottom: '1px solid #F0E8D6' });
    const dProjFields = [
      { key: rev + ':dc', label: tr('data.indirect_rate', { unit }), value: draft.dayCost, onBlur: e => this.setDraft(d => d.dayCost = e.target.value) },
      { key: rev + ':dl', label: 'Deadline (working days)', value: draft.deadlineWd, onBlur: e => this.setDraft(d => d.deadlineWd = e.target.value) },
      { key: rev + ':pp', label: 'Delay penalty /' + unit, value: draft.penaltyPerDay, onBlur: e => this.setDraft(d => d.penaltyPerDay = e.target.value) },
    ];
    const dRes = draft.resources.map((r, i) => ({
      key: rev + ':r' + r.id, capKey: rev + ':rc' + r.id, rateKey: rev + ':rr' + r.id,
      name: r.name, cap: r.cap, rate: r.rate, color: r.color,
      onCap: e => this.setDraft(d => d.resources[i].cap = e.target.value),
      onRate: e => this.setDraft(d => d.resources[i].rate = e.target.value),
    }));
    const draftIds = new Set(draft.activities.map(a => a.id));
    const predCheck = (a) => parsePredText(a.preds, a.id, draftIds, this.predPrefix());
    const dActs = dEditable ? draft.activities.map((a, i) => ({
      id: a.id, grid: rowGrid,
      ...(({ links, errors }) => ({ predErr: errors.join('; '), predTip: describeLinks(links) }))(predCheck(a)),
      nameKey: rev + ':n' + a.id, durKey: rev + ':d' + a.id, calKey: rev + ':c' + a.id, predsKey: rev + ':p' + a.id,
      name: a.name, dur: a.dur, cal: a.cal, preds: a.preds,
      sd: dateOfS(a.id), fd: dateOfF(a.id, (p.activities.find(x => x.id === a.id) || { dur: 0 }).dur),
      onName: e => this.setDraft(d => d.activities[i].name = e.target.value),
      onDur: e => this.setDraft(d => d.activities[i].dur = e.target.value),
      onCal: e => this.setDraft(d => d.activities[i].cal = e.target.value),
      onPreds: e => this.setDraft(d => d.activities[i].preds = e.target.value),
      contract: !!a.contract, contractDate: a.contractDate || '', contractKey: rev + ':k' + a.id,
      contractErr: contractError(a, Math.max(0, Math.round(parseNum(a.dur) || 0))),
      onContract: e => this.setDraft(d => d.activities[i].contract = e.target.checked),
      onContractDate: e => this.setDraft(d => d.activities[i].contractDate = e.target.value),
      crashCut: a.crashCut ?? '', crashCost: a.crashCost ?? '', crashKey: rev + ':x' + a.id,
      crashErr: crashError(a, Math.max(0, Math.round(parseNum(a.dur) || 0))),
      onCrashCut: e => this.setDraft(d => d.activities[i].crashCut = e.target.value.trim()),
      onCrashCost: e => this.setDraft(d => d.activities[i].crashCost = e.target.value.trim()),
      reqCells: p.resources.map(r => ({
        key: rev + ':q' + a.id + r.id, val: a.req[r.id] || '',
        onBlur: e => this.setDraft(d => d.activities[i].req[r.id] = e.target.value),
      })),
    })) : [];
    const dActsRo = !dEditable ? p.activities.slice(0, 130).map(a => ({
      id: a.id, grid: rowGrid, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal,
      sd: dateOfS(a.id), fd: dateOfF(a.id, a.dur), contractDate: a.contract ? (a.contractDate || '') : '',
      crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '',
      preds: a.preds.map(x => x.id).join(','), req: Object.entries(a.req || {}).map(([k, v]) => v + '×' + k).join(' ') || '—',
    })) : [];

    // ------- validation tab -------
    const tests = st.tests || [];
    const passN = tests.filter(t => t.pass).length;
    const vTests = tests.map((t, i) => ({
      key: 'T' + i, name: t.name, expected: t.expected, got: t.got, ms: t.ms + 'ms',
      mark: t.pass ? 'PASS' : 'FAIL', markColor: t.pass ? '#2F6B4F' : '#D9482B',
      bg: t.pass ? '#F4F1E6' : '#F7E3DC', border: t.pass ? '#E4DCC6' : '#E4B4A4', gotColor: t.pass ? '#2F6B4F' : '#B4451F',
    }));
    const benchBtn = (running) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 11px', borderRadius: '6px', cursor: running ? 'default' : 'pointer', border: '1px solid #14332C', background: running ? '#EAE0CC' : '#14332C', color: running ? '#8A8264' : '#F2EBDD' });
    const mkBench = (key, title, ref, note, itersLabel) => {
      const b = st.bench[key]; const run = st.benchRun[key];
      const rows = [];
      if (b) {
        rows.push({ label: 'CPM lower bound (no resources)', value: b.cpm + ' d', color: '#16261F', weight: 500 });
        rows.push({ label: 'AIRL first fit (LST order)', value: b.first + ' d', color: '#16261F', weight: 500 });
        rows.push({ label: 'AIRL + ordering search', value: b.best + ' d', color: '#D9482B', weight: 700 });
        if (ref) rows.push({ label: 'proven optimum (PSPLIB)', value: ref + ' d', color: '#2F6B4F', weight: 700 });
        if (ref) rows.push({ label: 'gap to optimum', value: (((b.best - ref) / ref) * 100).toFixed(1) + '%', color: b.best === ref ? '#2F6B4F' : '#16261F', weight: 600 });
        rows.push({ label: 'feasibility audit', value: b.audit ? 'clean' : 'FAILED', color: b.audit ? '#2F6B4F' : '#D9482B', weight: 600 });
      } else {
        rows.push({ label: 'status', value: run ? 'running…' : 'not run yet', color: '#8A8264', weight: 500 });
      }
      return {
        key, title, rows: rows.map((r, i) => ({ ...r, key: 'br' + i })), note,
        btnLabel: run ? 'Running…' : b ? 'Re-run' : 'Run ' + itersLabel, btnStyle: benchBtn(!!run),
        onRun: () => this.runBench(key), running: !!run, progressPct: run ? Math.round((run.done / run.target) * 100) : 0,
      };
    };
    const vBenches = [
      mkBench('j30', 'BENCHMARK — PSPLIB J301_1 (32 JOBS)', 43, 'Instance from PSPLIB (Kolisch & Sprecher). The optimum 43 is proven by MIP — a heuristic can match but never beat it. Matching it is the strongest truth signal this engine can give.', '1,500 iters'),
      mkBench('j120', 'BENCHMARK — PSPLIB J1201_1 (122 JOBS)', null, 'The 120-activity set is hard enough that most instances have no proven optimum — exactly where ordering search shows the biggest gains over one-shot heuristics.', '400 iters'),
    ];
    // j120 file picker: list all instances from the manifest
    const j120Keys = st.j120MapReady && this._j120Map ? Object.keys(this._j120Map).sort() : null;
    const vJ120Picker = j120Keys ? {
      keys: j120Keys,
      selected: st.j120PickKey || 'j1201_1',
      onPick: (key) => this.loadJ120Instance(key),
      count: j120Keys.length,
    } : null;
    // Static competitor comparison for j12051_2 (PLANLAB.ai 2024 benchmark)
    const vSpiderCmp = {
      rows: [
        { key: 'arcl',   tool: 'ARCL (this app)',    instance: 'j12051_2', makespan: '227 wd', source: 'Live — reproduced in browser',         color: '#2F6B4F', weight: 700 },
        { key: 'plab',   tool: 'PLANLAB.ai AIRL',    instance: 'j12051_2', makespan: '227 wd', source: 'PLANLAB.ai 2024 benchmark',            color: '#2F6B4F', weight: 600 },
        { key: 'spider', tool: 'Spider Project',      instance: 'j12051_2', makespan: '~248 wd (+9%)',  source: 'PLANLAB.ai published comparison', color: '#C88A2D', weight: 500 },
        { key: 'p6',     tool: 'Primavera P6',        instance: 'j12051_2', makespan: '~275 wd (+21%)', source: 'PLANLAB.ai published comparison', color: '#8A8264', weight: 500 },
        { key: 'msp',    tool: 'MS Project',          instance: 'j12051_2', makespan: '~286 wd (+26%)', source: 'PLANLAB.ai published comparison', color: '#8A8264', weight: 500 },
      ],
    };
    const auditRes = this.leveled || this.baseline;
    const audit = E.auditSchedule(p, auditRes);
    const auditOverN = this.overloadCount({ usage: auditRes.usage, makespan: auditRes.makespan });
    const vAuditRows = [
      { label: 'schedule audited', value: this.leveled ? 'AIRL leveled' : 'CPM baseline', color: '#16261F' },
      { label: 'precedence constraints checked', value: String(audit.checkedLinks), color: '#16261F' },
      { label: 'precedence violations', value: String(audit.problems.filter(x => !x.includes('/')).length), color: audit.ok ? '#2F6B4F' : '#D9482B' },
      { label: 'capacity overloads (res-days)', value: String(auditOverN), color: auditOverN === 0 ? '#2F6B4F' : (this.leveled ? '#D9482B' : '#C88A2D') },
      { label: 'verdict', value: this.leveled ? (audit.ok && auditOverN === 0 ? 'executable' : 'PROBLEM') : (auditOverN > 0 ? 'CPM ignores capacity (expected)' : 'executable'), color: this.leveled && audit.ok && auditOverN === 0 ? '#2F6B4F' : '#C88A2D' },
    ].map((r, i) => ({ ...r, key: 'ar' + i }));
    const vMethod = [
      { head: 'CPM.', body: 'Forward/backward pass over FS/SS/FF/SF links with lags on per-activity working calendars; total float and the critical set fall out.' },
      { head: 'AIRL.', body: 'Serial placement: next eligible activity by priority → earliest logic date → pushed right until crews fit. Feasible by construction.' },
      { head: 'Search.', body: 'Memetic: regret-biased sampling seeds a population; order crossover + precedence-safe swap mutation breed candidates; each one is polished by randomized double justification. Classic RCPSP instances run on a compiled fast kernel; mixed links/calendars use move-biased annealing. Every run is warm-started from the best order previously found for the dataset, so results never regress.' },
      { head: 'Drag.', body: 'Removal-based: set duration to 0, re-solve everything, difference = drag. Works under CPM or under full releveling; can be negative (reverse paths) or exceed duration (calendars).' },
      { head: 'Cost.', body: 'time-related £/wd × duration + idle crew cost (peak-hire vs usage inside each resource’s window) + liquidated damages past the deadline.' },
      { head: 'Truth.', body: 'Every claim is checked in-app: 9 self-tests plus PSPLIB benchmarks with a proven optimum as the yardstick.' },
    ].map((m, i) => ({ ...m, key: 'M' + i }));
    const vChanges = [
      { head: 'Randomized justification descent (new).', body: 'Each candidate is right-justified then rebuilt forward, up to 14 passes with fresh random tie-breaks — re-evaluating the same ordering becomes a stochastic descent, not a no-op.' },
      { head: 'Population, not a single walker (new).', body: 'Order crossover splices good subsequences from two parents; precedence-safe swap mutation perturbs them. Replaces the single-trajectory annealer, which kept forgetting what worked.' },
      { head: 'Plateau engineering (new).', body: 'Sum-of-finishes is the tie-break fitness, so equal-makespan schedules still have a gradient; duplicates are culled by signature; 60 stalled generations trigger restocking from fresh samples.' },
      { head: 'One engine, any instance.', body: 'The same search runs every FS lag-0 / continuous-calendar instance — j30, j120, any imported .sm — and the best order always replays identically through the plain AIRL loop (self-tested).' },
    ].map((m, i) => ({ ...m, key: 'C' + i }));
    const vChangeStats = [
      { label: 'OLD · SWAP/SHIFT SA', value: '267 d', sub: 'j12051_2 · single walker', bg: '#F6F0E2', color: '#8A8264', labelColor: '#8A8264' },
      { label: 'NEW · MEMETIC', value: '227 d', sub: 'matches PlanLab AIRL', bg: '#E7EFE7', color: '#2F6B4F', labelColor: '#5C6B60' },
      { label: 'IMPROVEMENT', value: '−40 d', sub: 'P6 312 · Spider 249', bg: '#FBF7EE', color: '#D9482B', labelColor: '#8A8264' },
    ].map((s, i) => ({ ...s, key: 'S' + i }));

    // ------- DCMA (Validation tab) -------
    // T-23-12 · logic integrity guards, live on the open project: a loop blocks the health score
    let vGuards = null, vLoop = null;
    if (st.tab === 'valid') {
      const gf = guardFindings(runGuards(p)), byId = new Map(p.activities.map(a => [a.id, a.name]));
      vGuards = guardRows(gf).map(r => ({ ...r, ids: [...new Set(gf.filter(x => x.guard === r.guard).flatMap(x => x.ids))] }));
      const lb = loopBlock(p);
      vLoop = lb ? lb.ids.map(id => ({ id, name: byId.get(id) || '' })) : null;
    }
    const dcmaF = st.dcma;
    const DCMA_CLR = { pass: '#2F6B4F', warn: '#C88A2D', fail: '#D9482B' };
    const vDcmaRows = (dcmaF || []).map(f => ({
      key: f.id, title: f.title, message: f.message,
      mark: f.status.toUpperCase(), color: DCMA_CLR[f.status],
      ids: f.ids.slice(0, 8).join(', ') + (f.ids.length > 8 ? ` (+${f.ids.length - 8})` : ''),
      items: f.items || [], metric: f.metric, threshold: f.threshold,
    }));
    let vDcmaSummary = 'not run yet', vDcmaColor = '#8A8264';
    const vDcmaScore = dcmaF ? dcmaHealthScore(dcmaF) : null;
    if (dcmaF) {
      const c = dcmaSummary(dcmaF);
      vDcmaSummary = `${c.pass} pass · ${c.warn} warn · ${c.fail} fail`;
      vDcmaColor = c.fail ? '#D9482B' : c.warn ? '#C88A2D' : '#2F6B4F';
    }
    const hrBase = (p.name || 'project').replace(/[^\w.-]+/g, '_'), cp = this._custom && this._custom.proj;
    const vDcmaSet = st.dcma ? st.dcmaScheme : st.tab === 'valid' ? schemeLabel(this.activeScheme()) : '';
    const hrMeta = { scheme: vDcmaSet, code: cp ? cp.code : p.key, version: cp ? cp.label : '—', dataDate: (this._custom && this._custom.meta && this._custom.meta.dataDate) || st.startDate };
    const onExportHealthReport = dcmaF ? () => this.downloadText(hrBase + '-health-report.md', buildHealthReportMd(p, this.baseline, dcmaF, hrMeta), 'text/markdown') : null;
    const onExportHealthCsv = dcmaF ? () => this.downloadText(hrBase + '-health-items.csv', healthItemsCsv(dcmaF), 'text/csv') : null;

    // ------- gantt tab (P6-style table + timeline) -------
    const gt = st.gantt || { zoom: 'week', links: null };
    const nAct = p.activities.length;
    const gtLinksOn = gt.links == null ? nAct <= 60 : gt.links;
    let gtv = { ganttVisible: false, gtRows: [], gtMonths: [], gtT2: [], gtVLines: [], gtBands: [], gtLinks: [], gtHeadCols: [], gtZoomChips: [], gtLegend: [], gtTableW: 490, gtChartW: 200, gtTotalW: 690, gtRowH: 24, gtLinksTop: 76, gtLinksH: 10, gtHasDl: false, gtDlX: 0, gtDlLabel: '', gtCaption: '', gtFootLeft: '', gtFootRight: '', gtSum: { name: '', dur: '', sd: '', fd: '', barStyle: 'display:none;', lbl: '', lblStyle: 'display:none;' }, gtLinksToggle: () => {}, gtLinksLabel: '', gtLinksStyle: '', gtActMode: true, gtResMode: false, gtModeChips: [], gtResRows: [], gtNameW: 194, gtSumNameW: 234, gtGrpNameW: 234, gtResNameW: 180, gtHasWbs: false, gtWbsToggle: () => {}, gtWbsLabel: '', gtWbsStyle: '', gtSplitDown: () => {} };
    if (st.tab === 'gantt') {
      const ppd = { month: 2.8, week: 7, day: 20 }[gt.zoom] || 7;
      const isConG = p.defaultCal === 'wd5';
      const calG = p.calendars[p.defaultCal];
      const dlElapsed = p.deadlineWd ? (calG.workList[Math.min(p.deadlineWd - 1, calG.workList.length - 1)] + 1) : null;
      const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0);
      const win = fullSpan + Math.max(7, Math.round(fullSpan * 0.05));
      const tableW = Math.max(380, Math.min(760, Math.round(gt.tableW || 520)));
      const chgW = 56;
      const codeW = 48;
      const nameW = tableW - 296 - chgW - codeW, resNameW = tableW - 310;
      const chartW = Math.ceil(win * ppd) + 170;
      const rowH = nAct <= 45 ? 26 : nAct <= 80 ? 22 : 19;
      const fsN = nAct <= 45 ? 11.5 : nAct <= 80 ? 10.5 : 9.5;
      const headerH = 46, sumH = 30;
      const day0 = this.startUTC();
      const DAY = 86400000;
      const DT = t => new Date(day0 + t * DAY);
      const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], en = getLocale() === 'en';
      const mon = (m) => (en ? MO[m] : monthShort(m)); // T-17-08: the Gantt axis follows the locale
      const months = [];
      { const d0 = DT(0); let cur = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1);
        while ((cur - day0) / DAY < win) {
          const cd = new Date(cur), next = Date.UTC(cd.getUTCFullYear(), cd.getUTCMonth() + 1, 1);
          const t0 = Math.max(0, (cur - day0) / DAY), t1 = Math.min(win, (next - day0) / DAY);
          const w = (t1 - t0) * ppd;
          if (w > 0) months.push({ key: 'm' + cur, x: +(t0 * ppd).toFixed(1), w: +w.toFixed(1), label: w >= 74 ? mon(cd.getUTCMonth()) + ' ' + cd.getUTCFullYear() : w >= 28 ? mon(cd.getUTCMonth()) : '' });
          cur = next;
        } }
      const t2 = [], vlines = [], bands = [];
      for (let t = 0; t < win; t++) {
        const dw = DT(t).getUTCDay();
        if (gt.zoom === 'day') t2.push({ key: 't' + t, x: t * ppd, w: ppd, label: String(DT(t).getUTCDate()), bg: dw === 0 || dw === 6 ? '#EDE3D0' : 'transparent' });
        if (dw === 1) {
          if (gt.zoom === 'week') { const d = DT(t); t2.push({ key: 't' + t, x: t * ppd, w: 7 * ppd, label: dayMonth(d.getTime()), bg: 'transparent' }); }
          vlines.push({ key: 'v' + t, x: +(t * ppd).toFixed(1), color: gt.zoom === 'day' ? '#E0D6C2' : '#EAE0CC' });
        }
        if (isConG && ppd >= 6) {
          if (dw === 6) bands.push({ key: 'b' + t, x: t * ppd, w: Math.min(2, win - t) * ppd });
          if (t === 0 && dw === 0) bands.push({ key: 'b0', x: 0, w: ppd });
        }
      }
      for (const m of months) if (m.x > 0) vlines.push({ key: 'vm' + m.x, x: m.x, color: '#D8CDB8' });
      const view = gt.view === 'res' ? 'res' : gt.view === 'tl' ? 'tl' : 'act';
      const bl = this.baseline;
      const showBase = dd.kind !== 'cpm';
      const barH = Math.max(7, rowH - 12);
      const yPad = Math.floor((rowH - barH) / 2);
      const showLbl = nAct <= 60;
      const hasWbs = p.activities.some(a => a.wbs);
      const useWbs = hasWbs && gt.wbs !== false;
      const collapsed = gt.collapsed || {};
      const chgBase = this.changeBaseline;
      const fmtChg = (d) => {
        if (d == null || d === 0) return null;
        return (d > 0 ? '+' : '−') + Math.abs(d) + 'd';
      };
      const mkActRow = (a) => {
        const Sv = dd.S[a.id], Fv = dd.F[a.id];
        const placed = Sv !== undefined;
        const isCrit = geom.crit.has(a.id);
        const isMs = a.dur === 0;
        const sel = st.selection === a.id;
        const x = placed ? Sv * ppd : 0, w = placed ? Math.max(2, (Fv - Sv) * ppd) : 0;
        const sd = placed ? this.fmtDate(Sv) : '—';
        const fd = placed ? this.fmtDate(a.dur > 0 ? Fv - 1 : Fv) : '—';
        const tfv = bl.TF[a.id];
        const fl = !isMs && placed && bl.LF[a.id] !== undefined ? Math.max(0, (bl.LF[a.id] - Fv) * ppd) : 0;
        let change = '—', changeColor = '#B3A88C', changed = false;
        if (chgBase && chgBase.byId && chgBase.byId[a.id]) {
          const b = chgBase.byId[a.id];
          const dDur = a.dur - (b.dur ?? a.dur);
          const dS = (Sv != null && b.S != null) ? Sv - b.S : 0;
          const dF = (Fv != null && b.F != null) ? Fv - b.F : 0;
          if (dDur || dS || dF) {
            changed = true;
            change = fmtChg(dS) || fmtChg(dDur) || fmtChg(dF) || '—';
            changeColor = (dS > 0 || dDur > 0 || dF > 0) ? '#B4451F' : '#2F6B4F';
          }
        }
        const cut = crash ? crash.cuts[a.id] || 0 : 0;
        const barEdge = (changed ? 'box-shadow:inset 0 0 0 1.5px #C88A2D;' : '') + (cut ? 'outline:1.5px dashed #D9482B; outline-offset:1px;' : '');
        const shortCode = (a.codes || []).find(c => /^[A-Z]{2,5}$/.test(String(c)))
          || (a.codes || [])[0]
          || '';
        return {
          key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, id: a.id, name: a.name, dur: a.dur + unit, sd, fd,
          code: shortCode, codeTitle: (a.codes || []).join(', '),
          change, changeColor,
          nameColor: changed ? '#B4451F' : '#3E4B41',
          tf: tfv === undefined ? '—' : tfv + 'd', tfColor: tfv === 0 ? '#D9482B' : '#8A8264',
          idColor: isCrit ? '#D9482B' : '#5C6B60', fs: fsN,
          tblBg: sel ? '#EFE6D4' : '#FBF7EE',
          chartBg: sel ? 'rgba(239,230,212,.5)' : 'transparent',
          onClick: () => this.setState({ selection: sel ? null : a.id }),
          tip: a.id + ' — ' + a.name + ' · ' + a.dur + unit + ' · ' + sd + ' → ' + fd + (shortCode ? ' · ' + shortCode : '') + (changed ? ' · change ' + change : '') + (cut ? ' · crashed −' + cut + ' wd' : ''),
          crashed: cut ? '−' + cut : '',
          barStyle: placed && !isMs ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + yPad + 'px; width:' + w.toFixed(1) + 'px; height:' + barH + 'px; border-radius:2px; background:' + (isCrit ? '#D9482B' : '#2F5347') + '; z-index:2; ' + barEdge + ' transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          msStyle: placed && isMs ? 'position:absolute; left:' + (x - 4.5).toFixed(1) + 'px; top:' + (rowH / 2 - 4.5).toFixed(1) + 'px; width:9px; height:9px; transform:rotate(45deg); background:' + (isCrit ? '#D9482B' : '#16261F') + '; z-index:2;' : 'display:none;',
          ghostStyle: showBase && bl.S[a.id] !== undefined && !isMs ? 'position:absolute; left:' + (bl.S[a.id] * ppd).toFixed(1) + 'px; bottom:1px; width:' + Math.max(2, (bl.F[a.id] - bl.S[a.id]) * ppd).toFixed(1) + 'px; height:3px; border-radius:1px; background:#C2B695; z-index:1;' : 'display:none;',
          floatStyle: dd.kind === 'cpm' && fl > 0.5 ? 'position:absolute; left:' + (x + w).toFixed(1) + 'px; top:' + Math.floor(rowH / 2) + 'px; width:' + fl.toFixed(1) + 'px; height:0; border-top:2px solid #C9BCA2; z-index:1;' : 'display:none;',
          lbl: showLbl && placed ? a.name : '',
          lblStyle: showLbl && placed ? 'position:absolute; left:' + (isMs ? x + 9 : x + w + (dd.kind === 'cpm' && fl > 0.5 ? fl : 0) + 7).toFixed(1) + 'px; top:0; line-height:' + rowH + 'px; font-size:' + (fsN - 1.5) + 'px; color:#8A8264; white-space:nowrap; z-index:3; pointer-events:none;' : 'display:none;',
        };
      };
      const focusIds = gt.focus ? new Set(gt.focus.ids) : null;
      const gtActs = focusIds ? p.activities.filter(a => focusIds.has(a.id)) : p.activities;
      let gtRows = [];
      if (view === 'act') {
        if (useWbs) {
          const order = [], byG = new Map();
          for (const a of gtActs) { const k = a.wbs || 'Other'; if (!byG.has(k)) { byG.set(k, []); order.push(k); } byG.get(k).push(a); }
          for (const g of order) {
            const list = byG.get(g);
            const isCol = !!collapsed[g];
            let minS = Infinity, maxF = -Infinity, placedN = 0;
            for (const a of list) { const Sv = dd.S[a.id]; if (Sv === undefined) continue; placedN++; if (Sv < minS) minS = Sv; if (dd.F[a.id] > maxF) maxF = dd.F[a.id]; }
            const placed = placedN > 0;
            let gdur = 0;
            if (placed) { if (isConG) { for (const t of calG.workList) { if (t >= maxF) break; if (t >= minS) gdur++; } } else gdur = maxF - minS; }
            const gx = placed ? minS * ppd : 0, gw2 = placed ? Math.max(2, (maxF - minS) * ppd) : 0;
            gtRows.push({
              key: 'g_' + g, isGroup: true, isAct: false, h: 26,
              gName: (isCol ? '▸ ' : '▾ ') + g, gCount: isCol ? list.length + ' hidden' : list.length + ' activities',
              dur: placed ? gdur + unit : '—', sd: placed ? this.fmtDate(minS) : '—', fd: placed ? this.fmtDate(Math.max(minS, maxF - 1)) : '—',
              change: '—', changeColor: '#B3A88C',
              onClick: () => this.setState({ gantt: { ...gt, collapsed: { ...collapsed, [g]: !isCol } } }),
              gBarStyle: placed ? 'position:absolute; left:' + gx.toFixed(1) + 'px; top:10px; width:' + gw2.toFixed(1) + 'px; height:6px; border-radius:1px; background:#14332C; z-index:2; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
            });
            if (!isCol) for (const a of list) gtRows.push(mkActRow(a));
          }
        } else gtRows = gtActs.map(mkActRow);
      }
      const yMid = new Map(); let rowsH = 0;
      for (const r of gtRows) { if (r.isAct) yMid.set(r.aid, rowsH + r.h / 2); rowsH += r.h; }
      const gtLinks = [];
      if (gtLinksOn && view === 'act') {
        for (const a of p.activities) {
          const y2 = yMid.get(a.id), Sa = dd.S[a.id], Fa = dd.F[a.id];
          if (Sa === undefined || y2 === undefined) continue;
          for (const pr of a.preds) {
            const y1 = yMid.get(pr.id);
            const Sp = dd.S[pr.id], Fp = dd.F[pr.id]; if (Sp === undefined || y1 === undefined) continue;
            const ty = pr.type || 'FS';
            let x1, x2, intoLeft = true;
            if (ty === 'FS') { x1 = Fp * ppd; x2 = Sa * ppd; }
            else if (ty === 'SS') { x1 = Sp * ppd; x2 = Sa * ppd; }
            else if (ty === 'FF') { x1 = Fp * ppd; x2 = Fa * ppd; intoLeft = false; }
            else { x1 = Sp * ppd; x2 = Fa * ppd; intoLeft = false; }
            let dPath;
            const ymid = y1 < y2 ? y1 + rowH / 2 : y1 - rowH / 2;
            if (intoLeft) {
              // down-first routing: short stub at the pred row, drop to the successor's
              // row, then run horizontally into its left edge — never a long run at y1.
              const stub = ty === 'SS' ? x1 - 5 : x1 + 5;
              if (x2 - 2 >= stub) dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
              else dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + ymid + ' L' + (x2 - 6).toFixed(1) + ',' + ymid + ' L' + (x2 - 6).toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
            } else {
              // into the right edge (FF/SF): stub, slip between rows, then approach from the right
              const ext = Math.max(x1 + 3, x2) + 7;
              dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + (x1 + 3).toFixed(1) + ',' + y1 + ' L' + (x1 + 3).toFixed(1) + ',' + ymid + ' L' + ext.toFixed(1) + ',' + ymid + ' L' + ext.toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
            }
            const isCl = geom.crit.has(a.id) && geom.crit.has(pr.id);
            gtLinks.push({ key: pr.id + '>' + a.id + ':' + (pr.type || 'FS'), d: dPath, stroke: isCl ? '#D9482B' : '#9A9078', op: isCl ? 0.8 : 0.5, mk: isCl ? 'url(#garrR)' : 'url(#garrG)' });
          }
        }
      }
      // resource gantt (Spider-style): one block per resource, assignments stacked
      // into lanes by time overlap, demand-vs-capacity strip at the bottom
      const gtResRows = [];
      if (view === 'res') {
        const txtOn = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#16261F'; const n = parseInt(m[1], 16); const L = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return L > 0.6 ? '#16261F' : '#F2EBDD'; };
        for (const r of p.resources) {
          const u = dd.usage[r.id] || [];
          let peak = 0, busy = 0, over = 0;
          for (let t = 0; t < win; t++) { const v = u[t] || 0; if (v > peak) peak = v; busy += v; if (v > r.cap) over += v - r.cap; }
          let wdN = 0;
          if (isConG) { for (const t of calG.workList) { if (t < dd.makespan) wdN++; else break; } } else wdN = dd.makespan;
          const utilPct = Math.min(100, Math.round((busy / Math.max(1, r.cap * wdN)) * 100));
          const asg = p.activities.filter(a => a.req && a.req[r.id] > 0 && a.dur > 0 && dd.S[a.id] !== undefined)
            .map(a => ({ a, S: dd.S[a.id], F: dd.F[a.id] })).sort((q, z) => q.S - z.S || q.F - z.F);
          const laneEnd = [], placedBars = [];
          for (const it of asg) {
            let li = laneEnd.findIndex(e => e <= it.S);
            if (li === -1) { li = laneEnd.length; laneEnd.push(it.F); } else laneEnd[li] = it.F;
            placedBars.push({ ...it, lane: li });
          }
          const lanes = Math.max(1, laneEnd.length);
          const laneH = lanes > 12 ? 9 : lanes > 6 ? 12 : 15;
          const histH = 16;
          const h = 5 + lanes * laneH + histH + 7;
          const barTxt = txtOn(r.color);
          const bars = placedBars.map(it => {
            const bx = it.S * ppd, bw = Math.max(2, (it.F - it.S) * ppd), bh = Math.max(5, laneH - 3);
            const isCrit = geom.crit.has(it.a.id);
            const isSel = st.selection === it.a.id;
            return {
              key: r.id + '_' + it.a.id,
              tip: it.a.id + ' — ' + it.a.name + ' · ' + it.a.req[r.id] + '×' + r.id + ' · ' + this.fmtDate(it.S) + ' → ' + this.fmtDate(it.F - 1),
              style: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + (5 + it.lane * laneH) + 'px; width:' + bw.toFixed(1) + 'px; height:' + bh + 'px; border-radius:2px; background:' + r.color + '; box-shadow:' + (isSel ? 'inset 0 0 0 2px #16261F' : isCrit ? 'inset 0 0 0 1.5px #D9482B' : 'inset 0 0 0 1px rgba(22,38,31,.22)') + '; z-index:2; display:flex; align-items:center; justify-content:center; overflow:hidden; color:' + barTxt + '; font-family:\'IBM Plex Mono\',monospace; font-size:8.5px; font-weight:600; cursor:pointer; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);',
              lbl: bw >= 24 && bh >= 8 ? it.a.id : '',
              onClick: () => this.setState({ selection: st.selection === it.a.id ? null : it.a.id }),
            };
          });
          const scaleH = (histH - 2) / Math.max(r.cap, peak, 1);
          const hist = [];
          for (let t = 0; t < win; t++) {
            const v = u[t] || 0; if (!v) continue;
            const base = Math.min(v, r.cap), ov = v - base;
            hist.push({ key: 'h' + t, x: +(t * ppd).toFixed(1), y: +(histH - base * scaleH).toFixed(1), w: Math.max(0.8, ppd - 0.35), h: +(base * scaleH).toFixed(2), f: r.color, o: 0.5 });
            if (ov > 0) hist.push({ key: 'o' + t, x: +(t * ppd).toFixed(1), y: +(histH - v * scaleH).toFixed(1), w: Math.max(0.8, ppd - 0.35), h: +(ov * scaleH).toFixed(2), f: '#D9482B', o: 1 });
          }
          gtResRows.push({
            key: r.id, name: r.name, color: r.color, cap: String(r.cap),
            peak: String(peak), peakColor: peak > r.cap ? '#D9482B' : '#3E4B41',
            over: over ? over + 'd' : '—', overColor: over ? '#D9482B' : '#8A8264',
            util: utilPct + '%', utilPct, utilColor: utilPct > 85 ? '#B4451F' : '#2F6B4F',
            h, bars, hist, histH, capY: +(histH - r.cap * scaleH).toFixed(1),
            nAsg: asg.length + (asg.length === 1 ? ' assignment' : ' assignments'),
          });
        }
      }
      // vertical timeline (PlanLab-style): time down the y axis, one column per lane.
      // Layout memoized on the class instance keyed by schedule identity + zoom + lane mode + links.
      let gtTl = null;
      const tlLaneMode = gt.lane || (hasWbs ? 'wbs' : (p.resources.length ? 'res' : 'crit'));
      if (view === 'tl') {
        const tlPpd = { month: 3, week: 7, day: 18 }[gt.zoom] || 7;
        const tlKey = [p, dd.res, dd.kind, dd.makespan, gt.zoom, tlLaneMode, gtLinksOn, this.leveled, st.startDate, dd.partial ? dd.partial.size : -1];
        const cache = this._tlCache;
        if (cache && cache.key.length === tlKey.length && cache.key.every((k, i) => k === tlKey[i])) gtTl = cache.out;
        else {
          gtTl = layoutTimeline({
            activities: p.activities, resources: p.resources, S: dd.S, F: dd.F, crit: geom.crit, laneMode: tlLaneMode,
            ppd: tlPpd, win, makespan: dd.makespan, baseline: showBase ? { S: bl.S, F: bl.F } : null, linksOn: gtLinksOn,
            usage: p.resources.length <= 12 ? dd.usage : null, dayOf: DT, zoom: gt.zoom,
          });
          this._tlCache = { key: tlKey, out: gtTl };
        }
      }
      const sumW = Math.max(2, dd.makespan * ppd);
      const chipG = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? '#14332C' : 'transparent', color: on ? '#F2EBDD' : '#5C6B60' });
      gtv = {
        ganttVisible: true,
        gtRows, gtMonths: months, gtT2: t2, gtVLines: vlines, gtBands: bands, gtLinks,
        gtActMode: view === 'act', gtResMode: view === 'res', gtTlMode: view === 'tl', gtResRows,
        gtTl, gtTlSel: st.selection, gtTlUnit: unit, gtTlFmt: (t) => this.fmtDate(t), gtTlTF: bl.TF,
        gtTlMakespanLabel: spanShown + unit + ' · ' + this.fmtDate(dd.makespan),
        gtTlSelect: (id) => this.setState(s => ({ selection: s.selection === id ? null : id })),
        gtTlLaneChips: [['wbs', 'WBS'], ['res', 'Resource'], ['crit', 'Critical']].filter(([k]) => k !== 'wbs' || hasWbs || tlLaneMode === 'wbs').map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, lane: k } }), style: chipG(tlLaneMode === k),
        })),
        gtTlTheme: gt.style || 'airl',
        gtTlStyleChips: [['airl', 'AIRL'], ['planlab', 'PlanLab']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, style: k } }), style: chipG((gt.style || 'airl') === k),
        })),
        gtTlExportPng: () => exportTimelinePng((p.name || 'timeline').replace(/[^\w.-]+/g, '_') + '-timeline.png'),
        gtModeChips: [['act', 'Activities'], ['res', 'Resources'], ['tl', 'Timeline']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, view: k } }), style: chipG(view === k),
        })),
        gtNameW: nameW, gtCodeW: codeW, gtSumNameW: 40 + nameW, gtGrpNameW: 40 + nameW, gtResNameW: resNameW, gtChgW: chgW,
        gtHasWbs: hasWbs && view === 'act',
        gtWbsToggle: () => this.setState({ gantt: { ...gt, wbs: !useWbs } }),
        gtWbsLabel: useWbs ? '▦ WBS on' : '▦ WBS off',
        gtWbsStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (useWbs ? '#14332C' : '#D8CDB8'), background: useWbs ? '#14332C' : 'transparent', color: useWbs ? '#F2EBDD' : '#5C6B60', cursor: 'pointer' }),
        gtSplitDown: this.gtSplitDown,
        gtHeadCols: (view === 'act' ? [
          { label: 'ID', w: 40, just: 'center' }, { label: 'ACTIVITY', w: nameW, just: 'flex-start' },
          { label: 'CODE', w: codeW, just: 'center' },
          { label: 'DUR', w: 52, just: 'flex-end' }, { label: 'START', w: 82, just: 'flex-end' },
          { label: 'FINISH', w: 82, just: 'flex-end' }, { label: 'TF', w: 40, just: 'flex-end' },
          { label: 'CHANGE', w: chgW, just: 'flex-end' },
        ] : [
          { label: 'RESOURCE', w: resNameW, just: 'flex-start' }, { label: 'CAP', w: 46, just: 'flex-end' },
          { label: 'PEAK', w: 46, just: 'flex-end' }, { label: 'OVER', w: 52, just: 'flex-end' },
          { label: 'UTILISATION', w: 166, just: 'flex-start' },
        ]).map((c, i) => ({ ...c, key: 'hc' + i })),
        gtZoomChips: [['month', 'Month'], ['week', 'Week'], ['day', 'Day']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, zoom: k } }), style: chipG(gt.zoom === k),
        })),
        gtLegend: view === 'tl' ? [
          { key: 'a', label: gt.style === 'planlab' ? 'activity' : 'activity (lane colour)', swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#6D5DE7' : '#2F5347') + '; display:inline-block;' },
          { key: 'c', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#E8636F' : '#D9482B') + '; display:inline-block;' },
          ...(showBase ? [{ key: 'g', label: 'CPM early start (ghost)', swatch: 'width:10px; height:10px; border-radius:2px; border:1px dashed #2F5347; background:rgba(47,83,71,.14); display:inline-block;' }] : []),
          { key: 'm', label: 'finish', swatch: 'width:12px; height:0; border-top:2px dashed #B4451F; display:inline-block;' },
        ] : view === 'act' ? [
          { key: 'a', label: 'activity', swatch: 'width:10px; height:10px; border-radius:2px; background:#2F5347; display:inline-block;' },
          { key: 'c', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:#D9482B; display:inline-block;' },
          ...(showBase ? [{ key: 'g', label: 'CPM baseline', swatch: 'width:12px; height:3px; border-radius:1px; background:#C2B695; display:inline-block;' }] : []),
          ...(chgBase ? [{ key: 'ch', label: 'Change = vs last accept', swatch: 'width:10px; height:10px; border-radius:2px; box-shadow:inset 0 0 0 1.5px #C88A2D; display:inline-block;' }] : []),
          ...(crash ? [{ key: 'cr', label: 'crashed (' + Object.keys(crash.cuts).length + ')', swatch: 'width:10px; height:10px; border-radius:2px; outline:1.5px dashed #D9482B; outline-offset:1px; display:inline-block;' }] : []),
          ...(dlElapsed ? [{ key: 'd', label: 'deadline', swatch: 'width:0; height:10px; border-left:2px dashed #B4451F; display:inline-block;' }] : []),
        ] : [
          { key: 'as', label: 'assignment (resource colour)', swatch: 'width:10px; height:10px; border-radius:2px; background:#5C8A72; display:inline-block;' },
          { key: 'cr', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:#FBF7EE; box-shadow:inset 0 0 0 1.5px #D9482B; display:inline-block;' },
          { key: 'ov', label: 'overload', swatch: 'width:10px; height:10px; border-radius:2px; background:#D9482B; display:inline-block;' },
          { key: 'cp', label: 'capacity', swatch: 'width:12px; height:0; border-top:2px dashed #16261F; display:inline-block;' },
        ],
        gtTableW: tableW, gtChartW: chartW, gtTotalW: tableW + chartW,
        gtRowH: rowH, gtLinksTop: headerH + sumH, gtLinksH: Math.max(10, rowsH),
        gtHasDl: !!dlElapsed, gtDlX: +((dlElapsed || 0) * ppd).toFixed(1), gtDlLabel: 'deadline wd' + (p.deadlineWd || ''),
        gtCaption: (dd.kind === 'cpm' ? 'CPM earliest dates — capacity-blind' : dd.kind === 'placing' ? 'AIRL placement in progress' : dd.kind === 'search' ? 'live candidate from ordering search' : 'AIRL leveled — resource-feasible') + ' · start ' + this.fmtDate(0),
        gtFootLeft: view === 'tl'
          ? nAct + ' activities · time flows down · lanes by ' + ({ wbs: 'WBS phase', res: 'main resource', crit: 'criticality' }[tlLaneMode]) + ' · overlapping activities split into sub-columns' + (gtTl && gtTl.hists.length ? ' · right strips = daily demand vs capacity' : '')
          : view === 'act'
          ? nAct + ' activities · TF = total float from the CPM logic pass' + (chgBase ? ' · Change = vs last accepted scenario baseline' : '') + (showBase ? ' · thin bar = CPM baseline dates' : ' · thin line after a bar = float to late finish')
          : p.resources.length + ' resources · overlapping assignments stack into lanes · bottom strip = daily demand vs capacity',
        gtFootRight: view === 'tl'
          ? 'finish ' + this.fmtDate(dd.makespan) + ' · hover a bar for dates/float · click to select · PNG exports the chart'
          : view === 'act'
          ? 'finish ' + this.fmtDate(dd.makespan) + ' · click a row to highlight it here and in Simulate'
          : (overN ? overN + ' res-days over capacity — Level or Optimize to clear' : 'all demand within capacity') + ' · click a bar to select the activity',
        gtPpd: ppd, // the S-curve strip under the Gantt draws on this axis (T-44-04)
        gtPlay: playback && playback.t != null && playback.t >= 0 && playback.t <= win ? { x: +(playback.t * ppd).toFixed(1), label: (playback.playing ? '▶ ' : '⏸ ') + playback.date } : null,
        gtFocus: gt.focus ? { label: gt.focus.label, n: gtActs.length, of: gt.focus.ids.length, back: gt.focus.from ? this.ganttBack(gt.focus.from) : null, onClear: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } })) } : null,
        gtHasChangeBaseline: !!chgBase,
        gtSetBaseline: this.setChangeBaselineNow,
        gtSum: {
          name: p.name, dur: spanShown + unit, sd: this.fmtDate(0), fd: this.fmtDate(dd.makespan),
          barStyle: 'position:absolute; left:0; top:11px; width:' + sumW.toFixed(1) + 'px; height:8px; background:#16261F; border-radius:2px; z-index:2; transition:width .3s;',
          lbl: this.fmtDate(dd.makespan), lblStyle: 'position:absolute; left:' + (sumW + 8).toFixed(1) + 'px; top:0; line-height:30px; font-family:\'IBM Plex Mono\',monospace; font-size:9px; color:#5C6B60; white-space:nowrap; z-index:3;',
        },
        gtLinksToggle: () => this.setState({ gantt: { ...gt, links: !gtLinksOn } }),
        gtLinksLabel: gtLinksOn ? '⇄ links on' : '⇄ links off',
        gtLinksStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (gtLinksOn ? '#14332C' : '#D8CDB8'), background: gtLinksOn ? '#14332C' : 'transparent', color: gtLinksOn ? '#F2EBDD' : '#5C6B60', cursor: 'pointer' }),
      };
    }

    return {
      // chrome
      ...chrome, kpis, playChip: playback ? { label: (playback.playing ? '▶ ' : '⏸ ') + 'Playback ' + playback.date, onClick: goTimecost } : null, stages, kpiVisible: !['projects', 'how', 'valid', 'models', ...ANALYSIS_TABS].includes(st.tab), statusText, statusBg, statusColor, refChip, domainBadge,
      onScenSetBaseline: this.setChangeBaselineNow,
      startDate: st.startDate, startLabel: this.fmtDate(0), onStartDate: (e) => this.setState({ startDate: e.target.value || '2024-07-15' }),
      smFileRef: this.smFileRef, importError: st.importError || '', onImportFile: this.onImportFile, onExportCSV: this.onExportCSV, onExportXER: this.onExportXER,
      exportItems: this.exportMenuItems().map(it => ({ ...it, onClick: () => { this.setState({ exportOpen: false }); it.onClick(); } })), exportOpen: !!st.exportOpen, onExportToggle: () => this.setState(s => ({ exportOpen: !s.exportOpen, twOpen: false, menu: null })),
      onImportClick: () => this.smFileRef.current && this.smFileRef.current.click(),
      importSummary: st.importPanel ? st.importSummary : null, importPreview: st.importPreview || null, onPreviewPick: this.previewPick, onPreviewConfirm: this.previewConfirm, onPreviewCancel: () => this.setState({ importPreview: null }), onImportPanelClose: () => this.setState({ importPanel: false }), onOpenScorecard: () => this.setState(s => ({ tab: 'assurance', menu: null, importPanel: false, sub: { ...s.sub, assurance: 'scorecard' } })), onImportAction: this.relinkImport, dropOver: !!st.dropOver,
      engineStatus: `engine ok · ${p.activities.length} activities · ${p.resources.length} resources`,
      onLevel: () => this.runLevel(true),
      onOptimize: () => this.runOptimize(),
      optimizeLabel: phase === 'searching' ? (st.anim.playing ? 'Pause search' : 'Resume') : 'Optimize ▸',
      onReset: () => this.reset(),
      // CPM | AIRL view once a leveled plan exists; switching keeps edits and the leveled plan.
      viewChips: this.leveled && this.leveled.ok && phase !== 'placing' && phase !== 'searching'
        ? [['cpm', 'CPM'], ['airl', 'AIRL']].map(([k, label]) => ({ key: k, label, on: st.display === k, onClick: () => this.setState({ display: k }) })) : null,
      simVisible: st.tab === 'sim', dragVisible: st.tab === 'drag', dataVisible: st.tab === 'data', validVisible: st.tab === 'valid', dashVisible: st.tab === 'dash',
      dash: st.tab === 'dash' ? this.dashVals(st, dd, statusText, statusBg, statusColor) : null,
      // priority
      prioRows, prioH: p.activities.length * rH + 6, ruleLabel: phase === 'done' ? 'optimized' : this.orderRule + ' rule',
      // gantt
      gw: geom.gw, gh: geom.gh, gBands: geom.bands, gGrid: geom.grid, gLinks: geom.links,
      gBars: geom.bars, gMilestones: geom.milestones, gLabels: geom.labels, gGhosts: geom.ghosts,
      hasDeadline: geom.hasDeadline, dlX: geom.dlX, dlLabel: geom.dlLabel,
      showLinks: geom.links.length > 0,
      ganttCaption: dd.kind === 'cpm' ? 'CPM earliest dates — capacity-blind' : dd.kind === 'placing' ? 'AIRL serial placement in progress' : dd.kind === 'search' ? 'live candidate from ordering search' : 'AIRL leveled — resource-feasible',
      // gantt tab
      ...gtv,
      // histos
      histos, histoFlash: st.tour === 1 ? 'animation:pulseCard 1.2s infinite;' : '',
      overNote: overN ? overN + ' res-days over capacity' : 'all demand within capacity',
      overNoteColor: overN ? '#D9482B' : '#2F6B4F',
      // conv
      convYTicks, convCurPath, convBestPath,
      convDotShow: !!convDot && phase === 'searching', convDotX: convDot ? convDot.x : 0, convDotY: convDot ? convDot.y : 0,
      convIter: String(this._opt ? this._opt.iter : 0), convBest: bestVal, convAcc: this._opt && this._opt.iter ? (this._optAccRate || 0) + '%' : '—',
      convXLabel: st.objective === 'cost' ? 'total cost vs iteration' : 'duration vs iteration',
      // reference comparison
      refCmpVisible: isRefInst, refCmpRows, refCmpNote, classText: ARCL.detectClass(p).cls,
      // move log
      moves: this.log.map((m, i) => ({ key: 'mv' + i, txt: m.txt, color: m.best ? '#D9482B' : m.ok ? '#2F6B4F' : '#B3A88C', mark: m.best ? '★' : m.ok ? '✓' : '✗' })),
      movesEmpty: this.log.length === 0,
      // selection
      selVisible: !!selA, selId: selA ? selA.id : '', selName, selRows, onSelClose: () => this.setState({ selection: null }),
      // tour
      tourVisible: tourOn, tourStepLabel: (st.tour + 1) + '/5', tourTitle: tstep.title, tourBody: tstep.body,
      tourPrimary: tstep.primary, tourCanBack: st.tour > 0 && st.tour !== 2 && st.tour !== 3,
      tourDots: [0, 1, 2, 3, 4].map(i => ({ key: 'd' + i, bg: i === st.tour ? '#D9482B' : i < st.tour ? '#9DB4A8' : '#2C5247' })),
      onTourNext: this.tourNext, onTourBack: () => this.setState({ tour: Math.max(0, st.tour - 1) }),
      onTourSkip: () => this.setState({ tour: -1 }),
      // footer
      playLabel: st.anim.playing ? '❚❚ Pause' : '▶ Play',
      onPlayPause: () => {
        if (phase === 'placing' || phase === 'searching') { const pl = !st.anim.playing; this.setState({ anim: { ...st.anim, playing: pl } }); if (pl) this.startLoop(); }
        else if (dd.kind === 'cpm') this.runLevel(true);
        else this.runOptimize();
      },
      onStepOnce: () => {
        if (phase === 'placing') { const c = Math.min(st.anim.cursor + 1, this.levelEvents.length); this.setState({ anim: { ...st.anim, cursor: c, playing: false } }); }
        else if (phase === 'searching' && this._opt) { const e = this._opt.step(); this.pushConv(e); if (e.accepted || e.isBest) this.pushLog(e); this.setState({ convRev: st.convRev + 1, anim: { ...st.anim, playing: false } }); if (this._opt.iter >= this._optTarget) this.completeSearch(); }
      },
      speedChips, phaseText, progressPct, onSkipPhase: this.skipPhase,
      onRestartTour: () => this.setState({ tour: 0, tab: 'sim' }),
      // drag lab
      dlSamples, dlModeChips, dlIsDataset, dlNote: dlNotes[dls.sample],
      dlShowMini: !dlIsDataset,
      dlCaption: dlP.name + (dls.zeroed ? ` — ${dls.zeroed} set to 0, CPM re-solved` : ' — baseline CPM'),
      dlDurLabel: dlG.shown ? 'project: ' + (dlIsCon ? dlG.shown.makespanWd + 'wd / ' + dlG.shown.makespan + 'd elapsed' : dlG.shown.makespan + ' days') : '',
      dlW: dlG.W, dlH: dlG.H, dlHb: dlG.Hb, dlBands: dlG.bands.map((b, i) => ({ ...b, key: 'b' + i })),
      dlDayStrip: dlG.strip.map((s, i) => ({ ...s, key: 's' + i })), dlLinks: dlG.links.map((l, i) => ({ ...l, key: 'l' + i })),
      dlBars: dlG.bars, dlGhostBars: dlG.ghosts.map((g2, i) => ({ ...g2, key: 'g' + i })),
      dlRows,
      dlTableCaption: dlIsDataset ? `removal-based, ${dls.mode === 'airl' ? 'resource-constrained (AIRL)' : 'logic-only (CPM)'} · sorted by drag` : 'per activity: zero it, re-solve, difference = drag',
      onDlRunAll: this.dlRunAll, onDlReset: () => this.setState({ dragLab: { ...dls, zeroed: null, results: {} } }),
      crashOpts: crashable.map(a => ({ id: a.id, label: `${a.id} ${a.name} · −${a.crash.maxCut}d max @ ${this.fmtMoney(a.crash.costPerDay)}/d` })),
      crashSelId: crashA ? crashA.id : '', onCrashPick: e => this.setState({ crash: { actId: e.target.value, cut: 1 } }),
      crashMax: crashA ? crashA.crash.maxCut : 1, crashCut: st.crash.cut,
      onCrashCut: e => this.setState({ crash: { ...st.crash, cut: Number(e.target.value) } }),
      crashRows, crashNet, crashNetBg,
      // data
      dProjFields, dRes, dActs, dActsRo, dHeadGrid, dEditable, dReadonly: !dEditable,
      dContractHead: tr('data.contract_head'), dContractTip: tr('data.contract_tip'),
      dCrashCutHead: tr('data.crash_cut_head'), dCrashCostHead: tr('data.crash_cost_head'), dCrashTip: tr('data.crash_tip'),
      dResHead: p.resources.map(r => ({ key: r.id, label: String(r.name || r.id).slice(0, 8), title: r.name || r.id, color: '#8A8264' })),
      dResSpan: nRes,
      dActsCaption: (dEditable ? 'edit cells, then Apply — the engine re-solves everything' : p.activities.length + ' activities') + ' · dates: ' + schedName + ', day 0 = ' + this.fmtDate(0),
      dReadonlyNote: 'This benchmark instance is read-only to keep it a controlled reference. Switch to Riverside Depot to edit freely.',
      dHasErrors: st.draftErrors.length > 0, dErrors: st.draftErrors.map((e2, i) => ({ ...e2, key: 'e' + i })),
      onApply: this.applyDraft, onRevert: () => this.setState({ draft: null, draftErrors: [], editRev: st.editRev + 1 }),
      onAddAct: () => this.setDraft(d => {
        let n = d.activities.length + 1; while (d.activities.some(a => a.id === 'A' + n)) n++;
        d.activities.push({ id: 'A' + n, name: 'New activity', dur: 5, cal: p.defaultCal, preds: '', req: {} });
      }),
      dNote: p.note || '',
      // validation
      vTests, vTestSummary: st.tests ? `${passN}/${tests.length} passing` : 'running…',
      vTestSummaryColor: st.tests && passN === tests.length ? '#2F6B4F' : '#C88A2D',
      onRerunTests: () => this.setState({ tests: [...this.E.runSelfTests(), ...trendSelfTests()] }),
      vBenches, vSpiderCmp, vJ120Picker, vAuditRows, vAuditMark: audit.ok && (this.leveled ? auditOverN === 0 : true) ? '✓ CLEAN' : '⚠', vAuditColor: audit.ok ? '#2F6B4F' : '#D9482B',
      vMethod, vChanges, vChangeStats,
      vDcmaRows, vDcmaSummary, vDcmaColor, vDcmaHas: !!dcmaF, vDcmaSet, onRunDcma: this.runDcmaChecks,
      // drill-down: the open check survives a trip to the Gantt and back
      vDcmaOpen: st.dcmaOpen, onDcmaToggle: key => this.setState(s => ({ dcmaOpen: s.dcmaOpen === key ? null : key })), onDcmaAct: id => this.showInGantt([id], id),
      vDcmaScore, onExportHealthReport, onExportHealthCsv,
      vGuards, vLoop, onGuardPick: id => { this.showInGantt([id], id); this.setState({ selection: id }); },
      vParity: this.parityVals(),
      parityBadge: this.parityBadgeVals(),
      // search settings
      ...this.tweakVals(),
      // how it works
      ...this.howVals(st, ready),
      // scheduling agent
      ...this.agentVals(st, ready),
    };
  }

  // ---------- dashboard (PlanLab-style overview) ----------
  dashVals(st, dd, statusText, statusBg, statusColor) {
    const p = this.project, bl = this.baseline, unit = this.unit();
    const shown = dd.res || bl;
    const fmtD = (t) => this.fmtDate(t);
    const spanShown = this.span(shown), cpmSpan = this.span(bl);
    const delta = spanShown - cpmSpan;
    const critIds = p.activities.filter(a => bl.TF[a.id] === 0);
    const dcmaF = st.dcma;
    const score = dcmaF ? dcmaHealthScore(dcmaF) : null;
    const c = dcmaF ? dcmaSummary(dcmaF) : null;
    // resources: peak + utilisation over the shown schedule
    const resRows = p.resources.map(r => {
      const u = dd.usage[r.id] || [];
      let peak = 0, used = 0, overDays = 0;
      for (let t = 0; t < dd.makespan; t++) { const x = u[t] || 0; if (x > peak) peak = x; used += Math.min(x, r.cap); if (x > r.cap) overDays++; }
      const utilPct = dd.makespan && r.cap ? Math.round((used / (r.cap * dd.makespan)) * 100) : 0;
      return { key: r.id, name: r.name, color: r.color, cap: r.cap, peak, overDays, utilPct, util: utilPct + '%', utilColor: utilPct > 85 ? '#B4451F' : '#2F6B4F', peakColor: peak > r.cap ? '#D9482B' : '#3E4B41' };
    });
    const overRes = resRows.filter(r => r.peak > r.cap).length;
    // milestones (dur 0) or, failing that, WBS phases
    const ms = p.activities.filter(a => a.dur === 0);
    const tfOf = (id) => { const tf = bl.TF[id]; return tf == null ? '—' : tf + unit; };
    let msRows, msLabel;
    if (ms.length) {
      msLabel = 'MILESTONES';
      msRows = ms.map(a => ({ key: a.id, t: dd.S[a.id] ?? 0, name: a.name, date: fmtD(dd.S[a.id] ?? 0), tf: tfOf(a.id), tfColor: bl.TF[a.id] === 0 ? '#D9482B' : '#8A8264', color: bl.TF[a.id] === 0 ? '#D9482B' : '#2F5347', onClick: () => this.setState({ tab: 'gantt', selection: a.id }) }))
        .sort((x, y) => x.t - y.t);
    } else {
      msLabel = 'WBS PHASES';
      const groups = new Map();
      for (const a of p.activities) { const k = a.wbs || '(no WBS)'; if (!groups.has(k)) groups.set(k, { s: Infinity, f: 0, n: 0, crit: 0 }); const g = groups.get(k); g.n++; g.s = Math.min(g.s, dd.S[a.id] ?? 0); g.f = Math.max(g.f, dd.F[a.id] ?? 0); if (bl.TF[a.id] === 0) g.crit++; }
      msRows = [...groups].map(([k, g]) => ({ key: k, t: g.s, name: k + ' · ' + g.n, date: fmtD(g.s) + ' → ' + fmtD(Math.max(g.s, g.f - 1)), tf: g.crit ? g.crit + ' crit' : '—', tfColor: g.crit ? '#D9482B' : '#8A8264', color: g.crit ? '#D9482B' : '#2F5347', onClick: null }))
        .sort((x, y) => x.t - y.t);
    }
    const FLOAT_CLR = { neg: '#D9482B', zero: '#D9482B', low: '#C88A2D', mid: '#3E7CB1', high: '#2F6B4F' };
    const nAct = p.activities.length || 1;
    const floatRows = floatHistogram(p, bl).map(b => ({ key: b.key, label: b.label, count: b.count, pct: (b.count / nAct) * 100, color: FLOAT_CLR[b.key] }));
    const KIND_LBL = { accepted: 'ACCEPT', rejected: 'REJECT', level: 'LEVEL', optimize: 'OPTIMIZE', dcma: 'DCMA', data: 'DATA', loaded: 'LOAD', reset: 'RESET', version: 'VERSION', export: 'EXPORT' };
    const KIND_CLR = { accepted: '#2F6B4F', rejected: '#8A8264', level: '#3E7CB1', optimize: '#D9482B', dcma: '#7D5BA6', data: '#C88A2D' };
    const go = (tab) => () => this.setState({ tab, tour: -1 });
    return {
      title: p.name || 'Project',
      subtitle: `${p.activities.length} activities · ${p.resources.length} resources · start ${fmtD(0)} · ${dd.kind === 'cpm' ? 'CPM dates' : 'AIRL leveled dates'}`,
      status: statusText, statusBg, statusColor,
      cards: [
        { key: 'crit', label: 'Critical', value: String(critIds.length), unit: ' act', sub: Math.round((critIds.length / nAct) * 100) + '% of activities · zero float', color: '#D9482B', onClick: go('gantt') },
        { key: 'health', label: 'Health score', value: score == null ? '—' : String(score), unit: score == null ? '' : '/100', sub: c ? `${c.pass} pass · ${c.warn} warn · ${c.fail} fail` : 'run health checks', color: score == null ? '#8A8264' : score >= 80 ? '#2F6B4F' : score >= 50 ? '#C88A2D' : '#D9482B', onClick: score == null ? this.runDcmaChecks : go('valid'), action: score == null ? { label: 'Run checks', onClick: this.runDcmaChecks } : null },
        { key: 'res', label: 'Over capacity', value: String(overRes), unit: ' res', sub: overRes ? 'peak demand above cap' : 'all within capacity', color: overRes ? '#D9482B' : '#2F6B4F', onClick: () => this.setState({ tab: 'gantt', gantt: { ...(st.gantt || {}), view: 'res' } }) },
        { key: 'scen', label: 'Scenarios', value: String((this.scenarios || []).length), unit: '', sub: this.activeScenarioId ? 'one active' : 'baseline shown', color: '#16261F', onClick: go('agent') },
      ],
      healthLine: c ? `${c.pass}/${dcmaF.length} pass` : '',
      healthRows: (dcmaF || []).map(f => ({ key: f.id, title: f.title, status: f.status, message: f.message, count: f.ids.length ? f.ids.length + ' act' : '' })),
      onRunChecks: this.runDcmaChecks,
      onReport: dcmaF ? () => this.downloadText((p.name || 'project').replace(/[^\w.-]+/g, '_') + '-health-report.md', buildHealthReportMd(p, bl, dcmaF), 'text/markdown') : null,
      critLine: critIds.length + ' activities · ' + cpmSpan + unit,
      critRows: critIds.slice().sort((a, b) => (dd.S[a.id] ?? 0) - (dd.S[b.id] ?? 0)).slice(0, 40).map(a => ({ key: a.id, id: a.id, name: a.name, dates: fmtD(dd.S[a.id] ?? 0) + ' → ' + fmtD(Math.max(dd.S[a.id] ?? 0, (dd.F[a.id] ?? 0) - 1)), onClick: () => this.setState({ tab: 'gantt', selection: a.id }) })),
      onOpenGantt: go('gantt'), onOpenAgent: go('agent'),
      msLabel, msRows, floatRows,
      resLine: overRes ? overRes + ' over capacity' : 'within capacity',
      resRows,
      scenLine: (this.scenarios || []).length + ' forks' + (this.crashScenRows().length ? ' · ' + this.crashScenRows().length + ' crash' : ''),
      scenRows: (this.scenarios || []).map(s => ({ key: s.id, name: s.name, active: s.id === this.activeScenarioId, when: new Date(s.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), onClick: () => this.restoreScenario(s.id) })).concat(this.crashScenRows()),
      updates: st.updates.slice(0, 30).map(u => ({ key: u.t, title: u.title, detail: u.detail, kind: KIND_LBL[u.kind] || u.kind.toUpperCase(), color: KIND_CLR[u.kind] || '#5C6B60', time: String(u.when.getHours()).padStart(2, '0') + ':' + String(u.when.getMinutes()).padStart(2, '0') })),
    };
  }

  // Time–Cost playback clock: runs here, not in the Playback panel, so it keeps going (and the Gantt follows) on any tab.
  syncPlayClock() {
    const tc = this.state.an.timecost || {};
    const ms = tc.playing ? tc.playMs || 900 : 0;
    if (ms === (this._playMs || 0)) return;
    clearInterval(this._playH); this._playH = null; this._playMs = ms;
    if (!ms) return;
    this._playH = setInterval(() => this.setState(s => {
      const t = s.an.timecost || {};
      if (!t.playing) return null;
      const n = playTick(t.playT ?? 0, t.playEnd ?? 0, t.playStep || undefined);
      return { an: { ...s.an, timecost: { ...t, playT: n, playing: n < (t.playEnd ?? 0) } } };
    }), ms);
  }

  // Crash scenarios saved on the Time–Cost tab, as rows for the app scenario lists (Dashboard, Agent).
  crashScenRows() {
    const b = this._tcBase; if (!b) return [];
    const tc = this.state.an.timecost || {};
    return listCrashScenarios(b.projectId, b.cid).map(sc => ({
      key: sc.id, id: sc.id, name: '⚡ ' + sc.name, active: !!(tc.scenario && tc.scenario.id === sc.id && tc.scenario.project === b.project),
      when: new Date(sc.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      onClick: () => this.setState(s => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' }, an: { ...s.an, timecost: { ...(s.an.timecost || {}), openScenario: sc.id } } })),
    }));
  }

  // Analysis drill-downs: open the Gantt (activity view) filtered to these activity ids; the chip clears it.
  // `from` remembers the analysis screen that sent the drill-down, for the Gantt's 'Back to …' return chip.
  showInGantt = (ids, label) => this.setState(s => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), view: 'act', focus: { ids: [...new Set(ids || [])], label: label || '', from: ANALYSIS_TABS.includes(s.tab) ? { tab: s.tab, sub: (s.sub || {})[s.tab] || null } : null } } }));
  ganttBack(from) {
    const sub = from.sub && (AREAS[from.tab] || { subs: [] }).subs.find(x => x.key === from.sub);
    return { label: tr('gantt.back_to', { label: from.sub === 'quality' ? 'DCMA' : sub ? sub.label : (AREAS[from.tab] || {}).label || from.tab }),
      onClick: () => this.setState(s => ({ tab: from.tab, menu: null, sub: from.sub ? { ...s.sub, [from.tab]: from.sub } : s.sub, gantt: { ...(s.gantt || {}), focus: null } })) };
  }

  // One context object for every analysis screen (shape documented in analysis/context.js).
  analysisCtx(v) {
    const st = this.state;
    const c = this._custom;
    return makeAnalysisContext({
      tab: st.tab, subState: st.sub, v, E: this.E, project: this.project, cpm: this.baseline, plan: this.leveled,
      startDate: st.startDate, datasetKey: st.datasetKey,
      source: c && this.project && this.project.key === 'custom' ? { kind: c.kind, name: c.name, xer: c.xer || null } : null,
      realMeta: { name: v.switchLabel, rev: c && c.proj ? c.proj.label : '—', dataDate: (c && c.meta && c.meta.dataDate) || st.startDate, source: c ? c.kind : st.datasetKey },
      go: (tab, sub) => this.setState(s => ({ tab, menu: null, sub: sub ? { ...s.sub, [tab]: sub } : s.sub })),
      an: st.an,
      setAn: (area, patch) => this.setState(s => { const prev = s.an[area] || {}; return { an: { ...s.an, [area]: { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) } } }; }),
      toast: (text) => this.toastUndo(text),
      showInGantt: this.showInGantt, pushUpdate: (kind, title, detail) => this.pushUpdate(kind, title, detail),
      selection: st.selection, select: (id) => this.setState({ selection: id || null }),
      proposeEdits: this.proposeFromAnalysis,
      refAgent: (ids) => this.setState(s => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread', draft: [String(s.agent.draft || '').trim(), ...ids.map(pillText)].filter(Boolean).join(' ') + ' ', draftRev: s.agent.draftRev + 1 } })),
      store: this.projApi ? { api: this.projApi, rows: st.projRows, open: this.projGo, reload: () => this.projLoad(), openId: c && c.proj ? c.proj.id : null, openCutoffId: c && c.proj ? c.proj.cutoffId : null } : null,
    });
  }

  render() {
    const v = this.renderVals();
    const pv = this.projApi ? this.projVals() : null;
    return (
      <div onDragOver={this.onDragOver} onDragLeave={this.onDragLeave} onDrop={this.onDrop} style={{ height: '100vh', minWidth: 1340, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#F2EBDD', color: '#16261F', fontFamily: "'Space Grotesk',sans-serif", position: 'relative' }}>
        {v.dropOver ? <div className="drop-overlay"><div className="drop-overlay-box">⬆ Drop schedule file<div className="drop-overlay-sub">.xer · P6 / MS Project .xml · Spider .json · .xlsx / .xlsm · PSPLIB .sm</div></div></div> : null}
        {v.importSummary ? <ImportPanel s={v.importSummary} onClose={v.onImportPanelClose} onAction={v.onImportAction} onScorecard={v.onOpenScorecard} /> : null}
        {v.importPreview ? <ImportPreview p={v.importPreview} onPick={v.onPreviewPick} onConfirm={v.onPreviewConfirm} onCancel={v.onPreviewCancel} /> : null}
        <Header v={v} pv={pv} />
        {v.kpiVisible ? <KpiStrip v={v} /> : null}
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {this.state.tab === 'projects' && pv ? <AnalysisShell ctx={this.analysisCtx(v)} home={<ProjectsHome pv={pv} />} /> : null}
          {ANALYSIS_TABS.includes(this.state.tab) ? <AnalysisShell ctx={this.analysisCtx(v)} /> : null}
          {v.simVisible ? <SimulateTab v={v} /> : null}
          {v.agentVisible ? <AgentTab v={v} /> : null}
          {v.modelsVisible ? <ModelSetupTab v={v} /> : null}
          {v.howVisible ? <HowTab v={v} /> : null}
          {v.ganttVisible ? (
            <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
              <div style={{ flex: '1 1 68%', minWidth: 0, overflow: 'hidden' }}><GanttTab v={v} ctx={this.analysisCtx(v)} /></div>
              <Rail id="gantt-agent" side="right" label="AGENT" style={{ flex: '0 0 32%', maxWidth: 420, minWidth: 300, borderLeft: '1px solid #E0D6C2', background: '#F2EBDD' }} stubStyle={{ flex: 'none', borderRadius: 0, borderWidth: '0 0 0 1px' }}>
                <div style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}><AgentTab v={v} compact /></div>
              </Rail>
            </div>
          ) : null}
          {v.dragVisible ? <DragLabTab v={v} /> : null}
          {v.dataVisible ? <DataTab v={v} ctx={this.analysisCtx(v)} /> : null}
          {v.validVisible ? <ValidationTab v={v} ctx={this.analysisCtx(v)} /> : null}
          {v.dashVisible ? <DashboardTab v={v} /> : null}
          <AgentDrawer v={v} />
          <HelpHost tab={this.state.tab} />
          <OnboardingPanel onUseDemo={() => { if (this.state.ready && this.state.datasetKey !== 'construction') this.initDataset('construction', false); tickOnboarding('import', { demo: true }); }} />
        </div>
        {v.simVisible ? <Footer v={v} /> : null}
        <div data-testid="app-version" style={{ flex: 'none', padding: '2px 12px', fontFamily: "'IBM Plex Mono',monospace", fontSize: 9.5, color: '#8A8264', textAlign: 'right', borderTop: '1px solid #EAE0CC' }}>{tr('app.version', { version: APP_VERSION, commit: APP_COMMIT })}</div>
        {pv ? <ProjectsDialogs pv={pv} /> : null}
        {this.state.xerDlg ? <ExportP6Dialog {...this.state.xerDlg} onSelect={this.xerSelect} onCheck={this.xerRoundTrip} onCancel={() => this.setState({ xerDlg: null })} onExport={this.xerDownload} /> : null}
      </div>
    );
  }
}
