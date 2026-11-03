// CPA-043 (docs/plans/community-plugins-agent.prd.md 7): WebMCP. The open tab registers the CPA tools and the sol_* MCP tools (read and
// propose; plugins/mcp.js holds that no write, install, commit or deploy tool exists) with a browser agent through navigator.modelContext
// (or document.modelContext). Behind a switch, default off (Settings > Agent access); a browser without WebMCP registers nothing.
//   registerWebMcp(app, { env, on }) -> { ok: true, tools, unregister } | { ok: false, reason: 'off' | 'unsupported' }
import { createMcp, mcpCaller } from './mcp.js';
import { CPA_TOOLS, cpaRegistry } from '../cpa/registry.js';
import { cpaEnv, cpaFragnet } from '../cpa/fragnet.js';
import { cpaProgress } from '../cpa/progress.js';
import { cpaHelp } from '../cpa/help.js';

export const WEBMCP_PREF = 'solvarium.webmcp';

export function webMcpTarget(env = globalThis) {
  const mc = (env.navigator && env.navigator.modelContext) || (env.document && env.document.modelContext);
  return mc && typeof mc.registerTool === 'function' ? mc : null;
}

const prefOn = (env) => { try { return env.localStorage.getItem(WEBMCP_PREF) === '1'; } catch { return false; } };
const reply = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });

export function registerWebMcp(app, { env = globalThis, on } = {}) {
  if (!(on ?? prefOn(env))) return { ok: false, reason: 'off' };
  const mc = webMcpTarget(env);
  if (!mc) return { ok: false, reason: 'unsupported' };
  const envOf = () => cpaEnv(app.project, app.E, { startDate: app.state.startDate });
  const RUN = { cpa_fragnet: (a) => cpaFragnet(a, envOf()), cpa_progress: (a) => cpaProgress(a, envOf()), cpa_help: (a) => cpaHelp(a), cpa_registry: () => cpaRegistry() };
  const cpa = CPA_TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.input, required: t.required, additionalProperties: false }, execute: async (a) => reply(RUN[t.name](a || {})) }));
  const srv = createMcp({ call: mcpCaller(app, { name: 'webmcp' }), name: 'webmcp' });
  let n = 0;
  const sol = srv.tools().map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: async (a) => {
    const r = await srv.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: t.name, arguments: a || {} } });
    return r.error ? { content: [{ type: 'text', text: r.error.message }], isError: true } : r.result;
  } }));
  const regs = [...cpa, ...sol].map(t => ({ t, r: mc.registerTool(t) }));
  return {
    ok: true, tools: regs.map(x => x.t.name),
    unregister: () => regs.forEach(({ t, r }) => (r && typeof r.unregister === 'function' ? r.unregister() : mc.unregisterTool && mc.unregisterTool(t.name))),
  };
}
