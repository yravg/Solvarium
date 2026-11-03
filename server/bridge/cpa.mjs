// CPA tools on the bridge (docs/plans/community-plugins-agent.prd.md 7): solv.cpa.fragnet / progress / help / registry, for MCP and the CLI.
// Each calls the same core as the in-app agent and WebMCP (app/src/cpa/*), on a shipped dataset or a staged project, so every door answers
// the same. Read only: nothing is written, not even in the workspace.
import { cpaEnv, cpaFragnet } from '../../app/src/cpa/fragnet.js';
import { cpaProgress } from '../../app/src/cpa/progress.js';
import { cpaHelp } from '../../app/src/cpa/help.js';
import { cpaRegistry, CPA_TOOLS } from '../../app/src/cpa/registry.js';
import { E, obj, out, PROJECT, DATASETS, DEFAULT_START, load, ann } from './tools.mjs';
import { fail, APP, BRIDGE_VERSION } from './core.mjs';
import { dashTools } from './dash.mjs';

const SOURCE = { dataset: { type: 'string', enum: Object.keys(DATASETS), description: 'A dataset the bridge ships (solv.datasets.list)' }, project: PROJECT };
function envOf(a, ws) {
  if ((a.dataset == null) === (a.project == null)) fail('invalid_input', 'give exactly one of dataset or project');
  if (a.dataset) { const d = DATASETS[a.dataset]; return cpaEnv(d.build(), E, { startDate: d.startDate || DEFAULT_START }); }
  const { rec, p } = load(ws, a.project);
  return cpaEnv(p, E, { startDate: rec.startDate, rev: rec.name });
}
const pick = (a, keys) => Object.fromEntries(keys.filter(k => a[k] !== undefined).map(k => [k, a[k]]));
const spec = (name) => CPA_TOOLS.find(t => t.bridge === name);
const tool = (name, withSource, run) => {
  const t = spec(name);
  return { name, since: '1.2.0', title: t.title, description: t.description, annotations: ann.RO, input: obj({ ...(withSource ? SOURCE : {}), ...t.input }, t.required), output: out({}), run };
};

export const cpaTools = [
  tool('solv.cpa.fragnet', true, (a, { ws }) => cpaFragnet(pick(a, ['event', 'days', 'before', 'after']), envOf(a, ws))),
  tool('solv.cpa.progress', true, (a, { ws }) => cpaProgress(pick(a, ['csv', 'base64', 'name']), envOf(a, ws))),
  tool('solv.cpa.help', false, (a) => cpaHelp(a)),
  tool('solv.cpa.registry', false, () => cpaRegistry()),
];

/** server/bridge/registry.json: the CPA plugins, tools and doors, for agents that read files (solv registry --write; test:cpa checks it). */
// registry.json also lists the solv.dashboard.* doors (server/bridge/dash.mjs), so one file names every tool an agent can find
export const registryFile = () => ({ app: APP, bridgeVersion: BRIDGE_VERSION, ...cpaRegistry(), dashboard: dashTools.map(t => ({ name: t.name, title: t.title })) });
