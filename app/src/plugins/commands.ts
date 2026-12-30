// PLG-011: Spider-script commands of an extension (PRD 6.3). A command runs as a dry run on a copy (workspace/logic/cmdSession.js, the F71
// runner), its result is a proposal (what changes, before -> after), and only the planner's Accept writes it: one api.commit = one undo step.
// Placements: `palette` (every command is in the palette), `ribbon.group` (the extension group of the ribbon; `tab` = the ribbon group it
// shows on, none = every group), `gantt.rowMenu` (the activity row menu; `when.selected` activity | milestone). Pure apart from the runtime
// registry module state; the window is workspace/windows/XCommandWindow.jsx.
//
//   commandDescriptors(record, { taken })      -> [runtime descriptor x:<key>:<command>]   the Spider-script commands (JS commands: PLG-021)
//   bootCommands(app, { registry })            -> Promise<{ off }>   registers the commands of every enabled record and follows the registry
//   cmdRecordOf(key)                           -> the installed record behind a command (the window reads its script)
//   placedAt(features, at, { gid, activity })  -> [descriptor]   the commands a surface shows (ribbon group id, the activity the row menu is on)
//   the run (dry run, proposal, Accept) is plugins/cmdRun.js, loaded with the window

import { registerRuntime, unregister, runtimeFeatures } from '../workspace/registry.js';
import { canon } from '../workspace/logic/keys.js';
import { bestEffort } from '../util/safe.ts';
import { canonGroup } from '../workspace/logic/headerNav.js';
import { requireAgentWasm, wasmPluginCommandId } from '../engine/agentWasmBridge.ts';

export interface CommandDescriptor {
  id: string;
  name: string;
  category: string;
  keywords: string[];
  hotkey: string | null;
  size: { w: number; h: number };
  icon: string | null;
  placements: Array<Record<string, any>>;
  ext: {
    pack: string;
    version: string;
    command: string;
    kind: string;
    file: string;
    author: string;
    verified: boolean;
  };
  load: () => Promise<any>;
}

export const commandId = (key: string, id: string): string =>
  requireAgentWasm('commandId', wasmPluginCommandId(String(key), String(id)), () => 'x:' + key + ':' + id);
const RECORDS = new Map<string, any>();
export const cmdRecordOf = (key: string): any => RECORDS.get(key) || null;

export function commandDescriptors(record: any, { taken = new Set<string>() }: { taken?: Set<string> } = {}): CommandDescriptor[] {
  const m = record.manifest, wins = new Set<string>((m.windows || []).map((w: any) => w.id)); // a window keeps its id: the command with the same id is not registered
  return (m.commands || []).filter((c: any) => c.kind === 'spider-script' && !wins.has(c.id)).map((c: any) => {
    const pl: any[] = c.placements || [], hk = (pl.find((p) => p.hotkey) || {}).hotkey || null;
    return {
      id: commandId(m.key, c.id), name: c.name || (pl.find((p) => p.label) || {}).label || m.name + ': ' + c.id, category: 'automation',
      keywords: [m.key, m.name, c.id, 'extension', 'command', 'script'], hotkey: hk && !taken.has(canon(hk)) ? hk : null, size: { w: 620, h: 480 },
      icon: c.icon || m.icon || null, placements: pl.map((p) => ({ ...p })),
      ext: { pack: m.key, version: m.version, command: c.id, kind: c.kind, file: c.file, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      load: () => import('../workspace/windows/XCommandWindow.tsx'),
    };
  });
}

/** the commands placed on one surface: `ribbon.group` for group `gid`, `gantt.rowMenu` for an activity ({ milestone } decides `when.selected`) */
export function placedAt(features: any[] | null | undefined, at: string, { gid = null, activity = null }: { gid?: string | null; activity?: any } = {}): any[] {
  return (features || []).filter((f) => f.ext && (f.ext.command || f.ext.window) && (f.placements || []).some((p: any) => {
    if (p.at !== at) return false;
    if (at === 'ribbon.group') return !p.tab || p.tab === gid || canonGroup(p.tab) === gid; // a placement on an old group id (risk, resources ...) shows on its new group (NAV-008)
    if (at === 'gantt.rowMenu') { const sel = p.when && p.when.selected; return !!activity && (!sel || sel === 'activity' || (sel === 'milestone' && !(activity.dur > 0))); }
    return true;
  }));
}
export const placementLabel = (f: any, at: string): string => ((f.placements || []).find((p: any) => p.at === at && p.label) || {}).label || f.name;

// The descriptors carry ext.pack (not ext.key): the window runtime (runtime.js / boot.js) owns ext.key and drops what it holds on a sync,
// so the commands follow the registry here, by the same rules (an update re-registers in place, a disabled or removed record drops them).
const mine = (key: string): string[] => runtimeFeatures().filter((d: any) => d.ext && d.ext.pack === key).map((d: any) => d.id);
export function activateCommands(record: any, { app }: { app?: any } = {}): string[] {
  const key = record && record.key; if (!key) return [];
  const before = mine(key);
  if (!record.enabled) { before.forEach(unregister); RECORDS.delete(key); return []; }
  RECORDS.set(key, record);
  const taken = new Set<string>((app && app.wsFeatures ? app.wsFeatures() : []).filter((f: any) => f.hotkey && !(f.ext && f.ext.pack === key)).map((f: any) => canon(f.hotkey)));
  const now = commandDescriptors(record, { taken }).map(registerRuntime).map((d: any) => d.id);
  for (const id of before) if (!now.includes(id)) unregister(id);
  if (!now.length) RECORDS.delete(key);
  return now;
}
export function deactivateCommands(key: string): number { const ids = mine(key); ids.forEach(unregister); RECORDS.delete(key); return ids.length; }
export async function bootCommands(app: any, { registry }: { registry: any }): Promise<{ off: () => void }> {
  const sync = async (key: string) => { const r = await registry.get(key); if (r) activateCommands(r, { app }); else deactivateCommands(key); };
  const off = registry.onChange((ev: any) => { sync(ev.key).catch(() => { /* a broken record stays inactive */ }); });
  for (const r of await registry.list()) { try { activateCommands(r, { app }); } catch (e) { bestEffort('one broken extension record never blocks the others')(e); } }
  return { off };
}
