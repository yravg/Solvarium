// SchedMate API: /health and the account routes (T-10-01). Mail goes through mail.mjs (MAIL_PROVIDER env; the memory mailer is the
// default of createApp for tests). Start: node server/index.mjs [db file]. The database is PostgreSQL when DATABASE_URL is a
// postgres:// URL (D1: the VPS), else the SQLite file (default schedmate.db): see db/index.mjs.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { openDb, databaseTarget } from './db/index.mjs';
import { createAuth, memoryMailer, HttpError, APPROVER_ROLES } from './auth.mjs';
import { seedDemoUsers } from './demoUsers.mjs';
import { localOnlyRoutes } from './cli/routes.mjs';
import { csrfProblem } from './guard.mjs';
import { mailerFromEnv } from './mail.mjs';
import { createRecords, recordRoutes } from './records.mjs';
import { createFolders, folderRoutes } from './folders.mjs';
import { createAi, assertChatRole } from './ai.mjs';
import { pageAgentStep } from './pageAgent.mjs';
import { createChat } from './chat/routes.mjs';
import { createLinkSnap } from './linkSnap.mjs';
import { streamChat } from '../app/modelsetup.mjs';
import { createAccount, accountRoutes } from './account.mjs';
import { createUsage, usageRoutes } from './usage.mjs';
import { planRoutes, adminPlanRoutes, canPlanPreview } from './plans.mjs';
import { billingRoutes } from './billing/routes.mjs';
import { createAudit, auditRoutes } from './audit.mjs';
import { createOperator, operatorRoutes } from './operator.mjs';
import { pdfRoutes } from './pdf.mjs';
import { scriptRoutes } from './scripts.mjs';
import { mcpRoutes } from './mcp.mjs';
import { engineRoutes } from './engine.mjs';
import { spiderDispatchRoutes } from './spiderDispatch.mjs';
import { transportRoutes } from './transport.mjs';
import { createSpiderManager, spiderManagerRoutes } from './spiderManager.mjs';
import { createInbound, inboundRoutes } from './inbound.mjs';
import { createSso, ssoRoutes } from './sso.mjs';
import { createCollab, collabRoutes } from './collab.mjs';
import { createCommunity, communityRoutes } from './community.mjs';
import { createPublicApi } from './publicApi.mjs';
import { createTenantHost, tenantRoutes } from './tenantHost.mjs';
import { createTriggers, triggerRoutes } from './triggers.mjs';
import { createShare, shareRoutes } from './share.mjs';import { createClientLink, clientLinkRoutes } from './clientLink.mjs';
import { createReviewLinks, reviewLinkRoutes } from './reviewLinks.mjs';
import { createExtensions, extensionRoutes } from './extensions.mjs';
import { createPublicStore, publicStoreRoutes, verifiedKey } from './publicStore.mjs';
import { createConnectors, connectorRoutes } from './connectors.mjs';
import { createChallenge, challengeRoutes } from './challenge.mjs';
import { createFeedback, feedbackRoutes } from './feedback.mjs';
import { createSharedAccess, sharedAccessRoutes } from './sharedAccess.mjs'; // EXT-009: shared People & Access route shapes
import { createPeopleAccess, peopleAccessRoutes } from './peopleAccess.mjs';
import { createSkills, skillsRoutes } from './skills.mjs';
import { licenceRoutes } from './licence.mjs';
import { releaseRoutes } from './releases.mjs';
import { createLimiter, ruleFor, emailRuleFor, clientKey, securityHeaders, posture, trustProxyFrom } from './hardening.mjs';
import { buildInfo } from '../app/buildinfo.mjs';
import { apiHostList, hostAllowed } from '../app/allowed-hosts.mjs';

