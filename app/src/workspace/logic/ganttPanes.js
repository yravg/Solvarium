// F07 Gantt view: the pure helpers behind the split panes, the visual encoding, the link filters and the assignment rows. No React, no state.
// The Gantt (state/ganttView.js, views/GanttTab.jsx) calls these; nothing here recalculates a schedule.
//
//   beamOf(project, id)                          -> { ids:Set, links:Set }   the chain through an activity: all its predecessors and successors
//   linkFilter(project, cpm, { beamOf, drivingOnly }) -> Set of 'pred>succ' keys | null (null = every link)
//   fitNameWidth(names, o)                       -> px   the name column that shows the longest activity name (splitter double-click)
//   asgRows(project, a, S, F, colors)            -> [{ rid, name, units, color, S, F }]   one row per resource assignment of an activity
//   paneAxis(vmax, h)                            -> [{ v, y, label }]   y-axis ticks of a lower pane (0, half, max)
//   PALETTE_DEFAULT / paletteOf(ext)             the per-project bar colours (project.ext.F07.palette), clamped
//   isHammock(a)                                 a hammock / level-of-effort span (drawn in the hammock colour)
//   dcmaCounts(project, cpm)                     -> { noPred, noSucc } the same open-end counts as the Validation tab
import { drivingLinkSet } from '../../analysis/gantt/layers.js';
import { openEndSets } from '../../analysis/gantt/filters.js';
import { userPref } from '../../util/userPrefs.js';
import { threeVersions, scenOf } from './riskScenarios.js';

export const PALETTE_KEYS = ['normal', 'critical', 'group', 'root', 'hammock', 'baseline', 'actual', 'resource'];
// defaults = what the Gantt drew before the palette existed, plus Spider's hammock purple (legend value #B08CD8)
export const PALETTE_DEFAULT = Object.freeze({ normal: '#2F5347', critical: '#D9482B', group: '#14332C', root: '#16261F', hammock: '#B08CD8', baseline: '#C2B695', actual: '#9A9A92', resource: '#5C8A72' });
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The palette of a project: defaults < the user's F40 colours < ext.F07.palette (the per-project override); anything that is not #rrggbb is ignored. */
export function paletteOf(ext) {
  const out = { ...PALETTE_DEFAULT };
  for (const p of [userPref('palette', null), ext && ext.F07 && ext.F07.palette]) if (p && typeof p === 'object') for (const k of PALETTE_KEYS) if (HEX.test(p[k])) out[k] = p[k].toUpperCase();
  return out;
}
// the data-date line, the root (summary) row of the table and whether the line is dashed; same layers (user pref 'lines', project ext.F40.lines)
export const LINE_DEFAULT = Object.freeze({ dataDate: '#D9482B', rootRow: '#EFE6D4', dash: false });
export function lineColorsOf(ext) {
  const out = { ...LINE_DEFAULT };
  for (const p of [userPref('lines', null), ext && ext.F40 && ext.F40.lines]) if (p && typeof p === 'object') {
    for (const k of ['dataDate', 'rootRow']) if (HEX.test(p[k])) out[k] = p[k].toUpperCase();
    if (typeof p.dash === 'boolean') out.dash = p.dash;
  }
  return out;
}

/** colour of the phase (group) row text of the table: the dark ink the Gantt always used, the user's F40 colour, the project's ext.F40.lines.phaseText */
export function phaseTextOf(ext) {
  let c = '#16261F';
  for (const p of [userPref('lines', null), ext && ext.F40 && ext.F40.lines]) if (p && typeof p === 'object' && HEX.test(p.phaseText)) c = p.phaseText.toUpperCase();
  return c;
}

export const isHammock = (a) => !!a && (a.kind === 'LOE' || a.type === 'hammock' || a.kind === 'hammock');

