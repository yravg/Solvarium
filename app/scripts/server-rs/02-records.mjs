// Slice 2: records, per-project access, project folders (server/records.mjs, server/folders.mjs through server/index.mjs).
// Every ported route: the happy path and each refusal (tenant 404, roles, trial, entitlement 402 with its plan_audit row, COL-001 409,
// private session lists, hidden projects, grants, folder rules). Plan rows and memberships are set up with SQL on both files; per-server
// ids come from {uid:...}, {org:...} and {sql:...}. Lists first pin updated_at so tie order is the primary key on both servers.
const J = { 'content-type': 'application/json' };
const PW = 'Records-Horse-9';
const A = 'rec-a@rec.test', B = 'rec-b@rec.test', V = 'rec-v@rec.test', P = 'rec-p@rec.test', O = 'rec-o@rec.test', T = 'rec-t@rec.test';
const ORG = '{org:Rec Org A}', R = `/api/orgs/${ORG}/records`, F = `/api/orgs/${ORG}/project-folders`, PR = `/api/orgs/${ORG}/projects`;
const plan = (name) => `{sql:SELECT id FROM projects WHERE name = '${name}'}`;
const folder = (name) => `{sql:SELECT id FROM project_folders WHERE name = '${name}'}`;
const inA = "(SELECT id FROM accounts WHERE name = 'Rec Org A')";
const join = (email, role) => `INSERT INTO members (account_id, user_id, role, created_at) SELECT ${inA}, id, '${role}', '2026-01-01T00:00:00.000Z' FROM users WHERE email = '${email}';`;
const planRow = (name, extra = 'NULL, 0') => `INSERT INTO projects (account_id, short_name, source_db, name, archived_at, read_only, created_at) VALUES (${inA}, '${name}', 'local', '${name}', ${extra}, '2026-01-01T00:00:00.000Z');`;
const pin = { name: 'pin record times', sql: `UPDATE records SET updated_at = '2026-01-01T00:00:00.000Z' WHERE account_id = ${inA};` };
const p1 = { id: 'p1', name: 'One', plan_id: plan('Plan One'), cutoffs: [{ id: 'v1', label: 'first' }] };
const d1 = { id: 'd1', kind: 'demo', name: 'Demo', plan_id: plan('Plan Demo'), cutoffs: [{ id: 'vd' }] };
const idx = (...projects) => ({ data: { seq: 3, projects } });
const signup = (as, email, orgName) => ({ name: `signup ${as}`, method: 'POST', path: '/api/auth/signup', as, body: { email, password: PW, orgName, name: as.toUpperCase() }, expect: 200 });
const big = 'x'.repeat(1500);

export const cross = [{ as: 'ra', email: A, password: PW, reads: [
  { keep: 'index-a', path: `${R}/project/index` }, { keep: 'settings-a', path: `${R}/setting` }, { keep: 'version-a', path: `${R}/version/v1` },
  { keep: 'access-a', path: `${PR}/p1/access` }, { keep: 'folders-a', path: F },
] }];

