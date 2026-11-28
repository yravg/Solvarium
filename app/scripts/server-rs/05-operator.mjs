// RS-SVC slice 5: operator access (server/operator.mjs), per-project support access, GET /api/ops/security (posture), GET /ops, the licence
// check (server/licence.mjs) and the release feed (server/releases.mjs). The main pair has no operators, no licence key and no data
// dir: the support routes, the 404 / 401 of a non-operator and the unconfigured licence and feed answers run there. The `operators`
// pair sets SCHEDMATE_OPERATORS, a licence key made for this run and a data dir; its `cross` steps read, on the swapped pair, the
// support flag and the audit rows the other server wrote.
import { generateLicenceKeys, signLicence } from '../../src/workspace/logic/licenceKey.js';

const J = { 'content-type': 'application/json' };
const PW = 'Correct-Horse-9';
const O = 'o5@s5.test', ED = 'ed5@s5.test', ST = 'st5@s5.test', OP = 'ops5@s5.test', CU = 'cu5@s5.test';
const ORG = '{org:S5 Org}', CUST = '{org:Cust Org}';
const sup = (org, pid) => `/api/orgs/${org}/projects/${pid}/support`;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const rec = (org, owner, kind, id, project, data) =>
  `INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) SELECT a.id, ${q(kind)}, ${q(id)}, ${project == null ? 'NULL' : q(project)}, ${q(data)}, u.id, '2026-01-01T00:00:00.000Z' FROM accounts a, users u WHERE a.name = ${q(org)} AND u.email = ${q(owner)};`;
const access = (org, pid, email) =>
  `INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) SELECT a.id, ${q(pid)}, u.id, 'owner', u.id, '2026-01-01T00:00:00.000Z' FROM accounts a, users u WHERE a.name = ${q(org)} AND u.email = ${q(email)};`;

// licence tokens, signed with a key pair made for this run (the private key never leaves this process)
const keys = await generateLicenceKeys();
const other = await generateLicenceKeys();
const lic = (p, k = keys.privateKey) => signLicence(p, k);
const b64u = (b) => Buffer.from(b).toString('base64url');
const signRaw = async (bytes) => {
  const k = await crypto.subtle.importKey('pkcs8', Buffer.from(keys.privateKey, 'base64url'), { name: 'Ed25519' }, false, ['sign']);
  return b64u(bytes) + '.' + b64u(await crypto.subtle.sign({ name: 'Ed25519' }, k, bytes));
};
const T = {
  good: await lic({ holder: 'S5 Holder', edition: 'pro', issued: '2026-01-01', expires: '2999-12-31' }),
  perpetual: await lic({ edition: 'lite', holder: ' Lite Holder ' }),
  numericDate: await lic({ holder: 'N', edition: 'standard', issued: 2026 }),
  bound: await lic({ holder: 'M', edition: 'pro', machine: 'm-1' }),
  expired: await lic({ holder: 'E', edition: 'pro', expires: '2020-01-01' }),
  notYet: await lic({ holder: 'F', edition: 'pro', issued: '2999-01-01' }),
  edition: await lic({ holder: 'G', edition: 'gold' }),
  badDate: await lic({ holder: 'D', edition: 'pro', expires: 'someday' }),
  otherKey: await lic({ holder: 'O', edition: 'pro' }, other.privateKey),
  notJson: await signRaw(Buffer.from('not json')),
  noHolder: await signRaw(Buffer.from('{"holder":"  ","edition":"pro"}')),
  bom: await signRaw(Buffer.from('﻿{"holder":"B","edition":"pro"}')),
};
T.tampered = T.good.slice(0, -2) + (T.good.endsWith('A') ? 'B' : 'A') + T.good.slice(-1);

const check = (name, body, as) => ({ name: `licence check: ${name}`, method: 'POST', path: '/api/licence/check', body, as });
const licenceSteps = (configured) => [
  { name: `licence status (${configured ? 'configured' : 'no key'})`, method: 'GET', path: '/api/licence/status', expect: 200 },
  check('good key', { token: ` ${T.good} ` }),
  check('perpetual', { token: T.perpetual }),
  check('numeric issued date', { token: T.numericDate }),
  check('bound, no machine', { token: T.bound }),
  check('bound, other machine', { token: T.bound, machine: 'm-2' }),
  check('bound, this machine', { token: T.bound, machine: 'm-1' }),
  check('expired', { token: T.expired }),
  check('not yet', { token: T.notYet }),
  check('unknown edition', { token: T.edition }),
  check('no holder', { token: T.noHolder }),
  check('unreadable date', { token: T.badDate }),
  check('signed by another key', { token: T.otherKey }),
  check('tampered signature', { token: T.tampered }),
  check('payload is not JSON', { token: T.notJson }),
  check('payload with a BOM', { token: T.bom }),
];