/** Transitive predecessors and successors of `id`, and the links that join them: the chain (beam) through the activity. */
export function beamOf(project, id) {
  const acts = project.activities, byId = new Map(acts.map(a => [a.id, a]));
  const succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const l of a.preds || []) if (succ.has(l.id)) succ.get(l.id).push(a.id);
  const up = new Set(), down = new Set();
  const stack = [id];
  while (stack.length) { const x = stack.pop(); for (const l of (byId.get(x) || { preds: [] }).preds || []) if (byId.has(l.id) && !up.has(l.id)) { up.add(l.id); stack.push(l.id); } }
  stack.push(id);
  while (stack.length) { const x = stack.pop(); for (const s of succ.get(x) || []) if (!down.has(s)) { down.add(s); stack.push(s); } }
  const ids = new Set([id, ...up, ...down]), links = new Set();
  for (const a of acts) {
    if (!ids.has(a.id)) continue;
    for (const l of a.preds || []) {
      // a link belongs to the beam when it lies on a path through the activity: pred is the activity or an ancestor, succ the activity or a descendant of it,
      // or both ends are ancestors (feeding the activity) or both are descendants
      const pIn = l.id === id || up.has(l.id), sIn = a.id === id || up.has(a.id);
      const pOut = l.id === id || down.has(l.id), sOut = a.id === id || down.has(a.id);
      if ((pIn && sIn) || (pOut && sOut)) links.add(l.id + '>' + a.id);
    }
  }
  return { ids, links };
}

/** Which links to draw: null = all. beam: only the chain of the selected activity; drivingOnly: only driving links (what the CPM records). */
export function linkFilter(project, cpm, { beamOf: sel, drivingOnly }) {
  let out = null;
  if (sel) out = beamOf(project, sel).links;
  if (drivingOnly) {
    const d = drivingLinkSet(project, cpm);
    out = out ? new Set([...out].filter(k => d.has(k))) : d;
  }
  return out;
}

/** Width of the name column that shows the longest name (px): characters x average glyph width + padding, clamped. */
export function fitNameWidth(names, { charPx = 6.2, pad = 30, min = 120, max = 360, indent = 0 } = {}) {
  const longest = (names || []).reduce((m, n) => Math.max(m, String(n || '').length), 0);
  return Math.max(min, Math.min(max, Math.ceil(longest * charPx + pad + indent)));
}

/** One row per resource assignment of an activity: units, the resource's colour, the activity's span. */
export function asgRows(project, a, S, F, colors = {}) {
  const res = new Map((project.resources || []).map(r => [r.id, r]));
  return Object.keys(a.req || {}).filter(k => a.req[k] > 0).sort((x, y) => (a.req[y] - a.req[x]) || x.localeCompare(y))
    .map(k => ({ rid: k, name: (res.get(k) || { name: k }).name, units: a.req[k], color: colors[k] || (res.get(k) && res.get(k).color) || '#8A8264', S: S[a.id], F: F[a.id] }));
}

