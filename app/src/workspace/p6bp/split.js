// Inner pane ratio for Activity Details (P6BP-010). Kept per user on the panels store (P.patch 'splits').
export const SPLIT_IDS = ['relationships', 'notebook', 'steps', 'feedback', 'discussion'];
export const SPLIT_LO = 20, SPLIT_HI = 80, SPLIT_STEP = 2;
export const SPLIT_DEF = { relationships: 50, notebook: 32, steps: 68, feedback: 50, discussion: 62 };

export function clampSplit(n, fallback = 50) {
  const x = +n;
  if (!Number.isFinite(x)) return fallback;
  return Math.min(SPLIT_HI, Math.max(SPLIT_LO, Math.round(x)));
}

/** Arrow keys move the left pane by SPLIT_STEP percent. Other keys are ignored. */
export function stepSplit(pct, key) {
  if (key === 'ArrowLeft' || key === 'ArrowDown') return clampSplit((+pct || 0) - SPLIT_STEP);
  if (key === 'ArrowRight' || key === 'ArrowUp') return clampSplit((+pct || 0) + SPLIT_STEP);
  return null;
}

/** Pointer x inside a host of `size` px, as a clamped percent. Null when the host has no width. */
export function dragSplit(client, origin, size) {
  if (!(size > 0)) return null;
  return clampSplit((client - origin) / size * 100);
}

export function readSplit(P, id) {
  const bag = P.get('splits') || {};
  return clampSplit(bag[id], SPLIT_DEF[id] ?? 50);
}

export function writeSplit(P, id, n) {
  const v = clampSplit(n, SPLIT_DEF[id] ?? 50);
  P.patch('splits', { [id]: v });
  return v;
}
