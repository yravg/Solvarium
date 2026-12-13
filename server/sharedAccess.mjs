// Shared People & Access routes (EXT-009, owner option A 13-Dec-2026): the route shapes of yravg-extensions' access core, answered
// from the accounts database (still the only sign-in). Rust twin: engine-rs/crates/solvarium-server/src/shared_access.rs; the parity
// gate sends app/scripts/server-rs/16-shared-access.mjs to both.
//
//   GET    /api/admin/users?org=              -> { users, me }
//   POST   /api/admin/users?org=              { name, emails, access, projects, hidden, preset? } -> { ok, passcode, users, id }
//   PATCH  /api/admin/users/:id?org=          { name?, emails?, access?, projects?, hidden?, disabled? } -> { ok, passcode: null, users }
//   DELETE /api/admin/users/:id?org=          -> { ok, passcode: null, users }
//   POST   /api/admin/users/:id/reset?org=    -> { ok, passcode, users }   (a new server-made passcode, shown once)
//   GET    /api/admin/log?org=&limit=&who=    -> { lines: [{ t, who, method, path, status, client }] }
//   GET    /api/admin/parts?org=              -> { parts, presets }
//
// Access: owner -> admin, editor / approver -> top, viewer -> member (back: admin -> owner, top -> editor or the approver it was,
// member -> viewer). Projects: admin / top answer ['*']; a member's are its project grants ('*' grants every project of the index).
// Hidden parts are stored per member (member_hidden). Who: the organisation owner or a server admin (others 403, non-members 404).
// A passcode is made here (the shared alphabet, rejection sampling), hashed as the account password, answered once and never logged.
// There is no credentials route (owner decision: no admin copy of passcodes). Errors answer { error, detail } (detail for the shared UI).
import { randomBytes, randomUUID } from 'node:crypto';
import { HttpError, hashPassword } from './auth.mjs';
import { normEmails, cleanHidden, logLimit, PASSCODE_ALPHABET, PASSCODE_LEN } from '../app/node_modules/@yravg/extensions/js/access/rules.js';

export const PARTS = [
  { id: 'ai', label: 'AI chat' },
  { id: 'export', label: 'Export and print' },
  { id: 'reports', label: 'Reports' },
  { id: 'resources', label: 'Resources' },
  { id: 'risk', label: 'Risk' },
];
export const PRESETS = [{ id: 'read-only', label: 'Read only (no AI, no export)', access: 'member', hidden: ['ai', 'export'] }];
const MSG_OWNER = 'Only owners can manage access.';
const MSG_LAST = 'The last active admin cannot be disabled, demoted or removed.';
const MSG_OTHER = 'This person also belongs to an organisation you do not own. Ask a server admin for a new passcode.';
const MEMBERS = 'SELECT u.id, u.name, u.email, u.last_login_at, m.role, m.deactivated_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?';

