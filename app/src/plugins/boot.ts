// PLG-003: start the installed extensions of this browser. Loaded lazily by the window host after the first paint, so an app with no
// extension installed paints and calculates exactly as before (the registry stays empty, every descriptor list is the built-in one).
// PLG-041: a record starts only when the F172 policy and the kill list allow it (plugins/policy.js refusal; the reason is kept in
// `refused`), and it runs as effectiveManifest (engine rules / agent tools dropped when the policy switches them off). A policy change
// (orgStore.js onPolicy) re-checks every record. The policy is loaded when the first enabled record needs it, so with no extension
// installed nothing is asked of the server.
//
//   bootExtensions(app, { registry, policy, killList, request, org, storage }) -> Promise<{ registry, refused, off }>
//     registers every enabled record the policy allows, then follows install / update / enable / uninstall of the registry until off();
//     policy / killList given = used as they are, else loaded (orgStore.js loadPolicy)
import { bestEffort } from '../util/safe.ts';
import { openRegistry } from './localRegistry.ts';
import { activate, deactivate } from './runtime.js';
import { refusal, effectiveManifest, trustOf } from './policy.ts';
import { loadPolicy, onPolicy } from './orgStore.ts';
import { runtimeFeatures, unregister } from '../workspace/registry.js';
import { canon } from '../workspace/logic/keys.js';
import { isMod, readSafe } from './modsCore.ts';

export interface BootExtensionsOptions {
  registry?: any;
  policy?: any;
  killList?: any[];
  request?: any;
  org?: string | null;
  storage?: Storage | null;
}

export interface BootExtensionsResult {
  registry: any;
  refused: Map<string, { code: string; message: string }>;
  off: () => void;
}

// PLG-042: the started records that have hook or routine placements, read by app.wsHook (state/wsWindows.js) and plugins/hooks.js
const HOOK_AT = /^(project|cpm|plan|progress|routine)\./;
const hasHooks = (m: any): boolean => (m.commands || []).some((c: any) => (c.placements || []).some((p: any) => HOOK_AT.test(p.at)));
const keep = (app: any, slot: string, key: string, r: any, has: (m: any) => boolean) => { if (r && has(r.manifest)) (app[slot] || (app[slot] = new Map())).set(key, r); else if (app[slot]) app[slot].delete(key); };
// PLG-052: the started records with agent tools (plugins/agentTools.js), read by the chat agent and the MCP relay
// MOD-001 / MOD-005: the started SolvaMods (manifest contributes), read by the Home band, status item, menu and slash list. Safe mode (per user,
// plugins/modsCore.js) starts none of them and registers no mod panel; the record's other windows and commands start as before.
const safeOf = (app: any): boolean => { let st: Storage | null = null; try { st = typeof localStorage === 'undefined' ? null : localStorage; } catch { st = null; } return readSafe(st, app.wsUser ? app.wsUser() : 'local'); };
const track = (app: any, key: string, r: any) => {
  keep(app, '_xHooks', key, r, hasHooks); keep(app, '_xTools', key, r, (m) => (m.agentTools || []).length > 0);
  const had = !!(app._xMods && app._xMods.has(key)), any = !!app._xModsAny;
  keep(app, '_xMods', key, r && !safeOf(app) ? r : null, isMod);
  if (r && isMod(r.manifest)) app._xModsAny = true; // Home loads its mod slots (the Mods item stays in Safe mode)
  if ((had || any !== !!app._xModsAny || (app._xMods && app._xMods.has(key))) && app.setState) app.setState((s: any) => ({ modsRev: (s.modsRev || 0) + 1 })); // Home re-reads its mod slots
};
// every start, stop or refusal re-renders the app once, so a Dashboard code tile follows an install, uninstall or kill without a reload
const ping = (app: any) => { if (app.setState) app.setState((s: any) => ({ xRev: (s.xRev || 0) + 1 })); };
// hotkeys of the built-in screens and of the other extensions' windows: the first owner keeps a key, a later window gets none
const takenOf = (app: any, key: string): Set<string> => new Set((app.wsFeatures ? app.wsFeatures() : []).filter((f: any) => f.hotkey && !(f.ext && f.ext.key === key)).map((f: any) => canon(f.hotkey)));

export async function bootExtensions(app: any, { registry, policy, killList, request, org, storage }: BootExtensionsOptions = {}): Promise<BootExtensionsResult> {
  const reg = registry || openRegistry();
  const refused = new Map<string, { code: string; message: string }>();
  let rules: { policy: any; killList: any[]; unavailable?: boolean } | null = null; // { policy, killList }
  const rulesOf = async () => {
    if (rules) return rules;
    const got: any = policy !== undefined && killList !== undefined ? {} : await loadPolicy({ request, org, storage });
    return (rules = { policy: policy !== undefined ? policy : got.policy, killList: killList !== undefined ? killList : got.killList, unavailable: !!got.unavailable });
  };
  // the record as it may run, or null (refused: the reason is kept; disabled or missing: nothing)
  const allowed = async (r: any) => {
    if (!r || !r.enabled) return null;
    const { policy: p, killList: k, unavailable } = await rulesOf();
    // signed in, the organisation's policy could not be read and none was cached: nothing starts (fail closed, the kill list may be missing)
    const no = unavailable ? { code: 'policy_unavailable', message: 'Your organisation\'s extension policy could not be loaded; extensions start once it can.' } : refusal(r.manifest, p, { ...trustOf(r), killList: k });
    if (no) { refused.set(r.key, no); return null; }
    refused.delete(r.key);
    const m = effectiveManifest(r.manifest, p);
    return m === r.manifest ? r : { ...r, manifest: m };
  };
  // an update re-registers in place and drops only the windows that went away, so an open window that survives stays open
  const sync = async (key: string) => {
    const before = runtimeFeatures().filter((d: any) => d.ext && d.ext.key === key).map((d: any) => d.id);
    const rec = await reg.get(key);
    if (!rec) refused.delete(key);
    const r = await allowed(rec), now = r ? activate(r, { taken: takenOf(app, key), mods: !safeOf(app) }).map((d: any) => d.id) : [];
    track(app, key, r);
    if (!now.length) deactivate(key);
    else for (const id of before) if (!now.includes(id)) unregister(id);
    ping(app);
  };
  const off = reg.onChange((ev: any) => { sync(ev.key).catch(() => { /* a broken record stays inactive; the registry still lists it */ }); });
  const offPolicy = onPolicy((p) => {
    rules = { policy: p, killList: rules ? rules.killList : (killList || []) };
    reg.list().then((rs: any[]) => Promise.all(rs.map((r) => sync(r.key).catch(bestEffort('extension sync: one record'))))).catch(bestEffort('extension sync: the registry list'));
  });
  for (const rec of await reg.list()) { try { const r = await allowed(rec); if (r) activate(r, { taken: takenOf(app, r.key), mods: !safeOf(app) }); track(app, rec.key, r); } catch (e) { bestEffort('one broken record never blocks the others')(e); } }
  app._xRefused = refused; ping(app); // DSH-041 / DSH-043: the Dashboard's code tiles read why an add-in does not run (dashboard/addins.js tileState)
  // MOD-005: Safe mode switched on the Mods screen: every record is synced again (mod panels and slots leave or come back)
  app._xResync = () => reg.list().then((rs: any[]) => Promise.all(rs.map((r) => sync(r.key).catch(bestEffort('extension sync: one record'))))).catch(bestEffort('extension sync: the registry list'));
  return { registry: reg, refused, off: () => { off(); offPolicy(); } };
}
