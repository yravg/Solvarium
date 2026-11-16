// Sign-in accounts (Orca Phase A): /api/model-setup/accounts/* — loopback, write-only secrets.
import { existsSync, accessSync, constants as fsConstants } from 'node:fs';
import { delimiter, join } from 'node:path';
import { homedir } from 'node:os';
import { keyHint } from './src/agent/models.js';
import { runBin } from './claudeCli.mjs';
import { managedSlice, handleManagedRequest } from './managedAccounts.mjs';

export const ACCOUNT_IDS = [
  'opencode', 'devin', 'claude', 'codex', 'gemini-cli', 'antigravity',
  'opencode-go', 'minimax', 'grok', 'cursor', 'glm',
];

export const MINIMAX_ENDPOINTS = Object.freeze([
  'https://platform.minimax.io',
  'https://platform.minimaxi.com',
]);
export const GLM_SITES = Object.freeze(['zai', 'bigmodel']);
export const CLAUDE_SWITCH = Object.freeze(['ask', 'restart', 'keep']);

const known = (id) => ACCOUNT_IDS.includes(id);

export function parseOpencodeAuthList(text) {
  const clean = String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
  const rows = [];
  for (const line of clean.split(/\r?\n/)) { // the real CLI draws "●  OpenCode Go api" inside a box, with colour codes
    const b = line.match(/^\s*[●•]\s+(.+?)\s+(\S+)\s*$/);
    if (b) rows.push({ provider: b[1], type: b[2] });
  }
  if (rows.length) return rows;
  let inCreds = false;
  for (const line of clean.split(/\r?\n/)) {
    if (/^\s*Credentials\s*$/i.test(line)) { inCreds = true; continue; }
    if (!inCreds) continue;
    if (!line.trim()) { if (rows.length) break; continue; }
    const m = line.trim().match(/^(\S+)\s+(\S+)\s*$/);
    if (m) rows.push({ provider: m[1], type: m[2] });
  }
  return rows;
}

export function parseCursorStatus(text) {
  const m = String(text || '').match(/Logged in as\s+(\S+)/i);
  return m ? { email: m[1].replace(/[.,;]+$/, '') } : { email: null };
}

