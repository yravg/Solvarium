// PLG-060 / PLG-063 screens: the app clients of the public store and of connectors (plugins/storePublic.js), driven against the real server
// (server/index.mjs on SQLite in memory), plus the pure parts the windows use: toCatalogue, the 'public' source in storeModel.listings,
// solxToSubmission from a real .solx and the category names the server and the Store window spell differently.
// Synthetic: "Acme Planning" is the demo org, outside.example the outside author. Usage: node scripts/test-plg-store-public.mjs
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { publicStore, connectors, toCatalogue, solxToSubmission, toClientCategory, toServerCategory } from '../src/plugins/storePublic.js';
import { listings, view, counts } from '../src/plugins/storeModel.js';
import { writeSolx, readSolx } from '../src/plugins/solx.js';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (c) passed++; else fails++; };

const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, now: () => Date.parse('2026-10-26T09:00:00Z'), admins: ['ops@example.com'], connectors: { secret: 'test-connector-seal', allowPrivate: true } });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
// the same contract as collab.js orgRequest, with a bearer session in place of the browser cookie
const requestAs = (session) => async (method, path, body) => {
  try {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch (e) { return { status: 0, body: { error: e.message } }; }
};
const linkFrom = (to) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && /signin=([\w-]+)/.exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await requestAs(null)('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
const enc = (s) => new TextEncoder().encode(s);

try {
  console.log('pure parts');
  ok(toClientCategory('import-export') === 'io' && toClientCategory('levelling') === 'resources' && toClientCategory('cost') === 'cost', 'server categories map to the Store window shelves');
  ok(toServerCategory('io') === 'import-export' && toServerCategory('resources') === 'levelling' && toServerCategory('risk') === 'risk', 'and back');
  const manifest = { key: 'tools.trade-first', name: 'Trade first', version: '1.0.0', apps: ['solvarium'], author: { name: 'Outside Dev', verified: true }, licence: 'MIT', description: 'Levels one trade before the next.',
    engine: [{ id: 'trade', point: 'priority.rule', file: 'rules/trade.js' }] };
  const solx = readSolx(writeSolx(manifest, { 'rules/trade.js': enc('return { order: input.activities.map(a => a.id) };') }));
  ok(solx.ok, 'a .solx made by writeSolx reads back', solx.errors);
  const body = solxToSubmission(solx.manifest, solx.files, { category: 'resources', summary: 'Trade by trade' });
  ok(Object.keys(body.files).join() === 'rules/trade.js' && Buffer.from(body.files['rules/trade.js'], 'base64').toString() .startsWith('return { order'), 'files go as base64, the manifest is not one of them');
  ok(body.category === 'levelling' && body.summary === 'Trade by trade' && !('notes' in body), 'the shelf goes out under the server name; empty fields stay out');

  console.log('public store through the client');
  const dev = await signIn('dev@outside.example'), ops = await signIn('ops@example.com'), ana = await signIn('ana@example.com');
  const P = publicStore({ request: requestAs(dev) }), Pops = publicStore({ request: requestAs(ops) }), Pana = publicStore({ request: requestAs(ana) });
  ok((await publicStore({ request: requestAs(null) }).me()).status === 401, 'signed out: the store answers 401 (F180 says sign in)');
  let r = await P.me();
  ok(r.status === 200 && r.body.author === null && r.body.admin === false, 'a new user has no author profile and is not a reviewer');
  ok((await P.submit(body)).status === 403, 'no profile: the submission is refused');
  ok((await P.saveAuthor({ handle: 'Bad Handle', name: 'X' })).status === 400, 'a handle with spaces is refused');
  r = await P.saveAuthor({ handle: 'outside-dev', name: 'Outside Dev' });
  ok(r.status === 200 && r.body.author.handle === 'outside-dev' && r.body.author.verified === false, 'author profile saved, not verified');
  r = await P.submit(body);
  ok(r.status === 200 && r.body.submission.status === 'pending', 'submission from the .solx waits for review', r.body);
  ok((await P.mine()).body.submissions.length === 1, 'My submissions lists it');
  ok((await P.queue()).status === 404, 'the review queue answers 404 to an author');
  ok((await Pops.me()).body.admin === true, 'ops@example.com is a reviewer (F180 shows the Review tab)');
  const q = (await Pops.queue()).body.submissions;
  ok(q.length === 1 && q[0].manifest.name === 'Trade first' && q[0].author.handle === 'outside-dev', 'the queue shows the manifest and the author');
  ok((await Pops.review(q[0].id, 'reject', '')).status === 400, 'a rejection without its reason is refused');
  ok((await Pops.review(q[0].id, 'approve')).status === 200, 'approved');
  r = await Pana.listings({ category: 'resources' });
  ok(r.status === 200 && r.body.listings.length === 1 && r.body.listings[0].kind === 'engine', 'listings filter by the Store window shelf; the listing carries its kind', r.body);
  const card = toCatalogue(r.body.listings[0]);
  ok(card.key === 'tools.trade-first' && card.version === '1.0.0' && card.author === 'Outside Dev' && card.verified === false && card.kind === 'engine' && card.tier === 'T0' && card.categories.join() === 'resources' && card.installs === 0,
    'toCatalogue: key, version, author, kind, tier, shelf, installs', card);
  ok((await Pana.version('tools.trade-first', '1.0.0')).body.files['rules/trade.js'] === body.files['rules/trade.js'], 'Get fetches the approved files byte for byte');

  console.log('Store model with the public source');
  const all = listings({ catalogue: [{ key: 'solvarium.offshore', name: 'Offshore calendars', version: '1.0.0', file: 'x.solx', categories: ['offshore'] }], pub: [card], installed: [] });
  const c = all.find(x => x.key === 'tools.trade-first');
  ok(c && c.sources.has('public') && c.publicKey === 'tools.trade-first' && !c.file, 'a public listing is a card with source public and its fetch key');
  ok(counts(all).resources === 1 && view(all, { category: 'resources' }).length === 1, 'it counts and filters on its shelf');
  const inst = listings({ pub: [card], installed: [{ key: 'tools.trade-first', version: '0.9.0', enabled: true, manifest: { ...manifest, version: '0.9.0' } }] }).find(x => x.key === 'tools.trade-first');
  ok(inst.update === '1.0.0' && !inst.sources.has('file'), 'installed here from the public store: an update to 1.0.0, not "from a file"');

  console.log('company install and rating');
  const A = (await requestAs(ana)('POST', '/api/orgs', { name: 'Acme Planning' })).body.id;
  ok((await Pana.rate('tools.trade-first', A, 5)).status === 403, 'rating before the company installed it is refused');
  r = await Pana.install(A, 'tools.trade-first');
  ok(r.status === 200 && r.body.version === '1.0.0' && r.body.deployed === false, 'Add to my company store copies 1.0.0 (deploy stays a separate step)', r.body);
  r = await Pana.rate('tools.trade-first', A, 4);
  ok(r.status === 200 && r.body.rating.average === 4 && r.body.rating.count === 1, 'the company rates it 4');
  ok((await Pana.updates(A)).body.updates.length === 0, 'no update notice while 1.0.0 is the latest');

  console.log('connectors and server runs through the client');
  ok(connectors({ request: requestAs(ana), org: null }).connected === false && (await connectors({ request: requestAs(ana), org: null }).list()).status === 0, 'no organisation: not connected, every call answers status 0');
  const C = connectors({ request: requestAs(ana), org: A });
  r = await C.list();
  ok(r.status === 200 && r.body.connectors.length === 0 && r.body.canStoreSecrets === true, 'an empty list; this server can seal secrets');
  r = await C.save('crm', { baseUrl: 'https://crm.example.com/v1', header: 'x-api-key', secret: 'sk-demo-0123456789' });
  ok(r.status === 200 && r.body.connector.secretSet === true && r.body.connector.hint === '...6789' && !JSON.stringify(r.body).includes('sk-demo'), 'saved; the answer shows the hint, never the secret', r.body);
  r = await C.save('crm', { baseUrl: 'https://crm.example.com/v2', header: 'x-api-key', secret: '' });
  ok(r.body.connector.baseUrl === 'https://crm.example.com/v2' && r.body.connector.secretSet === true, 'a blank secret keeps the stored one');
  ok((await connectors({ request: requestAs(dev), org: A }).list()).status === 404, 'a stranger to the organisation gets 404');
  const X = `/api/orgs/${A}/extensions`;
  const sync = { manifest: { key: 'acme.sync', name: 'CRM sync', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['connectors:crm'],
    commands: [{ id: 'pull', kind: 'js', file: 'pull.js', placements: [{ at: 'routine.cadence', cadence: 'hourly', run: 'server' }] }] }, files: { 'pull.js': Buffer.from('return 1;').toString('base64') } };
  ok((await requestAs(ana)('POST', X + '/acme.sync/versions', sync)).status === 200 && (await requestAs(ana)('POST', X + '/acme.sync/deploy', { version: '1.0.0', consent: true })).body.live === '1.0.0', 'a company extension with a server command goes live');
  r = await C.runs('acme.sync');
  ok(r.status === 200 && r.body.runs.length === 1 && r.body.runs[0].command === 'pull' && r.body.runs[0].cadence === 'hourly' && r.body.runs[0].status === null, 'Server runs lists pull, hourly, never run');
  ok((await C.remove('crm')).status === 200 && (await C.list()).body.connectors.length === 0, 'Remove deletes the connector');
} catch (e) { ok(false, 'threw: ' + (e && e.stack || e)); }
finally { srv.close(); if (db.close) await db.close(); }

console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
