// PLG-063: connectors with admin-held secrets, and scheduled server runs of extension commands (PRD 3, 6.6 `connectors:<name>`, 6.13).
// A connector is set up by an organisation owner: a base URL (https, public: guard.mjs publicUrlGuard, checked again on every call and the
// request pinned to the checked address: pinnedFetch) and one header with a secret, kept
// sealed (AES-256-GCM, SCHEDMATE_CONNECTOR_SECRET) and never sent back, never shown to the extension. A JS command placed on
// routine.cadence with run 'server' runs in the agent sandbox (sandbox.mjs: node --permission, no file system, no sockets) at its cadence,
// or when an owner or editor presses Run now. Inside, the code has only:
//   await api.connector(name, { path, method, query, body })  -> { status, contentType, body }   (scope connectors:<name> in the manifest)
//   await api.context()                                       -> { org, key, version, command, at, trigger }
//   await api.log(text)
// fetchText of the sandbox gets an empty host list, so the connector is the only network an extension has. Every call is an audit row
// of the organisation (actor x:<key>@<version>, connector, method, path, status; never the secret), and so is every run.
//
//   GET    /api/orgs/:org/connectors                       a member: names, base URL, header, secretSet, hint
//   PUT    /api/orgs/:org/connectors/:name                 an owner: { baseUrl, header?, secret? } (blank secret keeps the stored one)
//   DELETE /api/orgs/:org/connectors/:name                 an owner
//   GET    /api/orgs/:org/extensions/:key/runs             a member: the server runs of the live version and their last result
//   POST   /api/orgs/:org/extensions/:key/runs/:command    an owner or editor: Run now
//   POST   /api/triggers/extensions                        the host's cron (x-trigger-secret, triggers.mjs): runs every due command once
import { HttpError } from './auth.mjs';
import { keyFrom, seal, open } from './ai.mjs';
import { publicUrlGuard, guardedFetch, pinnedFetch } from './guard.mjs';
import { runSandboxed } from './sandbox.mjs';
import { isKey, serverRunOf, isConnectorScope } from '../app/src/plugins/manifest.js';
import { refusal, normalizePolicy } from '../app/src/plugins/policy.js';
import { verifiedKey } from './publicStore.mjs';

export const PERIOD_MS = { hourly: 3600e3, daily: 86400e3, weekly: 7 * 86400e3, monthly: 30 * 86400e3 };
// the answer read with a byte cap, so a connector service cannot make the server buffer an unbounded body
export async function capped(res) {
  if (!res.body || typeof res.body.getReader !== 'function') { const t = await res.text(); if (t.length > MAX_ANSWER) throw new Error('the answer is over 1 MB'); return t; }
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    n += value.byteLength; if (n > MAX_ANSWER) { await rd.cancel().catch(() => {}); throw new Error('the answer is over 1 MB'); }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}
export const MAX_CALLS = 20, MAX_BODY = 256 * 1024, MAX_ANSWER = 1 << 20, RUN_MS = 10000;
const NAME = /^[a-z][a-z0-9-]{0,39}$/;
const HEADER = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const WRITERS = ['owner', 'editor'];

