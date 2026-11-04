// COM-002: the pure model of the Community screens: relative age, initials, the state a link carries, the filters and status tab counts of a
// channel page, the row anatomy, a post's status, who may mark an answer, one level of reply nesting, related threads, "maybe already answered",
// the thread of a store listing (COM-006) and the sandbox hash check. No React, no DOM: node tests import it (test:community-model).
import { CHANNEL_IDS, TABS, ANSWERABLE } from './channels.js';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** '2h 10m', '58m', '1d 11h', 'now'; a date (yyyy-mm-dd) after 30 days. Units are the caller's (en d / h / m, id h / j / m). */
export function relAge(iso, now = Date.now(), u = { d: 'd', h: 'h', m: 'm', now: 'now' }) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  const ms = Math.max(0, now - at);
  if (ms < MIN) return u.now;
  if (ms < HOUR) return Math.floor(ms / MIN) + u.m;
  if (ms < DAY) return Math.floor(ms / HOUR) + u.h + ' ' + Math.floor((ms % HOUR) / MIN) + u.m;
  if (ms < 30 * DAY) return Math.floor(ms / DAY) + u.d + ' ' + Math.floor((ms % DAY) / HOUR) + u.h;
  return new Date(at).toISOString().slice(0, 10);
}

export function initials(name) {
  const w = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[w.length - 1][0]).toUpperCase();
}
const AV = ['#0A7473', '#C4472A', '#4A6E62', '#C88A2D', '#1F4E8C', '#6A4A8C', '#2F6B4F'];
/** Avatar colour: staff are ink, everyone else by their initials (stable across screens). */
export const avatarBg = (ini, staff) => (staff ? '#171717' : AV[(String(ini).charCodeAt(0) + (String(ini).charCodeAt(1) || 0)) % AV.length]);

// ---------- the state a link carries (state/viewUrl.js puts it in the address as cm=...) ----------
const POST_ID = /^[A-Za-z0-9_-]{1,64}$/;
export function encodeState({ ch = 'all', tab = 'all', q = '', post = null } = {}) {
  const u = new URLSearchParams();
  if (ch && ch !== 'all') u.set('ch', ch);
  if (tab && tab !== 'all') u.set('tab', tab);
  if (q) u.set('q', String(q).slice(0, 120));
  if (post) u.set('post', post);
  return u.toString();
}
export function decodeState(s) {
  const u = new URLSearchParams(String(s || ''));
  const ch = u.get('ch'), tab = u.get('tab'), post = u.get('post');
  return { ch: CHANNEL_IDS.includes(ch) ? ch : 'all', tab: TABS.includes(tab) ? tab : 'all', q: String(u.get('q') || '').slice(0, 120), post: post && POST_ID.test(post) ? post : null };
}

// ---------- channel page ----------
const hit = (p, q) => !q || (p.title + ' ' + p.body).toLowerCase().includes(String(q).toLowerCase());
const inCh = (p, ch) => !ch || ch === 'all' || p.channel === ch;
const latest = (a, b) => Date.parse(b.activityAt || b.createdAt) - Date.parse(a.activityAt || a.createdAt);
/** Posts of a channel page: channel, status tab, search; latest activity first; hidden posts never list. */
export function filterPosts(posts, { ch = 'all', tab = 'all', q = '' } = {}) {
  return (posts || []).filter(p => !p.hidden && inCh(p, ch) && (tab === 'all' || p.status === tab) && hit(p, q)).sort(latest);
}
/** The count on each status tab (the channel and the search applied, so a tab says what it would show). */
export function tabCounts(posts, { ch = 'all', q = '' } = {}) {
  const base = (posts || []).filter(p => !p.hidden && inCh(p, ch) && hit(p, q));
  return Object.fromEntries(TABS.map(t => [t, t === 'all' ? base.length : base.filter(p => p.status === t).length]));
}
const ageUnits = (t) => ({ d: t('ws.com.u_d'), h: t('ws.com.u_h'), m: t('ws.com.u_m'), now: t('ws.com.u_now') });
/** One row of the list: title, excerpt, age, two avatars, replies, status chip, type, repro pack chip, board card chip, staff replied. */
export function rowOf(p, { now = Date.now(), t }) {
  const people = [p.author, ...(p.participants || [])].filter(Boolean).slice(0, 2);
  return {
    id: p.id, title: p.title, excerpt: String(p.body || '').replace(/\s+/g, ' ').slice(0, 280), age: relAge(p.activityAt || p.createdAt, now, ageUnits(t)),
    avatars: people.map(x => { const ini = x.initials || initials(x.name); return { ini, bg: avatarBg(ini, x.staff), name: x.name }; }),
    replies: t(p.replies === 1 ? 'ws.com.reply_1' : 'ws.com.replies_n', { n: p.replies || 0 }),
    status: p.status || null, type: t('ws.com.type_' + p.type),
    repro: p.repro ? t('ws.com.repro_chip', { n: p.repro.activities, profile: p.repro.profile }) : null,
    card: p.card || null, staff: !!p.staffReplied, locked: !!p.locked, same: p.same || 0, views: p.views || 0, emoji: p.emoji || {}, channel: p.channel,
  };
}

