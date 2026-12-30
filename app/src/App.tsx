import { buildDragLabVals } from './views/dragLabVals.ts';
import React, { Component, createRef } from 'react';
import * as Engine from './engine/engine.js';
import { engineApi } from './engine/engineApi.js';
import { trendSelfTests } from './analysis/forensics/selftest.ts';
import * as ARCL from './engine/arcl.ts';
import { readModelConfig, activeProvider, providerReady, openModelStore, browserStore } from './agent/models.js';
import { readLiveTrainOn } from './agent/trainMeta.ts';
import { createSessions } from './agent/sessions.ts';
import { PRESETS, fillPreset } from './agent/presets.ts';
import { createLessons, chipNodeIds } from './agent/brain.ts';
import Header from './views/Header.tsx';
import PhoneShell from './workspace/phone/PhoneShell.tsx'; // phone shell below 600 px (html[data-phone]); desktop renders as before
import NotFound from './views/NotFound.tsx';
import { SettingsTab, AgentTab, AgentDrawer, TeamTab, SimulateTab, HowTab, DragLabTab, DataTab, ValidationTab, DashboardTab, ProjectsHome } from './views/tabs.lazy.ts'; // T-08-11: lazy per tab (perf.config.mjs)
const F90Window = React.lazy(() => import('./workspace/windows/F90Window.tsx'));
const F212Window = React.lazy(() => import('./workspace/windows/F212Window.tsx'));
const F189Window = React.lazy(() => import('./workspace/windows/F189Window.tsx')); // Contract tab (docs/requirements/contract-tab.prd.md)
const F171Window = React.lazy(() => import('./workspace/windows/F171Window.tsx')); // CPA CP01: the Add-ins tab's page is the Store
const F201Window = React.lazy(() => import('./workspace/windows/F201Window.tsx')); // F201: the Tutorials tab
const F174Window = React.lazy(() => import('./workspace/windows/F174Window.tsx')); // CPA CP06: the Community tab // PlanLab parity tab (F90), lazy like the other tabs
const TeamChatWindow = React.lazy(() => import('./workspace/windows/TeamChatWindow.tsx')); // ADR 0010: the Teams group's empty page
const MobileDigest = React.lazy(() => import('./views/MobileDigest.tsx')); // FEAT-10 /#tab=mobile
const loadHome = () => import('./views/HomeTab.tsx');
const HomeTab = React.lazy(loadHome); // Home tab (docs/requirements/home-tab.prd.md), the first screen
import KpiStrip from './views/KpiStrip.tsx';
const GanttTab = React.lazy(() => import('./views/GanttTab.jsx')); // the Gantt is not the first screen (Home is): its own chunk like the other tabs
import Footer from './views/Footer.tsx';

import { Skeleton } from './design/ui/index.jsx';
import { SpiderStale, SpiderDragBar, P6Unchecked } from './views/SpiderBits.tsx';
const HelpHost = React.lazy(() => import('./help/HelpHost.tsx')); // bundle plan step 4: the help overlay is its own chunk
const UpdatePopup = React.lazy(() => import('./views/settings/UpdatePopup.tsx')); // CH14: update available pop-up (desktop app) and the web Reload banner
import UpdatesTour from './onboarding/UpdatesTour.tsx';
import PlannerOnboardingHost from './onboarding/PlannerOnboardingHost.tsx';
import GlossaryDrawer from './help/GlossaryDrawer.tsx';
import LearnLessonHost from './learn/LearnLessonHost.tsx';
import { openHelp } from './help/open.js';
import ImportPanel from './views/ImportPanel.tsx';
import LogicRepair from './views/LogicRepair.tsx';
import logicActions from './state/logicRepair.ts';
import SheetPick from './views/SheetPick.tsx';
import SprjLogin from './views/SprjLogin.tsx';
import ImportPreview from './views/ImportPreview.tsx';
import ExportP6Dialog from './views/ExportP6Dialog.tsx';
import { ProjectsDialogs } from './projects/ProjectsTab.tsx';
import AnalysisShell from './views/analysis/Shell.tsx';
import { LazyBody } from './workspace/shell/LazyBody.tsx';
import { ANALYSIS_TABS } from './analysis/context.ts';
import { MAIN_TABS, LAB_TABS } from './workspace/logic/headerNav.js';
import { generateActive } from './workspace/logic/ribbon.ts';
import { calcState, staleNote } from './workspace/logic/calcState.ts';
import { tabLabelKey } from './ids.ts';
import { visibleTab, checksName } from './workspace/logic/tenantConfig.ts';
import { chooseStorage } from './projects/remoteStorage.ts';
import { openPlanApi } from './projects/planApi.ts';
import { bindLayoutSync } from './workspace/logic/layoutPrefsSync.js';
import { analysisDates } from './analysis/parity/api.ts';
import { fmtDate as fmtMoment } from './analysis/parity/units.ts';
import { baseOf as tcBaseOf, useRecordStore, activeCrash, shiftDay, idxDate as tcDate, k as tcK } from './analysis/timecost/model.ts';
import { createStore } from './projects/store.ts';
import { startMode, resumeChoice } from './workspace/logic/startOpen.ts';
import { decodeView } from './workspace/logic/viewState.ts';
import { resolveBootTarget, getTabIsolationStore } from './workspace/logic/tabIsolation.ts';
import { STORAGE_KEYS } from './ids.ts';
import { tr, onLocale } from './i18n/index.ts';
import { parseNum, fmtDay } from './i18n/format.ts';
import { dataCrashError as crashError } from './crash/validate.ts';
import { parsePredText, describeLinks } from './util/preds.ts';
import { pickNextAction } from './util/shell.ts';
import { actFinishDay, actStartDay } from './util/finishDay.js';
import { projectBac, moneyFull, spiderKpiUnits, calcHelp } from './util/projFmt.ts';
import { spiderContractValue } from './analysis/gantt/spiderPanes.ts';
import { normalizeSettings } from './analysis/gantt/settings.js';
import { demoEntry, openDemoProject } from './projects/demo.ts';
import { S, TW_DEFAULTS, readUpdates, contractError, DS_LABEL } from './state/shared.ts';
import * as updateEffects from './state/didUpdate.ts'; // not a mixin group: the named effects of componentDidUpdate
import { mixin } from './state/mixin.ts';
import { validViewActions } from './state/validView.ts';
import { ganttViewActions } from './state/ganttView.js';
import { ganttLayoutActions } from './state/ganttLayouts.ts';
import { ioActions } from './state/io.js';
import { projectActions } from './state/projects.js';
import { scheduleActions } from './state/schedule.ts';
import { dataTabActions } from './state/dataTab.ts';
import { dragLabActions } from './state/dragLab.ts';
import { howActions } from './state/how.ts';
import { scenarioActions } from './state/scenarios.ts';
import { agentActions } from './state/agent.ts';
import { agentChatActions } from './state/agentChat.ts';
import { bridgeSettingsOpen } from './views/settings/open.ts';
import { settingsActions } from './state/settings.ts';
import { dashboardActions } from './state/dashboard.ts';
import { spiderActions } from './state/spider.ts';
import { workspaceActions } from './state/workspace.ts';
import { historyActions } from './state/history.ts';
import DraftRecovery from './workspace/quick/DraftRecovery.tsx';
import { viewUrlActions } from './state/viewUrl.ts';
import { teamActions } from './state/team.ts';
import { wsWindowActions, wsInitial } from './state/wsWindows.ts';
import { simpleActions, simpleBoot, simpleSampleBoot } from './state/simple.ts';
const SimpleReal = React.lazy(() => import('./views/simple/e/SimpleReal.tsx')); // Simple mode on a project: board E with the project's own cards, Skedy's chat and Run (stage 2); Full stays this file's render
const SimpleSample = React.lazy(() => import('./views/simple/e/SimpleSample.tsx'));
const WindowHost = React.lazy(() => import('./workspace/WindowHost.jsx')); // bundle plan step 4: the window layer, rail and panels are their own chunk
import { StatusBar } from './workspace/ShellChrome.jsx';
import ShellBar from './workspace/shell/ShellBar.tsx';
import WorkflowBar from './workspace/shell/WorkflowBar.tsx';
import { ganttEditActions } from './state/ganttEdit.ts';
import { ganttMotionActions } from './state/ganttMotion.ts';
import { reportFailure, bestEffort } from './util/safe.ts';
import { signalsActions } from './state/signalsView.ts';
import { whyActions } from './state/whyView.ts';
import QuickAccess from './workspace/quick/QuickAccess.jsx';
import GanttSplitOverlay from './views/gantt/GanttSplitOverlay.tsx';
import { p6DatesActions } from './state/p6Dates.ts';
import { scriptHookActions } from './state/scriptHookActions.ts'; // wave D (help-wave-D)
import { setContextSource } from './chat/runs.ts';
import { chatContext } from './chat/digest.ts';


