// Saturate cap rule (ALICE AS-04): every resource rises to the sum of what the activities ask for,
// except locked ids, which keep the cap they already have. An id that is not a resource is a warning.

import { wasmSaturateCaps } from '../engine/analysisWasmBridge.ts';

export interface SaturateResource {
  id: string;
  name?: string;
  cap: number;
}

export interface SaturateActivity {
  req?: Record<string, number>;
}

export interface SaturateResult {
  caps: Record<string, number>;
  warnings: string[];
  noop: boolean;
}

/** names of locked ids that are resources, in the order given. */
export function lockedNames(resources: any[] | null | undefined, locked: unknown): string[] {
  const ids = new Map((resources || []).map((r) => [r.id, r.name || r.id]));
  return (Array.isArray(locked) ? locked : []).filter((id) => ids.has(String(id))).map((id) => ids.get(String(id)) as string);
}

/**
 * prior: caps already chosen (resource id -> count), applied before the raise, same as whatIf.
 * -> { caps, warnings, noop }  caps only holds resources Saturate changes.
 */
export function saturateCaps(resources: any[], activities: any[], locked: unknown, prior: Record<string, any> = {}): SaturateResult {
  const ids = new Set(resources.map((r) => r.id));
  const warnings: string[] = [];
  const keep = new Set<string>();
  for (const id of Array.isArray(locked) ? locked : []) {
    const key = String(id);
    if (!ids.has(key)) warnings.push(`no resource ${key}`);
    else keep.add(key);
  }
  const caps: Record<string, number> = {};
  if (resources.length > 0 && activities.length >= 8) {
    const rIdx = new Map<string, number>(resources.map((r, i) => [r.id, i]));
    const resCap = Float64Array.from(resources, (r) => r.cap);
    const priorCap = Float64Array.from(resources, (r) => (prior[r.id] != null ? prior[r.id] : NaN));
    const isLocked = Uint8Array.from(resources, (r) => (keep.has(r.id) ? 1 : 0));
    const rr: number[] = [], rq: number[] = [];
    for (const a of activities) {
      if (!a.req) continue;
      for (const [id, q] of Object.entries(a.req)) {
        const idx = rIdx.get(id);
        if (idx !== undefined && q) { rr.push(idx); rq.push(Number(q) || 0); }
      }
    }
    const w = wasmSaturateCaps(resources.length, resCap, priorCap, isLocked, Uint32Array.from(rr), Float64Array.from(rq));
    if (w) {
      for (let i = 0; i < resources.length; i++) if (!Number.isNaN(w[i])) caps[resources[i].id] = w[i];
      return { caps, warnings, noop: resources.length > 0 && resources.every((r) => keep.has(r.id)) };
    }
  }
  for (const r of resources) {
    if (keep.has(r.id)) continue;
    const demand = activities.reduce((s, a) => s + ((a.req || {})[r.id] || 0), 0);
    caps[r.id] = Math.max(prior[r.id] ?? r.cap, demand);
  }
  return { caps, warnings, noop: resources.length > 0 && resources.every((r) => keep.has(r.id)) };
}
