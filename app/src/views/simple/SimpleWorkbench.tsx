import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, MouseEvent as ReactMouseEvent } from 'react';
import './simple-workbench.css';
import { useSimpleKey } from '../../workspace/shell/SimpleSwitch.tsx';
import { StatusBar } from '../../workspace/ShellChrome.jsx';
import SimpleTopBar from './SimpleTopBar.tsx';
import SimpleHomeTab from './SimpleHomeTab.tsx';
import SimpleGanttTab from './SimpleGanttTab.jsx';
import SimpleResourcesTab from './SimpleResourcesTab.tsx';
import SimpleCompare from './SimpleCompare.tsx';
import SimpleReportsTab from './SimpleReportsTab.tsx';
import SimpleProgressTab from './SimpleProgressTab.tsx';
import SimpleWhatIfTab from './SimpleWhatIfTab.tsx';
import { SimpleChecksTab, SimpleDashTab, SimpleTimelineTab, SimpleDataTab, SimpleNewTab } from './SimpleExtraTabs.tsx';
import SimpleChatPane from './SimpleChatPane.tsx';
import {
  SIMPLE_BLUEPRINTS,
  blueprintStartDate,
  buildBlueprint,
  buildStandardCalendars,
  deserializeSnapshots,
  serializeSnapshots,
} from '../../data/simpleBlueprints.js';
import * as E from '../../engine/engine.js';
import { SIMPLE_PLAYBOOKS, runSimplePlaybook, runCadencePlaybook, answerOfflineQuestion } from '../../agent/simplePlaybooks.ts';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.ts';
import { runHealth } from '../../agent/dcma.js';
import { engineApi } from '../../engine/engineApi.js';
import { boardData } from '../../workspace/logic/simpleData.ts';
import { rollupProgressEdits } from '../../workspace/logic/simpleProgress.ts';
import { realRun } from './e/realRun.ts';
import { bestEffort } from '../../util/safe.js';
import { tr } from '../../i18n/index.js';
import { L } from './simpleLabels.ts';
import { forkProposalToF80Scenario, applySpecialProposalPlan } from './simpleProposalOps.ts';
import * as SM from '../../workspace/logic/simpleMode.ts';
import { useMemberHidden, activeProjectId, isPartHidden } from '../../workspace/logic/memberHidden.ts';
import SprjLogin from '../SprjLogin.tsx';
import PlannerDesk from './PlannerDesk.tsx';
import { useSimpleCollab } from './useSimpleCollab.ts';
import { splitActivityAt, joinActivitySegments, SPLIT_UI_LABELS } from '../gantt/taskSplit.ts';
import { parsePredText } from './predText.ts';

export interface SimpleWorkbenchProps {
  app: any;
  v: any;
  pv: any;
}

const F207Window = React.lazy(() => import('../../workspace/windows/F207Window.tsx'));
const WindowHost = React.lazy(() => import('../../workspace/WindowHost.jsx'));
const CommandPalette = React.lazy(() => import('../../commands/CommandPalette.tsx'));
const FloatPathsPanel = React.lazy(() => import('../analysis/FloatPathsPanel.tsx'));

const TAB_LABELS: Record<string, string> = {
  gantt: 'Gantt',
  res: 'Resources',
  reports: 'Reports',
  checks: 'Checks',
  dash: 'Dashboard',
  timeline: 'Timeline',
  data: 'Data',
  pipeline: 'Pipeline',
  compare: 'Now ↔ Levelled',
  progress: 'Progress (F218)',
  whatif: 'Recovery & TIA (F219)',
  new: 'New tab',
};

function SimpleImportLogin({ v }: { v: any }) {
  const [needed, setNeeded] = useState(false);
  React.useLayoutEffect(() => { setNeeded(!document.querySelector('[data-testid="sprj-login"]')); }, []);
  return needed ? <SprjLogin p={v.sprjLogin} onLogin={v.onSprjLogin} onCancel={v.onSprjLoginCancel} /> : null;
}
const SNAPS_KEY = 'solvarium.smw.snaps.v1:all';

function loadSnapshots(projKey: string): any[] {
  const globalList = deserializeSnapshots(readJson(SNAPS_KEY, []));
  if (globalList.length) return globalList;
  return deserializeSnapshots(readJson('solvarium.smw.snaps.v1:' + projKey, []));
}

function readJson<T>(key: string, fb: T): T {
  try { const val = localStorage.getItem(key); return val ? JSON.parse(val) : fb; } catch (e) { bestEffort('simple prefs read')(e); return fb; }
}
function writeJson(key: string, val: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { bestEffort('simple prefs write')(e); }
}

function cloneProj(p: any): any {
  return {
    ...p,
    calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]: [string, any]) => [k, { ...c }])),
    resources: (p.resources || []).map((r: any) => ({ ...r })),
    activities: (p.activities || []).map((a: any) => ({
      ...a,
      preds: (a.preds || []).map((x: any) => ({ ...x })),
      req: { ...(a.req || {}) },
      ...(Array.isArray(a.segments) ? { segments: a.segments.map((s: any) => ({ ...s })) } : {}),
    })),
  };
}

