// F07 Gantt view: the pure helpers behind the split panes, the visual encoding, the link filters and the assignment rows. No React, no state.
// The Gantt (state/ganttView.js, views/GanttTab.jsx) calls these; nothing here recalculates a schedule.
//
//   beamOf(project, id)                          -> { ids:Set, links:Set }   the chain through an activity: all its predecessors and successors
//   linkFilter(project, cpm, { beamOf, drivingOnly }) -> Set of 'pred>succ' keys | null (null = every link)
//   fitNameWidth(names, o)                       -> px   the name column that shows the longest activity name (splitter double-click)
//   asgRows(project, a, S, F, colors)            -> [{ rid, name, units, color, S, F }]   one row per resource assignment of an activity
//   paneAxis(vmax, h, vmin)                      -> [{ v, y, label }]   y-axis ticks of a lower pane (lowest, middle, highest)
//   materialPanel / userFieldPanel / cashFlowPanel   the material balance, user-field and cash-flow lower panes (W-16)
//   PALETTE_DEFAULT / paletteOf(ext)             the per-project bar colours (project.ext.F07.palette, or the Spider-like scheme), clamped
//   isHammock(a)                                 a hammock / level-of-effort span (drawn in the hammock colour)
//   dcmaCounts(project, cpm)                     -> { noPred, noSucc } the same open-end counts as the Validation tab
import { drivingLinkSet } from '../../analysis/gantt/layers.js';
import { openEndSets } from '../../analysis/gantt/filters.js';
import { userPref, evaColor } from '../../util/userPrefs.js';
import { threeVersions, scenOf } from './riskScenarios.js';
import { costPanel, evaPanel } from '../../analysis/gantt/resource.js';
import { spiderEvaPanel } from '../../analysis/gantt/spiderPanes.js';
import { progressPct } from '../../analysis/gantt/progress.js';
import { materialSeries, normalizeMaterials } from './materials.js';
import { fundingSchedule } from './finance.js';
import { dayOf } from './projectProps.js';
import { ratio as ratioOf } from './a11y.js';

