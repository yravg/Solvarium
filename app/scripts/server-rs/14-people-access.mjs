// F205 People & Access (server/peopleAccess.mjs vs engine-rs/crates/solvarium-server/src/people.rs): who manages access, the
// people list, per-member AI access and its gate on /api/ai/chat, the access log (sign-ins, failed sign-ins, invites, roles,
// grants, AI changes) and its export refusals. The server-admin read of the whole log runs in its own pair.
const PW = 'Correct-Horse-14';
const ORG = '{org:People Org}';
const ED = '{uid:editor14@pa.test}';
const VW = '{uid:viewer14@pa.test}';

export const pairs = [{
  label: 'F205: a server admin reads the whole access log and manages any organisation',
  env: { SCHEDMATE_ADMIN_EMAILS: 'admin14@pa.test' },
  steps: [
    { name: 'admin signup', method: 'POST', path: '/api/auth/signup', as: 'pa', body: { email: 'admin14@pa.test', password: PW, orgName: 'Admin14 Org', name: 'Admin' }, expect: 200 },
    { name: 'owner signup', method: 'POST', path: '/api/auth/signup', as: 'po', body: { email: 'owner14b@pa.test', password: PW, orgName: 'Other14 Org', name: 'Owner' }, expect: 200 },
    { name: 'a failed sign-in of an unknown e-mail', method: 'POST', path: '/api/auth/login', body: { email: 'ghost14@pa.test', password: 'nope-nope-nope' }, expect: 401 },
    { name: 'admin reads the whole log', method: 'GET', path: '/api/admin/access-log', as: 'pa', expect: 200, mask: ['id', 'at'] },
    { name: 'owner needs ?org', method: 'GET', path: '/api/admin/access-log', as: 'po', expect: 400 },
    { name: 'admin lists another organisation', method: 'GET', path: '/api/admin/people?org={org:Other14 Org}', as: 'pa', expect: 200 },
    { name: 'admin, unknown organisation', method: 'GET', path: '/api/admin/people?org=999999', as: 'pa', expect: 404 },
    { name: 'admin cannot remove the last owner', method: 'DELETE', path: '/api/admin/people/{uid:owner14b@pa.test}?org={org:Other14 Org}', as: 'pa', expect: 409 },
  ],
}];

