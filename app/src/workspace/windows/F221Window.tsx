import React, { useEffect, useState } from 'react';
import { useLocale } from '../../i18n/index.js';
import { LEARN_LESSONS } from '../../learn/learnCheckers.ts';
import {
  LEARN_EVENT,
  readLearnProgress,
  learnProgressSummary,
  resetLessonProgress,
} from '../../learn/learnStore.ts';
import { launchLearnLesson } from '../../learn/LearnLessonHost.tsx';
import { lt } from '../../learn/learnI18n.ts';
import { injectCss } from './injectCss.ts';
import css from './f221.css?inline';

injectCss('f221', css);

interface LearnLesson {
  id: string;
  order: number;
  minutes: number;
  titleKey: string;
  subKey: string;
}

interface LearnProgress {
  completed?: Record<string, unknown>;
  stepByLesson?: Record<string, number>;
}

export interface F221Api {
  app?: unknown;
  close?: () => void;
}

export interface F221WindowProps {
  api?: F221Api;
  props?: { lesson?: string };
}

export default function F221Window({ api, props }: F221WindowProps) {
  useLocale();
  const app = api && api.app;
  const [progress, setProgress] = useState<LearnProgress>(() => readLearnProgress() as LearnProgress);
  const [filter, setFilter] = useState<string>('all');

  useEffect(() => {
    const onChange = () => setProgress(readLearnProgress() as LearnProgress);
    window.addEventListener(LEARN_EVENT, onChange);
    return () => window.removeEventListener(LEARN_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (props && props.lesson && app) {
      launchLearnLesson(app, props.lesson);
    }
  }, [props && props.lesson]);

  const summary = learnProgressSummary(progress as never);
  const doneCount = summary.doneCount;
  const todoCount = summary.total - doneCount;

  const visible = (LEARN_LESSONS as LearnLesson[]).filter((lesson) => {
    const isDone = Boolean(progress.completed && progress.completed[lesson.id]);
    if (filter === 'done') return isDone;
    if (filter === 'todo') return !isDone;
    return true;
  });

  const handleStart = (lessonId: string) => {
    if (!app) return;
    launchLearnLesson(app, lessonId);
    if (api && typeof api.close === 'function') {
      api.close();
    }
  };

  return (
    <div className="f221" data-testid="f221">
      <header className="f221-hero">
        <div className="f221-hero-main">
          <div className="f221-kicker">{lt('learn.sandbox_badge')}</div>
          <h2 className="f221-title">{lt('learn.screen_title')}</h2>
          <p className="f221-sub">{lt('learn.screen_sub')}</p>
        </div>
        <div className="f221-prog-box" data-testid="f221-progress">
          <div className="f221-prog-row">
            <strong>{lt('learn.progress_summary', { done: summary.doneCount, total: summary.total })}</strong>
            <span>{`${summary.pct}%`}</span>
          </div>
          <div className="f221-bar" aria-hidden="true">
            <div className="f221-bar-fill" style={{ width: `${summary.pct}%` }} />
          </div>
        </div>
      </header>

      {/* The group label goes through the locale table like every other user-facing string. */}
      <div className="f221-filters" role="group" aria-label={lt('learn.aria_filter')}>
        {([
          ['all', lt('learn.filter_all', { n: summary.total })],
          ['todo', lt('learn.filter_todo', { n: todoCount })],
          ['done', lt('learn.filter_done', { n: doneCount })],
        ] as [string, string][]).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={'f221-filter' + (filter === k ? ' on' : '')}
            aria-pressed={filter === k ? 'true' : 'false'}
            data-testid={'f221-filter-' + k}
            onClick={() => setFilter(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="f221-grid" data-testid="f221-grid">
        {visible.map((lesson) => {
          const isDone = Boolean(progress.completed && progress.completed[lesson.id]);
          const startedStep = progress.stepByLesson && typeof progress.stepByLesson[lesson.id] === 'number';
          const badgeText = isDone
            ? lt('learn.badge_done')
            : startedStep
              ? lt('learn.badge_in_progress')
              : lt('learn.badge_new');
          const ctaText = isDone
            ? lt('learn.btn_replay')
            : startedStep
              ? lt('learn.btn_continue')
              : lt('learn.btn_start');
          // UX-012: eight cards share one screen, so every seat must announce its own lesson:
          // the base CTA word alone left "Start lesson" x8 as one accessible name in both languages.
          const lessonTitle = lt(lesson.titleKey);
          const startName = ctaText + (lessonTitle ? ': ' + lessonTitle : '');
          const resetName = lt('learn.btn_reset') + (lessonTitle ? ': ' + lessonTitle : '');

          return (
            <article
              key={lesson.id}
              className={'f221-card' + (isDone ? ' is-done' : '')}
              data-testid={'f221-lesson-' + lesson.id}
            >
              <div className="f221-card-top">
                <span className="f221-num">{`#${lesson.order}`}</span>
                <span className="f221-min">{lt('learn.minutes', { m: lesson.minutes })}</span>
                <span
                  className={'f221-badge' + (isDone ? ' done' : startedStep ? ' wip' : '')}
                  data-testid={'f221-badge-' + lesson.id}
                >
                  {isDone ? '✓ ' : ''}{badgeText}
                </span>
              </div>
              <h3 className="f221-card-title">{lt(lesson.titleKey)}</h3>
              <p className="f221-card-sub">{lt(lesson.subKey)}</p>
              <div className="f221-card-foot">
                <button
                  type="button"
                  className="f221-start"
                  data-testid={'f221-start-' + lesson.id}
                  title={startName}
                  aria-label={startName}
                  onClick={() => handleStart(lesson.id)}
                >
                  {ctaText}
                </button>
                {isDone ? (
                  <button
                    type="button"
                    className="f221-reset"
                    data-testid={'f221-reset-' + lesson.id}
                    title={resetName}
                    aria-label={resetName}
                    onClick={() => resetLessonProgress(lesson.id)}
                  >
                    {lt('learn.btn_reset')}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
