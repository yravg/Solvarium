// Organisation storage (T-10-03): a Storage-shaped object (getItem / setItem / removeItem) that the
// project store, chat sessions and lessons use unchanged, backed by the API's organisation-scoped
// records (/api/orgs/:org/records/:kind/:id, T-10-04). Everything is read once when it opens, so the
// store stays synchronous; writes go to the server in order in the background (flush() waits for them).
// Keys that are not project, session or lesson data (view settings, drafts) stay in `local`.
import { pickOrg, savedOrg } from './account.js';
import { setAuditContext, syncLocalAudit } from './auditLog.js';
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
  const cache = new Map(), stamps = new Map(); // stamps: the updatedAt each record was read or written at (COL-001)
  for (const kind of KINDS) {
    const r = await call(url(kind));
    if (!r.ok) throw Object.assign(new Error('Organisation storage unavailable (HTTP ' + r.status + ')'), { status: r.status });
    for (const rec of await r.json()) { const k = keyFor(kind, rec.id); if (k && typeof rec.data === 'string') { cache.set(k, rec.data); stamps.set(k, rec.updatedAt); } }
  }
  let chain = Promise.resolve();
  const errors = [], refused = [];
  // `prior`: what the cache held before this write. HTTP 402 is the server's entitlement gate (the project has no plan
  // entry, is archived or read-only): the write did not happen, so the cache goes back and the refusal is kept for
  // takeRefusal(), which the project store turns into a plan refusal.
  // COL-001: schedule data (the project index, a version, its records) is written on the revision this browser read
  // (`base`). HTTP 409 = someone else changed it since: nothing is overwritten, the cache takes their record and the
  // refusal (code 'conflict') is reported like a plan refusal. Pointers and chat history stay last-write-wins.
  const send = (key, method, data, prior) => {
    const [kind, id] = recordFor(key), guarded = kind === 'version' || kind === 'scenario' || id === 'index';
    chain = chain.then(() => call(url(kind, id), { method, ...(method === 'PUT' ? { body: JSON.stringify(guarded ? { data, base: stamps.get(key) || '' } : { data }) } : {}) }))
      .then(async (r) => {
        if (r.ok) { if (method !== 'PUT') stamps.delete(key); else if (guarded) stamps.set(key, (await r.json()).updatedAt); return; }
        const cur = r.status === 409 && (await r.json().catch(() => ({}))).current;
        if (cur) {
          cache.set(key, cur.data); stamps.set(key, cur.updatedAt);
          refused.push({ key, message: 'Someone else changed this after you opened it. Your change was not saved and their version is kept: reopen it to see theirs, or save again to replace it.', code: 'conflict' });
          errors.push(method + ' ' + kind + '/' + id + ': HTTP 409');
        } else if (r.status === 402) {
          const j = await r.json().catch(() => ({}));
          if (prior === undefined) cache.delete(key); else cache.set(key, prior);
          refused.push({ key, message: j.message || j.error || 'The plan service refused this change.', code: j.code || 'entitlement' });
          errors.push(method + ' ' + kind + '/' + id + ': HTTP 402');
        } else if (!r.ok && !(method === 'DELETE' && r.status === 404)) errors.push(method + ' ' + kind + '/' + id + ': HTTP ' + r.status);
      })
      .catch((e) => { errors.push(method + ' ' + kind + '/' + id + ': ' + e.message); });
  };
  return {
    mode: 'remote', org, errors,
    getItem: (k) => (recordFor(k) ? (cache.has(k) ? cache.get(k) : null) : local.getItem(k)),
    setItem: (k, v) => { if (!recordFor(k)) return local.setItem(k, v); const prior = cache.has(k) ? cache.get(k) : undefined; cache.set(k, String(v)); send(k, 'PUT', String(v), prior); },
    removeItem: (k) => { if (!recordFor(k)) return local.removeItem(k); cache.delete(k); send(k, 'DELETE'); },
    /** Resolves when every write so far has reached the server. */
    flush: () => chain,
    /** The oldest write the server refused with 402 since the last call ({ key, message, code }), or null. */
    takeRefusal: () => refused.shift() || null,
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
  // The audit trail names the signed-in member (never the 'local user' literal) and goes to the organisation's log.
  if (!org) { setAuditContext({ user: null, org: null }); return { mode: 'local', storage: local, reason: 'signed out' }; }
  setAuditContext({ user: me.user, org: org.id, fetchImpl });
  syncLocalAudit({ storage: local }).catch(() => {}); // rows written while signed out or offline go up once
  try { return { mode: 'remote', storage: await open({ org: org.id, fetchImpl, local }), reason: 'signed in' }; }
  catch (e) { return { mode: 'local', storage: local, reason: e.message }; }
}
