// LD and standby exposure from a run (F29, F30). The LD date is always an input from the
// Contract/EoT register (engine day index); nothing here derives it from the schedule.
import { pct } from './sample.js';
import { ldRows, ldRefText, ldComplete, ldMissingParts, LD_REF_FIELDS } from '../timecost/costs.js';

// LD-days per iteration: calendar days the tracked finish runs past the LD date (finish day = t − 1).
export function ldDays(res, k, ldDay) {
  if (ldDay == null || !isFinite(ldDay)) return null;
  return res.finish[k].map(t => Math.max(0, t - 1 - ldDay));
}

// P50/P80/P90 LD-days, share of iterations owing LD, cap use at P90 and iterations hitting the cap.
export function ldSummary(days, capDays) {
  if (!days) return { refused: 'no LD date in the Contract/EoT register' };
  const s = days.slice().sort((a, b) => a - b), n = s.length;
  const p = q => pct(s, q);
  const cap = capDays > 0 ? capDays : null;
  return {
    p50: p(0.5), p80: p(0.8), p90: p(0.9), pLd: days.filter(d => d > 0).length / n, none: days.filter(d => d === 0).length / n,
    cap, capUse: cap ? Math.min(1, p(0.9) / cap) : null, capHits: cap ? days.filter(d => d >= cap).length : 0, n,
  };
}

// Histogram in the board's bins: 0, 1–2, 3–4, … 11–12, 13+.
export const LD_BINS = ['0', '1–2', '3–4', '5–6', '7–8', '9–10', '11–12', '13+'];
export function ldHistogram(days) {
  const h = LD_BINS.map(() => 0);
  for (const d of days) h[d === 0 ? 0 : Math.min(7, Math.ceil(d / 2))]++;
  return h;
}

// Weather downtime and standby (wd) at P50/P80/P90, and net of allowance.
export function weatherSummary(res) {
  if (!res || !res.weather) return null;
  const s = a => { const x = a.slice().sort((p, q) => p - q); return { p50: pct(x, 0.5), p80: pct(x, 0.8), p90: pct(x, 0.9) }; };
  return { down: s(res.weather.down), claim: s(res.weather.claim), treatment: res.weather.treatment, acts: res.weather.acts };
}

// Hindcast CSV: month,workable (0–1 or %), 12 rows. Returns { monthly } or { error } naming the problem.
export function parseHindcast(text) {
  const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const monthly = Array(12).fill(null);
  for (const l of String(text).replace(/\r/g, '').split('\n')) {
    const [m, v] = l.split(',').map(x => (x || '').trim());
    if (!m || !v) continue;
    const i = /^\d+$/.test(m) ? +m - 1 : M.indexOf(m.slice(0, 3).toLowerCase());
    let w = parseFloat(v); if (v.endsWith('%') || w > 1) w /= 100;
    if (i >= 0 && i < 12 && w >= 0 && w <= 1) monthly[i] = w;
  }
  const miss = monthly.map((w, i) => (w == null ? M[i] : null)).filter(Boolean);
  return miss.length ? { error: `hindcast is missing months: ${miss.join(', ')}` } : { monthly };
}

// LD basis per milestone for display and export: rows that carry a rate or a contract reference, the reference as
// "Exhibit C · cl. 12.3 · p. 45" (null = none entered). inputs = the Project setup inputs.
export const ldBasis = inputs => ldRows(inputs || {}).filter(r => r.status === 'referenced').map(r => ({ id: r.id, whole: r.whole, rate: r.rate, ref: ldRefText(r.ref) }));

// Draft LD rates (no complete exhibit, clause and page) are left out of every figure and named in every report.
export const ldDraftLines = drafts => (drafts && drafts.length ? ['LD rates left out as drafts: ' + drafts.map(d => d.id + ' (' + d.missing.join(', ') + ' missing)').join('; ')] : []);

