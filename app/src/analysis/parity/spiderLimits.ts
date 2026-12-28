// Material and funding limits of a Spider v26 file: PROJSETSCHED MAT / TOTALCOST / COST = Y turn the material and cost rows of the file into the limits the levelling
// (spiderRsc.ts opts.limits) enforces. Evidence: probes MAT01..MAT05, COST01..COST04, COMBO01..COMBO02 of the probe pack (scripts/probe-parity.mjs, test-probe-matcost.mjs).
import { solveTimeCpm } from './timeCpm.js';

export interface SpiderLimitFlags {
  mat?: boolean;
  totalCost?: boolean;
  cost?: boolean;
}

export interface SpiderLimitSupply {
  code: string;
  time: number | undefined;
  amount: number;
}

export interface SpiderFileLimit {
  id: string;
  label: string;
  use: Record<string, number>;
  supplies: SpiderLimitSupply[];
  lead: Record<string, number>;
}

type AnyRecord = Record<string, any>;

export function spiderFileLimits(spj: AnyRecord | null | undefined, net: AnyRecord | null | undefined, flags: SpiderLimitFlags = {}): SpiderFileLimit[] | null {
  if (!spj || !net || !(flags.mat || flags.totalCost || flags.cost)) return null;
  const es = new Map<string, number>((solveTimeCpm({ ...net, _prep: undefined }) as { ES: number[] }).ES.map((v, i) => [net.tasks[i].code, v]));
  const hrs = new Map<string, number>(net.tasks.map((t: AnyRecord) => [t.code, t.dur * net.unit / 3600000]));
  const num = (v: unknown): number | null => (v === undefined || v === '' ? null : +(v as number | string));
  const nameOf = (list: AnyRecord[] | undefined, c: string): string => (list || []).find((x) => x.Code === c)?.Name || c;
  const build = (id: string, label: string, amounts: Iterable<[string, number, boolean?]>): SpiderFileLimit | null => {
    const lim: SpiderFileLimit = { id, label, use: {}, supplies: [], lead: {} };
    for (const [code, v, fixed] of amounts) {
      if (v > 0) { lim.use[code] = v; if (fixed) lim.lead[code] = 2000; }
      else if (v < 0) lim.supplies.push({ code, time: es.get(code), amount: -v });
    }
    return lim.supplies.length || Object.keys(lim.use).length ? lim : null;
  };
  const out: Array<SpiderFileLimit | null> = [];
  if (flags.mat) {
    const by = new Map<string, AnyRecord[]>();
    for (const r of (spj.activitiesMaterials || []) as AnyRecord[]) { if (!by.has(r.MatCode)) by.set(r.MatCode, []); by.get(r.MatCode)!.push(r); }
    for (const [m, rows] of by) {
      out.push(build(
        m,
        `Material "${nameOf(spj.materials, m)}" (Code: ${m})`,
        rows.map((r): [string, number, boolean] => [r.OperCode, num(r.Fix) ?? (num(r.Hour) != null ? num(r.Hour)! * (hrs.get(r.OperCode) || 0) : num(r.Plan) || 0), num(r.Fix) != null]),
      ));
    }
  }
  if (flags.totalCost || flags.cost) {
    const comps = new Map<string, Map<string, number>>();
    const add = (c: string, code: string, v: number): void => { if (!comps.has(c)) comps.set(c, new Map()); comps.get(c)!.set(code, (comps.get(c)!.get(code) || 0) + v); };
    for (const r of (spj.activitiesCosts || []) as AnyRecord[]) add(r.CostCode, r.OperCode, (num(r.Fix) ?? 0) + (num(r.Hour) ?? 0) * (hrs.get(r.OperCode) || 0));
    for (const rc of (spj.resourcesCosts || []) as AnyRecord[]) for (const a of (spj.assigns || []) as AnyRecord[]) if (a.ResCode === rc.ResCode) add(rc.CostCode, a.OperCode, (num(rc.Hour) ?? 0) * (hrs.get(a.OperCode) || 0) * (num(a.Number) || 1));
    if (flags.totalCost) {
      const tot = new Map<string, number>();
      for (const m of comps.values()) for (const [k, v] of m) tot.set(k, (tot.get(k) || 0) + v);
      out.push(build('TOTAL', 'Object "Total cost"', [...tot.entries()].map(([k, v]): [string, number] => [k, v])));
    }
    if (flags.cost) for (const [c, m] of comps) out.push(build(c, `Cost component "${nameOf(spj.costs, c)}" (Code: ${c})`, [...m.entries()].map(([k, v]): [string, number] => [k, v])));
  }
  const lims = out.filter((x): x is SpiderFileLimit => x !== null);
  return lims.length ? lims : null;
}
