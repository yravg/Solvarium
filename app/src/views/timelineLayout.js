import { dayMonth, monthYear } from '../i18n/format.js';
import { getLocale } from '../i18n/index.js';
// Pure layout math for the vertical Timeline mode of the Gantt tab
// (PlanLab-style: time flows DOWN the y axis, one column per lane).
// No DOM / React here so it can be unit-tested in Node (scripts/test-timeline.mjs).

export const TL = {
  AXIS_W: 92,      // sticky left time axis width
  HEAD_H: 40,      // sticky top lane header height
  BAR_W: 92,       // width of one activity bar (sub-column)
  COL_GAP: 6,      // gap between sub-columns inside a lane
  LANE_PAD: 10,    // padding left/right inside a lane
  HIST_W: 44,      // width of one resource histogram strip
  HIST_GAP: 6,
  MIN_H: 3,        // minimum bar height (px)
  CRIT: '#C2410C',
  DEFAULT: '#3F76A6',
};

const PALETTE = ['#3F76A6', '#3E6B8A', '#8A6A2F', '#6B4E8A', '#2F7A6B', '#A0522D', '#4F6D3E', '#7A3E5C', '#3E7A8A', '#8A7A3E'];

// Which lane an activity belongs to for a given lane mode.
export function laneKeyOf(a, laneMode, resources, hasWbs) {
  if (laneMode === 'crit') return null; // resolved by caller (needs crit set)
  if (laneMode === 'res') {
    let best = null, bestQ = 0;
    for (const [rid, q] of Object.entries(a.req || {})) if (q > bestQ) { bestQ = q; best = rid; }
    return best || 'Unassigned';
  }
  // wbs
  if (hasWbs) return a.wbs || 'Other';
  return 'All activities';
}

// Greedy interval-graph colouring: activities sorted by start get the first
// sub-column whose last finish <= their start. Returns { col, nCols }.
function assignSubColumns(items) {
  items.sort((x, y) => x.s - y.s || x.e - y.e);
  const colEnd = [];
  for (const it of items) {
    let ci = colEnd.findIndex(e => e <= it.s);
    if (ci === -1) { ci = colEnd.length; colEnd.push(it.e); } else colEnd[ci] = it.e;
    it.col = ci;
  }
  return Math.max(1, colEnd.length);
}

// Orthogonal polyline between two ports. d1 = exit direction of the source
// (+1 = downward out of the bottom edge, -1 = upward out of the top edge);
// d2 = travel direction when ARRIVING at the target (+1 = arriving downward
// into its top edge, -1 = arriving upward into its bottom edge).
function routeLink(x1, y1, d1, x2, y2, d2) {
  const stub = 7;
  const p1y = y1 + d1 * stub, p2y = y2 - d2 * stub;
  const f = n => (+n).toFixed(1);
  if (Math.abs(x1 - x2) < 0.5 && (p2y - p1y) * d1 >= 0 && d1 === d2) return 'M' + f(x1) + ',' + f(y1) + ' L' + f(x2) + ',' + f(y2);
  const ymid = (p1y + p2y) / 2;
  return 'M' + f(x1) + ',' + f(y1) + ' L' + f(x1) + ',' + f(p1y) + ' L' + f(x1) + ',' + f(ymid) + ' L' + f(x2) + ',' + f(ymid) + ' L' + f(x2) + ',' + f(p2y) + ' L' + f(x2) + ',' + f(y2);
}

/**
 * layoutTimeline(opts) -> { lanes, bars, ghosts, links, ticks, hlines, hists, dims }
 * opts: {
 *   activities, resources, S, F, crit (Set), laneMode: 'wbs'|'res'|'crit',
 *   ppd (px per day, vertical), win (days shown), makespan,
 *   baseline: {S,F} | null (ghost bars), linksOn, usage: {rid: array} | null,
 *   dayOf(t) -> Date (UTC) for tick labels, zoom: 'month'|'week'|'day'
 * }
 */