export default [
  { name: 'people owner signup', method: 'POST', path: '/api/auth/signup', as: 'pw', body: { email: 'owner14@pa.test', password: PW, orgName: 'People Org', name: 'Owner' }, expect: 200 },
  { name: 'people editor signup', method: 'POST', path: '/api/auth/signup', as: 'pe', body: { email: 'editor14@pa.test', password: PW, orgName: 'Editor14 Org', name: 'Editor' }, expect: 200 },
  { name: 'people viewer signup', method: 'POST', path: '/api/auth/signup', as: 'pv', body: { email: 'viewer14@pa.test', password: PW, orgName: 'Viewer14 Org', name: 'Viewer' }, expect: 200 },
  { name: 'people invite editor (logged)', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'pw', body: { email: 'editor14@pa.test', role: 'editor' }, expect: 200 },
  { name: 'people invite viewer (logged)', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'pw', body: { email: 'viewer14@pa.test', role: 'viewer' }, expect: 200 },
  { name: 'people editor accepts', method: 'POST', path: '/api/invites/accept', as: 'pe', body: { token: '{mail:invite:editor14@pa.test}' }, expect: 200 },
  { name: 'people viewer accepts', method: 'POST', path: '/api/invites/accept', as: 'pv', body: { token: '{mail:invite:viewer14@pa.test}' }, expect: 200 },
  { name: 'people signed out', method: 'GET', path: `/api/admin/people?org=${ORG}`, expect: 401 },
  { name: 'people no org', method: 'GET', path: '/api/admin/people', as: 'pw', expect: 400 },
  { name: 'people bad org', method: 'GET', path: '/api/admin/people?org=abc', as: 'pw', expect: 400 },
  { name: 'people editor is refused', method: 'GET', path: `/api/admin/people?org=${ORG}`, as: 'pe', expect: 403 },
  { name: 'people list, owner', method: 'GET', path: `/api/admin/people?org=${ORG}`, as: 'pw', expect: 200 },
  { name: 'people ai: viewer cannot get chat', method: 'PUT', path: `/api/admin/people/${VW}/ai?org=${ORG}`, as: 'pw', body: { chat: true }, expect: 422 },
  { name: 'people ai: bad body', method: 'PUT', path: `/api/admin/people/${ED}/ai?org=${ORG}`, as: 'pw', body: { chat: 'yes' }, expect: 400 },
  { name: 'people ai: unknown provider', method: 'PUT', path: `/api/admin/people/${ED}/ai?org=${ORG}`, as: 'pw', body: { chat: true, providers: ['anthropic'] }, expect: 400 },
  { name: 'people ai: editor cannot change', method: 'PUT', path: `/api/admin/people/${ED}/ai?org=${ORG}`, as: 'pe', body: { chat: true }, expect: 403 },
  { name: 'people ai: not a member', method: 'PUT', path: `/api/admin/people/no-such-user/ai?org=${ORG}`, as: 'pw', body: { chat: true }, expect: 404 },
  { name: 'people ai: editor limited to claude', method: 'PUT', path: `/api/admin/people/${ED}/ai?org=${ORG}`, as: 'pw', body: { chat: true, providers: ['openai', 'claude'] }, expect: 200 },
  { name: 'people gate: editor on another provider', method: 'POST', path: `/api/ai/chat?org=${ORG}`, as: 'pe', body: { id: 'deepseek', messages: [{ role: 'user', content: 'hi' }] }, expect: 403 },
  { name: 'people gate: viewer keeps ai_role_denied', method: 'POST', path: `/api/ai/chat?org=${ORG}`, as: 'pv', body: { messages: [{ role: 'user', content: 'hi' }] }, expect: 403 },
  { name: 'people ai: editor chat off', method: 'PUT', path: `/api/admin/people/${ED}/ai?org=${ORG}`, as: 'pw', body: { chat: false }, expect: 200 },
  { name: 'people gate: editor chat off', method: 'POST', path: `/api/ai/chat?org=${ORG}`, as: 'pe', body: { id: 'claude', messages: [{ role: 'user', content: 'hi' }] }, expect: 403 },
  { name: 'people role change (logged)', method: 'PUT', path: `/api/orgs/${ORG}/members/${VW}`, as: 'pw', body: { role: 'approver' }, expect: 200 },
  { name: 'people grant (logged)', method: 'PUT', path: `/api/orgs/${ORG}/projects/p14/access/${ED}`, as: 'pw', expect: 404 },
  { name: 'people failed sign-in of a member (logged)', method: 'POST', path: '/api/auth/login', body: { email: 'editor14@pa.test', password: 'wrong-wrong-wrong' }, expect: 401 },
  { name: 'people sign-in of a member (logged)', method: 'POST', path: '/api/auth/login', body: { email: 'editor14@pa.test', password: PW }, expect: 200 },
  { name: 'people remove: editor refused', method: 'DELETE', path: `/api/admin/people/${VW}?org=${ORG}`, as: 'pe', expect: 403 },
  { name: 'people remove: yourself', method: 'DELETE', path: `/api/admin/people/{uid:owner14@pa.test}?org=${ORG}`, as: 'pw', expect: 409 },
  { name: 'people remove: not a member', method: 'DELETE', path: `/api/admin/people/no-such-user?org=${ORG}`, as: 'pw', expect: 404 },
  { name: 'people remove: the approver (logged)', method: 'DELETE', path: `/api/admin/people/${VW}?org=${ORG}`, as: 'pw', expect: 200 },
  { name: 'people remove: the approver is gone', method: 'GET', path: `/api/admin/people?org=${ORG}`, as: 'pw', expect: 200 },
  { name: 'people log, owner', method: 'GET', path: `/api/admin/access-log?org=${ORG}`, as: 'pw', expect: 200, mask: ['id', 'at'] },
  { name: 'people log, failed sign-ins only', method: 'GET', path: `/api/admin/access-log?org=${ORG}&event=sign-in-failed`, as: 'pw', expect: 200, mask: ['id', 'at'] },
  { name: 'people log, bad event', method: 'GET', path: `/api/admin/access-log?org=${ORG}&event=hack`, as: 'pw', expect: 400 },
  { name: 'people log, editor refused', method: 'GET', path: `/api/admin/access-log?org=${ORG}`, as: 'pe', expect: 403 },
  // the export body carries random row ids (not a JSON answer, so not maskable): its content is checked by test-people-access.mjs
  { name: 'people export, bad format', method: 'GET', path: `/api/admin/access-log/export?org=${ORG}&format=xml`, as: 'pw', expect: 400 },
  { name: 'people export, editor refused', method: 'GET', path: `/api/admin/access-log/export?org=${ORG}`, as: 'pe', expect: 403 },
];