// Exposure export (F30): { md, csv } for the whole-works LD position of one run. Both open with a
// placeholder warning while the LD rate or cap is not set in Project setup. money = { ldRate, ldCap };
// meta = { project, rev, seed, iterations, ldDate, ldRef (contract reference of the LD rate), fmt(t) → finish label }.
export function exposureExport(res, ldDay, capDays, money, meta) {
  const k = (meta && meta.k) || 0; // tracked index of the whole-works milestone (US-LD01), 0 = the first tracked finish
  const days = ldDays(res, k, ldDay);
  if (!days) return null;
  const S = ldSummary(days, capDays), m = money || {};
  const placeholder = m.ldRate == null || m.ldCap == null || (m.confirmed && !(m.confirmed.ldRate && m.confirmed.ldCap)); // confirmed: from the Rates table (T-51-10)
  const warn = 'PLACEHOLDER RATES: the LD rate or cap is not confirmed in Project setup; money figures are indicative only.';
  const money$ = d => { if (m.ldRate == null) return 'no rate set'; const v = d * m.ldRate; return String(m.ldCap != null ? Math.min(v, m.ldCap) : v); };
  const head = `${meta.project} · ${meta.rev} · seed ${meta.seed} · ${meta.iterations} iterations · LD date ${meta.ldDate}`;
  const md = [
    ...(placeholder ? [`> **${warn}**`, ''] : []),
    `# LD exposure`, '', head, '',
    '| Point | LD days | Exposure |', '|---|---:|---:|',
    ...[['P50', S.p50], ['P80', S.p80], ['P90', S.p90]].map(([p, d]) => `| ${p} | ${d} | ${money$(d)} |`),
    '', `Share of iterations owing LD: ${(S.pLd * 100).toFixed(1)}%`,
    S.cap ? `LD cap: ${S.cap} days, reached in ${S.capHits} of ${S.n} iterations` : 'LD cap: none set',
    `LD rate: ${m.ldRate ?? 'not set'} · LD cap (money): ${m.ldCap ?? 'not set'}`,
    `LD rate basis: ${meta.ldRef || 'no contract reference set in Project setup'}`,
    ...ldDraftLines(meta.ldDrafts),
    '', 'LD is shown apart and is never netted into cost contingency.',
  ].join('\n');
  const csv = [
    ...(placeholder ? ['# ' + warn] : []), '# ' + head, '# LD rate basis: ' + (meta.ldRef || 'no contract reference set in Project setup'), ...ldDraftLines(meta.ldDrafts).map(l => '# ' + l),
    'iteration,finish,LD-days,exposure',
    ...days.map((d, i) => `${i + 1},${meta.fmt ? meta.fmt(res.finish[k][i]) : res.finish[k][i]},${d},${money$(d)}`),
  ].join('\n');
  return { md, csv, placeholder, summary: S };
}

// Money exposure per iteration (F30): LD money (days × rate, capped in days and in money) for the whole
// works (k = 0) or one sectional milestone (k = its tracked index), plus vessel standby (weather downtime
// wd × day rate). A missing rate gives null for that part ('No rate set'), never zero; any total built from
// a placeholder (unconfirmed) rate keeps placeholder = true.
// o = { ldDay, k, capDays, ldRate, ldCap, dayRate, confirmed: { ldRate, ldCap, dayRate } }
export function exposureMoney(res, o = {}) {
  const days = ldDays(res, o.k || 0, o.ldDay);
  const capD = o.capDays > 0 ? o.capDays : Infinity, capM = o.ldCap != null ? +o.ldCap : Infinity;
  const ld = days && o.ldRate != null ? days.map(d => Math.min(Math.min(d, capD) * o.ldRate, capM)) : null;
  const down = res.weather ? (o.standbyBasis === 'claim' ? res.weather.claim : res.weather.down) : null; // standby cost = all downtime on hire; 'claim' = the part beyond the allowance
  const standby = down && o.dayRate != null ? Array.from(down, d => d * o.dayRate) : null;
  const total = ld || standby ? res.finish[0].map((_, i) => (ld ? ld[i] : 0) + (standby ? standby[i] : 0)) : null;
  const P = a => { if (!a) return null; const s = Array.from(a).sort((x, y) => x - y); return { p50: pct(s, 0.5), p80: pct(s, 0.8), p90: pct(s, 0.9) }; };
  const c = o.confirmed || {}, used = [ld && 'ldRate', ld && o.ldCap != null && 'ldCap', standby && 'dayRate'].filter(Boolean);
  return { ld, standby, total, ldP: P(ld), standbyP: P(standby), totalP: P(total), noLdRate: !!days && o.ldRate == null, noDayRate: !!down && o.dayRate == null, placeholder: used.some(k => !c[k]) };
}

