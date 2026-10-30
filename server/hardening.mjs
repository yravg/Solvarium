// Hardening of the API (SEC-001, SEC-006, SEC-007 repo side): rate limits, security headers, and an honest posture report.
//   createLimiter({ now })   -> check(key, rule) -> { ok, retryAfter }   fixed-window counters in memory (one API process; with several, the
//                                                                          proxy's limit or a shared store takes over: docs/references/security-ops-handoff.md)
//                              -> hit(key, max, windowMs) -> 0 | seconds to wait   the same counters, keyed freely: the per-e-mail auth limits
//                                 (EMAIL_RULES, QA-04). The ONE limiter of the API.
//   trustProxyFrom(env)            SCHEDMATE_TRUST_PROXY (1 / true / yes), or the older TRUST_PROXY=1: a proxy (Caddy) is in front
//   RULES / ruleFor(method, path)   which routes are limited and how hard (sign-in and sign-up the hardest, the webhooks and AI chat next)
//   clientKey(req, trustProxy)      the address a request counts against (X-Forwarded-For only when the operator says a proxy sits in front)
//   securityHeaders(env)            the headers every API answer carries; Strict-Transport-Security only in production
//   posture(env, req)               GET /api/ops/security: what is configured, what is only attested by the operator, what is verified
// Nothing here certifies anything: `attested` means an operator set an environment variable, `verified` means this process checked it.
import { randomBytes } from 'node:crypto';

