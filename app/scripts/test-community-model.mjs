// COM-002 / COM-004 / COM-006: the pure side of the Community screens (src/community/): channels, the row model of a channel page, filters and status
// tab counts, relative age, the state a link carries, replies and answers, the repro pack preview of the composer, Ask the community drafts, the REST
// client (server mode against the real server/community.mjs routes on SQLite, offline cache + local drafts) and the install seam of installable posts.
//   node scripts/test-community-model.mjs
import { GROUPS, CHANNEL_IDS, WIRE, postableChannels, isChannel, TABS, STATUSES, defaultType, ck } from '../src/community/channels.js';
import { relAge, initials, encodeState, decodeState, filterPosts, tabCounts, rowOf, statusOf, canAnswer, threadOf, relatedOf, maybeAnswered, threadForListing, sandboxResult, packCard } from '../src/community/model.js';
import { buildReproPack, leaks } from '../src/community/repro.js';
import { EMOJI_KINDS, emojiCounts, faceOf } from '../src/community/reactions.js';
import { driveLinksIn } from '../src/community/drive.js';
import { postIn, commentIn } from '../src/community/client.js';
import { buildConstruction } from '../src/engine/engine.js';
import { writeSolx } from '../src/plugins/solx.js';
import { GROUPS as SERVER_GROUPS } from '../../server/community.mjs';
import { ASK_SOURCES, askDraft } from '../src/community/ask.js';
import { createClient, OFFLINE, htmlText, textHtml } from '../src/community/client.js';
import { seedPosts, seedComments } from '../src/community/seed.js';
import { setInstaller, installAttachment, attachmentSummary, setSandboxOpener, openSandbox } from '../src/community/install.js';
import { communityServer } from './lib-community-server.mjs';
import com from '../src/i18n/ws/com.json' with { type: 'json' };
import comshell from '../src/i18n/ws/comshell.json' with { type: 'json' };
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' | got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const T = (key, vals) => { let s = com.en[key] ?? comshell.en[key] ?? key; for (const [k, v] of Object.entries(vals || {})) s = s.split('{' + k + '}').join(String(v)); return s; };
const NOW = Date.parse('2026-10-24T12:00:00Z');
const ago = (min) => new Date(NOW - min * 60000).toISOString();

// ---------- channels ----------
{
  eq(GROUPS.map(g => g.id), ['community', 'integrations', 'blog', 'help'], 'four sidebar groups in board order');
  eq(GROUPS[0].items.length, 12, 'Community group: All channels + 11 channels');
  ok(GROUPS[1].badge === 'in_progress', 'Integrations carries the "in progress" badge');
  ok(!postableChannels(false).includes('release-notes') && postableChannels(true).includes('release-notes'), 'the blog is staff only to post');
  ok(!postableChannels(true).includes('all'), 'All channels is a view, not a place to post');
  ok(isChannel('cpm-qa') && !isChannel('nope'), 'isChannel');
  eq(defaultType('bug-reports'), 'bug', 'a post in Bug reports starts as a bug report');
  for (const id of CHANNEL_IDS.map(ck)) ok(com.en['ws.com.ch_' + id] && com.id['ws.com.ch_' + id] && com.en['ws.com.chd_' + id] && com.id['ws.com.chd_' + id], 'channel ' + id + ' has a name and description in en + id');
  eq(Object.values(WIRE).sort(), SERVER_GROUPS.flatMap(g => g.channels.map(c => c.id)).sort(), 'every server channel has one screen channel (WIRE)');
  eq(Object.keys(WIRE).sort(), CHANNEL_IDS.filter(c => c !== 'all').sort(), 'and every screen channel one server channel');
  for (const s of STATUSES) ok(com.en['ws.com.st_' + s] && com.id['ws.com.st_' + s], 'status ' + s + ' has a label');
}

