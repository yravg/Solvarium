// Managed Claude/Codex accounts under app/.accounts/<vendor>/<id>/ (private CLAUDE_CONFIG_DIR / CODEX_HOME).
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, existsSync, chmodSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIN_LOGIN_MSG, defaultLoginRun, claudeStatus, codexStatus } from './claudeCli.mjs';

export const MANAGED_ID_RE = /^[a-f0-9]{8,32}$/;
export const MANAGED_VENDORS = new Set(['claude', 'codex']);
export const DEFAULT_ACCOUNTS_ROOT = fileURLToPath(new URL('./.accounts/', import.meta.url));
export const ALREADY_RUNNING = 'already running';

const SETTLED = new Set(['signedIn', 'failed', 'cancelled']);
const WAIT_MS = 20000;
const CANCEL_WAIT_MS = 10000;
const MAX_ERR = 600;
const MODE = 0o700;

const newId = () => randomBytes(8).toString('hex');

export function managedSlice(cfg, vendor) {
  const m = (((cfg || {}).accounts || {}).managed || {})[vendor] || {};
  return { activeId: m.activeId || null, rows: Array.isArray(m.rows) ? m.rows.map(r => ({ ...r })) : [] };
}

export function withManaged(cfg, vendor, slice) {
  const prev = (cfg.accounts || {}).managed || {};
  return { ...cfg, accounts: { ...(cfg.accounts || {}), managed: { ...prev, [vendor]: { activeId: slice.activeId || null, rows: slice.rows || [] } } } };
}

export function activeClaudeEnv(cfg, root = DEFAULT_ACCOUNTS_ROOT) {
  const slice = managedSlice(cfg, 'claude');
  if (!slice.activeId || !MANAGED_ID_RE.test(slice.activeId)) return {};
  const base = resolve(root, 'claude');
  const dir = resolve(base, slice.activeId);
  if (!dir.startsWith(base + '/') && dir !== join(base, slice.activeId)) return {};
  return { CLAUDE_CONFIG_DIR: dir };
}

function ensureDir(mkdir, chmod, dir) {
  mkdir(dir, { recursive: true, mode: MODE });
  try { chmod(dir, MODE); } catch { /* best effort on platforms without chmod */ }
}

