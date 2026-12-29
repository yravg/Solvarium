// XLG-220..223 rates into the schedule and the risk model (row 15, board 74). Pure; previews only, the window writes nothing until Send.
// Rust twin solvarium-xlg rates.rs.
//
// rateToDuration({ km, jointM, rate: { value, basis: 'production h', unit }, u, cross?: { value, basis: 'calendar day' }, p10?, p90?
//   (calendar-day rates), held?: { value, basis: null, days } }) ->
//   { joints = round(km * 1000 / jointM), prodH = joints / rate, calH = prodH / u, days = calH / 24 (1 decimal), crossDays, agrees
//     (|days - crossDays| <= 2 % of days), p10Days, p90Days, held: { value, days, delta = days - held.days, fed: false }, steps: [...] }
//   The basis rule in the sheet: production h x (1 / u) = calendar time. A held rate without a basis is shown, never fed or compared.
//   Throws when the rate has no basis or the conversion has no u (basis mix refused).
// expandTemplate(text, template, line, { layDays }) -> { activities: [{ code, name, qty, rate, basis, days, logic, source }], total }
//   text: 'Lay <line> <km> km <od> in' (the line list must hold that line, km and OD); a crossing step repeats for every crossing of the line.
// p6Feed({ base, target, activity, days, wasDays, rate, basis, u, source }) -> { file, writes, baseUntouched }; target must differ from base.
// spiderFeed({ joints, dayRate }) -> { productivity = dayRate / 24 (2 decimals, the value Spider holds), volume, hours = volume /
//   productivity (1 decimal), days }
// airlFeed({ joints, dayRate, factor, firstN, u }) -> { units: 1, calendarH: 24, u, ramp (first N days), steady, days }: the learning ramp
//   moves the work inside the same total D = joints / dayRate: steady s = joints / (firstN / factor + D - firstN), ramp = s / factor.
// riskFeed({ joints, p10, p50, p90, rho, activities, weather: { on, u, uFree } }) -> { min, ml, max, shape, rho, pairs, event }
//   min from the P90 rate, ml from the P50, max from the P10. Weather sits inside u; with the weather event on, the durations are scaled by
//   u / uFree (weather-free utilisation) so weather is counted once.

import { r1, r2, convertRate } from './rateProfile.ts';
import {
  wasmRateAirlFeed,
  wasmRateRiskFeed,
  wasmRateSpiderFeed,
  wasmRateToDuration,
} from '../../engine/analysisWasmBridge.ts';

export interface RateSpec {
  value: number;
  basis?: string | null;
  unit?: string;
}

export interface HeldRateSpec {
  value: number;
  basis?: string | null;
  days: number;
}

export interface RateDurationStep {
  step: string;
  qty?: string;
  rate?: number;
  basis?: string | null;
  factor?: string;
  result?: number;
  unit?: string;
}

export interface LayTemplateStep {
  code: number | string;
  name: string;
  kind?: string;
  days?: number;
  logic?: string;
  source?: string;
}

export interface LayTemplate {
  codePrefix: string;
  steps: LayTemplateStep[];
}

export interface LayLineSpec {
  line: string;
  km: number;
  odIn: number;
  joints: number;
  crossings: Array<Record<string, unknown>>;
  [k: string]: unknown;
}

const roundInt = (x: number): number => Math.floor(x + 0.5);

const basisCodeOf = (b: string | null | undefined): number =>
  b === 'production h' ? 0 : b === 'calendar h' ? 1 : b === 'calendar day' ? 2 : 255;

