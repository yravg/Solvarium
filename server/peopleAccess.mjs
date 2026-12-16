// People & Access (F205, port of Clausarium C110 30842169 + the per-member AI part of 6598775e). Rust twin:
// engine-rs/crates/solvarium-server/src/people.rs; the parity gate sends app/scripts/server-rs/14-people-access.mjs to both.
//
//   GET /api/admin/people?org=                       -> { org, people, invites }
//   PUT /api/admin/people/:userId/ai?org=            { chat, providers } -> the person
//   DELETE /api/admin/people/:userId?org=            -> { removed } (membership, its grants and AI row; not yourself, not the last owner)
//   GET /api/admin/access-log?org=&event=&page=&limit=  -> { rows, total, page, limit }
//   GET /api/admin/access-log/export?org=&format=csv|json -> a download (at most 5000 rows)
//
// Who: the owner of the organisation, or a server admin (SCHEDMATE_ADMIN_EMAILS). A non-member gets 404, another member 403.
// A server admin may read the whole log without ?org. Invite, role, deactivate and grant stay on their /api/orgs routes; this
// module logs them (wrap) and the sign-ins, keeps the log 90 days (owner decision D5) and refuses AI calls a member may not make.
// AI gate (POST /api/ai/chat, /api/ai/shell/turn, /api/page-agent/step): a member whose row says chat off gets 403 ai_member_denied; a member
// with a provider list gets 403 ai_provider_denied on /api/ai/chat for any other provider. The organisation allow-list
// (egress.mjs) still applies on top. Viewers and approvers stay refused by the route itself (ai_role_denied).
import { randomBytes, randomUUID } from 'node:crypto';
import { HttpError, hashPassword, ROLES } from './auth.mjs';
import { passwordError } from './passwordRule.mjs';
import { AI_CHAT_ROLES } from './egress.mjs';
import { csvCell } from './feedback.mjs';

export { csvCell };
import { presetById, PROVIDER_PRESETS } from '../app/src/agent/models.js';

export const KEEP_DAYS = 90;
export const EVENTS = ['sign-in', 'sign-in-failed', 'invite', 'role', 'deactivate', 'reactivate', 'remove', 'grant', 'revoke', 'ai-access', 'password'];
const EXPORT_MAX = 5000;
const KNOWN = new Set(PROVIDER_PRESETS.map(p => p.id));
export const MSG = {
  owner: 'Only owners can manage access.',
  chatOff: 'AI chat is turned off for you in this organisation. Ask an owner (People & Access).',
  exportOff: 'Export is turned off for you in this organisation. Ask an owner (People & Access).',
  reportsOff: 'Reports are turned off for you in this organisation. Ask an owner (People & Access).',
  provider: "The provider '{provider}' is not enabled for you. Ask an owner (People & Access).",
  roleNoAi: 'A viewer or an approver cannot use AI chat.',
  member: 'This person is already in the organisation.',
  otherOrg: 'This person also belongs to an organisation you do not own. Ask a server admin to set the password.',
};
const SIGN_IN = /^\/api\/auth\/(signin|code|login|password\/set|sso\/callback)$/;
const ORG_EVENT = [
  ['POST', /^\/api\/orgs\/(\d{1,15})\/invites$/, 'invite'],
  ['PUT', /^\/api\/orgs\/(\d{1,15})\/members\/([\w-]+)$/, 'role'],
  ['POST', /^\/api\/orgs\/(\d{1,15})\/members\/([\w-]+)\/deactivate$/, 'deactivate'],
  ['POST', /^\/api\/orgs\/(\d{1,15})\/members\/([\w-]+)\/reactivate$/, 'reactivate'],
  ['PUT', /^\/api\/orgs\/(\d{1,15})\/projects\/([\w-]+)\/access\/([\w-]+)$/, 'grant'],
  ['DELETE', /^\/api\/orgs\/(\d{1,15})\/projects\/([\w-]+)\/access\/([\w-]+)$/, 'revoke'],
];
const AI_PATHS = ['/api/ai/chat', '/api/ai/shell/turn', '/api/page-agent/step'];

const str = (v) => (typeof v === 'string' ? v : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => String(o[k] ?? ''));
const orgOk = (s) => /^\d{1,15}$/.test(s);
const digits = (s, n) => (new RegExp('^\\d{1,' + n + '}$').test(s || '') ? Number(s) : null);

