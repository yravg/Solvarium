// F72 Time-location (line of balance) chart and 2D zones: the pure part. An activity is a segment from (X start, activity start) to (X finish, activity
// finish) on a location axis; series (teams) share a colour and a line form; two series that cross are flagged as a team clash; the scrub date moves a
// work front along every segment and colours the 2D zones by status. Nothing here edits a project or builds a second schedule: the dates are the plan
// the Gantt shows (CPM or levelled), and the setup is data kept on the project (ext.F72, saved with every version).
//
//   fieldCatalog(project, ext)              the numeric and text fields the chart can map (built-in, the F72 grid, and a.uf if a project carries it)
//   fieldValue(project, a, key, ext)        one activity's value of a field
//   setupOf(ext)                            ext.F72 normalised: { xStart, xFinish, xMin, xMax, y, series, seriesStyle, points, deliveries, zones }
//   lobModel(project, plan, setup, ext, o)  { segments, series, axis, points, deliveries, clashes, unplaced, ... }  o: { fmt, critical, day }
//   segmentsCross(a, b)                     the crossing of two segments, or null
//   lobScene(model, o) / lobSvg(scene)      the drawing primitives and their SVG text (the window draws the same scene); o.balance adds the trade lines
//   (the production-rate / balance engine itself is logic/lobBalance.js)
//   zoneStatus(zone, project, plan, day)    { status, planned, actual, pct } for the 2D view at a scrub date
//   autoPlaceByZone(project)                a demo mapping for projects whose activities name a zone ("... zone A", "... B")
//   LINE_FORMS, DASH                        the line forms and their SVG dash arrays
import * as E from '../../engine/engine.js';
import { earnedFraction, plannedFraction } from './indicators.js';

export const LINE_FORMS = ['solid', 'dashed', 'dotted', 'dashdot'];
export const DASH = { solid: '', dashed: '6 4', dotted: '1.5 3.5', dashdot: '8 3 2 3' };
export const PALETTE = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B04A5A', '#4A8C8C'];
export const STATUS_COLORS = { notstarted: '#C9BDA3', inprogress: '#E0A02D', complete: '#2F6B4F', delayed: '#D9482B' };
const HEX = /^#[0-9a-fA-F]{6}$/;
const num = (v) => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null);

// ------------------------------------------------------------------------------------------------------------------ fields
const BUILTIN_NUM = [{ key: 'dur', label: 'Duration (wd)', source: 'builtin' }, { key: 'vol', label: 'Volume', source: 'builtin' }, { key: 'seq', label: 'Order number', source: 'builtin' }];
const BUILTIN_TEXT = [{ key: 'wbs', label: 'WBS', source: 'builtin' }, { key: 'res', label: 'First resource', source: 'builtin' }, { key: 'cal', label: 'Calendar', source: 'builtin' }];

export function fieldCatalog(project, ext) {
  const own = (ext && ext.F72 && ext.F72.fields) || {};
  const numeric = [...BUILTIN_NUM], text = [...BUILTIN_TEXT];
  for (const [key, f] of Object.entries(own)) (f && f.text ? text : numeric).push({ key, label: f.name || key, source: 'own' });
  const uf = new Set();
  for (const a of project.activities || []) if (a.uf && typeof a.uf === 'object') for (const k of Object.keys(a.uf)) uf.add(k);
  for (const k of uf) if (!own[k]) { const sample = project.activities.find(a => a.uf && a.uf[k] != null).uf[k]; (typeof sample === 'number' ? numeric : text).push({ key: k, label: k, source: 'uf' }); }
  return { numeric, text };
}

/** one activity's value of a field: built-in, the F72 grid (ext.F72.fields[key].values[id]) or a.uf[key] */
export function fieldValue(project, a, key, ext) {
  if (!a) return null;
  const own = ext && ext.F72 && ext.F72.fields && ext.F72.fields[key];
  if (own) { const v = own.values ? own.values[a.id] : null; return v == null || v === '' ? null : v; }
  switch (key) {
    case 'dur': return a.dur;
    case 'vol': return a.vol == null ? null : a.vol;
    case 'seq': return project.activities.indexOf(a) + 1;
    case 'wbs': return a.wbs || null;
    case 'res': { const r = Object.keys(a.req || {}).find(k => a.req[k] > 0); return r || null; }
    case 'cal': return a.cal || project.defaultCal || null;
    default: return a.uf && a.uf[key] != null ? a.uf[key] : null;
  }
}