export default [
  signup('ra', A, 'Rec Org A'), signup('rb', B, 'Rec Org B'), signup('rv', V, 'Rec Org V'), signup('rp', P, 'Rec Org P'),
  signup('ro', O, 'Rec Org O'), signup('rt', T, 'Rec Org T'),
  { name: 'members and plan rows', sql: join(B, 'editor') + join(V, 'viewer') + join(P, 'approver') + planRow('Plan One') + planRow('Plan Two') + planRow('Plan Demo')
    + planRow('Plan Three') + planRow('Plan Arch', "'2026-01-02T00:00:00.000Z', 0") + planRow('Plan RO', 'NULL, 1') },

  // tenant check, kinds, body
  { name: 'records: no session', method: 'GET', path: `${R}/setting`, expect: 401 },
  { name: 'records: unknown kind', method: 'GET', path: `${R}/nope`, as: 'ra', expect: 404 },
  { name: 'records: outsider', method: 'GET', path: `${R}/setting`, as: 'ro', expect: 404 },
  { name: 'records: org id not a number', method: 'GET', path: '/api/orgs/abc/records/setting', as: 'ra', expect: 404 },
  { name: 'records: empty list', method: 'GET', path: `${R}/setting`, as: 'ra', expect: 200 },
  { name: 'records: get missing', method: 'GET', path: `${R}/setting/s1`, as: 'ra', expect: 404 },
  { name: 'records: get missing optional', method: 'GET', path: `${R}/setting/s1?optional=1`, as: 'ra', expect: 200 },
  { name: 'records: unknown kind optional', method: 'GET', path: `${R}/nope/s1?optional=1`, as: 'ra', expect: 404 },
  { name: 'records: outsider optional', method: 'GET', path: `${R}/setting/s1?optional=1`, as: 'ro', expect: 404 },
  { name: 'records: put without data', method: 'PUT', path: `${R}/setting/s1`, as: 'ra', body: { project: 'x' }, expect: 400 },
  { name: 'records: put null body', method: 'PUT', path: `${R}/setting/s1`, as: 'ra', raw: 'null', headers: J, expect: 500 },
  { name: 'records: put array body', method: 'PUT', path: `${R}/setting/s1`, as: 'ra', raw: '[1]', headers: J, expect: 400 },
  { name: 'records: put unknown kind', method: 'PUT', path: `${R}/nope/s1`, as: 'ra', body: { data: 1 }, expect: 404 },
  { name: 'records: viewer writes', method: 'PUT', path: `${R}/setting/s1`, as: 'rv', body: { data: 1 }, expect: 403 },
  { name: 'records: approver writes', method: 'PUT', path: `${R}/setting/s1`, as: 'rp', body: { data: 1 }, expect: 403 },
  { name: 'records: outsider writes', method: 'PUT', path: `${R}/setting/s1`, as: 'ro', body: { data: 1 }, expect: 404 },

  // stored as sent: key order, index keys, numbers, unicode
  { name: 'records: put setting (key order kept)', method: 'PUT', path: `${R}/setting/s1`, as: 'ra', headers: J,
    raw: '{"data":{"z":1,"a":{"2":true,"1":[1.5,1e21,-0,0.1,5e-7]},"é":"Caf\\u00e9 ALPHA","b":null,"z":2},"project":7}', expect: 200 },
  { name: 'records: get setting', method: 'GET', path: `${R}/setting/s1`, as: 'ra', expect: 200 },
  { name: 'records: put string data', method: 'PUT', path: `${R}/setting/s2`, as: 'ra', body: { data: '{"k":1}', project: null }, expect: 200 },
  { name: 'records: put update with project', method: 'PUT', path: `${R}/update/u1`, as: 'rb', body: { project: 'P-1', data: [1, { y: 2, x: 1 }] }, expect: 200 },
  { name: 'records: put big setting', method: 'PUT', path: `${R}/setting/s3`, as: 'ra', body: { data: { big } }, expect: 200 },
  pin,
  { name: 'records: list settings, gzip', method: 'GET', path: `${R}/setting`, as: 'ra', headers: { 'accept-encoding': 'gzip' }, expect: 200 },
  { name: 'records: list q (lower-cased)', method: 'GET', path: `${R}/setting?q=ALPHA`, as: 'ra', expect: 200 },
  { name: 'records: list q, no match', method: 'GET', path: `${R}/setting?q=zzz`, as: 'ra', expect: 200 },
  { name: 'records: list by project', method: 'GET', path: `${R}/update?project=P-1`, as: 'rv', expect: 200 },
  { name: 'records: list by other project', method: 'GET', path: `${R}/update?project=P-2&q=`, as: 'rv', expect: 200 },

  // COL-001 base
  { name: 'records: stale base', method: 'PUT', path: `${R}/setting/s2`, as: 'ra', body: { data: 2, base: '2000-01-01T00:00:00.000Z' }, expect: 409 },
  { name: 'records: right base', method: 'PUT', path: `${R}/setting/s2`, as: 'ra', body: { data: 3, base: "{sql:SELECT updated_at FROM records WHERE id = 's2'}" }, expect: 200 },
  { name: 'records: base on a new record', method: 'PUT', path: `${R}/setting/s4`, as: 'ra', body: { data: 4, base: 'x' }, expect: 200 },

  // SES-009 private session lists
  { name: 'session: own list', method: 'PUT', path: `${R}/session/u.{uid:${A}}`, as: 'ra', body: { data: { s: 1 } }, expect: 200 },
  { name: 'session: shared list', method: 'PUT', path: `${R}/session/all`, as: 'ra', body: { data: { s: 2 } }, expect: 200 },
  { name: 'session: read another user\'s', method: 'GET', path: `${R}/session/u.{uid:${A}}`, as: 'rb', expect: 403 },
  { name: 'session: read another user\'s optional', method: 'GET', path: `${R}/session/u.{uid:${A}}?optional=1`, as: 'rb', expect: 403 },
  { name: 'session: read own missing optional', method: 'GET', path: `${R}/session/u.{uid:${B}}?optional=1`, as: 'rb', expect: 200 },
  { name: 'session: write another user\'s', method: 'PUT', path: `${R}/session/u.{uid:${A}}`, as: 'rb', body: { data: 1 }, expect: 403 },
  { name: 'session: delete another user\'s', method: 'DELETE', path: `${R}/session/u.{uid:${A}}`, as: 'rb', expect: 403 },
  pin,
  { name: 'session: list leaves out others\'', method: 'GET', path: `${R}/session`, as: 'rb', expect: 200 },
  { name: 'session: owner lists own', method: 'GET', path: `${R}/session`, as: 'ra', expect: 200 },

  // entitlement gate on the project index
  { name: 'index: A writes p1 + demo', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1), expect: 200 },
  { name: 'index: no plan entry', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1, { id: 'p3', name: 'Three' }), expect: 402 },
  { name: 'index: no plan entry, no name', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1, { id: 'p3', plan_id: 'x' }), expect: 402 },
  { name: 'index: archived plan', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1, { id: 'p4', name: 'Four', plan_id: plan('Plan Arch') }), expect: 402 },
  { name: 'index: read-only plan', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1, { id: 'p5', name: 'Five', plan_id: plan('Plan RO') }), expect: 402 },
  { name: 'index: two new rows share a plan', method: 'PUT', path: `${R}/project/index`, as: 'ra',
    body: idx(p1, d1, { id: 'p6', name: 'Six', plan_id: plan('Plan Three') }, { id: 'p7', plan_id: plan('Plan Three') }), expect: 402 },
  { name: 'index: catalog rows pass', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1, { id: 'c1', kind: 'catalog' }), expect: 200 },
  { name: 'index: back to p1 + demo', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1), expect: 200 },
  { name: 'plan_audit refusals', query: "SELECT \"user\", action, subject, result, message, plan_tier, code FROM plan_audit WHERE result = 'refuse' ORDER BY id" },
  { name: 'project_access owners', query: 'SELECT project_id, role FROM project_access ORDER BY project_id, role' },
  { name: 'archive Plan One', sql: "UPDATE projects SET archived_at = '2026-01-03T00:00:00.000Z' WHERE name = 'Plan One';" },
  { name: 'index: only the archive flag moved', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx({ ...p1, archived_at: 'now' }, d1), expect: 200 },
  { name: 'index: archived project renamed', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx({ ...p1, name: 'One!' }, d1), expect: 402 },
  { name: 'version: archived project', method: 'PUT', path: `${R}/version/v1`, as: 'ra', body: { project: 'p1', data: { a: 1 } }, expect: 402 },
  { name: 'version: live. of archived project', method: 'PUT', path: `${R}/version/live.v1`, as: 'ra', body: { data: { a: 1 } }, expect: 402 },
  { name: 'un-archive Plan One', sql: "UPDATE projects SET archived_at = NULL WHERE name = 'Plan One';" },
  { name: 'index: A writes p1 + demo again', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx(p1, d1), expect: 200 },
  { name: 'version: A saves v1', method: 'PUT', path: `${R}/version/v1`, as: 'ra', body: { project: 'p1', data: { activities: [{ id: 1 }] } }, expect: 200 },
  { name: 'version: not in the index yet', method: 'PUT', path: `${R}/version/v9`, as: 'ra', body: { data: {} }, expect: 200 },
  { name: 'version: demo version', method: 'PUT', path: `${R}/version/vd`, as: 'ra', body: { data: { demo: true } }, expect: 200 },
  { name: 'trigger events (ENG-004)', query: "SELECT kind, substr(ref, 1, instr(ref, '@')) AS ref FROM trigger_events ORDER BY id" },

  // T-10-02 hidden projects
  { name: 'index: editor B reads (p1 cut)', method: 'GET', path: `${R}/project/index`, as: 'rb', expect: 200 },
  { name: 'version: B reads hidden v1', method: 'GET', path: `${R}/version/v1`, as: 'rb', expect: 404 },
  { name: 'version: B reads hidden v1 optional', method: 'GET', path: `${R}/version/v1?optional=1`, as: 'rb', expect: 404 },
  { name: 'scenario: B reads hidden live.v1 optional', method: 'GET', path: `${R}/scenario/live.v1?optional=1`, as: 'rb', expect: 404 },
  { name: 'scenario: A reads missing live.v1 optional', method: 'GET', path: `${R}/scenario/live.v1?optional=1`, as: 'ra', expect: 200 },
  { name: 'version: B writes hidden v1', method: 'PUT', path: `${R}/version/v1`, as: 'rb', body: { data: 1 }, expect: 404 },
  { name: 'version: B deletes hidden v1', method: 'DELETE', path: `${R}/version/v1`, as: 'rb', expect: 404 },
  { name: 'version: B reads demo version', method: 'GET', path: `${R}/version/vd`, as: 'rb', expect: 200 },
  pin,
  { name: 'version: B lists versions', method: 'GET', path: `${R}/version`, as: 'rb', expect: 200 },
  { name: 'index: B cannot delete', method: 'DELETE', path: `${R}/project/index`, as: 'rb', expect: 403 },
  { name: 'index: B adds p2 (p1 kept)', method: 'PUT', path: `${R}/project/index`, as: 'rb',
    body: { data: { seq: 1, projects: [d1, { id: 'p2', name: 'Two', plan_id: plan('Plan Two') }] } }, expect: 200 },
  { name: 'index: A reads (p2 cut)', method: 'GET', path: `${R}/project/index`, as: 'ra', expect: 200 },
  { name: 'index: A turns p1 into a demo', method: 'PUT', path: `${R}/project/index`, as: 'ra', body: idx({ ...p1, kind: 'demo' }, d1), expect: 403 },
  { name: 'project_access after B', query: 'SELECT project_id, role FROM project_access ORDER BY project_id, role' },

  // access, grant, revoke
  { name: 'access: A on p1', method: 'GET', path: `${PR}/p1/access`, as: 'ra', expect: 200 },
  { name: 'access: B on hidden p1', method: 'GET', path: `${PR}/p1/access`, as: 'rb', expect: 404 },
  { name: 'access: unknown project', method: 'GET', path: `${PR}/p9/access`, as: 'ra', expect: 404 },
  { name: 'access: outsider', method: 'GET', path: `${PR}/p1/access`, as: 'ro', expect: 404 },
  { name: 'access: demo project', method: 'GET', path: `${PR}/d1/access`, as: 'rv', expect: 200 },
  { name: 'grant: B gives p2 to V', method: 'PUT', path: `${PR}/p2/access/{uid:${V}}`, as: 'rb', expect: 200 },
  { name: 'grant: to an outsider', method: 'PUT', path: `${PR}/p2/access/{uid:${O}}`, as: 'rb', expect: 404 },
  { name: 'grant: to the owner', method: 'PUT', path: `${PR}/p2/access/{uid:${B}}`, as: 'rb', expect: 400 },
  { name: 'grant: V cannot re-share', method: 'PUT', path: `${PR}/p2/access/{uid:${P}}`, as: 'rv', expect: 403 },
  { name: 'grant: A on hidden p2', method: 'PUT', path: `${PR}/p2/access/{uid:${P}}`, as: 'ra', expect: 404 },
  { name: 'grant: A gives p1 to B', method: 'PUT', path: `${PR}/p1/access/{uid:${B}}`, as: 'ra', expect: 200 },
  { name: 'grant: A gives p1 to P', method: 'PUT', path: `${PR}/p1/access/{uid:${P}}`, as: 'ra', expect: 200 },
  { name: 'revoke: A takes p1 from P', method: 'DELETE', path: `${PR}/p1/access/{uid:${P}}`, as: 'ra', expect: 200 },
  { name: 'revoke: not granted', method: 'DELETE', path: `${PR}/p1/access/{uid:${V}}`, as: 'ra', expect: 200 },
  { name: 'version: B reads v1 now', method: 'GET', path: `${R}/version/v1`, as: 'rb', expect: 200 },
  { name: 'index: V reads (p2 granted)', method: 'GET', path: `${R}/project/index`, as: 'rv', expect: 200 },
  { name: 'access: V on p2', method: 'GET', path: `${PR}/p2/access`, as: 'rv', expect: 200 },

  // delete
  { name: 'delete: viewer', method: 'DELETE', path: `${R}/setting/s4`, as: 'rv', expect: 403 },
  { name: 'delete: setting', method: 'DELETE', path: `${R}/setting/s4`, as: 'ra', expect: 200 },
  { name: 'delete: again', method: 'DELETE', path: `${R}/setting/s4`, as: 'ra', expect: 404 },
  { name: 'delete: unknown kind', method: 'DELETE', path: `${R}/nope/s4`, as: 'ra', expect: 404 },

  // trial ended (T-15-03)
  { name: 'trial over for Rec Org T', sql: "UPDATE accounts SET trial_ends_at = '2000-01-01T00:00:00.000Z' WHERE name = 'Rec Org T';" },
  { name: 'records: trial over', method: 'PUT', path: '/api/orgs/{org:Rec Org T}/records/setting/s1', as: 'rt', body: { data: 1 }, expect: 403 },
  { name: 'records: trial over, read', method: 'GET', path: '/api/orgs/{org:Rec Org T}/records/setting', as: 'rt', expect: 200 },
  { name: 'folders: trial over', method: 'POST', path: '/api/orgs/{org:Rec Org T}/project-folders', as: 'rt', body: { name: 'X' }, expect: 403 },

  // folders (G42)
  { name: 'folders: empty list', method: 'GET', path: F, as: 'ra', expect: 200 },
  { name: 'folders: outsider', method: 'GET', path: F, as: 'ro', expect: 404 },
  { name: 'folders: viewer creates', method: 'POST', path: F, as: 'rv', body: { name: 'X' }, expect: 403 },
  { name: 'folders: approver creates', method: 'POST', path: F, as: 'rp', body: { name: 'X' }, expect: 403 },
  { name: 'folders: editor creates', method: 'POST', path: F, as: 'rb', body: { name: 'X' }, expect: 403 },
  { name: 'folders: no name', method: 'POST', path: F, as: 'ra', body: {}, expect: 400 },
  { name: 'folders: blank name', method: 'POST', path: F, as: 'ra', body: { name: '   ' }, expect: 400 },
  { name: 'folders: name not text', method: 'POST', path: F, as: 'ra', body: { name: 5 }, expect: 400 },
  { name: 'folders: control character', method: 'POST', path: F, as: 'ra', body: { name: 'a\u0007b' }, expect: 400 },
  { name: 'folders: 81 characters', method: 'POST', path: F, as: 'ra', body: { name: 'n'.repeat(81) }, expect: 400 },
  { name: 'folders: null body', method: 'POST', path: F, as: 'ra', raw: 'null', headers: J, expect: 500 },
  { name: 'folders: create Alpha', method: 'POST', path: F, as: 'ra', body: { name: ' Alpha ' }, expect: 200 },
  { name: 'folders: create Beta', method: 'POST', path: F, as: 'ra', body: { name: 'Beta é' }, expect: 200 },
  { name: 'folders: rename missing', method: 'PATCH', path: `${F}/fnope`, as: 'ra', body: { name: 'Z' }, expect: 404 },
  { name: 'folders: rename by editor', method: 'PATCH', path: `${F}/${folder('Alpha')}`, as: 'rb', body: { name: 'Z' }, expect: 403 },
  { name: 'folders: rename bad name', method: 'PATCH', path: `${F}/${folder('Alpha')}`, as: 'ra', body: { name: '' }, expect: 400 },
  { name: 'folders: rename Alpha', method: 'PATCH', path: `${F}/${folder('Alpha')}`, as: 'ra', body: { name: 'Alpha 2' }, expect: 200 },
  { name: 'folders: A moves p1 in', method: 'PUT', path: `${PR}/p1/folder`, as: 'ra', body: { folderId: folder('Alpha 2') }, expect: 200 },
  { name: 'folders: B moves own p2 in', method: 'PUT', path: `${PR}/p2/folder`, as: 'rb', body: { folderId: folder('Alpha 2') }, expect: 200 },
  { name: 'folders: B moves p1 (not owner)', method: 'PUT', path: `${PR}/p1/folder`, as: 'rb', body: { folderId: folder('Beta é') }, expect: 403 },
  { name: 'folders: V moves p2', method: 'PUT', path: `${PR}/p2/folder`, as: 'rv', body: { folderId: null }, expect: 403 },
  { name: 'folders: A moves hidden p2', method: 'PUT', path: `${PR}/p2/folder`, as: 'ra', body: { folderId: '' }, expect: 404 },
  { name: 'folders: move to missing folder', method: 'PUT', path: `${PR}/p1/folder`, as: 'ra', body: { folderId: 'fnope' }, expect: 404 },
  { name: 'folders: move null body', method: 'PUT', path: `${PR}/p1/folder`, as: 'ra', raw: 'null', headers: J, expect: 500 },
  { name: 'folders: A moves demo d1 in', method: 'PUT', path: `${PR}/d1/folder`, as: 'ra', body: { folderId: folder('Alpha 2') }, expect: 200 },
  { name: 'pin folder times', sql: "UPDATE project_folders SET updated_at = CASE name WHEN 'Alpha 2' THEN '2026-01-02T00:00:00.000Z' ELSE '2026-01-01T00:00:00.000Z' END;" },
  { name: 'folders: A lists (p2 hidden)', method: 'GET', path: F, as: 'ra', expect: 200 },
  { name: 'folders: B lists', method: 'GET', path: F, as: 'rb', expect: 200 },
  { name: 'folders: share by editor', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'rb', body: { memberId: 'x' }, expect: 403 },
  { name: 'folders: share by viewer', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'rv', body: { memberId: 'x' }, expect: 403 },
  { name: 'folders: share with nobody', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'ra', body: { memberId: '' }, expect: 400 },
  { name: 'folders: share missing folder', method: 'POST', path: `${F}/fnope/share`, as: 'ra', body: { memberId: 'x' }, expect: 404 },
  { name: 'folders: share with an outsider', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'ra', body: { userId: `{uid:${O}}` }, expect: 404 },
  { name: 'folders: share with the owner of p2', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'ra', body: { memberId: `{uid:${B}}` }, expect: 400 },
  { name: 'folders: share Alpha with P', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'ra', body: { memberId: `{uid:${P}}` }, expect: 200 },
  { name: 'folders: unshare Alpha from P', method: 'POST', path: `${F}/${folder('Alpha 2')}/share`, as: 'ra', body: { memberId: `{uid:${P}}`, on: false }, expect: 200 },
  { name: 'folders: share empty Beta', method: 'POST', path: `${F}/${folder('Beta é')}/share`, as: 'ra', body: { memberId: `{uid:${V}}` }, expect: 200 },
  { name: 'project_access after shares', query: 'SELECT project_id, role FROM project_access ORDER BY project_id, role, created_at' },
  { name: 'folders: delete with projects', method: 'DELETE', path: `${F}/${folder('Alpha 2')}`, as: 'ra', expect: 400 },
  { name: 'folders: delete by editor', method: 'DELETE', path: `${F}/${folder('Beta é')}`, as: 'rb', expect: 403 },
  { name: 'folders: delete Beta', method: 'DELETE', path: `${F}/${folder('Beta é')}`, as: 'ra', expect: 200 },
  { name: 'folders: delete missing', method: 'DELETE', path: `${F}/fnope`, as: 'ra', expect: 404 },
  { name: 'folders: A moves p1 out', method: 'PUT', path: `${PR}/p1/folder`, as: 'ra', body: { folderId: null }, expect: 200 },
  { name: 'folder audit rows', query: "SELECT \"user\", action, subject, result, message, json_extract(detail, '$.projectIds') AS ids, length(detail) AS n FROM audit_log WHERE action = 'other' AND (message LIKE 'folder%' OR message = 'project moved') ORDER BY id" },

  // the answers the other server must give from this server's database file (cross check)
  pin,
  { name: 'keep: index for A', method: 'GET', path: `${R}/project/index`, as: 'ra', keep: 'index-a', expect: 200 },
  { name: 'keep: settings for A', method: 'GET', path: `${R}/setting`, as: 'ra', keep: 'settings-a', expect: 200 },
  { name: 'keep: version v1', method: 'GET', path: `${R}/version/v1`, as: 'ra', keep: 'version-a', expect: 200 },
  { name: 'keep: access p1', method: 'GET', path: `${PR}/p1/access`, as: 'ra', keep: 'access-a', expect: 200 },
  { name: 'pin folder times again', sql: "UPDATE project_folders SET updated_at = '2026-01-02T00:00:00.000Z';" },
  { name: 'keep: folders for A', method: 'GET', path: F, as: 'ra', keep: 'folders-a', expect: 200 },
];