/** The body of a PUT .../ai: { chat, providers } or a 400 message. providers: known preset ids (models.js), unique, sorted. */
export function validateAi(body) {
  const b = obj(body);
  if (typeof b.chat !== 'boolean') return { error: 'chat must be true or false.' };
  const raw = b.providers == null ? [] : b.providers;
  if (!Array.isArray(raw) || raw.length > 50 || !raw.every(p => typeof p === 'string' && KNOWN.has(p.trim()))) return { error: 'providers must be a list of known provider ids.' };
  const providers = [...new Set(raw.map(p => p.trim()))].sort();
  return { chat: b.chat, providers };
}

const parseList = (t) => { try { const v = JSON.parse(t); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const logRow = (r) => ({ id: r.id, at: r.created_at, event: r.event, orgId: r.account_id == null ? null : Number(r.account_id), actor: r.actor_email, email: r.email, detail: r.detail });

export function createPeopleAccess({ db, auth, admins = [], now = () => Date.now() }) {
  const iso = (ms = now()) => new Date(ms).toISOString();
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => !!user && adminSet.has(String(user.email || '').toLowerCase());
  const signedIn = (user) => { if (!user) throw new HttpError(401, 'Sign in first.'); };

  // the organisation an owner (or a server admin) manages; '' only for a server admin reading the whole log
  const owned = async (user, org, any = false) => {
    if (!org) {
      if (any && isAdmin(user)) return '';
      throw new HttpError(400, 'org must be an organisation id.');
    }
    if (!orgOk(org)) throw new HttpError(400, 'org must be an organisation id.');
    if (isAdmin(user)) {
      if (!(await db.get('SELECT id FROM accounts WHERE id = ?', Number(org)))) throw new HttpError(404, 'Organisation not found.');
      return org;
    }
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Organisation not found.');
    if (role !== 'owner') throw new HttpError(403, MSG.owner);
    return org;
  };

  async function log(event, { org = null, actor = '', userId = null, email = '', detail = '' } = {}) {
    const t = now();
    await db.run('DELETE FROM access_log WHERE created_at < ?', iso(t - KEEP_DAYS * 86400e3));
    await db.run('INSERT INTO access_log (id, account_id, event, actor_email, user_id, email, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'AL-' + randomBytes(6).toString('hex'), org == null ? null : Number(org), event, String(actor || '').toLowerCase(), userId, String(email || '').toLowerCase(), String(detail).slice(0, 200), iso(t));
  }

  const aiOf = (role, row) => ({
    chat: row ? Number(row.ai_chat) === 1 && AI_CHAT_ROLES.includes(role) : AI_CHAT_ROLES.includes(role),
    providers: row ? parseList(row.providers_json) : [],
    custom: !!row,
  });
  const person = async (org, r) => {
    const projects = (await db.all('SELECT project_id, role FROM project_access WHERE account_id = ? AND user_id = ? ORDER BY project_id', Number(org), r.id))
      .map(p => ({ id: p.project_id, role: p.role }));
    const ai = await db.get('SELECT ai_chat, providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?', Number(org), r.id);
    return { id: r.id, name: r.name || '', email: r.email, role: r.role, active: !r.deactivated_at, lastSignInAt: r.last_login_at || null, projects, ai: aiOf(r.role, ai) };
  };
  const MEMBERS = 'SELECT u.id, u.name, u.email, u.last_login_at, m.role, m.deactivated_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?';

  // the log rows an owner may read: the organisation's own, and the sign-ins of its members
  const logFilter = (org, event) => {
    if (event && !EVENTS.includes(event)) throw new HttpError(400, 'event must be one of ' + EVENTS.join(', ') + '.');
    const w = [], p = [];
    if (org) { w.push('(account_id = ? OR (account_id IS NULL AND user_id IN (SELECT user_id FROM members WHERE account_id = ?)))'); p.push(Number(org), Number(org)); }
    if (event) { w.push('event = ?'); p.push(event); }
    return [w.length ? w.join(' AND ') : '1 = 1', p];
  };
  const purge = () => db.run('DELETE FROM access_log WHERE created_at < ?', iso(now() - KEEP_DAYS * 86400e3));

  const api = {
    log,
    async people(user, q) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '');
      const acc = await db.get('SELECT id, name FROM accounts WHERE id = ?', Number(org));
      const rows = await db.all(MEMBERS + ' ORDER BY u.email', Number(org));
      const people = [];
      for (const r of rows) people.push(await person(org, r));
      const invites = (await db.all('SELECT email, role, expires_at FROM invites WHERE account_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY email', Number(org), iso()))
        .map(i => ({ email: i.email, role: i.role, expiresAt: i.expires_at }));
      return { org: { id: Number(acc.id), name: acc.name }, people, invites };
    },
    async setAi(user, userId, q, body) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '');
      const v = validateAi(body);
      if (v.error) throw new HttpError(400, v.error);
      const r = await db.get(MEMBERS + ' AND m.user_id = ?', Number(org), userId);
      if (!r) throw new HttpError(404, 'Not found.');
      if (v.chat && !AI_CHAT_ROLES.includes(r.role)) throw new HttpError(422, MSG.roleNoAi, { code: 'ai_role_denied' });
      const at = iso();
      await db.run('INSERT INTO member_ai_access (account_id, user_id, ai_chat, providers_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO UPDATE SET ai_chat = excluded.ai_chat, providers_json = excluded.providers_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
        Number(org), userId, v.chat ? 1 : 0, JSON.stringify(v.providers), user.id, at);
      await log('ai-access', { org, actor: user.email, userId, email: r.email, detail: (v.chat ? 'chat on' : 'chat off') + (v.providers.length ? '; ' + v.providers.join(',') : '; every allowed provider') });
      return person(org, r);
    },
    // C110 parity (Clausarium share user add / reset): an owner adds a person with a password when there is no mail for an invite.
    // An existing account only gets the membership; its password is never changed here.
    async addPerson(user, q, body) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '');
      const b = obj(body), e = str(b.email).trim().toLowerCase(), role = str(b.role) || 'editor';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, 'Enter a valid email address.');
      if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be owner, editor, approver or viewer.');
      const at = iso(), found = await db.get('SELECT id FROM users WHERE email = ?', e);
      if (!found) { const pe = passwordError(b.password); if (pe) throw new HttpError(400, pe); }
      const id = found ? found.id : randomUUID();
      await db.tx(async (t) => {
        if (found && await t.get('SELECT user_id FROM members WHERE account_id = ? AND user_id = ?', Number(org), id)) throw new HttpError(409, MSG.member);
        if (!found) await t.run('INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)', id, e, str(b.name).slice(0, 120), at, hashPassword(b.password));
        await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', Number(org), id, role, at);
      });
      await log('invite', { org, actor: user.email, userId: id, email: e, detail: role + (found ? '; existing account' : '; added with a password') });
      return { ...(await person(org, await db.get(MEMBERS + ' AND m.user_id = ?', Number(org), id))), existing: !!found };
    },
    async setPassword(user, userId, q, body) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '');
      const r = await db.get(MEMBERS + ' AND m.user_id = ?', Number(org), userId);
      if (!r) throw new HttpError(404, 'Not found.');
      const pw = obj(body).password, pe = passwordError(pw);
      if (pe) throw new HttpError(400, pe);
      if (!isAdmin(user) && userId !== user.id && (adminSet.has(String(r.email).toLowerCase())
        || await db.get("SELECT account_id FROM members WHERE user_id = ? AND account_id NOT IN (SELECT account_id FROM members WHERE user_id = ? AND role = 'owner' AND deactivated_at IS NULL)", userId, user.id))) throw new HttpError(403, MSG.otherOrg);
      await db.tx(async (t) => {
        await t.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(pw), userId);
        await t.run('DELETE FROM sessions WHERE user_id = ?', userId); // same rule as a password reset: every session of that person ends
      });
      await log('password', { org, actor: user.email, userId, email: r.email, detail: isAdmin(user) ? 'server admin' : 'owner' });
      return { passwordSet: userId };
    },
    async remove(user, userId, q) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '');
      const r = await db.get(MEMBERS + ' AND m.user_id = ?', Number(org), userId);
      if (!r) throw new HttpError(404, 'Not found.');
      if (userId === user.id) throw new HttpError(409, 'You cannot remove yourself.');
      if (r.role === 'owner' && Number((await db.get("SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL", Number(org))).n) <= 1) throw new HttpError(409, 'An organisation needs at least one owner.');
      await db.tx(async (t) => {
        await t.run("DELETE FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'", Number(org), userId);
        await t.run('DELETE FROM member_ai_access WHERE account_id = ? AND user_id = ?', Number(org), userId);
        await t.run('DELETE FROM members WHERE account_id = ? AND user_id = ?', Number(org), userId);
        if (!(await t.get('SELECT user_id FROM members WHERE user_id = ?', userId))) await t.run('DELETE FROM sessions WHERE user_id = ?', userId);
      });
      await log('remove', { org, actor: user.email, userId, email: r.email, detail: r.role });
      return { removed: userId };
    },
    async accessLog(user, q) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '', true);
      await purge();
      const [wh, p] = logFilter(org, q.get('event') || '');
      const page = Math.max(1, digits(q.get('page'), 6) ?? 1), limit = Math.min(200, Math.max(1, digits(q.get('limit'), 4) ?? 50));
      const total = Number((await db.get(`SELECT COUNT(*) AS n FROM access_log WHERE ${wh}`, ...p)).n);
      const rows = (await db.all(`SELECT * FROM access_log WHERE ${wh} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...p, limit, (page - 1) * limit)).map(logRow);
      return { rows, total, page, limit, keepDays: KEEP_DAYS };
    },
    async exportLog(user, q) {
      signedIn(user);
      const org = await owned(user, q.get('org') || '', true);
      const format = q.get('format') || 'csv';
      if (format !== 'csv' && format !== 'json') throw new HttpError(400, 'format must be csv or json.');
      await purge();
      const [wh, p] = logFilter(org, q.get('event') || '');
      const rows = await db.all(`SELECT * FROM access_log WHERE ${wh} ORDER BY created_at DESC, id DESC LIMIT ?`, ...p, EXPORT_MAX);
      if (format === 'json') return { file: { name: 'solvarium-access-log.json', type: 'application/json; charset=utf-8', bytes: JSON.stringify({ rows: rows.map(logRow) }) } };
      const head = ['id', 'at', 'event', 'org_id', 'actor', 'email', 'detail'];
      const lines = [head.join(','), ...rows.map(r => [r.id, r.created_at, r.event, r.account_id == null ? '' : Number(r.account_id), r.actor_email, r.email, r.detail].map(csvCell).join(','))];
      return { file: { name: 'solvarium-access-log.csv', type: 'text/csv; charset=utf-8', bytes: lines.join('\r\n') + '\r\n' } };
    },

    /** Before an AI / report / export route runs: enforces member_hidden parts and per-member AI access. */
    async aiGate(path, req, user, body) {
      if (!user) return;
      const orgHit = /^\/api\/orgs\/(\d{1,15})\/(export|reports\/(?:pdf|share))$/.exec(path);
      if (orgHit && !isAdmin(user)) {
        const role = await auth.roleIn(user.id, orgHit[1]);
        if (role === 'viewer') {
          const mh = await db.get('SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?', Number(orgHit[1]), user.id);
          const hid = mh ? parseList(mh.hidden_json) : [];
          if (orgHit[2] === 'export' && hid.includes('export')) throw new HttpError(403, MSG.exportOff);
          if (orgHit[2].startsWith('reports/')) {
            if (hid.includes('reports')) throw new HttpError(403, MSG.reportsOff, { code: 'hidden_part_denied' });
            if (orgHit[2] === 'reports/pdf' && hid.includes('export')) throw new HttpError(403, MSG.exportOff, { code: 'hidden_part_denied' });
          }
        }
        return;
      }
      const isAiRead = path.startsWith('/api/ai/');
      if (!AI_PATHS.includes(path) && !isAiRead) return;
      const asked = new URL(req.url, 'http://x').searchParams.get('org') || req.tenant;
      const orgs = await auth.orgsOf(user), org = asked ? orgs.find(o => String(o.id) === String(asked)) : orgs[0];
      if (!org) return;
      if (!isAdmin(user) && Array.isArray(org.hidden) && org.hidden.includes('ai')) throw new HttpError(403, MSG.chatOff, { code: 'ai_member_denied' });
      if (!AI_PATHS.includes(path) || !AI_CHAT_ROLES.includes(org.role)) return; // the route answers (404 / ai_role_denied)
      const row = await db.get('SELECT ai_chat, providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?', Number(org.id), user.id);
      if (!row) return;
      if (Number(row.ai_chat) !== 1) throw new HttpError(403, MSG.chatOff, { code: 'ai_member_denied' });
      const list = parseList(row.providers_json);
      if ((path === '/api/ai/chat' || path === '/api/page-agent/step') && list.length) {
        const provider = presetById(str(obj(body).id)).id;
        if (!list.includes(provider)) throw new HttpError(403, fill(MSG.provider, { provider }), { code: 'ai_provider_denied' });
      }
    },

    /** After a route: the sign-in and organisation events of the log. status = the answer's status; out = its body (sign-in). */
    async note(method, path, body, user, status, out) {
      if (method === 'POST' && SIGN_IN.test(path)) {
        if (status === 200 && out && out.user && out.user.id) return log('sign-in', { userId: out.user.id, email: out.user.email, actor: out.user.email });
        const email = str(obj(body).email).trim().toLowerCase();
        if (status >= 400 && status < 500 && status !== 429 && email) {
          const u = await db.get('SELECT id FROM users WHERE lower(email) = ?', email);
          return log('sign-in-failed', { userId: u ? u.id : null, email, actor: email, detail: String(status) });
        }
        return;
      }
      if (status !== 200 || !user) return;
      for (const [m, re, event] of ORG_EVENT) {
        const hit = method === m && re.exec(path);
        if (!hit) continue;
        const b = obj(body), org = hit[1];
        if (event === 'invite') return log(event, { org, actor: user.email, email: str(b.email).trim(), detail: str(b.role) || 'editor' });
        const target = event === 'grant' || event === 'revoke' ? hit[3] : hit[2];
        const u = await db.get('SELECT email FROM users WHERE id = ?', target);
        const detail = event === 'role' ? str(b.role) : event === 'grant' || event === 'revoke' ? 'project ' + hit[2] : '';
        return log(event, { org, actor: user.email, userId: target, email: u ? u.email : '', detail });
      }
    },

    /** Wrap the route table: the AI gate before, the log note after (success and refusal alike). Never changes an answer. */
    wrap(routes) {
      for (const r of routes) {
        const fn = r[2];
        r[2] = async (ctx) => {
          const path = new URL(ctx.req.url, 'http://x').pathname, method = ctx.req.method;
          await api.aiGate(path, ctx.req, ctx.user, ctx.body);
          let out;
          try { out = await fn(ctx); } catch (e) {
            if (e instanceof HttpError) await api.note(method, path, ctx.body, ctx.user, e.status, null).catch(err => console.error(err));
            throw e;
          }
          await api.note(method, path, ctx.body, ctx.user, 200, out).catch(err => console.error(err));
          return out;
        };
      }
      return routes;
    },
  };
  return api;
}

export function peopleAccessRoutes(pa) {
  const q = (req) => new URL(req.url, 'http://x').searchParams;
  return [
    ['GET', /^\/api\/admin\/people$/, ({ user, req }) => pa.people(user, q(req)), true],
    ['POST', /^\/api\/admin\/people$/, ({ user, req, body }) => pa.addPerson(user, q(req), body), true],
    ['PUT', /^\/api\/admin\/people\/([\w-]{1,80})\/password$/, ({ user, req, m, body }) => pa.setPassword(user, m[1], q(req), body), true],
    ['PUT', /^\/api\/admin\/people\/([\w-]{1,80})\/ai$/, ({ user, req, m, body }) => pa.setAi(user, m[1], q(req), body), true],
    ['DELETE', /^\/api\/admin\/people\/([\w-]{1,80})$/, ({ user, req, m }) => pa.remove(user, m[1], q(req)), true],
    ['GET', /^\/api\/admin\/access-log\/export$/, ({ user, req }) => pa.exportLog(user, q(req)), true],
    ['GET', /^\/api\/admin\/access-log$/, ({ user, req }) => pa.accessLog(user, q(req)), true],
  ];
}
