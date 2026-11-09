// WF-T15 project controls numbers for the chat: the weekly KPI set, the trend over the saved updates, the milestone trend (MTA), the S-curve
// planned vs actual, the manpower peak, threshold rules (early warning) and the portfolio summary. Pure: no DOM, no storage, no clock. Every
// number is read from a calculation the app already runs (forensics/trend.js trendSeries + cumulativePlan, agent/update/periodUpdate.js
// updateCycle, forensics/rev.js); nothing here estimates.
//
// Contract
//   byDataDate(revs) -> { revs, reordered }                     stable sort of versions by data date (a later file imported first stays in time order)
//   trendOverUpdates(revs) -> { ok: true, value: { baseline, reordered, skipped, rows, slipped } } | { ok: false, code: 'too-few', n, skipped }
//     rows[i] = { label, dd, finish, movePrev (wd, null on the first), moveBase (wd), bei, spit, critical, eroded (count, null on the first),
//                 worst ({ name, from, to } | null) }                  baseline = the earliest version by data date
//   milestoneTrend(revs) -> { ok: true, value: { versions: [{ label, dd }], rows: [{ id, name, dates: [iso|null], moveCd, lastCd }], reordered } } | { ok: false, code }
//   sCurve(revs) -> { ok: true, value: { basis: 'cost'|'count', baseline, total, months: [{ month, planned, pct }], points: [{ label, dd, planned, earned, plannedPct, earnedPct }] } } | { ok: false, code }
//   manpowerPeak({ resources, usage, startIso, fromDay, days }) -> { ok: true, value: { rows, combined, window } } | { ok: false, code: 'no-resources' }
//   kpiOf({ facts, bei, trendRow }) -> KPI set (finish, spi, cpi, bei, critical, erosion, lookahead), each value or null when the schedule lacks it
//   parseThresholds(msg) -> { ok: true, value: [rule] } | { ok: false, code: 'none' }    rule = { measure, op: '<'|'>', value, dflt? }
//   checkThresholds(rules, kpi) -> { breaches: [{ ...rule, actual }], unknown: [rule] }
//   mergeRules(have, add) -> rules   a measure named again replaces its old rule
//   portfolioSummary(snaps) -> { rows (red first), counts: { red, amber, green, error } }
// Units: dates 'YYYY-MM-DD'; finish moves and float in working days (rev.js wdDiff / tfWd); milestone moves in calendar days.
import { prepChain, dataDateIso, finishIso, isLOE, daysBetweenIso, addDaysIso } from '../forensics/rev.js';
import { trendSeries, cumulativePlan } from '../forensics/trend.js';
import { updateCycle, NEAR_WD } from '../../agent/update/periodUpdate.js';

export function byDataDate(revs) {
  const tagged = (revs || []).map((r, i) => ({ r, i, dd: dataDateIso(r) }));
  const sorted = [...tagged].sort((a, b) => a.dd.localeCompare(b.dd) || a.i - b.i);
  return { revs: sorted.map(x => x.r), reordered: sorted.some((x, k) => x.i !== k) };
}

export function trendOverUpdates(revs0) {
  const { revs: solved, skipped } = prepChain(revs0);
  const { revs, reordered } = byDataDate(solved);
  if (revs.length < 2) return { ok: false, code: 'too-few', n: revs.length, skipped };
  const T = trendSeries(revs), cyc = updateCycle(revs);
  const rows = T.points.map((p, i) => {
    const u = i ? cyc[i - 1] : null;
    return { label: p.label, dd: p.dd, finish: p.finish, movePrev: u ? u.finish.movePrev : null, moveBase: p.dFinish, bei: p.bei, spit: p.spit, critical: p.critical,
      eroded: u ? u.floatErosion.length : null, worst: u && u.floatErosion.length ? u.floatErosion[0] : null };
  });
  return { ok: true, value: { baseline: T.baseline, reordered, skipped, rows, slipped: rows.filter(r => r.movePrev > 0).length } };
}

export function milestoneTrend(revs0) {
  const { revs: solved } = prepChain(revs0);
  const { revs, reordered } = byDataDate(solved);
  if (revs.length < 2) return { ok: false, code: 'too-few', n: revs.length };
  const last = revs[revs.length - 1];
  const ids = last.project.activities.filter(a => a.dur === 0 && !isLOE(a)).sort((a, b) => (last.cpm.F[a.id] ?? 0) - (last.cpm.F[b.id] ?? 0) || String(a.id).localeCompare(String(b.id))).map(a => a.id);
  if (!ids.length) return { ok: false, code: 'no-milestones' };
  const rows = ids.map(id => {
    const dates = revs.map(r => (r.byId.has(id) ? finishIso(r, id) : null)), have = dates.filter(Boolean);
    const prev = dates.length > 1 ? dates[dates.length - 2] : null, cur = dates[dates.length - 1];
    return { id, name: last.byId.get(id).name || id, dates, moveCd: have.length > 1 ? daysBetweenIso(have[0], have[have.length - 1]) : null, lastCd: prev && cur ? daysBetweenIso(prev, cur) : null };
  });
  return { ok: true, value: { versions: revs.map(r => ({ label: r.label, dd: dataDateIso(r) })), rows, reordered } };
}

