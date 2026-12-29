// PLG-051 (PRD 6.14): the Solvarium MCP server, pure. JSON-RPC 2.0 over one POST per message (MCP streamable HTTP without the stream): the tools
// are generated from the sol.* schema (plugins/schema.js mcpTools: reads, engine runs, propose) plus the agent tools of installed extensions
// (PLG-052). A call goes to `call(method, args)` (the tab relay or the headless org run, both behind plugins/guard.js), so the scope, tier,
// role and audit rules are the extension rules. There is no deploy, install or commit tool: the schema marks no write method `mcp`, and
// `assertNoWrite` holds that. A read-only connection lists and runs T0 tools only.
//
//   const srv = createMcp({ call, readOnly, extraTools, name })
//   await srv.handle(message) -> JSON-RPC response | null (notification)       srv.tools() -> the tool list this connection sees
//   mcpCaller(app, { name, readOnly, audit, role }) -> call(method, args): the guarded host on `app` as 'agent:<name>' (T1 at most; read-only: T0)
//   mcpRecord(name, readOnly) -> the guard record of a connection ({ key: 'mcp.<name>', manifest.scopes }: T0, plus T1 unless read-only)
import { METHODS, mcpTools } from './schema.ts';
import { scopeTier } from './manifest.ts';
import { createHost } from './host.ts';
import { guardHost } from './guard.ts';
import { logAudit } from '../projects/auditLog.ts';

export interface McpToolDefinition {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, any>;
  outputSchema?: Record<string, any>;
  annotations?: Record<string, any>;
}

export interface CreateMcpOptions {
  call?: (method: string, args?: any[]) => Promise<any>;
  readOnly?: boolean;
  extraTools?: Array<Record<string, any>>;
  name?: string;
}

