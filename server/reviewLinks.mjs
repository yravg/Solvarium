import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from './auth.mjs';

const WEEK = 7 * 86400000;
const MIB = 1024 * 1024;
const digest = session => createHash('sha256').update(session).digest('hex');
const missing = () => new HttpError(404, 'Review link not found.');
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function validate(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 400 || [...title].length > 200) throw new HttpError(400, 'Give a title of 1 to 200 characters.');
  const raw = typeof body.domain === 'string' ? body.domain.trim() : '';
  const domain = /^[a-zA-Z0-9.-]{1,253}$/.test(raw) ? raw.toLowerCase() : '';
  if (body.domain !== '' && (!domain.includes('.') || !domain.split('.').every(part => label.test(part)))) {
    throw new HttpError(400, 'Enter a work email domain or an empty string for a public link.');
  }
  if (!Array.isArray(body.pages) || !body.pages.length || body.pages.length > 100) throw new HttpError(400, 'Give 1 to 100 slides.');
  let pages;
  try { pages = JSON.stringify(body.pages); } catch { throw new HttpError(400, 'Invalid slide data.'); }
  const bytes = Buffer.byteLength(pages);
  if (bytes > 2 * MIB) throw new HttpError(400, 'Slide data exceeds 2 MiB.');
  return { title, domain, pages, bytes };
}

async function member(db, org, user, lock = false) {
  if (!/^\d+$/.test(org) || Number(org) > 2147483647) throw missing();
  if (lock) await db.lockAccount(Number(org));
  const row = await db.get('SELECT role FROM members WHERE account_id = ? AND user_id = ? AND deactivated_at IS NULL', Number(org), user.id);
  if (!row?.role) throw missing();
  return row.role;
}

export function createReviewLinks({ db, auth, now = Date.now }) {
  const iso = (offset = 0) => new Date(now() + offset).toISOString();
  return {
    async verify(session, user) {
      await db.run('DELETE FROM review_verified WHERE expires <= ?', iso());
      await db.run('INSERT INTO review_verified (token_hash, email, expires) VALUES (?, ?, ?)', digest(session), user.email, iso(WEEK));
    },
    async create({ user, m, body }) {
      const org = m[1];
      return db.tx(async t => {
        if (await member(t, org, user, true) === 'viewer') throw new HttpError(403, 'Viewers cannot create review links.');
        const { title, domain, pages, bytes } = validate(body);
        if (t.dialect === 'postgres') await t.exec('LOCK TABLE review_links IN SHARE ROW EXCLUSIVE MODE');
        const at = now(), created = new Date(at).toISOString(), expires = new Date(at + WEEK).toISOString();
        await t.run('DELETE FROM review_links WHERE expires <= ?', created);
        const usage = await t.get('SELECT COUNT(CASE WHEN owner = ? THEN 1 END) AS owned, COALESCE(SUM(bytes), 0) AS used FROM review_links', user.id);
        if (Number(usage.owned) >= 50 || Number(usage.used) + bytes > 128 * MIB) throw new HttpError(429, 'Review link limit reached. Revoke unused links.');
        const id = randomBytes(32).toString('hex');
        await t.run('INSERT INTO review_links (id, org_id, owner, title, domain, pages, bytes, expires, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, Number(org), user.id, title, domain, pages, bytes, expires, created);
        return { id, expires };
      });
    },
    async list({ user, m }) {
      await member(db, m[1], user);
      const links = await db.all('SELECT id, title, domain, expires FROM review_links WHERE org_id = ? AND owner = ? AND expires > ? ORDER BY created DESC, id DESC', Number(m[1]), user.id, iso());
      return { links };
    },
    async revoke({ user, m }) {
      await member(db, m[1], user);
      const result = await db.run('DELETE FROM review_links WHERE org_id = ? AND owner = ? AND id = ? AND expires > ?', Number(m[1]), user.id, m[2], iso());
      if (!result.changes) throw missing();
      return { ok: true };
    },
    async read({ m, session }) {
      const row = await db.get('SELECT domain FROM review_links WHERE id = ? AND expires > ?', m[1], iso());
      if (!row) throw missing();
      if (row.domain) {
        const user = await auth.userFor(session);
        if (!user) throw new HttpError(401, 'Sign in with your work email.');
        const verified = await db.get('SELECT email FROM review_verified WHERE token_hash = ? AND expires > ?', digest(session), iso());
        const host = /^[^@\s]+@([a-zA-Z0-9.-]+)$/.exec(user.email)?.[1];
        if (verified?.email !== user.email || host?.toLowerCase() !== row.domain) {
          throw new HttpError(403, 'Use a verified work email from the allowed domain.');
        }
      }
      const data = await db.get('SELECT pages, title FROM review_links WHERE id = ? AND domain = ? AND expires > ?', m[1], row.domain, iso());
      if (!data) throw missing();
      return { pages: JSON.parse(data.pages), title: data.title };
    },
  };
}

export function reviewLinkRoutes(api) {
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/review-links$/, api.create, true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/review-links$/, api.list, true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/review-links\/([a-f0-9]{64})$/, api.revoke, true],
    ['GET', /^\/api\/review-links\/([a-f0-9]{64})$/, api.read, false],
  ];
}
