// PLG-060: the public extension store (PRD 6.12; decisions 10.1 free only, 10.2 self-hosted in this server, 10.4 the queue needs an admin).
// An outside author keeps an author profile, submits versions of the keys it owns (the first submitter owns a key), an instance admin
// (SCHEDMATE_ADMIN_EMAILS) reviews the queue and verifies authors, and an organisation installs an approved version into its own store
// (server/extensions.mjs, source 'public'), where deploy, rollback and the F172 policy work as for any package. Ratings: one per
// organisation, only after it installed. Checks at submission are the org store's: the app's manifest validator, size, the static scan.
//
// Every route is signed in (no anonymous store). Review routes answer 404 to anyone who is not an instance admin. Submissions, reviews,
// verification and ratings are rows in the audit trail of the store's own account (community_apps row 'store:<app>'); an install is also a
// row in the installing organisation's trail.
import { HttpError } from './auth.mjs';
import { validateManifest, filesError, isKey, isSemver, semverCmp, scopeTier, MAX_PACKAGE_BYTES } from '../app/src/plugins/manifest.js';
import { scanPackage } from '../app/src/plugins/scan.js';
import { allows } from '../app/src/plugins/policy.js';
import { kindOf } from '../app/src/plugins/storeModel.js';

export const STORE_APP = 'solvarium';
// PRD 6.12, the store categories
export const CATEGORIES = ['progress', 'analysis', 'quality', 'reports', 'import-export', 'integrations', 'levelling', 'cost', 'risk', 'templates', 'offshore', 'excel', 'ai'];
const HANDLE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const WRITERS = ['owner', 'editor'];

/** whether the listing of `key` belongs to a verified author: the one trust mark the F172 'verified only' policy reads */
export async function verifiedKey(db, key) {
  const r = await db.get('SELECT a.verified FROM pub_listings l JOIN pub_authors a ON a.user_id = l.user_id WHERE l.key = ?', String(key));
  return !!(r && Number(r.verified));
}

