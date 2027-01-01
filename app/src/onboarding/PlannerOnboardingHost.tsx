import React, { useEffect, useState } from 'react';
import { tr, useLocale } from '../i18n/index.ts';
import { isDemoSandbox } from '../projects/account.ts';
import { openDemoProject } from '../projects/demo.ts';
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
  hideChecklist,
  markTourDone,
  plannerProgress,
  shouldShowWelcome,
  getRoleMeta,
  roleText,
  stepText,
  startGuidedTour,
  projectSignature,
} from './plannerOnboarding.ts';
import { GUIDED_TOURS, getTourStep, roleNoteForStep, tourTitle, tourStepTitle, tourStepBody } from './guidedTours.ts';
import { openGuideById } from '../help/plannerGuidesMap.ts';
import { GUIDE_OPEN_EVENT } from '../help/plannerGlossaryCore.js';
import { setMode } from '../workspace/logic/modes.js';
import { readLearnProgress, learnProgressSummary } from '../learn/learnStore.ts';
import { lt } from '../learn/learnI18n.ts';
import { tourTarget, tourTargetBox, useTourCardPosition } from './tourGeometry.ts';
import './planner-onboarding.css';

export interface PlannerOnboardingHostApp {
  project?: {
    key?: string;
    code?: string;
    dataDate?: number;
    activities?: unknown[];
    ext?: { F209?: { list?: unknown[] } };
    _learnSandbox?: boolean;
  } | null;
  changeBaseline?: unknown;
  state?: {
    importSummary?: { status?: string } | null;
    tab?: string;
  };
  smFileRef?: { current?: HTMLInputElement | null };
  wsOpen?: (fid: string, props?: Record<string, unknown>) => { ok?: boolean } | void;
  wsClose?: (fid: string) => void;
  setState?: (patch: Record<string, unknown>) => void;
  simpleOn?: () => boolean;
  simpleSet?: (on: boolean) => void;
  viewUrlWrite?: () => void;
  setChangeBaselineNow?: () => void;
  [k: string]: unknown;
}

export interface PlannerOnboardingHostProps {
  app?: PlannerOnboardingHostApp | null;
}

interface ActiveTourState {
  tourId: string;
  index: number;
}

interface SpotState {
  box: NonNullable<ReturnType<typeof tourTargetBox>>;
  target: string | null;
}

interface TourEventDetail {
  action?: string;
  tourId?: string;
  stepIndex?: number;
}

interface GuideEventDetail {
  guideId?: string;
  app?: PlannerOnboardingHostApp;
}

