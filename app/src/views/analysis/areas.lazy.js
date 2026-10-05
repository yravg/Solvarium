// T-08-11: the analysis screens (Assurance, Forensics, Risk, Time-Cost, Reports, Projects sub-screens) as one chunk per area,
// fetched when a screen of the area is first shown. perf.config.mjs picks this file or areas.eager.js (same exports).
//   REGISTRY[area]   the area's { key: Component } once loaded (undefined before)
//   loadArea(area)   promise of that table; loadAllAreas() loads every area (node tests render them all)
export const REGISTRY = {};
const IMPORTS = {
  parity: () => import('./parity/index.js'), quality: () => import('./quality/index.js'), forensics: () => import('./forensics/index.js'),
  timecost: () => import('./timecost/index.js'), risk: () => import('./risk/index.js'), reports: () => import('./reports/index.js'), projects: () => import('./projects/index.js'),
};
const pending = {};
export function loadArea(area) {
  if (REGISTRY[area] || !IMPORTS[area]) return Promise.resolve(REGISTRY[area] || null);
  return pending[area] || (pending[area] = IMPORTS[area]().then(m => (REGISTRY[area] = m.default), (e) => { delete pending[area]; throw e; }));
}
export const loadAllAreas = () => Promise.all(Object.keys(IMPORTS).map(loadArea)).then(() => REGISTRY);
