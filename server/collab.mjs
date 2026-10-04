// Collaboration on a schedule (COL-001 part, COL-004, COL-006):
//   comments        on a schedule, an activity or an agent thread, threaded by parentId, with @mentions of members
//   activity feed   comments and the audit trail rows of the project, newest first
//   access requests a signed-in person asks an organisation for viewer / editor; an owner approves or refuses
//   presence        who has the schedule open now (in memory, expires after PRESENCE_MS; an open stream keeps its person present)
//   stream          the push channel (COL-001): GET /api/orgs/:org/stream[?project=] is a server-sent event stream. Events: hello, record
//                   (a record of the organisation was saved or deleted: its revision, never its data), presence and comment (of the
//                   stream's schedule), audit (rows were appended). A listener's session and membership are checked again before every
//                   event and every ping: a person who signed out or left the organisation gets nothing more and is disconnected.
//   mergeEdits      three-way merge of two edit sets made on the same base: disjoint fields merge, the same field with
//                   different values is a conflict that is listed, never silently overwritten
// Any member (viewers too) may comment and read; only an author or an owner deletes a comment.
import { HttpError } from './auth.mjs';

const PRESENCE_MS = 45000, MAX_BODY = 4000, PING_MS = 25000, MAX_STREAMS = 6;
const TARGET = /^(schedule|activity:[\w.:-]{1,80}|thread:[\w.:-]{1,80})$/;

/** @ana or @ana@acme.com in a text -> the member user ids it names (local part or full e-mail, case-insensitive). */
export function mentionsIn(text, members) {
  const hits = new Set();
  for (const m of String(text).matchAll(/@([\w.+-]+(?:@[\w.-]+\.[a-z]{2,})?)/gi)) {
    const t = m[1].toLowerCase().replace(/[.]+$/, '');
    for (const u of members) { const e = String(u.email).toLowerCase(); if (e === t || e.split('@')[0] === t) hits.add(u.user_id); }
  }
  return [...hits];
}

/** base, mine, theirs: { [id]: { field: value } } (an edit set keyed by activity id). Returns { merged, conflicts }. */
export function mergeEdits(base, mine, theirs) {
  const merged = {}, conflicts = [];
  for (const id of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const a = mine[id] || {}, b = theirs[id] || {}, out = {};
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const inA = f in a, inB = f in b;
      if (inA && inB && JSON.stringify(a[f]) !== JSON.stringify(b[f])) conflicts.push({ id, field: f, base: (base[id] || {})[f], mine: a[f], theirs: b[f] });
      else out[f] = inA ? a[f] : b[f];
    }
    if (Object.keys(out).length) merged[id] = out;
  }
  return { merged, conflicts };
}