// ---------- i18n: en and id carry the same keys ----------
{
  const a = Object.keys(com.en).sort(), b = Object.keys(com.id).sort();
  eq(a.length === b.length && a.every((k, i) => k === b[i]), true, 'com.js: en and id have the same keys');
  const c = Object.keys(comshell.en).sort(), d = Object.keys(comshell.id).sort();
  eq(c.join() === d.join(), true, 'comshell.js: en and id have the same keys');
  ok(Object.values(com.id).every(v => typeof v === 'string' && v.length), 'every Indonesian string is filled');
}

// ---------- relative age, initials ----------
{
  eq(relAge(ago(130), NOW), '2h 10m', '130 minutes = 2h 10m (board format)');
  eq(relAge(ago(58), NOW), '58m', 'under an hour = minutes');
  eq(relAge(ago(60 * 35 + 0), NOW), '1d 11h', '35 hours = 1d 11h');
  eq(relAge(new Date(NOW - 20000).toISOString(), NOW), 'now', 'under a minute = now');
  eq(relAge(ago(60 * 24 * 45), NOW), '2026-09-09', 'over 30 days = the date');
  eq(relAge(ago(130), NOW, { d: 'h', h: 'j', m: 'm', now: 'baru' }), '2j 10m', 'units are the caller\'s (Indonesian jam)');
  eq(relAge('not a date', NOW), '', 'a bad date gives no age');
  eq(initials('R. Dewi'), 'RD', 'initials of R. Dewi');
  eq(initials('Solvarium team'), 'ST', 'initials of two words');
  eq(initials('ana'), 'AN', 'one word = first two letters');
}

// ---------- URL state ----------
{
  const s = encodeState({ ch: 'cpm-qa', tab: 'planned', q: 'negative float', post: '' });
  eq(decodeState(s), { ch: 'cpm-qa', tab: 'planned', q: 'negative float', post: null }, 'state round trip through the link');
  eq(decodeState('ch=evil&tab=drop&q=' + 'x'.repeat(300)), { ch: 'all', tab: 'all', q: 'x'.repeat(120), post: null }, 'an unknown channel / tab falls back, q is capped');
  eq(encodeState({ ch: 'all', tab: 'all', q: '' }), '', 'the default state is an empty link');
  eq(decodeState('post=p-1%3Cscript%3E').post, null, 'a post id is checked');
  eq(decodeState('post=p1').post, 'p1', 'a post id passes');
}

// ---------- filters, counts, rows (on the seeded community) ----------
const POSTS = seedPosts(NOW);
{
  ok(POSTS.length >= 12, 'seeded community has the board posts');
  const cpm = filterPosts(POSTS, { ch: 'cpm-qa', tab: 'all', q: '' });
  eq(cpm.length, 5, 'CPM and scheduling Q&A has 5 posts');
  ok(cpm.every((p, i) => !i || Date.parse(cpm[i - 1].activityAt) >= Date.parse(p.activityAt)), 'sorted by latest activity');
  const all = filterPosts(POSTS, { ch: 'all', tab: 'all', q: '' });
  eq(all.length, POSTS.filter(p => !p.hidden).length, 'All channels lists every visible post');
  ok(!all.some(p => p.hidden), 'a hidden post never lists');
  eq(filterPosts(POSTS, { ch: 'feature-requests', tab: 'planned', q: '' }).map(p => p.card), ['PLG-033'], 'the Planned tab of Feature requests');
  eq(filterPosts(POSTS, { ch: 'all', tab: 'all', q: 'DRAG' }).length, 1, 'search ignores case and reads title + body');
  eq(filterPosts(POSTS, { ch: 'cpm-qa', tab: 'all', q: 'zzz-no-hit' }).length, 0, 'no hit = empty list');
  const n = tabCounts(POSTS, { ch: 'feature-requests', q: '' });
  eq([n.all, n.planned, n.in_progress, n.ready_to_test, n.completed], [3, 1, 1, 1, 0], 'status tab counts of Feature requests');
  eq(TABS.every(t => typeof n[t] === 'number'), true, 'a count for every tab');
  const r = rowOf(POSTS.find(p => p.id === 'p1'), { now: NOW, t: T });
  eq([r.age, r.replies, r.type, r.repro, r.staff, r.avatars.length], ['58m', '3 replies', 'Calculation question', '42 activities · spider', true, 2], 'row anatomy of the first board row (age of the latest activity)');
  eq(rowOf(POSTS.find(p => p.id === 'p5'), { now: NOW, t: T }).replies, '1 reply', 'one reply is singular');
  eq(rowOf(POSTS.find(p => p.id === 'p6'), { now: NOW, t: T }).card, 'PLG-033', 'board card chip');
  eq(rowOf(POSTS.find(p => p.id === 'p3'), { now: NOW, t: T }).status, 'completed', 'status chip');
}

