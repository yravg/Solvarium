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
export const DEMO_TEMPLATE = { folder: 'spider', name: '1km_road_CPM.005.sprj' };
export const DEMO_DONOR = { folder: 'spider', name: 'Building.001.sprj' };
export const SCENARIOS = ['base', 'opt', 'exp', 'pes'];

export const industryFileName = (spec, version, scenario = 'base', ext = 'json') => `${spec.file}${scenario === 'base' ? '' : '_' + scenario}.00${version}.${ext}`;
export const industryFiles = (spec, ext = 'json') => SCENARIOS.flatMap((scenario) => [1, 2, 3, 4, 5].map((version) => ({ name: industryFileName(spec, version, scenario, ext), version, scenario })));

export function parseIndustryFile(name) {
  const m = /^(.+?)(?:_(opt|exp|pes))?\.00([1-5])\.(sprj|json)$/.exec(String(name || ''));
  const spec = m && INDUSTRY_SPECS.find((s) => s.file === m[1]);
  return spec ? { spec, version: Number(m[3]), scenario: m[2] || 'base', ext: m[4] } : null;
}