// ---------- post page ----------
/** A question is open / answered; the other types show their status (or none). */
export function statusOf(p) {
  if (p.status) return p.status;
  return ANSWERABLE.has(p.type) ? (p.answerId ? 'answered' : 'open') : null;
}
export const canAnswer = (p, me) => !!(me && p && p.author && p.author.id === me.id && ANSWERABLE.has(p.type) && !p.locked);
/** Replies with one level of nesting (collab.mjs threads by parentId): a reply to a reply joins its top reply, oldest first. */
export function threadOf(comments) {
  const byId = new Map((comments || []).map(c => [c.id, c]));
  const top = (c) => { let x = c, n = 0; while (x.parentId && byId.has(x.parentId) && n++ < 50) x = byId.get(x.parentId); return x; };
  const old = (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt);
  const roots = (comments || []).filter(c => !c.parentId || !byId.has(c.parentId)).sort(old);
  return roots.map(r => ({ ...r, children: (comments || []).filter(c => c !== r && c.parentId && top(c) === r).sort(old) }));
}
const STOP = new Set(['with', 'that', 'this', 'from', 'what', 'when', 'which', 'does', 'have', 'into', 'there', 'their', 'after', 'before', 'about', 'should', 'would', 'could', 'yang', 'dengan', 'untuk', 'pada', 'dari']);
const words = (s) => new Set(String(s || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)?.filter(w => !STOP.has(w)) || []);
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
/** Up to three other threads of the same channel, the most words in common first. */
export function relatedOf(posts, post, n = 3) {
  const w = words(post.title + ' ' + post.body);
  return (posts || []).filter(p => p.id !== post.id && !p.hidden && p.channel === post.channel)
    .map(p => ({ p, s: overlap(w, words(p.title + ' ' + p.body)) })).sort((a, b) => b.s - a.s || latest(a.p, b.p)).slice(0, n).map(x => x.p);
}
const answered = (p) => !!p.answerId || p.status === 'completed' || p.status === 'closed';
/** "Maybe already answered": answered posts whose title shares two or more words with the new title. */
export function maybeAnswered(posts, title, n = 3) {
  const w = words(title);
  if (w.size < 2) return [];
  return (posts || []).filter(p => !p.hidden && answered(p)).map(p => ({ p, s: overlap(w, words(p.title)) })).filter(x => x.s >= 2)
    .sort((a, b) => b.s - a.s).slice(0, n).map(x => x.p);
}
/** PLG-052: the chat agent's community search (read only): posts sharing a word with the text, the most words first, answered ones on a tie. */
export function searchPosts(posts, text, n = 3) {
  const w = words(text);
  return (posts || []).filter(p => !p.hidden).map(p => ({ p, s: overlap(w, words(p.title + ' ' + p.body)) })).filter(x => x.s >= 1)
    .sort((a, b) => b.s - a.s || answered(b.p) - answered(a.p) || latest(a.p, b.p)).slice(0, n).map(x => x.p);
}
/** COM-006: the Discussion tab of a store listing is the thread whose post names the listing's key. */
export const threadForListing = (posts, key) => (posts || []).find(p => p.listing === key && !p.hidden) || null;
/** Open in my sandbox: the hash the reader's sandbox computed against the poster's. */
export const sandboxResult = (pack, opened) => ({ same: !!(pack && opened && pack.hash && pack.hash === opened.hash), hash: pack && pack.hash, theirs: opened && opened.hash });

// ---------- repro packs (community/repro.js format) on screen ----------
const days = (v) => String(Math.round((+v || 0) * 10) / 10) + ' d';
/** The first rows of a pack as they leave the computer: id, name (when not the id), duration, first link. */
export const packLines = (pack, n = 4) => ((pack && pack.project && pack.project.activities) || []).slice(0, n).map(a => {
  const p = (a.preds || [])[0];
  return [a.id, a.name && a.name !== a.id ? a.name : '', days(a.dur), p ? (p.type || 'FS') + ' ' + p.id + (p.lag ? ' ' + (p.lag > 0 ? '+' : '') + p.lag + ' d' : '') : ''].filter(Boolean).join('  ');
});
/** The repro pack card of a post: counts, engine, profile, stamp, data date, result hash, first rows; `full` = the pack Open in my sandbox solves. */
export function packCard(pack) {
  if (!pack) return null;
  const c = pack.counts || {};
  return { activities: c.activities || 0, links: c.links || 0, calendars: c.calendars || 0, profile: pack.profile || 'day', engine: pack.engine || 'js', dataDate: pack.dataDate || null,
    stamp: pack.stamp || '', scope: pack.scope || 'whole', hash: pack.resultHash || null, options: { names: !pack.options || pack.options.anonymise !== false }, lines: packLines(pack), full: pack };
}
