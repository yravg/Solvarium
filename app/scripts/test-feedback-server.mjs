// F204 feedback inbox, the Node reference (server/feedback.mjs) on its own: the same hand-written cases as
// engine-rs/crates/solvarium-server/tests/feedback.rs, so both twins are pinned to one answer before the parity gate runs them side
// by side (app/scripts/server-rs/13-feedback.mjs). Runs on SQLite in memory, or on DATABASE_URL=postgres://... (scratch schema).
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createAuth } from '../../server/auth.mjs';
import { createFeedback, feedbackRoutes, cleanUrl, csvCell, validate } from '../../server/feedback.mjs';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const refused = async (p) => { try { await p; return null; } catch (e) { return [e.status, e.message]; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// pure parts
ok(cleanUrl('/#apiKey=1&Auth=2') === '/' && cleanUrl('/p?a=1&b=2#/projects') === '/p?a=1&b=2#/projects' && cleanUrl('/?code=9') === '/', 'cleanUrl drops secret-looking pairs only');
ok(csvCell('=SUM(A1)') === "'=SUM(A1)" && csvCell('a,"b"') === '"a,""b"""' && csvCell('plain') === 'plain', 'csvCell: formula guard and quoting');
const n = validate({ text: '  The total is wrong  ', screen: 'F204', url: '/app?token=abc&x=1#r=204&session=s1',
  context: { viewport: { w: 1440, h: 900.5 }, theme: 'dark', appVersion: '1.2.3', lang: 'en', extra: 1 },
  pins: [{ selector: ' #f204-list > li:nth-child(2) ', intent: 'wrong', note: 'sum', screen: 'F12', junk: true }] });
ok(n.text === 'The total is wrong' && n.url === '/app?x=1#r=204', 'validate trims the text and cleans the url');
ok(n.context === '{"viewport":{"w":1440,"h":0},"theme":"dark","appVersion":"1.2.3","lang":"en"}', 'validate rebuilds context from known fields (Rust: the same text)');
ok(n.pins === '[{"n":1,"selector":"#f204-list > li:nth-child(2)","screen":"F12","intent":"wrong","label":"","note":"sum"}]', 'validate rebuilds pins (Rust: the same text)');

// routes: the patterns the Rust table carries in the same order
ok(same(feedbackRoutes({}).map(([m, re]) => m + ' ' + re.source), ['GET ^\\/api\\/feedback\\/export$', 'GET ^\\/api\\/feedback$', 'POST ^\\/api\\/feedback$', 'PATCH ^\\/api\\/feedback\\/(FB-[0-9a-f]{12})$']), 'route rows equal engine-rs routes.rs');

// the service on a real database
const db = await openTestDb();
await migrate(db);
const T0 = Date.parse('2026-01-01T00:00:00.000Z');
const auth = createAuth({ db, now: () => T0 });
const fb = createFeedback({ db, auth, admins: [' Admin@Feedback.test '], now: () => T0 });
const user = async (id, email, org, role = 'owner') => {
  await db.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', id, email, id, '2026-01-01T00:00:00.000Z');
  if (org) {
    if (!(await db.get('SELECT id FROM accounts WHERE id = ?', org))) await db.run('INSERT INTO accounts (id, name, created_at) VALUES (?, ?, ?)', org, 'Org ' + org, '2026-01-01T00:00:00.000Z');
    await db.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', org, id, role, '2026-01-01T00:00:00.000Z');
  }
  return { id, email, name: id };
};
const owner = await user('owner', 'owner@feedback.test', 7), other = await user('other', 'other@feedback.test', 8), admin = await user('admin', 'admin@feedback.test', 9);
const q = (s) => new URLSearchParams(s);

ok(same(await refused(fb.send(owner, { text: '  ' })), [400, 'Write the note: 1 to 4000 characters.']), 'empty text: 400');
ok(same(await refused(fb.send(null, { text: 'x' })), [401, 'Sign in first.']), 'signed out: 401');
ok(same(await refused(fb.send(other, { text: 'x', orgId: 7 })), [404, 'Not found.']), 'a stranger cannot post into another organisation');
const sent = await fb.send(owner, { text: 'Total is off', orgId: '7', screen: 'F12', url: '/?token=t1#r=12',
  context: { viewport: { w: 1440, h: 900 }, theme: 'light', appVersion: '1.0.0', lang: 'en' },
  pins: [{ selector: '[data-testid="f12-total"]', intent: 'wrong', note: 'should be 43', screen: 'F12' }] });
ok(/^FB-[0-9a-f]{12}$/.test(sent.id) && sent.orgId === 7 && sent.status === 'open' && sent.createdAt === '2026-01-01T00:00:00.000Z', 'send: id FB-<12 hex>, numeric orgId, open');
ok((await fb.send(other, { text: 'Loose note' })).orgId === null, 'a note without orgId or tenant belongs to no organisation');
ok((await fb.send(other, { text: 'Tenant note' }, '8')).orgId === 8, 'a note on the tenant host of a member belongs to that organisation');

const page = await fb.list(owner, q('org=7'));
ok(page.total === 1 && page.page === 1 && page.limit === 50 && page.rows[0].url === '/#r=12' && page.rows[0].author === 'owner' && page.rows[0].pins[0].n === 1, 'owner reads the inbox; the token pair is gone');
ok(same(await refused(fb.list(other, q('org=7'))), [404, 'Not found.']), 'a non-member: 404');
ok(same(await refused(fb.list(owner, q(''))), [403, 'Pick an organisation: only its owner reads its feedback.']), 'no org and not an admin: 403');
ok((await fb.list(admin, q(''))).total === 3, 'a server admin reads every note');
ok(same(await refused(fb.list(owner, q('org=7&status=closed'))), [400, 'status must be open, in_progress, fixed or wont_fix.']), 'bad status filter: 400');
await db.run("INSERT INTO members (account_id, user_id, role, created_at) VALUES (7, 'other', 'editor', '2026-01-01T00:00:00.000Z')");
ok(same(await refused(fb.list(other, q('org=7'))), [403, 'Only the organisation owner reads feedback.']), 'an editor sends but does not read: 403');
ok(same(await refused(fb.setStatus(owner, sent.id, { status: 'closed' })), [400, 'status must be open, in_progress, fixed or wont_fix.']), 'bad status: 400');
ok(same(await refused(fb.setStatus(owner, sent.id, { status: 'fixed', commit: 'xyz' })), [400, 'commit must be empty or 7 to 40 hex characters.']), 'EXT-009: bad commit: 400');
{ const r = await fb.setStatus(owner, sent.id, { status: 'fixed', note: '  totals fixed ', commit: 'abc1234', by: 'worker-1' });
  ok(r.status === 'fixed' && r.note === 'totals fixed' && r.commit === 'abc1234' && r.by === 'worker-1', 'EXT-009: shared status in and out, with note, commit, by'); }
ok((await db.get('SELECT status FROM feedback WHERE id = ?', sent.id)).status === 'done', 'EXT-009: the database keeps the old name (migration safe)');
ok((await fb.list(owner, q('org=7&status=fixed'))).total === 1, 'EXT-009: filter by a shared name');
{ const r = await fb.setStatus(owner, sent.id, { status: 'triaged' }); ok(r.status === 'in_progress' && r.by === 'owner@feedback.test', 'a legacy name is accepted and answered with the shared name'); }
ok(same(await refused(fb.setStatus(owner, 'FB-000000000000', { status: 'done' })), [404, 'Not found.']), 'unknown id: 404');
const loose = (await fb.list(admin, q('status=open'))).rows.find(r => r.text === 'Loose note');
ok(same(await refused(fb.setStatus(owner, loose.id, { status: 'done' })), [404, 'Not found.']), 'a note outside any organisation is hidden from an owner: 404');

const csv = (await fb.exportFile(owner, q('org=7'))).file;
const lines = csv.bytes.split('\r\n');
ok(csv.type === 'text/csv; charset=utf-8' && csv.name === 'solvarium-feedback.csv' && lines[0] === 'id,status,created_at,updated_at,org_id,author,email,screen,url,text,pins', 'export csv: header');
ok(lines[1] === `${sent.id},in_progress,2026-01-01T00:00:00.000Z,2026-01-01T00:00:00.000Z,7,owner,owner@feedback.test,F12,/#r=12,Total is off,"#1 [wrong] [data-testid=""f12-total""] - should be 43"`, 'export csv: the row as tests/feedback.rs expects it');
const js = (await fb.exportFile(owner, q('org=7&format=json'))).file;
ok(js.type === 'application/json; charset=utf-8' && JSON.parse(js.bytes).rows[0].id === sent.id, 'export json');
ok(same(await refused(fb.exportFile(owner, q('org=7&format=xml'))), [400, 'format must be csv or json.']), 'export bad format: 400');

const busy = await user('busy', 'busy@feedback.test', null);
for (let i = 0; i < 20; i++) await fb.send(busy, { text: 'note ' + i });
ok(same(await refused(fb.send(busy, { text: 'one more' })), [429, 'You can send 20 notes an hour.']), '20 notes an hour, then 429');
await db.close();

console.log(failed ? `\n${failed} FAILED` : '\nall feedback server checks passed');
process.exit(failed ? 1 : 0);
