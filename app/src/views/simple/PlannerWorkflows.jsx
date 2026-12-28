import React, { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react';
import * as E from '../../engine/engine.js';
import { bestEffort } from '../../util/safe.js';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.js';
import { runSimplePlaybook, runCadencePlaybook } from '../../agent/simplePlaybooks.js';
import {
  WF_TEXT as W,
  WORKERS,
  WORKFLOW_BLUEPRINTS,
  applyBlueprintOverrides,
  evaluateLiveSignals,
  serializeBlueprintYaml,
  edgePathD,
  formatRunCount,
  createRunRecord,
  applyGateDecision,
} from './plannerWorkflows.js';

const limit = z => Math.min(1.8, Math.max(0.38, z));

function loadStore(key, fb) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key));
    return raw && typeof raw === 'object' ? raw : fb;
  } catch {
    return fb;
  }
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
  onBack,
  onRevealChat,
}) {
  const startISO = app?.state?.startDate || '2026-06-15';
  const cpm = useMemo(() => {
    if (!project || !(project.activities || []).length) return { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
    if (app?.leveled && app.leveled.ok) return app.leveled;
    if (app?.baseline && app.baseline.ok && app.baseline.S && app.baseline.TF) return app.baseline;
    return app?.schedule ? app.schedule().cpm(project) : { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
  }, [app, project, app?.baseline, app?.leveled]);
  const kpis = useMemo(() => computeSimpleKpis(project, cpm, health, startISO), [project, cpm, health, startISO]);
  const liveSignals = useMemo(() => evaluateLiveSignals({ project, kpis, health }), [project, kpis, health]);

  const storeKey = `solv.warpWorkflows.v1:${scope}`;
  const [saved, setSaved] = useState(() => loadStore(storeKey, { overrides: {}, runs: [] }));
  const [bpId, setBpId] = useState('weekly');
  const [selectedStage, setSelectedStage] = useState(null);
  const [selectedTrans, setSelectedTrans] = useState(null);
  const [rightTab, setRightTab] = useState('overview');
  const [editMode, setEditMode] = useState(false);
  const [yamlOpen, setYamlOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState('');
  const [view, setView] = useState({ x: 40, y: 24, z: 0.85 });

  const viewport = useRef(null);
  const drag = useRef(null);
  const needFit = useRef(true);

  useEffect(() => {
    const next = loadStore(storeKey, { overrides: {}, runs: [] });
    setSaved(next);
    setActiveRunId(next.runs[0]?.id || '');
    setSelectedStage(null);
    setSelectedTrans(null);
    setRightTab('overview');
    needFit.current = true;
  }, [storeKey]);

  useLayoutEffect(() => {
    try { sessionStorage.setItem(storeKey, JSON.stringify(saved)); } catch (err) { bestEffort('planner workflows session save')(err); }
  }, [saved, storeKey]);

  const bp = useMemo(
    () => applyBlueprintOverrides(bpId, saved.overrides, { hideAi, hideRep, hideRes }),
    [bpId, saved.overrides, hideAi, hideRep, hideRes],
  );
  const stageMap = useMemo(() => Object.fromEntries(bp.stages.map(s => [s.id, s])), [bp.stages]);
  const bpRuns = useMemo(() => saved.runs.filter(r => r.bpId === bp.id), [saved.runs, bp.id]);
  const activeRun = useMemo(() => bpRuns.find(r => r.id === activeRunId) || bpRuns[0] || null, [bpRuns, activeRunId]);
  const pendingRuns = useMemo(() => bpRuns.filter(r => r.status === 'waiting_human'), [bpRuns]);
  const visitedStages = useMemo(() => new Set(activeRun ? activeRun.timeline.map(t => t.stage) : []), [activeRun]);
  const yamlText = useMemo(() => (yamlOpen ? serializeBlueprintYaml(bp) : ''), [yamlOpen, bp]);

  const stageRunCount = id => bpRuns.filter(r => r.timeline.some(t => t.stage === id)).length;
  const waitingAtStage = id => bpRuns.find(r => r.status === 'waiting_human' && r.currentStage === id);

  const fitCanvas = () => {
    const el = viewport.current;
    if (!el || !el.clientWidth || !el.clientHeight || !bp.stages.length) return;
    const minX = 24;
    const minY = 12;
    const maxX = 520;
    const maxY = Math.max(...bp.stages.map(s => s.y)) + 84;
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

  const zoomBy = (factor, cx, cy) => {
    const el = viewport.current;
    if (!el) return;
    const x = cx ?? el.clientWidth / 2;
    const y = cy ?? el.clientHeight / 2;
    setView(v => {
      const z = limit(v.z * factor);
      return { z, x: x - (x - v.x) * z / v.z, y: y - (y - v.y) * z / v.z };
    });
  };

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return undefined;
    const onWheel = e => {
      if (yamlOpen) return;
      e.preventDefault();
      const b = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [yamlOpen]);

  const startPan = e => {
    if (e.button !== 0 || yamlOpen) return;
    if (e.target.closest('.pw-stage, .pw-float-tl, .pw-float-tc, .pw-float-br, .pw-minimap')) return;
    e.preventDefault();
    viewport.current?.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
  };

  const movePan = e => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setView(v => ({ ...v, x: d.vx + (e.clientX - d.sx), y: d.vy + (e.clientY - d.sy) }));
  };

  const endPan = e => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const selectStage = id => {
    setSelectedStage(id);
    setSelectedTrans(null);
    setRightTab(id ? 'config' : 'overview');
  };

  const updateStage = (stageId, field, value) => {
    setSaved(prev => ({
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
    setSaved(prev => {
      const nextOv = { ...prev.overrides };
      delete nextOv[bpId];
      return { ...prev, overrides: nextOv };
    });
  };

  const handleStageQuickOpen = async (e, stage) => {
    e.stopPropagation();
    if (stage.chatPlaybook) {
      if (onRevealChat) onRevealChat();
      if (onRunPlaybook) await onRunPlaybook(stage.chatPlaybook);
      return;
    }
    if (stage.openTarget) onOpenStep(stage.openTarget);
  };

  const handleAskSkedyStage = async stage => {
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

  const handleNewRun = async () => {
    if (running || busy) return;
    setRunning(true);
    try {
      const ctx = { project, cpm, schedule: app.schedule(), order: app.order, startISO };
      const blOut = !hideAi ? await runSimplePlaybook('pb-bl', ctx) : null;
      const briefOut = !hideAi && bp.id === 'weekly' ? await runSimplePlaybook('pb-brief', ctx) : null;
      const monthlyOut = !hideAi && bp.id === 'monthly' ? await runCadencePlaybook('cadence-monthly', { E, project, startISO }) : null;
      const record = createRunRecord({
        bp,
        runNumber: bpRuns.length + 1,
        project,
        kpis,
        health,
        blOut,
        briefOut,
        monthlyOut,
      });
      setSaved(prev => ({ ...prev, runs: [record, ...prev.runs].slice(0, 20) }));
      setActiveRunId(record.id);
      setSelectedStage(null);
      setRightTab('runs');
    } finally {
      setRunning(false);
    }
  };

  const handleGateDecision = async (run, action) => {
    setRunning(true);
    try {
      const ctx = { project, cpm, schedule: app.schedule(), order: app.order, startISO };
      const briefOut = action === 'approve_review' && !hideAi ? await runSimplePlaybook('pb-brief', ctx) : null;
      const blOut = action === 'rework_recovery' && !hideAi ? await runSimplePlaybook('pb-bl', ctx) : null;
      const updated = applyGateDecision(run, action, { bp, kpis, briefOut, blOut });
      setSaved(prev => ({ ...prev, runs: prev.runs.map(r => (r.id === run.id ? updated : r)) }));
      setActiveRunId(updated.id);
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

  const selStageObj = selectedStage ? stageMap[selectedStage] : null;
  const topStages = bp.stages.filter(s => !s.parent);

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
          onChange={e => {
            setBpId(e.target.value);
            setSelectedStage(null);
            setSelectedTrans(null);
            setRightTab('overview');
            needFit.current = true;
          }}
        >
          {WORKFLOW_BLUEPRINTS.map(item => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <span className="pd-space" />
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
          onKeyDown={e => {
            if (e.target !== e.currentTarget) return;
            const dir = { ArrowRight: [-50, 0], ArrowLeft: [50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] }[e.key];
            if (dir) { e.preventDefault(); setView(v => ({ ...v, x: v.x + dir[0], y: v.y + dir[1] })); }
            if (e.key === '+' || e.key === '=') zoomBy(1.18);
            if (e.key === '-') zoomBy(0.85);
            if (e.key === '0') fitCanvas();
          }}
        >
          <div className="pw-float-tl">
            <button type="button" className={minimapOpen ? 'pw-ico-on' : ''} data-testid="wf-minimap-toggle" onClick={() => setMinimapOpen(v => !v)}>
              {W.minimap}
            </button>
          </div>

          {minimapOpen && (
            <div className="pw-minimap" data-testid="wf-minimap">
              <svg viewBox="0 0 560 920" aria-hidden="true">
                {bp.groups.map(g => <rect key={g.id} x={g.x} y={g.y} width={g.w} height={g.h} rx="8" className="pw-mm-group" />)}
                {bp.stages.map(s => (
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
            <button type="button" className={yamlOpen ? 'pw-ico-on' : ''} data-testid="wf-yaml-toggle" onClick={() => setYamlOpen(v => !v)}>{W.yamlToggle}</button>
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
              {bp.transitions.map(t => {
                const hi = selectedTrans === t.id || (selectedStage && (t.from === selectedStage || t.to === selectedStage));
                const dim = (filter === 'rework' && !t.rework) || (filter === 'gates' && !stageMap[t.to]?.humanGate);
                const trav = !t.rework && visitedStages.has(t.from) && visitedStages.has(t.to);
                const cls = ['pw-edge', t.rework ? 'is-rework' : '', hi ? 'is-active' : '', trav ? 'is-traversed' : '', dim ? 'is-dim' : ''].filter(Boolean).join(' ');
                const mk = t.rework ? 'url(#pw-arr-rw)' : hi ? 'url(#pw-arr-hi)' : 'url(#pw-arr)';
                return <path key={t.id} className={cls} markerEnd={mk} d={edgePathD(t, stageMap)} />;
              })}
            </svg>

            {bp.groups.map(g => (
              <div key={g.id} className="pw-group" style={{ left: g.x, top: g.y, width: g.w, height: g.h }}>
                <div className="pw-group-hd" onClick={() => selectStage(null)}>
                  <span>{g.label}</span>
                  <span className="pw-group-meta">{g.nestedLabel}</span>
                </div>
                <div className="pw-group-ft">{W.orchestratedBy} {g.worker}</div>
              </div>
            ))}

            {bp.stages.map(s => {
              const cnt = stageRunCount(s.id);
              const waiting = waitingAtStage(s.id);
              const isSel = selectedStage === s.id;
              const dim = (filter === 'gates' && !s.humanGate) || (filter === 'rework' && !bp.transitions.some(t => t.rework && (t.from === s.id || t.to === s.id)));
              const cls = [
                'pw-stage',
                s.type === 'terminal' ? 'is-terminal' : '',
                isSel ? 'is-sel' : '',
                waiting ? 'is-gate' : visitedStages.has(s.id) ? 'is-done' : '',
                dim ? 'is-dim' : '',
              ].filter(Boolean).join(' ');
              const live = liveSignals[s.id] || s.desc;
              return (
                <div
                  key={s.id}
                  data-testid={'wf-node-' + s.id}
                  className={cls}
                  style={{ left: s.x, top: s.y, width: s.w }}
                  onClick={e => { e.stopPropagation(); selectStage(s.id); }}
                >
                  <div className="pw-stage-row">
                    <span className={'pw-stage-ico ' + (s.humanGate ? 'is-gate' : '')}>{s.icon}</span>
                    <span className="pw-stage-name">{s.label}</span>
                    <span className="pw-stage-runs" data-testid={'wf-runs-' + s.id}>
                      {waiting ? <span className="pw-pip is-gate" /> : cnt > 0 ? <span className="pw-pip is-done" /> : null}
                      {formatRunCount(cnt)}
                    </span>
                    {s.legacyId && (
                      <button
                        type="button"
                        className="pw-quick-open"
                        data-testid={'desk-flow-' + s.legacyId}
                        title={s.chatPlaybook ? W.runInChat : `${W.openToolPrefix} ${s.tool}`}
                        aria-label={s.chatPlaybook ? `${W.runInChat}: ${s.label}` : `${W.openToolPrefix} ${s.tool}`}
                        onClick={e => handleStageQuickOpen(e, s)}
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
              </>
            ) : (
              <>
                <button type="button" className={rightTab === 'overview' ? 'is-on' : ''} data-testid="wf-tab-overview" onClick={() => setRightTab('overview')}>{W.tabOverview}</button>
                <button type="button" className={rightTab === 'runs' ? 'is-on' : ''} data-testid="wf-tab-runs" onClick={() => setRightTab('runs')}>
                  {W.tabRuns} <span className={'pw-cnt ' + (pendingRuns.length ? 'is-warn' : '')}>{bpRuns.length}</span>
                </button>
              </>
            )}
          </div>

          <div className="pw-rp-body">
            {!selStageObj && rightTab === 'overview' && (
              <>
                <div>
                  <div className="pw-sec-hd"><span>{W.stagesHeading}</span><span>{bp.stages.length}</span></div>
                  {topStages.map(s => (
                    <React.Fragment key={s.id}>
                      <div className="pw-tree-item" onClick={() => selectStage(s.id)}>
                        <span>{s.icon}</span><span>{s.label}</span><span className="pw-tree-r">{formatRunCount(stageRunCount(s.id))}</span>
                      </div>
                      {(s.id === 'contractor-sync' || (bp.id !== 'weekly' && s.id === 'start')) && bp.groups.map(g => (
                        <React.Fragment key={g.id}>
                          <div className="pw-tree-item is-group"><span>{g.label}</span><span className="pw-tree-r">{g.nestedLabel}</span></div>
                          {bp.stages.filter(ns => ns.parent === g.id).map(ns => (
                            <div key={ns.id} className="pw-tree-item is-indent" onClick={() => selectStage(ns.id)}>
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
                  {bp.transitions.map(t => (
                    <div
                      key={t.id}
                      className={'pw-trans-item ' + (selectedTrans === t.id ? 'is-sel' : '')}
                      onClick={() => setSelectedTrans(curr => (curr === t.id ? null : t.id))}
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
                      onChange={e => updateStage(selStageObj.id, 'worker', e.target.value)}
                    >
                      {WORKERS.map(w => <option key={w} value={w}>{w}</option>)}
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
                      onChange={e => updateStage(selStageObj.id, 'prompt', e.target.value)}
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
                      onChange={e => updateStage(selStageObj.id, 'humanGate', e.target.checked)}
                    />
                  </label>
                </div>
                <div className="pw-cfg-block">
                  <div className="pw-cfg-label">{W.transitionsHeading} ({bp.transitions.filter(t => t.from === selStageObj.id).length})</div>
                  {bp.transitions.filter(t => t.from === selStageObj.id).length ? (
                    bp.transitions.filter(t => t.from === selStageObj.id).map(t => (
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
                    <button type="button" onClick={e => handleStageQuickOpen(e, selStageObj)}>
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

            {rightTab === 'runs' && (
              <div className="pw-runs-pane" data-testid="wf-runs-pane">
                {bpRuns.length === 0 ? (
                  <p className="pw-cfg-desc">{W.noRunsYet}</p>
                ) : (
                  <>
                    {bpRuns.map(r => (
                      <div
                        key={r.id}
                        data-testid="wf-run-card"
                        className={'pw-run-card ' + (activeRun?.id === r.id ? 'is-sel' : '')}
                        onClick={() => setActiveRunId(r.id)}
                      >
                        <div className="pw-run-top">
                          <span>{r.title}</span>
                          <span className={'pw-pill ' + (r.status === 'completed' ? 'is-done' : 'is-attention')}>
                            {r.status === 'completed' ? W.statusCompleted : W.statusNeedsReview}
                          </span>
                        </div>
                        <div className="pw-tl-meta">
                          {r.startedAt} · {r.duration} · {W.stageLabel}: <b>{r.currentStage}</b>
                          {r.reworkCount > 0 ? ` · ${r.reworkCount} ${W.reworkCountLabel}` : ''}
                        </div>
                      </div>
                    ))}

                    {activeRun && activeRun.status === 'waiting_human' && (
                      <div className="pw-gate-card" data-testid="wf-gate-card">
                        <h4>✋ {W.humanGateLabel} · {activeRun.currentStage}</h4>
                        {activeRun.currentStage === 'planner-review' && (
                          <>
                            <button type="button" className="pw-choice is-rec" data-testid="wf-gate-approve" disabled={running} onClick={() => handleGateDecision(activeRun, 'approve_review')}>
                              <b>{W.gateApproveReview}</b>
                              <small>{W.gateApproveReviewHint}</small>
                            </button>
                            <button type="button" className="pw-choice" data-testid="wf-gate-rework" disabled={running} onClick={() => handleGateDecision(activeRun, 'rework_recovery')}>
                              <b>{W.gateReworkRecovery}</b>
                              <small>{W.gateReworkRecoveryHint}</small>
                            </button>
                            <button type="button" className="pw-choice" disabled={running} onClick={() => handleGateDecision(activeRun, 'rework_logic')}>
                              <b>{W.gateReworkLogic}</b>
                              <small>{W.gateReworkLogicHint}</small>
                            </button>
                          </>
                        )}
                        {activeRun.currentStage === 'publish-gate' && (
                          <button type="button" className="pw-choice is-rec" data-testid="wf-gate-publish" disabled={running} onClick={() => handleGateDecision(activeRun, 'approve_publish')}>
                            <b>{W.gateApprovePublish}</b>
                            <small>{W.gateApprovePublishHint}</small>
                          </button>
                        )}
                        {activeRun.currentStage === 'coord-gate' && (
                          <>
                            <button type="button" className="pw-choice is-rec" data-testid="wf-gate-approve" disabled={running} onClick={() => handleGateDecision(activeRun, 'approve_coord')}>
                              <b>{W.gateApproveCoord}</b>
                              <small>{W.gateApproveCoordHint}</small>
                            </button>
                            <button type="button" className="pw-choice" data-testid="wf-gate-rework" disabled={running} onClick={() => handleGateDecision(activeRun, 'rework_coord')}>
                              <b>{W.gateReworkCoord}</b>
                              <small>{W.gateReworkCoordHint}</small>
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {activeRun && (
                      <>
                        <div className="pw-sec-hd"><span>{W.timelineHeading}</span><span>{activeRun.timeline.length} {W.stepsUnit}</span></div>
                        <div className="pw-timeline" data-testid="wf-timeline">
                          {activeRun.timeline.map((step, idx) => (
                            <div key={step.stage + '-' + idx} className="pw-tl-step">
                              <span className={'pw-tl-dot is-' + step.status} />
                              <div className="pw-tl-title"><span>{step.stage}</span><span className="pw-tl-meta">{step.dur}</span></div>
                              <div className="pw-tl-meta">{step.worker}</div>
                              <div className="pw-tl-out">{step.out}</div>
                            </div>
                          ))}
                        </div>
                        <div className="pw-sec-hd"><span>{W.artifactsHeading}</span><span>{activeRun.artifacts.length}</span></div>
                        {activeRun.artifacts.map((a, idx) => (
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
      </footer>
    </section>
  );
}
