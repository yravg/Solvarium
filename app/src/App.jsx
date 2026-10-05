import React from 'react';
import * as Engine from './engine/engine.js';
import { trendSelfTests } from './analysis/forensics/selftest.js';
import * as ARCL from './engine/arcl.js';
import { readModelConfig, activeProvider, providerReady, openModelStore, browserStore } from './agent/models.js';
import { readLiveTrainOn } from './agent/trainMeta.js';
import { createSessions } from './agent/sessions.js';
import { PRESETS, fillPreset } from './agent/presets.js';
import { createLessons, chipNodeIds } from './agent/brain.js';
import Header from './views/Header.jsx';
import AgentTab from './views/AgentTab.jsx';
import ModelSetupTab from './views/ModelSetupTab.jsx';
import TeamTab from './views/TeamTab.jsx';
import KpiStrip from './views/KpiStrip.jsx';
import SimulateTab from './views/SimulateTab.jsx';
import HowTab from './views/HowTab.jsx';
import GanttTab from './views/GanttTab.jsx';
import DragLabTab from './views/DragLabTab.jsx';
import DataTab from './views/DataTab.jsx';
import ValidationTab from './views/ValidationTab.jsx';
import DashboardTab from './views/DashboardTab.jsx';
import Footer from './views/Footer.jsx';
import AgentDrawer from './views/AgentDrawer.jsx';
import { SpiderStale, SpiderDragBar } from './views/SpiderBits.jsx';
import HelpHost from './help/HelpHost.jsx';
import { openHelp } from './help/open.js';
import Rail from './views/Rail.jsx';
import ImportPanel from './views/ImportPanel.jsx';
import LogicRepair from './views/LogicRepair.jsx';
import logicActions from './state/logicRepair.js';
import SheetPick from './views/SheetPick.jsx';
import ImportPreview from './views/ImportPreview.jsx';
import ExportP6Dialog from './views/ExportP6Dialog.jsx';
import { ProjectsHome, ProjectsDialogs } from './projects/ProjectsTab.jsx';
import AnalysisShell from './views/analysis/Shell.jsx';
import { ANALYSIS_TABS } from './analysis/context.js';
import { MAIN_TABS, LAB_TABS } from './workspace/logic/headerNav.js';
import { loopBlock } from './analysis/quality/integrity.js';
import { chooseStorage } from './projects/remoteStorage.js';
import { openPlanApi } from './projects/planApi.js';

import { analysisDates } from './analysis/parity/api.js';
import OnboardingPanel from './onboarding/OnboardingPanel.jsx';
import { tickOnboarding } from './onboarding/checklist.js';
import { fmtDate as fmtMoment } from './analysis/parity/units.js';
import { baseOf as tcBaseOf, activeCrash, shiftDay, idxDate as tcDate, k as tcK } from './analysis/timecost/model.js';
import { createStore } from './projects/store.js';
import { tr, onLocale } from './i18n/index.js';
import { parseNum, fmtDay } from './i18n/format.js';
import { dataCrashError as crashError } from './crash/validate.js';
import { parsePredText, describeLinks } from './util/preds.js';
import { pickNextAction } from './util/shell.js';
import { S, TW_DEFAULTS, lsWrite, UPDATES_KEY, readUpdates, contractError, DS_LABEL } from './state/shared.js';
import { mixin } from './state/mixin.js';
import { validViewActions } from './state/validView.js';
import { ganttViewActions } from './state/ganttView.js';
import { ganttLayoutActions } from './state/ganttLayouts.js';
import { ioActions } from './state/io.js';
import { projectActions } from './state/projects.js';
import { scheduleActions } from './state/schedule.js';
import { dataTabActions } from './state/dataTab.js';
import { dragLabActions } from './state/dragLab.js';
import { howActions } from './state/how.js';
import { scenarioActions } from './state/scenarios.js';
import { agentActions } from './state/agent.js';
import { agentChatActions } from './state/agentChat.js';
import { settingsActions } from './state/settings.js';
import { dashboardActions } from './state/dashboard.js';
import { spiderActions } from './state/spider.js';
import { workspaceActions } from './state/workspace.js';
import { historyActions } from './state/history.js';
import { viewUrlActions } from './state/viewUrl.js';
import { teamActions } from './state/team.js';
import { wsWindowActions, wsInitial } from './state/wsWindows.js';
import WindowHost from './workspace/WindowHost.jsx';
import { StatusBar } from './workspace/ShellChrome.jsx';
import ShellBar from './workspace/shell/ShellBar.jsx';
import { ganttEditActions } from './state/ganttEdit.js';
import { ganttMotionActions } from './state/ganttMotion.js';
import { signalsActions } from './state/signalsView.js';
import { whyActions } from './state/whyView.js';
import QuickAccess from './workspace/quick/QuickAccess.jsx';