// Hindcast time series CSV (F50): header row naming a time column (time / timestamp / date / datetime) and
// Hs (hs / hm0 / swh, metres); Tp (tp / period, seconds) optional. Times as ISO date-time.
// Returns { rows: [{ t (ms), hs, tp }], stepH, spanDays, gaps: [{ from, to, hours }], warnings } or { error }.
// Rejects missing columns, unreadable rows and records shorter than one year; gaps (> 2 steps) only warn.
export function parseHindcastSeries(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (lines.length < 2) return { error: 'hindcast file is empty' };
  const head = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/\s*\(.*\)$/, ''));
  const col = names => head.findIndex(h => names.includes(h));
  const ti = col(['time', 'timestamp', 'date', 'datetime']), hi = col(['hs', 'hm0', 'swh']), pi = col(['tp', 'period']);
  const missing = [ti < 0 && 'time', hi < 0 && 'Hs'].filter(Boolean);
  if (missing.length) return { error: `hindcast is missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}` };
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',').map(x => x.trim());
    const t = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(c[ti]) ? c[ti] : c[ti] + (c[ti].length > 10 ? 'Z' : 'T00:00:00Z')), hs = parseFloat(c[hi]), tp = pi >= 0 ? parseFloat(c[pi]) : null;
    if (!isFinite(t) || !(hs >= 0)) return { error: `hindcast row ${i + 1} is unreadable: ${lines[i].slice(0, 60)}` };
    rows.push({ t, hs, tp: isFinite(tp) ? tp : null });
  }
  rows.sort((a, b) => a.t - b.t);
  const steps = rows.slice(1).map((r, i) => r.t - rows[i].t).sort((a, b) => a - b);
  const step = steps[Math.floor(steps.length / 2)] || 0, H = 3600e3;
  const spanDays = (rows[rows.length - 1].t - rows[0].t) / 864e5;
  if (spanDays < 365 - 1) return { error: `hindcast record is too short: ${Math.floor(spanDays)} days, at least one year needed` };
  const gaps = [];
  for (let i = 1; i < rows.length; i++) if (rows[i].t - rows[i - 1].t > 2 * step) gaps.push({ from: new Date(rows[i - 1].t).toISOString(), to: new Date(rows[i].t).toISOString(), hours: (rows[i].t - rows[i - 1].t) / H });
  const warnings = gaps.length ? [`${gaps.length} gap${gaps.length > 1 ? 's' : ''} in the record, longest ${Math.max(...gaps.map(g => g.hours))} h`] : [];
  if (pi < 0) warnings.push('no Tp column: wave-period limits are not checked');
  return { rows, stepH: step / H, spanDays, gaps, warnings };
}

