// S06 Option A: 7-stage Planner Workflow Bar (ol.sp-stl, CSP18/CSP20).
// Only rendered when New UI is active; returns null in Old UI so Old UI stays 100% unchanged.
import React, { useRef, useState } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import { useUiMode } from './useUiMode.js';
import { buildWorkflowStages, openWorkflowStage, workflowGroupOf } from '../logic/workflowBar.js';
import './workflow-bar.css';

export default function WorkflowBar({ app, v }) {
  useLocale();
  const mode = useUiMode();
  const [lastStage, setLastStage] = useState(null);
  const stageMemoryRef = useRef({});
  const btnRefs = useRef([]);

  if (mode !== 'new') return null;

  const ws = app && app.state ? app.state.ws : null;
  const focusWin = ws && ws.focus && ws.wins && ws.wins[ws.focus] ? ws.wins[ws.focus] : null;
  const tab = app && app.state ? app.state.tab : 'gantt';
  const group = workflowGroupOf(tab);
  const recentExportsCount = Array.isArray(app && app.state && app.state.recentExports)
    ? app.state.recentExports.length
    : 0;

  const stages = buildWorkflowStages({
    project: app && app.project,
    v,
    tab,
    group,
    focusWinId: focusWin && focusWin.id,
    lastStage,
    recentExportsCount,
    t: tr,
  });

  if (!stages.length) return null;

  const handleClick = (stage) => {
    // Remember current tab for the stage we are leaving
    const currentActive = stages.find(s => s.active);
    if (currentActive) {
      stageMemoryRef.current[currentActive.id] = { tab };
    }
    setLastStage(stage.id);
    openWorkflowStage(stage.id, app, stageMemoryRef.current);
  };

  const handleKeyDown = (e, idx) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % stages.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + stages.length) % stages.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = stages.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = btnRefs.current[nextIdx];
      if (target) target.focus();
    }
  };

  return (
    <nav className="wf-bar-nav" aria-label={tr('ws.wf.bar_aria')} data-testid="workflow-bar" data-screen="S06" data-feature="CSP18" data-group={group}>
      <ol className="sp-stl" style={{ gridTemplateColumns: 'repeat(' + stages.length + ', minmax(0, 1fr))' }}>
        {stages.map((st, idx) => (
          <li key={st.id}>
            <button
              ref={el => { btnRefs.current[idx] = el; }}
              type="button"
              className={'st-btn' + (st.active ? ' active' : st.done ? ' done' : '')}
              data-testid={'wf-stage-' + st.id}
              data-stage={st.id}
              data-feature="CSP18"
              aria-current={st.active ? 'step' : undefined}
              title={`${st.id} ${st.label} (${st.fLabel}) — ${st.sub}`}
              onClick={() => handleClick(st)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
            >
              <span className="st-top-r">
                <span className="st-num">{st.id}</span>
                <span className="st-label">{st.label}</span>
              </span>
              <span className="st-sub">{st.sub}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
