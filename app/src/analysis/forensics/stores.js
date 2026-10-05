// Store lookups of the open project for the forensic and risk analyses (CODE-09): pure, no React. Moved verbatim from
// views/analysis/forensics/useRevisions.js (which re-exports them) so domain code and the chat agent reach them without the view tree.
import { createStore } from '../../projects/store.js';
import { tiaStore } from './tia.js';

// TIA events (with delay party tags) and analyses of the open project: records of the open store version
export function tiaStoreFor(ctx) {
  const key = projectKey(ctx);
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return tiaStore(key, { store: s, cid: ss && ss.cutoff_id }); } catch { return tiaStore(key); }
}

// the Projects store and the open version for records of a real project (monthly periods), else null
export function recordsFor(ctx) {
  if (ctx.isDemo) return null;
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return ss && ss.cutoff_id ? { store: s, cid: ss.cutoff_id } : null; } catch { return null; }
}

// key for per-project stores (EoT register, event library): the session project id, else the project name
export function projectKey(ctx) {
  if (ctx.isDemo) return 'demo';
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }).session(); if (s && s.project_id) return 'p' + s.project_id; } catch { /* no store */ }
  return 'n:' + (ctx.meta.name || 'project');
}