const sha = 'AB'.repeat(32), sig = 'A'.repeat(86) + '==';
const plat = (extra = {}) => ({ url: 'https://dl.test/a.bin', sha256: sha, size: 123, ...extra });
const feed = {
  apps: [
    { id: 'solvarium', name: ' Solvarium ', version: '1.2.3-beta.1', published_at: '2026-11-01T10:00:00Z', release_notes_url: 'https://dl.test/notes', extra: 1,
      platforms: { 'windows-x86_64': plat({ sig }), 'macos-aarch64': plat({ url: 'http://dl.test/a' }), 'linux-x86_64': plat({ size: 0 }),
        'linux-aarch64': plat({ sig: 'bad' }), 'plan9-x86_64': plat(), 'macos-x86_64': plat({ size: 2.5 }), 'windows-aarch64': plat({ size: 1e3, sig: null }) } },
    { id: 'solvarium', name: 'Duplicate', version: '9.9.9', published_at: '2026-01-01', platforms: { 'linux-x86_64': plat() } },
    { id: 'tool', name: 'Tool', version: '2.0.0+build.7', published_at: '2026-02-30', release_notes_url: 'http://dl.test/n', platforms: { 'linux-x86_64': plat() } },
    { id: 7, name: 'Number id', version: '1.0.0', published_at: '2026-01-01T00:00:00.000+07:00', platforms: { 'linux-x86_64': plat() } },
    { name: 'No id', version: '1.0.0', published_at: '2026', platforms: { 'linux-x86_64': plat() } },
    { id: ['arr'], name: 'Array id', version: ['1.0.0'], published_at: '2026-01', platforms: { 'linux-x86_64': plat() } },
    { id: ['arr'], name: 'Array id again', version: '1.0.0', published_at: '2026-01', platforms: { 'linux-x86_64': plat() } },
    { id: 'long', name: 'x'.repeat(101), version: '1.0.0', published_at: '2026-01-01', platforms: { 'linux-x86_64': plat() } },
    { id: 'when', name: 'When', version: '1.0.0', published_at: 'yesterday', platforms: { 'linux-x86_64': plat() } },
    { id: 'none', name: 'None', version: '1.0.0', published_at: '2026-01-01', platforms: [] },
    { id: 'Bad', name: 'Upper id', version: '1.0.0', published_at: '2026-01-01', platforms: { 'linux-x86_64': plat() } },
    null, 5,
  ],
};
const RELEASES = { name: 'release feed', method: 'GET', path: '/v1/apps/release_info', expect: 200 };