export function rateToDuration({ km, jointM, rate, u, cross = null, p10 = null, p90 = null, held = null }: {
  km: number; jointM: number; rate: RateSpec; u: number; cross?: RateSpec | null; p10?: number | null; p90?: number | null; held?: HeldRateSpec | null;
}) {
  if (!(km > 0) || !(jointM > 0)) throw new Error('quantity needs km and the joint length');
  const convert = convertRate as unknown as (r: RateSpec, target: string, opts: { u: number }) => { value: number };
  const rb = basisCodeOf(rate.basis), cb = cross ? basisCodeOf(cross.basis) : 255;
  if (rb <= 2 && (!cross || cb <= 2) && (rb !== 0 || u > 0) && (!cross || cb !== 0 || u > 0)) {
    const wr = wasmRateToDuration(km, jointM, rate.value, rb, u, !!cross, cross ? cross.value : 0, cb, p10 ?? NaN, p90 ?? NaN, !!held, held ? held.days : 0);
    if (wr) {
      const joints = wr[0], prodH = wr[1], calH = wr[2], days = wr[3], perCalDay = wr[4];
      const crossDays = Number.isNaN(wr[5]) ? null : wr[5];
      const agrees = Number.isNaN(wr[6]) ? null : wr[6] !== 0;
      const p10Days = Number.isNaN(wr[7]) ? null : wr[7];
      const p90Days = Number.isNaN(wr[8]) ? null : wr[8];
      const steps: RateDurationStep[] = [
        { step: 'Quantity', qty: km + ' km', factor: '÷ ' + jointM + ' m', result: joints, unit: 'joints' },
        { step: 'Rate P50', rate: rate.value, basis: rate.basis, unit: rate.unit },
        { step: 'Production hours', basis: 'production h', factor: '÷ ' + rate.value, result: prodH, unit: 'prod h' },
        { step: 'Convert basis', basis: 'calendar h', factor: '÷ u ' + u, result: calH, unit: 'calendar h' },
        { step: 'Duration P50', basis: 'calendar day', factor: '÷ 24', result: days, unit: 'd' },
      ];
      return {
        joints, prodH, calH, days, perCalDay, crossDays, agrees, steps, p10Days, p90Days,
        held: held ? { value: held.value, basis: held.basis || null, days: held.days, delta: wr[9], fed: false } : null,
      };
    }
  }
  const joints = roundInt(km * 1000 / jointM);
  const perCal = convert(rate, 'calendar day', { u }); // throws on a missing basis or u
  const prodH = joints / rate.value, calH = prodH / u, days = r1(calH / 24) as number;
  const crossDays = cross ? (r1(joints / convert(cross, 'calendar day', { u }).value) as number) : null;
  const steps: RateDurationStep[] = [
    { step: 'Quantity', qty: km + ' km', factor: '÷ ' + jointM + ' m', result: joints, unit: 'joints' },
    { step: 'Rate P50', rate: rate.value, basis: rate.basis, unit: rate.unit },
    { step: 'Production hours', basis: 'production h', factor: '÷ ' + rate.value, result: roundInt(prodH), unit: 'prod h' },
    { step: 'Convert basis', basis: 'calendar h', factor: '÷ u ' + u, result: roundInt(calH), unit: 'calendar h' },
    { step: 'Duration P50', basis: 'calendar day', factor: '÷ 24', result: days, unit: 'd' },
  ];
  return {
    joints, prodH: roundInt(prodH), calH: roundInt(calH), days, perCalDay: r1(perCal.value) as number, crossDays,
    agrees: crossDays == null ? null : Math.abs(days - crossDays) <= days * 0.02,
    steps,
    p10Days: p10 ? (r1(joints / p10) as number) : null,
    p90Days: p90 ? (r1(joints / p90) as number) : null,
    held: held ? { value: held.value, basis: held.basis || null, days: held.days, delta: r1(days - held.days) as number, fed: false } : null,
  };
}

