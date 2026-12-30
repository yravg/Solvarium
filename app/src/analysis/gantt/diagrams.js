// The diagram strip under the Activity Gantt (owner ask, 14 Oct): which panes show and how the "Diagrams" menu edits them. Pure, node-testable.
//   gs.panels   the stored list (st.gantt.panels, saved with the layout)      gs.diagrams   null | true | false  (the switch "Show diagrams under the Gantt")
// A Spider project with no stored pane shows Spider's own three (Earned value analysis, Success Probability Trends Three Scenarios / Monte Carlo)
// unless the switch is off; any other project shows the list it has (empty = today's output). `diagrams: false` is the old behaviour: no strip.
import { PANELS } from './settings.js';

export const SPIDER_SET = Object.freeze(['eva', 'trendscen', 'trendmc']);
export const MAX_PANES = 4; // the same cap as the Gantt view window (F07); built-in panes only, description panes have none (DSH-014)
/** the key of a pane entry: a built-in key, or 'd:' + the id of a { desc } pane (DSH step 3) */
export const paneKey = (e) => (typeof e === 'string' ? e : 'd:' + e.desc.id);
/** glyph (workspace/shell/glyphs.jsx) of each pane kind */
export const PANE_ICON = Object.freeze({ cost: 'dollar', scurve: 'cpm', eva: 'trend', acwp: 'dollar', workload: 'bars', overload: 'peaks', trend: 'history', trendscen: 'peaks', trendprob: 'peaks', trendmc: 'peaks', material: 'layers', userfield: 'tag', cashflow: 'dollar' });

/** The panes drawn: the stored list, or Spider's three for a Spider project that has none; nothing when the switch is off. */
export function effectivePanes(gs, isSpider) {
  if (gs.diagrams === false) return [];
  return gs.panels.length ? gs.panels : isSpider ? SPIDER_SET.slice() : [];
}
/** gs with `panels` replaced by the panes drawn (one place for every reader of the settings) */
export const withPanes = (gs, isSpider) => (isSpider || gs.diagrams === false ? { ...gs, panels: effectivePanes(gs, isSpider) } : gs);

/**
 * One edit of the strip -> the patch for st.gantt ({ panels, diagrams }). `gs` = the stored settings (normalizeSettings), action:
 *   'toggle' key  tick / untick one kind (or close a description pane by its key)     'add' desc  a description pane     'spider'  add Spider's three     'hide'  none and the switch off     'switch' on|off  the switch
 * Unticking the last pane of a Spider project switches the strip off, otherwise Spider's default would come back.
 */
export function paneEdit(gs, isSpider, action, arg) {
  const cur = effectivePanes({ ...gs, diagrams: true }, isSpider), on = gs.diagrams !== false, built = (l) => l.filter(e => typeof e === 'string').length;
  const keep = (list) => ({ panels: list.filter(k => typeof k !== 'string' || PANELS.includes(k)), diagrams: list.length || !isSpider ? true : false });
  if (action === 'toggle') { const l = cur.some(e => paneKey(e) === arg) ? cur.filter(e => paneKey(e) !== arg) : built(cur) >= MAX_PANES || !PANELS.includes(arg) ? cur : [...cur, arg]; return keep(on ? l : PANELS.includes(arg) ? [arg] : []); }
  if (action === 'add') { const base = on ? cur : [], i = arg && arg.id != null ? base.findIndex(e => paneKey(e) === 'd:' + arg.id) : -2; // DSH-014: a description pane, no cap; one already shown is replaced in place (D04 editor)
    return i === -2 ? keep(base) : keep(i < 0 ? [...base, { desc: arg }] : base.map((e, k) => (k === i ? { desc: arg } : e))); }
  if (action === 'spider') { const base = on ? cur : []; let room = MAX_PANES - built(base); return keep([...base, ...SPIDER_SET.filter(k => !base.includes(k) && room-- > 0)]); }
  if (action === 'hide') return { panels: [], diagrams: false };
  if (action === 'switch') return arg ? { panels: gs.panels, diagrams: true } : { panels: gs.panels, diagrams: false };
  if (action === 'move') { const a = cur.slice(), i = a.findIndex(e => paneKey(e) === arg.key), j = i + arg.d; if (i < 0 || j < 0 || j >= a.length) return null; [a[i], a[j]] = [a[j], a[i]]; return { panels: a, diagrams: true }; }
  return null;
}