export function createConnectors({ db, auth, audit = null, now = () => Date.now(), secret = process.env.SCHEDMATE_CONNECTOR_SECRET,
  fetchImpl = pinnedFetch, allowPrivate = process.env.SCHEDMATE_ALLOW_PRIVATE_CONNECTORS === '1', lookup, run = runSandboxed, runMs = RUN_MS }) {
  const key = keyFrom(secret);
  const iso = (ms = now()) => new Date(ms).toISOString();
  const guard = publicUrlGuard({ allowPrivate, lookup, what: 'The connector address' });
  const send = guardedFetch(fetchImpl, guard);
  const role = async (user, org) => { const r = await auth.roleIn(user.id, org); if (!r) throw new HttpError(404, 'Not found.'); return r; };
  const owner = async (user, org) => { if ((await role(user, org)) !== 'owner') throw new HttpError(403, 'Only an owner sets up connectors.'); };
  const nameOf = (n) => { if (!NAME.test(String(n))) throw new HttpError(400, 'A connector name is lower-case letters, digits or -, like crm.'); return String(n); };
  const row = (org, name) => db.get('SELECT * FROM ext_connectors WHERE account_id = ? AND name = ?', Number(org), name);
  const view = (r) => ({ name: r.name, baseUrl: r.base_url, header: r.header, secretSet: !!r.secret_enc, hint: r.hint || '', updatedBy: r.updated_by, updatedAt: r.updated_at });
  const trail = async (actor, org, subject, result, detail, message) => {
    if (audit) await audit.systemAdd(actor, Number(org), { action: 'connector', subject, result, message, detail }).catch((e) => console.error(e));
  };
  // the live version of an extension in an organisation, with the reason it may not run now (kill list, switched off, policy)
  const live = async (org, k) => {
    const p = await db.get('SELECT * FROM ext_packages WHERE account_id = ? AND key = ? AND removed_at IS NULL', Number(org), k);
    if (!p || !p.live_version) return null;
    const v = await db.get('SELECT manifest, files FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?', Number(org), k, p.live_version);
    const m = JSON.parse(v.manifest);
    const pol = await db.get('SELECT data FROM ext_policy WHERE account_id = ?', Number(org));
    const kill = (await db.all('SELECT key, version, reason FROM ext_kill')).map(r => ({ key: r.key, version: r.version || '', reason: r.reason || '' }));
    const no = refusal(m, normalizePolicy(pol ? JSON.parse(pol.data) : null), { company: !Number(p.imported), verified: p.source === 'public' && await verifiedKey(db, k), killList: kill });
    return { manifest: m, files: JSON.parse(v.files), version: p.live_version, refused: no };
  };
  const commandsOf = (m) => (m.commands || []).map(c => ({ c, p: serverRunOf(c) })).filter(x => x.p);

  // one connector call, made by the parent on behalf of the sandboxed code
  const call = async (ctx, name, req) => {
    const n = String(name || '');
    if (!ctx.scopes.has('connectors:' + n)) throw new Error('SCOPE_DENIED: ' + ctx.ref + ' may not use the connector "' + n + '" (scope connectors:' + n + ').');
    if (++ctx.calls > MAX_CALLS) throw new Error('RATE_LIMITED: at most ' + MAX_CALLS + ' connector calls in one run.');
    const c = NAME.test(n) && await row(ctx.org, n);
    if (!c) throw new Error('NOT_FOUND: your organisation has no connector "' + n + '".');
    const r = req && typeof req === 'object' ? req : {};
    const method = String(r.method || 'GET').toUpperCase(), path = String(r.path || '/');
    if (!METHODS.includes(method)) throw new Error('VALIDATION: method is one of ' + METHODS.join(', ') + '.');
    if (!path.startsWith('/') || path.startsWith('//') || /(^|\/)\.\.?(\/|$)|[\\#]|%2e|%2f/i.test(path)) throw new Error('VALIDATION: path is a plain path below the connector address, like /items.');
    const base = new URL(c.base_url), u = new URL(base.pathname.replace(/\/$/, '') + path, base.origin);
    if (r.query && typeof r.query === 'object') for (const [k, v] of Object.entries(r.query)) u.searchParams.set(String(k), String(v));
    const body = r.body === undefined ? undefined : JSON.stringify(r.body);
    if (body && body.length > MAX_BODY) throw new Error('VALIDATION: the request body is over ' + MAX_BODY / 1024 + ' KB.');
    const headers = { accept: 'application/json, text/plain;q=0.9', ...(body ? { 'content-type': 'application/json' } : {}) };
    if (c.secret_enc) {
      if (!key) throw new Error('INTERNAL: the server has no SCHEDMATE_CONNECTOR_SECRET to open the connector secret.');
      headers[c.header.toLowerCase()] = open(key, c.secret_enc).secret;
    }
    const t0 = now();
    let status = 0, contentType = '', text = '';
    try {
      const res = await send(u.toString(), { method, headers, body });
      status = res.status; contentType = res.headers.get('content-type') || '';
      text = await capped(res);
    } catch (e) {
      await trail(ctx.actor, ctx.org, ctx.ref + ' -> ' + n, 'error', { method, path, trigger: ctx.trigger }, String((e && e.message) || e).slice(0, 300));
      throw new Error('CONNECTOR: ' + String((e && e.message) || e).slice(0, 300));
    }
    await trail(ctx.actor, ctx.org, ctx.ref + ' -> ' + n, status < 400 ? 'ok' : 'error', { method, path, status, ms: now() - t0, trigger: ctx.trigger });
    let out = text;
    if (/json/i.test(contentType)) try { out = JSON.parse(text); } catch { /* the text as it came */ }
    return { status, contentType, body: out };
  };

  /** run one server command of the live version; trigger 'schedule' | 'manual'. -> { status, result?, error?, calls } */
  const runCommand = async (org, k, cmdId, trigger, by = null) => {
    const l = await live(org, k);
    if (!l) throw new HttpError(404, 'Not found.');
    const hit = commandsOf(l.manifest).find(x => x.c.id === cmdId);
    if (!hit) throw new HttpError(404, k + '@' + l.version + ' has no server command "' + cmdId + '".');
    const ref = 'x:' + k + '@' + l.version, actor = by || { id: null, email: ref };
    const at = iso();
    if (l.refused) {
      await db.run(`INSERT INTO ext_runs (account_id, key, command, version, last_at, status, error, calls) VALUES (?, ?, ?, ?, ?, 'refused', ?, 0)
        ON CONFLICT (account_id, key, command) DO UPDATE SET version = excluded.version, last_at = excluded.last_at, status = 'refused', result = NULL, error = excluded.error, calls = 0`, Number(org), k, cmdId, l.version, at, l.refused.message);
      await trail(actor, org, ref + ' run ' + cmdId, 'refuse', { trigger, code: l.refused.code }, l.refused.message);
      return { status: 'refused', error: l.refused.message, calls: 0 };
    }
    const code = Buffer.from(l.files[hit.c.file] || '', 'base64').toString('utf8');
    const ctx = { org: Number(org), ref, actor, trigger, calls: 0, scopes: new Set((l.manifest.scopes || []).filter(isConnectorScope)) };
    const logs = [];
    const r = await run({ code, timeoutMs: runMs, allowHosts: [], api: {
      connector: (name, req) => call(ctx, name, req),
      context: () => ({ org: Number(org), key: k, version: l.version, command: cmdId, at, trigger }),
      log: (t) => { if (logs.length < 100) logs.push(String(t).slice(0, 500)); return null; },
    } });
    const status = r.ok ? 'ok' : 'error';
    const result = r.ok ? JSON.stringify(r.value ?? null).slice(0, 16000) : null;
    await db.run(`INSERT INTO ext_runs (account_id, key, command, version, last_at, status, result, error, calls) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id, key, command) DO UPDATE SET version = excluded.version, last_at = excluded.last_at, status = excluded.status, result = excluded.result, error = excluded.error, calls = excluded.calls`,
      Number(org), k, cmdId, l.version, at, status, result, r.ok ? null : String(r.error).slice(0, 500), ctx.calls);
    await trail(actor, org, ref + ' run ' + cmdId, status, { trigger, calls: ctx.calls, logs: logs.slice(0, 20) }, r.ok ? null : String(r.error).slice(0, 300));
    return { status, ...(r.ok ? { result: r.value ?? null } : { error: r.error }), calls: ctx.calls, logs };
  };

  const x = {
    async list(user, org) {
      await role(user, org);
      return { connectors: (await db.all('SELECT * FROM ext_connectors WHERE account_id = ? ORDER BY name', Number(org))).map(view), canStoreSecrets: !!key };
    },
    async save(user, org, name, body = {}) {
      await owner(user, org); nameOf(name);
      const was = await row(org, name);
      const baseUrl = String(body.baseUrl || (was && was.base_url) || '').trim();
      const u = await guard(baseUrl);
      if (u.search || u.hash) throw new HttpError(400, 'The connector address has no query or fragment: give the path in each call.');
      const header = String(body.header || (was && was.header) || 'authorization');
      if (!HEADER.test(header) || /^(host|content-length|cookie|transfer-encoding|connection)$/i.test(header)) throw new HttpError(400, 'The secret header is a plain header name such as authorization or x-api-key.');
      let enc = was ? was.secret_enc : null, hint = was ? was.hint : null;
      if (body.secret != null && String(body.secret) !== '') {
        if (!key) throw new HttpError(503, 'Connector secrets cannot be stored: the server has no SCHEDMATE_CONNECTOR_SECRET.');
        const s = String(body.secret);
        if (s.length > 4000) throw new HttpError(413, 'The secret is too long.');
        enc = seal(key, { secret: s }); hint = s.length > 8 ? '...' + s.slice(-4) : '';
      }
      if (body.secret === null) { enc = null; hint = null; } // null clears, blank keeps
      await db.run(`INSERT INTO ext_connectors (account_id, name, base_url, header, secret_enc, hint, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, name) DO UPDATE SET base_url = excluded.base_url, header = excluded.header, secret_enc = excluded.secret_enc, hint = excluded.hint, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        Number(org), name, u.toString().replace(/\/$/, ''), header, enc, hint, user.email || String(user.id), iso());
      await trail(user, org, 'setup ' + name, 'ok', { baseUrl: u.origin + u.pathname, header, secretChanged: body.secret != null && body.secret !== '' });
      return { connector: view(await row(org, name)) };
    },
    async remove(user, org, name) {
      await owner(user, org); nameOf(name);
      const r = await db.run('DELETE FROM ext_connectors WHERE account_id = ? AND name = ?', Number(org), name);
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await trail(user, org, 'remove ' + name, 'ok', null);
      return { removed: true };
    },
    async runs(user, org, k) {
      await role(user, org);
      if (!isKey(k)) throw new HttpError(404, 'Not found.');
      const l = await live(org, k);
      if (!l) throw new HttpError(404, 'Not found.');
      const state = new Map((await db.all('SELECT * FROM ext_runs WHERE account_id = ? AND key = ?', Number(org), k)).map(r => [r.command, r]));
      return { version: l.version, refused: l.refused, runs: commandsOf(l.manifest).map(({ c, p }) => {
        const s = state.get(c.id);
        return { command: c.id, name: c.name || c.id, cadence: p.cadence, lastAt: s ? s.last_at : null, status: s ? s.status : null, result: s && s.result ? JSON.parse(s.result) : null, error: s ? s.error : null, calls: s ? Number(s.calls) : 0,
          nextAt: s && s.last_at ? iso(Date.parse(s.last_at) + PERIOD_MS[p.cadence]) : iso() };
      }) };
    },
    async runNow(user, org, k, cmdId) {
      if (!WRITERS.includes(await role(user, org))) throw new HttpError(403, 'Only an owner or an editor runs an extension on the server.');
      if (!isKey(k)) throw new HttpError(404, 'Not found.');
      return runCommand(org, k, String(cmdId), 'manual', user);
    },
    /** every due scheduled command of every live version, once. A command is due when it never ran or its cadence period has passed. */
    async tick() {
      const done = [];
      for (const p of await db.all('SELECT account_id, key FROM ext_packages WHERE live_version IS NOT NULL AND removed_at IS NULL ORDER BY account_id, key')) {
        const l = await live(p.account_id, p.key);
        if (!l) continue;
        for (const { c, p: pl } of commandsOf(l.manifest)) {
          const s = await db.get('SELECT last_at FROM ext_runs WHERE account_id = ? AND key = ? AND command = ?', p.account_id, p.key, c.id);
          if (s && s.last_at && now() - Date.parse(s.last_at) < PERIOD_MS[pl.cadence]) continue;
          // claim the slot first, so two hosts calling tick at once run it once
          const claim = s
            ? await db.run('UPDATE ext_runs SET last_at = ?, status = ? WHERE account_id = ? AND key = ? AND command = ? AND last_at = ?', iso(), 'running', p.account_id, p.key, c.id, s.last_at)
            : await db.run("INSERT INTO ext_runs (account_id, key, command, version, last_at, status, calls) VALUES (?, ?, ?, ?, ?, 'running', 0) ON CONFLICT DO NOTHING", p.account_id, p.key, c.id, l.version, iso());
          if (!claim.changes) continue;
          const r = await runCommand(p.account_id, p.key, c.id, 'schedule');
          done.push({ org: Number(p.account_id), key: p.key, command: c.id, status: r.status });
        }
      }
      return { ran: done };
    },
  };
  return x;
}

export function connectorRoutes(cx, triggers) {
  const K = '([a-z0-9-]+\\.[a-z0-9.-]+)', O = '^\\/api\\/orgs\\/([\\w-]+)';
  return [
    ['GET', new RegExp(O + '\\/connectors$'), ({ user, m }) => cx.list(user, m[1]), true],
    ['PUT', new RegExp(O + '\\/connectors\\/([a-z0-9-]{1,40})$'), ({ user, m, body }) => cx.save(user, m[1], m[2], body), true],
    ['DELETE', new RegExp(O + '\\/connectors\\/([a-z0-9-]{1,40})$'), ({ user, m }) => cx.remove(user, m[1], m[2]), true],
    ['GET', new RegExp(O + '\\/extensions\\/' + K + '\\/runs$'), ({ user, m }) => cx.runs(user, m[1], m[2]), true],
    ['POST', new RegExp(O + '\\/extensions\\/' + K + '\\/runs\\/([a-z][a-z0-9_-]{0,39})$'), ({ user, m }) => cx.runNow(user, m[1], m[2], m[3]), true],
    // the host's cron, with the trigger secret (the same door as /api/triggers/cadence)
    ['POST', /^\/api\/triggers\/extensions$/, ({ req }) => { triggers.host(req); return cx.tick(); }],
  ];
}
