// G8.1: sign-in-free client review link with a comment thread.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { mintToken, isToken, addComment, threadOf, pageUrl, commentsApi, makeComment } from '../src/workspace/logic/clientLink.js';
import { viewerHtml } from '../src/workspace/logic/publish.js';
import { createClientLink, clientLinkRoutes } from '../../server/clientLink.mjs';
import { migrate, openDb } from '../../server/db/migrate.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('G8.1 pure helpers');
{
  const t = mintToken(() => 0.1);
  ok(isToken(t) && t.length === 22, 'mintToken makes a 22-char token');
  ok(!isToken('short') && !isToken('has space!'), 'isToken refuses junk');
  eq(pageUrl('http://x/', 'Ab'), 'http://x/r/Ab', 'pageUrl');
  eq(commentsApi('http://x', 'Ab'), 'http://x/api/client-link/Ab/comments', 'commentsApi');
  const a = addComment([], { text: 'Looks late', by: 'Client' });
  ok(a.ok && a.comments.length === 1 && a.comment.text === 'Looks late', 'addComment');
  const bad = addComment([], { text: '  ' });
  ok(!bad.ok, 'blank comment refused');
  const r = addComment(a.comments, { text: 'Noted', by: 'Planner', parent: a.comment.id });
  ok(r.ok && threadOf(r.comments)[0].replies.length === 1, 'thread nests a reply');
  ok(!addComment(a.comments, { text: 'x', parent: 'missing' }).ok, 'orphan reply refused');
  ok(makeComment({ text: 'ok' }).ok, 'makeComment');
}

console.log('G8.1 published page carries Comments');
{
  const p0 = E.buildConstruction();
  const cpm = E.solveCPM(p0);
  const html = viewerHtml({ project: p0, cpm, res: null, startISO: '2024-07-15', stamp: 't', base: 'demo' }, {
    scope: 'pack', clientLink: { token: 'AbCdEfGhIjKlMnOpQrStUv', commentsUrl: '/api/client-link/AbCdEfGhIjKlMnOpQrStUv/comments', comments: [] },
  });
  ok(html.includes('id="comments"') && html.includes('id="cadd"') && html.includes('Comments'), 'viewer has a Comments tab');
  ok(html.includes('AbCdEfGhIjKlMnOpQrStUv') && html.includes('commentsUrl'), 'page embeds the token and comments URL');
}

console.log('G8.1 server store');
{
  const dir = await mkdtemp(join(tmpdir(), 'solv-client-links-'));
  const file = join(dir, 'links.sqlite');
  const auth = { roleIn: async () => 'editor' };
  const user = { id: 'editor' }, token = 'AbCdEfGhIjKlMnOpQrStUv';
  let db = await openDb(file), at = 1;
  const service = () => createClientLink({ db, auth, now: () => at });
  const reopen = async () => { await db.close(); db = await openDb(file); return service(); };
  try {
    await migrate(db);
    await db.exec("INSERT INTO accounts(id, name, created_at) VALUES (9, 'Test', '2026')");
    await db.exec("INSERT INTO users(id, email, created_at) VALUES ('editor', 'guest-review@example.test', '2026')");
    let api = service();
    const created = await api.create(user, '9', { html: '<html>ok</html>', token });
    ok(created.ok && created.token === token && /\/r\//.test(created.url), 'create returns url');
    api = await reopen();
    ok((await api.page(token)).html.includes('ok'), 'snapshot survives reopen');
    await Promise.all(['Please check finish', 'Check start too'].map(text => api.postComment(token, { text })));
    api = await reopen();
    eq((await api.listComments(token)).comments.map(c => c.text).sort(), ['Check start too', 'Please check finish'], 'both concurrent comments survive reopen');
    await api.revoke(user, '9', token);
    api = await reopen();
    await assert.rejects(api.page(token), { status: 404 });
    await assert.rejects(api.create(user, '9', { html: 'duplicate', token }), { status: 409 });
    const expiring = await api.create(user, '9', { html: 'expire' });
    at += 604800000;
    api = await reopen();
    await assert.rejects(api.postComment(expiring.token, { text: 'Late' }), { status: 404 });
    await api.create(user, '9', { html: 'cleanup' });
    eq(await db.get('SELECT html, comments FROM client_links WHERE token = ?', expiring.token).then(row => ({ ...row })), { html: null, comments: '[]' }, 'expired snapshot and thread cleared');
    const routes = clientLinkRoutes(api);
    ok(routes.length === 5 && routes.some(r => r[0] === 'DELETE' && r[3]) && routes.some((r) => r[3] === false), 'public routes exist for the page and comments');
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
}

console.log('OK ' + n);