export const PALETTE_KEYS = ['normal', 'critical', 'group', 'root', 'hammock', 'baseline', 'actual', 'resource'];
// defaults = what the Gantt drew before the palette existed, plus Spider's hammock purple (legend value #B08CD8)
export const PALETTE_DEFAULT = Object.freeze({ normal: '#3F76A6', critical: '#C2410C', group: '#171717', root: '#171717', hammock: '#B08CD8', baseline: '#C2B695', actual: '#9A9A92', resource: '#5C8A72' });
export const PALETTE_P6_CLASSIC = Object.freeze({ normal: '#167A35', critical: '#C81E1E', group: '#171717', root: '#171717', hammock: '#2E5B88', baseline: '#EAB308', actual: '#1D4E89', resource: '#1E3A5F' });
export const LINE_P6_CLASSIC = Object.freeze({ dataDate: '#1D5BB8', rootRow: '#1B3B6F', rootInk: '#FFFFFF', baselineEdge: '#8A6500', link: '#1E3A5F', linkCrit: '#C81E1E', weekend: '#EEF1F5', selBg: '#D2E4F8', selInk: '#0F2342', dash: false });
export const isP6ClassicActive = (mode, headerSkin, ganttSkin, simpleOn = false) => mode === 'p6' && !simpleOn && (ganttSkin || headerSkin || 'classic') !== 'modern';
export const isP6ChromeClassic = (mode, headerChrome, headerSkin, simpleOn = false) => mode === 'p6' && !simpleOn && (headerChrome || headerSkin || 'classic') !== 'modern';
export const GANTT_THEME_PRESETS = Object.freeze([
  { id: 'p6-default', label: 'Classic Default', shortLabel: 'Classic', paper: '#FFFFFF', ink: '#171717', palette: PALETTE_P6_CLASSIC, line: LINE_P6_CLASSIC },
  { id: 'print-hc', label: 'High Contrast Print', shortLabel: 'Print HC', paper: '#FFFFFF', ink: '#000000',
    palette: Object.freeze({ normal: '#0F5132', critical: '#A60000', group: '#000000', root: '#000000', hammock: '#0B3D91', baseline: '#D97706', actual: '#0B3D91', resource: '#111111' }),
    line: Object.freeze({ dataDate: '#0B3D91', rootRow: '#1B3B6F', rootInk: '#FFFFFF', baselineEdge: '#4D3300', link: '#111111', linkCrit: '#A60000', weekend: '#E5E7EB', selBg: '#D2E4F8', selInk: '#0F2342', dash: false }) },
  { id: 'ocean', label: 'Ocean Blue / Executive', shortLabel: 'Ocean', paper: '#F4F9FD', ink: '#0B2545',
    palette: Object.freeze({ normal: '#0E6BA8', critical: '#B91C1C', group: '#0B2545', root: '#0B2545', hammock: '#0A3D62', baseline: '#D97706', actual: '#0A3D62', resource: '#0E6BA8' }),
    line: Object.freeze({ dataDate: '#0369A1', rootRow: '#1B3B6F', rootInk: '#FFFFFF', baselineEdge: '#92400E', link: '#0A3D62', linkCrit: '#B91C1C', weekend: '#E4F0FA', selBg: '#D2E4F8', selInk: '#0F2342', dash: false }) },
  { id: 'sand', label: 'Warm Sand / Contractor', shortLabel: 'Sand', paper: '#FCF9F2', ink: '#3B2A1A',
    palette: Object.freeze({ normal: '#2D6A4F', critical: '#B83B1D', group: '#3B2A1A', root: '#3B2A1A', hammock: '#5C4033', baseline: '#C2850C', actual: '#5C4033', resource: '#2D6A4F' }),
    line: Object.freeze({ dataDate: '#9A3412', rootRow: '#1B3B6F', rootInk: '#FFFFFF', baselineEdge: '#7A5200', link: '#5C4033', linkCrit: '#B83B1D', weekend: '#F3ECE0', selBg: '#D2E4F8', selInk: '#0F2342', dash: false }) },
  { id: 'dark-slate', label: 'Dark Slate', shortLabel: 'Dark Slate', paper: '#0F172A', ink: '#E2E8F0',
    palette: Object.freeze({ normal: '#22C55E', critical: '#F87171', group: '#E2E8F0', root: '#E2E8F0', hammock: '#60A5FA', baseline: '#FACC15', actual: '#60A5FA', resource: '#38BDF8' }),
    line: Object.freeze({ dataDate: '#38BDF8', rootRow: '#1B3B6F', rootInk: '#FFFFFF', baselineEdge: '#FEF08A', link: '#93C5FD', linkCrit: '#F87171', weekend: '#1E293B', selBg: '#D2E4F8', selInk: '#0F2342', dash: false }) },
]);
export const ganttThemeOf = (id) => GANTT_THEME_PRESETS.find(t => t.id === id) || GANTT_THEME_PRESETS[0];
export const SCHEDULING_LAYOUT_PRESETS = Object.freeze([
  { id: 'classic-p6-std', label: 'Classic Standard', p6Skin: 'classic', ganttTheme: 'p6-default',
    gantt: Object.freeze({ links: true, shadeNonWork: true, dataDateLine: true, showCompared: true, progressSpotlight: false, progressLine: false, sightLines: false }) },
  { id: 'modern-default', label: 'Modern Solvarium Default', p6Skin: 'modern', ganttTheme: 'p6-default',
    gantt: Object.freeze({ links: true, shadeNonWork: true, dataDateLine: true, showCompared: true, progressSpotlight: false, progressLine: false, sightLines: false }) },
  { id: 'baseline-progress', label: 'Baseline & Progress Review',
    gantt: Object.freeze({ showCompared: true, progressSpotlight: true, progressLine: true, dataDateLine: true, links: true }) },
  { id: 'exec-print-hc', label: 'Executive / High-Contrast Print', ganttTheme: 'print-hc',
    gantt: Object.freeze({ sightLines: true, shadeNonWork: false, links: false, showCompared: true, dataDateLine: true }) },
  { id: 'dark-control', label: 'Dark Control Room', ganttTheme: 'dark-slate',
    gantt: Object.freeze({ links: true, dataDateLine: true, showCompared: true, progressLine: true, shadeNonWork: true }) },
]);
export const schedulingLayoutOf = (id) => SCHEDULING_LAYOUT_PRESETS.find(l => l.id === id) || null;
export function p6ThemeContext(hdrP, gt, st, ext) {
  const wsMode = (hdrP && hdrP.mode) || 'solvarium', simpleOn = !!(st.simple && st.simple.on), p6Mode = wsMode === 'p6' && !simpleOn;
  const p6Skin = (gt.p6Skin || (hdrP && hdrP.p6Skin) || 'classic') === 'modern' ? 'modern' : 'classic';
  const p6Classic = isP6ClassicActive(wsMode, hdrP && hdrP.p6Skin, gt.p6Skin, simpleOn);
  const p6Chrome = ((hdrP && hdrP.p6Chrome) || p6Skin || 'classic') === 'modern' ? 'modern' : 'classic';
  const p6ChromeClassic = isP6ChromeClassic(wsMode, hdrP && hdrP.p6Chrome, hdrP && hdrP.p6Skin, simpleOn);
  const themePreset = ganttThemeOf(gt.ganttTheme || (hdrP && hdrP.ganttTheme) || 'p6-default'), themeId = themePreset.id;
  const themeActive = p6Mode && (p6Classic || themeId !== 'p6-default');
  const lc = p6Classic ? { ...themePreset.line } : themeActive ? { ...lineColorsOf(ext), dataDate: themePreset.line.dataDate, link: themePreset.line.link, linkCrit: themePreset.line.linkCrit, baselineEdge: themePreset.line.baselineEdge } : lineColorsOf(ext);
  const pal = themeActive ? { ...themePreset.palette } : paletteOf(ext);
  return { p6Mode, p6Skin, p6Classic, p6Chrome, p6ChromeClassic, themeId, themePreset, themeActive, lc, pal };
}
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The palette of a project: defaults < the user's F40 colours < the Spider-like scheme (when the project chose it) < ext.F07.palette (the per-project override); anything that is not #rrggbb is ignored. */
export function paletteOf(ext) {
  const out = { ...PALETTE_DEFAULT };
  const scheme = legendSchemeOf(ext) === 'spider' ? spiderPresetOf(ext) : null;
  for (const p of [userPref('palette', null), scheme, ext && ext.F07 && ext.F07.palette]) if (p && typeof p === 'object') for (const k of PALETTE_KEYS) if (HEX.test(p[k])) out[k] = p[k].toUpperCase();
  return out;
}
// ---------------------------------------------------------------- G-03 legend colours against Spider
// Spider's own legend hex values are not in the repo except the hammock purple (the PALETTE_DEFAULT comment). The other seven stay EMPTY ("not captured") until the owner
// types them (ext.F07.spiderPreset) or samples them from a legend image; nothing here invents a Spider colour. "Legend colours" (ext.F07.legendScheme) switches the Gantt
// between the Solvarium palette (the default) and the captured Spider values (an uncaptured element keeps its Solvarium colour); "Apply Spider colours" copies all eight into
// the project palette and is only allowed when all eight are known.
export const SPIDER_KNOWN = Object.freeze({ hammock: '#B08CD8' });
export const CHART_PAPER = '#FFFFFF'; // the light paper the Gantt chart is drawn on in both themes (GanttTab chart background)
export const LOW_CONTRAST = 3; // WCAG 1.4.11 graphics: a bar colour under 3:1 on the paper is flagged "low"