// Rates per Projects-store version (F51): record kind 'rate', carried into the next saved version with the
// confirmation it had. Row: { id: '<type>:<target>', type: 'ldRate' | 'ldCap' | 'dayRate', target: milestone id
// (ldRate / ldCap) or 'vessel' (dayRate), value (≥ 0, currency per day; ldCap a money total), currency,
// confirmed: { by, at } | null, ref: { exhibit, clause, page } }. A rate is a placeholder until confirmed; changing its value or currency
// clears the confirmation. Draft rule (as in Project setup): an LD rate or cap without exhibit, clause and page is a draft, left out of moneyOpts and named in `drafts`. moneyOpts(target) gives exposureMoney its rates and confirmed flags.
export const RATE_KIND = 'rate';
export const RATE_TYPES = ['ldRate', 'ldCap', 'dayRate'];
export function checkRate(r) {
  if (!RATE_TYPES.includes(r.type)) return `unknown rate type ${r.type}`;
  if (!r.target) return 'a rate needs its milestone or vessel';
  if (r.value === '' || r.value == null || !isFinite(+r.value) || +r.value < 0) return `${r.type} for ${r.target}: enter a number of 0 or more`;
  if (!r.currency || !String(r.currency).trim()) return `${r.type} for ${r.target}: currency is required`;
  return null;
}
export const rateDraft = r => (r.type === 'ldRate' || r.type === 'ldCap') && !ldComplete(r.ref);
const cleanRef = ref => { const o = {}; for (const f of LD_REF_FIELDS) { const v = ref && ref[f] != null ? String(ref[f]).trim() : ''; if (v) o[f] = v; } return Object.keys(o).length ? o : null; };
export function ratesStore(store, cid) {
  const rows = () => { try { return store.loadRecords(cid, RATE_KIND); } catch { return []; } };
  const one = id => rows().find(x => x.id === id) || null;
  return {
    rates: rows,
    // → { row } or { error }; one row per type and target (upsert)
    saveRate(r) {
      const e = checkRate(r); if (e) return { error: e };
      const id = r.type + ':' + r.target, old = one(id), value = +r.value, currency = String(r.currency).trim();
      const confirmed = old && old.value === value && old.currency === currency ? old.confirmed : null, ref = r.ref !== undefined ? cleanRef(r.ref) : old ? old.ref || null : null;
      return { row: store.saveRecord(cid, RATE_KIND, { id, type: r.type, target: r.target, value, currency, confirmed, ref }, { carry: true }) };
    },
    confirm(id, by, at = new Date().toISOString().slice(0, 10)) {
      const r = one(id); if (!r) return { error: 'rate not found' }; if (!by) return { error: 'name who confirms the rate' };
      return { row: store.saveRecord(cid, RATE_KIND, { ...r, confirmed: { by, at } }, { carry: true }) };
    },
    remove: id => store.deleteRecord(cid, RATE_KIND, id),
    moneyOpts(target, vessel = 'vessel') {
      const g = (t, k) => one(t + ':' + k), drafts = [];
      const ld = g('ldRate', target), cap = g('ldCap', target), day = g('dayRate', vessel);
      for (const r of [ld, cap]) if (r && rateDraft(r)) drafts.push({ id: r.id, missing: ldMissingParts(r.ref) });
      return { drafts, ldRate: ld && !rateDraft(ld) ? ld.value : null, ldCap: cap && !rateDraft(cap) ? cap.value : null, dayRate: day ? day.value : null,
        confirmed: { ldRate: !!(ld && !rateDraft(ld) && ld.confirmed), ldCap: !!(cap && !rateDraft(cap) && cap.confirmed), dayRate: !!(day && day.confirmed) } };
    },
  };
}

// Rates table rows (F51 / T-51-02): per milestone an LD rate (the first milestone, whole works, also its LD cap),
// plus the vessel day rate. status: 'none' (reads "No rate set", never 0) | 'placeholder' | 'confirmed'.
export function rateRows(rates, targets, vessel = 'vessel') {
  const by = new Map((rates || []).map(r => [r.id, r]));
  const row = (type, target) => { const r = by.get(type + ':' + target) || null; return { id: type + ':' + target, type, target, rate: r, status: !r ? 'none' : rateDraft(r) ? 'draft' : r.confirmed ? 'confirmed' : 'placeholder' }; };
  return [...(targets || []).flatMap((t, i) => (i ? [row('ldRate', t)] : [row('ldRate', t), row('ldCap', t)])), row('dayRate', vessel)];
}
// A total built from even one unconfirmed rate stays a placeholder; nothing set → 'none'.
export const ratesTotalStatus = rows => { const set = rows.filter(r => r.rate && r.status !== 'draft'); return !set.length ? 'none' : set.every(r => r.status === 'confirmed') ? 'confirmed' : 'placeholder'; };

