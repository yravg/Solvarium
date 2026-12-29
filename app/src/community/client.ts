// COM-002: the Community client of the screens F174-F177 on the REST contract of server/community.mjs (communityRoutes, PRD 7.1):
//
//   GET  /api/community/me                      -> { user: { id, name, staff, orgs } }      401 = signed out; no JSON = no community service here
//   GET  /api/community/channels                -> { groups: [{ channels: [{ id, following }] }], staff }
//   GET  /api/community/posts?channel=&status=&q=&listing=&limit= -> { posts, counts }   counts per status (display names) + all
//   GET  /api/community/posts/:id               -> { post (body, reproPack, attachment), comments, mine: { reactions, following } }
//   POST /api/community/posts                   { channel, type, title, body (HTML), repro?, org?, listing?, attachment? } -> post
//   POST /api/community/posts/:id/comments      { body, parentId? } -> comment
//   POST /api/community/posts/:id/react         { kind: 'same' | 'helpful', on, commentId? } -> { reactions, mine }
//   POST /api/community/posts/:id/accept        { commentId } -> post                       the poster or a moderator
//   PUT  /api/community/posts/:id/status        { status } -> post                          staff (a company post: its owners)
//   POST /api/community/posts/:id/mod           { action: hide | unhide | lock | unlock | move | merge, channel?, into?, reason? } -> post
//   POST | DELETE /api/community/subscriptions  { target: 'channel:<id>' | 'post:<id>' }
//   GET  /api/community/mod/reports             -> { reports }                              moderators
//   POST /api/community/reports                 { postId, reason }
//
// The screens keep their own shape (channel ids of channels.js, status slugs, string ids, plain-text bodies); `postIn` / `commentIn` below
// are the one adapter from the server's outPost / outComment. Errors: { error } with 400 VALIDATION, 401 SIGNED_OUT, 403 FORBIDDEN,
// 404 NOT_FOUND, 409 CONFLICT, 413 TOO_LARGE, 429 RATE_LIMITED, else INTERNAL.
// Without a server (static and single-file builds, the dev server) the client is offline: it reads the cached copy of the last server
// posts (50) or the seeded community, refuses every write with OFFLINE, and keeps drafts in this browser (PRD 7.1 "cached read-only view").
import { bestEffort } from '../util/safe.ts';
import { CHANNEL_IDS, WIRE, STATUSES } from './channels.ts';
import { filterPosts, tabCounts, packCard } from './model.ts';
import { seedPosts, seedComments, SEED_REPORTS } from './seed.ts';
import { EMOJI_KINDS, emojiCounts } from './reactions.js';

export const OFFLINE = 'OFFLINE';
const CODE: Record<number, string> = { 400: 'VALIDATION', 401: 'SIGNED_OUT', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'TOO_LARGE', 429: 'RATE_LIMITED' };
const CACHE = 'solvarium.community.cache.v2', DRAFTS = 'solvarium.community.drafts.v1', CACHE_N = 50;
export class CommunityError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
const isJson = (r: any): boolean => /json/i.test((r.headers && r.headers.get && r.headers.get('content-type')) || '');

