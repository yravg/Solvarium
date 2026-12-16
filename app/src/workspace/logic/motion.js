// F39 Motion and feedback: the rules behind the Gantt's motion layer, pure and timer-free so node can test them.
//
//   collapseCommand(cmd, o)         the keyboard commands of the phase tree (Ctrl+ Ctrl- Ctrl+Shift+ Ctrl* Alt+N Shift+Alt+N) -> { collapsed, expandLevel }
//   keyCommand(e)                   the command a keydown event means, or null
//   animateRows(n, reduced)         whether rows animate (120 ms) at all: off above 2,000 affected rows and under reduced motion
//   flipDeltas(prev, next)          FLIP: how far each row moved (px), so it can slide back to rest
//   changedCells(prev, cur)         what a calculation changed against the previous run: cells to flash and bars to ghost
//   toastModel(o)                   the success toast ("Finish 14-Mar-25, -3 wd"), 3 s, or the persistent error toast
//   createProgress(o)               a progress toast that appears only after 300 ms
//   zoomAt(o)                       Ctrl+wheel zoom anchored at the pointer date
//   scrub / stepFor                 playback scrub position and the "days per second" rate
import { levelOf, expandOneLevel } from '../../analysis/gantt/filters.js';

export const FLASH_MS = 800, GHOST_MS = 600, ROW_MS = 120, TOAST_MS = 3000, PROGRESS_DELAY_MS = 300, ROW_LIMIT = 2000;
export const FLASH_COLOR = '#FFF3B0';
export const PPD_MIN = 0.2, PPD_MAX = 200;

const keyOf = (k) => String(k);
const subtree = (keys, sel) => keys.filter(k => k === sel || k.startsWith(sel + ' / '));
const ancestorsOf = (key) => { const parts = key.split(' / '); return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join(' / ')); };

/**
 * cmd: 'expand' | 'collapse' | 'expandNext' | 'invert' | { level: N } | { level: N, selected: true }
 * o: { keys (every group key in table order), collapsed ({key: bool}), selected ([group keys]) }
 * -> { collapsed, expandLevel }: the next Gantt settings. Every command clears expandLevel, as a click on a group row does.
 */
export function collapseCommand(cmd, o) {
  const keys = o.keys || [], sel = (o.selected || []).filter(k => keys.includes(k));
  let c = { ...(o.collapsed || {}) };
  const done = (expandLevel = null) => ({ collapsed: c, expandLevel });
  if (cmd && typeof cmd === 'object' && cmd.level != null) {
    const n = Math.max(1, Math.min(9, cmd.level | 0));
    if (!cmd.selected) { c = {}; return { collapsed: c, expandLevel: n }; }
    for (const s of sel) for (const k of subtree(keys, s)) c[k] = levelOf(k) >= n;
    return done();
  }
  if (cmd === 'invert') {
    const scope = sel.length ? [...new Set(sel.flatMap(s => subtree(keys, s)))] : keys;
    for (const k of scope) c[k] = !c[k];
    return done();
  }
  for (const s of sel) {
    if (cmd === 'collapse') c[s] = true;
    else if (cmd === 'expand') { c[s] = false; for (const a of ancestorsOf(s)) c[a] = false; }
    else if (cmd === 'expandNext') { c = expandOneLevel(c, s, keys); for (const a of ancestorsOf(s)) c[a] = false; }
  }
  return done();
}

/** The collapse command a keydown means, or null. Ctrl+= / Ctrl++ expand, Ctrl+- collapse, Ctrl+Shift++ next level, Ctrl+* invert, Alt+1..9, Shift+Alt+1..9. */
export function keyCommand(e) {
  const ctrl = e.ctrlKey || e.metaKey, code = e.code || '', key = e.key || '';
  if (ctrl && !e.altKey) {
    if (code === 'Equal' || code === 'NumpadAdd' || key === '=' || key === '+') return e.shiftKey ? 'expandNext' : 'expand';
    if (code === 'Minus' || code === 'NumpadSubtract' || key === '-' || key === '_') return 'collapse';
    if (code === 'NumpadMultiply' || key === '*') return 'invert';
    return null;
  }
  if (e.altKey && !ctrl) {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (m) return { level: +m[1], selected: !!e.shiftKey };
  }
  return null;
}

/** Rows animate for at most 2,000 affected rows, and never under reduced motion. */
export const animateRows = (n, reduced) => !reduced && n <= ROW_LIMIT;

/** Reduced motion: the user's own switch ('reduce' / 'full') wins over the system setting ('auto'). */
export const isReduced = (mode, systemReduced) => (mode === 'reduce' ? true : mode === 'full' ? false : !!systemReduced);

/** FLIP: for rows present before and after, the distance (px) each moved; rows that did not move are left out. */
export function flipDeltas(prev, next) {
  const out = [];
  for (const [k, top] of Object.entries(next)) if (k in prev && Math.abs(prev[k] - top) > 0.5) out.push({ key: k, dy: prev[k] - top });
  return out;
}

/**
 * What a calculation changed against the previous run. prev / cur = { S:{id}, F:{id}, dur?:{id}, tf?:{id} } (day indices).
 * -> { cells: {id: { sd, fd, dur, tf }}, ghosts: {id: {S, F}}, n }  ghosts = the old position of every bar that moved
 */
