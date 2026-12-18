import React from 'react';
import * as Engine from './engine/engine.js';
import { engineApi } from './engine/engineApi.js';
import { trendSelfTests } from './analysis/forensics/selftest.js';
import * as ARCL from './engine/arcl.js';
import { readModelConfig, activeProvider, providerReady, openModelStore, browserStore } from './agent/models.js';
import { readLiveTrainOn } from './agent/trainMeta.js';
import { createSessions } from './agent/sessions.js';
import { PRESETS, fillPreset } from './agent/presets.js';
import { createLessons, chipNodeIds } from './agent/brain.js';
import Header from './views/Header.jsx';
import PhoneShell from './workspace/phone/PhoneShell.jsx'; // phone shell below 600 px (html[data-phone]); desktop renders as before
import NotFound from './views/NotFound.jsx';
import { SettingsTab, AgentTab, AgentDrawer, TeamTab, SimulateTab, HowTab, DragLabTab, DataTab, ValidationTab, DashboardTab, ProjectsHome } from './views/tabs.lazy.js'; // T-08-11: lazy per tab (perf.config.mjs)
const F90Window = React.lazy(() => import('./workspace/windows/F90Window.jsx'));
const F212Window = React.lazy(() => import('./workspace/windows/F212Window.jsx'));
const F189Window = React.lazy(() => import('./workspace/windows/F189Window.jsx')); // Contract tab (docs/requirements/contract-tab.prd.md)
const F171Window = React.lazy(() => import('./workspace/windows/F171Window.jsx')); // CPA CP01: the Add-ins tab's page is the Store
const F201Window = React.lazy(() => import('./workspace/windows/F201Window.jsx')); // F201: the Tutorials tab
const F174Window = React.lazy(() => import('./workspace/windows/F174Window.jsx')); // CPA CP06: the Community tab // PlanLab parity tab (F90), lazy like the other tabs
const TeamChatWindow = React.lazy(() => import('./workspace/windows/TeamChatWindow.jsx')); // ADR 0010: the Teams group's empty page
const MobileDigest = React.lazy(() => import('./views/MobileDigest.jsx')); // FEAT-10 /#tab=mobile
const loadHome = () => import('./views/HomeTab.jsx');
const HomeTab = React.lazy(loadHome); // Home tab (docs/requirements/home-tab.prd.md), the first screen
import KpiStrip from './views/KpiStrip.jsx';
const GanttTab = React.lazy(() => import('./views/GanttTab.jsx')); // the Gantt is not the first screen (Home is): its own chunk like the other tabs
import Footer from './views/Footer.jsx';

import { Skeleton } from './design/ui/index.jsx';
import { SpiderStale, SpiderDragBar, P6Unchecked } from './views/SpiderBits.jsx';
const HelpHost = React.lazy(() => import('./help/HelpHost.jsx')); // bundle plan step 4: the help overlay is its own chunk
const UpdatePopup = React.lazy(() => import('./views/settings/UpdatePopup.jsx')); // CH14: update available pop-up (desktop app) and the web Reload banner
import UpdatesTour from './onboarding/UpdatesTour.jsx';
import PlannerOnboardingHost from './onboarding/PlannerOnboardingHost.jsx';
import GlossaryDrawer from './help/GlossaryDrawer.jsx';
import LearnLessonHost from './learn/LearnLessonHost.jsx';
import { openHelp } from './help/open.js';
import ImportPanel from './views/ImportPanel.jsx';
import LogicRepair from './views/LogicRepair.jsx';
import logicActions from './state/logicRepair.js';
import SheetPick from './views/SheetPick.jsx';
import SprjLogin from './views/SprjLogin.jsx';
import ImportPreview from './views/ImportPreview.jsx';
import ExportP6Dialog from './views/ExportP6Dialog.jsx';
import { ProjectsDialogs } from './projects/ProjectsTab.jsx';
import AnalysisShell from './views/analysis/Shell.jsx';
import { LazyBody } from './workspace/shell/LazyBody.jsx';
import { ANALYSIS_TABS } from './analysis/context.js';
import { MAIN_TABS, LAB_TABS } from './workspace/logic/headerNav.js';
import { generateActive } from './workspace/logic/ribbon.js';
import { calcState, staleNote } from './workspace/logic/calcState.js';
import { tabLabelKey } from './ids.js';
import { visibleTab, checksName } from './workspace/logic/tenantConfig.js';
import { chooseStorage } from './projects/remoteStorage.js';
import { openPlanApi } from './projects/planApi.js';
import { bindLayoutSync } from './workspace/logic/layoutPrefsSync.js';
import { analysisDates } from './analysis/parity/api.js';
import { fmtDate as fmtMoment } from './analysis/parity/units.js';
import { baseOf as tcBaseOf, useRecordStore, activeCrash, shiftDay, idxDate as tcDate, k as tcK } from './analysis/timecost/model.js';
import { createStore } from './projects/store.js';
import { startMode, resumeChoice } from './workspace/logic/startOpen.js';
import { decodeView } from './workspace/logic/viewState.js';
import { resolveBootTarget, getTabIsolationStore } from './workspace/logic/tabIsolation.js';
import { STORAGE_KEYS } from './ids.js';
import { tr, onLocale } from './i18n/index.js';
import { parseNum, fmtDay } from './i18n/format.js';
import { dataCrashError as crashError } from './crash/validate.js';
import { parsePredText, describeLinks } from './util/preds.js';
import { pickNextAction } from './util/shell.js';
import { actFinishDay, actStartDay } from './util/finishDay.js';
import { projectBac, moneyFull, spiderKpiUnits, calcHelp } from './util/projFmt.js';
import { spiderContractValue } from './analysis/gantt/spiderPanes.js';
import { normalizeSettings } from './analysis/gantt/settings.js';
import { demoEntry, openDemoProject } from './projects/demo.js';
import { S, TW_DEFAULTS, readUpdates, contractError, DS_LABEL } from './state/shared.js';
import * as updateEffects from './state/didUpdate.js'; // not a mixin group: the named effects of componentDidUpdate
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
import { simpleActions, simpleBoot, simpleSampleBoot } from './state/simple.js';
const SimpleReal = React.lazy(() => import('./views/simple/e/SimpleReal.jsx')); // Simple mode on a project: board E with the project's own cards, Skedy's chat and Run (stage 2); Full stays this file's render
const SimpleSample = React.lazy(() => import('./views/simple/e/SimpleSample.jsx'));
const WindowHost = React.lazy(() => import('./workspace/WindowHost.jsx')); // bundle plan step 4: the window layer, rail and panels are their own chunk
import { StatusBar } from './workspace/ShellChrome.jsx';
import ShellBar from './workspace/shell/ShellBar.jsx';
import WorkflowBar from './workspace/shell/WorkflowBar.jsx';
import { ganttEditActions } from './state/ganttEdit.js';
import { ganttMotionActions } from './state/ganttMotion.js';
import { reportFailure, bestEffort } from './util/safe.js';
import { signalsActions } from './state/signalsView.js';
import { whyActions } from './state/whyView.js';
import QuickAccess from './workspace/quick/QuickAccess.jsx';
import { p6DatesActions } from './state/p6Dates.js';
import { scriptHookActions } from './state/scriptHookActions.js'; // wave D (help-wave-D)
import { setContextSource } from './chat/runs.js';
import { chatContext } from './chat/digest.js';

