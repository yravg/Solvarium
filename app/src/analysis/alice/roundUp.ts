// Round a generated duration up to 1, 5 or 10 working days (ALICE F-06, G38).
// Interval 1 is today's behaviour: the next whole day, with the same 1e-9 tolerance the rate and hours
// conversions already use. Any other number is 1. A non-positive duration stays 0; a failed formula's
// 1-day placeholder is applied by the caller, not here.

import { wasmAliceRoundUpDaysBatch } from '../../engine/analysisWasmBridge.ts';

export type RoundInterval = 1 | 5 | 10;

export function roundInterval(n: unknown): RoundInterval {
  const x = +(n as number | string);
  return x === 5 || x === 10 ? x : 1;
}

/** A positive day count rounded up to `interval` working days. */
export function roundUpDays(days: number, interval: unknown = 1): number {
  const step = roundInterval(interval);
  if (!(days > 0)) return 0;
  return Math.max(step, Math.ceil(days / step - 1e-9) * step);
}

export function roundUpDaysBatch(days: Float64Array | number[], interval: unknown = 1): Float64Array {
  const step = roundInterval(interval);
  const arr = days instanceof Float64Array ? days : Float64Array.from(days);
  const w = wasmAliceRoundUpDaysBatch(arr, step);
  if (w) return w;
  const out = new Float64Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = roundUpDays(arr[i], step);
  return out;
}
