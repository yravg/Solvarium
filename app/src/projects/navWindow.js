// Projects and documents window: float, dock left or right, maximize. Pure geometry plus the stored-state reader.
export const NAV_WIN_KEY = 'solvarium.navWindow';
export const DEFAULT_NAV_WIN = { mode: 'float', float: { left: 90, top: 80, width: 960, height: 620 } };
const DOCK = 640;
const MODES = ['float', 'left', 'right', 'max'];

export function clampFloat(r, view) {
  const width = Math.min(r.width, view.width), height = Math.min(r.height, view.height);
  return { left: Math.max(0, Math.min(r.left, view.width - width)), top: Math.max(0, Math.min(r.top, view.height - height)), width, height };
}

export function navRect(mode, float, view) {
  const width = Math.min(DOCK, view.width);
  if (mode === 'max') return { left: 0, top: 0, width: view.width, height: view.height };
  if (mode === 'left') return { left: 0, top: 0, width, height: view.height };
  if (mode === 'right') return { left: view.width - width, top: 0, width, height: view.height };
  return clampFloat(float, view);
}

export function readNavWin(raw) {
  let s = null;
  try { s = JSON.parse(raw); } catch { return DEFAULT_NAV_WIN; }
  if (!s || typeof s !== 'object') return DEFAULT_NAV_WIN;
  const f = s.float, good = f && ['left', 'top', 'width', 'height'].every(k => Number.isFinite(f[k]));
  return { mode: MODES.includes(s.mode) ? s.mode : 'float', float: good ? f : DEFAULT_NAV_WIN.float };
}
