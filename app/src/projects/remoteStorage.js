// Organisation storage (T-10-03): a Storage-shaped object (getItem / setItem / removeItem) that the
// project store, chat sessions and lessons use unchanged, backed by the API's organisation-scoped
// records (/api/orgs/:org/records/:kind/:id, T-10-04). Everything is read once when it opens, so the
// store stays synchronous; writes go to the server in order in the background (flush() waits for them).
// Keys that are not project, session or lesson data (view settings, drafts) stay in `local`.
import { pickOrg, readAccount, savedOrg } from './account.js';
import { setAuditContext, syncLocalAudit } from './auditLog.js';
import { STORAGE_KEYS } from '../ids.js';
import { mergeSessionText } from '../agent/sessions.js';
const P = STORAGE_KEYS.projects;
const MAP = [
  [/^airl\.projects\.v1$/, () => ['project', 'index']],
  [/^airl\.projects\.v1\.session$/, () => ['project', 'session']],
  [/^airl\.projects\.v1\.p\.(\d+)$/, (m) => ['version', m[1]]],
  [/^airl\.projects\.v1\.r\.(\d+)$/, (m) => ['scenario', m[1]]],
  [/^airl\.projects\.v1\.l\.(\d+)$/, (m) => ['scenario', 'live.' + m[1]]], // the shared unsaved edits of a version (live.js)
  // home-hub SES-009: chat sessions are per user, one record per signed-in user id (`session/u.<id>`); with no user id they stay in the
  // browser. An older build's organisation-wide `session/all` cannot be attributed to anyone: it is never read, merged or written.
  [/^airl\.agent\.sessions\.v1$/, (m, user) => (user == null || user === '' ? null : ['session', 'u.' + user])],
  [/^airl\.ws\.layout\.prefs\.v1$/, (m, user) => (user == null || user === '' ? null : ['setting', 'u.' + user])],
  [/^airl\.agent\.lessons\.v1$/, () => ['lesson', 'all']],
];
const KINDS = ['project', 'version', 'scenario', 'lesson']; // listed whole when the storage opens; a user's session record is read by its id

/** 'airl.projects.v1.p.7' → ['version', '7']; null for a key that stays in the browser. `user`: the signed-in user id (sessions). */
export function recordFor(key, user = null) {
  for (const [re, to] of MAP) { const m = re.exec(key); if (m) return to(m, user); }
  return null;
}
function keyFor(kind, id) {
  const k = kind === 'project' ? (id === 'index' ? P : id === 'session' ? P + '.session' : null)
    : kind === 'version' ? P + '.p.' + id : kind === 'scenario' ? (id.startsWith('live.') ? P + '.l.' + id.slice(5) : P + '.r.' + id)
    : kind === 'lesson' && id === 'all' ? STORAGE_KEYS.lessons : null;
  return k && recordFor(k) ? k : null;
}

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

