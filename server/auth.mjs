// Accounts and organisations (T-10-01): register and sign in by email magic link (D2), sign out,
// organisations, invites and roles. Tokens are random and stored only as SHA-256 hashes.
// Roles: owner (manages members), editor, viewer (plan 2.8 default).
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { tx } from './db/migrate.mjs';

export const ROLES = ['owner', 'editor', 'viewer'];
const LINK_MIN = 15, SESSION_DAYS = 30, INVITE_DAYS = 7;

export class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; if (extra) this.extra = extra; } }
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const normEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Dev and test mailer: keeps messages in memory. A real provider implements the same send(). */
export function memoryMailer() {
  const outbox = [];
  return { outbox, async send(msg) { outbox.push(msg); } };
}

export function createAuth({ db, mailer = memoryMailer(), now = () => Date.now(), appUrl = 'http://localhost:33033' }) {
  const iso = (plusMs = 0) => new Date(now() + plusMs).toISOString();
  const one = (sql, ...a) => db.prepare(sql).get(...a);

  const auth = {
    /** Register or sign in: mail a one-time link. Never says whether the email already has an account. */
    async requestLink(email) {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      const t = token();
      db.prepare('INSERT INTO magic_links (token_hash, email, expires_at) VALUES (?, ?, ?)').run(hash(t), e, iso(LINK_MIN * 60000));
      await mailer.send({ to: e, subject: 'Your SchedMate sign-in link', text: `Sign in to SchedMate: ${appUrl}/?signin=${t}\nThe link works once, for ${LINK_MIN} minutes.` });
      return { sent: true };
    },

    /** Exchange a link token for a session; the first sign-in creates the account. */
    signIn(linkToken, name = '') {
      return tx(db, () => {
        const row = one('SELECT * FROM magic_links WHERE token_hash = ?', hash(linkToken));
        if (!row || row.used_at || row.expires_at < iso()) throw new HttpError(401, 'This sign-in link is invalid or has expired. Ask for a new one.');
        db.prepare('UPDATE magic_links SET used_at = ? WHERE token_hash = ?').run(iso(), row.token_hash);
        let user = one('SELECT * FROM users WHERE email = ?', row.email);
        if (!user) {
          user = { id: randomUUID(), email: row.email, name: String(name || '').slice(0, 120), created_at: iso() };
          db.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)').run(user.id, user.email, user.name, user.created_at);
        }
        const session = token();
        db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(session), user.id, iso(SESSION_DAYS * 86400000));
        return { session, user };
      });
    },

    /** The signed-in user for a session token, or null. */
    userFor(session) {
      if (!session) return null;
      return one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', hash(session), iso()) || null;
    },

    signOut(session) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(session)); return { signedOut: true }; },

    createOrg(user, name) {
      const n = String(name || '').trim();
      if (!n) throw new HttpError(400, 'Give the organisation a name.');
      const org = { name: n.slice(0, 120) };
      tx(db, () => {
        org.id = Number(db.prepare('INSERT INTO accounts (name, created_at) VALUES (?, ?)').run(org.name, iso()).lastInsertRowid);
        db.prepare('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)').run(org.id, user.id, 'owner', iso());
      });
      return { ...org, role: 'owner' };
    },

    orgsOf(user) { return db.prepare('SELECT o.id, o.name, m.role FROM members m JOIN accounts o ON o.id = m.account_id WHERE m.user_id = ? ORDER BY o.name').all(user.id); },

    roleIn(userId, orgId) { orgId = Number(orgId); const r = one('SELECT role FROM members WHERE account_id = ? AND user_id = ?', orgId, userId); return r ? r.role : null; },

    /** Members of an org; only its members may list them. An outsider gets "not found" (no existence leak). */
    members(user, orgId) {
      if (!auth.roleIn(user.id, orgId)) throw new HttpError(404, 'Organisation not found.');
      return db.prepare('SELECT u.id, u.email, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email').all(orgId);
    },

    async invite(user, orgId, email, role = 'editor') {
      const own = auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can invite members.');
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be owner, editor or viewer.');
      const t = token();
      db.prepare('INSERT INTO invites (token_hash, account_id, email, role, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(hash(t), orgId, e, role, user.id, iso(INVITE_DAYS * 86400000));
      const org = one('SELECT name FROM accounts WHERE id = ?', orgId);
      await mailer.send({ to: e, subject: `You are invited to ${org.name} on SchedMate`, text: `Join ${org.name}: ${appUrl}/?invite=${t}\nThe invite works for ${INVITE_DAYS} days.` });
      return { invited: e, role, token: t };
    },

    /** The invited user (signed in with the invited email) joins the org. */
    acceptInvite(user, inviteToken) {
      return tx(db, () => {
        const inv = one('SELECT * FROM invites WHERE token_hash = ?', hash(inviteToken));
        if (!inv || inv.accepted_at || inv.expires_at < iso()) throw new HttpError(404, 'This invite is invalid or has expired.');
        if (inv.email !== user.email) throw new HttpError(403, 'This invite was sent to a different email address.');
        db.prepare('UPDATE invites SET accepted_at = ? WHERE token_hash = ?').run(iso(), inv.token_hash);
        if (!auth.roleIn(user.id, inv.account_id)) db.prepare('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)').run(inv.account_id, user.id, inv.role, iso());
        const org = one('SELECT id, name FROM accounts WHERE id = ?', inv.account_id);
        return { ...org, role: auth.roleIn(user.id, inv.account_id) };
      });
    },

    /** Owner changes a member's role; the last owner cannot be demoted. */
    setRole(user, orgId, memberId, role) {
      const own = auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can change roles.');
      if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be owner, editor or viewer.');
      return tx(db, () => {
        const cur = auth.roleIn(memberId, orgId);
        if (!cur) throw new HttpError(404, 'Member not found.');
        const owners = one("SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner'", orgId).n;
        if (cur === 'owner' && role !== 'owner' && owners <= 1) throw new HttpError(409, 'An organisation needs at least one owner.');
        db.prepare('UPDATE members SET role = ? WHERE account_id = ? AND user_id = ?').run(role, orgId, memberId);
        return { userId: memberId, role };
      });
    },
  };
  return auth;
}