export interface AppProps {}

export interface AppState {
  ready: boolean;
  tab: string;
  datasetKey: string;
  objective: string;
  sub: Record<string, any>;
  an: Record<string, any>;
  display: string;
  anim: { phase: string; playing: boolean; speed: number; cursor: number };
  convRev: number;
  tour: number;
  selection: string | null;
  editRev: number;
  dragLab: { sample: string; mode: string; zeroed: string | null; results: Record<string, any> };
  crash: { actId: string | null; cut: number };
  tests: any[] | null;
  bench: { j30: any; j120: any };
  benchRun: Record<string, any>;
  j120MapReady: boolean;
  j120PickKey: string;
  gantt: { zoom: string; links: any; view?: string; [key: string]: any };
  draft: any;
  draftErrors: any[];
  lastMove: any;
  customName: string | null;
  customKind: string | null;
  importError: string;
  startDate: string;
  importSummary: any;
  importPanel: boolean;
  dropOver: boolean;
  exportOpen: boolean;
  xerDlg: any;
  how: { stage: number; step: number };
  howTwice: any;
  howReplay: any;
  tweaks: Record<string, any>;
  twOpen: boolean;
  menu: string | null;
  agent: Record<string, any>;
  updates: any;
  dcma: any;
  dcmaOpen: any;
  projRows: any[];
  projUi: Record<string, any>;
  simple: Record<string, any>;
  ws: Record<string, any>;
  [key: string]: any;
}

export type AppRenderVals = any;

