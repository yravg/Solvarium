// Feedback inbox (F204, the Solvarium port of Clausarium F307). Reference twin of engine-rs/crates/solvarium-server/src/feedback.rs;
// the parity gate (app/scripts/test-server-rs.mjs) sends app/scripts/server-rs/13-feedback.mjs to both and compares the answers.
//
//   POST  /api/feedback                 { text, orgId?, screen?, url?, context?, pins? } -> { id, orgId, status, createdAt }
//   GET   /api/feedback?org=&status=&page=&limit=           -> { rows, total, page, limit }
//   PATCH /api/feedback/:id             { status }          -> the row
//   GET   /api/feedback/export?org=&status=&format=csv|json -> a download (at most 5000 rows)
//
// Who: anyone signed in sends (20 notes an hour). A server admin (SCHEDMATE_ADMIN_EMAILS) reads every note; the owner of an organisation
// reads the notes sent to it; a non-member gets 404, another member 403. Tenant: the note belongs to orgId (the sender must be a member),
// else to the tenant host when the sender is a member there, else to no organisation (admins only). The url loses every query or hash
// pair whose key looks like a secret; context and pins are rebuilt from known fields only.
import { randomBytes } from 'node:crypto';
import { HttpError } from './auth.mjs';

const RATE = [20, 3600e3], EXPORT_MAX = 5000;
const STATUSES = ['open', 'triaged', 'done', 'wontfix'], INTENTS = ['wrong', 'missing', 'unclear', 'idea'];
const SECRET = /token|secret|pass|key|session|auth|code|sig/i;
const SCREEN = /^F\d{1,4}$/;
const COLUMNS = 'f.id, f.org_id, f.body, f.screen, f.url, f.context_json, f.pins_json, f.status, f.created_at, f.updated_at, u.name, u.email';
const str = (v) => (typeof v === 'string' ? v : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const keepPairs = (part) => part.split('&').filter(p => !SECRET.test(p.split('=')[0])).join('&');
/** the url with every query and hash pair whose key looks like a secret removed; an emptied query or hash goes too */
export function cleanUrl(u) {
  const h = u.indexOf('#'), base = h < 0 ? u : u.slice(0, h), hash = h < 0 ? null : u.slice(h + 1);
  const q = base.indexOf('?'), path = q < 0 ? base : base.slice(0, q), query = q < 0 ? null : base.slice(q + 1);
  const kq = query == null ? '' : keepPairs(query), kh = hash == null ? '' : keepPairs(hash);
  return path + (kq ? '?' + kq : '') + (kh ? '#' + kh : '');
}

const dim = (v) => (Number.isInteger(v) && v >= 0 && v <= 100000 ? v : 0);
function contextJson(c) {
  c = obj(c); const vp = obj(c.viewport);
  const theme = c.theme === 'light' || c.theme === 'dark' ? c.theme : '';
  const ver = /^[A-Za-z0-9_.+-]{0,40}$/.test(str(c.appVersion)) ? str(c.appVersion) : '';
  const lang = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(str(c.lang)) ? str(c.lang) : '';
  return JSON.stringify({ viewport: { w: dim(vp.w), h: dim(vp.h) }, theme, appVersion: ver, lang });
}

function pin(i, p) {
  p = obj(p);
  const selector = str(p.selector).trim();
  if (!selector || selector.length > 300) throw new HttpError(400, 'Each pin needs a selector of at most 300 characters.');
  const note = str(p.note).trim();
  if (note.length > 1000) throw new HttpError(400, 'A pin note may have at most 1000 characters.');
  const label = str(p.label).trim();
  if (label.length > 120) throw new HttpError(400, 'A pin label may have at most 120 characters.');
  const intent = str(p.intent);
  if (!INTENTS.includes(intent)) throw new HttpError(400, 'intent must be wrong, missing, unclear or idea.');
  const screen = str(p.screen);
  if (screen && !SCREEN.test(screen)) throw new HttpError(400, 'screen must look like F12.');
  return { n: i + 1, selector, screen, intent, label, note };
}

/** the note of a POST body, or HttpError 400 */
export function validate(b) {
  b = obj(b);
  const text = str(b.text).trim();
  if (!text || text.length > 4000) throw new HttpError(400, 'Write the note: 1 to 4000 characters.');
  const screen = str(b.screen);
  if (screen && !SCREEN.test(screen)) throw new HttpError(400, 'screen must look like F12.');
  const url = str(b.url);
  if (url.length > 500) throw new HttpError(400, 'url may have at most 500 characters.');
  if (b.pins != null && !Array.isArray(b.pins)) throw new HttpError(400, 'pins must be a list.');
  const pins = b.pins || [];
  if (pins.length > 5) throw new HttpError(400, 'At most 5 pins per note.');
  return { text, screen, url: cleanUrl(url), context: contextJson(b.context), pins: JSON.stringify(pins.map((p, i) => pin(i, p))) };
}

/** one CSV cell: a leading = + - @ tab or CR gets a ' (no formula in a spreadsheet), then quotes when needed */
export function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const parseOr = (t, d) => { try { return JSON.parse(t); } catch { return d; } };
const pinsText = (t) => (Array.isArray(parseOr(t, null)) ? parseOr(t, null) : [])
  .map(p => `#${p.n} [${p.intent}] ${p.selector}${p.note ? ' - ' + p.note : ''}`).join(' | ');

const rowOf = (r) => ({
  id: r.id, orgId: r.org_id == null ? null : Number(r.org_id), author: r.name || '', email: r.email || '', text: r.body,
  screen: r.screen, url: r.url, context: parseOr(r.context_json, {}), pins: parseOr(r.pins_json, []), status: r.status,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export function createFeedback({ db, auth, admins = [], now = () => Date.now() }) {
  const iso = (ms = now()) => new Date(ms).toISOString();
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => adminSet.has(String(user.email || '').toLowerCase());
  const signedIn = (user) => { if (!user) throw new HttpError(401, 'Sign in first.'); };
  const orgOk = (s) => /^\d{1,15}$/.test(s);

  // the organisation filter a reader may use: null = every note (server admins only)
  const reader = async (user, org, row = false) => {
    if (!org) {
      if (isAdmin(user)) return null;
      throw row ? new HttpError(404, 'Not found.') : new HttpError(403, 'Pick an organisation: only its owner reads its feedback.');
    }
    if (!orgOk(org)) throw new HttpError(400, 'org must be an organisation id.');
    if (isAdmin(user)) return org;
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (role !== 'owner') throw new HttpError(403, 'Only the organisation owner reads feedback.');
    return org;
  };
  const filter = (org, status) => {
    if (status && !STATUSES.includes(status)) throw new HttpError(400, 'status must be open, triaged, done or wontfix.');
    const w = ['1 = 1'], p = [];
    if (org != null) { w.push('f.org_id = ?'); p.push(Number(org)); }
    if (status) { w.push('f.status = ?'); p.push(status); }
    return [w.join(' AND '), p];
  };
  const select = (wh, p, limit, offset) => db.all(`SELECT ${COLUMNS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE ${wh} ORDER BY f.created_at DESC, f.id DESC LIMIT ? OFFSET ?`, ...p, limit, offset);
  const byId = (id) => db.get(`SELECT ${COLUMNS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = ?`, id);
  const digits = (s, n) => (new RegExp('^\\d{1,' + n + '}$').test(s || '') ? Number(s) : null);

  return {
    async send(user, body, tenant) {
      signedIn(user);
      const b = obj(body), note = validate(b);
      const asked = b.orgId == null ? '' : String(b.orgId);
      let org = null;
      if (asked) {
        if (!orgOk(asked)) throw new HttpError(400, 'orgId must be an organisation id.');
        if (!(await auth.roleIn(user.id, asked))) throw new HttpError(404, 'Not found.');
        org = asked;
      } else if (tenant && (await auth.roleIn(user.id, tenant))) org = String(tenant);
      const t = now(), at = iso(t);
      const n = Number((await db.get('SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at > ?', user.id, iso(t - RATE[1]))).n);
      if (n >= RATE[0]) throw new HttpError(429, 'You can send 20 notes an hour.');
      const id = 'FB-' + randomBytes(6).toString('hex');
      await db.run("INSERT INTO feedback (id, org_id, user_id, body, screen, url, context_json, pins_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
        id, org == null ? null : Number(org), user.id, note.text, note.screen, note.url, note.context, note.pins, at, at);
      return { id, orgId: org == null ? null : Number(org), status: 'open', createdAt: at };
    },
    async list(user, q) {
      signedIn(user);
      const org = await reader(user, q.get('org') || '');
      const [wh, p] = filter(org, q.get('status') || '');
      const page = Math.max(1, digits(q.get('page'), 6) ?? 1), limit = Math.min(200, Math.max(1, digits(q.get('limit'), 4) ?? 50));
      const total = Number((await db.get(`SELECT COUNT(*) AS n FROM feedback f WHERE ${wh}`, ...p)).n);
      const rows = (await select(wh, p, limit, (page - 1) * limit)).map(rowOf);
      return { rows, total, page, limit };
    },
    async setStatus(user, id, body) {
      signedIn(user);
      const status = str(obj(body).status);
      if (!STATUSES.includes(status)) throw new HttpError(400, 'status must be open, triaged, done or wontfix.');
      const r = await byId(id);
      if (!r) throw new HttpError(404, 'Not found.');
      await reader(user, r.org_id == null ? '' : String(r.org_id), true);
      await db.run('UPDATE feedback SET status = ?, updated_at = ? WHERE id = ?', status, iso(), id);
      return rowOf(await byId(id));
    },
    async exportFile(user, q) {
      signedIn(user);
      const org = await reader(user, q.get('org') || '');
      const format = q.get('format') || 'csv';
      if (format !== 'csv' && format !== 'json') throw new HttpError(400, 'format must be csv or json.');
      const [wh, p] = filter(org, q.get('status') || '');
      const rows = await select(wh, p, EXPORT_MAX, 0);
      if (format === 'json') return { file: { name: 'solvarium-feedback.json', type: 'application/json; charset=utf-8', bytes: JSON.stringify({ rows: rows.map(rowOf) }) } };
      const head = ['id', 'status', 'created_at', 'updated_at', 'org_id', 'author', 'email', 'screen', 'url', 'text', 'pins'];
      const lines = [head.join(','), ...rows.map(r => [r.id, r.status, r.created_at, r.updated_at, r.org_id == null ? '' : Number(r.org_id), r.name || '', r.email || '', r.screen, r.url, r.body, pinsText(r.pins_json)].map(csvCell).join(','))];
      return { file: { name: 'solvarium-feedback.csv', type: 'text/csv; charset=utf-8', bytes: lines.join('\r\n') + '\r\n' } };
    },
  };
}

export function feedbackRoutes(f) {
  const re = (s) => new RegExp('^\\/api\\/feedback' + s + '$');
  const q = (req) => new URL(req.url, 'http://x').searchParams;
  return [
    ['GET', re('\\/export'), ({ user, req }) => f.exportFile(user, q(req)), true],
    ['GET', re(''), ({ user, req }) => f.list(user, q(req)), true],
    ['POST', re(''), ({ user, body, req }) => f.send(user, body, req.tenant), true],
    ['PATCH', re('\\/(FB-[0-9a-f]{12})'), ({ user, m, body }) => f.setStatus(user, m[1], body), true],
  ];
}
