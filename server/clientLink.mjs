// G8.1: sign-in-free client review links. A planner posts a published HTML page once; anyone with the
// token can open /r/:token and post comments without an account. The shared account database holds the snapshot and thread.
import { HttpError } from './auth.mjs';
import { mintToken, isToken, addComment, pageUrl, commentsApi } from '../app/src/workspace/logic/clientLink.js';

const HTML_MAX = 8 * 1024 * 1024;
const COMMENT_CAP = 500;
const WEEK = 604800000;
const absent = () => new HttpError(404, 'Link not found.');

export function createClientLink({ db, auth, now = () => Date.now(), appUrl = 'http://localhost:33033' }) {
  async function authorize(user, orgId) {
    const role = await auth.roleIn(user.id, orgId);
    if (!role) throw new HttpError(404, 'Not found.');
    if (!['editor', 'owner'].includes(role)) throw new HttpError(403, 'Viewers cannot mint a client link.');
  }

  async function read(handle, fields, token, lock = '') {
    if (!isToken(token)) throw absent();
    const row = await handle.get('SELECT ' + fields + ' FROM client_links WHERE token = ? AND html IS NOT NULL AND expires > ?' + lock, token, now());
    if (!row) throw absent();
    return row;
  }

  const api = {
    async create(user, orgId, body = {}) {
      await authorize(user, orgId);
      const html = String(body.html == null ? '' : body.html);
      if (!html || html.length > HTML_MAX) throw new HttpError(400, 'Give a published HTML page under 8 MB.');
      const token = isToken(body.token) ? String(body.token) : mintToken();
      await db.tx(async t => {
        const at = now();
        await t.run("UPDATE client_links SET html = NULL, comments = '[]' WHERE html IS NOT NULL AND expires <= ?", at);
        const result = await t.run('INSERT INTO client_links (token, org_id, owner, expires, html) VALUES (?, ?, ?, ?, ?) ON CONFLICT (token) DO NOTHING',
          token, Number(orgId), user.id, at + WEEK, html);
        if (!result.changes) throw new HttpError(409, 'That link token is already in use.');
      });
      return { ok: true, token, url: pageUrl(appUrl, token), commentsUrl: commentsApi(appUrl, token) };
    },
    page: token => read(db, 'html', token),
    async revoke(user, orgId, token) {
      await authorize(user, orgId);
      const result = await db.run("UPDATE client_links SET html = NULL, comments = '[]' WHERE token = ? AND org_id = ? AND owner = ? AND html IS NOT NULL AND expires > ?",
        token, Number(orgId), user.id, now());
      if (!result.changes) throw absent();
      return { ok: true };
    },
    async listComments(token) {
      const row = await read(db, 'comments', token);
      return { ok: true, comments: JSON.parse(row.comments) };
    },
    postComment(token, body = {}) {
      return db.tx(async t => {
        const row = await read(t, 'comments', token, t.forUpdate);
        const comments = JSON.parse(row.comments);
        if (comments.length >= COMMENT_CAP) throw new HttpError(400, 'This link already has ' + COMMENT_CAP + ' comments.');
        const r = addComment(comments, body, () => new Date(now()).toISOString());
        if (!r.ok) throw new HttpError(400, r.error);
        await t.run('UPDATE client_links SET comments = ? WHERE token = ?', JSON.stringify(r.comments), token);
        return { ok: true, comment: r.comment, comments: r.comments };
      });
    },
  };
  return api;
}

export function clientLinkRoutes(api) {
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/client-link$/, ({ user, m, body }) => api.create(user, m[1], body), true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/client-link\/([A-Za-z0-9]+)$/, ({ user, m }) => api.revoke(user, m[1], m[2]), true],
    ['GET', /^\/api\/client-link\/([A-Za-z0-9]+)\/comments$/, ({ m }) => api.listComments(m[1]), false],
    ['POST', /^\/api\/client-link\/([A-Za-z0-9]+)\/comments$/, ({ m, body }) => api.postComment(m[1], body), false],
    ['GET', /^\/r\/([A-Za-z0-9]+)$/, ({ m }) => api.page(m[1]), false],
  ];
}