/** ext.F72 forced into shape: the stored record is untrusted */
export function setupOf(ext) {
  const r = (ext && ext.F72) || {};
  const s = {
    xStart: typeof r.xStart === 'string' ? r.xStart : 'xs', xFinish: typeof r.xFinish === 'string' ? r.xFinish : 'xf',
    xMin: num(r.xMin), xMax: num(r.xMax),
    y: r.y && r.y.mode === 'range' && num(r.y.from) != null && num(r.y.to) != null && +r.y.to > +r.y.from ? { mode: 'range', from: +r.y.from, to: +r.y.to } : { mode: 'whole' },
    series: typeof r.series === 'string' ? r.series : 'wbs',
    seriesStyle: {}, points: [], deliveries: [], zones: [], refs: [], free: [], // TLC-006: free = decoupled blocks drawn on the chart, not schedule activities
    drivers: r.drivers === true, // TLC-008: draw the driving links
    balance: r.balance === true, buffer: Math.max(0, num(r.buffer) ?? 0), // LOB: draw the start / finish lines of every trade (logic/lobBalance.js); buffer = the target gap between trades, days
  };
  for (const [k, v] of Object.entries(r.seriesStyle || {})) if (v && typeof v === 'object') s.seriesStyle[k] = { ...(HEX.test(v.color) ? { color: v.color.toUpperCase() } : {}), ...(LINE_FORMS.includes(v.line) ? { line: v.line } : {}) };
  s.points = (Array.isArray(r.points) ? r.points : []).filter(p => p && num(p.x) != null).map(p => ({ x: +p.x, caption: String(p.caption || '').slice(0, 40) })).sort((a, b) => a.x - b.x).slice(0, 40);
  s.deliveries = (Array.isArray(r.deliveries) ? r.deliveries : []).filter(d => d && num(d.value) != null).map(d => ({ value: +d.value, unit: String(d.unit || '').slice(0, 8), caption: String(d.caption || '').slice(0, 40) })).slice(0, 12);
  s.zones = (Array.isArray(r.zones) ? r.zones : []).filter(z => z && typeof z.id === 'string' && z.rect).map(z => ({
    id: z.id, name: String(z.name || z.id).slice(0, 40), source: z.source === 'imported' ? 'imported' : z.source === 'axis' ? 'axis' : 'drawn',
    rect: { x: clamp(num(z.rect.x) ?? 0, 0, 100), y: clamp(num(z.rect.y) ?? 0, 0, 100), w: clamp(num(z.rect.w) ?? 10, 1, 100), h: clamp(num(z.rect.h) ?? 10, 1, 100) },
    acts: (Array.isArray(z.acts) ? z.acts : []).map(String).slice(0, 200),
  })).slice(0, 60);
  // TLC-009 reference lines and windows: days from..to (equal = a line), locations x1..x2 (none = the whole axis)
  s.refs = (Array.isArray(r.refs) ? r.refs : []).filter(q => q && num(q.from) != null && num(q.to) != null).map(q => {
    const xa = num(q.x1), xb = num(q.x2), box = xa != null && xb != null;
    return { from: Math.min(+q.from, +q.to), to: Math.max(+q.from, +q.to), x1: box ? Math.min(xa, xb) : null, x2: box ? Math.max(xa, xb) : null, caption: String(q.caption || '').slice(0, 40) };
  }).slice(0, 20);
  s.free = (Array.isArray(r.free) ? r.free : []).filter(b => b && typeof b.id === 'string' && num(b.x1) != null && num(b.x2) != null && num(b.t1) != null && num(b.t2) != null).map(b => ({
    id: b.id, name: String(b.name || b.id).slice(0, 40), x1: +b.x1, x2: +b.x2, t1: Math.min(+b.t1, +b.t2), t2: Math.max(+b.t1, +b.t2), series: String(b.series || '').slice(0, 40),
  })).slice(0, 200);
  return s;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------------------------------------------------------ geometry
/** where two segments of (x, t) cross, or null: both interior (a shared end point is a hand-over, not a clash); collinear overlap returns its start */
export function segmentsCross(a, b) {
  const eps = 1e-9;
  const r = { x: a.x2 - a.x1, t: a.t2 - a.t1 }, s = { x: b.x2 - b.x1, t: b.t2 - b.t1 };
  const den = r.x * s.t - r.t * s.x, qp = { x: b.x1 - a.x1, t: b.t1 - a.t1 };
  if (Math.abs(den) < eps) {
    // parallel: only a collinear overlap counts
    if (Math.abs(qp.x * r.t - qp.t * r.x) > eps) return null;
    const len2 = r.x * r.x + r.t * r.t; if (len2 < eps) return null;
    const t0 = (qp.x * r.x + qp.t * r.t) / len2, t1 = t0 + (s.x * r.x + s.t * r.t) / len2;
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
    if (hi - lo <= eps) return null;
    const m = (lo + hi) / 2;
    return { x: a.x1 + m * r.x, t: a.t1 + m * r.t, overlap: true };
  }
  const u = (qp.x * s.t - qp.t * s.x) / den, v = (qp.x * r.t - qp.t * r.x) / den;
  if (u <= eps || u >= 1 - eps || v <= eps || v >= 1 - eps) return null;
  return { x: a.x1 + u * r.x, t: a.t1 + u * r.t, overlap: false };
}

// ------------------------------------------------------------------------------------------------------------------ the model
/** driving(id) -> the ids of the predecessors that drive the activity (analysis/forensics/windows.js drivingPreds); links are built only when setup.drivers is on */
export function lobModel(project, plan, setup, ext, { fmt = (d) => 'd' + d, critical = null, day = null, driving = null, ghost = null } = {}) {
  const crit = critical || new Set();
  const segs = [], unplaced = [];
  const vals = new Set();
  for (const a of project.activities) {
    if (!(a.dur > 0) || !plan || plan.S[a.id] === undefined) continue;
    const xs = num(fieldValue(project, a, setup.xStart, ext)), xf = num(fieldValue(project, a, setup.xFinish, ext));
    if (xs == null || xf == null) { unplaced.push(a.id); continue; }
    const sv = fieldValue(project, a, setup.series, ext), series = sv == null ? '—' : String(sv);
    vals.add(series);
    segs.push({ id: a.id, name: a.name, x1: xs, x2: xf, t1: plan.S[a.id], t2: Math.max(plan.S[a.id] + 1e-6, plan.F[a.id]), series, dur: a.dur, rate: (xf - xs) / a.dur, critical: crit.has(a.id) });
  }
  for (const b of setup.free || []) { // decoupled blocks: on the chart, outside the schedule
    const series = b.series || '—'; vals.add(series);
    segs.push({ id: 'free:' + b.id, name: b.name, x1: b.x1, x2: b.x2, t1: b.t1, t2: Math.max(b.t1 + 1e-6, b.t2), series, dur: Math.round(b.t2 - b.t1), rate: 0, critical: false, free: true });
  }
  const order = [...vals].sort((p, q) => p.localeCompare(q, undefined, { numeric: true }));
  const series = order.map((v, i) => {
    const st = setup.seriesStyle[v] || {};
    return { value: v, color: st.color || PALETTE[i % PALETTE.length], line: st.line || LINE_FORMS[i % LINE_FORMS.length], count: segs.filter(s => s.series === v).length };
  });
  const sty = Object.fromEntries(series.map(s => [s.value, s]));
  for (const s of segs) { s.color = sty[s.series].color; s.line = sty[s.series].line; }
  const xs = segs.flatMap(s => [s.x1, s.x2]);
  const dataMin = xs.length ? Math.min(...xs) : 0, dataMax = xs.length ? Math.max(...xs) : 1;
  const xmin = setup.xMin != null ? setup.xMin : dataMin, xmax = setup.xMax != null && setup.xMax > xmin ? setup.xMax : Math.max(dataMax, xmin + 1);
  const tAll = [...segs, ...(ghost || [])], t1 = tAll.length ? Math.min(...tAll.map(s => s.t1)) : 0, t2 = tAll.length ? Math.max(...tAll.map(s => s.t2)) : 1; // the overlay widens the time axis, so it never draws outside the plot
  const ymin = setup.y.mode === 'range' ? setup.y.from : t1, ymax = setup.y.mode === 'range' ? setup.y.to : Math.max(t2, ymin + 1);
  // team clashes: segments of two different series that cross
  const clashes = [];
  if (segs.length <= 800) {
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i], b = segs[j]; if (a.series === b.series) continue;
      const c = segmentsCross(a, b);
      if (c) clashes.push({ a: a.id, b: b.id, seriesA: a.series, seriesB: b.series, x: c.x, day: c.t, overlap: c.overlap });
    }
    clashes.sort((p, q) => p.day - q.day || p.x - q.x);
  }
  // driving links between the blocks: from the end (FS, FF) or the start (SS, SF) of the driver to the start (FS, SS) or the end (FF, SF) of the driven block
  const links = [], at = new Map(segs.map(s => [s.id, s]));
  if (setup.drivers && driving) for (const a of project.activities) {
    const s = at.get(a.id); if (!s) continue;
    const dr = new Set(driving(a.id));
    for (const l of a.preds || []) {
      const p = at.get(l.id); if (!p || !dr.has(l.id)) continue;
      const ty = l.type || 'FS', pe = ty === 'FS' || ty === 'FF', se = ty === 'FF' || ty === 'SF';
      links.push({ from: p.id, to: s.id, type: ty, x1: pe ? p.x2 : p.x1, t1: pe ? p.t2 : p.t1, x2: se ? s.x2 : s.x1, t2: se ? s.t2 : s.t1 });
    }
  }
  // the work front at the scrub day
  const heads = day == null ? [] : segs.filter(s => day >= s.t1 && day <= s.t2).map(s => ({ id: s.id, x: s.x1 + (s.x2 - s.x1) * ((day - s.t1) / (s.t2 - s.t1)), day, color: s.color }));
  return { segments: segs, series, axis: { xmin, xmax, ymin, ymax }, points: setup.points, deliveries: setup.deliveries, refs: setup.refs, links, clashes, unplaced, heads, day, fmt, ghost: ghost || [], total: project.activities.filter(a => a.dur > 0).length };
}

