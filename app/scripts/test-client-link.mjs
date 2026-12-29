// G8.1: sign-in-free client review link with a comment thread.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { mintToken, isToken, addComment, threadOf, pageUrl, commentsApi, makeComment } from '../src/workspace/logic/clientLink.js';
import { viewerHtml } from '../src/workspace/logic/publish.js';
import { createClientLink, clientLinkRoutes } from '../../server/clientLink.mjs';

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
  const store = new Map();
  const auth = { roleIn: async () => 'editor' };
  const api = createClientLink({ auth, store, appUrl: 'http://localhost:33033', now: () => 1 });
  const created = await api.create({ id: 1, email: 'a@b.c' }, '9', { html: '<html>ok</html>', title: 'Demo', token: 'AbCdEfGhIjKlMnOpQrStUv' });
  ok(created.ok && created.token === 'AbCdEfGhIjKlMnOpQrStUv' && /\/r\//.test(created.url), 'create returns url');
  ok(api.get('AbCdEfGhIjKlMnOpQrStUv').html.includes('ok'), 'get returns the page');
  const posted = api.postComment('AbCdEfGhIjKlMnOpQrStUv', { text: 'Please check finish', by: 'Owner' });
  ok(posted.ok && posted.comments.length === 1, 'anonymous postComment');
  eq(api.listComments('AbCdEfGhIjKlMnOpQrStUv').comments[0].text, 'Please check finish', 'listComments');
  const routes = clientLinkRoutes(api);
  ok(routes.length === 5 && routes.some(r => r[0] === 'DELETE' && r[3]) && routes.some((r) => r[3] === false), 'public routes exist for the page and comments');
}

console.log('OK ' + n);
