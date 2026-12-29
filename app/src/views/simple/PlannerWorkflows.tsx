import React, { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.ts';
import {
  WF_TEXT as W,
  WORKERS,
  WORKFLOW_BLUEPRINTS,
  applyBlueprintOverrides,
  evaluateLiveSignals,
  serializeBlueprintYaml,
  edgePathD,
  formatRunCount,
} from './plannerWorkflows.ts';
import {
  runBlueprint,
  resumeBlueprintFromGate,
  retryBlueprintStage,
} from './workflowRunner.ts';
import {
  loadLocalWorkflowStore,
  loadWorkflowStore,
  persistWorkflowStore,
  resolveActiveOrg,
} from './workflowStore.ts';
import WorkflowGateCard from './WorkflowGateCard.tsx';
import WorkflowTriggerPanel from './WorkflowTriggerPanel.tsx';
import type { SyncStatus } from './workflowTypes.ts';
import {
  evaluateWatchdogRule,
  formatTriggerSummary,
} from './triggerTypes.ts';
import {
  loadLocalTriggerStore,
  loadTriggerStore,
  persistTriggerStore,
  pollOrgTriggerEvents,
} from './triggerStore.ts';
import { bestEffort } from '../../util/safe.js';

export interface PlannerWorkflowsProps {
  app: any;
  scope: string;
  project: any;
  health: any[];
  hideAi?: boolean;
  hideRep?: boolean;
  hideRes?: boolean;
  busy?: boolean;
  onOpenStep: (target: string) => void;
  onRunPlaybook?: (pbId: string) => Promise<void> | void;
  onOpenDrive?: () => void;
  driveLaunch?: { seq?: number; bpId?: string; runNow?: boolean } | null;
  onBack: () => void;
  onRevealChat?: () => void;
}

const limit = (z: number): number => Math.min(1.8, Math.max(0.38, z));

function runStatusLabel(status: string): string {
  if (status === 'completed') return W.statusCompleted;
  if (status === 'waiting_human') return W.statusNeedsReview;
  if (status === 'rejected') return W.statusRejected;
  if (status === 'failed') return W.statusFailed;
  return W.statusRunning;
}

function runStatusClass(status: string): string {
  if (status === 'completed') return 'is-done';
  if (status === 'waiting_human') return 'is-attention';
  if (status === 'rejected' || status === 'failed') return 'is-failed';
  return 'is-running';
}

function syncStatusLabel(sync: string): string {
  if (sync === 'synced') return W.syncOrg;
  if (sync === 'saving') return W.syncSaving;
  if (sync === 'offline') return W.syncOffline;
  return W.syncLocal;
}

function metricChipsOf(metrics: any): Array<{ key: string; value: string }> {
  if (!metrics || typeof metrics !== 'object') return [];
  return Object.entries(metrics)
    .filter(([k, v]) => v !== null && v !== '' && k !== 'worker' && k !== 'playbook')
    .slice(0, 5)
    .map(([k, v]) => ({ key: k, value: typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v) }));
}