/** [vmin, vmax] of a pane: the data's own range for a Spider pane (`fit`: the trend lines run 20..72, not 0..100), else from 0 up (cash and stock may go below) */
export const paneRange = (res, all) => (res.fit && all.length ? [Math.min(...all), Math.max(...all)] : [Math.min(0, ...all), res.max || Math.max(1, ...all)]);

/** y ticks of a `fit` pane h px high (6 px pad as seriesPath): the lowest, the highest and round steps between them that keep 16 px from both -> [{ v, y }] */
export function niceAxis(vmin, vmax, h) {
  const span = Math.max(1e-9, vmax - vmin), top = 6, bot = h - 6, y = (v) => +(bot - ((v - vmin) / span) * (bot - top)).toFixed(1);
  const raw = span / Math.max(1, Math.floor((bot - top) / 26)), mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const ticks = [vmin];
  for (let v = Math.ceil(vmin / step) * step; v < vmax; v += step) if (Math.abs(y(v) - y(vmin)) >= 16 && Math.abs(y(v) - y(vmax)) >= 16) ticks.push(v);
  ticks.push(vmax);
  return ticks.map(v => ({ v, y: y(v) }));
}

const BAR_FORMS = new Set(['histogram', 'stacked', 'flow']);
/**
 * DSH step 3 (D05): a description pane drawn by its form on the Gantt x scale (px a day, t = project day), with seriesPath's y (6 px pad).
 * histogram / flow: a bar per point and series, side by side across its period (to the next point), up from zero or down below it;
 * stacked: the bars pile up (the range grows to the top of the stack); a dashed series (capacity, a total) and every other form stay lines;
 * banana: the band between its first two curves.  -> { range: [vmin, vmax], barred: Set(series index), bars: [{ key, t, x, y, w, h, color }], band: d | null }
 */
export function paneShapes(form, series, px, h, [vmin, vmax], lastPeriodEnd) {
  const barred = new Set(BAR_FORMS.has(form) ? series.flatMap((s, i) => (s.dash || s.point ? [] : [i])) : []), stack = form === 'stacked';
  let lo = vmin, hi = vmax;
  if (stack) { const sum = new Map(); for (const i of barred) for (const q of series[i].pts) { const [u, d] = sum.get(q.t) || [0, 0]; sum.set(q.t, q.v > 0 ? [u + q.v, d] : [u, d + q.v]); } for (const [u, d] of sum.values()) { hi = Math.max(hi, u); lo = Math.min(lo, d); } }
  const span = Math.max(1e-9, hi - lo), y = (v) => h - 6 - ((v - lo) / span) * (h - 12), k = stack ? 1 : Math.max(1, barred.size), base = new Map(), bars = [];
  [...barred].forEach((i, j) => series[i].pts.forEach((q, n, pts) => {
    const last = pts[n + 1] ? undefined : lastPeriodEnd?.(q.t);
    const end = pts[n + 1]?.t ?? (last > q.t ? last : q.t + (n ? q.t - pts[n - 1].t : 1));
    const per = (end - q.t) * px, gap = Math.min(1, per * 0.15), w = Math.max(0.5, (per - 2 * gap) / k);
    const key = q.v > 0 ? 'u' + q.t : 'd' + q.t, v0 = stack ? base.get(key) || 0 : 0, v1 = v0 + q.v; if (stack) base.set(key, v1);
    bars.push({ value:q.v, baseValue:v0, gap:gap/k, periodX:q.t*px+(stack?0:j*per/k), periodW:per/k, ...(last > q.t ? { closingEdge:last*px } : {}), key: 'b' + i + ':' + q.t, t: q.t, x: +(q.t * px + gap + (stack ? 0 : j * w)).toFixed(1), y: +Math.min(y(v0), y(v1)).toFixed(1), w: +w.toFixed(1), h: Math.max(0.5, +Math.abs(y(v1) - y(v0)).toFixed(1)), color: series[i].color });
  }));
  const [a, b] = form === 'banana' ? series.filter(s => !s.point && s.pts.length) : [];
  const xy = (q) => (q.t * px).toFixed(1) + ',' + y(q.v).toFixed(1), band = b ? 'M' + [...a.pts.map(xy), ...b.pts.slice().reverse().map(xy)].join(' L') + ' Z' : null;
  return { range: stack ? [lo, hi] : [vmin, vmax], barred, bars, band };
}

/** the window that fills a pane with no data: [window id, ws.panes.* label key] (null label = the generic "open") */
export const NOTE_ACTION = Object.freeze({ 'no monte carlo': ['F66', 'run_mc'], 'no scenarios': ['F60', 'run_scen'], 'no actual cost': ['F34', null] });
