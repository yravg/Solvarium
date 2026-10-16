// I-06 hosted web viewer (WEB-002): the planner publishes one round to /view/<slug>; site managers sign in with a user name and a password, see their own
// activities, enter progress (percent complete, actual start, actual finish, a note), and see the plan read-only (Gantt and dashboard). The planner takes
// the submitted entries back into F67 (GET /api/web-viewer/<slug>/returns): nothing here changes the schedule.
//
// Same pattern as app/modelsetup.mjs / app/storagetargets.mjs: a local gitignored file (web-viewer.local.json) keeps the sites; passwords are scrypt-hashed, sent
// once and never returned; the planner API (/api/web-viewer) answers this computer only and refuses cross-site requests; the public pages (/view/<slug>) need a
// session cookie (HttpOnly, SameSite=Strict, random token kept in memory). ASSUMED: Spider's web access has no documented page layout, no self-service password
// reset, sessions last 8 h, 5 failed sign-ins per user and address lock that user for 10 min, 20 per address in a minute pause that address.
//
// Sign-in switch (I-06, the planner picks per site): auth 'codes' (default, the access code above) or 'users' (Product users: the user name is the e-mail of an
// account of the product; the password is checked by the product's own server, POST <SCHEDMATE_API_URL>/api/auth/login, and nothing is stored here but the
// allowlist of e-mails with their manager and access). ASSUMED: the e-mail match is case-insensitive; an account that is not on the allowlist is refused whatever its password.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PAGE_HTML, PAGE_CSS, PAGE_JS } from './webviewerPage.mjs';
import { LANDING_HTML, LANDING_JS } from './webviewerLanding.mjs';
import { isLocal } from './storagetargets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.SCHEDMATE_WEB_FILE || path.join(HERE, 'web-viewer.local.json');
const scrypt = promisify(crypto.scrypt);
const MAIL_MAX = 120;   // an e-mail is longer than a user name (40)
const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/, USER = /^[A-Za-z0-9._@-]{2,40}$/, ISO = /^\d{4}-\d{2}-\d{2}$/, EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SESSION_MS = 8 * 3600e3, LOCK_N = 5, LOCK_MS = 10 * 60e3, BURST_N = 20, BURST_MS = 60e3, MAX_FAILS = 10000, MAX_PUT = 5e6, MAX_POST = 1e5;
const esc = (v) => String(v).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
/** 'Round R-01 · 12 Oct · for site managers': the line under the sign-in heading, before anyone is signed in */
const roundLine = (r) => 'Round ' + r.id + (r.dataDate ? ' · ' + new Date(r.dataDate + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '') + ' · for site managers';
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n).trim();