export default function PlannerWorkflows({
  app,
  scope,
  project,
  health,
  hideAi,
  hideRep,
  hideRes,
  busy,
  onOpenStep,
  onRunPlaybook,
  onOpenDrive,
  driveLaunch,
  onBack,
  onRevealChat,
}: PlannerWorkflowsProps) {
  const startISO = app?.state?.startDate || '2026-06-15';
  const cpm = useMemo(() => {
    if (!project || !(project.activities || []).length) return { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
    if (app?.leveled && app.leveled.ok) return app.leveled;
    if (app?.baseline && app.baseline.ok && app.baseline.S && app.baseline.TF) return app.baseline;
    return app?.schedule ? app.schedule().cpm(project) : { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
  }, [app, project, app?.baseline, app?.leveled]);
  const kpis = useMemo(() => computeSimpleKpis(project, cpm, health, startISO), [project, cpm, health, startISO]);
  const liveSignals: Record<string, string> = useMemo(() => evaluateLiveSignals({ project, kpis: { ...kpis, spi: kpis.spi ?? undefined }, health }), [project, kpis, health]);

  const activeOrg = resolveActiveOrg(app);
  const [saved, setSaved] = useState<any>(() => loadLocalWorkflowStore(scope));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(activeOrg != null ? 'synced' : 'local');
  const [triggerStore, setTriggerStore] = useState<any>(() => loadLocalTriggerStore(scope));
  const [triggerSync, setTriggerSync] = useState<SyncStatus>(activeOrg != null ? 'synced' : 'local');
  const [bpId, setBpId] = useState<string>('weekly');
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [selectedTrans, setSelectedTrans] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'overview' | 'config' | 'runs' | 'triggers'>('overview');
  const [editMode, setEditMode] = useState(false);
  const [yamlOpen, setYamlOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'gates' | 'rework'>('all');
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState('');
  const [view, setView] = useState({ x: 40, y: 24, z: 0.85 });

  const viewport = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number } | null>(null);
  const needFit = useRef(true);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const triggerRef = useRef(triggerStore);
  triggerRef.current = triggerStore;
  const lastLaunchSeq = useRef(0);

  useEffect(() => {
    let alive = true;
    const local = loadLocalWorkflowStore(scope);
    const localTrg = loadLocalTriggerStore(scope);
    setSaved(local);
    setTriggerStore(localTrg);
    setActiveRunId(local.runs[0]?.id || '');
    setSelectedStage(null);
    setSelectedTrans(null);
    setRightTab('overview');
    needFit.current = true;
    loadWorkflowStore({ scope, org: activeOrg }).then(({ state, sync }) => {
      if (!alive) return;
      setSaved(state);
      setSyncStatus(sync);
      setActiveRunId((prev) => prev || state.runs[0]?.id || '');
    });
    loadTriggerStore({ scope, org: activeOrg }).then(({ state, sync }) => {
      if (!alive) return;
      setTriggerStore(state);
      setTriggerSync(sync);
    });
    return () => { alive = false; };
  }, [scope, activeOrg]);

  const commitStore = (updater: any) => {
    const prev = savedRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    savedRef.current = next;
    setSaved(next);
    if (activeOrg != null) setSyncStatus('saving');
    persistWorkflowStore(next, { scope, org: activeOrg }).then(({ sync }) => {
      setSyncStatus(sync);
    });
  };

  const commitTriggerStore = (updater: any) => {
    const prev = triggerRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    triggerRef.current = next;
    setTriggerStore(next);
    if (activeOrg != null) setTriggerSync('saving');
    persistTriggerStore(next, { scope, org: activeOrg }).then(({ sync }) => {
      setTriggerSync(sync);
    });
  };

  const bp = useMemo(
    () => applyBlueprintOverrides(bpId, saved.overrides, { hideAi, hideRep, hideRes }),
    [bpId, saved.overrides, hideAi, hideRep, hideRes],
  );
  const stageMap = useMemo<Record<string, any>>(() => Object.fromEntries(bp.stages.map((s: any) => [s.id, s])), [bp.stages]);
  const bpRuns: any[] = useMemo(() => saved.runs.filter((r: any) => r.bpId === bp.id), [saved.runs, bp.id]);
  const activeRun = useMemo(() => bpRuns.find((r) => r.id === activeRunId) || bpRuns[0] || null, [bpRuns, activeRunId]);
  const pendingRuns = useMemo(() => bpRuns.filter((r) => r.status === 'waiting_human'), [bpRuns]);
  const visitedStages = useMemo(() => new Set<string>(activeRun ? activeRun.timeline.map((t: any) => t.stage) : []), [activeRun]);
  const yamlText = useMemo(() => (yamlOpen ? serializeBlueprintYaml(bp) : ''), [yamlOpen, bp]);

  const stageRunCount = (id: string) => bpRuns.filter((r) => r.timeline.some((t: any) => t.stage === id)).length;
  const waitingAtStage = (id: string) => bpRuns.find((r) => r.status === 'waiting_human' && r.currentStage === id);

  const fitCanvas = () => {
    const el = viewport.current;
    if (!el || !el.clientWidth || !el.clientHeight || !bp.stages.length) return;
    const minX = 24;
    const minY = 12;
    const maxX = 520;
    const maxY = Math.max(...bp.stages.map((s: any) => s.y)) + 84;
    const w = maxX - minX;
    const h = maxY - minY;
    const z = limit(Math.min(1.02, (el.clientWidth - 48) / w, (el.clientHeight - 68) / h));
    setView({ z, x: (el.clientWidth - w * z) / 2 - minX * z, y: Math.max(48, (el.clientHeight - h * z) / 2 - minY * z) });
  };

  useLayoutEffect(() => {
    if (needFit.current) {
      needFit.current = false;
      fitCanvas();
    }
  }, [bpId, bp.stages.length]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const el = viewport.current;
    if (!el) return;
    const x = cx ?? el.clientWidth / 2;
    const y = cy ?? el.clientHeight / 2;
    setView((v) => {
      const z = limit(v.z * factor);
      return { z, x: x - (x - v.x) * z / v.z, y: y - (y - v.y) * z / v.z };
    });
  };

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      if (yamlOpen) return;
      e.preventDefault();
      const b = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [yamlOpen]);

  const startPan = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || yamlOpen) return;
    if ((e.target as Element).closest('.pw-stage, .pw-float-tl, .pw-float-tc, .pw-float-br, .pw-minimap')) return;
    e.preventDefault();
    viewport.current?.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
  };

  const movePan = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setView((v) => ({ ...v, x: d.vx + (e.clientX - d.sx), y: d.vy + (e.clientY - d.sy) }));
  };

  const endPan = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const selectStage = (id: string | null) => {
    setSelectedStage(id);
    setSelectedTrans(null);
    setRightTab(id ? 'config' : 'overview');
  };

  const updateStage = (stageId: string, field: string, value: any) => {
    commitStore((prev: any) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [bpId]: {
          ...(prev.overrides[bpId] || {}),
          [stageId]: {
            ...((prev.overrides[bpId] || {})[stageId] || {}),
            [field]: value,
          },
        },
      },
    }));
  };

  const resetOverrides = () => {
    commitStore((prev: any) => {
      const nextOv = { ...prev.overrides };
      delete nextOv[bpId];
      return { ...prev, overrides: nextOv };
    });
  };

  const handleStageQuickOpen = async (e: ReactMouseEvent<HTMLButtonElement>, stage: any) => {
    e.stopPropagation();
    if (stage.chatPlaybook) {
      if (onRevealChat) onRevealChat();
      if (onRunPlaybook) await onRunPlaybook(stage.chatPlaybook);
      return;
    }
    if (stage.openTarget) onOpenStep(stage.openTarget);
  };

  const handleAskSkedyStage = async (stage: any) => {
    if (onRevealChat) onRevealChat();
    if (stage.chatPlaybook && onRunPlaybook) {
      await onRunPlaybook(stage.chatPlaybook);
      return;
    }
    const prompt = `${stage.label} (${project?.name || ''}, DD ${kpis?.ddISO || ''}, Finish ${kpis?.finishISO || ''}): ${stage.prompt}`;
    const chat = app?.agentVals ? app.agentVals(app.state, false)?.agChat : null;
    if (chat && chat.value && chat.value !== 'rules' && typeof app?.agentSend === 'function') {
      await app.agentSend(prompt);
      return;
    }
    if (onRunPlaybook) await onRunPlaybook(stage.openTarget === 'checks' ? 'pb-logic' : stage.openTarget === 'res' ? 'pb-level' : stage.openTarget === 'canvas' ? 'pb-bl' : 'pb-brief');
  };

  const buildExecCtx = () => ({
    project,
    cpm,
    kpis: kpis as unknown as Record<string, unknown>,
    health,
    schedule: app?.schedule ? app.schedule() : null,
    order: app?.order,
    startISO,
    hideAi,
    modelConfig: app?.state?.agent?.model || null,
  });

  const upsertLiveRun = (snapshot: any, persist: boolean) => {
    const updater = (prev: any) => {
      const exists = prev.runs.some((r: any) => r.id === snapshot.id);
      const runs = exists
        ? prev.runs.map((r: any) => (r.id === snapshot.id ? snapshot : r))
        : [snapshot, ...prev.runs].slice(0, 20);
      return { ...prev, runs };
    };
    if (persist) {
      commitStore(updater);
    } else {
      setSaved((prev: any) => {
        const next = updater(prev);
        savedRef.current = next;
        return next;
      });
    }
    setActiveRunId(snapshot.id);
  };

  const handleNewRun = async () => {
    if (running || busy) return;
    setRunning(true);
    setSelectedStage(null);
    setRightTab('runs');
    try {
      const finalRun = await runBlueprint({
        bp,
        runNumber: bpRuns.length + 1,
        ctx: buildExecCtx(),
        hooks: { onUpdate: (snap) => upsertLiveRun(snap, false) },
      });
      upsertLiveRun(finalRun, true);
    } finally {
      setRunning(false);
    }
  };

  const handleGateDecision = async (run: any, decision: any) => {
    if (running) return;
    setRunning(true);
    try {
      const updated = await resumeBlueprintFromGate({
        run,
        decision,
        bp,
        ctx: buildExecCtx(),
        hooks: { onUpdate: (snap) => upsertLiveRun(snap, false) },
      });
      upsertLiveRun(updated, true);
    } finally {
      setRunning(false);
    }
  };

  const handleRetryStage = async (run: any, stageId: string) => {
    if (running) return;
    setRunning(true);
    try {
      const updated = await retryBlueprintStage({
        run,
        stageId,
        bp,
        ctx: buildExecCtx(),
        hooks: { onUpdate: (snap) => upsertLiveRun(snap, false) },
      });
      upsertLiveRun(updated, true);
    } finally {
      setRunning(false);
    }
  };

  const openPendingGate = () => {
    if (!pendingRuns.length) return;
    setActiveRunId(pendingRuns[0].id);
    setSelectedStage(null);
    setRightTab('runs');
  };

  const executeTriggeredRule = async (rule: any, mode = 'test', eventDetail = '') => {
    if (running || busy || !rule) return;
    const targetBp = rule.bpId === bp.id
      ? bp
      : applyBlueprintOverrides(rule.bpId, savedRef.current.overrides, { hideAi, hideRep, hideRes });
    const existingForBp = savedRef.current.runs.filter((r: any) => r.bpId === targetBp.id).length;
    setRunning(true);
    try {
      const evalRes = rule.kind === 'watchdog'
        ? evaluateWatchdogRule(rule, { project, cpm, kpis, health })
        : null;
      const finalRun = await runBlueprint({
        bp: targetBp,
        runNumber: existingForBp + 1,
        ctx: buildExecCtx(),
        hooks: { onUpdate: (snap) => upsertLiveRun(snap, false) },
      });
      upsertLiveRun(finalRun, true);
      const nowIso = new Date().toISOString();
      const lastStep = finalRun.timeline[finalRun.timeline.length - 1];
      const entry = {
        id: 'wd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        triggerId: rule.id,
        triggerLabel: rule.label || formatTriggerSummary(rule),
        triggerKind: rule.kind,
        bpId: targetBp.id,
        bpLabel: targetBp.label,
        runId: finalRun.id,
        runStatus: runStatusLabel(finalRun.status),
        mode,
        breached: evalRes ? evalRes.triggered : true,
        summary: evalRes
          ? `Watchdog (${evalRes.detail}) -> ${finalRun.title} (${runStatusLabel(finalRun.status)})`
          : `${formatTriggerSummary(rule)} -> ${finalRun.title} (${runStatusLabel(finalRun.status)})`,
        detail: eventDetail || (lastStep ? `${lastStep.stageLabel}: ${lastStep.out}` : finalRun.currentStage),
        at: nowIso,
      };
      commitTriggerStore((prev: any) => ({
        ...prev,
        rules: prev.rules.map((r: any) => (r.id === rule.id ? { ...r, lastFiredAt: nowIso, lastRunId: finalRun.id } : r)),
        logs: [entry, ...prev.logs].slice(0, 30),
      }));
    } finally {
      setRunning(false);
    }
  };

  const handleAddTriggerRule = (rule: any) => {
    commitTriggerStore((prev: any) => ({ ...prev, rules: [rule, ...prev.rules] }));
  };

  const handleToggleTriggerRule = (ruleId: string, enabled: boolean) => {
    commitTriggerStore((prev: any) => ({
      ...prev,
      rules: prev.rules.map((r: any) => (r.id === ruleId ? { ...r, enabled } : r)),
    }));
  };

  const handleDeleteTriggerRule = (ruleId: string) => {
    commitTriggerStore((prev: any) => ({
      ...prev,
      rules: prev.rules.filter((r: any) => r.id !== ruleId),
    }));
  };

  const handlePollOrgTriggers = async () => {
    if (activeOrg == null) return;
    const lastRuns: Record<string, number> = {};
    for (const r of triggerRef.current.rules) {
      if (r.lastFiredAt) {
        const ms = Date.parse(r.lastFiredAt);
        if (Number.isFinite(ms)) lastRuns['bp-trigger:' + r.id] = ms;
      }
    }
    const polled = await pollOrgTriggerEvents({
      org: activeOrg,
      rules: triggerRef.current.rules,
      lastRuns,
    });
    if (!polled.ok || !polled.matchedRules.length) return;
    for (const rule of polled.matchedRules) {
      await executeTriggeredRule(rule, rule.kind === 'cadence' ? 'cadence' : 'event', `Org event trigger (${polled.events.length} event(s))`);
    }
  };

  useEffect(() => {
    if (!driveLaunch || !driveLaunch.seq || driveLaunch.seq === lastLaunchSeq.current) return;
    lastLaunchSeq.current = driveLaunch.seq;
    if (driveLaunch.bpId && WORKFLOW_BLUEPRINTS.some((b: any) => b.id === driveLaunch.bpId)) {
      setBpId(driveLaunch.bpId);
      setSelectedStage(null);
      setSelectedTrans(null);
      setRightTab('runs');
      needFit.current = true;
      const targetBp = applyBlueprintOverrides(driveLaunch.bpId, savedRef.current.overrides, { hideAi, hideRep, hideRes });
      if (driveLaunch.runNow && !running && !busy) {
        setRunning(true);
        runBlueprint({
          bp: targetBp,
          runNumber: savedRef.current.runs.filter((r: any) => r.bpId === targetBp.id).length + 1,
          ctx: buildExecCtx(),
          hooks: { onUpdate: (snap) => upsertLiveRun(snap, false) },
        })
          .then((finalRun) => {
            upsertLiveRun(finalRun, true);
          })
          .catch(bestEffort('drive blueprint launch'))
          .finally(() => setRunning(false));
      }
    }
  }, [driveLaunch]);

  useEffect(() => {
    const onSchedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || null;
      if (!detail || !detail.kind) return;
      const rules = triggerRef.current.rules.filter((r: any) => r.enabled && r.bpId === bp.id);
      const matched = rules.find((r: any) => {
        if (detail.kind === 'import' && r.kind === 'import') {
          const fmt = String(detail.format || '').toLowerCase();
          return !fmt || !r.formats || r.formats.includes(fmt);
        }
        return detail.kind === 'schedule-update' && r.kind === 'schedule-update';
      });
      if (matched) {
        executeTriggeredRule(matched, 'event', detail.label || detail.kind).catch(bestEffort('schedule event trigger'));
      }
    };
    window.addEventListener('solv:schedule-event', onSchedEvent);
    return () => window.removeEventListener('solv:schedule-event', onSchedEvent);
  }, [bp.id]);

  const bpTriggerCount = useMemo(
    () => triggerStore.rules.filter((r: any) => r.bpId === bp.id && r.enabled).length,
    [triggerStore.rules, bp.id],
  );

  const selStageObj = selectedStage ? stageMap[selectedStage] : null;
  const topStages = bp.stages.filter((s: any) => !s.parent);

  return (
    <section className="pd-canvas pw-root" aria-label={W.workflows}>
      <div className="pd-tools pw-head">
        <div className="pw-crumb">
          <span className="pw-crumb-proj">{project?.name || ''}</span>
          <span className="pw-crumb-sep">/</span>
          <b>{W.title}</b>
          <span className="pw-ver">{bp.version}</span>
        </div>
        <select
          className="pw-select"
          aria-label={W.blueprintLabel}
          data-testid="wf-blueprint-select"
          value={bpId}
          disabled={running}
          onChange={(e) => {
            setBpId(e.target.value);
            setSelectedStage(null);
            setSelectedTrans(null);
            setRightTab('overview');
            needFit.current = true;
          }}
        >
          {WORKFLOW_BLUEPRINTS.map((item: any) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <span className="pd-space" />
        {onOpenDrive && (
          <button
            type="button"
            data-testid="wf-open-drive"
            onClick={onOpenDrive}
          >
            {W.driveBtn}
          </button>
        )}
        <button
          type="button"
          className={editMode ? 'pw-btn-on' : ''}
          aria-pressed={editMode}
          data-testid="wf-edit-toggle"
          onClick={() => {
            const next = !editMode;
            setEditMode(next);
            if (next && !selectedStage && bp.stages[1]) selectStage(bp.stages[1].id);
          }}
        >
          {editMode ? W.doneEdit : W.edit}
        </button>
        <button
          type="button"
          className="pw-btn-run"
          data-testid="wf-run-all"
          disabled={running || busy}
          onClick={handleNewRun}
        >
          {running ? W.running : W.newRun}
        </button>
        <button type="button" onClick={onBack}>{W.back}</button>
      </div>

      {pendingRuns.length > 0 && (
        <div className="pw-gate-banner" data-testid="wf-gate-banner">
          <span className="pw-gate-dot" />
          <span>
            <b>{pendingRuns.length === 1 ? W.reviewBannerSingle : `${pendingRuns.length} ${W.reviewBannerMany}`}</b>
            {' — '}{pendingRuns[0].title}{' '}{W.pausedAt}{' '}<b>{pendingRuns[0].currentStage}</b>
          </span>
          <span className="pd-space" />
          <button type="button" className="pw-btn-warn" data-testid="wf-review-gate" onClick={openPendingGate}>{W.reviewDecision}</button>
        </div>
      )}

      <div className="pw-split">
        <div
          ref={viewport}
          className="pd-viewport pw-viewport"
          tabIndex={0}
          data-testid="wf-canvas-viewport"
          aria-label={W.canvasAria}
          style={{
            backgroundPosition: `${view.x}px ${view.y}px`,
            backgroundSize: `${Math.max(12, 22 * view.z)}px ${Math.max(12, 22 * view.z)}px`,
          }}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onLostPointerCapture={endPan}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            const dir = ({ ArrowRight: [-50, 0], ArrowLeft: [50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] } as Record<string, [number, number]>)[e.key];
            if (dir) { e.preventDefault(); setView((v) => ({ ...v, x: v.x + dir[0], y: v.y + dir[1] })); }
            if (e.key === '+' || e.key === '=') zoomBy(1.18);
            if (e.key === '-') zoomBy(0.85);
            if (e.key === '0') fitCanvas();
          }}
        >
          <div className="pw-float-tl">
            <button type="button" className={minimapOpen ? 'pw-ico-on' : ''} data-testid="wf-minimap-toggle" onClick={() => setMinimapOpen((v) => !v)}>
              {W.minimap}
            </button>
          </div>

          {minimapOpen && (
            <div className="pw-minimap" data-testid="wf-minimap">
              <svg viewBox="0 0 560 920" aria-hidden="true">
                {bp.groups.map((g: any) => <rect key={g.id} x={g.x} y={g.y} width={g.w} height={g.h} rx="8" className="pw-mm-group" />)}
                {bp.stages.map((s: any) => (
                  <rect
                    key={s.id}
                    x={s.x}
                    y={s.y}
                    width={s.w}
                    height="48"
                    rx="6"
                    className={selectedStage === s.id ? 'pw-mm-node is-sel' : waitingAtStage(s.id) ? 'pw-mm-node is-gate' : 'pw-mm-node'}
                  />
                ))}
              </svg>
            </div>
          )}

          <div className="pw-float-tc">
            <button type="button" className={filter === 'all' ? 'pw-ico-on' : ''} onClick={() => setFilter('all')}>{W.filterAll}</button>
            <button type="button" className={filter === 'gates' ? 'pw-ico-on' : ''} onClick={() => setFilter('gates')}>{W.filterGates}</button>
            <button type="button" className={filter === 'rework' ? 'pw-ico-on' : ''} onClick={() => setFilter('rework')}>{W.filterRework}</button>
            <button type="button" className={yamlOpen ? 'pw-ico-on' : ''} data-testid="wf-yaml-toggle" onClick={() => setYamlOpen((v) => !v)}>{W.yamlToggle}</button>
          </div>

          <div className="pw-float-br">
            <button type="button" aria-label={W.zoomOut} onClick={() => zoomBy(0.85)}>−</button>
            <output>{Math.round(view.z * 100)}%</output>
            <button type="button" aria-label={W.zoomIn} onClick={() => zoomBy(1.18)}>+</button>
            <button type="button" data-testid="wf-fit" onClick={fitCanvas}>{W.fit}</button>
          </div>

          <div className="pd-plane" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }} data-testid="wf-canvas-plane">
            <svg className="pd-links pw-edges" width="1" height="1" aria-hidden="true">
              <defs>
                <marker id="pw-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" className="pw-arr-base" /></marker>
                <marker id="pw-arr-hi" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" className="pw-arr-hi" /></marker>
                <marker id="pw-arr-rw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" className="pw-arr-rw" /></marker>
              </defs>
              {bp.transitions.map((t: any) => {
                const hi = selectedTrans === t.id || (selectedStage && (t.from === selectedStage || t.to === selectedStage));
                const dim = (filter === 'rework' && !t.rework) || (filter === 'gates' && !stageMap[t.to]?.humanGate);
                const trav = !t.rework && visitedStages.has(t.from) && visitedStages.has(t.to);
                const cls = ['pw-edge', t.rework ? 'is-rework' : '', hi ? 'is-active' : '', trav ? 'is-traversed' : '', dim ? 'is-dim' : ''].filter(Boolean).join(' ');
                const mk = t.rework ? 'url(#pw-arr-rw)' : hi ? 'url(#pw-arr-hi)' : 'url(#pw-arr)';
                return <path key={t.id} className={cls} markerEnd={mk} d={edgePathD(t, stageMap)} />;
              })}
            </svg>

            {bp.groups.map((g: any) => (
              <div key={g.id} className="pw-group" style={{ left: g.x, top: g.y, width: g.w, height: g.h }}>
                <div className="pw-group-hd" onClick={() => selectStage(null)}>
                  <span>{g.label}</span>
                  <span className="pw-group-meta">{g.nestedLabel}</span>
                </div>
                <div className="pw-group-ft">{W.orchestratedBy} {g.worker}</div>
              </div>
            ))}

            {bp.stages.map((s: any) => {
              const cnt = stageRunCount(s.id);
              const waiting = waitingAtStage(s.id);
              const isRunningNow = activeRun?.status === 'running' && activeRun.currentStage === s.id;
              const isFailedNow = activeRun?.status === 'failed' && activeRun.currentStage === s.id;
              const isSel = selectedStage === s.id;
              const dim = (filter === 'gates' && !s.humanGate) || (filter === 'rework' && !bp.transitions.some((t: any) => t.rework && (t.from === s.id || t.to === s.id)));
              const cls = [
                'pw-stage',
                s.type === 'terminal' ? 'is-terminal' : '',
                isSel ? 'is-sel' : '',
                isRunningNow ? 'is-running' : isFailedNow ? 'is-failed' : waiting ? 'is-gate' : visitedStages.has(s.id) ? 'is-done' : '',
                dim ? 'is-dim' : '',
              ].filter(Boolean).join(' ');
              const live = liveSignals[s.id] || s.desc;
              return (
                <div
                  key={s.id}
                  data-testid={'wf-node-' + s.id}
                  className={cls}
                  style={{ left: s.x, top: s.y, width: s.w }}
                  onClick={(e) => { e.stopPropagation(); selectStage(s.id); }}
                >
                  <div className="pw-stage-row">
                    <span className={'pw-stage-ico ' + (s.humanGate ? 'is-gate' : '')}>{s.icon}</span>
                    <span className="pw-stage-name">{s.label}</span>
                    <span className="pw-stage-runs" data-testid={'wf-runs-' + s.id}>
                      {isRunningNow ? <span className="pw-pip is-running" /> : isFailedNow ? <span className="pw-pip is-failed" /> : waiting ? <span className="pw-pip is-gate" /> : cnt > 0 ? <span className="pw-pip is-done" /> : null}
                      {formatRunCount(cnt)}
                    </span>
                    {s.legacyId && (
                      <button
                        type="button"
                        className="pw-quick-open"
                        data-testid={'desk-flow-' + s.legacyId}
                        title={s.chatPlaybook ? W.runInChat : `${W.openToolPrefix} ${s.tool}`}
                        aria-label={s.chatPlaybook ? `${W.runInChat}: ${s.label}` : `${W.openToolPrefix} ${s.tool}`}
                        onClick={(e) => handleStageQuickOpen(e, s)}
                      >
                        ↗
                      </button>
                    )}
                  </div>
                  <div className="pw-stage-sub">
                    <span>{s.worker}</span>
                    {' · '}
                    <span className="pw-stage-live" data-testid={'wf-metric-' + s.id}>{live}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {yamlOpen && (
            <div className="pw-yaml-pane" data-testid="wf-yaml-pane">
              <div className="pw-yaml-card">
                <div className="pw-yaml-hd">
                  <span>{W.yamlTitle}</span>
                  <span>{editMode ? W.yamlEditing : W.yamlReadOnly}</span>
                </div>
                <pre data-testid="wf-yaml-code">{yamlText}</pre>
              </div>
            </div>
          )}
        </div>

        <aside className="pw-rpanel" data-testid="wf-rpanel">
          <div className="pw-rp-tabs">
            {selStageObj ? (
              <>
                <button type="button" className={rightTab === 'config' ? 'is-on' : ''} data-testid="wf-tab-config" onClick={() => setRightTab('config')}>{W.tabConfig}</button>
                <button type="button" className={rightTab === 'runs' ? 'is-on' : ''} data-testid="wf-tab-runs" onClick={() => setRightTab('runs')}>
                  {W.tabRuns} <span className={'pw-cnt ' + (pendingRuns.length ? 'is-warn' : '')}>{stageRunCount(selStageObj.id)}</span>
                </button>
                <button type="button" className={rightTab === 'triggers' ? 'is-on' : ''} data-testid="wf-tab-triggers" onClick={() => setRightTab('triggers')}>
                  {W.tabTriggers} <span className="pw-cnt">{bpTriggerCount}</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" className={rightTab === 'overview' ? 'is-on' : ''} data-testid="wf-tab-overview" onClick={() => setRightTab('overview')}>{W.tabOverview}</button>
                <button type="button" className={rightTab === 'runs' ? 'is-on' : ''} data-testid="wf-tab-runs" onClick={() => setRightTab('runs')}>
                  {W.tabRuns} <span className={'pw-cnt ' + (pendingRuns.length ? 'is-warn' : '')}>{bpRuns.length}</span>
                </button>
                <button type="button" className={rightTab === 'triggers' ? 'is-on' : ''} data-testid="wf-tab-triggers" onClick={() => setRightTab('triggers')}>
                  {W.tabTriggers} <span className="pw-cnt">{bpTriggerCount}</span>
                </button>
              </>
            )}
          </div>

          <div className="pw-rp-body">
            {!selStageObj && rightTab === 'overview' && (
              <>
                <div>
                  <div className="pw-sec-hd"><span>{W.stagesHeading}</span><span>{bp.stages.length}</span></div>
                  {topStages.map((s: any) => (
                    <React.Fragment key={s.id}>
                      <div className="pw-tree-item" data-testid={'wf-tree-' + s.id} onClick={() => selectStage(s.id)}>
                        <span>{s.icon}</span><span>{s.label}</span><span className="pw-tree-r">{formatRunCount(stageRunCount(s.id))}</span>
                      </div>
                      {(s.id === 'contractor-sync' || (bp.id !== 'weekly' && s.id === 'start')) && bp.groups.map((g: any) => (
                        <React.Fragment key={g.id}>
                          <div className="pw-tree-item is-group"><span>{g.label}</span><span className="pw-tree-r">{g.nestedLabel}</span></div>
                          {bp.stages.filter((ns: any) => ns.parent === g.id).map((ns: any) => (
                            <div key={ns.id} className="pw-tree-item is-indent" data-testid={'wf-tree-' + ns.id} onClick={() => selectStage(ns.id)}>
                              <span>{ns.icon}</span><span>{ns.label}</span>
                              <span className="pw-tree-r">{ns.humanGate ? W.gateBadge : formatRunCount(stageRunCount(ns.id))}</span>
                            </div>
                          ))}
                        </React.Fragment>
                      ))}
                    </React.Fragment>
                  ))}
                </div>

                <div>
                  <div className="pw-sec-hd"><span>{W.transitionsHeading}</span><span>{bp.transitions.length}</span></div>
                  {bp.transitions.map((t: any) => (
                    <div
                      key={t.id}
                      className={'pw-trans-item ' + (selectedTrans === t.id ? 'is-sel' : '')}
                      onClick={() => setSelectedTrans((curr) => (curr === t.id ? null : t.id))}
                    >
                      <span>↗</span><span>{t.from} → {t.to}</span>
                      {t.rework && <span className="pw-rw-badge">{W.reworkBadge}</span>}
                    </div>
                  ))}
                </div>
              </>
            )}

            {selStageObj && rightTab === 'config' && (
              <div className="pw-cfg" data-testid="wf-stage-config">
                <button type="button" className="pw-back-link" onClick={() => selectStage(null)}>← {selStageObj.parent || W.tabOverview}</button>
                <h3 className="pw-cfg-title"><span>{selStageObj.icon}</span> {selStageObj.label}</h3>
                <p className="pw-cfg-desc">{selStageObj.desc}</p>
                <div className="pw-live-box">
                  <b>{W.liveSignalLabel}:</b> {liveSignals[selStageObj.id] || ''}
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.workerLabel}</div>
                  {editMode ? (
                    <select
                      className="pw-cfg-val"
                      data-testid="wf-edit-worker"
                      value={selStageObj.worker}
                      onChange={(e) => updateStage(selStageObj.id, 'worker', e.target.value)}
                    >
                      {WORKERS.map((w: string) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  ) : (
                    <div className="pw-cfg-val">{selStageObj.worker}</div>
                  )}
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.promptLabel}</div>
                  {editMode ? (
                    <textarea
                      className="pw-cfg-prompt"
                      data-testid="wf-edit-prompt"
                      rows={4}
                      value={selStageObj.prompt}
                      onChange={(e) => updateStage(selStageObj.id, 'prompt', e.target.value)}
                    />
                  ) : (
                    <div className="pw-cfg-prompt">{selStageObj.prompt}</div>
                  )}
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.humanGateLabel}</div>
                  <label className="pw-toggle-row">
                    <span>{W.humanGateDesc}</span>
                    <input
                      type="checkbox"
                      data-testid="wf-edit-gate"
                      checked={Boolean(selStageObj.humanGate)}
                      disabled={!editMode}
                      onChange={(e) => updateStage(selStageObj.id, 'humanGate', e.target.checked)}
                    />
                  </label>
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.transitionsHeading} ({bp.transitions.filter((t: any) => t.from === selStageObj.id).length})</div>
                  {bp.transitions.filter((t: any) => t.from === selStageObj.id).length ? (
                    bp.transitions.filter((t: any) => t.from === selStageObj.id).map((t: any) => (
                      <div key={t.id} className="pw-trans-wrap">
                        <div className="pw-trans-item" onClick={() => setSelectedTrans(t.id)}>
                          <span>↗</span><span>{t.from} → {t.to}</span>
                          {t.rework && <span className="pw-rw-badge">{W.reworkBadge}</span>}
                        </div>
                        <div className="pw-trans-rule">{t.rule}</div>
                      </div>
                    ))
                  ) : (
                    <div className="pw-cfg-desc">{W.terminalStage}</div>
                  )}
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.contractLabel}</div>
                  <div className="pw-cfg-prompt">
                    <div><b>{W.inPrefix}</b> {selStageObj.inputs}</div>
                    <div><b>{W.outPrefix}</b> {selStageObj.outputs}</div>
                  </div>
                </div>
                <div className="pw-cfg-actions">
                  {selStageObj.openTarget && (
                    <button type="button" onClick={(e) => handleStageQuickOpen(e, selStageObj)}>
                      {selStageObj.chatPlaybook ? W.runInChat : `${W.openToolPrefix} ${selStageObj.tool} ↗`}
                    </button>
                  )}
                  {!hideAi && (
                    <button type="button" data-testid="wf-ask-skedy" disabled={busy} onClick={() => handleAskSkedyStage(selStageObj)}>
                      {W.askSkedyBtn}
                    </button>
                  )}
                  {editMode && saved.overrides[bpId] && (
                    <button type="button" onClick={resetOverrides}>{W.resetBlueprint}</button>
                  )}
                </div>
              </div>
            )}

            {rightTab === 'triggers' && (
              <WorkflowTriggerPanel
                bpId={bp.id}
                bpLabel={bp.label}
                org={activeOrg}
                syncStatus={triggerSync}
                rules={triggerStore.rules}
                logs={triggerStore.logs}
                project={project}
                cpm={cpm}
                kpis={kpis}
                health={health}
                running={Boolean(running || busy)}
                onAddRule={handleAddTriggerRule}
                onToggleRule={handleToggleTriggerRule}
                onDeleteRule={handleDeleteTriggerRule}
                onTestTrigger={(rule) => executeTriggeredRule(rule, 'test')}
                onPollOrgTriggers={activeOrg != null ? handlePollOrgTriggers : undefined}
                onOpenRun={(runId) => {
                  setActiveRunId(runId);
                  setSelectedStage(null);
                  setRightTab('runs');
                }}
                onOpenInbox={() => onOpenStep && onOpenStep('inbox')}
              />
            )}

            {rightTab === 'runs' && (
              <div className="pw-runs-pane" data-testid="wf-runs-pane">
                {bpRuns.length === 0 ? (
                  <p className="pw-cfg-desc">{W.noRunsYet}</p>
                ) : (
                  <>
                    {bpRuns.map((r) => (
                      <div
                        key={r.id}
                        data-testid="wf-run-card"
                        className={'pw-run-card ' + (activeRun?.id === r.id ? 'is-sel' : '')}
                        onClick={() => setActiveRunId(r.id)}
                      >
                        <div className="pw-run-top">
                          <span>{r.title}</span>
                          <span className={'pw-pill ' + runStatusClass(r.status)}>
                            {runStatusLabel(r.status)}
                          </span>
                        </div>
                        <div className="pw-tl-meta">
                          {r.startedAt} · {r.duration} · {W.stageLabel}: <b>{r.currentStage}</b>
                          {r.reworkCount > 0 ? ` · ${r.reworkCount} ${W.reworkCountLabel}` : ''}
                        </div>
                      </div>
                    ))}

                    {activeRun && activeRun.status === 'waiting_human' && (
                      <WorkflowGateCard
                        bp={bp}
                        run={activeRun}
                        running={running}
                        onDecide={(decision) => handleGateDecision(activeRun, decision)}
                      />
                    )}

                    {activeRun && (
                      <>
                        <div className="pw-sec-hd"><span>{W.timelineHeading}</span><span>{activeRun.timeline.length} {W.stepsUnit}</span></div>
                        <div className="pw-timeline" data-testid="wf-timeline">
                          {activeRun.timeline.map((step: any, idx: number) => {
                            const chips = metricChipsOf(step.metrics);
                            return (
                              <div key={step.id || (step.stage + '-' + idx)} className="pw-tl-step" data-testid={'wf-tl-' + step.stage}>
                                <span className={'pw-tl-dot is-' + step.status} />
                                <div className="pw-tl-title">
                                  <span>{step.stageLabel || step.stage}</span>
                                  <span className="pw-tl-meta">{step.dur}</span>
                                </div>
                                <div className="pw-tl-meta">
                                  <span>{step.worker}</span>
                                  {step.engine && <span className="pw-tl-engine">{step.engine}</span>}
                                </div>
                                <div className="pw-tl-out">{step.out}</div>
                                {chips.length > 0 && (
                                  <div className="pw-tl-metrics">
                                    {chips.map((c) => (
                                      <span key={c.key} className="pw-metric-chip">{c.key}: {c.value}</span>
                                    ))}
                                  </div>
                                )}
                                {step.note && <div className="pw-tl-note">{step.note}</div>}
                                {step.status === 'failed' && activeRun.status === 'failed' && (
                                  <div className="pw-tl-actions">
                                    <button
                                      type="button"
                                      className="pw-btn-warn"
                                      data-testid="wf-retry-stage"
                                      disabled={running}
                                      onClick={() => handleRetryStage(activeRun, step.stage)}
                                    >
                                      {W.retryStage}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <div className="pw-sec-hd"><span>{W.artifactsHeading}</span><span>{activeRun.artifacts.length}</span></div>
                        {activeRun.artifacts.map((a: any, idx: number) => (
                          <div key={a.name + idx} className="pw-artifact">
                            <span>{a.name}</span>
                            <span className="pw-pill is-running">{a.kind}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer>
        <span>{W.footerNote} · <b>{bp.label}</b></span>
        <span className="pw-sync-badge" data-testid="wf-sync-status">{syncStatusLabel(syncStatus)}</span>
      </footer>
    </section>
  );
}
