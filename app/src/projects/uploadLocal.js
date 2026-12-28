// Upload local projects (T-10-05): copy what this browser saved while signed out into the organisation's
// records (server/records.mjs). Pure over a Storage and two calls, so the Node suite drives it with a fake API.
// Identity is the project code: a project whose code already exists in the organisation is skipped, never
// overwritten. Demo and tutorial projects are skipped: every account has them.
import { isDemoGalleryProject } from './store.js';
import { STORAGE_KEYS } from '../ids.js';

const KEY = STORAGE_KEYS.projects;
const SCEN = STORAGE_KEYS.scenariosPrefix;
const J = (st, k, d) => { try { const v = JSON.parse(st.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };
export const recordId = (s) => String(s).replace(/[^\w.:-]+/g, '-').slice(0, 120) || 'x';
const keysOf = (st) => { const out = []; for (let i = 0; i < (st.length || 0); i++) out.push(st.key(i)); return out; };

function isUnmodifiedDemo(p, extras) {
  if (!p || p.kind === 'my') return false;
  if (!isDemoGalleryProject(p)) return false;
  return (p.cutoffs || []).length <= 1 && extras === 0;
}

/** Everything local, grouped per project as [kind, id, project, data] rows ready for the records API. */
export function localBundle(st) {
  const db = J(st, KEY, { projects: [] });
  const sessions = J(st, STORAGE_KEYS.sessions, []), lessons = J(st, STORAGE_KEYS.lessons, []);
  const scenKeys = keysOf(st).filter(k => k && k.startsWith(SCEN));
  const projects = (db.projects || []).map(p => {
    const code = p.code, id = recordId(code);
    const pScens = scenKeys.filter(k => k.startsWith(SCEN + code + '|'));
    const pSessions = sessions.filter(s => s.project === code);
    const pLessons = lessons.filter(l => l.project === code);
    if (isUnmodifiedDemo(p, pScens.length + pSessions.length + pLessons.length)) return { name: p.name, code, demo: true, records: [] };
    const records = [['project', id, null, p]];
    for (const c of p.cutoffs || []) records.push(['version', recordId(code + '.' + c.id), id, { cutoff: c, payload: J(st, KEY + '.p.' + c.id, null), records: J(st, KEY + '.r.' + c.id, {}) }]);
    for (const k of pScens) records.push(['scenario', recordId(k.slice(SCEN.length)), id, { key: k.slice(SCEN.length), scenarios: J(st, k, []) }]);
    for (const s of pSessions) records.push(['session', recordId(s.id), id, s]);
    for (const l of pLessons) records.push(['lesson', recordId(l.id), id, l]);
    return { name: p.name, code, records };
  });
  const updates = J(st, STORAGE_KEYS.updates, []).map(u => ['update', recordId('u' + String(u.t).replace('.', '')), null, u]);
  return { projects, updates };
}

/**
 * api.exists(kind, id) -> boolean; api.put(kind, id, { project, data }) -> { ok, error }.
 * Returns { copied: [{ name, code, versions, scenarios, sessions, lessons }], skipped: [{ name, code, reason, detail }], updates }.
 * reason: 'demo' | 'exists' | 'refused' (the server said no to the project itself, such as a plan limit or a viewer role).
 */
export async function uploadLocalProjects(st, api) {
  const { projects, updates } = localBundle(st);
  const out = { copied: [], skipped: [], updates: 0 };
  for (const p of projects) {
    if (p.demo) { out.skipped.push({ name: p.name, code: p.code, reason: 'demo' }); continue; }
    const [, pid, , pdata] = p.records[0];
    if (await api.exists('project', pid)) { out.skipped.push({ name: p.name, code: p.code, reason: 'exists' }); continue; }
    const first = await api.put('project', pid, { project: null, data: pdata });
    if (!first.ok) { out.skipped.push({ name: p.name, code: p.code, reason: 'refused', detail: first.error || '' }); continue; }
    const n = { version: 0, scenario: 0, session: 0, lesson: 0 };
    for (const [kind, id, project, data] of p.records.slice(1)) if ((await api.put(kind, id, { project, data })).ok) n[kind]++;
    out.copied.push({ name: p.name, code: p.code, versions: n.version, scenarios: n.scenario, sessions: n.session, lessons: n.lesson });
  }
  if (out.copied.length > 0) {
    for (const [kind, id, project, data] of updates) if (!(await api.exists(kind, id)) && (await api.put(kind, id, { project, data })).ok) out.updates++;
  }
  return out;
}

/** The records API of one organisation over fetch, for the browser. */
export function recordsApi(orgId, fetchImpl = fetch) {
  const url = (kind, id) => `/api/orgs/${orgId}/records/${kind}/${recordId(id)}`;
  return {
    exists: async (kind, id) => {
      const r = await fetchImpl(url(kind, id) + '?optional=1', { credentials: 'same-origin' });
      if (!r.ok) return false;
      const d = await r.json().catch(() => null);
      return !(d && d.missing);
    },
    put: async (kind, id, body) => {
      try {
        const r = await fetchImpl(url(kind, id), { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return r.ok ? { ok: true } : { ok: false, error: ((await r.json().catch(() => null)) || {}).error || String(r.status) };
      } catch (e) { return { ok: false, error: e.message }; }
    },
  };
}
