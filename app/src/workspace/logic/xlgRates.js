// Row 15 windows F140-F143 (XLG-207..230): the profile library as the windows see it. Pure; the demo library of rateDemo.js plus what the
// planner did, kept on the project with api.setExt('F140', ...): { confirmed: { [line key]: type }, accepted: [check id], remarks: [...],
// imports: [{ vessel, made, from, curves }] } (replayed in order through importActuals, so a frozen version is never edited).
import { demoLibrary, kestrelSeries, L314_DAYS, HERON } from '../../analysis/xlg/rateDemo.js';
import { importActuals, seriesCurve, learning } from '../../analysis/xlg/rateProfile.js';

export const F140_EMPTY = { confirmed: {}, accepted: [], remarks: [], imports: [] };
export const rates140 = (api) => ({ ...F140_EMPTY, ...(api.ext('F140') || {}) });

export function libraryOf(ext) {
  let lib = demoLibrary();
  for (const im of ext.imports || []) lib = importActuals(lib, im.vessel, im).lib;
  return lib;
}

/** the actuals import of the demo: the L3-14 report days of PLB Heron (live v2, updated in place) or the Kestrel days (frozen v3 -> v4);
 *  null for a vessel the demo holds no report days for */
export function demoImport(vessel, made) {
  if (vessel === 'VSL-PLV-02') {
    const c = seriesCurve(kestrelSeries(), { filter: 'full' }), l = learning(kestrelSeries());
    return { vessel, made, from: 'DPR series re-read', curves: [{ id: 'R-K02', activity: 'Pipelay', basis: 'calendar day', unit: 'jts/day', normalisers: 'full days only', n: c.n, p10: c.p10, p50: c.p50, p90: c.p90, cv: c.cv, learn: l.factor, trace: 'DPR series · ' + c.n + ' rows' }] };
  }
  if (vessel !== 'VSL-PLV-03') return null;
  const c = seriesCurve(L314_DAYS, { filter: 'full' });
  return { vessel, made, from: 'L3-14 DPR-148..157', curves: [{ id: 'R-H12', activity: 'Pipelay', basis: 'calendar day', unit: 'jts/day', normalisers: 'L3-14 full days', n: c.n, p10: c.p10, p50: c.p50, p90: c.p90, cv: c.cv, learn: HERON.learn, trace: 'T2 · Pipe Lay Perf · ' + c.n + ' rows' }] };
}