// ---------- post page: status, answer, thread, related ----------
{
  const p1 = POSTS.find(p => p.id === 'p1'), me = { id: p1.author.id }, other = { id: 'u-x' };
  eq(statusOf(p1), 'open', 'a question without an answer is Open');
  eq(statusOf({ ...p1, answerId: 'c1' }), 'answered', 'with an answer it is Answered');
  eq(statusOf(POSTS.find(p => p.id === 'p6')), 'planned', 'a feature request shows its status');
  ok(canAnswer(p1, me) && !canAnswer(p1, other) && !canAnswer({ ...p1, locked: true }, me) && !canAnswer(p1, null), 'only the poster marks an answer, never on a locked post');
  ok(!canAnswer(POSTS.find(p => p.id === 'p6'), { id: POSTS.find(p => p.id === 'p6').author.id }), 'a feature request has no answer');
  const th = threadOf([{ id: 'a', parentId: null, createdAt: ago(10) }, { id: 'b', parentId: 'a', createdAt: ago(5) }, { id: 'c', parentId: 'b', createdAt: ago(1) }, { id: 'd', parentId: null, createdAt: ago(3) }]);
  eq(th.map(x => [x.id, x.children.map(c => c.id)]), [['a', ['b', 'c']], ['d', []]], 'one level of nesting: a reply to a reply joins the top reply');
  const rel = relatedOf(POSTS, p1);
  ok(rel.length >= 1 && rel.length <= 3 && rel.every(x => x.id !== p1.id), 'related threads, never the post itself');
  const dupes = maybeAnswered(POSTS, 'drag more than the duration of an activity');
  eq(dupes.map(d => d.id), ['p3'], 'maybe already answered finds the answered drag question');
  eq(maybeAnswered(POSTS, 'a b'), [], 'short words never match');
  eq(threadForListing(POSTS, 'acme.lookahead').id, 'p13', 'a store listing\'s Discussion = its thread');
  eq(threadForListing(POSTS, 'none.such'), null, 'a listing without a thread');
  eq(sandboxResult({ hash: 'c41f 9a02 77be' }, { hash: 'c41f 9a02 77be' }), { same: true, hash: 'c41f 9a02 77be', theirs: 'c41f 9a02 77be' }, 'same hash in my sandbox');
  eq(sandboxResult({ hash: 'aaaa' }, { hash: 'bbbb' }).same, false, 'a different hash is said');
}

// ---------- repro packs on screen (community/repro.js packs) and the text of a post ----------
const PROJ = buildConstruction();
{
  const pack = buildReproPack(PROJ, { scope: 'driving' }), card = packCard(pack);
  eq([card.activities, card.hash, card.full === pack, card.options.names], [pack.counts.activities, pack.resultHash, true, true], 'the card of a pack: counts, the result hash, the full pack for the sandbox');
  ok(card.lines.length === 4 && card.lines.every(l => /^A\d+  \d+ d/.test(l)), 'the first rows read A<n> and a duration: ' + card.lines[1]);
  eq(leaks(pack, PROJ), [], 'the anonymised pack leaks no name');
  const real = buildReproPack(PROJ, { scope: 'driving', anonymise: false });
  ok(leaks(real, PROJ).length > 0 && packCard(real).options.names === false, 'names off: the leak check sees them and the card says real names');
  const opened = await openSandbox({}, card);
  ok(opened && sandboxResult(card, opened).same, 'Open in my sandbox solves the posted pack in this tab and gets the poster\'s hash');
  eq(await openSandbox({}, { hash: card.hash }), null, 'a pack card without the full pack (list, cache, seed) cannot open a sandbox');
  eq(htmlText('<p>a &amp; b &lt;i&gt;</p><p>c<br>d</p><ul><li>e</li></ul>'), 'a & b <i>\n\nc\nd\n\n- e', 'the server\'s HTML reads as text');
  eq(htmlText(textHtml('x <script>y</script>\n\nz & "q"\nr')), 'x <script>y</script>\n\nz & "q"\nr', 'text survives the round trip as text');
}

