// docs-svg part: Platform (server, deploy kit, trial/roles, Hub tooling, single-file build, test gates, CI).
// Pictures use only the host classes (.box .hot .solid .off .warn .dot .ln .acc .ring and text .m .l .b .a .w .s .mono).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, c = 'box', rx = 8) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const T = (x, y, t, c = '') => `<text x="${x}" y="${y}" text-anchor="middle" class="${c}">${esc(t)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const SVG = (h, inner, label) => `<svg class="viz" viewBox="0 0 640 ${h}" role="img" aria-label="${esc(label)}"><defs><marker id="ah" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--mute)"/></marker></defs>${inner}</svg>`;
const an = (A, s) => (A ? s : '');
const dot = (A, path, dur = '4s', begin = '0s') => an(A, `<circle class="dot" r="4"><animateMotion dur="${dur}" begin="${begin}" repeatCount="indefinite" path="${path}"/></circle>`);
const pulse = (A, begin = '0s') => an(A, `<animate attributeName="opacity" values="1;.5;1" dur="2.4s" begin="${begin}" repeatCount="indefinite"/>`);

// input -> change -> result: 2 to 4 boxes joined by arrows. node = [title, subtitle, class]; note = one line under the chain
function chain(A, nodes, note, label) {
  const n = nodes.length, gap = 34, w = Math.floor((608 - gap * (n - 1)) / n), y = 28, h = 62;
  let s = '', path = '';
  nodes.forEach(([t, sub, c], i) => {
    const x = 16 + i * (w + gap);
    s += `<g>${R(x, y, w, h, c || 'box')}${T(x + w / 2, y + 26, t, 'b')}${T(x + w / 2, y + 46, sub, 'm')}${c === 'hot' ? pulse(A, i * 0.4 + 's') : ''}</g>`;
    if (i < n - 1) {
      s += `<path class="ln" d="M${x + w + 2},${y + h / 2} L${x + w + gap - 6},${y + h / 2}" marker-end="url(#ah)"/>`;
      path += `${path ? ' ' : ''}M${x + w},${y + h / 2} L${x + w + gap},${y + h / 2}`;
    }
  });
  s += dot(A, path || 'M0,0', '4s');
  s += T(320, 124, note, 'm');
  return SVG(140, s, label);
}

// custom pictures ---------------------------------------------------------------------------------------------
const limiterPic = (A) => {
  let s = T(320, 24, 'sign-in: 10 per minute per address', 'm') + R(40, 36, 560, 22, 'box', 11)
    + `<rect class="solid" x="40" y="36" width="${A ? 40 : 440}" height="22" rx="11">${an(A, '<animate attributeName="width" values="40;560;560;40" keyTimes="0;.6;.9;1" dur="6s" repeatCount="indefinite"/>')}</rect>`
    + R(220, 78, 200, 34, 'warn') + T(320, 100, '429 + Retry-After', 'w') + T(320, 132, 'fixed window, counted in memory', 'm');
  return SVG(146, s, 'Rate limiter: counter fills to the limit and the next call gets 429');
};
const trialPic = (A) => {
  let s = T(320, 24, 'free trial: 14 days', 'm') + R(40, 36, 560, 22, 'box', 11)
    + `<rect class="solid" x="40" y="36" width="${A ? 560 : 300}" height="22" rx="11">${an(A, '<animate attributeName="width" values="560;0;0;560" keyTimes="0;.7;.9;1" dur="7s" repeatCount="indefinite"/>')}</rect>`
    + R(60, 78, 230, 34, 'hot') + T(175, 100, 'day 1-14: edit and save', 'b') + R(350, 78, 230, 34, 'off') + T(465, 100, 'then: read-only (403)', 'm') + T(320, 132, 'until a paid plan is chosen', 'm');
  return SVG(146, s, 'Trial bar shrinking to zero, then projects become read-only');
};
const retentionPic = (A) => {
  let s = T(320, 22, 'daily snapshot, 30 days kept', 'm') + L(40, 66, 600, 66);
  for (let i = 0; i < 8; i++) s += `<rect class="${i === 0 ? 'off' : 'solid'}" x="${60 + i * 66}" y="52" width="46" height="28" rx="6">${i === 0 ? an(A, '<animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.5;.7;1" dur="5s" repeatCount="indefinite"/>') : ''}</rect>`;
  s += T(83, 100, 'oldest', 'm') + T(545, 100, 'today', 'm') + T(320, 128, 'older than 30 days: pruned', 'm');
  return SVG(140, s, 'Row of daily backups where the oldest is pruned');
};
const migrationsPic = (A) => {
  let s = T(320, 22, 'migrations applied once, in order', 'm');
  for (let i = 0; i < 7; i++) s += `<g>${R(24 + i * 85, 40, 75, 34, i < 5 ? 'solid' : 'box')}${T(61 + i * 85, 62, '00' + (i + 1), i < 5 ? 'w' : '')}${i === 5 ? an(A, '<animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite"/>') : ''}</g>`;
  s += T(320, 104, 'schema_migrations remembers the ids; .pg.sql twin only where dialects differ', 'm') + T(320, 124, 'SQLite and PostgreSQL share one list', 'm');
  return SVG(140, s, 'Numbered migration chips applied left to right');
};
const rollbackPic = (A) => {
  let s = R(40, 30, 160, 50, 'off') + T(120, 52, 'release n-1', 'm') + T(120, 70, 'kept (last 3)', 'm')
    + R(260, 30, 160, 50, 'hot') + T(340, 52, 'release n', 'b') + T(340, 70, 'health fails', 'm')
    + `<path class="ln" d="M340,84 C340,118 120,118 120,84" marker-end="url(#ah)"/>` + R(460, 30, 140, 50, 'warn') + T(530, 60, 'unhealthy', 'w')
    + dot(A, 'M340,84 C340,118 120,118 120,84', '3.5s') + T(320, 134, 'deploy.sh puts the previous release back', 'm');
  return SVG(146, s, 'A failed health check sends the deploy back to the previous release');
};
const gatePic = (A) => {
  const names = ['engine', 'agent', 'shell', 'xer', 'spider', 'roles'];
  let s = T(320, 22, 'npm test: the fast gate, suite by suite', 'm');
  names.forEach((n, i) => {
    s += `<g>${R(20 + i * 100, 40, 90, 34, 'box')}${an(A, `<rect class="solid" x="${20 + i * 100}" y="40" width="90" height="34" rx="8" opacity="0"><animate attributeName="opacity" values="0;0;1;1" keyTimes="0;${(i / 7).toFixed(3)};${((i + 1) / 7).toFixed(3)};1" dur="7s" repeatCount="indefinite"/></rect>`)}${T(65 + i * 100, 62, n, A ? '' : 'mono')}</g>`;
  });
  s += T(320, 104, 'every must-stay-green suite passes or the gate fails', 'm') + T(320, 126, 'a new test:* script must be a CI step or listed with a reason', 'm');
  return SVG(140, s, 'Suite chips going green one by one');
};

export const AREA = {
  id: 'platform',
  title: 'Platform',
  blurb: 'The server behind the app (database, sign-in, organisations, audit, billing, backups, PDF), the deploy kit that puts it on a VPS, and the tooling that keeps agents and tests honest. Everything here is plain Node, SQL and shell, and every part has a test suite.',
};