const MIN = 60000;
// [name, method, path regexp, limit, window ms]
export const RULES = [
  ['auth', 'POST', /^\/api\/auth\/(link|signin|code|signup|login|password\/reset|password\/set)$/, 10, MIN],
  ['google', 'GET', /^\/api\/auth\/google\//, 30, MIN],
  ['invite', 'POST', /^\/api\/invites\/accept$/, 30, 15 * MIN], // QA-04 (review track): guessing invite tokens
  ['sso', null, /^\/api\/auth\/sso\/(start|callback)/, 60, 15 * MIN], // QA-04: the SSO round trips
  ['inbound', 'POST', /^\/api\/alerts\/inbound$/, 120, MIN],
  ['trigger', 'POST', /^\/api\/triggers\//, 60, MIN],
  ['ai', 'POST', /^\/api\/ai\/(chat|setup\/test)$/, 30, MIN],
  ['licence', 'POST', /^\/api\/licence\/check$/, 30, MIN], // E-02: guessing keys
  ['report', 'POST', /^\/api\/orgs\/[\w-]+\/reports\//, 20, MIN],
  ['store-submit', 'POST', /^\/api\/store\/submissions$/, 20, 60 * MIN], // PLG-060: flooding the review queue
  ['ext-run', 'POST', /^\/api\/orgs\/[\w-]+\/extensions\/[^/]+\/runs\//, 10, MIN], // PLG-063: each Run now spawns a sandbox
  ['mcp', 'POST', /^\/api\/orgs\/[\w-]+\/(mcp|scripts\/run)$/, 60, MIN], // each call revives a version and runs a CPM / a script
  ['write', null, /^\/api\//, 600, MIN], // everything else under /api: a generous ceiling per address
];
export const ruleFor = (method, path) => RULES.find(([, m, re]) => (m == null || m === method) && re.test(path)) || null;
// QA-04: the second key of the auth routes, the e-mail in the body (one inbox flooded with links, one account's password guessed from many
// addresses). [name, path, limit, window ms]. Always counted, also without a host limiter (server/index.mjs).
export const EMAIL_RULES = [
  ['link', /^\/api\/auth\/link$/, 5, 15 * MIN],
  ['code', /^\/api\/auth\/code$/, 10, 15 * MIN], // a 6-digit code guessed from one address; 5 wrong tries burn it anyway
  ['reset', /^\/api\/auth\/password\/reset$/, 5, 15 * MIN],
  ['login', /^\/api\/auth\/login$/, 10, 15 * MIN],
  ['signup', /^\/api\/auth\/signup$/, 6, 60 * MIN],
];
export const emailRuleFor = (method, path) => (method === 'POST' && EMAIL_RULES.find(([, re]) => re.test(path))) || null;

export function createLimiter({ now = () => Date.now(), maxKeys = 50000 } = {}) {
  const hits = new Map(); // key -> { start, end, n }
  const hit = (k, limit, windowMs) => { // -> 0 when allowed, else the seconds until the window resets
    const t = now();
    let h = hits.get(k);
    if (!h || t >= h.end) {
      if (hits.size >= maxKeys) { for (const [kk, v] of hits) { if (t >= v.end) hits.delete(kk); if (hits.size < maxKeys * 0.9) break; } if (hits.size >= maxKeys) hits.clear(); } // a flood of distinct keys: start over rather than grow without bound
      hits.set(k, h = { start: t, end: t + windowMs, n: 0 });
    }
    h.n++;
    return h.n <= limit ? 0 : Math.max(1, Math.ceil((h.end - t) / 1000));
  };
  return {
    check(key, [name, , , limit, windowMs]) { const w = hit(name + '|' + key, limit, windowMs); return w ? { ok: false, retryAfter: w } : { ok: true, retryAfter: 0 }; },
    hit,
    size: () => hits.size,
  };
}

export const trustProxyFrom = (env = process.env) => /^(1|true|yes)$/i.test(String(env.SCHEDMATE_TRUST_PROXY || env.TRUST_PROXY || '').trim());
/** The address a request counts against. Behind a trusted proxy the RIGHT-most X-Forwarded-For entry: the one the proxy saw (a client can put
 *  anything in front of it, so the left-most entry would let it dodge the limit). */
export function clientKey(req, trustProxy = trustProxyFrom()) {
  if (trustProxy) { const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean); if (xff.length) return xff[xff.length - 1]; }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

export function securityHeaders(env = process.env) {
  const h = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cross-origin-resource-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (env.NODE_ENV === 'production') h['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  return h;
}

const yes = (v) => /^(1|true|yes|on)$/i.test(String(v || '').trim());
/** What an operator can read at GET /api/ops/security. Three kinds of line: configured (this process reads it), attested (an operator says so, nothing here can
 *  check it: disk encryption, TLS at the proxy, multi-AZ), verified (this process tested it). */
export function posture(env = process.env, req = null) {
  const proto = req ? String(req.headers['x-forwarded-proto'] || (req.socket && req.socket.encrypted ? 'https' : 'http')) : null;
  const line = (id, kind, ok, note) => ({ id, kind, ok, note });
  return [
    line('ai-keys-sealed', 'configured', !!env.SCHEDMATE_AI_SECRET, 'model keys are AES-256-GCM sealed in the database only when SCHEDMATE_AI_SECRET is set'),
    line('backup-encrypted', 'configured', !!env.SCHEDMATE_BACKUP_KEY, 'backups are AES-256-GCM files (.enc) only when SCHEDMATE_BACKUP_KEY is set'),
    line('hsts', 'configured', env.NODE_ENV === 'production', 'Strict-Transport-Security is sent in production'),
    line('secure-cookie', 'configured', env.NODE_ENV === 'production', 'the session cookie is Secure in production'),
    line('request-over-tls', 'verified', proto === 'https', proto ? 'this request reached the proxy as ' + proto : 'no request to check'),
    line('tls-1.3-only', 'attested', yes(env.SCHEDMATE_TLS13_ONLY), 'Caddy runs deploy/caddy/Caddyfile.*.tls13 (TLS 1.3 only); the API cannot see the proxy\'s setting'),
    line('disk-encrypted', 'attested', yes(env.SCHEDMATE_DISK_ENCRYPTED), 'the volume of the database and the backups sits on an encrypted disk (LUKS, cloud volume encryption); only the host can show it'),
    line('pitr-archiving', 'attested', yes(env.SCHEDMATE_PITR), 'PostgreSQL archives WAL (deploy/docker-compose.pitr.yml); status: node server/backup.mjs pitr-status'),
    line('sandbox-kernel-egress-block', 'attested', yes(env.SCHEDMATE_SANDBOX_EGRESS_BLOCKED), 'agent code runs only in the container of deploy/docker-compose.sandbox.yml (network none, seccomp denies sockets)'),
    line('trigger-secret', 'configured', !!env.SCHEDMATE_TRIGGER_SECRET, 'a trigger host (cron, mail provider) can call /api/triggers/* only with SCHEDMATE_TRIGGER_SECRET'),
  ];
}

/** a random secret for the operator to put in SCHEDMATE_TRIGGER_SECRET (printed, never stored by the server) */
export const newSecret = () => randomBytes(32).toString('base64url');
