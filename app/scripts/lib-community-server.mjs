// The real community service (server/community.mjs through server/index.mjs createApp, a throwaway SQLite database) in this process, seeded
// through its own REST routes with the synthetic community of src/community/seed.js, for test:community-model (the client against the real
// routes) and the Playwright walk scripts/test-community-ui.mjs (page.route forwards /api/community/* here with a reader's session).
// Seed people sign in as <id>@acme.test; S. Tan is staff (an instance admin). `ids` maps the seed ids (p1, c1, ...) to the server ids.
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { buildConstruction } from '../src/engine/engine.js';
import { buildReproPack } from '../src/community/repro.js';
import { writeSolx } from '../src/plugins/solx.js';
import { seedPosts, seedComments, SEED_REPORTS } from '../src/community/seed.js';
import { chOut, textHtml } from '../src/community/client.js';
import { STATUSES } from '../src/community/channels.js';

const display = (s) => s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ');
const b64 = (bytes) => Buffer.from(bytes).toString('base64');

export async function communityServer({ base = Date.now() } = {}) {
  let at = null;
  const now = () => at ?? Date.now();
  const mailer = memoryMailer(), db = await openTestDb();
  const STAFF = 'u-st@acme.test';
  const srv = createServer(createApp({ db, mailer, now, admins: [STAFF] }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, session) => {
    const res = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const out = { status: res.status, body: await res.json().catch(() => null) };
    if (res.status >= 400 && !call.quiet) throw new Error(method + ' ' + path + ' -> ' + res.status + ' ' + JSON.stringify(out.body));
    return out;
  };
  const signIn = async (email, name) => {
    await call('POST', '/api/auth/link', { email });
    const m = [...mailer.outbox].reverse().find(x => x.to === email);
    const r = await fetch(url + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: /signin=([\w-]+)/.exec(m.text)[1], name }) });
    return (/sm_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1];
  };

  const posts = seedPosts(base), comments = seedComments(base), people = new Map();
  for (const x of [...posts.map(p => p.author), ...comments.map(c => c.author)]) people.set(x.id, x);
  const sessions = {};
  for (const [id, p] of people) sessions[id] = await signIn(id + '@acme.test', p.name);
  const reactors = (exclude, n) => [...people.keys()].filter(k => !exclude.includes(k)).slice(0, n);
  const pack = buildReproPack(buildConstruction(), { scope: 'driving', profile: 'day', stamp: 'day grid CPM' });
  const ids = {};
  const attachmentOf = (a) => (!a ? undefined : a.kind === 'layout' ? a
    : { kind: 'solx', name: a.name, b64: b64(writeSolx(a.manifest, Object.fromEntries(Object.entries(a.files).map(([k, v]) => [k, new TextEncoder().encode(v)])))) });
  // posts and replies in the order they were written, each at its own time (the rate limits and the relative ages read like the seed)
  const events = [...posts.map(p => ({ t: Date.parse(p.createdAt), p })), ...comments.map(c => ({ t: Date.parse(c.createdAt), c }))].sort((a, b) => a.t - b.t);
  for (const e of events) {
    at = e.t;
    if (e.p) {
      const p = e.p;
      const r = await call('POST', '/api/community/posts', { channel: chOut(p.channel), type: p.type, title: p.title, body: textHtml(p.body), card: p.card || undefined,
        repro: p.repro ? pack : undefined, listing: p.listing || undefined, attachment: attachmentOf(p.attachment) }, sessions[p.author.id]);
      ids[p.id] = String(r.body.id);
    } else {
      const c = e.c;
      const r = await call('POST', '/api/community/posts/' + ids[c.postId] + '/comments', { body: textHtml(c.body) }, sessions[c.author.id]);
      ids[c.id] = String(r.body.id);
      for (const u of reactors(['u-rd'], c.helpful)) await call('POST', '/api/community/posts/' + ids[c.postId] + '/react', { kind: 'helpful', on: true, commentId: Number(ids[c.id]) }, sessions[u]);
    }
  }
  at = base;
  for (const p of posts) {
    const pid = ids[p.id];
    if (p.status && STATUSES.includes(p.status)) await call('PUT', '/api/community/posts/' + pid + '/status', { status: display(p.status) }, sessions['u-st']);
    for (const u of reactors(['u-rd', p.author.id], p.same)) await call('POST', '/api/community/posts/' + pid + '/react', { kind: 'same', on: true }, sessions[u]);
    if (p.answerId) await call('POST', '/api/community/posts/' + pid + '/accept', { commentId: Number(ids[p.answerId]) }, sessions[p.author.id]);
    if (p.hidden) await call('POST', '/api/community/posts/' + pid + '/mod', { action: 'hide', reason: 'Seeded as hidden' }, sessions['u-st']);
  }
  const lw = [...people.values()].find(x => x.name === 'L. Wong').id;
  for (const r of SEED_REPORTS) await call('POST', '/api/community/reports', { postId: Number(ids[r.postId]), reason: r.reason }, sessions[lw]);
  at = null; // from here on the server runs on the real clock
  return { url, sessions, ids, pack, db, call, setNow: (ms) => { at = ms; }, close: async () => { srv.close(); await db.close(); } };
}
