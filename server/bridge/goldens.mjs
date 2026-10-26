// Golden calls (BRG-8, BRG-9): the same calls through the core, the CLI and MCP must give the same answer; bridge.contract.json is made from them.
// "$P" is the project staged by the first call, "$S" the scenario set made by solv.scenario.generate. Deterministic: seeded runs, demo data only.
import { OFFSHORE_FACTORS, OFFSHORE_WEATHER } from './offshore.mjs';

export const GOLDEN = [
  ['solv.project.import', { dataset: 'offshore' }],
  ['solv.datasets.list', {}],
  ['solv.project.get', { project: '$P', limit: 3 }],
  ['solv.schedule.cpm', { project: '$P', criticalOnly: true }],
  ['solv.schedule.level', { project: '$P' }],
  ['solv.schedule.optimize', { project: '$P', iterations: 200, seed: 3 }],
  ['solv.schedule.drag', { project: '$P', limit: 3 }],
  ['solv.schedule.health', { project: '$P' }],
  ['solv.risk.montecarlo', { project: '$P', iterations: 200, seed: 5 }],
  ['solv.changeset.validate', { project: '$P', changes: [{ text: 'add 5 days to Hook-up and commissioning A' }] }],
  ['solv.changeset.preview', { project: '$P', label: 'HLV two weeks late', engine: 'airl', changes: [{ activity: 'HMOB', field: 'lag', related: 'START', op: 'add', value: 14 }] }],
  ['solv.chart.items', { project: '$P', maxItems: 5, milestonesOnly: true }],
  ['solv.project.call', { project: '$P', method: 'sol_cpm_critical' }],
  ['solv.scenario.generate', { project: '$P', name: 'Golden study', factors: OFFSHORE_FACTORS.slice(1, 3), weather: OFFSHORE_WEATHER }],
  ['solv.scenario.run', { set: '$S', ldRate: 150000 }],
  ['solv.scenario.rank', { set: '$S', ldRate: 150000 }],
];

const ID = /\b([psk])-[0-9a-f]{8}\b|\b(k)-[0-9a-f]{6}\b/g, TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
/** Ids, times and generated file names replaced so two runs compare equal. */
export function stable(v) {
  return JSON.parse(JSON.stringify(v, (k, x) => (typeof x !== 'string' ? x : TIME.test(x) ? '<time>' : k === 'path' || k === 'workspace' || k === 'inbox' ? '<path>' : k === 'file' ? x.replace(/-[0-9a-f]{6}\./, '-<id>.') : x.replace(ID, (m, a, b) => (a || b) + '-<id>'))));
}

/** Run the goldens through call(tool, args) -> result; returns [{ tool, args, result }] with $P / $S filled in. */
export async function runGoldens(call) {
  const ids = {}, out = [];
  for (const [tool, raw] of GOLDEN) {
    const args = JSON.parse(JSON.stringify(raw).replace(/"\$([PS])"/g, (m, k) => JSON.stringify(ids[k])));
    const result = await call(tool, args);
    if (tool === 'solv.project.import') ids.P = result.id;
    if (tool === 'solv.scenario.generate') ids.S = result.set;
    out.push({ tool, args, result });
  }
  return out;
}