// ------------------------------------------------------------------------------------------------------------------ the drawing
const fmtN = (v) => { const r = Math.round(v * 100) / 100; return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };

/** The primitives of the chart in pixels. Time runs downward (earlier on top), the location axis left to right. */
export function lobScene(model, { width = 960, height = 560, scrub = null, title = '', balance = null } = {}) {
  const m = { l: 64, r: 24, t: title ? 64 : 48, b: 64 };
  const plot = { x: m.l, y: m.t, w: width - m.l - m.r, h: height - m.t - m.b };
  const { xmin, xmax, ymin, ymax } = model.axis;
  const X = (v) => plot.x + ((v - xmin) / (xmax - xmin)) * plot.w, Y = (d) => plot.y + ((d - ymin) / (ymax - ymin)) * plot.h;
  const lines = [], texts = [], marks = [], legend = [], rects = [];
  const cx = (v) => Math.max(plot.x, Math.min(plot.x + plot.w, X(v)));
  // grid: time ticks (weekly up to 120 days, else every 4 weeks), location ticks
  const step = ymax - ymin <= 120 ? 7 : 28;
  for (let d = Math.ceil(ymin / step) * step; d <= ymax; d += step) { lines.push({ id: 'gy' + d, x1: plot.x, y1: Y(d), x2: plot.x + plot.w, y2: Y(d), stroke: '#EAE0CC', w: 1, kind: 'grid' }); texts.push({ x: plot.x - 8, y: Y(d) + 3, s: model.fmt(d), size: 9.5, anchor: 'end', color: '#5C6B60' }); }
  const rawStep = (xmax - xmin) / 6, mag = Math.pow(10, Math.floor(Math.log10(rawStep || 1))), xstep = [1, 2, 5, 10].map(f => f * mag).find(v => v >= rawStep) || mag * 10;
  for (let v = Math.ceil(xmin / xstep) * xstep; v <= xmax + 1e-9; v += xstep) { lines.push({ id: 'gx' + v, x1: X(v), y1: plot.y, x2: X(v), y2: plot.y + plot.h, stroke: '#F0E8D6', w: 1, kind: 'grid' }); texts.push({ x: X(v), y: plot.y + plot.h + 14, s: fmtN(v), size: 9.5, anchor: 'middle', color: '#5C6B60' }); }
  lines.push({ id: 'axis-x', x1: plot.x, y1: plot.y + plot.h, x2: plot.x + plot.w, y2: plot.y + plot.h, stroke: '#8A8264', w: 1.2, kind: 'axis' });
  lines.push({ id: 'axis-y', x1: plot.x, y1: plot.y, x2: plot.x, y2: plot.y + plot.h, stroke: '#8A8264', w: 1.2, kind: 'axis' });
  // control points: a vertical tick and its caption on top
  model.points.forEach((p, pi) => { if (!(p.x >= xmin && p.x <= xmax)) return;
    lines.push({ id: 'pt' + pi + '-' + p.x, x1: X(p.x), y1: plot.y - 6, x2: X(p.x), y2: plot.y, stroke: '#14332C', w: 1.4, kind: 'point' });
    texts.push({ x: X(p.x), y: plot.y - 10, s: fmtN(p.x) + (p.caption ? ' ' + p.caption : ''), size: 10, anchor: 'middle', color: '#14332C', bold: true });
  });
  // reference windows (under the blocks) and lines
  model.refs.forEach((r, i) => { if (r.to < ymin || r.from > ymax) return;
    const xa = cx(r.x1 == null ? xmin : r.x1), xb = cx(r.x2 == null ? xmax : r.x2), ya = Y(Math.max(ymin, r.from)), yb = Y(Math.min(ymax, r.to));
    if (r.to > r.from) rects.push({ id: 'ref-' + i, x: xa, y: ya, w: xb - xa, h: yb - ya, fill: '#7D5BA6', title: r.caption });
    else lines.push({ id: 'ref-' + i, x1: xa, y1: ya, x2: xb, y2: ya, stroke: '#7D5BA6', w: 1.4, dash: '7 3', kind: 'ref' });
    if (r.caption) texts.push({ x: xa + 4, y: ya + 11, s: r.caption, size: 9.5, anchor: 'start', color: '#5A3F80' });
  });
  // REC-034 overlay: the other plan, behind the live blocks
  for (const g of model.ghost || []) lines.push({ id: 'ghost-' + g.id, x1: cx(g.x1), y1: Y(g.t1), x2: cx(g.x2), y2: Y(g.t2), stroke: '#8A8264', w: 2, dash: '2 3', kind: 'ghost', title: g.id + ' ' + g.name });
  // LOB: the start line (dotted) and finish line (dashed) of every trade through its locations, behind the blocks; opt-in, `balance` = lobBalance(model)
  if (balance) for (const [sr, cells] of Object.entries(balance.table)) {
    const color = (model.series.find(v => v.value === sr) || {}).color || '#14332C', pts = cells.filter(Boolean);
    for (const [key, xk, tk, dash] of [['s', 'xStart', 'start', DASH.dotted], ['f', 'xFinish', 'finish', DASH.dashed]]) for (let i = 1; i < pts.length; i++) lines.push({ id: 'bal-' + key + '-' + sr + '-' + i, x1: cx(pts[i - 1][xk]), y1: Y(pts[i - 1][tk]), x2: cx(pts[i][xk]), y2: Y(pts[i][tk]), stroke: color, w: 1.2, dash, kind: 'balance', series: sr });
  }
  // segments
  for (const s of model.segments) {
    const x1 = cx(s.x1), x2 = cx(s.x2);
    lines.push({ id: 'seg-' + s.id, x1, y1: Y(s.t1), x2, y2: Y(s.t2), stroke: s.color, w: s.critical ? 3 : 2, dash: DASH[s.line] || '', kind: s.free ? 'free' : 'seg', series: s.series, critical: s.critical, title: s.id + ' ' + s.name });
  }
  for (const k of model.links) lines.push({ id: 'link-' + k.from + '-' + k.to, x1: cx(k.x1), y1: Y(k.t1), x2: cx(k.x2), y2: Y(k.t2), stroke: '#14332C', w: 1, dash: '2 3', kind: 'link', title: k.from + ' > ' + k.to + ' (' + k.type + ')' });
  // clashes
  for (const c of model.clashes) marks.push({ id: 'clash-' + c.a + '-' + c.b, x: X(c.x), y: Y(c.day), kind: 'clash', color: '#D9482B', title: c.a + ' × ' + c.b });
  // scrub line and work fronts
  if (scrub != null && scrub >= ymin && scrub <= ymax) lines.push({ id: 'scrub', x1: plot.x, y1: Y(scrub), x2: plot.x + plot.w, y2: Y(scrub), stroke: '#D9482B', w: 1.4, dash: '5 4', kind: 'scrub' });
  for (const h of model.heads) marks.push({ id: 'head-' + h.id, x: X(h.x), y: Y(h.day), kind: 'head', color: h.color, title: h.id });
  // legend and deliveries under the plot
  let lx = plot.x;
  model.series.forEach((s) => { legend.push({ x: lx, y: height - 34, color: s.color, dash: DASH[s.line] || '', label: s.value }); lx += 28 + s.value.length * 6.4 + 14; });
  if (model.clashes.length) texts.push({ x: lx, y: height - 30, s: '▲ ' + model.clashes.length + ' team clash' + (model.clashes.length === 1 ? '' : 'es'), size: 10, anchor: 'start', color: '#B4451F' });
  if (model.deliveries.length) texts.push({ x: plot.x, y: height - 10, s: 'DELIVERIES  ' + model.deliveries.map(d => fmtN(d.value) + (d.unit ? ' ' + d.unit : '') + (d.caption ? ' · ' + d.caption : '')).join('   '), size: 10, anchor: 'start', color: '#3E4B41' });
  if (title) texts.push({ x: m.l, y: 18, s: title, size: 13, anchor: 'start', color: '#16261F', bold: true });
  return { kind: 'lob', width, height, plot, rects, lines, texts, marks, legend, X, Y };
}

