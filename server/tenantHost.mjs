// WS-001: each organisation on its own subdomain of the base domain (SCHEDMATE_BASE_DOMAIN, e.g. acme.schedmate.app).
//   owner sets it    PUT /api/orgs/:org/subdomain { subdomain }   ('' clears it)
//   sign-in page     GET /api/tenant  -> { baseDomain, tenant: { id, name, subdomain, sso } | null } for the Host of the request
// The Host header only narrows: on a tenant host a request reaches that organisation alone (guard in index.mjs), and every
// route still checks the membership. The session cookie carries no Domain, so a browser keeps one session per subdomain.
// Without a base domain nothing here applies and every host is the plain host.
import { HttpError } from './auth.mjs';

const LABEL = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/; // one DNS label, 3 to 32 characters
const RESERVED = new Set(['www', 'api', 'app', 'admin', 'mail', 'alert', 'main', 'preview', 'static', 'status']); // the operator's own hosts

/** 'acme.schedmate.app:443' on base 'schedmate.app' -> 'acme'. The base itself, a reserved name or another domain -> null (the plain host). */
export function subdomainOf(host, baseDomain) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, ''), b = String(baseDomain || '').toLowerCase();
  if (!b || !h.endsWith('.' + b)) return null;
  const label = h.slice(0, -b.length - 1);
  return RESERVED.has(label) ? null : label;
}

export function createTenantHost({ db, auth, baseDomain = process.env.SCHEDMATE_BASE_DOMAIN || '' }) {
  const t = {
    /** The organisation of a request host: undefined on the plain host, null when no organisation has that subdomain. */
    async orgOf(host) {
      const s = subdomainOf(host, baseDomain);
      if (!s) return undefined;
      return (await db.get('SELECT id, name, subdomain FROM accounts WHERE subdomain = ?', s)) || null;
    },
    async info(host) {
      const o = await t.orgOf(host);
      if (o === null) throw new HttpError(404, 'Workspace not found.');
      return { baseDomain: baseDomain || null, tenant: o ? { id: Number(o.id), name: o.name, subdomain: o.subdomain, sso: !!(await db.get('SELECT 1 AS x FROM sso_config WHERE account_id = ? AND enabled = 1', o.id)) } : null };
    },
    async set(user, org, value) {
      const own = await auth.roleIn(user.id, org);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can change the workspace address.');
      const s = String(value ?? '').trim().toLowerCase();
      if (s && (!LABEL.test(s) || RESERVED.has(s))) throw new HttpError(400, 'Use 3 to 32 letters, digits or hyphens, starting and ending with a letter or digit. Some names are reserved.');
      try { await db.run('UPDATE accounts SET subdomain = ? WHERE id = ?', s || null, Number(org)); }
      catch (e) { if (db.isUnique(e)) throw new HttpError(409, 'This workspace address is taken.'); throw e; }
      return { subdomain: s || null, host: s && baseDomain ? `${s}.${baseDomain}` : null };
    },
  };
  return t;
}

export const tenantRoutes = (t) => [
  ['GET', /^\/api\/tenant$/, ({ req }) => t.info(req.headers.host)],
  ['PUT', /^\/api\/orgs\/([\w-]+)\/subdomain$/, ({ user, m, body }) => t.set(user, m[1], body.subdomain), true],
];
