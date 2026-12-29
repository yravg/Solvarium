// CPA-043 (docs/plans/community-plugins-agent.prd.md 7): WebMCP. The open tab registers the CPA tools and the sol_* MCP tools (read and
// propose; plugins/mcp.js holds that no write, install, commit or deploy tool exists) with a browser agent through navigator.modelContext
// (or document.modelContext). Behind a switch, default off (Settings > Agent access); a browser without WebMCP registers nothing.
// DSH-033: the dashboard tools too (dashboard_<tool>), on the open project's ext.DASH, the env the bridge's solv.dashboard.* tools build:
// propose or explain only, the app applies a proposal on Accept in its own chat.
//   registerWebMcp(app, { env, on }) -> { ok: true, tools, unregister } | { ok: false, reason: 'off' | 'unsupported' }
import { createMcp, mcpCaller } from './mcp.ts';
import { CPA_TOOLS, cpaRegistry } from '../cpa/registry.ts';
import { cpaEnv, cpaFragnet } from '../cpa/fragnet.ts';
import { cpaProgress } from '../cpa/progress.ts';
import { cpaHelp } from '../cpa/help.js';
import { DASH_TOOLS } from '../agent/intents.ts';
import { runDashTool } from '../dashboard/tools.js';
import { normalizeDashArgs } from '../agent/dashChat.ts';

export type RegisterWebMcpResult =
  | { ok: true; tools: string[]; unregister: () => void }
  | { ok: false; reason: 'off' | 'unsupported' };

export const WEBMCP_PREF = 'solvarium.webmcp';

export function webMcpTarget(env: any = globalThis): any {
  const mc = (env.navigator && env.navigator.modelContext) || (env.document && env.document.modelContext);
  return mc && typeof mc.registerTool === 'function' ? mc : null;
}

const prefOn = (env: any): boolean => { try { return env.localStorage.getItem(WEBMCP_PREF) === '1'; } catch { return false; } };
const reply = (data: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });

export function registerWebMcp(app: any, { env = globalThis, on }: { env?: any; on?: boolean } = {}): RegisterWebMcpResult {
  if (!(on ?? prefOn(env))) return { ok: false, reason: 'off' };
  const mc = webMcpTarget(env);
  if (!mc) return { ok: false, reason: 'unsupported' };
  const envOf = () => cpaEnv(app.project, app.E, { startDate: app.state.startDate });
  const RUN: Record<string, (a: any) => any> = { cpa_fragnet: (a) => cpaFragnet(a, envOf()), cpa_progress: (a) => cpaProgress(a, envOf()), cpa_help: (a) => cpaHelp(a), cpa_registry: () => cpaRegistry() };
  const cpa = CPA_TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.input, required: t.required, additionalProperties: false }, execute: async (a: any) => reply(RUN[t.name](a || {})) }));
  const dashRun = (t: string, a: any) => {
    const p = app.project, schedule = app.E.solveCPM(p), env = { project: p, schedule, ctx: { startIso: app.state.startDate, priced: app.gtCostPlan(p, schedule) } };
    return runDashTool(t, (p.ext && p.ext.DASH) || null, normalizeDashArgs(p, t, a)?.args, env);
  };
  const dash = DASH_TOOLS.map((t: string) => ({ name: 'dashboard_' + t, description: 'Dashboard: ' + t.replace(/_/g, ' ') + ' on the open project (a proposal or an explanation; nothing is applied).',
    inputSchema: { type: 'object', description: 'The tool arguments as the in-app agent gives them; checked by normalizeDashArgs' }, execute: async (a: any) => reply(dashRun(t, a || {})) }));
  const srv = createMcp({ call: mcpCaller(app, { name: 'webmcp' }), name: 'webmcp' });
  let n = 0;
  const sol = srv.tools().map((t: any) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: async (a: any) => {
    const r = await srv.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: t.name, arguments: a || {} } });
    return r.error ? { content: [{ type: 'text', text: r.error.message }], isError: true } : r.result;
  } }));
  const regs = [...cpa, ...dash, ...sol].map((t) => ({ t, r: mc.registerTool(t) }));
  return {
    ok: true, tools: regs.map((x) => x.t.name),
    unregister: () => regs.forEach(({ t, r }) => (r && typeof r.unregister === 'function' ? r.unregister() : mc.unregisterTool && mc.unregisterTool(t.name))),
  };
}