export function createPublicStore({ db, auth, audit = null, extensions, now = () => Date.now(), admins = [] }) {
  const admin = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const iso = () => new Date(now()).toISOString();
  const isAdmin = (user) => admin.has(String(user.email || '').toLowerCase());
  const staff = (user) => { if (!isAdmin(user)) throw new HttpError(404, 'Not found.'); };
  const keyOf = (k) => { if (!isKey(k)) throw new HttpError(404, 'Not found.'); return k; };
  const authorOf = (userId) => db.get('SELECT * FROM pub_authors WHERE user_id = ?', userId);
  const authorView = (a) => (a ? { handle: a.handle, name: a.name, verified: !!Number(a.verified) } : null);
  // the store's own account holds its audit trail (the community_apps table maps an app key to an account; 'store:<app>' is ours)
  const account = async () => {
    const app = 'store:' + STORE_APP, r = await db.get('SELECT account_id FROM community_apps WHERE app = ?', app);
    if (r) return Number(r.account_id);
    return db.tx(async (t) => {
      const again = await t.get('SELECT account_id FROM community_apps WHERE app = ?' + t.forUpdate, app);
      if (again) return Number(again.account_id);
      const a = await t.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', 'Public store: ' + STORE_APP, iso());
      await t.run('INSERT INTO community_apps (app, account_id) VALUES (?, ?)', app, a.id);
      return Number(a.id);
    });
  };
  const trail = async (user, subject, detail, org = null) => {
    if (!audit) return;
    await audit.systemAdd(user, org ?? await account(), { action: 'store', project: 'store', subject, result: 'ok', detail }).catch((e) => console.error(e));
  };
  const decode = (files) => {
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw new HttpError(400, 'files must be an object of path -> base64.');
    const out = {};
    for (const [p, s] of Object.entries(files)) { if (typeof s !== 'string' || !B64.test(s)) throw new HttpError(400, p + ': the file must be base64 text.'); out[p] = new Uint8Array(Buffer.from(s, 'base64')); }
    return out;
  };
  const rating = async (key) => {
    const r = await db.get('SELECT COUNT(*) AS n, COALESCE(SUM(stars), 0) AS s FROM pub_ratings WHERE key = ?', key);
    const n = Number(r.n);
    return { count: n, average: n ? Math.round(Number(r.s) / n * 10) / 10 : null };
  };
  const listingView = async (l) => {
    const a = await authorOf(l.user_id), sub = await db.get("SELECT manifest FROM pub_submissions WHERE key = ? AND version = ? AND status = 'approved'", l.key, l.latest);
    const m = sub ? JSON.parse(sub.manifest) : {};
    return { key: l.key, name: l.name, kind: sub ? kindOf(m) : null, category: l.category || null, summary: l.summary || '', latest: l.latest, installs: Number(l.installs),
      author: authorView(a), rating: await rating(l.key), scopes: (m.scopes || []).map(s => ({ scope: s, tier: scopeTier(s) })), licence: m.licence || null, updatedAt: l.updated_at };
  };
  const subView = (s, withChecks = false) => ({ id: Number(s.id), key: s.key, version: s.version, status: s.status, reason: s.reason || null, notes: s.notes || null, size: Number(s.size),
    reviewedAt: s.reviewed_at || null, createdAt: s.created_at, ...(withChecks ? { checks: s.checks ? JSON.parse(s.checks) : null, manifest: JSON.parse(s.manifest) } : {}) });
  const approvedVersions = async (key) => (await db.all("SELECT version FROM pub_submissions WHERE key = ? AND status = 'approved'", key)).map(r => r.version).sort(semverCmp);

  const x = {
    // ---- authors
    async me(user) { const a = await authorOf(user.id); return { author: authorView(a), admin: isAdmin(user) }; },
    /** body { handle, name }: create or rename the caller's author profile. The handle never changes once set. */
    async saveAuthor(user, body = {}) {
      const name = String(body.name || '').trim().slice(0, 80);
      if (!name) throw new HttpError(400, 'Give the author name readers see.');
      const a = await authorOf(user.id);
      if (a) { await db.run('UPDATE pub_authors SET name = ? WHERE user_id = ?', name, user.id); return { author: authorView({ ...a, name }) }; }
      const handle = String(body.handle || '').trim().toLowerCase();
      if (!HANDLE.test(handle)) throw new HttpError(400, 'The handle is 2 to 31 lower-case letters, digits or -, like acme-planning.');
      if (await db.get('SELECT 1 FROM pub_authors WHERE handle = ?', handle)) throw new HttpError(409, 'The handle ' + handle + ' is taken.');
      await db.run('INSERT INTO pub_authors (user_id, handle, name, created_at) VALUES (?, ?, ?, ?)', user.id, handle, name, iso());
      await trail(user, 'author ' + handle, { name });
      return { author: authorView({ handle, name, verified: 0 }) };
    },
    /** instance admin: body { verified } */
    async verifyAuthor(user, handle, body = {}) {
      staff(user);
      const a = await db.get('SELECT * FROM pub_authors WHERE handle = ?', String(handle));
      if (!a) throw new HttpError(404, 'Not found.');
      const on = body.verified !== false;
      await db.run('UPDATE pub_authors SET verified = ?, verified_by = ?, verified_at = ? WHERE user_id = ?', on ? 1 : 0, on ? user.email : null, on ? iso() : null, a.user_id);
      await trail(user, (on ? 'verify ' : 'unverify ') + a.handle, null);
      return { author: authorView({ ...a, verified: on ? 1 : 0 }) };
    },

    // ---- submissions (the author's side)
    /** body { manifest, files: { path: base64 }, notes?, category?, summary? } -> the pending submission */
    async submit(user, body = {}) {
      const a = await authorOf(user.id);
      if (!a) throw new HttpError(403, 'Create your author profile first.');
      const m = body.manifest;
      if (!m || typeof m !== 'object' || !isKey(m.key)) throw new HttpError(400, 'The manifest needs a key like acme.lookahead.');
      const files = decode(body.files), fe = filesError(files);
      if (fe.length) throw new HttpError(400, fe[0], { errors: fe });
      const v = validateManifest(m, { files });
      if (!v.ok) throw new HttpError(400, v.errors[0], { errors: v.errors });
      const size = Object.values(files).reduce((n, b) => n + b.length, 0);
      if (size > MAX_PACKAGE_BYTES) throw new HttpError(413, 'The package is too large.');
      const scan = scanPackage(m, files);
      if (!scan.ok) throw new HttpError(422, 'The static scan refused ' + m.key + '@' + m.version + ': ' + scan.findings.map(f => f.rule + ' in ' + f.file + ' line ' + f.line).slice(0, 3).join('; ') + '.', { findings: scan.findings });
      const category = body.category == null ? null : String(body.category);
      if (category != null && !CATEGORIES.includes(category)) throw new HttpError(400, 'category must be one of ' + CATEGORIES.join(', ') + '.');
      // the manifest's own author.verified is the uploader's claim: the store drops it, readers see the profile's mark
      const clean = { ...m, author: { ...(m.author || {}), name: a.name } };
      delete clean.author.verified;
      const checks = { manifest: 'valid', scan: { ok: true, scanned: scan.scanned }, size, scopes: (m.scopes || []).map(s => ({ scope: s, tier: scopeTier(s) })) };
      const out = await db.tx(async (t) => {
        const l = await t.get('SELECT * FROM pub_listings WHERE key = ?' + t.forUpdate, m.key);
        if (l && l.user_id !== user.id) return new HttpError(403, m.key + ' belongs to another author.');
        const vs = (await t.all('SELECT version FROM pub_submissions WHERE key = ?', m.key)).map(r => r.version).sort(semverCmp);
        if (vs.includes(m.version)) return new HttpError(409, m.key + '@' + m.version + ' was submitted before: give the new one a higher number.');
        if (vs.length && semverCmp(m.version, vs[vs.length - 1]) < 0) return new HttpError(409, 'The new version must be higher than ' + vs[vs.length - 1] + '.');
        if (!l) await t.run('INSERT INTO pub_listings (key, user_id, name, category, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', m.key, user.id, String(m.name).slice(0, 80), category, String(body.summary || m.description || '').slice(0, 300), iso(), iso());
        const enc = Object.fromEntries(Object.entries(files).map(([p, b]) => [p, Buffer.from(b).toString('base64')]));
        return t.get('INSERT INTO pub_submissions (key, version, user_id, manifest, files, size, notes, checks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *',
          m.key, m.version, user.id, JSON.stringify(clean), JSON.stringify(enc), size, body.notes == null ? null : String(body.notes).slice(0, 4000), JSON.stringify(checks), iso());
      });
      if (out instanceof HttpError) throw out;
      await trail(user, 'submit ' + m.key + '@' + m.version, { author: a.handle, size });
      return { submission: subView(out) };
    },
    async mine(user) {
      return { submissions: (await db.all('SELECT * FROM pub_submissions WHERE user_id = ? ORDER BY id DESC', user.id)).map(s => subView(s)) };
    },

    // ---- review (instance admins)
    async queue(user, status = 'pending') {
      staff(user);
      const st = ['pending', 'approved', 'rejected'].includes(status) ? status : 'pending';
      const rows = await db.all('SELECT s.*, a.handle, a.name AS author_name, a.verified FROM pub_submissions s JOIN pub_authors a ON a.user_id = s.user_id WHERE s.status = ? ORDER BY s.id', st);
      return { submissions: rows.map(s => ({ ...subView(s, true), author: authorView({ handle: s.handle, name: s.author_name, verified: s.verified }) })) };
    },
    /** body { decision: 'approve' | 'reject', reason } (a rejection needs its reason, the author reads it) */
    async review(user, id, body = {}) {
      staff(user);
      const decision = body.decision, reason = String(body.reason || '').trim().slice(0, 1000);
      if (!['approve', 'reject'].includes(decision)) throw new HttpError(400, 'decision is approve or reject.');
      if (decision === 'reject' && !reason) throw new HttpError(400, 'Say why it is rejected: the author reads it.');
      const out = await db.tx(async (t) => {
        const s = await t.get('SELECT * FROM pub_submissions WHERE id = ?' + t.forUpdate, Number(id));
        if (!s) return new HttpError(404, 'Not found.');
        if (s.status !== 'pending') return new HttpError(409, 'This submission was ' + s.status + ' already.');
        await t.run('UPDATE pub_submissions SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?', decision === 'approve' ? 'approved' : 'rejected', reason || null, user.email, iso(), s.id);
        if (decision === 'approve') {
          const l = await t.get('SELECT latest FROM pub_listings WHERE key = ?', s.key);
          if (!l.latest || semverCmp(s.version, l.latest) > 0) await t.run('UPDATE pub_listings SET latest = ?, name = ?, updated_at = ? WHERE key = ?', s.version, String(JSON.parse(s.manifest).name).slice(0, 80), iso(), s.key);
        }
        return { ...s, status: decision === 'approve' ? 'approved' : 'rejected', reason: reason || null, reviewed_at: iso() };
      });
      if (out instanceof HttpError) throw out;
      await trail(user, decision + ' ' + out.key + '@' + out.version, reason ? { reason } : null);
      return { submission: subView(out) };
    },

    // ---- listings (any signed-in user)
    async listings(user, { q, category } = {}) {
      const where = ['latest IS NOT NULL'], args = [];
      if (category) { where.push('category = ?'); args.push(String(category)); }
      if (q) { where.push('(LOWER(name) LIKE ? OR LOWER(summary) LIKE ? OR key LIKE ?)'); const like = '%' + String(q).toLowerCase().replace(/[%_]/g, '') + '%'; args.push(like, like, like); }
      const rows = await db.all('SELECT * FROM pub_listings WHERE ' + where.join(' AND ') + ' ORDER BY installs DESC, key', ...args);
      return { listings: await Promise.all(rows.map(listingView)), categories: CATEGORIES };
    },
    async listing(user, key) {
      keyOf(key);
      const l = await db.get('SELECT * FROM pub_listings WHERE key = ? AND latest IS NOT NULL', key);
      if (!l) throw new HttpError(404, 'Not found.');
      const versions = (await db.all("SELECT version, notes, reviewed_at FROM pub_submissions WHERE key = ? AND status = 'approved'", key)).map(r => ({ version: r.version, notes: r.notes || null, publishedAt: r.reviewed_at })).sort((a, b) => semverCmp(a.version, b.version));
      // company stays hidden on ratings (decision 10.8): stars, text and date only
      const ratings = (await db.all('SELECT stars, body, updated_at FROM pub_ratings WHERE key = ? ORDER BY updated_at DESC LIMIT 20', key)).map(r => ({ stars: Number(r.stars), text: r.body || '', at: r.updated_at }));
      return { listing: { ...(await listingView(l)), versions, ratings } };
    },
    /** one approved version with its manifest and files (base64): a static build installs it from the file it saves */
    async version(user, key, version) {
      keyOf(key);
      const s = await db.get("SELECT * FROM pub_submissions WHERE key = ? AND version = ? AND status = 'approved'", key, String(version));
      if (!s) throw new HttpError(404, 'Not found.');
      return { key, version: s.version, manifest: JSON.parse(s.manifest), files: JSON.parse(s.files), notes: s.notes || null };
    },

    // ---- organisations
    /** body { key, version? }: copies an approved version into the organisation's store (source 'public'); deploy is the org store's own step */
    async install(user, org, body = {}) {
      const role = await auth.roleIn(user.id, org);
      if (!role) throw new HttpError(404, 'Not found.');
      if (!WRITERS.includes(role)) throw new HttpError(403, 'Only an owner or an editor installs from the public store.');
      const pol = await extensions.policy(user, org);
      const a = allows(pol.policy, 'publicStore');
      if (!a.ok) throw new HttpError(403, 'Your administrator has switched the public store off.', { code: a.code });
      const key = keyOf(String(body.key || ''));
      const l = await db.get('SELECT * FROM pub_listings WHERE key = ? AND latest IS NOT NULL', key);
      if (!l) throw new HttpError(404, 'Not found.');
      const version = body.version ? String(body.version) : l.latest;
      if (!isSemver(version)) throw new HttpError(400, 'The version must be semver.');
      const v = await x.version(user, key, version);
      const have = await db.get('SELECT 1 FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), key, version);
      if (!have) await extensions.createVersion(user, org, key, { manifest: v.manifest, files: v.files, notes: v.notes }, { source: 'public' });
      const first = !(await db.get('SELECT 1 FROM pub_installs WHERE key = ? AND account_id = ?', key, Number(org)));
      await db.run(`INSERT INTO pub_installs (key, account_id, version, user_id, at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (key, account_id) DO UPDATE SET version = excluded.version, user_id = excluded.user_id, at = excluded.at`, key, Number(org), version, user.id, iso());
      if (first) await db.run('UPDATE pub_listings SET installs = installs + 1 WHERE key = ?', key);
      await trail(user, 'install ' + key + '@' + version, null, Number(org));
      return { key, version, installed: true, deployed: false, verified: await verifiedKey(db, key) };
    },
    /** update notices for the packages this organisation installed from the public store */
    async updates(user, org) {
      if (!(await auth.roleIn(user.id, org))) throw new HttpError(404, 'Not found.');
      const rows = await db.all("SELECT p.key, l.latest FROM ext_packages p JOIN pub_listings l ON l.key = p.key WHERE p.account_id = ? AND p.source = 'public' AND p.removed_at IS NULL", Number(org));
      const out = [];
      for (const r of rows) {
        const vs = (await db.all('SELECT version FROM ext_versions WHERE account_id = ? AND key = ?', Number(org), r.key)).map(v => v.version).sort(semverCmp);
        const have = vs[vs.length - 1];
        if (r.latest && semverCmp(r.latest, have) > 0) out.push({ key: r.key, installed: have, latest: r.latest });
      }
      return { updates: out };
    },
    /** body { org, stars 1..5, text? }: one rating per organisation, after it installed (an owner or an editor rates for the company) */
    async rate(user, key, body = {}) {
      keyOf(key);
      const org = Number(body.org), role = await auth.roleIn(user.id, org);
      if (!role) throw new HttpError(404, 'Not found.');
      if (!WRITERS.includes(role)) throw new HttpError(403, 'An owner or an editor rates for the company.');
      const stars = Number(body.stars);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, 'stars is 1 to 5.');
      if (!(await db.get('SELECT 1 FROM pub_installs WHERE key = ? AND account_id = ?', key, org))) throw new HttpError(403, 'Install ' + key + ' before you rate it.');
      const text = body.text == null ? null : String(body.text).slice(0, 2000);
      await db.run(`INSERT INTO pub_ratings (key, account_id, user_id, stars, body, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (key, account_id) DO UPDATE SET user_id = excluded.user_id, stars = excluded.stars, body = excluded.body, updated_at = excluded.updated_at`, key, org, user.id, stars, text, iso());
      await trail(user, 'rate ' + key, { stars });
      return { rating: await rating(key) };
    },
  };
  return x;
}

