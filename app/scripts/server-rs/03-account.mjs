// RS-SVC slice 3: account export and deletion (server/account.mjs), usage report and the ops usage JSON / CSV (server/usage.mjs),
// the audit trail (server/audit.mjs). Every ported route: the happy path and each refusal Node has. GET /ops (the HTML page) stays
// 501 in Rust until the `{ html }` reply lands, so no step asks for it here (SERVER_RS_STRICT=1 would count it).
// Records have no ported route on this branch: the export reads rows a `sql` step writes into both files.
const O = 'owner@account.test', E = 'editor@account.test', D = 'member-d@account.test', X = 'outsider@account.test', OPS = 'ops@account.test';
const PW = 'Correct-Horse-9';
const ORG = '{org:Acct Org}', EORG = '{org:Acct Org E}', DID = `{uid:${D}}`, EID = `{uid:${E}}`;
const audit = `/api/orgs/${ORG}/audit`;
const orgOf = (name) => `(SELECT id FROM accounts WHERE name = '${name}' ORDER BY id DESC LIMIT 1)`;
const uidOf = (email) => `(SELECT id FROM users WHERE email = '${email}')`;
const COUNTS = ['api-call'];

// read back by the other server on the first one's database file (test-server-rs.mjs, crossRead)
export const crossRead = [
  { name: 'audit trail of Acct Org', method: 'GET', path: audit, as: 'o3', expect: 200 },
  { name: 'ops usage summary', method: 'GET', path: '/api/ops/usage?period=week', as: 'ops', mask: COUNTS, expect: 200 },
];

