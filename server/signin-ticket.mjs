// GridCraft roadmap steps 6 + 7: a short-lived signed one-time ticket that signs a Solvarium user in on Milestone (same accounts
// database, separate cookies) and names the one project, and optionally one workbook, that opens there. Design, threat model and
// the Milestone side: docs/plans/gridcraft-shared-signin.md.
//   GET  /api/auth/ticket/available   (signed in) { available, audiences }: the F182 button shows only when this says yes
//   POST /api/auth/ticket             (signed in) { org, project, audience, workbook? } -> { ticket, url, expiresAt }
//   POST /api/auth/ticket/redeem      (public)    { ticket } -> session cookie + { user, orgs, org, project, issuer, workbook, next }
// Env: SCHEDMATE_TICKET_SECRET (32+ chars, same on both containers, never in a file in git) and, on the issuing side only,
// SCHEDMATE_TICKET_AUDIENCES (comma list of origins). Either missing: the feature is off.
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError } from './auth.mjs';
import { projectAccess } from './records.mjs';

const TTL_MS = 60000, PURGE_GRACE_MS = 300000, SESSION_MS = 30 * 86400000, MAX_TICKET = 4096;
const MAX_BOOK = 50 * 1024 * 1024; // app/src/io/uploadGuard.js MAX_UPLOAD_BYTES
const ID = /^[\w.-]{1,64}$/;
const originOf = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch { return ''; } };
const bareOrigin = (u) => { const o = originOf(u); return o && String(u) === o ? o : ''; };
const sign = (key, text) => createHmac('sha256', key).update(text).digest();
const bad = () => new HttpError(401, 'This sign-in ticket is invalid or has expired.');

