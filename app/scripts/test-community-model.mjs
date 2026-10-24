// COM-002 / COM-004 / COM-006: the pure side of the Community screens (src/community/): channels, the row model of a channel page, filters and status
// tab counts, relative age, the state a link carries, replies and answers, the repro pack preview of the composer, Ask the community drafts, the REST
// client (server mode on a fake of the contract, offline cache + local drafts) and the install seam of installable posts.
//   node scripts/test-community-model.mjs
import { GROUPS, CHANNEL_IDS, postableChannels, isChannel, TABS, STATUSES, defaultType, ck } from '../src/community/channels.js';
import { relAge, initials, encodeState, decodeState, filterPosts, tabCounts, rowOf, statusOf, canAnswer, threadOf, relatedOf, maybeAnswered, threadForListing, sandboxResult } from '../src/community/model.js';
import { scopeIds, packPreview, leaksNames, resultHash, packSummary, estimateKb } from '../src/community/packView.js';
import { ASK_SOURCES, askDraft } from '../src/community/ask.js';
import { createClient, OFFLINE } from '../src/community/client.js';
import { seedPosts, seedComments, SEED_ME } from '../src/community/seed.js';
import { setInstaller, installAttachment, attachmentSummary, setSandboxOpener, openSandbox } from '../src/community/install.js';
import { fakeCommunity } from './lib-community-fake.mjs';
import com from '../src/i18n/ws/com.js';
import comshell from '../src/i18n/ws/comshell.js';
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

// ---------- repro pack preview (composer) ----------
const PROJ = {
  activities: [
    { id: 'A1', name: 'Mobilise crane', dur: 3, preds: [], cal: 'c5' },
    { id: 'A2', name: 'Pour slab Level 2', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], cal: 'c5' },
    { id: 'A3', name: 'Paint lobby', dur: 2, preds: [{ id: 'A1', type: 'SS', lag: 1 }], cal: 'c7' },
    { id: 'M4', name: 'Handover', dur: 0, preds: [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'FS', lag: 0 }], cal: 'c5' },
  ],
};
const CPM = { ok: true, ES: { A1: 0, A2: 3, A3: 1, M4: 8 }, EF: { A1: 3, A2: 8, A3: 3, M4: 8 }, TF: { A1: 0, A2: 0, A3: 5, M4: 0 }, critical: new Set(['A1', 'A2', 'M4']) };
{
  const s = scopeIds(PROJ, CPM, ['A3']);
  eq([s.path, s.sel, s.all.length], [['A1', 'A2', 'M4'], ['A3'], 4], 'scopes: driving path, selection, whole project');
  eq(scopeIds(PROJ, { TF: { A1: 2, A2: 1, A3: 1, M4: 1 } }, []).path, ['A2', 'A3', 'M4'], 'no critical set: the least float is the driving path');
  const anon = packPreview(PROJ, s.all, { names: true }, CPM);
  eq(anon[1], 'A2  Activity 2  5 d  FS A1  TF 0 d', 'names replaced: A2 Activity 2');
  eq(anon[3], 'M4  Milestone 4  0 d  FS A2  TF 0 d', 'a milestone reads Milestone n');
  ok(!leaksNames(anon, PROJ), 'the anonymised preview carries no original name');
  const real = packPreview(PROJ, s.all, { names: false }, CPM);
  ok(real[1].includes('Pour slab Level 2') && leaksNames(real, PROJ), 'real names are seen by the check');
  eq(packPreview(PROJ, ['A2'], { names: true }, CPM), ['A2  Activity 2  5 d  FS A1  TF 0 d'], 'a link to an activity outside the scope keeps its neutral label');
  const h1 = resultHash(CPM, s.all), h2 = resultHash({ ...CPM, EF: { ...CPM.EF, A3: 4 } }, s.all);
  ok(/^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/.test(h1) && h1 !== h2 && h1 === resultHash(CPM, s.all), 'result hash: 12 hex, deterministic, moves with a date');
  ok(estimateKb(42, { cal: true }) > estimateKb(42, {}) && estimateKb(42, { res: true }) > estimateKb(42, {}), 'size grows with calendars and resources');
  const sum = packSummary(PROJ, CPM, s.path, { names: true, cal: true }, { profile: 'day', engine: 'js', dataDate: '2026-10-20', scope: 'path' });
  eq([sum.activities, sum.links, sum.calendars, sum.profile, sum.hash === resultHash(CPM, s.path)], [3, 2, 1, 'day', true], 'the pack summary: counts inside the scope, profile, hash');
  ok(!JSON.stringify(sum).includes('Pour slab'), 'the summary sent with names replaced has no original name');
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

// ---------- client: server mode on a fake of the contract ----------
{
  const fake = fakeCommunity({ now: () => NOW });
  const shared = memStore();
  const c = createClient({ fetch: fake.fetch, storage: shared, now: () => NOW });
  eq(await c.connect(), 'server', 'a JSON /me answer = server mode');
  eq(c.me().id, SEED_ME.id, 'me');
  const list = await c.list({ ch: 'cpm-qa', tab: 'all', q: '' });
  eq([list.posts.length, list.counts.all], [5, 5], 'list a channel with its counts');
  const one = await c.get('p1');
  ok(one.post.id === 'p1' && one.comments.length === 3, 'one post with its replies');
  const f = await c.follow('channel:cpm-qa', true);
  ok(f.on === true && (await c.channels()).find(x => x.id === 'cpm-qa').following, 'Follow a channel');
  const r = await c.react('p1', { kind: 'same', on: true });
  eq([r.count, r.mine], [one.post.same + 1, true], 'I see this too counts me');
  const rep = await c.reply('p1', { body: 'Same here on the day grid.', parentId: 'c1' });
  ok(rep.comment.parentId === 'c1' && (await c.get('p1')).comments.length === 4, 'a reply to a reply');
  const ans = await c.answer('p1', 'c1');
  eq(ans.post.answerId, 'c1', 'the poster marks an answer');
  const np = await c.post({ channel: 'cpm-qa', type: 'calc', title: 'SF link and free float', body: 'Why is free float negative?', visibility: 'community', repro: { activities: 3 } });
  ok(np.post.id && np.post.author.id === SEED_ME.id && (await c.list({ ch: 'cpm-qa' })).posts[0].id === np.post.id, 'a new post lists first');
  let changed = 0; const off = c.onChange(() => changed++);
  await c.react('p1', { kind: 'same', on: false }); off(); await c.react('p1', { kind: 'same', on: true });
  eq(changed, 1, 'onChange tells the open windows once per write, off() stops it');
  const bad = await c.post({ channel: 'release-notes', type: 'announcement', title: 'x', body: 'y' }).then(() => null, e => e);
  eq(bad && bad.code, 'FORBIDDEN', 'a 403 from the server is a FORBIDDEN error with its message');
  ok(bad && bad.message.length > 0, 'the refusal says why');
  const mod = await c.moderate('p2', 'lock');
  eq(mod.post.locked, true, 'moderation: lock');
  ok((await c.reports()).length >= 1, 'reported posts for moderation');
  const cachedClient = createClient({ fetch: async () => { throw new TypeError('network down'); }, storage: shared, now: () => NOW });
  eq(await cachedClient.connect(), 'offline', 'no server = offline');
  ok((await cachedClient.list({ ch: 'cpm-qa' })).posts.some(p => p.id === np.post.id), 'offline reads the cached copy of the last server posts');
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
