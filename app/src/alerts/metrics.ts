// Alert metrics (ALR-001..004): cost, days and start-days-change of a scenario, kept as unrounded decimals; deltas are taken from the
// unrounded numbers and only the chip text is rounded. Pure: the engine module is passed in (engine.js stays untouched).

export interface AlertMetrics {
  cost: number;
  days: number;
  sdc: number;
  faith: number;
}

export interface DeltaChip {
  dir: 'up' | 'down';
  tone: 'bad' | 'good';
  text: string;
  value: number;
}

export function fingerprint(project: any): string {
  const acts = (project.activities || []).map((a: any) => [a.id, a.dur, a.status || '', (a.preds || []).map((p: any) => p.id + p.type + (p.lag || 0)).join(','),
    Object.entries(a.req || {}).map(([k, v]) => k + v).join(','), a.cstr ? a.cstr.type + a.cstr.day : '', a.cstr2 ? a.cstr2.type + a.cstr2.day : ''].join(':'));
  const res = (project.resources || []).map((r: any) => r.id + r.cap + (r.rate || 0));
  return hashText(acts.join('|') + '#' + res.join('|') + '#' + (project.dayCost || 0) + '#' + (project.dataDate | 0));
}
export function hashText(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '.' + s.length;
}

export const costModelOn = (project: any): boolean => (project.dayCost || 0) > 0 || (project.resources || []).some((r: any) => (r.rate || 0) > 0);

export const FAITH_TAU = 30;

export function baselineOf(E: any, project: any) {
  const order = E.makeOrder(project, 'LST');
  const res = E.airl(project, order);
  if (!res || !res.ok) throw new Error((res && res.error) || 'the schedule cannot be placed');
  return { order, S: res.S, ...measure(E, project, res, null, 0) };
}

export function measure(E: any, project: any, res: any, base: { S: Record<string, number> } | null | undefined, extraCost = 0): AlertMetrics {
  let sdc = 0, faith = 0;
  if (base) for (const a of project.activities) {
    const b = base.S[a.id];
    if (b == null || res.S[a.id] == null) continue;
    const d = Math.abs(res.S[a.id] - b);
    sdc += d; faith += d * Math.exp(-b / FAITH_TAU);
  }
  return { cost: E.computeCosts(project, res).total + extraCost, days: res.makespan, sdc, faith };
}

export function evaluate(E: any, project: any, order: any, base: { S: Record<string, number> } | null | undefined, extraCost = 0) {
  const res = E.airl(project, order);
  if (!res || !res.ok) return null;
  return { ...measure(E, project, res, base, extraCost), S: res.S as Record<string, number> };
}

export const placeOrder = (E: any, project: any, order: any) => { const res = E.airl(project, order), ok = !!(res && res.ok); return ok ? { ok, S: res.S, F: res.F, makespan: res.makespan, crit: E.airlCritical(project, res) } : { ok, error: res && res.error }; };

export const deltas = (a: { cost: number; days: number; sdc: number }, b: { cost: number; days: number; sdc: number }) => ({ cost: a.cost - b.cost, days: a.days - b.days, sdc: a.sdc - b.sdc });

export function chip(delta: number, fmt: (n: number) => string = (n) => String(n)): DeltaChip | null {
  const r = Math.round(delta);
  if (!Number.isFinite(delta) || r === 0) return null;
  return r > 0 ? { dir: 'up', tone: 'bad', text: '↑+' + fmt(r), value: r } : { dir: 'down', tone: 'good', text: '↓-' + fmt(-r), value: r };
}
const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const fmtInt = (n: number): string => group(Math.round(n));
export const fmtCost = (n: number, cur = '$'): string => cur + group(Math.round(n));
export function cardRows(m: { cost: number; days: number; sdc: number }, d?: { cost: number; days: number; sdc: number } | null, cur = '$') {
  return {
    cost: { text: fmtCost(m.cost, cur), chip: d ? chip(d.cost, group) : null },
    days: { text: fmtInt(m.days) + ' days', chip: d ? chip(d.days, group) : null },
    sdc: { text: fmtInt(m.sdc) + ' start-days-change', chip: d ? chip(d.sdc, group) : null },
  };
}
