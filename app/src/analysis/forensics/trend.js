// F17 · Trend and forecasting across revisions (activity-count basis unless cost is loaded).
// Baseline = the first revision. Per revision i at its data date:
//   planned  = baseline activities whose baseline finish is before the data date
//   actual   = activities complete in revision i
//   BEI      = actual ÷ planned
//   ES       = time at which the baseline curve reached `actual`; SPI(t) = ES ÷ AT. This is the TREND definition
//              (earned schedule over actual time); the Monthly PMR SPI(t) is a different measure (rev.js SPIT_PMR).
//   cost basis (US-ES01, when cost is loaded) = the same with the baseline curve weighted by activity cost: earned value =
//              cost of the activities complete in revision i, ES = time the cost-weighted baseline curve reached it
//              (linear between finishes), SPI(t) cost = ES ÷ AT. Also one series per WBS phase (first WBS level).
//   CPLI     = (CPL + TF) ÷ CPL, CPL = working days data date → forecast finish, TF = forecast finish → contract date
//   volatility = critical activities that entered or left since the previous revision ÷ critical in either
//   float bands = open (not complete) activities counted by total float in working days, FLOAT_BANDS
//   float losers = activities whose total float fell most since the previous revision (matched through renumbers)
import { prep, finishIso, dataDateIso, tfWd, wdDiff, finishActivity, isLOE, isDone, daysBetweenIso, SPIT_TREND, SPIT_PMR } from './rev.js';
import { matchActivities } from './diff.js';
import { rowsMd } from './xlsx.js';

// total float bands in working days: negative, zero, 1–10, 11–20, 21–44, over 44 (DCMA high float)
export const FLOAT_BANDS = [
  { key: 'neg', label: '< 0', hi: -1 }, { key: 'zero', label: '0', hi: 0 }, { key: 'b10', label: '1–10', hi: 10 },
  { key: 'b20', label: '11–20', hi: 20 }, { key: 'b44', label: '21–44', hi: 44 }, { key: 'high', label: '> 44', hi: Infinity },
];
export const bandOf = (tf) => FLOAT_BANDS.findIndex(b => tf <= b.hi);
export const LOSERS_MAX = 10;

export { SPIT_TREND, SPIT_PMR };
export const phaseOf = (a) => String(a.wbs || '').split(' / ')[0] || '—';

// US-ES01 · the cumulative baseline plan, ONE function for the Trend S-curve, the earned-schedule maths here and the
// playback / S-curve strip (playback.js can adopt it). src = a revision ({ project, startDate, label? }, prepped or not).
// Baseline finishes of every non-LOE activity, as day offsets from the baseline start (the finish moment = the end of
// that day), sorted by time; basis 'count' weighs each activity 1, 'cost' weighs it by its cost (not cost-loaded → 0).
// → { basis, hasCost, total, totalCost, items: [{ id, t, c, phase }], curve: [{ t, n, c, w }] } where n = cumulative
// count, c = cumulative cost, w = cumulative weight of the chosen basis.
export function cumulativePlan(src, basis = 'count') {
  const r = prep(src.project ? src : { label: 'plan', project: src, startDate: '2000-01-03' });
  const items = r.project.activities.filter(a => !isLOE(a)).map(a => ({ id: a.id, t: daysBetweenIso(r.startDate, finishIso(r, a.id)) + 1, c: a.cost > 0 ? a.cost : 0, phase: phaseOf(a) })).sort((x, y) => x.t - y.t);
  let n = 0, c = 0;
  const curve = items.map(x => { n++; c += x.c; return { t: x.t, n, c, w: basis === 'cost' ? c : n }; });
  return { basis, hasCost: c > 0, total: n, totalCost: c, items, curve };
}
// time (day offset) at which a cumulative plan reaches `value` of its basis: count = the finish of the value-th activity
// (whole days), cost = linear between the finishes that straddle the value. 0 at no earned value, the last finish beyond the total.
export function earnedScheduleAt(plan, value) {
  const cv = plan.curve;
  if (!cv.length || !(value > 0)) return 0;
  if (value >= cv[cv.length - 1].w) return cv[cv.length - 1].t;
  if (plan.basis !== 'cost') return cv[Math.min(cv.length, Math.ceil(value)) - 1].t;
  let p = { t: 0, w: 0 };
  for (const x of cv) { if (x.w >= value) return x.w === p.w ? x.t : p.t + ((value - p.w) / (x.w - p.w)) * (x.t - p.t); p = x; }
  return cv[cv.length - 1].t;
}
// S-curve axis and legend in millions of the project currency (USD m by default): "12.40 USD m"
export const usdM = (v, cur = 'USD') => (v == null ? '—' : (v / 1e6).toFixed(2) + ' ' + cur + ' m');
export const sCurveLegend = (t) => { const u = (t.currency || 'USD') + ' m'; return { unit: u, items: [{ key: 'planned', label: 'Baseline planned (' + u + ')', dash: true }, { key: 'earned', label: 'Earned cost (' + u + ')' }], total: usdM(t.totalCost, t.currency || 'USD') }; };

