// Community (COM-001, PRD docs/plans/extensions-community.prd.md 7.1 holds the REST contract): channels with flags, posts with
// types and statuses, comments with one reply level, reactions, subscriptions, notifications, search, rate limits and the HTML
// sanitiser. `app` is the tenant key of the service (solvarium; Hub and Milestone join later). A company post (org_id) is visible to
// the members of that organisation only (404 for anyone else); a public post to every signed-in person. Staff = the instance admins;
// a moderator of a post = staff, or an owner of the post's organisation (decision 10.4). Status and moderation changes are audit rows
// (audit.mjs): in the post's organisation, else in the app's community account (community_apps).
// Comments keep collab.mjs's rules (parentId threading, mentionsIn); they live in community_comments because a public post has no
// organisation for collab's comments table. A company post's events go out on collab's stream of that organisation.
import { HttpError } from './auth.mjs';
import { mentionsIn } from './collab.mjs';
import { out as auditOut } from './audit.mjs';
import { FORMAT, packHash, validatePack } from '../app/src/community/repro.js';
import { statusFor, nextStatus, entryFor, releaseNotePosts } from '../app/src/community/statusSync.js';
import { EMOJI_KINDS } from '../app/src/community/reactions.js';


export const APP = 'solvarium';
const RATE = { post: [5, 3600e3], comment: [30, 3600e3], report: [20, 3600e3] };
const MAX = { title: 200, body: 20000, raw: 60000, comment: 10000, repro: 1024 * 1024, reason: 500, attachment: 2 * 1024 * 1024 };
const LISTING = /^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$/; // an extension key (plugins/manifest.js KEY_RE)
const ch = (id, name, desc, flags = {}) => ({ id, name, desc, staffOnly: !!flags.staffOnly, readOnly: !!flags.readOnly });
export const GROUPS = [
  { id: 'community', name: 'Community', badge: null, channels: [
    ch('cpm', 'CPM and scheduling Q&A', 'Ask how a date, a float or a link came out. Attach a repro pack and anyone can open your case in a sandbox.'),
    ch('lev', 'Resources and levelling', 'Levelling rules, Spider RSC, crews, skill pools and priority rules.'),
    ch('cost', 'Cost and earned value', 'Cost loading, EVM, cash flow and funding.'),
    ch('risk', 'Risk and Monte Carlo', 'Distributions, risk events, P50 and P80.'),
    ch('tia', 'Forensics and delay', 'TIA, windows analysis, fragnets and EoT.'),
    ch('par', 'Spider and P6 parity', 'A number that differs from Spider or P6. Each thread links to a parity row.'),
    ch('idea', 'Feature requests', 'Status follows the build board. Ready to test means you can switch it on today.'),
    ch('bug', 'Bug reports', 'Reports from inside the app carry the version, engine and a log.'),
    ch('dev', 'Extensions and API', 'Build windows, commands and engine rules. Ask about the sol API and MCP.'),
    ch('show', 'Showcase', 'Layouts, dashboards and packs others can install. Share only what you may share.'),
    ch('book', 'Training workbook', 'One thread per exercise.'),
  ] },
  { id: 'integrations', name: 'Integrations', badge: 'in progress', channels: [
    ch('xl', 'Excel add-in', 'Solvarium for Excel: sync, field books and contract sheets.'),
    ch('p6', 'P6 and XER', 'Import, export and P6 scheduling options.'),
    ch('sp', 'Spider Project', 'Spider files, minute CPM and RSC.'),
    ch('msp', 'MS Project', 'Microsoft Project files and fields.'),
    ch('ifc', 'IFC and BIM', 'Models, 4D links and quantities.'),
  ] },
  { id: 'blog', name: 'Blog', badge: null, channels: [
    ch('rel', 'Release notes', 'What shipped, from the What\'s new tour.', { staffOnly: true }),
    ch('beta', 'Inside Track', 'Ready to test: switch a new feature on for yourself.', { staffOnly: true }),
  ] },
  { id: 'help', name: 'Help', badge: null, channels: [
    ch('docs', 'Documentation', 'Guides and reference.', { readOnly: true }),
    ch('vid', 'Training videos', 'Short walkthroughs by topic.', { readOnly: true }),
  ] },
];
const CHANNELS = new Map(GROUPS.flatMap(g => g.channels.map(c => [c.id, c])));
export const TYPES = { question: 'Question', howto: 'How do I', calc: 'Calculation question', bug: 'Bug report', feature: 'Feature request', discussion: 'Discussion', announcement: 'Announcement' };
export const STATUSES = ['Under review', 'Planned', 'In progress', 'Ready to test', 'Completed', 'Closed'];
const CARD = /^[A-Z][A-Z0-9]{0,11}(-[A-Z0-9.]{1,12}){0,3}$/;