import { escapeHtml as esc } from '../../util/html.js'; // QA-08: the shared escaper
/** the SVG text of a chart scene (export) */
export function lobSvg(scene) {
  const o = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + scene.width + '" height="' + scene.height + '" viewBox="0 0 ' + scene.width + ' ' + scene.height + '" font-family="\'IBM Plex Mono\', monospace">', '<rect width="' + scene.width + '" height="' + scene.height + '" fill="#FBF7EE"/>'];
  for (const r of scene.rects) o.push('<rect data-id="' + esc(r.id) + '" x="' + r.x.toFixed(1) + '" y="' + r.y.toFixed(1) + '" width="' + r.w.toFixed(1) + '" height="' + r.h.toFixed(1) + '" fill="' + r.fill + '" fill-opacity="0.14" stroke="' + r.fill + '" stroke-dasharray="7 3"/>');
  for (const l of scene.lines) o.push('<line data-id="' + esc(l.id) + '" x1="' + l.x1.toFixed(1) + '" y1="' + l.y1.toFixed(1) + '" x2="' + l.x2.toFixed(1) + '" y2="' + l.y2.toFixed(1) + '" stroke="' + l.stroke + '" stroke-width="' + l.w + '"' + (l.dash ? ' stroke-dasharray="' + l.dash + '"' : '') + (l.kind === 'seg' ? ' stroke-linecap="round"' : '') + '/>');
  for (const t of scene.texts) o.push('<text x="' + t.x.toFixed(1) + '" y="' + t.y.toFixed(1) + '" font-size="' + t.size + '" fill="' + t.color + '"' + (t.anchor ? ' text-anchor="' + t.anchor + '"' : '') + (t.bold ? ' font-weight="700"' : '') + '>' + esc(t.s) + '</text>');
  for (const k of scene.marks) {
    if (k.kind === 'clash') o.push('<path data-id="' + esc(k.id) + '" d="M' + k.x.toFixed(1) + ',' + (k.y - 7).toFixed(1) + ' L' + (k.x + 6).toFixed(1) + ',' + (k.y + 5).toFixed(1) + ' L' + (k.x - 6).toFixed(1) + ',' + (k.y + 5).toFixed(1) + ' z" fill="#D9482B"/>');
    else o.push('<circle data-id="' + esc(k.id) + '" cx="' + k.x.toFixed(1) + '" cy="' + k.y.toFixed(1) + '" r="4.5" fill="' + k.color + '" stroke="#FBF7EE" stroke-width="1.5"/>');
  }
  for (const g of scene.legend) { o.push('<line x1="' + g.x + '" y1="' + g.y + '" x2="' + (g.x + 22) + '" y2="' + g.y + '" stroke="' + g.color + '" stroke-width="2.4"' + (g.dash ? ' stroke-dasharray="' + g.dash + '"' : '') + '/>'); o.push('<text x="' + (g.x + 28) + '" y="' + (g.y + 3) + '" font-size="10" fill="#3E4B41">' + esc(g.label) + '</text>'); }
  o.push('</svg>');
  return o.join('\n');
}
/** the chart as a print page: the PDF route of the app is the print dialog (Save as PDF) */
export const lobPrintHtml = (scene, title) => '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>@page { size: A4 landscape; margin: 10mm } body { margin: 0 } svg { width: 100%; height: auto }</style></head><body>' + lobSvg(scene) + '</body></html>';