/** Opens the organisation's records; throws when the user cannot read them (signed out, not a member). */
export async function openRemoteStorage({ org, fetchImpl = globalThis.fetch, base = '', local = memory(), user = null }) {
  const url = (kind, id) => `${base}/api/orgs/${encodeURIComponent(org)}/records/${kind}${id ? '/' + encodeURIComponent(id) : ''}`;
  const call = (u, init = {}) => fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });
  const recordOf = (k) => recordFor(k, user);
  const cache = new Map(), stamps = new Map(), synced = new Map(), writers = new Map(); // stamps, synced: the updatedAt and the text each record was last read or written at; writers: the user id that wrote the copy we know (COL-001)
  const unavailable = (r) => Object.assign(new Error('Organisation storage unavailable (HTTP ' + r.status + ')'), { status: r.status });
  const take = (k, rec) => { if (k && typeof rec.data === 'string') { cache.set(k, rec.data); stamps.set(k, rec.updatedAt); synced.set(k, rec.data); writers.set(k, rec.updatedBy ?? null); } };
  for (const kind of KINDS) {
    const r = await call(url(kind));
    if (!r.ok) throw unavailable(r);
    for (const rec of await r.json()) take(keyFor(kind, rec.id), rec);
  }
  const mine = recordOf(STORAGE_KEYS.sessions); // this user's own session list only, never the organisation's
  if (mine) { const r = await call(url(...mine) + '?optional=1'); if (r.ok) take(STORAGE_KEYS.sessions, await r.json()); else if (r.status !== 404) throw unavailable(r); }
  const prefsRec = recordOf(STORAGE_KEYS.layoutPrefs);
  if (prefsRec) { const r = await call(url(...prefsRec) + '?optional=1'); if (r.ok) take(STORAGE_KEYS.layoutPrefs, await r.json()); else if (r.status !== 404) throw unavailable(r); }
  let chain = Promise.resolve();
  const errors = [], refused = [], notices = [], open = new Map(); // open: key -> { from, mine, conflicts }, a save waiting for the planner's picks
  // `prior`: what the cache held before this write. HTTP 402 is the server's entitlement gate (the project has no plan
  // entry, is archived or read-only): the write did not happen, so the cache goes back and the refusal is kept for
  // takeRefusal(), which the project store turns into a plan refusal.
  // COL-001: schedule data (the project index, a version, its records) is written on the revision this browser read
  // (`base`). HTTP 409 = someone else changed it since: their record is merged with this write, three ways against `prior`
  // (merge3.js), and the merge is saved; takeNotice() says what was merged. A field both changed is not saved: the cache
  // takes their record, the write waits in `open` and the refusal (code 'conflict') lists the fields for resolve(key, picks).
  // A record that cannot be merged (not JSON, created twice, two new ids in the index) is refused whole, as before.
  // One account is not two colleagues: when the newer version of the record carries this same user id (another tab or
  // device of yours saved first) there is nobody to protect, so the merge is skipped and your newer save goes on top.
  // home-hub SES-009: the chat session list is written on its revision too; on 409 the two lists merge by id (agent/sessions.js
  // mergeSessionLists), so two devices never drop each other's sessions. Pointers and lessons stay last-write-wins.
  // `quiet`: the caller reads conflicts() itself, no refusal is queued.
  const send = (key, method, data, prior, picks, quiet = !!picks) => {
    const [kind, id] = recordOf(key), guarded = kind === 'version' || kind === 'scenario' || kind === 'session' || id === 'index', name = method + ' ' + kind + '/' + id;
    const lost = (theirs, refusal) => { if (cache.get(key) === data) cache.set(key, theirs); if (refusal && !quiet) refused.push({ key, code: 'conflict', ...refusal }); };
    const put = async () => { // → the response when it is not a merge matter, else nothing
      for (let n = 0, text = data, note = null; n < 4; n++) { // ponytail: 4 tries; a colleague saving faster than that leaves an error and the write unsaved
        const theirs = synced.get(key);
        // The writers map is refreshed from every 409 body and ack below, so this sees who holds the record right now.
        const own = user != null && user !== '' && writers.get(key) === user && kind !== 'session';
        if (prior !== theirs && theirs !== undefined && kind === 'session') text = mergeSessionText(prior, data, theirs); // SES-009: by id, never refused
        else if (prior !== theirs && theirs !== undefined && !own) {
          const m = prior === undefined ? null : (await import('./merge3.js')).mergeText(prior, data, theirs, picks);
          if (!m || m.conflicts.some(c => !c.path || (id === 'index' && c.path === 'seq'))) {
            open.delete(key); errors.push(name + ': HTTP 409');
            return lost(theirs, { message: 'Someone else changed this after you opened it. Your change was not saved and their version is kept: reopen it to see theirs, or save again to replace it.' });
          }
          if (m.conflicts.length) {
            open.set(key, { from: prior, mine: data, conflicts: m.conflicts });
            return lost(theirs, { conflicts: m.conflicts, message: 'You and someone else changed the same field (' + m.conflicts.length + '). Nothing was saved and their version is kept: open Team to choose which value to keep.' });
          }
          text = m.text; note = { key, mine: m.mine, theirs: m.theirs };
        }
        const r = await call(url(kind, id), { method, body: JSON.stringify({ data: text, base: stamps.get(key) || '' }) });
        const cur = r.status === 409 && (await r.json().catch(() => ({}))).current;
        if (cur) { synced.set(key, cur.data); stamps.set(key, cur.updatedAt); writers.set(key, cur.updatedBy ?? null); continue; }
        if (!r.ok) return r;
        const ack = await r.json();
        stamps.set(key, ack.updatedAt); synced.set(key, text); writers.set(key, ack.updatedBy ?? user); open.delete(key);
        if (cache.get(key) === data || cache.get(key) === theirs) cache.set(key, text);
        if (note) notices.push(note);
        return;
      }
      errors.push(name + ': HTTP 409');
    };
    chain = chain.then(() => (guarded && method === 'PUT' ? put() : call(url(kind, id), { method, ...(method === 'PUT' ? { body: JSON.stringify({ data }) } : {}) })))
      .then(async (r) => {
        if (!r) return;
        if (r.ok) { if (method !== 'PUT') { stamps.delete(key); synced.delete(key); } return; }
        if (r.status === 402) {
          const j = await r.json().catch(() => ({}));
          if (prior === undefined) cache.delete(key); else cache.set(key, prior);
          refused.push({ key, message: j.message || j.error || 'The plan service refused this change.', code: j.code || 'entitlement' });
          errors.push(name + ': HTTP 402');
        } else if (!(method === 'DELETE' && r.status === 404)) errors.push(name + ': HTTP ' + r.status);
      })
      .catch((e) => { errors.push(name + ': ' + e.message); });
  };
  return {
    mode: 'remote', org, errors,
    getItem: (k) => (recordOf(k) ? (cache.has(k) ? cache.get(k) : null) : local.getItem(k)),
    // `from` (live.js): the text this value was edited from, when that is not what the cache holds
    setItem: (k, v, from) => { if (!recordOf(k)) return local.setItem(k, v); const prior = from !== undefined ? from : cache.has(k) ? cache.get(k) : undefined; cache.set(k, String(v)); send(k, 'PUT', String(v), prior, undefined, from !== undefined); },
    removeItem: (k) => { if (!recordOf(k)) return local.removeItem(k); cache.delete(k); send(k, 'DELETE'); },
    /** Reads one record again after the writes so far (a colleague saved it); `at` = its revision, skipped when this browser wrote that one. */
    pull: (k, at) => (chain = chain.then(async () => {
      if (at && stamps.get(k) === at) return;
      const r = await call(url(...recordOf(k)) + '?optional=1'), rec = r.ok ? await r.json() : null;
      if (rec && typeof rec.data === 'string') { if (cache.get(k) === synced.get(k)) cache.set(k, rec.data); synced.set(k, rec.data); stamps.set(k, rec.updatedAt); writers.set(k, rec.updatedBy ?? null); } // a write still on its way keeps its text
    }).catch(() => {})),
    /** Resolves when every write so far has reached the server. */
    flush: () => chain,
    /** The oldest write the server refused (402, or a conflict) since the last call ({ key, message, code, conflicts? }), or null. */
    takeRefusal: () => refused.shift() || null,
    /** The oldest merged save since the last call ({ key, mine: [path], theirs: [path] }: whose fields went in), or null. */
    takeNotice: () => notices.shift() || null,
    /** The saves that wait for a choice: [{ key, conflicts: [{ path, base, mine, theirs }] }]. */
    conflicts: () => [...open].map(([key, o]) => ({ key, conflicts: o.conflicts })),
    /** Settles a waiting save: picks = { [path]: 'mine' | 'theirs' }. Saves when every field is picked → the conflicts still open. */
    resolve: (k, picks) => { const o = open.get(k); if (o) send(k, 'PUT', o.mine, o.from, picks); return chain.then(() => (open.get(k) || { conflicts: [] }).conflicts); },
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
  try { me = (await readAccount({ fetchImpl })).me; } catch { me = null; }
  const org = me && me.user && pickOrg(me, savedOrg(local)); // T-10-02: the organisation picked in the header switcher
  // The audit trail names the signed-in member (never the 'local user' literal) and goes to the organisation's log.
  if (!org) { setAuditContext({ user: null, org: null }); return { mode: 'local', storage: local, reason: 'signed out' }; }
  setAuditContext({ user: me.user, org: org.id, fetchImpl });
  syncLocalAudit({ storage: local }).catch(() => {}); // rows written while signed out or offline go up once
  try { return { mode: 'remote', storage: await open({ org: org.id, fetchImpl, local, user: me.user.id || null }), user: me.user, reason: 'signed in' }; }
  catch (e) { return { mode: 'local', storage: local, reason: e.message, failed: true }; } // failed: signed in but the server's projects did not open, so the page shows this browser's copy only
}