export const { version: VERSION, commit: COMMIT } = buildInfo();
const COOKIE = 'sm_session';
const MAX_BODY = 8 * 1024 * 1024; // one project record with its payload
// QA-09: Secure whenever the site is https (APP_URL, or the request came over TLS / through an https proxy), not only under NODE_ENV=production
const secureFor = (req, appUrl) => (process.env.NODE_ENV === 'production' || /^https:/i.test(appUrl || process.env.APP_URL || '')
  || (req && (req.socket && req.socket.encrypted || /^https$/i.test(String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()))) ? '; Secure' : '');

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
  let body = JSON.stringify(data);
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...securityHeaders(), ...headers };
  // A project list of a few hundred KB crosses a slow link (the VPS over Tailscale) about ten times faster gzipped.
  if (body.length > 1024 && /\bgzip\b/.test((res.req && res.req.headers['accept-encoding']) || '')) { body = gzipSync(body); h['content-encoding'] = 'gzip'; h.vary = 'accept-encoding'; }
  res.writeHead(status, h);
  res.end(body);
};

/** The request handler, so tests and a host process can mount it. db: an opened database (`await openDb(...)`, db/index.mjs). */
export function createApp({ db, mailer = memoryMailer(), now, appUrl, ai: aiOpts = {},
  operators = (process.env.SCHEDMATE_OPERATORS || '').split(','), admins = (process.env.SCHEDMATE_ADMIN_EMAILS || '').split(','),
  privileged = (process.env.SCHEDMATE_PRIVILEGED_EMAILS || '').split(','),
  billing: billingOpts = {}, sso: ssoOpts = {}, connectors: connectorOpts = {}, inbound: inboundOpts = {}, collab: collabOpts = {}, webhooks: webhookOpts = {}, baseDomain, backupDir = process.env.SCHEDMATE_BACKUP_DIR || null,
  allowedHosts = null, limiter = null, trustProxy = trustProxyFrom(), triggerSecret = process.env.SCHEDMATE_TRIGGER_SECRET || '', env = process.env,
  googleClientId = process.env.GOOGLE_CLIENT_ID || '', googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '',
  signup = process.env.SCHEDMATE_SIGNUP === 'invite' ? 'invite' : 'open' } = {}) {
  if (!db) throw new Error('createApp needs an opened database: createApp({ db: await openDb(...) })');
  const siteUrl = appUrl || process.env.APP_URL || 'http://localhost:33033';
  const auth = createAuth({ db, mailer, now, appUrl: siteUrl, signup, admins });
  const spiderManager = createSpiderManager({ maxInstances: Number(process.env.SCHEDMATE_MAX_SPIDERS) || 16 });
  const collab = createCollab({ db, auth, now, ...collabOpts });
  const triggers = createTriggers({ db, auth, now, secret: triggerSecret });
  // ENG-004: a saved schedule version is a 'schedule-update' trigger event; the record publish is the one place every save passes
  const publish = async (org, event, data, project) => {
    await collab.publish(org, event, data, project);
    if (event === 'record' && data && data.kind === 'version' && !data.deleted) await triggers.add(org, 'schedule-update', String(data.id) + '@' + String(data.updatedAt)).catch((e) => console.error(e));
  };
  const projectAdmins = [...admins, ...privileged];
  const records = createRecords({ db, auth, now, publish, admins: projectAdmins });
  const folders = createFolders({ db, auth, audit: null, records, now, admins: projectAdmins });
  const ai = createAi({ db, now, ...aiOpts });
  // chat shell (docs/architecture/chat-contract.md): credits ledger, plan gates, the streamed turn, top-ups and usage under /api/ai/shell/
  const chat = createChat({ db, auth, ai, env, now: now || undefined, transport: billingOpts.transport, fetchImpl: aiOpts.fetchImpl, appUrl: siteUrl });
  const linkSnap = createLinkSnap({ allowPrivate: aiOpts && aiOpts.allowPrivate, lookup: aiOpts && aiOpts.lookup });
  const account = createAccount({ db, auth, now, admins: projectAdmins });
  const share = createShare({ db, auth, audit: null, mailer, now, appUrl });
  const clientLink = createClientLink({ db, auth, now, appUrl: siteUrl || appUrl });
  const reviewLinks = createReviewLinks({ db, auth, now });
  const usage = createUsage({ db, auth, now, operators, backupDir });
  const audit = createAudit({ db, auth, now, publish: collab.publish });
  share.audit = audit;
  folders.audit = audit;
  const operator = createOperator({ db, audit, usage });
  const community = createCommunity({ db, auth, audit, collab, now, staff: admins });
  const extensions = createExtensions({ db, auth, audit, now, admins, verifiedOf: (key) => verifiedKey(db, key) }); // PLG-040 / PLG-041: org extension store and policy
  const publicStore = createPublicStore({ db, auth, audit, extensions, now, admins }); // PLG-060: public store, review queue, ratings, verified authors
  const connectors = createConnectors({ db, auth, audit, now, ...connectorOpts }); // PLG-063: admin-held connector secrets, scheduled server runs
  const challenge = createChallenge({ db, now }); // COM-010: solver challenge board, every order replayed through plain airl
  const feedback = createFeedback({ db, auth, admins, now }); // F204: feedback inbox
  const skills = createSkills({ db, now }); // F206: own skills and skill-list settings
  const sso = createSso({ db, auth, audit, now, ...ssoOpts });
  auth.bindAudit(audit);
  const inbound = createInbound({ db, auth, now, onMail: (org, id) => triggers.add(org, 'email', 'mail:' + id), ...inboundOpts });
  const webhooks = createPublicApi({ db, auth, admins: projectAdmins, now, ...webhookOpts });
  const tenantHost = createTenantHost({ db, auth, baseDomain });
  // /api/ai/* acts for ?org=<id>, else the organisation of the tenant host, else the user's first organisation. Owners change the setup; any member chats.
  const orgFor = async (req, user, roles) => {
    const q = new URL(req.url, 'http://x').searchParams.get('org') || req.tenant;
    const orgs = await auth.orgsOf(user), org = q ? orgs.find(o => String(o.id) === q) : orgs[0];
    if (!org) throw new HttpError(404, 'Organisation not found.');
    if (roles && !roles.includes(org.role)) throw new HttpError(403, 'Only an owner can change the model setup.');
    return org.id;
  };
  // ONE limiter (hardening.mjs): the per-address RULES of SEC-001 when the host passes `limiter` (the entry point below does; tests opt in), and
  // the QA-04 per-e-mail second key (EMAIL_RULES), always counted, in the same store. trustProxy: SCHEDMATE_TRUST_PROXY, or TRUST_PROXY=1.
  const lim = limiter || createLimiter({ now });
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const privSet = new Set(projectAdmins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  // the Secure flag follows the request (res.secureCookie, set per request before any route runs)
  const cookieOf = (session, res) => `${COOKIE}=${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${res && res.secureCookie != null ? res.secureCookie : secureFor(null, appUrl)}`;
  const sessionPayload = async (user) => ({ user: { id: user.id, email: user.email, name: user.name }, orgs: await auth.orgsOf(user), planPreview: canPlanPreview(user.email, admins), admin: adminSet.has(String(user.email || '').toLowerCase()) });
  const routes = [
    ['GET', /^\/health$/, () => ({ ok: true, version: VERSION, commit: COMMIT })],
    ['POST', /^\/api\/auth\/link$/, async ({ body }) => auth.requestLink(body.email)],
    ['POST', /^\/api\/auth\/signin$/, async ({ body, res }) => {
      const { session, user } = await auth.signIn(body.token, body.name);
      await reviewLinks.verify(session, user);
      res.setHeader('set-cookie', cookieOf(session, res));
      return sessionPayload(user);
    }],
    // the 6-digit code from the same e-mail (login-page step 6): the default way in
    ['POST', /^\/api\/auth\/code$/, async ({ body, res }) => {
      const { session, user } = await auth.signInWithCode(body.email, body.code, body.name);
      await reviewLinks.verify(session, user);
      res.setHeader('set-cookie', cookieOf(session, res));
      return sessionPayload(user);
    }],
    // Google sign-in (login-page step 9): /start answers the consent URL, /callback sets the cookie and goes home
    ['GET', /^\/api\/auth\/config$/, () => ({ google: !!(googleClientId && googleClientSecret), mail: mailer.name !== 'none' })],
    ['GET', /^\/api\/auth\/google\/start$/, ({ res }) => {
      if (!googleClientId || !googleClientSecret) throw new HttpError(501, 'Google sign-in is not configured.');
      const state = randomBytes(24).toString('base64url');
      res.setHeader('set-cookie', `sm_gstate=${state}; HttpOnly; SameSite=Lax; Path=/; Max-Age=600${res.secureCookie || ''}`);
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.searchParams.set('client_id', googleClientId);
      u.searchParams.set('redirect_uri', siteUrl + '/api/auth/google/callback');
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'openid email profile');
      u.searchParams.set('state', state);
      u.searchParams.set('prompt', 'select_account');
      return { url: u.toString() };
    }],
    ['GET', /^\/api\/auth\/google\/callback$/, async ({ req, res }) => {
      const q = new URL(req.url, 'http://x').searchParams;
      const clear = `sm_gstate=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${res.secureCookie || ''}`;
      const back = (why) => { res.writeHead(302, { location: '/login' + (why ? '?gerr=' + why : ''), 'set-cookie': clear, ...securityHeaders() }); res.end(); };
      const sent = String(q.get('state') || '');
      const held = (/sm_gstate=([^;]+)/.exec(String(req.headers.cookie || '')) || [])[1] || '';
      if (q.get('error')) return back(''); // the visitor cancelled: a plain login page
      if (!googleClientId || !googleClientSecret) return back('config');
      if (!sent || sent !== held) return back('state');
      if (!q.get('code')) return back('exchange');
      let claims = null;
      try {
        const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: String(q.get('code')), client_id: googleClientId, client_secret: googleClientSecret, redirect_uri: siteUrl + '/api/auth/google/callback', grant_type: 'authorization_code' }), signal: AbortSignal.timeout(10000) });
        const tokenBody = await r.json().catch(() => null);
        const payload = String((tokenBody && tokenBody.id_token) || '').split('.')[1];
        claims = payload ? JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) : null;
        if (!r.ok) claims = null;
      } catch { claims = null; }
      if (!claims || claims.aud !== googleClientId || claims.exp * 1000 < Date.now() || claims.email_verified === false) return back('token');
      try {
        const { session, user } = await auth.signInWithEmail(claims.email, claims.name || '');
        if (claims.email_verified === true) await reviewLinks.verify(session, user);
        res.writeHead(302, { location: '/', 'set-cookie': [clear, cookieOf(session, res)], ...securityHeaders() });
        res.end();
      } catch (e) { if (e instanceof HttpError) return back('signup'); throw e; }
    }],
    ['POST', /^\/api\/auth\/password\/reset$/, ({ body }) => auth.requestPasswordReset(body.email)],
    ['POST', /^\/api\/auth\/password\/set$/, async ({ body, res }) => {
      const { session, user } = await auth.resetPassword(body.token, body.password);
      res.setHeader('set-cookie', cookieOf(session, res));
      return sessionPayload(user);
    }],
    // T-15-02: sign-up (email + password + organisation name, starts the 14-day trial) and password sign-in
    ['POST', /^\/api\/auth\/signup$/, async ({ body, res }) => { const { session, user } = await auth.signUp(body); res.setHeader('set-cookie', cookieOf(session, res)); return sessionPayload(user); }],
    ['POST', /^\/api\/auth\/login$/, async ({ body, res }) => { const { session, user } = await auth.login(body.email, body.password); res.setHeader('set-cookie', cookieOf(session, res)); return sessionPayload(user); }],
    ['POST', /^\/api\/auth\/signout$/, ({ req, res }) => { res.setHeader('set-cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFor(req, appUrl)}`); return auth.signOut(sessionOf(req) || ''); }],
    ['GET', /^\/api\/auth\/me$/, ({ user }) => sessionPayload(user), true],
    // the front door (deploy/caddy/Caddyfile.accounts forward_auth) asks this before every gated request: 401 sends the visitor to /login;
    // x-solv-admin tells deploy/serve.mjs whether this user may change the instance model setup (SCHEDMATE_ADMIN_EMAILS)
    ['GET', /^\/api\/auth\/gate$/, ({ user, res }) => { const em = String(user.email || '').toLowerCase(); res.setHeader('x-solv-admin', adminSet.has(em) ? '1' : '0'); res.setHeader('x-solv-library', privSet.has(em) ? '1' : '0'); return { ok: true }; }, true],
    ['POST', /^\/api\/orgs$/, ({ user, body }) => auth.createOrg(user, body.name), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/members$/, ({ user, m }) => auth.members(user, m[1]), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/invites$/, ({ user, m }) => auth.pendingInvites(user, m[1]), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/invites$/, ({ user, body, m }) => auth.invite(user, m[1], body.email, body.role), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/invites\/resend$/, ({ user, body, m }) => auth.resendInvite(user, m[1], body && body.email), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)$/, ({ user, body, m }) => auth.setRole(user, m[1], m[2], body.role), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)\/deactivate$/, ({ user, m }) => auth.setMemberActive(user, m[1], m[2], false), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)\/reactivate$/, ({ user, m }) => auth.setMemberActive(user, m[1], m[2], true), true],
    ['POST', /^\/api\/invites\/accept$/, ({ user, body }) => auth.acceptInvite(user, body.token), true],
    // FEAT-20 / COL-002: a sign-off (change request accepted, scenario merged into the live schedule, skill approved) is the owner's or an
    // approver's; an editor gets 403 with the sentence the screens show. The row lands in the append-only audit trail as action 'signoff'.
    ['POST', /^\/api\/orgs\/([\w-]+)\/signoff$/, async ({ user, body, m }) => {
      const role = await auth.roleIn(user.id, m[1]);
      if (!role) throw new HttpError(404, 'Organisation not found.');
      if (!APPROVER_ROLES.includes(role)) throw new HttpError(403, (user.name || user.email) + ' may not approve this: only an approver or an owner signs off.');
      const subject = String(body.subject || '').trim();
      if (!subject) throw new HttpError(400, 'Name what is signed off.');
      const id = await audit.systemAdd(user, m[1], { action: 'signoff', subject, project: body.project, version: body.version, message: body.message, ref: body.ref ? 'signoff:' + body.ref : null });
      return { ok: true, id, role };
    }, true],
    ...recordRoutes(records),
    ...folderRoutes(folders),
    ...accountRoutes(account),
    ...usageRoutes(usage),
    ...planRoutes(db, auth, admins), // T-14-12: slot counter, import gate, archive / un-archive; plan preview for owner emails
    ...adminPlanRoutes(db, admins), // instance-level: edit what a tier's numbers are (SCHEDMATE_ADMIN_EMAILS), never the per-org ROLES
    ...billingRoutes(db, auth, { now, appUrl, ledger: chat.ledger, sandboxPay: chat.sandbox, ...billingOpts }), // D3: checkout (Xendit / Paddle / sandbox by country), billing summary, provider webhooks
    ...auditRoutes(audit),   // append-only audit trail: POST / GET /api/orgs/:org/audit
    ...operatorRoutes(operator), // ADM-010: operator reads a customer workspace, with a reason, audited in the customer's trail
    ...pdfRoutes({ auth }),  // POST /api/orgs/:org/reports/pdf: report HTML → PDF in headless Chromium (501 when none)
    ...scriptRoutes({ db, auth, audit, now }), // F30: POST /api/orgs/:org/scripts/run, personal API tokens, GET /api/openapi.json
    ...mcpRoutes({ db, auth, audit, admins: projectAdmins }), // PLG-051: POST /api/orgs/:org/mcp, headless MCP on a saved version (session or personal token)
    ...engineRoutes({ auth }), // ENG-012: POST /api/orgs/:org/engine/run, the engine of the page as a service
    ...spiderDispatchRoutes({ auth }), // SPIDER: POST /api/orgs/:org/spider/run, the request_spider() dispatch (all Spider ops)
    ...spiderManagerRoutes({ auth, manager: spiderManager }), // SPIDER instances: AllowMultipleSpiders / CurSpider
    ...transportRoutes({ auth, env }), // FTP/SFTP upload connectors (toftp.exe / tosftp.exe counterparts)
    ...ssoRoutes(sso, { cookie: cookieOf }), // SEC-002: OIDC sign-in per organisation
    ...inboundRoutes(inbound), // INT-002 / ALR-010: inbound alert mail webhook, the inbox of an organisation
    ...connectorRoutes(connectors, triggers), // PLG-063: connectors, Run now, POST /api/triggers/extensions (before the generic /api/triggers/:kind)
    ...triggerRoutes(triggers, { audit }), // ENG-004: cadence / schedule-update / email trigger events for the routines of an organisation
    ...licenceRoutes({ env, now }), // E-02: licence key check with the vendor public key (SCHEDMATE_LICENCE_PUBLIC_KEY), stateless
    ...localOnlyRoutes(), // HOD OD-Q2: /api/agents/cli* and /api/fs/pick-folder answer 501 local_only here (server/cli/routes.mjs)
    ...releaseRoutes({ env }), // RS-SVC.1: public release feed GET /v1/apps/release_info for the desktop launcher (releases.json in SCHEDMATE_DATA_DIR)
    ...extensionRoutes(extensions), // PLG-040 / PLG-041: org store, versions, deploy, rollback, fork, retention, policy, kill list
    ...publicStoreRoutes(publicStore), // PLG-060: /api/store authors, submissions, review queue, listings, ratings; org install and update notices
    ...shareRoutes(share), // HCK-007: share a report summary with members of the organisation by mail
    ...clientLinkRoutes(clientLink), // G8.1: sign-in-free /r/:token page and comment thread
    ...reviewLinkRoutes(reviewLinks),
    ['GET', /^\/api\/ops\/security$/, ({ req, user }) => { usage.operator(user); return { posture: posture(env, req) }; }, true],
    ...collabRoutes(collab), // COL-004 / COL-006: comments, feed, access requests, presence
    ...challengeRoutes(challenge), // COM-010: /api/challenge boards and entries
    ...feedbackRoutes(feedback), // F204: /api/feedback send, list, triage, export
    ...skillsRoutes(skills), // F206: /api/skills settings and own skills
    ...communityRoutes(community), // COM-001: /api/community channels, posts, comments, reactions, statuses, subscriptions, reports
    ...tenantRoutes(tenantHost), // WS-001: the organisation of a subdomain, and the owner's setting of it
    ...webhooks.routes, // INT-003: read-only /api/v1 (schedules, alerts, change sets, reports) and webhooks
    ...chat.routes,
    ['GET', /^\/api\/ai\/setup$/, async ({ req, user }) => ai.setup(await orgFor(req, user)), true],
    ['PUT', /^\/api\/ai\/setup$/, async ({ req, user, body }) => ai.save(await orgFor(req, user, ['owner']), body), true],
    ['POST', /^\/api\/ai\/setup\/test$/, async ({ req, user, body }) => { const { id, keepOld, ...rest } = body; return ai.test(await orgFor(req, user, ['owner']), id, rest, { keepOld: keepOld === true }); }, true],
    // AUTO-DASH AD-80: a public dashboard link read for recreate (linkSnap.mjs: https, public hosts, 2 MB; a login wall asks for a screenshot)
    ['POST', /^\/api\/recreate\/link$/, async ({ req, user, body }) => { await orgFor(req, user); return linkSnap(body && body.url); }, true],
    ['GET', /^\/api\/ai\/usage$/, async ({ req, user }) => ai.usage(await orgFor(req, user)), true],
    // NFR-007: with `stream` the text goes out as server-sent events while the model writes it (modelsetup.mjs streamChat)
    ['POST', /^\/api\/ai\/chat$/, async ({ req, res, user, body }) => { const org = await orgFor(req, user); assertChatRole((await auth.orgsOf(user)).find(o => String(o.id) === String(org)).role); return body.stream ? streamChat(res, (onDelta) => ai.chat(org, body, onDelta)) : ai.chat(org, body); }, true],
    // Do it page agent (pageAgent.mjs): one checked action per call through ai.chat; a schedule write is refused here
    ['POST', /^\/api\/page-agent\/step$/, async ({ req, user, body }) => { const org = await orgFor(req, user); return pageAgentStep({ ai, org, role: (await auth.orgsOf(user)).find(o => String(o.id) === String(org)).role, body }); }, true],
  ];
  { const people = createPeopleAccess({ db, auth, admins, now }); routes.push(...peopleAccessRoutes(people)); routes.push(...sharedAccessRoutes(createSharedAccess({ db, auth, admins, log: people.log, now }))); people.wrap(routes); } // F205: /api/admin/people + access log; logs sign-ins / grants / roles, gates member AI access
  // COL-001: a write of the organisation that is not a record save (records, audit rows, comments and presence publish their own event)
  // is announced here, the one place every route passes: the members' streams get `change` with the area, never the data.
  // Deliberately silent: calculations (engine, reports, scripts, workflow runs), usage counters, personal tokens, and the routes with no organisation
  // in the path (sign-in, accepting an invite, the model setup, payment and mail webhooks).
  const ORG_WRITE = /^\/api\/orgs\/(\d+)\/(plan|members|invites|access-requests|sso|subdomain|alerts|webhooks)\b/;
  const handler = async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      // DNS-rebinding guard (app/allowed-hosts.mjs): a local run answers only loopback and the listed Host names; null = off (behind Caddy)
      if (allowedHosts && !hostAllowed(req.headers.host, allowedHosts)) return send(res, 403, { error: 'Unknown host.' });
      // SEC rate limits: counted per address and rule before any work is done
      const rule = ruleFor(req.method, path);
      if (limiter && rule && path !== '/health') {
        const c = lim.check(clientKey(req, trustProxy), rule);
        if (!c.ok) return send(res, 429, { error: 'Too many requests. Try again in ' + c.retryAfter + ' s.', retryAfter: c.retryAfter }, { 'retry-after': String(c.retryAfter) });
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
      // QA-09: a cookie-borne write from another site, or a form post (non-JSON body), is refused before any route runs
      const csrf = csrfProblem(req, COOKIE);
      if (csrf) return send(res, 403, { error: csrf });
      // QA-04: the auth routes are also limited per e-mail (the address limit ran above); over the limit -> 429 with Retry-After
      const er = emailRuleFor(req.method, path);
      const body0 = er ? await bodyOf(req) : null;
      if (er) {
        const email = String(body0.email || '').trim().toLowerCase();
        const wait = email ? lim.hit('em:' + er[0] + '|' + email, er[2], er[3]) : 0;
        if (wait) return send(res, 429, { error: 'Too many attempts. Try again in ' + Math.ceil(wait / 60) + ' min.', retryAfter: wait }, { 'retry-after': String(wait) });
      }
      res.secureCookie = secureFor(req, appUrl);
      const user = r.signedIn ? await auth.userFor(sessionOf(req)) : null;
      if (r.signedIn && !user) {
        if (req.method === 'GET' && path === '/api/auth/me' && String(req.headers['x-solv-optional-auth'] || '') === '1') return send(res, 200, { signedIn: false, user: null, orgs: [] });
        return send(res, 401, { error: 'Sign in first.' });
      }
      const body = body0 || (req.method === 'GET' ? {} : await bodyOf(req));
      const out = await webhooks.around({ method: req.method, path, body }, () => r.fn({ req, res, body, user, m: r.m, session: sessionOf(req) }));
      const w = req.method !== 'GET' && ORG_WRITE.exec(path);
      if (w) await collab.publish(w[1], 'change', { area: w[2], by: user ? user.name || user.email : null });
      try { await usage.track(req, path, user); } catch (e) { console.error(e); } // counting never fails a request
      if (res.headersSent) return; // a streamed reply is already out
      if (out && out.html) { // the operations page
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...securityHeaders(), 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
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
  handler.auth = auth; handler.ai = ai; handler.chat = chat; handler.audit = audit; handler.webhooks = webhooks; handler.routes = routes; handler.limiter = lim; handler.triggers = triggers; handler.spiderManager = spiderManager; handler.community = community; handler.extensions = extensions; handler.publicStore = publicStore; handler.connectors = connectors;
  return handler;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.PORT) || 33034;
  const host = process.env.HOST || '127.0.0.1'; // a container behind Caddy sets HOST=0.0.0.0 (deploy/Dockerfile, docker-compose.accounts.yml)
  const target = databaseTarget(process.argv[2]);
  const db = await openDb(target);
  const demo = await seedDemoUsers(db); if (demo.refused) console.error('demo users refused: ' + demo.refused);
  createServer(createApp({ db, mailer: mailerFromEnv(), limiter: createLimiter(), appUrl: process.env.APP_URL, allowedHosts: apiHostList(process.env) })).listen(port, host, () => console.log(`Solvarium API ${VERSION} on :${port} (${db.dialect})`));
}
