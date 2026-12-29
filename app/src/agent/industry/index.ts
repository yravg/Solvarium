// Skedy industry packs (docs/roadmap/skedy-principal-planner.md, Phase B): the registry. Each pack is
// pure data in its own file (schema in docs/roadmap/skedy-principal-planner.md); this file only lists
// them and answers three questions. Pure: no React, no fetch, no I/O.
import offshore from './offshore-oil-gas.ts';
import building from './building.ts';
import road from './road.ts';
import bridge from './bridge.ts';
import rail from './rail.ts';
import powerPlant from './power-plant.ts';
import renewables from './renewables.ts';
import processPlant from './process-plant.ts';
import turnaround from './turnaround.ts';
import mining from './mining.ts';
import pipeline from './pipeline.ts';
import dataCentre from './data-centre.ts';

export const INDUSTRY_PACKS = [offshore, building, road, bridge, rail, powerPlant, renewables, processPlant, turnaround, mining, pipeline, dataCentre];
export { CONTRACTS, contractById } from './contracts.ts';
export { STANDARDS, standardById } from './standards.ts';

/** The pack by id, or null. */
export const packById = (id?: any) => (id ? INDUSTRY_PACKS.find(p => p.id === id) || null : null);

const hits = (re: RegExp, text: string) => (String(text).match(new RegExp(re.source, re.flags.replace('g', '') + 'g')) || []).length;

/** The pack whose `detect` matches a brief or project name most often; a tie or no match gives null. */
export function detectIndustry(text?: any) {
  const scored = INDUSTRY_PACKS.map(p => ({ id: p.id, n: hits(p.detect, text) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  return scored.length && (scored.length === 1 || scored[0].n > scored[1].n) ? scored[0].id : null;
}

/** What the schedule engine and the review need from a pack: { calendar, dcma, cadence }, or null. */
export function industryProfile(id?: any) {
  const p = packById(id);
  return p ? { calendar: p.calendar, dcma: p.dcma, cadence: p.cadence } : null;
}
