import React, { useRef, useState, useSyncExternalStore } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import { useUiMode } from './useUiMode.js';
import { G } from './glyphs.jsx';
import { getTabIsolationStore } from '../logic/tabIsolation.js';
import {
  buildWorkflowStages,
  openWorkflowStage,
  workflowGroupOf,
  getWorkflowCollapsed,
  setWorkflowCollapsed,
} from '../logic/workflowBar.js';
import './workflow-bar.css';

export default function WorkflowBar({ app, v }) {
  useLocale();
  const mode = useUiMode();
  const tabStore = getTabIsolationStore();
  useSyncExternalStore(tabStore.subscribe, tabStore.version, tabStore.version);
  const [lastStage, setLastStage] = useState(null);
  const [collapsed, setCollapsed] = useState(() => getWorkflowCollapsed());
  const stageMemoryRef = useRef({});
  const btnRefs = useRef([]);

  if (mode !== 'new') return null;

  const ws = app && app.state ? app.state.ws : null;
  const focusWin = ws && ws.focus && ws.wins && ws.wins[ws.focus] ? ws.wins[ws.focus] : null;
  const tab = app && app.state ? app.state.tab : 'gantt';
  const group = workflowGroupOf(tab);
  const iso = tabStore.get();
  const activeViewId = iso ? iso.activeViewId : null;
  const recentExportsCount = Array.isArray(app && app.state && app.state.recentExports)
    ? app.state.recentExports.length
    : 0;

  const stages = buildWorkflowStages({
    project: app && app.project,
    v,
    app,
    tab,
    group,
    focusWinId: focusWin && focusWin.id,
    activeViewId,
    lastStage,
    recentExportsCount,
    t: tr,
  });

  if (!stages.length) return null;

  const activeStage = stages.find(s => s.active) || stages[0];

  const handleToggleCollapse = () => {
    setCollapsed(cur => setWorkflowCollapsed(!cur));
  };

  const handleClick = (stage) => {
    const currentActive = stages.find(s => s.active);
    if (currentActive) {
      stageMemoryRef.current[currentActive.id] = { tab };
    }
    setLastStage(stage.id);
    openWorkflowStage(stage.id, app, stageMemoryRef.current, tabStore);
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
      if (target && target.focus) target.focus();
    }
  };

  return (
    <nav
      className={'wf-bar-nav' + (collapsed ? ' is-collapsed' : '')}
      aria-label={tr('ws.wf.bar_aria')}
      data-testid="workflow-bar"
      data-group={group}
      data-screen="S06"
      data-feature="CSP18"
    >
      {collapsed ? (
        <div className="wf-bar-mini" data-testid="wf-bar-collapsed">
          <button
            type="button"
            className="wf-mini-cur"
            data-testid="wf-mini-active"
            onClick={handleToggleCollapse}
            title={`${activeStage.id} ${activeStage.label} — ${activeStage.sub}`}
          >
            <span className="st-num">{activeStage.id}</span>
            <span className="wf-mini-lbl">{tr('ws.wf.collapsed_prefix', { num: activeStage.id, label: activeStage.label })}</span>
            <span className="wf-mini-sub">{activeStage.sub}</span>
          </button>
          <button
            type="button"
            className="wf-fold-btn"
            data-testid="wf-bar-toggle"
            aria-expanded="false"
            aria-label={tr('ws.wf.expand')}
            title={tr('ws.wf.expand')}
            onClick={handleToggleCollapse}
          >
            <G n="chevd" s={12} />
            <span>{tr('ws.wf.expand')}</span>
          </button>
        </div>
      ) : (
        <div className="wf-bar-row">
          <ol className="sp-stl">
            {stages.map((st, idx) => (
              <li key={st.id}>
                <button
                  ref={el => { btnRefs.current[idx] = el; }}
                  type="button"
                  className={'st-btn' + (st.active ? ' active' : '') + (st.done ? ' done' : '')}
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
          <button
            type="button"
            className="wf-fold-btn icon-only"
            data-testid="wf-bar-toggle"
            aria-expanded="true"
            aria-label={tr('ws.wf.collapse')}
            title={tr('ws.wf.collapse')}
            onClick={handleToggleCollapse}
          >
            <G n="chevu" s={12} />
          </button>
        </div>
      )}
    </nav>
  );
}