export function trendSeries(revs0, contractIso) {
  const revs = revs0.map(prep), BL = revs[0];
  if (!BL) return null;
  const blStart = BL.startDate;
  // baseline finish per activity as a day offset from the baseline start (finish moment = end of that day)
  const plan = cumulativePlan(BL, 'count'), planCost = cumulativePlan(BL, 'cost'), blF = plan.items;
  const costOf = (acts) => acts.reduce((s, a) => s + (a.cost > 0 ? a.cost : 0), 0);
  const plannedBy = (t) => { let n = 0; for (const x of blF) if (x.t <= t) n++; else break; return n; };
  const esOf = (count) => earnedScheduleAt(plan, count); // ponytail: step curve in whole days, no interpolation inside a day
  // by WBS phase: the baseline plan of each first-level phase and the baseline members of it complete in each revision
  const phaseNames = [...new Set(blF.map(x => x.phase))];
  const phasePlan = new Map(phaseNames.map(ph => { const items = blF.filter(x => x.phase === ph); let n = 0, c = 0; const curve = items.map(x => { n++; c += x.c; return { t: x.t, n, c, w: n }; }); return [ph, { items, count: { basis: 'count', curve }, cost: { basis: 'cost', curve: curve.map(x => ({ ...x, w: x.c })) }, total: n, totalCost: c }]; }));
  const fid = finishActivity(revs[revs.length - 1]);
  const blFin = finishIso(BL, BL.byId.has(fid) ? fid : finishActivity(BL));
  const contract = contractIso || blFin;
  const points = [];
  let prevCrit = null, prevRev = null, prevTf = null;
  revs.forEach((r, i) => {
    const dd = dataDateIso(r), at = daysBetweenIso(blStart, dd);
    const acts = r.project.activities.filter(a => !isLOE(a));
    const actual = acts.filter(isDone).length, planned = plannedBy(at);
    const es = esOf(actual);
    const f = r.byId.has(fid) ? fid : finishActivity(r), fin = finishIso(r, f);
    const cpl = Math.max(1, wdDiff(r, dd, fin)), tf = wdDiff(r, fin, contract);
    const crit = new Set(acts.filter(a => { const t = tfWd(r, a.id); return t != null && t <= 0; }).map(a => a.id));
    const tfs = new Map(acts.filter(a => !isDone(a)).map(a => [a.id, tfWd(r, a.id)]).filter(([, t]) => t != null));
    const bands = FLOAT_BANDS.map(() => 0); for (const t of tfs.values()) bands[bandOf(t)]++;
    let vol = null, entered = [], left = [], losers = [];
    if (prevCrit) {
      const m = matchActivities(prevRev, r), ab = new Map(m.pairs);
      for (const [a, tf0] of prevTf) {
        const b = ab.get(a) || a, tf1 = tfs.get(b);
        if (tf1 != null && tf1 < tf0) losers.push({ id: b, name: (r.byId.get(b) || { name: '' }).name, from: tf0, to: tf1, loss: tf0 - tf1 });
      }
      losers = losers.sort((x, y) => y.loss - x.loss || x.id.localeCompare(y.id)).slice(0, LOSERS_MAX);
      const prevMapped = new Set([...prevCrit].map(x => ab.get(x) || x));
      const union = new Set([...prevMapped, ...crit]);
      const changed = [...union].filter(x => prevMapped.has(x) !== crit.has(x)).length;
      vol = union.size ? changed / union.size : 0;
      const nm = (id) => (r.byId.get(id) || { name: '' }).name;
      entered = [...crit].filter(x => !prevMapped.has(x)).map(id => ({ id, name: nm(id) }));
      left = [...prevMapped].filter(x => !crit.has(x)).map(id => ({ id, name: nm(id) || ((prevRev.byId.get(id) || {}).name || '') }));
    }
    const plannedCost = blF.reduce((s, x) => s + (x.t <= at ? x.c : 0), 0), actualCost = costOf(acts.filter(isDone));
    const esCost = planCost.hasCost ? earnedScheduleAt(planCost, actualCost) : null;
    const phases = phaseNames.map(ph => {
      const pp = phasePlan.get(ph), done = pp.items.filter(x => r.byId.has(x.id) && isDone(r.byId.get(x.id))), dc = done.reduce((s, x) => s + x.c, 0);
      const es = earnedScheduleAt(pp.count, done.length), esc = pp.totalCost > 0 ? earnedScheduleAt(pp.cost, dc) : null;
      return { phase: ph, total: pp.total, planned: pp.items.filter(x => x.t <= at).length, actual: done.length, plannedCost: pp.items.reduce((s, x) => s + (x.t <= at ? x.c : 0), 0), actualCost: dc, es, spit: at > 0 ? es / at : null, esCost: esc, spitCost: esc != null && at > 0 ? esc / at : null };
    });
    points.push({ i, label: r.label, dd, planned, actual, plannedCost, actualCost, totalCost: costOf(acts), total: acts.length, bei: planned ? actual / planned : null, es, at, spit: at > 0 ? es / at : null, esCost, spitCost: esCost != null && at > 0 ? esCost / at : null, phases,
      finish: fin, dFinish: wdDiff(r, blFin, fin), tf, cpli: (cpl + tf) / cpl, critical: crit.size, volatility: vol, entered, left, bands, losers });
    prevCrit = crit; prevRev = r; prevTf = tfs;
  });
  const curve = plan.curve.map(({ t, n, c }) => ({ t, n, c }));
  const totalCost = plan.totalCost; // T-35-03 · cost S-curve: same baseline finishes weighted by activity cost; 0 = not cost-loaded
  return { basis: 'activity-count basis' /* indices count activities; the S-curve can switch to cost when hasCost */, baseline: BL.label, blStart, blFin, contract, contractFromRegister: !!contractIso, finishId: fid, total: blF.length, totalCost, hasCost: totalCost > 0,
    currency: BL.project.currency || 'USD', costBasis: totalCost > 0 ? 'cost basis (earned schedule from the cost-weighted baseline curve)' : null, phaseNames, spitDefinition: { trend: SPIT_TREND, pmr: SPIT_PMR }, curve, points };
}

