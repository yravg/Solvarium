// SchedMate API: /health and the account routes (T-10-01). Mail goes through mail.mjs (MAIL_PROVIDER env; the memory mailer is the
// default of createApp for tests). Start: node server/index.mjs [db file]. The database is PostgreSQL when DATABASE_URL is a
// postgres:// URL (D1: the VPS), else the SQLite file (default schedmate.db): see db/index.mjs.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openDb, databaseTarget } from './db/index.mjs';
import { createAuth, memoryMailer, HttpError } from './auth.mjs';
import { mailerFromEnv } from './mail.mjs';
import { createRecords, recordRoutes } from './records.mjs';
import { createAi } from './ai.mjs';
import { streamChat } from '../app/modelsetup.mjs';
import { createAccount, accountRoutes } from './account.mjs';
import { createUsage, usageRoutes } from './usage.mjs';
import { planRoutes } from './plans.mjs';
import { billingRoutes } from './billing/routes.mjs';
import { createAudit, auditRoutes } from './audit.mjs';
import { createOperator, operatorRoutes } from './operator.mjs';
import { pdfRoutes } from './pdf.mjs';
import { scriptRoutes } from './scripts.mjs';
import { engineRoutes } from './engine.mjs';
import { createInbound, inboundRoutes } from './inbound.mjs';
import { createSso, ssoRoutes } from './sso.mjs';
import { createCollab, collabRoutes } from './collab.mjs';
import { createPublicApi } from './publicApi.mjs';
import { createTenantHost, tenantRoutes } from './tenantHost.mjs';
import { createTriggers, triggerRoutes } from './triggers.mjs';
import { createShare, shareRoutes } from './share.mjs';
import { createLimiter, ruleFor, clientKey, securityHeaders, posture } from './hardening.mjs';
import { buildInfo } from '../app/buildinfo.mjs';

export const { version: VERSION, commit: COMMIT } = buildInfo();
const COOKIE = 'sm_session';
const MAX_BODY = 8 * 1024 * 1024; // one project record with its payload
const SECURE = process.env.NODE_ENV === 'production' ? '; Secure' : ''; // hosted behind HTTPS

const sessionOf = (req) => {
  const b = /^Bearer\s+(\S+)/.exec(req.headers.authorization || '');
  if (b) return b[1];
  const c = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || '');
  return c ? decodeURIComponent(c[1]) : null;
};
async function bodyOf(req) {
  let size = 0; const parts = [];
  for await (const chunk of req) { size += chunk.length; if (size > MAX_BODY) throw new HttpError(413, 'Request too large.'); parts.push(chunk); }
  if (!parts.length) return {};
  req.rawBody = Buffer.concat(parts).toString('utf8'); // billing webhooks verify the bytes that were signed
  try { return JSON.parse(req.rawBody); } catch { throw new HttpError(400, 'Body must be JSON.'); }
}
const send = (res, status, data, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...securityHeaders(), ...headers });
  res.end(JSON.stringify(data));
};

