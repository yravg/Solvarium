// Persistence & active session store for Practice Lessons (Learn Mode, F221).
import { LEARN_LESSONS, getLessonById } from './learnCheckers.ts';
import { bestEffort } from '../util/safe.ts';

export const LEARN_STORAGE_KEY = 'solv.learnLessons.v1';
export const LEARN_EVENT = 'solv:learn-changed';

export interface LearnStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LearnProgress {
  completed: Record<string, { completedAt: string }>;
  stepByLesson: Record<string, number>;
  lastLessonId: string | null;
}

export interface LearnSession {
  lessonId: string | null;
  stepIndex: number;
  completedNow: boolean;
  signals: Record<string, unknown>;
}

const DEFAULT_PERSISTED: LearnProgress = {
  completed: {},
  stepByLesson: {},
  lastLessonId: null,
};

let activeSession: LearnSession = {
  lessonId: null,
  stepIndex: 0,
  completedNow: false,
  signals: {},
};

function getStorage(st?: LearnStorage | null): LearnStorage | null {
  if (st) return st;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

function emit(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(LEARN_EVENT));
    }
  } catch (e) { bestEffort('learn event dispatch')(e); }
}

export function readLearnProgress(st?: LearnStorage | null): LearnProgress {
  const store = getStorage(st);
  if (!store) return { ...DEFAULT_PERSISTED, completed: {}, stepByLesson: {} };
  try {
    const raw = store.getItem(LEARN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED, completed: {}, stepByLesson: {} };
    const parsed = JSON.parse(raw);
    return {
      completed: parsed && typeof parsed.completed === 'object' && parsed.completed ? { ...parsed.completed } : {},
      stepByLesson: parsed && typeof parsed.stepByLesson === 'object' && parsed.stepByLesson ? { ...parsed.stepByLesson } : {},
      lastLessonId: parsed && typeof parsed.lastLessonId === 'string' ? parsed.lastLessonId : null,
    };
  } catch {
    return { ...DEFAULT_PERSISTED, completed: {}, stepByLesson: {} };
  }
}

export function writeLearnProgress(next: LearnProgress, st?: LearnStorage | null): LearnProgress {
  const store = getStorage(st);
  if (store) {
    try { store.setItem(LEARN_STORAGE_KEY, JSON.stringify(next)); } catch (e) { bestEffort('learn progress storage')(e); }
  }
  emit();
  return next;
}

export function markLessonComplete(lessonId: string, st?: LearnStorage | null): LearnProgress {
  const cur = readLearnProgress(st);
  const next: LearnProgress = {
    ...cur,
    completed: {
      ...cur.completed,
      [lessonId]: { completedAt: new Date().toISOString() },
    },
    lastLessonId: lessonId,
  };
  return writeLearnProgress(next, st);
}

export function setLessonStepProgress(lessonId: string, stepIndex: number, st?: LearnStorage | null): LearnProgress {
  const cur = readLearnProgress(st);
  const next: LearnProgress = {
    ...cur,
    stepByLesson: {
      ...cur.stepByLesson,
      [lessonId]: stepIndex,
    },
    lastLessonId: lessonId,
  };
  return writeLearnProgress(next, st);
}

export function resetLessonProgress(lessonId: string, st?: LearnStorage | null): LearnProgress {
  const cur = readLearnProgress(st);
  const completed = { ...cur.completed };
  const stepByLesson = { ...cur.stepByLesson };
  delete completed[lessonId];
  delete stepByLesson[lessonId];
  return writeLearnProgress({ ...cur, completed, stepByLesson }, st);
}

export function learnProgressSummary(progress: LearnProgress = readLearnProgress()): { doneCount: number; total: number; pct: number } {
  const total = LEARN_LESSONS.length;
  const doneCount = LEARN_LESSONS.filter((l) => Boolean(progress.completed && progress.completed[l.id])).length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  return { doneCount, total, pct };
}

export function getLearnSession(): LearnSession {
  return { ...activeSession, signals: { ...activeSession.signals } };
}

export function startLearnSession(lessonId: string, st?: LearnStorage | null): LearnSession | null {
  const lesson = getLessonById(lessonId);
  if (!lesson) return null;
  activeSession = {
    lessonId: lesson.id,
    stepIndex: 0,
    completedNow: false,
    signals: {},
  };
  setLessonStepProgress(lesson.id, 0, st);
  emit();
  return getLearnSession();
}

export function advanceLearnStep(st?: LearnStorage | null): LearnSession {
  const lesson = activeSession.lessonId ? getLessonById(activeSession.lessonId) : null;
  if (!lesson) return getLearnSession();
  const nextIdx = activeSession.stepIndex + 1;
  if (nextIdx >= lesson.steps.length) {
    activeSession = { ...activeSession, stepIndex: lesson.steps.length, completedNow: true };
    markLessonComplete(lesson.id, st);
  } else {
    activeSession = { ...activeSession, stepIndex: nextIdx, completedNow: false };
    setLessonStepProgress(lesson.id, nextIdx, st);
  }
  emit();
  return getLearnSession();
}

export function recordLearnSignal(patch?: Record<string, unknown> | null): LearnSession {
  if (!patch || typeof patch !== 'object') return getLearnSession();
  activeSession = {
    ...activeSession,
    signals: { ...activeSession.signals, ...patch },
  };
  emit();
  return getLearnSession();
}

export function closeLearnSession(): LearnSession {
  activeSession = { lessonId: null, stepIndex: 0, completedNow: false, signals: {} };
  emit();
  return getLearnSession();
}