/** 'solvarium' (default, today's colours) | 'spider' (the Spider-like preset as the base layer) */
export const legendSchemeOf = (ext) => (ext && ext.F07 && ext.F07.legendScheme === 'spider' ? 'spider' : 'solvarium');
/** The Spider hex of every palette element: typed values (validated) over the one known value; '' = not captured. */
export function spiderPresetOf(ext) {
  const typed = (ext && ext.F07 && ext.F07.spiderPreset) || {};
  const out = {};
  for (const k of PALETTE_KEYS) out[k] = HEX.test(typed[k]) ? typed[k].toUpperCase() : (SPIDER_KNOWN[k] || '');
  return out;
}
/** Where each Spider value comes from: 'typed' (the owner) | 'known' (read from Spider) | 'none' (not captured). */
export function spiderSourceOf(ext) {
  const typed = (ext && ext.F07 && ext.F07.spiderPreset) || {};
  const out = {};
  for (const k of PALETTE_KEYS) out[k] = HEX.test(typed[k]) ? 'typed' : SPIDER_KNOWN[k] ? 'known' : 'none';
  return out;
}
/** 'none' (Spider value not captured) | 'match' | 'differs' */
export const compareHex = (ours, spider) => (!HEX.test(spider) ? 'none' : String(ours).toUpperCase() === spider.toUpperCase() ? 'match' : 'differs');
/** Which layer decides each colour: 'project' (ext.F07.palette), 'scheme' (the Spider-like switch), 'user' (the F40 colours) or 'default'. */
export function paletteLayers(ext) {
  const own = (ext && ext.F07 && ext.F07.palette) || {}, user = userPref('palette', null) || {}, spider = legendSchemeOf(ext) === 'spider' ? spiderPresetOf(ext) : {}, out = {};
  for (const k of PALETTE_KEYS) out[k] = HEX.test(own[k]) ? 'project' : HEX.test(spider[k]) ? 'scheme' : HEX.test(user[k]) ? 'user' : 'default';
  return out;
}
/** Contrast of a bar colour on the chart paper (1 to 21). */
export const paperContrast = (hex) => ratioOf(hex, CHART_PAPER);
/** The elements whose colour is under 3:1 on the chart paper, in table order. */
export const lowContrastKeys = (pal) => PALETTE_KEYS.filter(k => paperContrast(pal[k]) < LOW_CONTRAST);
/** A sampled pixel as #RRGGBB (the legend-image eyedropper). */
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('').toUpperCase();
/** How many of the eight Spider values are known, and whether Apply may run (all eight). */
export const spiderKnown = (preset) => PALETTE_KEYS.filter(k => HEX.test(preset && preset[k])).length;
export const canApplySpider = (preset) => spiderKnown(preset) === PALETTE_KEYS.length;
/** The F07 record after "Apply Spider colours": all eight palette colours from the preset (null when a value is missing). */
export function applySpider(f07, preset) {
  if (!canApplySpider(preset)) return null;
  const palette = {}; for (const k of PALETTE_KEYS) palette[k] = preset[k].toUpperCase();
  return { ...(f07 || {}), palette };
}