// T-35-07 · Per-version trend snapshot, stored as the 'trend-snapshot' record of each Projects store version
// (not carried: every version keeps its own). Only baseline-independent facts, so BEI, SPI(t), CPLI and
// volatility can be recomputed against any baseline or contract date without re-solving old versions.
// → { id: 1, v: 1, label, dataDate, startDate, finishId, finish (ISO), total, complete, critical: [ids], cost (sum | null = not cost-loaded) }
export const SNAPSHOT_KIND = 'trend-snapshot';
export function trendSnapshot(rev0) {
  const r = prep(rev0), acts = r.project.activities.filter(a => !isLOE(a)), f = finishActivity(r);
  const cost = acts.reduce((s, a) => s + (a.cost > 0 ? a.cost : 0), 0);
  return { id: 1, v: 1, label: r.label, dataDate: dataDateIso(r), startDate: r.startDate, finishId: f, finish: finishIso(r, f), total: acts.length,
    complete: acts.filter(isDone).length, critical: acts.filter(a => { const t = tfWd(r, a.id); return t != null && t <= 0; }).map(a => a.id), cost: cost > 0 ? cost : null };
}
// Stored snapshot of version cid, else built from rev and stored. fresh: rebuild (the open version, which still changes).
// store = Projects store (sync record calls). An archived project cannot be written: the snapshot is returned unstored.
export function versionSnapshot(store, cid, rev, { fresh = false } = {}) {
  const have = fresh ? null : store.loadRecords(cid, SNAPSHOT_KIND).find(x => x.v === 1);
  if (have) return have;
  const s = trendSnapshot(rev);
  try { return store.saveRecord(cid, SNAPSHOT_KIND, s); } catch { return s; }
}

