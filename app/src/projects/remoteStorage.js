// Organisation storage (T-10-03): a Storage-shaped object (getItem / setItem / removeItem) that the
// project store, chat sessions and lessons use unchanged, backed by the API's organisation-scoped
// records (/api/orgs/:org/records/:kind/:id, T-10-04). Everything is read once when it opens, so the
// store stays synchronous; writes go to the server in order in the background (flush() waits for them).
// Keys that are not project, session or lesson data (view settings, drafts) stay in `local`.
import { pickOrg, savedOrg } from './account.js';
const P = 'airl.projects.v1';
const MAP = [
  [/^airl\.projects\.v1$/, () => ['project', 'index']],
  [/^airl\.projects\.v1\.session$/, () => ['project', 'session']],
  [/^airl\.projects\.v1\.p\.(\d+)$/, (m) => ['version', m[1]]],
  [/^airl\.projects\.v1\.r\.(\d+)$/, (m) => ['scenario', m[1]]],
  [/^airl\.agent\.sessions\.v1$/, () => ['session', 'all']],
  [/^airl\.agent\.lessons\.v1$/, () => ['lesson', 'all']],
];
const KINDS = ['project', 'version', 'scenario', 'session', 'lesson'];

/** 'airl.projects.v1.p.7' → ['version', '7']; null for a key that stays in the browser. */
export function recordFor(key) {
  for (const [re, to] of MAP) { const m = re.exec(key); if (m) return to(m); }
  return null;
}
function keyFor(kind, id) {
  const k = kind === 'project' ? (id === 'index' ? P : id === 'session' ? P + '.session' : null)
    : kind === 'version' ? P + '.p.' + id : kind === 'scenario' ? P + '.r.' + id
    : kind === 'session' && id === 'all' ? 'airl.agent.sessions.v1' : kind === 'lesson' && id === 'all' ? 'airl.agent.lessons.v1' : null;
  return k && recordFor(k) ? k : null;
}

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

/** Opens the organisation's records; throws when the user cannot read them (signed out, not a member). */
export async function openRemoteStorage({ org, fetchImpl = globalThis.fetch, base = '', local = memory() }) {
  const url = (kind, id) => `${base}/api/orgs/${encodeURIComponent(org)}/records/${kind}${id ? '/' + encodeURIComponent(id) : ''}`;
  const call = (u, init = {}) => fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });
  const cache = new Map();
  for (const kind of KINDS) {
    const r = await call(url(kind));
    if (!r.ok) throw Object.assign(new Error('Organisation storage unavailable (HTTP ' + r.status + ')'), { status: r.status });
    for (const rec of await r.json()) { const k = keyFor(kind, rec.id); if (k && typeof rec.data === 'string') cache.set(k, rec.data); }
  }
  let chain = Promise.resolve();
  const errors = [];
  const send = (key, method, data) => {
    const [kind, id] = recordFor(key);
    chain = chain.then(() => call(url(kind, id), { method, ...(method === 'PUT' ? { body: JSON.stringify({ data }) } : {}) }))
      .then((r) => { if (!r.ok && !(method === 'DELETE' && r.status === 404)) errors.push(method + ' ' + kind + '/' + id + ': HTTP ' + r.status); })
      .catch((e) => { errors.push(method + ' ' + kind + '/' + id + ': ' + e.message); });
  };
  return {
    mode: 'remote', org, errors,
    getItem: (k) => (recordFor(k) ? (cache.has(k) ? cache.get(k) : null) : local.getItem(k)),
    setItem: (k, v) => { if (!recordFor(k)) return local.setItem(k, v); cache.set(k, String(v)); send(k, 'PUT', String(v)); },
    removeItem: (k) => { if (!recordFor(k)) return local.removeItem(k); cache.delete(k); send(k, 'DELETE'); },
    /** Resolves when every write so far has reached the server. */
    flush: () => chain,
  };
}

/**
 * T-10-06: which storage the project store uses. The single-file build and a signed-out visitor keep the
 * browser's localStorage, with no sign-in prompt; a signed-in member gets the chosen (else the first) organisation's storage.
 * Any failure (no API, HTTP error) also keeps localStorage. → { mode: 'local'|'remote', storage, reason }
 */
export async function chooseStorage({ embed = false, local = typeof localStorage !== 'undefined' ? localStorage : memory(), fetchImpl = globalThis.fetch, open = openRemoteStorage } = {}) {
  if (embed) return { mode: 'local', storage: local, reason: 'single-file build' };
  let me = null;
  try { const r = await fetchImpl('/api/auth/me', { credentials: 'same-origin' }); me = r.ok ? await r.json() : null; } catch { me = null; }
  const org = me && me.user && pickOrg(me, savedOrg(local)); // T-10-02: the organisation picked in the header switcher
  if (!org) return { mode: 'local', storage: local, reason: 'signed out' };
  try { return { mode: 'remote', storage: await open({ org: org.id, fetchImpl, local }), reason: 'signed in' }; }
  catch (e) { return { mode: 'local', storage: local, reason: e.message }; }
}