/** deps: { rootDir, platform, loginRun, statusOf, mkdir, rm, chmod, exists, idGen, busy }. busy.current shared with system login. */
export function createManagedAccounts(deps = {}) {
  const root = deps.rootDir || DEFAULT_ACCOUNTS_ROOT;
  const platform = deps.platform || process.platform;
  const loginRun = deps.loginRun || ((vendor, opts) => defaultLoginRun(vendor, opts));
  const statusOf = deps.statusOf || (async (vendor, opts) => {
    const r = await (vendor === 'codex' ? codexStatus(opts) : claudeStatus(opts));
    return { email: r.ok ? (r.email || r.account || '') : '', org: r.org || '' };
  });
  const mkdir = deps.mkdir || ((p, o) => mkdirSync(p, o));
  const rm = deps.rm || ((p) => rmSync(p, { recursive: true, force: true }));
  const chmod = deps.chmod || ((p, m) => chmodSync(p, m));
  const exists = deps.exists || existsSync;
  const idGen = deps.idGen || newId;
  const busy = deps.busy || { current: null };

  let active = null;
  let last = null;

  const safeDir = (vendor, id) => {
    if (!MANAGED_VENDORS.has(vendor)) throw new Error('unknown vendor ' + vendor);
    if (!MANAGED_ID_RE.test(id)) throw new Error('invalid account id');
    const base = resolve(root, vendor);
    const dir = resolve(base, id);
    if (!dir.startsWith(base)) throw new Error('invalid account id');
    return dir;
  };

  const envFor = (vendor, dir) => (vendor === 'claude' ? { CLAUDE_CONFIG_DIR: dir } : { CODEX_HOME: dir });

  const pub = (f) => ({
    phase: f.phase, vendor: f.vendor, revision: f.revision,
    ...(f.email ? { email: f.email } : {}),
    ...(f.org ? { org: f.org } : {}),
    ...(f.accountId ? { accountId: f.accountId } : {}),
    ...(f.error ? { error: f.error } : {}),
  });

  const bump = (f, patch) => {
    if (SETTLED.has(f.phase)) return;
    Object.assign(f, patch);
    f.revision += 1;
    for (const fn of f.listeners) fn();
  };

  const end = (f) => { f.ended.abort(); };

  return {
    start(body, cfg, saveCfg) {
      if (platform === 'win32') throw new Error(WIN_LOGIN_MSG);
      const vendor = String((body && body.vendor) || '');
      if (!MANAGED_VENDORS.has(vendor)) throw new Error('unknown vendor ' + vendor);
      if (busy.current || (active && !SETTLED.has(active.phase) && !active.stop)) throw new Error(ALREADY_RUNNING);

      let accountId = body.accountId != null && body.accountId !== '' ? String(body.accountId) : null;
      let isNew = false;
      if (accountId) {
        if (!MANAGED_ID_RE.test(accountId)) throw new Error('invalid account id');
        const slice = managedSlice(cfg, vendor);
        if (!slice.rows.some(r => r.id === accountId)) throw new Error('unknown account');
      } else {
        accountId = idGen();
        isNew = true;
      }
      const dir = safeDir(vendor, accountId);
      if (isNew) ensureDir(mkdir, chmod, dir);

      const flow = {
        vendor, accountId, isNew, dir, phase: 'starting', revision: 1,
        email: undefined, org: undefined, error: undefined,
        listeners: new Set(), stop: null, ended: new AbortController(),
      };
      active = flow;
      last = flow;
      busy.current = 'managed';
      flow.done = (async () => {
        try {
          bump(flow, { phase: 'waiting' });
          const result = await loginRun(vendor, { signal: flow.ended.signal, env: envFor(vendor, dir) });
          let email = (result && result.email) || '';
          let org = (result && result.org) || '';
          if (!email || !org) {
            try {
              const st = await statusOf(vendor, { env: envFor(vendor, dir) });
              if (!email) email = st.email || '';
              if (!org) org = st.org || '';
            } catch { /* keep login result */ }
          }
          bump(flow, { phase: 'signedIn', email, org, error: undefined });
          const slice = managedSlice(typeof saveCfg.peek === 'function' ? saveCfg.peek() : cfg, vendor);
          const row = {
            id: accountId,
            label: email || accountId,
            email: email || '',
            org: org || '',
            addedAt: (slice.rows.find(r => r.id === accountId) || {}).addedAt || new Date().toISOString(),
          };
          const rows = slice.rows.some(r => r.id === accountId)
            ? slice.rows.map(r => (r.id === accountId ? { ...r, ...row } : r))
            : [...slice.rows, row];
          const next = withManaged(typeof saveCfg.peek === 'function' ? saveCfg.peek() : cfg, vendor, { activeId: slice.activeId, rows });
          saveCfg(next);
        } catch (e) {
          const msg = String((e && e.message) || e).trim().slice(0, MAX_ERR);
          bump(flow, flow.stop === 'cancelled'
            ? { phase: 'cancelled', error: undefined }
            : { phase: 'failed', error: msg });
          if (flow.isNew && flow.stop !== 'cancelled') {
            try { if (exists(dir)) rm(dir); } catch { /* leave dir */ }
          }
        } finally {
          end(flow);
          if (busy.current === 'managed') busy.current = null;
          if (active === flow) active = null;
        }
      })();
      return pub(flow);
    },

    async wait(afterRevision = 0) {
      const flow = active || (last && SETTLED.has(last.phase) ? last : null);
      if (!flow) return { phase: 'cancelled', error: 'This sign-in is no longer active in this client.', revision: 0 };
      if (flow.revision > afterRevision || SETTLED.has(flow.phase)) return pub(flow);
      await new Promise((resolve) => {
        const done = () => { clearTimeout(t); flow.listeners.delete(done); resolve(); };
        const t = setTimeout(done, WAIT_MS);
        flow.listeners.add(done);
      });
      return pub(flow);
    },

    async cancel() {
      const flow = active;
      if (!flow) return { phase: 'cancelled', revision: 0 };
      if (!SETTLED.has(flow.phase)) {
        flow.stop = 'cancelled';
        end(flow);
        await Promise.race([flow.done, new Promise(r => setTimeout(r, CANCEL_WAIT_MS))]);
      }
      return pub(flow);
    },

    select(body, cfg) {
      const vendor = String((body && body.vendor) || '');
      if (!MANAGED_VENDORS.has(vendor)) throw new Error('unknown vendor ' + vendor);
      let accountId = body.accountId == null || body.accountId === '' || body.accountId === 'system' ? null : String(body.accountId);
      if (accountId && !MANAGED_ID_RE.test(accountId)) throw new Error('invalid account id');
      const slice = managedSlice(cfg, vendor);
      if (accountId && !slice.rows.some(r => r.id === accountId)) throw new Error('unknown account');
      return withManaged(cfg, vendor, { activeId: accountId, rows: slice.rows });
    },

    remove(body, cfg) {
      const vendor = String((body && body.vendor) || '');
      if (!MANAGED_VENDORS.has(vendor)) throw new Error('unknown vendor ' + vendor);
      const accountId = String((body && body.accountId) || '');
      if (!MANAGED_ID_RE.test(accountId)) throw new Error('invalid account id');
      const dir = safeDir(vendor, accountId);
      if (exists(dir)) rm(dir);
      const slice = managedSlice(cfg, vendor);
      const rows = slice.rows.filter(r => r.id !== accountId);
      const activeId = slice.activeId === accountId ? null : slice.activeId;
      return withManaged(cfg, vendor, { activeId, rows });
    },

    isBusy() { return !!(busy.current || (active && !SETTLED.has(active.phase) && !active.stop)); },
  };
}

