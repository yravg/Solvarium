// PLG-060: the public extension store over real HTTP on a throwaway database (SQLite in memory, or PostgreSQL through test:server-pg).
// One outside author is published end to end: author profile, submission (manifest check, static scan, key ownership, version order),
// the review queue (instance admins only; a rejection carries its reason), approval -> listing, an organisation installs it into its own
// store (source 'public'), the F172 'verified only' policy refuses the deploy until an admin verifies the author, then deploys; ratings one
// per organisation after install; update notices; the public-store switch; audit rows. Synthetic: "Acme Planning" is the demo org.
// Usage: npm run test:plg-public-store
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0, passed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passed++; else fails++; };

let clock = Date.parse('2026-10-25T09:00:00Z');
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
  return { status: res.status, body: json };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin'), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const pkg = (version, extra = {}, code = 'return { order: input.activities.map(a => a.id) };') => ({
  manifest: { key: 'tools.trade-first', name: 'Trade first', version, apps: ['solvarium'], author: { name: 'Outside Dev', verified: true }, licence: 'MIT',
    engine: [{ id: 'trade', point: 'priority.rule', file: 'rules/trade.js' }], ...extra },
  files: { 'rules/trade.js': b64(code) },
  notes: 'Release ' + version, category: 'levelling', summary: 'Levels one trade before the next.',
});