export function expandTemplate(text: string, template: LayTemplate, line: LayLineSpec | null | undefined, { layDays }: { layDays: number }) {
  const m = /^\s*lay\s+(\S+)\s+([\d.]+)\s*km\s+(\d+)\s*in\s*$/i.exec(String(text));
  if (!m) throw new Error('not a lay line: write "Lay <line> <km> km <OD> in"');
  if (!line || line.line !== m[1]) throw new Error('line not in the line list: ' + m[1]);
  if (+m[2] !== line.km) throw new Error(`${m[1]} is ${line.km} km in the line list, not ${m[2]}`);
  if (+m[3] !== line.odIn) throw new Error(`${m[1]} is ${line.odIn} in in the line list, not ${m[3]}`);
  const fill = (s: string, x: Record<string, unknown>): string => s.replace(/\{(\w+)\}/g, (_, k: string) => String(x[k] != null ? x[k] : line[k]));
  const acts: Array<{ code: string; name: string; qty: number; rate: number | null; basis: string; days: number; logic?: string; source?: string }> = [];
  for (const s of template.steps) {
    const items = s.kind === 'crossing' ? line.crossings : [{}];
    for (const [k, it] of items.entries()) {
      const code = +s.code + 10 * k, days = s.kind === 'lay' ? layDays : (s.days ?? 0);
      acts.push({
        code: template.codePrefix + code, name: fill(s.name, it), qty: s.kind === 'lay' ? line.joints : 1, rate: s.kind === 'crossing' ? (s.days ?? null) : null,
        basis: 'calendar day', days, logic: s.logic, source: s.source,
      });
    }
  }
  return { activities: acts, total: r1(acts.reduce((t, a) => t + a.days, 0)) as number };
}

export function p6Feed({ base, target, activity, days, wasDays, rate, basis, u, source }: {
  base: string; target: string; activity: string; days: number; wasDays: number; rate: number | string; basis: string; u: number; source: string;
}) {
  if (!target || target === base) throw new Error('P6 is written into a draft copy only, never into ' + base);
  return {
    file: `${target} (copy of ${base}, never ${base} itself)`, baseUntouched: true,
    writes: [{ field: 'Original duration', value: days + ' d', was: wasDays + ' d', activity }, { field: 'UDF Rate', value: rate }, { field: 'UDF Basis', value: basis + ' · u ' + u }, { field: 'UDF Source', value: source }],
  };
}

export function spiderFeed({ joints, dayRate }: { joints: number; dayRate: number }) {
  const wr = wasmRateSpiderFeed(joints, dayRate);
  if (wr) return { productivity: wr[0], volume: wr[1], hours: wr[2], days: wr[3] };
  const productivity = r2(dayRate / 24) as number, hours = r1(joints / productivity) as number;
  return { productivity, volume: joints, hours, days: r1(hours / 24) as number };
}

export function airlFeed({ joints, dayRate, factor, firstN, u }: { joints: number; dayRate: number; factor: number; firstN: number; u: number }) {
  if (!(factor >= 1)) throw new Error('a learning factor is 1 or more');
  const wr = wasmRateAirlFeed(joints, dayRate, factor, firstN);
  if (wr) return { units: 1, calendarH: 24, u, firstN, ramp: wr[0], steady: wr[1], days: wr[2] };
  const D = joints / dayRate, steady = joints / (firstN / factor + D - firstN);
  return { units: 1, calendarH: 24, u, firstN, ramp: r1(steady / factor) as number, steady: r1(steady) as number, days: r1(D) as number };
}

export function riskFeed({ joints, p10, p50, p90, rho, activities = [], weather = { on: false } }: {
  joints: number; p10: number; p50: number; p90: number; rho: number; activities?: string[]; weather?: { on?: boolean; u?: number; uFree?: number };
}) {
  const pairs: Array<[string, string, number]> = [];
  for (let i = 0; i < activities.length; i++) for (let j = i + 1; j < activities.length; j++) pairs.push([activities[i], activities[j], rho]);
  const wr = wasmRateRiskFeed(joints, p10, p50, p90, !!weather.on, weather.u || 1, weather.uFree || 1);
  if (wr) {
    return {
      min: wr[0], ml: wr[1], max: wr[2], shape: 'triangular', rho, pairs,
      event: weather.on ? { name: 'Hs > 2.5 m spell >= 2 d', p: 0.3, impact: [2, 4], uUsed: weather.uFree } : null,
    };
  }
  const k = weather.on ? (weather.u || 1) / (weather.uFree || 1) : 1;
  return {
    min: r1(joints / p90 * k) as number, ml: r1(joints / p50 * k) as number, max: r1(joints / p10 * k) as number, shape: 'triangular', rho, pairs,
    event: weather.on ? { name: 'Hs > 2.5 m spell >= 2 d', p: 0.3, impact: [2, 4], uUsed: weather.uFree } : null,
  };
}