// ------------------------------------------------------------------------------------------------------------------ 2D zones
/**
 * The status of a zone at a scrub date from the activities mapped to it, weighted by duration:
 *   planned  the share the plan says is done by that day (linear over each activity's planned span)
 *   actual   the share actually done, only for a day on or before the data date and only when the project carries progress (null otherwise)
 *   status   complete (everything done), delayed (actual more than 2 points behind planned), inprogress, notstarted
 */
export function zoneStatus(zone, project, plan, day) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const dd = project.dataDate | 0, hasProgress = project.activities.some(a => a.status && a.status !== 'NotStart');
  let w = 0, p = 0, ac = 0, n = 0;
  for (const id of zone.acts || []) {
    const a = byId.get(id); if (!a || !(a.dur > 0) || !plan || plan.S[id] === undefined) continue;
    n++; w += a.dur; p += a.dur * plannedFraction(plan.S[id], plan.F[id], day);
    ac += a.dur * actualFractionAt(a, day, dd);
  }
  if (!n || !w) return { status: 'notstarted', planned: 0, actual: null, pct: 0, n: 0 };
  const planned = p / w, useActual = hasProgress && day <= dd, actual = useActual ? ac / w : null;
  let status;
  if (actual != null) status = actual >= 0.999 ? 'complete' : actual < planned - 0.02 ? 'delayed' : actual > 0 || planned > 0 ? 'inprogress' : 'notstarted';
  else status = planned >= 0.999 ? 'complete' : planned > 0 ? 'inprogress' : 'notstarted';
  return { status, planned, actual, pct: Math.round((actual != null ? actual : planned) * 100), n };
}
/** the share of an activity actually done at `day` (day <= data date): linear over its actual span, the earned share at the data date for a started one */
export function actualFractionAt(a, day, dd) {
  const st = a.status || 'NotStart';
  if (st === 'NotStart') return 0;
  if (st === 'Complete') { const s = a.actStart ?? 0, f = a.actFinish ?? dd; return day >= f ? 1 : day <= s ? 0 : (day - s) / Math.max(1, f - s); }
  const s = a.actStart ?? 0, e = earnedFraction(a);
  return day <= s ? 0 : e * Math.min(1, (day - s) / Math.max(1, dd - s));
}

