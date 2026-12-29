import React, { useEffect, useState } from 'react';
import { tr, useLocale } from '../i18n/index.js';
import { isDemoSandbox } from '../projects/account.js';
import { openDemoProject } from '../projects/demo.js';
import {
  PLANNER_ROLES,
  START_HERE_STEPS,
  PLANNER_ONBOARDING_EVENT,
  PLANNER_TOUR_EVENT,
  readPlannerOnboarding,
  setPlannerRole,
  tickPlannerStep,
  togglePlannerStep,
  dismissPlannerWelcome,
  reopenPlannerWelcome,
  setChecklistOpen,
  markTourDone,
  plannerProgress,
  shouldShowWelcome,
  getRoleMeta,
  roleText,
  stepText,
  startGuidedTour,
} from './plannerOnboarding.js';
import { GUIDED_TOURS, getTourStep, roleNoteForStep, tourTitle, tourStepTitle, tourStepBody } from './guidedTours.js';
import { openGuideById } from '../help/plannerGuidesMap.js';
import { GUIDE_OPEN_EVENT } from '../help/plannerGlossaryCore.js';
import { setMode } from '../workspace/logic/modes.js';
import { readLearnProgress, learnProgressSummary } from '../learn/learnStore.js';
import { lt } from '../learn/learnI18n.js';
import './planner-onboarding.css';

function computeSpotlight(selector) {
  if (!selector || typeof document === 'undefined') return null;
  const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
  for (const sel of parts) {
    const el = document.querySelector(sel);
    if (!el || el.offsetParent === null) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return {
        top: Math.max(4, r.top - 4),
        left: Math.max(4, r.left - 4),
        width: Math.min(window.innerWidth - 8, r.width + 8),
        height: Math.min(window.innerHeight - 8, r.height + 8),
      };
    }
  }
  return null;
}

function cardPositionFor(rect) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardW = Math.min(340, vw - 24);
  if (!rect) {
    return { left: Math.max(12, Math.round((vw - cardW) / 2)), top: Math.max(64, Math.round(vh * 0.24)) };
  }
  const below = rect.top + rect.height + 12;
  const top = below + 210 < vh ? below : Math.max(12, rect.top - 220);
  const left = Math.max(12, Math.min(vw - cardW - 12, rect.left));
  return { left, top };
}

