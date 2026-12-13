// EXT-009 shared People & Access route shapes (server/sharedAccess.mjs vs engine-rs/crates/solvarium-server/src/shared_access.rs):
// list, parts, add with a server-made passcode, change (access, projects, hidden parts, disable), new passcode, remove, the
// log lines, and every refusal (signed out 401, non-owner 403, bad input 400, unknown person 404, last admin 409). Passcodes
// are masked here; that one signs in, and that no answer or log line repeats it, is checked by scripts/test-shared-access.mjs.
const PW = 'Correct-Horse-16';
const ORG = '{org:Shared16 Org}';
const ED = '{uid:editor16@sa.test}';
const OW = '{uid:owner16@sa.test}';
const NEW = '{uid:new16@sa.test}';
const u = (p) => `/api/admin/users${p}`;
const q = `?org=${ORG}`;

export default [
  { name: 'shared owner signup', method: 'POST', path: '/api/auth/signup', as: 'so', body: { email: 'owner16@sa.test', password: PW, orgName: 'Shared16 Org', name: 'Owner' }, expect: 200 },
  { name: 'shared editor signup', method: 'POST', path: '/api/auth/signup', as: 'se', body: { email: 'editor16@sa.test', password: PW, orgName: 'Editor16 Org', name: 'Editor' }, expect: 200 },
  { name: 'shared viewer signup', method: 'POST', path: '/api/auth/signup', as: 'sv', body: { email: 'viewer16@sa.test', password: PW, orgName: 'Viewer16 Org', name: 'Viewer' }, expect: 200 },
  { name: 'shared invite editor', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'so', body: { email: 'editor16@sa.test', role: 'editor' }, expect: 200 },
  { name: 'shared editor accepts', method: 'POST', path: '/api/invites/accept', as: 'se', body: { token: '{mail:invite:editor16@sa.test}' }, expect: 200 },
  { name: 'users signed out', method: 'GET', path: u(q), expect: 401 },
  { name: 'users no org', method: 'GET', path: u(''), as: 'so', expect: 400 },
  { name: 'users editor refused', method: 'GET', path: u(q), as: 'se', expect: 403 },
  { name: 'users list, owner', method: 'GET', path: u(q), as: 'so', expect: 200 },
  { name: 'parts, owner', method: 'GET', path: `/api/admin/parts${q}`, as: 'so', expect: 200 },
  { name: 'parts, editor refused', method: 'GET', path: `/api/admin/parts${q}`, as: 'se', expect: 403 },
  { name: 'add, editor refused', method: 'POST', path: u(q), as: 'se', body: { emails: ['x16@sa.test'], access: 'member' }, expect: 403 },
  { name: 'add, bad access', method: 'POST', path: u(q), as: 'so', body: { emails: ['x16@sa.test'], access: 'boss' }, expect: 400 },
  { name: 'add, no e-mail', method: 'POST', path: u(q), as: 'so', body: { emails: [], access: 'member' }, expect: 400 },
  { name: 'add, bad e-mail', method: 'POST', path: u(q), as: 'so', body: { emails: ['nope@x'], access: 'member' }, expect: 400 },
  { name: 'add, unknown preset', method: 'POST', path: u(q), as: 'so', body: { emails: ['x16@sa.test'], preset: 'boss' }, expect: 400 },
  { name: 'add, unknown hidden part', method: 'POST', path: u(q), as: 'so', body: { emails: ['x16@sa.test'], hidden: ['nope'] }, expect: 400 },
  { name: 'add, bad project id', method: 'POST', path: u(q), as: 'so', body: { emails: ['x16@sa.test'], projects: ['a b'] }, expect: 400 },
  { name: 'add a new person (passcode once)', method: 'POST', path: u(q), as: 'so', body: { id: 'new16', name: ' New Person ', emails: [' New16@sa.test '], preset: 'read-only', projects: ['p-1', 'p-2'] }, expect: 200, },
  { name: 'add the same person again', method: 'POST', path: u(q), as: 'so', body: { emails: ['new16@sa.test'], access: 'member' }, expect: 409 },
  { name: 'add an existing account (no passcode)', method: 'POST', path: u(q), as: 'so', body: { emails: ['viewer16@sa.test'], access: 'top' }, expect: 200 },
  { name: 'change editor to member with hidden parts', method: 'PATCH', path: u(`/${ED}${q}`), as: 'so', body: { name: 'Ed', emails: ['editor16@sa.test'], access: 'member', projects: ['p-9'], hidden: ['risk', 'risk@p-9', 'ai@p-9'] }, expect: 200 },
  { name: 'change projects (grant p-3, revoke p-2)', method: 'PATCH', path: u(`/${NEW}${q}`), as: 'so', body: { projects: ['p-1', 'p-3'] }, expect: 200 },
  { name: 'change the sign-in e-mail refused', method: 'PATCH', path: u(`/${ED}${q}`), as: 'so', body: { emails: ['other16@sa.test'] }, expect: 400 },
  { name: 'change disabled not a boolean', method: 'PATCH', path: u(`/${ED}${q}`), as: 'so', body: { disabled: 'yes' }, expect: 400 },
  { name: 'change unknown person', method: 'PATCH', path: u(`/no-such-user${q}`), as: 'so', body: { name: 'x' }, expect: 404 },
  { name: 'change, editor refused', method: 'PATCH', path: u(`/${NEW}${q}`), as: 'se', body: { name: 'x' }, expect: 403 },
  { name: 'demote the last admin refused', method: 'PATCH', path: u(`/${OW}${q}`), as: 'so', body: { access: 'top' }, expect: 409 },
  { name: 'disable the last admin refused', method: 'PATCH', path: u(`/${OW}${q}`), as: 'so', body: { disabled: true }, expect: 409 },
  { name: 'disable the new person', method: 'PATCH', path: u(`/${NEW}${q}`), as: 'so', body: { disabled: true }, expect: 200 },
  { name: 'enable the new person', method: 'PATCH', path: u(`/${NEW}${q}`), as: 'so', body: { disabled: false }, expect: 200 },
  { name: 'new passcode (once)', method: 'POST', path: u(`/${NEW}/reset${q}`), as: 'so', expect: 200, },
  { name: 'new passcode, editor refused', method: 'POST', path: u(`/${NEW}/reset${q}`), as: 'se', expect: 403 },
  { name: 'new passcode, unknown person', method: 'POST', path: u(`/no-such-user/reset${q}`), as: 'so', expect: 404 },
  { name: 'new passcode for a person of another organisation refused', method: 'POST', path: u(`/{uid:viewer16@sa.test}/reset${q}`), as: 'so', expect: 403 },
  { name: 'log lines of one person (one event per request: the order is fixed)', method: 'GET', path: `/api/admin/log${q}&who=viewer16@sa.test&limit=50`, as: 'so', expect: 200 },
  { name: 'log, editor refused', method: 'GET', path: `/api/admin/log${q}`, as: 'se', expect: 403 },
  { name: 'remove yourself refused', method: 'DELETE', path: u(`/${OW}${q}`), as: 'so', expect: 409 },
  { name: 'remove, editor refused', method: 'DELETE', path: u(`/${NEW}${q}`), as: 'se', expect: 403 },
  { name: 'remove the new person', method: 'DELETE', path: u(`/${NEW}${q}`), as: 'so', expect: 200 },
  { name: 'remove an unknown person', method: 'DELETE', path: u(`/no-such-user${q}`), as: 'so', expect: 404 },
];
