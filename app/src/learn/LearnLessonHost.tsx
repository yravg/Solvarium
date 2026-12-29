import React, { useEffect, useState, useRef } from 'react';
import { useLocale } from '../i18n/index.ts';
import { bestEffort } from '../util/safe.ts';
import { LEARN_LESSONS, getLessonById, checkLessonStep } from './learnCheckers.ts';
import {
  LEARN_EVENT,
  getLearnSession,
  startLearnSession,
  advanceLearnStep,
  recordLearnSignal,
  closeLearnSession,
  readLearnProgress,
} from './learnStore.ts';
import { enterLearnSandbox, exitLearnSandbox } from './learnSandbox.ts';
import { runShowMe } from './learnActions.ts';
import { lt } from './learnI18n.ts';
import { tourTarget, tourTargetBox } from '../onboarding/tourGeometry.ts';
import { calcState } from '../workspace/logic/calcState.js';
import './learn-lessons.css';

export interface LearnLessonHostProps {
  app: any;
}

function getOpenWindowIds(app: any): string[] {
  try {
    const wins = app && app.wsWindows ? app.wsWindows() : app && app.state && app.state.ws && app.state.ws.windows;
    if (Array.isArray(wins)) return wins.map((w: any) => w.featureId || w.fid || w.id).filter(Boolean);
    if (typeof document !== 'undefined') {
      return [...document.querySelectorAll('.ws-win[data-fid]')].map((el) => el.getAttribute('data-fid')).filter((x): x is string => Boolean(x));
    }
  } catch (e) { bestEffort('learn open windows probe')(e); }
  return [];
}

export function launchLearnLesson(app: any, lessonId: string): boolean {
  if (!app || !getLessonById(lessonId)) return false;
  enterLearnSandbox(app, lessonId);
  startLearnSession(lessonId);
  return true;
}

