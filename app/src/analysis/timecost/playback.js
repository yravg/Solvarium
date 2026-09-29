// Time-lapse playback (F23): planned progress at a playback day and the cumulative planned cost S-curve.
// Day indices on the engine grid (exclusive finish). Completed work is 100% and costs nothing (never priced).

export const PERIOD = 7; // one tick = one week

/** Planned fraction complete of activity a at day t under schedule res. */
export function progressAt(a, res, t) {
  if (a.status === 'Complete') return 1;
  const s = res.S[a.id], f = res.F[a.id];
  if (t <= s) return 0;
  if (t >= f) return 1;
  return (t - s) / (f - s);
}

/**
 * Cumulative planned cost at each day t0..t1: every activity's cost (td + fixed) spread evenly over its
 * remaining span [max(S, dataDate), F). Returns [{t, v}]; v is null when nothing is priced.
 */
export function sCurve(project, res, per, t0, t1) {
  const DD = project.dataDate | 0;
  const daily = new Map();
  let any = false;
  for (const a of project.activities) {
    const c = per && per[a.id]; if (!c) continue;
    const cost = (c.td || 0) + (c.fixed || 0); if (!cost) continue;
    any = true;
    const s = Math.max(DD, res.S[a.id]), f = Math.max(s + 1, res.F[a.id]);
    for (let t = s; t < f; t++) daily.set(t, (daily.get(t) || 0) + cost / (f - s));
  }
  const out = [];
  let v = 0;
  for (let t = t0; t <= t1; t++) { v += daily.get(t - 1) || 0; out.push({ t, v: any ? v : null }); }
  return out;
}

/** Next playback day: one period on, clamped to the end. */
export const tick = (t, t1) => Math.min(t1, t + PERIOD);

// Saved playback preferences (T-44-06): the chosen speed survives a reload. Per viewer, in localStorage;
// an unreadable or blocked store falls back to the defaults and a refused write changes nothing.
export const PLAY_PREFS_KEY = 'airl.playback.v1';
export const PLAY_SPEEDS = [1, 2, 4];
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function loadPlayPrefs(store = ls()) {
  try { const p = JSON.parse(store.getItem(PLAY_PREFS_KEY)) || {}; return { speed: PLAY_SPEEDS.includes(p.speed) ? p.speed : 1 }; } catch { return { speed: 1 }; }
}
export function savePlayPrefs(patch, store = ls()) {
  try { store.setItem(PLAY_PREFS_KEY, JSON.stringify({ ...loadPlayPrefs(store), ...patch })); return true; } catch { return false; }
}
