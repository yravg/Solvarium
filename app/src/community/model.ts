// COM-002: the pure model of the Community screens: relative age, initials, the state a link carries, the filters and status tab counts of a
// channel page, the row anatomy, a post's status, who may mark an answer, one level of reply nesting, related threads, "maybe already answered",
// the thread of a store listing (COM-006) and the sandbox hash check. No React, no DOM: node tests import it (test:community-model).
import { CHANNEL_IDS, TABS, ANSWERABLE } from './channels.ts';

export interface AgeUnits {
  d: string;
  h: string;
  m: string;
  now: string;
}

export interface CommunityUrlState {
  ch: string;
  tab: string;
  q: string;
  post: string | null;
}

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export function relAge(iso: string, now = Date.now(), u: AgeUnits = { d: 'd', h: 'h', m: 'm', now: 'now' }): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  const ms = Math.max(0, now - at);
  if (ms < MIN) return u.now;
  if (ms < HOUR) return Math.floor(ms / MIN) + u.m;
  if (ms < DAY) return Math.floor(ms / HOUR) + u.h + ' ' + Math.floor((ms % HOUR) / MIN) + u.m;
  if (ms < 30 * DAY) return Math.floor(ms / DAY) + u.d + ' ' + Math.floor((ms % DAY) / HOUR) + u.h;
  return new Date(at).toISOString().slice(0, 10);
}

export function initials(name?: string | null): string {
  const w = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[w.length - 1][0]).toUpperCase();
}
const AV = ['#0A7473', '#C4472A', '#4A6E62', '#C88A2D', '#1F4E8C', '#6A4A8C', '#2F6B4F'];
export const avatarBg = (ini: string, staff?: boolean | null): string => (staff ? '#171717' : AV[(String(ini).charCodeAt(0) + (String(ini).charCodeAt(1) || 0)) % AV.length]);

const POST_ID = /^[A-Za-z0-9_-]{1,64}$/;
export function encodeState({ ch = 'all', tab = 'all', q = '', post = null }: Partial<CommunityUrlState> = {}): string {
  const u = new URLSearchParams();
  if (ch && ch !== 'all') u.set('ch', ch);
  if (tab && tab !== 'all') u.set('tab', tab);
  if (q) u.set('q', String(q).slice(0, 120));
  if (post) u.set('post', post);
  return u.toString();
}
export function decodeState(s?: string | null): CommunityUrlState {
  const u = new URLSearchParams(String(s || ''));
  const ch = u.get('ch'), tab = u.get('tab'), post = u.get('post');
  return { ch: ch && CHANNEL_IDS.includes(ch) ? ch : 'all', tab: tab && TABS.includes(tab) ? tab : 'all', q: String(u.get('q') || '').slice(0, 120), post: post && POST_ID.test(post) ? post : null };
}

const hit = (p: any, q: string): boolean => !q || (p.title + ' ' + p.body).toLowerCase().includes(String(q).toLowerCase());
const inCh = (p: any, ch: string): boolean => !ch || ch === 'all' || p.channel === ch;
const latest = (a: any, b: any): number => Date.parse(b.activityAt || b.createdAt) - Date.parse(a.activityAt || a.createdAt);
export function filterPosts(posts: readonly any[] | null | undefined, { ch = 'all', tab = 'all', q = '' }: { ch?: string; tab?: string; q?: string } = {}): any[] {
  return (posts || []).filter(p => !p.hidden && inCh(p, ch) && (tab === 'all' || p.status === tab) && hit(p, q)).sort(latest);
}
export function tabCounts(posts: readonly any[] | null | undefined, { ch = 'all', q = '' }: { ch?: string; q?: string } = {}): Record<string, number> {
  const base = (posts || []).filter(p => !p.hidden && inCh(p, ch) && hit(p, q));
  return Object.fromEntries(TABS.map(t => [t, t === 'all' ? base.length : base.filter(p => p.status === t).length]));
}
const ageUnits = (t: (k: string, v?: Record<string, unknown>) => string): AgeUnits => ({ d: t('ws.com.u_d'), h: t('ws.com.u_h'), m: t('ws.com.u_m'), now: t('ws.com.u_now') });
export function rowOf(p: any, { now = Date.now(), t }: { now?: number; t: (k: string, v?: Record<string, unknown>) => string }) {
  const people = [p.author, ...(p.participants || [])].filter(Boolean).slice(0, 2);
  return {
    id: p.id, title: p.title, excerpt: String(p.body || '').replace(/\s+/g, ' ').slice(0, 280), age: relAge(p.activityAt || p.createdAt, now, ageUnits(t)),
    avatars: people.map((x: any) => { const ini = x.initials || initials(x.name); return { ini, bg: avatarBg(ini, x.staff), name: x.name }; }),
    replies: t(p.replies === 1 ? 'ws.com.reply_1' : 'ws.com.replies_n', { n: p.replies || 0 }),
    status: p.status || null, type: t('ws.com.type_' + p.type),
    repro: p.repro ? t('ws.com.repro_chip', { n: p.repro.activities, profile: p.repro.profile }) : null,
    card: p.card || null, staff: !!p.staffReplied, locked: !!p.locked, same: p.same || 0, views: p.views || 0, emoji: p.emoji || {}, channel: p.channel,
  };
}

