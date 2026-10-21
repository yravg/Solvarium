// XLG-228..230 benchmark and tender from the profile (row 15, board 76). Pure; Rust twin solvarium-xlg rates.rs.
//
// monthRate(perProdH, prodHPerDay) -> jts / calendar day = rate per production h x production h per calendar day of the month (1 decimal)
// benchmark(pairs, factors) -> [{ a, b, state: 'same basis' | 'factor' | 'blocked', factor, status, converted, ratio }]
//   same basis compares as is; a stored factor (from -> to, same activity) converts a and shows its status (an 'inferred' factor stays amber
//   until a site confirms it); anything else is blocked and shows no ratio.
// tenderEstimate(t, months) -> { rows: [{ id, km, joints, month, prodHd, rate, layD, learnD, startEnd, totalD, usdK }], joints, totalD,
//   usdM, range: { lo, hi } }
//   joints = round(km x 1000 / jointM); rate = monthRate (unrounded); layD = joints / rate; learnD = firstN - firstN / factor (the days the
//   slow start costs); totalD = layD + learnD + startEnd; usdK = totalD x dayRateK. range: the lay days scaled by P50 / (fastest and slowest
//   line average of the profile) plus the same learning and start / end days. Days print to 1 decimal, usd k whole.
// lessonsForTender(lessons) -> { applied: [id], rows: [...] }: a lesson changes a tender rate only in state 'applied'.
// askProfile(question, kb) -> { answer, basis, source } | null: fixed questions on the library, each answer states its basis and source.

import { r1 } from './rateProfile.js';

export const monthRate = (perProdH, prodHPerDay) => r1(perProdH * prodHPerDay);

export function benchmark(pairs, factors = []) {
  return pairs.map(({ a, b }) => {
    if (a.basis === b.basis) return { a, b, state: 'same basis', factor: null, status: null, converted: a.value, ratio: Math.floor(b.value / a.value * 100 + 0.5) / 100 };
    const f = factors.find(x => x.from === a.basis && x.to === b.basis && x.activity === a.activity && a.activity === b.activity);
    if (!f) return { a, b, state: 'blocked', factor: null, status: null, converted: null, ratio: null };
    const converted = Math.floor(a.value * f.factor * 100 + 0.5) / 100;
    return { a, b, state: 'factor', factor: f.factor, status: f.status, converted, ratio: Math.floor(b.value / converted * 100 + 0.5) / 100 };
  });
}

export function tenderEstimate(t, months) {
  const learnD = t.firstN - t.firstN / t.learn;
  const rows = t.lines.map(l => {
    const prodHd = months[l.month];
    if (!(prodHd > 0)) throw new Error(`${l.id}: no production hours for ${l.month}`);
    const joints = Math.floor(l.km * 1000 / t.jointM + 0.5), rate = t.perProdH * prodHd, layD = joints / rate, totalD = layD + learnD + t.startEndD;
    return { id: l.id, km: l.km, joints, month: l.month, prodHd, rate: r1(rate), layD: r1(layD), learnD: r1(learnD), startEnd: t.startEndD, totalD: r1(totalD), usdK: Math.floor(totalD * t.dayRateK + 0.5), raw: { layD, totalD } };
  });
  const lay = rows.reduce((s, r) => s + r.raw.layD, 0), extra = rows.length * (learnD + t.startEndD), tot = rows.reduce((s, r) => s + r.raw.totalD, 0);
  const fast = Math.max(...t.lineAverages), slow = Math.min(...t.lineAverages);
  rows.forEach(r => { delete r.raw; });
  return { rows, joints: rows.reduce((s, r) => s + r.joints, 0), totalD: r1(tot), usdK: Math.floor(tot * t.dayRateK + 0.5), usdM: r1(tot * t.dayRateK / 1000),
    range: { lo: r1(lay * t.p50 / fast + extra), hi: r1(lay * t.p50 / slow + extra) } };
}

export function lessonsForTender(lessons) {
  return { applied: lessons.filter(l => l.state === 'applied').map(l => l.id), rows: lessons.map(l => ({ ...l, changesTender: l.state === 'applied' })) };
}

export function askProfile(question, kb) {
  const q = String(question || '').toLowerCase();
  if (q.includes('metrology')) {
    const m = kb.curves.find(c => c.normalisers === 'metrology spool'), bf = kb.curves.find(c => c.normalisers === 'blind flange');
    const f = (kb.factors || []).find(x => x.activity === m.activity);
    const direct = f ? Math.floor(m.p50 / f.factor + 0.5) : null;
    return { answer: `${m.p50} h per spool, ${m.basis} basis, against ${bf.p50} h for a blind-flange spool.` + (direct ? ` In direct hours that is about ${direct} h with the ${f.status} ×${f.factor}.` : ''), basis: m.basis, source: `${kb.profile}, ${m.id}` };
  }
  if (q.includes('finish') && kb.forecast && q.includes(kb.forecast.line.toLowerCase())) {
    const f = kb.forecast, r7 = f.rows.find(r => r.id === 'rolling7'), p50 = f.rows.find(r => r.id === 'p50');
    return { answer: `At the rolling 7 of ${r7.rate} jts / day: ${r7.finish}, and ${f.milestone} on ${r7.milestone}, ${-r7.margin} d past the ${f.required} required date. On the profile P50 ${p50.rate}: ${p50.finish} and ${p50.milestone}.`,
      basis: r7.basis, source: `${kb.heronProfile} · ${r7.source}` };
  }
  if ((q.includes('against') || q.includes(' vs ')) && kb.pairs) {
    const p = kb.pairs.find(x => q.includes(x.a.name.split(' ').pop().toLowerCase()) && q.includes(x.b.name.split(' ').pop().toLowerCase()));
    if (p && p.state === 'blocked') return { answer: `Not as they are: ${p.a.activity.toLowerCase()} is ${p.a.basis}, ${p.b.activity.toLowerCase()} is ${p.b.basis}. No factor is stored, so the pair stays blocked.`, basis: null, source: 'benchmark pairs' };
  }
  return null;
}