/** The request handler, so tests and a host process can mount it. db: an opened database (`await openDb(...)`, db/index.mjs). */
export function createApp({ db, mailer = memoryMailer(), now, appUrl, ai: aiOpts = {},
  operators = (process.env.SCHEDMATE_OPERATORS || '').split(','), billing: billingOpts = {}, sso: ssoOpts = {}, inbound: inboundOpts = {}, collab: collabOpts = {}, webhooks: webhookOpts = {}, baseDomain, backupDir = process.env.SCHEDMATE_BACKUP_DIR || null,
  limiter = null, trustProxy = /^(1|true|yes)$/i.test(process.env.SCHEDMATE_TRUST_PROXY || ''), triggerSecret = process.env.SCHEDMATE_TRIGGER_SECRET || '', env = process.env } = {}) {
  if (!db) throw new Error('createApp needs an opened database: createApp({ db: await openDb(...) })');
  const auth = createAuth({ db, mailer, now, appUrl });
  const collab = createCollab({ db, auth, now, ...collabOpts });
  const triggers = createTriggers({ db, auth, now, secret: triggerSecret });
  // ENG-004: a saved schedule version is a 'schedule-update' trigger event; the record publish is the one place every save passes
  const publish = async (org, event, data, project) => {
    await collab.publish(org, event, data, project);
    if (event === 'record' && data && data.kind === 'version' && !data.deleted) await triggers.add(org, 'schedule-update', String(data.id) + '@' + String(data.updatedAt)).catch((e) => console.error(e));
  };
  const records = createRecords({ db, auth, now, publish });
  const ai = createAi({ db, now, ...aiOpts });
  const account = createAccount({ db, auth, now });
  const share = createShare({ db, auth, audit: null, mailer, now, appUrl });
  const usage = createUsage({ db, auth, now, operators, backupDir });
  const audit = createAudit({ db, auth, now, publish: collab.publish });
  share.audit = audit;
  const operator = createOperator({ db, audit, usage });
  const sso = createSso({ db, auth, now, ...ssoOpts });
  const inbound = createInbound({ db, auth, now, onMail: (org, id) => triggers.add(org, 'email', 'mail:' + id), ...inboundOpts });
  const webhooks = createPublicApi({ db, auth, now, ...webhookOpts });
  const tenantHost = createTenantHost({ db, auth, baseDomain });
  // /api/ai/* acts for ?org=<id>, else the organisation of the tenant host, else the user's first organisation. Owners change the setup; any member chats.
  const orgFor = async (req, user, roles) => {
    const q = new URL(req.url, 'http://x').searchParams.get('org') || req.tenant;
    const orgs = await auth.orgsOf(user), org = q ? orgs.find(o => String(o.id) === q) : orgs[0];
    if (!org) throw new HttpError(404, 'Organisation not found.');
    if (roles && !roles.includes(org.role)) throw new HttpError(403, 'Only an owner can change the model setup.');
    return org.id;
  };
  const cookieOf = (session) => `${COOKIE}=${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${SECURE}`;
  const sessionPayload = async (user) => ({ user: { id: user.id, email: user.email, name: user.name }, orgs: await auth.orgsOf(user) });
  const routes = [
    ['GET', /^\/health$/, () => ({ ok: true, version: VERSION, commit: COMMIT })],
    ['POST', /^\/api\/auth\/link$/, async ({ body }) => auth.requestLink(body.email)],
    ['POST', /^\/api\/auth\/signin$/, async ({ body, res }) => {
      const { session, user } = await auth.signIn(body.token, body.name);
      res.setHeader('set-cookie', cookieOf(session));
      return sessionPayload(user);
    }],
    // T-15-02: sign-up (email + password + organisation name, starts the 14-day trial) and password sign-in
    ['POST', /^\/api\/auth\/signup$/, async ({ body, res }) => { const { session, user } = await auth.signUp(body); res.setHeader('set-cookie', cookieOf(session)); return sessionPayload(user); }],
    ['POST', /^\/api\/auth\/login$/, async ({ body, res }) => { const { session, user } = await auth.login(body.email, body.password); res.setHeader('set-cookie', cookieOf(session)); return sessionPayload(user); }],
    ['POST', /^\/api\/auth\/signout$/, ({ req, res }) => { res.setHeader('set-cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`); return auth.signOut(sessionOf(req) || ''); }],
    ['GET', /^\/api\/auth\/me$/, ({ user }) => sessionPayload(user), true],
    ['POST', /^\/api\/orgs$/, ({ user, body }) => auth.createOrg(user, body.name), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/members$/, ({ user, m }) => auth.members(user, m[1]), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/invites$/, ({ user, body, m }) => auth.invite(user, m[1], body.email, body.role), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)$/, ({ user, body, m }) => auth.setRole(user, m[1], m[2], body.role), true],
    ['POST', /^\/api\/invites\/accept$/, ({ user, body }) => auth.acceptInvite(user, body.token), true],
    ...recordRoutes(records),
    ...accountRoutes(account),
    ...usageRoutes(usage),
    ...planRoutes(db, auth), // T-14-12: slot counter, import gate, archive / un-archive
    ...billingRoutes(db, auth, { now, appUrl, ...billingOpts }), // D3: checkout (Xendit / Paddle / sandbox by country), billing summary, provider webhooks
    ...auditRoutes(audit),   // append-only audit trail: POST / GET /api/orgs/:org/audit
    ...operatorRoutes(operator), // ADM-010: operator reads a customer workspace, with a reason, audited in the customer's trail
    ...pdfRoutes({ auth }),  // POST /api/orgs/:org/reports/pdf: report HTML → PDF in headless Chromium (501 when none)
    ...scriptRoutes({ db, auth, audit, now }), // F30: POST /api/orgs/:org/scripts/run, personal API tokens, GET /api/openapi.json
    ...engineRoutes({ auth }), // ENG-012: POST /api/orgs/:org/engine/run, the engine of the page as a service
    ...ssoRoutes(sso, { cookie: cookieOf }), // SEC-002: OIDC sign-in per organisation
    ...inboundRoutes(inbound), // INT-002 / ALR-010: inbound alert mail webhook, the inbox of an organisation
    ...triggerRoutes(triggers, { audit }), // ENG-004: cadence / schedule-update / email trigger events for the routines of an organisation
    ...shareRoutes(share), // HCK-007: share a report summary with members of the organisation by mail
    ['GET', /^\/api\/ops\/security$/, ({ req, user }) => { usage.operator(user); return { posture: posture(env, req) }; }, true],
    ...collabRoutes(collab), // COL-004 / COL-006: comments, feed, access requests, presence
    ...tenantRoutes(tenantHost), // WS-001: the organisation of a subdomain, and the owner's setting of it
    ...webhooks.routes, // INT-003: read-only /api/v1 (schedules, alerts, change sets, reports) and webhooks
    ['GET', /^\/api\/ai\/setup$/, async ({ req, user }) => ai.setup(await orgFor(req, user)), true],
    ['PUT', /^\/api\/ai\/setup$/, async ({ req, user, body }) => ai.save(await orgFor(req, user, ['owner']), body), true],
    ['POST', /^\/api\/ai\/setup\/test$/, async ({ req, user, body }) => { const { id, ...rest } = body; return ai.test(await orgFor(req, user, ['owner']), id, rest); }, true],
    ['GET', /^\/api\/ai\/usage$/, async ({ req, user }) => ai.usage(await orgFor(req, user)), true],
    // NFR-007: with `stream` the text goes out as server-sent events while the model writes it (modelsetup.mjs streamChat)
    ['POST', /^\/api\/ai\/chat$/, async ({ req, res, user, body }) => { const org = await orgFor(req, user); return body.stream ? streamChat(res, (onDelta) => ai.chat(org, body, onDelta)) : ai.chat(org, body); }, true],
  ];
  // COL-001: a write of the organisation that is not a record save (records, audit rows, comments and presence publish their own event)
  // is announced here, the one place every route passes: the members' streams get `change` with the area, never the data.
  // Deliberately silent: calculations (engine, reports, scripts, workflow runs), usage counters, personal tokens, and the routes with no organisation
  // in the path (sign-in, accepting an invite, the model setup, payment and mail webhooks).
  const ORG_WRITE = /^\/api\/orgs\/(\d+)\/(plan|members|invites|access-requests|sso|subdomain|alerts|webhooks)\b/;
  const handler = async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      // SEC rate limits: counted per address and rule before any work is done
      const rule = ruleFor(req.method, path);
      if (limiter && rule && path !== '/health') {
        const lim = limiter.check(clientKey(req, trustProxy), rule);
        if (!lim.ok) return send(res, 429, { error: 'Too many requests. Try again in ' + lim.retryAfter + ' s.' }, { 'retry-after': String(lim.retryAfter) });
      }
      const hit = routes.map(([method, re, fn, signedIn]) => ({ method, m: re.exec(path), fn, signedIn })).filter(r => r.m);
      const r = hit.find(h => h.method === req.method);
      if (!r) return send(res, hit.length ? 405 : 404, { error: hit.length ? 'Method not allowed.' : 'Not found.' });
      // WS-001: on the subdomain of an organisation only that organisation is reachable, whatever else the session belongs to
      const tenant = path === '/health' ? undefined : await tenantHost.orgOf(req.headers.host);
      if (tenant === null) return send(res, 404, { error: 'Workspace not found.' });
      if (tenant) {
        req.tenant = String(tenant.id);
        const asked = (/^\/api\/orgs\/([\w-]+)/.exec(path) || [])[1] || new URL(req.url, 'http://x').searchParams.get('org');
        if (asked && asked !== req.tenant) return send(res, 404, { error: 'Organisation not found.' });
      }
      const user = r.signedIn ? await auth.userFor(sessionOf(req)) : null;
      if (r.signedIn && !user) return send(res, 401, { error: 'Sign in first.' });
      const body = req.method === 'GET' ? {} : await bodyOf(req);
      const out = await webhooks.around({ method: req.method, path, body }, () => r.fn({ req, res, body, user, m: r.m, session: sessionOf(req) }));
      const w = req.method !== 'GET' && ORG_WRITE.exec(path);
      if (w) await collab.publish(w[1], 'change', { area: w[2], by: user ? user.name || user.email : null });
      try { await usage.track(req, path, user); } catch (e) { console.error(e); } // counting never fails a request
      if (res.headersSent) return; // a streamed reply is already out
      if (out && out.html) { // the operations page
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
        return res.end(out.html);
      }
      if (out && out.file) { // a download, such as the data export ZIP
        res.writeHead(200, { 'content-type': out.file.type, 'content-disposition': `attachment; filename="${out.file.name}"`, 'cache-control': 'no-store' });
        return res.end(out.file.bytes);
      }
      send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra || {}) });
      send(res, 500, { error: 'Server error.' }); // details stay in the server log, never in the response
      console.error(e);
    }
  };
  handler.auth = auth; handler.ai = ai; handler.audit = audit; handler.webhooks = webhooks; handler.routes = routes; handler.limiter = limiter; handler.triggers = triggers;
  return handler;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.PORT) || 33034;
  const target = databaseTarget(process.argv[2]);
  const db = await openDb(target);
  createServer(createApp({ db, mailer: mailerFromEnv(), limiter: createLimiter() })).listen(port, () => console.log(`SchedMate API ${VERSION} on :${port} (${db.dialect})`));
}