/** zones along the location axis: one per interval between control points, each mapped to the activities whose X span centres in it */
export function zonesFromPoints(project, setup, ext) {
  const pts = setup.points; if (pts.length < 1) return [];
  const edges = [setup.xMin != null ? setup.xMin : 0, ...pts.map(p => p.x)];
  const zones = [];
  for (let i = 1; i < edges.length; i++) {
    const lo = edges[i - 1], hi = edges[i]; if (hi <= lo) continue;
    const acts = project.activities.filter(a => { const xs = num(fieldValue(project, a, setup.xStart, ext)), xf = num(fieldValue(project, a, setup.xFinish, ext)); if (xs == null || xf == null) return false; const c = (xs + xf) / 2; return c > lo && c <= hi; }).map(a => a.id);
    zones.push({ id: 'z' + i, name: pts[i - 1].caption || ('Zone ' + i), source: 'axis', acts, rect: { x: 0, y: 0, w: 10, h: 10 } });
  }
  const span = Math.max(...edges) - Math.min(...edges) || 1;
  zones.forEach((z, i) => { const lo = edges[i], hi = edges[i + 1]; z.rect = { x: clamp(((lo - edges[0]) / span) * 100, 0, 99), y: 20, w: clamp(((hi - lo) / span) * 100, 1, 100), h: 60 }; });
  return zones;
}

