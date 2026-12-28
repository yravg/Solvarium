// Assignment demand for the XER importer. Lives under io/ so xer.js does not import workspace/.

export interface AssignmentRow {
  rsrc?: string | null;
  unitsPerDay?: number | string | null;
  actual?: number | string | null;
}

export interface DerivedDemand {
  req: Record<string, number>;
  reqRaw: Record<string, number> | null;
  actQty: Record<string, number> | null;
  frac: number;
}

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Engine demand from assignment rows. Same rounding the XER import used when it summed target_qty_per_hr into a.req. */
export function deriveDemand(asg?: ReadonlyArray<AssignmentRow> | null): DerivedDemand {
  const req: Record<string, number> = {}, reqRaw: Record<string, number> = {};
  let frac = 0;
  for (const g of asg || []) {
    if (!g.rsrc) continue;
    const u = num(g.unitsPerDay);
    if (!(u > 0)) continue;
    req[g.rsrc] = (req[g.rsrc] || 0) + u;
  }
  for (const k of Object.keys(req)) {
    const raw = +req[k].toFixed(6), u = Math.max(1, Math.round(raw));
    if (Math.abs(raw - u) > 1e-6) { reqRaw[k] = raw; frac++; }
    req[k] = u;
  }
  const actQty: Record<string, number> = {};
  for (const g of asg || []) {
    if (!g.rsrc || !(num(g.actual) > 0)) continue;
    actQty[g.rsrc] = +((actQty[g.rsrc] || 0) + num(g.actual)).toFixed(6);
  }
  return { req, reqRaw: Object.keys(reqRaw).length ? reqRaw : null, actQty: Object.keys(actQty).length ? actQty : null, frac };
}