const monthEnd = (iso) => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export function sCurve(revs0) {
  const { revs: solved } = prepChain(revs0);
  const { revs } = byDataDate(solved);
  if (!revs.length) return { ok: false, code: 'no-schedule' };
  const BL = revs[0], cost = cumulativePlan(BL, 'cost').hasCost, basis = cost ? 'cost' : 'count', plan = cumulativePlan(BL, basis);
  if (!plan.curve.length) return { ok: false, code: 'no-schedule' };
  const total = plan.curve[plan.curve.length - 1].w, pct = (v) => (total > 0 ? Math.round(v / total * 1000) / 10 : null);
  // planned by the end of day d (an item finishes at the end of day t - 1): every item with t <= d + 1
  const plannedBy = (d) => { let w = 0; for (const x of plan.curve) if (x.t <= d + 1) w = x.w; else break; return w; };
  const months = [];
  const endIso = addDaysIso(BL.startDate, plan.curve[plan.curve.length - 1].t - 1);
  for (let me = monthEnd(BL.startDate); ; me = monthEnd(addDaysIso(me, 1))) {
    const v = plannedBy(daysBetweenIso(BL.startDate, me)); months.push({ month: me.slice(0, 7), planned: v, pct: pct(v) });
    if (me >= endIso || months.length >= 120) break;
  }
  const T = trendSeries(revs);
  const points = T.points.map(p => { const planned = cost ? p.plannedCost : p.planned, earned = cost ? p.actualCost : p.actual; return { label: p.label, dd: p.dd, planned, earned, plannedPct: pct(planned), earnedPct: pct(earned) }; });
  return { ok: true, value: { basis, baseline: BL.label, total, months, points } };
}

/** usage: { resourceId: per-day units (index = day from the project start) }; the window is [fromDay, fromDay + days). */
export function manpowerPeak({ resources, usage, startIso, fromDay = 0, days = 91 }) {
  const rs = (resources || []).filter(r => usage && usage[r.id] && Array.from(usage[r.id]).some(v => v > 0));
  if (!rs.length) return { ok: false, code: 'no-resources' };
  const len = Math.max(...rs.map(r => usage[r.id].length)), iso = (t) => addDaysIso(startIso, t);
  const peakOf = (arr, a, b) => { let v = 0, t = null; for (let d = a; d < Math.min(b, arr.length); d++) if ((arr[d] || 0) > v) { v = arr[d]; t = d; } return { v, t }; };
  const sum = new Array(len).fill(0);
  const rows = rs.map(r => {
    const u = usage[r.id]; for (let d = 0; d < u.length; d++) sum[d] += u[d] || 0;
    const all = peakOf(u, 0, len), w = peakOf(u, fromDay, fromDay + days);
    return { id: r.id, name: r.name || r.id, cap: r.cap ?? null, peak: all.v, peakIso: all.t == null ? null : iso(all.t), windowPeak: w.v, windowIso: w.t == null ? null : iso(w.t), over: r.cap != null && all.v > r.cap };
  }).sort((a, b) => b.peak - a.peak || String(a.id).localeCompare(String(b.id)));
  const c = peakOf(sum, 0, len), cw = peakOf(sum, fromDay, fromDay + days);
  return { ok: true, value: { rows, combined: { peak: c.v, iso: c.t == null ? null : iso(c.t), windowPeak: cw.v, windowIso: cw.t == null ? null : iso(cw.t) }, window: { from: iso(fromDay), to: iso(fromDay + days - 1), days } } };
}

/** facts = analysis/drafts/facts.js draftFacts value; bei = the strict DCMA #14 finding ({ num, den, value } from the baseline dates) or null;
 *  trendRow = the open version's row of trendOverUpdates or null. */
export function kpiOf({ facts: f, bei = null, trendRow = null }) {
  const e = f.evm, er = f.period ? f.period.floatErosion : null;
  return {
    finish: { iso: f.finish.iso, name: f.finish.name, blIso: f.baseline ? f.baseline.iso : null, varCd: f.baseline ? f.baseline.varCd : null, movePrev: f.period ? f.period.finish.movePrev : null },
    spi: e && e.spi != null && e.bcwp > 0 ? e.spi : null, cpi: e && e.cpi != null && e.acwp > 0 ? e.cpi : null, costLoaded: !!e,
    bei: bei && bei.value != null ? { value: bei.value, num: bei.num, den: bei.den, from: 'baseline dates' } : trendRow && trendRow.bei != null ? { value: trendRow.bei, from: 'first saved version' } : null,
    spit: trendRow && trendRow.spit != null ? trendRow.spit : null,
    critical: f.critical.length, near: f.nearCritical.length,
    erosion: er ? { count: er.length, worst: er[0] ? { name: er[0].name, from: er[0].from, to: er[0].to, lost: Math.round((er[0].from - er[0].to) * 100) / 100 } : null } : null,
    lookahead: { n: f.lookahead.rows.length, weeks: f.lookahead.weeks, critical: f.lookahead.rows.filter(r => r.critical).length },
  };
}