export default class App extends React.Component {
  _mixins = mixin(this, ioActions, projectActions, scheduleActions, dataTabActions, dragLabActions, howActions, scenarioActions, agentActions, agentChatActions, settingsActions, dashboardActions, spiderActions, workspaceActions, wsWindowActions, ganttEditActions, ganttMotionActions, signalsActions, whyActions, ganttViewActions, ganttLayoutActions, validViewActions, logicActions, historyActions, viewUrlActions, teamActions); // state/*.js method groups, bound per instance like arrow fields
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
    ws: wsInitial(), // workspace windows (state/wsWindows.js, workspace/logic/dock.js)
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
    const fetchText = (n) => {
      const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
      if (emb && emb.sm && /j12051_2/.test(n)) return Promise.resolve(emb.sm);
      return fetch('/uploads/' + n).then(r => (r.ok ? r.text() : Promise.reject(new Error(n + ' not found'))));
    };
    this.projApi = createStore({ E: Engine, fetchText });
    // Session: reopen the last project + version (falls back to nothing: Riverside stays loaded).
    const reopen = () => this.projLoad().then(rows => {
      const s = this.projApi.session();
      const p = s && rows.find(r => r.id === s.project_id);
      if (p) return this.projOpen(p, p.cutoffs.some(c => c.id === s.cutoff_id) ? s.cutoff_id : null).then(ok => { if (ok) this.setState(st => (st.tab === 'projects' ? { tab: 'dash' } : null)); });
    });
    // UI-002: a link with #tab=...&sc=... reopens the same view. After the session reopen, not beside it: two concurrent opens of one
    // version raced, and the page came up without what the version had saved (risk ranges, TIA events).
    reopen().catch(() => {}).then(() => this.viewUrlStart());
    // T-10-06: the single file and a signed-out visitor stay on localStorage; signed in, the organisation's storage takes over.
    chooseStorage({ embed: typeof window !== 'undefined' && !!window.__AIRL_EMBED__ }).then(b => {
      document.documentElement.dataset.store = b.mode;
      // T-14-12: the organisation's plan service holds the slot counter and decides imports; unreachable = no limits
      if (b.mode === 'remote') openPlanApi({ org: b.storage.org }).catch(() => null).then(planApi => { this.projApi = createStore({ E: Engine, fetchText, storage: b.storage, planApi }); reopen(); import('./projects/live.js').then(m => { this._live = m.startLive(this, b.storage); }); }); // COL-001: live co-editing
    });
    window.addEventListener('keydown', this.onProjEsc);
  }
  componentWillUnmount() { if (this._unLoc) this._unLoc(); this.viewUrlStop(); clearInterval(this._playH); this.stopLoop(); window.removeEventListener('keydown', this.onProjEsc); }
  /** Hosted: the organisation's model requests against its limit (T-12-02); a no-op elsewhere. */
  refreshAiUsage() {
    if (this.modelStore && this.modelStore.usage) this.modelStore.usage().then(aiUsage => this.setState(s => ({ agent: { ...s.agent, aiUsage } }))).catch(() => {});
  }
  componentDidUpdate(prevProps, prevState) {
    // the ribbon group picked on the tab row only lasts while you stay on that screen (Ribbon.jsx ribbonGroup)
    if (this._live) this._live.sync(); // COL-001: a schedule edit goes to the colleagues who have this version open
    this.viewUrlWrite(); // every update: Save version and Open change the version with none of tab / scenRev / ready changing, and a stale hash reopened the old version on reload
    if (this.state.tab !== prevState.tab && this.state.ribbonGrp) this.setState({ ribbonGrp: null });
    if (this.state.tab !== prevState.tab && prevState.ws && this.wsTuckFloats && (this.state.ws || prevState.ws).groups.some(g => g.mode === 'float' && !g.min && !g.max)) this.wsTuckFloats(Object.keys(prevState.ws.wins || {})); // UX-13
    if (this.state.dcmaBlocked && this.state.editRev !== prevState.editRev && !loopBlock(this.project)) this.runDcmaChecks();
    if (this.state.tab === 'valid' && this.state.ready && !this.state.dcma && !this.state.dcmaBlocked && (prevState.tab !== 'valid' || !prevState.ready)) this.runDcmaChecks(); // UX-07: Validation opens scored
    // T-26-11: a band, weight or set change re-scores the open health results at once
    const qs = st => st.an && st.an.quality && st.an.quality.scheme;
    if (this.state.dcma && qs(this.state) !== qs(prevState)) this.runDcmaChecks();
    if (this.state.an !== prevState.an) this.syncPlayClock();
    // T-44-11: "Keep playing when switching tabs" off (default on) pauses playback on a tab switch
    const tcp = this.state.an.timecost;
    if (this.state.tab !== prevState.tab && tcp && tcp.playing && tcp.keepPlaying === false) this.setState(s => ({ an: { ...s.an, timecost: { ...s.an.timecost, playing: false } } }));
    if (this.state.updates !== prevState.updates) lsWrite(UPDATES_KEY, this.state.updates);
    // the calculation profile and the Spider levelling are saved with the version whenever the plan on screen changes (state/spider.js)
    if (this.leveled !== this._persistedLeveled) { this._persistedLeveled = this.leveled; if (this.project && this.project.spiderSource) this.calcPersist(); }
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

  // ---------- Projects workspace (src/projects) ----------
  // One collection (projRows) feeds the Projects home, the navigator, the New project
  // modal and the version picker. this._custom.proj = { id, cutoffId, code, label } marks
  // the workspace as a saved project version.
  projFileRef = React.createRef();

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
    const labTabs = LAB_TABS.map(tabItem);
    const labCur = labTabs.find(t => t.on);
    const moreItems = [
      { key: 'undo', label: '↶ Undo' + (this._undo ? ' ' + this._undo.label : ''), disabled: !this._undo, onClick: pick(this.undo) },
      { key: 'reset', label: '↺ Back to CPM', onClick: pick(() => ready && this.reset()) },
      { key: 'tour', label: '▶ Restart tour', onClick: pick(() => this.setState({ tour: 0, tab: 'sim' })) },
      { key: 'import', label: '⬆ Import file…', onClick: pick(importClick) },
      { key: 'notes', label: "✦ What's new", onClick: pick(() => openHelp('notes')) },
    ];
    const chrome = {
      calcOpen: st.menu === 'calc', onCalcToggle: toggleMenu('calc'),
      switchLabel: st.datasetKey === 'custom' && c ? customLabel : DS_LABEL[st.datasetKey] || st.datasetKey,
      switchGroups, importTplProject: this.project || null, switchOpen: st.menu === 'switch', onSwitchToggle: toggleMenu('switch'),
      mainTabs: MAIN_TABS.map(tabItem),
      labTabs, labOn: !!labCur, labLabel: labCur ? 'Lab · ' + labCur.label : 'Lab', labOpen: st.menu === 'lab', onLabToggle: toggleMenu('lab'),
      moreItems, moreOpen: st.menu === 'more', onMoreToggle: toggleMenu('more'), onShare: () => this.wsOpen('F65'),
      anyMenuOpen: !!(st.menu || st.exportOpen || st.twOpen), onMenusClose: () => this.setState(closeMenus),
      objChips,
      toast: st.toast ? { text: st.toast, onUndo: this._undo ? this.undo : null, onClose: () => this.setState({ toast: null }) } : null,
    };

    if (!ready) {
      return {
        ...chrome, kpis: [], stages: [], kpiVisible: !['projects', 'how', 'valid', 'models', 'team', ...ANALYSIS_TABS].includes(st.tab), statusText: 'LOADING ENGINE…', statusBg: '#EAE0CC', statusColor: '#5C6B60', refChip: '', engineStatus: 'loading engine.js…',
        smFileRef: this.smFileRef, importError: '', onImportFile: this.onImportFile, onExportCSV: () => {}, onExportXER: () => {}, exportItems: [], exportOpen: false, onExportToggle: () => {},
        simVisible: true, dragVisible: false, dataVisible: false, validVisible: false, ganttVisible: false, prioRows: [], prioH: 10, ruleLabel: '', gw: 968, gh: 200,
        gBands: [], gGrid: [], gLinks: [], gBars: [], gMilestones: [], gLabels: [], gGhosts: [], hasDeadline: false, dlX: 0, dlLabel: '', showLinks: false,
        histos: [], histoFlash: '', overNote: '', overNoteColor: '#8A8264', ganttCaption: '', convYTicks: [], convCurPath: '', convBestPath: '', convDotShow: false,
        convDotX: 0, convDotY: 0, convIter: '0', convBest: '—', convAcc: '—', convXLabel: '', moves: [], movesEmpty: true, selVisible: false,
        tourVisible: false, playLabel: '▶ Play', speedChips: [], phaseText: 'Loading…', progressPct: 0,
        startDate: st.startDate, onStartDate: () => {}, refCmpVisible: false, refCmpRows: [], refCmpNote: '',
        onLevel: () => {}, onOptimize: () => {}, onReset: () => {}, optimizeLabel: 'Optimize', onPlayPause: () => {}, onStepOnce: () => {}, onSkipPhase: () => {}, onRestartTour: () => {},
        ...this.tweakVals(), ...this.howVals(st, false), ...this.agentVals(st, false), ...this.teamVals(st),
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
    const dd = this.crashedDisplay(this.displayData(), crash, tcState, st.startDate); // the active crash step when 'Show crashed schedule' is on (default off)
    const sdv = this.spiderDisplay(dd); // the Spider view (minute CPM or Spider RSC plan) of what is on screen, or null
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
    const an = xerSrc && dd.kind === 'cpm' && !dd.crashed ? analysisDates({ project: p, source: { xer: xerSrc }, startDate: st.startDate, an: st.an }) : null;
    const anFinish = an && an.parity.state === 'passed' && an.finish != null ? an.finish : null;
    const kpis = [
      { key: 'dur', label: 'Duration', value: String(spanShown), unit, sub: isCon ? shownRes.makespan + ' elapsed · ' + Math.ceil(shownRes.makespan / 7) + ' weeks' : 'elapsed days', color: '#16261F', onClick: toGantt },
      { key: 'cost', label: 'Total cost', value: this.fmtMoney(costs.total), unit: '', sub: `time ${this.fmtMoney(costs.timeCost)} · idle ${this.fmtMoney(costs.idleCost)} · LDs ${this.fmtMoney(costs.penalty)}`, color: st.objective === 'cost' ? '#D9482B' : '#16261F', onClick: () => this.setState({ tab: 'data', tour: -1 }) },
      { key: 'over', label: 'Overloaded res-days', value: String(overN), unit: '', sub: overN ? 'plan not executable' : 'within capacity', color: overN ? '#D9482B' : '#2F6B4F', onClick: () => this.setState(s => ({ tab: 'gantt', tour: -1, gantt: { ...(s.gantt || {}), view: 'res' } })), action: act('level', 'Level now', () => (this.spiderOn() ? this.spiderLevelRun({}) : this.runLevel(st.tab === 'sim'))) },
      { key: 'cpm', label: 'vs CPM logic bound', value: (delta >= 0 ? '+' : '−') + Math.abs(delta), unit: unit, sub: 'CPM ' + baseSpan + unit + ' ignores crews', color: delta > 0 ? '#B4451F' : '#2F6B4F', onClick: () => this.setState({ tab: 'sim', tour: -1 }), action: act('optimize', 'Optimize', () => this.runOptimize()) },
      { key: 'finish', label: 'Finish date', value: anFinish != null ? fmtMoment(anFinish, ((st.an || {}).parity || {}).display || 'h:mm', { year4: true }) : this.fmtDate(dd.makespan), unit: '',
        sub: anFinish != null ? 'P6-parity CPM · minute calendars' : an ? 'engine dates · P6 parity ' + an.parity.state + (an.parity.reason ? ': ' + an.parity.reason : an.parity.mismatches ? ' (' + an.parity.mismatches + ' mismatches)' : '')
          : blVar == null ? 'start ' + this.fmtDate(0) + ' · ' + dd.makespan + ' elapsed d' : (blVar > 0 ? '+' : blVar < 0 ? '−' : '±') + Math.abs(blVar) + ' ' + unit + ' vs baseline',
        subColor: blVar == null ? null : blVar <= 0 ? '#2F6B4F' : blVar <= 7 ? '#C88A2D' : '#D9482B',
        color: '#16261F', onClick: toGantt,
        action: act('accelerate', 'Ask agent to accelerate', () => this.startPreset(PRESETS.find(x => x.id === 'accelerate'), { tab: 'agent', tour: -1 })) },
    ];
    if (crash) kpis.push({ key: 'crash', label: crash.name ? 'Crash scenario' : 'Crashed finish', value: tcDate(crash.day0, crash.now.end, { finish: true, time: false }), unit: '',
      sub: '−' + crash.saved + ' wd · crash cost ' + tcK(crash.now.added) + (crash.now.total != null ? ' · total ' + tcK(crash.now.total) : ''), color: '#D9482B', onClick: goTimecost });
    if (sdv) this.spiderKpiPatch(kpis, sdv);
    const stageAt = phase === 'placing' || dd.kind === 'cpm' ? 0 : phase === 'done' ? 2 : 1;
    const stages = ['CPM', 'Leveled', 'Optimized ✓'].map((label, i) => ({ key: 's' + i, label, on: i === stageAt, done: i < stageAt }));

    const statusText = sdv ? (sdv.kind === 'rsc' ? tr('spider.status_rsc') : tr('spider.status_cpm')) : dd.crashed ? 'CRASHED · STEP ' + dd.crashStep : dd.kind === 'cpm' ? 'BASELINE · CPM' : phase === 'placing' ? 'LEVELING…' : phase === 'searching' ? `SEARCHING ${this._opt ? this._opt.iter : 0}/${this._optTarget}` : phase === 'done' ? 'OPTIMIZED ✓' : 'LEVELED · AIRL';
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
    const simA = this.simActs(), posOf = new Map(); if (simA.length) orderShown.forEach((id, i) => posOf.set(id, i)); // IMP-007: no rail rows, no position map
    const delayedBy = new Map();
    const evSrc = (phase === 'searching' && this._opt) ? this._opt.cur.res.events : (this.leveled ? this.leveled.events : null);
    if (evSrc) for (const e of evSrc) if (e.delayed > 0) delayedBy.set(e.id, e.delayed);
    const flash = st.lastMove && Date.now() - st.lastMove.t < 900 ? st.lastMove : null;
    const prioRows = simA.map(a => {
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
    const selA = st.selection ? this.actMap().get(st.selection) : null;
    let selRows = [], selName = '';
    if (selA) {
      const b = this.baseline;
      selName = selA.name;
      const predsStr = selA.preds.map(x => x.id + (x.type !== 'FS' ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' + x.lag : x.lag) : '')).join(', ') || '—';
      const reqStr = Object.entries(selA.req || {}).map(([k, v]) => v + '×' + k).join(' ') || '—';
      // T-18-12: parity passed = the P6 minute CPM on the activity's own calendar, in the header's display unit
      const mv = dd.kind === 'cpm' && !dd.crashed ? this.minuteView() : null, mr = mv && mv.passed ? mv.a.byCode.get(selA.id) : null;
      selRows = [
        { label: 'duration', value: mr ? mv.work(mv.a.net.tasks[mr.i].dur, mr) : selA.dur + unit, color: '#16261F' },
        { label: 'float (TF)', value: mr ? mv.work(mr.TF, mr) : b.TF[selA.id] + 'd', color: (mr ? mr.critical : b.TF[selA.id] === 0) ? '#D9482B' : '#16261F' },
        { label: 'CPM ES→EF', value: mr ? mv.date(mr.ES) + ' → ' + mv.date(mr.EF) : b.S[selA.id] + '→' + b.F[selA.id], color: '#16261F' },
        ...(mr ? [{ label: 'calendar', value: mr.calName, color: '#16261F' }] : []),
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
    const crashable = this.memo('crashable', [p], () => p.activities.filter(a => a.crash)); // IMP-007: once per project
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
    // Spider profile: the dates of the Data tab are the Spider ones (the minute CPM, or the Spider RSC plan when one is levelled)
    const spData = st.tab === 'data' && this.spiderOn() ? this.spiderDisplay(this.leveled && this.leveled.ok ? { kind: 'airl', res: this.leveled } : { kind: 'cpm' }) : null;
    const spDay = (ms) => fmtDay(ms);
    const schedName = spData ? (spData.run ? tr('spider.dash_src_rsc') : tr('spider.dash_src_cpm')) : this.leveled && this.leveled.ok ? 'AIRL leveled schedule' : 'CPM baseline';
    const dateOfS = (id) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.S : r.ES); } return schedRes.S[id] === undefined ? '—' : this.fmtDate(schedRes.S[id]); };
    const dateOfF = (id, dur) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.F : r.EF); } return schedRes.F[id] === undefined ? '—' : this.fmtDate(dur > 0 ? schedRes.F[id] - 1 : schedRes.F[id]); };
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
      onCal: e => this.setDraft(d => d.activities[i].cal = e.target.value), calOpts: Object.entries(p.calendars).filter(([k]) => k !== 'wd5' && k !== 'all7').map(([k, c]) => ({ id: k, name: c.name || k })),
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
        key: rev + ':q' + a.id + r.id, rid: r.id, val: a.req[r.id] || '',
        onBlur: e => this.setDraft(d => d.activities[i].req[r.id] = e.target.value),
      })),
    })) : [];
    const dActsRo = !dEditable ? p.activities.slice(0, 130).map(a => ({
      id: a.id, grid: rowGrid, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal,
      sd: dateOfS(a.id), fd: dateOfF(a.id, a.dur), contractDate: a.contract ? (a.contractDate || '') : '',
      crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '',
      preds: a.preds.map(x => x.id).join(','), req: Object.entries(a.req || {}).map(([k, v]) => v + '×' + k).join(' ') || '—',
    })) : [];

    const { audit, auditOverN, dcmaF, onExportHealthCsv, onExportHealthReport, passN, tests, vAuditRows, vBenches, vChangeStats, vChanges, vDcmaColor, vDcmaRows, vDcmaScore, vDcmaSet, vDcmaSummary, vGuards, vJ120Picker, vLoop, vMethod, vSpiderCmp, vTests } = this.validVals({ E, p, st });

    const { gtv } = this.ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit, sdv });

    return {
      // chrome
      ...chrome, kpis, playChip: playback ? { label: (playback.playing ? '▶ ' : '⏸ ') + 'Playback ' + playback.date, onClick: goTimecost } : null, stages, kpiVisible: !['projects', 'how', 'valid', 'models', 'team', ...ANALYSIS_TABS].includes(st.tab), statusText, statusBg, statusColor, refChip, domainBadge,
      onScenSetBaseline: this.setChangeBaselineNow,
      startDate: st.startDate, startLabel: this.fmtDate(0), onStartDate: (e) => this.setState({ startDate: e.target.value || '2024-07-15' }),
      smFileRef: this.smFileRef, importError: st.importError || '', onImportFile: this.onImportFile, onExportCSV: this.onExportCSV, onExportXER: this.onExportXER,
      exportItems: this.exportMenuItems().map(it => ({ ...it, onClick: () => { this.setState({ exportOpen: false }); it.onClick(); } })), exportOpen: !!st.exportOpen, onExportToggle: () => this.setState(s => ({ exportOpen: !s.exportOpen, twOpen: false, menu: null })),
      onImportClick: () => this.smFileRef.current && this.smFileRef.current.click(),
      importSummary: st.importPanel ? st.importSummary : null, importPreview: st.importPreview || null, sheetPick: st.sheetPick || null, onSheetConfirm: this.sheetPickConfirm, onSheetCancel: () => this.setState({ sheetPick: null }), onPreviewPick: this.previewPick, onPreviewConfirm: this.previewConfirm, onPreviewCancel: () => this.setState({ importPreview: null }), onImportPanelClose: () => this.setState({ importPanel: false }), onOpenScorecard: () => this.setState(s => ({ tab: 'assurance', menu: null, importPanel: false, sub: { ...s.sub, assurance: 'scorecard' } })), onImportAction: this.relinkImport, onLogicOpen: this.logicOpen, logicNeeded: !!(st.importPanel && this.project && this.logicDetect().needed), logic: st.logic || null, dropOver: !!st.dropOver,
      engineStatus: `engine ok · ${p.activities.length} activities · ${p.resources.length} resources`,
      spider: this.spiderVals(st), spiderParity: st.tab === 'valid' ? this.spiderParityVals() : null, calcStamp: this.calcStamp(),
      onLevel: () => this.levelAsync(true),
      onOptimize: () => this.runOptimize(),
      optimizeLabel: phase === 'searching' ? (st.anim.playing ? 'Pause search' : 'Resume') : 'Optimize ▸',
      onReset: () => this.reset(),
      // CPM | AIRL view once a leveled plan exists; switching keeps edits and the leveled plan.
      viewChips: this.leveled && this.leveled.ok && phase !== 'placing' && phase !== 'searching'
        ? [['cpm', 'CPM'], ['airl', this.spiderRunOf(this.leveled) ? tr('spider.view_rsc') : 'AIRL']].map(([k, label]) => ({ key: k, label, on: st.display === k, onClick: () => this.setState({ display: k }) })) : null,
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
      refCmpVisible: isRefInst, refCmpRows, refCmpNote, classText: this.memo('cls', [p], () => ARCL.detectClass(p).cls),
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
        if (phase === 'searching') this.runOptimize(); // the header toggle: it also holds a search that runs in the worker
        else if (phase === 'placing') { const pl = !st.anim.playing; this.setState({ anim: { ...st.anim, playing: pl } }); if (pl) this.startLoop(); }
        else if (dd.kind === 'cpm') this.runLevel(true);
        else this.runOptimize();
      },
      onStepOnce: () => {
        if (phase === 'placing') { const c = Math.min(st.anim.cursor + 1, this.levelEvents.length); this.setState({ anim: { ...st.anim, cursor: c, playing: false } }); }
        else if (phase === 'searching' && this._opt && this._opt.step) { const e = this._opt.step(); this.pushConv(e); if (e.accepted || e.isBest) this.pushLog(e); this.setState({ convRev: st.convRev + 1, anim: { ...st.anim, playing: false } }); if (this._opt.iter >= this._optTarget) this.completeSearch(); }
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
      dlTableCaption: dlIsDataset ? `removal-based, ${dls.mode === 'airl' ? 'resource-constrained (AIRL)' : 'logic-only (CPM)'} · sorted by drag${dlTableSrc.pending ? ` · computing ${p.activities.length.toLocaleString('en-GB')} rows in the background, the page stays free…` : ''}` : 'per activity: zero it, re-solve, difference = drag',
      onDlRunAll: this.dlRunAll, onDlReset: () => this.setState({ dragLab: { ...dls, zeroed: null, results: {} } }),
      crashOpts: st.tab !== 'drag' ? [] : crashable.map(a => ({ id: a.id, label: `${a.id} ${a.name} · −${a.crash.maxCut}d max @ ${this.fmtMoney(a.crash.costPerDay)}/d` })),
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
      unitsSwitch: this.unitsSwitchVals(),
      // search settings
      ...this.tweakVals(),
      // how it works
      ...this.howVals(st, ready),
      ...this.teamVals(st),
      // scheduling agent
      ...this.agentVals(st, ready),
    };
  }

  render() {
    const v = this.renderVals();
    const pv = this.projApi ? this.projVals() : null;
    return (
      <div onDragOver={this.onDragOver} onDragLeave={this.onDragLeave} onDrop={this.onDrop} style={{ height: '100vh', minWidth: 1024, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#F2EBDD', color: '#16261F', fontFamily: "'Space Grotesk',sans-serif", position: 'relative' }}>
        {v.dropOver ? <div className="drop-overlay"><div className="drop-overlay-box">⬆ Drop schedule file<div className="drop-overlay-sub">.xer · P6 / MS Project .xml · Spider .json · .xlsx / .xlsm · .csv · PSPLIB .sm</div></div></div> : null}
        {v.importSummary ? <ImportPanel s={v.importSummary} onClose={v.onImportPanelClose} onAction={v.onImportAction} onScorecard={v.onOpenScorecard} onLogic={v.logicNeeded ? v.onLogicOpen : null} /> : null}
        {v.logic ? <LogicRepair L={v.logic} app={this} /> : null}
        {v.sheetPick ? <SheetPick p={v.sheetPick} onConfirm={v.onSheetConfirm} onCancel={v.onSheetCancel} /> : null}
        {v.importPreview ? <ImportPreview p={v.importPreview} onPick={v.onPreviewPick} onConfirm={v.onPreviewConfirm} onCancel={v.onPreviewCancel} /> : null}
        <Header v={v} pv={pv} app={this} />
        {v.spider && v.spider.stale ? <SpiderStale s={v.spider} /> : null}
        {v.spider && v.spider.level && v.spider.level.dragJob ? <SpiderDragBar job={v.spider.level.dragJob} /> : null}
        <ShellBar app={this} v={v} />
        {v.kpiVisible ? <KpiStrip v={v} /> : null}
        <QuickAccess app={this} v={v} />
        <WindowHost app={this} v={v}>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {this.state.tab === 'projects' && pv ? <AnalysisShell ctx={this.analysisCtx(v)} home={<ProjectsHome pv={pv} />} /> : null}
          {ANALYSIS_TABS.includes(this.state.tab) ? <AnalysisShell ctx={this.analysisCtx(v)} /> : null}
          {v.simVisible ? <SimulateTab v={v} /> : null}
          {v.agentVisible ? <AgentTab v={v} /> : null}
          {v.modelsVisible ? <ModelSetupTab v={v} /> : null}
          {v.teamVisible ? <TeamTab v={v} /> : null}
          {v.howVisible ? <HowTab v={v} /> : null}
          {v.ganttVisible ? (() => { const pn = this.panesNow(); return (
            <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
              {pn.left ? <div style={{ flex: '1 1 68%', minWidth: 0, overflow: 'hidden', position: 'relative' }}><button type="button" className="pane-x" data-testid="pane-close-left" title="Close grid + Gantt" aria-label="Close grid + Gantt" onClick={() => this.panesSet('left', false)}>×</button><GanttTab v={v} ctx={this.analysisCtx(v)} app={this} /></div>
                : <button type="button" className="rail-stub" data-testid="pane-open-left" title="Open grid + Gantt" onClick={() => this.panesSet('left', true)} style={{ width: 28, flex: 'none' }}><span>›</span><span className="rail-stub-lbl">GANTT</span></button>}
              {pn.agent ? <Rail id="gantt-agent" side="right" label="AGENT" style={{ flex: pn.left ? '0 0 32%' : '1 1 auto', maxWidth: pn.left ? 420 : 'none', minWidth: 300, borderLeft: '1px solid #E0D6C2', background: '#F2EBDD' }} stubStyle={{ flex: 'none', borderRadius: 0, borderWidth: '0 0 0 1px' }}>
                <div style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}><button type="button" className="pane-x" data-testid="pane-close-agent" title="Close agent panel" aria-label="Close agent panel" onClick={() => this.panesSet('agent', false)}>×</button><AgentTab v={v} compact /></div>
              </Rail>
                : <button type="button" className="rail-stub" data-testid="pane-open-agent" title="Open agent panel" onClick={() => this.panesSet('agent', true)} style={{ width: 28, flex: 'none', marginLeft: 'auto', borderRadius: 0 }}><span>‹</span><span className="rail-stub-lbl">AGENT</span></button>}
            </div>); })() : null}
          {v.dragVisible ? <DragLabTab v={v} /> : null}
          {v.dataVisible ? <DataTab v={v} ctx={this.analysisCtx(v)} app={this} /> : null}
          {v.validVisible ? <ValidationTab v={v} ctx={this.analysisCtx(v)} /> : null}
          {v.dashVisible ? <DashboardTab v={v} /> : null}
          <AgentDrawer v={v} />
          <HelpHost tab={this.state.tab} />
          <OnboardingPanel tab={this.state.tab} demoOpen={!!(this.state.ready && this.project && this.project.activities && this.project.activities.length)} onUseDemo={() => { if (this.state.ready && this.state.datasetKey !== 'construction') this.initDataset('construction', false); tickOnboarding('import', { demo: true }); }} />
        </div>
        </WindowHost>
        {v.simVisible ? <Footer v={v} /> : null}
        <StatusBar app={this} v={v} />
        {pv ? <ProjectsDialogs pv={pv} /> : null}
        {this.state.xerDlg ? <ExportP6Dialog {...this.state.xerDlg} onSelect={this.xerSelect} onFormat={this.xerFormat} onCheck={this.xerRoundTrip} onCancel={() => this.setState({ xerDlg: null })} onExport={this.xerDownload} /> : null}
      </div>
    );
  }
}
