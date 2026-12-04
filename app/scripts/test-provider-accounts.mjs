// Sign-in accounts (Orca Phase A): /api/model-setup/accounts/* with injected bins/HOME. From app/: node scripts/test-provider-accounts.mjs
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as MS from '../modelsetup.mjs';
import { ACCOUNT_IDS, parseOpencodeAuthList, parseCursorStatus, MINIMAX_ENDPOINTS } from '../providerAccounts.mjs';

let fail = 0;
const check = (c, m, d) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || d == null ? '' : ' :: ' + d)); if (!c) fail++; };
const LOCAL = { remoteAddress: '127.0.0.1' };
const SECRET = 'sk-live-SECRET_TOKEN_ABCDEF';

const OPENCODE_LIST = `
Credentials
  anthropic    oauth
  openai       api
`;

const OPENCODE_REAL = '\x1b[0m\n\u250c  Credentials \x1b[90m~/.local/share/opencode/auth.json\n\u2502\n\u25cf  OpenCode Go \x1b[90mapi\n\u2502\n\u2514  1 credentials\n';

function makeFs(home) {
  const files = new Map();
  return {
    home,
    exists: (p) => files.has(p) || existsSync(p),
    read: (p) => (files.has(p) ? files.get(p) : readFileSync(p, 'utf8')),
    write: (p, t) => { files.set(p, t); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, t); },
    set: (rel, t) => { const p = join(home, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, t); files.set(p, t); return p; },
  };
}

function fakeBins({ opencodeOut = OPENCODE_LIST, opencodeCode = 0, cursorOut = 'Logged in as a@cursor.test\n', cursorCode = 0, agyOk = true, which = null } = {}) {
  const bins = which || { opencode: '/bin/opencode', devin: '/bin/devin', agy: '/bin/agy', 'cursor-agent': '/bin/cursor-agent' };
  return {
    which: (bin) => bins[bin] || null,
    run: async (bin, args) => {
      if (bin === 'opencode' && args[0] === 'auth' && args[1] === 'list') return { code: opencodeCode, out: opencodeOut, err: '' };
      if (bin === 'devin' && args[0] === 'auth' && args[1] === 'status') return { code: 0, out: 'Signed in as d@devin.test\n', err: '' };
      if (bin === 'agy') return { code: agyOk ? 0 : 1, out: agyOk ? 'agy ready\n' : '', err: agyOk ? '' : 'not signed in' };
      if (bin === 'cursor-agent' && args[0] === 'status') return { code: cursorCode, out: cursorOut, err: '' };
      return { code: 127, out: '', err: 'not found' };
    },
  };
}

