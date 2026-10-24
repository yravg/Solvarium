// PLG-040: the organisation's extension store (PRD 6.9, 6.12). Packages, immutable versions, ONE live version per extension (deploy; rollback =
// deploy an older one), Customize = a fork into an editable org copy with an upstream link (the licence of an imported package must allow it,
// PRD 10.6), update notices, and retention: a removed package keeps its versions and data 30 days (restore, export), then it is purged.
// The `storage.org` tier of an extension lives here too (ext_data, 64 KB a value, 5 MB an extension).
//
// Tenancy: every route is signed in and checks membership of THIS organisation first; a stranger gets 404, never 403 (records.mjs rule).
// Roles: any member reads; an owner or an editor creates versions, forks and writes org storage; only an owner deploys, rolls back, removes,
// restores and exports. Every write is a row in the append-only audit trail (action 'extension', subject '<what> <key>@<version>').
// PLG-041: the F172 policy of the organisation (plugins/policy.js, the same rules the app applies at start) refuses a deploy it does not allow
// (kill list, disabled, pin, company / verified only, block T3, scope ceiling); the static scan (plugins/scan.js) refuses a version with a
// forbidden API (422). The kill list is instance-wide: every signed-in app reads it, only SCHEDMATE_ADMIN_EMAILS edit it (others get 404).
// Manifests are checked by the app's own validator (app/src/plugins/manifest.js), so the server and the install dialog say the same thing.
import { HttpError } from './auth.mjs';
import { validateManifest, filesError, isKey, isSemver, semverCmp, scopeTier, MAX_PACKAGE_BYTES } from '../app/src/plugins/manifest.js';
import { licencePermitsFork, normalizePolicy, refusal } from '../app/src/plugins/policy.js';
import { scanPackage } from '../app/src/plugins/scan.js';

export const KEEP_DAYS = 30;
export const MAX_VALUE = 64 * 1024, MAX_EXT_DATA = 5 * 1024 * 1024;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const WRITERS = ['owner', 'editor'];

