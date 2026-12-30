// Inner pane ratio for Activity Details (P6BP-010). Kept per user on the panels store (P.patch 'splits').
export type SplitId = 'relationships' | 'notebook' | 'steps' | 'feedback' | 'discussion';

export interface SplitStore {
  get: (key: string) => Record<string, number> | undefined;
  patch: (key: string, value: Record<string, number>) => void;
}

export const SPLIT_IDS: readonly SplitId[] = ['relationships', 'notebook', 'steps', 'feedback', 'discussion'];
export const SPLIT_LO = 20, SPLIT_HI = 80, SPLIT_STEP = 2;
export const SPLIT_DEF: Record<SplitId, number> = { relationships: 50, notebook: 32, steps: 68, feedback: 50, discussion: 62 };

export function clampSplit(n: unknown, fallback = 50): number {
  const x = +(n as number);
  if (!Number.isFinite(x)) return fallback;
  return Math.min(SPLIT_HI, Math.max(SPLIT_LO, Math.round(x)));
}

export function stepSplit(pct: number, key: string): number | null {
  if (key === 'ArrowLeft' || key === 'ArrowDown') return clampSplit((+pct || 0) - SPLIT_STEP);
  if (key === 'ArrowRight' || key === 'ArrowUp') return clampSplit((+pct || 0) + SPLIT_STEP);
  return null;
}

export function dragSplit(client: number, origin: number, size: number): number | null {
  if (!(size > 0)) return null;
  return clampSplit((client - origin) / size * 100);
}

export function readSplit(P: SplitStore, id: SplitId | string): number {
  const bag = P.get('splits') || {};
  return clampSplit(bag[id], SPLIT_DEF[id as SplitId] ?? 50);
}

export function writeSplit(P: SplitStore, id: SplitId | string, n: number): number {
  const v = clampSplit(n, SPLIT_DEF[id as SplitId] ?? 50);
  P.patch('splits', { [id]: v });
  return v;
}
