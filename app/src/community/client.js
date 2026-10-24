// COM-002: the Community client of the screens F174-F177 on the REST contract of server/community.mjs (PRD 7.1, track com-server):
//
//   GET  /api/community/me                      -> { user: { id, name, staff, admin } }   401 = signed out; no JSON = no community service here
//   GET  /api/community/channels                -> { channels: [{ id, unread, following }] }
//   GET  /api/community/posts?channel=&status=&q= -> { posts, counts }                    counts per status tab (model.js TABS)
//   GET  /api/community/posts/:id               -> { post, comments }
//   POST /api/community/posts                   { channel, type, title, body, visibility, repro?, attachment?, listing?, context? } -> { post }
//                                               listing = a store listing key: that post is the listing's Discussion tab (COM-006)
//   POST /api/community/posts/:id/comments      { body, parentId?, repro? } -> { comment }
//   POST /api/community/posts/:id/reactions     { kind: 'same' | 'helpful', on, commentId? } -> { count, mine }
//   PUT  /api/community/subscriptions           { target: 'channel:<id>' | 'post:<id>', on } -> { on, followers }
//   POST /api/community/posts/:id/answer        { commentId } -> { post }                  the poster only
//   POST /api/community/posts/:id/moderate      { action: hide | unhide | lock | unlock | move | merge | status, channel?, into?, status? } -> { post }
//   GET  /api/community/reports                 -> { reports: [{ postId, reason, by, at }] }   moderators
//   POST /api/community/posts/:id/report        { reason } -> { ok }
//
// Errors: { error } with 400 VALIDATION, 401 SIGNED_OUT, 403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT, 429 RATE_LIMITED, else INTERNAL.
// Without a server (static and single-file builds, the dev server) the client is offline: it reads the cached copy of the last server
// posts (50) or the seeded community, refuses every write with OFFLINE, and keeps drafts in this browser (PRD 7.1 "cached read-only view").
import { CHANNEL_IDS } from './channels.js';
import { filterPosts, tabCounts } from './model.js';
import { seedPosts, seedComments, SEED_REPORTS } from './seed.js';

export const OFFLINE = 'OFFLINE';
const CODE = { 400: 'VALIDATION', 401: 'SIGNED_OUT', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'RATE_LIMITED' };
const CACHE = 'solvarium.community.cache.v1', DRAFTS = 'solvarium.community.drafts.v1', CACHE_N = 50;
export class CommunityError extends Error { constructor(code, message) { super(message); this.code = code; } }
const isJson = (r) => /json/i.test((r.headers && r.headers.get && r.headers.get('content-type')) || '');

