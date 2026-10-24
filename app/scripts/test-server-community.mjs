// COM-001 / COM-005 / COM-007: the community service (server/community.mjs) over real HTTP on a throwaway database (SQLite, or
// PostgreSQL with DATABASE_URL). Tenant isolation, staff-only and read-only channels, status audit, the sanitiser allow-list, rate
// limits, comments one level deep, reactions, subscriptions and notifications; then the status sync and moderation sections.
// Usage: node --no-warnings scripts/test-server-community.mjs
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { sanitise } from '../../server/community.mjs';
import { buildConstruction } from '../src/engine/engine.js';
import { buildReproPack } from '../src/community/repro.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

let clock = Date.parse('2026-10-24T08:00:00Z');
const tick = (min) => { clock += min * 60000; };
const mailer = memoryMailer(), db = await openTestDb();
const STAFF = 'staff@solvarium.test';
const srv = createServer(createApp({ db, mailer, now: () => clock, admins: [STAFF] }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1];
};
const C = '/api/community';
const post = (s, b) => call('POST', C + '/posts', { channel: 'cpm', type: 'question', title: 'A question', body: '<p>Body</p>', ...b }, s);

try {
  const ana = await signIn('ana@acme.test'), vi = await signIn('vi@acme.test'), ed = await signIn('ed@acme.test'), bo = await signIn('bo@other.test'), st = await signIn(STAFF);
  const A = (await call('POST', '/api/orgs', { name: 'Acme Planning' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Other Org' }, bo)).body.id;
  for (const [email, role, who] of [['vi@acme.test', 'viewer', vi], ['ed@acme.test', 'editor', ed]]) {
    await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    const inv = [...mailer.outbox].reverse().find(x => x.to === email);
    await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, who);
  }

  console.log('channels');
  ok((await call('GET', C + '/channels')).status === 401, 'signed out: 401');
  const chs = (await call('GET', C + '/channels', null, ana)).body;
  const ids = chs.groups.flatMap(g => g.channels.map(c => c.id));
  ok(chs.groups.map(g => g.name).join() === 'Community,Integrations,Blog,Help' && ids.length === 20, 'four groups, 20 channels');
  ok(chs.groups[1].badge === 'in progress' && chs.groups[2].channels.every(c => c.staffOnly) && chs.groups[3].channels.every(c => c.readOnly), 'Integrations badge, Blog staff-only, Help read-only');
  ok(chs.staff === false && (await call('GET', C + '/channels', null, st)).body.staff === true, 'staff flag from the instance admins');
  ok(chs.types.calc === 'Calculation question' && chs.types.howto === 'How do I' && chs.statuses.length === 6, 'types and statuses listed');
  ok((await call('GET', C + '/channels?app=hub', null, ana)).status === 404, 'another app key is another tenant: 404 here');

  console.log('posts and channel flags');
  const p1 = await post(ana, { title: 'Total float goes negative after an FNLT', body: '<p>Set Finish On or Before on M40.</p>' });
  ok(p1.status === 200 && p1.body.channel === 'cpm' && p1.body.status === '' && p1.body.company === null && p1.body.author === 'ana', 'a member posts a question; no company shown by default');
  ok((await post(ana, { channel: 'rel', title: 'Release 1' })).status === 403, 'Release notes is staff-only: a member gets 403');
  ok((await post(st, { channel: 'rel', type: 'announcement', title: 'Release 1' })).status === 200, 'staff posts an announcement in Release notes');
  ok((await post(ana, { channel: 'docs', title: 'A page' })).status === 403, 'Documentation is read-only for a member');
  ok((await post(ana, { type: 'announcement', title: 'Hear this' })).status === 403, 'an announcement is staff only');
  ok((await post(ana, { channel: 'nope' })).status === 400 && (await post(ana, { type: 'nope' })).status === 400 && (await post(ana, { title: 'x' })).status === 400, 'unknown channel, unknown type, short title: 400');
  ok((await post(ana, { body: '<script>x()</script>' })).status === 400, 'a body that is empty after the sanitiser: 400');
  const withCo = await post(ed, { title: 'Company shown', showCompany: true });
  ok(withCo.body.company === 'Acme Planning', 'the poster can show the company (decision 10.8)');
  tick(61);

  console.log('calculation question and repro pack');
  const pack = buildReproPack(buildConstruction(), { stamp: 'day grid' });
  ok((await post(ana, { type: 'calc', title: 'Why is A17 critical?' })).status === 400, 'a calculation question without a repro pack: 400');
  const calc = await post(ana, { type: 'calc', title: 'Why is A17 critical?', repro: pack });
  ok(calc.status === 200 && calc.body.repro.activities === 30 && calc.body.repro.resultHash === pack.resultHash, 'with the pack: list row shows 30 activities and the result hash');
  const changed = JSON.parse(JSON.stringify(pack)); changed.project.activities[2].dur += 2;
  ok((await post(ana, { type: 'calc', title: 'Changed pack', repro: changed })).status === 400, 'a pack changed after it was built: 400');
  const full = (await call('GET', C + '/posts/' + calc.body.id, null, bo)).body;
  ok(full.post.reproPack && full.post.reproPack.packHash === pack.packHash, 'the post detail carries the whole pack to open in a sandbox');

  console.log('tenant isolation');
  const co = await post(ana, { org: A, title: 'Internal: our calendar question' });
  ok(co.status === 200 && co.body.org === A, 'a company post in organisation A');
  ok((await post(bo, { org: A, title: 'Sneak in' })).status === 404, 'a stranger cannot post into organisation A');
  ok((await call('GET', C + '/posts/' + co.body.id, null, bo)).status === 404, 'organisation B gets 404 for it');
  ok((await call('GET', C + '/posts/' + co.body.id, null, vi)).status === 200, 'a viewer of A reads it');
  ok(!(await call('GET', C + '/posts', null, bo)).body.posts.some(x => x.id === co.body.id), 'it is not in B\'s list');
  ok((await call('GET', C + '/posts', null, vi)).body.posts.some(x => x.id === co.body.id), 'it is in A\'s list');
  ok((await call('GET', C + '/posts?org=' + A, null, bo)).status === 404, 'B asking for A\'s company list: 404');
  ok((await call('POST', C + '/posts/' + co.body.id + '/comments', { body: 'hi' }, bo)).status === 404, 'B cannot comment on it');
  ok((await call('POST', C + '/posts/' + co.body.id + '/react', { kind: 'same' }, bo)).status === 404, 'B cannot react to it');
  ok((await call('POST', C + '/subscriptions', { target: 'post:' + co.body.id }, bo)).status === 404, 'B cannot follow it');
  ok((await call('POST', C + '/reports', { postId: co.body.id, reason: 'spam spam' }, bo)).status === 404, 'B cannot report it');
  ok((await call('GET', C + '/posts?app=hub', null, ana)).status === 404, 'app key hub: 404');

  console.log('sanitiser allow-list');
  const S = [
    ['<p>Hi <strong>there</strong></p>', '<p>Hi <strong>there</strong></p>'],
    ['<script>alert(1)</script><p>x</p>', '<p>x</p>'],
    ['<SCRIPT src=//x></SCRIPT>ok', 'ok'],
    ['<img src=x onerror=alert(1)>text', 'text'],
    ['<p onclick="alert(1)" style="x">p</p>', '<p>p</p>'],
    ['<a href="javascript:alert(1)">j</a>', '<a>j</a>'],
    ['<a href="&#106;avascript:alert(1)">e</a>', '<a>e</a>'],
    ['<a href="java\tscript:alert(1)">t</a>', '<a>t</a>'],
    ['<a href="data:text/html,x">d</a>', '<a>d</a>'],
    ['<a href="https://example.test/?a=1&b=2" target=_blank>l</a>', '<a href="https://example.test/?a=1&b=2" rel="noopener nofollow">l</a>'],
    ['<a href=mailto:help@example.test>m</a>', '<a href="mailto:help@example.test" rel="noopener nofollow">m</a>'],
    ['<iframe src=//x></iframe><svg onload=alert(1)><circle/></svg>z', 'z'],
    ['<style>body{}</style><b>b', '<b>b</b>'],
    ['<em>open <code>a < b</code>', '<em>open <code>a &lt; b</code></em>'],
    ['</p>stray<br/>line', 'stray<br>line'],
    ['<scr<script>ipt>alert(1)</script>', '&lt;scr'],
    ['<!-- <script>x</script> -->c', 'c'],
    ['"quoted" & <unknown>kept</unknown>', '&quot;quoted&quot; &amp; kept'],
    ['<ul><li>one<li>two</ul>', '<ul><li>one<li>two</li></li></ul>'],
  ];
  for (const [inp, want] of S) { const got = sanitise(inp); ok(got === want, JSON.stringify(inp).slice(0, 48) + ' -> ' + JSON.stringify(got)); }
  const dirty = await post(vi, { title: 'Dirty', body: '<p>ok</p><img src=x onerror=alert(1)><a href="javascript:x">y</a>' });
  ok(dirty.status === 200 && (await call('GET', C + '/posts/' + dirty.body.id, null, vi)).body.post.body === '<p>ok</p><a>y</a>', 'the stored body is the sanitised one');
  tick(61);

  console.log('comments, one reply level, reactions, answer');
  const pid = p1.body.id;
  const c1 = await call('POST', C + '/posts/' + pid + '/comments', { body: '<p>Does M40 have an FNLT?</p>' }, vi);
  const c2 = await call('POST', C + '/posts/' + pid + '/comments', { body: 'Yes it does', parentId: c1.body.id }, ana);
  const c3 = await call('POST', C + '/posts/' + pid + '/comments', { body: 'Reply to the reply', parentId: c2.body.id }, ed);
  ok(c1.status === 200 && c2.body.parentId === c1.body.id && c3.body.parentId === c1.body.id, 'a reply to a reply hangs on the first reply (one level)');
  ok((await call('POST', C + '/posts/' + pid + '/comments', { body: 'x', parentId: 999999 }, ed)).status === 404, 'reply to a missing comment: 404');
  const sc = await call('POST', C + '/posts/' + pid + '/comments', { body: 'Negative float is expected: @vi see the late dates.' }, st);
  let det = (await call('GET', C + '/posts/' + pid, null, ana)).body;
  ok(sc.body.staff && det.post.staffReplied && det.post.replies === 4, 'a staff reply marks "Solvarium team replied", 4 replies');
  const r1 = await call('POST', C + '/posts/' + pid + '/react', { kind: 'same' }, vi);
  await call('POST', C + '/posts/' + pid + '/react', { kind: 'same' }, ed);
  ok(r1.body.mine === true && (await call('GET', C + '/posts/' + pid, null, ana)).body.post.reactions.same === 2, '"I see this too" counts 2');
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: 'same' }, vi)).body.reactions.same === 1, 'a second press takes it back');
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: 'helpful', commentId: sc.body.id }, ana)).body.reactions.helpful === 1, 'helpful on a reply');
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: 'same', commentId: sc.body.id }, ana)).status === 400, '"I see this too" on a reply: 400');
  ok((await call('POST', C + '/posts/' + pid + '/accept', { commentId: sc.body.id }, ed)).status === 403, 'someone else cannot mark the answer');
  ok((await call('POST', C + '/posts/' + pid + '/accept', { commentId: sc.body.id }, ana)).body.accepted === sc.body.id, 'the poster marks the staff reply as the answer');
  ok((await call('POST', C + '/posts/' + pid, { body: '<p>hijack</p>' }, ed)).status === 403, 'someone else cannot edit the post');
  ok((await call('POST', C + '/posts/' + pid, { body: '<p>Set FNLT on M40.<script>x</script></p>' }, ana)).body.excerpt === 'Set FNLT on M40.', 'the author edits; the edit is sanitised');

  console.log('notifications and subscriptions');
  const anaN = (await call('GET', C + '/notifications', null, ana)).body;
  ok(anaN.notifications.filter(x => x.kind === 'comment' && x.postId === pid).length === 3, 'the poster follows the post: 3 reply notifications (not her own)');
  const viN = (await call('GET', C + '/notifications', null, vi)).body;
  ok(viN.notifications.some(x => x.kind === 'mention' && x.postId === pid), '@vi is notified of the mention');
  ok((await call('POST', C + '/subscriptions', { target: 'channel:lev' }, vi)).body.subscriptions.some(x => x.target === 'channel:lev'), 'vi follows Resources and levelling');
  ok((await call('GET', C + '/channels', null, vi)).body.groups[0].channels.find(x => x.id === 'lev').following, 'the channel shows Following');
  await post(bo, { channel: 'lev', title: 'Spider RSC vs AIRL finish' });
  ok((await call('GET', C + '/notifications', null, vi)).body.notifications.some(x => x.kind === 'post' && /Spider RSC/.test(x.text)), 'a new post in a followed channel notifies');
  await post(ana, { channel: 'lev', org: A, title: 'Company levelling note' });
  await call('POST', C + '/subscriptions', { target: 'channel:lev' }, bo);
  await post(ed, { channel: 'lev', org: A, title: 'Second company levelling note' });
  ok(!(await call('GET', C + '/notifications', null, bo)).body.notifications.some(x => /company levelling/i.test(x.text)), 'a company post never notifies a follower outside the organisation');
  ok((await call('DELETE', C + '/subscriptions', { target: 'channel:lev' }, vi)).body.subscriptions.every(x => x.target !== 'channel:lev'), 'unfollow');
  ok((await call('POST', C + '/subscriptions', { target: 'everything' }, vi)).status === 400 && (await call('POST', C + '/subscriptions', { target: 'channel:zzz' }, vi)).status === 404, 'bad target 400, unknown channel 404');
  const read = (await call('POST', C + '/notifications/read', {}, ana)).body;
  ok(read.unread === 0 && read.notifications.every(x => x.read), 'mark all read');

  console.log('status and its audit');
  ok((await call('PUT', C + '/posts/' + pid + '/status', { status: 'Planned' }, ana)).status === 403, 'a member cannot set the status of a public post');
  ok((await call('PUT', C + '/posts/' + pid + '/status', { status: 'Shipped' }, st)).status === 400, 'an unknown status: 400');
  const sp = await call('PUT', C + '/posts/' + pid + '/status', { status: 'Planned', note: 'In the next wave.' }, st);
  ok(sp.status === 200 && sp.body.status === 'Planned', 'staff moves it to Planned');
  det = (await call('GET', C + '/posts/' + pid, null, ana)).body;
  const sys = det.comments.filter(x => x.system);
  ok(sys.length === 1 && /Status moved from none to Planned by staff\. In the next wave\./.test(sys[0].body), 'a system comment says who moved it: ' + (sys[0] && sys[0].body));
  const acc = await db.get("SELECT account_id FROM community_apps WHERE app = 'solvarium'");
  const rows = await db.all("SELECT * FROM audit_log WHERE account_id = ? AND action = 'community.status'", acc.account_id);
  ok(rows.length === 1 && rows[0].subject === 'post:' + pid && rows[0].message === 'none -> Planned' && rows[0].user === STAFF, 'audit row in the community trail: who, which post, from -> to');
  ok((await call('GET', C + '/notifications', null, ana)).body.notifications.some(x => x.kind === 'status'), 'the follower hears of the status');
  ok((await call('GET', C + '/posts?status=Planned', null, bo)).body.posts.map(x => x.id).join() === String(pid), 'status filter');
  ok((await call('PUT', C + '/posts/' + co.body.id + '/status', { status: 'Under review' }, ed)).status === 403, 'an editor of A cannot set the status of A\'s post');
  ok((await call('PUT', C + '/posts/' + co.body.id + '/status', { status: 'Under review' }, ana)).status === 200, 'the owner of A sets it (org admins review their own, 10.4)');
  const orgAudit = (await call('GET', `/api/orgs/${A}/audit?action=community.status`, null, ana)).body.rows;
  ok(orgAudit.length === 1 && orgAudit[0].subject === 'post:' + co.body.id, 'a company post\'s status row is in that organisation\'s own trail');
  ok((await call('GET', `/api/orgs/${B}/audit?action=community.status`, null, bo)).body.rows.length === 0, 'and not in another organisation\'s');

  console.log('search, counts, paging');
  const s1 = (await call('GET', C + '/posts?q=fnlt', null, bo)).body;
  ok(s1.posts.length === 1 && s1.posts[0].id === pid, 'search matches title and body, case-insensitive');
  ok((await call('GET', C + '/posts?q=%25', null, bo)).body.posts.length === 0, 'a % in the search is a literal, not a wildcard');
  const cpm = (await call('GET', C + '/posts?channel=cpm', null, bo)).body;
  ok(cpm.counts.all === cpm.posts.length && cpm.counts.Planned === 1, 'counts per status for the channel: ' + JSON.stringify(cpm.counts));
  const pg1 = (await call('GET', C + '/posts?limit=2', null, bo)).body, pg2 = (await call('GET', C + '/posts?limit=2&cursor=' + pg1.next, null, bo)).body;
  ok(pg1.posts.length === 2 && pg1.next && pg2.posts.length === 2 && pg2.posts[0].id < pg1.posts[1].id, 'cursor paging, newest first');

  console.log('limits');
  tick(61);
  for (let i = 0; i < 5; i++) await post(bo, { title: 'Burst ' + i });
  const six = await post(bo, { title: 'Burst 6' });
  ok(six.status === 429 && six.body.retryAfter > 0, '6th post within the hour: 429 with retryAfter ' + (six.body && six.body.retryAfter));
  ok((await post(st, { title: 'Staff is not limited' })).status === 200, 'staff is not limited');
  tick(61);
  ok((await post(bo, { title: 'After an hour' })).status === 200, 'an hour later it goes through');
  let last = null;
  for (let i = 0; i < 31; i++) last = await call('POST', C + '/posts/' + pid + '/comments', { body: 'c' + i }, bo);
  ok(last.status === 429, '31st comment within the hour: 429');
  tick(61);
  ok((await post(bo, { title: 'x'.repeat(201) })).status === 413, 'title over 200: 413');
  ok((await post(bo, { body: '<p>' + 'y'.repeat(20001) + '</p>' })).status === 413, 'body over 20,000: 413');
  ok((await post(bo, { card: 'not a card!' })).status === 400, 'a card link must be a board code');

  console.log('reports');
  const rep = await call('POST', C + '/reports', { postId: pid, commentId: sc.body.id, reason: 'Wrong answer, misleading' }, bo);
  ok(rep.status === 200 && rep.body.id, 'a reader reports a reply');
  ok((await call('GET', C + '/notifications', null, st)).body.notifications.some(x => x.kind === 'report'), 'staff is notified');
  ok((await call('POST', C + '/reports', { postId: pid, reason: 'x' }, bo)).status === 400, 'a report needs a reason');
} catch (e) { console.error(e); fails++; }
srv.close(); await db.close();
console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