export default function PlannerOnboardingHost({ app }) {
  useLocale();
  const [state, setState] = useState(() => readPlannerOnboarding());
  const [activeTour, setActiveTour] = useState(null);
  const [spot, setSpot] = useState(null);
  const [suppressDeepLink, setSuppressDeepLink] = useState(() => (
    typeof window !== 'undefined' && (/[?&]r=/.test(window.location.search) || /[#&]r=/.test(window.location.hash))
  ));

  useEffect(() => {
    const onChange = () => setState(readPlannerOnboarding());
    const onTour = (e) => {
      const d = (e && e.detail) || {};
      if (d.action === 'close') { setActiveTour(null); return; }
      if (d.action === 'start' && d.tourId) {
        setActiveTour({ tourId: d.tourId, index: d.stepIndex || 0 });
      }
    };
    const onGuide = (e) => {
      const d = (e && e.detail) || {};
      if (d.guideId) openGuideById(d.app || app, d.guideId);
    };
    window.addEventListener(PLANNER_ONBOARDING_EVENT, onChange);
    window.addEventListener(PLANNER_TOUR_EVENT, onTour);
    window.addEventListener(GUIDE_OPEN_EVENT, onGuide);
    return () => {
      window.removeEventListener(PLANNER_ONBOARDING_EVENT, onChange);
      window.removeEventListener(PLANNER_TOUR_EVENT, onTour);
      window.removeEventListener(GUIDE_OPEN_EVENT, onGuide);
    };
  }, []);

  const tourView = activeTour ? getTourStep(activeTour.tourId, activeTour.index) : null;

  useEffect(() => {
    if (!tourView) { setSpot(null); return; }
    const { step } = tourView;
    if (step.fallbackFeature && app && app.wsOpen) {
      app.wsOpen(step.fallbackFeature);
    } else if (step.fallbackTab && app && app.setState && app.state && app.state.tab !== step.fallbackTab) {
      app.setState({ tab: step.fallbackTab, menu: null });
    }
    const update = () => setSpot(computeSpotlight(step.selector));
    const t = setTimeout(update, 180);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveTour(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [tourView && tourView.tour.id, tourView && tourView.index]);

  const pickRole = (roleId) => {
    setPlannerRole(roleId);
    if (roleId === 'p6') {
      setMode('p6');
      if (app && app.simpleSet && app.simpleOn && app.simpleOn()) app.simpleSet(false);
      if (app && app.viewUrlWrite) app.viewUrlWrite();
    } else if (roleId === 'spider') {
      setMode('spider');
      if (app && app.simpleSet && app.simpleOn && app.simpleOn()) app.simpleSet(false);
      if (app && app.viewUrlWrite) app.viewUrlWrite();
    } else if (roleId === 'new') {
      if (app && app.simpleSet && (!app.simpleOn || !app.simpleOn())) app.simpleSet(true);
    } else if (roleId === 'msp') {
      setMode('solvarium');
      if (app && app.viewUrlWrite) app.viewUrlWrite();
    }
  };

  const runStepAction = (stepId) => {
    if (stepId === 'demo') {
      if (app) openDemoProject(app, { key: 'demo-meupredio' });
      tickPlannerStep('demo');
      return;
    }
    if (stepId === 'import') {
      if (app && app.smFileRef && app.smFileRef.current) app.smFileRef.current.click();
      else if (app && app.wsOpen) app.wsOpen('F16');
      tickPlannerStep('import');
      return;
    }
    if (stepId === 'gantt') {
      if (app && app.setState) app.setState({ tab: 'gantt', menu: null });
      tickPlannerStep('gantt');
      return;
    }
    if (stepId === 'baseline') {
      if (app && app.wsOpen) app.wsOpen('F209');
      else if (app && app.setChangeBaselineNow) app.setChangeBaselineNow();
      tickPlannerStep('baseline');
      return;
    }
    if (stepId === 'progress') {
      if (app && app.wsOpen) app.wsOpen('F218');
      else if (app && app.setState) app.setState({ tab: 'data', menu: null });
      tickPlannerStep('progress');
      return;
    }
    if (stepId === 'report') {
      if (app && app.wsOpen) app.wsOpen('F85');
      else if (app && app.setState) app.setState({ tab: 'valid', menu: null });
      tickPlannerStep('report');
    }
  };

  const prog = plannerProgress(state);
  const learnProg = learnProgressSummary(readLearnProgress());
  const roleMeta = getRoleMeta(state.role);
  const openLearnMode = () => {
    dismissPlannerWelcome();
    if (app && typeof app.wsOpen === 'function') app.wsOpen('F221');
  };
  const roleMetaTx = roleText(roleMeta);
  const showWelcome = shouldShowWelcome(state) && !suppressDeepLink;
  const welcome = React.useRef(null);
  React.useLayoutEffect(() => {
    const dialog = welcome.current;
    if (!showWelcome || !dialog) return;
    const backdrop = dialog.parentElement;
    const contain = event => {
      if (!dialog.isConnected || backdrop.contains(event.target)) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!dialog.contains(document.activeElement)) dialog.querySelector('button')?.focus({ preventScroll: true });
    };
    window.addEventListener('click', contain, true);
    window.addEventListener('focusin', contain, true);
    return () => {
      window.removeEventListener('click', contain, true);
      window.removeEventListener('focusin', contain, true);
    };
  }, [showWelcome]);
  const dismissWelcome = () => {
    dismissPlannerWelcome();
    if (isDemoSandbox()) setChecklistOpen(false);
  };
  const showChecklist = !showWelcome && !suppressDeepLink && state.checklistOpen && !state.checklistMinimized;
  const tourCardPos = cardPositionFor(spot);

  return (
    <>
      {showWelcome ? (
        <div className="po-welcome-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) dismissWelcome(); }}>
          <aside ref={welcome} className="po-welcome-modal" role="dialog" aria-modal="true" aria-label={tr('ws.ph.onb_welcome_title')} data-testid="planner-welcome">
            <div className="po-head">
              <h2 className="po-title">{tr('ws.ph.onb_welcome_title')}</h2>
              <span className="po-badge">{tr('ws.ph.onb_welcome_badge')}</span>
              <button
                type="button"
                className="po-iconbtn"
                data-testid="planner-welcome-dismiss"
                title={tr('ws.ph.onb_welcome_dismiss')}
                aria-label={tr('ws.ph.onb_welcome_dismiss')}
                onClick={dismissWelcome}
              >
                ×
              </button>
            </div>
            <div className="po-body">
              <p className="po-sub">{tr('ws.ph.onb_welcome_sub')}</p>
              <div className="po-roles" role="group" aria-label={tr('ws.ph.onb_choose_bg')}>
                {PLANNER_ROLES.map(r => {
                  const rt = roleText(r);
                  return (
                  <button
                    type="button"
                    key={r.id}
                    className="po-role"
                    data-testid={'planner-role-' + r.id}
                    aria-pressed={state.role === r.id ? 'true' : 'false'}
                    onClick={() => pickRole(r.id)}
                  >
                    <span className="po-role-top">
                      <span className="po-role-lbl">{rt.label}</span>
                      <span className="po-role-tag">{rt.badge}</span>
                    </span>
                    <span className="po-role-tip">{rt.tip}</span>
                  </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="po-act"
                data-testid="planner-welcome-learn"
                onClick={openLearnMode}
              >
                {`${lt('learn.btn_open_learn')} (F221)`}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {showChecklist ? (
        <aside className="po-dock" role="region" aria-label={tr('ws.ph.onb_checklist_aria')} data-testid="planner-checklist">
          <div className="po-head">
            <h2 className="po-title">{tr('ws.ph.onb_checklist_title')}</h2>
            <button
              type="button"
              className="po-badge"
              data-testid="planner-role-badge"
              title={tr('ws.ph.onb_change_bg')}
              onClick={() => { setSuppressDeepLink(false); reopenPlannerWelcome(); }}
            >
              {roleMetaTx.short}
            </button>
            <button
              type="button"
              className="po-iconbtn"
              data-testid="planner-checklist-min"
              title={tr('ws.ph.onb_minimize_checklist')}
              aria-label={tr('ws.ph.onb_minimize_checklist')}
              onClick={() => setChecklistOpen(false)}
            >
              –
            </button>
          </div>
          <div className="po-body">
            <div className="po-prog" data-testid="planner-checklist-progress">
              <span>{tr('ws.ph.onb_done_of', { done: prog.doneCount, total: prog.total })}</span>
              <div className="po-bar" aria-hidden="true">
                <div className="po-bar-fill" style={{ width: prog.pct + '%' }} />
              </div>
              <span>{prog.pct + '%'}</span>
            </div>

            <ul className="po-steps">
              {START_HERE_STEPS.map(step => {
                const isDone = !!state.done[step.id];
                const st = stepText(step);
                return (
                  <li key={step.id} className={'po-step' + (isDone ? ' is-done' : '')} data-testid={'planner-step-' + step.id}>
                    <button
                      type="button"
                      role="checkbox"
                      className="po-chk"
                      aria-checked={isDone ? 'true' : 'false'}
                      aria-label={tr(isDone ? 'ws.ph.onb_mark_incomplete' : 'ws.ph.onb_mark_complete', { label: st.label })}
                      title={tr('ws.ph.onb_toggle_step', { label: st.label })}
                      data-testid={'planner-step-check-' + step.id}
                      onClick={() => togglePlannerStep(step.id)}
                    >
                      {isDone ? '✓' : ''}
                    </button>
                    <div className="po-step-main">
                      <div className="po-step-lbl">{st.label}</div>
                      <div className="po-step-det">{state.role === 'p6' ? `${st.detail} (${step.p6Term})` : st.detail}</div>
                    </div>
                    <div className="po-step-acts">
                      <button
                        type="button"
                        className={'po-act' + (!isDone && prog.nextStep && prog.nextStep.id === step.id ? ' primary' : '')}
                        data-testid={'planner-step-go-' + step.id}
                        onClick={() => runStepAction(step.id)}
                      >
                        {st.actionLabel}
                      </button>
                      {step.guideId ? (
                        <button
                          type="button"
                          className="po-act po-act-link"
                          data-testid={'planner-step-guide-' + step.id}
                          title={tr('ws.ph.onb_open_step_guide', { label: st.label })}
                          onClick={() => openGuideById(app, step.guideId)}
                        >
                          {tr('ws.ph.onb_guide_btn')}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="po-tours">
              <div className="po-tours-hd">{tr('ws.ph.onb_guided_tours_hd')}</div>
              <div className="po-tour-row">
                <button
                  type="button"
                  className="po-act"
                  data-testid="planner-checklist-learn"
                  onClick={openLearnMode}
                >
                  {`${lt('learn.btn_practice_lessons')} (${learnProg.doneCount}/${learnProg.total})`}
                </button>
                {GUIDED_TOURS.map(t => (
                  <button
                    type="button"
                    key={t.id}
                    className="po-act"
                    data-testid={'planner-tour-launch-' + t.id}
                    onClick={() => startGuidedTour(t.id, 0)}
                  >
                    {state.toursDone[t.id] ? '✓ ' : ''}{tourTitle(t).split(' ')[0].replace(/[,:;]+$/, '')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
      ) : null}

      {!showWelcome && !showChecklist ? (
        <button
          type="button"
          className="po-pill"
          data-testid="planner-checklist-pill"
          title={tr('ws.ph.onb_open_pill_tip')}
          aria-label={tr('ws.ph.onb_open_pill_tip')}
          onClick={() => setChecklistOpen(true)}
        >
          <span>{tr('ws.ph.onb_checklist_title')}</span>
          <span className="po-badge">{`${prog.doneCount}/${prog.total}`}</span>
        </button>
      ) : null}

      {tourView ? (
        <>
          {spot ? (
            <div
              className="po-spot-ring"
              data-testid="guided-tour-spotlight"
              style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
              aria-hidden="true"
            />
          ) : null}
          <div
            className="po-tour-card"
            role="dialog"
            aria-label={tourTitle(tourView.tour)}
            data-testid="guided-tour-card"
            style={{ left: tourCardPos.left, top: tourCardPos.top }}
          >
            <div className="po-tour-meta">
              <span>{tr('ws.ph.tour_meta', { title: tourTitle(tourView.tour), step: tourView.index + 1, total: tourView.total })}</span>
              <button
                type="button"
                className="po-iconbtn"
                data-testid="guided-tour-close"
                title={tr('ws.ph.tour_close')}
                aria-label={tr('ws.ph.tour_close')}
                onClick={() => setActiveTour(null)}
              >
                ×
              </button>
            </div>
            <h3 className="po-title" data-testid="guided-tour-step-title">{tourStepTitle(tourView.step)}</h3>
            <p className="po-sub">{tourStepBody(tourView.step)}</p>
            <div className="po-tour-note" data-testid="guided-tour-note">
              {roleNoteForStep(tourView.step, state.role)}
            </div>
            <div className="po-tour-foot">
              <button
                type="button"
                className="po-act"
                data-testid="guided-tour-prev"
                disabled={tourView.index === 0}
                onClick={() => setActiveTour(cur => (cur ? { ...cur, index: Math.max(0, cur.index - 1) } : null))}
              >
                {tr('ws.ph.tour_back')}
              </button>
              {tourView.index + 1 < tourView.total ? (
                <button
                  type="button"
                  className="po-act primary"
                  data-testid="guided-tour-next"
                  onClick={() => setActiveTour(cur => (cur ? { ...cur, index: cur.index + 1 } : null))}
                >
                  {tr('ws.ph.tour_next')}
                </button>
              ) : (
                <div className="po-tour-end">
                  {tourView.tour.guideId ? (
                    <button
                      type="button"
                      className="po-act"
                      data-testid="guided-tour-guide"
                      onClick={() => {
                        markTourDone(tourView.tour.id);
                        setActiveTour(null);
                        openGuideById(app, tourView.tour.guideId);
                      }}
                    >
                      {tr('ws.ph.tour_open_guide')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="po-act primary"
                    data-testid="guided-tour-finish"
                    onClick={() => {
                      markTourDone(tourView.tour.id);
                      setActiveTour(null);
                    }}
                  >
                    {tr('ws.ph.tour_finish')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
