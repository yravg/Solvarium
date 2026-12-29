// Default units when an assignment amount is left empty (ALICE R-13, G38).
// The field name is def_qty_per_hr, the one P6 import already reads (xer.js rsrcCap, p6xml DefaultUnitsPerTime).
// ASSUMED: on this day grid that value is units per day, which is how the importer already uses it as the
// resource's unit rate. A typed amount always wins. whole rounds only a default (not a typed number) to a
// whole unit of at least 1, because the day-grid assignment stores whole units. No positive default leaves
// the amount empty; the assign button with no amount field still uses 1, which is today's behaviour.

export interface AssignDefaultResource {
  def_qty_per_hr?: number | string | null;
}

export interface UnitsForAssignOptions {
  whole?: boolean;
}

/** Positive def_qty_per_hr, or null when the resource has no default. */
export function defaultUnits(resource: AssignDefaultResource | null | undefined): number | null {
  const n = resource && +(resource.def_qty_per_hr as number | string);
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

/** Amount to write. '' or null uses the default. A typed positive number is kept as typed. -> number or null. */
export function unitsForAssign(
  resource: AssignDefaultResource | null | undefined,
  raw: string | number | null | undefined,
  { whole = false }: UnitsForAssignOptions = {},
): number | null {
  const s = raw == null ? '' : String(raw).trim();
  if (s === '') {
    const d = defaultUnits(resource);
    if (d == null) return null;
    return whole ? Math.max(1, Math.round(d)) : d;
  }
  const n = +s;
  return Number.isFinite(n) && n > 0 ? n : null;
}
