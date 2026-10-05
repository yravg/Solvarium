// Hardening of the API (SEC-001, SEC-006, SEC-007 repo side): rate limits, security headers, and an honest posture report.
//   createLimiter({ now })   -> check(key, rule) -> { ok, retryAfter }   fixed-window counters in memory (one API process; with several, the
//                                                                          proxy's limit or a shared store takes over: docs/references/security-ops-handoff.md)
//   RULES / ruleFor(method, path)   which routes are limited and how hard (sign-in and sign-up the hardest, the webhooks and AI chat next)
//   clientKey(req, trustProxy)      the address a request counts against (X-Forwarded-For only when the operator says a proxy sits in front)
//   securityHeaders(env)            the headers every API answer carries; Strict-Transport-Security only in production
//   posture(env, req)               GET /api/ops/security: what is configured, what is only attested by the operator, what is verified
// Nothing here certifies anything: `attested` means an operator set an environment variable, `verified` means this process checked it.
import { randomBytes } from 'node:crypto';

const MIN = 60000;
// [name, method, path regexp, limit, window ms]
export const RULES = [
  ['auth', 'POST', /^\/api\/auth\/(link|signin|signup|login)$/, 10, MIN],
  ['inbound', 'POST', /^\/api\/alerts\/inbound$/, 120, MIN],
  ['trigger', 'POST', /^\/api\/triggers\//, 60, MIN],
  ['ai', 'POST', /^\/api\/ai\/(chat|setup\/test)$/, 30, MIN],
  ['report', 'POST', /^\/api\/orgs\/[\w-]+\/reports\//, 20, MIN],
  ['write', null, /^\/api\//, 600, MIN], // everything else under /api: a generous ceiling per address
];
export const ruleFor = (method, path) => RULES.find(([, m, re]) => (m == null || m === method) && re.test(path)) || null;

export function createLimiter({ now = () => Date.now(), maxKeys = 50000 } = {}) {
  const hits = new Map(); // key -> { start, n }
  return {
    check(key, [name, , , limit, windowMs]) {
      const k = name + '|' + key, t = now();
      let h = hits.get(k);
      if (!h || t - h.start >= windowMs) {
        if (hits.size >= maxKeys) for (const [kk, v] of hits) { if (t - v.start >= windowMs) hits.delete(kk); if (hits.size < maxKeys * 0.9) break; }
        hits.set(k, h = { start: t, n: 0 });
      }
      h.n++;
      return h.n <= limit ? { ok: true, retryAfter: 0 } : { ok: false, retryAfter: Math.max(1, Math.ceil((h.start + windowMs - t) / 1000)) };
    },
    size: () => hits.size,
  };
}

export function clientKey(req, trustProxy = false) {
  if (trustProxy) { const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(); if (f) return f; }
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