/** Handle /api/model-setup/accounts/managed/* ; returns true if handled. */
export async function handleManagedRequest(req, res, { url, body, cfg, saveSetup, loadCfg, send, isOwner, managed }) {
  const path = url.pathname;
  if (!path.startsWith('/api/model-setup/accounts/managed/')) return false;
  if (!isOwner(req)) return send(403, { error: 'Sign-in accounts answer only on this computer.' }), true;
  const action = path.slice('/api/model-setup/accounts/managed/'.length).replace(/\/$/, '');
  if (!['start', 'status', 'cancel', 'select', 'remove'].includes(action)) return send(404, { error: 'not found' }), true;
  if (req.method !== 'POST') return send(404, { error: 'not found' }), true;
  try {
    if (action === 'start') {
      try {
        const saveCfg = (next) => saveSetup(next);
        saveCfg.peek = () => (typeof loadCfg === 'function' ? loadCfg() : cfg);
        return send(200, managed.start(body || {}, cfg, saveCfg)), true;
      } catch (e) { return send(400, { error: e.message }), true; }
    }
    if (action === 'status') return send(200, await managed.wait(Number((body || {}).afterRevision) || 0)), true;
    if (action === 'cancel') return send(200, await managed.cancel()), true;
    if (action === 'select') {
      let next;
      try { next = managed.select(body || {}, cfg); } catch (e) { return send(400, { error: e.message }), true; }
      saveSetup(next);
      const slice = managedSlice(next, String((body || {}).vendor || ''));
      return send(200, { ok: true, activeId: slice.activeId || 'system', rows: slice.rows }), true;
    }
    if (action === 'remove') {
      let next;
      try { next = managed.remove(body || {}, cfg); } catch (e) { return send(400, { error: e.message }), true; }
      saveSetup(next);
      return send(200, { ok: true, phase: 'removed' }), true;
    }
  } catch (e) {
    return send(502, { error: e.message }), true;
  }
  return send(404, { error: 'not found' }), true;
}
