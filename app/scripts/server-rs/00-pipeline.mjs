// RS-SVC.2 slice 0: the request pipeline of server/index.mjs, Node against Rust (run by scripts/test-server-rs.mjs).
// `expect` is the status Node must give, so a step cannot pass by both sides failing the same wrong way.
// The gzip branch over 1024 characters has no ported route large enough yet: Rust's unit test send_gzips_over_1024_utf16_units
// covers it; the step here shows the small answer stays plain on both sides.
const json = { 'content-type': 'application/json' };
const cookie = 'sm_session=not-a-session';
const NINE_MIB = Buffer.alloc(9 * 1024 * 1024, 0x20);

export default [
  // the two ported routes, byte-equal
  { name: 'GET /health', method: 'GET', path: '/health', expect: 200 },
  { name: 'GET /api/auth/config', method: 'GET', path: '/api/auth/config', expect: 200 },
  { name: 'GET /health with a query', method: 'GET', path: '/health?x=1', expect: 200 },
  { name: 'GET /health/../health (dot segments resolved)', method: 'GET', path: '/health/../health', expect: 200 },
  { name: 'gzip accepted, answer under 1024 characters stays plain', method: 'GET', path: '/health', headers: { 'accept-encoding': 'gzip, deflate' }, expect: 200 },

  // route match
  { name: 'unknown path 404', method: 'GET', path: '/nope', expect: 404 },
  { name: '//health is the path / of host health: 404', method: 'GET', path: '//health', expect: 404 },
  { name: 'percent-encoded path is not decoded: 404', method: 'GET', path: '/api/auth/%63onfig', expect: 404 },
  { name: 'wrong method 405', method: 'DELETE', path: '/health', expect: 405 },
  { name: 'POST on a GET route 405', method: 'POST', path: '/api/auth/config', body: {}, expect: 405 },
  { name: 'HEAD is not GET: 405', method: 'HEAD', path: '/health', expect: 405 },
  { name: 'OPTIONS 405', method: 'OPTIONS', path: '/api/auth/config', expect: 405 },

  // session: the slice-0 stub knows no session, so a signed-in route answers 401 on both
  { name: 'signed-in route without a session 401', method: 'GET', path: '/api/auth/me', expect: 401 },
  { name: 'signed-in route with an unknown Bearer token 401', method: 'GET', path: '/api/auth/me', headers: { authorization: 'Bearer nope' }, expect: 401 },
  { name: 'signed-in route with an unknown cookie 401', method: 'GET', path: '/api/auth/me', headers: { cookie }, expect: 401 },
  { name: 'malformed sm_session cookie: decodeURIComponent throws, 500', method: 'GET', path: '/health', headers: { cookie: 'sm_session=%' }, expect: 500 },
  { name: '401 comes before the body is read', method: 'POST', path: '/api/orgs', headers: json, raw: '{bad', expect: 401 },

  // body
  { name: 'invalid JSON 400', method: 'POST', path: '/api/auth/signout', headers: json, raw: '{bad', expect: 400 },
  { name: 'oversized body (9 MiB) 413', method: 'POST', path: '/api/auth/signout', headers: json, raw: NINE_MIB, expect: 413 },
  { name: 'a GET body is never read', method: 'GET', path: '/health', raw: NINE_MIB, expect: 200 },
  { name: 'null body on an e-mail-limited route: null.email throws, 500', method: 'POST', path: '/api/auth/link', headers: json, raw: 'null', expect: 500 },

  // CSRF (QA-09)
  { name: 'CSRF: cookie-borne text/plain write 403', method: 'POST', path: '/api/auth/signout', headers: { cookie, 'content-type': 'text/plain' }, raw: 'x', expect: 403 },
  { name: 'CSRF: cookie-borne write from another origin 403', method: 'POST', path: '/api/auth/signout', headers: { cookie, origin: 'https://evil.example', ...json }, body: {}, expect: 403 },
  { name: 'CSRF: Sec-Fetch-Site cross-site 403', method: 'POST', path: '/api/auth/signout', headers: { cookie, 'sec-fetch-site': 'cross-site', ...json }, body: {}, expect: 403 },
  { name: 'CSRF: unreadable Origin 403', method: 'POST', path: '/api/auth/signout', headers: { cookie, origin: 'not a url', ...json }, body: {}, expect: 403 },
  { name: 'CSRF: same origin passes (then 401)', method: 'POST', path: '/api/orgs', headers: { cookie, origin: 'http://{host}', ...json }, body: { name: 'x' }, expect: 401 },
  { name: 'CSRF: a Bearer write is never refused (then 401)', method: 'POST', path: '/api/orgs', headers: { cookie, authorization: 'Bearer x', 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' }, raw: 'x', expect: 401 },

  // tenant host (SCHEDMATE_BASE_DOMAIN=solvarium.test in the gate)
  { name: 'tenant account acme', sql: "INSERT OR IGNORE INTO accounts (id, name, created_at, subdomain) VALUES (424242, 'Tenant check', '2026-01-01T00:00:00.000Z', 'acme')" },
  { name: 'tenant host without an organisation 404', method: 'GET', path: '/api/auth/config', headers: { host: 'nope.solvarium.test' }, expect: 404 },
  { name: 'tenant host answers its public routes', method: 'GET', path: '/api/auth/config', headers: { host: 'acme.solvarium.test:443' }, expect: 200 },
  { name: 'tenant host: another organisation in the path 404', method: 'GET', path: '/api/orgs/1/members', headers: { host: 'acme.solvarium.test' }, expect: 404 },
  { name: 'tenant host: another organisation in ?org= 404', method: 'GET', path: '/api/ai/usage?org=1', headers: { host: 'acme.solvarium.test' }, expect: 404 },
  { name: 'tenant host: its own organisation passes (then 401)', method: 'GET', path: '/api/orgs/424242/members', headers: { host: 'acme.solvarium.test' }, expect: 401 },
  { name: 'reserved label www is the plain host', method: 'GET', path: '/api/auth/config', headers: { host: 'www.solvarium.test' }, expect: 200 },
  { name: '/health skips the tenant check', method: 'GET', path: '/health', headers: { host: 'nope.solvarium.test' }, expect: 200 },

  // rate limits: the auth rule is 10 a minute per address (the body fails to parse after the count), then 429
  { name: 'auth rule: 10 allowed', method: 'POST', path: '/api/auth/signin', headers: { ...json, 'x-forwarded-for': '198.51.100.7' }, raw: '{bad', repeat: 10, expect: 400 },
  { name: 'auth rule: the 11th 429', method: 'POST', path: '/api/auth/signin', headers: { ...json, 'x-forwarded-for': '198.51.100.7' }, raw: '{bad', expect: 429, mask: ['retryAfter', 'retry-after', 'error'] },
  { name: 'auth rule counts the right-most X-Forwarded-For entry', method: 'POST', path: '/api/auth/signin', headers: { ...json, 'x-forwarded-for': '198.51.100.7, 198.51.100.8' }, raw: '{bad', expect: 400 },
  // per-e-mail rule of /api/auth/link: 5 in 15 minutes for one address however many IPs (the 5 reach the Node handler: GAP in Rust)
  { name: 'e-mail rule: 5 links', method: 'POST', path: '/api/auth/link', body: { email: 'limit@solvarium.test' }, repeat: 5 },
  { name: 'e-mail rule: the 6th 429 (trimmed, lower case)', method: 'POST', path: '/api/auth/link', body: { email: '  LIMIT@solvarium.test ' }, expect: 429, mask: ['retryAfter', 'retry-after'] },
];