// ---------------------------------------------------------------- early warning rules
export const MEASURES = { cpi: 'CPI', spi: 'SPI', spit: 'SPI(t)', bei: 'BEI', floatLoss: 'Float erosion' };
const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const BELOW = '(?:<=?|≤|below|under|less\\s+than|lower\\s+than|drops?\\s+(?:below|under)|falls?\\s+(?:below|under)|goes\\s+(?:below|under))';
const ABOVE = '(?:>=?|≥|above|over|more\\s+than|greater\\s+than|exceeds?|goes\\s+(?:above|over)|rises?\\s+above)';
const IDX = '(cpi|spi\\s*\\(\\s*t\\s*\\)|spi|bei)';
export function parseThresholds(msg) {
  const t = String(msg || '').toLowerCase(), out = [];
  const key = (m) => (/^spi\s*\(/.test(m) ? 'spit' : m);
  for (const m of t.matchAll(new RegExp('\\b' + IDX + '(?![a-z(])[^.?!\\d]{0,12}?' + BELOW + '\\s*' + NUM, 'g'))) out.push({ measure: key(m[1]), op: '<', value: +m[2] });
  for (const m of t.matchAll(new RegExp('\\b' + IDX + '(?![a-z(])[^.?!\\d]{0,12}?' + ABOVE + '\\s*' + NUM, 'g'))) out.push({ measure: key(m[1]), op: '>', value: +m[2] });
  const D = '(\\d+)\\s*(?:wd|working\\s+days?|days?|d)\\b';
  const fl = new RegExp('\\b(?:loses?|lost|loss\\s+of)\\b[^.?!\\d]{0,20}?' + D + '\\s+(?:of\\s+)?(?:total\\s+)?float|\\bfloat\\b[^.?!]{0,30}?\\b(?:erod\\w*|loses?|lost|drops?|falls?|shrinks?)\\b(?:[^.?!\\d]{0,25}?' + D + ')?|\\bfloat\\s+erosion\\b(?:[^.?!\\d]{0,25}?' + D + ')?').exec(t);
  if (fl) { const n = fl[1] || fl[2] || fl[3]; out.push(n ? { measure: 'floatLoss', op: '>', value: +n } : { measure: 'floatLoss', op: '>', value: NEAR_WD, dflt: true }); }
  const seen = new Set(), rules = out.filter(r => { const k = r.measure + r.op; if (seen.has(k)) return false; seen.add(k); return true; });
  return rules.length ? { ok: true, value: rules } : { ok: false, code: 'none' };
}
export const ruleText = (r) => (r.measure === 'floatLoss' ? `an open activity loses more than ${r.value} working days of float since the previous version` : `${MEASURES[r.measure]} ${r.op === '<' ? 'below' : 'above'} ${r.value}`);
export const mergeRules = (have, add) => [...(have || []).filter(h => !add.some(a => a.measure === h.measure && a.op === h.op)), ...add];
const actualOf = (k, r) => (r.measure === 'bei' ? (k.bei ? k.bei.value : null) : r.measure === 'floatLoss' ? (k.erosion ? (k.erosion.worst ? k.erosion.worst.lost : 0) : null) : k[r.measure] ?? null);
export function checkThresholds(rules, kpi) {
  const breaches = [], unknown = [];
  for (const r of rules || []) {
    const v = actualOf(kpi, r);
    if (v == null) unknown.push(r);
    else if (r.op === '<' ? v < r.value : v > r.value) breaches.push({ ...r, actual: v });
  }
  return { breaches, unknown };
}

// ---------------------------------------------------------------- portfolio
const RAG = { red: 0, amber: 1, green: 2 };
export function portfolioSummary(snaps) {
  const ok = (snaps || []).filter(s => !s.error), bad = (snaps || []).filter(s => s.error);
  const rows = [...ok].sort((a, b) => RAG[a.rag] - RAG[b.rag] || (b.slipWd || 0) - (a.slipWd || 0) || String(a.code).localeCompare(String(b.code)));
  const counts = { red: 0, amber: 0, green: 0, error: bad.length };
  for (const s of ok) counts[s.rag] = (counts[s.rag] || 0) + 1;
  return { rows: [...rows, ...bad], counts };
}