export default [
  // accounts: owner O of "S5 Org", ED an editor of it (added by SQL), ST an outsider (jar labels end in 5: the jars are shared by every scenario)
  { name: 'signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o5', body: { email: O, password: PW, orgName: 'S5 Org' }, expect: 200 },
  { name: 'signup: editor', method: 'POST', path: '/api/auth/signup', as: 'ed5', body: { email: ED, password: PW, orgName: 'Ed Org' }, expect: 200 },
  { name: 'signup: outsider', method: 'POST', path: '/api/auth/signup', as: 'st5', body: { email: ST, password: PW, orgName: 'St Org' }, expect: 200 },
  { name: 'editor joins S5 Org', sql: `INSERT INTO members (account_id, user_id, role, created_at) SELECT a.id, u.id, 'editor', '2026-01-01T00:00:00.000Z' FROM accounts a, users u WHERE a.name = 'S5 Org' AND u.email = ${q(ED)};` },
  { name: 'project index of S5 Org', sql: rec('S5 Org', O, 'project', 'index', null, JSON.stringify({ projects: [{ id: 'p3' }, { id: 'p4', kind: 'demo' }, { id: 'p5' }, null] })) },
  { name: 'p5 and p2 are owned by the editor', sql: access('S5 Org', 'p5', ED) + access('S5 Org', 'p2', ED) },

  // per-project support access
  { name: 'support: get, owner, no row', method: 'GET', path: sup(ORG, 'p1'), as: 'o5', expect: 200 },
  { name: 'support: block', method: 'PUT', path: sup(ORG, 'p1'), as: 'o5', body: { allow: false }, expect: 200 },
  { name: 'support: get, blocked', method: 'GET', path: sup(ORG, 'p1'), as: 'o5', expect: 200 },
  { name: 'support: allow again', method: 'PUT', path: sup(ORG, 'p1'), as: 'o5', body: { allow: true }, expect: 200 },
  { name: 'support: allow must be a boolean', method: 'PUT', path: sup(ORG, 'p1'), as: 'o5', body: { allow: 'no' }, expect: 400 },
  { name: 'support: no allow', method: 'PUT', path: sup(ORG, 'p1'), as: 'o5', body: {}, expect: 400 },
  { name: 'support: null body', method: 'PUT', path: sup(ORG, 'p1'), as: 'o5', raw: 'null', headers: J, expect: 400 },
  { name: 'support: the index id', method: 'GET', path: sup(ORG, 'index'), as: 'o5', expect: 400 },
  { name: 'support: the index id before the body', method: 'PUT', path: sup(ORG, 'index'), as: 'o5', body: { allow: 'x' }, expect: 400 },
  { name: 'support: id over 80 characters', method: 'GET', path: sup(ORG, 'p'.repeat(81)), as: 'o5', expect: 400 },
  { name: 'support: id of 80 characters', method: 'GET', path: sup(ORG, 'p'.repeat(80)), as: 'o5', expect: 200 },
  { name: 'support: org not a number', method: 'GET', path: sup('abc', 'p1'), as: 'o5', expect: 404 },
  { name: 'support: org in hex', method: 'GET', path: sup('0x7fffffff', 'p1'), as: 'o5', expect: 404 },
  { name: 'support: unknown org', method: 'GET', path: sup('999999', 'p1'), as: 'o5', expect: 404 },
  { name: 'support: outsider', method: 'GET', path: sup(ORG, 'p1'), as: 'st5', expect: 404 },
  { name: 'support: outsider PUT', method: 'PUT', path: sup(ORG, 'p1'), as: 'st5', body: { allow: false }, expect: 404 },
  { name: 'support: no session', method: 'GET', path: sup(ORG, 'p1'), expect: 401 },
  { name: 'support: editor reads, may not change', method: 'GET', path: sup(ORG, 'p1'), as: 'ed5', expect: 200 },
  { name: 'support: editor may not change', method: 'PUT', path: sup(ORG, 'p1'), as: 'ed5', body: { allow: false }, expect: 403 },
  { name: 'support: owner, project owned by another (hidden)', method: 'GET', path: sup(ORG, 'p5'), as: 'o5', expect: 404 },
  { name: 'support: editor, hidden project', method: 'GET', path: sup(ORG, 'p3'), as: 'ed5', expect: 404 },
  { name: 'support: editor, demo project', method: 'GET', path: sup(ORG, 'p4'), as: 'ed5', expect: 200 },
  { name: 'support: editor, own project', method: 'GET', path: sup(ORG, 'p5'), as: 'ed5', expect: 200 },
  { name: 'support: editor blocks own project', method: 'PUT', path: sup(ORG, 'p5'), as: 'ed5', body: { allow: false }, expect: 200 },
  { name: 'support: owner, owner row of another, not in the index', method: 'GET', path: sup(ORG, 'p2'), as: 'o5', expect: 200 },
  { name: 'support: owner may not change it', method: 'PUT', path: sup(ORG, 'p2'), as: 'o5', body: { allow: true }, expect: 403 },
  { name: 'support rows', query: 'SELECT project_id, allow_support, updated_at FROM project_support ORDER BY project_id' },
  { name: 'support audit rows', query: `SELECT action, "user", project, subject, result, message, at FROM audit_log WHERE action = 'support-access' ORDER BY id` },

  // a non-operator: 404, as if the routes did not exist
  { name: 'ops security: not an operator', method: 'GET', path: '/api/ops/security', as: 'o5', expect: 404 },
  { name: 'ops security: no session', method: 'GET', path: '/api/ops/security', expect: 401 },
  { name: 'ops read: not an operator', method: 'POST', path: `/api/ops/orgs/${ORG}/read`, as: 'o5', body: { reason: 'checking a support ticket' }, expect: 404 },
  { name: 'ops read: not an operator, null body', method: 'POST', path: `/api/ops/orgs/${ORG}/read`, as: 'o5', raw: 'null', headers: J, expect: 404 },
  { name: 'ops read: no session', method: 'POST', path: `/api/ops/orgs/${ORG}/read`, body: { reason: 'checking a support ticket' }, expect: 401 },

  // GET /ops, the operations page (usage.mjs page through the out.html reply); the operator signed up in 03-account.mjs
  { name: 'ops page: operator', method: 'GET', path: '/ops', as: 'ops', expect: 200 },
  { name: 'ops page: week ending 30 February, gzip asked', method: 'GET', path: '/ops?period=week&date=2026-02-30', as: 'ops', headers: { 'accept-encoding': 'gzip' }, expect: 200 },
  { name: 'ops page: month', method: 'GET', path: '/ops?period=month&date=2026-03-05', as: 'ops', expect: 200 },
  { name: 'ops page: month 13 throws', method: 'GET', path: '/ops?date=2026-13-01', as: 'ops', expect: 500 },
  { name: 'ops page: not an operator', method: 'GET', path: '/ops', as: 'o5', expect: 404 },
  { name: 'ops page: no session', method: 'GET', path: '/ops', expect: 401 },

  // licence without a vendor key, release feed without a data dir
  ...licenceSteps(false),
  check('no body', undefined),
  check('null body', null),
  { name: 'licence check: raw null body', method: 'POST', path: '/api/licence/check', raw: 'null', headers: J, expect: 400 },
  check('blank token', { token: '   ' }),
  check('token not a string', { token: 5 }),
  check('token too long', { token: 'a'.repeat(4097) }),
  check('machine not a string', { token: 'a.b', machine: 5 }),
  check('machine too long', { token: 'a.b', machine: 'm'.repeat(65) }),
  check('machine null', { token: 'a.b', machine: null }),
  check('one part', { token: 'abc' }),
  check('three parts', { token: 'a.b.c' }),
  check('empty part', { token: '.abc' }),
  check('not base64url', { token: 'a$.bc' }),
  check('base64 of length 1 mod 4', { token: 'abcde.abcd' }),
  { ...RELEASES, name: 'release feed: no data dir' },
];

