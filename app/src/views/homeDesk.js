import React from 'react'; // Contract: docs/architecture/home-opendesign-cores.md#homedeskjs
import { bestEffort } from '../util/safe.js';
import { getServerCaps } from '../util/serverCaps.js';
import { cliStudioVisible } from '../workspace/logic/homeCli.js';

let probe = null;
const subs = new Set();
const emit = () => { for (const f of subs) f(); };

function loadDesk(force = false) {
  if (probe && !force) return probe;
  probe = getServerCaps()
    .then(caps => {
      if (caps.standalone || caps.localCli === false) return { status: 501, clis: [] };
      return fetch('/api/agents/cli', { headers: { accept: 'application/json' } })
        .then(async r => ({ status: r.status, clis: r.ok ? ((await r.json()).clis || []) : [] }));
    })
    .catch(e => { bestEffort('no local desk: the CLI and folder controls stay hidden')(e); return { status: 0, clis: [] }; })
    .then(d => { cache = d; emit(); return d; });
  return probe;
}
let cache = { status: null, clis: [] };

export function useDesk() {
  const [, tick] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => { subs.add(tick); loadDesk(); return () => { subs.delete(tick); }; }, []);
  return { ...cache, local: cliStudioVisible(cache.status), refresh: () => loadDesk(true) };
}

export async function deskJson(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) } });
  let j = {};
  try { j = await r.json(); } catch (e) { bestEffort('a local desk answer without JSON')(e); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status });
  return j;
}

const MCP_KEY = 'solvarium.home.mcp.v1';
export const mcpOn = () => { try { return localStorage.getItem(MCP_KEY) !== '0'; } catch (e) { bestEffort('no storage: the solv.* MCP chip is on')(e); return true; } };
export const setMcpOn = (on) => { try { localStorage.setItem(MCP_KEY, on ? '1' : '0'); } catch (e) { bestEffort('no storage: the MCP choice lasts this visit only')(e); } };

export function copyText(text) {
  const fallback = () => {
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
