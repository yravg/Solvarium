// Saturate cap rule (ALICE AS-04): every resource rises to the sum of what the activities ask for,
// except locked ids, which keep the cap they already have. An id that is not a resource is a warning.

/** names of locked ids that are resources, in the order given. */
export function lockedNames(resources, locked) {
  const ids = new Map((resources || []).map(r => [r.id, r.name || r.id]));
  return (Array.isArray(locked) ? locked : []).filter(id => ids.has(id)).map(id => ids.get(id));
}

/**
 * prior: caps already chosen (resource id -> count), applied before the raise, same as whatIf.
 * -> { caps, warnings, noop }  caps only holds resources Saturate changes.
 */
export function saturateCaps(resources, activities, locked, prior = {}) {
  const ids = new Set(resources.map(r => r.id));
  const warnings = [];
  const keep = new Set();
  for (const id of Array.isArray(locked) ? locked : []) {
    if (!ids.has(id)) warnings.push(`no resource ${id}`);
    else keep.add(id);
  }
  const caps = {};
  for (const r of resources) {
    if (keep.has(r.id)) continue;
    const demand = activities.reduce((s, a) => s + ((a.req || {})[r.id] || 0), 0);
    caps[r.id] = Math.max(prior[r.id] ?? r.cap, demand);
  }
  return { caps, warnings, noop: resources.length > 0 && resources.every(r => keep.has(r.id)) };
}