// ---------- Ask the community (COM-004) ----------
{
  eq(ASK_SOURCES, ['calc', 'error', 'dcma', 'parity', 'extension'], 'five places ask the community');
  const want = { calc: ['cpm-qa', 'calc', true], error: ['bug-reports', 'bug', false], dcma: ['cpm-qa', 'question', true], parity: ['parity', 'calc', true], extension: ['extensions-api', 'bug', false] };
  for (const src of ASK_SOURCES) {
    const d = askDraft(src, { name: 'Gantt', message: 'boom', score: 82, state: 'failed', key: 'acme.lookahead', status: 'aborted', fails: 2 }, T);
    eq([d.channel, d.type, d.repro, d.from], [...want[src], src], 'ask from ' + src + ' prefills channel, type and pack');
    ok(d.title && !d.title.startsWith('ws.') && d.body && !d.body.startsWith('ws.'), 'ask from ' + src + ' has a title and body');
  }
  ok(askDraft('error', { name: 'Gantt', message: 'x'.repeat(2000) }, T).body.length < 900, 'a long error message is cut');
  eq(askDraft('nope', {}, T), null, 'an unknown source asks nothing');
  ok(askDraft('extension', { key: 'acme.lookahead' }, T).title.includes('acme.lookahead'), 'the extension crash names the extension');
  // the five places that ask (COM-004): each renders the button with its source and the context it knows
  const SPOTS = {
    calc: ['workspace/windows/F10Window.jsx', /status:.*fails:/], error: ['workspace/LazyWindow.jsx', /name: this\.props\.name, message: msg/],
    dcma: ['views/ValidationTab.jsx', /score: v\.vDcmaScore, summary: v\.vDcmaSummary/], parity: ['views/SpiderBits.jsx', /state: tr\('spider\.parity_state_'.*mode:.*summary:/],
    extension: ['workspace/windows/XFrameWindow.jsx', /key: ext \? ext\.key : win\.id, message:/],
  };
  for (const src of ASK_SOURCES) {
    const [file, ctx] = SPOTS[src], code = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
    const line = code.split('\n').find(l => l.includes('<AskButton from="' + src + '"')) || '';
    ok(/import AskButton from/.test(code) && !!line && ctx.test(line), 'Ask the community from ' + src + ' (' + file + ') passes its context');
  }
  const ab = readFileSync(new URL('../src/community/AskButton.jsx', import.meta.url), 'utf8');
  ok(/openFeature\('F176', \{ ask: \{ from, info/.test(ab) && !!comshell.en['ws.com.ask'] && !!comshell.id['ws.com.ask'], 'the button opens the composer with { ask } and is labelled in en + id');
}

// ---------- client: server mode against the real routes (server/community.mjs on SQLite, seeded through its API) ----------
{
  const srv = await communityServer({ base: NOW });
  const as = (who) => (u, init = {}) => fetch(srv.url + u, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + srv.sessions[who] } });
  const shared = memStore();
  const c = createClient({ fetch: as('u-rd'), storage: shared, now: () => NOW });
  eq(await c.connect(), 'server', 'the real /me answer = server mode');
  eq([c.me().id != null, c.me().name, c.me().staff], [true, 'R. Dewi', false], 'me: the reader from /me');
  const chans = await c.channels();
  ok(CHANNEL_IDS.filter(x => x !== 'all').every(id => chans.some(ch => ch.id === id)) && chans.every(ch => isChannel(ch.id)), 'every server channel maps to a screen channel and back');
  const want = seedPosts(NOW).filter(p => p.channel === 'cpm-qa' && !p.hidden).length, list = await c.list({ ch: 'cpm-qa' });
  eq([list.posts.length, list.counts.all], [want, want], 'list a channel with its counts');
  ok(list.posts.every(p => p.channel === 'cpm-qa' && typeof p.id === 'string'), 'posts come back in the screens\' channel ids, ids as strings');
  const fr = await c.list({ ch: 'feature-requests', tab: 'planned' });
  ok(fr.posts.length === 1 && fr.posts[0].status === 'planned' && fr.counts.planned === 1 && fr.counts.in_progress === 1, 'status tabs: slugs on screen, display names on the wire, a count per tab');
  const p1 = srv.ids.p1, one = await c.get(p1);
  ok(one.post.title.startsWith('Total float') && one.comments.length === 3 && one.post.repro && one.post.repro.hash === srv.pack.resultHash && one.post.repro.full, 'one post with its replies and its full repro pack');
  ok(!/<p>/.test(one.post.body) && one.post.body.includes('Finish On or Before'), 'the sanitised HTML body reads as text');
  ok(canAnswer(one.post, c.me()) && one.post.same === 3 && !one.post.mineSame && one.post.following, 'the poster may answer; three saw it too, not me; the poster follows own post');
  await c.follow('channel:cpm-qa', true);
  ok((await c.channels()).find(x => x.id === 'cpm-qa').following, 'Follow a channel');
  await c.follow('post:' + p1, true);
  ok((await c.get(p1)).post.following, 'Follow a post');
  await c.follow('post:' + p1, false);
  ok(!(await c.get(p1)).post.following, 'Unfollow a post');
  const r = await c.react(p1, { kind: 'same', on: true });
  eq([r.count, r.mine, (await c.get(p1)).post.mineSame], [4, true, true], 'I see this too counts me');
  const h = await c.react(p1, { kind: 'helpful', on: true, commentId: srv.ids.c2 });
  ok(h.mine && (await c.get(p1)).comments.find(x => x.id === srv.ids.c2).mineHelpful, 'Helpful on a reply');
  const text = 'Same here on the day grid.\n\nSecond line & <b>more</b>';
  const rep = await c.reply(p1, { body: text, parentId: srv.ids.c1 }), after = await c.get(p1);
  ok(rep.comment.parentId === srv.ids.c1 && after.comments.length === 4 && after.comments.at(-1).body === text, 'a reply to a reply; the text round-trips as text');
  const ans = await c.answer(p1, srv.ids.c1);
  eq([ans.post.answerId, statusOf(ans.post)], [srv.ids.c1, 'answered'], 'the poster marks an answer');
  const np = await c.post({ channel: 'cpm-qa', type: 'calc', title: 'SF link and free float', body: 'Why is free float negative?', visibility: 'community', repro: srv.pack, footer: 'App 2026.10 · engine js' });
  const npFull = await c.get(np.post.id);
  ok(np.post.author.id === c.me().id && npFull.post.repro.hash === srv.pack.resultHash && /App 2026\.10/.test(npFull.post.body), 'a calculation question goes with its pack and the calc stamp line');
  ok((await c.list({ ch: 'cpm-qa' })).posts[0].id === np.post.id, 'a new post lists first');
  const noPack = await c.post({ channel: 'cpm-qa', type: 'calc', title: 'No pack here', body: 'x' }).then(() => null, e => e);
  eq(noPack && noPack.code, 'VALIDATION', 'the server refuses a calculation question without a pack');
  const lt = await c.post({ channel: 'showcase', type: 'discussion', title: 'Listing thread', body: 'Questions here.', listing: 'acme.other' });
  const byL = (await c.list({ listing: 'acme.other' })).posts;
  ok(byL.length === 1 && threadForListing(byL, 'acme.other').id === lt.post.id && lt.post.channel === 'showcase', 'a listing finds its thread on the server');
  const ext = await c.get(srv.ids.p13);
  ok(ext.post.attachment.kind === 'solx' && ext.post.attachment.b64 && attachmentSummary(ext.post.attachment).key === 'acme.lookahead', 'the .solx of a Showcase post comes back as bytes; the card reads the package');
  let changed = 0; const off = c.onChange(() => changed++);
  await c.react(p1, { kind: 'same', on: false }); off(); await c.react(p1, { kind: 'same', on: true });
  eq(changed, 1, 'onChange tells the open windows once per write, off() stops it');
  const bad = await c.post({ channel: 'release-notes', type: 'announcement', title: 'xyz', body: 'y' }).then(() => null, e => e);
  ok(bad && bad.code === 'FORBIDDEN' && bad.message.length > 0, 'a 403 from the server is a FORBIDDEN error with its message');
  await c.report(srv.ids.p3, 'Same as an older thread');
  const notMod = await c.reports().then(() => null, e => e);
  eq(notMod && notMod.code, 'FORBIDDEN', 'a member reads no reports');
  const st = createClient({ fetch: as('u-st'), storage: memStore(), now: () => NOW });
  await st.connect();
  ok(st.me().staff && st.me().admin, 'staff from /me');
  const reps = await st.reports();
  ok(reps.some(x => x.postId === srv.ids.p2) && reps.some(x => x.postId === srv.ids.p3), 'the moderator sees the reports, in screen ids');
  eq((await st.moderate(srv.ids.p2, 'lock')).post.locked, true, 'moderation: lock');
  eq((await st.moderate(srv.ids.p2, 'move', { channel: 'parity' })).post.channel, 'parity', 'moderation: move (screen channel ids both ways)');
  eq((await st.moderate(srv.ids.p2, 'status', { status: 'in_progress' })).post.status, 'in_progress', 'moderation: set status');
  eq((await st.moderate(srv.ids.p2, 'hide')).post.hidden, true, 'moderation: hide');
  ok((await st.all()).some(p => p.id === srv.ids.p2 && p.hidden) && !(await c.all()).some(p => p.id === srv.ids.p2), 'staff still lists the hidden post, a member no longer');
  const cachedClient = createClient({ fetch: async () => { throw new TypeError('network down'); }, storage: shared, now: () => NOW });
  eq(await cachedClient.connect(), 'offline', 'no server = offline');
  const cl = await cachedClient.list({ ch: 'cpm-qa' });
  ok(cl.offline && cl.posts.some(p => p.id === np.post.id), 'offline reads the cached copy of the last server posts');
  ok(!cl.posts.some(p => (p.repro && p.repro.full) || (p.attachment && (p.attachment.b64 || p.attachment.data))), 'the cache keeps no full packs and no attachment bytes');
  await srv.close();
}

// ---------- client: offline (static / single-file build) ----------
{
  const st = memStore();
  const html = async () => ({ ok: true, status: 200, headers: { get: () => 'text/html' }, json: async () => { throw new Error('html'); } });
  const c = createClient({ fetch: html, storage: st, now: () => NOW });
  eq(await c.connect(), 'offline', 'an HTML answer (static build, SPA fallback) = offline');
  eq(c.me(), null, 'offline has no account');
  const l = await c.list({ ch: 'all' });
  ok(l.posts.length === seedPosts(NOW).filter(p => !p.hidden).length && l.offline, 'offline lists the seeded read-only community');
  ok((await c.get('p1')).comments.length === seedComments(NOW).filter(x => x.postId === 'p1').length, 'offline reads a post with its replies');
  for (const [name, call] of [['post', () => c.post({ channel: 'cpm-qa', title: 'x', body: 'y' })], ['reply', () => c.reply('p1', { body: 'x' })], ['react', () => c.react('p1', { kind: 'same', on: true })], ['follow', () => c.follow('channel:cpm-qa', true)], ['answer', () => c.answer('p1', 'c1')], ['moderate', () => c.moderate('p1', 'hide')]]) {
    const e = await call().then(() => null, x => x);
    eq(e && e.code, OFFLINE, 'offline refuses ' + name);
  }
  const d = c.drafts.save({ channel: 'cpm-qa', title: 'Draft one', body: 'b' });
  ok(d.id && c.drafts.list().length === 1 && c.drafts.list()[0].draft.title === 'Draft one', 'offline keeps a local draft');
  c.drafts.save({ ...d.draft, title: 'Draft one, edited' }, d.id);
  eq([c.drafts.list().length, c.drafts.list()[0].draft.title], [1, 'Draft one, edited'], 'saving a draft again replaces it');
  c.drafts.remove(d.id); eq(c.drafts.list().length, 0, 'a draft is removed');
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
  const cb = createClient({ fetch: html, storage: blocked, now: () => NOW });
  await cb.connect(); ok((await cb.list({ ch: 'all' })).posts.length > 0 && cb.drafts.save({ title: 'x' }).id, 'blocked storage still reads the seed and keeps drafts in memory');
  const signedOut = createClient({ fetch: async () => ({ ok: false, status: 401, headers: { get: () => 'application/json' }, json: async () => ({ error: 'Sign in first.' }) }), storage: memStore(), now: () => NOW });
  eq(await signedOut.connect(), 'signedout', 'a 401 = a server you are not signed in to');
}

// ---------- installable posts (COM-006): the seam and the default installer ----------
{
  const p = seedPosts(NOW), lay = p.find(x => x.attachment && x.attachment.kind === 'layout'), ext = p.find(x => x.attachment && x.attachment.kind === 'solx');
  ok(lay && ext, 'the seeded Showcase has an installable layout and an extension');
  const sl = attachmentSummary(lay.attachment), se = attachmentSummary(ext.attachment);
  eq([sl.kind, sl.included.length, sl.scopes.length], ['layout', 1, 0], 'a layout includes one Gantt layout and asks for no scope');
  ok(se.included.length >= 1 && se.version === '1.0.0' && Array.isArray(se.scopes), 'an extension lists what it includes, its version and scopes');
  let imported = null, activated = null;
  const app = { gtImportLayout: (file) => file.text().then(t => { imported = JSON.parse(t); }) };
  const memReg = (await import('../src/plugins/localRegistry.js')).openRegistry({ backend: (await import('../src/plugins/localRegistry.js')).memoryBackend() });
  const r1 = await installAttachment(app, lay.attachment, { registry: memReg, activate: (rec) => { activated = rec; } });
  ok(r1.ok && imported && imported.format === 'schedmate.gantt.layout', 'a layout installs through the app\'s layout import');
  const r2 = await installAttachment(app, ext.attachment, { registry: memReg, activate: (rec) => { activated = rec; } });
  ok(r2.ok && activated && activated.key === ext.attachment.manifest.key && (await memReg.get(activated.key)), 'an extension installs into the local registry and starts');
  const r3 = await installAttachment(app, { kind: 'solx', name: 'broken', manifest: { key: 'x' }, files: {} }, { registry: memReg, activate: () => {} });
  ok(!r3.ok && r3.errors.length, 'a broken package is refused with the validator\'s reasons');
  const r4 = await installAttachment(app, { kind: 'script' }, { registry: memReg });
  ok(!r4.ok, 'an unknown attachment kind is refused');
  // the card reads the package that gets installed: a field beside the bytes cannot widen or hide what it asks for
  const bytes = writeSolx(ext.attachment.manifest, Object.fromEntries(Object.entries(ext.attachment.files).map(([k, v]) => [k, new TextEncoder().encode(v)])));
  const lying = { kind: 'solx', name: 'x', b64: Buffer.from(bytes).toString('base64'), manifest: { ...ext.attachment.manifest, key: 'acme.other', scopes: ['project.read'] } };
  const sb = attachmentSummary(lying);
  eq([sb.key, sb.scopes], [ext.attachment.manifest.key, ext.attachment.manifest.scopes], 'a .solx sent as bytes: the summary comes from its own manifest, never from att.manifest');
  const rb = await installAttachment(app, lying, { registry: memReg, activate: () => {} });
  ok(rb.ok && rb.record.key === ext.attachment.manifest.key, 'and the same package is what installs');
  ok(attachmentSummary({ kind: 'solx', name: 'junk', b64: 'bm90IGEgemlw' }).errors.length > 0, 'bytes that are no package: the card says why, nothing to consent to');
  let seen = null; setInstaller(async (a, att) => { seen = att.name; return { ok: true, via: 'store' }; });
  eq((await installAttachment(app, lay.attachment)).via, 'store', 'a wired installer (PLG-012 consent) takes over');
  ok(seen === lay.attachment.name, 'the wired installer gets the attachment');
  setInstaller(null);
  eq(await openSandbox({}, { hash: 'c41f 9a02 77be' }), null, 'Open in my sandbox: nothing wired yet = not available');
  setSandboxOpener(async (a, pack) => ({ hash: pack.hash }));
  eq(await openSandbox({}, { hash: 'c41f 9a02 77be' }), { hash: 'c41f 9a02 77be' }, 'COM-003 wires the sandbox through setSandboxOpener');
  setSandboxOpener(null);
}

// ---------- seed: synthetic only ----------
{
  const text = JSON.stringify([seedPosts(NOW), seedComments(NOW)]);
  ok(!/\.xer|\.sprj|OneDrive|[A-Z]:\\\\/i.test(text), 'the seed carries no file names or paths');
  ok(seedPosts(NOW).every(p => isChannel(p.channel) && p.channel !== 'all'), 'every seeded post sits in a real channel');
}

// emoji reactions: slugs in, faces out, only counted kinds, mine per post / reply
ok(EMOJI_KINDS.length === 6 && EMOJI_KINDS.every(k => faceOf(k)), 'six emoji kinds, each with a face');
ok(JSON.stringify(emojiCounts({ same: 2, helpful: 1, party: 3, heart: 0, x: 9 })) === '{"party":3}', 'emojiCounts keeps only emoji kinds with a count');
{ const p = postIn({ id: 7, channel: 'cpm-qa', type: 'question', title: 't', reactions: { same: 1, thumbs: 2 } }, { reactions: [{ kind: 'thumbs', commentId: null }, { kind: 'heart', commentId: 3 }] });
  ok(p.emoji.thumbs === 2 && p.mineEmoji.join() === 'thumbs', 'postIn: emoji counts and mine on the post');
  const c = commentIn({ id: 3, postId: 7, reactions: { helpful: 1, heart: 4 } }, { reactions: [{ kind: 'heart', commentId: 3 }] });
  ok(c.emoji.heart === 4 && c.mineEmoji.join() === 'heart' && c.helpful === 1, 'commentIn: emoji counts and mine on the reply'); }
// GDS-008: Google Drive / Docs / Sheets links in a post become link cards; anything else stays text
{ const L = driveLinksIn('See https://docs.google.com/spreadsheets/d/1AbC_x-9/edit#gid=0 and https://drive.google.com/file/d/0Bz-77/view?usp=sharing, also https://evil.example/drive.google.com/file/d/x and https://drive.google.com/file/d/0Bz-77/view again.');
  ok(L.length === 2 && L[0].kind === 'sheet' && L[0].id === '1AbC_x-9' && L[1].kind === 'file' && L[1].id === '0Bz-77', 'driveLinksIn: a Sheet and a Drive file, each once, no look-alike host');
  ok(L[0].url === 'https://docs.google.com/spreadsheets/d/1AbC_x-9' && L[1].url === 'https://drive.google.com/file/d/0Bz-77/view', 'driveLinksIn: rebuilt canonical links, no query or fragment carried');
  ok(driveLinksIn('https://docs.google.com/document/d/D0c1/edit')[0].kind === 'doc' && driveLinksIn('https://drive.google.com/drive/folders/F01d')[0].kind === 'folder', 'driveLinksIn: docs and folders');
  ok(driveLinksIn('').length === 0 && driveLinksIn(null).length === 0 && driveLinksIn('javascript:alert(1) docs.google.com/spreadsheets/d/x').length === 0, 'driveLinksIn: empty, null and a link without https give nothing'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
