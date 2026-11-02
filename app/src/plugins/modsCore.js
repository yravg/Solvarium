// SolvaMods (home-hub PRD 5.4, MOD-001 to MOD-008): the rules of the mod UI points, as plain data. A SolvaMod is an installed extension
// (plugins/localRegistry.js record) whose manifest has `contributes` (plugins/manifest.js MOD_POINTS). Pure: no React, no DOM, no clock;
// storage is passed in and every read / write is wrapped (blocked storage = Safe mode off, nothing remembered).
//
//   isMod(manifest) / pointsOf(manifest) / modTier(manifest)   which points it shows; its highest scope tier (T0 with no scope)
//   installRefusal(manifest, role)  -> null | { code, message }   Q3 (owner): any planner installs T0 and T1 mods, T2 and T3 need an admin
//   modPoints(records, { safe })    -> { panels, bands, status, slash, menu }   what the enabled records show; all empty in Safe mode
//   panelId(key, id)                -> 'x:<key>:panel-<id>'   the runtime window of a homePanel (workspace/registry.js RUNTIME_ID_RE)
//   BUILTINS                        Q4: /health, /critical, /summary = the presets dcma, critical, summary (agent/presets.js)
//   slashList(text, slash)          -> [{ name, source: 'builtin' | 'mod', ... }]   what the composer lists for a text that starts with "/"
//   parseSlash(text)                -> null | { name, rest }
//   menuItemsOf(menu, tab)          -> the From mods items of one Home menu tab
//   readSafe(storage, user) / writeSafe(storage, user, on)   Safe mode, per user (MOD-005)
import { MOD_POINTS, scopeTier } from './manifest.js';

export const MOD_BUDGET_MS = 2000;      // MOD-006: wall-clock budget of one mod run (the skill sandbox cuts it, plugins/modHost.js)
export const MOD_CALLER = 'mod';        // agent/tiers.js: a mod run proposes at most (T1), whoever started it (MOD-003)
export const SAFE_KEY = 'solvarium.mods.safe.v1:';
const RANK = { T0: 0, T1: 1, T2: 2, T3: 3 };

const pts = (m, p) => (m && m.contributes && Array.isArray(m.contributes[p]) ? m.contributes[p] : []);
export const pointsOf = (m) => MOD_POINTS.filter(p => pts(m, p).length > 0);
export const isMod = (m) => pointsOf(m).length > 0;
export const modTier = (m) => ((m && m.scopes) || []).map(scopeTier).filter(Boolean).reduce((a, t) => (RANK[t] > RANK[a] ? t : a), 'T0');
export const panelId = (key, id) => 'x:' + key + ':panel-' + id;

export function installRefusal(manifest, role) {
  if (!isMod(manifest)) return null;
  const tier = modTier(manifest);
  if (RANK[tier] >= 2 && role !== 'admin') return { code: 'mod_admin', tier, message: (manifest.name || manifest.key) + ' asks for ' + tier + ' permissions; a ' + tier + ' mod needs an admin to install it.' };
  return null;
}

export function modPoints(records, { safe = false } = {}) {
  const out = { panels: [], bands: [], status: [], slash: [], menu: [] };
  if (safe) return out;
  for (const r of records || []) {
    const m = r && r.enabled !== false ? r.manifest : null;
    if (!isMod(m)) continue;
    const base = { key: m.key, mod: m.name, tier: modTier(m) };
    for (const p of pts(m, 'homePanel')) out.panels.push({ ...base, id: p.id, title: p.title, command: p.command, window: panelId(m.key, p.id) });
    for (const p of pts(m, 'band')) out.bands.push({ ...base, id: p.id, command: p.command, on: p.on || ['cpm.solved'] });
    for (const p of pts(m, 'statusItem')) out.status.push({ ...base, id: p.id, command: p.command, on: p.on || ['cpm.solved'], opens: p.opens || null });
    for (const p of pts(m, 'slashCommand')) out.slash.push({ ...base, name: p.name, description: p.description, command: p.command });
    for (const p of pts(m, 'homeMenuItem')) out.menu.push({ ...base, tab: p.tab, label: p.label, opens: p.opens });
  }
  const byName = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  out.bands.sort(byName); out.status.sort(byName); out.panels.sort(byName); out.menu.sort(byName);
  out.slash.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : byName(a, b)));
  return out;
}

// Q4: the built-in slash commands send the preset's text through the normal agent path (args -> normalizeArgs -> resolveEditIntent)
export const BUILTINS = [
  { name: 'health', preset: 'dcma', label: 'ws.mods.sl_health' },
  { name: 'critical', preset: 'critical', label: 'ws.mods.sl_critical' },
  { name: 'summary', preset: 'summary', label: 'ws.mods.sl_summary' },
];

export function parseSlash(text) {
  const m = /^\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  return m ? { name: m[1], rest: (m[2] || '').trim() } : null;
}

/** text starts with "/": the built-ins and the mod commands whose name starts with what was typed after the slash (one word, no space yet) */
export function slashList(text, slash = []) {
  const s = String(text || '');
  if (!/^\/[a-z0-9-]*$/i.test(s)) return [];
  const q = s.slice(1).toLowerCase();
  return [
    ...BUILTINS.filter(b => b.name.startsWith(q)).map(b => ({ ...b, source: 'builtin' })),
    ...slash.filter(c => c.name.startsWith(q)).map(c => ({ ...c, source: 'mod' })),
  ];
}

export const menuItemsOf = (menu, tab) => (menu || []).filter(i => i.tab === tab);

export function readSafe(storage, user) {
  try { return !!storage && storage.getItem(SAFE_KEY + (user || 'local')) === '1'; } catch { return false; }
}
export function writeSafe(storage, user, on) {
  try { if (storage) storage.setItem(SAFE_KEY + (user || 'local'), on ? '1' : '0'); return true; } catch { return false; }
}
