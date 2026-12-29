// PLG-051 (PRD 6.14): the tab side of the MCP relay (app/mcpserver.mjs). After the planner approves "let this agent use this tab" (F173), the tab
// long-polls /api/mcp/relay for that connection's calls, runs each through the guarded host of the connection (plugins/mcp.js mcpCaller: scopes,
// tier T1 at most, read-only T0, audit actor agent:<name>) and posts the answer with the extension agent tools it offers (PLG-052). The approval
// lives in memory only: a reload or Stop ends it. The F172 "agents / MCP" switch off refuses every call.
//   approveTab(app, { id, name, readOnly })   stopTab(id)   approvedTabs() -> [{ id, name, readOnly, calls }]   onRelay(fn) -> unsubscribe
import { mcpCaller } from './mcp.ts';
import { allows } from './policy.ts';
import { devicePolicy, onPolicy, loadPolicy } from './orgStore.ts';
import { extTools } from './agentTools.js';
import { bestEffort } from '../util/safe.ts';

export interface ApprovedTabInfo {
  id: string;
  name: string;
  readOnly: boolean;
  calls: number;
}

interface RelayConnection extends ApprovedTabInfo {
  app: any;
  call: (method: string, args?: any[]) => Promise<any>;
}

const conns = new Map<string, RelayConnection>(), subs = new Set<() => void>();
let policy: any = null, loop: Promise<void> | null = null, ctl: AbortController | null = null;
const emit = () => { for (const f of subs) { try { f(); } catch (e) { bestEffort('relay listener: a closed window')(e); } } };
onPolicy((p) => { policy = p; });

export const approvedTabs = (): ApprovedTabInfo[] => [...conns.values()].map(({ id, name, readOnly, calls }) => ({ id, name, readOnly, calls }));
export const onRelay = (fn: () => void): (() => void) => { subs.add(fn); return () => { subs.delete(fn); }; };

const toolsFor = (conn: RelayConnection) => extTools(conn.app).filter((t: any) => !conn.readOnly || t.tier === 'T0').map(({ name, description, tier, inputSchema }: any) => ({ name, description, tier, inputSchema }));

/** run one relayed call on this tab (exported for test:mcp) */
export async function runRelayed(c: Record<string, any>, call: (method: string, args?: any[]) => Promise<any>) {
  const pol = policy || devicePolicy();
  if (!allows(pol, 'agents').ok) return { ok: false, error: { code: 'POLICY', message: 'Agents and MCP are switched off (Settings > Extensions).' } };
  if (c.kind === 'tools') { const conn = conns.get(c.conn); return { ok: true, data: conn ? toolsFor(conn) : [] }; } // a fresh list for tools/list
  if (c.kind === 'tool') {
    const conn = conns.get(c.conn), t = conn && extTools(conn.app).find((x: any) => x.name === c.tool);
    if (!t || (conn!.readOnly && t.tier !== 'T0')) return { ok: false, error: { code: 'UNKNOWN_TOOL', message: 'no tool ' + c.tool + ' in this tab' } };
    return t.run(c.args || {}, { by: conn!.readOnly ? 'mcp-read' : 'agent:' + conn!.name }); // read-only = T0 at the guard, whatever tier the manifest declares
  }
  return call(c.method, c.args || []);
}

async function pump(fetchImpl: typeof globalThis.fetch): Promise<void> {
  const answers: Array<{ id: any; answer: any }> = [];
  while (conns.size) {
    const ids = [...conns.keys()];
    const tools = Object.fromEntries(ids.map((id) => [id, toolsFor(conns.get(id)!)]));
    try {
      if (answers.length || ids.length) await fetchImpl('/api/mcp/relay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: answers.splice(0), tools }) });
      ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const r = await fetchImpl('/api/mcp/relay?c=' + encodeURIComponent(ids.join(',')), { signal: ctl ? ctl.signal : undefined });
      const { calls = [] } = r.ok ? await r.json() : {};
      for (const c of calls) {
        const conn = conns.get(c.conn);
        if (!conn) continue;
        conn.calls++;
        let answer: any;
        try { answer = await runRelayed(c, conn.call); } catch (e: any) { answer = { ok: false, error: { code: 'INTERNAL', message: String((e && e.message) || e) } }; }
        answers.push({ id: c.id, answer });
      }
      if (calls.length) emit();
      if (!r.ok) await new Promise((res) => setTimeout(res, 3000));
    } catch (e: any) {
      if (!conns.size) break;
      if (e && e.name === 'AbortError') continue; // a new approval or Stop: poll again at once
      await new Promise((res) => setTimeout(res, 3000)); // the dev server restarted: try again
    }
  }
  loop = null;
}

export function approveTab(app: any, { id, name, readOnly = false }: { id: string; name: string; readOnly?: boolean }, { fetchImpl = (...a: Parameters<typeof fetch>) => fetch(...a) }: { fetchImpl?: typeof globalThis.fetch } = {}) {
  if (!id || !name) throw new Error('a connection id and name');
  if (!policy) loadPolicy().then((r) => { policy = r.policy; }).catch(bestEffort('MCP policy: the device policy stays'));
  conns.set(id, { id, name, readOnly: !!readOnly, app, calls: 0, call: mcpCaller(app, { name, readOnly: !!readOnly }) });
  emit();
  if (!loop) loop = pump(fetchImpl);
  else if (ctl) ctl.abort(); // poll again with the new id
  return loop;
}

export function stopTab(id: string): void {
  conns.delete(id);
  if (ctl) ctl.abort();
  emit();
}