export const FEATURES = [
  // ---------------------------------------------------------------- server: data
  {
    id: 'platform-db-layer', name: 'One database layer, two databases', kind: 'engine',
    summary: 'The same async API runs on SQLite and PostgreSQL.',
    detail: `server/db/index.mjs opens either database from one target: a postgres:// DATABASE_URL gives PostgreSQL through the pg package (the VPS, decision D1), anything else gives node:sqlite (local use, the single-file build and CI). Every call is async with the same shape: all, get, run, exec and tx. SQL is written once with ? placeholders and the reserved word "user" is always quoted. tx commits when the function returns and rolls back when it throws, and each handle carries dialect helpers (forUpdate, bin) so a read-check-write can lock the rows it reads. The accounts row is locked through t.lockAccount (BEGIN IMMEDIATE on SQLite, SELECT FOR UPDATE on PostgreSQL). Tested by npm run test:server-db, and the whole server suite repeats on PostgreSQL with npm run test:server-pg (skips without DATABASE_URL).`,
    source: 'server/db/index.mjs, server/db/sqlite.mjs, server/db/postgres.mjs, app/scripts/test-server-db.mjs, app/scripts/test-server-pg.mjs',
    pic: (A) => chain(A, [['server code', 'db.get / tx', 'box'], ['db layer', 'one ? syntax', 'hot'], ['SQLite or', 'PostgreSQL', 'box']], 'DATABASE_URL picks the driver, the SQL stays the same', 'Server code goes through one layer to SQLite or PostgreSQL'),
  },
  {
    id: 'platform-migrations', name: 'Migrations', kind: 'engine',
    summary: 'One numbered list of .sql files, applied once, on both databases.',
    detail: `server/db/migrate.mjs applies every migration in server/db/migrations that the database has not seen, in one transaction (PostgreSQL takes an advisory lock so two starts cannot race). The list holds 21 numbered files today, from 001-plans to 021-approver-role, and the applied ids are stored in schema_migrations. A file runs as is on both databases; only where the dialects differ (identity columns, trigger functions, the "user" word) a NNN-name.pg.sql twin exists and PostgreSQL runs that instead. Adding a migration means adding the .sql file, nothing else. Run by hand with node server/db/migrate.mjs [file.db], or with DATABASE_URL set. The server runs it itself when it opens the database. Tested in test:server-db.`,
    source: 'server/db/migrate.mjs, server/db/migrations/*.sql',
    pic: migrationsPic,
  },
  // ---------------------------------------------------------------- server: identity
  {
    id: 'platform-magic-link', name: 'Sign in by e-mail link', kind: 'screen',
    summary: 'Passwordless sign-in: a one-time link to your inbox.',
    detail: `POST /api/auth/link takes an e-mail and sends a magic link (decision D2); POST /api/auth/signin trades the token for a session cookie (HttpOnly, SameSite=Lax). Tokens are random and stored only as SHA-256 hashes, a link works once, and expired links, sessions and invites are purged (QA-05). The read-check-write steps run in one locked transaction, so two requests cannot both use one link. Mail goes through server/mail.mjs: MAIL_PROVIDER resend, postmark or console (prints the whole message, development only); unset it is a no-op that logs only recipient and subject, so a sign-in link never lands in logs. GET /api/auth/me returns the session, POST /api/auth/signout clears the cookie. Tests: test:server-auth, test:server-mail.`,
    source: 'server/auth.mjs, server/mail.mjs, server/index.mjs, app/scripts/test-server-auth.mjs, app/scripts/test-server-mail.mjs',
    pic: (A) => chain(A, [['e-mail', 'POST /auth/link', 'box'], ['mail sent', 'one-time token', 'hot'], ['click link', 'session cookie', 'solid']], 'only the SHA-256 hash of the token is stored', 'E-mail to link to session cookie'),
  },
  {
    id: 'platform-signup-trial', name: 'Sign-up and 14-day trial', kind: 'life',
    summary: 'E-mail, password and organisation name start a free trial.',
    detail: `POST /api/auth/signup (T-15-02) takes e-mail, password (at least 8 characters, PASSWORD_MIN) and an organisation name, creates the user and an organisation whose trial_ends_at is 14 days later (TRIAL_DAYS), makes the user its owner and opens a session. POST /api/auth/login signs in with the password. Migration 019 added accounts.trial_ends_at and users.password_hash; organisations made before it, or created from the account menu, have NULL and no trial. orgsOf returns each organisation with its plan and trial end, which the header chip reads. Link-only users have no password hash. Tests: test:server-auth.`,
    source: 'server/auth.mjs, server/index.mjs, server/db/migrations/019-trial.sql, app/scripts/test-server-auth.mjs',
    pic: trialPic,
  },
  {
    id: 'platform-trial-readonly', name: 'Trial expiry makes projects read-only', kind: 'engine',
    summary: 'After day 14 with no paid plan, writes are refused.',
    detail: `T-15-03: auth.trialExpired is true when an organisation is on the free tier, has a trial_ends_at and that time has passed. records.mjs checks it before every write and answers HTTP 403 "The free trial of this organisation has ended: projects are read-only until a plan is chosen." Reading stays open, so nothing is lost; choosing a plan through billing lifts the state. Organisations with NULL trial_ends_at are never expired by this rule. Covered by the server auth and records suites.`,
    source: 'server/auth.mjs, server/records.mjs, app/scripts/test-server-auth.mjs',
    pic: (A) => chain(A, [['day 15', 'free tier, trial over', 'warn'], ['save a version', 'POST record', 'box'], ['403 read-only', 'choose a plan', 'hot']], 'reads still work, only writes stop', 'Trial over, so a save is answered with 403'),
  },
  {
    id: 'platform-roles', name: 'Organisations and four roles', kind: 'screen',
    summary: 'Owner, editor, approver, viewer; invites and role changes.',
    detail: `An organisation has members with a role: owner (manages members), editor (reads and writes), approver (reads like a viewer and is the one, with an owner, who may sign off) and viewer (reads only). POST /api/orgs creates one, GET .../members lists, POST .../invites invites by e-mail with a role, POST /api/invites/accept accepts, PUT .../members/:id changes a role. The last owner cannot be demoted, even by two simultaneous requests. The app side (src/projects/role.js: ROLES, canEdit, canManage) and the API refuse the same actions; migration 021 widened the role list to include approver (FEAT-20). Test: npm run test:roles over real HTTP on a throwaway in-memory database.`,
    source: 'server/auth.mjs, app/src/projects/role.js, server/db/migrations/021-approver-role.sql, app/scripts/test-roles.mjs',
    pic: (A) => {
      const roles = [['owner', 'manages', 'solid'], ['editor', 'writes', 'hot'], ['approver', 'signs off', 'box'], ['viewer', 'reads', 'off']];
      let s = '';
      roles.forEach(([r, d, c], i) => { s += `<g>${R(16 + i * 156, 30, 140, 62, c)}${T(86 + i * 156, 56, r, c === 'solid' ? 'w' : 'b')}${T(86 + i * 156, 76, d, c === 'solid' ? 'w' : 'm')}${c === 'hot' ? pulse(A) : ''}</g>`; });
      s += T(320, 124, 'viewers and approvers cannot write records', 'm');
      return SVG(140, s, 'Four role boxes: owner, editor, approver, viewer');
    },
  },
  {
    id: 'platform-signoff', name: 'Sign-off route', kind: 'screen',
    summary: 'Only owner or approver may approve a change.',
    detail: `POST /api/orgs/:org/signoff (COL-002) records an approval, such as approving a change request or merging a scenario into the live schedule. auth.mjs exports the list of roles that may sign off (owner and approver). records.mjs refuses record writes from an approver and lets only owner or approver write an approval record, so an editor cannot approve their own change. The audit trail keeps who signed and when. Tested in test:roles and test:security (FEAT-20 block).`,
    source: 'server/auth.mjs, server/index.mjs, server/records.mjs, app/scripts/test-roles.mjs',
    pic: (A) => chain(A, [['editor', 'proposes change', 'box'], ['approver', 'signs off', 'hot'], ['live schedule', 'merged', 'solid']], 'an editor alone cannot approve', 'Editor proposes, approver signs off, schedule is updated'),
  },
  {
    id: 'platform-tenant-404', name: 'Tenant isolation: 404 for strangers', kind: 'engine',
    summary: 'Records of another organisation look like they do not exist.',
    detail: `records.mjs is the tenant check every read and write goes through. A caller who is not a member of the organisation gets 404, never 403, so a record id from another organisation is indistinguishable from one that does not exist. Viewers read; owners and editors write. The same rule holds for the engine service, the hosted scripts, the public API, PDF rendering and report share. A write that adds or changes a library project also passes the entitlement gate (plan row exists, not archived, not read-only) or is refused with HTTP 402 and an audit row. Tests: test:server, test:server-tenants, test:remote-store.`,
    source: 'server/records.mjs, server/auth.mjs, app/scripts/test-server-tenants.mjs, app/scripts/test-remote-store.mjs',
    pic: (A) => chain(A, [['org B member', 'asks org A record', 'box'], ['membership', 'check fails', 'hot'], ['404', 'same as missing', 'off']], 'no way to tell "forbidden" from "absent"', 'A stranger asking for another organisation record gets 404'),
  },
  {
    id: 'platform-subdomain', name: 'Organisation subdomains', kind: 'screen',
    summary: 'acme.<base domain> reaches only the Acme organisation.',
    detail: `WS-001: with SCHEDMATE_BASE_DOMAIN set, an owner sets a subdomain through PUT /api/orgs/:org/subdomain (an empty value clears it); GET /api/tenant answers the sign-in page with the organisation name and whether SSO is on for the Host of the request. The Host header only narrows: on a tenant host a request reaches that organisation alone, and every route still checks membership. The session cookie carries no Domain, so a browser keeps one session per subdomain. Reserved names and other domains fall back to the plain host. The unique index (migration 018) allows any number of NULLs. deploy/caddy/Caddyfile.tenants fronts the wildcard. Test: test:server-tenants.`,
    source: 'server/tenantHost.mjs, server/db/migrations/018-subdomain.sql, deploy/caddy/Caddyfile.tenants, app/scripts/test-server-tenants.mjs',
    pic: (A) => chain(A, [['acme.app.com', 'Host header', 'box'], ['tenantHost', 'subdomain to org', 'hot'], ['org Acme only', 'membership still checked', 'solid']], 'no base domain set: every host is the plain host', 'Subdomain in the Host header selects the organisation'),
  },
  {
    id: 'platform-sso', name: 'Single sign-on (OpenID Connect)', kind: 'screen',
    summary: 'Per-organisation OIDC sign-in with PKCE.',
    detail: `SEC-002: an owner configures issuer, clientId, allowed e-mail domains and a default role with PUT /api/orgs/:org/sso. The browser calls GET /api/auth/sso/start?org=&redirect= to get the provider URL, then POST /api/auth/sso/callback with state and code gets a session cookie, like a magic link. It is the authorization code flow with PKCE (S256). The provider is trusted only through its issuer discovery document; the id_token must verify against its JWKS (RS256) and match issuer, audience, nonce and expiry, and carry a verified e-mail inside an allowed domain. A first sign-in creates the user and a member with the default role; an existing member keeps their role. Entra ID works as an OIDC provider; SAML is not built. Tested in test:server-collab, which holds the SSO flow against a fake IdP.`,
    source: 'server/sso.mjs, server/db/migrations/014-sso.sql, app/scripts/test-server-collab.mjs',
    pic: (A) => chain(A, [['sign in', 'with company ID', 'box'], ['OIDC + PKCE', 'id_token verified', 'hot'], ['member', 'default role', 'solid']], 'domain must be on the owner list; SAML is not built', 'OIDC round trip ending in a session'),
  },
  // ---------------------------------------------------------------- server: guards
  {
    id: 'platform-rate-limits', name: 'Rate limits', kind: 'engine',
    summary: 'One in-memory limiter for the whole API.',
    detail: `hardening.mjs holds the one limiter of the API: fixed-window counters keyed by client address. RULES set the limits per route: auth routes 10 per minute, invite accept 30 per 15 minutes, SSO round trips 60 per 15 minutes, inbound mail 120 per minute, triggers 60, AI chat 30, report routes 20, and a generous 600 per minute for every other /api route. EMAIL_RULES add a second key, the e-mail in the body: 5 links per 15 minutes, 10 password logins per 15 minutes, 6 sign-ups per hour. Over the limit the answer is 429 with Retry-After. The client address uses X-Forwarded-For only when SCHEDMATE_TRUST_PROXY says Caddy sits in front. Several API processes would need the proxy limit or a shared store. Test: test:security (QA-04), test:security-ops.`,
    source: 'server/hardening.mjs, app/scripts/test-security.mjs, app/scripts/test-security-ops.mjs',
    pic: limiterPic,
  },
  {
    id: 'platform-request-guards', name: 'CSRF and SSRF guards', kind: 'engine',
    summary: 'Block cross-site writes and requests into the private network.',
    detail: `guard.mjs keeps pure helpers. csrfProblem(req) flags a cookie-authenticated write from another site or with a non-JSON body (QA-09). isPrivateAddress covers loopback, RFC 1918, link-local (cloud metadata), CGNAT, ULA, unspecified and multicast. publicUrlGuard resolves a host and throws HttpError 400 unless every address is public (QA-03), and guardedFetch checks every URL first and never follows a redirect by itself. They protect the model-provider URLs, SSO issuers and webhook targets. Self-hosting a model next to the API (Ollama, LM Studio) is an explicit opt-in with SCHEDMATE_ALLOW_PRIVATE_AI=1. The Secure cookie flag is taken from the scheme. Test: npm run test:security.`,
    source: 'server/guard.mjs, app/scripts/test-security.mjs',
    pic: (A) => chain(A, [['URL given', 'http://10.0.0.5', 'box'], ['guard', 'resolves host', 'hot'], ['400', 'private address', 'warn']], 'only public hosts are fetched, redirects never followed', 'URL resolving to a private address is refused with 400'),
  },
  {
    id: 'platform-posture', name: 'Security headers and posture report', kind: 'screen',
    summary: 'Headers on every answer, and an honest list of what is configured.',
    detail: `securityHeaders(env) adds headers to every API answer; Strict-Transport-Security only when NODE_ENV is production. GET /api/ops/security (operators only) returns posture(env, req): each line is marked configured (an env var is set, for example SCHEDMATE_AI_SECRET sealing model keys), attested (an operator said so, for example SCHEDMATE_SANDBOX_EGRESS_BLOCKED) or verified (this process checked it). Nothing here certifies anything. Model setup is locked when the front door has no auth (QA-22). Test: test:security-ops, test:security.`,
    source: 'server/hardening.mjs, server/index.mjs, app/scripts/test-security-ops.mjs',
    pic: (A) => {
      const rows = [['ai-keys-sealed', 'configured', 'solid'], ['sandbox-egress', 'attested', 'hot'], ['rate-limits', 'verified', 'solid']];
      let s = T(320, 20, 'GET /api/ops/security', 'm');
      rows.forEach(([n, st, c], i) => { s += `<g>${R(60, 32 + i * 30, 330, 24, 'box', 6)}${T(180, 49 + i * 30, n, 'mono')}${R(410, 32 + i * 30, 170, 24, c, 6)}${T(495, 49 + i * 30, st, c === 'solid' ? 'w' : 'b')}${c === 'hot' ? pulse(A) : ''}</g>`; });
      s += T(320, 134, 'attested is not verified; it is only what the operator said', 'm');
      return SVG(146, s, 'Posture list with configured, attested and verified states');
    },
  },
  {
    id: 'platform-audit', name: 'Append-only audit trail', kind: 'screen',
    summary: 'A log nobody can edit, even from SQL.',
    detail: `The organisation's audit log records imports, analysis runs, report exports and accepted proposals. POST appends, GET lists, and there is no route to edit or delete a row; triggers in the audit_log table (migration 011) refuse UPDATE and DELETE even from SQL. The user is the signed-in member taken from the session, never from the body. Any member, viewers included, can log and read. Entitlement decisions stay in plan_audit and account actions in account_audit, which keep no project content. The public API reads accepted change sets (action accept) and reports (action export) from this table. Test: npm run test:server-audit.`,
    source: 'server/audit.mjs, server/db/migrations/011-audit-log.sql, app/scripts/test-server-audit.mjs',
    pic: (A) => {
      let s = '';
      for (let i = 0; i < 4; i++) s += `<g>${R(40, 14 + i * 26, 330, 22, i === 3 ? 'hot' : 'box', 6)}${T(205, 30 + i * 26, ['import', 'analysis run', 'accept proposal', 'export report'][i], 'l')}${i === 3 ? an(A, '<animate attributeName="opacity" values="0;1;1" keyTimes="0;.3;1" dur="3s" repeatCount="indefinite"/>') : ''}</g>`;
      s += R(430, 30, 170, 40, 'warn') + T(515, 55, 'UPDATE / DELETE', 'w') + T(515, 90, 'refused by trigger', 'm') + T(320, 130, 'rows are only ever appended', 'm');
      return SVG(140, s, 'Audit rows appended, an edit attempt refused');
    },
  },
  // ---------------------------------------------------------------- server: plans, billing, usage
  {
    id: 'platform-plans', name: 'Plan limits and entitlements', kind: 'engine',
    summary: 'Free-slot rules enforced inside a locked transaction.',
    detail: `plans.mjs applies the F46 plan rules on the server (T-14-07, T-14-09): the limit check at import and un-archive, archives per week, and downgrade. Each action is one write transaction that first takes the account lock, so two imports racing for one free slot create exactly one project. The rules are the app's own decide() (analysis/reports/plan.js), never a second copy. The Monday 00:00 archive reset follows accounts.time_zone (UTC when unknown, decision D8); a third archive in a week is allowed but its slot stays held until the reset. A refusal answers HTTP 402 with an entitlement code, and every allow or refuse is written to plan_audit with user and time. Test: npm run test:plan-api.`,
    source: 'server/plans.mjs, app/src/analysis/reports/plan.js, app/scripts/test-plan-api.mjs',
    pic: (A) => chain(A, [['import project', 'second at once', 'box'], ['lock + decide()', 'one slot left', 'hot'], ['one wins', 'other gets 402', 'solid']], 'every decision lands in plan_audit', 'Two imports race for one free slot, one is refused with 402'),
  },
  {
    id: 'platform-billing-webhooks', name: 'Subscription webhooks', kind: 'engine',
    summary: 'Idempotent, order-safe plan status from the payment provider.',
    detail: `billing.mjs takes provider events through a small interface { name, verify, parse } that returns one normalised event (subscription: tier, status, renewsAt, cancelAtPeriodEnd; invoice: amount, currency, status, pdfUrl). Handling is idempotent on the event id (webhook_events table), and an event older than the last applied one never rolls the subscription back, while invoices are recorded whatever the order. POST /api/webhooks/billing/:provider answers 401 for a bad signature, 400 for a bad payload and 200 otherwise (applied, duplicate, stale or ignored). The raw body is what was signed. Tests: npm run test:billing and test:billing-providers.`,
    source: 'server/billing.mjs, server/billing/routes.mjs, server/db/migrations/005-billing.sql, app/scripts/test-billing.mjs',
    pic: (A) => chain(A, [['provider event', 'signed POST', 'box'], ['verify + dedupe', 'id seen? older?', 'hot'], ['plan + invoice', 'updated once', 'solid']], 'a repeat or stale event changes nothing', 'Webhook verified and applied once'),
  },
  {
    id: 'platform-billing-providers', name: 'Payment providers by country', kind: 'engine',
    summary: 'Xendit for Indonesia (IDR), Paddle elsewhere (USD), sandbox otherwise.',
    detail: `D3: providers.mjs picks the provider per checkout from the buyer's billing country: ID goes to Xendit (IDR), anything else to Paddle (USD, merchant of record). A provider with no keys is not available and its customers get the sandbox, where no card is used and no money moves. Live keys come only from the environment (XENDIT_SECRET_KEY, XENDIT_WEBHOOK_TOKEN, PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_ID_PRO), never from the repo; BILLING_SANDBOX_SECRET turns on the sandbox endpoint. Routes: GET billing/quote (any member), POST billing/checkout (owner), GET billing (plan, subscription, invoices). The Xendit and Paddle files state which API details are from public docs and still unverified against a live account.`,
    source: 'server/billing/providers.mjs, server/billing/xendit.mjs, server/billing/paddle.mjs, server/billing/routes.mjs, server/billing/meta.mjs, app/scripts/test-billing-providers.mjs',
    pic: (A) => {
      let s = R(16, 50, 130, 44, 'box') + T(81, 76, 'buyer country', 'b') + `<path class="hot" d="M200,60 L240,72 L200,84 L170,72 z"/>` + T(205, 76, '?', 'b')
        + [['ID: Xendit IDR', 20], ['other: Paddle USD', 62], ['no keys: sandbox', 104]].map(([t, y], i) => L(240, 72, 400, y + 12) + R(404, y - 4, 220, 32, i === 2 ? 'off' : 'box') + T(514, y + 17, t)).join('')
        + dot(A, 'M240,72 L400,32', '3s') + dot(A, 'M240,72 L400,74', '3s', '1s') + dot(A, 'M240,72 L400,116', '3s', '2s');
      return SVG(146, s, 'Buyer country routes to Xendit, Paddle or the sandbox');
    },
  },
  {
    id: 'platform-usage-ops', name: 'Usage counters and operations page', kind: 'screen',
    summary: 'Daily per-organisation counters, visible to operators only.',
    detail: `T-11-05: every successful signed-in API call bumps its organisation's daily counters; project saves and agent requests are counted as they pass, and the app reports schedule runs (which happen in the browser) through POST /api/orgs/:org/usage. The operations page reads them for the operators listed in SCHEDMATE_OPERATORS (e-mails); everyone else gets 404, so the page does not exist for them. The same list gates GET /api/ops/security. Migration 007 holds the counters. Test: npm run test:server-usage.`,
    source: 'server/usage.mjs, server/db/migrations/007-usage.sql, app/scripts/test-server-usage.mjs',
    pic: (A) => {
      let s = T(320, 20, 'calls per day, one organisation', 'm') + L(40, 100, 600, 100);
      [30, 52, 44, 70, 62, 84].forEach((h, i) => { s += `<rect class="${i === 5 ? 'hot' : 'solid'}" x="${70 + i * 90}" y="${100 - h}" width="50" height="${h}" rx="4">${i === 5 ? an(A, `<animate attributeName="height" values="20;${h}" dur="2s" repeatCount="indefinite"/><animate attributeName="y" values="80;${100 - h}" dur="2s" repeatCount="indefinite"/>`) : ''}</rect>`; });
      s += T(320, 128, 'visible to SCHEDMATE_OPERATORS only; others get 404', 'm');
      return SVG(140, s, 'Daily usage bars for an organisation');
    },
  },
  {
    id: 'platform-operator-access', name: 'Operator access to a customer workspace', kind: 'screen',
    summary: 'Read-only, reason required, and visible to the customer.',
    detail: `ADM-010 (managed service): an operator, someone in SCHEDMATE_OPERATORS, is not a member of the customer's organisation, so the normal tenant check answers 404. This is the one separate door and it is narrow: read-only, a written reason of at least 10 characters on every call, and every call (the list and each record read) is appended to the CUSTOMER'S audit trail as action operator-access under the operator's e-mail, where the organisation's members can read it. A non-operator gets 404, an unknown organisation 404 with no row written, a missing reason 400 with no data returned. Test: npm run test:server-operator.`,
    source: 'server/operator.mjs, app/scripts/test-server-operator.mjs',
    pic: (A) => chain(A, [['operator', 'gives a reason', 'box'], ['read-only view', 'of customer data', 'hot'], ['customer audit', 'operator-access row', 'solid']], 'no reason, no data', 'Operator reads with a reason and leaves an audit row for the customer'),
  },
  // ---------------------------------------------------------------- server: AI, data, mail
  {
    id: 'platform-ai-proxy', name: 'AI proxy with sealed keys', kind: 'engine',
    summary: 'Model calls go through the server; the browser never sees a key.',
    detail: `T-12-01: each organisation's model keys are encrypted at rest (AES-256-GCM, key derived from SCHEDMATE_AI_SECRET; without it no key can be stored) and every model call passes through /api/ai/chat, so the browser never talks to a provider. Routes: GET/PUT /api/ai/setup (the owner saves), POST /api/ai/setup/test, GET /api/ai/usage. The setup shape equals the dev server's modelsetup.mjs: only keySet and keyHint are sent back. A per-organisation request limit per window refuses the call with the reset time, and the chat then falls back to rules. Chat can stream. Test: npm run test:server-ai.`,
    source: 'server/ai.mjs, server/index.mjs, app/scripts/test-server-ai.mjs',
    pic: (A) => chain(A, [['chat', 'in the browser', 'box'], ['/api/ai/chat', 'unseals org key', 'hot'], ['model provider', 'key never leaves', 'solid']], 'over the limit: refused, chat falls back to rules', 'Chat reaches the model provider only through the server'),
  },
  {
    id: 'platform-account-export', name: 'Account data export and member deletion', kind: 'io',
    summary: 'One ZIP of everything the organisation holds.',
    detail: `T-12-06: any member downloads one ZIP with the organisation's records, members, plan state, billing history and audit logs (built with fflate). The model key never leaves the server; the ZIP states only whether one is set. An owner can delete a member's SchedMate account: sessions, memberships, pending invites and sign-in links go, so that person cannot sign in. The account_audit row keeps who, whom and when, with no project content and no e-mail. An outsider gets 404 like every tenant route. Test: npm run test:server-account.`,
    source: 'server/account.mjs, server/db/migrations/006-account-audit.sql, app/scripts/test-server-account.mjs',
    pic: (A) => chain(A, [['organisation', 'records, members', 'box'], ['export route', 'zipSync', 'hot'], ['ZIP file', 'no model key', 'solid']], 'deletion leaves only an audit row, no content', 'Organisation data packed into one ZIP'),
  },
  {
    id: 'platform-collab', name: 'Comments, presence and live stream', kind: 'screen',
    summary: 'Threaded comments, access requests, who is here, push events.',
    detail: `collab.mjs serves collaboration on a schedule. Comments hang on a schedule, an activity or an agent thread, threaded by parentId with @mentions of members; any member may comment and read, only the author or an owner deletes. The activity feed merges comments and audit rows, newest first. A signed-in person can request viewer or editor access and an owner approves or refuses. Presence (who has the schedule open) is in memory and expires after PRESENCE_MS. GET /api/orgs/:org/stream is a server-sent event stream (hello, record revision, presence, comment, audit); the listener's session and membership are rechecked before every event. mergeEdits does a three-way merge: disjoint fields merge, the same field with different values is listed as a conflict, never overwritten. Test: test:server-collab.`,
    source: 'server/collab.mjs, server/db/migrations/015-collab.sql, app/scripts/test-server-collab.mjs',
    pic: (A) => chain(A, [['edit A: name', 'edit B: name', 'warn'], ['mergeEdits', 'same base', 'hot'], ['conflict listed', 'other fields merged', 'solid']], 'nothing is silently overwritten', 'Two edits on one base merged, the clashing field reported'),
  },
  {
    id: 'platform-public-api', name: 'Public read API and signed webhooks', kind: 'io',
    summary: 'Read-only REST under /api/v1, plus outgoing webhooks.',
    detail: `INT-003: GET /api/v1/orgs/:org/schedules, schedules/:id, schedules/:id/alerts, change-sets and reports, all read-only. They accept a session or a personal API token of any role; a caller outside the organisation gets 404. Owners manage webhooks (GET/POST /api/orgs/:org/webhooks, DELETE by id, session only). A webhook target must be an https URL on a public host; each delivery is one POST signed with x-schedmate-signature: sha256=HMAC of the body with the webhook secret, redirects are not followed, and private or loopback targets get nothing. Events: schedule.saved, alert.raised, change_set.accepted, report.exported. Tests: app/scripts/test-pl3-io-server.mjs (the /api/v1 routes) and test:security.`,
    source: 'server/publicApi.mjs, server/db/migrations/013-api-tokens.sql, server/db/migrations/017-webhooks.sql, app/scripts/test-pl3-io-server.mjs',
    pic: (A) => chain(A, [['schedule saved', 'event fires', 'box'], ['HMAC sign', 'x-schedmate-signature', 'hot'], ['your https URL', 'public host only', 'solid']], 'no redirects, no private addresses', 'Saved schedule triggers a signed POST to a public https URL'),
  },
  {
    id: 'platform-hosted-scripts', name: 'Hosted script API and OpenAPI', kind: 'cmd',
    summary: 'Run a command-line script on the server with a scoped token.',
    detail: `F30: POST /api/orgs/:org/scripts/run runs a script in the same headless session as the command line (cmdSession.js). Script and input files travel in the request body; nothing is read from the server disk, and the answer is the run report. Personal API tokens carry a role that can only lower the caller's role: owner, editor and viewer map to admin, planner and viewer. The organisation in the path must be the caller's, else 404; an archived or read-only project refuses a writing script with HTTP 402 (entitlement_project_*), audited. GET /api/openapi.json lists every route. Tests: app/scripts/test-pl3-io-server.mjs and test:security.`,
    source: 'server/scripts.mjs, app/src/workspace/logic/cmdSession.js, server/db/migrations/013-api-tokens.sql',
    pic: (A) => chain(A, [['script + files', 'in request body', 'box'], ['headless session', 'role from token', 'hot'], ['run report', 'audited', 'solid']], 'a token can lower a role, never raise it', 'Script posted, run in a headless session, report returned'),
  },
  {
    id: 'platform-engine-service', name: 'Engine as a service', kind: 'engine',
    summary: 'Run CPM or levelling on the server with the page\'s own job.',
    detail: `ENG-012: POST /api/orgs/:org/engine/run with { op: cpm or level, project, order?, rule? } runs the same runEngineJob that the page and its Web Worker use, and answers { op, result }. The project is the text of serializeProject; calendars are rebuilt on the server and nothing is read from or written to the database. Any member may ask, a stranger gets 404. For level, order lists every activity id once; without it the rule (default LST) makes the order. The job runs on the server event loop, about 0.8 s for 10,000 activities levelled; a worker thread is the noted upgrade when such sizes are routine.`,
    source: 'server/engine.mjs, app/src/workspace/logic/engineJob.js',
    pic: (A) => chain(A, [['project text', 'op: level', 'box'], ['runEngineJob', 'same as the page', 'hot'], ['result', 'dates + order', 'solid']], 'no database read or write', 'Project posted, engine job run, result returned'),
  },
  {
    id: 'platform-inbound-mail', name: 'Inbound alert e-mail as data', kind: 'io',
    summary: 'A mail can become a proposed alert, never an applied change.',
    detail: `INT-002 and SEC-008: a mail provider posts parsed mail to POST /api/alerts/inbound with the shared secret (SCHEDMATE_INBOUND_SECRET; unset the door answers 503). A mail to alert+<org id>@<domain>, in to or cc, is cleaned by emailToAlertDraft and kept in alert_inbox. The draft is frozen with status proposed (it names existing activities) or needs input (it names none; the agent asks, never guesses), applied: false, and no edit or tool field, so nothing downstream can apply it by reading it. Text such as "ignore previous..." is flagged injectionSuspected for the reviewer and not obeyed. A member's app reads the inbox and turns a mail into an alert on the named schedule. Tests: npm run test:alerts (includes test-alerts-server.mjs), test:security-ops.`,
    source: 'server/inbound.mjs, server/inboundAlert.mjs, server/db/migrations/016-alert-inbox.sql, app/scripts/test-alerts-server.mjs',
    pic: (A) => chain(A, [['inbound mail', 'alert+12@domain', 'box'], ['draft only', 'injection flagged', 'hot'], ['person accepts', 'in the app', 'solid']], 'an e-mail can never edit a schedule by itself', 'Mail becomes a proposed draft that a person accepts'),
  },
  {
    id: 'platform-triggers', name: 'Routine triggers', kind: 'engine',
    summary: 'Events that wake routines when nobody has the app open.',
    detail: `ENG-004: a routine starts by button, chat or trigger. The server stores trigger events and the organisation's app takes them: POST /api/triggers/cadence (header x-trigger-secret, one cadence event per organisation per UTC hour), POST /api/triggers/:kind for schedule-update or email, GET /api/orgs/:org/triggers (a member sees the waiting events), POST .../triggers/take (an editor marks them taken after the routines ran). An event carries no data and applies no change; routines run in the app with the planner's tools and approval tiers. SCHEDMATE_TRIGGER_SECRET unset shuts the host door (503). Not in the repo: the cron host that calls it, which the operator sets up.`,
    source: 'server/triggers.mjs, server/db/migrations/020-trigger-events.sql, app/scripts/test-security-ops.mjs',
    pic: (A) => chain(A, [['cron / saved version', 'trigger event', 'box'], ['event waits', 'no data inside', 'hot'], ['app takes it', 'runs routines', 'solid']], 'the server only says "something happened"', 'Event stored on the server, taken by the app which runs the routines'),
  },
  {
    id: 'platform-report-share', name: 'Share a report by e-mail', kind: 'io',
    summary: 'Notify organisation members with title, summary and a link.',
    detail: `HCK-007: POST /api/orgs/:org/reports/share takes title, summary and a list of e-mails. Recipients must be members of the organisation, so a report never leaves it by this route. The mail carries title, who shared it and a link to the app, never schedule data; the summary is cut to 600 characters of plain text. Every share writes an audit row with action export, so the public API's reports list shows it. If no MAIL_PROVIDER is configured, the answer says delivered: false and the screen can tell the planner nothing was really sent. Test: test:security-ops.`,
    source: 'server/share.mjs, server/mail.mjs, app/scripts/test-security-ops.mjs',
    pic: (A) => chain(A, [['report', 'title + summary', 'box'], ['members only', 'link, no data', 'hot'], ['inbox', 'audit row written', 'solid']], 'no mailer set: delivered false', 'Report summary mailed to members with a link'),
  },
  {
    id: 'platform-pdf', name: 'Server-side report PDF', kind: 'io',
    summary: 'Headless Chromium renders the report page to a PDF.',
    detail: `POST /api/orgs/:org/reports/pdf { html, name? } renders the posted report page in headless Chromium (playwright) and answers application/pdf. The page's own @page rules (A4, margin boxes, repeated table heads) and inline SVG charts are kept, so text and vectors match the browser's print-to-PDF. The HTML is rendered with JavaScript off and every request that is not a data: or about: URL aborted, so no network and no file reads. A member is required, a stranger gets 404. playwright is a devDependency: a host without it or without Chromium answers 501 { code: pdf-unavailable } and the app falls back to the browser's own print-to-PDF.`,
    source: 'server/pdf.mjs',
    pic: (A) => chain(A, [['report HTML', 'with @page rules', 'box'], ['Chromium', 'JS off, no network', 'hot'], ['PDF', 'or 501 fallback', 'solid']], 'vector charts stay vector', 'Report HTML rendered to a PDF with no network access'),
  },
  {
    id: 'platform-sandbox', name: 'Agent code sandbox', kind: 'engine',
    summary: 'Agent-written JavaScript with no ambient authority.',
    detail: `SEC-007: runSandboxed({ code, api, allowHosts, timeoutMs, memoryMb }) runs code in a child process started with node --permission (no file system, child process or worker access), an empty environment, a heap cap and a hard wall-clock kill. A vm context exposes only api.<name>() functions the caller binds to one tenant's data, and fetchText(url) which goes through the parent: https only, host in allowHosts, 1 MB cap. Because Node 24 --permission does not gate sockets, sandboxRunner.mjs closes them itself, a JavaScript layer, not a kernel one. The hard block is deploy/docker-compose.sandbox.yml (network none, seccomp, read-only root) verified by deploy/sandbox/verify.mjs. No server route runs agent code yet, and the test suite checks that. Test: npm run test:sandbox.`,
    source: 'server/sandbox.mjs, server/sandboxRunner.mjs, deploy/docker-compose.sandbox.yml, deploy/sandbox/',
    pic: (A) => chain(A, [['agent code', 'api.* only', 'box'], ['node --permission', 'timeout + heap cap', 'hot'], ['value or kill', 'no file, no socket', 'solid']], 'egress is blocked for real by the container', 'Agent code runs in a locked-down child process'),
  },
  // ---------------------------------------------------------------- server: backup
  {
    id: 'platform-backup', name: 'Daily backup and weekly restore test', kind: 'engine',
    summary: 'Snapshot, prune past 30 days, prove it restores.',
    detail: `T-11-03 and docs/ops/restore.md. node server/backup.mjs backup [db file] <dir> writes a consistent snapshot while the API keeps serving: SQLite uses VACUUM INTO (file schedmate-YYYY-MM-DD.db), PostgreSQL uses pg_dump custom format (.dump). Snapshots older than 30 days are pruned. restore-test <dir> loads the newest snapshot into a throwaway database (pg_restore for PostgreSQL), checks every table is readable and the schema is current, then drops it. status <dir> prints backups and the last restore test as JSON. The password never goes on a command line, it is passed in PG* environment variables. Test: npm run test:server-backup.`,
    source: 'server/backup.mjs, docs/ops/restore.md, app/scripts/test-server-backup.mjs',
    pic: retentionPic,
  },
  {
    id: 'platform-backup-crypt', name: 'Encrypted backups and point-in-time recovery', kind: 'engine',
    summary: 'AES-256-GCM files off the host; PostgreSQL WAL archive.',
    detail: `SEC-001 and SEC-006: with SCHEDMATE_BACKUP_KEY set, a snapshot is written as schedmate-YYYY-MM-DD.<db|dump>.enc and the plain file is removed. backupCrypt.mjs uses AES-256-GCM in 1 MiB frames, the key from scrypt with a per-file salt, file layout SMB1 + salt + frames; each frame's additional data holds its index and whether it is last, so a reordered, dropped or truncated frame fails to decrypt. The restore test decrypts to a scratch copy. For point-in-time recovery, deploy/docker-compose.pitr.yml archives every finished WAL segment into a walarchive volume (archive_command never overwrites), base backups are taken with backup.mjs pitr-basebackup, and recovery to any moment is described in restore.md section 7. This protects the copy shipped off the host; the live volume is protected by the disk.`,
    source: 'server/backupCrypt.mjs, server/backup.mjs, deploy/docker-compose.pitr.yml, docs/ops/restore.md, app/scripts/test-security-ops.mjs',
    pic: (A) => chain(A, [['snapshot', 'plain .db / .dump', 'box'], ['AES-256-GCM', 'frames + scrypt key', 'hot'], ['.enc file', 'plain file removed', 'solid']], 'a dropped or reordered frame fails to decrypt', 'Snapshot encrypted into frames before it leaves the host'),
  },
  // ---------------------------------------------------------------- deploy
  {
    id: 'platform-serve', name: 'Production web server', kind: 'engine',
    summary: 'deploy/serve.mjs: dist with compression, plus the two API modules.',
    detail: `The container's only process. It uses only node:http, serves app/dist with brotli or gzip (precompressed by node deploy/serve.mjs --precompress) and immutable caching for /assets/*, adds security headers, answers /healthz with the commit, falls back to the SPA, and refuses path traversal. It mounts the same two API modules the dev and preview servers use, app/modelsetup.mjs (provider keys kept in SCHEDMATE_DATA_DIR, the /data volume) and app/library.mjs (the folder library, OFF unless SCHEDMATE_LIBRARY_DIR names a mounted folder). So what runs in production is the code tested in development. Environment: PORT/HOST (default 33033), SCHEDMATE_APP_DIR, SCHEDMATE_COMMIT. Test: npm run test:deploy runs it in process.`,
    source: 'deploy/serve.mjs, app/modelsetup.mjs, app/library.mjs, app/scripts/test-deploy.mjs',
    pic: (A) => chain(A, [['browser', 'accept: br, gzip', 'box'], ['serve.mjs', '.br next to file', 'hot'], ['dist + API', 'immutable /assets', 'solid']], 'no npm dependency, node:http only', 'Browser served precompressed files by a dependency-free server'),
  },
  {
    id: 'platform-docker-image', name: 'Docker image', kind: 'engine',
    summary: 'Build stage, then a tiny run stage as a non-root user.',
    detail: `deploy/Dockerfile (build context is the repo root, see .dockerignore). Stage 1 installs exactly what package-lock.json says (npm ci), builds app/dist and precompresses it. Stage 2 keeps only dist, the two API modules and what they import, plus serve.mjs: no vite, no tests, no git history, and it runs as the unprivileged node user on node:24-alpine. The commit is passed as a build argument (COMMIT) and baked into the footer by vite.config.js via buildinfo.mjs; without it the footer says dev. Nothing secret is built in. With a working Docker daemon, test:deploy builds the image and checks the container answers /, /api/model-setup, shows the commit, keeps the keys volume across restarts and holds no *.local.json or client data (DEPLOY_TEST_DOCKER=0 skips this layer).`,
    source: 'deploy/Dockerfile, .dockerignore, app/buildinfo.mjs, app/scripts/test-deploy.mjs',
    pic: (A) => chain(A, [['build stage', 'npm ci, vite build', 'box'], ['run stage', 'dist + serve.mjs', 'hot'], ['container', 'user node, /data', 'solid']], 'commit stamped via --build-arg COMMIT', 'Two-stage image build ending in a non-root container'),
  },
  {
    id: 'platform-compose', name: 'Compose stack per instance', kind: 'engine',
    summary: 'App + Caddy, with optional PostgreSQL, TLS, library, PITR add-ons.',
    detail: `deploy/docker-compose.yml is one stack per INSTANCE: main (production, ports 80/443, automatic HTTPS when DOMAIN is set) and preview (the branch under test, port 8081, its own data volume and password). Each is a compose project named schedmate-<instance>, so both live on one VPS. Caddy fronts the app with basic auth (Caddyfile.on; Caddyfile.off for no auth, .on.tls13 and .tenants variants); the app port is never published. deploy.sh layers add-on files from COMPOSE_FILE: docker-compose.tls.yml (publishes 443), .postgres.yml (PostgreSQL 16, pgdata volume, health check, published only on 127.0.0.1), .library.yml (mounts LIBRARY_DIR read-only), .pitr.yml and .sandbox.yml. The image holds no secrets. Test: test:deploy checks the promises of docs/ops/DEPLOY.md.`,
    source: 'deploy/docker-compose*.yml, deploy/caddy/, docs/ops/DEPLOY.md, app/scripts/test-deploy.mjs',
    pic: (A) => {
      let s = R(16, 20, 130, 50, 'box') + T(81, 50, 'internet', 'b') + R(190, 20, 130, 50, 'hot') + T(255, 44, 'caddy', 'b') + T(255, 60, 'basic auth, TLS', 'm')
        + R(364, 8, 130, 38, 'box') + T(429, 32, 'app (private)') + R(364, 56, 130, 38, 'box') + T(429, 80, 'postgres', 'm')
        + R(520, 8, 104, 38, 'off') + T(572, 32, '/data keys', 'm') + L(146, 45, 190, 45) + L(320, 45, 364, 27) + L(320, 45, 364, 75)
        + dot(A, 'M146,45 L190,45 M320,45 L364,27', '3s') + T(320, 130, 'only caddy publishes ports; main and preview are separate projects', 'm');
      return SVG(146, s, 'Internet to Caddy to a private app and PostgreSQL');
    },
  },
  {
    id: 'platform-deploy-sh', name: 'deploy.sh: deploy, rollback, status, logs', kind: 'cmd',
    summary: 'Run on the VPS; health-checked swap with automatic rollback.',
    detail: `./deploy.sh <instance> <git-ref> clones or updates /opt/schedmate/<instance>/repo, refuses a dirty tree, checks out the ref (a branch name means its newest commit on origin), checks the instance .env, builds the image tagged with the short commit, swaps the containers (Caddy waits up to 20 s for the new app, so visitors see a short pause, not an error) and waits for the app to report healthy. If it does not, the previous release is put back. The 3 newest images are kept. --rollback goes to the previous release, --status shows what runs and the release list, --logs [app|caddy] follows logs. Run as the deploy user, never as root; safe to run again. It needs only bash, git, docker compose and curl.`,
    source: 'deploy/deploy.sh, docs/ops/DEPLOY.md',
    pic: rollbackPic,
  },
  {
    id: 'platform-bootstrap', name: 'VPS bootstrap and SSH gate', kind: 'cmd',
    summary: 'One-time server setup; the CI key can only run deploy.sh.',
    detail: `bootstrap.sh runs once as root on a fresh Ubuntu 22.04 or 24.04 VPS (safe to re-run): installs Docker, creates the unprivileged deploy user and /opt/schedmate, turns on the firewall for SSH, 80 and 443 (OPEN_PREVIEW_PORT adds 8081), installs the GitHub Actions public key (DEPLOY_PUBKEY), and prints what to do next. It does not start SchedMate. The key is installed with a forced command, ssh-gate.sh, so it can do exactly two things: deploy.sh <main|preview> <ref> or deploy.sh <main|preview> --rollback. Anything else is refused, and the ref may contain only letters, digits and . _ / - @ and must not start with a dash. set-auth.sh sets the Caddy login: only the bcrypt hash made by caddy hash-password is stored in the instance .env.`,
    source: 'deploy/bootstrap.sh, deploy/ssh-gate.sh, deploy/set-auth.sh, docs/ops/DEPLOY.md',
    pic: (A) => chain(A, [['CI key', 'ssh, no shell', 'box'], ['ssh-gate.sh', 'regex allow-list', 'hot'], ['deploy.sh', 'main | preview', 'solid']], 'any other command is refused', 'GitHub Actions key allowed to run only deploy.sh through the gate'),
  },
  {
    id: 'platform-local-run', name: 'Run it locally', kind: 'cmd',
    summary: 'deploy/local.sh or start-preview.bat: the built app on :33033.',
    detail: `deploy/local.sh builds and runs the app and opens http://localhost:33033 (Linux, macOS, Windows Git Bash or WSL). With Docker it uses the same image and compose file as the VPS, bound to 127.0.0.1 with no password; without Docker, or with --no-docker, it runs npm ci, build and vite preview. stop stops the Docker copy and PORT=34000 picks another port. Provider keys live in the Docker volume schedmate-local_data or in app/model-setup.local.json, never committed. On Windows start-preview.bat does the same, and start.bat/stop.bat run the dev server on port 33033 (hot reload; cd app and npm run dev does the same). The footer shows the commit being served.`,
    source: 'deploy/local.sh, deploy/local.env, start.bat, stop.bat, docs/ops/DEPLOY.md',
    pic: (A) => chain(A, [['local.sh', 'docker or node', 'box'], ['build + serve', 'same image as VPS', 'hot'], ['localhost:33033', 'commit in footer', 'solid']], 'no password on your own machine', 'One command builds and serves the app locally'),
  },
  {
    id: 'platform-netlify', name: 'Netlify preview behind a login', kind: 'engine',
    summary: 'Static build guarded by an edge function with a signed cookie.',
    detail: `deploy/netlify serves the static build at a Netlify preview site behind an e-mail and password screen. A static site cannot protect itself, so edge-functions/auth.js (logic in lib/authCore.js) checks every request before any file: no valid session gives the login page with 401, and a right login sets a signed, HttpOnly, 7-day cookie. Variables on the site: AUTH_EMAIL, AUTH_PASS_HASH (PBKDF2-SHA256, never the password) and AUTH_SECRET (cookie signing key); without them the site answers 503 and names what is missing. hash-password.mjs prints a random password with its hash and a new secret (a new secret signs everybody out); stage.sh prepares the folder to deploy. A wrong try waits 0.9 s; the edge keeps no counters, so use a long random password. Test: npm run test:netlify-auth.`,
    source: 'deploy/netlify/README.md, deploy/netlify/edge-functions/auth.js, deploy/netlify/lib/, deploy/netlify/hash-password.mjs',
    pic: (A) => chain(A, [['request', 'no cookie', 'box'], ['edge auth.js', 'PBKDF2 + signed cookie', 'hot'], ['site files', '401 login or 200', 'solid']], 'missing variables: 503 naming them', 'Edge function checks the cookie before any file is served'),
  },
  // ---------------------------------------------------------------- CI and gates
  {
    id: 'platform-ci-deploy', name: 'GitHub deploy workflow', kind: 'skill',
    summary: 'Manual run: plan, fast gate, then SSH to the VPS.',
    detail: `.github/workflows/deploy.yml does not run on push (a push used to bill a runner minute even without secrets). Run it by hand from Actions with the instance and a branch, tag or commit. Three jobs: plan maps main to production and PREVIEW_BRANCH to preview (any other ref is not deployed), gate runs npm ci, the synthetic fixtures, npm run build and the fast suites (a red gate never deploys), deploy connects over SSH with the secrets VPS_HOST, VPS_USER, VPS_SSH_KEY (optional VPS_PORT, VPS_KNOWN_HOSTS). Without the required secrets the run ends green with a notice and deploys nothing. The key is written to a private temp file, never printed, and deleted at the end. Checked by test:deploy.`,
    source: '.github/workflows/deploy.yml, docs/ops/DEPLOY.md, app/scripts/test-deploy.mjs',
    pic: (A) => chain(A, [['plan', 'ref to instance', 'box'], ['gate', 'build + fast suites', 'hot'], ['deploy', 'ssh-gate to VPS', 'solid']], 'red gate or missing secrets: nothing is deployed', 'Workflow plan, then gate, then deploy'),
  },
  {
    id: 'platform-ci-test', name: 'CI test workflow', kind: 'skill',
    summary: 'Pull requests run every suite; docs-only PRs skip it.',
    detail: `.github/workflows/test.yml runs on pull requests only (and by hand); a push to main starts no GitHub-hosted runner, and docs-only pull requests (md files, docs/) are ignored. Concurrency cancels a superseded run. Jobs: test (the unit suites and the build), server-postgres (the server suites against PostgreSQL, after unit is green) and e2e (the browser flows, also after unit). Fixtures that belong to the owner (AIRL_P6_DIR) point nowhere in CI, so their checks skip. The same suites run locally with cd app and npm test. npm run test:ci-suites fails when a test:* script is neither a CI step nor on the NOT_IN_CI list with a reason.`,
    source: '.github/workflows/test.yml, app/scripts/ci-suites.mjs, app/scripts/test-ci-suites.mjs',
    pic: (A) => chain(A, [['pull request', 'not docs-only', 'box'], ['test job', 'unit suites + build', 'hot'], ['postgres + e2e', 'after unit is green', 'solid']], 'a push to main starts no runner', 'Pull request triggers unit tests, then PostgreSQL and browser jobs'),
  },
  {
    id: 'platform-ci-bench', name: 'Optimiser benchmark workflow', kind: 'skill',
    summary: 'PSPLIB j30 / j60 / j120 must not get more than 1 % worse.',
    detail: `.github/workflows/bench.yml (OPT-020, OPT-021) runs on pull requests that change app/src/engine, bench-optim or bench-engines, and by hand. It spreads PSPLIB j30, j60 and j120 against the stored bests in app/scripts/bench-optim.best.json and fails if any benchmark is more than 1 % worse. The challenge XER files are client files and run on the owner's machine (AIRL_P6_DIR), skipping in CI. The engine benchmark against P6 and Spider (OPT-022, bench-engines.mjs) needs the owner's dataset (AIRL_PSPLIB_XER_DIR or AIRL_SPIDER_BENCH_DIR) and prints SKIP and passes without it.`,
    source: '.github/workflows/bench.yml, app/scripts/bench-optim.mjs, app/scripts/bench-engines.mjs',
    pic: (A) => chain(A, [['engine change', 'PR touches engine', 'box'], ['bench job', 'j30 / j60 / j120', 'hot'], ['vs stored best', 'over 1 % worse fails', 'solid']], 'owner datasets skip in CI', 'Engine change compared with stored best results'),
  },
  {
    id: 'platform-fast-gate', name: 'Fast gate: npm test and test:fast', kind: 'cmd',
    summary: 'The must-stay-green suites, serial or in parallel.',
    detail: `npm test runs scripts/run-suites.mjs: the FAST list in scripts/ci-suites.mjs one after another (engine, agent, shell, timeline, xer, spider and its parity suites, roles, plan-api, remote-store, ci-suites, dead, ids, safe and more; no browser), printing the time of each and the failed ones at the end; extra arguments name other npm scripts. npm run test:fast (scripts/run-tests.mjs) discovers every scripts/test-*.mjs, sorts it into a named group (test:g:engine, :agent, :io, :workspace, :server, :analysis, :ui-browser, :perf) and runs them in parallel, longest first, with flags --group, --all, --changed (only suites whose import graph reaches a file changed since origin/main), --list, --json, -j and --timeout; about three times faster with the same results. test:run-tests checks it covers every suite. npm run coverage runs c8 over the fast gate.`,
    source: 'app/scripts/run-suites.mjs, app/scripts/run-tests.mjs, app/scripts/ci-suites.mjs, app/scripts/test-run-tests.mjs',
    pic: gatePic,
  },
  {
    id: 'platform-ci-suites', name: 'CI coverage check and dead-code gate', kind: 'cmd',
    summary: 'No test left out of CI, no module left unreachable.',
    detail: `test:ci-suites (QA-20, CODE-15) fails when a test:* npm script is neither a step of test.yml (as npm run <name> or its script file) nor on NOT_IN_CI with its reason, so a new suite goes into test.yml in the same commit. test:dead (CODE-19, scripts/check-dead.mjs) walks the import graph from index.html (src/main.jsx) and the ws-harness entry, following static and dynamic imports, import.meta.glob and new Worker(new URL(...)); it fails when a src module is unreachable, or an export is named nowhere outside its own file (src, scripts, server), unless it is on the KEEP list for Node-only modules. node scripts/check-dead.mjs --list prints every finding including KEEP entries. Exports used only inside their own file are counted but do not fail yet.`,
    source: 'app/scripts/test-ci-suites.mjs, app/scripts/check-dead.mjs, app/scripts/ci-suites.mjs',
    pic: (A) => chain(A, [['new test:* script', 'or new module', 'box'], ['gate', 'in CI? reachable?', 'hot'], ['pass or fail', 'with the reason', 'solid']], 'KEEP and NOT_IN_CI each carry a reason', 'New script or module checked against CI list and import graph'),
  },
  {
    id: 'platform-security-suites', name: 'Security and ops suites', kind: 'skill',
    summary: 'Hostile inputs and the server\'s guards, tested over real HTTP.',
    detail: `npm run test:security (T-12-07, strict review 2026-10-05) covers QA-01 XER __proto__ never reaching Object.prototype, QA-02 zip bomb refused before inflating, QA-03 SSRF guard, QA-04 auth rate limits (429 and Retry-After), QA-05 purge of expired tokens, QA-06 CSP and HSTS, QA-08 one HTML escaper, QA-09 Secure cookie and CSRF, QA-22 model setup locked without front-door auth, QA-23 no live-looking secrets in tracked files, and the FEAT-20 approver role. npm run test:security-ops covers Track 5 hardening on a throwaway in-memory database: rate limits, headers, posture, encrypted backups, PITR status, the sandbox kit, trigger events and report share. The kernel-level egress check deploy/sandbox/verify.mjs needs Docker and says SKIP without it. Nothing here proves a certification or a live host.`,
    source: 'app/scripts/test-security.mjs, app/scripts/test-security-ops.mjs, app/scripts/test-sandbox.mjs, deploy/sandbox/verify.mjs',
    pic: null,
  },
  {
    id: 'platform-singlefile', name: 'Single-file build', kind: 'io',
    summary: 'One self-contained HTML page that runs with no network.',
    detail: `npm run build:single, then node scripts/build-singlefile.mjs out.html bundles the built app into one HTML file with the j12051_2.sm instance and the stored best order embedded, so it runs offline. The app script and locale chunks are stored as gzip plus base64 (about 1.2 MB instead of 3.2 MB) and a 1 KB loader inflates them with the browser's DecompressionStream before start; the page runs the same bytes as dist/. npm run test:singlefile-size holds a 3.0 MB budget (ceiling 4 MiB, docs/RELEASE.md), checks the gzip payload inflates back to exactly the dist bytes, and checks the page still has the two inline scripts that Export ZIP (io/offlineHtml.js) relies on. The committed root airl-engine-singlefile.html is regenerated at every release.`,
    source: 'app/scripts/build-singlefile.mjs, app/scripts/test-singlefile-size.mjs, docs/RELEASE.md, airl-engine-singlefile.html',
    pic: (A) => chain(A, [['dist/ chunks', '3.2 MB script', 'box'], ['gzip + base64', '1 KB loader', 'hot'], ['one .html', 'under 3.0 MB', 'solid']], 'inflated by DecompressionStream at start', 'Built app packed into one offline HTML page'),
  },
  // ---------------------------------------------------------------- agent tooling
  {
    id: 'platform-coord', name: 'Agent coordination (tools/coord.mjs)', kind: 'cmd',
    summary: 'Claim files so Cursor, Claude and bots do not collide.',
    detail: `Several agents edit this repo at once, so node tools/coord.mjs keeps a claims registry in the git common dir (.git/coord/), seen by every worktree and tool on the machine and never dirtying the tree. Commands: status, claim --as <agent> --area "..." --files "a.js,dir/*" [--card T-xx-yy], heartbeat (also --done and --next, sent to the Hub as a checkpoint), check (staged files against other agents' claims, usable as pre-commit), release, commit-check (warns only) and install-hook. Claims go stale after 24 hours. A claim with --card also claims that card on the Hub board and posts a line; the Hub bridge is best effort with a 3 s timeout and never blocks, and without an agent key in ~/.yraverage/agents the claim stays local and says so.`,
    source: 'tools/coord.mjs, .claude/skills/coordinate/SKILL.md',
    pic: (A) => chain(A, [['agent claims', 'files + card', 'box'], ['.git/coord', 'claims.json', 'hot'], ['check', 'other claim? warn', 'solid']], 'staged files compared with other agents\' claims', 'Agent claims files, later commit checked against claims'),
  },
  {
    id: 'platform-hub-board', name: 'Hub board, cards and sync hooks', kind: 'life',
    summary: 'Work is claimed, reported and attached on the yraverage Hub.',
    detail: `The repo is linked to the yraverage Hub. A session claims a card (board_claim) before work, posts board_progress as it goes, files board_report when done and board_attach for the commit; every commit ends its body with PRD: T-xx-yy, the card code. .claude/settings.json runs hub.mjs sync (quiet, linked-only, throttled for edits) after every edit, at stop and at subagent stop, in the background, so the board follows the work. Commits stay small and immediate, staging only your own files (never git add -A), and nothing finished stays uncommitted because the owner reviews only after all work is done. Agent briefs, scratch notes and credentials stay out of the repo; decisions that matter go in HANDOFF.md.`,
    source: 'CLAUDE.md, .claude/settings.json, tools/coord.mjs',
    pic: (A) => {
      const ev = ['edit', 'stop', 'subagent stop'];
      let s = T(320, 20, 'hooks run hub.mjs sync in the background', 'm') + L(40, 62, 600, 62);
      ev.forEach((e, i) => { s += `<g>${R(60 + i * 180, 44, 140, 36, 'hot')}${T(130 + i * 180, 67, e, 'b')}${pulse(A, i * 0.5 + 's')}</g>`; });
      s += R(220, 96, 200, 30, 'solid') + T(320, 116, 'card on the Hub board', 'w') + dot(A, 'M130,80 L320,96', '3s');
      return SVG(140, s, 'Edit, stop and subagent stop hooks syncing to the Hub board');
    },
  },
  {
    id: 'platform-manager', name: 'Delivery manager agent', kind: 'agent',
    summary: 'One agent holds the picture of PRDs, gates and releases.',
    detail: `.claude/agents/solvarium-manager.md defines the delivery manager. It owns the picture of every PRD, deliverable, test gate and release; it coordinates and verifies and does not write product code. Each call it reads its ledger .checkpoints/manager.md, then only what the question needs (STATE.md, the PRD tables, decisions, HANDOFF.md), and answers from evidence: a done, green or shipped claim needs a commit SHA, a suite result or a checkpoint line, else it says "not verified". Ask it with FROM=<name> bash tools/manager.sh "message" (headless, one call at a time, locked), or bash tools/manager.sh --brief for the Friday status brief saved to .checkpoints/last-brief.md. The owner talks to it with claude --agent solvarium-manager. tools/manager-night.sh loops it unattended, one tick every 5 minutes until a stop time. It never pushes or deploys without the owner.`,
    source: '.claude/agents/solvarium-manager.md, tools/manager.sh, tools/manager-night.sh, docs/roadmap/friday-brief.md',
    pic: (A) => {
      let s = `<circle class="box" cx="90" cy="70" r="34"/>` + T(90, 74, 'sessions') + L(124, 70, 250, 70)
        + `<circle class="hot" cx="290" cy="70" r="36">${an(A, '<animate attributeName="opacity" values="1;.5;1" dur="2.4s" repeatCount="indefinite"/>')}</circle>` + T(290, 66, 'manager', 'b') + T(290, 82, 'ledger', 'm')
        + L(326, 70, 440, 70) + R(444, 40, 180, 60, 'box') + T(534, 66, 'verdict') + T(534, 84, 'SHA or "not verified"', 'm')
        + dot(A, 'M124,70 L250,70', '3s') + dot(A, 'M326,70 L444,70', '3s', '1.5s') + T(320, 130, 'memory lives in .checkpoints/manager.md', 'm');
      return SVG(146, s, 'Sessions ask the manager, which answers from its ledger with evidence');
    },
  },
  {
    id: 'platform-session-sync', name: 'Session start and shared memory', kind: 'cmd',
    summary: 'bash tools/session-start.sh: branch, commits and STATE.md.',
    detail: `Sessions do not share memory, the repo does. tools/session-start.sh (run at the start of every session) prints the branch and head, fetches origin and shows ahead/behind, the short git status, the last 8 commits and the whole of STATE.md (under 40 lines, replaced at the end of every session), and builds the Graft code graph in the background when graft/ is missing (graft/ is gitignored). Then read the newest HANDOFF.md sections and docs/WORKSPACE.md. At the end of a session or wave a dated section is appended to HANDOFF.md (what merged, what is open, how it was verified), STATE.md is refreshed, and both are committed and pushed. Graft answers where-is questions cheaply with npx -y @nanonets/graft ask "<question>"; the match is lexical, so confirm with a search before editing.`,
    source: 'tools/session-start.sh, STATE.md, HANDOFF.md, CLAUDE.md',
    pic: (A) => chain(A, [['session start', 'session-start.sh', 'box'], ['STATE.md', 'branch, commits, graph', 'hot'], ['HANDOFF.md', 'dated entry at the end', 'solid']], 'anything not in the repo is lost to the next session', 'Session reads shared state at start and writes it back at the end'),
  },
];