const fail = (status, msg) => new HttpError(status, msg, { detail: msg });
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const strList = (v, k) => (Array.isArray(v[k]) ? v[k].filter(x => typeof x === 'string') : null);
const parseList = (t) => { try { const v = JSON.parse(t); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
export const accessOf = (role) => (role === 'owner' ? 'admin' : role === 'editor' || role === 'approver' ? 'top' : 'member');
export const roleOf = (access, current) => (access === 'admin' ? 'owner' : access === 'top' ? (current === 'approver' ? 'approver' : 'editor') : 'viewer');

/** A passcode people can type: PASSCODE_LEN characters of the shared alphabet, every character equally likely. */
export function newPasscode(rand = randomBytes) {
  const n = PASSCODE_ALPHABET.length, limit = 256 - (256 % n);
  let out = '';
  while (out.length < PASSCODE_LEN) for (const b of rand(32)) if (b < limit && out.length < PASSCODE_LEN) out += PASSCODE_ALPHABET[b % n];
  return out;
}

export function createSharedAccess({ db, auth, admins = [], log, now = () => Date.now() }) {
  const iso = (ms = now()) => new Date(ms).toISOString();
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => !!user && adminSet.has(String(user.email || '').toLowerCase());

  const owned = async (user, org) => {
    if (!user) throw fail(401, 'Sign in first.');
    if (!/^\d{1,15}$/.test(org)) throw fail(400, 'org must be an organisation id.');
    if (isAdmin(user)) {
      if (!(await db.get('SELECT id FROM accounts WHERE id = ?', Number(org)))) throw fail(404, 'Organisation not found.');
      return org;
    }
    const role = await auth.roleIn(user.id, org);
    if (!role) throw fail(404, 'Organisation not found.');
    if (role !== 'owner') throw fail(403, MSG_OWNER);
    return org;
  };
  const member = async (org, id) => {
    const r = /^[\w-]{1,80}$/.test(id) ? await db.get(MEMBERS + ' AND m.user_id = ?', Number(org), id) : null;
    if (!r) throw fail(404, 'no person ' + id);
    return r;
  };
  const owners = async (h, org) => Number((await h.get("SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL", Number(org))).n);

  const userJson = async (org, r) => {
    const access = accessOf(r.role);
    const grants = (await db.all('SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? ORDER BY project_id', Number(org), r.id)).map(p => p.project_id);
    const hid = await db.get('SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?', Number(org), r.id);
    const ai = await db.get('SELECT providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?', Number(org), r.id);
    return {
      id: r.id, name: r.name || '', emails: [r.email], access, role: r.role,
      projects: access === 'member' ? grants : ['*'], disabled: !!r.deactivated_at,
      ai_providers: ai ? parseList(ai.providers_json) : [], ai_models: [],
      hidden: access === 'admin' || !hid ? [] : parseList(hid.hidden_json), lastSignInAt: r.last_login_at || null,
    };
  };
  const users = async (org) => {
    const out = [];
    for (const r of await db.all(MEMBERS + ' ORDER BY u.email', Number(org))) out.push(await userJson(org, r));
    return out;
  };
  const indexIds = async (h, org) => {
    const r = await h.get("SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'", Number(org));
    let d = null;
    try { d = r ? JSON.parse(r.data) : null; if (typeof d === 'string') d = JSON.parse(d); } catch { d = null; }
    return (d && Array.isArray(d.projects) ? d.projects : []).map(p => (p && typeof p.id === 'string' ? p.id : null)).filter(id => id && /^[\w-]{1,80}$/.test(id));
  };

  // the edit body: access, projects, hidden (shared names); a preset fills access and hidden the body leaves out
  const editOf = (body) => {
    const v = { ...obj(body) };
    if (typeof v.preset === 'string' && v.preset) {
      const p = PRESETS.find(x => x.id === v.preset);
      if (!p) throw fail(400, 'unknown preset ' + JSON.stringify(v.preset));
      if (v.access === undefined) v.access = p.access;
      if (v.hidden === undefined) v.hidden = p.hidden;
    }
    if (v.access !== undefined && !['admin', 'top', 'member'].includes(v.access)) throw fail(400, 'bad access ' + JSON.stringify(v.access) + ': admin, top or member');
    const projects = strList(v, 'projects');
    if (projects && !projects.every(p => p === '*' || /^[\w-]{1,80}$/.test(p))) throw fail(400, 'projects must be project ids or *.');
    let hidden = strList(v, 'hidden');
    if (hidden) {
      const h = cleanHidden(hidden, PARTS.map(p => p.id));
      if (!h.ok) throw fail(400, h.error);
      hidden = h.hidden;
    }
    return { name: typeof v.name === 'string' ? v.name.trim().slice(0, 120) : null, emails: strList(v, 'emails') || [], access: v.access, projects, hidden };
  };

  // projects and hidden parts of a member (no-ops for admin / top); returns the grant / revoke ids
  const applyMember = async (t, org, uid, role, e, actorId) => {
    if (accessOf(role) !== 'member') {
      await t.run('DELETE FROM member_hidden WHERE account_id = ? AND user_id = ?', Number(org), uid);
      return { granted: [], revoked: [] };
    }
    if (e.hidden) {
      await t.run('INSERT INTO member_hidden (account_id, user_id, hidden_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO UPDATE SET hidden_json = excluded.hidden_json, updated_at = excluded.updated_at',
        Number(org), uid, JSON.stringify(e.hidden), iso());
    }
    if (!e.projects) return { granted: [], revoked: [] };
    const want = e.projects.includes('*') ? await indexIds(t, org) : [...new Set(e.projects)];
    const have = (await t.all("SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'", Number(org), uid)).map(r => r.project_id);
    const owns = new Set((await t.all("SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'owner'", Number(org), uid)).map(r => r.project_id));
    const granted = want.filter(p => !have.includes(p) && !owns.has(p)).sort(), revoked = have.filter(p => !want.includes(p)).sort();
    for (const p of granted) await t.run('INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', Number(org), p, uid, 'grantee', actorId, iso());
    for (const p of revoked) await t.run("DELETE FROM project_access WHERE account_id = ? AND project_id = ? AND user_id = ? AND role = 'grantee'", Number(org), p, uid);
    return { granted, revoked };
  };
  const logGrants = async (org, user, uid, email, g) => {
    for (const p of g.granted) await log('grant', { org, actor: user.email, userId: uid, email, detail: p });
    for (const p of g.revoked) await log('revoke', { org, actor: user.email, userId: uid, email, detail: p });
  };
  const done = async (org, extra = {}) => ({ ok: true, passcode: extra.passcode ?? null, users: await users(org), ...(extra.id ? { id: extra.id } : {}) });

  return {
    async list(user, q) {
      const org = await owned(user, q.get('org') || '');
      return { users: await users(org), me: user.id };
    },
    async add(user, q, body) {
      const org = await owned(user, q.get('org') || '');
      const e = editOf(body);
      const ne = normEmails(e.emails);
      if (!ne.ok) throw fail(400, ne.error);
      if (!ne.emails.length) throw fail(400, 'at least one e-mail');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ne.emails[0])) throw fail(400, 'Enter a valid email address.');
      const email = ne.emails[0], role = roleOf(e.access || 'member', '');
      const found = await db.get('SELECT id FROM users WHERE email = ?', email);
      const uid = found ? found.id : randomUUID(), at = iso();
      const passcode = found ? null : newPasscode();
      const g = await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        if (found && await t.get('SELECT user_id FROM members WHERE account_id = ? AND user_id = ?', Number(org), uid)) throw fail(409, 'This person is already in the organisation.');
        if (!found) await t.run('INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)', uid, email, e.name || '', at, hashPassword(passcode));
        await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', Number(org), uid, role, at);
        return applyMember(t, org, uid, role, e, user.id);
      });
      await log('invite', { org, actor: user.email, userId: uid, email, detail: role + (found ? '; existing account' : '; added with a server passcode') });
      await logGrants(org, user, uid, email, g);
      return done(org, { passcode, id: uid });
    },
    async change(user, id, q, body) {
      const org = await owned(user, q.get('org') || '');
      const r = await member(org, id);
      const e = editOf(body);
      if (e.emails.length) {
        const ne = normEmails(e.emails);
        if (!ne.ok) throw fail(400, ne.error);
        if (ne.emails[0] !== String(r.email).toLowerCase()) throw fail(400, 'The sign-in e-mail cannot be changed here.');
      }
      const dis = obj(body).disabled;
      if (dis !== undefined && typeof dis !== 'boolean') throw fail(400, 'disabled must be true or false.');
      const role = e.access ? roleOf(e.access, r.role) : r.role;
      const out = await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        const lastOwner = r.role === 'owner' && !r.deactivated_at && (await owners(t, org)) <= 1;
        if (lastOwner && (role !== 'owner' || dis === true)) throw fail(409, MSG_LAST);
        if (dis === true && id === user.id) throw fail(409, 'You cannot disable yourself.');
        if (e.name !== null && e.name !== (r.name || '')) await t.run('UPDATE users SET name = ? WHERE id = ?', e.name, id);
        if (role !== r.role) await t.run('UPDATE members SET role = ? WHERE account_id = ? AND user_id = ?', role, Number(org), id);
        const g = await applyMember(t, org, id, role, e, user.id);
        let flip = null;
        if (dis !== undefined && dis !== !!r.deactivated_at) {
          flip = dis ? 'deactivate' : 'reactivate';
          await t.run('UPDATE members SET deactivated_at = ? WHERE account_id = ? AND user_id = ?', dis ? iso() : null, Number(org), id);
          if (dis && !Number((await t.get('SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND deactivated_at IS NULL', id)).n)) await t.run('DELETE FROM sessions WHERE user_id = ?', id);
        }
        return { g, flip };
      });
      if (role !== r.role) await log('role', { org, actor: user.email, userId: id, email: r.email, detail: r.role + ' -> ' + role });
      await logGrants(org, user, id, r.email, out.g);
      if (out.flip) await log(out.flip, { org, actor: user.email, userId: id, email: r.email, detail: role });
      return done(org);
    },
    async remove(user, id, q) {
      const org = await owned(user, q.get('org') || '');
      const r = await member(org, id);
      if (id === user.id) throw fail(409, 'You cannot remove yourself.');
      await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        if (r.role === 'owner' && !r.deactivated_at && (await owners(t, org)) <= 1) throw fail(409, MSG_LAST);
        await t.run("DELETE FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'", Number(org), id);
        await t.run('DELETE FROM member_ai_access WHERE account_id = ? AND user_id = ?', Number(org), id);
        await t.run('DELETE FROM member_hidden WHERE account_id = ? AND user_id = ?', Number(org), id);
        await t.run('DELETE FROM members WHERE account_id = ? AND user_id = ?', Number(org), id);
        if (!(await t.get('SELECT user_id FROM members WHERE user_id = ?', id))) await t.run('DELETE FROM sessions WHERE user_id = ?', id);
      });
      await log('remove', { org, actor: user.email, userId: id, email: r.email, detail: r.role });
      return done(org);
    },
    async reset(user, id, q) {
      const org = await owned(user, q.get('org') || '');
      const r = await member(org, id);
      if (!isAdmin(user) && id !== user.id && (adminSet.has(String(r.email).toLowerCase())
        || await db.get("SELECT account_id FROM members WHERE user_id = ? AND account_id NOT IN (SELECT account_id FROM members WHERE user_id = ? AND role = 'owner' AND deactivated_at IS NULL)", id, user.id))) throw fail(403, MSG_OTHER);
      // the one exception to the password rule: a passcode the server made itself (shape checked, never typed by a client)
      const passcode = newPasscode();
      await db.tx(async (t) => {
        await t.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(passcode), id);
        await t.run('DELETE FROM sessions WHERE user_id = ?', id);
      });
      await log('password', { org, actor: user.email, userId: id, email: r.email, detail: 'server passcode' });
      return done(org, { passcode });
    },
    async lines(user, q) {
      const org = await owned(user, q.get('org') || '');
      const limit = logLimit(q.get('limit')), who = String(q.get('who') || '').trim().toLowerCase();
      const w = ['(account_id = ? OR (account_id IS NULL AND user_id IN (SELECT user_id FROM members WHERE account_id = ?)))'], p = [Number(org), Number(org)];
      if (who) { w.push('(actor_email = ? OR email = ?)'); p.push(who, who); }
      const rows = await db.all(`SELECT event, actor_email, email, detail, created_at, id FROM access_log WHERE ${w.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`, ...p, limit);
      return {
        lines: rows.reverse().map(r => ({
          t: r.created_at, who: r.actor_email || '-', method: r.event, path: r.email + (r.detail ? ' · ' + r.detail : ''),
          status: r.event === 'sign-in-failed' ? 401 : 200, client: '',
        })),
      };
    },
    async parts(user, q) {
      await owned(user, q.get('org') || '');
      return { parts: PARTS, presets: PRESETS };
    },
  };
}

export function sharedAccessRoutes(sa) {
  const q = (req) => new URL(req.url, 'http://x').searchParams;
  return [
    ['GET', /^\/api\/admin\/users$/, ({ user, req }) => sa.list(user, q(req)), true],
    ['POST', /^\/api\/admin\/users$/, ({ user, req, body }) => sa.add(user, q(req), body), true],
    ['POST', /^\/api\/admin\/users\/([\w-]{1,80})\/reset$/, ({ user, req, m }) => sa.reset(user, m[1], q(req)), true],
    ['PATCH', /^\/api\/admin\/users\/([\w-]{1,80})$/, ({ user, req, m, body }) => sa.change(user, m[1], q(req), body), true],
    ['DELETE', /^\/api\/admin\/users\/([\w-]{1,80})$/, ({ user, req, m }) => sa.remove(user, m[1], q(req)), true],
    ['GET', /^\/api\/admin\/log$/, ({ user, req }) => sa.lines(user, q(req)), true],
    ['GET', /^\/api\/admin\/parts$/, ({ user, req }) => sa.parts(user, q(req)), true],
  ];
}