export default [
  // accounts: owner O, editor E (owns Acct Org E), D signs in by link and has no organisation of its own, outsider X, operator
  { name: 'signup: owner O', method: 'POST', path: '/api/auth/signup', as: 'o3', body: { email: O, password: PW, orgName: 'Acct Org', name: 'Olive' }, expect: 200 },
  { name: 'signup: editor E', method: 'POST', path: '/api/auth/signup', as: 'e', body: { email: E, password: PW, orgName: 'Acct Org E' }, expect: 200 },
  { name: 'signup: outsider X', method: 'POST', path: '/api/auth/signup', as: 'x', body: { email: X, password: PW, orgName: 'Acct Org X' }, expect: 200 },
  { name: 'signup: operator', method: 'POST', path: '/api/auth/signup', as: 'ops', body: { email: OPS, password: PW, orgName: 'Ops Org' }, expect: 200 },
  { name: 'invite E', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o3', body: { email: E, role: 'editor' }, expect: 200 },
  { name: 'E accepts', method: 'POST', path: '/api/invites/accept', as: 'e', body: { token: `{mail:invite:${E}}` }, expect: 200 },
  { name: 'D asks for a link', method: 'POST', path: '/api/auth/link', body: { email: D }, expect: 200 },
  { name: 'D signs in by link', method: 'POST', path: '/api/auth/signin', as: 'd', body: { token: `{mail:signin:${D}}` }, expect: 200 },
  { name: 'invite D', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o3', body: { email: D, role: 'viewer' }, expect: 200 },
  { name: 'D accepts', method: 'POST', path: '/api/invites/accept', as: 'd', body: { token: `{mail:invite:${D}}` }, expect: 200 },

  // audit: POST one row
  { name: 'audit add: a full row', method: 'POST', path: audit, as: 'o3', body: { action: ' Import ', project: 'P1', version: 'v1', subject: 'plan.xer', result: 'ok-and-a-long-result', message: '', detail: { z: 1, a: { b: [2, 2.5, -0] }, 2: true, '01': 'x' }, clientAt: '2026-01-01T00:00:00.000Z', ref: 'r1' }, expect: 200 },
  { name: 'audit add: the same ref again is skipped', method: 'POST', path: audit, as: 'o3', body: { action: 'import', ref: 'r1' }, expect: 200 },
  { name: 'audit add: kind instead of action, detail an array, clientAt only', method: 'POST', path: audit, as: 'e', body: { kind: 'DCMA run #2', detail: [1, 2], clientAt: 5, result: 123456789012345, version: 7 }, expect: 200 },
  { name: 'audit add: action an object, odd characters, 60 long', method: 'POST', path: audit, as: 'd', body: { action: { a: 1 }, subject: 'é'.repeat(600) }, expect: 200 },
  { name: 'audit add: long action cut to 40', method: 'POST', path: audit, as: 'o3', body: { action: 'Ünïcode  action:with.dots_and-' + 'x'.repeat(60), ref: 'y'.repeat(100), detail: { clientAt: 'old', k: 1 }, clientAt: 'new' }, expect: 200 },
  { name: 'audit add: no action', method: 'POST', path: audit, as: 'o3', body: { project: 'P1' }, expect: 400 },
  { name: 'audit add: blank action', method: 'POST', path: audit, as: 'o3', body: { action: '  ', kind: 'k' }, expect: 400 },
  { name: 'audit add: action 0 falls to kind', method: 'POST', path: audit, as: 'o3', body: { action: 0, kind: 'save' }, expect: 200 },
  { name: 'audit add: a number body', method: 'POST', path: audit, as: 'o3', raw: '5', headers: { 'content-type': 'application/json' }, expect: 400 },
  { name: 'audit add: empty body', method: 'POST', path: audit, as: 'o3', expect: 400 },
  { name: 'audit add: null body', method: 'POST', path: audit, as: 'o3', raw: 'null', headers: { 'content-type': 'application/json' }, expect: 500 },
  { name: 'audit add: a sign-off row', method: 'POST', path: audit, as: 'o3', body: { action: ' SignOff ' }, expect: 403 },
  { name: 'audit add: detail too large', method: 'POST', path: audit, as: 'o3', body: { action: 'other', detail: { s: 'x'.repeat(16000) } }, expect: 413 },
  { name: 'audit add: outsider', method: 'POST', path: audit, as: 'x', body: { action: 'import' }, expect: 404 },
  { name: 'audit add: no such organisation', method: 'POST', path: '/api/orgs/abc/audit', as: 'o3', body: { action: 'import' }, expect: 404 },
  { name: 'audit add: signed out', method: 'POST', path: audit, body: { action: 'import' }, expect: 401 },

  // audit: POST rows
  { name: 'audit rows: three stored, one skipped', method: 'POST', path: audit, as: 'o3', body: { rows: [{ action: 'parity' }, { action: 'other', ref: 'r1' }, { kind: 'montecarlo', detail: { n: 1000 } }, { action: 'export', project: 'P2' }] }, expect: 200 },
  { name: 'audit rows: a bad row stops the batch, earlier rows stay', method: 'POST', path: audit, as: 'o3', body: { rows: [{ action: 'accept', ref: 'r9' }, null, { action: 'open' }] }, expect: 400 },
  { name: 'audit rows: a sign-off anywhere refuses all', method: 'POST', path: audit, as: 'o3', body: { rows: [{ action: 'open' }, { kind: 'signoff' }] }, expect: 403 },
  { name: 'audit rows: over 500', method: 'POST', path: audit, as: 'o3', body: { rows: Array.from({ length: 501 }, () => ({ action: 'open' })) }, expect: 413 },
  { name: 'audit rows: empty list', method: 'POST', path: audit, as: 'o3', body: { rows: [] }, expect: 200 },
  { name: 'audit rows: rows not a list is one row', method: 'POST', path: audit, as: 'o3', body: { rows: 'x', action: 'delete' }, expect: 200 },

  // audit: GET
  { name: 'audit list: all', method: 'GET', path: audit, as: 'o3', expect: 200 },
  { name: 'audit list: a viewer reads it', method: 'GET', path: audit, as: 'd', expect: 200 },
  { name: 'audit list: limit 2', method: 'GET', path: audit + '?limit=2', as: 'o3', expect: 200 },
  { name: 'audit list: limit not a number', method: 'GET', path: audit + '?limit=abc', as: 'o3', expect: 200 },
  { name: 'audit list: limit below 1', method: 'GET', path: audit + '?limit=-5', as: 'o3', expect: 200 },
  { name: 'audit list: limit 3abc', method: 'GET', path: audit + '?limit=%203abc', as: 'o3', expect: 200 },
  { name: 'audit list: action', method: 'GET', path: audit + '?action=import', as: 'o3', expect: 200 },
  { name: 'audit list: project', method: 'GET', path: audit + '?project=P2', as: 'o3', expect: 200 },
  { name: 'audit list: since', method: 'GET', path: audit + '?since=3&limit=4', as: 'o3', expect: 200 },
  { name: 'audit list: since not a number', method: 'GET', path: audit + '?since=abc', as: 'o3', expect: 200 },
  { name: 'audit list: outsider', method: 'GET', path: audit, as: 'x', expect: 404 },
  { name: 'audit list: signed out', method: 'GET', path: audit, expect: 401 },

  // usage
  { name: 'usage report: a schedule run', method: 'POST', path: `/api/orgs/${ORG}/usage`, as: 'e', body: { kind: 'schedule-run' }, expect: 200 },
  { name: 'usage report: another kind', method: 'POST', path: `/api/orgs/${ORG}/usage`, as: 'e', body: { kind: 'api-call' }, expect: 400 },
  { name: 'usage report: no kind', method: 'POST', path: `/api/orgs/${ORG}/usage`, as: 'e', body: {}, expect: 400 },
  { name: 'usage report: null body', method: 'POST', path: `/api/orgs/${ORG}/usage`, as: 'e', raw: 'null', headers: { 'content-type': 'application/json' }, expect: 500 },
  { name: 'usage report: outsider', method: 'POST', path: `/api/orgs/${ORG}/usage`, as: 'x', body: { kind: 'schedule-run' }, expect: 404 },
  { name: 'usage report: signed out', method: 'POST', path: `/api/orgs/${ORG}/usage`, body: { kind: 'schedule-run' }, expect: 401 },
  { name: 'ops usage: not an operator', method: 'GET', path: '/api/ops/usage', as: 'o3', expect: 404 },
  { name: 'ops usage: signed out', method: 'GET', path: '/api/ops/usage', expect: 401 },
  { name: 'ops usage: day', method: 'GET', path: '/api/ops/usage', as: 'ops', expect: 200 },
  { name: 'ops usage: week', method: 'GET', path: '/api/ops/usage?period=week', as: 'ops', expect: 200 },
  { name: 'ops usage: month ending on a date', method: 'GET', path: '/api/ops/usage?period=month&date=2026-03-05', as: 'ops', expect: 200 },
  { name: 'ops usage: unknown period is day', method: 'GET', path: '/api/ops/usage?period=year', as: 'ops', expect: 200 },
  { name: 'ops usage: 30 February rolls over', method: 'GET', path: '/api/ops/usage?date=2026-02-30&period=week', as: 'ops', expect: 200 },
  { name: 'ops usage: not a date is today', method: 'GET', path: '/api/ops/usage?date=soon', as: 'ops', expect: 200 },
  { name: 'ops usage: month 13 throws', method: 'GET', path: '/api/ops/usage?date=2026-13-01', as: 'ops', expect: 500 },
  { name: 'ops usage: an Object.prototype period throws', method: 'GET', path: '/api/ops/usage?period=constructor', as: 'ops', expect: 500 },
  { name: 'ops csv: not an operator', method: 'GET', path: '/api/ops/usage.csv', as: 'e', expect: 404 },
  { name: 'ops csv: week', method: 'GET', path: '/api/ops/usage.csv?period=week', as: 'ops', expect: 200 },
  { name: 'ops csv: a tenant name to quote', method: 'POST', path: '/api/orgs', as: 'ops', body: { name: 'Quote "me", please' }, expect: 200 },
  { name: 'ops csv: day', method: 'GET', path: '/api/ops/usage.csv', as: 'ops', expect: 200 },

  // export: records written straight into both files (records routes are another slice), a session that is left out
  {
    name: 'records for the export',
    sql: `INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES
      (${orgOf('Acct Org')}, 'project', 'p 1/é', NULL, '{"b":1,"a":[1,2.50,{"2":0,"x":"\\u00e9\\/"}],"1":null,"b":3}', ${uidOf(D)}, '2026-11-01T00:00:00.000Z'),
      (${orgOf('Acct Org')}, 'version', 'v1', 'p 1/é', '{}', ${uidOf(O)}, '2026-11-02T00:00:00.000Z'),
      (${orgOf('Acct Org')}, 'session', 's1', 'p 1/é', '{"chat":"private"}', ${uidOf(O)}, '2026-11-03T00:00:00.000Z');`,
  },
  { name: 'export: owner', method: 'GET', path: `/api/orgs/${ORG}/export`, as: 'o3', expect: 200 },
  { name: 'export: a viewer may export', method: 'GET', path: `/api/orgs/${ORG}/export`, as: 'd', expect: 200 },
  { name: 'export: outsider', method: 'GET', path: `/api/orgs/${ORG}/export`, as: 'x', expect: 404 },
  { name: 'export: no such organisation', method: 'GET', path: '/api/orgs/zzz/export', as: 'o3', expect: 404 },
  { name: 'export: signed out', method: 'GET', path: `/api/orgs/${ORG}/export`, expect: 401 },

  // delete a member's account
  { name: 'delete: outsider', method: 'DELETE', path: `/api/orgs/${ORG}/members/${DID}`, as: 'x', expect: 404 },
  { name: 'delete: an editor may not', method: 'DELETE', path: `/api/orgs/${ORG}/members/${DID}`, as: 'e', expect: 403 },
  { name: 'delete: not yourself', method: 'DELETE', path: `/api/orgs/${ORG}/members/{uid:${O}}`, as: 'o3', expect: 409 },
  { name: 'delete: not a member', method: 'DELETE', path: `/api/orgs/${ORG}/members/{uid:${X}}`, as: 'o3', expect: 404 },
  { name: 'delete: no such user', method: 'DELETE', path: `/api/orgs/${ORG}/members/nobody`, as: 'o3', expect: 404 },
  { name: 'delete: E also owns an organisation O does not', method: 'DELETE', path: `/api/orgs/${ORG}/members/${EID}`, as: 'o3', expect: 409 },
  { name: 'delete: signed out', method: 'DELETE', path: `/api/orgs/${ORG}/members/${DID}`, expect: 401 },
  { name: 'delete: D', method: 'DELETE', path: `/api/orgs/${ORG}/members/${DID}`, as: 'o3', expect: 200 },
  { name: 'delete: D is signed out', method: 'GET', path: '/api/auth/me', as: 'd', expect: 401 },
  { name: 'delete: E made O an owner of E org', method: 'POST', path: `/api/orgs/${EORG}/invites`, as: 'e', body: { email: O, role: 'owner' }, expect: 200 },
  { name: 'delete: O accepts', method: 'POST', path: '/api/invites/accept', as: 'o3', body: { token: `{mail:invite:${O}}` }, expect: 200 },
  { name: 'delete: E, now in organisations O owns only', method: 'DELETE', path: `/api/orgs/${ORG}/members/${EID}`, as: 'o3', expect: 200 },
  { name: 'export: after the deletions', method: 'GET', path: `/api/orgs/${ORG}/export`, as: 'o3', expect: 200 },

  { name: 'account audit of the slice', query: "SELECT a.name AS org, l.action, l.at IS NOT NULL AS timed, l.actor = (SELECT id FROM users WHERE email = 'owner@account.test') AS by_owner, length(l.subject) AS subject_len FROM account_audit l JOIN accounts a ON a.id = l.account_id ORDER BY l.id" },
  { name: 'records now by O', query: "SELECT r.kind, r.id, r.updated_by = (SELECT id FROM users WHERE email = 'owner@account.test') AS by_owner FROM records r ORDER BY r.kind, r.id" },
  { name: 'audit rows of the slice', query: 'SELECT a.name AS org, l."user", l.action, l.project, l.version, l.subject, l.result, l.message, l.detail, l.ref FROM audit_log l JOIN accounts a ON a.id = l.account_id ORDER BY l.id' },
  { name: 'usage of the slice', query: 'SELECT a.name AS org, u.kind, u.count FROM usage_daily u JOIN accounts a ON a.id = u.account_id ORDER BY a.name, u.kind' },
  { name: 'users left', query: 'SELECT email FROM users ORDER BY email' },
];