// Acceleration vs damages (F51 / T-51-03): per option {name, saved (wd), price}, the LD it avoids at P80 —
// min(saved, P80 LD-days) × LD rate — and net = avoided − price. null rate or price → null (reads "No rate set").
// best = the option with the largest positive net, else null (paying to accelerate costs more than it saves).
export function accelCompare(options, { ldRate = null, p80Days = null } = {}) {
  const rows = (options || []).map(o => {
    const days = p80Days == null ? null : Math.min(Math.max(0, o.saved || 0), p80Days);
    const avoided = o.ldAvoided != null ? o.ldAvoided : days == null || ldRate == null ? null : days * ldRate;
    const net = avoided == null || o.price == null ? null : avoided - o.price;
    return { ...o, days, avoided, net, verdict: net == null ? null : net > 0 ? 'cheaper' : 'dearer' };
  });
  const best = rows.filter(r => r.net > 0).sort((a, b) => b.net - a.net)[0] || null;
  return { rows, best: best ? best.name : null };
}


// ---------------------------------------------------------------------------------------------------------------
// LD basis per contract milestone (US-LD01). Each LD date is counted on the finish of ITS OWN contract milestone
// activity, never on the project finish by default: the run tracks [whole-works act, section acts...] (contractTracked),
// and an act that is not among the tracked finishes is refused with a code the screen translates, never read as index 0.
// contract = { act?, ldDate, sections: [{ name, act, ldDate }] } (the contract bag of the risk state).

/** Activity ids a run must track so every LD date has its finish: [whole-works act, ...section acts], unique, in order.
 *  project (optional) drops ids that are not in the schedule; those are named by contractActIssues. [] = track the default finish. */
export function contractTracked(contract, project) {
  const c = contract || {}, ids = project ? new Set(project.activities.map(a => a.id)) : null;
  return [...new Set([c.act, ...(c.sections || []).map(x => x && x.act)].filter(id => id && (!ids || ids.has(id))))];
}
/** Contract milestone acts that are not in the schedule: [{ name | 'whole', act }]. */
export function contractActIssues(contract, project) {
  const c = contract || {}, ids = new Set(((project && project.activities) || []).map(a => a.id)), out = [];
  if (c.act && !ids.has(c.act)) out.push({ name: 'whole', act: c.act });
  for (const s of c.sections || []) if (s && s.act && !ids.has(s.act)) out.push({ name: s.name, act: s.act });
  return out;
}
/** The tracked index and LD date of the whole works and of each section for one run.
 *  → { whole: { act, k, linked } | { refused: { code, act } }, sections: [{ name, act, k, ldDate } | { name, act, refused: { code } }] }
 *  codes: 'act-not-tracked' (the act is not among the run's tracked finishes: run again), 'no-act' (the section names no
 *  milestone activity), 'no-date' (no LD date). linked = false: the whole-works row names no activity, so the project
 *  finish (tracked[0]) is the basis and the screen says so. demo = the demo contract may omit the section act (tracked[1]). */
export function ldBasisOf(res, contract, { demo = false } = {}) {
  const c = contract || {}, tr = (res && res.tracked) || [];
  let whole;
  if (c.act) { const k = tr.indexOf(c.act); whole = k >= 0 ? { act: c.act, k, linked: true } : { refused: { code: 'act-not-tracked', act: c.act } }; }
  else whole = { act: tr[0] || null, k: 0, linked: false };
  const sections = (c.sections || []).map(s => {
    const act = s.act || (demo ? tr[1] : null);
    if (!act) return { name: s.name, act: null, refused: { code: 'no-act' } };
    if (!s.ldDate) return { name: s.name, act, refused: { code: 'no-date' } };
    const k = tr.indexOf(act);
    return k >= 0 ? { name: s.name, act, k, ldDate: s.ldDate } : { name: s.name, act, refused: { code: 'act-not-tracked' } };
  });
  return { whole, sections };
}

// ---------------------------------------------------------------------------------------------------------------
// LD in money (US-LD01): the histogram and the P-values come from the per-iteration money of exposureMoney (rate x days,
// capped in days and in money), so a cap that bites shows as a pile of iterations at the cap.