// ---- sanitiser: an allow-list, never a deny-list. Unknown tags go (their text stays), dangerous containers go with their content,
// no attribute survives but a href with http / https / mailto.
const ALLOW = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'code', 'pre', 'ul', 'ol', 'li', 'blockquote', 'h3', 'h4', 'a']);
const VOID = new Set(['br']);
const DROP = /<(script|style|iframe|object|embed|svg|math|template|textarea|noscript|title|xmp|noembed|noframes|plaintext)\b[\s\S]*?(<\/\1\s*>|$)/gi;
const escText = (s) => s.replace(/&(?!(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => s.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32)).replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d) || 32)).replace(/&colon;/gi, ':').replace(/&tab;|&newline;/gi, '');
function safeHref(attrs) {
  const m = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs);
  if (!m) return null;
  const raw = (m[2] ?? m[3] ?? m[4] ?? '').trim(), plain = decode(raw).replace(/[\u0000- \u007f-\u009f]+/g, '');
  return /^(https?:\/\/|mailto:)/i.test(plain) ? plain.replace(/[<>"'`\s]/g, encodeURIComponent) : null;
}
export function sanitise(html) {
  let s = String(html == null ? '' : html), prev;
  do { prev = s; s = s.replace(DROP, ''); } while (s !== prev);
  s = s.replace(/<!--[\s\S]*?(-->|$)/g, '');
  const out = [], open = [];
  for (const part of s.split(/(<[^<>]*>)/)) {
    const m = /^<\s*(\/?)\s*([a-z][a-z0-9]*)\b([^>]*)>$/i.exec(part);
    if (!m) { if (part) out.push(escText(part)); continue; }
    const close = !!m[1], tag = m[2].toLowerCase();
    if (!ALLOW.has(tag)) continue;
    if (VOID.has(tag)) { if (!close) out.push('<br>'); continue; }
    if (close) { const i = open.lastIndexOf(tag); if (i < 0) continue; while (open.length > i) out.push('</' + open.pop() + '>'); continue; }
    if (tag === 'a') { const h = safeHref(m[3]); out.push(h ? '<a href="' + h + '" rel="noopener nofollow">' : '<a>'); } else out.push('<' + tag + '>');
    open.push(tag);
  }
  while (open.length) out.push('</' + open.pop() + '>');
  return out.join('').trim();
}
const plain = (html) => decode(String(html).replace(/<[^>]*>/g, ' ')).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function createCommunity({ db, auth, audit, collab = null, now = () => Date.now(), staff = [] }) {
  const iso = (ms = now()) => new Date(ms).toISOString();
  const staffSet = new Set(staff.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isStaff = (user) => !!user && staffSet.has(String(user.email || '').toLowerCase());
  const N = (v) => (v == null ? null : Number(v));
  const appOf = (q = {}) => { const a = String(q.app || APP); if (a !== APP) throw new HttpError(404, 'This community does not exist.'); return a; };

  const account = async (app) => { // the account whose audit trail holds the rows of public posts
    const r = await db.get('SELECT account_id FROM community_apps WHERE app = ?', app);
    if (r) return Number(r.account_id);
    return db.tx(async (t) => {
      const again = await t.get('SELECT account_id FROM community_apps WHERE app = ?' + t.forUpdate, app);
      if (again) return Number(again.account_id);
      const a = await t.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', 'Community: ' + app, iso());
      await t.run('INSERT INTO community_apps (app, account_id) VALUES (?, ?)', app, a.id);
      return Number(a.id);
    });
  };
  const trail = async (user, post, row) => audit.systemAdd(user, post.org_id != null ? Number(post.org_id) : await account(post.app), { project: 'community', subject: 'post:' + post.id, ...row });

  // shortcut: count then insert outside a transaction, so parallel requests can pass a few over the limit; move into db.tx with
  // t.lockAccount when the limit must be exact (paid tiers, abuse seen in the audit trail).
  const limit = async (kind, user, sql) => {
    if (isStaff(user)) return;
    const [n, win] = RATE[kind], since = iso(now() - win);
    const rows = await db.all(sql + ' AND created_at > ? ORDER BY created_at LIMIT ?', user.id, since, n);
    if (rows.length >= n) {
      const retryAfter = Math.max(1, Math.ceil((Date.parse(rows[0].created_at) + win - now()) / 1000));
      throw new HttpError(429, 'You can write ' + n + ' ' + kind + 's an hour. Try again in ' + Math.ceil(retryAfter / 60) + ' min.', { retryAfter });
    }
  };

  const orgIds = async (user) => (await auth.orgsOf(user)).map(o => Number(o.id));
  const roleOf = async (user, org) => (org == null ? null : auth.roleIn(user.id, Number(org)));
  const isMod = async (user, post) => isStaff(user) || (post.org_id != null && (await roleOf(user, post.org_id)) === 'owner');
  /** The post `id` of `app` as `user` may see it, else 404 (a company post of another organisation, a hidden post for a non-moderator). */
  const readable = async (user, app, id) => {
    const p = await db.get('SELECT * FROM community_posts WHERE id = ? AND app = ?', Number(id) || 0, app);
    if (!p || (p.org_id != null && !(await roleOf(user, p.org_id)))) throw new HttpError(404, 'Post not found.');
    const mod = await isMod(user, p);
    if (p.hidden && !mod && p.author_id !== user.id) throw new HttpError(404, 'Post not found.');
    return { p, mod };
  };

  /** Notifications carry the post title: a company post only reaches people who are still members of its organisation. */
  const notify = async (userIds, app, kind, postId, text, except = null) => {
    const post = await db.get('SELECT org_id FROM community_posts WHERE id = ?', postId);
    const members = post && post.org_id != null ? new Set((await db.all('SELECT user_id FROM members WHERE account_id = ?', Number(post.org_id))).map(r => r.user_id)) : null;
    for (const u of new Set(userIds)) if (u && u !== except && (!members || members.has(u))) await db.run('INSERT INTO community_notifications (user_id, app, kind, post_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?)', u, app, kind, postId, String(text).slice(0, 300), iso());
  };
  const followers = async (app, ...targets) => (await db.all('SELECT DISTINCT user_id FROM community_subscriptions WHERE app = ? AND target IN (' + targets.map(() => '?').join(', ') + ')', app, ...targets)).map(r => r.user_id);
  const staffIds = async () => staffSet.size ? (await db.all('SELECT id FROM users WHERE LOWER(email) IN (' + [...staffSet].map(() => '?').join(', ') + ')', ...staffSet)).map(r => r.id) : [];
  const moderatorIds = async (post) => post.org_id != null ? (await db.all("SELECT user_id FROM members WHERE account_id = ? AND role = 'owner'", Number(post.org_id))).map(r => r.user_id) : staffIds();
  const live = async (post, data) => { if (collab && post.org_id != null) await collab.publish(Number(post.org_id), 'community', { post: Number(post.id), ...data }); };

  const reactionsOf = async (postIds, commentLevel = false) => {
    const m = new Map();
    if (!postIds.length) return m;
    const rows = await db.all('SELECT post_id, comment_id, kind, COUNT(*) AS n FROM community_reactions WHERE post_id IN (' + postIds.map(() => '?').join(', ') + ')' + (commentLevel ? '' : ' AND comment_id = 0') + ' GROUP BY post_id, comment_id, kind', ...postIds);
    for (const r of rows) { const k = commentLevel ? Number(r.comment_id) : Number(r.post_id); const o = m.get(k) || { same: 0, helpful: 0 }; o[r.kind] = Number(r.n); m.set(k, o); }
    return m;
  };
  const reproHead = (r) => { if (!r) return null; const x = JSON.parse(r); return { activities: x.counts ? x.counts.activities : null, profile: x.profile || null, stamp: x.stamp || '', resultHash: x.resultHash || null }; };
  const attachHead = (a) => { const x = JSON.parse(a); return { kind: x.kind, name: x.name }; };
  const outPost = (p, reactions, full = false) => ({
    id: Number(p.id), app: p.app, org: N(p.org_id), channel: p.channel, type: p.type, title: p.title, excerpt: plain(p.body).slice(0, 220),
    ...(full ? { body: p.body, reproPack: p.repro ? JSON.parse(p.repro) : null } : {}),
    status: p.status, author: p.author, authorId: p.author_id, company: p.company || null, card: p.card || null, repro: reproHead(p.repro), listing: p.listing || null,
    attachment: p.attachment ? (full ? JSON.parse(p.attachment) : attachHead(p.attachment)) : null,
    replies: Number(p.replies), staffReplied: !!Number(p.staff_replied), accepted: N(p.accepted_id), locked: !!Number(p.locked), hidden: !!Number(p.hidden),
    mergedInto: N(p.merged_into), reactions: reactions || { same: 0, helpful: 0 }, createdAt: p.created_at, updatedAt: p.updated_at,
  });
  const outComment = (c, reactions) => ({ id: Number(c.id), postId: Number(c.post_id), parentId: N(c.parent_id), author: c.author, authorId: c.user_id || null,
    body: c.body, system: !!Number(c.system), staff: !!Number(c.staff), hidden: !!Number(c.hidden), reactions: { ...(reactions || {}), helpful: (reactions && reactions.helpful) || 0 }, createdAt: c.created_at });
  const postOut = async (p) => outPost(p, (await reactionsOf([Number(p.id)])).get(Number(p.id)));
  const systemComment = async (post, text) => {
    await db.run('INSERT INTO community_comments (post_id, parent_id, user_id, author, body, system, staff, created_at) VALUES (?, NULL, NULL, ?, ?, 1, 1, ?)', post.id, 'Solvarium', escapeHtml(text), iso());
    await db.run('UPDATE community_posts SET replies = replies + 1, updated_at = ? WHERE id = ?', iso(), post.id);
  };

  const applyStatus = async (user, p, to, note, via) => {
    const r = await db.get('UPDATE community_posts SET status = ?, updated_at = ? WHERE id = ? RETURNING *', to, iso(), p.id);
    await trail(user, p, { action: via ? 'community.sync' : 'community.status', message: (p.status || 'none') + ' -> ' + (to || 'none'), detail: { from: p.status, to, note, via } });
    await systemComment(p, 'Status moved from ' + (p.status || 'none') + ' to ' + (to || 'none') + (via ? ': ' + via : ' by ' + (user.name || user.email)) + (note ? '. ' + note : '.'));
    await notify(await followers(p.app, 'post:' + p.id), p.app, 'status', p.id, p.title + ' is now ' + (to || 'without status'), user.id);
    await live(p, { status: to });
    return postOut(r);
  };

  const c = {
    /** The reader of the screens: id (to know their own posts), name, the staff flag and the organisations a company post can go to. */
    async me(user, q) {
      appOf(q);
      const orgs = (await auth.orgsOf(user)).map(o => ({ id: Number(o.id), name: o.name, role: o.role }));
      return { user: { id: user.id, name: user.name || user.email.split('@')[0], staff: isStaff(user), orgs } };
    },

    async channels(user, q) {
      const app = appOf(q);
      const mine = new Set((await db.all("SELECT target FROM community_subscriptions WHERE user_id = ? AND app = ? AND target LIKE 'channel:%'", user.id, app)).map(r => r.target.slice(8)));
      return { app, staff: isStaff(user), types: TYPES, statuses: STATUSES,
        groups: GROUPS.map(g => ({ ...g, channels: g.channels.map(x => ({ ...x, following: mine.has(x.id) })) })) };
    },

    async list(user, q = {}) {
      const app = appOf(q), orgs = await orgIds(user), staffer = isStaff(user);
      const where = ['app = ?', 'merged_into IS NULL'], args = [app];
      if (q.org) { if (!orgs.includes(Number(q.org))) throw new HttpError(404, 'Organisation not found.'); where.push('org_id = ?'); args.push(Number(q.org)); }
      else { where.push('(org_id IS NULL' + (orgs.length ? ' OR org_id IN (' + orgs.map(() => '?').join(', ') + ')' : '') + ')'); args.push(...orgs); }
      if (!staffer) { where.push('(hidden = 0 OR author_id = ?)'); args.push(user.id); }
      if (q.channel && q.channel !== 'all') { if (!CHANNELS.has(q.channel)) throw new HttpError(404, 'Channel not found.'); where.push('channel = ?'); args.push(q.channel); }
      if (q.listing) { where.push('listing = ?'); args.push(String(q.listing).slice(0, 200)); }
      if (q.type) { if (!TYPES[q.type]) throw new HttpError(400, 'Unknown post type.'); where.push('type = ?'); args.push(q.type); }
      if (q.q) { const like = '%' + String(q.q).toLowerCase().slice(0, 100).replace(/[\\%_]/g, (x) => '\\' + x) + '%'; where.push("(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(body) LIKE ? ESCAPE '\\')"); args.push(like, like); }
      const counts = { all: 0 };
      for (const r of await db.all('SELECT status, COUNT(*) AS n FROM community_posts WHERE ' + where.join(' AND ') + ' GROUP BY status', ...args)) { counts.all += Number(r.n); if (r.status) counts[r.status] = Number(r.n); }
      if (q.status && q.status !== 'all') { if (!STATUSES.includes(q.status)) throw new HttpError(400, 'Unknown status.'); where.push('status = ?'); args.push(q.status); }
      if (q.cursor) { where.push('id < ?'); args.push(Number(q.cursor) || 0); }
      const n = Math.min(Math.max(parseInt(q.limit, 10) || 20, 1), 50);
      const rows = await db.all('SELECT * FROM community_posts WHERE ' + where.join(' AND ') + ' ORDER BY id DESC LIMIT ?', ...args, n + 1);
      const page = rows.slice(0, n), re = await reactionsOf(page.map(p => Number(p.id)));
      return { posts: page.map(p => outPost(p, re.get(Number(p.id)))), next: rows.length > n ? Number(page[n - 1].id) : null, counts };
    },

    async get(user, q, id) {
      const app = appOf(q), { p, mod } = await readable(user, app, id);
      const rows = await db.all('SELECT * FROM community_comments WHERE post_id = ? ORDER BY id', p.id);
      const re = await reactionsOf([Number(p.id)], true);
      const mine = (await db.all('SELECT comment_id, kind FROM community_reactions WHERE post_id = ? AND user_id = ?', p.id, user.id)).map(r => ({ commentId: Number(r.comment_id) || null, kind: r.kind }));
      const following = !!(await db.get('SELECT 1 AS x FROM community_subscriptions WHERE user_id = ? AND app = ? AND target = ?', user.id, app, 'post:' + p.id));
      return { post: outPost(p, re.get(0) || { same: 0, helpful: 0 }, true), moderator: mod,
        comments: rows.filter(x => mod || !Number(x.hidden) || x.user_id === user.id).map(x => outComment(x, re.get(Number(x.id)))), mine: { reactions: mine, following } };
    },

    async create(user, q, b = {}) {
      const app = appOf(q), staffer = isStaff(user), chn = CHANNELS.get(b.channel);
      if (!chn) throw new HttpError(400, 'Pick a channel.');
      if ((chn.staffOnly || chn.readOnly) && !staffer) throw new HttpError(403, chn.name + ' is written by the Solvarium team only.');
      const type = b.type || 'question';
      if (!TYPES[type]) throw new HttpError(400, 'Unknown post type.');
      if (type === 'announcement' && !staffer) throw new HttpError(403, 'Only the Solvarium team posts announcements.');
      const title = String(b.title || '').replace(/\s+/g, ' ').trim();
      if (title.length < 3) throw new HttpError(400, 'Give the post a title.');
      if (title.length > MAX.title) throw new HttpError(413, 'A title is at most ' + MAX.title + ' characters.');
      if (String(b.body || '').length > MAX.raw) throw new HttpError(413, 'The post is too long.');
      const body = sanitise(b.body);
      if (!plain(body)) throw new HttpError(400, 'Write the post first.');
      if (body.length > MAX.body) throw new HttpError(413, 'A post is at most ' + MAX.body + ' characters.');
      let repro = null;
      if (b.repro != null) {
        repro = JSON.stringify(b.repro);
        if (repro.length > MAX.repro) throw new HttpError(413, 'The repro pack is larger than 1 MB: pick a selection or the driving path.');
        if (!b.repro || b.repro.format !== FORMAT || b.repro.packHash !== packHash(b.repro)) throw new HttpError(400, 'The repro pack was changed after it was built: build it again.');
        try { validatePack(b.repro); } catch (e) { throw new HttpError(400, e.message); }
      }
      if (type === 'calc' && !repro) throw new HttpError(400, 'A calculation question needs a repro pack.');
      const listing = b.listing ? String(b.listing) : null;
      if (listing && !LISTING.test(listing)) throw new HttpError(400, 'A listing is an extension key such as acme.lookahead.');
      let attachment = null;
      if (b.attachment != null) { // installed only after the reader's consent on their own computer (community/install.js)
        const a = b.attachment, kind = a && a.kind, text = kind === 'layout' || kind === 'dashboard', bytes = text ? a.data : a && a.b64;
        if (!['layout', 'solx', 'dashboard'].includes(kind) || typeof bytes !== 'string' || (kind === 'solx' && !/^[A-Za-z0-9+/=]*$/.test(bytes))) throw new HttpError(400, 'An attachment is a Gantt layout { data }, a Dashboard template { data } or a .solx package { b64 }.');
        if (bytes.length > MAX.attachment) throw new HttpError(413, 'An attachment is at most 2 MB.');
        if (kind === 'dashboard') { let t = null; try { t = JSON.parse(bytes); } catch { /* refused below */ } if (!t || t.kind !== 'solvarium.dashboard-template') throw new HttpError(400, 'A Dashboard attachment is a Solvarium dashboard template file.'); } // the reader's install validates every widget (templates.js importTemplateFile)
        attachment = JSON.stringify({ kind, name: String(a.name || '').replace(/\s+/g, ' ').trim().slice(0, 120), [text ? 'data' : 'b64']: bytes });
      }
      const card = b.card ? String(b.card).trim().toUpperCase() : null;
      if (card && (card.length > 30 || !CARD.test(card))) throw new HttpError(400, 'A card link is a board code such as PLG-031.');
      let org = null, company = null;
      if (b.org != null && b.org !== '') {
        org = Number(b.org);
        if (!(await roleOf(user, org))) throw new HttpError(404, 'Organisation not found.');
      }
      if (b.showCompany) { const os = await auth.orgsOf(user); const o = os.find(x => Number(x.id) === org) || os[0]; company = o ? o.name : null; }
      await limit('post', user, 'SELECT created_at FROM community_posts WHERE author_id = ? AND ref IS NULL');
      const t = iso();
      const p = await db.get('INSERT INTO community_posts (app, org_id, channel, type, title, body, status, author_id, author, company, card, repro, listing, attachment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *',
        app, org, chn.id, type, title, body, '', user.id, user.name || user.email.split('@')[0], company, card, repro, listing, attachment, t, t);
      await db.run('INSERT INTO community_subscriptions (user_id, app, target, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', user.id, app, 'post:' + p.id, t);
      await notify(await followers(app, 'channel:' + chn.id), app, 'post', p.id, 'New in ' + chn.name + ': ' + title, user.id);
      await live(p, { created: true });
      return postOut(p);
    },

    async edit(user, q, id, b = {}) {
      const app = appOf(q), { p, mod } = await readable(user, app, id);
      if (p.author_id !== user.id && !mod) throw new HttpError(403, 'Only the author or a moderator edits a post.');
      if (Number(p.locked) && !mod) throw new HttpError(403, 'This thread is locked.');
      const title = b.title != null ? String(b.title).replace(/\s+/g, ' ').trim() : p.title;
      if (title.length < 3 || title.length > MAX.title) throw new HttpError(400, 'A title has 3 to ' + MAX.title + ' characters.');
      if (b.body != null && String(b.body).length > MAX.raw) throw new HttpError(413, 'The post is too long.');
      const body = b.body != null ? sanitise(b.body) : p.body;
      if (!plain(body) || body.length > MAX.body) throw new HttpError(400, 'Write the post first (at most ' + MAX.body + ' characters).');
      const r = await db.get('UPDATE community_posts SET title = ?, body = ?, updated_at = ? WHERE id = ? RETURNING *', title, body, iso(), p.id);
      await live(p, { edited: true });
      return postOut(r);
    },

    async comment(user, q, id, b = {}) {
      const app = appOf(q), { p, mod } = await readable(user, app, id), chn = CHANNELS.get(p.channel);
      if (Number(p.locked) && !mod) throw new HttpError(403, 'This thread is locked.');
      if (chn && chn.readOnly && !isStaff(user)) throw new HttpError(403, chn.name + ' takes no replies.');
      if (String(b.body || '').length > MAX.raw) throw new HttpError(413, 'The reply is too long.');
      const body = sanitise(b.body);
      if (!plain(body)) throw new HttpError(400, 'Write the reply first.');
      if (body.length > MAX.comment) throw new HttpError(413, 'A reply is at most ' + MAX.comment + ' characters.');
      let parent = null;
      if (b.parentId != null) {
        const par = await db.get('SELECT id, parent_id FROM community_comments WHERE id = ? AND post_id = ? AND hidden = 0', Number(b.parentId) || 0, p.id);
        if (!par) throw new HttpError(404, 'The reply you answer is not here.');
        parent = Number(par.parent_id != null ? par.parent_id : par.id); // one level: a reply to a reply hangs on its parent
      }
      await limit('comment', user, 'SELECT created_at FROM community_comments WHERE user_id = ?');
      const people = await db.all('SELECT DISTINCT u.id AS user_id, u.email FROM users u WHERE u.id = ? OR u.id IN (SELECT user_id FROM community_comments WHERE post_id = ? AND user_id IS NOT NULL)', p.author_id, p.id);
      const mentions = mentionsIn(plain(body), people), staffer = isStaff(user), t = iso();
      const r = await db.get('INSERT INTO community_comments (post_id, parent_id, user_id, author, body, mentions, system, staff, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING *',
        p.id, parent, user.id, user.name || user.email.split('@')[0], body, JSON.stringify(mentions), staffer ? 1 : 0, t);
      await db.run('UPDATE community_posts SET replies = replies + 1, staff_replied = ?, updated_at = ? WHERE id = ?', staffer || Number(p.staff_replied) ? 1 : 0, t, p.id);
      await notify(await followers(app, 'post:' + p.id), app, 'comment', p.id, (user.name || user.email) + ' replied to ' + p.title, user.id);
      await notify(mentions, app, 'mention', p.id, (user.name || user.email) + ' mentioned you in ' + p.title, user.id);
      await live(p, { comment: Number(r.id) });
      return outComment(r);
    },

    async react(user, q, id, b = {}) {
      const app = appOf(q), { p } = await readable(user, app, id);
      if (!['same', 'helpful', ...EMOJI_KINDS].includes(b.kind)) throw new HttpError(400, 'React with same, helpful or one of: ' + EMOJI_KINDS.join(', ') + '.');
      let cid = 0;
      if (b.commentId != null) {
        if (b.kind === 'same') throw new HttpError(400, '"I see this too" is for the post.');
        if (!(await db.get('SELECT id FROM community_comments WHERE id = ? AND post_id = ? AND system = 0 AND hidden = 0', Number(b.commentId) || 0, p.id))) throw new HttpError(404, 'Reply not found.');
        cid = Number(b.commentId);
      }
      const has = !!(await db.get('SELECT 1 AS x FROM community_reactions WHERE post_id = ? AND comment_id = ? AND user_id = ? AND kind = ?', p.id, cid, user.id, b.kind));
      const on = b.on == null ? !has : !!b.on;
      if (on && !has) await db.run('INSERT INTO community_reactions (post_id, comment_id, user_id, kind) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', p.id, cid, user.id, b.kind);
      if (!on && has) await db.run('DELETE FROM community_reactions WHERE post_id = ? AND comment_id = ? AND user_id = ? AND kind = ?', p.id, cid, user.id, b.kind);
      const re = (await reactionsOf([Number(p.id)], true)).get(cid) || { same: 0, helpful: 0 };
      return { reactions: re, mine: on };
    },

    async accept(user, q, id, b = {}) {
      const app = appOf(q), { p, mod } = await readable(user, app, id);
      if (p.author_id !== user.id && !mod) throw new HttpError(403, 'Only the poster or a moderator marks the answer.');
      let cid = null;
      if (b.commentId != null) {
        if (!(await db.get('SELECT id FROM community_comments WHERE id = ? AND post_id = ? AND system = 0 AND hidden = 0', Number(b.commentId) || 0, p.id))) throw new HttpError(404, 'Reply not found.');
        cid = Number(b.commentId);
      }
      return postOut(await db.get('UPDATE community_posts SET accepted_id = ?, updated_at = ? WHERE id = ? RETURNING *', cid, iso(), p.id));
    },

    /** Status by hand (staff; a company post: its owners too). Audited, a system comment says who moved it. */
    async setStatus(user, q, id, b = {}) {
      const app = appOf(q), { p, mod } = await readable(user, app, id);
      if (!(isStaff(user) || (p.org_id != null && mod))) throw new HttpError(403, 'Only the Solvarium team sets the status of a public post.');
      const to = b.status == null ? '' : String(b.status);
      if (to && !STATUSES.includes(to)) throw new HttpError(400, 'Status is one of ' + STATUSES.join(', ') + '.');
      return to === p.status ? postOut(p) : applyStatus(user, p, to, b.note ? String(b.note).slice(0, 300) : '', null);
    },

    // ---- status from the board (COM-005)
    /** cards: [{ code, state }] from the board; switches: { code: defaultOn } for features that ship behind a switch. Staff only. */
    async sync(user, q, b = {}) {
      const app = appOf(q);
      if (!isStaff(user)) throw new HttpError(403, 'Only the Solvarium team syncs the board.');
      if (!Array.isArray(b.cards) || b.cards.length > 1000) throw new HttpError(400, 'Send cards: [{ code, state }] (at most 1000).');
      const sw = b.switches && typeof b.switches === 'object' ? b.switches : {}, moved = [];
      for (const card of b.cards) {
        const code = String((card && card.code) || '').trim().toUpperCase();
        if (!CARD.test(code)) continue;
        const computed = statusFor({ state: card.state, entry: entryFor(code), switchOn: sw[code] == null ? undefined : !!sw[code] });
        for (const p of await db.all('SELECT * FROM community_posts WHERE app = ? AND card = ? AND merged_into IS NULL ORDER BY id', app, code)) {
          const to = nextStatus(p.status, computed);
          if (to === p.status) continue;
          await applyStatus(user, p, to, '', 'board card ' + code + ' is ' + String(card.state).slice(0, 40));
          moved.push({ post: Number(p.id), card: code, from: p.status, to });
        }
      }
      return { moved };
    },
    /** One Release notes post per What's new release, created once (ref release:<id>). Staff only. */
    async releaseNotes(user, q) {
      const app = appOf(q);
      if (!isStaff(user)) throw new HttpError(403, 'Only the Solvarium team publishes release notes.');
      let created = 0;
      for (const r of releaseNotePosts()) {
        const t = iso();
        const row = await db.get("INSERT INTO community_posts (app, org_id, channel, type, title, body, status, author_id, author, ref, created_at, updated_at) VALUES (?, NULL, 'rel', 'announcement', ?, ?, '', ?, 'Solvarium', ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *",
          app, r.title.slice(0, MAX.title), sanitise(r.body), user.id, r.ref, t, t);
        if (!row) continue;
        created++;
        await notify(await followers(app, 'channel:rel'), app, 'post', row.id, 'Release notes: ' + r.title, user.id);
      }
      return { created };
    },
    /** Test It: the features this person switched on for themselves. */
    async testIt(user, q) {
      const app = appOf(q);
      return { switches: Object.fromEntries((await db.all('SELECT feature FROM community_switches WHERE user_id = ? AND app = ? ORDER BY feature', user.id, app)).map(r => [r.feature, true])) };
    },
    /** Switch on only a feature whose public request is Ready to test (only staff or the board sync set a public status; an org owner
     *  sets the status of a company post by hand, so a company post never unlocks a feature); switching off always works. */
    async setTestIt(user, q, b = {}) {
      const app = appOf(q), feature = String(b.feature || '').trim().toUpperCase();
      if (!CARD.test(feature)) throw new HttpError(400, 'Name the feature by its board code.');
      if (b.on) {
        const ready = await db.get("SELECT id FROM community_posts WHERE app = ? AND card = ? AND status = 'Ready to test' AND hidden = 0 AND org_id IS NULL LIMIT 1", app, feature);
        if (!ready) throw new HttpError(409, feature + ' is not ready to test.');
        await db.run('INSERT INTO community_switches (user_id, app, feature, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', user.id, app, feature, iso());
      } else await db.run('DELETE FROM community_switches WHERE user_id = ? AND app = ? AND feature = ?', user.id, app, feature);
      return c.testIt(user, q);
    },

    async subscriptions(user, q) {
      const app = appOf(q);
      return { subscriptions: (await db.all('SELECT target, created_at FROM community_subscriptions WHERE user_id = ? AND app = ? ORDER BY created_at', user.id, app)).map(r => ({ target: r.target, at: r.created_at })) };
    },
    async subscribe(user, q, b = {}, on = true) {
      const app = appOf(q), target = String(b.target || q.target || '');
      const m = /^(channel:([a-z]+)|post:(\d+))$/.exec(target);
      if (!m) throw new HttpError(400, 'Follow channel:<id> or post:<id>.');
      if (m[2] && !CHANNELS.has(m[2])) throw new HttpError(404, 'Channel not found.');
      if (m[3] && on) await readable(user, app, m[3]);
      if (on) await db.run('INSERT INTO community_subscriptions (user_id, app, target, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', user.id, app, target, iso());
      else await db.run('DELETE FROM community_subscriptions WHERE user_id = ? AND app = ? AND target = ?', user.id, app, target);
      return c.subscriptions(user, q);
    },

    async report(user, q, b = {}) {
      const app = appOf(q), { p } = await readable(user, app, b.postId);
      const reason = String(b.reason || '').trim();
      if (reason.length < 3) throw new HttpError(400, 'Say what is wrong with it.');
      let cid = null;
      if (b.commentId != null) {
        if (!(await db.get('SELECT id FROM community_comments WHERE id = ? AND post_id = ?', Number(b.commentId) || 0, p.id))) throw new HttpError(404, 'Reply not found.');
        cid = Number(b.commentId);
      }
      await limit('report', user, 'SELECT created_at FROM community_reports WHERE user_id = ?');
      const r = await db.get('INSERT INTO community_reports (app, post_id, comment_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', app, p.id, cid, user.id, reason.slice(0, MAX.reason), iso());
      await notify(await moderatorIds(p), app, 'report', p.id, 'Reported: ' + p.title, user.id);
      return { id: Number(r.id) };
    },

    async notifications(user, q) {
      const app = appOf(q);
      const rows = await db.all('SELECT * FROM community_notifications WHERE user_id = ? AND app = ? ORDER BY id DESC LIMIT 50', user.id, app);
      const unread = await db.get('SELECT COUNT(*) AS n FROM community_notifications WHERE user_id = ? AND app = ? AND read_at IS NULL', user.id, app);
      return { notifications: rows.map(r => ({ id: Number(r.id), kind: r.kind, postId: N(r.post_id), text: r.text, read: !!r.read_at, at: r.created_at })), unread: Number(unread.n) };
    },
    async readNotifications(user, q, b = {}) {
      const app = appOf(q), ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isFinite).slice(0, 200) : null;
      if (ids && !ids.length) return c.notifications(user, q);
      await db.run('UPDATE community_notifications SET read_at = ? WHERE user_id = ? AND app = ? AND read_at IS NULL' + (ids ? ' AND id IN (' + ids.map(() => '?').join(', ') + ')' : ''), iso(), user.id, app, ...(ids || []));
      return c.notifications(user, q);
    },

    // ---- moderation (COM-007): every action is an audit row 'community.mod' and tells the author
    /** Open (or resolved) reports staff sees for the app; an organisation owner sees the reports on that organisation's posts. */
    async modReports(user, q = {}) {
      const app = appOf(q), status = q.status === 'resolved' ? 'resolved' : 'open';
      const owned = (await auth.orgsOf(user)).filter(o => o.role === 'owner').map(o => Number(o.id));
      if (!isStaff(user) && !owned.length) throw new HttpError(403, 'Only a moderator sees reports.');
      const scope = isStaff(user) ? '' : ' AND p.org_id IN (' + owned.map(() => '?').join(', ') + ')';
      const rows = await db.all('SELECT r.*, p.title, p.org_id, p.channel, u.email FROM community_reports r JOIN community_posts p ON p.id = r.post_id JOIN users u ON u.id = r.user_id WHERE r.app = ? AND r.status = ?' + scope + ' ORDER BY r.id DESC LIMIT 200',
        app, status, ...(isStaff(user) ? [] : owned));
      return { reports: rows.map(r => ({ id: Number(r.id), postId: Number(r.post_id), commentId: N(r.comment_id), title: r.title, channel: r.channel, org: N(r.org_id), reason: r.reason, by: r.email, status: r.status, note: r.note || null, at: r.created_at, resolvedAt: r.resolved_at || null })) };
    },

    async modPost(user, q, id, b = {}) {
      const app = appOf(q), { p, mod } = await readable(user, app, id);
      if (!mod) throw new HttpError(403, 'Only a moderator does that.');
      const reason = b.reason ? String(b.reason).slice(0, 300) : '';
      const t = iso();
      let set = null, args = [], text = '', detail = { action: b.action, reason };
      switch (b.action) {
        case 'hide': case 'unhide': set = 'hidden = ?'; args = [b.action === 'hide' ? 1 : 0]; text = b.action === 'hide' ? 'hidden by a moderator' : 'visible again'; break;
        case 'lock': case 'unlock': set = 'locked = ?'; args = [b.action === 'lock' ? 1 : 0]; text = b.action === 'lock' ? 'locked: no new replies' : 'open for replies again'; break;
        case 'move': {
          const to = CHANNELS.get(b.channel);
          if (!to) throw new HttpError(400, 'Move to which channel?');
          if (to.id === p.channel) return postOut(p);
          set = 'channel = ?'; args = [to.id]; text = 'moved from ' + CHANNELS.get(p.channel).name + ' to ' + to.name; detail = { ...detail, from: p.channel, to: to.id };
          break;
        }
        case 'merge': {
          const into = Number(b.into) || 0;
          if (into === Number(p.id)) throw new HttpError(400, 'A post is not a duplicate of itself.');
          if (p.merged_into != null) throw new HttpError(409, 'This post was already merged.');
          const { p: target } = await readable(user, app, into);
          if (N(target.org_id) !== N(p.org_id)) throw new HttpError(400, 'Merge only into a post of the same community or company.');
          if (target.merged_into != null) throw new HttpError(409, 'That post was merged itself: merge into #' + target.merged_into + '.');
          set = 'merged_into = ?, locked = 1'; args = [into]; text = 'merged as a duplicate of #' + into + ' ' + target.title; detail = { ...detail, into };
          await db.run('INSERT INTO community_subscriptions (user_id, app, target, created_at) SELECT user_id, app, ?, ? FROM community_subscriptions WHERE app = ? AND target = ? ON CONFLICT DO NOTHING', 'post:' + into, t, app, 'post:' + p.id);
          await systemComment(target, 'A duplicate was merged here: #' + p.id + ' ' + p.title + '.');
          break;
        }
        default: throw new HttpError(400, 'The action is hide, unhide, lock, unlock, move or merge.');
      }
      const r = await db.get('UPDATE community_posts SET ' + set + ', updated_at = ? WHERE id = ? RETURNING *', ...args, t, p.id);
      await trail(user, p, { action: 'community.mod', message: b.action + (reason ? ': ' + reason : ''), detail });
      if (b.action !== 'hide') await systemComment(p, 'This post was ' + text + (reason ? '. ' + reason : '.'));
      await notify([p.author_id], app, 'moderation', p.id, p.title + ' was ' + text, user.id);
      await live(p, { moderation: b.action });
      return postOut(r);
    },

    async modComment(user, q, cid, b = {}) {
      const app = appOf(q);
      const cm = await db.get('SELECT * FROM community_comments WHERE id = ?', Number(cid) || 0);
      if (!cm) throw new HttpError(404, 'Reply not found.');
      const { p, mod } = await readable(user, app, cm.post_id);
      if (!mod) throw new HttpError(403, 'Only a moderator does that.');
      if (!['hide', 'unhide'].includes(b.action)) throw new HttpError(400, 'The action is hide or unhide.');
      if (Number(cm.system)) throw new HttpError(400, 'A system note stays.');
      const r = await db.get('UPDATE community_comments SET hidden = ? WHERE id = ? RETURNING *', b.action === 'hide' ? 1 : 0, cm.id);
      if (b.action === 'hide' && N(p.accepted_id) === Number(cm.id)) await db.run('UPDATE community_posts SET accepted_id = NULL WHERE id = ?', p.id);
      await trail(user, p, { action: 'community.mod', message: b.action + ' reply ' + cm.id + (b.reason ? ': ' + String(b.reason).slice(0, 300) : ''), detail: { action: b.action, comment: Number(cm.id) } });
      if (cm.user_id) await notify([cm.user_id], app, 'moderation', p.id, 'Your reply on ' + p.title + ' was ' + (b.action === 'hide' ? 'hidden' : 'shown again') + ' by a moderator', user.id);
      return outComment(r);
    },

    async resolveReport(user, q, rid, b = {}) {
      const app = appOf(q);
      const r = await db.get('SELECT * FROM community_reports WHERE id = ? AND app = ?', Number(rid) || 0, app);
      if (!r) throw new HttpError(404, 'Report not found.');
      const { p, mod } = await readable(user, app, r.post_id);
      if (!mod) throw new HttpError(403, 'Only a moderator resolves a report.');
      if (r.status === 'resolved') throw new HttpError(409, 'This report was already resolved.');
      const note = b.note ? String(b.note).slice(0, 300) : null;
      await db.run("UPDATE community_reports SET status = 'resolved', resolved_by = ?, note = ?, resolved_at = ? WHERE id = ?", user.id, note, iso(), r.id);
      await trail(user, p, { action: 'community.mod', message: 'resolve report ' + r.id + (note ? ': ' + note : ''), detail: { action: 'resolve', report: Number(r.id) } });
      await notify([r.user_id], app, 'moderation', p.id, 'Your report on ' + p.title + ' was handled' + (note ? ': ' + note : ''), user.id);
      return { resolved: true };
    },

    /** The community trail (public posts) for staff, newest first. */
    async auditRows(user, q = {}) {
      if (!isStaff(user)) throw new HttpError(403, 'Only the Solvarium team reads the community trail.');
      const acc = await account(appOf(q)), n = Math.min(Math.max(parseInt(q.limit, 10) || 100, 1), 500);
      return { rows: (await db.all('SELECT * FROM audit_log WHERE account_id = ? ORDER BY id DESC LIMIT ?', acc, n)).map(auditOut) };
    },
  };
  return c;
}

export function communityRoutes(c) {
  const q = (req) => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const P = '^\\/api\\/community';
  const re = (s) => new RegExp(P + s + '$');
  return [
    ['GET', re('\\/me'), ({ req, user }) => c.me(user, q(req)), true],
    ['GET', re('\\/channels'), ({ req, user }) => c.channels(user, q(req)), true],
    ['GET', re('\\/posts'), ({ req, user }) => c.list(user, q(req)), true],
    ['POST', re('\\/posts'), ({ req, user, body }) => c.create(user, q(req), body), true],
    ['GET', re('\\/posts\\/(\\d+)'), ({ req, user, m }) => c.get(user, q(req), m[1]), true],
    ['POST', re('\\/posts\\/(\\d+)'), ({ req, user, m, body }) => c.edit(user, q(req), m[1], body), true],
    ['POST', re('\\/posts\\/(\\d+)\\/comments'), ({ req, user, m, body }) => c.comment(user, q(req), m[1], body), true],
    ['POST', re('\\/posts\\/(\\d+)\\/react'), ({ req, user, m, body }) => c.react(user, q(req), m[1], body), true],
    ['POST', re('\\/posts\\/(\\d+)\\/accept'), ({ req, user, m, body }) => c.accept(user, q(req), m[1], body), true],
    ['PUT', re('\\/posts\\/(\\d+)\\/status'), ({ req, user, m, body }) => c.setStatus(user, q(req), m[1], body), true],
    ['GET', re('\\/subscriptions'), ({ req, user }) => c.subscriptions(user, q(req)), true],
    ['POST', re('\\/subscriptions'), ({ req, user, body }) => c.subscribe(user, q(req), body, true), true],
    ['DELETE', re('\\/subscriptions'), ({ req, user, body }) => c.subscribe(user, q(req), body, false), true],
    ['POST', re('\\/reports'), ({ req, user, body }) => c.report(user, q(req), body), true],
    ['GET', re('\\/notifications'), ({ req, user }) => c.notifications(user, q(req)), true],
    ['POST', re('\\/notifications\\/read'), ({ req, user, body }) => c.readNotifications(user, q(req), body), true],
    // COM-007 moderation
    ['GET', re('\\/mod\\/reports'), ({ req, user }) => c.modReports(user, q(req)), true],
    ['POST', re('\\/posts\\/(\\d+)\\/mod'), ({ req, user, m, body }) => c.modPost(user, q(req), m[1], body), true],
    ['POST', re('\\/comments\\/(\\d+)\\/mod'), ({ req, user, m, body }) => c.modComment(user, q(req), m[1], body), true],
    ['POST', re('\\/reports\\/(\\d+)\\/resolve'), ({ req, user, m, body }) => c.resolveReport(user, q(req), m[1], body), true],
    ['GET', re('\\/audit'), ({ req, user }) => c.auditRows(user, q(req)), true],
    // COM-005 status from the board, release notes, Test It
    ['POST', re('\\/sync'), ({ req, user, body }) => c.sync(user, q(req), body), true],
    ['POST', re('\\/release-notes\\/sync'), ({ req, user }) => c.releaseNotes(user, q(req)), true],
    ['GET', re('\\/test-it'), ({ req, user }) => c.testIt(user, q(req)), true],
    ['PUT', re('\\/test-it'), ({ req, user, body }) => c.setTestIt(user, q(req), body), true],
  ];
}