async function withServer(opts, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'airl-acct-'));
  const file = join(dir, 'model-setup.local.json');
  writeFileSync(file, '{}');
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  const fsx = makeFs(home);
  const bins = fakeBins(opts.bins || {});
  const login = {
    async account(provider) {
      if (provider === 'claude') return { email: opts.claudeEmail || 'a@claude.test' };
      if (provider === 'codex') return { email: opts.codexEmail || 'b@codex.test' };
      return { email: null };
    },
  };
  const mw = MS.modelSetupMiddleware(file, globalThis.fetch, undefined, {
    lookup: async () => [{ address: '203.0.113.10', family: 4 }],
    platform: 'linux',
    loginAccount: login.account.bind(login),
    accountsDeps: {
      home,
      which: bins.which,
      run: bins.run,
      exists: (p) => fsx.exists(p),
      pathJoin: join,
    },
  });
  const call = (method, url, body, headers = {}, socket = LOCAL) => new Promise((resolve) => {
    const chunks = body !== undefined && body !== null ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : [];
    const req = { method, url, headers: { host: '127.0.0.1:33033', ...headers }, socket, on(ev, fn2) { if (ev === 'data') chunks.forEach(fn2); if (ev === 'end') setTimeout(fn2, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });
  await fn({ call, file, home, fsx });
}

{
  const rows = parseOpencodeAuthList(OPENCODE_LIST);
  check(rows.length === 2 && rows[0].provider === 'anthropic' && rows[0].type === 'oauth', 'parse: opencode auth list credentials', JSON.stringify(rows));
  const real = parseOpencodeAuthList(OPENCODE_REAL);
  check(real.length === 1 && real[0].provider === 'OpenCode Go' && real[0].type === 'api', 'parse: real opencode auth list (box, colour codes, spaced name)', JSON.stringify(real));
  check(parseCursorStatus('Logged in as me@x.com\n').email === 'me@x.com', 'parse: cursor-agent status email');
  check(parseCursorStatus('Not logged in').email == null, 'parse: cursor not signed in');
  check(ACCOUNT_IDS.length === 11, 'table: 11 account ids', ACCOUNT_IDS.join(','));
  check(MINIMAX_ENDPOINTS.includes('https://platform.minimax.io') && MINIMAX_ENDPOINTS.includes('https://platform.minimaxi.com'), 'minimax allow-list');
}

await withServer({}, async ({ call }) => {
  { const TS = { remoteAddress: '100.108.253.30' }, OUT = { remoteAddress: '100.63.0.5' }, PUB = { remoteAddress: '8.8.8.8' };
    delete process.env.SOLV_ACCOUNTS_TAILNET;
    let r = await call('GET', '/api/model-setup/accounts', null, {}, TS);
    check(r.status === 403, 'tailnet: refused while SOLV_ACCOUNTS_TAILNET is off', String(r.status));
    process.env.SOLV_ACCOUNTS_TAILNET = '1';
    r = await call('GET', '/api/model-setup/accounts', null, {}, TS);
    check(r.status === 200, 'tailnet: a Tailscale address is allowed when the flag is on', String(r.status));
    r = await call('GET', '/api/model-setup/accounts', null, {}, OUT);
    check(r.status === 403, 'tailnet: 100.63.x (outside 100.64/10) stays refused', String(r.status));
    r = await call('GET', '/api/model-setup/accounts', null, {}, PUB);
    check(r.status === 403, 'tailnet: a public address stays refused', String(r.status));
    delete process.env.SOLV_ACCOUNTS_TAILNET; }
  let r = await call('GET', '/api/model-setup/accounts', null, { 'sec-fetch-site': 'cross-site' });
  check(r.status === 403 && r.json.error === 'cross-site', 'list: cross-site → 403');

  r = await call('GET', '/api/model-setup/accounts', null, {}, { remoteAddress: '172.18.0.3' });
  check(r.status === 403 && /this computer/i.test(r.json.error || ''), 'list: non-loopback → 403');

  r = await call('GET', '/api/model-setup/accounts/nope');
  check(r.status === 400 && /unknown/i.test(r.json.error || ''), 'get: unknown id → 400');

  r = await call('GET', '/api/model-setup/accounts');
  check(r.status === 200 && Array.isArray(r.json.accounts) && r.json.accounts.length === 11, 'list: 11 sections', String((r.json.accounts || []).length));
  const ids = (r.json.accounts || []).map(a => a.id);
  check(ids.join(',') === ACCOUNT_IDS.join(','), 'list: Orca order', ids.join(','));
  check(!/SECRET_|apiKey|sk-live|cookie=|auth=/i.test(r.raw) || !/sk-live-SECRET/i.test(r.raw), 'list: no secret values', r.raw.slice(0, 200));
});

await withServer({}, async ({ call }) => {
  const r = await call('GET', '/api/model-setup/accounts/opencode');
  check(r.status === 200 && r.json.id === 'opencode', 'opencode: 200');
  check(r.json.command === 'opencode auth login', 'opencode: command text', r.json.command);
  check(Array.isArray(r.json.rows) && r.json.rows.some(x => x.id === 'system' && x.active), 'opencode: System default Active');
  check(r.json.rows.some(x => x.provider === 'anthropic'), 'opencode: parsed credential row');
  check(r.json.installed === true, 'opencode: installed');
});

await withServer({ bins: { which: { opencode: null, devin: null, agy: null, 'cursor-agent': null } } }, async ({ call }) => {
  let r = await call('GET', '/api/model-setup/accounts/opencode');
  check(r.status === 200 && r.json.installed === false && /not installed/i.test(r.json.status || r.json.detail || ''), 'opencode: not installed message');
  r = await call('GET', '/api/model-setup/accounts/devin');
  check(r.status === 200 && /not installed/i.test(r.json.status || r.json.detail || ''), 'devin: not installed message', r.json.status || r.json.detail);
});

await withServer({}, async ({ call }) => {
  const r = await call('GET', '/api/model-setup/accounts/devin');
  check(r.status === 200 && r.json.command === 'devin auth login --force-manual-token-flow', 'devin: command');
  check(/d@devin\.test|signed/i.test(r.json.status || ''), 'devin: status from bin', r.json.status);
});

await withServer({}, async ({ call }) => {
  const r = await call('GET', '/api/model-setup/accounts/claude');
  check(r.status === 200 && r.json.email === 'a@claude.test', 'claude: email from status');
  check(typeof r.json.usagePolling === 'boolean', 'claude: usagePolling flag');
  check(['ask', 'restart', 'keep'].includes(r.json.switchSessions), 'claude: switchSessions');
});

await withServer({}, async ({ call, file }) => {
  let r = await call('PUT', '/api/model-setup/accounts/claude', { usagePolling: false, switchSessions: 'restart' });
  check(r.status === 200 && r.json.usagePolling === false && r.json.switchSessions === 'restart', 'claude: persist polling + switch');
  const disk = JSON.parse(readFileSync(file, 'utf8'));
  check(disk.accounts && disk.accounts.claudeUsagePolling === false && disk.accounts.claudeSwitchSessions === 'restart', 'claude: on disk');
});

await withServer({}, async ({ call }) => {
  const r = await call('GET', '/api/model-setup/accounts/codex');
  check(r.status === 200 && r.json.email === 'b@codex.test', 'codex: email');
  check(/system default/i.test(r.json.empty || r.json.status || '') || r.json.email, 'codex: status or empty text');
});

await withServer({}, async ({ call, fsx, home }) => {
  let r = await call('GET', '/api/model-setup/accounts/gemini-cli');
  check(r.status === 200 && r.json.oauthCredsPresent === false, 'gemini: no oauth file');
  check(!('oauthCreds' in r.json) && !('contents' in r.json) && !('creds' in r.json), 'gemini: never returns file contents');
  fsx.set('.gemini/oauth_creds.json', '{"access_token":"SECRET_GEMINI"}');
  r = await call('POST', '/api/model-setup/accounts/gemini-cli/refresh', {});
  check(r.status === 200 && r.json.oauthCredsPresent === true, 'gemini: file present after refresh');
  check(!/SECRET_GEMINI/.test(r.raw), 'gemini: contents never leaked', r.raw);
  r = await call('PUT', '/api/model-setup/accounts/gemini-cli', { geminiCliOAuthEnabled: true });
  check(r.status === 200 && r.json.geminiCliOAuthEnabled === true, 'gemini: switch persisted');
  void home;
});

await withServer({}, async ({ call }) => {
  let r = await call('GET', '/api/model-setup/accounts/antigravity');
  check(r.status === 200 && r.json.installed === true, 'agy: installed');
  r = await call('POST', '/api/model-setup/accounts/antigravity/save', {});
  check(r.status === 200 && /didn't report an email|not saved/i.test(r.json.label || r.json.status || ''), 'agy: save without email', JSON.stringify(r.json));
});

await withServer({}, async ({ call, file }) => {
  let r = await call('PUT', '/api/model-setup/accounts/opencode-go', { apiKey: SECRET, cookie: 'auth=SECRET_COOKIE; __Host-console_session=x', workspaceId: 'wrk_1' });
  check(r.status === 200 && r.json.keySet === true && r.json.keyHint && !/SECRET/.test(r.json.keyHint), 'opencode-go: keySet + hint', JSON.stringify(r.json));
  check(r.json.cookieSet === true && r.json.workspaceId === 'wrk_1', 'opencode-go: cookieSet + workspace');
  check(!/SECRET_TOKEN|SECRET_COOKIE/.test(r.raw), 'opencode-go: response never leaks secrets');
  const disk = JSON.parse(readFileSync(file, 'utf8'));
  check(disk.accounts?.opencodeGo?.apiKey === SECRET, 'opencode-go: key stored server-side');
  r = await call('PUT', '/api/model-setup/accounts/opencode-go', { clear: ['apiKey', 'cookie', 'workspaceId'] });
  check(r.status === 200 && r.json.keySet === false && r.json.cookieSet === false && !r.json.workspaceId, 'opencode-go: clear fields');
});

await withServer({}, async ({ call }) => {
  let r = await call('PUT', '/api/model-setup/accounts/minimax', { endpoint: 'https://evil.example' });
  check(r.status === 400 && /endpoint|allow/i.test(r.json.error || ''), 'minimax: bad endpoint → 400', r.json.error);
  r = await call('PUT', '/api/model-setup/accounts/minimax', {
    endpoint: 'https://platform.minimax.io', cookie: 'SESSION=SECRET_MM', apiKey: SECRET, groupId: 'g1', usageModels: 'general',
  });
  check(r.status === 200 && r.json.credentialsSet === true && r.json.keySet === true && !/SECRET/.test(r.raw), 'minimax: save credentials write-only');
  check(r.json.endpoint === 'https://platform.minimax.io', 'minimax: endpoint kept');
  r = await call('PUT', '/api/model-setup/accounts/minimax', { clear: ['apiKey'] });
  check(r.status === 200 && r.json.keySet === false, 'minimax: forget key');
});

await withServer({}, async ({ call, fsx }) => {
  let r = await call('GET', '/api/model-setup/accounts/grok');
  check(r.status === 200 && r.json.signedIn === false, 'grok: absent auth.json → not signed in');
  check(!('auth' in r.json), 'grok: no contents field');
  fsx.set('.grok/auth.json', '{"token":"SECRET_GROK"}');
  r = await call('POST', '/api/model-setup/accounts/grok/refresh', {});
  check(r.status === 200 && r.json.signedIn === true, 'grok: present → signed in');
  check(!/SECRET_GROK/.test(r.raw), 'grok: never leaks auth.json');
});

await withServer({}, async ({ call }) => {
  let r = await call('GET', '/api/model-setup/accounts/cursor');
  check(r.status === 200 && r.json.signedIn === true && r.json.email === 'a@cursor.test', 'cursor: signed in email');
  check(!('usage' in r.json) || r.json.usage == null, 'cursor: no fake usage bars');
});

await withServer({ bins: { cursorOut: 'Not logged in\n', cursorCode: 1, which: { opencode: '/bin/opencode', devin: '/bin/devin', agy: '/bin/agy', 'cursor-agent': '/bin/cursor-agent' } } }, async ({ call }) => {
  const r = await call('GET', '/api/model-setup/accounts/cursor');
  check(r.status === 200 && r.json.signedIn === false, 'cursor: not signed in');
});

await withServer({}, async ({ call, file }) => {
  let r = await call('PUT', '/api/model-setup/accounts/glm', { site: 'bigmodel', apiKey: SECRET });
  check(r.status === 200 && r.json.keySet === true && r.json.site === 'bigmodel' && !/SECRET/.test(r.raw), 'glm: save key write-only');
  check(/API key saved|hint/i.test(r.json.status || '') || r.json.keyHint, 'glm: status mentions saved');
  const disk = JSON.parse(readFileSync(file, 'utf8'));
  check(disk.accounts?.glm?.apiKey === SECRET, 'glm: key on disk');
  r = await call('PUT', '/api/model-setup/accounts/glm', { site: 'nope' });
  check(r.status === 400, 'glm: bad site → 400');
});

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
