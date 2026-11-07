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
import { buildReproPack, packHash } from '../src/community/repro.js';
import { RELEASES } from '../src/workspace/logic/whatsNew.js';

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
  const huge = JSON.parse(JSON.stringify(pack)); huge.project.horizon = 3e8; huge.packHash = packHash(huge);
  const hr = await post(ana, { type: 'calc', title: 'Resealed huge pack', repro: huge });
  ok(hr.status === 400 && /horizon/.test(JSON.stringify(hr.body)), 'a resealed pack with a 3e8-day horizon: 400 (validatePack)');
  // the 1 MB limit on the stored pack (JSON text): padded to exactly 1 MB is accepted, one character more is refused with a clear 413
  const sized = (n) => { const p = JSON.parse(JSON.stringify(pack)); p.note = ''; p.packHash = packHash(p); p.note = 'x'.repeat(n - JSON.stringify(p).length); p.packHash = packHash(p); return p; };
  const atLimit = sized(1024 * 1024), overLimit = sized(1024 * 1024 + 1);
  ok(JSON.stringify(atLimit).length === 1024 * 1024 && JSON.stringify(overLimit).length === 1024 * 1024 + 1, 'the padded packs are exactly 1 MB and 1 MB + 1 character');
  const over = await post(ana, { type: 'calc', title: 'Pack just over 1 MB', repro: overLimit });
  ok(over.status === 413 && /repro pack is larger than 1 MB: pick a selection or the driving path/.test(JSON.stringify(over.body)), 'a pack 1 character over 1 MB: 413 with a clear message', over.body);
  const at = await post(ana, { type: 'calc', title: 'Pack at exactly 1 MB', repro: atLimit });
  ok(at.status === 200 && at.body.repro.resultHash === pack.resultHash, 'a pack of exactly 1 MB is accepted', at.status);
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
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: 'party' }, vi)).body.reactions.party === 1, 'an emoji reaction on the post');
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: 'heart', commentId: sc.body.id }, ed)).body.reactions.heart === 1, 'an emoji reaction on a reply');
  ok((await call('GET', C + '/posts/' + pid, null, ana)).body.comments.find(c => c.id === sc.body.id).reactions.heart === 1, 'the reply carries its emoji count');
  ok((await call('POST', C + '/posts/' + pid + '/react', { kind: '<script>' }, vi)).status === 400, 'an unknown reaction kind: 400');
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

  console.log('moderation (COM-007)');
  tick(61);
  const M = (id, b, s) => call('POST', C + '/posts/' + id + '/mod', b, s);
  ok((await call('GET', C + '/mod/reports', null, vi)).status === 403 && (await call('GET', C + '/mod/reports', null, bo)).body.reports.length === 0, 'a member who owns nothing: 403; an owner with no reported post: empty');
  ok((await call('GET', C + '/mod/reports', null, st)).body.reports.some(r => r.id === rep.body.id && r.commentId === sc.body.id && r.by === 'bo@other.test'), 'staff sees the open report with reporter and reply');
  const repCo = await call('POST', C + '/reports', { postId: co.body.id, reason: 'Wrong channel for this' }, vi);
  const anaReps = (await call('GET', C + '/mod/reports', null, ana)).body.reports;
  ok(anaReps.length === 1 && anaReps[0].id === repCo.body.id, 'the owner of A sees only the reports on A\'s posts');
  ok((await M(pid, { action: 'hide' }, bo)).status === 403 && (await M(pid, { action: 'hide' }, ana)).status === 403, 'a member, and an org owner on a public post, cannot moderate');
  ok((await M(pid, { action: 'explode' }, st)).status === 400, 'an unknown action: 400');

  const dup = await post(vi, { title: 'Negative float after FNLT on the handover', body: '<p>Same here.</p>' });
  const mg = await M(dup.body.id, { action: 'merge', into: pid, reason: 'Same question' }, st);
  ok(mg.status === 200 && mg.body.mergedInto === pid && mg.body.locked, 'merge as duplicate: points at the original and is locked');
  ok(!(await call('GET', C + '/posts', null, bo)).body.posts.some(x => x.id === dup.body.id), 'the duplicate leaves the lists');
  ok((await call('GET', C + '/subscriptions', null, vi)).body.subscriptions.some(x => x.target === 'post:' + pid), 'its followers now follow the original');
  ok((await call('GET', C + '/posts/' + pid, null, bo)).body.comments.some(x => x.system && /duplicate was merged here: #/.test(x.body)), 'the original says a duplicate was merged');
  ok((await M(dup.body.id, { action: 'merge', into: pid }, st)).status === 409 && (await M(pid, { action: 'merge', into: pid }, st)).status === 400, 'merge twice 409, into itself 400');
  ok((await M(co.body.id, { action: 'merge', into: pid }, ana)).status === 400, 'a company post never merges into a public one');

  ok((await M(pid, { action: 'lock', reason: 'Answered' }, st)).body.locked, 'lock');
  ok((await call('POST', C + '/posts/' + pid + '/comments', { body: 'more' }, vi)).status === 403, 'a locked thread refuses a member\'s reply');
  ok((await call('POST', C + '/posts/' + pid + '/comments', { body: 'Staff note' }, st)).status === 200, 'a moderator can still reply');
  await M(pid, { action: 'unlock' }, st);
  ok((await call('POST', C + '/posts/' + pid + '/comments', { body: 'Thanks' }, vi)).status === 200, 'unlocked: replies again');
  const mv = await M(pid, { action: 'move', channel: 'lev' }, st);
  ok(mv.body.channel === 'lev' && (await call('GET', C + '/posts/' + pid, null, ana)).body.comments.some(x => x.system && /moved from CPM and scheduling Q&amp;A to Resources and levelling/.test(x.body)), 'move to another channel, with a system note');
  ok((await M(pid, { action: 'move', channel: 'nowhere' }, st)).status === 400, 'move to an unknown channel: 400');

  const hid = await M(dirty.body.id, { action: 'hide', reason: 'Spam' }, st);
  ok(hid.body.hidden && (await call('GET', C + '/posts/' + dirty.body.id, null, bo)).status === 404, 'a hidden post is 404 for readers');
  ok((await call('GET', C + '/posts/' + dirty.body.id, null, vi)).body.post.hidden === true, 'its author still sees it, marked hidden');
  ok(!(await call('GET', C + '/posts', null, bo)).body.posts.some(x => x.id === dirty.body.id) && (await call('GET', C + '/posts', null, st)).body.posts.some(x => x.id === dirty.body.id && x.hidden), 'gone from lists, staff still sees it flagged');
  ok((await call('GET', C + '/notifications', null, vi)).body.notifications.some(x => x.kind === 'moderation' && /hidden/.test(x.text)), 'the author is told');
  await M(dirty.body.id, { action: 'unhide' }, st);
  ok((await call('GET', C + '/posts/' + dirty.body.id, null, bo)).status === 200, 'unhide');

  const hc = await call('POST', C + '/comments/' + sc.body.id + '/mod', { action: 'hide', reason: 'Reported' }, st);
  const after = (await call('GET', C + '/posts/' + pid, null, bo)).body;
  ok(hc.body.hidden && !after.comments.some(x => x.id === sc.body.id) && after.post.accepted === null, 'hide a reply: readers no longer see it and it is no longer the answer');
  ok((await call('GET', C + '/posts/' + pid, null, st)).body.comments.some(x => x.id === sc.body.id && x.hidden), 'moderators still see it, flagged');
  const sysId = after.comments.find(x => x.system).id;
  ok((await call('POST', C + '/comments/' + sysId + '/mod', { action: 'hide' }, st)).status === 400 && (await call('POST', C + '/comments/' + c1.body.id + '/mod', { action: 'hide' }, bo)).status === 403, 'a system note stays; a member cannot hide a reply');

  ok((await call('POST', C + '/reports/' + rep.body.id + '/resolve', {}, bo)).status === 403, 'a member cannot resolve a report');
  ok((await call('POST', C + '/reports/' + rep.body.id + '/resolve', { note: 'Reply hidden' }, st)).body.resolved, 'staff resolves the report');
  ok((await call('POST', C + '/reports/' + rep.body.id + '/resolve', {}, st)).status === 409, 'resolving twice: 409');
  ok((await call('GET', C + '/mod/reports?status=resolved', null, st)).body.reports.some(r => r.id === rep.body.id && r.note === 'Reply hidden'), 'listed under resolved with the note');
  ok((await call('GET', C + '/notifications', null, bo)).body.notifications.some(x => x.kind === 'moderation' && /report/.test(x.text)), 'the reporter is told it was handled');

  ok((await M(co.body.id, { action: 'lock' }, ana)).body.locked, 'the owner of A locks A\'s post');
  ok((await call('POST', C + '/reports/' + repCo.body.id + '/resolve', {}, ana)).body.resolved, 'and resolves the report on it');
  const aRows = (await call('GET', `/api/orgs/${A}/audit?action=community.mod`, null, ana)).body.rows;
  ok(aRows.length === 2 && aRows.every(r => r.subject === 'post:' + co.body.id), 'both are in A\'s own trail');

  console.log('community trail');
  ok((await call('GET', C + '/audit', null, bo)).status === 403, 'a member cannot read the community trail');
  const trailRows = (await call('GET', C + '/audit', null, st)).body.rows;
  const mods = trailRows.filter(r => r.action === 'community.mod').map(r => r.message.split(':')[0]);
  ok(['merge', 'lock', 'unlock', 'move', 'hide', 'unhide', 'hide reply ' + sc.body.id, 'resolve report ' + rep.body.id].every(x => mods.includes(x)) && mods.length === 8, 'every public moderation action is one audit row: ' + mods.join(', '));
  ok(trailRows.some(r => r.action === 'community.status') && trailRows.every(r => r.user === STAFF), 'the status row is there too, each with who did it');
  let blocked = false; try { await db.run("UPDATE audit_log SET message = 'x' WHERE action = 'community.mod'"); } catch { blocked = true; }
  ok(blocked, 'the trail is append-only');

  console.log('status from the board (COM-005)');
  tick(61);
  const fr1 = await post(ana, { channel: 'idea', type: 'feature', title: 'Priority rule: finish trade packages in sequence', card: 'plg-031' });
  const fr2 = await post(vi, { channel: 'idea', type: 'feature', title: 'Reports in the Excel add-in', card: 'XLG-235' });
  const fr3 = await post(ed, { channel: 'idea', type: 'feature', org: A, title: 'Our own trade rule', card: 'PLG-031' });
  ok(fr1.body.card === 'PLG-031', 'a card link is stored as its board code');
  const sync = (cards, switches, s = st) => call('POST', C + '/sync', { cards, switches }, s);
  ok((await sync([{ code: 'PLG-031', state: 'doing' }], null, ana)).status === 403, 'a member cannot sync the board');
  const s1r = (await sync([{ code: 'PLG-031', state: 'in progress' }])).body.moved;
  ok(s1r.length === 2 && s1r.every(x => x.to === 'In progress' && x.from === ''), 'card PLG-031 in progress moves both linked posts, the company one too');
  const fr1d = (await call('GET', C + '/posts/' + fr1.body.id, null, bo)).body;
  ok(fr1d.post.status === 'In progress' && fr1d.comments.some(x => x.system && x.body === 'Status moved from none to In progress: board card PLG-031 is in progress.'), 'the chip moved and a system comment says what moved it');
  ok((await call('GET', C + '/notifications', null, ana)).body.notifications.some(x => x.kind === 'status' && x.postId === fr1.body.id), 'the poster hears of it');
  ok((await sync([{ code: 'PLG-031', state: 'in progress' }])).body.moved.length === 0, 'the same state again moves nothing');
  const syncRows = (await call('GET', C + '/audit', null, st)).body.rows.filter(r => r.action === 'community.sync');
  ok(syncRows.length === 1 && syncRows[0].subject === 'post:' + fr1.body.id && syncRows[0].detail.via === 'board card PLG-031 is in progress', 'the move is a community.sync audit row');
  ok((await call('GET', `/api/orgs/${A}/audit?action=community.sync`, null, ana)).body.rows.length === 1, 'the company post\'s move is in A\'s trail');
  ok((await sync([{ code: 'PLG-031', state: 'done' }], { 'PLG-031': false })).body.moved.every(x => x.to === 'Ready to test'), 'done behind an off switch -> Ready to test');

  console.log('Test It');
  ok((await call('PUT', C + '/test-it', { feature: 'PLG-031', on: true }, bo)).body.switches['PLG-031'] === true, 'a reader switches a Ready to test feature on for themselves');
  ok(Object.keys((await call('GET', C + '/test-it', null, vi)).body.switches).length === 0, 'only for that person');
  ok((await call('PUT', C + '/test-it', { feature: 'XLG-999', on: true }, bo)).status === 409, 'a feature that is not ready to test: 409');
  ok((await call('PUT', C + '/test-it', { feature: 'no way', on: true }, bo)).status === 400, 'a bad code: 400');
  const own = await post(ana, { org: A, type: 'feature', title: 'Unlock it ourselves', card: 'ZZT-001' });
  ok((await call('PUT', C + '/posts/' + own.body.id + '/status', { status: 'Ready to test' }, ana)).body.status === 'Ready to test', 'an org owner sets Ready to test on a company post by hand');
  ok((await call('PUT', C + '/test-it', { feature: 'ZZT-001', on: true }, ana)).status === 409, 'a company post set by hand never unlocks Test It: 409');
  ok(Object.keys((await call('PUT', C + '/test-it', { feature: 'PLG-031', on: false }, bo)).body.switches).length === 0, 'one click back');
  ok((await sync([{ code: 'PLG-031', state: 'done' }], { 'PLG-031': true })).body.moved.every(x => x.to === 'Completed'), 'the switch default flips on -> Completed');

  ok((await sync([{ code: 'XLG-235', state: 'review' }], { 'XLG-235': false })).body.moved[0].to === 'Ready to test', 'XLG-235 is shipped in What\'s new behind an off switch -> Ready to test');
  await call('PUT', C + '/posts/' + fr2.body.id + '/status', { status: 'Closed', note: 'Covered by the add-in host.' }, st);
  ok((await sync([{ code: 'XLG-235', state: 'done' }])).body.moved.length === 0, 'a post closed by hand stays Closed');

  console.log('Release notes from What\'s new');
  await call('POST', C + '/subscriptions', { target: 'channel:rel' }, vi);
  ok((await call('POST', C + '/release-notes/sync', {}, ana)).status === 403, 'a member cannot publish release notes');
  const rn = (await call('POST', C + '/release-notes/sync', {}, st)).body;
  ok(rn.created === RELEASES.length, 'one post per What\'s new release: ' + rn.created);
  ok((await call('POST', C + '/release-notes/sync', {}, st)).body.created === 0, 'run again: nothing new');
  const rel = (await call('GET', C + '/posts?channel=rel&limit=50', null, bo)).body.posts.filter(p => p.author === 'Solvarium');
  ok(rel.length === Math.min(RELEASES.length, 50) && rel.every(p => p.type === 'announcement'), 'the Release notes channel lists them as announcements');
  const R0 = RELEASES.find(r => rel.some(p => p.title.startsWith(r.title))); // the page holds at most 50 of them
  const relFull = (await call('GET', C + '/posts/' + rel.find(p => p.title.startsWith(R0.title)).id, null, bo)).body.post;
  ok(R0.entries.every(e => relFull.body.includes('(' + e.id + ')')) && sanitise(relFull.body) === relFull.body, 'a listed release lists every entry and is already clean HTML');
  ok((await call('GET', C + '/notifications', null, vi)).body.notifications.filter(x => /^Release notes/.test(x.text)).length === Math.min(RELEASES.length, 50), 'followers of Release notes are told (the list holds the newest 50)');

  console.log('plain-text fields, hidden replies, former members');
  const ent = await post(vi, { title: 'Entity', body: '<p>&lt;img src=x onerror=alert(1)&gt;</p>' });
  ok(ent.body.excerpt === '<img src=x onerror=alert(1)>' && (await call('GET', C + '/posts/' + ent.body.id, null, vi)).body.post.body === '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
    'the excerpt is plain text (PRD 7.1: render it as text); only body is sanitised HTML');
  const coF = await post(ana, { org: A, title: 'Company thread to leave' });
  const par = await call('POST', C + '/posts/' + coF.body.id + '/comments', { body: 'to hide' }, ana);
  await call('POST', C + '/comments/' + par.body.id + '/mod', { action: 'hide', reason: 'Off topic' }, ana);
  ok((await call('POST', C + '/posts/' + coF.body.id + '/comments', { body: 'answer', parentId: par.body.id }, ed)).status === 404, 'a hidden reply is no reply parent: 404');
  ok((await call('POST', C + '/posts/' + coF.body.id + '/react', { kind: 'helpful', commentId: par.body.id }, ed)).status === 404, 'a hidden reply takes no helpful: 404');
  await call('POST', C + '/subscriptions', { target: 'post:' + coF.body.id }, vi);
  const viId = (await db.get('SELECT id FROM users WHERE email = ?', 'vi@acme.test')).id;
  await db.run('DELETE FROM members WHERE user_id = ? AND account_id = ?', viId, A);
  tick(61);
  await call('POST', C + '/posts/' + coF.body.id + '/comments', { body: 'After vi left' }, ana);
  await call('PUT', C + '/posts/' + coF.body.id + '/status', { status: 'Planned' }, ana);
  ok(!(await call('GET', C + '/notifications', null, vi)).body.notifications.some(x => x.postId === coF.body.id), 'a follower who left the organisation hears nothing more of its post');

  console.log('the reader, listing threads and installable posts (COM-002 / COM-006)');
  ok((await call('GET', C + '/me')).status === 401, '/me signed out: 401');
  const meA = (await call('GET', C + '/me', null, ana)).body.user, meS = (await call('GET', C + '/me', null, st)).body.user;
  ok(meA && meA.name === 'ana' && meA.staff === false && meA.id != null && meS.staff === true, '/me names the reader and the staff flag');
  ok(meA.orgs.some(o => o.id === A && o.name === 'Acme Planning' && o.role === 'owner'), '/me lists the reader\'s organisations (a company post goes to one)');
  tick(61);
  const layout = { kind: 'layout', name: 'Look-ahead', data: JSON.stringify({ format: 'schedmate.gantt.layout', version: 1, name: 'Look-ahead', settings: {} }) };
  const lp = await post(bo, { channel: 'show', type: 'discussion', title: 'Three-week look-ahead', listing: 'acme.lookahead', attachment: layout });
  ok(lp.status === 200 && lp.body.listing === 'acme.lookahead' && lp.body.attachment && lp.body.attachment.kind === 'layout', 'a post keeps its listing key and says it carries an attachment');
  const lf = (await call('GET', C + '/posts/' + lp.body.id, null, ana)).body.post;
  ok(lf.attachment.data === layout.data && lf.attachment.name === 'Look-ahead', 'the full post returns the attachment as posted');
  const byL = (await call('GET', C + '/posts?listing=acme.lookahead', null, ana)).body.posts;
  ok(byL.length === 1 && byL[0].id === lp.body.id && !byL[0].attachment.data, 'list ?listing= finds the thread of a store listing; the list carries no attachment bytes');
  ok((await post(bo, { channel: 'show', title: 'Bad key', listing: 'Not A Key' })).status === 400, 'a listing that is no extension key: 400');
  ok((await post(bo, { channel: 'show', title: 'Bad kind', attachment: { kind: 'exe', name: 'x', data: 'x' } })).status === 400, 'an attachment that is no layout or .solx: 400');
  ok((await post(bo, { channel: 'show', title: 'Too big', attachment: { kind: 'solx', name: 'x', b64: 'A'.repeat(3 * 1024 * 1024) } })).status === 413, 'an attachment over 2 MB: 413');
  // DSH-042: a Dashboard template (dashboard/addins.js sharePost: the exportTemplateFile text, no names or values)
  tick(61);
  const tpl = { kind: 'dashboard', name: 'Weekly cost', data: JSON.stringify({ kind: 'solvarium.dashboard-template', v: 1, name: 'Weekly cost', widgets: [] }) };
  const dp = await post(bo, { channel: 'show', type: 'discussion', title: 'Dashboard template: Weekly cost', attachment: tpl });
  ok(dp.status === 200 && dp.body.attachment && dp.body.attachment.kind === 'dashboard' && dp.body.attachment.name === 'Weekly cost', 'a Dashboard template post is accepted and says it carries a dashboard');
  const df = (await call('GET', C + '/posts/' + dp.body.id, null, ana)).body.post;
  ok(df.attachment.data === tpl.data, 'the full post returns the template file as posted');
  ok((await post(bo, { channel: 'show', title: 'Not a template', attachment: { kind: 'dashboard', name: 'x', data: JSON.stringify({ kind: 'schedmate.gantt.layout' }) } })).status === 400, 'a dashboard attachment that is no template file: 400');
  ok((await post(bo, { channel: 'show', title: 'Not JSON', attachment: { kind: 'dashboard', name: 'x', data: '{' } })).status === 400, 'a dashboard attachment that is no JSON: 400');
} catch (e) { console.error(e); fails++; }
srv.close(); await db.close();
console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
