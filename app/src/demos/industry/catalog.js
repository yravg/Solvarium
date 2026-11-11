// The industry demo shelf (Projects > Demos): the specs and the file names, light enough for the Demos screen; the builder and the .sprj
// writer load on a click (index.js, browser.js).
import tower from './specs/tower.js';
import bridge from './specs/bridge.js';
import offshore from './specs/offshore.js';
import refinery from './specs/refinery.js';
import solar from './specs/solar.js';
import pipeline from './specs/pipeline.js';
import mining from './specs/mining.js';
import hospital from './specs/hospital.js';

export const INDUSTRY_SPECS = [tower, bridge, offshore, refinery, solar, pipeline, mining, hospital];
/** the Spider sample the writer keeps every block it does not model from (served with the app; it carries the RBS and the performance tables) */
export const DEMO_TEMPLATE = { folder: 'spider', name: '1km_road_CPM.005.sprj' };
/** the sample the calendar exceptions table is taken from (the 1km road files have none) */
export const DEMO_DONOR = { folder: 'spider', name: 'Building.001.sprj' };
export const SCENARIOS = ['base', 'opt', 'exp', 'pes'];

export const industryFileName = (spec, version, scenario = 'base') => `${spec.file}${scenario === 'base' ? '' : '_' + scenario}.00${version}.sprj`;
export const industryFiles = (spec) => SCENARIOS.flatMap((scenario) => [1, 2, 3, 4, 5].map((version) => ({ name: industryFileName(spec, version, scenario), version, scenario })));

export function parseIndustryFile(name) {
  const m = /^(.+?)(?:_(opt|exp|pes))?\.00([1-5])\.sprj$/.exec(String(name || ''));
  const spec = m && INDUSTRY_SPECS.find((s) => s.file === m[1]);
  return spec ? { spec, version: Number(m[3]), scenario: m[2] || 'base' } : null;
}
