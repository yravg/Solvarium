// Hosted script API (F30, SP-15-14 SP-16-07): POST /api/orgs/:org/scripts/run runs a script in the same headless session as the command line
// (app/src/workspace/logic/cmdSession.js); personal API tokens scoped to a role; GET /api/openapi.json lists every route.
//   - tenant isolation: the org in the path must be the caller's (a stranger and a token of another organisation get 404, never 403); a project id
//     is looked up inside the organisation only
//   - roles: owner / editor / viewer -> admin / planner / viewer; a token lowers the role, never raises it
//   - entitlements: an archived or read-only project refuses a writing script with HTTP 402 (code entitlement_project_*), audited
// The script and its input files are in the request body (nothing is read from this server's disk); the answer is the run report.
import { createHash, randomBytes } from 'node:crypto';
import * as E from '../app/src/engine/engine.js';
import { hostedRun, effectiveRole, roleOf, RANK, openApi, ROUTES } from '../app/src/workspace/logic/hostedApi.js';
import { planRow } from './plans.mjs';
import { HttpError } from './auth.mjs';

const hash = (t) => createHash('sha256').update(t).digest('hex');
const bearer = (req) => (/^Bearer\s+(\S+)/.exec(req.headers.authorization || '') || [])[1] || null;

// a session or a personal token -> { user, tokenRole } (also the reader of the public API, publicApi.mjs)
export const principalOf = (db, auth) => async (req, org) => {
    const b = bearer(req), cookie = /(?:^|;\s*)sm_session=([^;]+)/.exec(req.headers.cookie || '');
    const user = await auth.userFor(b || (cookie && decodeURIComponent(cookie[1])));
    if (user) return { user, tokenRole: null };
    const t = b && await db.get('SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL', hash(b));
    if (!t) throw new HttpError(401, 'Sign in first, or send a personal API token.');
    if (String(t.account_id) !== String(org)) throw new HttpError(404, 'Not found.'); // a token belongs to one organisation
    const u = await db.get('SELECT * FROM users WHERE id = ?', t.user_id);
    if (!u) throw new HttpError(401, 'The token owner is gone.');
    return { user: u, tokenRole: t.role };
};

export function scriptRoutes({ db, auth, audit, now = () => Date.now() }) {
  const iso = () => new Date(now()).toISOString();
  const member = async (user, org) => { const r = await auth.roleIn(user.id, org); if (!r) throw new HttpError(404, 'Not found.'); return roleOf(r); };
  const principal = principalOf(db, auth);
  const row = (t) => ({ id: Number(t.id), label: t.label, role: t.role, createdAt: t.created_at, revoked: !!t.revoked_at, user: t.user_id });
  const run = async ({ req, m, body }) => {
    const { user, tokenRole } = await principal(req, m[1]);
    const role = effectiveRole(await member(user, m[1]), tokenRole);
    if (m[2]) { // ADM-011: re-run a saved workflow (record setting/workflow.<id> = { script, files, macros, profile, project }); only dryRun comes from the call
      const w = await db.get("SELECT data FROM records WHERE account_id = ? AND kind = 'setting' AND id = ?", Number(m[1]), 'workflow.' + m[2]);
      if (!w) throw new HttpError(404, 'Not found.');
      body = { ...JSON.parse(w.data), dryRun: !!(body && body.dryRun) };
    }
    let project = null;
    if (body && body.project != null) {
      const p = await planRow(db, Number(m[1]), body.project.id ?? body.project);
      if (!p) throw new HttpError(404, 'Not found.'); // another organisation's project is not here
      project = p;
    }
    const r = hostedRun({ E, role, project, body, now });
    try { await audit.add(user, m[1], { action: 'script', project: project ? String(project.name) : null, subject: m[2] ? 'workflow ' + m[2] : 'scripts/run', result: r.status === 200 ? 'ok' : 'refuse', message: 'exit ' + (r.body.exit ?? '-') + ' HTTP ' + r.status + (tokenRole ? ' (token ' + tokenRole + ')' : ''), detail: { role, statements: r.body.stats && r.body.stats.statements, dryRun: !!(body && body.dryRun) } }); } catch (e) { console.error(e); }
    if (r.status !== 200) { const { error, ...rest } = r.body; throw new HttpError(r.status, error, rest); }
    return r.body;
  };
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/scripts\/run$/, run],
    ['POST', /^\/api\/orgs\/([\w-]+)\/workflows\/([\w.:-]+)\/run$/, run],
    ['GET', /^\/api\/orgs\/([\w-]+)\/tokens$/, async ({ user, m }) => { await member(user, m[1]); return { tokens: (await db.all('SELECT * FROM api_tokens WHERE account_id = ? AND user_id = ? ORDER BY id', Number(m[1]), user.id)).map(row) }; }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/tokens$/, async ({ user, m, body }) => {
      const mine = await member(user, m[1]), role = (body && body.role) || mine;
      if (!(role in RANK)) throw new HttpError(400, 'Role must be viewer, planner or admin.');
      if (RANK[role] > RANK[mine]) throw new HttpError(403, 'A token cannot have a higher role than yours (' + mine + ').');
      const secret = 'smt_' + randomBytes(24).toString('hex');
      const { id } = await db.get('INSERT INTO api_tokens (account_id, user_id, label, role, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', Number(m[1]), user.id, String((body && body.label) || '').slice(0, 80), role, hash(secret), iso());
      return { id: Number(id), token: secret, role, note: 'Shown once; only its hash is stored.' };
    }, true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/tokens\/([\w-]+)$/, async ({ user, m }) => {
      await member(user, m[1]);
      const r = await db.run('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND account_id = ? AND user_id = ? AND revoked_at IS NULL', iso(), Number(m[2]), Number(m[1]), user.id);
      if (!r.changes) throw new HttpError(404, 'Not found.');
      return { revoked: true };
    }, true],
    ['GET', /^\/api\/openapi\.json$/, () => openApi(ROUTES)],
  ];
}