export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const PROTOCOL = PROTOCOLS[0];
const STRUCTURED = '2025-06-18';
const annForTier = (tier: string) => (tier === 'T0'
  ? { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  : tier === 'T1'
    ? { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
    : { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false });
export const SERVER_INFO = { name: 'solvarium', version: '1.0.0' };
const WRITE_WORDS = /deploy|install|uninstall|commit|transaction|delete|remove|write|set_?prop|export|download/i;
const toolName = (method: string) => 'sol_' + method.replace(/\./g, '_');
const METHOD_OF = new Map<string, string>(Object.entries(METHODS).filter(([, r]: [string, any]) => r.mcp).map(([k]) => [toolName(k), k]));
const tierOfMethod = (m: string | undefined): string => (m && METHODS[m]?.scope ? scopeTier(METHODS[m].scope) || 'T3' : 'T0');

/** the scopes a connection's guard record holds: every read scope of the MCP tools, and the propose / engine scopes unless read-only */
export function mcpRecord(name?: string, readOnly = false) {
  const scopes = [...new Set([...METHOD_OF.values()].map((m) => METHODS[m].scope).filter(Boolean).filter((s) => !readOnly || scopeTier(s) === 'T0'))];
  const key = 'mcp.' + String(name || 'agent').toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40);
  return { key, version: '1.0.0', enabled: true, manifest: { key, name: String(name || 'agent'), version: '1.0.0', scopes } };
}

/** the guarded host of one connection on an app (the open tab, or a stub app over a plan on the server). Audit rows carry actor agent:<name>. */
export function mcpCaller(app: any, { name = 'agent', readOnly = false, audit = null, role = null }: { name?: string; readOnly?: boolean; audit?: ((row: any) => void) | null; role?: string | null } = {}) {
  const rec = mcpRecord(name, readOnly), actor = 'agent:' + String(name).slice(0, 60);
  const host = createHost(app, rec, { confirm: async () => false, prompt: async () => '' });
  const sink = audit || ((row: any) => logAudit('extension', { subject: row.method, result: row.ok ? 'ok' : row.code, message: row.actor + ' ' + row.digest, actor: row.actor, by: row.by, ids: row.ids, digest: row.digest }));
  const g = guardHost(host, rec, { app, by: readOnly ? 'mcp-read' : actor, ...(role ? { role: () => role } : {}), audit: (row: any) => sink({ ...row, actor, by: actor }) });
  let n = 0;
  return (method: string, args?: any[]) => g.call({ v: 1, id: 'mcp' + (++n), method, args: args || [] });
}

/** a tool list must never offer a write: throws when one does (test:mcp, and the server at start) */
export function assertNoWrite<T extends { name: string }>(tools: T[]): T[] {
  const bad = tools.filter((t) => WRITE_WORDS.test(t.name) && !/^ext_/.test(t.name));
  if (bad.length) throw new Error('MCP tool list offers a write: ' + bad.map((t) => t.name).join(', '));
  return tools;
}

export function createMcp({ call, readOnly = false, extraTools = [], name = 'agent' }: CreateMcpOptions = {}) {
  const base = mcpTools().filter((t: any) => !readOnly || tierOfMethod(METHOD_OF.get(t.name)) === 'T0');
  // extension agent tools (PLG-052): { name: 'ext_<key>_<id>', description, tier, run(args) }; a read-only connection sees T0 ones only
  const ext = (extraTools || []).filter((t) => !readOnly || t.tier === 'T0');
  const list: McpToolDefinition[] = assertNoWrite([...base, ...ext.map((t) => ({
    name: t.name,
    title: t.title || String(t.description || t.name).slice(0, 72),
    description: t.description + ' (tier ' + t.tier + ')',
    inputSchema: t.inputSchema || { type: 'object', properties: {}, additionalProperties: true },
    outputSchema: t.outputSchema || { type: 'object' },
    annotations: t.annotations || annForTier(t.tier),
  }))]);
  let version = PROTOCOLS[0];
  const view = (t: McpToolDefinition) => (version >= STRUCTURED ? t : { name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations || {} });
  const ok = (id: any, result: any) => ({ jsonrpc: '2.0', id, result });
  const err = (id: any, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const text = (x: unknown): string => { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch { return String(x); } };

  async function runTool(params: any): Promise<{ error?: [number, string]; result?: any }> {
    const tool = params && params.name, args = (params && params.arguments) || {};
    if (typeof tool !== 'string' || !list.some((t) => t.name === tool)) return { error: [-32602, 'unknown tool ' + tool] };
    if (typeof args !== 'object' || Array.isArray(args)) return { error: [-32602, 'arguments is an object'] };
    const x = ext.find((t) => t.name === tool);
    let answer: any;
    if (x) answer = await x.run(args);
    else {
      const method = METHOD_OF.get(tool)!, row = METHODS[method];
      const extra = Object.keys(args).filter((k) => !row.args.some((a: any) => a.name === k));
      if (extra.length) return { error: [-32602, tool + ' has no argument ' + extra.join(', ')] };
      const pos = row.args.map((a: any) => args[a.name]);
      while (pos.length && pos[pos.length - 1] === undefined) pos.pop();
      answer = await call!(method, pos.map((v: any) => (v === undefined ? null : v)));
    }
    if (answer && answer.ok === false) return { result: { content: [{ type: 'text', text: (answer.error && answer.error.code ? answer.error.code + ': ' : '') + ((answer.error && answer.error.message) || 'refused') }], isError: true } };
    const data = answer && 'data' in answer ? answer.data : answer;
    return { result: { content: [{ type: 'text', text: text(data) }], structuredContent: data && typeof data === 'object' && !Array.isArray(data) ? data : { value: data }, isError: false } };
  }

  async function handle(msg: any): Promise<any> {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg && msg.id, -32600, 'not a JSON-RPC 2.0 request');
    const { id, method, params } = msg, note = id === undefined || id === null;
    if (method.startsWith('notifications/')) return null;
    if (note) return null; // a notification we do not know is ignored (JSON-RPC: no answer)
    try {
      if (method === 'initialize') {
        const want = params && params.protocolVersion;
        version = PROTOCOLS.includes(want) ? want : PROTOCOLS[0];
        return ok(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: 'Solvarium scheduling tools for ' + name + (readOnly ? ' (read-only connection)' : '') + '. A change is a proposal the planner accepts in the app; nothing here commits, installs or deploys.' });
      }
      if (method === 'ping') return ok(id, {});
      if (method === 'tools/list') return ok(id, { tools: list.map(view) });
      if (method === 'tools/call') { const r = await runTool(params); return r.error ? err(id, r.error[0], r.error[1]) : ok(id, r.result); }
      return err(id, -32601, 'method not found: ' + method);
    } catch (e: any) { return err(id, -32603, String((e && e.message) || e)); }
  }
  return { handle, tools: () => list, readOnly };
}