export function loadSites(file = FILE) {
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return j && typeof j.sites === 'object' && j.sites ? j : { sites: {} }; } catch { return { sites: {} }; }
}
function saveSites(cfg, file = FILE) {
  const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(cfg, null, 1), { mode: 0o600 }); fs.renameSync(tmp, file);
}
/** what the planner sees of a site: never a hash or a password */
export const publicSite = (slug, x) => ({
  slug, title: x.title, round: x.round, publishedAt: x.publishedAt, auth: x.auth === 'users' ? 'users' : 'codes',
  users: Object.entries(x.users).map(([user, u]) => { const r = x.returns[u.managerId]; return { user, managerId: u.managerId, name: u.name, access: u.access, submittedAt: r && r.user === user ? r.at : null, count: r && r.user === user ? r.entries.length : 0, drafted: !!x.drafts[user] }; }),
});
/** Product users: ask the product server whether e-mail + password is an account; null when the server names none (SCHEDMATE_API_URL). Throws when it cannot be reached. */
export const productVerifier = (env = process.env, fetchImpl = globalThis.fetch) => {
  const base = String(env.SCHEDMATE_API_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) return null;
  return async (email, password) => { const r = await fetchImpl(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(8000) }); if (r.status >= 500) throw new Error('product server ' + r.status); return r.ok; };   // a server fault is not a wrong password: no strike for the user
};
const hashPw = async (pw, salt) => (await scrypt(pw, salt, 32)).toString('hex');
const eq = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/** the entries a manager may send: only their own activities, bounded values; -> { entries, errors } */
export function cleanEntries(raw, allowed) {
  const entries = [], errors = [], seen = new Set();
  if (!Array.isArray(raw) || raw.length > allowed.size) return { entries, errors: [{ text: 'Too many entries.' }] };
  for (const e of raw) {
    const id = s(e && e.id, 80);
    if (!allowed.has(id)) { errors.push({ id, text: 'Not one of your activities.' }); continue; }
    if (seen.has(id)) { errors.push({ id, text: 'Entered twice.' }); continue; }
    seen.add(id);
    const o = { id };
    if (e.pct !== '' && e.pct != null) { const p = typeof e.pct === 'number' || typeof e.pct === 'string' ? Number(e.pct) : NaN; if (!Number.isInteger(p) || p < 0 || p > 100) { errors.push({ id, text: 'Percent complete must be a whole number from 0 to 100.' }); continue; } o.pct = p; }
    let badDate = false;
    for (const k of ['actStart', 'actFinish']) if (e[k]) { if (typeof e[k] !== 'string' || !ISO.test(e[k]) || isNaN(Date.parse(e[k]))) { errors.push({ id, text: 'The date must be yyyy-mm-dd.' }); badDate = true; } else o[k] = e[k]; }
    if (badDate) continue;
    if (o.actStart && o.actFinish && o.actFinish < o.actStart) { errors.push({ id, text: 'The actual finish is before the actual start.' }); continue; }
    if (e.remDays !== '' && e.remDays != null) { const d = typeof e.remDays === 'number' || typeof e.remDays === 'string' ? Number(e.remDays) : NaN; if (!Number.isInteger(d) || d < 0 || d > 9999) { errors.push({ id, text: 'Remaining duration must be a whole number of days from 0 to 9999.' }); continue; } o.remDays = d; }
    if (e.note) o.note = s(e.note, 500);
    if (Object.keys(o).length > 1) entries.push(o);
  }
  return { entries, errors };
}

