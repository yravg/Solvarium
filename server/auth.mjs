// Accounts and organisations (T-10-01): register and sign in by email magic link (D2), sign out,
// organisations, invites and roles. Tokens are random and stored only as SHA-256 hashes.
// Roles: owner (manages members), editor, viewer (plan 2.8 default).
// Every method that touches the database is async (db/index.mjs). The read-check-write ones run in one transaction and
// lock what they check (a row FOR UPDATE on PostgreSQL; SQLite's BEGIN IMMEDIATE already serialises writers), so a
// sign-in link works once and the last owner cannot be demoted by two requests at the same moment.
import { randomBytes, randomInt, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { passwordError } from './passwordRule.mjs';

export const ROLES = ['owner', 'editor', 'approver', 'viewer']; // FEAT-20 / COL-002: an approver reads and signs off, never writes records
/** roles that may sign off (approve a change request, merge a scenario into the live schedule) */
export const APPROVER_ROLES = ['owner', 'approver'];
const LINK_MIN = 15, CODE_TRIES = 5, RESET_MIN = 60, SESSION_DAYS = 30, INVITE_DAYS = 7;
const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0'); // 6 digits, crypto random
export const TRIAL_DAYS = 14; // T-15-02: the free trial a sign-up starts
export { PASSWORD_MIN } from './passwordRule.mjs';
export const hashPassword = (pw, salt = randomBytes(16).toString('hex')) => salt + ':' + scryptSync(String(pw), salt, 32).toString('hex');
const checkPassword = (pw, stored) => {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = scryptSync(String(pw), salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
};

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

// signup 'invite' (SCHEDMATE_SIGNUP=invite, the AUTH_MODE=accounts default): a new account only for an e-mail with an open invite, or for an
// instance admin (admins = SCHEDMATE_ADMIN_EMAILS) who has to get in first. Existing users sign in as before.
export function createAuth({ db, mailer = memoryMailer(), now = () => Date.now(), appUrl = 'http://localhost:33033', signup = 'open', admins = [], brand = process.env.APP_NAME || 'Solvarium' }) {
  const iso = (plusMs = 0) => new Date(now() + plusMs).toISOString();
  const one = (h, sql, ...a) => h.get(sql, ...a);
  let lastPurge = -Infinity;
  const adminSet = new Set(admins.map(normEmail).filter(Boolean));
  const INVITE_ONLY = 'Sign-up is by invitation only. Ask an owner of your organisation to invite you.';
  let auditSink = null;
  const trail = async (user, orgId, row) => { if (auditSink) await auditSink.systemAdd(user, Number(orgId), row); };
  const requirePassword = (password) => { const msg = passwordError(password); if (msg) throw new HttpError(400, msg); };
  // may this e-mail get a NEW account? (h: db or the open transaction)
  const mayJoin = async (e, h = db) => signup !== 'invite' || adminSet.has(e) || !!(await one(h, 'SELECT 1 AS ok FROM invites WHERE email = ? AND accepted_at IS NULL AND expires_at > ?', e, iso()));

  // the account + session part shared by the link and the code, inside the caller's transaction
  const startSession = async (t, email, name) => {
    let user = await one(t, 'SELECT * FROM users WHERE email = ?', email);
    if (!user) {
      if (!(await mayJoin(email, t))) throw new HttpError(403, INVITE_ONLY);
      user = { id: randomUUID(), email, name: String(name || '').slice(0, 120), created_at: iso() };
      // two different links for one new address at once: the second finds the user the first created
      await t.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING', user.id, user.email, user.name, user.created_at);
      user = await one(t, 'SELECT * FROM users WHERE email = ?', email);
    }
    await auth.noteSignIn(t, user.id);
    const session = token();
    await t.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hash(session), user.id, iso(SESSION_DAYS * 86400000));
    return { session, user };
  };

  const auth = {
    /** Register or sign in: mail a one-time link and a 6-digit code. Never says whether the email already has an account. */
    async requestLink(email) {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      await auth.purgeExpired();
      if (!(await one(db, 'SELECT id FROM users WHERE email = ?', e)) && !(await mayJoin(e))) return { sent: true }; // same answer, no mail: no account and no invite
      const t = token(), code = newCode();
      await db.run('INSERT INTO magic_links (token_hash, email, expires_at) VALUES (?, ?, ?)', hash(t), e, iso(LINK_MIN * 60000));
      await db.run('INSERT INTO login_codes (email, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0) ON CONFLICT (email) DO UPDATE SET code_hash = ?, expires_at = ?, attempts = 0', e, hash(code), iso(LINK_MIN * 60000), hash(code), iso(LINK_MIN * 60000));
      await mailer.send({ to: e, subject: `Your ${brand} sign-in code`, text: `Your ${brand} sign-in code: ${code}\nIt works once, for ${LINK_MIN} minutes.\n\nOr sign in with this link: ${appUrl}/login?signin=${t}\nThe link works once, for ${LINK_MIN} minutes.` });
      return { sent: true };
    },

    /** Exchange a link token for a session; the first sign-in creates the account. */
    signIn(linkToken, name = '') {
      return db.tx(async (t) => {
        const row = await one(t, 'SELECT * FROM magic_links WHERE token_hash = ?' + t.forUpdate, hash(linkToken)); // locked: two requests with one link cannot both use it
        if (!row || row.used_at || row.expires_at < iso()) throw new HttpError(401, 'This sign-in link is invalid or has expired. Ask for a new one.');
        await t.run('UPDATE magic_links SET used_at = ? WHERE token_hash = ?', iso(), row.token_hash);
        return startSession(t, row.email, name);
      });
    },

    /** The 6-digit code the same e-mail carried. Wrong tries are counted on the row, a right one burns it. */
    signInWithCode(email, code, name = '') {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      // the wrong-try count must survive the refusal, so the throw happens after the transaction commits
      return db.tx(async (t) => {
        const row = await one(t, 'SELECT * FROM login_codes WHERE email = ?' + t.forUpdate, e);
        if (!row || row.expires_at < iso() || row.attempts >= CODE_TRIES) return { error: 'That code is invalid or has expired. Ask for a new one.' };
        if (hash(String(code || '').trim()) !== row.code_hash) {
          await t.run('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?', e);
          return { error: 'That code does not match. Check the e-mail again, or ask for a new code.' };
        }
        await t.run('DELETE FROM login_codes WHERE email = ?', e);
        return { value: await startSession(t, e, name) };
      }).then((r) => { if (r.error) throw new HttpError(401, r.error); return r.value; });
    },

    /** T-15-02: email + password + organisation name -> user, organisation on a 14-day trial, session. */
    async signUp({ email, password, orgName, name = '' } = {}) {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      requirePassword(password);
      const n = String(orgName || '').trim();
      if (!n) throw new HttpError(400, 'Give the organisation a name.');
      return db.tx(async (t) => {
        if (await one(t, 'SELECT id FROM users WHERE email = ?', e)) throw new HttpError(409, 'This email already has an account. Sign in instead.');
        // an invitee joins the inviting organisation through the e-mailed link, not with an organisation of its own
        if (signup === 'invite' && !adminSet.has(e)) throw new HttpError(403, (await mayJoin(e, t)) ? 'You have an invite: sign in with an e-mailed link to this address to join.' : INVITE_ONLY);
        const user = { id: randomUUID(), email: e, name: String(name || '').slice(0, 120), created_at: iso() };
        await t.run('INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)', user.id, user.email, user.name, user.created_at, hashPassword(password));
        const trialEndsAt = iso(TRIAL_DAYS * 86400000);
        const orgId = Number((await t.get('INSERT INTO accounts (name, created_at, trial_ends_at) VALUES (?, ?, ?) RETURNING id', n.slice(0, 120), iso(), trialEndsAt)).id);
        await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', orgId, user.id, 'owner', iso());
        await auth.noteSignIn(t, user.id);
        const session = token();
        await t.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hash(session), user.id, iso(SESSION_DAYS * 86400000));
        return { session, user };
      });
    },

    /** T-15-02: sign in with the password chosen at sign-up. One 401 for a wrong password and an unknown email. */
    async login(email, password) {
      await auth.purgeExpired();
      const user = await one(db, 'SELECT * FROM users WHERE email = ?', normEmail(email));
      if (!user || !user.password_hash || !checkPassword(password, user.password_hash)) throw new HttpError(401, 'Wrong email or password.');
      await auth.noteSignIn(db, user.id);
      const session = token();
      await db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hash(session), user.id, iso(SESSION_DAYS * 86400000));
      return { session, user };
    },

    /** A password reset link for an account, or the same answer for an address with none. */
    async requestPasswordReset(email) {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      await auth.purgeExpired();
      if (!(await one(db, 'SELECT id FROM users WHERE email = ?', e))) return { sent: true };
      const t = token();
      await db.run('INSERT INTO password_resets (token_hash, email, expires_at) VALUES (?, ?, ?)', hash(t), e, iso(RESET_MIN * 60000));
      await mailer.send({ to: e, subject: `Reset your ${brand} password`, text: `Set a new ${brand} password: ${appUrl}/login?reset=${t}\nThe link works once, for ${RESET_MIN} minutes.` });
      return { sent: true };
    },

    /** Token + new password -> the password changes, every other session ends, the caller is signed in. */
    resetPassword(resetToken, password) {
      requirePassword(password);
      return db.tx(async (t) => {
        const row = await one(t, 'SELECT * FROM password_resets WHERE token_hash = ?' + t.forUpdate, hash(resetToken));
        if (!row || row.used_at || row.expires_at < iso()) throw new HttpError(401, 'This reset link is invalid or has expired. Ask for a new one.');
        const user = await one(t, 'SELECT * FROM users WHERE email = ?', row.email);
        if (!user) throw new HttpError(401, 'This reset link is invalid or has expired. Ask for a new one.');
        await t.run('UPDATE password_resets SET used_at = ? WHERE token_hash = ?', iso(), row.token_hash);
        await t.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), user.id);
        await auth.noteSignIn(t, user.id);
        await t.run('DELETE FROM sessions WHERE user_id = ?', user.id);
        const session = token();
        await t.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hash(session), user.id, iso(SESSION_DAYS * 86400000));
        return { session, user };
      });
    },

    /** Google (or another verified provider) hands over an address: the same join rules as a code apply. */
    signInWithEmail(email, name = '') {
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      return db.tx((t) => startSession(t, e, name));
    },

    /** T-15-03: true when the organisation's trial is over and it has no paid plan (then it is read-only). */
    async trialExpired(orgId, h = db) {
      const r = await one(h, 'SELECT plan_tier, trial_ends_at FROM accounts WHERE id = ?', Number(orgId));
      return !!r && r.plan_tier === 'free' && !!r.trial_ends_at && r.trial_ends_at <= iso();
    },

    /** The signed-in user for a session token, or null. */
    async userFor(session) {
      if (!session) return null;
      return (await one(db, 'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', hash(session), iso())) || null;
    },

    /** QA-05: expired sign-in links, sessions and unaccepted invites are deleted (at most once a minute, from requestLink and login). */
    async purgeExpired(force = false) {
      if (!force && now() - lastPurge < 60000) return null;
      lastPurge = now();
      const t = iso();
      const links = (await db.run('DELETE FROM magic_links WHERE expires_at < ?', t)).changes || 0;
      const codes = (await db.run('DELETE FROM login_codes WHERE expires_at < ?', t)).changes || 0;
      const resets = (await db.run('DELETE FROM password_resets WHERE expires_at < ?', t)).changes || 0;
      const sessions = (await db.run('DELETE FROM sessions WHERE expires_at < ?', t)).changes || 0;
      const invites = (await db.run('DELETE FROM invites WHERE accepted_at IS NULL AND expires_at < ?', t)).changes || 0;
      return { links, codes, resets, sessions, invites };
    },

    async signOut(session) { await db.run('DELETE FROM sessions WHERE token_hash = ?', hash(session)); return { signedOut: true }; },

    async createOrg(user, name) {
      const n = String(name || '').trim();
      if (!n) throw new HttpError(400, 'Give the organisation a name.');
      const org = { name: n.slice(0, 120) };
      await db.tx(async (t) => {
        org.id = Number((await t.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', org.name, iso())).id);
        await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', org.id, user.id, 'owner', iso());
      });
      return { ...org, role: 'owner' };
    },

    /** every organisation of the user with the role, plan, trial end, and F205 member_hidden parts */
    async orgsOf(user) {
      const rows = await db.all('SELECT o.id, o.name, m.role, o.plan_tier AS plan, o.trial_ends_at AS "trialEndsAt", mh.hidden_json AS "_hiddenJson" FROM members m JOIN accounts o ON o.id = m.account_id LEFT JOIN member_hidden mh ON mh.account_id = m.account_id AND mh.user_id = m.user_id WHERE m.user_id = ? ORDER BY o.name' + db.bin, user.id);
      return rows.map(({ _hiddenJson, ...r }) => {
        let hidden = [];
        if (r.role === 'viewer' && _hiddenJson) {
          try { const v = JSON.parse(_hiddenJson); if (Array.isArray(v)) hidden = v.filter(x => typeof x === 'string'); } catch { /* malformed hidden_json */ }
        }
        return { ...r, hidden };
      });
    },

    /** h: pass the transaction handle when called inside db.tx (db itself also works: calls inside a tx join it). */
    async roleIn(userId, orgId, h = db) { orgId = Number(orgId); const r = await one(h, 'SELECT role FROM members WHERE account_id = ? AND user_id = ?', orgId, userId); return r ? r.role : null; },

    /** Members of an org; only its members may list them. An outsider gets "not found" (no existence leak). */
    async members(user, orgId) {
      if (!(await auth.roleIn(user.id, orgId))) throw new HttpError(404, 'Organisation not found.');
      return db.all('SELECT u.id, u.email, u.name, m.role, u.last_login_at AS "lastLoginAt", m.deactivated_at AS "deactivatedAt" FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email' + db.bin, orgId);
    },

    /** Pending invites. Members may read them; the token stays on the server. */
    async pendingInvites(user, orgId) {
      if (!(await auth.roleIn(user.id, orgId))) throw new HttpError(404, 'Organisation not found.');
      return db.all('SELECT email, role, expires_at AS "expiresAt" FROM invites WHERE account_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY email' + db.bin, Number(orgId), iso());
    },

    async invite(user, orgId, email, role = 'editor') {
      const own = await auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can invite members.');
      const e = normEmail(email);
      if (!validEmail(e)) throw new HttpError(400, 'Enter a valid email address.');
      if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be owner, editor, approver or viewer.');
      const t = token();
      await db.run('INSERT INTO invites (token_hash, account_id, email, role, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)', hash(t), orgId, e, role, user.id, iso(INVITE_DAYS * 86400000));
      const org = await one(db, 'SELECT name FROM accounts WHERE id = ?', orgId);
      await mailer.send({ to: e, subject: `You are invited to ${org.name} on ${brand}`, text: `Join ${org.name}: ${appUrl}/login?invite=${t}\nThe invite works for ${INVITE_DAYS} days.` });
      return { invited: e, role, token: t };
    },

    /** The invited user (signed in with the invited email) joins the org. */
    acceptInvite(user, inviteToken) {
      return db.tx(async (t) => {
        const inv = await one(t, 'SELECT * FROM invites WHERE token_hash = ?' + t.forUpdate, hash(inviteToken));
        if (!inv || inv.accepted_at || inv.expires_at < iso()) throw new HttpError(404, 'This invite is invalid or has expired.');
        if (inv.email !== user.email) throw new HttpError(403, 'This invite was sent to a different email address.');
        await t.run('UPDATE invites SET accepted_at = ? WHERE token_hash = ?', iso(), inv.token_hash);
        if (!(await auth.roleIn(user.id, inv.account_id, t))) await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', inv.account_id, user.id, inv.role, iso());
        const org = await one(t, 'SELECT id, name FROM accounts WHERE id = ?', inv.account_id);
        return { ...org, role: await auth.roleIn(user.id, inv.account_id, t) };
      });
    },

    /** Owner changes a member's role; the last owner cannot be demoted. */
    async setRole(user, orgId, memberId, role) {
      const own = await auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can change roles.');
      if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be owner, editor, approver or viewer.');
      return db.tx(async (t) => {
        await t.lockAccount(Number(orgId)); // two demotions at once cannot both see "another owner exists"
        const cur = await auth.roleIn(memberId, orgId, t);
        if (!cur) throw new HttpError(404, 'Member not found.');
        const owners = (await one(t, "SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner'", Number(orgId))).n;
        if (cur === 'owner' && role !== 'owner' && owners <= 1) throw new HttpError(409, 'An organisation needs at least one owner.');
        await t.run('UPDATE members SET role = ? WHERE account_id = ? AND user_id = ?', role, Number(orgId), memberId);
        return { userId: memberId, role };
      });
    },

    /** G43: a successful sign-in. A member deactivated in every organisation cannot sign in. */
    async noteSignIn(h, userId) {
      const rows = await h.all('SELECT deactivated_at FROM members WHERE user_id = ?', userId);
      if (rows.length && rows.every(r => r.deactivated_at)) throw new HttpError(403, 'This account is deactivated. Ask an owner to reactivate it.');
      await h.run('UPDATE users SET last_login_at = ? WHERE id = ?', iso(), userId);
    },

    bindAudit(audit) { auditSink = audit; },

    /** Owner sends the pending invite again. An accepted invite is refused. */
    async resendInvite(user, orgId, email) {
      const own = await auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can resend an invite.');
      const e = normEmail(email);
      if (!validEmail(e) || e.length > 200) throw new HttpError(400, 'Enter a valid email address.');
      const pending = await db.get('SELECT * FROM invites WHERE account_id = ? AND email = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY expires_at DESC', Number(orgId), e, iso());
      if (!pending) {
        const accepted = await db.get('SELECT 1 AS n FROM invites WHERE account_id = ? AND email = ? AND accepted_at IS NOT NULL', Number(orgId), e);
        if (accepted) throw new HttpError(409, 'This invite was already accepted.');
        throw new HttpError(404, 'No pending invite for that address.');
      }
      const t = token();
      await db.run('UPDATE invites SET token_hash = ?, expires_at = ? WHERE token_hash = ?', hash(t), iso(INVITE_DAYS * 86400000), pending.token_hash);
      const org = await one(db, 'SELECT name FROM accounts WHERE id = ?', Number(orgId));
      await mailer.send({ to: e, subject: `You are invited to ${org.name} on ${brand}`, text: `Join ${org.name}: ${appUrl}/login?invite=${t}\nThe invite works for ${INVITE_DAYS} days.` });
      await trail(user, Number(orgId), { action: 'invite-resend', subject: e, result: 'ok' });
      return { invited: e, role: pending.role, token: t };
    },

    /** Owner deactivates or reactivates a member. The row, records and seat stay. A fully deactivated account cannot sign in. */
    async setMemberActive(user, orgId, memberId, active) {
      const own = await auth.roleIn(user.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, active ? 'Only an owner can reactivate a member.' : 'Only an owner can deactivate a member.');
      memberId = String(memberId || '');
      if (!/^[\w-]{1,80}$/.test(memberId)) throw new HttpError(400, 'Member not found.');
      if (memberId === user.id) throw new HttpError(409, 'You cannot deactivate your own account here.');
      return db.tx(async (t) => {
        await t.lockAccount(Number(orgId));
        const cur = await t.get('SELECT role, deactivated_at FROM members WHERE account_id = ? AND user_id = ?', Number(orgId), memberId);
        if (!cur) throw new HttpError(404, 'Member not found.');
        if (!active && cur.role === 'owner') {
          const owners = await t.get("SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL", Number(orgId));
          if (Number(owners.n) <= 1) throw new HttpError(409, 'An organisation needs at least one owner who can sign in.');
        }
        const at = active ? null : iso();
        await t.run('UPDATE members SET deactivated_at = ? WHERE account_id = ? AND user_id = ?', at, Number(orgId), memberId);
        if (!active) {
          const left = await t.get('SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND deactivated_at IS NULL', memberId);
          if (!Number(left.n)) await t.run('DELETE FROM sessions WHERE user_id = ?', memberId);
        }
        await trail(user, Number(orgId), { action: active ? 'member-reactivate' : 'member-deactivate', subject: memberId, result: 'ok' });
        return { userId: memberId, deactivated: !active, deactivatedAt: at };
      });
    },
  };
  return auth;
}