/** The workbook a ticket may bind: { name (.xlsx), sha256, size } -> the same three fields, or null when it is not valid. */
const bookOf = (b) => {
  if (!b || typeof b !== 'object') return null;
  const { name, sha256, size } = b;
  if (typeof name !== 'string' || name.length > 120 || !/^[^\\/:*?"<>|\u0000-\u001f]+\.xlsx$/i.test(name) || name.startsWith('.')) return null;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  if (!Number.isInteger(size) || size < 1 || size > MAX_BOOK) return null;
  return { name, sha256, size };
};

export function createSigninTicket({ db, auth, now = () => Date.now(), env = process.env, admins = [], appUrl = 'http://localhost:33033', ttlMs = TTL_MS }) {
  const secret = String(env.SCHEDMATE_TICKET_SECRET || '');
  const key = secret.length >= 32 ? Buffer.from(hkdfSync('sha256', secret, 'schedmate', 'signin-ticket-v1', 32)) : null;
  const audiences = String(env.SCHEDMATE_TICKET_AUDIENCES || '').split(',').map(s => bareOrigin(s.trim())).filter(Boolean);
  const own = originOf(appUrl);
  const { scope } = projectAccess(admins);
  const iso = (ms) => new Date(ms).toISOString();
  const off = () => new HttpError(404, 'Not found.');

  // The one access rule of the app: a member opens demo projects, projects they own and projects granted to them.
  const openable = async (user, org, project) => {
    const role = Number.isInteger(org) && org > 0 ? await auth.roleIn(user.id, org) : null;
    if (!role) return null;
    const sc = await scope(db, user, org, role);
    const row = ((sc.idx && sc.idx.projects) || []).find(p => p && String(p.id) === String(project));
    return row && sc.can(row) ? { role, row } : null;
  };

  return {
    available: () => ({ available: !!key && audiences.length > 0, audiences }),

    async issue(user, body) {
      if (!key || !audiences.length) throw off();
      if (!user) throw new HttpError(401, 'Sign in first.');
      const { org: o, project, audience, workbook } = body || {};
      const org = Number(o);
      if (!Number.isInteger(org) || org < 1 || !(await auth.roleIn(user.id, org))) throw new HttpError(404, 'Not found.');
      if (typeof project !== 'string' && typeof project !== 'number') throw new HttpError(400, 'Name the project.');
      const prj = String(project);
      if (!ID.test(prj)) throw new HttpError(400, 'That project id is not valid.');
      if (!audiences.includes(audience)) throw new HttpError(400, 'That address is not allowed for sign-in tickets.');
      const wb = workbook == null ? null : bookOf(workbook);
      if (workbook != null && !wb) throw new HttpError(400, 'The workbook must be an .xlsx file with its SHA-256 and size (at most 50 MB).');
      if (!(await openable(user, org, prj))) throw new HttpError(404, 'Not found.');
      const iat = Math.floor(now() / 1000), exp = iat + Math.floor(ttlMs / 1000);
      const payload = Buffer.from(JSON.stringify({ v: 1, jti: randomBytes(18).toString('base64url'), sub: user.id, org, prj, aud: audience, iss: own, iat, exp, ...(wb ? { wb } : {}) })).toString('base64url');
      const ticket = `v1.${payload}.${sign(key, 'v1.' + payload).toString('base64url')}`;
      return { ticket, url: `${audience}/#/crafts?p=${encodeURIComponent(prj)}&t=${ticket}`, expiresAt: iso(exp * 1000) };
    },

    async redeem(body) {
      if (!key) throw off();
      const t = body && body.ticket;
      if (typeof t !== 'string' || t.length > MAX_TICKET) throw bad();
      const [v, payload, mac, extra] = t.split('.');
      if (v !== 'v1' || !payload || !mac || extra !== undefined) throw bad();
      const want = sign(key, `v1.${payload}`), got = Buffer.from(mac, 'base64url');
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw bad();
      let p; try { p = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { throw bad(); }
      const wb = p && p.wb != null ? bookOf(p.wb) : null;
      if (!p || p.v !== 1 || typeof p.jti !== 'string' || !/^[\w-]{16,64}$/.test(p.jti) || typeof p.sub !== 'string' || !Number.isInteger(p.org)
        || typeof p.prj !== 'string' || !ID.test(p.prj) || p.aud !== own || !Number.isInteger(p.exp) || now() >= p.exp * 1000 || (p.wb != null && !wb)) throw bad();
      // single use: the insert is the lock, and it is taken before the access check, so a refused ticket is burnt too
      await db.run('DELETE FROM signin_tickets WHERE expires_at < ?', iso(now() - PURGE_GRACE_MS));
      if ((await db.run('INSERT INTO signin_tickets (jti, expires_at) VALUES (?, ?) ON CONFLICT (jti) DO NOTHING', p.jti, iso(p.exp * 1000))).changes !== 1) throw bad();
      const user = await db.get('SELECT * FROM users WHERE id = ?', p.sub);
      const open = user && await openable(user, p.org, p.prj);
      if (!open) throw bad();
      // shortcut: the same sessions row auth.mjs writes (sha-256 of a 32-byte token, 30 days); use an auth.openSession once auth.mjs is free
      const session = randomBytes(32).toString('base64url');
      await db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', createHash('sha256').update(session).digest('hex'), user.id, iso(now() + SESSION_MS));
      return { session, user: { id: user.id, email: user.email, name: user.name }, orgs: await auth.orgsOf(user), org: p.org, project: open.row.id, issuer: p.iss, workbook: wb, next: '#/crafts?p=' + encodeURIComponent(p.prj) };
    },
  };
}

export function signinTicketRoutes(svc, { cookie }) {
  return [
    ['GET', /^\/api\/auth\/ticket\/available$/, () => svc.available(), true],
    ['POST', /^\/api\/auth\/ticket$/, ({ user, body }) => svc.issue(user, body), true],
    ['POST', /^\/api\/auth\/ticket\/redeem$/, async ({ res, body }) => { const { session, ...out } = await svc.redeem(body); res.setHeader('set-cookie', cookie(session, res)); return out; }],
  ];
}
