// RS-SVC.3: auth, sessions, organisations, members, invites, sign-off (server/auth.mjs through the routes of server/index.mjs).
// Every route of the slice: the happy path and each refusal the gate's env can reach (open sign-up, console mail, no Google).
// Each server keeps its own secrets: codes, links and invite tokens come from its own mail log, user and org ids from its own
// database ({mail:...}, {uid:...}, {org:...} in test-server-rs.mjs). The invite-only refusals run in the gate's second pair.
const J = { 'content-type': 'application/json' };
const A = 'owner-a@auth.test', B = 'ed-b@auth.test', C = 'out-c@auth.test', X = 'pending-x@auth.test';
const PW = 'Correct-Horse-9', PW2 = 'a long enough passphrase';
const ORG = '{org:Auth Org A}', BID = `{uid:${B}}`;
const LIMIT = ['retryAfter', 'retry-after', 'error'];

export const cross = [{ as: 'cross', email: 'cross@auth.test', password: PW }];

export default [
  // sign-up (T-15-02)
  { name: 'signup: invalid email', method: 'POST', path: '/api/auth/signup', body: { email: 'nope', password: PW, orgName: 'X' }, expect: 400 },
  { name: 'signup: weak password', method: 'POST', path: '/api/auth/signup', body: { email: 'weak@auth.test', password: 'short', orgName: 'X' }, expect: 400 },
  { name: 'signup: no organisation name', method: 'POST', path: '/api/auth/signup', body: { email: 'noorg@auth.test', password: PW, orgName: '   ' }, expect: 400 },
  { name: 'signup: null body', method: 'POST', path: '/api/auth/signup', raw: 'null', headers: J, expect: 500 },
  { name: 'signup: owner A', method: 'POST', path: '/api/auth/signup', as: 'a', body: { email: ` ${A.toUpperCase()} `, password: PW, orgName: 'Auth Org A', name: 'Ann' }, expect: 200 },
  { name: 'signup: same email again', method: 'POST', path: '/api/auth/signup', body: { email: A, password: PW, orgName: 'Y' }, expect: 409 },
  { name: 'signup: cross-server account', method: 'POST', path: '/api/auth/signup', as: 'cross', body: { email: 'cross@auth.test', password: PW, orgName: 'Cross Org' }, expect: 200 },
  { name: 'signup: outsider C', method: 'POST', path: '/api/auth/signup', as: 'c', body: { email: C, password: PW2, orgName: 'Auth Org C', name: '' }, expect: 200 },

  // me, gate, Bearer
  { name: 'me: signed in', method: 'GET', path: '/api/auth/me', as: 'a', expect: 200 },
  { name: 'me: signed in optional', method: 'GET', path: '/api/auth/me', as: 'a', headers: { 'x-solv-optional-auth': '1' }, expect: 200 },
  { name: 'me: no session', method: 'GET', path: '/api/auth/me', expect: 401 },
  { name: 'me: no session optional', method: 'GET', path: '/api/auth/me', headers: { 'x-solv-optional-auth': '1' }, expect: 200 },
  { name: 'me: Bearer token', method: 'GET', path: '/api/auth/me', headers: { authorization: 'Bearer {session:a}' }, expect: 200 },
  { name: 'me: unknown Bearer token', method: 'GET', path: '/api/auth/me', headers: { authorization: 'Bearer abcdefabcdefabcdefabcdefabcdef' }, expect: 401 },
  { name: 'gate: signed in, not an admin', method: 'GET', path: '/api/auth/gate', as: 'a', expect: 200 },
  { name: 'gate: no session', method: 'GET', path: '/api/auth/gate', expect: 401 },

  // password login
  { name: 'login: wrong password', method: 'POST', path: '/api/auth/login', body: { email: A, password: 'Wrong-Horse-99' }, expect: 401 },
  { name: 'login: unknown email', method: 'POST', path: '/api/auth/login', body: { email: 'nobody@auth.test', password: PW }, expect: 401 },
  { name: 'login: no email', method: 'POST', path: '/api/auth/login', body: {}, expect: 401 },
  { name: 'login: owner A', method: 'POST', path: '/api/auth/login', as: 'a2', body: { email: A, password: PW }, expect: 200 },
  { name: 'login: per-email limit', method: 'POST', path: '/api/auth/login', body: { email: 'lim@auth.test', password: PW }, repeat: 11, mask: LIMIT },

  // e-mailed link and 6-digit code
  { name: 'link: invalid email', method: 'POST', path: '/api/auth/link', body: { email: 'a@b' }, expect: 400 },
  { name: 'link: B (no account yet, open sign-up)', method: 'POST', path: '/api/auth/link', body: { email: B }, expect: 200 },
  { name: 'link: the mail to B', mail: B },
  { name: 'signin: bad link', method: 'POST', path: '/api/auth/signin', body: { token: 'not-a-real-link-token-0000000000' }, expect: 401 },
  { name: 'signin: null body', method: 'POST', path: '/api/auth/signin', raw: 'null', headers: J, expect: 500 },
  { name: 'signin: B by link (account created)', method: 'POST', path: '/api/auth/signin', as: 'b', body: { token: `{mail:signin:${B}}`, name: 'Bee' }, expect: 200 },
  { name: 'signin: the same link twice', method: 'POST', path: '/api/auth/signin', body: { token: `{mail:signin:${B}}` }, expect: 401 },
  { name: 'code: invalid email', method: 'POST', path: '/api/auth/code', body: { email: 'x', code: '123456' }, expect: 400 },
  { name: 'code: no code asked for', method: 'POST', path: '/api/auth/code', body: { email: 'never@auth.test', code: '123456' }, expect: 401 },
  { name: 'link: code1', method: 'POST', path: '/api/auth/link', body: { email: 'code1@auth.test' }, expect: 200 },
  { name: 'code: wrong code', method: 'POST', path: '/api/auth/code', body: { email: 'code1@auth.test', code: 'nope' }, expect: 401 },
  { name: 'code: right code (account created)', method: 'POST', path: '/api/auth/code', as: 'k', body: { email: 'code1@auth.test', code: ' {mail:code:code1@auth.test} ', name: 'Kay' }, expect: 200 },
  { name: 'code: used code', method: 'POST', path: '/api/auth/code', body: { email: 'code1@auth.test', code: '{mail:code:code1@auth.test}' }, expect: 401 },
  { name: 'link: code2', method: 'POST', path: '/api/auth/link', body: { email: 'code2@auth.test' }, expect: 200 },
  { name: 'code: five wrong tries', method: 'POST', path: '/api/auth/code', body: { email: 'code2@auth.test', code: 'nope' }, repeat: 5 },
  { name: 'code: right code after five tries', method: 'POST', path: '/api/auth/code', body: { email: 'code2@auth.test', code: '{mail:code:code2@auth.test}' }, expect: 401 },

  // password reset
  { name: 'reset: invalid email', method: 'POST', path: '/api/auth/password/reset', body: { email: '' }, expect: 400 },
  { name: 'reset: unknown email (same answer)', method: 'POST', path: '/api/auth/password/reset', body: { email: 'ghost@auth.test' }, expect: 200 },
  { name: 'reset: A', method: 'POST', path: '/api/auth/password/reset', body: { email: A }, expect: 200 },
  { name: 'reset: the mail to A', mail: A },
  { name: 'set: weak password', method: 'POST', path: '/api/auth/password/set', body: { token: `{mail:reset:${A}}`, password: 'weak' }, expect: 400 },
  { name: 'set: bad token', method: 'POST', path: '/api/auth/password/set', body: { token: 'nope', password: PW2 }, expect: 401 },
  { name: 'set: new password', method: 'POST', path: '/api/auth/password/set', as: 'a3', body: { token: `{mail:reset:${A}}`, password: PW2 }, expect: 200 },
  { name: 'set: the same link twice', method: 'POST', path: '/api/auth/password/set', body: { token: `{mail:reset:${A}}`, password: PW2 }, expect: 401 },
  { name: 'me: the older sessions of A ended', method: 'GET', path: '/api/auth/me', as: 'a', expect: 401 },
  { name: 'login: the old password', method: 'POST', path: '/api/auth/login', body: { email: A, password: PW }, expect: 401 },

  // organisations
  { name: 'orgs: no name', method: 'POST', path: '/api/orgs', as: 'a3', body: { name: '' }, expect: 400 },
  { name: 'orgs: null body', method: 'POST', path: '/api/orgs', as: 'a3', raw: 'null', headers: J, expect: 500 },
  { name: 'orgs: create', method: 'POST', path: '/api/orgs', as: 'a3', body: { name: '  Second Org A  ' }, expect: 200 },
  { name: 'orgs: signed out', method: 'POST', path: '/api/orgs', body: { name: 'Z' }, expect: 401 },
  { name: 'me: two organisations', method: 'GET', path: '/api/auth/me', as: 'a3', expect: 200 },

  // invites
  { name: 'invite: B as editor', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'a3', body: { email: B }, expect: 200 },
  { name: 'invite: the mail to B', mail: B },
  { name: 'invite: X as viewer', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'a3', body: { email: X, role: 'viewer' }, expect: 200 },
  { name: 'invite: bad role', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'a3', body: { email: X, role: 'boss' }, expect: 400 },
  { name: 'invite: null role', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'a3', body: { email: X, role: null }, expect: 400 },
  { name: 'invite: bad email', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'a3', body: { email: 'x@y' }, expect: 400 },
  { name: 'invite: another organisation', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'c', body: { email: X }, expect: 404 },
  { name: 'invite: no such organisation', method: 'POST', path: '/api/orgs/999999/invites', as: 'a3', body: { email: X }, expect: 404 },
  { name: 'invite: organisation id not a number', method: 'POST', path: '/api/orgs/abc/invites', as: 'a3', body: { email: X }, expect: 404 },
  { name: 'invites: pending list', method: 'GET', path: `/api/orgs/${ORG}/invites`, as: 'a3', expect: 200 },
  { name: 'invites: another organisation', method: 'GET', path: `/api/orgs/${ORG}/invites`, as: 'c', expect: 404 },
  { name: 'accept: bad token', method: 'POST', path: '/api/invites/accept', as: 'b', body: { token: 'nope' }, expect: 404 },
  { name: 'accept: sent to someone else', method: 'POST', path: '/api/invites/accept', as: 'c', body: { token: `{mail:invite:${B}}` }, expect: 403 },
  { name: 'accept: B joins', method: 'POST', path: '/api/invites/accept', as: 'b', body: { token: `{mail:invite:${B}}` }, expect: 200 },
  { name: 'accept: the same invite twice', method: 'POST', path: '/api/invites/accept', as: 'b', body: { token: `{mail:invite:${B}}` }, expect: 404 },
  { name: 'accept: signed out', method: 'POST', path: '/api/invites/accept', body: { token: 'x' }, expect: 401 },
  { name: 'resend: X again', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'a3', body: { email: X }, expect: 200 },
  { name: 'resend: the mail to X', mail: X },
  { name: 'resend: already accepted', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'a3', body: { email: B }, expect: 409 },
  { name: 'resend: no pending invite', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'a3', body: { email: 'nobody@auth.test' }, expect: 404 },
  { name: 'resend: bad email', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'a3', body: { email: 'bad' }, expect: 400 },
  { name: 'resend: null body', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'a3', raw: 'null', headers: J, expect: 400 },
  { name: 'resend: not an owner', method: 'POST', path: `/api/orgs/${ORG}/invites/resend`, as: 'b', body: { email: X }, expect: 403 },
  { name: 'invite: not an owner', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'b', body: { email: X }, expect: 403 },

  // members and roles
  { name: 'members: list', method: 'GET', path: `/api/orgs/${ORG}/members`, as: 'a3', expect: 200 },
  { name: 'members: another organisation', method: 'GET', path: `/api/orgs/${ORG}/members`, as: 'c', expect: 404 },
  { name: 'role: not an owner', method: 'PUT', path: `/api/orgs/${ORG}/members/${BID}`, as: 'b', body: { role: 'owner' }, expect: 403 },
  { name: 'role: bad role', method: 'PUT', path: `/api/orgs/${ORG}/members/${BID}`, as: 'a3', body: { role: 'boss' }, expect: 400 },
  { name: 'role: not a member', method: 'PUT', path: `/api/orgs/${ORG}/members/nobody-1`, as: 'a3', body: { role: 'viewer' }, expect: 404 },
  { name: 'role: the last owner', method: 'PUT', path: `/api/orgs/${ORG}/members/{uid:${A}}`, as: 'a3', body: { role: 'editor' }, expect: 409 },
  { name: 'signoff: an editor may not', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'b', body: { subject: 'CR-1' }, expect: 403 },
  { name: 'role: B to approver', method: 'PUT', path: `/api/orgs/${ORG}/members/${BID}`, as: 'a3', body: { role: 'approver' }, expect: 200 },

  // sign-off (FEAT-20)
  { name: 'signoff: nothing named', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'b', body: { subject: '  ' }, expect: 400 },
  { name: 'signoff: null body', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'b', raw: 'null', headers: J, expect: 500 },
  { name: 'signoff: approver', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'b', body: { subject: ' CR-1 ', project: 'P1', version: 3, message: '', ref: 'cr-1' }, expect: 200 },
  { name: 'signoff: the same ref again (no new row)', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'b', body: { subject: 'CR-1', ref: 'cr-1' }, expect: 200 },
  { name: 'signoff: owner, no ref', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'a3', body: { subject: 'Merge' }, expect: 200 },
  { name: 'signoff: another organisation', method: 'POST', path: `/api/orgs/${ORG}/signoff`, as: 'c', body: { subject: 'x' }, expect: 404 },
  { name: 'role: B to owner', method: 'PUT', path: `/api/orgs/${ORG}/members/${BID}`, as: 'a3', body: { role: 'owner' }, expect: 200 },
  { name: 'role: A to editor (B is an owner too)', method: 'PUT', path: `/api/orgs/${ORG}/members/{uid:${A}}`, as: 'b', body: { role: 'editor' }, expect: 200 },
  { name: 'role: A back to owner', method: 'PUT', path: `/api/orgs/${ORG}/members/{uid:${A}}`, as: 'b', body: { role: 'owner' }, expect: 200 },

  // deactivate / reactivate (G43)
  { name: 'deactivate: yourself', method: 'POST', path: `/api/orgs/${ORG}/members/{uid:${A}}/deactivate`, as: 'a3', expect: 409 },
  { name: 'deactivate: id too long', method: 'POST', path: `/api/orgs/${ORG}/members/${'x'.repeat(81)}/deactivate`, as: 'a3', expect: 400 },
  { name: 'deactivate: not a member', method: 'POST', path: `/api/orgs/${ORG}/members/nobody-1/deactivate`, as: 'a3', expect: 404 },
  { name: 'deactivate: another organisation', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/deactivate`, as: 'c', expect: 404 },
  { name: 'deactivate: B (an owner, A still signs in)', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/deactivate`, as: 'a3', expect: 200 },
  { name: 'me: B signed out by the deactivation', method: 'GET', path: '/api/auth/me', as: 'b', expect: 401 },
  { name: 'link: B again', method: 'POST', path: '/api/auth/link', body: { email: B }, expect: 200 },
  { name: 'code: B is deactivated', method: 'POST', path: '/api/auth/code', body: { email: B, code: `{mail:code:${B}}` }, expect: 403 },
  { name: 'deactivate: B twice (the last owner who signs in stays)', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/deactivate`, as: 'a3', expect: 409 },
  { name: 'role: B to viewer', method: 'PUT', path: `/api/orgs/${ORG}/members/${BID}`, as: 'a3', body: { role: 'viewer' }, expect: 200 },
  { name: 'deactivate: B again as a viewer', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/deactivate`, as: 'a3', expect: 200 },
  { name: 'reactivate: another organisation', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/reactivate`, as: 'c', expect: 404 },
  { name: 'reactivate: B', method: 'POST', path: `/api/orgs/${ORG}/members/${BID}/reactivate`, as: 'a3', expect: 200 },
  { name: 'members: after the changes', method: 'GET', path: `/api/orgs/${ORG}/members`, as: 'a3', expect: 200 },
  { name: 'audit trail of the slice', query: 'SELECT a.name AS org, l."user", l.action, l.project, l.version, l.subject, l.result, l.message, l.detail, l.ref, l.at FROM audit_log l JOIN accounts a ON a.id = l.account_id ORDER BY l.id' },
  { name: 'usage counted for the signed-in routes', query: "SELECT a.name AS org, u.kind, u.count FROM usage_daily u JOIN accounts a ON a.id = u.account_id ORDER BY a.name, u.kind" },

  // Google (no credentials in the gate: the not-configured answers, the state cookie is never set)
  { name: 'google start: not configured', method: 'GET', path: '/api/auth/google/start', expect: 501 },
  { name: 'google callback: the visitor cancelled', method: 'GET', path: '/api/auth/google/callback?error=access_denied&state=s', expect: 302 },
  { name: 'google callback: not configured', method: 'GET', path: '/api/auth/google/callback?state=s&code=c', headers: { cookie: 'sm_gstate=s' }, expect: 302 },
  { name: 'google callback: secure behind https', method: 'GET', path: '/api/auth/google/callback', headers: { 'x-forwarded-proto': 'https' }, expect: 302 },

  // sign-out
  { name: 'signout: A', method: 'POST', path: '/api/auth/signout', as: 'a2', expect: 200 },
  { name: 'me: after sign-out', method: 'GET', path: '/api/auth/me', as: 'a2', expect: 401 },
  { name: 'signout: no session', method: 'POST', path: '/api/auth/signout', expect: 200 },
  { name: 'signout: secure behind https', method: 'POST', path: '/api/auth/signout', headers: { 'x-forwarded-proto': 'https' }, expect: 200 },
];