export default function PlannerOnboardingHost({ app }: PlannerOnboardingHostProps) {
  useLocale();
  const [state, setState] = useState(() => readPlannerOnboarding());
  const [activeTour, setActiveTour] = useState<ActiveTourState | null>(null);
  const [spot, setSpot] = useState<SpotState | null>(null);
  const [checkingReport, setCheckingReport] = useState(false);
  const tourCard = React.useRef<HTMLDivElement | null>(null);
  const tourOpener = React.useRef<string | null>(null);
  const tourWindow = React.useRef<string | null>(null);
  const [suppressDeepLink, setSuppressDeepLink] = useState(() => (
    typeof window !== 'undefined' && (/[?&]r=/.test(window.location.search) || /[#&]r=/.test(window.location.hash))
  ));

  useEffect(() => {
    const onChange = () => setState(readPlannerOnboarding());
    const onTour = (e: Event) => {
      const d = ((e as CustomEvent<TourEventDetail>).detail) || {};
      if (d.action === 'close') { setActiveTour(null); return; }
      if (d.action === 'start' && d.tourId) {
        tourOpener.current = document.activeElement?.getAttribute('data-testid') ?? null;
        setActiveTour({ tourId: d.tourId, index: d.stepIndex || 0 });
      }
    };
    const onGuide = (e: Event) => {
      const d = ((e as CustomEvent<GuideEventDetail>).detail) || {};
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
  const tourCardPos = useTourCardPosition(tourCard, !!tourView, spot?.box ?? null);
  const closeTour = () => {
    setActiveTour(null);
    requestAnimationFrame(() => {
      if (tourOpener.current) (tourTarget(`[data-testid="${CSS.escape(tourOpener.current)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
    });
  };

  const project = app?.project;
  const projectCode = project?.code;
  const dataDate = project?.dataDate;
  const baseline = app?.changeBaseline || project?.ext?.F209?.list?.[0];
  const importSummary = app?.state?.importSummary;
  const tab = app?.state?.tab;
  const priorProgress = React.useRef<{ code?: string; date?: number } | null>(null);
  useEffect(() => {
    if (!project || project._learnSandbox) return;
    if (importSummary?.status === 'ok') tickPlannerStep('import');
    if (tab === 'gantt' && project.activities?.length) tickPlannerStep('gantt');
    if (baseline) tickPlannerStep('baseline');
    if (priorProgress.current && priorProgress.current.code === projectCode && Number(dataDate) > Number(priorProgress.current.date ?? 0)) tickPlannerStep('progress');
    priorProgress.current = { code: projectCode, date: dataDate };
  }, [projectCode, dataDate, baseline, importSummary, tab, project?._learnSandbox]);

  // UX-005: opening a project yields the dock. When the open project's identity changes (demo load,
  // confirmed import, switcher), the checklist minimizes to its pill instead of covering the new
  // workspace; the pill (or the Help menu) brings it straight back.
  const projectSigRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!project || project._learnSandbox) return;
    const sig = projectSignature(project);
    const prev = projectSigRef.current;
    projectSigRef.current = sig;
    if (prev === null || prev === sig) return;
    setChecklistOpen(false);
  }, [project]);

  useEffect(() => {
    if (!checkingReport) return;
    const check = () => {
      const score = document.querySelector('[data-testid="f85-score"] b');
      if (!score || !/\d/.test(score.textContent || '') || app?.project?._learnSandbox) return;
      tickPlannerStep('report');
      setCheckingReport(false);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const timeout = setTimeout(() => setCheckingReport(false), 5000);
    check();
    return () => { observer.disconnect(); clearTimeout(timeout); };
  }, [checkingReport, app]);

  useEffect(() => {
    const feature = tourView && ((document.documentElement.dataset.phone === '1' && tourView.step.phoneFeature) || tourView.step.fallbackFeature);
    if (tourWindow.current && feature !== tourWindow.current) {
      app?.wsClose?.(tourWindow.current);
      tourWindow.current = null;
    }
    if (!tourView) { setSpot(null); return; }
    const { step } = tourView;
    if (feature && app && app.wsOpen) {
      if (!document.querySelector(`[data-testid="ws-win-${feature}"]`)) tourWindow.current = feature;
      app.wsOpen(feature);
    } else if (step.fallbackTab && app && app.setState && app.state && app.state.tab !== step.fallbackTab) {
      app.setState({ tab: step.fallbackTab, menu: null });
    }
    const update = () => {
      const target = tourTarget(step.selector);
      const box = tourTargetBox(target);
      const next: SpotState | null = box && target ? { box, target: target.getAttribute('data-testid') } : null;
      setSpot(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const t = setInterval(update, 180);
    update();
    const focus = requestAnimationFrame(() => (tourCard.current?.querySelector('.po-tour-foot .primary') as HTMLElement | null)?.focus({ preventScroll: true }));
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeTour(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearInterval(t);
      cancelAnimationFrame(focus);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [tourView && tourView.tour.id, tourView && tourView.index]);

  const pickRole = (roleId: string) => {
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

  const runStepAction = async (stepId: string) => {
    if (stepId === 'demo') {
      if (app && await openDemoProject(app as never, { key: 'demo-meupredio' } as never)) tickPlannerStep('demo');
      return;
    }
    if (stepId === 'import') {
      if (app && app.smFileRef && app.smFileRef.current) app.smFileRef.current.click();
      else if (app && app.wsOpen) app.wsOpen('F16');
      return;
    }
    if (stepId === 'gantt') {
      if (app && app.setState) app.setState({ tab: 'gantt', menu: null });
      return;
    }
    if (stepId === 'baseline') {
      if (app && app.wsOpen) app.wsOpen('F209');
      else if (app && app.setChangeBaselineNow) app.setChangeBaselineNow();
      return;
    }
    if (stepId === 'progress') {
      if (app && app.wsOpen) app.wsOpen('F218');
      else if (app && app.setState) app.setState({ tab: 'data', menu: null });
      return;
    }
    if (stepId === 'report') {
      if (app && app.wsOpen) {
        const result = app.wsOpen('F85');
        if (result?.ok !== false) setCheckingReport(true);
      } else if (app && app.setState) app.setState({ tab: 'valid', menu: null });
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
  const welcome = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const dialog = welcome.current;
    if (!showWelcome || !dialog) return;
    const backdrop = dialog.parentElement;
    const contain = (event: Event) => {
      if (!dialog.isConnected || (backdrop && backdrop.contains(event.target as Node | null))) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!dialog.contains(document.activeElement)) (dialog.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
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
  const showChecklist = !tourView && !showWelcome && !suppressDeepLink && state.checklistOpen && !state.checklistMinimized;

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
                {PLANNER_ROLES.map((r: { id: string }) => {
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
            <button
              type="button"
              className="po-iconbtn"
              data-testid="planner-checklist-hide"
              title={tr('ws.ph.onb_hide_checklist')}
              aria-label={tr('ws.ph.onb_hide_checklist')}
              onClick={() => hideChecklist()}
            >
              ×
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
              {START_HERE_STEPS.map((step: { id: string; p6Term?: string; guideId?: string }) => {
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

      {!tourView && !showWelcome && !showChecklist && !state.pillHidden ? (
        <div className="po-pill-wrap">
          <button
            type="button"
            className="po-pill"
            data-testid="planner-checklist-pill"
            title={tr('ws.ph.onb_open_pill_tip')}
            aria-label={tr('ws.ph.onb_open_pill_tip')}
            onClick={() => { setSuppressDeepLink(false); setChecklistOpen(true); }}
          >
            <span>{tr('ws.ph.onb_checklist_title')}</span>
            <span className="po-badge">{`${prog.doneCount}/${prog.total}`}</span>
          </button>
          <button
            type="button"
            className="po-pill-hide"
            data-testid="planner-checklist-pill-hide"
            title={tr('ws.ph.onb_hide_checklist')}
            aria-label={tr('ws.ph.onb_hide_checklist')}
            onClick={() => hideChecklist()}
          >
            ×
          </button>
        </div>
      ) : null}

      {tourView ? (
        <>
          {spot ? (
            <div
              className="po-spot-ring"
              data-testid="guided-tour-spotlight"
              data-target={spot.target ?? undefined}
              style={spot.box}
              aria-hidden="true"
            />
          ) : null}
          <div
            ref={tourCard}
            className="po-tour-card"
            role="dialog"
            aria-label={tourTitle(tourView.tour)}
            data-testid="guided-tour-card"
            data-step={tourView.step.id}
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
                onClick={closeTour}
              >
                ×
              </button>
            </div>
            <h3 className="po-title" data-testid="guided-tour-step-title">{tourStepTitle(tourView.step)}</h3>
            <p className="po-sub">{tourStepBody(tourView.step)}</p>
            <div className="po-tour-note" data-testid="guided-tour-note">
              {roleNoteForStep(tourView.step, state.role || 'new')}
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
                        closeTour();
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
                      closeTour();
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