export default class App extends React.Component {
  _mixins = mixin(this, ioActions, projectActions, scheduleActions, dataTabActions, dragLabActions, howActions, scenarioActions, agentActions, agentChatActions, settingsActions, dashboardActions, spiderActions, workspaceActions, wsWindowActions, ganttEditActions, ganttMotionActions, signalsActions, whyActions, ganttViewActions, ganttLayoutActions, validViewActions, logicActions, historyActions, viewUrlActions, teamActions, p6DatesActions, scriptHookActions, simpleActions); // state/*.js method groups, bound per instance like arrow fields
  state = {
    ready: false, tab: 'home', datasetKey: 'construction', objective: 'time',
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
    simple: simpleBoot(), ws: wsInitial(), // workspace windows (state/wsWindows.js, workspace/logic/dock.js)
  };
  _preload = this.state.tab === 'home' ? loadHome() : null; // the Home chunk loads beside the lazy window layer, not after it

  // ---------- lifecycle ----------
  smFileRef = React.createRef();
  componentDidMount() {
    this._unLoc = onLocale(() => this.forceUpdate()); // T-17-01: a language change re-renders every tab, no reload
    this._unCalc = calcState.subscribe(() => { const f = !!calcState.get().failed; if (f !== !!this._calcStale) { this._calcStale = f; this.forceUpdate(); } }); // review stale-KPI: an abort or the next good run flips the marker
    if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined') window.__wsApp = this; // UI tests' handle (dev only), set before the lazy window layer arrives
    setContextSource((q) => chatContext(this, q)); // WF-T05: server-model and Compare turns carry the open schedule's facts (chat/digest.js)
    this.E = Engine;
    this.engineApi = engineApi;
    const store = typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} };
    this.sessions = createSessions(store);
    this.lessons = createLessons(store);
    import('./dashboard/stressLessons.js').then(m => m.addDashLessons(this.lessons)).catch(bestEffort('dashboard lessons not loaded')); // AUTO-DASH AD-40: the stress-run lessons, once per browser (lazy: keeps the dashboard catalogue out of the first chunk)
    const liveTrainOn = readLiveTrainOn();
    if (liveTrainOn !== this.state.agent.liveTrainOn) {
      this.setState(s => ({ agent: { ...s.agent, liveTrainOn } }));
    }
    // Model store: the dev server keeps keys (modelsetup.mjs); a static build
    // falls back to this browser's localStorage.
    // QA-07: a session-only key lives in sessionStorage (gone when the tab closes)
    const sessionKeys = (() => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return bestEffort('sessionStorage blocked: session keys stay in memory')(e); } })();
    this.modelStore = browserStore(store, globalThis.fetch, sessionKeys);
    openModelStore(store, sessionKeys).then(ms => {
      this.modelStore = ms;
      this.setState(s => ({ agent: { ...s.agent, model: ms.initial, modelMode: ms.mode } }));
      this.refreshAiUsage();
      const prov = activeProvider(ms.initial);
      if (ms.initial.on && !providerReady(prov)) this.agentModelTest(prov.id);
    });
    // owner 2026-11-09: a person's page opens on a blank, unsaved schedule, never the demo; automation keeps Riverside (startOpen.js)
    const demoSandbox = typeof window !== 'undefined' && !!window.__SOLV_DEMO__;
    const automated = typeof navigator !== 'undefined' && !!navigator.webdriver;
    const sample = startMode({ automated, search: typeof location !== 'undefined' ? location.search : '' }) === 'sample'; // the old start: Riverside, the last session back silently
    const sampleE = simpleSampleBoot();
    if ((sample && !demoSandbox) || sampleE) this.initDataset('construction', true);
    else this.startBlank(true);
    if (sampleE) this.setState({ tab: 'gantt' });
    this.loadUploadedSM();
    this.loadBestFile();
    // Load j120 manifest for the file picker
    fetch('/uploads/j120-manifest.json').then(r => r.ok ? r.json() : null).then(map => {
      if (map && Object.keys(map).length) { this._j120Map = map; this.setState({ j120MapReady: true }); }
    }).catch(bestEffort('j120 manifest: optional, the picker stays empty without it'));
    const fetchText = (n) => {
      const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
      if (emb && emb.sm && /j12051_2/.test(n)) return Promise.resolve(emb.sm);
      return fetch('/uploads/' + n).then(r => (r.ok ? r.text() : Promise.reject(new Error(n + ' not found'))));
    };
    this.projApi = createStore({ E: Engine, fetchText }); useRecordStore(this.projApi);
    // Session: a fresh one (under an hour, same day) reopens; an older one is offered in the "Continue from ...?" prompt (views/ResumeAsk.jsx)
    // over the blank schedule; none keeps the start schedule. A ?demo or #project= link opens its own project instead of the prompt.
    const urlView = typeof location !== 'undefined' ? decodeView(location.hash, location.search) : {};
    if (Object.keys(urlView).length) this._bootView = urlView;
    const tabStore = getTabIsolationStore();
    const boot = resolveBootTarget({ urlView, tabState: tabStore.get() });
    const linked = boot.source === 'url';
    const reopen = () => (sampleE ? Promise.resolve() : this.projLoad()).then(rows => {
      if (!rows) return;
      if (boot.source === 'url') return;
      if (boot.source === 'session' && !(demoSandbox && !linked)) {
        const hit = rows.find(p => (boot.projectId != null && p.id === boot.projectId) || (boot.projectCode && p.code === boot.projectCode));
        if (hit) {
          const cid = (boot.cutoffId != null && hit.cutoffs.some(x => x.id === boot.cutoffId))
            ? boot.cutoffId
            : (boot.versionLabel ? (hit.cutoffs.find(x => x.label === boot.versionLabel) || {}).id : null);
          return this.projOpen(hit, cid).then(ok => {
            if (ok && boot.tab && this.state.tab === 'projects') this.setState({ tab: boot.tab });
            return ok;
          });
        }
      }
      const r = resumeChoice(this.projApi.session(), rows, Date.now());
      if (demoSandbox && !linked) { if (r.mode === 'resume' || r.mode === 'ask') { this._demoResume = { project: r.project, cutoffId: r.cutoffId, seen: r.seen }; this.setState(s => ({ editRev: s.editRev + 1 })); } return; }
      if (r.mode === 'resume' || (r.mode === 'ask' && (sample || wantDemo || linked))) return this.projResume(r.project, r.cutoffId);
      if (r.mode === 'ask') this.setState({ resumeAsk: { project: r.project, cutoffId: r.cutoffId, seen: r.seen } });
    });
    this._onStorage = (ev) => {
      if (ev && ev.key === STORAGE_KEYS.projects && this.projLoad) this.projLoad().catch(() => {});
    };
    window.addEventListener('storage', this._onStorage);
    this._touch = () => { if (this.projApi && this.projApi.touchSession && (typeof document === 'undefined' || document.visibilityState === 'hidden')) this.projApi.touchSession(); };
    window.addEventListener('pagehide', this._touch); document.addEventListener('visibilitychange', this._touch);
    // UI-002: a link with #tab=...&sc=... reopens the same view. After the session reopen, not beside it: two concurrent opens of one
    // version raced, and the page came up without what the version had saved (risk ranges, TIA events).
    // landing page "Open the demo project" (?demo): after the session reopen, the demo project opens as the first run
    const wantDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
    reopen().catch(e => reportFailure(this, tr('ws.act.failed_reopen'), e)).then(() => (wantDemo ? openDemoProject(this).then(() => { const u = new URL(location.href); u.searchParams.delete('demo'); history.replaceState(null, '', u); }) : null)).then(() => this.viewUrlStart());
    // T-10-06: the single file and a signed-out visitor stay on localStorage; signed in, the organisation's storage takes over.
    // A slow server (the VPS over a poor link) keeps the empty browser copy on screen: say so, and say it again if the open fails.
    const slowStore = setTimeout(() => { if (this.toastUndo) this.toastUndo(tr('ws.act.store_slow'), 8000); }, 8000);
    chooseStorage({ embed: typeof window !== 'undefined' && !!window.__AIRL_EMBED__ }).then(b => {
      clearTimeout(slowStore);
      document.documentElement.dataset.store = b.mode;
      if (b.failed) reportFailure(this, tr('ws.act.store_failed'), b.reason);
      if (b.mode === 'remote') {
        this.sessions = createSessions(b.storage); bindLayoutSync(b.storage, { preserveMode: this._bootView && this._bootView.mode }); this.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, sessionId: s.agent.sessionId && this.sessions.get(s.agent.sessionId) ? s.agent.sessionId : null } }));
        openPlanApi({ org: b.storage.org }).catch(() => null).then(planApi => { this.projApi = createStore({ E: Engine, fetchText, storage: b.storage, planApi }); useRecordStore(this.projApi); reopen().finally(() => this.viewUrlOnStorageReady()); import('./projects/live.js').then(m => { this._live = m.startLive(this, b.storage); }); });
      } else { bindLayoutSync(null); this.viewUrlOnStorageReady(); }
    });
    window.addEventListener('keydown', this.onProjEsc);
  }
  componentWillUnmount() { setContextSource(null); if (this._unLoc) this._unLoc(); if (this._unCalc) this._unCalc(); this.viewUrlStop(); clearInterval(this._playH); this.stopLoop(); window.removeEventListener('keydown', this.onProjEsc); if (this._onStorage) window.removeEventListener('storage', this._onStorage); if (this._touch) { window.removeEventListener('pagehide', this._touch); document.removeEventListener('visibilitychange', this._touch); } }
  /** Hosted: the organisation's model requests against its limit (T-12-02); a no-op elsewhere. */
  refreshAiUsage() {
    if (this.modelStore && this.modelStore.usage) this.modelStore.usage().then(aiUsage => this.setState(s => ({ agent: { ...s.agent, aiUsage } }))).catch(bestEffort('AI usage counter: no API in this build'));
  }
  componentDidUpdate(prevProps, prevState) {
    updateEffects.runDidUpdate(this, prevState); // the named effects of an update, in order (state/didUpdate.js, CODE-20)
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
      { key: 'demo', label: 'Demos & benchmarks', items: [{ key: 'demo-project', label: '★ ' + demoEntry().name, on: false, onClick: pick(() => openDemoProject(this)) }, ...Object.entries(DS_LABEL).map(([k, l]) => dsItem(k, l))] },
      { key: 'act', label: 'Actions', items: [
        { key: 'import', label: '⬆ Import file… (.xer .xml .xlsx .sm .json)', onClick: pick(importClick) },
        { key: 'home', label: '▤ Projects home', onClick: pick(() => this.setState({ tab: 'projects', tour: -1 })) },
      ] },
    ];
    const objChips = [['time', 'Time'], ['cost', 'Cost']].map(([k, label]) => ({
      key: k, label, on: st.objective === k, disabled: k === 'cost' && !!(this.project && this.project.domain), // ARCL (surgery/mfg) is time-objective only
      onClick: () => this.setState({ objective: k }),
    }));
    const tabItem = (k) => ({ key: k, label: tr(tabLabelKey(k)), on: st.tab === k, onClick: () => this.setState({ ...closeMenus, tab: k, tour: k === 'sim' ? st.tour : (st.tour >= 0 ? -1 : st.tour) }) });
    const tenant = this.tenantCfg();
    const labTabs = LAB_TABS.filter(k => visibleTab(tenant, k)).map(tabItem);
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
      mainTabs: MAIN_TABS.filter(k => visibleTab(tenant, k)).map(k => (k === 'assurance' ? { ...tabItem(k), label: checksName(tenant, tr(tabLabelKey(k))) } : tabItem(k))),
      labTabs, labOn: !!labCur, labLabel: labCur ? 'Lab · ' + labCur.label : 'Lab', labOpen: st.menu === 'lab', onLabToggle: toggleMenu('lab'),
      moreItems, moreOpen: st.menu === 'more', onMoreToggle: toggleMenu('more'), onShare: () => this.wsOpen('F65'),
      anyMenuOpen: !!(st.menu || st.exportOpen || st.twOpen), onMenusClose: () => this.setState(closeMenus),
      objChips,
      toast: st.toast ? { text: st.toast, plain: st.toast === this._noteToast, onUndo: this._toastUndo || (this._undo ? this.undo : null), onReplay: this._toastReplay && this.leveled && /^Leveled/.test(st.toast) ? () => this.levelReplay() : null, onClose: () => this.setState({ toast: null }) } : null,
    };

    if (!ready) {
      return {
        ...chrome, kpis: [], stages: [], kpiVisible: !['home', 'projects', 'how', 'valid', 'models', 'settings', 'team', 'planlab', 'benchmark', 'contract', 'addins', 'community', 'tutorials', 'teamchat', ...ANALYSIS_TABS].includes(st.tab), statusText: 'LOADING ENGINE…', statusBg: '#EBEBEB', statusColor: '#636363', refChip: '', engineStatus: 'loading engine.js…',
        smFileRef: this.smFileRef, importError: '', onImportFile: this.onImportFile, onExportCSV: () => {}, onExportXER: () => {}, exportItems: [], exportOpen: false, onExportToggle: () => {},
        simVisible: true, dragVisible: false, dataVisible: false, validVisible: false, ganttVisible: false, prioRows: [], prioH: 10, ruleLabel: '', gw: 968, gh: 200,
        gBands: [], gGrid: [], gLinks: [], gBars: [], gMilestones: [], gLabels: [], gGhosts: [], hasDeadline: false, dlX: 0, dlLabel: '', showLinks: false,
        histos: [], histoFlash: '', overNote: '', overNoteTone: undefined, ganttCaption: '', convYTicks: [], convCurPath: '', convBestPath: '', convDotShow: false,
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
    this._tcBase = tcBaseOf({ isDemo: st.datasetKey === 'construction' || !p, project: p, startDate: st.startDate, store: { openId: this._custom && this._custom.proj ? this._custom.proj.id : null, openCutoffId: this._custom && this._custom.proj ? this._custom.proj.cutoffId : null }, meta: { name: chrome.switchLabel, rev: this._custom && this._custom.proj ? this._custom.proj.label : '—' } });
    const crash = activeCrash(tcState, this._tcBase.project);
    const playback = tcState && tcState.playT != null && tcState.playDay0
      ? { date: tcDate(tcState.playDay0, tcState.playT, { time: false }), playing: !!tcState.playing, t: shiftDay(tcState.playT, tcState.playDay0, st.startDate) } : null;
    const goTimecost = () => this.setState(s => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' } }));
    const dd = this.crashedDisplay(this.displayData(), crash, tcState, st.startDate); // the active crash step when 'Show crashed schedule' is on (default off)
    const sdv = this.spiderDisplay(dd); // the Spider view (minute CPM or Spider RSC plan) of what is on screen, or null
    const geom = this.ganttGeom(dd);
    const histos = this.histoGeom(dd, geom);
    const unit = this.unit();
    const kd = this.kpiView(dd); // UX-02: during a placement replay the KPIs read the final plan
    const costs = E.computeCosts(p, kd.res || this.baseline);
    const overN = this.overloadCount(kd);
    const isCon = p.defaultCal === 'wd5';

    // ------- KPIs -------
    const kRes = kd.res || this.baseline, spanShown = isCon ? this.span(kRes) : kRes.makespan;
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
    const mf = (x) => moneyFull(x, p.currency || '£'), contract = p.spiderSource ? this.memo('contract', [p.spiderSource], () => spiderContractValue(p)) : 0;
    const kpis = [
      { key: 'dur', label: tr('ws.kpi.dur'), value: String(spanShown), unit, sub: isCon ? tr('ws.kpi.elapsed_weeks', { n: kRes.makespan, w: Math.ceil(kRes.makespan / 7) }) : tr('ws.kpi.elapsed_days'), color: 'var(--text)', onClick: toGantt },
      { key: 'cost', label: tr('fmt.bac'), value: this.fmtMoney(this.memo('bac', [p, p.activities, p.resources, p.spiderSource], () => projectBac(p))), unit: '', sub: tr(p.spiderSource ? 'fmt.bac_sub_sp' : 'fmt.bac_sub_day'), // B5: the budget the grid totals; the engine's schedule cost goes in the tooltip
        tip: tr('fmt.bac_more', { total: mf(costs.total), rate: mf(p.dayCost || 0), wd: (kd.res || this.baseline).makespanWd, time: mf(costs.timeCost), idle: mf(costs.idleCost), lds: mf(costs.penalty) }) + (contract > 0 ? ' ' + tr('fmt.contract', { v: mf(contract) }) : ''), color: st.objective === 'cost' ? '#C2410C' : '#171717', onClick: () => this.setState({ tab: 'data', tour: -1 }) },
      { key: 'over', label: tr('ws.kpi.over'), value: String(overN), unit: '', sub: overN ? tr('ws.kpi.not_executable') : tr('ws.kpi.within_capacity'), tip: tr('fmt.over_tip'), color: overN ? '#C2410C' : '#2F6B4F', onClick: () => this.setState(s => ({ tab: 'gantt', tour: -1, gantt: { ...(s.gantt || {}), view: 'res' } })), action: act('level', tr('ws.kpi.level_now'), () => (this.spiderOn() ? this.spiderLevelRun({}) : this.runLevel(st.tab === 'sim'))) },
      { key: 'cpm', label: tr('ws.kpi.cpm'), value: (delta >= 0 ? '+' : '−') + Math.abs(delta), unit: unit, sub: tr('ws.kpi.ignores_crews', { n: baseSpan + unit }), color: delta > 0 ? 'var(--bad-ink)' : 'var(--ok-ink)', onClick: () => this.setState({ tab: 'sim', tour: -1 }), action: act('optimize', tr('ws.kpi.optimize'), () => this.runOptimize()) },
      { key: 'finish', label: tr('ws.kpi.finish'), value: anFinish != null ? fmtMoment(anFinish, ((st.an || {}).parity || {}).display || 'h:mm', { year4: true }) : this.fmtDate(Engine.finishDayOf(kd.makespan)), unit: '',
        sub: anFinish != null ? 'P6-parity CPM · minute calendars' : an ? 'engine dates · P6 parity ' + an.parity.state + (an.parity.reason ? ': ' + an.parity.reason : an.parity.mismatches ? ' (' + an.parity.mismatches + ' mismatches)' : '')
          : blVar == null ? 'start ' + this.fmtDate(0) + ' · ' + kd.makespan + ' elapsed d' : (blVar > 0 ? '+' : blVar < 0 ? '−' : '±') + Math.abs(blVar) + ' ' + unit + ' vs baseline',
        subColor: blVar == null ? null : blVar <= 0 ? '#2F6B4F' : blVar <= 7 ? '#C88A2D' : '#C2410C',
        color: 'var(--text)', onClick: toGantt,
        action: act('accelerate', tr('ws.kpi.accelerate'), () => this.startPreset(PRESETS.find(x => x.id === 'accelerate'), { tab: 'agent', tour: -1 })) },
    ];
    if (crash) kpis.push({ key: 'crash', label: crash.name ? 'Crash scenario' : 'Crashed finish', value: tcDate(crash.day0, crash.now.end, { finish: true, time: false }), unit: '',
      sub: '−' + crash.saved + ' wd · crash cost ' + tcK(crash.now.added) + (crash.now.total != null ? ' · total ' + tcK(crash.now.total) : ''), color: 'var(--bad-ink)', onClick: goTimecost });
    if (sdv) { this.spiderKpiPatch(kpis, sdv); spiderKpiUnits(kpis, sdv, normalizeSettings(st.gantt || {}).floatUnit); } // B4: DUR / Δ CPM in the Gantt unit
    else this.p6KpiPatch(kpis, anFinish != null ? anFinish : this.startUTC() + Engine.finishDayOf(kd.makespan) * 86400000, anFinish != null); // FEAT-04: the P6 finish next to the engine finish
    this._finishKpi = kpis.find(k => k.key === 'finish'); // audit v2 B2: the one finish text the Dashboard tile and the Gantt project row show (signalsView.js, ganttView.js)
    const stageAt = phase === 'placing' || dd.kind === 'cpm' ? 0 : phase === 'done' ? 2 : 1;
    const stages = ['CPM', tr('ws.kpi.stage_leveled'), tr('ws.kpi.stage_optimized')].map((label, i) => ({ key: 's' + i, label, on: i === stageAt, done: i < stageAt }));

    const statusText = sdv ? (sdv.kind === 'rsc' ? tr('spider.status_rsc') : tr('spider.status_cpm')) : dd.crashed ? 'CRASHED · STEP ' + dd.crashStep : dd.kind === 'cpm' ? tr('ws.kpi.st_baseline') : phase === 'placing' ? tr('ws.kpi.st_leveling') : phase === 'searching' ? tr('ws.kpi.st_searching', { i: this._opt ? this._opt.iter : 0, n: this._optTarget }) : phase === 'done' ? tr('ws.kpi.st_optimized') : tr('ws.kpi.st_leveled');
    const statusBg = dd.kind === 'cpm' ? '#EBEBEB' : phase === 'searching' || phase === 'placing' ? '#F3D9C4' : '#DCE8DD';
    const statusColor = dd.kind === 'cpm' ? '#636363' : phase === 'searching' || phase === 'placing' ? '#B4451F' : '#2F6B4F';
    const refChip = p.key === 'surgery' ? 'ARCL thesis reference 41 slots — not a proven optimum' : p.key === 'mfg' ? 'ARCL thesis reference 37 shifts — not a proven optimum' : p.key === 'j30' ? 'proven optimum 43 d — PSPLIB j301_1' : p.key === 'j120' ? 'no proven optimum — PSPLIB j1201_1' : this._custom && this._custom.proj && st.datasetKey === 'custom' ? `${this._custom.proj.code} · ${this._custom.proj.label} · ${p.activities.length} activities · ${p.resources.length} resources` : p.key === 'custom' ? `imported ${this._customName || '.sm'} (${st.customKind || 'SM'}) · ${p.activities.length} activities · ${p.resources.length} resources` : `deadline wd ${p.deadlineWd} · LDs ${this.fmtMoney(p.penaltyPerDay)}/wd`;

    // ------- domain badge -------
    const domainKind = p.domain?.kind;
    const domainBadge = domainKind === 'surgery'
      ? { icon: '🏥', label: 'Surgery', sub: Math.round(p.activities.length / 3) + ' patients · ' + p.activities.length + ' activities', bg: '#EDE6F5', color: '#7D5BA6' }
      : domainKind === 'manufacturing'
      ? { icon: '🏭', label: 'Manufacturing', sub: Math.round(p.activities.length / 4) + ' jobs · ' + p.activities.length + ' activities', bg: '#DCE8DD', color: 'var(--ok-ink)' }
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
        bg: isFlash ? '#F3D9C4' : st.selection === a.id ? '#F0F0F0' : 'transparent',
        idColor: geom.crit.has(a.id) ? '#C2410C' : '#636363',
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
        row('PlanLab AIRL', 227, 600, '#2F6B4F'),
        engDays == null
          ? { key: 'eng', name: 'This engine', w: 700, color: 'var(--bad-ink)', value: tr('ws.kpi.run_optimize') }
          : { key: 'eng', name: 'This engine', w: 700, color: engDays <= 227 ? 'var(--ok-ink)' : 'var(--bad-ink)', value: engDays + ' d · ' + this.fmtDate(engDays) + (engDays <= 227 ? ' ✓' : '') },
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
      style: S({ fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: st.anim.speed === v ? '#171717' : 'transparent', color: st.anim.speed === v ? '#F2F2F2' : '#636363' }),
    }));
    const progressPct = phase === 'placing' ? (st.anim.cursor / Math.max(1, (this.levelEvents || []).length)) * 100
      : phase === 'searching' ? ((this._opt ? this._opt.iter : 0) / this._optTarget) * 100
      : phase === 'done' ? 100 : 0;
    const phaseText = phase === 'placing' ? `Placing ${st.anim.cursor}/${(this.levelEvents || []).length}${dd.current ? ' — ' + (p.activities.find(a => a.id === dd.current.id) || {}).name + (dd.current.delayed > 0 ? ' (pushed +' + dd.current.delayed + 'd by resources)' : '') : ''}`
      : phase === 'searching' ? (this._opt && this._opt.fast
        ? `Evolving orderings · eval ${this._opt.iter}/${this._optTarget} · gen ${this._opt.gen} · best ${bestVal}`
        : `Annealing orderings · iter ${this._opt ? this._opt.iter : 0}/${this._optTarget} · T=${this._opt ? this._opt.T.toFixed(2) : ''} · best ${bestVal}`)
      : phase === 'done' ? `Search complete — best ${bestVal}. Priority order updated; drag table refreshed.`
      : dd.kind === 'cpm' ? 'Baseline CPM shown. “Level · SolvaLevel (AIRL)” runs the placement loop; “Optimize” searches orderings.'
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
        { label: 'duration', value: mr ? mv.work(mv.a.net.tasks[mr.i].dur, mr) : selA.dur + unit, color: 'var(--text)' },
        { label: 'float (TF)', value: mr ? mv.work(mr.TF, mr) : b.TF[selA.id] + 'd', color: (mr ? mr.critical : b.TF[selA.id] === 0) ? '#C2410C' : '#171717' },
        { label: 'CPM ES→EF', value: mr ? mv.date(mr.ES) + ' → ' + mv.date(mr.EF) : b.S[selA.id] + '→' + b.F[selA.id], color: 'var(--text)' },
        ...(mr ? [{ label: 'calendar', value: mr.calName, color: 'var(--text)' }] : []),
        { label: 'scheduled', value: (dd.S[selA.id] ?? '·') + '→' + (dd.F[selA.id] ?? '·'), color: 'var(--text)' },
        { label: 'preds', value: predsStr, color: 'var(--text)' },
        { label: 'crews', value: reqStr, color: 'var(--text)' },
      ].map((r, i) => ({ ...r, key: 'sr' + i }));
    }

    // ------- drag lab -------
    const dls = st.dragLab;
    const dlSamples = [
      ['fig1', 'Four activities (A–D)', 'FS + SS · the canonical example'],
      ['reverse', 'Reverse critical path', 'FF link · negative drag'],
      ['calendar', 'Multiple calendars', 'drag > duration via a weekend'],
      ['dataset', 'Current dataset', p.name],
    ].map(([value, label, title]) => ({ value, label, title, testid: 'draglab-sample-' + value }));
    const dlModeChips = [['cpm', 'CPM drag'], ['airl', 'AIRL drag (resource-constrained)']].map(([value, label]) => ({ value, label, testid: 'draglab-mode-' + value }));
    const dragColor = (d) => (d > 0 ? 'var(--bad-ink)' : d < 0 ? 'var(--ok-ink)' : 'var(--text)');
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
          key: r.id, id: r.id, code: r.id, name: r.name, dur: r.dur,
          withD: (dlIsCon ? r.withWd : r.withDur) + dlUnit, withoutD: (dlIsCon ? r.withoutWd : r.withoutDur) + dlUnit,
          drag: (dragShown > 0 ? '+' : '') + dragShown + dlUnit, dragColor: dragColor(dragShown),
          dragCost: dragShown > 0 ? this.fmtMoney(dragShown * dayCostD) : '—',
          float: r.float + 'd', dot: r.critical ? '#C2410C' : 'var(--line-2)', bg: 'transparent',
          btn: 'included in table',
        };
      });
    } else {
      dlRows = dlP.activities.filter(a => a.dur > 0).map(a => {
        const res = dls.results[a.id];
        const zeroActive = dls.zeroed === a.id;
        const crit = dlG.base.critical.has(a.id);
        const dragShown = res ? res.drag : null;
        return {
          key: a.id, id: a.id, code: a.name, dur: a.dur,
          withD: res ? res.withD + dlUnit : '·', withoutD: res ? res.withoutD + dlUnit : 'run to calc',
          drag: res ? (dragShown > 0 ? '+' : '') + dragShown + dlUnit : '—',
          dragColor: !res ? 'var(--muted)' : dragColor(dragShown),
          dragCost: res && dragShown > 0 ? this.fmtMoney(dragShown * dayCostD) : res && dragShown < 0 ? 'accelerating hurts' : '—',
          float: dlG.base.TF[a.id] + 'd', dot: crit ? '#C2410C' : 'var(--line-2)',
          bg: zeroActive ? 'var(--card)' : 'transparent', zeroed: zeroActive,
          btn: zeroActive ? '↺ restore duration' : 'Set duration to 0 → solve CPM',
          onZero: () => this.dlZero(a.id),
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
    let crashRows = [], crashNet = '—', crashNetTone = '', crashRes = null;
    if (crashA && dlIsDataset) {
      crashRes = E.crashWhatIf(p, crashA.id, st.crash.cut, { mode: 'airl', order: this.order });
      if (crashRes) {
        const wdOf = t => (isCon ? E.wdBefore(p.calendars[p.defaultCal], t) : t);
        crashRows = [
          { label: tr('draglab.crash_new_levelled'), value: wdOf(crashRes.newMakespan) + unit, color: 'var(--text)' },
          { label: tr('draglab.crash_now_vs_cpm'), value: wdOf(crashRes.baseMakespan) + unit + ' · ' + wdOf(this.baseline.makespan) + unit, color: 'var(--muted)' }, // the what-if re-levels; the status bar DUR stays the CPM without crews until levelled
          { label: 'time saved', value: crashRes.savedWd + unit, color: crashRes.savedWd > 0 ? 'var(--ok-ink)' : 'var(--muted)' },
          { label: 'time + LD saving', value: this.fmtMoney(crashRes.timeSaving + crashRes.penaltySaving), color: 'var(--ok-ink)' },
          { label: 'crash cost', value: '−' + this.fmtMoney(crashRes.crashCost), color: 'var(--bad-ink)' },
        ].map((r, i) => ({ ...r, key: 'cr' + i }));
        crashNet = (crashRes.net >= 0 ? '+' : '') + this.fmtMoney(crashRes.net);
        crashNetTone = crashRes.net >= 0 ? 'ok' : 'bad';
      }
    }

    // ------- data tab -------
    const schedRes = this.leveled && this.leveled.ok ? this.leveled : this.baseline;
    // Spider profile: the dates of the Data tab are the Spider ones (the minute CPM, or the Spider RSC plan when one is levelled)
    const wantData = st.tab === 'data' || st.f203View === 'data';
    const spData = wantData && this.spiderOn() ? this.spiderDisplay(this.leveled && this.leveled.ok ? { kind: 'airl', res: this.leveled } : { kind: 'cpm' }) : null;
    const spDay = (ms) => fmtDay(ms);
    const schedName = spData ? (spData.run ? tr('spider.dash_src_rsc') : tr('spider.dash_src_cpm')) : this.leveled && this.leveled.ok ? 'AIRL leveled schedule' : 'CPM baseline';
    const dateOfS = (id, act) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.S : r.ES); } return schedRes.S[id] === undefined ? '—' : this.fmtDate(actStartDay(act, schedRes.S[id])); };
    const dateOfF = (id, act) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.F : r.EF); } return schedRes.F[id] === undefined ? '—' : this.fmtDate(actFinishDay(act, schedRes.F[id])); };
    const draft = wantData ? this.ensureDraft() : (st.draft || { resources: [], activities: [], dayCost: 0, deadlineWd: '', penaltyPerDay: 0 });
    const rev = st.editRev + ':' + st.datasetKey + ':' + (this._loadRev || 0); // another project of the same kind must remount every input
    const dEditable = p.activities.length <= 40;
    const nRes = p.resources.length;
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
      id: a.id,
      ...(({ links, errors }) => ({ predErr: errors.join('; '), predTip: describeLinks(links) }))(predCheck(a)),
      nameKey: rev + ':n' + a.id, durKey: rev + ':d' + a.id, calKey: rev + ':c' + a.id, predsKey: rev + ':p' + a.id,
      name: a.name, dur: a.dur, cal: a.cal, preds: a.preds,
      sd: dateOfS(a.id, p.activities.find(x => x.id === a.id)), fd: dateOfF(a.id, p.activities.find(x => x.id === a.id) || { dur: 0 }),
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
      id: a.id, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal,
      sd: dateOfS(a.id, a), fd: dateOfF(a.id, a), contractDate: a.contract ? (a.contractDate || '') : '',
      crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '',
      preds: a.preds.map(x => x.id).join(','), req: Object.entries(a.req || {}).map(([k, v]) => v + '×' + k).join(' ') || '—',
    })) : [];

    const { audit, auditOverN, dcmaF, onExportHealthCsv, onExportHealthReport, passN, tests, vAuditRows, vBenches, vChangeStats, vChanges, vDcmaColor, vDcmaRows, vDcmaScore, vDcmaSet, vDcmaSummary, vGuards, vJ120Picker, vLoop, vMethod, vSpiderCmp, vTests } = this.validVals({ E, p, st });

    const { gtv } = this.ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit, sdv });

    return {
      // chrome
      ...chrome, kpis, playChip: playback ? { label: (playback.playing ? '▶ ' : '⏸ ') + 'Playback ' + playback.date, onClick: goTimecost } : null, stages, kpiVisible: !['home', 'projects', 'how', 'valid', 'models', 'settings', 'team', 'planlab', 'benchmark', 'contract', 'addins', 'community', 'tutorials', 'teamchat', ...ANALYSIS_TABS].includes(st.tab), statusText, statusBg, statusColor, refChip, domainBadge,
      onScenSetBaseline: this.setChangeBaselineNow,
      startDate: st.startDate, startLabel: this.fmtDate(0), onStartDate: (e) => this.setState({ startDate: e.target.value || '2024-07-15' }),
      smFileRef: this.smFileRef, importError: st.importError || '', onImportFile: this.onImportFile, onExportCSV: this.onExportCSV, onExportXER: this.onExportXER,
      exportItems: this.exportMenuItems().map(it => ({ ...it, onClick: () => { this.setState({ exportOpen: false }); it.onClick(); } })), exportOpen: !!st.exportOpen, onExportToggle: () => this.setState(s => ({ exportOpen: !s.exportOpen, twOpen: false, menu: null })),
      onImportClick: () => this.smFileRef.current && this.smFileRef.current.click(),
      importSummary: st.importPanel ? st.importSummary : null, importPreview: st.importPreview || null, sheetPick: st.sheetPick || null, onSheetConfirm: this.sheetPickConfirm, onSheetCancel: () => this.setState({ sheetPick: null }), sprjLogin: st.sprjLogin || null, onSprjLogin: this.sprjLoginConfirm, onSprjLoginCancel: () => this.setState({ sprjLogin: null }), onPreviewPick: this.previewPick, onPreviewRemap: this.previewRemap, onPreviewConfirm: this.previewConfirm, onPreviewCancel: () => this.setState({ importPreview: null }), onImportPanelClose: () => this.setState({ importPanel: false }), onOpenGantt: () => this.setState({ tab: 'gantt', menu: null, importPanel: false }), onImportRetry: () => { if (this.smFileRef && this.smFileRef.current) this.smFileRef.current.click(); }, onOpenScorecard: () => this.setState(s => ({ tab: 'assurance', menu: null, importPanel: false, sub: { ...s.sub, assurance: 'scorecard' } })), onImportAction: this.importAction, onLogicOpen: this.logicOpen, logicNeeded: !!(st.importPanel && st.importSummary && st.importSummary.status !== 'error' && this.project && this.logicDetect().needed), logic: st.logic || null, dropOver: !!st.dropOver,
      engineStatus: `engine ok · ${p.activities.length} activities · ${p.resources.length} resources`,
      spider: this.spiderVals(st), spiderParity: st.tab === 'valid' ? this.spiderParityVals() : null, calcStamp: this.calcStamp(), calcHelp: calcHelp(this.calcProfile(), p),
      onLevel: () => this.levelAsync(st.tab === 'sim'), // UX-02: final plan at once; the placement replay plays on Simulate or from the toast
      onOptimize: () => this.runOptimize(),
      optimizeShown: this.tenantCfg().optimize !== false, optimizeLabel: phase === 'searching' ? (st.anim.playing ? tr('ws.kpi.pause_search') : tr('ws.kpi.resume')) : tr('ws.kpi.optimize_btn'),
      onReset: () => this.reset(),
      // CPM | AIRL view once a leveled plan exists; switching keeps edits and the leveled plan.
      viewChips: this.leveled && this.leveled.ok && phase !== 'placing' && phase !== 'searching'
        ? [['cpm', 'CPM'], ['airl', this.spiderRunOf(this.leveled) ? tr('spider.view_rsc') : 'SolvaLevel (AIRL)']].map(([k, label]) => ({ key: k, label, on: st.display === k, onClick: () => this.setState({ display: k }) })) : null,
      simVisible: st.tab === 'sim', dragVisible: st.tab === 'drag', dataVisible: st.tab === 'data', validVisible: st.tab === 'valid', dashVisible: st.tab === 'dash',
      dash: st.tab === 'dash' || st.f203View === 'dash' ? this.dashVals(st, dd, statusText, statusBg, statusColor) : null,
      // priority
      prioRows, prioH: p.activities.length * rH + 6, ruleLabel: phase === 'done' ? 'optimized' : this.orderRule + ' rule',
      // gantt
      gw: geom.gw, gh: geom.gh, gBands: geom.bands, gGrid: geom.grid, gLinks: geom.links,
      gBars: geom.bars, gMilestones: geom.milestones, gLabels: geom.labels, gGhosts: geom.ghosts,
      hasDeadline: geom.hasDeadline, dlX: geom.dlX, dlLabel: geom.dlLabel,
      showLinks: geom.links.length > 0,
      ganttCaption: tr('ws.gt.cap_' + (dd.kind === 'cpm' ? 'cpm' : dd.kind === 'placing' ? 'placing' : dd.kind === 'search' ? 'search' : 'leveled')),
      // gantt tab
      ...gtv,
      // histos
      histos, histoFlash: st.tour === 1 ? 'animation:pulseCard 1.2s infinite;' : '',
      overNote: overN ? overN + ' res-days over capacity' : 'all demand within capacity',
      overNoteTone: overN ? 'warn' : 'ok',
      // conv
      convYTicks, convCurPath, convBestPath,
      convDotShow: !!convDot && phase === 'searching', convDotX: convDot ? convDot.x : 0, convDotY: convDot ? convDot.y : 0,
      convIter: String(this._opt ? this._opt.iter : 0), convBest: bestVal, convAcc: this._opt && this._opt.iter ? (this._optAccRate || 0) + '%' : '—',
      convXLabel: st.objective === 'cost' ? 'total cost vs iteration' : 'duration vs iteration',
      // reference comparison
      refCmpVisible: isRefInst, refCmpRows, refCmpNote, classText: this.memo('cls', [p], () => ARCL.detectClass(p).cls),
      // move log
      moves: this.log.map((m, i) => ({ key: 'mv' + i, txt: m.txt, color: m.best ? 'var(--bad-ink)' : m.ok ? 'var(--ok-ink)' : '#A3A3A3', mark: m.best ? '★' : m.ok ? '✓' : '✗' })),
      movesEmpty: this.log.length === 0,
      // selection
      selVisible: !!selA, selId: selA ? selA.id : '', selName, selRows, onSelClose: () => this.setState({ selection: null }),
      // tour
      tourVisible: tourOn, tourStepLabel: (st.tour + 1) + '/5', tourTitle: tstep.title, tourBody: tstep.body,
      tourPrimary: tstep.primary, tourCanBack: st.tour > 0 && st.tour !== 2 && st.tour !== 3,
      tourDots: [0, 1, 2, 3, 4].map(i => ({ key: 'd' + i, bg: i === st.tour ? '#C2410C' : i < st.tour ? '#A3A3A3' : '#2C5247' })),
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
      speedChips, phaseText, progressPct, onSkipPhase: this.skipPhase, replaying: st.anim.phase === 'placing', // UX-02: Skip to result in the header while a replay runs
      onRestartTour: () => this.setState({ tour: 0, tab: 'sim' }),
      // drag lab
      dlSamples, dlModeChips, dlIsDataset, dlSample: dls.sample, dlMode: dls.mode,
      onDlSample: k => this.setState({ dragLab: { ...dls, sample: k, zeroed: null, results: {} } }), onDlMode: k => this.setState({ dragLab: { ...dls, mode: k, results: {}, zeroed: null } }), dlNote: dlNotes[dls.sample],
      dlShowMini: !dlIsDataset,
      dlCaption: dlP.name + (dls.zeroed ? ` — ${dls.zeroed} set to 0, CPM re-solved` : ' — baseline CPM'),
      dlDurLabel: dlG.shown ? 'project: ' + (dlIsCon ? dlG.shown.makespanWd + 'wd / ' + dlG.shown.makespan + 'd elapsed' : dlG.shown.makespan + ' days') : '',
      dlW: dlG.W, dlH: dlG.H, dlHb: dlG.Hb, dlBands: dlG.bands.map((b, i) => ({ ...b, key: 'b' + i })),
      dlDayStrip: dlG.strip.map((s, i) => ({ ...s, key: 's' + i })), dlLinks: dlG.links.map((l, i) => ({ ...l, key: 'l' + i })),
      dlBars: dlG.bars, dlGhostBars: dlG.ghosts.map((g2, i) => ({ ...g2, key: 'g' + i })),
      dlRows,
      dlTableCaption: dlIsDataset ? `removal-based, ${dls.mode === 'airl' ? 'resource-constrained (AIRL)' : 'logic-only (CPM)'} · sorted by drag${dlTableSrc.error ? ` · ${dlTableSrc.error}` : ''}${dlTableSrc.pending ? ` · computing ${p.activities.length.toLocaleString('en-GB')} rows in the background, the page stays free…` : ''}` : 'per activity: zero it, re-solve, difference = drag',
      onDlRunAll: this.dlRunAll, onDlReset: () => this.setState({ dragLab: { ...dls, zeroed: null, results: {} } }),
      crashOpts: st.tab !== 'drag' ? [] : crashable.map(a => ({ id: a.id, label: `${a.id} ${a.name} · −${a.crash.maxCut}d max @ ${this.fmtMoney(a.crash.costPerDay)}/d` })),
      crashSelId: crashA ? crashA.id : '', onCrashPick: e => this.setState({ crash: { actId: e.target.value, cut: 1 } }),
      crashMax: crashA ? crashA.crash.maxCut : 1, crashCut: st.crash.cut,
      onCrashCut: e => this.setState({ crash: { ...st.crash, cut: Number(e.target.value) } }),
      crashRows, crashNet, crashNetTone,
      // data
      dProjFields, dRes, dActs, dActsRo, dEditable, dReadonly: !dEditable,
      dContractHead: tr('data.contract_head'), dContractTip: tr('data.contract_tip'),
      dCrashCutHead: tr('data.crash_cut_head'), dCrashCostHead: tr('data.crash_cost_head'), dCrashTip: tr('data.crash_tip'),
      dResHead: p.resources.map(r => ({ key: r.id, label: r.name || r.id, title: r.name || r.id })),
      dResSpan: nRes,
      dActsCaption: (dEditable ? 'edit cells, then Apply — the engine re-solves everything' : p.activities.length + ' activities') + ' · dates: ' + schedName + ', day 0 = ' + this.fmtDate(0),
      dReadonlyNote: 'This benchmark instance is read-only to keep it a controlled reference. Switch to Riverside Depot to edit freely.',
      dHasErrors: st.draftErrors.length > 0, dErrors: st.draftErrors.map((e2, i) => ({ ...e2, key: 'e' + i })),
      onApply: this.applyDraft, onRevert: this.revertDraft,
      onAddAct: () => this.setDraft(d => {
        let n = d.activities.length + 1; while (d.activities.some(a => a.id === 'A' + n)) n++;
        d.activities.push({ id: 'A' + n, name: 'New activity', dur: 5, cal: p.defaultCal, preds: '', req: {} });
      }),
      dNote: p.note || '',
      // validation
      vTests, vTestSummary: st.tests ? `${passN}/${tests.length} passing` : 'running…',
      vTestSummaryColor: st.tests && passN === tests.length ? '#2F6B4F' : '#C88A2D',
      onRerunTests: () => this.setState({ tests: [...this.E.runSelfTests(), ...trendSelfTests()] }),
      vBenches, vSpiderCmp, vJ120Picker, vAuditRows, vAuditMark: audit.ok && (this.leveled ? auditOverN === 0 : true) ? '✓ CLEAN' : '⚠', vAuditColor: audit.ok ? '#2F6B4F' : '#C2410C',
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
    if (this.state.tab === 'mobile') return <React.Suspense fallback={null}><MobileDigest app={this} /></React.Suspense>; // FEAT-10: phone digest, no desktop shell
    const v = this.renderVals();
    const pv = this.projApi ? this.projVals() : null;
    if (this.state.simple && this.state.simple.on && this.simpleSampleRO()) return <><React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}><SimpleSample app={this} v={v} /></React.Suspense><PlannerOnboardingHost app={this} /><GlossaryDrawer app={this} /><LearnLessonHost app={this} /></>;
    if (this.state.simple && this.state.simple.on) return <><React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}><SimpleReal app={this} v={v} /></React.Suspense><PlannerOnboardingHost app={this} /><GlossaryDrawer app={this} /><LearnLessonHost app={this} /></>;
    return (
      <div className="app-root" data-calc-stale={calcState.get().failed ? '1' : undefined} onDragOver={this.onDragOver} onDragLeave={this.onDragLeave} onDrop={this.onDrop} style={{ height: '100vh', minWidth: 1024, display: 'flex', flexDirection: 'column', overflow: 'clip', background: 'var(--card)', color: 'var(--text)', fontFamily: "var(--font-sans)", position: 'relative' }}>
        {v.dropOver && this.state.tab !== 'home' ? <div className="drop-overlay"><div className="drop-overlay-box">⬆ Drop schedule file<div className="drop-overlay-sub">.xer · P6 / MS Project .xml · Spider .json · .xlsx / .xlsm · .csv · PSPLIB .sm</div></div></div> : null}
        {v.importSummary ? <ImportPanel s={v.importSummary} onClose={v.onImportPanelClose} onOpenGantt={v.onOpenGantt} onTryAnother={v.onImportRetry} onAction={v.onImportAction} onScorecard={v.onOpenScorecard} onLogic={v.logicNeeded ? v.onLogicOpen : null} project={this.project} /> : null}
        {v.logic ? <LogicRepair L={v.logic} app={this} /> : null}
        {v.sheetPick ? <SheetPick p={v.sheetPick} onConfirm={v.onSheetConfirm} onCancel={v.onSheetCancel} /> : null}
        {v.sprjLogin ? <SprjLogin p={v.sprjLogin} onLogin={v.onSprjLogin} onCancel={v.onSprjLoginCancel} /> : null}
        {v.importPreview && this.state.tab !== 'home' ? <ImportPreview p={v.importPreview} onPick={v.onPreviewPick} onRemap={v.onPreviewRemap} onConfirm={v.onPreviewConfirm} onCancel={v.onPreviewCancel} /> : null}
        <Header v={v} pv={pv} app={this} />
        {v.spider && v.spider.stale ? <SpiderStale s={v.spider} /> : null}
        {calcState.get().failed ? <div role="status" className="calc-stale" data-testid="calc-stale">{staleNote(calcState.get(), tr)}</div> : null}
        {v.spider && v.spider.p6 && !v.spider.p6.checked ? <P6Unchecked s={v.spider} /> : null}
        {v.spider && v.spider.level && v.spider.level.dragJob ? <SpiderDragBar job={v.spider.level.dragJob} /> : null}
        <ShellBar app={this} v={v} />
        <WorkflowBar app={this} v={v} />
        {v.kpiVisible ? <KpiStrip v={v} /> : null}
        <QuickAccess app={this} v={v} />
        <React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}>{/* the status bar shows with the window layer (one ready signal) */}
        <WindowHost app={this} v={v}>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <LazyBody key={this.state.tab} name={tr('shell.this_screen')}>{/* one screen's crash stays in this area: the header, the ribbon and the other tabs keep working */}
          <React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}>
          {this.state.tab === 'home' ? <HomeTab app={this} v={v} /> : null}
          {this.state.tab === 'projects' && pv ? <AnalysisShell ctx={this.analysisCtx(v)} home={<ProjectsHome pv={pv} />} /> : null}
          {ANALYSIS_TABS.includes(this.state.tab) ? <AnalysisShell ctx={this.analysisCtx(v)} noStrip={generateActive(this.state)} /> : null}
          {this.state.tab === 'contract' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F189Window api={this.wsApi()} props={{ page: true }} /></div> : null}
          {this.state.tab === 'planlab' ? <F90Window api={this.wsApi()} /> : null}
          {this.state.tab === 'benchmark' ? <F212Window api={this.wsApi()} /> : null}
          {this.state.tab === 'addins' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F171Window api={this.wsApi()} props={{ page: true }} /></div> : null}
          {this.state.tab === 'community' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F174Window api={this.wsApi()} props={{}} /></div> : null}
          {this.state.tab === 'teamchat' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><TeamChatWindow /></div> : null}
          {this.state.tab === 'tutorials' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F201Window api={this.wsApi()} props={{ page: true }} /></div> : null}
          {this.state.tab === 'notfound' ? <NotFound name={this.state.notFound} tabs={[...v.mainTabs, ...v.labTabs]} /> : null}
          {v.simVisible ? <SimulateTab v={v} /> : null}
          {v.agentVisible ? <AgentTab v={v} app={this} /> : null}
          {v.modelsVisible || this.state.tab === 'settings' ? <SettingsTab v={v} app={this} /> : null}{/* #tab=models: Settings on AI Provider Accounts */}
          {v.teamVisible ? <TeamTab v={v} /> : null}
          {v.howVisible ? <HowTab v={v} /> : null}
          {v.ganttVisible ? (() => { const pn = this.panesNow(); return (
            <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>{pn.left ? <div style={{ flex: '1 1 68%', minWidth: 0, overflow: 'hidden', position: 'relative' }}><button type="button" className="pane-x" data-testid="pane-close-left" title="Close grid + Gantt" aria-label="Close grid + Gantt" onClick={() => this.panesSet('left', false)}>×</button><GanttTab v={v} ctx={this.analysisCtx(v)} app={this} /></div> : <button type="button" className="rail-stub" data-testid="pane-open-left" title="Open grid + Gantt" onClick={() => this.panesSet('left', true)} style={{ width: 28, flex: 'none' }}><span>›</span><span className="rail-stub-lbl">GANTT</span></button>}</div>); })() : null}
          {v.dragVisible ? <DragLabTab v={v} /> : null}
          {v.dataVisible ? <DataTab v={v} ctx={this.analysisCtx(v)} app={this} /> : null}
          {v.validVisible ? <ValidationTab v={v} ctx={this.analysisCtx(v)} /> : null}
          {v.dashVisible ? <DashboardTab v={v} /> : null}
          </React.Suspense></LazyBody>
          {this.state.tab === 'settings' || this.state.tab === 'models' ? null : <React.Suspense fallback={null}><AgentDrawer v={v} app={this} pa={{ store: this.modelStore, provider: activeProvider(this.state.agent.model), ready: !!this.state.agent.model.on && providerReady(activeProvider(this.state.agent.model)), readOnly: this.gtIsViewer(), openScreen: (id, p) => this.wsOpen(id, p) }} /></React.Suspense>}{/* Settings is a full page: no Skedy button over it (CH07) */}
          <React.Suspense fallback={null}><HelpHost tab={this.state.tab} /></React.Suspense>
          <UpdatesTour />
          <PlannerOnboardingHost app={this} />
          <GlossaryDrawer app={this} />
          <LearnLessonHost app={this} />
          <React.Suspense fallback={null}><UpdatePopup app={this} /></React.Suspense>
        </div></WindowHost>
        {v.simVisible ? <Footer v={v} /> : null}
        <StatusBar app={this} v={v} />
        </React.Suspense>
        {pv ? <ProjectsDialogs pv={pv} /> : null}
        <PhoneShell app={this} />
        {this.state.xerDlg ? <ExportP6Dialog {...this.state.xerDlg} onSelect={this.xerSelect} onFormat={this.xerFormat} onCheck={this.xerRoundTrip} onCancel={() => this.setState({ xerDlg: null })} onExport={this.xerDownload} /> : null}
      </div>
    );
  }
}