export default class App extends Component<AppProps, AppState> {
  [key: string]: any;
  _mixins = mixin(this, ioActions, projectActions, scheduleActions, dataTabActions, dragLabActions, howActions, scenarioActions, agentActions, agentChatActions, settingsActions, dashboardActions, spiderActions, workspaceActions, wsWindowActions, ganttEditActions, ganttMotionActions, signalsActions, whyActions, ganttViewActions, ganttLayoutActions, validViewActions, logicActions, historyActions, viewUrlActions, teamActions, p6DatesActions, scriptHookActions, simpleActions); // state/*.js method groups, bound per instance like arrow fields
  state: AppState = {
    ready: false, tab: 'home', datasetKey: 'construction', objective: 'time',
    sub: {}, an: {}, // analysis areas: remembered sub-tab per main tab, per-area state bags (analysis/context.ts)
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
  smFileRef = createRef<HTMLInputElement>();
  componentDidMount() {
    this._unSettings = bridgeSettingsOpen(this);
    this._unLoc = onLocale(() => this.forceUpdate()); // T-17-01: a language change re-renders every tab, no reload
    this._unCalc = calcState.subscribe(() => { const f = !!calcState.get().failed; if (f !== !!this._calcStale) { this._calcStale = f; this.forceUpdate(); } }); // review stale-KPI: an abort or the next good run flips the marker
    if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined') (window as any).__wsApp = this; // UI tests' handle (dev only), set before the lazy window layer arrives
    setContextSource((q: any) => chatContext(this, q)); // WF-T05: server-model and Compare turns carry the open schedule's facts (chat/digest.js)
    this.E = Engine;
    this.engineApi = engineApi;
    const store = typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} };
    this.sessions = createSessions(store);
    this.lessons = createLessons(store);
    import('./dashboard/stressLessons.ts').then((m: any) => m.addDashLessons(this.lessons)).catch(bestEffort('dashboard lessons not loaded')); // AUTO-DASH AD-40: the stress-run lessons, once per browser (lazy: keeps the dashboard catalogue out of the first chunk)
    const liveTrainOn = readLiveTrainOn();
    if (liveTrainOn !== this.state.agent.liveTrainOn) {
      this.setState((s: any) => ({ agent: { ...s.agent, liveTrainOn } }));
    }
    // Model store: the dev server keeps keys (modelsetup.mjs); a static build
    // falls back to this browser's localStorage.
    // QA-07: a session-only key lives in sessionStorage (gone when the tab closes)
    const sessionKeys = (() => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return bestEffort('sessionStorage blocked: session keys stay in memory')(e); } })();
    this.modelStore = browserStore(store, globalThis.fetch, sessionKeys as any);
    openModelStore(store, sessionKeys as any).then((ms: any) => {
      this.modelStore = ms;
      this.setState((s: any) => ({ agent: { ...s.agent, model: ms.initial, modelMode: ms.mode } }));
      this.refreshAiUsage();
      const prov = activeProvider(ms.initial);
      if (ms.initial.on && !providerReady(prov)) this.agentModelTest(prov.id);
    });
    // owner 2026-11-09: a person's page opens on a blank, unsaved schedule, never the demo; automation keeps Riverside (startOpen.js)
    const demoSandbox = typeof window !== 'undefined' && !!(window as any).__SOLV_DEMO__;
    const automated = typeof navigator !== 'undefined' && !!navigator.webdriver;
    const sample = startMode({ automated, search: typeof location !== 'undefined' ? location.search : '' }) === 'sample'; // the old start: Riverside, the last session back silently
    const sampleE = simpleSampleBoot();
    if ((sample && !demoSandbox) || sampleE) this.initDataset('construction', true);
    else this.startBlank(true);
    if (sampleE) this.setState({ tab: 'gantt' });
    this.loadUploadedSM();
    this.loadBestFile();
    // Load j120 manifest for the file picker
    fetch('/uploads/j120-manifest.json').then((r: any) => r.ok ? r.json() : null).then((map: any) => {
      if (map && Object.keys(map).length) { this._j120Map = map; this.setState({ j120MapReady: true }); }
    }).catch(bestEffort('j120 manifest: optional, the picker stays empty without it'));
    const fetchText = (n: any) => {
      const emb = typeof window !== 'undefined' && (window as any).__AIRL_EMBED__;
      if (emb && emb.sm && /j12051_2/.test(n)) return Promise.resolve(emb.sm);
      return fetch('/uploads/' + n).then((r: any) => (r.ok ? r.text() : Promise.reject(new Error(n + ' not found'))));
    };
    this.projApi = createStore({ E: Engine, storage: undefined, fetchText }); useRecordStore(this.projApi);
    // Session: a fresh one (under an hour, same day) reopens; an older one is offered in the "Continue from ...?" prompt (views/ResumeAsk.jsx)
    // over the blank schedule; none keeps the start schedule. A ?demo or #project= link opens its own project instead of the prompt.
    const urlView = typeof location !== 'undefined' ? decodeView(location.hash, location.search) : {};
    if (Object.keys(urlView).length) this._bootView = urlView;
    const tabStore = getTabIsolationStore();
    const boot = resolveBootTarget({ urlView, tabState: tabStore.get() });
    const linked = boot.source === 'url';
    const reopen = () => (sampleE ? Promise.resolve() : this.projLoad()).then((rows: any) => {
      if (!rows) return;
      if (boot.source === 'url') return;
      if (boot.source === 'session' && !(demoSandbox && !linked)) {
        const hit = rows.find((p: any) => (boot.projectId != null && p.id === boot.projectId) || (boot.projectCode && p.code === boot.projectCode));
        if (hit) {
          const cid = (boot.cutoffId != null && hit.cutoffs.some((x: any) => x.id === boot.cutoffId))
            ? boot.cutoffId
            : (boot.versionLabel ? (hit.cutoffs.find((x: any) => x.label === boot.versionLabel) || {}).id : null);
          return this.projOpen(hit, cid).then((ok: any) => {
            if (ok && boot.tab && this.state.tab === 'projects') this.setState({ tab: boot.tab });
            return ok;
          });
        }
      }
      const r = resumeChoice(this.projApi.session(), rows, Date.now());
      if (demoSandbox && !linked) { if (r.mode === 'resume' || r.mode === 'ask') { this._demoResume = { project: r.project, cutoffId: r.cutoffId, seen: r.seen }; this.setState((s: any) => ({ editRev: s.editRev + 1 })); } return; }
      if (r.mode === 'resume' || (r.mode === 'ask' && (sample || wantDemo || linked))) return this.projResume(r.project, r.cutoffId);
      if (r.mode === 'ask') this.setState({ resumeAsk: { project: r.project, cutoffId: r.cutoffId, seen: r.seen } });
    });
    this._onStorage = (ev: any) => {
      if (ev && ev.key === STORAGE_KEYS.projects && this.projLoad) this.projLoad().catch(() => {});
    };
    window.addEventListener('storage', this._onStorage);
    this._touch = () => { if (this.projApi && this.projApi.touchSession && (typeof document === 'undefined' || document.visibilityState === 'hidden')) this.projApi.touchSession(); };
    window.addEventListener('pagehide', this._touch); document.addEventListener('visibilitychange', this._touch);
    // UI-002: a link with #tab=...&sc=... reopens the same view. After the session reopen, not beside it: two concurrent opens of one
    // version raced, and the page came up without what the version had saved (risk ranges, TIA events).
    // landing page "Open the demo project" (?demo): after the session reopen, the demo project opens as the first run
    const wantDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
    // T-10-06: the single file and a signed-out visitor stay on localStorage; signed in, the organisation's storage takes over.
    // A slow server (the VPS over a poor link) keeps the empty browser copy on screen: say so, and say it again if the open fails.
    const slowStore = setTimeout(() => { if (this.toastUndo) this.toastUndo(tr('ws.act.store_slow'), 8000); }, 8000);
    chooseStorage({ embed: demoSandbox || !!(window as any).__AIRL_EMBED__ }).then(async (b: any) => {
      clearTimeout(slowStore);
      document.documentElement.dataset.store = b.mode;
      if (b.failed) reportFailure(this, tr('ws.act.store_failed'), b.reason);
      if (b.mode === 'remote') {
        this.sessions = createSessions(b.storage); bindLayoutSync(b.storage, { preserveMode: this._bootView && this._bootView.mode }); this.setState((s: any) => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, sessionId: s.agent.sessionId && this.sessions.get(s.agent.sessionId) ? s.agent.sessionId : null } }));
        const planApi = await openPlanApi({ org: (b.storage as any).org }).catch(() => null);
        this.projApi = createStore({ E: Engine, fetchText, storage: b.storage, planApi: planApi as any });
        this._draftScope = [(b.storage as any).org, (b as any).user.id].map(encodeURIComponent).join('.');
        useRecordStore(this.projApi);
        const { startLive } = await import('./projects/live.ts');
        this._live = startLive(this as any, b.storage as any);
      } else bindLayoutSync(null);
      await reopen();
      if (wantDemo) {
        await openDemoProject(this);
        const u = new URL(location.href);
        u.searchParams.delete('demo');
        history.replaceState(null, '', u);
      }
      if (!boot.projectCode && !this._custom?.proj) this.histCheckRecovery();
    }).catch((e: any) => reportFailure(this, tr('ws.act.failed_reopen'), e)).finally(() => {
      this.viewUrlOnStorageReady();
      this.viewUrlStart();
    });
    window.addEventListener('keydown', this.onProjEsc);
  }
  componentWillUnmount() { this._unSettings?.(); setContextSource(null); if (this._unLoc) this._unLoc(); if (this._unCalc) this._unCalc(); this.viewUrlStop(); clearInterval(this._playH); this.stopLoop(); window.removeEventListener('keydown', this.onProjEsc); if (this._onStorage) window.removeEventListener('storage', this._onStorage); if (this._touch) { window.removeEventListener('pagehide', this._touch); document.removeEventListener('visibilitychange', this._touch); } }
  /** Hosted: the organisation's model requests against its limit (T-12-02); a no-op elsewhere. */
  refreshAiUsage() {
    if (this.modelStore && this.modelStore.usage) this.modelStore.usage().then((aiUsage: any) => this.setState((s: any) => ({ agent: { ...s.agent, aiUsage } }))).catch(bestEffort('AI usage counter: no API in this build'));
  }
  componentDidUpdate(_prevProps: AppProps, prevState: AppState) {
    if (this.state.editRev !== prevState.editRev || this.state.draft !== prevState.draft || this.state.startDate !== prevState.startDate) this.histCheckpoint();
    updateEffects.runDidUpdate(this, prevState); // the named effects of an update, in order (state/didUpdate.ts, CODE-20)
  }
  // A preset is a task: it starts its own chat so the history title carries the preset name.
  startPreset(pr: any, extra?: Record<string, any>) {
    if (this.state.agent.busy) return;
    const { text, refs } = fillPreset(pr, this.project);
    const code = this.agentProjectTag().project;
    this.setState((s: any) => ({ ...extra, agent: { ...s.agent, msgs: [], sessionId: null, preset: pr.label, draft: text, draftRev: s.agent.draftRev + 1, draftRefs: refs, view: 'thread', focus: refs[0] ? chipNodeIds(code, refs)[0] : s.agent.focus } }));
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
  projFileRef = createRef<HTMLInputElement>();

  renderVals(): AppRenderVals {
    const st = this.state;
    const E = this.E;
    const ready = st.ready && !!E;

    // ------- chrome -------
    const closeMenus = { menu: null, exportOpen: false, twOpen: false };
    const toggleMenu = (m: any) => () => this.setState((s: any) => ({ ...closeMenus, menu: s.menu === m ? null : m }));
    const pick = (fn: any) => () => { this.setState(closeMenus); fn(); };
    const importClick = () => this.smFileRef.current && this.smFileRef.current.click();
    const c = this._custom;
    const customLabel = c && c.proj ? '▤ ' + c.proj.code : '⬆ ' + String(st.customName || 'imported').replace(/\.[^.]*$/, '').slice(0, 12) + ' · ' + (st.customKind || 'SM');
    const dsItem = (k: any, label: any) => ({ key: k, label, on: st.datasetKey === k, onClick: pick(() => ready && st.datasetKey !== k && this.initDataset(k, false)) });
    const recent = (st.projRows || []).filter((r: any) => !(c && c.proj && c.proj.id === r.id)).slice(0, 5)
      .map((r: any) => ({ key: 'p' + r.id, label: '▤ ' + r.code + ' · ' + r.name, on: false, onClick: pick(() => this.projRequestOpen(r)) }));
    const openItems = [...(c ? [dsItem('custom', customLabel + (c.proj ? ' · ' + c.proj.label : ''))] : []), ...recent];
    const switchGroups = [
      ...(openItems.length ? [{ key: 'open', label: 'Open & recent', items: openItems }] : []),
      { key: 'demo', label: 'Demos & benchmarks', items: [{ key: 'demo-project', label: '★ ' + (demoEntry()?.name ?? ''), on: false, onClick: pick(() => openDemoProject(this)) }, ...Object.entries(DS_LABEL).map(([k, l]: any) => dsItem(k, l))] },
      { key: 'act', label: 'Actions', items: [
        { key: 'import', label: '⬆ Import file… (.xer .xml .xlsx .sm .json)', onClick: pick(importClick) },
        { key: 'home', label: '▤ Projects home', onClick: pick(() => this.setState({ tab: 'projects', tour: -1 })) },
      ] },
    ];
    const objChips = [['time', 'Time'], ['cost', 'Cost']].map(([k, label]: any) => ({
      key: k, label, on: st.objective === k, disabled: k === 'cost' && !!(this.project && this.project.domain), // ARCL (surgery/mfg) is time-objective only
      onClick: () => this.setState({ objective: k }),
    }));
    const tabItem = (k: any) => ({ key: k, label: tr(tabLabelKey(k)), on: st.tab === k, onClick: () => this.setState({ ...closeMenus, tab: k, tour: k === 'sim' ? st.tour : (st.tour >= 0 ? -1 : st.tour) }) });
    const tenant = this.tenantCfg();
    const labTabs = LAB_TABS.filter((k: any) => visibleTab(tenant, k)).map(tabItem);
    const labCur = labTabs.find((t: any) => t.on);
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
      mainTabs: MAIN_TABS.filter((k: any) => visibleTab(tenant, k)).map((k: any) => (k === 'assurance' ? { ...tabItem(k), label: checksName(tenant, tr(tabLabelKey(k))) } : tabItem(k))),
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
    const goTimecost = () => this.setState((s: any) => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' } }));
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
    const act = (k: any, label: any, onClick: any) => (next === k ? { label, onClick } : null);
    // F01 task 8: an imported P6 file whose parity passed shows the P6-parity CPM finish (to the minute)
    // on the baseline; any other file keeps the engine dates and says why
    const xerSrc = p.key === 'custom' && this._custom ? this._custom.xer : null;
    const an = xerSrc && dd.kind === 'cpm' && !dd.crashed ? analysisDates({ project: p, source: { xer: xerSrc }, startDate: st.startDate, an: st.an }) : null;
    const anFinish = an && an.parity.state === 'passed' && an.finish != null ? an.finish : null;
    const mf = (x: any) => moneyFull(x, p.currency || '£'), contract = p.spiderSource ? this.memo('contract', [p.spiderSource], () => spiderContractValue(p)) : 0;
    const kpis = [
      { key: 'dur', label: tr('ws.kpi.dur'), value: String(spanShown), unit, sub: isCon ? tr('ws.kpi.elapsed_weeks', { n: kRes.makespan, w: Math.ceil(kRes.makespan / 7) }) : tr('ws.kpi.elapsed_days'), color: 'var(--text)', onClick: toGantt },
      { key: 'cost', label: tr('fmt.bac'), value: this.fmtMoney(this.memo('bac', [p, p.activities, p.resources, p.spiderSource], () => projectBac(p))), unit: '', sub: tr(p.spiderSource ? 'fmt.bac_sub_sp' : 'fmt.bac_sub_day'), // B5: the budget the grid totals; the engine's schedule cost goes in the tooltip
        tip: tr('fmt.bac_more', { total: mf(costs.total), rate: mf(p.dayCost || 0), wd: (kd.res || this.baseline).makespanWd, time: mf(costs.timeCost), idle: mf(costs.idleCost), lds: mf(costs.penalty) }) + (contract > 0 ? ' ' + tr('fmt.contract', { v: mf(contract) }) : ''), color: st.objective === 'cost' ? '#C2410C' : '#171717', onClick: () => this.setState({ tab: 'data', tour: -1 }) },
      { key: 'over', label: tr('ws.kpi.over'), value: String(overN), unit: '', sub: overN ? tr('ws.kpi.not_executable') : tr('ws.kpi.within_capacity'), tip: tr('fmt.over_tip'), color: overN ? '#C2410C' : '#2F6B4F', onClick: () => this.setState((s: any) => ({ tab: 'gantt', tour: -1, gantt: { ...(s.gantt || {}), view: 'res' } })), action: act('level', tr('ws.kpi.level_now'), () => (this.spiderOn() ? this.spiderLevelRun({}) : this.runLevel(st.tab === 'sim'))) },
      { key: 'cpm', label: tr('ws.kpi.cpm'), value: (delta >= 0 ? '+' : '−') + Math.abs(delta), unit: unit, sub: tr('ws.kpi.ignores_crews', { n: baseSpan + unit }), color: delta > 0 ? 'var(--bad-ink)' : 'var(--ok-ink)', onClick: () => this.setState({ tab: 'sim', tour: -1 }), action: act('optimize', tr('ws.kpi.optimize'), () => this.runOptimize()) },
      { key: 'finish', label: tr('ws.kpi.finish'), value: anFinish != null ? fmtMoment(anFinish, ((st.an || {}).parity || {}).display || 'h:mm', { year4: true }) : this.fmtDate(Engine.finishDayOf(kd.makespan)), unit: '',
        sub: anFinish != null ? 'P6-parity CPM · minute calendars' : an ? 'engine dates · P6 parity ' + an.parity.state + (an.parity.reason ? ': ' + an.parity.reason : an.parity.mismatches ? ' (' + an.parity.mismatches + ' mismatches)' : '')
          : blVar == null ? 'start ' + this.fmtDate(0) + ' · ' + kd.makespan + ' elapsed d' : (blVar > 0 ? '+' : blVar < 0 ? '−' : '±') + Math.abs(blVar) + ' ' + unit + ' vs baseline',
        subColor: blVar == null ? null : blVar <= 0 ? '#2F6B4F' : blVar <= 7 ? '#C88A2D' : '#C2410C',
        color: 'var(--text)', onClick: toGantt,
        action: act('accelerate', tr('ws.kpi.accelerate'), () => this.startPreset(PRESETS.find((x: any) => x.id === 'accelerate'), { tab: 'agent', tour: -1 })) },
    ];
    if (crash) kpis.push({ key: 'crash', label: crash.name ? 'Crash scenario' : 'Crashed finish', value: tcDate(crash.day0, crash.now.end, { finish: true, time: false }), unit: '',
      sub: '−' + crash.saved + ' wd · crash cost ' + tcK(crash.now.added) + (crash.now.total != null ? ' · total ' + tcK(crash.now.total) : ''), color: 'var(--bad-ink)', onClick: goTimecost });
    if (sdv) { this.spiderKpiPatch(kpis, sdv); spiderKpiUnits(kpis, sdv, normalizeSettings(st.gantt || {}).floatUnit); } // B4: DUR / Δ CPM in the Gantt unit
    else this.p6KpiPatch(kpis, anFinish != null ? anFinish : this.startUTC() + Engine.finishDayOf(kd.makespan) * 86400000, anFinish != null); // FEAT-04: the P6 finish next to the engine finish
    this._finishKpi = kpis.find((k: any) => k.key === 'finish'); // audit v2 B2: the one finish text the Dashboard tile and the Gantt project row show (signalsView.js, ganttView.js)
    const stageAt = phase === 'placing' || dd.kind === 'cpm' ? 0 : phase === 'done' ? 2 : 1;
    const stages = ['CPM', tr('ws.kpi.stage_leveled'), tr('ws.kpi.stage_optimized')].map((label: any, i: any) => ({ key: 's' + i, label, on: i === stageAt, done: i < stageAt }));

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
    const simA = this.simActs(), posOf = new Map(); if (simA.length) orderShown.forEach((id: any, i: any) => posOf.set(id, i)); // IMP-007: no rail rows, no position map
    const delayedBy = new Map();
    const evSrc = (phase === 'searching' && this._opt) ? this._opt.cur.res.events : (this.leveled ? this.leveled.events : null);
    if (evSrc) for (const e of evSrc) if (e.delayed > 0) delayedBy.set(e.id, e.delayed);
    const flash = st.lastMove && Date.now() - st.lastMove.t < 900 ? st.lastMove : null;
    const prioRows = simA.map((a: any) => {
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
    let convCurPath = '', convBestPath = '', convYTicks: any[] = [], convDot: any = null;
    if (conv.length > 1) {
      const vs = conv.flatMap((c: any) => [c.v, c.b]);
      let lo = Math.min(...vs), hi = Math.max(...vs);
      if (hi - lo < 4) { hi += 2; lo -= 2; }
      const X = (i: any) => x0 + (i / Math.max(1, conv.length - 1)) * (cw - 4);
      const Y = (v: any) => 8 + (1 - (v - lo) / (hi - lo)) * (chh - 16);
      convCurPath = conv.map((c: any, i: any) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(c.v).toFixed(1)).join('');
      convBestPath = conv.map((c: any, i: any) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(c.b).toFixed(1)).join('');
      const mid = (lo + hi) / 2;
      const fmtY = (v: any) => st.objective === 'cost' ? this.fmtMoney(v) : Math.round(v) + unit;
      convYTicks = [{ key: 'hi', y: Y(hi), label: fmtY(hi) }, { key: 'mid', y: Y(mid), label: fmtY(mid) }, { key: 'lo', y: Y(lo), label: fmtY(lo) }];
      const lastC = conv[conv.length - 1];
      convDot = { x: X(conv.length - 1), y: Y(lastC.b) };
    }
    const bestVal = this._opt ? (st.objective === 'cost' ? this.fmtMoney(this._opt.best.score) : this.span(this._opt.best.res) + unit) : (this.leveled ? this.span(this.leveled) + unit : '—');

    // ------- reference comparison (j12051_2) -------
    const isRefInst = st.datasetKey === 'custom' && /j12051_2/i.test(String(st.customName || ''));
    let refCmpRows: any[] = [], refCmpNote = '';
    if (isRefInst) {
      const engDays = phase === 'searching' ? (this._optBestSpan ?? null) : (this.leveled && this.leveled.ok ? this.leveled.makespan : null);
      const row = (name: any, days: any, w: any, color: any) => ({ key: name, name, w, color, value: days + ' d · ' + this.fmtDate(days) });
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
    const speedChips = [[1, '1×'], [4, '4×'], [16, '16×']].map(([v, label]: any) => ({
      key: label, label, on: st.anim.speed === v, onClick: () => this.setState({ anim: { ...st.anim, speed: v } }),
      style: S({ fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: st.anim.speed === v ? '#171717' : 'transparent', color: st.anim.speed === v ? '#F2F2F2' : '#636363' }),
    }));
    const progressPct = phase === 'placing' ? (st.anim.cursor / Math.max(1, (this.levelEvents || []).length)) * 100
      : phase === 'searching' ? ((this._opt ? this._opt.iter : 0) / this._optTarget) * 100
      : phase === 'done' ? 100 : 0;
    const phaseText = phase === 'placing' ? `Placing ${st.anim.cursor}/${(this.levelEvents || []).length}${dd.current ? ' — ' + (p.activities.find((a: any) => a.id === dd.current.id) || {}).name + (dd.current.delayed > 0 ? ' (pushed +' + dd.current.delayed + 'd by resources)' : '') : ''}`
      : phase === 'searching' ? (this._opt && this._opt.fast
        ? `Evolving orderings · eval ${this._opt.iter}/${this._optTarget} · gen ${this._opt.gen} · best ${bestVal}`
        : `Annealing orderings · iter ${this._opt ? this._opt.iter : 0}/${this._optTarget} · T=${this._opt ? this._opt.T.toFixed(2) : ''} · best ${bestVal}`)
      : phase === 'done' ? `Search complete — best ${bestVal}. Priority order updated; drag table refreshed.`
      : dd.kind === 'cpm' ? 'Baseline CPM shown. “Level · SolvaLevel (AIRL)” runs the placement loop; “Optimize” searches orderings.'
      : 'Leveled schedule shown. Optimize to search orderings, or open the Drag Lab.';

    // ------- selection -------
    const selA = st.selection ? this.actMap().get(st.selection) : null;
    let selRows: any[] = [], selName = '';
    if (selA) {
      const b = this.baseline;
      selName = selA.name;
      const predsStr = selA.preds.map((x: any) => x.id + (x.type !== 'FS' ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' + x.lag : x.lag) : '')).join(', ') || '—';
      const reqStr = Object.entries(selA.req || {}).map(([k, v]: any) => v + '×' + k).join(' ') || '—';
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
      ].map((r: any, i: any) => ({ ...r, key: 'sr' + i }));
    }

    const { dls, dlP, dlIsCon, dlSamples, dlModeChips, dlIsDataset, dlUnit, dlG, dlTableSrc, dayCostD, dlRows, dlNotes, crashable, crashA, crashRows, crashNet, crashNetTone, crashRes } = buildDragLabVals(this as any, { p, st, isCon, unit }) as any;
    // ------- data tab -------
    const schedRes = this.leveled && this.leveled.ok ? this.leveled : this.baseline;
    // Spider profile: the dates of the Data tab are the Spider ones (the minute CPM, or the Spider RSC plan when one is levelled)
    const wantData = st.tab === 'data' || st.f203View === 'data';
    const spData = wantData && this.spiderOn() ? this.spiderDisplay(this.leveled && this.leveled.ok ? { kind: 'airl', res: this.leveled } : { kind: 'cpm' }) : null;
    const spDay = (ms: any) => fmtDay(ms);
    const schedName = spData ? (spData.run ? tr('spider.dash_src_rsc') : tr('spider.dash_src_cpm')) : this.leveled && this.leveled.ok ? 'AIRL leveled schedule' : 'CPM baseline';
    const dateOfS = (id: any, act: any) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.S : r.ES); } return schedRes.S[id] === undefined ? '—' : this.fmtDate(actStartDay(act, schedRes.S[id])); };
    const dateOfF = (id: any, act: any) => { const r = spData && spData.a.byCode.get(id); if (r) { const l = spData.run && spData.run.rows.get(id); return spDay(l ? l.F : r.EF); } return schedRes.F[id] === undefined ? '—' : this.fmtDate(actFinishDay(act, schedRes.F[id])); };
    const draft = wantData ? this.ensureDraft() : (st.draft || { resources: [], activities: [], dayCost: 0, deadlineWd: '', penaltyPerDay: 0 });
    const rev = st.editRev + ':' + st.datasetKey + ':' + (this._loadRev || 0); // another project of the same kind must remount every input
    const dEditable = p.activities.length <= 40;
    const nRes = p.resources.length;
    const dProjFields = [
      { key: rev + ':dc', label: tr('data.indirect_rate', { unit }), value: draft.dayCost, onBlur: (e: any) => this.setDraft((d: any) => d.dayCost = e.target.value) },
      { key: rev + ':dl', label: 'Deadline (working days)', value: draft.deadlineWd, onBlur: (e: any) => this.setDraft((d: any) => d.deadlineWd = e.target.value) },
      { key: rev + ':pp', label: 'Delay penalty /' + unit, value: draft.penaltyPerDay, onBlur: (e: any) => this.setDraft((d: any) => d.penaltyPerDay = e.target.value) },
    ];
    const dRes = draft.resources.map((r: any, i: any) => ({
      key: rev + ':r' + r.id, capKey: rev + ':rc' + r.id, rateKey: rev + ':rr' + r.id,
      name: r.name, cap: r.cap, rate: r.rate, color: r.color,
      onCap: (e: any) => this.setDraft((d: any) => d.resources[i].cap = e.target.value),
      onRate: (e: any) => this.setDraft((d: any) => d.resources[i].rate = e.target.value),
    }));
    const draftIds = new Set(draft.activities.map((a: any) => a.id));
    const predCheck = (a: any) => parsePredText(a.preds, a.id, draftIds, this.predPrefix());
    const dActs = dEditable ? draft.activities.map((a: any, i: any) => ({
      id: a.id,
      ...(({ links, errors }: any) => ({ predErr: errors.join('; '), predTip: describeLinks(links) }))(predCheck(a)),
      nameKey: rev + ':n' + a.id, durKey: rev + ':d' + a.id, calKey: rev + ':c' + a.id, predsKey: rev + ':p' + a.id,
      name: a.name, dur: a.dur, cal: a.cal, preds: a.preds,
      sd: dateOfS(a.id, p.activities.find((x: any) => x.id === a.id)), fd: dateOfF(a.id, p.activities.find((x: any) => x.id === a.id) || { dur: 0 }),
      onName: (e: any) => this.setDraft((d: any) => d.activities[i].name = e.target.value),
      onDur: (e: any) => this.setDraft((d: any) => d.activities[i].dur = e.target.value),
      onCal: (e: any) => this.setDraft((d: any) => d.activities[i].cal = e.target.value), calOpts: Object.entries(p.calendars).filter(([k]: any) => k !== 'wd5' && k !== 'all7').map(([k, c]: any) => ({ id: k, name: c.name || k })),
      onPreds: (e: any) => this.setDraft((d: any) => d.activities[i].preds = e.target.value),
      contract: !!a.contract, contractDate: a.contractDate || '', contractKey: rev + ':k' + a.id,
      contractErr: contractError(a, Math.max(0, Math.round(parseNum(a.dur) || 0))),
      onContract: (e: any) => this.setDraft((d: any) => d.activities[i].contract = e.target.checked),
      onContractDate: (e: any) => this.setDraft((d: any) => d.activities[i].contractDate = e.target.value),
      crashCut: a.crashCut ?? '', crashCost: a.crashCost ?? '', crashKey: rev + ':x' + a.id,
      crashErr: crashError(a, Math.max(0, Math.round(parseNum(a.dur) || 0))),
      onCrashCut: (e: any) => this.setDraft((d: any) => d.activities[i].crashCut = e.target.value.trim()),
      onCrashCost: (e: any) => this.setDraft((d: any) => d.activities[i].crashCost = e.target.value.trim()),
      reqCells: p.resources.map((r: any) => ({
        key: rev + ':q' + a.id + r.id, rid: r.id, val: a.req[r.id] || '',
        onBlur: (e: any) => this.setDraft((d: any) => d.activities[i].req[r.id] = e.target.value),
      })),
    })) : [];
    const dActsRo = !dEditable ? p.activities.slice(0, 130).map((a: any) => ({
      id: a.id, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal,
      sd: dateOfS(a.id, a), fd: dateOfF(a.id, a), contractDate: a.contract ? (a.contractDate || '') : '',
      crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '',
      preds: a.preds.map((x: any) => x.id).join(','), req: Object.entries(a.req || {}).map(([k, v]: any) => v + '×' + k).join(' ') || '—',
    })) : [];

    const { audit, auditOverN, dcmaF, onExportHealthCsv, onExportHealthReport, passN, tests, vAuditRows, vBenches, vChangeStats, vChanges, vDcmaColor, vDcmaRows, vDcmaScore, vDcmaSet, vDcmaSummary, vGuards, vJ120Picker, vLoop, vMethod, vSpiderCmp, vTests } = this.validVals({ E, p, st });

    const { gtv } = this.ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit, sdv });

    return {
      // chrome
      ...chrome, kpis, playChip: playback ? { label: (playback.playing ? '▶ ' : '⏸ ') + 'Playback ' + playback.date, onClick: goTimecost } : null, stages, kpiVisible: !['home', 'projects', 'how', 'valid', 'models', 'settings', 'team', 'planlab', 'benchmark', 'contract', 'addins', 'community', 'tutorials', 'teamchat', ...ANALYSIS_TABS].includes(st.tab), statusText, statusBg, statusColor, refChip, domainBadge,
      onScenSetBaseline: this.setChangeBaselineNow,
      startDate: st.startDate, startLabel: this.fmtDate(0), onStartDate: (e: any) => this.setState({ startDate: e.target.value || '2024-07-15' }),
      smFileRef: this.smFileRef, importError: st.importError || '', onImportFile: this.onImportFile, onExportCSV: this.onExportCSV, onExportXER: this.onExportXER,
      exportItems: this.exportMenuItems().map((it: any) => ({ ...it, onClick: () => { this.setState({ exportOpen: false }); it.onClick(); } })), exportOpen: !!st.exportOpen, onExportToggle: () => this.setState((s: any) => ({ exportOpen: !s.exportOpen, twOpen: false, menu: null })),
      onImportClick: () => this.smFileRef.current && this.smFileRef.current.click(),
      importSummary: st.importPanel ? st.importSummary : null, importPreview: st.importPreview || null, sheetPick: st.sheetPick || null, onSheetConfirm: this.sheetPickConfirm, onSheetCancel: () => this.setState({ sheetPick: null }), sprjLogin: st.sprjLogin || null, onSprjLogin: this.sprjLoginConfirm, onSprjLoginCancel: () => this.setState({ sprjLogin: null }), onPreviewPick: this.previewPick, onPreviewRemap: this.previewRemap, onPreviewConfirm: this.previewConfirm, onPreviewCancel: () => this.setState({ importPreview: null }), onImportPanelClose: () => this.setState({ importPanel: false }), onOpenGantt: () => this.setState({ tab: 'gantt', menu: null, importPanel: false }), onImportRetry: () => { if (this.smFileRef && this.smFileRef.current) this.smFileRef.current.click(); }, onOpenScorecard: () => this.setState((s: any) => ({ tab: 'assurance', menu: null, importPanel: false, sub: { ...s.sub, assurance: 'scorecard' } })), onImportAction: this.importAction, onLogicOpen: this.logicOpen, logicNeeded: !!(st.importPanel && st.importSummary && st.importSummary.status !== 'error' && this.project && this.logicDetect().needed), logic: st.logic || null, dropOver: !!st.dropOver,
      engineStatus: `engine ok · ${p.activities.length} activities · ${p.resources.length} resources`,
      spider: this.spiderVals(st), spiderParity: st.tab === 'valid' ? this.spiderParityVals() : null, calcStamp: this.calcStamp(), calcHelp: calcHelp(this.calcProfile(), p),
      onLevel: () => this.levelAsync(st.tab === 'sim'), // UX-02: final plan at once; the placement replay plays on Simulate or from the toast
      onOptimize: () => this.runOptimize(),
      optimizeShown: this.tenantCfg().optimize !== false, optimizeLabel: phase === 'searching' ? (st.anim.playing ? tr('ws.kpi.pause_search') : tr('ws.kpi.resume')) : tr('ws.kpi.optimize_btn'),
      onReset: () => this.reset(),
      // CPM | AIRL view once a leveled plan exists; switching keeps edits and the leveled plan.
      viewChips: this.leveled && this.leveled.ok && phase !== 'placing' && phase !== 'searching'
        ? [['cpm', 'CPM'], ['airl', this.spiderRunOf(this.leveled) ? tr('spider.view_rsc') : 'SolvaLevel (AIRL)']].map(([k, label]: any) => ({ key: k, label, on: st.display === k, onClick: () => this.setState({ display: k }) })) : null,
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
      moves: this.log.map((m: any, i: any) => ({ key: 'mv' + i, txt: m.txt, color: m.best ? 'var(--bad-ink)' : m.ok ? 'var(--ok-ink)' : '#A3A3A3', mark: m.best ? '★' : m.ok ? '✓' : '✗' })),
      movesEmpty: this.log.length === 0,
      // selection
      selVisible: !!selA, selId: selA ? selA.id : '', selName, selRows, onSelClose: () => this.setState({ selection: null }),
      // tour
      tourVisible: tourOn, tourStepLabel: (st.tour + 1) + '/5', tourTitle: tstep.title, tourBody: tstep.body,
      tourPrimary: tstep.primary, tourCanBack: st.tour > 0 && st.tour !== 2 && st.tour !== 3,
      tourDots: [0, 1, 2, 3, 4].map((i: any) => ({ key: 'd' + i, bg: i === st.tour ? '#C2410C' : i < st.tour ? '#A3A3A3' : '#2C5247' })),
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
      onDlSample: (k: any) => this.setState({ dragLab: { ...dls, sample: k, zeroed: null, results: {} } }), onDlMode: (k: any) => this.setState({ dragLab: { ...dls, mode: k, results: {}, zeroed: null } }), dlNote: dlNotes[dls.sample],
      dlShowMini: !dlIsDataset,
      dlCaption: dlP.name + (dls.zeroed ? ` — ${dls.zeroed} set to 0, CPM re-solved` : ' — baseline CPM'),
      dlDurLabel: dlG.shown ? 'project: ' + (dlIsCon ? dlG.shown.makespanWd + 'wd / ' + dlG.shown.makespan + 'd elapsed' : dlG.shown.makespan + ' days') : '',
      dlW: dlG.W, dlH: dlG.H, dlHb: dlG.Hb, dlBands: dlG.bands.map((b: any, i: any) => ({ ...b, key: 'b' + i })),
      dlDayStrip: dlG.strip.map((s: any, i: any) => ({ ...s, key: 's' + i })), dlLinks: dlG.links.map((l: any, i: any) => ({ ...l, key: 'l' + i })),
      dlBars: dlG.bars, dlGhostBars: dlG.ghosts.map((g2: any, i: any) => ({ ...g2, key: 'g' + i })),
      dlRows,
      dlTableCaption: dlIsDataset ? `removal-based, ${dls.mode === 'airl' ? 'resource-constrained (AIRL)' : 'logic-only (CPM)'} · sorted by drag${dlTableSrc.error ? ` · ${dlTableSrc.error}` : ''}${dlTableSrc.pending ? ` · computing ${p.activities.length.toLocaleString('en-GB')} rows in the background, the page stays free…` : ''}` : 'per activity: zero it, re-solve, difference = drag',
      onDlRunAll: this.dlRunAll, onDlReset: () => this.setState({ dragLab: { ...dls, zeroed: null, results: {} } }),
      crashOpts: st.tab !== 'drag' ? [] : crashable.map((a: any) => ({ id: a.id, label: `${a.id} ${a.name} · −${a.crash.maxCut}d max @ ${this.fmtMoney(a.crash.costPerDay)}/d` })),
      crashSelId: crashA ? crashA.id : '', onCrashPick: (e: any) => this.setState({ crash: { actId: e.target.value, cut: 1 } }),
      crashMax: crashA ? crashA.crash.maxCut : 1, crashCut: st.crash.cut,
      onCrashCut: (e: any) => this.setState({ crash: { ...st.crash, cut: Number(e.target.value) } }),
      crashRows, crashNet, crashNetTone,
      // data
      dProjFields, dRes, dActs, dActsRo, dEditable, dReadonly: !dEditable,
      dContractHead: tr('data.contract_head'), dContractTip: tr('data.contract_tip'),
      dCrashCutHead: tr('data.crash_cut_head'), dCrashCostHead: tr('data.crash_cost_head'), dCrashTip: tr('data.crash_tip'),
      dResHead: p.resources.map((r: any) => ({ key: r.id, label: r.name || r.id, title: r.name || r.id })),
      dResSpan: nRes,
      dActsCaption: (dEditable ? 'edit cells, then Apply — the engine re-solves everything' : p.activities.length + ' activities') + ' · dates: ' + schedName + ', day 0 = ' + this.fmtDate(0),
      dReadonlyNote: 'This benchmark instance is read-only to keep it a controlled reference. Switch to Riverside Depot to edit freely.',
      dHasErrors: st.draftErrors.length > 0, dErrors: st.draftErrors.map((e2: any, i: any) => ({ ...e2, key: 'e' + i })),
      onApply: this.applyDraft, onRevert: this.revertDraft,
      onCommitProject: (edited: any, label: any) => ({ ...this.wsCommit(edited, label), project: this.project }),
      onUndo: () => this.undo(),
      onAddAct: () => this.setDraft((d: any) => {
        let n = d.activities.length + 1; while (d.activities.some((a: any) => a.id === 'A' + n)) n++;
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
      vDcmaOpen: st.dcmaOpen, onDcmaToggle: (key: any) => this.setState((s: any) => ({ dcmaOpen: s.dcmaOpen === key ? null : key })), onDcmaAct: (id: any) => this.showInGantt([id], id),
      vDcmaScore, onExportHealthReport, onExportHealthCsv,
      vGuards, vLoop, onGuardPick: (id: any) => { this.showInGantt([id], id); this.setState({ selection: id }); },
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
    const settingsOpen = this.state.tab === 'settings' || this.state.tab === 'models';
    const onboarding = settingsOpen ? null : <PlannerOnboardingHost app={this} />;
    const projectExport = this.state.xerDlg ? <ExportP6Dialog {...this.state.xerDlg} onSelect={this.xerSelect} onFormat={this.xerFormat} onCheck={this.xerRoundTrip} onCancel={() => this.setState({ xerDlg: null })} onExport={this.xerDownload} /> : null;
    if (this.state.simple && this.state.simple.on && this.simpleSampleRO()) return <><React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}><SimpleSample app={this as any} v={v} /></React.Suspense>{onboarding}<GlossaryDrawer app={this} /><LearnLessonHost app={this} /></>;
    if (this.state.simple && this.state.simple.on) return <><React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}><SimpleReal app={this as any} v={v} pv={pv} /></React.Suspense><DraftRecovery app={this as any} />{pv ? <ProjectsDialogs pv={pv} /> : null}{projectExport}{onboarding}<GlossaryDrawer app={this} /><LearnLessonHost app={this} /></>;
    return (
      <div className="app-root" data-calc-stale={calcState.get().failed ? '1' : undefined} onDragOver={this.onDragOver} onDragLeave={this.onDragLeave} onDrop={this.onDrop} style={{ height: '100vh', minWidth: 1024, display: 'flex', flexDirection: 'column', overflow: 'clip', background: 'var(--card)', color: 'var(--text)', fontFamily: "var(--font-sans)", position: 'relative' }}>
        {v.dropOver && this.state.tab !== 'home' ? <div className="drop-overlay"><div className="drop-overlay-box">⬆ Drop schedule file<div className="drop-overlay-sub">.xer · P6 / MS Project .xml · Spider .json · .xlsx / .xlsm · .csv · PSPLIB .sm</div></div></div> : null}
        {v.importSummary ? <ImportPanel s={v.importSummary} onClose={v.onImportPanelClose} onOpenGantt={v.onOpenGantt} onTryAnother={v.onImportRetry} onAction={v.onImportAction} onScorecard={v.onOpenScorecard} onLogic={v.logicNeeded ? v.onLogicOpen : null} project={this.project} /> : null}
        {v.logic ? <LogicRepair L={v.logic} app={this as any} /> : null}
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
        <DraftRecovery app={this as any} />
        <React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}>{/* the status bar shows with the window layer (one ready signal) */}
        <WindowHost app={this} v={v}>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <LazyBody key={this.state.tab} name={tr('shell.this_screen')}>{/* one screen's crash stays in this area: the header, the ribbon and the other tabs keep working */}
          <React.Suspense fallback={<div className="ws-loading" data-testid="tab-loading"><Skeleton lines={6} label={tr('shell.tab_loading')} /></div>}>
          {this.state.tab === 'home' ? <HomeTab app={this} v={v} /> : null}
          {this.state.tab === 'projects' && pv ? <AnalysisShell ctx={this.analysisCtx(v)} home={<ProjectsHome pv={pv} />} /> : null}
          {ANALYSIS_TABS.includes(this.state.tab) ? <AnalysisShell ctx={this.analysisCtx(v)} noStrip={generateActive(this.state)} /> : null}
          {this.state.tab === 'contract' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F189Window {...({ api: this.wsApi(), props: { page: true } } as any)} /></div> : null}
          {this.state.tab === 'planlab' ? <F90Window {...({ api: this.wsApi() } as any)} /> : null}
          {this.state.tab === 'benchmark' ? <F212Window {...({ api: this.wsApi() } as any)} /> : null}
          {this.state.tab === 'addins' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F171Window {...({ api: this.wsApi(), props: { page: true } } as any)} /></div> : null}
          {this.state.tab === 'community' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F174Window {...({ api: this.wsApi(), props: {} } as any)} /></div> : null}
          {this.state.tab === 'teamchat' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><TeamChatWindow /></div> : null}
          {this.state.tab === 'tutorials' ? <div className="ws-page" style={{ height: '100%', overflow: 'auto' }}><F201Window {...({ api: this.wsApi(), props: { page: true } } as any)} /></div> : null}
          {this.state.tab === 'notfound' ? <NotFound name={this.state.notFound} tabs={[...v.mainTabs, ...v.labTabs]} /> : null}
          {v.simVisible ? <SimulateTab v={v} /> : null}
          {v.agentVisible ? <AgentTab v={v} app={this} /> : null}
          {v.modelsVisible || this.state.tab === 'settings' ? <SettingsTab v={v} app={this as any} /> : null}{/* #tab=models: Settings on AI Provider Accounts */}
          {v.teamVisible ? <TeamTab v={v} /> : null}
          {v.howVisible ? <HowTab v={v} /> : null}
          {v.ganttVisible ? (() => { const pn = this.panesNow(); return (
            <div style={{ display: 'flex', height: '100%', minHeight: 0 }}><GanttSplitOverlay activities={this.project && this.project.activities} rev={this.state.editRev} />{pn.left ? <div style={{ flex: '1 1 68%', minWidth: 0, overflow: 'hidden', position: 'relative' }}><button type="button" className="pane-x" data-testid="pane-close-left" title="Close grid + Gantt" aria-label="Close grid + Gantt" onClick={() => this.panesSet('left', false)}>×</button><GanttTab v={v} ctx={this.analysisCtx(v)} app={this} /></div> : <button type="button" className="rail-stub" data-testid="pane-open-left" title="Open grid + Gantt" onClick={() => this.panesSet('left', true)} style={{ width: 28, flex: 'none' }}><span>›</span><span className="rail-stub-lbl">GANTT</span></button>}</div>); })() : null}
          {v.dragVisible ? <DragLabTab v={v} /> : null}
          {v.dataVisible ? <DataTab v={v} ctx={this.analysisCtx(v)} app={this} /> : null}
          {v.validVisible ? <ValidationTab v={v} ctx={this.analysisCtx(v)} /> : null}
          {v.dashVisible ? <DashboardTab v={v} /> : null}
          </React.Suspense></LazyBody>
          {this.state.tab === 'settings' || this.state.tab === 'models' ? null : <React.Suspense fallback={null}><AgentDrawer v={v} app={this} pa={{ store: this.modelStore, provider: activeProvider(this.state.agent.model), ready: !!this.state.agent.model.on && providerReady(activeProvider(this.state.agent.model)), readOnly: this.gtIsViewer(), openScreen: (id: any, p: any) => this.wsOpen(id, p) }} /></React.Suspense>}{/* Settings is a full page: no Skedy button over it (CH07) */}
          <React.Suspense fallback={null}><HelpHost tab={this.state.tab} /></React.Suspense>
          <UpdatesTour />
          <GlossaryDrawer app={this} />
          <LearnLessonHost app={this} />
          <React.Suspense fallback={null}><UpdatePopup app={this} /></React.Suspense>
        </div></WindowHost>
        {v.simVisible ? <Footer v={v} /> : null}
        <StatusBar app={this} v={v} />
        </React.Suspense>
        {onboarding}
        {pv ? <ProjectsDialogs pv={pv} /> : null}
        <PhoneShell app={this} />
        {projectExport}
      </div>
    );
  }
}