function whichBin(bin, env = process.env, isFile = (f) => { try { accessSync(f, fsConstants.X_OK); return true; } catch { try { return existsSync(f); } catch { return false; } } }) {
  const dirs = String(env.PATH || '').split(delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['', ...String(env.PATHEXT || '.EXE;.CMD;.BAT').toLowerCase().split(';').filter(Boolean)] : [''];
  for (const d of dirs) for (const e of exts) { const p = join(d, bin + e); if (isFile(p)) return p; }
  return null;
}

function accountsCfg(cfg) {
  return cfg.accounts && typeof cfg.accounts === 'object' ? cfg.accounts : {};
}

function pubSecret(v) {
  return { keySet: !!v, keyHint: keyHint(v || '') };
}

function defaultAccounts() {
  return {
    geminiCliOAuthEnabled: false,
    claudeUsagePolling: true,
    claudeSwitchSessions: 'ask',
    antigravity: { label: '', savedAt: null },
    opencodeGo: { apiKey: '', cookie: '', workspaceId: '' },
    minimax: { endpoint: MINIMAX_ENDPOINTS[0], cookie: '', apiKey: '', groupId: '', usageModels: 'general' },
    glm: { site: 'zai', apiKey: '' },
    managed: { claude: { activeId: null, rows: [] }, codex: { activeId: null, rows: [] } },
  };
}

export function mergeAccounts(raw) {
  const d = defaultAccounts();
  const a = raw && typeof raw === 'object' ? raw : {};
  const dm = d.managed, am = (a.managed && typeof a.managed === 'object') ? a.managed : {};
  return {
    ...d,
    ...a,
    antigravity: { ...d.antigravity, ...(a.antigravity || {}) },
    opencodeGo: { ...d.opencodeGo, ...(a.opencodeGo || {}) },
    minimax: { ...d.minimax, ...(a.minimax || {}) },
    glm: { ...d.glm, ...(a.glm || {}) },
    managed: {
      claude: { ...dm.claude, ...(am.claude || {}), rows: Array.isArray((am.claude || {}).rows) ? am.claude.rows : (dm.claude.rows || []) },
      codex: { ...dm.codex, ...(am.codex || {}), rows: Array.isArray((am.codex || {}).rows) ? am.codex.rows : (dm.codex.rows || []) },
    },
  };
}

/** Build injectable account handlers. deps: { home, which, run, exists, pathJoin, loginAccount }. */
export function createProviderAccounts(deps = {}) {
  const home = deps.home || homedir();
  const pathJoin = deps.pathJoin || join;
  const exists = deps.exists || ((p) => existsSync(p));
  const which = deps.which || ((bin) => whichBin(bin));
  const run = deps.run || (async (bin, args) => {
    try { return await runBin(bin, args, '', { timeout: 15000 }); }
    catch (e) { return { code: e.code === 'ENOENT' ? 127 : 1, out: '', err: String(e.message || e) }; }
  });
  const loginAccount = deps.loginAccount || (async () => ({ email: null }));

  async function statusOpencode() {
    const bin = which('opencode');
    const command = 'opencode auth login';
    if (!bin) return { id: 'opencode', installed: false, command, status: 'OpenCode is not installed on this computer', rows: [{ id: 'system', label: 'System default', active: true }] };
    const r = await run('opencode', ['auth', 'list']);
    const creds = parseOpencodeAuthList(r.out || '');
    const rows = [{ id: 'system', label: 'System default', active: true }, ...creds.map((c, i) => ({ id: 'cred-' + i, provider: c.provider, type: c.type, label: c.provider + ' · ' + c.type }))];
    return { id: 'opencode', installed: true, command, status: creds.length ? creds.length + ' credential(s)' : 'No credentials listed', rows };
  }

  async function statusDevin() {
    const bin = which('devin');
    const command = 'devin auth login --force-manual-token-flow';
    if (!bin) return { id: 'devin', installed: false, command, status: 'Devin is not installed on this computer', rows: [{ id: 'system', label: 'System default', active: true }] };
    const r = await run('devin', ['auth', 'status']);
    const status = String(r.out || r.err || '').trim() || (r.code === 0 ? 'Signed in' : 'Not signed in');
    return { id: 'devin', installed: true, command, status, rows: [{ id: 'system', label: 'System default', active: true }] };
  }

  async function statusClaude(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    let email = '';
    try { email = (await loginAccount('claude')).email || ''; } catch { /* none */ }
    const claudeLogin = (cfg.providers || {})['claude-login'] || {};
    if (!email) email = claudeLogin.email || '';
    const slice = managedSlice(cfg, 'claude');
    const activeId = slice.activeId || 'system';
    const rows = [
      { id: 'system', label: 'System default', email: email || null, active: activeId === 'system', host: 'host' },
      ...slice.rows.map(r => ({
        id: r.id, label: r.label || r.email || r.id, email: r.email || null, org: r.org || '',
        addedAt: r.addedAt || null, host: 'host', active: activeId === r.id,
      })),
    ];
    return {
      id: 'claude',
      email: email || null,
      status: email ? 'System default · ' + email : 'Use your current Claude login.',
      usagePolling: a.claudeUsagePolling !== false,
      switchSessions: CLAUDE_SWITCH.includes(a.claudeSwitchSessions) ? a.claudeSwitchSessions : 'ask',
      multiAccount: true,
      activeId,
      rows,
    };
  }

  async function statusCodex(cfg) {
    let email = '';
    try { email = (await loginAccount('codex')).email || ''; } catch { /* none */ }
    const row = (cfg.providers || {})['codex-login'] || {};
    if (!email) email = row.email || '';
    const empty = 'No managed Codex accounts. Solvarium will use this environment\'s system default Codex login until you add one here.';
    const slice = managedSlice(cfg, 'codex');
    const activeId = slice.activeId || 'system';
    const rows = [
      { id: 'system', label: 'System default', email: email || null, active: activeId === 'system', host: 'host' },
      ...slice.rows.map(r => ({
        id: r.id, label: r.label || r.email || r.id, email: r.email || null, org: r.org || '',
        addedAt: r.addedAt || null, host: 'host', active: activeId === r.id,
      })),
    ];
    return {
      id: 'codex',
      email: email || null,
      status: email ? 'System default · ' + email : empty,
      empty: slice.rows.length ? '' : empty,
      multiAccount: true,
      activeId,
      rows,
      storeOnly: true,
    };
  }

  async function statusGemini(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    const path = pathJoin(home, '.gemini', 'oauth_creds.json');
    return {
      id: 'gemini-cli',
      geminiCliOAuthEnabled: !!a.geminiCliOAuthEnabled,
      oauthCredsPresent: exists(path),
      status: exists(path) ? 'OAuth credentials file present on this host' : 'No ~/.gemini/oauth_creds.json on this host',
    };
  }

  async function statusAntigravity(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    const bin = which('agy');
    const saved = a.antigravity || {};
    return {
      id: 'antigravity',
      installed: !!bin,
      status: bin
        ? (saved.label || 'No native agy account is signed in. Save current account after signing in.')
        : 'agy is not installed on this computer',
      label: saved.label || '',
      savedAt: saved.savedAt || null,
      instruction: 'Start agy on this host and complete its browser sign-in, then save the current account. To add a different account, use /logout in agy and sign in again.',
    };
  }

  async function statusOpencodeGo(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    const g = a.opencodeGo || {};
    return {
      id: 'opencode-go',
      ...pubSecret(g.apiKey),
      cookieSet: !!g.cookie,
      workspaceId: g.workspaceId || '',
      status: g.apiKey || g.cookie ? 'Credentials saved · Usage readout is not available yet' : 'Credentials not set · Usage readout is not available yet',
    };
  }

  async function statusMinimax(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    const m = a.minimax || {};
    const endpoint = MINIMAX_ENDPOINTS.includes(m.endpoint) ? m.endpoint : MINIMAX_ENDPOINTS[0];
    const credentialsSet = !!(m.cookie || m.apiKey);
    return {
      id: 'minimax',
      endpoint,
      cookieSet: !!m.cookie,
      ...pubSecret(m.apiKey),
      groupId: m.groupId || '',
      usageModels: m.usageModels || 'general',
      credentialsSet,
      status: credentialsSet ? 'Credentials saved' : 'Credentials not set',
      consoleUrl: endpoint,
    };
  }

  async function statusGrok() {
    const path = pathJoin(home, '.grok', 'auth.json');
    const signedIn = exists(path);
    return {
      id: 'grok',
      signedIn,
      status: signedIn
        ? 'Signed in. Solvarium reads the Grok CLI session stored on disk.'
        : 'Not signed in to Grok CLI — In a terminal, run grok login, then click Refresh usage here.',
      docsUrl: 'https://docs.x.ai',
    };
  }

  async function statusCursor() {
    const bin = which('cursor-agent');
    if (!bin) {
      return {
        id: 'cursor',
        signedIn: false,
        email: null,
        status: 'No Cursor sign-in found on this computer — Sign in with Cursor IDE, or run cursor-agent login in a terminal, then click Refresh usage here.',
        dashboardUrl: 'https://cursor.com/dashboard',
      };
    }
    const r = await run('cursor-agent', ['status']);
    const { email } = parseCursorStatus(r.out || '');
    const signedIn = !!email;
    return {
      id: 'cursor',
      signedIn,
      email,
      status: signedIn
        ? 'Signed in as ' + email + '. Solvarium reads the session stored in Cursor CLI auth.'
        : 'No Cursor sign-in found on this computer — Sign in with Cursor IDE, or run cursor-agent login in a terminal, then click Refresh usage here.',
      dashboardUrl: 'https://cursor.com/dashboard',
    };
  }

  async function statusGlm(cfg) {
    const a = mergeAccounts(accountsCfg(cfg));
    const g = a.glm || {};
    const site = GLM_SITES.includes(g.site) ? g.site : 'zai';
    const hint = keyHint(g.apiKey || '');
    return {
      id: 'glm',
      site,
      ...pubSecret(g.apiKey),
      status: g.apiKey ? 'API key saved · ' + (hint || '••••') : 'No GLM Coding Plan linked',
      getKeyUrl: site === 'bigmodel' ? 'https://bigmodel.cn' : 'https://z.ai',
    };
  }

  const readers = {
    opencode: statusOpencode,
    devin: statusDevin,
    claude: statusClaude,
    codex: statusCodex,
    'gemini-cli': statusGemini,
    antigravity: statusAntigravity,
    'opencode-go': statusOpencodeGo,
    minimax: statusMinimax,
    grok: statusGrok,
    cursor: statusCursor,
    glm: statusGlm,
  };

  async function getOne(id, cfg) {
    if (!known(id)) throw new Error('unknown account ' + id);
    return readers[id](cfg);
  }

  async function list(cfg) {
    const out = [];
    for (const id of ACCOUNT_IDS) out.push(await getOne(id, cfg));
    return { accounts: out };
  }

  function applyClear(obj, fields) {
    const o = { ...obj };
    for (const f of fields || []) if (f in o) o[f] = '';
    return o;
  }

  async function put(id, cfg, body) {
    if (!known(id)) throw new Error('unknown account ' + id);
    const next = { ...cfg, accounts: mergeAccounts(accountsCfg(cfg)) };
    const a = next.accounts;
    const clear = Array.isArray(body.clear) ? body.clear : [];

    if (id === 'claude') {
      if (typeof body.usagePolling === 'boolean') a.claudeUsagePolling = body.usagePolling;
      if (typeof body.switchSessions === 'string') {
        if (!CLAUDE_SWITCH.includes(body.switchSessions)) throw new Error('switchSessions must be ask, restart or keep');
        a.claudeSwitchSessions = body.switchSessions;
      }
    } else if (id === 'gemini-cli') {
      if (typeof body.geminiCliOAuthEnabled === 'boolean') a.geminiCliOAuthEnabled = body.geminiCliOAuthEnabled;
    } else if (id === 'opencode-go') {
      let g = { ...a.opencodeGo };
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) g.apiKey = body.apiKey.trim();
      if (typeof body.cookie === 'string' && body.cookie.trim()) g.cookie = body.cookie.trim();
      if (typeof body.workspaceId === 'string') g.workspaceId = body.workspaceId.trim().slice(0, 200);
      g = applyClear(g, clear);
      a.opencodeGo = g;
    } else if (id === 'minimax') {
      let m = { ...a.minimax };
      if (typeof body.endpoint === 'string') {
        if (!MINIMAX_ENDPOINTS.includes(body.endpoint)) throw new Error('endpoint not on allow-list');
        m.endpoint = body.endpoint;
      }
      if (typeof body.cookie === 'string' && body.cookie.trim()) m.cookie = body.cookie.trim();
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) m.apiKey = body.apiKey.trim();
      if (typeof body.groupId === 'string') m.groupId = body.groupId.trim().slice(0, 200);
      if (typeof body.usageModels === 'string') m.usageModels = body.usageModels.trim().slice(0, 200) || 'general';
      m = applyClear(m, clear);
      a.minimax = m;
    } else if (id === 'glm') {
      let g = { ...a.glm };
      if (typeof body.site === 'string') {
        if (!GLM_SITES.includes(body.site)) throw new Error('unknown GLM site');
        g.site = body.site;
      }
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) g.apiKey = body.apiKey.trim();
      g = applyClear(g, clear);
      a.glm = g;
    } else if (id === 'antigravity' && body.label != null) {
      a.antigravity = { label: String(body.label).slice(0, 200), savedAt: body.savedAt || new Date().toISOString() };
    }
    next.accounts = a;
    return next;
  }

  async function saveAntigravity(cfg) {
    const next = { ...cfg, accounts: mergeAccounts(accountsCfg(cfg)) };
    const label = "agy didn't report an email · not saved";
    next.accounts.antigravity = { label, savedAt: new Date().toISOString() };
    return { cfg: next, result: { id: 'antigravity', label, status: label, savedAt: next.accounts.antigravity.savedAt, installed: !!which('agy') } };
  }

  return { getOne, list, put, saveAntigravity, known };
}

