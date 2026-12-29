// XLG-228..230 benchmark and tender from the profile (row 15, board 76). Pure; Rust twin solvarium-xlg rates.rs.
//
// monthRate(perProdH, prodHPerDay) -> jts / calendar day = rate per production h x production h per calendar day of the month (1 decimal)
// benchmark(pairs, factors) -> [{ a, b, state: 'same basis' | 'factor' | 'blocked', factor, status, converted, ratio }]
// tenderEstimate(t, months) -> { rows, joints, totalD, usdK, usdM, range: { lo, hi } }
// lessonsForTender(lessons) -> { applied: [id], rows: [...] }: a lesson changes a tender rate only in state 'applied'.
// askProfile(question, kb) -> { answer, basis, source } | null: fixed questions on the library, each answer states its basis and source.

import { r1 } from './rateProfile.ts';
import {
  wasmRateBenchmark,
  wasmRateTenderEstimate,
} from '../../engine/analysisWasmBridge.ts';

export interface BenchmarkSide {
  name: string;
  activity: string;
  value: number;
  basis: string;
  unit?: string;
}

export interface BenchmarkPair {
  a: BenchmarkSide;
  b: BenchmarkSide;
}

export interface BenchmarkFactor {
  from: string;
  to: string;
  activity: string;
  factor: number;
  status: string;
  source?: string;
}

export interface BenchmarkResultRow {
  a: BenchmarkSide;
  b: BenchmarkSide;
  state: 'same basis' | 'factor' | 'blocked';
  factor: number | null;
  status: string | null;
  converted: number | null;
  ratio: number | null;
}

export interface TenderInput {
  id?: string;
  jointM: number;
  perProdH: number;
  learn: number;
  firstN: number;
  startEndD: number;
  dayRateK: number;
  p50: number;
  lineAverages: number[];
  lines: Array<{ id: string; km: number; month: string }>;
}

export interface TenderLineRow {
  id: string;
  km: number;
  joints: number;
  month: string;
  prodHd: number;
  rate: number;
  layD: number;
  learnD: number;
  startEnd: number;
  totalD: number;
  usdK: number;
}

export interface TenderEstimateResult {
  rows: Array<TenderLineRow & Record<string, unknown>>;
  joints: number;
  totalD: number;
  usdK: number;
  usdM: number;
  range: { lo: number; hi: number };
}

export interface TenderLesson {
  id: string;
  state: string;
  [k: string]: unknown;
}

export interface AskProfileKb {
  profile?: string;
  heronProfile?: string;
  curves: unknown;
  factors?: BenchmarkFactor[];
  forecast?: {
    line: string;
    milestone: string;
    required: string;
    rows: Array<{ id: string; rate: number; basis: string | null; finish: string; milestone: string; margin: number; source: string }>;
  };
  pairs?: Array<BenchmarkResultRow | any>;
}

export const monthRate = (perProdH: number, prodHPerDay: number): number => r1(perProdH * prodHPerDay);

export function benchmark(pairs: BenchmarkPair[], factors: BenchmarkFactor[] = []): BenchmarkResultRow[] {
  if (pairs.length) {
    const aVals = new Float64Array(pairs.length);
    const bVals = new Float64Array(pairs.length);
    const sameBasis = new Uint8Array(pairs.length);
    const factorVals = new Float64Array(pairs.length);
    const matched: Array<BenchmarkFactor | undefined> = new Array(pairs.length);
    for (let i = 0; i < pairs.length; i++) {
      const { a, b } = pairs[i];
      aVals[i] = a.value; bVals[i] = b.value;
      const same = a.basis === b.basis;
      sameBasis[i] = same ? 1 : 0;
      if (!same) {
        const f = factors.find((x) => x.from === a.basis && x.to === b.basis && x.activity === a.activity && a.activity === b.activity);
        matched[i] = f;
        factorVals[i] = f ? f.factor : NaN;
      } else {
        factorVals[i] = NaN;
      }
    }
    const wr = wasmRateBenchmark(aVals, bVals, sameBasis, factorVals);
    if (wr) {
      const ST: Array<'same basis' | 'factor' | 'blocked'> = ['same basis', 'factor', 'blocked'];
      return pairs.map(({ a, b }, i) => {
        const o = i * 3, st = ST[wr[o]] ?? 'blocked', f = matched[i];
        return {
          a, b, state: st,
          factor: st === 'factor' && f ? f.factor : null,
          status: st === 'factor' && f ? f.status : null,
          converted: Number.isNaN(wr[o + 1]) ? null : wr[o + 1],
          ratio: Number.isNaN(wr[o + 2]) ? null : wr[o + 2],
        };
      });
    }
  }
  return pairs.map(({ a, b }) => {
    if (a.basis === b.basis) return { a, b, state: 'same basis', factor: null, status: null, converted: a.value, ratio: Math.floor(b.value / a.value * 100 + 0.5) / 100 };
    const f = factors.find((x) => x.from === a.basis && x.to === b.basis && x.activity === a.activity && a.activity === b.activity);
    if (!f) return { a, b, state: 'blocked', factor: null, status: null, converted: null, ratio: null };
    const converted = Math.floor(a.value * f.factor * 100 + 0.5) / 100;
    return { a, b, state: 'factor', factor: f.factor, status: f.status, converted, ratio: Math.floor(b.value / converted * 100 + 0.5) / 100 };
  });
}