export function layoutTimeline(opts) {
  const { activities, resources = [], S, F, crit, laneMode = 'wbs', ppd = 7, win, makespan, baseline = null, linksOn = false, usage = null, dayOf, zoom = 'week', fmtDate } = opts;
  const hasWbs = activities.some(a => a.wbs);
  const resById = new Map(resources.map(r => [r.id, r]));
  // ---- lanes
  const laneOrder = [], laneItems = new Map();
  const keyOf = (a) => laneMode === 'crit' ? (crit.has(a.id) ? 'Critical' : 'Non-critical') : laneKeyOf(a, laneMode, resources, hasWbs);
  if (laneMode === 'crit') { laneOrder.push('Critical', 'Non-critical'); laneItems.set('Critical', []); laneItems.set('Non-critical', []); }
  if (laneMode === 'res') for (const r of resources) { laneOrder.push(r.id); laneItems.set(r.id, []); }
  for (const a of activities) {
    const Sv = S[a.id]; if (Sv === undefined) continue;
    const k = keyOf(a);
    if (!laneItems.has(k)) { laneItems.set(k, []); laneOrder.push(k); }
    const Fv = F[a.id];
    laneItems.get(k).push({ a, s: Sv, e: Math.max(Fv, Sv + 0.5) });
  }
  const lanes = [];
  let x = TL.AXIS_W;
  laneOrder.forEach((k, i) => {
    const items = laneItems.get(k);
    if (laneMode === 'res' && items.length === 0) return; // hide unused resources
    const nCols = assignSubColumns(items);
    const w = TL.LANE_PAD * 2 + nCols * TL.BAR_W + (nCols - 1) * TL.COL_GAP;
    const r = laneMode === 'res' ? resById.get(k) : null;
    const color = laneMode === 'crit' ? (k === 'Critical' ? TL.CRIT : TL.DEFAULT) : r ? r.color : PALETTE[i % PALETTE.length];
    lanes.push({ key: k, label: r ? r.name : k, x, w, nCols, count: items.length, color, items });
    x += w;
  });
  const lanesW = x - TL.AXIS_W;
  // ---- histogram strips (one per resource) to the right of the lanes
  const hists = [];
  let hx = x + (usage ? 14 : 0);
  if (usage) {
    for (const r of resources) {
      const u = usage[r.id] || [];
      let peak = 0; for (let t = 0; t < win; t++) if ((u[t] || 0) > peak) peak = u[t];
      const scale = (TL.HIST_W - 4) / Math.max(r.cap, peak, 1);
      const rects = [];
      for (let t = 0; t < win; t++) {
        const v2 = u[t] || 0; if (!v2) continue;
        const base = Math.min(v2, r.cap), ov = v2 - base;
        rects.push({ key: 'h' + t, x: +(hx + 2).toFixed(1), y: +(TL.HEAD_H + t * ppd).toFixed(1), w: +(base * scale).toFixed(2), h: Math.max(0.8, ppd - 0.35), f: r.color, o: 0.55 });
        if (ov > 0) rects.push({ key: 'o' + t, x: +(hx + 2 + base * scale).toFixed(1), y: +(TL.HEAD_H + t * ppd).toFixed(1), w: +(ov * scale).toFixed(2), h: Math.max(0.8, ppd - 0.35), f: TL.CRIT, o: 1 });
      }
      hists.push({ key: r.id, id: r.id, name: r.name, color: r.color, x: hx, w: TL.HIST_W, capX: +(hx + 2 + r.cap * scale).toFixed(1), rects, peak, cap: r.cap });
      hx += TL.HIST_W + TL.HIST_GAP;
    }
  }
  const totalW = Math.max(hx, x) + 24;
  const bodyH = Math.ceil(win * ppd);
  const totalH = TL.HEAD_H + bodyH + 20;
  // ---- bars
  const bars = [], ghosts = [], barById = new Map();
  for (const ln of lanes) {
    for (const it of ln.items) {
      const a = it.a;
      const bx = ln.x + TL.LANE_PAD + it.col * (TL.BAR_W + TL.COL_GAP);
      const by = TL.HEAD_H + it.s * ppd;
      const bh = Math.max(TL.MIN_H, (F[a.id] - it.s) * ppd);
      const isCrit = crit.has(a.id);
      const isMs = a.dur === 0;
      const b = {
        key: a.id, id: a.id, name: a.name, dur: a.dur, isCrit, isMs,
        x: +bx.toFixed(1), y: +by.toFixed(1), w: TL.BAR_W, h: +bh.toFixed(1),
        fill: isCrit ? TL.CRIT : ln.color,
        lane: ln.key, laneLabel: ln.label, col: it.col,
        s: it.s, f: F[a.id],
        showLbl: bh >= 11,
        lbl: bh >= 11 ? (a.id + ' ' + a.name).slice(0, bh >= 24 ? 15 : 13) : '',
        lbl2: bh >= 24 ? a.name.slice(0, 15) : '',
      };
      bars.push(b); barById.set(a.id, b);
      if (baseline && baseline.S[a.id] !== undefined && !isMs) {
        const gs = baseline.S[a.id], gf = baseline.F[a.id];
        if (gs !== it.s || gf !== F[a.id]) ghosts.push({ key: 'g' + a.id, x: b.x, y: +(TL.HEAD_H + gs * ppd).toFixed(1), w: TL.BAR_W, h: +Math.max(TL.MIN_H, (gf - gs) * ppd).toFixed(1), fill: b.fill });
      }
    }
  }
  // ---- links
  const links = [];
  if (linksOn) {
    for (const a of activities) {
      const b2 = barById.get(a.id); if (!b2) continue;
      for (const pr of a.preds || []) {
        const b1 = barById.get(pr.id); if (!b1) continue;
        const ty = pr.type || 'FS';
        const cx1 = b1.x + b1.w / 2, cx2 = b2.x + b2.w / 2;
        let d;
        if (ty === 'FS') d = routeLink(cx1, b1.y + b1.h, 1, cx2, b2.y, 1);
        else if (ty === 'SS') d = routeLink(cx1 - b1.w / 2 + 6, b1.y, -1, cx2, b2.y, 1);
        else if (ty === 'FF') d = routeLink(cx1 + b1.w / 2 - 6, b1.y + b1.h, 1, cx2, b2.y + b2.h, -1);
        else d = routeLink(cx1 - b1.w / 2 + 6, b1.y, -1, cx2, b2.y + b2.h, -1);
        const isCl = crit.has(a.id) && crit.has(pr.id);
        links.push({ key: pr.id + '>' + a.id, d, stroke: isCl ? TL.CRIT : '#8F8F8F', op: isCl ? 0.85 : 0.5, crit: isCl, type: ty });
      }
    }
  }
  // ---- time axis ticks + horizontal grid lines
  const ticks = [], hlines = [], bands = [];
  if (dayOf) {
    for (let t = 0; t < win; t++) {
      const d = dayOf(t), dw = d.getUTCDay();
      const y = TL.HEAD_H + t * ppd;
      const isMonthStart = d.getUTCDate() === 1;
      if (zoom === 'day') {
        ticks.push({ key: 't' + t, y, day: t, label: dayMonth(d.getTime()), major: dw === 1 || isMonthStart });
        if (dw === 0 || dw === 6) bands.push({ key: 'b' + t, y, h: ppd });
      } else if (zoom === 'week') {
        if (dw === 1 || t === 0) ticks.push({ key: 't' + t, y, day: t, label: dayMonth(d.getTime()), major: isMonthStart || t === 0 });
        if (dw === 6 && ppd >= 6) bands.push({ key: 'b' + t, y, h: Math.min(2, win - t) * ppd });
      } else {
        if (isMonthStart || t === 0) ticks.push({ key: 't' + t, y, day: t, label: (getLocale() === 'en' ? ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2) : monthYear(d.getTime())), major: true });
      }
      if (dw === 1) hlines.push({ key: 'h' + t, y, color: zoom === 'day' ? '#E5E5E5' : '#EBEBEB' });
      if (isMonthStart && t > 0) hlines.push({ key: 'hm' + t, y, color: '#D4D4D4' });
    }
  }
  const dims = { axisW: TL.AXIS_W, headH: TL.HEAD_H, lanesW, totalW, totalH, bodyH, startY: TL.HEAD_H, makespanY: +(TL.HEAD_H + makespan * ppd).toFixed(1), makespan, nBars: bars.length, nLanes: lanes.length, ppd };
  return { lanes, bars, ghosts, links, ticks, hlines, bands, hists, dims };
}

// Sanity helper used by tests: true when no two bars inside the same lane overlap in x AND y.
export function barsOverlap(bars) {
  const byLane = new Map();
  for (const b of bars) { if (!byLane.has(b.lane)) byLane.set(b.lane, []); byLane.get(b.lane).push(b); }
  for (const list of byLane.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      const xo = p.x < q.x + q.w && q.x < p.x + p.w;
      const yo = p.y < q.y + q.h && q.y < p.y + p.h;
      if (xo && yo) return [p.id, q.id];
    }
  }
  return null;
}
