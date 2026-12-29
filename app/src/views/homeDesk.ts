import React from 'react'; // Contract: docs/architecture/home-opendesign-cores.md#homedeskjs
import { bestEffort } from '../util/safe.ts';
import { getServerCaps } from '../util/serverCaps.ts';
import { cliStudioVisible } from '../workspace/logic/homeCli.js';

export interface DeskCli {
  id?: string;
  name?: string;
  [key: string]: unknown;
}

export interface DeskCache {
  status: number | null;
  clis: DeskCli[];
}

export interface DeskState extends DeskCache {
  local: boolean;
  refresh: () => Promise<DeskCache>;
}

let probe: Promise<DeskCache> | null = null;
const subs = new Set<() => void>();
const emit = (): void => { for (const f of subs) f(); };

function loadDesk(force = false): Promise<DeskCache> {
  if (probe && !force) return probe;
  probe = getServerCaps()
    .then(caps => {
      if (caps.standalone || caps.localCli === false) return { status: 501, clis: [] as DeskCli[] };
      return fetch('/api/agents/cli', { headers: { accept: 'application/json' } })
        .then(async r => ({ status: r.status, clis: r.ok ? ((await r.json()).clis || []) : [] }));
    })
    .catch(e => { bestEffort('no local desk: the CLI and folder controls stay hidden')(e); return { status: 0, clis: [] as DeskCli[] }; })
    .then(d => { cache = d; emit(); return d; });
  return probe;
}
let cache: DeskCache = { status: null, clis: [] };

export function useDesk(): DeskState {
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => { subs.add(tick); loadDesk(); return () => { subs.delete(tick); }; }, []);
  return { ...cache, local: cliStudioVisible(cache.status), refresh: () => loadDesk(true) };
}

export async function deskJson(url: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(url, { ...init, headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) } });
  let j: any = {};
  try { j = await r.json(); } catch (e) { bestEffort('a local desk answer without JSON')(e); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status });
  return j;
}

const MCP_KEY = 'solvarium.home.mcp.v1';
export const mcpOn = (): boolean => { try { return localStorage.getItem(MCP_KEY) !== '0'; } catch (e) { bestEffort('no storage: the solv.* MCP chip is on')(e); return true; } };
export const setMcpOn = (on: boolean): void => { try { localStorage.setItem(MCP_KEY, on ? '1' : '0'); } catch (e) { bestEffort('no storage: the MCP choice lasts this visit only')(e); } };

export function copyText(text: string): Promise<boolean> {
  const fallback = (): boolean => {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { bestEffort('copy refused by the browser')(e); }
    t.remove();
    return ok;
  };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => fallback());
  return Promise.resolve(fallback());
}