export function createClient({ fetch: f = (...a) => globalThis.fetch(...a), base = '/api/community', storage = globalThis.localStorage, now = () => Date.now() } = {}) {
  let mode = 'unknown', me = null;
  const subs = new Set(), mem = {};
  const get = (k, d) => { try { const v = storage && storage.getItem(k); return v == null ? (mem[k] ?? d) : JSON.parse(v); } catch { return mem[k] ?? d; } };
  const put = (k, v) => { mem[k] = v; try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch { /* blocked storage: kept in memory for this session */ } };
  const emit = (ev) => { for (const fn of [...subs]) { try { fn(ev); } catch { /* a window never breaks the client */ } } };

  async function req(method, path, body) {
    let r;
    try { r = await f(base + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw new CommunityError(OFFLINE, (e && e.message) || 'network'); }
    if (!isJson(r)) throw new CommunityError(OFFLINE, 'no community service at ' + base);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new CommunityError(CODE[r.status] || 'INTERNAL', j.error || 'HTTP ' + r.status);
    return j;
  }
  const write = async (method, path, body, ev) => {
    if (mode !== 'server') throw new CommunityError(OFFLINE, 'offline');
    const j = await req(method, path, body);
    emit(ev);
    return j;
  };

  // ---------- the offline copy ----------
  const cache = () => get(CACHE, null);
  const remember = (posts, comments) => {
    const c = cache() || { posts: [], comments: {} }, byId = new Map(c.posts.map(p => [p.id, p]));
    for (const p of posts || []) byId.set(p.id, p);
    const keep = [...byId.values()].sort((a, b) => Date.parse(b.activityAt || b.createdAt) - Date.parse(a.activityAt || a.createdAt)).slice(0, CACHE_N);
    const ids = new Set(keep.map(p => p.id)), cm = Object.fromEntries(Object.entries({ ...c.comments, ...(comments || {}) }).filter(([k]) => ids.has(k)));
    put(CACHE, { posts: keep, comments: cm, at: now() });
  };
  const offPosts = () => { const c = cache(); return c && c.posts.length ? c.posts : seedPosts(now()); };
  const offComments = (id) => { const c = cache(); return c && c.posts.length ? (c.comments[id] || []) : seedComments(now()).filter(x => x.postId === id); };

  const api = {
    async connect() {
      try { const j = await req('GET', '/me'); me = j.user || null; mode = 'server'; }
      catch (e) { me = null; mode = e.code === 'SIGNED_OUT' ? 'signedout' : 'offline'; }
      emit({ type: 'mode' });
      return mode;
    },
    mode: () => mode,
    me: () => me,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    async channels() {
      if (mode === 'server') return (await req('GET', '/channels')).channels || [];
      return CHANNEL_IDS.map(id => ({ id, unread: 0, following: false }));
    },
    async list({ ch = 'all', tab = 'all', q = '' } = {}) {
      if (mode === 'server') {
        const u = new URLSearchParams(); if (ch !== 'all') u.set('channel', ch); if (tab !== 'all') u.set('status', tab); if (q) u.set('q', q);
        const j = await req('GET', '/posts' + (u.toString() ? '?' + u : ''));
        remember(j.posts);
        return { posts: j.posts || [], counts: j.counts || tabCounts(j.posts, { ch, q }), offline: false };
      }
      const all = offPosts();
      return { posts: filterPosts(all, { ch, tab, q }), counts: tabCounts(all, { ch, q }), offline: true };
    },
    async all() { return mode === 'server' ? (await api.list({})).posts : offPosts().filter(p => !p.hidden); },
    async get(id) {
      if (mode === 'server') { const j = await req('GET', '/posts/' + encodeURIComponent(id)); remember([j.post], { [id]: j.comments || [] }); return { post: j.post, comments: j.comments || [] }; }
      const post = offPosts().find(p => p.id === id);
      if (!post) throw new CommunityError('NOT_FOUND', 'post ' + id);
      return { post, comments: offComments(id) };
    },
    post: (draft) => write('POST', '/posts', draft, { type: 'post' }),
    reply: (id, { body, parentId = null, repro = null }) => write('POST', '/posts/' + encodeURIComponent(id) + '/comments', { body, parentId, repro }, { type: 'reply', id }),
    react: (id, { kind, on, commentId = null }) => write('POST', '/posts/' + encodeURIComponent(id) + '/reactions', { kind, on: !!on, commentId }, { type: 'react', id }),
    follow: (target, on) => write('PUT', '/subscriptions', { target, on: !!on }, { type: 'follow', target }),
    answer: (id, commentId) => write('POST', '/posts/' + encodeURIComponent(id) + '/answer', { commentId }, { type: 'answer', id }),
    moderate: (id, action, args = {}) => write('POST', '/posts/' + encodeURIComponent(id) + '/moderate', { ...args, action }, { type: 'moderate', id }),
    report: (id, reason) => write('POST', '/posts/' + encodeURIComponent(id) + '/report', { reason }, { type: 'report', id }),
    async reports() {
      if (mode === 'server') return (await req('GET', '/reports')).reports || [];
      return SEED_REPORTS.map(r => ({ postId: r.postId, reason: r.reason, by: r.by, at: new Date(now() - r.minutes * 60000).toISOString() }));
    },
    // drafts stay in this browser in every mode (a draft is never sent until Post)
    drafts: {
      list: () => get(DRAFTS, []),
      save(draft, id = null) {
        const rec = { id: id || 'd' + now().toString(36) + Math.random().toString(36).slice(2, 6), savedAt: new Date(now()).toISOString(), draft };
        put(DRAFTS, [rec, ...get(DRAFTS, []).filter(d => d.id !== rec.id)].slice(0, 20));
        return rec;
      },
      remove(id) { put(DRAFTS, get(DRAFTS, []).filter(d => d.id !== id)); },
    },
  };
  return api;
}

// one client for the four windows, so a post written in the composer refreshes the channel page
let shared = null;
export const getClient = () => shared || (shared = createClient());