/** validate the planner's publish body; users keep their stored hash when the password is blank */
async function buildSite(prev, body, canUsers = false) {
  if (!body || typeof body !== 'object') throw bad('no site');
  const auth = body.auth === 'users' ? 'users' : 'codes';
  if (auth === 'users' && !canUsers) throw bad('Product users need SCHEDMATE_API_URL on this server. Use access codes or set it.');
  const round = { id: s(body.round && body.round.id, 20), dataDate: ISO.test(body.round && body.round.dataDate) ? body.round.dataDate : '' };
  if (!round.id) throw bad('The round needs an id.');
  const rowsIn = body.rows && typeof body.rows === 'object' ? body.rows : {}, rows = Object.create(null);
  for (const [m, list] of Object.entries(rowsIn)) {
    if (!/^[\w-]{1,20}$/.test(m) || !Array.isArray(list) || list.length > 5000) throw bad('The rows of a manager are not valid.');
    rows[m] = list.map(r => ({ id: s(r.id, 80), name: s(r.name, 200), planStart: s(r.planStart, 10), planFinish: s(r.planFinish, 10), now: Number.isFinite(+r.now) ? Math.max(0, Math.min(100, Math.round(+r.now))) : 0, status: s(r.status, 20) }));
  }
  const users = Object.create(null);
  if (!Array.isArray(body.users) || body.users.length > 200) throw bad('The users are not valid.');
  for (const u of body.users) {
    const user = auth === 'users' ? s(u.user, MAIL_MAX).toLowerCase() : s(u.user, 40);
    if (auth === 'users') { if (!EMAIL.test(user)) throw bad('Product users sign in with an e-mail: ' + user + ' is not one.'); }
    else if (!USER.test(user)) throw bad('A user name is 2 to 40 letters, digits or . _ @ -');
    if (users[user]) throw bad('The user name ' + user + ' is used twice.');
    if (!rows[u.managerId]) throw bad('The user ' + user + ' has no manager rows.');
    if (!['enter', 'view'].includes(u.access)) throw bad('The access of ' + user + ' is enter or view.');
    const old = prev && Object.hasOwn(prev.users, user) ? prev.users[user] : null, pw = typeof u.password === 'string' ? u.password : '';
    let salt, hash;
    if (auth === 'users') { users[user] = { managerId: u.managerId, name: s(u.name, 80) || user, access: u.access }; continue; }   // no password is kept: the product server checks it
    if (pw) { if (pw.length < 8 || pw.length > 200) throw bad('A password is 8 to 200 characters.'); if (old && eq(await hashPw(pw, old.salt), old.hash)) ({ salt, hash } = old); else { salt = crypto.randomBytes(16).toString('hex'); hash = await hashPw(pw, salt); } }   // the same password again is no change: its sessions stay
    else if (old) ({ salt, hash } = old); else throw bad('The user ' + user + ' needs a password.');
    users[user] = { managerId: u.managerId, name: s(u.name, 80) || user, access: u.access, salt, hash };
  }
  const gantt = (Array.isArray(body.gantt) ? body.gantt : []).slice(0, 2000).map(g => ({ id: s(g.id, 80), name: s(g.name, 200), start: s(g.start, 10), finish: s(g.finish, 10), pct: Number.isFinite(+g.pct) ? Math.max(0, Math.min(100, Math.round(+g.pct))) : 0, critical: !!g.critical }));
  const k = body.kpi || {}, kpi = { finish: s(k.finish, 10), pct: Math.max(0, Math.min(100, Math.round(+k.pct || 0))), criticalLeft: Math.max(0, Math.round(+k.criticalLeft || 0)), dataDate: s(k.dataDate, 10) };
  const same = prev && prev.round.id === round.id;
  return { title: s(body.title, 120) || round.id, auth, round, publishedAt: Date.now(), users, rows, gantt, kpi, returns: same ? prev.returns : {}, drafts: same ? prev.drafts : {} };
}

const cookieOf = (req, name) => { const m = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(name + '=')); return m ? m.slice(name.length + 1) : ''; };
const readBody = (req, max) => new Promise((resolve, reject) => {
  let n = 0; const parts = [];
  req.on('data', c => { n += c.length; if (n > max) { reject(bad('The request is too large.', 413)); req.destroy(); } else parts.push(c); });
  req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { reject(bad('The request is not JSON.')); } });
  req.on('error', reject);
});

