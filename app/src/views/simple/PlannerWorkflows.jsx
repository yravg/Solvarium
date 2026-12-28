import React, { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react';
import * as E from '../../engine/engine.js';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.js';
import { runSimplePlaybook, runCadencePlaybook } from '../../agent/simplePlaybooks.js';
import {
  WF_TEXT as W,
  WORKFLOW_BLUEPRINTS,
  NODE_W,
  NODE_H,
  evaluateWorkflow,
  buildLocalStepCheck,
  formatRunCount,
  edgePath,
} from './plannerWorkflows.js';

const limit = z => Math.min(2, Math.max(0.28, z));

function loadLayout(key) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key));
    if (raw && typeof raw === 'object' && raw.positions && typeof raw.positions === 'object') return raw;
  } catch { /* ignore storage errors */ }
  return { positions: {}, view: null };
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
  const [bpId, setBpId] = useState('weekly');
  const [viewMode, setViewMode] = useState(() => (typeof window !== 'undefined' && window.matchMedia('(max-width:720px)').matches ? 'list' : 'canvas'));
  const [selectedId, setSelectedId] = useState('coord');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [runs, setRuns] = useState({});
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState('');
  const [runProgress, setRunProgress] = useState({ done: 0, total: 0 });
  const [lastBatchAt, setLastBatchAt] = useState('');
  const [stopped, setStopped] = useState(false);
  const stopRef = useRef(false);

  const storageKey = `solv.plannerWorkflows.v1:${scope}:${bpId}`;
  const [layout, setLayout] = useState(() => loadLayout(storageKey));
  const viewport = useRef(null);
  const drag = useRef(null);
  const needFit = useRef(true);

  useEffect(() => {
    setLayout(loadLayout(storageKey));
    needFit.current = true;
  }, [storageKey]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width:720px)');
    const onChange = () => { if (mq.matches) { setViewMode('list'); setInspectorOpen(false); } };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const model = useMemo(() => evaluateWorkflow({
    blueprintId: bpId, project, kpis, health, runs, activeRunId, stopped, hideAi, hideRep, hideRes,
  }), [bpId, project, kpis, health, runs, activeRunId, stopped, hideAi, hideRep, hideRes]);

  const positioned = useMemo(() => model.steps.map(s => ({
    ...s,
    pos: layout.positions[s.id] || s.defaultPos,
  })), [model.steps, layout.positions]);

  const byId = useMemo(() => Object.fromEntries(positioned.map(s => [s.id, s])), [positioned]);
  const selected = byId[selectedId] || positioned[0] || null;

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  const view = layout.view || { x: 20, y: 20, z: 0.92 };
  const patchLayout = patch => setLayout(prev => ({ ...prev, ...patch }));

  const fit = () => {
    const el = viewport.current;
    if (!el || !positioned.length || !el.clientWidth || !el.clientHeight) return;
    const minX = Math.min(...positioned.map(n => n.pos.x));
    const minY = Math.min(...positioned.map(n => n.pos.y));
    const maxX = Math.max(...positioned.map(n => n.pos.x)) + NODE_W;
    const maxY = Math.max(...positioned.map(n => n.pos.y)) + NODE_H;
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const z = limit(Math.min(1, (el.clientWidth - 48) / w, (el.clientHeight - 48) / h));
    patchLayout({ view: { z, x: (el.clientWidth - w * z) / 2 - minX * z, y: (el.clientHeight - h * z) / 2 - minY * z } });
  };

  useLayoutEffect(() => {
    if (viewMode !== 'canvas') return;
    if (!layout.view || needFit.current) {
      needFit.current = false;
      fit();
    }
  }, [viewMode, bpId, positioned.length]);

  useLayoutEffect(() => {
    if (!drag.current) {
      try { sessionStorage.setItem(storageKey, JSON.stringify(layout)); } catch { /* ignore */ }
    }
  }, [layout, storageKey]);

  const zoom = (factor, cx, cy) => {
    const el = viewport.current;
    if (!el) return;
    const x = cx ?? el.clientWidth / 2;
    const y = cy ?? el.clientHeight / 2;
    const z = limit(view.z * factor);
    patchLayout({ view: { z, x: x - (x - view.x) * z / view.z, y: y - (y - view.y) * z / view.z } });
  };

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || viewMode !== 'canvas') return undefined;
    const onWheel = e => {
      e.preventDefault();
      const b = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - b.left, e.clientY - b.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [view, viewMode]);

  const startDrag = (e, node) => {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.stopPropagation();
    viewport.current?.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, view, node };
  };

  const moveDrag = e => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (d.node) {
      patchLayout({
        positions: {
          ...layout.positions,
          [d.node.id]: { x: d.node.pos.x + dx / d.view.z, y: d.node.pos.y + dy / d.view.z },
        },
      });
    } else {
      patchLayout({ view: { ...d.view, x: d.view.x + dx, y: d.view.y + dy } });
    }
  };

  const endDrag = e => {
    if (drag.current?.id === e.pointerId) {
      drag.current = null;
      patchLayout({});
    }
  };

  const recordRun = (stepId, out) => {
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setRuns(prev => ({
      ...prev,
      [stepId]: {
        count: (prev[stepId]?.count || 0) + 1,
        at,
        ok: out?.ok !== false,
        title: out?.title || stepId,
        summary: out?.summary || '',
        sources: Array.isArray(out?.sources) ? out.sources.slice(0, 6) : [],
      },
    }));
  };

  const executeAutoStep = async (step, { openChat = false } = {}) => {
    setSelectedId(step.id);
    setActiveRunId(step.id);
    try {
      let out = null;
      if (step.chatPlaybook) {
        if (openChat) {
          if (onRevealChat) onRevealChat();
          if (onRunPlaybook) await onRunPlaybook(step.id);
        }
        out = await runSimplePlaybook(step.id, { project, cpm, schedule: app.schedule(), order: app.order, startISO });
      } else if (step.cadence) {
        out = await runCadencePlaybook(step.id, { E, project, startISO });
      } else {
        out = buildLocalStepCheck(step.id, { project, kpis, health });
      }
      if (out) recordRun(step.id, out);
      return out;
    } finally {
      setActiveRunId(curr => (curr === step.id ? '' : curr));
    }
  };

  const handlePrimaryAction = async step => {
    setSelectedId(step.id);
    if (step.chatPlaybook || step.cadence) {
      await executeAutoStep(step, { openChat: true });
      return;
    }
    onOpenStep(step.id);
  };

  const handleRunAll = async () => {
    const autoSteps = positioned.filter(s => s.mode === 'auto');
    if (!autoSteps.length || running) return;
    stopRef.current = false;
    setStopped(false);
    setRunning(true);
    setRunProgress({ done: 0, total: autoSteps.length });
    let completed = 0;
    try {
      for (const step of autoSteps) {
        if (stopRef.current) {
          setStopped(true);
          break;
        }
        await executeAutoStep(step, { openChat: false });
        completed += 1;
        setRunProgress({ done: completed, total: autoSteps.length });
      }
      if (!stopRef.current) {
        setLastBatchAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      }
    } finally {
      setRunning(false);
      setActiveRunId('');
    }
  };

  const handleStop = () => {
    stopRef.current = true;
    setStopped(true);
  };

  const resetLayout = () => {
    needFit.current = true;
    patchLayout({ positions: {}, view: null });
  };

  const varTxt = kpis?.varianceDays == null
    ? ''
    : ` (${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d ${W.vsBl})`;

  const renderNodeCard = (step, isCanvas) => {
    const isSel = selected?.id === step.id;
    const isChat = !!(step.chatPlaybook || step.cadence);
    const cls = [
      isCanvas ? 'pd-node pw-node' : 'pw-list-item',
      `is-${step.status}`,
      isSel ? 'is-selected' : '',
    ].filter(Boolean).join(' ');

    return (
      <article
        key={step.id}
        data-testid={'wf-node-' + step.id}
        data-status={step.status}
        className={cls}
        style={isCanvas ? { left: step.pos.x, top: step.pos.y, width: NODE_W, minHeight: NODE_H } : undefined}
        onPointerDown={isCanvas ? e => e.stopPropagation() : undefined}
        onClick={() => setSelectedId(step.id)}
      >
        <header
          data-testid={'wf-drag-' + step.id}
          onPointerDown={isCanvas ? e => startDrag(e, step) : undefined}
        >
          <span className="pw-idx">{String(step.index).padStart(2, '0')}</span>
          <b className="pw-node-title">{step.title}</b>
          <span className={'pw-pill is-' + step.status} data-testid={'wf-status-' + step.id}>{step.statusLabel}</span>
        </header>
        <div className="pw-orch">{step.orchestrator}</div>
        <div className="pw-metric" data-testid={'wf-metric-' + step.id}>{step.metric}</div>
        <p className="pw-hint">{step.run?.summary || step.hint}</p>
        <div className="pw-node-foot">
          <span className="pw-runs" data-testid={'wf-runs-' + step.id}>{formatRunCount(step.runCount)}</span>
          <div className="pd-actions">
            {step.mode === 'auto' && !isChat && (
              <button
                type="button"
                className="smw-btn"
                data-testid={'wf-check-' + step.id}
                disabled={running || busy}
                onClick={e => { e.stopPropagation(); executeAutoStep(step); }}
              >
                {W.runStepAction}
              </button>
            )}
            <button
              type="button"
              className="smw-btn"
              data-testid={'desk-flow-' + step.id}
              disabled={isChat && (busy || running)}
              onClick={e => { e.stopPropagation(); handlePrimaryAction(step); }}
            >
              {isChat ? W.runChatAction : W.openAction}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section className="pd-canvas pw-root" aria-label={W.title}>
      <div className="pd-tools pw-tools">
        <b>{W.title}</b>
        <select
          className="pw-select"
          aria-label={W.blueprintLabel}
          data-testid="wf-blueprint-select"
          value={bpId}
          disabled={running}
          onChange={e => setBpId(e.target.value)}
        >
          {WORKFLOW_BLUEPRINTS.map(bp => (
            <option key={bp.id} value={bp.id}>{bp.label}</option>
          ))}
        </select>
        {running ? (
          <button type="button" className="pw-btn-stop" data-testid="wf-stop" onClick={handleStop}>
            {W.stop} ({runProgress.done}/{runProgress.total})
          </button>
        ) : (
          <button type="button" className="pw-btn-run" data-testid="wf-run-all" disabled={busy} onClick={handleRunAll}>
            {W.runAll}
          </button>
        )}
        <div className="pw-seg" role="group" aria-label={W.blueprintLabel}>
          <button type="button" aria-pressed={viewMode === 'canvas'} data-testid="wf-view-canvas" onClick={() => setViewMode('canvas')}>{W.viewCanvas}</button>
          <button type="button" aria-pressed={viewMode === 'list'} data-testid="wf-view-list" onClick={() => setViewMode('list')}>{W.viewList}</button>
        </div>
        <span className="pd-space" />
        {viewMode === 'canvas' && (
          <>
            <button type="button" aria-label={W.zoomOut} onClick={() => zoom(0.84)}>−</button>
            <output>{Math.round(view.z * 100)}%</output>
            <button type="button" aria-label={W.zoomIn} onClick={() => zoom(1.2)}>+</button>
            <button type="button" data-testid="wf-fit" onClick={fit}>{W.fit}</button>
            <button type="button" data-testid="wf-reset" onClick={resetLayout}>{W.resetLayout}</button>
          </>
        )}
        <button type="button" aria-pressed={inspectorOpen} data-testid="wf-toggle-inspector" onClick={() => setInspectorOpen(v => !v)}>{W.inspector}</button>
        <button type="button" onClick={onBack}>{W.back}</button>
      </div>

      <div className="pw-summary" data-testid="wf-summary">
        <span className="pw-proj">{project?.name || ''}</span>
        <span className="pw-kpi">{W.dataDate} <b>{kpis?.ddISO || '—'}</b></span>
        <span className="pw-kpi">{W.finish} <b>{kpis?.finishISO || '—'}</b>{varTxt}</span>
        <span className={'pw-pill ' + (model.counts.attention ? 'is-attention' : 'is-done')}>
          {model.counts.attention ? `${model.counts.attention} ${W.attentionCount}` : W.allClear}
        </span>
        <span className="pw-kpi">{model.counts.done} {W.doneCount} · {model.counts.ready} {W.readyCount}</span>
        {lastBatchAt && <span className="pw-kpi" data-testid="wf-last-run">{W.runsSummaryPrefix} {lastBatchAt}</span>}
        {stopped && !running && <span className="pw-pill is-stopped">{W.stopped}</span>}
      </div>

      <div className="pw-body">
        {viewMode === 'canvas' ? (
          <div
            ref={viewport}
            className="pd-viewport pw-viewport"
            tabIndex={0}
            data-testid="wf-canvas-viewport"
            aria-label={W.canvasAria}
            style={{
              backgroundPosition: `${view.x}px ${view.y}px`,
              backgroundSize: `${Math.max(10, 24 * view.z)}px ${Math.max(10, 24 * view.z)}px`,
            }}
            onPointerDown={e => startDrag(e, null)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onKeyDown={e => {
              if (e.target !== e.currentTarget) return;
              const dir = { ArrowRight: [-50, 0], ArrowLeft: [50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] }[e.key];
              if (dir) { e.preventDefault(); patchLayout({ view: { ...view, x: view.x + dir[0], y: view.y + dir[1] } }); }
              if (e.key === '+' || e.key === '=') zoom(1.2);
              if (e.key === '-') zoom(0.84);
              if (e.key === '0') fit();
              if (e.key === 'Escape' && running) handleStop();
            }}
          >
            <div className="pd-plane" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }} data-testid="wf-canvas-plane">
              <svg className="pd-links pw-edges" width="1" height="1" aria-hidden="true">
                <defs>
                  <marker id="pw-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" className="pw-arrow-head" />
                  </marker>
                </defs>
                {model.edges.map(([fromId, toId]) => {
                  const a = byId[fromId];
                  const b = byId[toId];
                  if (!a || !b) return null;
                  const hi = selected && (selected.id === fromId || selected.id === toId);
                  return (
                    <path
                      key={fromId + '-' + toId}
                      className={hi ? 'pw-edge is-active' : 'pw-edge'}
                      markerEnd="url(#pw-arrow)"
                      d={edgePath(a.pos, b.pos)}
                    />
                  );
                })}
              </svg>
              {positioned.map(step => renderNodeCard(step, true))}
            </div>
          </div>
        ) : (
          <div className="pw-list" data-testid="wf-list-view">
            <p className="pw-bp-desc">{model.blueprint.summary}</p>
            <div className="pd-flows">
              {positioned.map(step => renderNodeCard(step, false))}
            </div>
          </div>
        )}

        {inspectorOpen && selected && (
          <aside className="pw-inspector" data-testid="wf-inspector" aria-label={W.inspector}>
            <div className="pw-insp-hd">
              <span className="pw-idx">{W.stepOf} {String(selected.index).padStart(2, '0')}</span>
              <span className={'pw-pill is-' + selected.status}>{selected.statusLabel}</span>
              <button type="button" className="pw-insp-close" aria-label={W.close} onClick={() => setInspectorOpen(false)}>×</button>
            </div>
            <h3>{selected.title}</h3>
            <div className="pw-orch">{selected.orchestrator}</div>
            <p className="pw-insp-desc">{selected.hint}</p>
            <div className="pw-insp-box">
              <div className="pw-metric">{selected.metric}</div>
              <div className="pw-scope">{selected.mode === 'auto' ? W.scopeAuto : W.scopeInteractive}</div>
            </div>
            <div className="pw-insp-actions">
              {selected.mode === 'auto' && !(selected.chatPlaybook || selected.cadence) && (
                <button type="button" className="smw-btn" disabled={running || busy} onClick={() => executeAutoStep(selected)}>
                  {W.runStepAction}
                </button>
              )}
              <button
                type="button"
                className="smw-btn"
                disabled={(selected.chatPlaybook || selected.cadence) && (busy || running)}
                onClick={() => handlePrimaryAction(selected)}
              >
                {selected.chatPlaybook || selected.cadence ? W.runChatAction : W.openAction}
              </button>
            </div>
            <div className="pw-insp-out" data-testid="wf-inspector-output">
              <div className="pw-insp-label">{W.lastOutput} {selected.run?.at ? `· ${selected.run.at}` : ''}</div>
              {selected.run?.summary ? (
                <>
                  <p>{selected.run.summary}</p>
                  {selected.run.sources?.length > 0 && (
                    <div className="pw-sources">
                      <span>{W.sourcesLabel}:</span>
                      {selected.run.sources.map(id => <code key={id}>{id}</code>)}
                    </div>
                  )}
                </>
              ) : (
                <p className="pw-muted">{W.noOutputYet}</p>
              )}
            </div>
          </aside>
        )}
      </div>

      <footer>
        <span>{W.readOnlyFooter} · <b>{model.blueprint.label}</b></span>
      </footer>
    </section>
  );
}
