// Workspace feature registry: ONE descriptor file per Spider-PRD feature screen (F01..F75) and per workspace screen (U01..U12),
// in src/workspace/features/<ID>.js. The Project Window (U01), the command palette and the left rail all read this list, so a
// feature that registers itself shows up everywhere without touching a shared file (parallel builders never collide).
// Pure data + validation: no React, no DOM, so node tests import it. The window component is loaded lazily through `load`.
//
//   import { defineFeature } from '../registry.js';
//   export default defineFeature({
//     id: 'F03', name: 'Calendars', category: 'plan', keywords: ['calendar', 'holiday', 'shift'],
//     hotkey: 'Alt+C', stories: ['SP-03-01'], size: { w: 860, h: 560 },
//     load: () => import('../windows/F03Window.jsx'),            // default export = React component ({ api, win, props, close })
//   });

import { bestEffort } from '../util/safe.js';

export const CATEGORIES = [
  { id: 'plan', name: 'Plan', hint: 'Activities, links, calendars, structure, scheduling options' },
  { id: 'resources', name: 'Resources', hint: 'Resources, assignments, crews, loading, levelling' },
  { id: 'cost', name: 'Cost and materials', hint: 'Cost, centres, materials, funding, investment' },
  { id: 'risk', name: 'Risk and probability', hint: 'Scenarios, Monte Carlo, buffers, targets' },
  { id: 'control', name: 'Control and progress', hint: 'Versions, progress input, earned value, trend' },
  { id: 'compare', name: 'Compare and report', hint: 'Comparison, reports, print, views and layouts' },
  { id: 'exchange', name: 'Exchange', hint: 'Import, export, interchange, publish' },
  { id: 'automation', name: 'Automation', hint: 'Commands, scripts, CLI, users and access' },
  { id: 'workspace', name: 'Workspace and settings', hint: 'Windows, panels, themes, language, shortcuts' },
  { id: 'help', name: 'Help and tests', hint: 'Acceptance suite, glossary, tutorials, documentation' },
];
export const CATEGORY_IDS = CATEGORIES.map(c => c.id);
export const ROLES = ['viewer', 'planner', 'admin']; // ascending rights
export const STATES = ['available', 'new', 'gated'];

export function validateFeature(d) {
  const e = [];
  if (!d || typeof d !== 'object') return ['descriptor is not an object'];
  if (!/^(F\d{2,3}|U\d{2})$/.test(d.id || '')) e.push('id must be Fnn, Fnnn or Unn');
  if (!d.name || typeof d.name !== 'string') e.push('name missing');
  if (!CATEGORY_IDS.includes(d.category)) e.push('category must be one of ' + CATEGORY_IDS.join(', '));
  if (d.state && !STATES.includes(d.state)) e.push('state must be one of ' + STATES.join(', '));
  if (d.minRole && !ROLES.includes(d.minRole)) e.push('minRole must be one of ' + ROLES.join(', '));
  if (d.state === 'gated' && !(d.gate && d.gate.reason)) e.push('a gated feature needs gate.reason');
  if (d.hotkey != null && !/^((Ctrl|Alt|Shift|Meta)\+)*([A-Za-z0-9]|F\d{1,2}|Enter|Esc|Tab|Space|Delete|\/|\.|,|\[|\])$/.test(d.hotkey)) e.push('hotkey format: Ctrl+Shift+K');
  if (typeof d.load !== 'function' && typeof d.open !== 'function') e.push('load (lazy window) or open (action) is required');
  if (d.keywords && !Array.isArray(d.keywords)) e.push('keywords must be an array');
  if (d.stories && !Array.isArray(d.stories)) e.push('stories must be an array of SP-nn-nn ids');
  return e;
}

// Fills the defaults; throws on an invalid descriptor so a typo fails at import time, in the test and in the build.
export function defineFeature(d) {
  const e = validateFeature(d);
  if (e.length) throw new Error('feature ' + (d && d.id) + ': ' + e.join('; '));
  return Object.freeze({
    state: 'available', minRole: 'viewer', keywords: [], stories: [], hotkey: null, singleton: true, size: { w: 760, h: 520 },
    dock: null, icon: null, ...d,
  });
}

export const roleRank = (r) => Math.max(0, ROLES.indexOf(r));
// Whether a role may open the feature: { ok, reason }. A gated feature is never openable until its gate lifts.
// W-58: an edition gate (installed by logic/editions.js) returns a reason string for a feature the installed edition lacks, else null. None installed = nothing gated.
let editionGate = null;
export const setEditionGate = (fn) => { editionGate = typeof fn === 'function' ? fn : null; };
export function canOpen(feature, role) {
  if (feature.state === 'gated') return { ok: false, reason: (feature.gate && feature.gate.reason) || 'gated' };
  if (roleRank(role) < roleRank(feature.minRole)) return { ok: false, reason: 'needs the ' + feature.minRole + ' role' };
  const ed = editionGate && editionGate(feature);
  if (ed) return { ok: false, reason: ed, edition: true };
  return { ok: true, reason: '' };
}

// Vite: every descriptor in ./features is collected at build time (eager = data only, windows stay lazy).
// Node tests use scripts/lib-workspace.mjs (readdir + dynamic import) because import.meta.glob exists only in Vite.
export function collectFeatures(modules) {
  const out = [], seen = new Set();
  for (const k of Object.keys(modules).sort()) {
    const d = modules[k] && (modules[k].default || modules[k]);
    if (!d || seen.has(d.id)) continue;
    seen.add(d.id); out.push(d);
  }
  return out;
}
// PLG-003: runtime descriptors. An installed extension's window registers as `x:<key>:<window>` while the app runs (plugins/runtime.js) and
// leaves on uninstall; wsFeatures() (state/wsWindows.js) merges them after the F / U list, so the palette, the Project Window and the hotkey
// sheet show them with no other change. An x: id never collides with an F / U id, so the built-in descriptors are never replaced.
export const RUNTIME_ID_RE = /^x:[a-z0-9][a-z0-9.-]{0,170}:[a-z][a-z0-9_-]{0,39}$/;
const RUNTIME = new Map(), runtimeSubs = new Set();
const emitRuntime = (type, id) => { for (const fn of [...runtimeSubs]) { try { fn({ type, id }); } catch (e) { bestEffort('a listener never breaks registration')(e); } } };
export function registerRuntime(d) {
  const e = validateFeature({ category: 'workspace', ...d, id: 'F00' });
  if (!RUNTIME_ID_RE.test((d && d.id) || '')) e.unshift('id must be x:<key>:<window>');
  if (e.length) throw new Error('runtime feature ' + (d && d.id) + ': ' + e.join('; '));
  const f = Object.freeze({ state: 'available', minRole: 'viewer', keywords: [], stories: [], hotkey: null, singleton: true, size: { w: 760, h: 520 }, dock: null, icon: null, category: 'workspace', ...d, runtime: true });
  const had = RUNTIME.has(f.id);
  RUNTIME.set(f.id, f);
  emitRuntime(had ? 'update' : 'register', f.id);
  return f;
}
export function unregister(id) { const had = RUNTIME.delete(id); if (had) emitRuntime('unregister', id); return had; }
export const runtimeFeatures = () => [...RUNTIME.values()];
export const onRuntimeChange = (fn) => { runtimeSubs.add(fn); return () => runtimeSubs.delete(fn); };

export const byCategory = (list) => CATEGORIES.map(c => ({ ...c, features: list.filter(f => f.category === c.id) }));
