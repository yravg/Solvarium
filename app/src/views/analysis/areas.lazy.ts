// T-08-11: the analysis screens (Assurance, Forensics, Risk, Time-Cost, Reports, Projects sub-screens) as one chunk per area,
// fetched when a screen of the area is first shown. perf.config.mjs picks this file or areas.eager.ts (same exports).
import type { ComponentType } from 'react';
import { preloadAnalysisWasm } from '../../engine/analysisWasmBridge.ts';

export type AreaScreenTable = Record<string, ComponentType<any>>;
type AreaLoader = () => Promise<{ default: AreaScreenTable }>;

export const REGISTRY: Record<string, AreaScreenTable> = {};
const IMPORTS: Record<string, AreaLoader> = {
  parity: () => import('./parity/index.ts'), quality: () => import('./quality/index.ts'), forensics: () => import('./forensics/index.ts'),
  timecost: async () => {
    const [module] = await Promise.all([import('./timecost/index.ts'), preloadAnalysisWasm()]);
    return module;
  },
  risk: () => import('./risk/index.ts'), reports: () => import('./reports/index.ts'), projects: () => import('./projects/index.ts'),
};
const pending: Record<string, Promise<AreaScreenTable>> = {};
export function loadArea(area: string): Promise<AreaScreenTable | null> {
  if (REGISTRY[area] || !IMPORTS[area]) return Promise.resolve(REGISTRY[area] || null);
  return pending[area] || (pending[area] = IMPORTS[area]().then((m) => (REGISTRY[area] = m.default), (e: unknown) => { delete pending[area]; throw e; }));
}
export const loadAllAreas = (): Promise<Record<string, AreaScreenTable>> => Promise.all(Object.keys(IMPORTS).map(loadArea)).then(() => REGISTRY);
