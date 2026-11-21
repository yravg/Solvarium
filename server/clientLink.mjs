// G8.1: sign-in-free client review links. A planner posts a published HTML page once; anyone with the
// token can open /r/:token and post comments without an account. Store is in-memory (tests and local);
// a process restart clears links.
import { HttpError } from './auth.mjs';
import { mintToken, isToken, addComment, pageUrl, commentsApi } from '../app/src/workspace/logic/clientLink.js';

const HTML_MAX = 8 * 1024 * 1024;
const COMMENT_CAP = 500;

export function createClientLink({ auth, now = () => Date.now(), appUrl = 'http://localhost:33033', store = new Map() } = {}) {
  const api = {
    store,
    async create(user, orgId, body = {}) {
      const role = await auth.roleIn(user.id, orgId);
      if (!role) throw new HttpError(404, 'Not found.');
      if (role === 'viewer') throw new HttpError(403, 'Viewers cannot mint a client link.');
      const html = String(body.html == null ? '' : body.html);
      if (!html || html.length > HTML_MAX) throw new HttpError(400, 'Give a published HTML page under 8 MB.');
      const token = isToken(body.token) ? String(body.token) : mintToken();
      if (store.has(token)) throw new HttpError(409, 'That link token is already in use.');
      const title = String(body.title || 'Schedule').slice(0, 120);
      const row = { token, orgId: String(orgId), title, html, comments: [], by: user.email || user.name || 'planner', at: now() };
      store.set(token, row);
      return { ok: true, token, url: pageUrl(appUrl, token), commentsUrl: commentsApi(appUrl, token) };
    },
    get(token) {
      if (!isToken(token)) return null;
      return store.get(token) || null;
    },
    listComments(token) {
      const row = api.get(token);
      if (!row) throw new HttpError(404, 'Link not found.');
      return { ok: true, comments: row.comments.slice() };
    },
    postComment(token, body = {}) {
      const row = api.get(token);
      if (!row) throw new HttpError(404, 'Link not found.');
      if (row.comments.length >= COMMENT_CAP) throw new HttpError(400, 'This link already has ' + COMMENT_CAP + ' comments.');
      const r = addComment(row.comments, body, () => new Date(now()).toISOString());
      if (!r.ok) throw new HttpError(400, r.error);
      row.comments = r.comments;
      store.set(token, row);
      return { ok: true, comment: r.comment, comments: row.comments.slice() };
    },
  };
  return api;
}

export function clientLinkRoutes(api) {
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/client-link$/, ({ user, m, body }) => api.create(user, m[1], body), true],
    ['GET', /^\/api\/client-link\/([A-Za-z0-9]+)\/comments$/, ({ m }) => api.listComments(m[1]), false],
    ['POST', /^\/api\/client-link\/([A-Za-z0-9]+)\/comments$/, ({ m, body }) => api.postComment(m[1], body), false],
    ['GET', /^\/r\/([A-Za-z0-9]+)$/, ({ m }) => {
      const row = api.get(m[1]);
      if (!row) throw new HttpError(404, 'Link not found.');
      return { html: row.html };
    }, false],
  ];
}