try {
  const dev = await signIn('dev@outside.example'), rival = await signIn('rival@outside.example'), ops = await signIn('ops@example.com');
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), cy = await signIn('cy@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Acme Planning' }, ana)).body.id;
  const C = (await call('POST', '/api/orgs', { name: 'Other org' }, cy)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  ok(A && C && A !== C, 'organisation Acme Planning (owner ana, viewer vi), another organisation (cy); the author belongs to neither');

  console.log('author profile');
  ok((await call('GET', '/api/store/listings')).status === 401, 'signed out: 401');
  let r = await call('POST', '/api/store/submissions', pkg('1.0.0'), dev);
  ok(r.status === 403 && /author profile/.test(r.body.error), 'no author profile: a submission is refused (' + r.status + ')');
  ok((await call('PUT', '/api/store/me', { handle: 'X', name: 'Outside Dev' }, dev)).status === 400, 'a handle with capitals: 400');
  r = await call('PUT', '/api/store/me', { handle: 'outside-dev', name: 'Outside Dev' }, dev);
  ok(r.status === 200 && r.body.author.handle === 'outside-dev' && r.body.author.verified === false, 'the author creates the profile outside-dev, not verified');
  ok((await call('PUT', '/api/store/me', { handle: 'outside-dev', name: 'Rival' }, rival)).status === 409, 'the same handle twice: 409');
  await call('PUT', '/api/store/me', { handle: 'rival', name: 'Rival' }, rival);

  console.log('submissions');
  r = await call('POST', '/api/store/submissions', pkg('1.0.0', {}, 'return eval("1");'), dev);
  ok(r.status === 422 && r.body.findings.some(f => f.rule === 'eval'), 'the static scan refuses eval (422)');
  r = await call('POST', '/api/store/submissions', { ...pkg('1.0.0'), manifest: { ...pkg('1.0.0').manifest, scopes: ['schedule:write'] } }, dev);
  ok(r.status === 400 && /not needed/.test(r.body.error), 'a scope the package cannot use: 400 (the app validator)');
  ok((await call('POST', '/api/store/submissions', { ...pkg('1.0.0'), category: 'games' }, dev)).status === 400, 'an unknown category: 400');
  r = await call('POST', '/api/store/submissions', pkg('1.0.0'), dev);
  ok(r.status === 200 && r.body.submission.status === 'pending', 'tools.trade-first@1.0.0 is pending');
  ok((await call('POST', '/api/store/submissions', pkg('1.0.0'), dev)).status === 409, 'the same version twice: 409');
  ok((await call('POST', '/api/store/submissions', pkg('2.0.0'), rival)).status === 403, 'another author cannot submit a key it does not own: 403');
  ok((await call('GET', '/api/store/listings', null, ana)).body.listings.length === 0, 'nothing is listed before review');
  ok((await call('GET', '/api/store/listings/tools.trade-first', null, ana)).status === 404, 'the listing is 404 before review');

  console.log('review queue');
  ok((await call('GET', '/api/store/review', null, dev)).status === 404, 'the author cannot see the review queue (404)');
  ok((await call('GET', '/api/store/review', null, ana)).status === 404, 'an org owner cannot see it either (404)');
  r = await call('GET', '/api/store/review', null, ops);
  const sub1 = r.body.submissions[0];
  ok(r.status === 200 && r.body.submissions.length === 1 && sub1.checks.scan.ok && sub1.checks.scopes.length === 0 && sub1.author.handle === 'outside-dev', 'an instance admin sees the queue with the checks');
  ok(sub1.manifest.author.verified === undefined && sub1.manifest.author.name === 'Outside Dev', 'the uploader\'s author.verified claim is dropped');
  ok((await call('POST', `/api/store/submissions/${sub1.id}/review`, { decision: 'reject' }, ops)).status === 400, 'a rejection without a reason: 400');
  ok((await call('POST', `/api/store/submissions/${sub1.id}/review`, { decision: 'approve' }, dev)).status === 404, 'the author cannot approve its own (404)');
  r = await call('POST', `/api/store/submissions/${sub1.id}/review`, { decision: 'reject', reason: 'Say what the rule does in the notes.' }, ops);
  ok(r.status === 200 && r.body.submission.status === 'rejected', 'the admin rejects 1.0.0 with a reason');
  r = await call('GET', '/api/store/submissions', null, dev);
  ok(r.body.submissions[0].reason === 'Say what the rule does in the notes.', 'the author reads the reason');
  ok((await call('POST', `/api/store/submissions/${sub1.id}/review`, { decision: 'approve' }, ops)).status === 409, 'a reviewed submission cannot be reviewed again: 409');
  ok((await call('POST', '/api/store/submissions', pkg('0.9.0'), dev)).status === 409, 'a lower version than the last one: 409');
  r = await call('POST', '/api/store/submissions', pkg('1.0.1'), dev);
  const sub2 = r.body.submission;
  r = await call('POST', `/api/store/submissions/${sub2.id}/review`, { decision: 'approve' }, ops);
  ok(r.status === 200 && r.body.submission.status === 'approved', 'the admin approves 1.0.1');

  console.log('listing');
  r = await call('GET', '/api/store/listings?category=levelling', null, ana);
  const L = r.body.listings[0];
  ok(r.body.listings.length === 1 && L.key === 'tools.trade-first' && L.latest === '1.0.1' && L.author.verified === false && L.installs === 0 && L.rating.count === 0, 'listed under levelling: latest 1.0.1, author not verified, no installs, no rating');
  ok((await call('GET', '/api/store/listings?q=trade', null, ana)).body.listings.length === 1 && (await call('GET', '/api/store/listings?q=nothing', null, ana)).body.listings.length === 0, 'search by name');
  r = await call('GET', '/api/store/listings/tools.trade-first', null, ana);
  ok(r.body.listing.versions.map(v => v.version).join() === '1.0.1', 'the detail lists only approved versions');
  ok((await call('GET', '/api/store/listings/tools.trade-first/versions/1.0.0', null, ana)).status === 404, 'a rejected version cannot be downloaded');
  r = await call('GET', '/api/store/listings/tools.trade-first/versions/1.0.1', null, ana);
  ok(r.status === 200 && Buffer.from(r.body.files['rules/trade.js'], 'base64').toString().includes('input.activities'), 'the approved version downloads with its files');

  console.log('install into an organisation');
  ok((await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first' }, vi)).status === 403, 'a viewer cannot install: 403');
  ok((await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first' }, dev)).status === 404, 'a stranger to the organisation: 404');
  ok((await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.nothing' }, ana)).status === 404, 'an unknown listing: 404');
  await call('PUT', `/api/orgs/${A}/extensions/policy`, { publicStore: false }, ana);
  r = await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first' }, ana);
  ok(r.status === 403 && r.body.code === 'public_store_off', 'the policy switch "public store off" refuses the install');
  await call('PUT', `/api/orgs/${A}/extensions/policy`, { publicStore: true, allow: 'verified' }, ana);
  r = await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first' }, ana);
  ok(r.status === 200 && r.body.version === '1.0.1' && r.body.verified === false, 'Acme Planning installs 1.0.1 into its store');
  r = await call('GET', `/api/orgs/${A}/extensions`, null, ana);
  const P = r.body.packages.find(p => p.key === 'tools.trade-first');
  ok(P && P.source === 'public' && P.imported && P.versions.join() === '1.0.1' && !P.live, 'the org store holds it as an imported public package, not live yet');
  r = await call('POST', `/api/orgs/${A}/extensions/tools.trade-first/deploy`, { version: '1.0.1' }, ana);
  ok(r.status === 403 && r.body.code === 'verified_only', '"verified only" refuses the deploy while the author is not verified');
  ok((await call('PUT', '/api/store/authors/outside-dev/verified', { verified: true }, ana)).status === 404, 'an org owner cannot verify an author (404)');
  r = await call('PUT', '/api/store/authors/outside-dev/verified', { verified: true }, ops);
  ok(r.status === 200 && r.body.author.verified === true, 'the instance admin verifies outside-dev');
  r = await call('POST', `/api/orgs/${A}/extensions/tools.trade-first/deploy`, { version: '1.0.1' }, ana);
  ok(r.status === 200 && r.body.live === '1.0.1', 'now the deploy passes: 1.0.1 is live in Acme Planning');
  ok((await call('GET', '/api/store/listings/tools.trade-first', null, cy)).body.listing.author.verified === true, 'the listing shows the verified badge');
  r = await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first' }, ana);
  ok(r.status === 200 && (await call('GET', '/api/store/listings/tools.trade-first', null, ana)).body.listing.installs === 1, 'installing again is harmless and counts one install per organisation');
  // a company package of its own with the same key cannot be replaced by the public one (and vice versa)
  await call('PUT', '/api/store/me', { handle: 'ana', name: 'Ana' }, ana);
  r = await call('POST', `/api/orgs/${A}/extensions/tools.trade-first/versions`, pkg('1.0.2'), ana);
  ok(r.status === 409, 'the org cannot add its own version to the public package: 409');
  await call('POST', `/api/orgs/${C}/extensions/tools.trade-first/versions`, pkg('5.0.0'), cy);
  ok((await call('POST', `/api/orgs/${C}/store/install`, { key: 'tools.trade-first' }, cy)).status === 409, 'an org with its own package of that key cannot install the public one: 409');

  console.log('ratings');
  r = await call('POST', '/api/store/listings/tools.trade-first/ratings', { org: C, stars: 5 }, cy);
  ok(r.status === 403 && /Install/.test(r.body.error), 'no install, no rating: 403');
  ok((await call('POST', '/api/store/listings/tools.trade-first/ratings', { org: A, stars: 7 }, ana)).status === 400, 'stars outside 1..5: 400');
  ok((await call('POST', '/api/store/listings/tools.trade-first/ratings', { org: A, stars: 5 }, vi)).status === 403, 'a viewer does not rate for the company: 403');
  await call('POST', '/api/store/listings/tools.trade-first/ratings', { org: A, stars: 5, text: 'Saved us a day.' }, ana);
  r = await call('POST', '/api/store/listings/tools.trade-first/ratings', { org: A, stars: 4, text: 'Good.' }, ana);
  ok(r.status === 200 && r.body.rating.count === 1 && r.body.rating.average === 4, 'one rating per organisation: the second replaces the first (4.0, 1 rating)');
  r = await call('GET', '/api/store/listings/tools.trade-first', null, cy);
  ok(r.body.listing.ratings.length === 1 && r.body.listing.ratings[0].text === 'Good.' && !('org' in r.body.listing.ratings[0]) && !JSON.stringify(r.body.listing.ratings).includes('Acme'), 'ratings show stars and text, never the company');

  console.log('updates');
  r = await call('POST', '/api/store/submissions', { ...pkg('1.1.0'), notes: 'Ties by duration.' }, dev);
  await call('POST', `/api/store/submissions/${r.body.submission.id}/review`, { decision: 'approve' }, ops);
  r = await call('GET', `/api/orgs/${A}/store/updates`, null, vi);
  ok(r.status === 200 && r.body.updates.length === 1 && r.body.updates[0].installed === '1.0.1' && r.body.updates[0].latest === '1.1.0', 'the organisation sees 1.0.1 -> 1.1.0');
  ok((await call('GET', `/api/orgs/${A}/store/updates`, null, dev)).status === 404, 'a stranger reads no update notices (404)');
  await call('POST', `/api/orgs/${A}/store/install`, { key: 'tools.trade-first', version: '1.1.0' }, ana);
  ok((await call('GET', `/api/orgs/${A}/store/updates`, null, ana)).body.updates.length === 0, 'after installing 1.1.0 there is no update notice');

  console.log('audit');
  const store = await db.get("SELECT account_id FROM community_apps WHERE app = 'store:solvarium'");
  const rows = (await db.all("SELECT subject FROM audit_log WHERE account_id = ? AND action = 'store' ORDER BY id", store.account_id)).map(x => x.subject);
  ok(['author outside-dev', 'submit tools.trade-first@1.0.0', 'reject tools.trade-first@1.0.0', 'approve tools.trade-first@1.0.1', 'verify outside-dev', 'rate tools.trade-first'].every(s => rows.includes(s)), 'the store trail holds author, submit, reject, approve, verify and rate rows');
  const orgRows = (await db.all('SELECT action, subject FROM audit_log WHERE account_id = ? ORDER BY id', A)).map(x => x.action + ' ' + x.subject);
  ok(orgRows.includes('store install tools.trade-first@1.0.1') && orgRows.includes('extension version tools.trade-first@1.0.1') && orgRows.includes('extension deploy tools.trade-first@1.0.1'), 'the organisation trail holds the install, the version and the deploy');
} catch (e) { fails++; console.error(e); }

srv.close(); await db.close();
console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