export function webViewerMiddleware(file = FILE, allow = isLocal, verify = productVerifier()) {
  const sessions = new Map(), fails = new Map();   // token -> { slug, user, exp }; slug|user|ip -> { n, first }
  const dummy = crypto.randomBytes(16).toString('hex');
  const listOf = (cfg) => ({ sites: Object.entries(cfg.sites).map(([k, x]) => publicSite(k, x)), productUsers: !!verify });
  return async function serve(req, res, next) {
    const url = new URL(req.url, 'http://local'), p = url.pathname;
    const planner = p === '/api/web-viewer' || p.startsWith('/api/web-viewer/'), pub = p.startsWith('/view/'), land = p === '/view' || p === '/view/landing.js' || p === '/view/landing.css' || p === '/view/api/projects' || p === '/view/';
    if (!planner && !pub && !land) return next();
    const send = (code, j, extra = {}) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); for (const [k, v] of Object.entries(extra)) res.setHeader(k, v); res.end(JSON.stringify(j)); };
    try {
      const asset = (type, body) => { res.statusCode = 200; res.setHeader('Content-Type', type); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"); res.setHeader('Referrer-Policy', 'no-referrer'); res.end(body); };
      if (land) {   // Wave D: the sign-in page at /view/ that lists the projects of one user (webviewerLanding.mjs)
        if (req.method === 'GET' && (p === '/view' || p === '/view/')) return asset('text/html; charset=utf-8', LANDING_HTML);
        if (req.method === 'GET' && p === '/view/landing.js') return asset('text/javascript; charset=utf-8', LANDING_JS);
        if (req.method === 'GET' && p === '/view/landing.css') return asset('text/css; charset=utf-8', PAGE_CSS);
        if (p !== '/view/api/projects') return send(404, { error: 'not found' });
        if (req.method !== 'POST') return send(405, { error: 'POST only' });
        if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
        const b = await readBody(req, MAX_POST), user = s(b.user, MAIL_MAX), pw = typeof b.password === 'string' ? b.password : '', addr = req.socket.remoteAddress || '', now = Date.now(), burst = 'land|' + addr;
        for (const [k, v] of fails) if (now - v.first > v.win) fails.delete(k);
        const fb = fails.get(burst);
        if ((fb && fb.n >= BURST_N) || fails.size >= MAX_FAILS) return send(429, { error: 'Too many attempts. Wait a minute.' }, { 'Retry-After': '60' });
        // the sites where this name is a user with an access code (product-user sites sign in on their own page); one scrypt per such site
        const cands = Object.entries(loadSites(file).sites).filter(([, x]) => x.auth !== 'users' && Object.hasOwn(x.users, user)).slice(0, 20), hits = [], miss = [];
        let locked = false;
        if (!cands.length || pw.length < 1 || pw.length > 200) await hashPw(pw.slice(0, 200), dummy);
        else for (const [slug, x] of cands) {
          const key = slug + '|' + user + '|' + addr, f = fails.get(key), u = x.users[user];
          if (f && f.n >= LOCK_N) { locked = true; continue; }
          if (eq(await hashPw(pw, u.salt), u.hash)) hits.push([slug, x, key, user]); else miss.push([key, LOCK_MS]);
        }
        // the sites that sign in with a product account (e-mail): the product server checks the password once for all of them (same allowlist rule as the site's own page)
        const mail = user.toLowerCase(), prod = verify && EMAIL.test(mail) && pw.length >= 1 && pw.length <= 200 ? Object.entries(loadSites(file).sites).filter(([, x]) => x.auth === 'users' && Object.hasOwn(x.users, mail)).slice(0, 20) : [];
        if (prod.length) {
          const key = 'land|' + mail + '|' + addr, f = fails.get(key);
          if (f && f.n >= LOCK_N) locked = true;
          else {
            let acct; try { acct = await verify(mail, pw); } catch { return send(503, { error: 'The product server could not be reached. Try again later.' }); }
            if (acct) for (const [slug, x] of prod) hits.push([slug, x, key, mail]); else miss.push([key, LOCK_MS]);
          }
        }
        if (!hits.length) {
          for (const [k, win] of [...miss, [burst, BURST_MS]]) { const f = fails.get(k); fails.set(k, f ? { ...f, n: f.n + 1 } : { n: 1, first: now, win }); }
          return locked ? send(429, { error: 'Too many attempts. Wait 10 minutes.' }, { 'Retry-After': '600' }) : send(401, { error: 'The user name or the password is not right.' });
        }
        for (const [k, v] of sessions) if (v.exp < now) sessions.delete(k);
        const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '', cookies = [];
        for (const [slug, , key, who] of hits) { fails.delete(key); const t = crypto.randomBytes(24).toString('base64url'); sessions.set(t, { slug, user: who, exp: now + SESSION_MS }); cookies.push('sm_view_' + slug + '=' + t + '; Path=/view/' + slug + '; HttpOnly; SameSite=Strict; Max-Age=' + SESSION_MS / 1000 + secure); }
        return send(200, { projects: hits.map(([slug, x, , who]) => ({ slug, title: x.title, round: x.round.id, dataDate: x.round.dataDate || '', access: x.users[who].access, views: ['act', 'gantt'] })) }, { 'Set-Cookie': cookies });
      }
      if (planner) {
        if (req.headers['sec-fetch-site'] === 'cross-site' || !allow(req)) return send(403, { error: 'This computer only' });
        let cfg = loadSites(file);
        const slug = p.split('/')[3] || '', tail = p.split('/')[4] || '';
        if (!slug) { if (req.method !== 'GET') return send(405, { error: 'GET only' }); return send(200, listOf(cfg)); }
        if (!SLUG.test(slug)) return send(400, { error: 'The address is 2 to 40 letters, digits or -, starting with a letter or digit.' });
        if (req.method === 'PUT' && !tail) {
          const prev = cfg.sites[slug], site = await buildSite(prev, await readBody(req, MAX_PUT), !!verify);
          cfg = loadSites(file);   // the hashing above takes seconds: take the returns and drafts saved meanwhile, not the copy read before
          const cur = cfg.sites[slug], keep = cur && cur.round.id === site.round.id;
          site.returns = keep ? cur.returns : {}; site.drafts = keep ? cur.drafts : {};
          if (!cur && Object.keys(cfg.sites).length >= 50) throw bad('At most 50 sites.');
          cfg.sites[slug] = site; saveSites(cfg, file);
          for (const [t, v] of sessions) if (v.slug === slug) { const o = prev && Object.hasOwn(prev.users, v.user) ? prev.users[v.user] : null, n = site.users[v.user]; if (!o || !n || (prev.auth || 'codes') !== site.auth || o.hash !== n.hash || o.access !== n.access || o.managerId !== n.managerId) sessions.delete(t); } return send(200, { ...listOf(cfg), saved: slug });
        }
        if (req.method === 'DELETE' && !tail) { if (!cfg.sites[slug]) throw bad('unknown site'); delete cfg.sites[slug]; saveSites(cfg, file); for (const [t, v] of sessions) if (v.slug === slug) sessions.delete(t); return send(200, listOf(cfg)); }
        if (req.method === 'GET' && tail === 'returns') { const x = cfg.sites[slug]; if (!x) throw bad('unknown site'); return send(200, { round: x.round, returns: x.returns }); }
        return send(404, { error: 'not found' });
      }
      // ---- public pages: /view/<slug>[/page.css|/page.js|/api/<call>]
      const [, , slug, kind, call] = p.split('/'), cfg = loadSites(file), site = SLUG.test(slug || '') ? cfg.sites[slug] : null;
      if (!site) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); return res.end('Not found'); }
      if (!kind && req.method === 'GET') return asset('text/html; charset=utf-8', PAGE_HTML.replace(/{{TITLE}}/g, () => esc(site.title)).replace('{{SUB}}', () => esc(roundLine(site.round))).replace(/{{BASE}}/g, '/view/' + slug).replace('{{ULABEL}}', site.auth === 'users' ? 'E-mail' : 'User name').replace('{{FORGOT}}', site.auth === 'users' ? 'Use the password of your product account. It is reset in the product, not on this page.' : 'Forgot the password? Ask the planner; no self-service reset <span class="tag assumed">ASSUMED</span>.'));
      if (kind === 'page.css') return asset('text/css; charset=utf-8', PAGE_CSS);
      if (kind === 'page.js') return asset('text/javascript; charset=utf-8', PAGE_JS);
      if (kind !== 'api') { res.statusCode = 404; return res.end('Not found'); }
      const ck = 'sm_view_' + slug, now = Date.now(), tok = cookieOf(req, ck), sess = sessions.get(tok);
      if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
      if (call === 'login' && req.method === 'POST') {
        const byUsers = site.auth === 'users', b = await readBody(req, MAX_POST), user = byUsers ? s(b.user, MAIL_MAX).toLowerCase() : s(b.user, 40), addr = req.socket.remoteAddress || '', key = slug + '|' + user + '|' + addr, ipKey = 'ip|' + slug + '|' + addr;
        for (const [k, v] of fails) if (now - v.first > v.win) fails.delete(k);
        // a user is locked after LOCK_N failures; one address after BURST_N failures in a minute whatever the user names (a flood of names costs a scrypt each)
        const hit = (k, n) => { const f = fails.get(k); return f && f.n >= n ? f : null; }, blocked = hit(key, LOCK_N) || hit(ipKey, BURST_N) || (fails.size >= MAX_FAILS ? { first: now, win: BURST_MS } : null);
        if (blocked) { const wait = Math.ceil((blocked.win - (now - blocked.first)) / 1000); return send(429, { error: 'Too many attempts. Wait ' + Math.ceil(wait / 60) + ' minute(s).' }, { 'Retry-After': String(wait) }); }
        const u = Object.hasOwn(site.users, user) ? site.users[user] : null;
        let good;
        if (byUsers) {   // the product server checks the password; an e-mail off the allowlist is asked too (same cost, same answer) and refused
          if (!verify) return send(503, { error: 'Sign-in with product users is not available on this server.' });
          let acct; try { acct = await verify(user, String(b.password || '')); } catch { return send(503, { error: 'The product server could not be reached. Try again later.' }); }
          good = !!(acct && u);
        } else good = u ? eq(await hashPw(String(b.password || ''), u.salt), u.hash) : (await hashPw(String(b.password || ''), dummy), false);
        if (!good) { for (const [k, win] of [[key, LOCK_MS], [ipKey, BURST_MS]]) { const f = fails.get(k); fails.set(k, f ? { ...f, n: f.n + 1 } : { n: 1, first: now, win }); } const left = LOCK_N - fails.get(key).n; return send(401, { error: 'The user name or the password is not right.' + (left > 0 ? ' ' + left + (left === 1 ? ' try left.' : ' tries left.') : '') }); }
        fails.delete(key);
        for (const [k, v] of sessions) if (v.exp < now) sessions.delete(k);
        const t = crypto.randomBytes(24).toString('base64url'); sessions.set(t, { slug, user, exp: now + SESSION_MS });
        return send(200, { ok: true }, { 'Set-Cookie': ck + '=' + t + '; Path=/view/' + slug + '; HttpOnly; SameSite=Strict; Max-Age=' + SESSION_MS / 1000 + (req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '') });
      }
      const me = sess && sess.slug === slug && sess.exp > now ? site.users[sess.user] : null;
      if (call === 'logout' && req.method === 'POST') { sessions.delete(tok); return send(200, { ok: true }, { 'Set-Cookie': ck + '=; Path=/view/' + slug + '; HttpOnly; SameSite=Strict; Max-Age=0' }); }
      if (!me) return send(401, { error: 'Sign in first.' });
      const rows = site.rows[me.managerId] || [], user = sess.user, ret = site.returns[me.managerId];
      if (call === 'data' && req.method === 'GET') return send(200, { title: site.title, round: site.round, user: { name: me.name, managerId: me.managerId, access: me.access }, rows, gantt: site.gantt, kpi: site.kpi, draft: site.drafts[user] || null, submitted: ret && ret.user === user ? { at: ret.at, entries: ret.entries } : null });
      if (call === 'entries' && req.method === 'POST') {
        if (me.access !== 'enter') return send(403, { error: 'Your access is view only.' });
        const b = await readBody(req, MAX_POST), { entries, errors } = cleanEntries(b.entries, new Set(rows.map(r => r.id)));
        if (errors.length) return send(400, { error: errors.map(e => (e.id ? e.id + ': ' : '') + e.text).join(' ') });
        const fresh = loadSites(file), x = fresh.sites[slug];
        if (!x || x.round.id !== b.round) return send(409, { error: 'The planner has published a new round. Reload the page.' });
        if (b.submit === true) { if (!entries.length) return send(400, { error: 'Nothing to submit.' }); x.returns[me.managerId] = { user, at: now, entries }; delete x.drafts[user]; } else x.drafts[user] = { at: now, entries };
        saveSites(fresh, file); return send(200, { ok: true, at: now, count: entries.length });
      }
      return send(404, { error: 'not found' });
    } catch (e) {
      return send(e.status || 500, { error: e.status ? e.message : 'Server error.' });
    }
  };
}

export const webViewer = {
  name: 'web-viewer',
  configureServer(srv) { srv.middlewares.use(webViewerMiddleware()); },
  configurePreviewServer(srv) { srv.middlewares.use(webViewerMiddleware()); },
};
