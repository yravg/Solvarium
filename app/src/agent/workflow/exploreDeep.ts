import { requireAgentWasm, wasmAgentExploreDeep } from '../../engine/agentWasmBridge.ts';

export const LAB = '_LAB';
export const NOMINAL = 2, MAX_CREW = 4, CONGESTION = 0.08, MIN_DUR = 3;
export const GANG_RATE_DAY = 750;

export const crewDur = (d: any, k: any): number =>
  requireAgentWasm('crewDur', wasmAgentExploreDeep<number>({ fn: 'crew_dur', d: Number(d), k: Number(k) }));

export const crewable = (a: any): boolean =>
  requireAgentWasm('crewable', wasmAgentExploreDeep<boolean>({ fn: 'crewable', a }));

export function addGangs(p: any, { limit = null, rate = 0, bound = () => false }: any = {}) {
  const boundIds = [...new Set<string>((p.activities || []).flatMap((a: any) => Object.keys(a.req || {})))].filter(bound);
  return requireAgentWasm('addGangs', wasmAgentExploreDeep<any>({ fn: 'add_gangs', project: p, limit, rate, bound: boundIds }));
}

export function withCrews(p: any, crews: any) {
  if (!p.explore || !p.explore.orig || !crews || !Object.keys(crews).length) return p;
  return requireAgentWasm('withCrews', wasmAgentExploreDeep<any>({ fn: 'with_crews', project: p, crews }));
}

export const crewUsage = (res: any): number[] =>
  requireAgentWasm('crewUsage', wasmAgentExploreDeep<number[]>({ fn: 'crew_usage', res: { usage: { [LAB]: Array.from(res?.usage?.[LAB] || []) }, makespan: res?.makespan } }));

export const peakCrews = (res: any): number =>
  requireAgentWasm('peakCrews', wasmAgentExploreDeep<number>({ fn: 'peak_crews', res: { usage: { [LAB]: Array.from(res?.usage?.[LAB] || []) }, makespan: res?.makespan } }));

export function crewHist(res: any, n = 12, span = res.makespan): number[] {
  return requireAgentWasm(
    'crewHist',
    wasmAgentExploreDeep<number[]>({ fn: 'crew_hist', res: { usage: { [LAB]: Array.from(res?.usage?.[LAB] || []) }, makespan: res?.makespan }, n, span }),
  );
}