// verifiedOf(key) -> Promise<boolean>: PLG-060, whether the public store listing of that key has a verified author (server/publicStore.mjs)
export function createExtensions({ db, auth, audit = null, now = () => Date.now(), admins = [], verifiedOf = null }) {
  const admin = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const iso = () => new Date(now()).toISOString();
  const role = async (user, org) => { const r = await auth.roleIn(user.id, org); if (!r) throw new HttpError(404, 'Not found.'); return r; };
  const writer = async (user, org) => { const r = await role(user, org); if (!WRITERS.includes(r)) throw new HttpError(403, 'Only an owner or an editor changes extensions.'); return r; };
  const owner = async (user, org) => { const r = await role(user, org); if (r !== 'owner') throw new HttpError(403, 'Only an owner deploys, rolls back or removes an extension.'); return r; };
  const keyOf = (k) => { if (!isKey(k)) throw new HttpError(404, 'Not found.'); return k; };
  const log = async (user, org, what, key, version, detail) => {
    if (audit) await audit.add(user, org, { action: 'extension', subject: what + ' ' + key + (version ? '@' + version : ''), result: 'ok', detail }).catch((e) => console.error(e));
  };
  const pkgRow = (h, org, key) => h.get('SELECT * FROM ext_packages WHERE account_id = ? AND key = ?', Number(org), key);
  const versionsOf = async (h, org, key) => (await h.all('SELECT version FROM ext_versions WHERE account_id = ? AND key = ?', Number(org), key)).map(r => r.version).sort(semverCmp);
  const latest = (vs) => vs[vs.length - 1] || null;
  // PLG-041: the organisation's F172 policy and the instance-wide kill list
  const policyOf = async (h, org) => { const r = await h.get('SELECT data FROM ext_policy WHERE account_id = ?', Number(org)); return normalizePolicy(r ? JSON.parse(r.data) : null); };
  const killList = async (h = db) => (await h.all('SELECT key, version, reason, added_at FROM ext_kill ORDER BY key, version')).map(r => ({ key: r.key, version: r.version || '', reason: r.reason || '', at: r.added_at }));
  // company = made in this store (a fork keeps its upstream's imported mark); verified never comes from the uploaded manifest: only a package
  // installed from the public store (source 'public', PLG-060) whose author an instance admin verified. A fork is not the author's: not verified.
  const trust = async (p, kill) => ({ company: !Number(p.imported), verified: p.source === 'public' && !!verifiedOf && (await verifiedOf(p.key)) === true, killList: kill });
  // the kill list is instance-wide, so a kill / unkill is written to the trail of every organisation that holds that extension
  const killAudit = async (user, what, key, version, reason) => {
    if (!audit) return;
    for (const { account_id: a } of await db.all('SELECT account_id FROM ext_packages WHERE key = ?', String(key))) {
      await audit.systemAdd(user, a, { action: 'extension', subject: what + ' ' + key + (version ? '@' + version : ''), result: 'ok', message: reason ? String(reason).slice(0, 300) : null }).catch((e) => console.error(e));
    }
  };
  const instanceAdmin = (user) => { if (!admin.has(String(user.email || '').toLowerCase())) throw new HttpError(404, 'Not found.'); };
  const decode = (files) => {
    if (files == null) return {};
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw new HttpError(400, 'files must be an object of path -> base64.');
    const out = {};
    for (const [p, s] of Object.entries(files)) { if (typeof s !== 'string' || !B64.test(s)) throw new HttpError(400, p + ': the file must be base64 text.'); out[p] = new Uint8Array(Buffer.from(s, 'base64')); }
    return out;
  };
  // drops what was removed more than KEEP_DAYS ago (the retention promise: kept 30 days, then gone)
  const purge = async (org) => {
    const cut = new Date(now() - KEEP_DAYS * 86400000).toISOString();
    const gone = await db.all('SELECT key FROM ext_packages WHERE account_id = ? AND removed_at IS NOT NULL AND removed_at < ?', Number(org), cut);
    for (const { key } of gone) {
      await db.tx(async (t) => {
        for (const tb of ['ext_versions', 'ext_data', 'ext_packages']) await t.run('DELETE FROM ' + tb + ' WHERE account_id = ? AND key = ?', Number(org), key);
      });
    }
    return gone.length;
  };
  const view = async (p, ctx = null) => {
    const versions = await versionsOf(db, p.account_id, p.key);
    const out = { key: p.key, name: p.name, live: p.live_version || null, liveAt: p.live_at || null, liveBy: p.live_by || null, versions, latest: latest(versions),
      imported: !!Number(p.imported), source: p.source || null, removedAt: p.removed_at || null, createdBy: p.created_by, createdAt: p.created_at };
    if (p.live_version && ctx) {
      const lm = JSON.parse((await db.get('SELECT manifest FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', p.account_id, p.key, p.live_version)).manifest);
      out.refused = refusal(lm, ctx.policy, await trust(p, ctx.kill));
    }
    if (p.removed_at) out.purgeAt = new Date(Date.parse(p.removed_at) + KEEP_DAYS * 86400000).toISOString();
    if (p.upstream_key) {
      const up = await pkgRow(db, p.account_id, p.upstream_key), upNow = up && !up.removed_at ? (up.live_version || latest(await versionsOf(db, p.account_id, up.key))) : null;
      out.upstream = { key: p.upstream_key, version: p.upstream_version, now: upNow, newer: !!(upNow && semverCmp(upNow, p.upstream_version) > 0) };
    }
    return out;
  };

  const x = {
    async list(user, org, { removed } = {}) {
      await role(user, org); await purge(org);
      const rows = await db.all('SELECT * FROM ext_packages WHERE account_id = ?' + (removed ? '' : ' AND removed_at IS NULL') + ' ORDER BY key', Number(org));
      const ctx = { policy: await policyOf(db, org), kill: await killList() };
      return { packages: await Promise.all(rows.map(p => view(p, ctx))), policy: ctx.policy };
    },
    /** body { manifest, files: { path: base64 }, notes?, imported? } -> { key, version }. opts.source is the server's own mark ('public' from a
     *  publicStore.mjs install), never read from the request body. */
    async createVersion(user, org, key, body = {}, opts = {}) {
      await writer(user, org); keyOf(key);
      const m = body.manifest;
      if (!m || typeof m !== 'object' || m.key !== key) throw new HttpError(400, 'The manifest key must be ' + key + '.');
      const files = decode(body.files), fe = filesError(files);
      if (fe.length) throw new HttpError(400, fe[0], { errors: fe });
      const v = validateManifest(m, { files });
      if (!v.ok) throw new HttpError(400, v.errors[0], { errors: v.errors });
      const size = Object.values(files).reduce((n, b) => n + b.length, 0);
      if (size > MAX_PACKAGE_BYTES) throw new HttpError(413, 'The package is too large.');
      const scan = scanPackage(m, files); // PLG-041: forbidden APIs refuse the version before anything is stored
      if (!scan.ok) {
        await log(user, org, 'refused', key, m.version, { findings: scan.findings.slice(0, 20) });
        throw new HttpError(422, 'The static scan refused ' + key + '@' + m.version + ': ' + scan.findings.map(f => f.rule + ' in ' + f.file + ' line ' + f.line).slice(0, 3).join('; ') + '.', { findings: scan.findings });
      }
      const notes = body.notes == null ? null : String(body.notes).slice(0, 4000);
      const blocked = await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        const p = await pkgRow(t, org, key);
        if (p && p.removed_at) return new HttpError(409, key + ' was removed: restore it before you add a version.');
        const vs = await versionsOf(t, org, key);
        if (vs.includes(m.version)) return new HttpError(409, key + '@' + m.version + ' exists: a version never changes. Give the new one a higher number.');
        if (vs.length && semverCmp(m.version, latest(vs)) < 0) return new HttpError(409, 'The new version must be higher than ' + latest(vs) + '.');
        const source = opts.source === 'public' ? 'public' : null;
        if (p && (p.source || null) !== source) return new HttpError(409, source ? 'Your organisation has its own ' + key + ': the public one cannot be installed over it.' : key + ' came from the public store: its new versions come from there.');
        if (!p) await t.run('INSERT INTO ext_packages (account_id, key, name, imported, source, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', Number(org), key, String(m.name).slice(0, 80), body.imported || source ? 1 : 0, source, user.email || String(user.id), iso());
        else await t.run('UPDATE ext_packages SET name = ? WHERE account_id = ? AND key = ?', String(m.name).slice(0, 80), Number(org), key);
        const enc = Object.fromEntries(Object.entries(files).map(([p2, b]) => [p2, Buffer.from(b).toString('base64')]));
        await t.run('INSERT INTO ext_versions (account_id, key, version, manifest, files, size, notes, scan, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          Number(org), key, m.version, JSON.stringify(m), JSON.stringify(enc), size, notes, JSON.stringify({ ok: true, scanned: scan.scanned, at: iso() }), user.email || String(user.id), iso());
        return null;
      });
      if (blocked) throw blocked;
      await log(user, org, 'version', key, m.version, { size, scopes: m.scopes || [] });
      return { key, version: m.version, size };
    },
    async versions(user, org, key) {
      await role(user, org); keyOf(key);
      if (!(await pkgRow(db, org, key))) throw new HttpError(404, 'Not found.');
      const rows = await db.all('SELECT version, manifest, size, notes, scan, created_by, created_at FROM ext_versions WHERE account_id = ? AND key = ?', Number(org), key);
      return { versions: rows.map(r => { const m = JSON.parse(r.manifest); return { version: r.version, size: Number(r.size), notes: r.notes, scopes: m.scopes || [], scan: r.scan ? JSON.parse(r.scan) : null, createdBy: r.created_by, createdAt: r.created_at }; }).sort((a, b) => semverCmp(a.version, b.version)) };
    },
    /** one version with its manifest and files (base64): what an app installs */
    async version(user, org, key, version) {
      await role(user, org); keyOf(key);
      const r = await db.get('SELECT * FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), key, String(version));
      if (!r) throw new HttpError(404, 'Not found.');
      return { key, version: r.version, manifest: JSON.parse(r.manifest), files: JSON.parse(r.files), notes: r.notes, createdBy: r.created_by, createdAt: r.created_at };
    },
    /** body { version, consent? }: makes it the one live version. A version that asks for scopes the live one did not have needs consent: true. */
    async deploy(user, org, key, body = {}, what = 'deploy') {
      await owner(user, org); keyOf(key);
      const version = String(body.version || '');
      const out = await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        const p = await pkgRow(t, org, key);
        if (!p) return new HttpError(404, 'Not found.');
        if (p.removed_at) return new HttpError(409, key + ' was removed: restore it first.');
        const r = await t.get('SELECT manifest FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), key, version);
        if (!r) return new HttpError(404, key + '@' + (version || '?') + ' is not a version of this extension.');
        const m = JSON.parse(r.manifest);
        const was = p.live_version ? JSON.parse((await t.get('SELECT manifest FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), key, p.live_version)).manifest) : { scopes: [] };
        const no = refusal(m, await policyOf(t, org), await trust(p, await killList(t))); // PLG-041
        if (no) return new HttpError(403, no.message, { code: no.code });
        const added = (m.scopes || []).filter(s => !(was.scopes || []).includes(s));
        if (added.length && body.consent !== true) return new HttpError(409, key + '@' + version + ' asks for new permissions: ' + added.join(', ') + '. An owner must consent before it goes live.', { consent: true, added, tiers: added.map(scopeTier) });
        await t.run('UPDATE ext_packages SET live_version = ?, live_at = ?, live_by = ? WHERE account_id = ? AND key = ?', version, iso(), user.email || String(user.id), Number(org), key);
        return { key, live: version, previous: p.live_version || null, added };
      });
      if (out instanceof HttpError) throw out;
      await log(user, org, what, key, version, { previous: out.previous, added: out.added });
      return out;
    },
    /** body { version? }: deploy an older version (default: the highest one below the live one) */
    async rollback(user, org, key, body = {}) {
      await owner(user, org); keyOf(key);
      const p = await pkgRow(db, org, key);
      if (!p) throw new HttpError(404, 'Not found.');
      if (!p.live_version) throw new HttpError(409, key + ' has no live version to roll back from.');
      const vs = await versionsOf(db, org, key), target = body.version ? String(body.version) : vs.filter(v => semverCmp(v, p.live_version) < 0).pop();
      if (!target) throw new HttpError(409, key + '@' + p.live_version + ' is the oldest version: there is nothing to roll back to.');
      if (semverCmp(target, p.live_version) >= 0) throw new HttpError(409, 'A rollback goes to an older version than ' + p.live_version + '.');
      return x.deploy(user, org, key, { version: target, consent: body.consent }, 'rollback');
    },
    /** Customize: body { key: newKey, version? } copies a version into a new org package that remembers its upstream. */
    async fork(user, org, key, body = {}) {
      await writer(user, org); keyOf(key);
      const to = String(body.key || '');
      if (!isKey(to)) throw new HttpError(400, 'The copy needs its own key, like acme.lookahead-site.');
      const out = await db.tx(async (t) => {
        await t.lockAccount(Number(org));
        const p = await pkgRow(t, org, key);
        if (!p || p.removed_at) return new HttpError(404, 'Not found.');
        if (await pkgRow(t, org, to)) return new HttpError(409, to + ' exists in this organisation.');
        const from = body.version ? String(body.version) : p.live_version || latest(await versionsOf(t, org, key));
        const r = from && await t.get('SELECT * FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), key, from);
        if (!r) return new HttpError(404, key + '@' + (from || '?') + ' is not a version of this extension.');
        const m = JSON.parse(r.manifest), free = licencePermitsFork(m.licence);
        if (Number(p.imported) && !free) return new HttpError(403, 'The licence of ' + key + ' (' + (m.licence || 'none given') + ') does not allow a customised copy. Ask its author.', { licence: m.licence || null });
        const copy = { ...m, key: to, name: (m.name + ' (custom)').slice(0, 80) };
        if (!validateManifest(copy).ok) return new HttpError(400, 'The copy is not a valid manifest.');
        await t.run('INSERT INTO ext_packages (account_id, key, name, imported, upstream_key, upstream_version, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          Number(org), to, copy.name, Number(p.imported) ? 1 : 0, key, from, user.email || String(user.id), iso()); // a copy of an imported package stays imported (company-only policy)
        await t.run('INSERT INTO ext_versions (account_id, key, version, manifest, files, size, notes, scan, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          Number(org), to, from, JSON.stringify(copy), r.files, r.size, 'Customised from ' + key + '@' + from, r.scan, user.email || String(user.id), iso());
        return { key: to, version: from, upstream: { key, version: from }, republish: free || !Number(p.imported) };
      });
      if (out instanceof HttpError) throw out;
      await log(user, org, 'fork', key, out.version, { to: out.key });
      return out;
    },
    /** update notices: installed = 'key@version,key@version'. -> live versions newer than installed, and forks whose upstream moved on */
    async updates(user, org, installed = '') {
      await role(user, org);
      const have = new Map(String(installed || '').split(',').map(s => s.trim()).filter(Boolean).map(s => { const i = s.lastIndexOf('@'); return [s.slice(0, i), s.slice(i + 1)]; }).filter(([k, v]) => isKey(k) && isSemver(v)));
      const all = (await x.list(user, org)).packages;
      const updates = all.filter(p => p.live && have.has(p.key) && semverCmp(p.live, have.get(p.key)) > 0).map(p => ({ key: p.key, name: p.name, installed: have.get(p.key), live: p.live }));
      const upstream = all.filter(p => p.upstream && p.upstream.newer).map(p => ({ key: p.key, name: p.name, upstream: p.upstream.key, from: p.upstream.version, now: p.upstream.now }));
      return { updates, upstream };
    },
    /** uninstall from the organisation: not live any more; versions and data are kept KEEP_DAYS days (restore, export) */
    async remove(user, org, key) {
      await owner(user, org); keyOf(key);
      const r = await db.run('UPDATE ext_packages SET removed_at = ?, live_version = NULL WHERE account_id = ? AND key = ? AND removed_at IS NULL', iso(), Number(org), key);
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await log(user, org, 'remove', key, null, { keepDays: KEEP_DAYS });
      return { key, removed: true, keepDays: KEEP_DAYS };
    },
    async restore(user, org, key) {
      await owner(user, org); keyOf(key); await purge(org);
      const r = await db.run('UPDATE ext_packages SET removed_at = NULL WHERE account_id = ? AND key = ? AND removed_at IS NOT NULL', Number(org), key);
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await log(user, org, 'restore', key, null);
      return { key, restored: true };
    },
    /** everything kept for one extension: the package, every version with its files, the org storage */
    async exportPkg(user, org, key) {
      await owner(user, org); keyOf(key);
      const p = await pkgRow(db, org, key);
      if (!p) throw new HttpError(404, 'Not found.');
      const versions = (await db.all('SELECT * FROM ext_versions WHERE account_id = ? AND key = ?', Number(org), key)).map(r => ({ version: r.version, manifest: JSON.parse(r.manifest), files: JSON.parse(r.files), notes: r.notes }));
      const data = Object.fromEntries((await db.all('SELECT name, value FROM ext_data WHERE account_id = ? AND key = ?', Number(org), key)).map(r => [r.name, JSON.parse(r.value)]));
      await log(user, org, 'export', key, null);
      return { package: await view(p), versions, data };
    },
    async getData(user, org, key, name) {
      await role(user, org); keyOf(key);
      const r = await db.get('SELECT value, updated_by, updated_at FROM ext_data WHERE account_id = ? AND key = ? AND name = ?', Number(org), key, String(name));
      if (!r) throw new HttpError(404, 'Not found.');
      return { value: JSON.parse(r.value), updatedBy: r.updated_by, updatedAt: r.updated_at };
    },
    /** body { value } (null removes the key) */
    async putData(user, org, key, name, body = {}) {
      await writer(user, org); keyOf(key);
      const p = await pkgRow(db, org, key);
      if (!p || p.removed_at) throw new HttpError(404, 'Not found.');
      if (body.value === null) { await db.run('DELETE FROM ext_data WHERE account_id = ? AND key = ? AND name = ?', Number(org), key, String(name)); return { removed: true }; }
      if (body.value === undefined) throw new HttpError(400, 'Give the value.');
      const json = JSON.stringify(body.value);
      if (json.length > MAX_VALUE) throw new HttpError(413, 'QUOTA_EXCEEDED: a value is at most 64 KB.', { code: 'QUOTA_EXCEEDED' });
      const used = await db.get('SELECT COALESCE(SUM(LENGTH(value)), 0) AS n FROM ext_data WHERE account_id = ? AND key = ? AND name <> ?', Number(org), key, String(name));
      if (Number(used.n) + json.length > MAX_EXT_DATA) throw new HttpError(413, 'QUOTA_EXCEEDED: an extension keeps at most 5 MB in the organisation.', { code: 'QUOTA_EXCEEDED' });
      await db.run(`INSERT INTO ext_data (account_id, key, name, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, key, name) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`, Number(org), key, String(name), json, user.email || String(user.id), iso());
      return { saved: true };
    },
    // ---- PLG-041 policy (F172) and kill list
    async policy(user, org) { await role(user, org); return { policy: await policyOf(db, org), killList: await killList() }; },
    async setPolicy(user, org, body = {}) {
      await owner(user, org);
      const before = await policyOf(db, org), next = normalizePolicy(body.policy || body);
      await db.run(`INSERT INTO ext_policy (account_id, data, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (account_id) DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`, Number(org), JSON.stringify(next), user.email || String(user.id), iso());
      const changed = Object.keys(next).filter(k => JSON.stringify(next[k]) !== JSON.stringify(before[k]));
      await log(user, org, 'policy', changed.join(',') || 'unchanged', null, { before: Object.fromEntries(changed.map(k => [k, before[k]])), after: Object.fromEntries(changed.map(k => [k, next[k]])) });
      return { policy: next, changed };
    },
    killList: async () => ({ killList: await killList() }),
    /** instance admins only (SCHEDMATE_ADMIN_EMAILS); anyone else gets 404. body { key, version?, reason } */
    async kill(user, body = {}) {
      instanceAdmin(user);
      if (!isKey(body.key)) throw new HttpError(400, 'Name the extension key.');
      if (body.version && !isSemver(String(body.version))) throw new HttpError(400, 'The version must be semver, or empty for every version.');
      await db.run(`INSERT INTO ext_kill (key, version, reason, added_by, added_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (key, version) DO UPDATE SET reason = excluded.reason, added_by = excluded.added_by, added_at = excluded.added_at`, body.key, String(body.version || ''), String(body.reason || '').slice(0, 300), user.email || String(user.id), iso());
      await killAudit(user, 'kill', body.key, body.version, body.reason);
      return { killList: await killList() };
    },
    async unkill(user, key, version = '') {
      instanceAdmin(user);
      const r = await db.run('DELETE FROM ext_kill WHERE key = ? AND version = ?', String(key), String(version || ''));
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await killAudit(user, 'unkill', key, version);
      return { killList: await killList() };
    },
    purge,
  };
  return x;
}

// Routes for index.mjs ([method, pattern, handler, signedIn]); every one is signed in.
export function extensionRoutes(x) {
  const K = '([a-z0-9-]+\\.[a-z0-9.-]+)', base = '^\\/api\\/orgs\\/([\\w-]+)\\/extensions';
  const re = (tail) => new RegExp(base + tail + '$');
  const q = (req) => new URL(req.url, 'http://x').searchParams;
  return [
    ['GET', re(''), ({ user, m, req }) => x.list(user, m[1], { removed: q(req).get('removed') === '1' }), true],
    ['GET', re('\\/policy'), ({ user, m }) => x.policy(user, m[1]), true],
    ['PUT', re('\\/policy'), ({ user, m, body }) => x.setPolicy(user, m[1], body), true],
    ['GET', re('\\/updates'), ({ user, m, req }) => x.updates(user, m[1], q(req).get('installed')), true],
    ['GET', re('\\/' + K + '\\/versions'), ({ user, m }) => x.versions(user, m[1], m[2]), true],
    ['POST', re('\\/' + K + '\\/versions'), ({ user, m, body }) => x.createVersion(user, m[1], m[2], body), true],
    ['GET', re('\\/' + K + '\\/versions\\/([\\w.-]+)'), ({ user, m }) => x.version(user, m[1], m[2], m[3]), true],
    ['POST', re('\\/' + K + '\\/deploy'), ({ user, m, body }) => x.deploy(user, m[1], m[2], body), true],
    ['POST', re('\\/' + K + '\\/rollback'), ({ user, m, body }) => x.rollback(user, m[1], m[2], body), true],
    ['POST', re('\\/' + K + '\\/fork'), ({ user, m, body }) => x.fork(user, m[1], m[2], body), true],
    ['POST', re('\\/' + K + '\\/restore'), ({ user, m }) => x.restore(user, m[1], m[2]), true],
    ['GET', re('\\/' + K + '\\/export'), ({ user, m }) => x.exportPkg(user, m[1], m[2]), true],
    ['DELETE', re('\\/' + K), ({ user, m }) => x.remove(user, m[1], m[2]), true],
    ['GET', re('\\/' + K + '\\/storage\\/([\\w.:-]{1,80})'), ({ user, m }) => x.getData(user, m[1], m[2], m[3]), true],
    ['PUT', re('\\/' + K + '\\/storage\\/([\\w.:-]{1,80})'), ({ user, m, body }) => x.putData(user, m[1], m[2], m[3], body), true],
    // the instance-wide kill list: every signed-in app reads it at start; instance admins edit it
    ['GET', /^\/api\/extensions\/kill-list$/, () => x.killList(), true],
    ['POST', /^\/api\/extensions\/kill-list$/, ({ user, body }) => x.kill(user, body), true],
    ['DELETE', new RegExp('^\\/api\\/extensions\\/kill-list\\/' + K + '$'), ({ user, m, req }) => x.unkill(user, m[1], q(req).get('version')), true],
  ];
}
