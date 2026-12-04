// Provider CLI sign-in (Orca port): /api/model-setup/login/{start,status,cancel,remove}.
// Injected fake runners; responses must never contain tokens. From app/: node scripts/test-model-login.mjs
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as MS from '../modelsetup.mjs';
import * as ML from '../src/agent/models.js';
import { groupProviders, statusOf, loginVendorOf, LOGIN_VENDORS } from '../src/views/settings/model.js';

let fail = 0;
const check = (c, m, d) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || d == null ? '' : ' :: ' + d)); if (!c) fail++; };
const LOCAL = { remoteAddress: '127.0.0.1' };
const SETTLED = new Set(['signedIn', 'failed', 'cancelled']);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function fakeLogin({ hangMs = 0, fail = false, email = 'a@claude.test', token = 'SECRET_CLAUDE_TOKEN' } = {}) {
  const accounts = { claude: null, codex: null };
  return {
    accounts,
    async run(provider, { signal }) {
      if (hangMs) {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, hangMs);
          signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error(provider === 'claude' ? 'Claude sign-in was cancelled.' : 'Codex sign-in was cancelled.')); }, { once: true });
        });
      }
      if (signal.aborted) throw new Error(provider === 'claude' ? 'Claude sign-in was cancelled.' : 'Codex sign-in was cancelled.');
      if (fail) throw new Error(provider + ' login failed');
      accounts[provider] = { email: provider === 'codex' ? 'b@codex.test' : email, token };
      return { email: accounts[provider].email };
    },
    async account(provider) {
      const a = accounts[provider];
      return a ? { email: a.email } : { email: null };
    },
    async remove(provider) { accounts[provider] = null; },
  };
}

