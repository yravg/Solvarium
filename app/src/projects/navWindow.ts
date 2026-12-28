// Projects and documents window: float, dock left or right, maximize. Pure geometry plus the stored-state reader.
export type NavWinMode = 'float' | 'left' | 'right' | 'max';

export interface NavRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface NavWinState {
  mode: NavWinMode;
  float: NavRect;
}

export const NAV_WIN_KEY = 'solvarium.navWindow';
export const DEFAULT_NAV_WIN: NavWinState = { mode: 'float', float: { left: 90, top: 80, width: 960, height: 620 } };
const DOCK = 640;
const MODES: readonly NavWinMode[] = ['float', 'left', 'right', 'max'];

export function clampFloat(r: NavRect, view: ViewportSize): NavRect {
  const width = Math.min(r.width, view.width), height = Math.min(r.height, view.height);
  return { left: Math.max(0, Math.min(r.left, view.width - width)), top: Math.max(0, Math.min(r.top, view.height - height)), width, height };
}

export function navRect(mode: NavWinMode, float: NavRect, view: ViewportSize): NavRect {
  const width = Math.min(DOCK, view.width);
  if (mode === 'max') return { left: 0, top: 0, width: view.width, height: view.height };
  if (mode === 'left') return { left: 0, top: 0, width, height: view.height };
  if (mode === 'right') return { left: view.width - width, top: 0, width, height: view.height };
  return clampFloat(float, view);
}

export function readNavWin(raw: string | null | undefined): NavWinState {
  let s: { mode?: NavWinMode; float?: Record<string, unknown> } | null = null;
  try { s = JSON.parse(raw as string) as { mode?: NavWinMode; float?: Record<string, unknown> }; } catch { return DEFAULT_NAV_WIN; }
  if (!s || typeof s !== 'object') return DEFAULT_NAV_WIN;
  const f = s.float, good = !!f && (['left', 'top', 'width', 'height'] as const).every(k => Number.isFinite(f[k]));
  return { mode: s.mode && MODES.includes(s.mode) ? s.mode : 'float', float: good ? (f as unknown as NavRect) : DEFAULT_NAV_WIN.float };
}