export const pairs = [{
  label: 'operators, licence key, release feed',
  env: { SCHEDMATE_OPERATORS: ' Ops5@S5.test ,', SCHEDMATE_LICENCE_PUBLIC_KEY: ` ${keys.publicKey} `, SCHEDMATE_DATA_DIR: '{data}', SCHEDMATE_TLS13_ONLY: 'Yes', SCHEDMATE_AI_SECRET: 'x' },
  steps: [
    { name: 'signup: operator', method: 'POST', path: '/api/auth/signup', as: 'op5', body: { email: OP, password: PW, orgName: 'Ops Home' }, expect: 200 },
    { name: 'signup: customer', method: 'POST', path: '/api/auth/signup', as: 'cu5', body: { email: CU, password: PW, orgName: 'Cust Org' }, expect: 200 },
    { name: 'customer records', sql: [
      rec('Cust Org', CU, 'project', 'index', null, JSON.stringify(JSON.stringify({ name: 'lib', projects: [{ id: 'p1', cutoffs: [{ id: 'c1' }] }, { id: 'p2' }, null], v: 1 }))),
      rec('Cust Org', CU, 'project', 'p1', null, '{"z":1,"a":2}'),
      rec('Cust Org', CU, 'version', 'live.c1', null, '{"x":1}'),
      rec('Cust Org', CU, 'version', 'v9', 'p2', '{"y":2}'),
      rec('Cust Org', CU, 'update', 'u1', 'p2', '{"b":1.0,"a":[1e2,-0,1E-7,12345678901234567890],"2":"x","1":null,"s":"\\u00e9\\n","b":3}'),
      rec('Cust Org', CU, 'session', 's1', null, '{}'),
    ].join('\n') },

    { name: 'ops security: operator', method: 'GET', path: '/api/ops/security', as: 'op5', expect: 200 },
    { name: 'ops security: over https at the proxy', method: 'GET', path: '/api/ops/security', as: 'op5', headers: { 'x-forwarded-proto': 'https' }, expect: 200 },
    { name: 'ops security: the customer', method: 'GET', path: '/api/ops/security', as: 'cu5', expect: 404 },

    { name: 'ops read: no reason', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: {}, expect: 400 },
    { name: 'ops read: short reason', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: '  too short  ' }, expect: 400 },
    { name: 'ops read: null body', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', raw: 'null', headers: J, expect: 500 },
    { name: 'ops read: unknown org', method: 'POST', path: '/api/ops/orgs/999999/read', as: 'op5', body: { reason: 'checking a support ticket' }, expect: 404 },
    { name: 'ops read: org not a number', method: 'POST', path: '/api/ops/orgs/abc/read', as: 'op5', body: { reason: 'checking a support ticket' }, expect: 404 },
    { name: 'ops read: the record list', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket' }, expect: 200 },
    { name: 'ops read: one record (key order, numbers)', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket', kind: 'update', id: 'u1' }, expect: 200 },
    { name: 'ops read: the index', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket', kind: 'project', id: 'index' }, expect: 200 },
    { name: 'ops read: a chat session', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket', kind: 'session', id: 's1' }, expect: 404 },
    { name: 'ops read: no such record', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket', kind: 'project', id: 'nope' }, expect: 404 },
    { name: 'ops read: kind without id', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'checking a support ticket', kind: 'project' }, expect: 404 },
    { name: 'ops read: id null, kind null (the list)', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 1234567890, kind: null, id: null }, expect: 200 },

    { name: 'support: the customer blocks p1', method: 'PUT', path: sup(CUST, 'p1'), as: 'cu5', body: { allow: false }, expect: 200 },
    { name: 'ops read: the list without p1', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'after the block, list' }, expect: 200 },
    { name: 'ops read: p1 refused', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'after the block, p1', kind: 'project', id: 'p1' }, expect: 403 },
    { name: 'ops read: a cutoff of p1 refused', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'after the block, c1', kind: 'version', id: 'live.c1' }, expect: 403 },
    { name: 'ops read: the index without p1', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'after the block, index', kind: 'project', id: 'index' }, expect: 200 },
    { name: 'ops read: a version of p2', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'after the block, v9', kind: 'version', id: 'v9' }, expect: 200 },
    { name: 'operator audit rows', query: `SELECT action, "user", project, subject, result, message, at FROM audit_log WHERE action IN ('operator-access', 'support-access') ORDER BY id` },

    ...licenceSteps(true),
    check('machine id given, licence unbound', { token: T.good, machine: 'm-9' }),

    { ...RELEASES, name: 'release feed: no file' },
    { name: 'releases.json: not JSON', write: 'releases.json', text: 'not json' },
    { ...RELEASES, name: 'release feed: not JSON' },
    { name: 'releases.json: apps not an array', write: 'releases.json', text: '{"apps":{}}' },
    { ...RELEASES, name: 'release feed: apps not an array' },
    { name: 'releases.json: the feed', write: 'releases.json', text: JSON.stringify(feed) },
    { ...RELEASES, name: 'release feed: cleaned, deduped' },
    { ...RELEASES, name: 'release feed: gzip asked, not applied', headers: { 'accept-encoding': 'gzip' } },
    { name: 'releases.json: over 1 MiB', write: 'releases.json', text: JSON.stringify(feed) + ' '.repeat(1024 * 1024) },
    { ...RELEASES, name: 'release feed: file too large' },
    { name: 'releases.json: a sha256 array', write: 'releases.json', text: JSON.stringify({ apps: [{ id: 'x', name: 'X', version: '1.0.0', published_at: '2026-01-01', platforms: { 'linux-x86_64': plat({ sha256: [sha] }) } }] }) },
    { ...RELEASES, name: 'release feed: sha256 not a string (Node throws)', expect: 500 },
    { name: 'releases.json: removed', write: 'releases.json', text: null },
    { ...RELEASES, name: 'release feed: removed again' },
  ],
  cross: [
    { name: 'cross: the support flag the other server wrote', method: 'GET', path: sup(CUST, 'p1'), as: 'cu5', expect: 200 },
    { name: 'cross: operator list over the other file', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'cross check of the file' }, expect: 200 },
    { name: 'cross: p1 still refused', method: 'POST', path: `/api/ops/orgs/${CUST}/read`, as: 'op5', body: { reason: 'cross check of p1', kind: 'project', id: 'p1' }, expect: 403 },
    { name: 'cross: audit rows of both servers', query: `SELECT action, "user", project, subject, result, message, at FROM audit_log WHERE action IN ('operator-access', 'support-access') ORDER BY id` },
  ],
}];