export function createCollab({ db, auth, now = () => Date.now(), pingMs = PING_MS }) {
  const iso = () => new Date(now()).toISOString();
  const member = async (user, org) => { const r = await auth.roleIn(user.id, org); if (!r) throw new HttpError(404, 'Not found.'); return { org: Number(org), role: r }; };
  const presence = new Map(); // `${org}|${project}` -> Map(userId -> { name, focus, at })
  // ponytail: listeners live in this process; with several API processes, PostgreSQL LISTEN / NOTIFY carries publish() between them.
  const streams = new Map(); // org -> Set({ res, user, session, project })
  let pinger = null;
  const live = (org, project, userId) => [...(streams.get(org) || [])].some(s => s.project === project && s.user.id === userId);
  const here = (org, project) => {
    const m = presence.get(org + '|' + project) || new Map();
    for (const [id, p] of m) if (now() - p.at > PRESENCE_MS && !live(org, String(project), id)) m.delete(id);
    return [...m.values()].map(({ userId, name, focus }) => ({ userId, name, focus }));
  };
  const frame = (event, data) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  // ponytail: one session and one membership query per listener per event; cache per user (invalidated on a member change) if an organisation has hundreds of listeners.
  const allowed = async (org, s) => { const u = await auth.userFor(s.session); return !!u && u.id === s.user.id && !!(await auth.roleIn(u.id, org)); };
  // -> true when the listener was still registered; its person leaves the schedule's presence with the last of their streams
  const drop = (org, s) => {
    const set = streams.get(org); if (!set || !set.delete(s)) return false;
    if (!set.size) streams.delete(org);
    if (!streams.size && pinger) { clearInterval(pinger); pinger = null; }
    try { s.res.end(); } catch { /* already gone */ }
    if (s.project && !live(org, s.project, s.user.id)) { const m = presence.get(org + '|' + s.project); if (m) m.delete(s.user.id); }
    return true;
  };
  /** Sends one event to the listeners of an organisation (of one schedule when `project` is given). Never throws: a write is not undone by its notice. */
  const publish = async (orgId, event, data, project = null) => {
    try {
      const org = Number(orgId), left = new Set();
      for (const s of [...(streams.get(org) || [])]) {
        if (project != null && s.project !== String(project)) continue;
        if (await allowed(org, s)) s.res.write(frame(event, data)); else if (drop(org, s) && s.project) left.add(s.project);
      }
      for (const p of left) await publish(org, 'presence', { project: p, present: here(org, p) }, p);
    } catch (e) { console.error(e); }
  };
  const ping = async () => {
    for (const [org, set] of [...streams]) for (const s of [...set]) {
      let ok = false; try { ok = await allowed(org, s); } catch (e) { console.error(e); }
      if (ok) s.res.write(': ping\n\n'); else if (drop(org, s) && s.project) await publish(org, 'presence', { project: s.project, present: here(org, s.project) }, s.project);
    }
  };
  const out = (r) => ({ id: Number(r.id), project: r.project, target: r.target, parentId: r.parent_id == null ? null : Number(r.parent_id), author: r.author, userId: r.user_id, body: r.body, mentions: JSON.parse(r.mentions), at: r.created_at });

  const c = {
    async comment(user, orgId, { project, target = 'schedule', body, parentId } = {}) {
      const { org } = await member(user, orgId);
      const text = String(body || '').trim();
      if (!text) throw new HttpError(400, 'Write the comment first.');
      if (text.length > MAX_BODY) throw new HttpError(413, 'A comment is at most ' + MAX_BODY + ' characters.');
      if (!project) throw new HttpError(400, 'Name the schedule the comment belongs to.');
      if (!TARGET.test(target)) throw new HttpError(400, 'The target is schedule, activity:<id> or thread:<id>.');
      if (parentId != null) {
        const p = await db.get('SELECT id, project FROM comments WHERE id = ? AND account_id = ?', Number(parentId), org);
        if (!p || p.project !== String(project)) throw new HttpError(404, 'The comment you reply to is not here.');
      }
      const members = await db.all('SELECT m.user_id, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?', org);
      const row = await db.get('INSERT INTO comments (account_id, user_id, author, project, target, parent_id, body, mentions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *',
        org, user.id, user.name || user.email, String(project).slice(0, 200), target, parentId == null ? null : Number(parentId), text, JSON.stringify(mentionsIn(text, members)), iso());
      await publish(org, 'comment', { project: row.project, target, id: Number(row.id) }, row.project);
      return out(row);
    },

    async comments(user, orgId, { project, target } = {}) {
      const { org } = await member(user, orgId);
      const where = ['account_id = ?'], args = [org];
      if (project) { where.push('project = ?'); args.push(String(project)); }
      if (target) { where.push('target = ?'); args.push(String(target)); }
      return { comments: (await db.all('SELECT * FROM comments WHERE ' + where.join(' AND ') + ' ORDER BY id LIMIT 1000', ...args)).map(out) };
    },

    async removeComment(user, orgId, id) {
      const { org, role } = await member(user, orgId);
      const r = await db.get('SELECT * FROM comments WHERE id = ? AND account_id = ?', Number(id), org);
      if (!r) throw new HttpError(404, 'Not found.');
      if (r.user_id !== user.id && role !== 'owner') throw new HttpError(403, 'Only the author or an owner can delete a comment.');
      await db.tx(async (t) => { await t.run('DELETE FROM comments WHERE parent_id = ? AND account_id = ?', r.id, org); await t.run('DELETE FROM comments WHERE id = ?', r.id); });
      await publish(org, 'comment', { project: r.project, target: r.target, id: Number(r.id), removed: true }, r.project);
      return { removed: true };
    },

    /** Comments (kind 'comment') and audit rows (kind 'audit') of one schedule, newest first, with the comments that mention `user` flagged. */
    async feed(user, orgId, { project, limit = 50 } = {}) {
      const { org } = await member(user, orgId);
      if (!project) throw new HttpError(400, 'Name the schedule.');
      const n = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
      const cm = (await db.all('SELECT * FROM comments WHERE account_id = ? AND project = ? ORDER BY id DESC LIMIT ?', org, String(project), n)).map(out)
        .map(x => ({ kind: 'comment', at: x.at, who: x.author, text: x.body, target: x.target, mentionsYou: x.mentions.includes(user.id), id: x.id }));
      const au = (await db.all('SELECT * FROM audit_log WHERE account_id = ? AND project = ? ORDER BY id DESC LIMIT ?', org, String(project), n))
        .map(x => ({ kind: 'audit', at: x.at, who: x.user, text: x.action + (x.subject ? ' ' + x.subject : '') + (x.message ? ': ' + x.message : ''), id: Number(x.id) }));
      return { items: [...cm, ...au].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, n) };
    },

    // ---- access requests: a signed-in person who is not (yet) a member asks for a role
    async requestAccess(user, orgId, { role = 'viewer', note = '' } = {}) {
      orgId = Number(orgId);
      if (!['editor', 'viewer'].includes(role)) throw new HttpError(400, 'Ask for editor or viewer.');
      if (!(await db.get('SELECT id FROM accounts WHERE id = ?', orgId))) throw new HttpError(404, 'Not found.');
      if (await auth.roleIn(user.id, orgId)) throw new HttpError(409, 'You already have access.');
      if (await db.get("SELECT id FROM access_requests WHERE account_id = ? AND user_id = ? AND status = 'pending'", orgId, user.id)) throw new HttpError(409, 'You already asked; an owner has not answered yet.');
      const r = await db.get('INSERT INTO access_requests (account_id, user_id, email, role, note, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', orgId, user.id, user.email, role, String(note).slice(0, 500), iso());
      return { id: Number(r.id), status: 'pending' };
    },
    async accessRequests(user, orgId, status = 'pending') {
      const { org, role } = await member(user, orgId);
      if (role !== 'owner') throw new HttpError(403, 'Only an owner sees access requests.');
      return { requests: (await db.all('SELECT * FROM access_requests WHERE account_id = ? AND status = ? ORDER BY id', org, status)).map(r => ({ id: Number(r.id), email: r.email, role: r.role, note: r.note, status: r.status, at: r.created_at })) };
    },
    async decide(user, orgId, id, approve, role) {
      const { org, role: mine } = await member(user, orgId);
      if (mine !== 'owner') throw new HttpError(403, 'Only an owner decides access requests.');
      return db.tx(async (t) => {
        const r = await t.get('SELECT * FROM access_requests WHERE id = ? AND account_id = ?' + t.forUpdate, Number(id), org);
        if (!r) throw new HttpError(404, 'Not found.');
        if (r.status !== 'pending') throw new HttpError(409, 'This request was already ' + r.status + '.');
        const grant = role || r.role;
        if (approve && !['editor', 'viewer'].includes(grant)) throw new HttpError(400, 'Grant editor or viewer.');
        await t.run('UPDATE access_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', approve ? 'approved' : 'refused', user.id, iso(), r.id);
        if (approve) await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO NOTHING', org, r.user_id, grant, iso());
        return { status: approve ? 'approved' : 'refused', role: approve ? grant : null };
      });
    },

    // ---- presence
    async heartbeat(user, orgId, { project, focus = null } = {}) {
      const { org } = await member(user, orgId);
      if (!project) throw new HttpError(400, 'Name the schedule.');
      const k = org + '|' + project, m = presence.get(k) || new Map(), was = JSON.stringify(here(org, project));
      m.set(user.id, { userId: user.id, name: user.name || user.email, focus: focus == null ? null : String(focus).slice(0, 80), at: now() });
      presence.set(k, m);
      const present = here(org, project);
      if (JSON.stringify(present) !== was) await publish(org, 'presence', { project: String(project), present }, project);
      return { present };
    },
    async who(user, orgId, project) {
      const { org } = await member(user, orgId);
      return { present: here(org, project) };
    },

    // ---- the push channel
    publish,
    /** Opens the event stream on `res` and leaves it open: index.mjs sends nothing once the head is out. */
    async stream(user, orgId, { project } = {}, { req, res, session }) {
      const { org } = await member(user, orgId);
      const p = project ? String(project).slice(0, 200) : null, set = streams.get(org) || new Set();
      if ([...set].filter(s => s.user.id === user.id).length >= MAX_STREAMS) throw new HttpError(429, 'Too many live connections for one person: close a tab.');
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      res.write('retry: 5000\n\n' + frame('hello', { userId: user.id, org, project: p }));
      const s = { res, user, session, project: p };
      set.add(s); streams.set(org, set);
      if (!pinger) { pinger = setInterval(ping, pingMs); pinger.unref(); }
      req.on('close', async () => { if (drop(org, s) && p) await publish(org, 'presence', { project: p, present: here(org, p) }, p); });
      if (p) {
        const k = org + '|' + p, m = presence.get(k) || new Map();
        if (!m.has(user.id)) m.set(user.id, { userId: user.id, name: user.name || user.email, focus: null, at: now() });
        presence.set(k, m);
        await publish(org, 'presence', { project: p, present: here(org, p) }, p);
      }
    },
  };
  return c;
}

export function collabRoutes(c) {
  const q = (req) => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/comments$/, ({ req, user, m }) => c.comments(user, m[1], q(req)), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/comments$/, ({ user, m, body }) => c.comment(user, m[1], body), true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/comments\/(\d+)$/, ({ user, m }) => c.removeComment(user, m[1], m[2]), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/feed$/, ({ req, user, m }) => c.feed(user, m[1], q(req)), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/access-requests$/, ({ req, user, m }) => c.accessRequests(user, m[1], q(req).status), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/access-requests$/, ({ user, m, body }) => c.requestAccess(user, m[1], body), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/access-requests\/(\d+)\/(approve|refuse)$/, ({ user, m, body }) => c.decide(user, m[1], m[2], m[3] === 'approve', body.role), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/presence$/, ({ req, user, m }) => c.who(user, m[1], q(req).project), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/presence$/, ({ user, m, body }) => c.heartbeat(user, m[1], body), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/stream$/, ({ req, res, session, user, m }) => c.stream(user, m[1], q(req), { req, res, session }), true],
  ];
}
