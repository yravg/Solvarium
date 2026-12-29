// Saturate cap rule (ALICE AS-04): every resource rises to the sum of what the activities ask for,
// except locked ids, which keep the cap they already have. An id that is not a resource is a warning.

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
  for (const r of resources) {
    if (keep.has(r.id)) continue;
    const demand = activities.reduce((s, a) => s + ((a.req || {})[r.id] || 0), 0);
    caps[r.id] = Math.max(prior[r.id] ?? r.cap, demand);
  }
  return { caps, warnings, noop: resources.length > 0 && resources.every((r) => keep.has(r.id)) };
}