async function withServer(opts, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'airl-login-'));
  const file = join(dir, 'model-setup.local.json');
  writeFileSync(file, '{}');
  const login = opts.login || fakeLogin();
  const mw = MS.modelSetupMiddleware(file, globalThis.fetch, undefined, {
    lookup: async () => [{ address: '203.0.113.10', family: 4 }],
    platform: opts.platform || 'linux',
    loginRunner: login.run.bind(login),
    loginAccount: login.account.bind(login),
    loginRemove: login.remove.bind(login),
  });
  const call = (method, url, body, headers = {}, socket = LOCAL) => new Promise((resolve) => {
    const chunks = body !== undefined && body !== null ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : [];
    const req = { method, url, headers: { host: '127.0.0.1:33033', ...headers }, socket, on(ev, fn2) { if (ev === 'data') chunks.forEach(fn2); if (ev === 'end') setTimeout(fn2, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });
  await fn({ call, file, login });
}

{
  const CX = ML.presetById('codex-login');
  check(!!CX && CX.kind === 'codex-cli' && CX.local === true && !CX.needsKey, 'preset: codex-login is local CLI, no key');
  check(LOGIN_VENDORS.claude === 'claude' && LOGIN_VENDORS.codex === 'codex', 'login vendors: claude and codex');
  check(loginVendorOf('claude-login') === 'claude' && loginVendorOf('codex-login') === 'codex', 'loginVendorOf: login presets map to vendors');
  check(loginVendorOf('claude') === 'claude' && loginVendorOf('openai') === 'codex', 'loginVendorOf: Popular Claude/OpenAI can sign in');
  check(!loginVendorOf('ollama') && !loginVendorOf('gemini'), 'loginVendorOf: non-login providers are empty');
  const groups = groupProviders(ML.PROVIDER_PRESETS.map(p => ML.providerFor({ providers: {} }, p.id)));
  const loginIds = (groups.find(g => g.id === 'login') || { list: [] }).list.map(p => p.id);
  check(loginIds.includes('claude-login') && loginIds.includes('codex-login'), 'groups: login section lists claude-login and codex-login', loginIds.join(','));
  check(statusOf({ kind: 'codex-cli' }) === 'not_connected', 'status: codex-cli not ready → not_connected');
}

await withServer({}, async ({ call, file, login }) => {
  let r = await call('POST', '/api/model-setup/login/start', { provider: 'nope' });
  check(r.status === 400 && /unknown/i.test(r.json.error || ''), 'start: unknown provider → 400');

  r = await call('POST', '/api/model-setup/login/start', { provider: 'claude' }, { 'sec-fetch-site': 'cross-site' });
  check(r.status === 403 && r.json.error === 'cross-site', 'start: cross-site → 403');

  r = await call('POST', '/api/model-setup/login/start', { provider: 'claude' }, {}, { remoteAddress: '172.18.0.3' });
  check(r.status === 403 && /this computer/i.test(r.json.error || ''), 'start: non-loopback → 403');

  r = await call('POST', '/api/model-setup/login/start', { provider: 'claude' });
  check(r.status === 200 && (r.json.phase === 'starting' || r.json.phase === 'waiting' || r.json.phase === 'signedIn'),
    'start: claude begins a flow', JSON.stringify(r.json));
  check(!/SECRET_|token|apiKey|sk-/i.test(r.raw), 'start: response never leaks a token', r.raw);

  let st = r.json, n = 0;
  while (!SETTLED.has(st.phase) && n++ < 40) {
    await sleep(20);
    const w = await call('POST', '/api/model-setup/login/status', { afterRevision: st.revision || 0 });
    check(w.status === 200, 'status: 200 while polling');
    check(!/SECRET_|token|apiKey|sk-/i.test(w.raw), 'status: no token leak');
    st = w.json;
  }
  check(st.phase === 'signedIn' && st.email === 'a@claude.test', 'status: settles signedIn with email', JSON.stringify(st));
  check(login.accounts.claude && login.accounts.claude.token === 'SECRET_CLAUDE_TOKEN', 'runner held a token that must never leave the host');
  const disk = JSON.parse(readFileSync(file, 'utf8'));
  check(disk.providers && disk.providers['claude-login'] && disk.providers['claude-login'].connected === true, 'start: marks claude-login connected');
  check(!JSON.stringify(disk).includes('SECRET_'), 'disk: never stores CLI token');
  check(!Object.values(disk.providers || {}).some(p => /SECRET_/.test(JSON.stringify(p))), 'providers: no token fields');

  r = await call('POST', '/api/model-setup/login/remove', { provider: 'claude' });
  check(r.status === 200 && (r.json.phase === 'removed' || r.json.ok === true || r.json.email == null), 'remove: clears sign-in', JSON.stringify(r.json));
  check(!/SECRET_/i.test(r.raw), 'remove: no token leak');
  const after = JSON.parse(readFileSync(file, 'utf8'));
  check(!(after.providers && after.providers['claude-login'] && after.providers['claude-login'].connected), 'remove: claude-login disconnected');
  check(login.accounts.claude == null, 'remove: runner account cleared');
});

await withServer({ login: fakeLogin({ hangMs: 5000 }) }, async ({ call }) => {
  const r = await call('POST', '/api/model-setup/login/start', { provider: 'claude' });
  check(r.status === 200 && !SETTLED.has(r.json.phase), 'cancel: start leaves flow running', JSON.stringify(r.json));
  const r2 = await call('POST', '/api/model-setup/login/start', { provider: 'codex' });
  check(r2.status === 400 && /already/i.test(r2.json.error || ''), 'cancel: second start refused while busy', JSON.stringify(r2.json));
  const c = await call('POST', '/api/model-setup/login/cancel', {});
  check(c.status === 200 && c.json.phase === 'cancelled', 'cancel: settles cancelled', JSON.stringify(c.json));
});

await withServer({}, async ({ call, file }) => {
  let r = await call('POST', '/api/model-setup/login/start', { provider: 'codex' });
  let st = r.json, n = 0;
  while (r.status === 200 && !SETTLED.has(st.phase) && n++ < 40) {
    await sleep(20);
    st = (await call('POST', '/api/model-setup/login/status', { afterRevision: st.revision || 0 })).json;
  }
  check(r.status === 200 && st.phase === 'signedIn' && st.email === 'b@codex.test', 'codex: signs in with email', JSON.stringify(st));
  check(JSON.parse(readFileSync(file, 'utf8')).providers['codex-login'].connected === true, 'codex: marks codex-login connected');
});

await withServer({ platform: 'win32' }, async ({ call }) => {
  const r = await call('POST', '/api/model-setup/login/start', { provider: 'claude' });
  check(r.status === 400 && /terminal/i.test(r.json.error || '') && /claude auth login|codex login/i.test(r.json.error || ''),
    'windows: start returns run-in-terminal message', r.json.error);
});

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