export default function SimpleWorkbench({ app, v, pv }: SimpleWorkbenchProps) {
  useSimpleKey(app);
  const projKey: string = typeof app.wsProjectKey === 'function' ? app.wsProjectKey() : (app.state.datasetKey || 'open');
  const prefsKey = 'solvarium.smw.v1:' + projKey;

  const [rev, setRev] = useState(0);
  const bump = useCallback(() => setRev((r) => r + 1), []);
  const [toast, setToast] = useState('');
  const showToast = useCallback((msg: string) => { setToast(msg); }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const saved = useMemo<any>(() => readJson(prefsKey, {}), [prefsKey]);
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
  const [chatW, setChatW] = useState<number>(() => Number(saved.chatW) || 330);
  const [chatCollapsed, setChatCollapsed] = useState<boolean>(() => (typeof saved.chatCollapsed === 'boolean' ? saved.chatCollapsed : isNarrow));
  const [pinnedTabs, setPinnedTabs] = useState<string[]>(() => Array.isArray(saved.pinned) ? saved.pinned : ['gantt']);
  const [focusIds, setFocusIds] = useState<string[]>([]);
  const [refsPanel, setRefsPanel] = useState<{ ids: string[]; title: string } | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [showFloatPaths, setShowFloatPaths] = useState(false);
  const [floatPathHl, setFloatPathHl] = useState<{ pathNo: number | null; ids: string[] }>({ pathNo: null, ids: [] });
  const [dragging, setDragging] = useState(false);
  const chatKey = JSON.stringify([projKey, app._custom?.proj?.cutoffId, app.state.customName]);
  const [thread, setThread] = useState<{ key: string; messages: any[]; busy: boolean }>(() => ({ key: chatKey, messages: [], busy: false }));
  const chatMsgs = thread.key === chatKey ? thread.messages : [];
  const chatBusy = thread.key === chatKey && thread.busy;
  React.useLayoutEffect(() => {
    setThread((t) => t.key === chatKey ? t : { key: chatKey, messages: [], busy: false });
    setRefsPanel(null);
  }, [chatKey]);
  const setChatMsgs = useCallback((update: (prev: any[]) => any[]) => setThread((t) => t.key === chatKey ? { ...t, messages: update(t.messages) } : t), [chatKey]);
  const setChatBusy = useCallback((busy: boolean) => setThread((t) => t.key === chatKey ? { ...t, busy } : t), [chatKey]);
  const [snapshots, setSnapshots] = useState<any[]>(() => loadSnapshots(projKey));
  const [undoBanner, setUndoBanner] = useState('');
  const isBlankStub = ((app.project && app.project.activities) || []).length <= 3 && !app.project?.imported && !app.project?.spiderSource;
  const [showHome, setShowHome] = useState<boolean>(() => isBlankStub && !saved.visitedGantt);
  const [wizardPreset, setWizardPreset] = useState<string | null>(null);
  const [whatIfMode, setWhatIfMode] = useState<'recovery' | 'tia'>('recovery');
  const [whatIfTarget, setWhatIfTarget] = useState<string | null>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    writeJson(prefsKey, { chatW, chatCollapsed, pinned: pinnedTabs, visitedGantt: !showHome });
  }, [prefsKey, chatW, chatCollapsed, pinnedTabs, showHome]);

  const hid = useMemberHidden(), pid: any = activeProjectId(app);
  const hideAi = isPartHidden('ai', pid, hid), hideRes = isPartHidden('resources', pid, hid), hideRep = isPartHidden('reports', pid, hid);
  const simple = SM.sanitize(app.state.simple);
  const allTabs: any[] = simple.tabs.length ? simple.tabs : SM.initial(true).tabs;
  const tabs = allTabs.filter((t) => !(hideRes && t.kind === 'res') && !(hideRep && t.kind === 'reports'));
  const activeId: string = tabs.some((t) => t.id === simple.active) ? simple.active : (tabs[0] ? tabs[0].id : 'gantt');
  const activeTab = tabs.find((t) => t.id === activeId) || { id: 'new', kind: 'new' };
  const [showNewTab, setShowNewTab] = useState(false);

  const project = app.project;
  const startISO: string = app.state.startDate || '2026-06-15';
  const cpm = useMemo(() => {
    void rev;
    if (!project || !(project.activities || []).length) return { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
    if (app.leveled && app.leveled.ok) return app.leveled;
    if (app.baseline && app.baseline.ok && app.baseline.S && app.baseline.TF) return app.baseline;
    return app.schedule().cpm(project);
  }, [app, project, app.baseline, app.leveled, rev]);

  const health = useMemo(() => {
    void rev;
    if (!project || !cpm || !cpm.ok) return [];
    try { return runHealth(project, cpm, app.activeScheme ? app.activeScheme() : undefined, app.healthOpts ? app.healthOpts() : undefined) || []; }
    catch (e) { bestEffort('simple dcma health')(e); return []; }
  }, [app, project, cpm, rev]);

  const pipeRunner = useMemo(() => realRun(app, tr, () => bump()), [app, bump]);
  const pipeData = useMemo(() => (project && cpm && cpm.ok ? boardData({ project, cpm, health, startISO, name: project.name, levelled: !!(app.leveled && app.leveled.ok) }, tr) : null), [project, cpm, health, startISO, app.leveled]);
  void pipeRunner;
  void pipeData;

  const kpis = useMemo(() => computeSimpleKpis(project, cpm, health, startISO), [project, cpm, health, startISO]);
  const projectName: string = (project && project.name) || (app._custom && app._custom.name) || v.switchLabel || 'Schedule';
  const engineLabel = engineApi && engineApi.lastEngine === 'wasm' ? L.wasmBadge : L.cpmBadge;
  const hist = typeof app.histInfo === 'function' ? app.histInfo() : { undo: app._undo ? 1 : 0, redo: 0 };
  const undoCount: number = hist && typeof hist.undo === 'number' ? hist.undo : (hist && typeof hist.cursor === 'number' ? hist.cursor : (app._undo ? 1 : 0));
  const redoCount: number = hist && typeof hist.redo === 'number' ? hist.redo : 0;

  const commitProject = useCallback((label: string, mutator: (p: any) => void) => {
    if (!app.project) return false;
    const edited = cloneProj(app.project);
    mutator(edited);
    if (typeof app.wsCommit === 'function') {
      const r = app.wsCommit(edited, label);
      bump();
      try { window.dispatchEvent(new CustomEvent('solv:schedule-event', { detail: { kind: 'schedule-update', label } })); } catch (e) { bestEffort('schedule update trigger event')(e); }
      return r;
    }
    if (typeof app.snapUndo === 'function') app.snapUndo(label);
    app.project = edited;
    app.baseline = app.schedule().cpm(app.project);
    app.leveled = null;
    app.forceUpdate();
    bump();
    try { window.dispatchEvent(new CustomEvent('solv:schedule-event', { detail: { kind: 'schedule-update', label } })); } catch (e) { bestEffort('schedule update trigger event')(e); }
    return app.baseline;
  }, [app, bump]);

  const handleLoadDemo = useCallback((key: string) => {
    if (SIMPLE_BLUEPRINTS.some((b: any) => b.key === key)) {
      const demo = buildBlueprint(key);
      const start = blueprintStartDate(key);
      app._custom = { project: demo, name: demo.name, kind: 'DEMO', meta: { baseline: { source: 'demo', matched: demo.activities.length, shortName: 'BL1' } } };
      app.initDataset('custom', false);
      app.setState({ startDate: start });
      showToast(demo.name);
    } else {
      app.initDataset(key, false);
      showToast(key);
    }
    setFocusIds([]);
    setShowNewTab(false);
    setShowHome(false);
    bump();
  }, [app, showToast, bump]);

  const handleImportFile = useCallback(async (file: File) => {
    if (!file) return;
    if (typeof app.importFile === 'function') {
      await app.importFile(file, { preview: false });
      app.simpleSet(true);
      showToast(file.name);
      bump();
      const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';
      try { window.dispatchEvent(new CustomEvent('solv:schedule-event', { detail: { kind: 'import', format: ext, label: file.name } })); } catch (e) { bestEffort('import trigger event')(e); }
    }
  }, [app, showToast, bump]);

  const handleNewProject = useCallback(() => {
    setShowNewTab(false);
    setShowHome(true);
    setWizardPreset('scratch');
  }, []);

  const handleRenameProject = useCallback((name: string) => {
    commitProject('Rename project', (p) => { p.name = name; });
    if (app._custom) app._custom.name = name;
    showToast(name);
  }, [app, commitProject, showToast]);

  const handleSaveSnapshot = useCallback(() => {
    if (!app.project) return;
    const sn = {
      id: 'sn_' + Date.now(),
      label: `v${snapshots.length + 1} · ${projectName}`,
      when: new Date().toLocaleTimeString(),
      acts: app.project.activities.length,
      startDate: startISO,
      data: cloneProj(app.project),
    };
    const next = [sn, ...snapshots].slice(0, 6);
    setSnapshots(next);
    writeJson(SNAPS_KEY, serializeSnapshots(next));
    showToast(sn.label);
  }, [app, snapshots, projectName, startISO, showToast]);

  const handleRestoreSnapshot = useCallback((sn: any) => {
    if (!sn || !sn.data) { showToast(sn ? sn.label : ''); return; }
    const restored = cloneProj(sn.data);
    app._custom = { project: restored, name: restored.name, kind: 'SNAP' };
    app.initDataset('custom', false);
    if (sn.startDate) app.setState({ startDate: sn.startDate });
    setShowHome(false);
    setShowNewTab(false);
    showToast(`${L.snapRestoredMsg} ${sn.label}`);
    bump();
  }, [app, showToast, bump]);

  const handleApplyWizard = useCallback((result: any) => {
    if (!result || !result.project) return;
    const proj = cloneProj(result.project);
    app._custom = {
      project: proj,
      name: proj.name,
      kind: 'DEMO',
      meta: { baseline: { source: 'wizard', matched: proj.activities.length, shortName: 'BL1' } },
    };
    app.initDataset('custom', false);
    if (result.startISO) app.setState({ startDate: result.startISO });
    const sn = {
      id: 'sn_' + Date.now(),
      label: `v${snapshots.length + 1} · ${proj.name} (BL1)`,
      when: new Date().toLocaleTimeString(),
      acts: proj.activities.length,
      startDate: result.startISO || startISO,
      data: cloneProj(proj),
    };
    const next = [sn, ...snapshots].slice(0, 6);
    setSnapshots(next);
    writeJson(SNAPS_KEY, serializeSnapshots(next));
    setShowHome(false);
    setShowNewTab(false);
    setWizardPreset(null);
    app.simpleOpen('gantt', 'user');
    showToast(`${L.wizLockedMsg}: ${proj.name}`);
    bump();
  }, [app, snapshots, startISO, showToast, bump]);

  const handleChangeCalendar = useCallback((calId: string, actIds?: string[]) => {
    commitProject(`Switch calendar to ${calId}`, (p) => {
      const std = buildStandardCalendars(p.horizon || 360);
      p.calendars = { ...std, ...(p.calendars || {}) };
      if (!p.calendars[calId]) return;
      const targets = Array.isArray(actIds) && actIds.length ? new Set(actIds) : null;
      if (targets) {
        for (const a of p.activities) if (targets.has(a.id)) a.cal = calId;
      } else {
        const prev = p.defaultCal || 'wd5';
        p.defaultCal = calId;
        for (const a of p.activities) if (!a.cal || a.cal === prev) a.cal = calId;
      }
    });
    showToast(`${L.calUpdatedMsg} ${calId}`);
  }, [commitProject, showToast]);

  const handleSetBaseline = useCallback(() => {
    commitProject('Set Baseline', (p) => {
      for (const a of p.activities) {
        if (cpm && cpm.S && a.id in cpm.S) {
          a.blStart = cpm.S[a.id];
          a.blFinish = cpm.F[a.id];
          a.blDur = a.dur || 0;
        }
      }
    });
  }, [commitProject, cpm]);

  const handleClearBaseline = useCallback(() => {
    commitProject('Clear Baseline', (p) => {
      for (const a of p.activities) { delete a.blStart; delete a.blFinish; delete a.blDur; }
    });
  }, [commitProject]);

  const handleScheduleF9 = useCallback(() => {
    if (!app.project) return;
    const before = cpm && cpm.ok ? cpm.makespan : 0;
    const next = app.schedule().cpm(app.project);
    if (next && next.ok) {
      app.baseline = next;
      app.leveled = null;
      app.forceUpdate();
      bump();
      const delta = Math.round((next.makespan || 0) - before);
      showToast(`Scheduled (F9 ${engineLabel}): ${computeSimpleKpis(app.project, next, health, startISO).finishISO}${delta ? ` (${delta > 0 ? '+' : ''}${delta}d)` : ''}`);
    } else {
      showToast((next && next.error) || 'CPM');
    }
  }, [app, cpm, engineLabel, health, startISO, showToast, bump]);

  const handleAddActivity = useCallback((afterId?: string) => {
    const acts: any[] = (app.project && app.project.activities) || [];
    const nextId = 'A' + (1010 + acts.length * 10);
    const parent = acts.find((a) => a.id === afterId) || acts[acts.length - 1];
    commitProject('Add activity', (p) => {
      p.activities.push({
        id: nextId,
        name: 'New Activity ' + nextId,
        wbs: (parent && parent.wbs) || '1.0 Execution',
        dur: 5,
        cal: (parent && parent.cal) || Object.keys(p.calendars || {})[0] || 'wd5',
        pct: 0,
        preds: parent ? [{ id: parent.id, type: 'FS', lag: 0 }] : [],
        req: {},
      });
    });
    setFocusIds([nextId]);
    showToast(nextId);
  }, [app, commitProject, showToast]);

  const handleAddMilestone = useCallback((afterId?: string) => {
    const acts: any[] = (app.project && app.project.activities) || [];
    const nextId = 'M' + (1010 + acts.length * 10);
    const parent = acts.find((a) => a.id === afterId) || acts[acts.length - 1];
    commitProject('Add milestone', (p) => {
      p.activities.push({
        id: nextId,
        name: 'New Milestone ' + nextId,
        wbs: (parent && parent.wbs) || '1.0 Execution',
        dur: 0,
        milestone: true,
        cal: (parent && parent.cal) || Object.keys(p.calendars || {})[0] || 'wd5',
        pct: 0,
        preds: parent ? [{ id: parent.id, type: 'FS', lag: 0 }] : [],
        req: {},
      });
    });
    setFocusIds([nextId]);
    showToast(nextId);
  }, [app, commitProject, showToast]);

  const handleAddWbs = useCallback(() => {
    const acts: any[] = (app.project && app.project.activities) || [];
    const wbsName = `Phase ${new Set(acts.map((a) => a.wbs || 'General')).size + 1}`;
    const nextId = 'A' + (2010 + acts.length * 10);
    commitProject('Add WBS section', (p) => {
      p.activities.push({
        id: nextId, name: wbsName + ' Kick-off', wbs: wbsName, dur: 5,
        cal: Object.keys(p.calendars || {})[0] || 'wd5', pct: 0, preds: [], req: {},
      });
    });
    showToast(wbsName);
  }, [app, commitProject, showToast]);

  const handleEditActivity = useCallback((id: string, field: string, rawVal: any) => {
    commitProject(`Edit ${id} ${field}`, (p) => {
      const a = p.activities.find((x: any) => x.id === id);
      if (!a) return;
      if (field === 'name') a.name = String(rawVal || a.name);
      else if (field === 'dur') { a.dur = Math.max(0, Math.round(Number(rawVal) || 0)); a.milestone = a.dur === 0; }
      else if (field === 'pct') {
        // STALE-01: writing the raw pct field alone left remain/status untouched and the change invisible;
        // route single-cell percent edits through the canonical progress writer as well.
        const v = Math.max(0, Math.min(100, Math.round(Number(rawVal) || 0)));
        const rolled = rollupProgressEdits(p, [{ actId: id, toPct: v }], p.dataDate);
        if (rolled) p.activities = rolled.activities;
      }
      else if (field === 'preds') {
        const known = new Set<string>((p.activities || []).map((x: any) => String(x.id)));
        a.preds = parsePredText(String(rawVal || ''), known, id);
      }
    });
    showToast(`${id} (${field})`);
  }, [commitProject, showToast]);

  const handleLinkSelected = useCallback((ids: string[]) => {
    if (ids.length < 2) return;
    commitProject('Link activities', (p) => {
      for (let i = 1; i < ids.length; i++) {
        const succ = p.activities.find((a: any) => a.id === ids[i]);
        if (succ && !(succ.preds || []).some((pr: any) => pr.id === ids[i - 1])) {
          succ.preds = [...(succ.preds || []), { id: ids[i - 1], type: 'FS', lag: 0 }];
        }
      }
    });
    showToast(ids.join(' → '));
  }, [commitProject, showToast]);

  const handleUnlinkSelected = useCallback((ids: string[]) => {
    if (ids.length < 2) return;
    const set = new Set(ids);
    commitProject('Unlink activities', (p) => {
      for (const a of p.activities) {
        if (set.has(a.id)) a.preds = (a.preds || []).filter((pr: any) => !set.has(pr.id));
      }
    });
    showToast(ids.join(' '));
  }, [commitProject, showToast]);

  const handleSplitActivity = useCallback((actId: string) => {
    if (!app.project || !actId) return;
    const target = (app.project.activities || []).find((a: any) => a.id === actId);
    if (!target) return;
    const s = cpm && cpm.S && cpm.S[actId] != null ? cpm.S[actId] : 0;
    const f = cpm && cpm.F && cpm.F[actId] != null ? cpm.F[actId] + 1 : undefined;
    const res = splitActivityAt(target, { gapDays: 2, schedStart: s, schedFinish: f });
    if (!res.ok) { showToast(res.error); return; }
    commitProject(`Split ${actId}`, (p) => {
      const idx = p.activities.findIndex((a: any) => a.id === actId);
      if (idx >= 0) p.activities[idx] = res.activity;
    });
    showToast(`${actId} (${res.segments.length})`);
  }, [app.project, cpm, commitProject, showToast]);

  const handleJoinActivity = useCallback((actId: string) => {
    if (!app.project || !actId) return;
    const target = (app.project.activities || []).find((a: any) => a.id === actId);
    if (!target) return;
    const res = joinActivitySegments(target);
    if (!res.ok) { showToast(res.error); return; }
    commitProject(`Join ${actId}`, (p) => {
      const idx = p.activities.findIndex((a: any) => a.id === actId);
      if (idx >= 0) p.activities[idx] = res.activity;
    });
    showToast(actId);
  }, [app.project, commitProject, showToast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        e.stopPropagation();
        setCmdOpen((val) => !val);
      }
    };
    const onOpenFp = () => {
      setShowNewTab(false);
      setShowHome(false);
      app.simpleOpen('gantt', 'command-palette');
      setShowFloatPaths(true);
    };
    const onSplitEvt = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const id = (detail && detail.id) || (project && project.activities && project.activities[0] && project.activities[0].id);
      if (id) handleSplitActivity(id);
    };
    const onJoinEvt = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const id = (detail && detail.id) || (project && project.activities && project.activities.find((a: any) => Array.isArray(a.segments) && a.segments.length >= 2)?.id);
      if (id) handleJoinActivity(id);
    };
    const onBp = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const id = detail && detail.id;
      if (id) handleLoadDemo(id);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('ops-open-float-paths', onOpenFp);
    window.addEventListener('ops-split-task', onSplitEvt);
    window.addEventListener('ops-join-task', onJoinEvt);
    window.addEventListener('ops-load-blueprint', onBp);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('ops-open-float-paths', onOpenFp);
      window.removeEventListener('ops-split-task', onSplitEvt);
      window.removeEventListener('ops-join-task', onJoinEvt);
      window.removeEventListener('ops-load-blueprint', onBp);
    };
  }, [app, project, handleSplitActivity, handleJoinActivity, handleLoadDemo]);

  const handleUpdateCap = useCallback((resId: string, cap: number) => {
    commitProject(`Update capacity ${resId}`, (p) => {
      const r = (p.resources || []).find((x: any) => x.id === resId);
      if (r) { r.cap = cap; if ('limit' in r) r.limit = cap; }
    });
    showToast(`${resId}: ${cap}/d`);
  }, [commitProject, showToast]);

  const handleAssignResource = useCallback((actId: string, resId: string, units: number) => {
    commitProject(`Assign ${resId} to ${actId}`, (p) => {
      const a = p.activities.find((x: any) => x.id === actId);
      if (!a) return;
      a.req = { ...(a.req || {}) };
      if (units <= 0) delete a.req[resId];
      else a.req[resId] = units;
    });
    showToast(`${resId} -> ${actId}`);
  }, [commitProject, showToast]);

  const handleLevelWasm = useCallback(async () => {
    if (!app.project) return;
    const now = app.leveled && app.leveled.ok ? app.leveled : app.baseline;
    const res = await app.schedule().levelAsync(app.order, app.project);
    if (!res || !res.ok) {
      showToast((res && res.error) || 'Leveling');
      return;
    }
    app.simpleLevelPropose(res, now, app.span(now));
    setShowNewTab(false);
    bump();
    showToast(TAB_LABELS.compare);
  }, [app, showToast, bump]);

  const handleApplyLeveledDirect = useCallback((levCpm: any) => {
    if (!app.project || !levCpm || !levCpm.ok) return;
    const now = app.leveled && app.leveled.ok ? app.leveled : app.baseline;
    if (typeof app.snapUndo === 'function') app.snapUndo('Level resources');
    if (typeof app.agentLevelCommit === 'function') {
      app.agentLevelCommit(levCpm, app.span ? app.span(now) : (now && now.makespan) || 0);
    } else {
      app.leveled = levCpm;
      if (typeof app.forceUpdate === 'function') app.forceUpdate();
    }
    setUndoBanner(L.crewLeveledMsg);
    showToast(L.crewLeveledMsg);
    bump();
  }, [app, showToast, bump]);

  const handleCommitWorkflow = useCallback((label: any, mutator?: (p: any) => void) => {
    if (typeof mutator === 'function') {
      commitProject(label || 'Update schedule', mutator);
    } else if (label && typeof label === 'object') {
      commitProject('Update schedule', (p) => { Object.assign(p, cloneProj(label)); });
    }
    setUndoBanner(typeof label === 'string' ? label : L.applied);
  }, [commitProject]);

  const handleAdvanceDataDate = useCallback((deltaDays = 7) => {
    commitProject(`Advance Data Date +${deltaDays}d`, (p) => {
      p.dataDate = Math.max(0, Math.round((Number(p.dataDate) || 0) + deltaDays));
    });
    showToast(`Data Date +${deltaDays}d`);
  }, [commitProject, showToast]);

  const handleRunPlaybook = useCallback(async (pbId: string) => {
    setChatBusy(true);
    try {
      const out = await runSimplePlaybook(pbId, { project: app.project, cpm, schedule: app.schedule(), order: app.order, startISO });
      setChatMsgs((prev) => [...prev, {
        id: 'm_' + Date.now(), role: 'agent', title: out.title, text: out.summary,
        sources: out.sources || [], proposal: out.applyPlan || (out.changes && out.changes.length) ? out : null, status: 'pending',
      }]);
    } finally {
      setChatBusy(false);
    }
  }, [app, cpm, startISO, setChatMsgs, setChatBusy]);

  const handleRunCadence = useCallback(async (cadenceId: string) => {
    setChatBusy(true);
    try {
      const out: any = await runCadencePlaybook(cadenceId, { E, project: app.project, versions: null, startISO });
      setChatMsgs((prev) => [...prev, {
        id: 'c_' + Date.now(), role: 'agent', title: out.title, text: out.summary,
        sources: out.sources || [], proposal: out.applyPlan || (out.changes && out.changes.length) ? out : null, status: 'pending',
      }]);
    } finally {
      setChatBusy(false);
    }
  }, [app, startISO, setChatMsgs, setChatBusy]);

  const handleSendQuestion = useCallback(async (q: string) => {
    setChatMsgs((prev) => [...prev, { id: 'u_' + Date.now(), role: 'user', text: q }]);
    setChatBusy(true);
    try {
      if (/^(?:\/compare|compare schedules)[.!?]?$/i.test(q)) {
        const curProj = app.project, order = app.order;
        const { compareSchedules } = await import('../../agent/skedyCompare.js');
        if (curProj !== app.project || order !== app.order) return;
        const result = compareSchedules(curProj, order);
        setChatMsgs((prev) => [...prev, { id: 'cmp_' + Date.now(), role: 'agent', title: L.comparePlans, text: result.summary, sources: result.sources }]);
        return;
      }
      const tokens = new Set(q.split(/\s+/));
      const refs: any[] = q.includes('#') ? app.project.activities.filter((a: any) => tokens.has('#' + a.id)) : [];
      for (const a of refs) tokens.delete('#' + a.id);
      const question = refs.length ? [...tokens].join(' ').trim() : q;
      const ctx = { E, project: app.project, cpm, schedule: app.schedule(), order: app.order, startISO };
      const prompt = SIMPLE_PLAYBOOKS.find((pb: any) => pb.label === question);
      const out: any = !question ? { title: L.context, summary: '' } : prompt ? await runSimplePlaybook(prompt.id, ctx) : await answerOfflineQuestion(question, ctx);
      const facts = refs.map((a) => a.id + ' ' + a.name + ' · ' + a.dur + app.unit() + ' · ' + (a.pct ?? 0) + '%').join(' · ');
      setChatMsgs((prev) => [...prev, {
        id: 'a_' + Date.now(), role: 'agent', title: out.title, text: facts ? facts + (question ? L.scheduleSummary + out.summary : '') : out.summary,
        sources: [...new Set([...refs.map((a) => a.id), ...(out.sources || [])])], proposal: out.applyPlan || (out.changes && out.changes.length) ? out : null, status: 'pending',
      }]);
    } finally {
      setChatBusy(false);
    }
  }, [app, cpm, startISO, setChatMsgs, setChatBusy]);

  const handleAskSkedyBridge = useCallback((playbookSlash = '/status-meeting-pack', contextNote = '') => {
    const prompt = `${playbookSlash} Project: ${projectName} · DD ${kpis.ddISO} · Finish ${kpis.finishISO}${kpis.varianceDays != null ? ` (${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d vs BL)` : ''} · Critical ${kpis.critical}/${kpis.total} · Overloads ${kpis.overloads}.${contextNote ? ' ' + contextNote : ''}`;
    if (typeof app.wsOpen === 'function') {
      app.wsOpen('F217', { prompt });
      showToast(`${L.askSkedyF217}: ${playbookSlash}`);
      bump();
      return;
    }
    setChatCollapsed(false);
    handleSendQuestion(prompt);
  }, [app, projectName, kpis, showToast, bump, handleSendQuestion]);

  const handleOpenPlaybooksF206 = useCallback(() => {
    if (typeof app.wsOpen === 'function') {
      app.wsOpen('F206', {});
      showToast(L.openPlaybooksF206);
      bump();
    }
  }, [app, showToast, bump]);

  const handleApplyProposal = useCallback((msgId: string, plan: any) => {
    if (!plan) return;
    if (plan.kind === 'level') {
      app.simpleLevelPropose(plan.res, plan.now, app.span(plan.now));
      app.simpleLevelApply();
      setUndoBanner(L.applied);
    } else if (plan.kind === 'logic') {
      commitProject('Skedy: Fix logic', (p) => {
        for (const e of plan.edits) {
          const idx = p.activities.findIndex((x: any) => x.id === e.actId);
          if (idx > 0 && !(p.activities[idx].preds || []).length) {
            p.activities[idx].preds = [{ id: p.activities[idx - 1].id, type: 'FS', lag: 0 }];
          }
        }
      });
      setUndoBanner(`${L.applied} (${plan.edits.length})`);
    } else if (plan.kind === 'progress') {
      // STALE-01: canonical writer keeps status/remain/pct aliases in one piece, so an applied
      // roll-up shows up on every surface that reads effectivePct().
      commitProject('Skedy: Update progress', (p) => {
        const rolled = rollupProgressEdits(p, plan.edits, p.dataDate);
        if (rolled) p.activities = rolled.activities;
      });
      setUndoBanner(`${L.applied} (${plan.edits.length})`);
    } else if (plan.kind === 'tia') {
      commitProject('Skedy: Apply +10d TIA', (p) => {
        const a = p.activities.find((x: any) => x.id === plan.actId);
        if (a) a.dur = (a.dur || 0) + plan.delta;
      });
      setUndoBanner(`${L.applied} (+${plan.delta}d ${plan.actId})`);
    } else if (plan.kind === 'whatif_branch' || plan.kind === 'sdpm_targets') {
      const appliedLbl = applySpecialProposalPlan(app, plan, commitProject);
      if (!appliedLbl) return;
      setUndoBanner(`${L.applied} (${plan.label || plan.branchId || plan.kind})`);
    } else {
      return;
    }
    setChatMsgs((prev) => prev.map((m) => m.id === msgId ? { ...m, status: 'applied' } : m));
    bump();
  }, [app, commitProject, bump, setChatMsgs]);

  const handleForkWhatIf = useCallback((msgId: string, prop: any) => {
    const entry = forkProposalToF80Scenario(app, prop, { startISO });
    showToast(`Forked What-If (F80): ${(entry && entry.name) || (prop && prop.title) || msgId}`);
    bump();
  }, [app, startISO, showToast, bump]);

  const handleUndoProposal = useCallback((msgId: string) => {
    if (typeof app.undo === 'function') app.undo();
    setChatMsgs((prev) => prev.map((m) => m.id === msgId ? { ...m, status: 'pending' } : m));
    setUndoBanner('');
    showToast(L.undo);
    bump();
  }, [app, showToast, bump, setChatMsgs]);

  const desk = useRef<any>(null);
  const collab = useSimpleCollab({ app });
  const handleResizeStart = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX ?? 0;
    const startW = chatW;
    const onMove = (ev: MouseEvent) => setChatW(Math.max(260, Math.min(520, startW + (ev.clientX - startX))));
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [chatW]);

  const openKind = useCallback((kind: string) => {
    app.simpleOpen(kind, 'user');
    setShowNewTab(false);
    setShowHome(false);
    bump();
  }, [app, bump]);

  const handleWorkflowJump = useCallback((wfId: string) => {
    setShowNewTab(false);
    if (wfId === 'wf-plan') {
      setShowHome(true);
      setWizardPreset('meupredio-fitout');
      return;
    }
    setShowHome(false);
    if (wfId === 'wf-crew') {
      app.simpleOpen('res', 'user');
    } else if (wfId === 'wf-pack') {
      app.simpleOpen('reports', 'user');
    } else if (wfId === 'wf-prog') {
      app.simpleOpen('progress', 'user');
    } else if (wfId === 'wf-whatif') {
      setWhatIfMode('recovery');
      app.simpleOpen('whatif', 'user');
    } else if (wfId === 'wf-tia') {
      setWhatIfMode('tia');
      app.simpleOpen('whatif', 'user');
    }
    bump();
  }, [app, bump]);

  const handleFocusFromCheck = useCallback((ids: string[], label: string) => {
    setFocusIds(ids);
    app.simpleOpen('gantt', 'user');
    setShowNewTab(false);
    showToast(`${label} (${ids.length})`);
  }, [app, showToast]);

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); dragDepth.current++; setDragging(true); };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleImportFile(f);
  };

  return (
    <div
      className="smw-root"
      data-testid="simple-real"
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <SimpleTopBar
        app={app}
        pv={pv}
        kpis={kpis}
        projectName={projectName}
        engineLabel={engineLabel}
        snapshots={snapshots}
        onLoadDemo={handleLoadDemo}
        onImportFile={handleImportFile}
        onNewProject={handleNewProject}
        onRenameProject={handleRenameProject}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onSetBaseline={handleSetBaseline}
        onClearBaseline={handleClearBaseline}
        onUndo={() => { if (app.undo) app.undo(); setUndoBanner(''); bump(); }}
        onRedo={() => { if (app.redo) app.redo(); bump(); }}
        undoCount={undoCount}
        redoCount={redoCount}
        onToast={showToast}
        onWorkflowJump={handleWorkflowJump}
        onOpenHome={() => { setShowNewTab(false); setShowHome(true); }}
        collab={collab}
      />

      <PlannerDesk key={chatKey} api={desk} app={app} scope={chatKey} active={showHome ? 'home' : activeId} openKind={openKind} picker={showNewTab}
        hideAi={hideAi} hideRep={hideRep} hideRes={hideRes} health={health} msgs={chatMsgs} busy={chatBusy || v.agBusy}
        chatCollapsed={chatCollapsed} setChatCollapsed={setChatCollapsed} play={handleRunPlaybook} onRunDrivePrompt={handleSendQuestion}
        collab={collab} onApplyProposal={(id: string) => handleApplyProposal(id, null)} />
      {v.sprjLogin && <SimpleImportLogin v={v} />}
      {toast ? <div className="smw-banner" data-testid="smw-toast">{toast}</div> : null}
      {undoBanner ? (
        <div className="smw-banner" data-testid="smw-undo-banner">
          <span>{undoBanner}</span>
          <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} data-testid="smw-banner-undo" onClick={() => { if (app.undo) app.undo(); setUndoBanner(''); bump(); }}>{L.undo}</button>
          <button type="button" className="smw-btn sm" onClick={() => setUndoBanner('')}>{L.dismiss}</button>
        </div>
      ) : null}

      <div className="smw-body">
        {hideAi ? null : <SimpleChatPane app={app} v={v} key={chatKey}
          width={chatW}
          collapsed={chatCollapsed}
          onToggleCollapse={() => setChatCollapsed((c) => !c)}
          onResizeStart={handleResizeStart}
          messages={chatMsgs}
          busy={chatBusy}
          holdAgent={SM.heldByAgent(simple, activeId)}
          onTakeOver={() => app.simpleTakeOver(activeId)}
          onHandBack={() => app.simpleHandBack(activeId)}
          onRunPlaybook={handleRunPlaybook}
          onRunCadence={handleRunCadence}
          onSendQuestion={(q, view) => !view && /^(?:\/coordinate\b|(?:open|check|resolve|find|show|make|build|review|coordinate|draw|test|integrate)\b.*\b(?:clashes|time[ -]location|contractor updates|contractor submissions|site conflicts|coordination)\b)/i.test(q) ? desk.current?.open('coord', q) : view ? desk.current?.open(view, q) : handleSendQuestion(q)}
          onApplyProposal={handleApplyProposal}
          onUndoProposal={handleUndoProposal}
          onForkWhatIf={handleForkWhatIf}
          onPreviewDiff={(plan: any) => { app.simpleLevelPropose(plan.res, plan.now, app.span(plan.now)); setShowNewTab(false); bump(); }}
          onOpenSources={(ids: string[], title: string) => setRefsPanel({ ids, title })}
        />}

        <main className="smw-main">
          <div className="smw-tabs" role="tablist" data-testid="smw-tablist" data-feature="SMW30">
            <button
              type="button"
              className={'smw-tab' + (showHome && !showNewTab ? ' on' : '')}
              role="tab"
              aria-selected={showHome && !showNewTab}
              data-testid="smw-tab-home"
              data-feature="SMW37"
              onClick={() => { setShowNewTab(false); setShowHome(true); }}
            >
              {L.homeTab}
            </button>
            {tabs.map((t) => {
              const isOn = !showNewTab && !showHome && t.id === activeId;
              const isPinned = pinnedTabs.includes(t.id);
              // UX-012: the view strip, the desk tab row and the side rail can announce the same bare word
              // ("Gantt", "Reports", ...) for three seats on one screen, so this strip composes its own region
              // qualifier into the announced name; the visible labels stay plain.
              const seatName = (TAB_LABELS[t.kind] || t.kind) + ' ' + tr('ws.simple.q_views');
              return (
                <div key={t.id} className={'smw-tab' + (isOn ? ' on' : '')} role="tab" aria-selected={isOn} aria-label={seatName} data-testid={'smw-tab-' + t.id} onClick={() => { setShowNewTab(false); setShowHome(false); app.simpleActivate(t.id); }}>
                  <span>{TAB_LABELS[t.kind] || t.kind}</span>
                  {!isPinned && tabs.length > 1 ? (
                    <button type="button" className="smw-tab-x" aria-label={tr('ws.simple.close_tab', { name: TAB_LABELS[t.kind] || t.kind })} title={tr('ws.simple.close_tab', { name: TAB_LABELS[t.kind] || t.kind })} onClick={(e) => { e.stopPropagation(); app.simpleClose(t.id); }}>×</button>
                  ) : null}
                </div>
              );
            })}
            <button type="button" className={'smw-tab' + (showNewTab ? ' on' : '')} data-testid="smw-tab-plus" data-feature="SMW25" title={L.openTabTip} onClick={() => { setShowHome(false); setShowNewTab((s) => !s); }}>+</button>
            <span className="smw-tab-r">
              <button
                type="button"
                className="smw-btn sm"
                data-testid="smw-cmd-palette-btn"
                onClick={() => setCmdOpen(true)}
              >
                {SPLIT_UI_LABELS.cmdPaletteBtn}
              </button>
              <button
                type="button"
                className="smw-btn sm"
                data-testid="smw-pin-tab"
                onClick={() => setPinnedTabs((p) => p.includes(activeId) ? p.filter((x) => x !== activeId) : [...p, activeId])}
              >
                {pinnedTabs.includes(activeId) ? L.unpin : L.pin}
              </button>
              <button type="button" className="smw-btn sm" data-testid="smw-open-full" data-feature="SMW36" onClick={() => app.simpleOpenFull(activeId)}>
                {L.openFull}
              </button>
            </span>
          </div>

          <div className="smw-view">
            {showNewTab ? <SimpleNewTab onOpenKind={openKind} /> : null}
            {!showNewTab && showHome ? (
              <SimpleHomeTab
                app={app}
                schedule={app.schedule()}
                snapshots={snapshots}
                initialWizardBlueprint={wizardPreset}
                onOpenBlueprint={handleLoadDemo}
                onApplyWizard={handleApplyWizard}
                onWorkflowJump={handleWorkflowJump}
                onSaveSnapshot={handleSaveSnapshot}
                onRestoreSnapshot={handleRestoreSnapshot}
                onAskSkedy={() => handleAskSkedyBridge('/schedule-health', 'Review critical path and top priorities.')}
              />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'gantt' ? (
              <>
                {showFloatPaths ? (
                  <div style={{ padding: '6px 10px 0' }} data-testid="smw-float-paths-drawer">
                    <React.Suspense fallback={null}>
                      <FloatPathsPanel
                        project={project}
                        cpm={cpm}
                        activePathNo={floatPathHl.pathNo}
                        onHighlightPath={(ids, pathNo) => {
                          setFloatPathHl({ pathNo, ids });
                          setFocusIds(ids);
                        }}
                        onSelectActivity={(aid) => setFocusIds([aid])}
                      />
                    </React.Suspense>
                  </div>
                ) : null}
                <SimpleGanttTab
                  app={app}
                  project={project}
                  cpm={cpm}
                  startISO={startISO}
                  focusIds={focusIds}
                  onScheduleF9={handleScheduleF9}
                  onAddActivity={handleAddActivity}
                  onAddMilestone={handleAddMilestone}
                  onAddWbs={handleAddWbs}
                  onEditActivity={handleEditActivity}
                  onLinkSelected={handleLinkSelected}
                  onUnlinkSelected={handleUnlinkSelected}
                  onChangeCalendar={handleChangeCalendar}
                  onAdvanceDataDate={handleAdvanceDataDate}
                  onSplitActivity={handleSplitActivity}
                  onJoinActivity={handleJoinActivity}
                  onOpenFloatPaths={() => setShowFloatPaths((val) => !val)}
                  activeFloatPathNo={floatPathHl.pathNo}
                  floatPathIds={floatPathHl.ids}
                  onToast={showToast}
                />
              </>
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'res' ? (
              <SimpleResourcesTab
                project={project}
                cpm={cpm}
                startISO={startISO}
                schedule={app.schedule()}
                order={app.order}
                onUpdateCap={handleUpdateCap}
                onAssignResource={handleAssignResource}
                onLevelWasm={handleLevelWasm}
                onApplyLeveled={handleApplyLeveledDirect}
                onUndo={() => { if (app.undo) app.undo(); setUndoBanner(''); bump(); }}
                onAskSkedy={handleAskSkedyBridge}
              />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'compare' ? (
              <div className="smw-scroll" data-screen="S03" data-testid="smw-compare-tab" data-feature="SMW17">
                <SimpleCompare app={app} onDone={() => { setUndoBanner(L.applied); bump(); }} />
              </div>
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'reports' ? (
              <SimpleReportsTab
                app={app} scheduleStyle={app.state.gantt}
                project={project}
                cpm={cpm}
                health={health}
                startISO={startISO}
                onToast={showToast}
                onAskSkedy={handleAskSkedyBridge}
                onOpenPlaybooks={handleOpenPlaybooksF206}
              />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'progress' ? (
              <SimpleProgressTab
                app={app}
                project={project}
                cpm={cpm}
                startISO={startISO}
                onCommit={handleCommitWorkflow}
                onOpenFull={() => app.simpleOpenFull('progress')}
                onOpenRecovery={(actId: string) => {
                  setWhatIfTarget(actId || null);
                  setWhatIfMode('recovery');
                  app.simpleOpen('whatif', 'user');
                  bump();
                }}
                onFocusActivity={(actId: string) => handleFocusFromCheck([actId], actId)}
                onAskSkedy={handleAskSkedyBridge}
                onToast={showToast}
              />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'whatif' ? (
              <SimpleWhatIfTab
                app={app}
                project={project}
                cpm={cpm}
                startISO={startISO}
                initialMode={whatIfMode}
                initialTargetId={whatIfTarget}
                onCommit={handleCommitWorkflow}
                onApplyLeveled={handleApplyLeveledDirect}
                onOpenFull={() => app.simpleOpenFull('whatif')}
                onAskSkedy={handleAskSkedyBridge}
                onToast={showToast}
              />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'checks' ? (
              <SimpleChecksTab health={health} onFocusActivities={handleFocusFromCheck} />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'dash' ? (
              <SimpleDashTab project={project} cpm={cpm} health={health} startISO={startISO} />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'timeline' ? (
              <SimpleTimelineTab project={project} cpm={cpm} startISO={startISO} />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'data' ? (
              <SimpleDataTab project={project} cpm={cpm} startISO={startISO} onEditActivity={handleEditActivity} />
            ) : null}
            {!showNewTab && !showHome && activeTab.kind === 'pipeline' ? (
              <React.Suspense fallback={<div className="smw-scroll">{L.loadingPipe}</div>}>
                <F207Window api={app.wsApi ? app.wsApi() : { project, cpm, prefs: () => ({ get: () => null, set: () => {} }) }} />
              </React.Suspense>
            ) : null}
          </div>
        </main>

        {refsPanel ? (
          <aside className="smw-refs" data-testid="smw-refs-drawer" data-feature="SMW35">
            <div className="smw-chat-hd">
              <span>{refsPanel.title}</span>
              <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setRefsPanel(null)}>×</button>
            </div>
            <div className="smw-chat-log">
              {refsPanel.ids.map((id) => {
                const a = ((project && project.activities) || []).find((x: any) => x.id === id);
                return (
                  <button key={id} type="button" className="smw-pop-item" onClick={() => handleFocusFromCheck([id], refsPanel.title)}>
                    <b>{id}</b>
                    <small>{a ? a.name : id}</small>
                  </button>
                );
              })}
            </div>
          </aside>
        ) : null}
      </div>

      {cmdOpen ? (
        <React.Suspense fallback={null}>
          <CommandPalette app={app} mode="simple" onClose={() => setCmdOpen(false)} />
        </React.Suspense>
      ) : null}
      {dragging ? <div className="smw-drop" data-testid="smw-drop-overlay">{L.dropText}</div> : null}
      {app.state && app.state.ws && Object.keys(app.state.ws.wins || {}).length > 0 ? <React.Suspense fallback={null}><WindowHost app={app} v={v}>{null}</WindowHost></React.Suspense> : null}
      <div className="smw-status"><StatusBar app={app} v={v} /></div>
    </div>
  );
}
