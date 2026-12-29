// Run fingerprint (F24): a short hash of what a run was given and what it drew. Same project
// version, seed, iteration count and inputs give the same fingerprint; any change gives another.
// The seeded random stream is makeRng in sample.ts (mulberry32).

import { wasmRiskFnv1aStr } from '../../engine/analysisWasmBridge.ts';

export interface RunFingerprintSource {
  seed?: unknown;
  iterations?: unknown;
  tracked?: unknown;
  finish?: unknown;
  cost?: unknown;
  firedBits?: unknown;
  hours?: { finish?: unknown };
}

// FNV-1a 32-bit over a string, as 8 hex digits.
export function fnv1a(str: string): string {
  if (str.length >= 256) {
    const w = wasmRiskFnv1aStr(str);
    if (w != null) return (w >>> 0).toString(16).padStart(8, '0');
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// res: a run() / simulate() result. Hashes the seed, iteration count and every sampled array.
export function runFingerprint(res: RunFingerprintSource): string {
  const parts: unknown[] = [res.seed, res.iterations, res.tracked, res.finish, res.cost, res.firedBits];
  if (res.hours) parts.push(res.hours.finish); // hour-resolution finishes (T-45-07), only when the run has them
  return fnv1a(JSON.stringify(parts));
}