// the data-date line, the root (summary) row of the table and whether the line is dashed; same layers (user pref 'lines', project ext.F40.lines)
export const LINE_DEFAULT = Object.freeze({ dataDate: '#C2410C', rootRow: '#F0F0F0', dash: false });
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
  let c = '#171717';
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
    .map(k => ({ rid: k, name: (res.get(k) || { name: k }).name, units: a.req[k], color: colors[k] || (res.get(k) && res.get(k).color) || '#6B6B6B', S: S[a.id], F: F[a.id] }));
}

/** y-axis ticks of a pane h px high drawn with the series scale of seriesPath (6 px pad): the lowest value (0 unless a series goes below), the middle and the maximum. */
export function paneAxis(vmax, h, vmin = 0) {
  const top = 6, bot = h - 6, fmt = (v) => (Math.abs(v) >= 10000 ? Math.round(v / 1000) + 'k' : Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
  const y = (v) => +(bot - ((v - vmin) / Math.max(1e-9, vmax - vmin)) * (bot - top)).toFixed(1);
  const ticks = h >= 44 ? [vmin, (vmin + vmax) / 2, vmax] : [vmin, vmax];
  return ticks.map(v => ({ v, y: y(v), label: fmt(v) }));
}

/** Open-end counts exactly as the Validation tab counts them (the project start and sink are badged, not counted). */
export function dcmaCounts(project, cpm) {
  const s = openEndSets(project, cpm);
  return { noPred: s.noPred.size, noSucc: s.noSucc.size, start: s.start, sink: s.sink };
}

/** The Gantt link filter as text ('' = every link is drawn); the Gantt status line and the shell status bar use the same words. */
export const linkFilterText = ({ linkBeam, drivingOnly }) => [linkBeam ? 'beam of ' + linkBeam : null, drivingOnly ? 'driving only' : null].filter(Boolean).join(', ');

/** The status line of the Gantt: counts, the data date, the active link filter and the cursor date. */
export function statusLine({ n, linkBeam, drivingOnly, counts, ppd, tableW, cursor, materials, dataDate }) {
  const parts = [n + ' activities'];
  if (dataDate) parts.push('data date ' + dataDate);
  const lf = linkFilterText({ linkBeam, drivingOnly });
  if (lf) parts.push('Links: ' + lf);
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

/**
 * Actual cost over time (ACWP, EVA-002): the cumulative actualCost of the F34 performance archive, one point per applied period at its finish
 * date (day 0 = startIso), starting from 0 at day 0. The archive is the only place the app stores actual cost, so the line is a step-wise
 * polyline through the period ends (the days between two periods are interpolated, not known). Periods with an unreadable finish are skipped.
 * -> [{ t, v }] or null when no period carries a cost.
 */
export function actualCostSeries(project, startIso, rd = readArchive(project, startIso)) {
  const per = rd.per;
  if (!per.some(x => x.c > 0)) return null;
  const pts = [{ t: 0, v: 0 }]; let v = 0;
  for (const x of per) { v = Math.round((v + x.c) * 100) / 100; if (x.t === pts[pts.length - 1].t) pts[pts.length - 1].v = v; else pts.push({ t: x.t, v }); }
  return pts;
}
/** The F34 archive as periods { t, c } sorted by finish, plus what could not be read: `bad` periods (not an object, rows not a list, finish unreadable) and `rows` (cost rows with an actual cost). */
function readArchive(project, startIso) {
  const a0 = project && project.ext && project.ext.F34 && project.ext.F34.archive, arch = Array.isArray(a0) ? a0 : []; // imported ext is untrusted: a malformed archive draws no line, it does not break the Gantt
  const per = []; let bad = 0, rows = 0;
  for (const p of arch) {
    const t = p && typeof p === 'object' && Array.isArray(p.rows) ? dayOf(p.finish, startIso) : null;
    if (t == null) { bad++; continue; }
    const cs = p.rows.map(f => (f && +f.actualCost) || 0);
    rows += cs.filter(c => c > 0).length;
    per.push({ t: Math.max(0, t), c: cs.reduce((s, c) => s + c, 0) });
  }
  per.sort((x, y) => x.t - y.t);
  return { per, bad, rows };
}

/**
 * The EVA pane as the Gantt composes it (one place for the Gantt pane and the dashboard query): a Spider file's own BCWS / ACWP / BCWP first
 * (on `spider` = the schedule on screen, default cpm), else PV from the cost plan on cpm, EV over time from the actuals and (ac) AC from the F34 archive.
 * -> { series, spi } or { note }
 */
export function evaPane(project, cpm, priced, { startIso, day0, spider = cpm, ac = true } = {}) {
  const sp = project.spiderSource && spiderEvaPanel(project, spider.S, spider.F, day0); if (sp && sp.series) return sp;
  if (!priced) return { note: 'cost not set up (F42)' };
  const bacOf = a => { const c = priced[a.id]; return c ? (c.td || 0) + (c.fixed || 0) : 0; }, pctOf = a => progressPct(a, 'phys', { bac: 1 });
  const r = evaPanel(project, cpm, { bacOf, pctOf });
  const ev = r.series && earnedSeries(project, bacOf, pctOf); // F07: BCWP over time from the actuals, not only the one point at the data date
  if (ev) r.series = [r.series[0], { name: 'EV', color: '#2F6B4F', pts: ev }, ...r.series.slice(1)];
  const acs = ac && r.series && actualCostSeries(project, startIso); // EVA-002: ACWP from the F34 archive
  if (acs) r.series = [...r.series, { name: 'AC', color: evaColor('acwp', '#1A56C8'), pts: acs }];
  return r;
}

/** Value of a series at day t: the last point at or before t (null before the first). */
const valueAt = (pts, t) => { let v = null; for (const q of pts || []) if (q.t <= t) v = q.v; return v; };
/**
 * G-04 Actual cost pane (ACWP): cumulative actual cost on the Gantt axis with BCWP and BCWS as the references, and the readout at the data date.
 * eva = the EVA pane result (series PV, EV) built by the caller; the actual cost is the F34 archive (actualCostSeries) or, without an archive,
 * the actual cost the P6 import read per activity (a.actCost, one point at the data date).
 * ddOver = the data date in days when project.dataDate is unset (a Spider project: its CurTime). -> { series:[AC, EV, PV], budget (the plan total, last BCWS value), read:{ ac, ev, pv, cv, cpi, over, dd, rows read, bad = unreadable archive periods, good } } | { note, bad }
 */
export function acwpPanel(project, startIso, eva, colors = {}, ddOver = null) {
  if (!eva || !eva.series) return { note: (eva && eva.note) || 'cost not set up (F42)' };
  const dd = project.dataDate > 0 ? project.dataDate | 0 : ddOver != null ? Math.floor(ddOver) : 0; // ddOver: the Spider file's CurTime in days from the Gantt start when the day grid carries no data date
  // a Spider project passes its EVA pane (Expenses [ACWP] / [BCWP] / [BCWS]): the same lines, so the two panes agree; its ACWP is the file's CostFact
  const spider = eva.series.some(q => /\[(ACWP|BCWP|BCWS)\]/.test(q.name));
  const nm = (q) => (/\[ACWP\]/.test(q.name) ? 'AC' : /\[BCWP\]/.test(q.name) ? 'EV' : /\[BCWS\]/.test(q.name) ? 'PV' : q.name);
  if (spider) eva = { ...eva, series: eva.series.map(q => ({ ...q, name: nm(q) })) };
  const spAc = spider ? eva.series.find(q => q.name === 'AC') : null, rd0 = readArchive(project, startIso);
  const rd = spAc ? { per: spAc.pts, bad: 0 } : rd0; // the Spider file's own CostFact when it has one, else the F34 archive
  let ac = spAc ? spAc.pts : actualCostSeries(project, startIso, rd0), point = false, rows = spAc ? eva.rows || 0 : rd0.rows;
  if (!ac) {
    const costs = (project.activities || []).filter(a => +a.actCost > 0), tot = costs.reduce((s, a) => s + a.actCost, 0);
    if (!(tot > 0 && dd > 0)) return { note: 'no actual cost', bad: rd.bad };
    ac = [{ t: dd, v: Math.round(tot * 100) / 100 }]; point = true; rows = costs.length;
  }
  const pv = eva.series.find(q => q.name === 'PV'), ev = eva.series.find(q => q.name === 'EV');
  const at = (pts) => (pts && pts.length ? (pts.length === 1 ? pts[0].v : valueAt(pts, dd)) : null);
  const a = at(ac), e = at(ev && ev.pts), b = at(pv && pv.pts);
  const r2 = (x) => Math.round(x * 100) / 100;
  const read = { dd, rows, bad: rd.bad, good: rd.per.length, ac: a, ev: e, pv: b, cv: a != null && e != null ? r2(e - a) : null, cpi: a > 0 && e != null ? r2(e / a) : null };
  read.over = read.cv != null && read.cv < 0;
  const series = [{ name: 'AC', color: colors.ac || '#1A56C8', pts: ac, point }];
  if (ev) series.push({ name: 'EV', color: colors.ev || '#2F6B4F', pts: ev.pts, point: !!ev.point, dash: '6 3' });
  if (pv) series.push({ name: 'PV', color: colors.pv || '#A3A3A3', pts: pv.pts, dash: '2 3' });
  return { series, read, budget: pv && pv.pts.length ? pv.pts[pv.pts.length - 1].v : null };
}

// ---------------------------------------------------------------- the two SP-trend panes (F07 board: "SP trend, 3 scenarios" and "SP trend, Monte Carlo")
// Duration (blue) and Expenses (magenta) of the optimistic / most likely / pessimistic versions (F60, each through the engine CPM) and of the
// stored Monte Carlo runs (F66, P50). Both quantities are drawn as a percentage of the first reference (the most likely version, the first run)
// so working days and money share one axis; `raw` keeps the real value for the tip. The panel shape is the one of analysis/gantt/resource.js.
const SP_DUR = '#2F5BC4', SP_EXP = '#B5338A';
const rel = (v, ref) => (ref ? (v / ref) * 100 : 100);
export function scenarioTrendPanel(project) {
  const s = scenOf(project), has = (w) => Object.keys(s[w].durs).length || Object.keys(s[w].rates).length || Object.keys(s[w].vols).length || s[w].add.length || s[w].remove.length || s[w].dayCost != null;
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

// ---------------------------------------------------------------- the three more lower panes (W-16): material balance, a user field, cash flow
// Same panel shape as analysis/gantt/resource.js: { series:[{ name, color, pts:[{ t, v }] }], unit } or { note }. The Gantt scales them on one axis that may go below zero.
/** Running balance of one material (matId) or of all together, per day: opening stock + deliveries - consumption (logic/materials.js, the numbers of F59 / F68). */
export function materialPanel(project, ctx, matId, span) {
  const model = normalizeMaterials(project && project.ext && project.ext.F59);
  if (!model.materials.length) return { note: 'no materials' };
  const mat = model.materials.find(m => m.id === matId), { bal } = materialSeries(model, ctx, mat ? mat.id : null, span);
  return { unit: mat ? mat.unit : '', series: [{ name: mat ? mat.name : 'All materials', color: '#B4793A', pts: bal.map((v, t) => ({ t, v })) }] };
}
/**
 * A numeric user field (F49) per day: each activity's value spread evenly over its days [start, finish), a milestone's on its day. uf = computeTable(...).values.
 * ASSUMED: the spreading of the cost pane; Spider's user-field diagram rule is not in the docs we have. code '' = the first numeric field.
 */
export function userFieldPanel(project, cpm, uf, code) {
  const defs = ((project.ext && project.ext.F49 && project.ext.F49.fields) || []).filter(d => d.type === 'number' || d.type === 'signal');
  const def = defs.find(d => d.code === code) || (code ? null : defs[0]);
  if (!def) return { note: 'no numeric user field' };
  const n = Math.max(0, Math.ceil(cpm.makespan)), v = new Array(n).fill(0);
  for (const a of project.activities) {
    const x = +(uf.get(a.id) || {})[def.code], s = Math.floor(cpm.S[a.id]), f = Math.ceil(cpm.F[a.id]);
    if (!x || !Number.isFinite(x) || !(s < n)) continue;
    if (f <= s) { v[s] += x; continue; }
    for (let t = s; t < f && t < n; t++) v[t] += x / (f - s);
  }
  return { series: [{ name: def.name || def.code, color: '#7D5BA6', pts: v.map((q, t) => ({ t, v: q })) }] };
}
/**
 * Cash flow: the cumulative expense of the cost pane, the cumulative funding (F64: every tranche, plus the periodic limit) and their difference.
 * ASSUMED: a tranche tied to an activity is already a negative line in the cost, so it is not counted twice; funding counts from its NET day, the expense (as the cost pane) from the data date.
 */
export function cashFlowPanel(project, cpm, priced, startIso) {
  const cost = costPanel(project, cpm, priced, true);
  if (!cost.series) return cost;
  const f64 = (project.ext && project.ext.F64) || {}, expense = cost.series[0].pts, last = expense[expense.length - 1].t;
  const money = fundingSchedule(f64, startIso, last);
  if (!money.length) return { note: 'no funding' };
  const funding = expense.map(({ t }) => ({ t, v: money.reduce((s, m) => s + (m.day <= t ? m.amount : 0), 0) }));
  return { series: [{ name: 'Expense', color: '#C2410C', pts: expense }, { name: 'Funding', color: '#2F6B4F', pts: funding },
    { name: 'Balance', color: '#2F5BC4', pts: funding.map((q, i) => ({ t: q.t, v: q.v - expense[i].v })) }] };
}