const niceStep = x => { if (!(x > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };

/** Histogram of per-iteration LD money: bin 0 = no LD, then equal-width money bins, the last one "at the cap" when a money cap
 *  is given and reached (the cap kink as its own bar). → { edges: [lo..], counts, cap, atCap, step, nb, n } or null without money. */
export function ldMoneyHistogram(ld, { cap = null, bins = 6 } = {}) {
  if (!ld || !ld.length) return null;
  let max = 0; for (const v of ld) if (v > max) max = v;
  const capOk = cap != null && isFinite(cap), top = capOk ? Math.min(cap, max) : max;
  const step = niceStep(top / bins), nb = Math.max(1, Math.ceil(top / step - 1e-9));
  const counts = new Array(nb + 2).fill(0); // [0] zero, [1..nb] (lo, hi], [nb+1] at the cap
  let atCap = 0;
  for (const v of ld) {
    if (v <= 0) counts[0]++;
    else if (capOk && v >= cap - 1e-9) { counts[nb + 1]++; atCap++; }
    else counts[Math.min(nb, Math.max(1, Math.ceil(v / step - 1e-9)))]++;
  }
  return { edges: Array.from({ length: nb + 1 }, (_, i) => i * step), counts, cap: capOk ? +cap : null, atCap, step, nb, n: ld.length };
}

/** Delay days against LD money for the dual-axis chart: per delay day x (calendar days past the LD date, 0..maxDays) the share
 *  of iterations at exactly x (freq), the share at or under x (cum) and the LD money of x days (money, capped); capKink = where
 *  the cap starts to bite { x, money } or null. days = ldDays(); o = { ldRate, capDays, ldCap }. money is null without a rate. */
export function ldDelayCurve(days, o = {}) {
  if (!days || !days.length) return null;
  const n = days.length, rate = o.ldRate, capD = o.capDays > 0 ? o.capDays : Infinity, capM = o.ldCap != null ? +o.ldCap : Infinity;
  let hi = 0; for (const d of days) if (d > hi) hi = d;
  const kinkX = rate > 0 ? Math.min(capD, capM / rate) : (isFinite(capD) ? capD : null);
  const maxDays = Math.max(4, Math.ceil(Math.max(hi, kinkX != null && isFinite(kinkX) ? kinkX * 1.25 : 0)));
  const freq = new Array(maxDays + 1).fill(0);
  for (const d of days) freq[Math.min(maxDays, d)]++;
  let c = 0;
  const cum = freq.map(f => (c += f) / n);
  const m$ = x => (rate == null ? null : Math.min(Math.min(x, capD) * rate, capM));
  const kinkOk = rate > 0 && kinkX != null && isFinite(kinkX) && kinkX <= maxDays;
  return { n, xs: freq.map((_, x) => x), freq: freq.map(f => f / n), cum, money: freq.map((_, x) => m$(x)), maxDays,
    capKink: kinkOk ? { x: kinkX, money: m$(kinkX) } : null, maxMoney: rate == null ? null : m$(maxDays) };
}

// ---------------------------------------------------------------------------------------------------------------
// LD02 · expected-LD trade-off along the crash sequence (time-cost track output, crashContract(state)): per step the
// finish distribution of the run is moved earlier by the calendar days that step gains (the whole spread shifts, its width
// is unchanged: the crash is taken as certain), E[LD] and P80 LD are recomputed, and the cost of the step is set against
// the expected LD it removes. The sequence minimising crash cost + E[LD] is the recommended recovery.

/** rows = crashContract(state); res = the run; o = { k, ldDay, ldRate, ldCap, capDays }.
 *  gain = calendar days the end milestone moved against step 0 (rows[0].end - row.end, never negative).
 *  → { rows: [{ step, acts, gain, wd, crashCost | null, direct, indirect, eld | null, p80Days, p80Ld | null, eldSaved | null, net | null, total | null }],
 *      best: step with the least crashCost + E[LD] | null, bestRow, refused: 'no-ld-date' | 'no-rate' | 'no-crash' | null } */
export function ldTradeoff(rows, res, o = {}) {
  if (!rows || !rows.length) return { rows: [], best: null, bestRow: null, refused: 'no-crash' };
  if (o.ldDay == null || !isFinite(o.ldDay)) return { rows: [], best: null, bestRow: null, refused: 'no-ld-date' };
  const fin = res.finish[o.k || 0], n = fin.length, rate = o.ldRate, capD = o.capDays > 0 ? o.capDays : Infinity, capM = o.ldCap != null ? +o.ldCap : Infinity;
  const base = rows[0], t0 = rows[0].total;
  const money = x => Math.min(Math.min(x, capD) * rate, capM);
  const out = rows.map(r => {
    const gain = Math.max(0, (base.end ?? 0) - (r.end ?? base.end ?? 0));
    const d = new Float64Array(n);
    for (let i = 0; i < n; i++) d[i] = Math.max(0, fin[i] - gain - 1 - o.ldDay);
    const sorted = Array.from(d).sort((a, b) => a - b), p80Days = pct(sorted, 0.8);
    let eld = null;
    if (rate != null) { let s = 0; for (let i = 0; i < n; i++) s += money(d[i]); eld = s / n; }
    const crashCost = r.total == null || t0 == null ? null : r.total - t0;
    return { step: r.step, acts: r.acts || [], gain, wd: r.wd, direct: r.direct, indirect: r.indirect, crashCost, eld, p80Days, p80Ld: rate == null ? null : money(p80Days), total: crashCost == null || eld == null ? null : crashCost + eld };
  });
  for (const r of out) { r.eldSaved = r.eld == null || out[0].eld == null ? null : out[0].eld - r.eld; r.net = r.eldSaved == null || r.crashCost == null ? null : r.eldSaved - r.crashCost; }
  const priced = out.filter(r => r.total != null), bestRow = priced.length ? priced.reduce((b, r) => (r.total < b.total - 1e-9 ? r : b), priced[0]) : null;
  return { rows: out, best: bestRow ? bestRow.step : null, bestRow, refused: rate == null ? 'no-rate' : null };
}

/** Recommended-recovery summary of a trade-off (cost / benefit) as { md, csv } for export. meta = { project, rev, seed, iterations, ldDate, currency }.
 *  A placeholder rate keeps the PLACEHOLDER header, as exposureExport does. */
export function tradeoffExport(T, meta = {}, { placeholder = false } = {}) {
  const f = v => (v == null ? '' : String(Math.round(v * 100) / 100)), cur = meta.currency ? ' ' + meta.currency : '';
  const warn = 'PLACEHOLDER RATES: the LD rate or cap is not confirmed; money figures are indicative only.';
  const head = `${meta.project || ''} · ${meta.rev || ''} · seed ${meta.seed} · ${meta.iterations} iterations · LD date ${meta.ldDate || ''}`;
  const b = T.bestRow;
  const md = [
    ...(placeholder ? [`> **${warn}**`, ''] : []),
    '# Expected LD against crash cost', '', head, '',
    '| Step | Crashed | Days gained | Crash cost | E[LD] | P80 LD days | P80 LD | E[LD] saved | Net benefit | Crash + E[LD] |', '|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...T.rows.map(r => `| ${r.step}${b && r.step === b.step ? ' (recommended)' : ''} | ${r.acts.join(' + ') || '—'} | ${r.gain} | ${f(r.crashCost) || 'not priced'} | ${f(r.eld) || 'no rate set'} | ${r.p80Days} | ${f(r.p80Ld)} | ${f(r.eldSaved)} | ${f(r.net)} | ${f(r.total)} |`),
    '', b ? `Recommended: step ${b.step} (${b.acts.join(' + ') || 'no crash'}), ${b.gain} calendar days gained, crash cost ${f(b.crashCost)}${cur}, E[LD] ${f(T.rows[0].eld)} to ${f(b.eld)}${cur}, net benefit ${f(b.net)}${cur}.` : 'No step is fully priced: no recommendation.',
    '', 'LD is shown apart and is never netted into cost contingency. The finish distribution is moved earlier by the days each step gains; its spread is unchanged.',
  ].join('\n');
  const csv = [...(placeholder ? ['# ' + warn] : []), '# ' + head, 'step,crashed,days_gained,crash_cost,expected_ld,p80_ld_days,p80_ld,expected_ld_saved,net_benefit,crash_plus_expected_ld,recommended',
    ...T.rows.map(r => [r.step, '"' + r.acts.join(' + ') + '"', r.gain, f(r.crashCost), f(r.eld), r.p80Days, f(r.p80Ld), f(r.eldSaved), f(r.net), f(r.total), b && r.step === b.step ? 'Y' : ''].join(','))].join('\n');
  return { md, csv };
}