// T-35-10 · Markdown trend report of a trendSeries result: one row per version, float bands, and the latest
// version's critical path changes and float losers. English, like the other forensic exports.
export function trendMd(t, title = 'Trend report') {
  const f2 = (v) => (v == null ? '—' : v.toFixed(2)), s = (v) => (v == null ? '—' : v > 0 ? '+' + v : String(v));
  const P = t.points, last = P[P.length - 1];
  const out = [`# ${title}`, '',
    `MIP 3.3 · Baseline ${t.baseline} (finish ${t.blFin}) · contract date ${t.contract || 'not set'} · ${P.length} versions · ${t.basis}`, '',
    `${SPIT_TREND}. ${SPIT_PMR} is a different measure and is not shown here.`, '',
    '## Per version', '',
    rowsMd([['Version', 'Data date', 'Planned', 'Actual', 'BEI', 'SPI(t) ES÷AT', 'CPLI', 'TF (wd)', 'Forecast finish', 'Δ finish (wd)', 'Critical', 'Volatility'],
      ...P.map(p => [p.label, p.dd, p.planned, p.actual, f2(p.bei), f2(p.spit), f2(p.cpli), s(p.tf), p.finish, s(p.dFinish), p.critical, p.volatility == null ? '—' : Math.round(p.volatility * 100) + '%'])])];
  if (t.hasCost) out.push(`## Cost basis (${(t.currency || 'USD')} m)`, '', rowsMd([['Version', 'Planned cost', 'Earned cost', 'ES (d)', 'SPI(t) cost basis'], ...P.map(p => [p.label, usdM(p.plannedCost, t.currency), usdM(p.actualCost, t.currency), p.esCost == null ? '—' : p.esCost.toFixed(1), f2(p.spitCost)])]));
  if (last.phases && last.phases.length) out.push(`## By WBS phase, ${last.label}`, '', rowsMd([['Phase', 'Planned', 'Actual', 'ES (d)', 'SPI(t)', ...(t.hasCost ? ['SPI(t) cost basis'] : [])], ...last.phases.map(p => [p.phase, p.planned + '/' + p.total, p.actual, p.es, f2(p.spit), ...(t.hasCost ? [f2(p.spitCost)] : [])])]));
  if (last.bands) out.push('## Float bands (open activities, TF in wd)', '', rowsMd([['Version', ...FLOAT_BANDS.map(b => b.label)], ...P.map(p => [p.label, ...p.bands])]));
  if (P.length > 1) {
    const prev = P[P.length - 2];
    out.push(`## Critical path changes, ${last.label} vs ${prev.label}`, '');
    out.push(!(last.entered || []).length && !(last.left || []).length ? 'No activity entered or left the critical path.\n'
      : rowsMd([['Change', 'Activity', 'Name'], ...(last.entered || []).map(x => ['entered', x.id, x.name]), ...(last.left || []).map(x => ['left', x.id, x.name])]));
    if (last.losers) out.push(`## Float losers, ${last.label} vs ${prev.label}`, '', !last.losers.length ? 'No activity lost float.\n'
      : rowsMd([['Activity', 'Name', 'TF before', 'TF after', 'Lost'], ...last.losers.map(x => [x.id, x.name, x.from, x.to, x.loss])]));
  }
  return out.join('\n');
}