export function statusOf(p: any): string | null {
  if (p.status) return p.status;
  return ANSWERABLE.has(p.type) ? (p.answerId ? 'answered' : 'open') : null;
}
export const canAnswer = (p: any, me: any): boolean => !!(me && p && p.author && p.author.id === me.id && ANSWERABLE.has(p.type) && !p.locked);
export function threadOf(comments: readonly any[] | null | undefined): any[] {
  const byId = new Map((comments || []).map(c => [c.id, c]));
  const top = (c: any) => { let x = c, n = 0; while (x.parentId && byId.has(x.parentId) && n++ < 50) x = byId.get(x.parentId); return x; };
  const old = (a: any, b: any) => Date.parse(a.createdAt) - Date.parse(b.createdAt);
  const roots = (comments || []).filter(c => !c.parentId || !byId.has(c.parentId)).sort(old);
  return roots.map(r => ({ ...r, children: (comments || []).filter(c => c !== r && c.parentId && top(c) === r).sort(old) }));
}
const STOP = new Set(['with', 'that', 'this', 'from', 'what', 'when', 'which', 'does', 'have', 'into', 'there', 'their', 'after', 'before', 'about', 'should', 'would', 'could', 'yang', 'dengan', 'untuk', 'pada', 'dari']);
const words = (s: unknown): Set<string> => new Set(String(s || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)?.filter(w => !STOP.has(w)) || []);
const overlap = (a: Set<string>, b: Set<string>): number => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
export function relatedOf(posts: readonly any[] | null | undefined, post: any, n = 3): any[] {
  const w = words(post.title + ' ' + post.body);
  return (posts || []).filter(p => p.id !== post.id && !p.hidden && p.channel === post.channel)
    .map(p => ({ p, s: overlap(w, words(p.title + ' ' + p.body)) })).sort((a, b) => b.s - a.s || latest(a.p, b.p)).slice(0, n).map(x => x.p);
}
const answered = (p: any): boolean => !!p.answerId || p.status === 'completed' || p.status === 'closed';
export function maybeAnswered(posts: readonly any[] | null | undefined, title: string, n = 3): any[] {
  const w = words(title);
  if (w.size < 2) return [];
  return (posts || []).filter(p => !p.hidden && answered(p)).map(p => ({ p, s: overlap(w, words(p.title)) })).filter(x => x.s >= 2)
    .sort((a, b) => b.s - a.s).slice(0, n).map(x => x.p);
}
export function searchPosts(posts: readonly any[] | null | undefined, text: string, n = 3): any[] {
  const w = words(text);
  return (posts || []).filter(p => !p.hidden).map(p => ({ p, s: overlap(w, words(p.title + ' ' + p.body)) })).filter(x => x.s >= 1)
    .sort((a, b) => b.s - a.s || Number(answered(b.p)) - Number(answered(a.p)) || latest(a.p, b.p)).slice(0, n).map(x => x.p);
}
export const threadForListing = (posts: readonly any[] | null | undefined, key: string) => (posts || []).find(p => p.listing === key && !p.hidden) || null;
export const sandboxResult = (pack: any, opened: any) => ({ same: !!(pack && opened && pack.hash && pack.hash === opened.hash), hash: pack && pack.hash, theirs: opened && opened.hash });

const days = (v: unknown): string => String(Math.round((Number(v) || 0) * 10) / 10) + ' d';
export const packLines = (pack: any, n = 4): string[] => ((pack && pack.project && pack.project.activities) || []).slice(0, n).map((a: any) => {
  const p = (a.preds || [])[0];
  return [a.id, a.name && a.name !== a.id ? a.name : '', days(a.dur), p ? (p.type || 'FS') + ' ' + p.id + (p.lag ? ' ' + (p.lag > 0 ? '+' : '') + p.lag + ' d' : '') : ''].filter(Boolean).join('  ');
});
export function packCard(pack: any) {
  if (!pack) return null;
  const c = pack.counts || {};
  return { activities: c.activities || 0, links: c.links || 0, calendars: c.calendars || 0, profile: pack.profile || 'day', engine: pack.engine || 'js', dataDate: pack.dataDate || null,
    stamp: pack.stamp || '', scope: pack.scope || 'whole', hash: pack.resultHash || null, options: { names: !pack.options || pack.options.anonymise !== false }, lines: packLines(pack), full: pack };
}