const CH_IN: Record<string, string> = Object.fromEntries(Object.entries(WIRE).map(([a, w]) => [w, a]));
export const chOut = (id: string): string => WIRE[id] || id;
export const chIn = (id: string): string => CH_IN[id] || id;
const ST_OUT: Record<string, string> = Object.fromEntries(STATUSES.map(s => [s, s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ')]));
const ST_IN: Record<string, string> = Object.fromEntries(Object.entries(ST_OUT).map(([s, d]) => [d, s]));
const TYPE_IN: Record<string, string> = { howto: 'question' };
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const htmlText = (html: unknown): string => String(html == null ? '' : html)
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h3|h4|blockquote|pre)>/gi, '\n\n').replace(/<li>/gi, '- ').replace(/<[^>]*>/g, '')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m))
  .replace(/\n{3,}/g, '\n\n').trim();
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const textHtml = (text: unknown): string => String(text || '').trim().split(/\n\s*\n/).map(p => '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>').join('');
const mineEmoji = (mine: any, commentId: string | null) => EMOJI_KINDS.filter((k: string) => mineOf(mine, k, commentId));
const sid = (v: unknown): string | null => (v == null ? null : String(v));
const mineOf = (mine: any, kind: string, commentId: string | null): boolean => !!(mine && (mine.reactions || []).some((r: any) => r.kind === kind && sid(r.commentId) === sid(commentId)));
export function postIn(p: any, mine: any = null) {
  const re = p.reactions || {};
  return {
    id: String(p.id), channel: chIn(p.channel), type: TYPE_IN[p.type] || p.type, title: p.title, body: p.body != null ? htmlText(p.body) : (p.excerpt || ''),
    status: ST_IN[p.status] || null, author: { id: p.authorId, name: p.author }, participants: [] as any[], createdAt: p.createdAt, activityAt: p.updatedAt || p.createdAt,
    emoji: emojiCounts(re), mineEmoji: mineEmoji(mine, null), replies: p.replies || 0, staffReplied: !!p.staffReplied, same: re.same || 0, mineSame: mineOf(mine, 'same', null), following: !!(mine && mine.following), followers: null,
    answerId: sid(p.accepted), locked: !!p.locked, hidden: !!p.hidden, mergedInto: sid(p.mergedInto), card: p.card || null, company: p.company || null, listing: p.listing || null,
    attachment: p.attachment || null, org: p.org ?? null,
    repro: p.reproPack ? packCard(p.reproPack) : p.repro ? { activities: p.repro.activities, profile: p.repro.profile, stamp: p.repro.stamp, hash: p.repro.resultHash } : null,
  };
}
export const commentIn = (c: any, mine: any = null) => ({
  id: String(c.id), postId: String(c.postId), parentId: sid(c.parentId), author: { id: c.authorId, name: c.author, staff: !!c.staff }, body: htmlText(c.body), createdAt: c.createdAt,
  helpful: (c.reactions && c.reactions.helpful) || 0, mineHelpful: mineOf(mine, 'helpful', c.id), emoji: emojiCounts(c.reactions), mineEmoji: mineEmoji(mine, c.id), staff: !!c.staff, system: !!c.system, hidden: !!c.hidden, diff: null,
});
const num = (v: unknown): number | undefined => (v == null || v === '' ? undefined : Number(v));

export interface CreateCommunityClientOpts {
  fetch?: (...args: any[]) => Promise<any>;
  base?: string;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  now?: () => number;
}