export function tenderEstimate(t: TenderInput, months: Record<string, number>): TenderEstimateResult {
  if (t.lines.length) {
    const kms = new Float64Array(t.lines.length);
    const prodHds = new Float64Array(t.lines.length);
    for (let i = 0; i < t.lines.length; i++) {
      const l = t.lines[i], prodHd = months[l.month];
      if (!(prodHd > 0)) throw new Error(`${l.id}: no production hours for ${l.month}`);
      kms[i] = l.km; prodHds[i] = prodHd;
    }
    const wr = wasmRateTenderEstimate(
      t.jointM, t.perProdH, t.learn, t.firstN, t.startEndD, t.dayRateK, t.p50,
      Float64Array.from(t.lineAverages), kms, prodHds,
    );
    if (wr) {
      const rows = t.lines.map((l, i) => {
        const o = 6 + i * 6;
        return {
          id: l.id, km: l.km, joints: wr[o], month: l.month, prodHd: prodHds[i],
          rate: wr[o + 1], layD: wr[o + 2], learnD: wr[o + 3], startEnd: t.startEndD, totalD: wr[o + 4], usdK: wr[o + 5],
        };
      });
      return { rows, joints: wr[0], totalD: wr[1], usdK: wr[2], usdM: wr[3], range: { lo: wr[4], hi: wr[5] } };
    }
  }
  const learnD = t.firstN - t.firstN / t.learn;
  const built = t.lines.map((l) => {
    const prodHd = months[l.month];
    if (!(prodHd > 0)) throw new Error(`${l.id}: no production hours for ${l.month}`);
    const joints = Math.floor(l.km * 1000 / t.jointM + 0.5), rate = t.perProdH * prodHd, layD = joints / rate, totalD = layD + learnD + t.startEndD;
    return { row: { id: l.id, km: l.km, joints, month: l.month, prodHd, rate: r1(rate), layD: r1(layD), learnD: r1(learnD), startEnd: t.startEndD, totalD: r1(totalD), usdK: Math.floor(totalD * t.dayRateK + 0.5) }, raw: { layD, totalD } };
  });
  const lay = built.reduce((s, r) => s + r.raw.layD, 0), extra = built.length * (learnD + t.startEndD), tot = built.reduce((s, r) => s + r.raw.totalD, 0);
  const fast = Math.max(...t.lineAverages), slow = Math.min(...t.lineAverages);
  const rows = built.map((b) => b.row);
  return { rows, joints: rows.reduce((s, r) => s + r.joints, 0), totalD: r1(tot), usdK: Math.floor(tot * t.dayRateK + 0.5), usdM: r1(tot * t.dayRateK / 1000),
    range: { lo: r1(lay * t.p50 / fast + extra), hi: r1(lay * t.p50 / slow + extra) } };
}

export function lessonsForTender<T extends TenderLesson>(lessons: T[]): { applied: string[]; rows: Array<T & { changesTender: boolean }> } {
  return { applied: lessons.filter((l) => l.state === 'applied').map((l) => l.id), rows: lessons.map((l) => ({ ...l, changesTender: l.state === 'applied' })) };
}

export function askProfile(question: string, kb: AskProfileKb): { answer: string; basis: string | null; source: string } | null {
  const q = String(question || '').toLowerCase();
  const curves = (kb.curves || []) as Array<{ id: string; activity: string; normalisers?: string; p50: number | null; basis: string }>;
  if (q.includes('metrology')) {
    const m = curves.find((c) => c.normalisers === 'metrology spool')!, bf = curves.find((c) => c.normalisers === 'blind flange')!;
    const f = (kb.factors || []).find((x) => x.activity === m.activity);
    const direct = f && m.p50 != null ? Math.floor(m.p50 / f.factor + 0.5) : null;
    return { answer: `${m.p50} h per spool, ${m.basis} basis, against ${bf.p50} h for a blind-flange spool.` + (direct ? ` In direct hours that is about ${direct} h with the ${f!.status} ×${f!.factor}.` : ''), basis: m.basis, source: `${kb.profile}, ${m.id}` };
  }
  if (q.includes('finish') && kb.forecast && q.includes(kb.forecast.line.toLowerCase())) {
    const f = kb.forecast, r7 = f.rows.find((r) => r.id === 'rolling7')!, p50 = f.rows.find((r) => r.id === 'p50')!;
    return { answer: `At the rolling 7 of ${r7.rate} jts / day: ${r7.finish}, and ${f.milestone} on ${r7.milestone}, ${-r7.margin} d past the ${f.required} required date. On the profile P50 ${p50.rate}: ${p50.finish} and ${p50.milestone}.`,
      basis: r7.basis, source: `${kb.heronProfile} · ${r7.source}` };
  }
  if ((q.includes('against') || q.includes(' vs ')) && kb.pairs) {
    const p = (kb.pairs as BenchmarkResultRow[]).find((x) => q.includes(x.a.name.split(' ').pop()!.toLowerCase()) && q.includes(x.b.name.split(' ').pop()!.toLowerCase()));
    if (p && p.state === 'blocked') return { answer: `Not as they are: ${p.a.activity.toLowerCase()} is ${p.a.basis}, ${p.b.activity.toLowerCase()} is ${p.b.basis}. No factor is stored, so the pair stays blocked.`, basis: null, source: 'benchmark pairs' };
  }
  return null;
}
