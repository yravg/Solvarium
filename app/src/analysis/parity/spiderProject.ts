// Project-level Spider quantities on the Spider minute CPM (profile 'spider'), beside timeCpm.js (nothing here changes a date).
import { parseSpiderJSON } from '../../io/spider.js';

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

function bisectRight(a: ArrayLike<number>, x: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; }
  return lo;
}

export function spiderProjectDuration(net: SpiderProjectNet, res: Pick<SpiderProjectDates, 'ES' | 'EF'>): number {
  const segs: Array<[number, number]> = [];
  net.tasks.forEach((t, i) => {
    const es = res.ES[i], ef = res.EF[i];
    if (es == null || ef == null || !(ef > es)) return;
    const wc = net.cals[t.cal];
    for (let k = Math.max(0, bisectRight(wc.starts, es) - 1); k < wc.starts.length && wc.starts[k] < ef; k++) {
      const a = Math.max(wc.starts[k], es), b = Math.min(wc.ends[k], ef);
      if (b > a) segs.push([a, b]);
    }
  });
  segs.sort((p, q) => p[0] - q[0]);
  let tot = 0, cur: [number, number] | null = null;
  for (const [a, b] of segs) { if (!cur) cur = [a, b]; else if (a <= cur[1]) cur[1] = Math.max(cur[1], b); else { tot += cur[1] - cur[0]; cur = [a, b]; } }
  if (cur) tot += cur[1] - cur[0];
  return tot / 3600000;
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
  const sum = (sp.assignsCosts || []).reduce((s, r) => { const v = parseFloat(String(r.Plan)); return s + (Number.isFinite(v) ? v : 0); }, 0);
  const raw = obs.CostPlan != null && obs.CostPlan !== '' ? parseFloat(String(obs.CostPlan)) : null;
  const exported = raw != null && Number.isFinite(raw) ? raw : null;
  return { sum, exported, match: exported != null && Math.abs(sum - exported) <= Math.max(0.005, Math.abs(exported) * 1e-9) };
}