export function createClient({ fetch: f = (...a: any[]) => (globalThis.fetch as any)(...a), base = '/api/community', storage = globalThis.localStorage, now = () => Date.now() }: CreateCommunityClientOpts = {}) {
  let mode = 'unknown', me: any = null;
  const subs = new Set<(ev: any) => void>(), mem: Record<string, any> = {};
  const get = (k: string, d: any) => { try { const v = storage && storage.getItem(k); return v == null ? (mem[k] ?? d) : JSON.parse(v); } catch { return mem[k] ?? d; } };
  const put = (k: string, v: any) => { mem[k] = v; try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch (e) { bestEffort('blocked storage: kept in memory for this session')(e); } };
  const emit = (ev: any) => { for (const fn of [...subs]) { try { fn(ev); } catch (e) { bestEffort('a window never breaks the client')(e); } } };

  async function req(method: string, path: string, body?: unknown) {
    let r: any;
    try { r = await f(base + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (e: any) { throw new CommunityError(OFFLINE, (e && e.message) || 'network'); }
    if (!isJson(r)) throw new CommunityError(OFFLINE, 'no community service at ' + base);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new CommunityError(CODE[r.status] || 'INTERNAL', j.error || 'HTTP ' + r.status);
    return j;
  }
  const write = async (method: string, path: string, body: unknown, ev: any) => {
    if (mode !== 'server') throw new CommunityError(OFFLINE, 'offline');
    const j = await req(method, path, body);
    emit(ev);
    return j;
  };
  const P = (id: string): string => '/posts/' + encodeURIComponent(id);

  const cache = () => get(CACHE, null);
  const slim = (p: any) => ({ ...p, attachment: p.attachment ? { kind: p.attachment.kind, name: p.attachment.name } : null, repro: p.repro ? { ...p.repro, full: null } : null });
  const remember = (posts?: any[], comments?: Record<string, any>) => {
    const c = cache() || { posts: [], comments: {} }, byId = new Map<string, any>(c.posts.map((p: any) => [p.id, p]));
    for (const p of posts || []) byId.set(p.id, slim(p));
    const keep = [...byId.values()].sort((a, b) => Date.parse(b.activityAt || b.createdAt) - Date.parse(a.activityAt || a.createdAt)).slice(0, CACHE_N);
    const ids = new Set(keep.map(p => p.id)), cm = Object.fromEntries(Object.entries({ ...c.comments, ...(comments || {}) }).filter(([k]) => ids.has(k)));
    put(CACHE, { posts: keep, comments: cm, at: now() });
  };
  const offPosts = (): any[] => { const c = cache(); return c && c.posts.length ? c.posts : seedPosts(now()); };
  const offComments = (id: string): any[] => { const c = cache(); return c && c.posts.length ? (c.comments[id] || []) : seedComments(now()).filter(x => x.postId === id); };

  const api = {
    async connect() {
      try { const j = await req('GET', '/me'); me = j.user ? { ...j.user, admin: !!j.user.staff } : null; mode = 'server'; }
      catch (e: any) { me = null; mode = e && e.code === 'SIGNED_OUT' ? 'signedout' : 'offline'; }
      emit({ type: 'mode' });
      return mode;
    },
    mode: () => mode,
    me: () => me,
    onChange(fn: (ev: any) => void) { subs.add(fn); return () => subs.delete(fn); },
    async channels() {
      if (mode === 'server') {
        try {
          const res = await req('GET', '/channels');
          const groups = (res && res.groups) || [];
          if (groups.length) {
            return groups.flatMap((g: any) => g.channels.map((c: any) => ({ id: chIn(c.id), unread: 0, following: !!c.following })));
          }
        } catch (e) { bestEffort('community channels: the built-in list')(e); }
      }
      return CHANNEL_IDS.map(id => ({ id, unread: 0, following: false }));
    },
    async list({ ch = 'all', tab = 'all', q = '', listing = '' }: { ch?: string; tab?: string; q?: string; listing?: string } = {}) {
      if (mode === 'server') {
        const u = new URLSearchParams({ limit: '50' });
        if (ch !== 'all') u.set('channel', chOut(ch));
        if (tab !== 'all' && ST_OUT[tab]) u.set('status', ST_OUT[tab]);
        if (q) u.set('q', q);
        if (listing) u.set('listing', listing);
        let j: any = null;
        try { j = await req('GET', '/posts?' + u); } catch (e) { bestEffort('community posts: the seeded copy')(e); }
        const serverPosts = (j && j.posts) || [];
        const hasContent = serverPosts.length > 0 || (j && j.counts && j.counts.all > 0);
        if (hasContent) {
          const posts = serverPosts.map((p: any) => postIn(p)), counts: Record<string, number> = { all: (j.counts && j.counts.all) || 0 };
          for (const s of STATUSES) counts[s] = (j.counts && j.counts[ST_OUT[s]]) || 0;
          remember(posts);
          return { posts, counts, offline: false };
        }
      }
      const all = offPosts().filter(p => !listing || p.listing === listing);
      return { posts: filterPosts(all, { ch, tab, q }), counts: tabCounts(all, { ch, q }), offline: mode !== 'server' };
    },
    async all() { return mode === 'server' ? (await api.list({})).posts : offPosts().filter(p => !p.hidden); },
    async get(id: string) {
      if (mode === 'server') {
        try {
          const j = await req('GET', P(id)), post = postIn(j.post, j.mine), comments = (j.comments || []).map((c: any) => commentIn(c, j.mine));
          remember([post], { [post.id]: comments });
          return { post, comments };
        } catch (e) { bestEffort('community post: the seeded copy')(e); }
      }
      const post = offPosts().find(p => p.id === id);
      if (!post) throw new CommunityError('NOT_FOUND', 'post ' + id);
      return { post, comments: offComments(id) };
    },
    async post(d?: Record<string, any> | null) {
      const data = d || {};
      const org = data.visibility === 'company' && me && me.orgs && me.orgs[0] ? me.orgs[0].id : undefined;
      const body = { channel: chOut(data.channel), type: data.type, title: data.title, body: textHtml(data.body) + (data.footer ? '<p><code>' + esc(String(data.footer)) + '</code></p>' : ''),
        repro: data.repro || undefined, org, card: data.card || undefined, listing: data.listing || undefined, attachment: data.attachment || undefined };
      return { post: postIn(await write('POST', '/posts', body, { type: 'post' })) };
    },
    reply: async (id: string, { body, parentId = null }: { body: string; parentId?: string | number | null }) => ({ comment: commentIn(await write('POST', P(id) + '/comments', { body: textHtml(body), parentId: num(parentId) }, { type: 'reply', id })) }),
    async react(id: string, { kind, on, commentId = null }: { kind: string; on?: boolean; commentId?: string | number | null }) {
      const r = await write('POST', P(id) + '/react', { kind, on: !!on, commentId: num(commentId) }, { type: 'react', id });
      return { count: (r.reactions && r.reactions[kind]) || 0, mine: !!r.mine };
    },
    async follow(target: string, on?: boolean) {
      const [k, v] = String(target).split(':'), t = k + ':' + (k === 'channel' ? chOut(v) : v);
      await write(on ? 'POST' : 'DELETE', '/subscriptions?target=' + encodeURIComponent(t), { target: t }, { type: 'follow', target });
      return { on: !!on };
    },
    answer: async (id: string, commentId?: string | number | null) => ({ post: postIn(await write('POST', P(id) + '/accept', { commentId: num(commentId) ?? null }, { type: 'answer', id })) }),
    async moderate(id: string, action: string, args: Record<string, any> = {}) {
      const r = action === 'status'
        ? await write('PUT', P(id) + '/status', { status: (args.status && ST_OUT[args.status]) || '', note: args.note }, { type: 'moderate', id })
        : await write('POST', P(id) + '/mod', { action, channel: args.channel ? chOut(args.channel) : undefined, into: num(args.into), reason: args.reason }, { type: 'moderate', id });
      return { post: postIn(r) };
    },
    report: (id: string, reason: string) => write('POST', '/reports', { postId: num(id), reason }, { type: 'report', id }),
    async reports() {
      if (mode === 'server') return ((await req('GET', '/mod/reports')).reports || []).map((r: any) => ({ id: r.id, postId: String(r.postId), reason: r.reason, by: r.by, at: r.at }));
      return SEED_REPORTS.map(r => ({ postId: r.postId, reason: r.reason, by: r.by, at: new Date(now() - r.minutes * 60000).toISOString() }));
    },
    drafts: {
      list: () => get(DRAFTS, []),
      save(draft: any, id: string | null = null) {
        const rec = { id: id || 'd' + now().toString(36) + Math.random().toString(36).slice(2, 6), savedAt: new Date(now()).toISOString(), draft };
        put(DRAFTS, [rec, ...get(DRAFTS, []).filter((d: any) => d.id !== rec.id)].slice(0, 20));
        return rec;
      },
      remove(id: string) { put(DRAFTS, get(DRAFTS, []).filter((d: any) => d.id !== id)); },
    },
  };
  return api;
}

let shared: ReturnType<typeof createClient> | null = null;
export const getClient = () => shared || (shared = createClient());
