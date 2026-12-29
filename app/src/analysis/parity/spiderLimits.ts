// Material and funding limits of a Spider v26 file: PROJSETSCHED MAT / TOTALCOST / COST = Y turn the material and cost rows of the file into the limits the levelling
// (spiderRsc.ts opts.limits) enforces. Evidence: probes MAT01..MAT05, COST01..COST04, COMBO01..COMBO02 of the probe pack (scripts/probe-parity.mjs, test-probe-matcost.mjs).
import { solveTimeCpm } from './timeCpm.js';
import {
  wasmParitySpiderCostLimitsAgg,
  wasmParitySpiderMatAmounts,
} from '../../engine/analysisWasmBridge.ts';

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
    const actMats = (spj.activitiesMaterials || []) as AnyRecord[];
    const taskIdx = new Map<string, number>(net.tasks.map((t: AnyRecord, i: number) => [t.code, i]));
    const taskHrsArr = Float64Array.from(net.tasks, (t: AnyRecord) => (t.dur * net.unit) / 3600000);
    let matVals: Float64Array | null = null;
    if (actMats.length > 0) {
      const rTask = new Uint32Array(actMats.length);
      const rHFix = new Uint8Array(actMats.length);
      const rFix = new Float64Array(actMats.length);
      const rHHr = new Uint8Array(actMats.length);
      const rHr = new Float64Array(actMats.length);
      const rPlan = new Float64Array(actMats.length);
      for (let i = 0; i < actMats.length; i++) {
        const r = actMats[i];
        rTask[i] = taskIdx.get(r.OperCode) ?? 0xffffffff;
        const fx = num(r.Fix);
        const hr = num(r.Hour);
        rHFix[i] = fx != null ? 1 : 0;
        rFix[i] = fx ?? 0;
        rHHr[i] = hr != null ? 1 : 0;
        rHr[i] = hr ?? 0;
        rPlan[i] = num(r.Plan) ?? 0;
      }
      matVals = wasmParitySpiderMatAmounts(rTask, rHFix, rFix, rHHr, rHr, rPlan, taskHrsArr);
    }
    const by = new Map<string, Array<{ r: AnyRecord; idx: number }>>();
    for (let i = 0; i < actMats.length; i++) {
      const r = actMats[i];
      if (!by.has(r.MatCode)) by.set(r.MatCode, []);
      by.get(r.MatCode)!.push({ r, idx: i });
    }
    for (const [m, rows] of by) {
      out.push(build(
        m,
        `Material "${nameOf(spj.materials, m)}" (Code: ${m})`,
        rows.map(({ r, idx }): [string, number, boolean] => [
          r.OperCode,
          matVals ? matVals[idx] : (num(r.Fix) ?? (num(r.Hour) != null ? num(r.Hour)! * (hrs.get(r.OperCode) || 0) : num(r.Plan) || 0)),
          num(r.Fix) != null,
        ]),
      ));
    }
  }
  if (flags.totalCost || flags.cost) {
    const acRows = (spj.activitiesCosts || []) as AnyRecord[];
    const rcRows = (spj.resourcesCosts || []) as AnyRecord[];
    const asgRows = (spj.assigns || []) as AnyRecord[];
    const taskIdx = new Map<string, number>(net.tasks.map((t: AnyRecord, i: number) => [t.code, i]));
    const compList: string[] = [];
    const compIdx = new Map<string, number>();
    const regComp = (c: string): number => {
      let id = compIdx.get(c);
      if (id === undefined) { id = compList.length; compIdx.set(c, id); compList.push(c); }
      return id;
    };
    for (const r of acRows) regComp(r.CostCode);
    for (const rc of rcRows) regComp(rc.CostCode);
    const resIdx = new Map<string, number>();
    const regRes = (c: string): number => {
      let id = resIdx.get(c);
      if (id === undefined) { id = resIdx.size; resIdx.set(c, id); }
      return id;
    };
    for (const rc of rcRows) regRes(rc.ResCode);
    for (const a of asgRows) regRes(a.ResCode);
    const taskHrsArr = Float64Array.from(net.tasks, (t: AnyRecord) => (t.dur * net.unit) / 3600000);
    const acComp = new Uint32Array(acRows.length), acTask = new Uint32Array(acRows.length);
    const acFix = new Float64Array(acRows.length), acHour = new Float64Array(acRows.length);
    for (let i = 0; i < acRows.length; i++) {
      acComp[i] = compIdx.get(acRows[i].CostCode) ?? 0xffffffff;
      acTask[i] = taskIdx.get(acRows[i].OperCode) ?? 0xffffffff;
      acFix[i] = num(acRows[i].Fix) ?? 0;
      acHour[i] = num(acRows[i].Hour) ?? 0;
    }
    const rcComp = new Uint32Array(rcRows.length), rcRes = new Uint32Array(rcRows.length), rcHour = new Float64Array(rcRows.length);
    for (let i = 0; i < rcRows.length; i++) {
      rcComp[i] = compIdx.get(rcRows[i].CostCode) ?? 0xffffffff;
      rcRes[i] = resIdx.get(rcRows[i].ResCode) ?? 0xffffffff;
      rcHour[i] = num(rcRows[i].Hour) ?? 0;
    }
    const asgRes = new Uint32Array(asgRows.length), asgTask = new Uint32Array(asgRows.length), asgNum = new Float64Array(asgRows.length);
    for (let i = 0; i < asgRows.length; i++) {
      asgRes[i] = resIdx.get(asgRows[i].ResCode) ?? 0xffffffff;
      asgTask[i] = taskIdx.get(asgRows[i].OperCode) ?? 0xffffffff;
      asgNum[i] = num(asgRows[i].Number) || 1;
    }
    const agg = compList.length > 0 && net.tasks.length > 0
      ? wasmParitySpiderCostLimitsAgg(net.tasks.length, compList.length, resIdx.size, taskHrsArr, acComp, acTask, acFix, acHour, rcComp, rcRes, rcHour, asgRes, asgTask, asgNum)
      : null;
    if (agg) {
      const nt = net.tasks.length;
      const totOff = compList.length * nt;
      if (flags.totalCost) {
        const entries: Array<[string, number]> = [];
        for (let t = 0; t < nt; t++) if (agg[totOff + t] !== 0) entries.push([net.tasks[t].code, agg[totOff + t]]);
        out.push(build('TOTAL', 'Object "Total cost"', entries));
      }
      if (flags.cost) {
        for (let c = 0; c < compList.length; c++) {
          const entries: Array<[string, number]> = [];
          const base = c * nt;
          for (let t = 0; t < nt; t++) if (agg[base + t] !== 0) entries.push([net.tasks[t].code, agg[base + t]]);
          out.push(build(compList[c], `Cost component "${nameOf(spj.costs, compList[c])}" (Code: ${compList[c]})`, entries));
        }
      }
    } else {
      const comps = new Map<string, Map<string, number>>();
      const add = (c: string, code: string, v: number): void => { if (!comps.has(c)) comps.set(c, new Map()); comps.get(c)!.set(code, (comps.get(c)!.get(code) || 0) + v); };
      for (const r of acRows) add(r.CostCode, r.OperCode, (num(r.Fix) ?? 0) + (num(r.Hour) ?? 0) * (hrs.get(r.OperCode) || 0));
      for (const rc of rcRows) for (const a of asgRows) if (a.ResCode === rc.ResCode) add(rc.CostCode, a.OperCode, (num(rc.Hour) ?? 0) * (hrs.get(a.OperCode) || 0) * (num(a.Number) || 1));
      if (flags.totalCost) {
        const tot = new Map<string, number>();
        for (const m of comps.values()) for (const [k, v] of m) tot.set(k, (tot.get(k) || 0) + v);
        out.push(build('TOTAL', 'Object "Total cost"', [...tot.entries()].map(([k, v]): [string, number] => [k, v])));
      }
      if (flags.cost) for (const [c, m] of comps) out.push(build(c, `Cost component "${nameOf(spj.costs, c)}" (Code: ${c})`, [...m.entries()].map(([k, v]): [string, number] => [k, v])));
    }
  }
  const lims = out.filter((x): x is SpiderFileLimit => x !== null);
  return lims.length ? lims : null;
}