export function publicStoreRoutes(s) {
  const K = '([a-z0-9-]+\\.[a-z0-9.-]+)';
  const q = (req) => new URL(req.url, 'http://x').searchParams;
  return [
    ['GET', /^\/api\/store\/me$/, ({ user }) => s.me(user), true],
    ['PUT', /^\/api\/store\/me$/, ({ user, body }) => s.saveAuthor(user, body), true],
    ['PUT', /^\/api\/store\/authors\/([a-z0-9-]+)\/verified$/, ({ user, m, body }) => s.verifyAuthor(user, m[1], body), true],
    ['POST', /^\/api\/store\/submissions$/, ({ user, body }) => s.submit(user, body), true],
    ['GET', /^\/api\/store\/submissions$/, ({ user }) => s.mine(user), true],
    ['GET', /^\/api\/store\/review$/, ({ user, req }) => s.queue(user, q(req).get('status') || 'pending'), true],
    ['POST', /^\/api\/store\/submissions\/(\d+)\/review$/, ({ user, m, body }) => s.review(user, m[1], body), true],
    ['GET', /^\/api\/store\/listings$/, ({ user, req }) => s.listings(user, { q: q(req).get('q'), category: q(req).get('category') }), true],
    ['GET', new RegExp('^\\/api\\/store\\/listings\\/' + K + '$'), ({ user, m }) => s.listing(user, m[1]), true],
    ['GET', new RegExp('^\\/api\\/store\\/listings\\/' + K + '\\/versions\\/([\\w.-]+)$'), ({ user, m }) => s.version(user, m[1], m[2]), true],
    ['POST', new RegExp('^\\/api\\/store\\/listings\\/' + K + '\\/ratings$'), ({ user, m, body }) => s.rate(user, m[1], body), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/store\/install$/, ({ user, m, body }) => s.install(user, m[1], body), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/store\/updates$/, ({ user, m }) => s.updates(user, m[1]), true],
  ];
}