export default function LearnLessonHost({ app }: LearnLessonHostProps) {
  useLocale();
  const [session, setSession] = useState(() => getLearnSession());
  const [spot, setSpot] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [checkResult, setCheckResult] = useState({ passed: false, detail: '' });
  const advancingRef = useRef(false);
  const resetVersion = useRef(0);

  useEffect(() => {
    const onChange = () => setSession(getLearnSession());
    window.addEventListener(LEARN_EVENT, onChange);
    return () => window.removeEventListener(LEARN_EVENT, onChange);
  }, []);

  const lesson = session.lessonId ? getLessonById(session.lessonId) : null;
  const step = lesson && !session.completedNow ? lesson.steps[session.stepIndex] : null;

  useEffect(() => {
    if (lesson?.id !== 'run-f9-cpm') return;
    let previous: any = calcState.get().last;
    return calcState.subscribe(() => {
      const last: any = calcState.get().last;
      const changed = last !== previous;
      previous = last;
      const current = getLearnSession();
      if (changed && last?.kind === 'cpm' && !last.edit && last.mode === 'full'
        && current.stepIndex === 0 && !current.signals.f9Run && app?.project?._learnSandbox) {
        recordLearnSignal({ f9Run: true });
      }
    });
  }, [app, lesson?.id]);

  useEffect(() => {
    if (!lesson) return;
    const onClick = (event: MouseEvent) => {
      const current = getLearnSession();
      if (current.completedNow || current.stepIndex !== 2 || !app?.project?._learnSandbox) return;
      if (!(event.target instanceof Element)) return;
      const control = event.target.closest('[data-testid], a[download]');
      if (current.lessonId === 'three-week-lookahead' && control?.getAttribute('data-testid') === 'smw-lookahead-copy'
        && document.querySelector('[data-testid="smw-la-3w"].on') && document.querySelector('[data-testid="smw-lookahead-table"] tbody tr')) {
        recordLearnSignal({ copiedLookahead: true });
      } else if (current.lessonId === 'export-report' && (control?.getAttribute('data-testid') === 'f85-pdf'
        || control?.getAttribute('download')?.toLowerCase().startsWith('assurance_report') && control.getAttribute('download')?.endsWith('.docx'))) {
        recordLearnSignal({ exportedReport: true });
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [app, lesson?.id]);

  useEffect(() => {
    if (!lesson || !step) {
      setSpot(null);
      return undefined;
    }
    advancingRef.current = false;
    let pending: ReturnType<typeof setTimeout> | undefined;

    const evaluate = () => {
      const nextSpot = tourTargetBox(tourTarget(step.selector));
      setSpot(current => JSON.stringify(nextSpot) === JSON.stringify(current) ? current : nextSpot);
      const snap = {
        project: app ? app.project : null,
        baseline: app ? app.baseline : null,
        changeBaseline: app ? app.changeBaseline : null,
        tab: app && app.state ? app.state.tab : '',
        selection: app && app.state ? app.state.selection : null,
        openWindows: getOpenWindowIds(app),
      };
      const cur = getLearnSession();
      const signals = lesson.id === 'three-week-lookahead' && document.querySelector('[data-testid="smw-la-3w"].on')
        ? { ...cur.signals, lookaheadWeeks: 3 } : cur.signals;
      const res = checkLessonStep(lesson.id, cur.stepIndex, snap, signals);
      setCheckResult(current => current.passed === res.passed && current.detail === res.detail ? current : res);
      if (res.passed && !advancingRef.current) {
        advancingRef.current = true;
        const version = resetVersion.current;
        pending = setTimeout(() => {
          const latest = getLearnSession();
          if (version === resetVersion.current && latest.lessonId === lesson.id && latest.stepIndex === cur.stepIndex && !latest.completedNow) {
            advanceLearnStep();
          }
          advancingRef.current = false;
        }, 280);
      }
    };

    evaluate();
    const timer = setInterval(evaluate, 300);
    window.addEventListener('resize', evaluate);
    return () => {
      clearInterval(timer);
      clearTimeout(pending);
      window.removeEventListener('resize', evaluate);
    };
  }, [app, lesson && lesson.id, session.stepIndex, session.completedNow]);

  if (!lesson) return null;

  const progress = readLearnProgress();
  const nextLesson = LEARN_LESSONS.find((l) => l.order === lesson.order + 1) || null;

  const handleShowMe = () => {
    if (!step) return;
    runShowMe(app, lesson.id, session.stepIndex);
  };

  const handleReset = () => {
    resetVersion.current += 1;
    advancingRef.current = false;
    enterLearnSandbox(app, lesson.id);
    startLearnSession(lesson.id);
  };

  const handleExit = () => {
    closeLearnSession();
    exitLearnSandbox(app);
  };

  const handleOpenAll = () => {
    if (app && typeof app.wsOpen === 'function') {
      app.wsOpen('F221');
    }
  };

  const handleStartNext = () => {
    if (nextLesson) {
      launchLearnLesson(app, nextLesson.id);
    }
  };

  return (
    <>
      {spot && !session.completedNow ? (
        <div
          className="ll-spotlight"
          aria-hidden="true"
          style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
        />
      ) : null}

      <aside
        className="ll-card"
        role="region"
        aria-label={lt('learn.sandbox_badge')}
        data-testid="learn-side-card"
        data-lesson-id={lesson.id}
        data-step-index={session.stepIndex}
      >
        <div className="ll-head">
          <span className="ll-sandbox-pill" data-testid="learn-sandbox-pill">{lt('learn.sandbox_badge')}</span>
          <span className="ll-lesson-name">{`${lesson.order}. ${lt(lesson.titleKey)}`}</span>
          <button
            type="button"
            className="ll-iconbtn"
            data-testid="learn-exit"
            title={lt('learn.btn_exit')}
            aria-label={lt('learn.btn_exit')}
            onClick={handleExit}
          >
            ×
          </button>
        </div>

        <div className="ll-safe-bar">{lt('learn.sandbox_safe')}</div>

        {session.completedNow ? (
          <div className="ll-body" data-testid="learn-complete-state">
            <div className="ll-done-banner">
              <span className="ll-done-check" aria-hidden="true">✓</span>
              <div>
                <h3 className="ll-step-title">{lt('learn.lesson_complete_title')}</h3>
                <p className="ll-step-body">{lt('learn.lesson_complete_body', { title: lt(lesson.titleKey) })}</p>
              </div>
            </div>
            <div className="ll-actions">
              {nextLesson ? (
                <button type="button" className="ll-btn primary" data-testid="learn-next-lesson" onClick={handleStartNext}>
                  {lt('learn.btn_next_lesson')}
                </button>
              ) : null}
              <button type="button" className="ll-btn" data-testid="learn-all-lessons" onClick={handleOpenAll}>
                {lt('learn.btn_all_lessons')}
              </button>
              <button type="button" className="ll-btn ghost" data-testid="learn-exit-done" onClick={handleExit}>
                {lt('learn.btn_exit')}
              </button>
            </div>
          </div>
        ) : step ? (
          <div className="ll-body">
            <div className="ll-meta">
              <span className="ll-step-count" data-testid="learn-step-counter">
                {lt('learn.step_counter', { n: session.stepIndex + 1, total: lesson.steps.length })}
              </span>
              <div className="ll-dots" aria-hidden="true">
                {lesson.steps.map((s, idx) => (
                  <span
                    key={s.id}
                    className={'ll-dot' + (idx < session.stepIndex ? ' done' : idx === session.stepIndex ? ' active' : '')}
                  />
                ))}
              </div>
            </div>

            <h3 className="ll-step-title" data-testid="learn-step-title">{lt(step.titleKey)}</h3>
            <p className="ll-step-body">{lt(step.bodyKey)}</p>
            <p className="ll-step-hint">{lt(step.hintKey)}</p>

            <div className={'ll-status' + (checkResult.passed ? ' is-pass' : '')} data-testid="learn-step-status">
              <span className="ll-status-dot" aria-hidden="true">{checkResult.passed ? '✓' : '○'}</span>
              <span>{checkResult.passed ? lt('learn.step_passed') : checkResult.detail || lt('learn.step_waiting')}</span>
            </div>

            <div className="ll-actions">
              <button type="button" className="ll-btn primary" data-testid="learn-show-me" onClick={handleShowMe}>
                {lt('learn.btn_show_me')}
              </button>
              <button type="button" className="ll-btn" data-testid="learn-reset" onClick={handleReset}>
                {lt('learn.btn_reset')}
              </button>
              <button type="button" className="ll-btn ghost" data-testid="learn-open-catalog" onClick={handleOpenAll}>
                {`${Object.keys(progress.completed || {}).length}/${LEARN_LESSONS.length}`}
              </button>
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}
