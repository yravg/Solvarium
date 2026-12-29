// CPA-043 / CPA-044: the WebMCP switch (Agent access, F173). Off by default; on, the open tab registers the CPA and sol_* read / propose
// tools with a browser agent (plugins/webmcp.js registerWebMcp); off unregisters them. The choice is per browser (WEBMCP_PREF).
//   webMcpOn()                 -> boolean (the saved switch)
//   webMcpSupported(env)       -> boolean (this browser exposes navigator.modelContext or document.modelContext)
//   setWebMcp(app, on, env)    -> { ok, tools?, reason? }  saves the switch and registers or unregisters now
//   startWebMcp(app, env)      -> the same, from the saved switch (extBoot.js at start)
import { registerWebMcp, webMcpTarget, WEBMCP_PREF } from './webmcp.ts';
import { bestEffort } from '../util/safe.ts';

export interface WebMcpRegistration {
  ok: true;
  tools: string[];
  unregister: () => void;
}

export type WebMcpSwitchResult =
  | { ok: true; tools: string[]; unregister?: () => void }
  | { ok: false; reason: string };

let live: WebMcpRegistration | null = null; // the registration of this tab: { unregister, tools }

const store = (env: any): Storage | null => { try { return env.localStorage; } catch { return null; } };
export const webMcpOn = (env: any = globalThis): boolean => { const s = store(env); try { return !!s && s.getItem(WEBMCP_PREF) === '1'; } catch { return false; } };
export const webMcpSupported = (env: any = globalThis): boolean => !!webMcpTarget(env);

export function setWebMcp(app: any, on: boolean, env: any = globalThis): WebMcpSwitchResult {
  const s = store(env);
  try { if (s) { if (on) s.setItem(WEBMCP_PREF, '1'); else s.removeItem(WEBMCP_PREF); } } catch (e) { bestEffort('WebMCP switch: a private window keeps it for this tab only')(e); }
  if (live) { try { live.unregister(); } catch (e) { bestEffort('WebMCP: the browser dropped the tools already')(e); } live = null; }
  if (!on) return { ok: true, tools: [] };
  const r = registerWebMcp(app, { env, on: true });
  if (r.ok) live = r;
  return r;
}

export const startWebMcp = (app: any, env: any = globalThis): WebMcpSwitchResult => (webMcpOn(env) ? setWebMcp(app, true, env) : { ok: false, reason: 'off' });
export const webMcpTools = (): string[] => (live ? live.tools : []);