/** y-axis ticks of a pane h px high drawn with the series scale of seriesPath (6 px pad): 0, the middle and the maximum. */
export function paneAxis(vmax, h) {
  const top = 6, bot = h - 6, fmt = (v) => (Math.abs(v) >= 10000 ? Math.round(v / 1000) + 'k' : Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
  const y = (v) => +(bot - (v / Math.max(1e-9, vmax)) * (bot - top)).toFixed(1);
  const ticks = h >= 44 ? [0, vmax / 2, vmax] : [0, vmax];
  return ticks.map(v => ({ v, y: y(v), label: fmt(v) }));
}

/** Open-end counts exactly as the Validation tab counts them (the project start and sink are badged, not counted). */
export function dcmaCounts(project, cpm) {
  const s = openEndSets(project, cpm);
  return { noPred: s.noPred.size, noSucc: s.noSucc.size, start: s.start, sink: s.sink };
}

/** The status line of the Gantt: counts, the active link filter and the cursor date. */
export function statusLine({ n, linkBeam, drivingOnly, counts, ppd, tableW, cursor, materials }) {
  const parts = [n + ' activities'];
  const lf = [linkBeam ? 'beam of ' + linkBeam : null, drivingOnly ? 'driving only' : null].filter(Boolean);
  if (lf.length) parts.push('Links: ' + lf.join(', '));
  if (counts) parts.push('no predecessors ' + counts.noPred + ' · no successors ' + counts.noSucc);
  if (materials) parts.push(materials);
  if (tableW) parts.push('table ' + Math.round(tableW) + ' px');
  if (ppd) parts.push((Math.round(ppd * 10) / 10) + ' px/day');
  if (cursor) parts.push('cursor ' + cursor);
  return parts.join(' · ');
}

/**
 * Earned value over time up to the data date, from the actuals the schedule carries (no EV history is stored):
 * a completed activity earns its budget linearly over [actStart, actFinish]; an active one earns bac x pct at the data date
 * linearly from its actual start; anything else earns nothing. bacOf(a), pctOf(a) (0-100) come from the caller.
 * -> [{ t, v }] for t = 0 .. dataDate, or null when nothing has progress (the pane then draws the planned value only).
 */
export function earnedSeries(project, bacOf, pctOf) {
  const dd = project.dataDate | 0;
  if (dd <= 0) return null;
  const acts = project.activities.filter(a => (a.status === 'Complete' || a.status === 'Active') && bacOf(a) > 0 && a.actStart != null);
  if (!acts.length) return null;
  const pts = [];
  for (let t = 0; t <= dd; t++) {
    let v = 0;
    for (const a of acts) {
      const bac = bacOf(a), s = a.actStart;
      if (a.status === 'Complete') { const f = Math.max(s, a.actFinish == null ? dd : a.actFinish); v += bac * (t >= f || f <= s ? 1 : t <= s ? 0 : (t - s) / (f - s)); }
      else { const earned = bac * Math.max(0, Math.min(100, pctOf(a) || 0)) / 100; v += earned * (t >= dd || dd <= s ? 1 : t <= s ? 0 : (t - s) / (dd - s)); }
    }
    pts.push({ t, v });
  }
  return pts;
}

// ---------------------------------------------------------------- the two SP-trend panes (F07 board: "SP trend, 3 scenarios" and "SP trend, Monte Carlo")
// Duration (blue) and Expenses (magenta) of the optimistic / most likely / pessimistic versions (F60, each through the engine CPM) and of the
// stored Monte Carlo runs (F66, P50). Both quantities are drawn as a percentage of the first reference (the most likely version, the first run)
// so working days and money share one axis; `raw` keeps the real value for the tip. The panel shape is the one of analysis/gantt/resource.js.
const SP_DUR = '#2F5BC4', SP_EXP = '#B5338A';
const rel = (v, ref) => (ref ? (v / ref) * 100 : 100);
export function scenarioTrendPanel(project) {
  const s = scenOf(project), has = (w) => Object.keys(s[w].durs).length || s[w].add.length || s[w].remove.length;
  if (!project || !(has('opt') || has('pes'))) return { note: 'no scenarios' };
  const three = threeVersions(project);
  if (['opt', 'exp', 'pes'].some(w => !three[w].ok)) return { note: 'no scenarios' };
  const names = { opt: 'Optimistic', exp: 'Most likely', pes: 'Pessimistic' }, order = ['opt', 'exp', 'pes'];
  const mk = (name, color, f) => ({ name, color, pts: order.map((w, i) => ({ t: i, v: rel(f(three[w]), f(three.exp)), raw: f(three[w]), label: names[w] })) });
  return { series: [mk('Duration', SP_DUR, x => x.wd), mk('Expenses', SP_EXP, x => x.cost)], indexed: true, unit: '%' };
}
// Success probability of meeting the fixed targets (F43 / F63), one point per stored version: Dates and Costs in percent on a fixed 0-100 axis.
export function probTrendPanel(project) {
  const pts = ((project && project.ext && project.ext.F63 && project.ext.F63.trends) || []).filter(p => Number.isFinite(p.finishProb) && Number.isFinite(p.costProb));
  if (!pts.length) return { note: 'no success probability' };
  const mk = (name, color, k) => ({ name, color, point: pts.length === 1, pts: pts.map((p, i) => ({ t: i, v: p[k], raw: p[k], label: p.label })) });
  return { series: [mk('Dates', SP_DUR, 'finishProb'), mk('Costs', SP_EXP, 'costProb')], indexed: true, unit: '%', max: 100 };
}
export function mcTrendPanel(project) {
  const runs = ((project && project.ext && project.ext.F66 && project.ext.F66.runs) || []).filter(r => r && r.p && r.p[50] != null);
  if (!runs.length) return { note: 'no monte carlo' };
  const mk = (name, color, f) => ({ name, color, pts: runs.map((r, i) => ({ t: i, v: rel(f(r), f(runs[0])), raw: f(r), label: 'seed ' + r.seed })) });
  const series = [mk('Duration P50', SP_DUR, r => r.p[50])];
  if (runs.every(r => r.cost && r.cost[50] != null)) series.push(mk('Expenses P50', SP_EXP, r => r.cost[50]));
  return { series, indexed: true, unit: '%' };
}
