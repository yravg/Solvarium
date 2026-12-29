// Project-level Spider quantities on the Spider minute CPM (profile 'spider'), beside timeCpm.js (nothing here changes a date).
import { parseSpiderJSON } from '../../io/spider.js';
import {
  requireAnalysisWasm,
  wasmParitySpiderCostRollup,
  wasmParitySpiderProjectDuration,
} from '../../engine/analysisWasmBridge.ts';

export interface SpiderWorkCalendarLike {
  starts: ArrayLike<number>;
  ends: ArrayLike<number>;
  idx: (t: number) => number;
}

export interface SpiderProjectNet {
  tasks: Array<{ cal: string; [key: string]: unknown }>;
  cals: Record<string, SpiderWorkCalendarLike>;
}

export interface SpiderProjectDates {
  ES: Array<number | null | undefined>;
  EF: Array<number | null | undefined>;
  LF: Array<number | null | undefined>;
}

export interface SpiderCostRollupResult {
  sum: number;
  exported: number | null;
  match: boolean;
}

export function spiderProjectDuration(net: SpiderProjectNet, res: Pick<SpiderProjectDates, 'ES' | 'EF'>): number {
  const n = net.tasks.length;
  if (n === 0) return 0;
  const calMap = new Map<string, number>();
  const calKeys: string[] = [];
  const taskCal = new Uint32Array(n);
  const esArr = new Float64Array(n);
  const efArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ck = net.tasks[i].cal;
    let cid = calMap.get(ck);
    if (cid === undefined) { cid = calKeys.length; calMap.set(ck, cid); calKeys.push(ck); }
    taskCal[i] = cid;
    esArr[i] = res.ES[i] ?? NaN;
    efArr[i] = res.EF[i] ?? NaN;
  }
  const calOff = new Uint32Array(calKeys.length + 1);
  let totalSegs = 0;
  for (let c = 0; c < calKeys.length; c++) {
    const wc = net.cals[calKeys[c]];
    totalSegs += wc ? wc.starts.length : 0;
    calOff[c + 1] = totalSegs;
  }
  const calStarts = new Float64Array(totalSegs);
  const calEnds = new Float64Array(totalSegs);
  for (let c = 0; c < calKeys.length; c++) {
    const wc = net.cals[calKeys[c]];
    if (!wc) continue;
    const off = calOff[c];
    for (let k = 0; k < wc.starts.length; k++) { calStarts[off + k] = wc.starts[k]; calEnds[off + k] = wc.ends[k]; }
  }
  return requireAnalysisWasm('spiderProjectDuration', wasmParitySpiderProjectDuration(taskCal, esArr, efArr, calOff, calStarts, calEnds), 0);
}

export function spiderFinishFloat(net: SpiderProjectNet, res: Pick<SpiderProjectDates, 'EF' | 'LF'>): Array<number | null> {
  return net.tasks.map((t, i) => {
    if (res.LF[i] == null || res.EF[i] == null) return null;
    const c = net.cals[t.cal];
    return c.idx(res.LF[i]!) - c.idx(res.EF[i]!);
  });
}

export function spiderCostRollup(input: unknown): SpiderCostRollupResult {
  const sp = (parseSpiderJSON(input) || {}) as { obsCont?: Array<{ CostPlan?: string | number | null }>; assignsCosts?: Array<{ Plan?: string | number }> };
  const obs = (sp.obsCont && sp.obsCont[0]) || {};
  const raw = obs.CostPlan != null && obs.CostPlan !== '' ? parseFloat(String(obs.CostPlan)) : null;
  const exported = raw != null && Number.isFinite(raw) ? raw : null;
  const ac = sp.assignsCosts || [];
  const plans = Float64Array.from(ac, (r) => { const v = parseFloat(String(r.Plan)); return Number.isFinite(v) ? v : NaN; });
  const w = requireAnalysisWasm('spiderCostRollup', wasmParitySpiderCostRollup(plans, exported == null ? NaN : exported), new Float64Array([0, 0]));
  return { sum: w[0], exported, match: w[1] !== 0 };
}