/** Handle /api/model-setup/accounts* ; returns true if handled. */
export async function handleAccountsRequest(req, res, { url, body, cfg, saveSetup, loadCfg, send, isLoopback, accounts, managed }) {
  const path = url.pathname;
  if (!path.startsWith('/api/model-setup/accounts')) return false;
  if (path.startsWith('/api/model-setup/accounts/managed/') && managed) {
    return handleManagedRequest(req, res, { url, body, cfg, saveSetup, loadCfg, send, isOwner: isLoopback, managed });
  }
  if (!isLoopback(req)) return send(403, { error: 'Sign-in accounts answer only on this computer.' }), true;
  const m = path.match(/^\/api\/model-setup\/accounts(?:\/([^/]+)(?:\/(refresh|save))?)?$/);
  if (!m) return send(404, { error: 'not found' }), true;
  const id = m[1] || null;
  const action = m[2] || null;
  try {
    if (!id && req.method === 'GET') return send(200, await accounts.list(cfg)), true;
    if (id && !accounts.known(id)) return send(400, { error: 'unknown account ' + id }), true;
    if (id && req.method === 'GET' && !action) return send(200, await accounts.getOne(id, cfg)), true;
    if (id && action === 'refresh' && req.method === 'POST') return send(200, await accounts.getOne(id, cfg)), true;
    if (id === 'antigravity' && action === 'save' && req.method === 'POST') {
      const { cfg: next, result } = await accounts.saveAntigravity(cfg);
      saveSetup(next);
      return send(200, result), true;
    }
    if (id && req.method === 'PUT') {
      let next;
      try { next = await accounts.put(id, cfg, body || {}); }
      catch (e) { return send(400, { error: e.message }), true; }
      saveSetup(next);
      return send(200, await accounts.getOne(id, next)), true;
    }
    return send(404, { error: 'not found' }), true;
  } catch (e) {
    return send(502, { error: e.message }), true;
  }
}