export function changedCells(prev, cur) {
  const cells = {}, ghosts = {};
  if (!prev || !cur) return { cells, ghosts, n: 0 };
  for (const id of Object.keys(cur.S || {})) {
    if (prev.S[id] === undefined) continue;
    const sd = prev.S[id] !== cur.S[id], fd = prev.F[id] !== cur.F[id];
    const dur = !!(prev.dur && cur.dur && prev.dur[id] !== undefined && prev.dur[id] !== cur.dur[id]);
    const tf = !!(prev.tf && cur.tf && prev.tf[id] !== undefined && prev.tf[id] !== cur.tf[id]);
    if (!(sd || fd || dur || tf)) continue;
    cells[id] = { sd, fd, dur, tf };
    if (sd || fd) ghosts[id] = { S: prev.S[id], F: prev.F[id] };
  }
  return { cells, ghosts, n: Object.keys(cells).length };
}

const sgn = (n) => (n > 0 ? '+' + n : n < 0 ? '-' + Math.abs(n) : '0');
/**
 * The calculation toast. { finish: 'text', delta: working days vs the previous run, unit, error } ->
 * { text, ms (0 = stays until dismissed), tone }. A success toast hides after 3 s; an error stays.
 */
export function toastModel({ finish, delta, unit = 'wd', error, label }) {
  if (error) return { text: String(error), ms: 0, tone: 'error' };
  const d = delta == null || delta === 0 ? '' : ', ' + sgn(delta) + ' ' + unit;
  return { text: 'Finish ' + finish + d, detail: label || '', ms: TOAST_MS, tone: 'ok' };
}

/**
 * A progress toast that appears only if the work takes longer than 300 ms.
 * o = { show(text, pct), hide(), delay, setT, clearT }; -> { start(label), update(pct), done(), shown() }.
 */
export function createProgress({ show, hide, delay = PROGRESS_DELAY_MS, setT = setTimeout, clearT = clearTimeout }) {
  let timer = null, on = false, label = '', pct = null;
  const flush = () => { on = true; show(label, pct); };
  return {
    start(l) { this.done(); label = l; pct = null; timer = setT(flush, delay); },
    update(p) { pct = p; if (on) show(label, pct); },
    done() { if (timer != null) { clearT(timer); timer = null; } if (on) { on = false; hide(); } },
    shown: () => on,
  };
}

/**
 * Ctrl+wheel zoom anchored at the pointer. ppd now, deltaY of the wheel, pointerX (px from the chart's left edge, inside the visible area),
 * scrollLeft of the chart -> { ppd, scrollLeft } so the date under the pointer stays under it. Continuous: no easing, no overshoot.
 */
export function zoomAt({ ppd, deltaY, pointerX, scrollLeft, k = 0.0015 }) {
  const next = Math.max(PPD_MIN, Math.min(PPD_MAX, ppd * Math.exp(-deltaY * k)));
  const day = (scrollLeft + pointerX) / ppd;
  return { ppd: next, scrollLeft: Math.max(0, day * next - pointerX), day };
}

export function anchoredZoomScroll({ oldPpd, newPpd, scrollLeft, viewW, maxChartW = Infinity }) {
  if (!(oldPpd > 0) || !(newPpd > 0)) return Math.max(0, scrollLeft || 0);
  const vw = Math.max(0, viewW || 0);
  const centerDay = ((scrollLeft || 0) + vw / 2) / oldPpd;
  const raw = centerDay * newPpd - vw / 2;
  const cap = Number.isFinite(maxChartW) ? Math.max(0, maxChartW - vw) : Infinity;
  return Math.max(0, Math.min(cap, Math.round(raw)));
}

export function revealScrollPos({ rowTop, rowH = 24, viewH = 600, headH = 0, barX = null, barW = 0, viewW = 800, maxChartW = Infinity }) {
  const bodyH = Math.max(0, viewH - headH);
  const top = Math.max(0, Math.round(rowTop - Math.max(0, (bodyH - rowH) / 2)));
  let left = null;
  if (barX != null && Number.isFinite(barX)) {
    const vw = Math.max(0, viewW);
    const center = barX + Math.max(0, barW) / 2;
    const cap = Number.isFinite(maxChartW) ? Math.max(0, maxChartW - vw) : Infinity;
    left = Math.max(0, Math.min(cap, Math.round(center - vw / 2)));
  }
  return { top, left };
}

export function dataDateScrollPos({ ddX, viewW = 800, maxChartW = Infinity }) {
  const vw = Math.max(0, viewW);
  const cap = Number.isFinite(maxChartW) ? Math.max(0, maxChartW - vw) : Infinity;
  return Math.max(0, Math.min(cap, Math.round((ddX || 0) - Math.round(vw * 0.15))));
}

/** The day a scrub slider position means (0..1 of t0..t1), whole days. */
export const scrubDay = (frac, t0, t1) => Math.max(t0, Math.min(t1, Math.round(t0 + frac * (t1 - t0))));
/** A rate typed as days per second -> the playback step (days per tick of the 1 s clock). */
export const stepFor = (rate) => Math.max(1, Math.min(365, Math.round(+rate || 1)));

// the user's own switch lives in localStorage (api.prefs('F39').set('motion', 'auto' | 'reduce' | 'full')); the system setting is the CSS media query
export const MOTION_KEY = 'airl.ws.F39.motion';
export const motionMode = () => { try { const v = JSON.parse(localStorage.getItem(MOTION_KEY)); return v === 'reduce' || v === 'full' ? v : 'auto'; } catch { return 'auto'; } };
export const systemReduced = () => { try { return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; } };
/** reduced motion in effect right now */
export const reducedNow = () => isReduced(motionMode(), systemReduced());
export { keyOf };
