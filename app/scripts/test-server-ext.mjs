// PLG-040 / PLG-041: the organisation's extension store over real HTTP on a throwaway database (SQLite in memory, or PostgreSQL through
// test:server-pg when DATABASE_URL is set): versions, deploy, rollback, Customize fork with the licence check, update notices, retention
// (removed = kept 30 days, then purged), org storage quotas, roles, and a stranger who gets 404 on every route. PLG-041: the static scan at
// version create, every F172 policy switch that refuses a deploy, the instance kill list (instance admins only) and the policy audit rows.
// Usage: npm run test:server-ext
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0, passed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passed++; else fails++; };

let clock = Date.parse('2026-10-24T09:00:00Z');
const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, now: () => clock, admins: ['ops@example.com'] });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin'), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const pkg = (version, extra = {}) => ({
  manifest: { key: 'acme.lookahead', name: 'Three-week look-ahead', version, apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['schedule:read'],
    windows: [{ id: 'board', entry: 'board/index.html', placements: [{ at: 'palette' }] }], ...extra },
  files: { 'board/index.html': b64('<!doctype html><p>look-ahead ' + version + '</p>') },
});

try {
  let ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Acme Planning' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Other org' }, bo)).body.id;
  for (const [s, email, role] of [[ed, 'ed@example.com', 'editor'], [vi, 'vi@example.com', 'viewer']]) {
    const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, s);
  }
  ok(A && B && A !== B, 'organisation A (owner, editor, viewer) and organisation B (a stranger to A)');
  const X = `/api/orgs/${A}/extensions`;

  console.log('versions');
  ok((await call('GET', X)).status === 401, 'signed out: 401');
  ok((await call('GET', X, null, vi)).body.packages.length === 0, 'an empty store lists nothing');
  let r = await call('POST', X + '/acme.lookahead/versions', { ...pkg('1.0.0'), notes: 'first' }, vi);
  ok(r.status === 403, 'a viewer cannot create a version');
  r = await call('POST', X + '/acme.lookahead/versions', { ...pkg('1.0.0'), notes: 'first' }, ed);
  ok(r.status === 200 && r.body.version === '1.0.0', 'an editor creates 1.0.0');
  ok((await call('POST', X + '/acme.lookahead/versions', pkg('1.0.0'), ed)).status === 409, 'the same version twice: 409 (a version never changes)');
  ok((await call('POST', X + '/acme.other/versions', pkg('1.0.1'), ed)).status === 400, 'a manifest key other than the path: 400');
  r = await call('POST', X + '/acme.lookahead/versions', { manifest: pkg('1.0.1').manifest, files: {} }, ed);
  ok(r.status === 400 && /not in the package/.test(r.body.error), 'a named file missing from the package: 400 with the validator sentence');
  r = await call('POST', X + '/acme.lookahead/versions', pkg('1.0.1', { windows: [{ id: 'board', entry: '../x.html' }] }), ed);
  ok(r.status === 400 && /\.\./.test(r.body.error), 'a ".." path: 400');
  ok((await call('POST', X + '/acme.lookahead/versions', pkg('1.1.0'), ed)).status === 200, '1.1.0 created');
  ok((await call('POST', X + '/acme.lookahead/versions', pkg('1.0.5'), ed)).status === 409, 'a version lower than the latest: 409');
  ok((await call('POST', X + '/acme.lookahead/versions', pkg('1.2.0', { scopes: ['schedule:read', 'files:export'] }), ed)).status === 200, '1.2.0 asks for files:export');
  r = await call('GET', X + '/acme.lookahead/versions', null, vi);
  ok(r.status === 200 && r.body.versions.map(v => v.version).join() === '1.0.0,1.1.0,1.2.0' && !('files' in r.body.versions[0]), 'a viewer lists the versions in order, without files');
  r = await call('GET', X + '/acme.lookahead/versions/1.1.0', null, vi);
  ok(r.status === 200 && Buffer.from(r.body.files['board/index.html'], 'base64').toString().includes('look-ahead 1.1.0'), 'one version comes back with its files (what an app installs)');

  console.log('deploy and rollback');
  ok((await call('POST', X + '/acme.lookahead/deploy', { version: '1.0.0' }, ed)).status === 403, 'an editor cannot deploy');
  r = await call('POST', X + '/acme.lookahead/deploy', { version: '1.0.0' }, ana);
  ok(r.status === 409 && r.body.consent && r.body.added.join() === 'schedule:read', 'a first deploy names the permissions and needs the owner\'s consent');
  r = await call('POST', X + '/acme.lookahead/deploy', { version: '1.0.0', consent: true }, ana);
  ok(r.status === 200 && r.body.live === '1.0.0', 'with consent 1.0.0 goes live');
  r = await call('POST', X + '/acme.lookahead/deploy', { version: '1.1.0' }, ana);
  ok(r.status === 200 && r.body.live === '1.1.0' && r.body.previous === '1.0.0', '1.1.0 (no new permission) deploys without consent');
  r = await call('POST', X + '/acme.lookahead/deploy', { version: '1.2.0' }, ana);
  ok(r.status === 409 && r.body.added.join() === 'files:export' && r.body.tiers.join() === 'T3', '1.2.0 adds files:export (T3): consent asked again');
  ok((await call('POST', X + '/acme.lookahead/deploy', { version: '9.9.9' }, ana)).status === 404, 'deploying a version that does not exist: 404');
  ok((await call('POST', X + '/acme.lookahead/deploy', { version: '1.2.0', consent: true }, ana)).body.live === '1.2.0', '1.2.0 live with consent');
  ok((await call('GET', X, null, vi)).body.packages[0].live === '1.2.0', 'members see the one live version');
  r = await call('POST', X + '/acme.lookahead/rollback', {}, ana);
  ok(r.status === 200 && r.body.live === '1.1.0' && r.body.previous === '1.2.0', 'rollback goes to the version below the live one');
  ok((await call('POST', X + '/acme.lookahead/rollback', { version: '1.2.0' }, ana)).status === 409, 'a "rollback" to a newer version is refused');
  ok((await call('POST', X + '/acme.lookahead/rollback', { version: '1.0.0' }, ana)).body.live === '1.0.0', 'rollback to a named older version');
  ok((await call('POST', X + '/acme.lookahead/rollback', {}, ana)).status === 409, 'nothing below the oldest version: 409');

  console.log('update notices');
  r = await call('GET', X + '/updates?installed=acme.lookahead@0.9.0,acme.nothing@1.0.0', null, vi);
  ok(r.status === 200 && r.body.updates.length === 1 && r.body.updates[0].live === '1.0.0' && r.body.updates[0].installed === '0.9.0', 'an app with 0.9.0 is told 1.0.0 is live; an unknown key gives no notice');
  ok((await call('GET', X + '/updates?installed=acme.lookahead@1.0.0', null, vi)).body.updates.length === 0, 'the live version installed: no notice');

  console.log('Customize (fork) and the licence');
  r = await call('POST', X + '/acme.lookahead/fork', { key: 'acme.lookahead-site' }, ed);
  ok(r.status === 200 && r.body.key === 'acme.lookahead-site' && r.body.upstream.key === 'acme.lookahead' && r.body.version === '1.0.0', 'an editor forks the org\'s own extension (the live 1.0.0)');
  ok((await call('POST', X + '/acme.lookahead/fork', { key: 'acme.lookahead-site' }, ed)).status === 409, 'a fork onto an existing key: 409');
  ok((await call('POST', X + '/acme.lookahead/fork', { key: 'NotAKey' }, ed)).status === 400, 'a fork needs a valid key');
  r = await call('GET', X + '/acme.lookahead-site/versions/1.0.0', null, vi);
  ok(r.body.manifest.key === 'acme.lookahead-site' && r.body.files['board/index.html'], 'the copy carries its own key and the same files');
  await call('POST', X + '/acme.lookahead/deploy', { version: '1.1.0' }, ana);
  r = await call('GET', X + '/updates', null, vi);
  ok(r.body.upstream.length === 1 && r.body.upstream[0].now === '1.1.0' && r.body.upstream[0].from === '1.0.0', 'the fork is told "upstream has 1.1.0"');
  const vendor = (version, licence) => ({ manifest: { ...pkg(version).manifest, key: 'vendor.gantt-pack', name: 'Vendor pack', author: { name: 'A vendor', verified: true }, ...(licence ? { licence } : {}) }, files: pkg(version).files, imported: true });
  ok((await call('POST', X + '/vendor.gantt-pack/versions', vendor('2.0.0'), ed)).status === 200, 'an imported package without a licence is stored');
  r = await call('POST', X + '/vendor.gantt-pack/fork', { key: 'acme.gantt-pack' }, ed);
  ok(r.status === 403 && /licence/.test(r.body.error), 'Customize of an imported package without an open licence: 403 naming the licence');
  ok((await call('POST', X + '/vendor.gantt-pack/versions', vendor('2.1.0', 'MIT'), ed)).status === 200, '2.1.0 is MIT');
  r = await call('POST', X + '/vendor.gantt-pack/fork', { key: 'acme.gantt-pack', version: '2.1.0' }, ed);
  ok(r.status === 200 && r.body.republish === true, 'the MIT version forks and may be republished');

  console.log('org storage');
  ok((await call('PUT', X + '/acme.lookahead/storage/trades', { value: ['civil', 'piping'] }, vi)).status === 403, 'a viewer cannot write org storage');
  ok((await call('PUT', X + '/acme.lookahead/storage/trades', { value: ['civil', 'piping'] }, ed)).status === 200, 'an editor writes org storage');
  ok((await call('GET', X + '/acme.lookahead/storage/trades', null, vi)).body.value.join() === 'civil,piping', 'a viewer reads it');
  r = await call('PUT', X + '/acme.lookahead/storage/big', { value: 'x'.repeat(70000) }, ed);
  ok(r.status === 413 && r.body.code === 'QUOTA_EXCEEDED', 'a value over 64 KB: 413 QUOTA_EXCEEDED');
  ok((await call('PUT', X + '/acme.lookahead/storage/trades', { value: null }, ed)).body.removed && (await call('GET', X + '/acme.lookahead/storage/trades', null, vi)).status === 404, 'null removes the value');
  await call('PUT', X + '/acme.lookahead/storage/trades', { value: ['civil'] }, ed);

  console.log('retention');
  ok((await call('DELETE', X + '/acme.lookahead', null, ed)).status === 403, 'an editor cannot remove');
  r = await call('DELETE', X + '/acme.lookahead', null, ana);
  ok(r.status === 200 && r.body.keepDays === 30, 'the owner removes it: kept 30 days');
  ok(!(await call('GET', X, null, vi)).body.packages.some(p => p.key === 'acme.lookahead'), 'a removed extension leaves the store list');
  r = await call('GET', X + '?removed=1', null, ana);
  const gone = r.body.packages.find(p => p.key === 'acme.lookahead');
  ok(gone && gone.removedAt && gone.live === null && gone.purgeAt.startsWith('2026-11-23'), 'listed with removed=1: not live, purge date 30 days on');
  ok((await call('POST', X + '/acme.lookahead/deploy', { version: '1.1.0' }, ana)).status === 409, 'a removed extension cannot be deployed');
  ok((await call('POST', X + '/acme.lookahead/versions', pkg('1.3.0'), ed)).status === 409, 'nor get a version');
  r = await call('GET', X + '/acme.lookahead/export', null, ana);
  ok(r.status === 200 && r.body.versions.length === 3 && r.body.data.trades.join() === 'civil', 'export first: every version and the org storage');
  ok((await call('POST', X + '/acme.lookahead/restore', null, ana)).status === 200 && (await call('GET', X, null, vi)).body.packages.some(p => p.key === 'acme.lookahead'), 'restore within 30 days brings it back');
  await call('DELETE', X + '/acme.lookahead', null, ana);
  clock += 31 * 86400000;
  [ana, ed, vi, bo] = [await signIn('ana@example.com'), await signIn('ed@example.com'), await signIn('vi@example.com'), await signIn('bo@example.com')]; // the 30-day sessions ran out with the clock
  ok(!(await call('GET', X + '?removed=1', null, ana)).body.packages.some(p => p.key === 'acme.lookahead'), 'after 30 days the package is purged');
  ok((await call('POST', X + '/acme.lookahead/restore', null, ana)).status === 404, 'and cannot be restored');
  const left = await db.all("SELECT key FROM ext_versions WHERE account_id = ? AND key = 'acme.lookahead' UNION ALL SELECT key FROM ext_data WHERE account_id = ? AND key = 'acme.lookahead'", A, A);
  ok(left.length === 0, 'its versions and data are gone from the database');

  console.log('static scan at version create (PLG-041)');
  const bad = (name, code) => ({ manifest: { ...pkg('5.0.0').manifest, key: 'acme.scan-' + name, name: 'Scan ' + name }, files: { 'board/index.html': b64('<!doctype html><script>\nlet a = 1;\n' + code + '\n</script>') } });
  for (const [name, code, rule] of [['eval', 'eval("2+2")', 'eval'], ['func', 'new Function("return 1")()', 'Function constructor'], ['imp', 'import("https://x.test/a.js")', 'dynamic import'],
    ['ctor', '(()=>{}).constructor("x")', 'constructor trick'], ['top', 'top.location = "https://x.test"', 'parent / top access'], ['parent', 'window.parent.postMessage(1, "*")', 'parent / top access'],
    ['blob', 'const z = "' + 'QUJD'.repeat(18000) + '";', 'base64 blob over 50 KB']]) {
    const res = await call('POST', X + '/acme.scan-' + name + '/versions', bad(name, code), ed);
    ok(res.status === 422 && res.body.findings.some(f => f.rule === rule && f.file === 'board/index.html' && f.line === 3), 'the scan refuses ' + rule + ' (422, file and line named)');
  }
  ok((await call('POST', X + '/acme.scan-ok/versions', bad('ok', 'const parent = document.body; parent.appendChild(document.createElement("p"));'), ed)).status === 200, 'DOM code with a local variable named parent passes the scan');
  ok((await call('GET', X + '/acme.scan-ok/versions', null, vi)).body.versions[0].scan.ok === true, 'the version keeps its scan result');
  ok((await call('GET', `/api/orgs/${A}/audit?action=extension`, null, ana)).body.rows.some(x => x.subject === 'refused acme.scan-eval@5.0.0'), 'a refused version is an audit row');

  console.log('policy F172 (PLG-041)');
  const P = X + '/policy';
  r = await call('GET', P, null, vi);
  ok(r.status === 200 && r.body.policy.allow === 'all' && r.body.policy.engineRules === true && r.body.killList.length === 0, 'a member reads the default policy (everything allowed) and the empty kill list');
  ok((await call('PUT', P, { policy: { blockT3: true } }, ed)).status === 403, 'an editor cannot change the policy');
  const T3 = (k, ver) => ({ manifest: { ...pkg(ver).manifest, key: k, name: k, scopes: ['schedule:read', 'files:export'] }, files: pkg(ver).files });
  await call('POST', X + '/acme.exporter/versions', T3('acme.exporter', '1.0.0'), ed);
  await call('POST', X + '/acme.exporter/versions', T3('acme.exporter', '1.1.0'), ed);
  const deploy = (k, v) => call('POST', X + '/' + k + '/deploy', { version: v, consent: true }, ana);
  const setP = (policy) => call('PUT', P, { policy }, ana);
  r = await setP({ blockT3: true, nonsense: 1, allow: 'nobody' });
  ok(r.status === 200 && r.body.policy.blockT3 === true && !('nonsense' in r.body.policy) && r.body.policy.allow === 'all' && r.body.changed.join() === 'blockT3', 'the owner sets block T3; unknown keys and bad values are dropped');
  r = await deploy('acme.exporter', '1.0.0');
  ok(r.status === 403 && r.body.code === 'blocked_t3', 'block T3 refuses a deploy that asks for files:export');
  await setP({ scopeCeiling: 'T2' });
  ok((await deploy('acme.exporter', '1.0.0')).body.code === 'scope_ceiling', 'a scope ceiling of T2 refuses a T3 extension');
  await setP({});
  ok((await deploy('acme.exporter', '1.0.0')).status === 200, 'with the switches off the same deploy goes through');
  await setP({ pins: { 'acme.exporter': '1.0.0' } });
  r = await deploy('acme.exporter', '1.1.0');
  ok(r.status === 403 && r.body.code === 'pinned', 'a pinned extension cannot deploy another version');
  await setP({ disabled: ['acme.exporter'] });
  ok((await deploy('acme.exporter', '1.1.0')).body.code === 'disabled', 'an extension switched off (emergency disable) cannot deploy');
  r = await call('GET', X, null, vi);
  ok(r.body.packages.find(p => p.key === 'acme.exporter').refused.code === 'disabled' && r.body.policy.disabled.join() === 'acme.exporter', 'the store list says why the live version may not run, with the policy');
  await call('POST', X + '/vendor.gantt-pack/versions', vendor('2.2.0', 'MIT'), ed);
  await setP({ allow: 'company' });
  ok((await deploy('vendor.gantt-pack', '2.2.0')).body.code === 'company_only', 'company only refuses an imported package');
  ok((await deploy('acme.gantt-pack', '2.1.0')).body.code === 'company_only', 'a Customize copy of an imported package stays imported: company only refuses it');
  ok((await deploy('acme.lookahead-site', '1.0.0')).status === 200, "company only lets the company's own (a fork of its own package) through");
  await setP({ allow: 'verified' });
  ok((await deploy('vendor.gantt-pack', '2.2.0')).body.code === 'verified_only', 'verified only: author.verified written in the uploaded manifest does not count');
  ok((await deploy('acme.lookahead-site', '1.0.0')).status === 200, "verified only still lets the company's own through");
  const plain = vendor('1.0.0', 'MIT');
  await call('POST', X + '/vendor.plain/versions', { ...plain, manifest: { ...plain.manifest, key: 'vendor.plain', author: { name: 'Someone' } } }, ed);
  ok((await deploy('vendor.plain', '1.0.0')).body.code === 'verified_only', 'verified only refuses an unverified imported package');
  r = await setP({ engineRules: false, devTools: false });
  ok(r.body.policy.engineRules === false && r.body.policy.devTools === false, 'engine rules and Dev Tools switch off (the app hides them, test:plg-policy)');
  await setP({});
  ok((await call('GET', `/api/orgs/${A}/audit?action=extension`, null, ana)).body.rows.some(x => x.subject === 'policy blockT3' && x.detail.after.blockT3 === true), 'a policy change is an audit row with before and after');

  console.log('kill list (PLG-041)');
  const ops = await signIn('ops@example.com');
  ok((await call('POST', '/api/extensions/kill-list', { key: 'acme.exporter', reason: 'leaks' }, ana)).status === 404, 'an organisation owner is not an instance admin: 404');
  r = await call('POST', '/api/extensions/kill-list', { key: 'acme.exporter', version: '1.1.0', reason: 'leaks dates' }, ops);
  ok(r.status === 200 && r.body.killList[0].version === '1.1.0', 'an instance admin kills acme.exporter@1.1.0');
  ok((await call('GET', '/api/extensions/kill-list', null, vi)).body.killList.length === 1 && (await call('GET', P, null, vi)).body.killList.length === 1, 'every signed-in app reads the kill list');
  r = await deploy('acme.exporter', '1.1.0');
  ok(r.status === 403 && r.body.code === 'killed' && /leaks dates/.test(r.body.error), 'a killed version cannot be deployed, with the reason');
  ok((await deploy('acme.exporter', '1.0.0')).status === 200, 'another version of the same extension still deploys');
  await call('POST', '/api/extensions/kill-list', { key: 'acme.exporter', reason: 'every version' }, ops);
  ok((await call('GET', X, null, vi)).body.packages.find(p => p.key === 'acme.exporter').refused.code === 'killed', 'killing every version marks the live one as refused in the store list');
  ok((await call('DELETE', '/api/extensions/kill-list/acme.exporter', null, ana)).status === 404, 'an owner cannot take it off');
  ok((await call('DELETE', '/api/extensions/kill-list/acme.exporter', null, ops)).body.killList.length === 1, 'an instance admin takes the every-version row off');
  const killRows = (await call('GET', `/api/orgs/${A}/audit?action=extension`, null, ana)).body.rows.map(x => x.subject);
  ok(['kill acme.exporter@1.1.0', 'kill acme.exporter', 'unkill acme.exporter'].every(s => killRows.includes(s)), 'kill and unkill are audit rows in the trail of the organisation that holds the extension');

  console.log('a stranger (organisation B) against organisation A');
  const K = 'vendor.gantt-pack';
  const attempts = [['GET', X], ['GET', X + '/updates'], ['GET', X + '/' + K + '/versions'], ['POST', X + '/' + K + '/versions', vendor('3.0.0')],
    ['GET', X + '/' + K + '/versions/2.0.0'], ['POST', X + '/' + K + '/deploy', { version: '2.0.0', consent: true }], ['POST', X + '/' + K + '/rollback', {}],
    ['POST', X + '/' + K + '/fork', { key: 'other.copy' }], ['POST', X + '/' + K + '/restore'], ['GET', X + '/' + K + '/export'], ['DELETE', X + '/' + K],
    ['GET', X + '/' + K + '/storage/a'], ['PUT', X + '/' + K + '/storage/a', { value: 1 }], ['GET', X + '/policy'], ['PUT', X + '/policy', { policy: { blockT3: true } }]];
  const leaks = [];
  for (const [method, path, body] of attempts) { const s = await call(method, path, body, bo); if (s.status !== 404) leaks.push(method + ' ' + path + ' -> ' + s.status); }
  ok(!leaks.length, `B gets 404 on all ${attempts.length} extension routes of A` + (leaks.length ? ': ' + leaks.join('; ') : ''));
  const unauth = [];
  for (const [method, path, body] of attempts) { const s = await call(method, path, body); if (s.status !== 401) unauth.push(method + ' ' + path + ' -> ' + s.status); }
  ok(!unauth.length, 'every extension route is signed in (401 without a session)' + (unauth.length ? ': ' + unauth.join('; ') : ''));
  ok((await call('GET', `/api/orgs/${B}/extensions`, null, bo)).body.packages.length === 0, "B's own store is empty: nothing of A shows");

  console.log('audit trail');
  const rows = (await call('GET', `/api/orgs/${A}/audit?action=extension`, null, ana)).body.rows.map(x => x.subject);
  ok(['version acme.lookahead@1.0.0', 'deploy acme.lookahead@1.0.0', 'rollback acme.lookahead@1.1.0', 'fork acme.lookahead@1.0.0', 'remove acme.lookahead', 'restore acme.lookahead', 'export acme.lookahead'].every(s => rows.includes(s)), 'every store write is an audit row (version, deploy, rollback, fork, remove, restore, export)');
} catch (e) { console.error(e); fails++; }
finally { srv.close(); await db.close(); }

console.log(fails ? `\ntest:server-ext FAILED: ${fails} failed, ${passed} passed` : `\ntest:server-ext passed: ${passed} checks`);
process.exit(fails ? 1 : 0);