/** a demo mapping: activities that name a zone ("... zone A", "... A") get the first half of a 0 to 300 length, "... B" the second half */
export function autoPlaceByZone(project) {
  const xs = {}, xf = {};
  for (const a of project.activities) {
    if (!(a.dur > 0)) continue;
    const m = /(?:zone\s+|\s)([AB])\s*$/.exec(a.name || ''); if (!m) continue;
    if (m[1] === 'A') { xs[a.id] = 0; xf[a.id] = 150; } else { xs[a.id] = 150; xf[a.id] = 300; }
  }
  return { xs, xf };
}

/** a synthetic linear project for the reference render check: three teams, X 0 to 3,000, control points and deliveries (no client data) */
export function lobDemo() {
  const H = 400, wk5 = [1, 1, 1, 1, 1, 0, 0];
  const cal = E.makeCalendar('c', '5-day week', wk5, 0, H);
  const spec = [ // team, name, xs, xf, dur
    [1, 'Earthworks', 0, 800, 10], [1, 'Foundations', 800, 1200, 8], [1, 'Pool concrete', 800, 0, 9], [1, 'Barbecue base', 1200, 1500, 5], [1, 'Slab', 1500, 2700, 12], [1, 'Roof', 2700, 1500, 10],
    [2, 'Structure', 1200, 2700, 20], [2, 'Masonry', 2700, 1200, 18], [2, 'Plaster', 1200, 2700, 15], [2, 'Paint', 2700, 1200, 10], [2, 'Cladding', 1200, 2700, 8],
    [3, 'MEP rough-in', 2700, 800, 16], [3, 'Pool MEP', 800, 0, 6], [3, 'Wiring', 0, 1500, 9], [3, 'Fixtures', 1500, 2700, 7], [3, 'Commissioning', 2700, 1200, 6], [3, 'Handover', 1200, 2700, 4],
  ];
  const acts = spec.map(([team, name, xs, xf, dur], i) => ({ id: 'L' + (i + 1), name, dur, preds: i > 0 && spec[i - 1][0] === team ? [{ id: 'L' + i, type: 'FS', lag: 0 }] : [], req: {}, cal: 'c', wbs: 'Casa', team: 'equipe ' + team, xs, xf }));
  const project = { key: 'lob-demo', name: 'Linear demo', unit: 'wd', horizon: H, defaultCal: 'c', calendars: { c: cal }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts.map(({ team, xs, xf, ...a }) => a) };
  const f = { xs: { name: 'ponto de partida', values: {} }, xf: { name: 'ponto de chegada', values: {} }, team: { name: 'equipe', text: true, values: {} } };
  acts.forEach(a => { f.xs.values[a.id] = a.xs; f.xf.values[a.id] = a.xf; f.team.values[a.id] = a.team; });
  const ext = { F72: { fields: f, xStart: 'xs', xFinish: 'xf', xMin: 0, xMax: 3000, series: 'team', points: [{ x: 800, caption: 'Piscina' }, { x: 1200, caption: 'Churrasqueira' }, { x: 2700, caption: 'Casa' }], deliveries: [{ value: 2700, unit: 'm2', caption: 'Casa' }, { value: 1200, unit: 'kg', caption: 'Churrasqueira' }, { value: 800, unit: 'm3', caption: 'Piscina' }] } };
  return { project, ext };
}
