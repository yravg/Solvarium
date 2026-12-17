// QA-07 (owner decision 2026-10-05): in the browser-only (static) build a provider API key is either remembered
// (localStorage, the default, as before) or kept for this session only (sessionStorage: gone when the tab closes).
// Switching moves the key between the two stores at once, "Forget key" removes it from both, reading finds it in
// either store, and the hosted / dev-server stores are unchanged. Plain node with localStorage / sessionStorage shims.
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const app = fileURLToPath(new URL('..', import.meta.url));
const src = (f) => readFileSync(join(app, 'src', f), 'utf8');
let fail = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra == null ? '' : '  -> ' + extra)); if (!c) fail++; };

/** A Web Storage shim: getItem / setItem / removeItem plus the raw text for "is the key anywhere in here" checks. */
function shim() {
  const o = {};
  return {
    getItem: (k) => (k in o ? o[k] : null),
    setItem: (k, v) => { o[k] = String(v); },
    removeItem: (k) => { delete o[k]; },
    raw: () => JSON.stringify(o),
  };
}

const M = await import('../src/agent/models.js');
const KEY = 'sk-or-v1-QA07-secret-1234';
const KEY2 = 'sk-or-v1-QA07-second-9876';

console.log('remember (default)');
{
  const local = shim(), session = shim();
  const s = M.browserStore(local, globalThis.fetch, session);
  const cfg = await s.save({ provider: { id: 'openrouter', apiKey: KEY } });
  const p = M.providerFor(cfg, 'openrouter');
  ok(p.keyStore === 'remember', 'a new key is remembered by default', p.keyStore);
  ok(local.raw().includes(KEY), 'remember: the key is in localStorage (as before)');
  ok(!session.raw().includes(KEY), 'remember: nothing in sessionStorage');
  const again = M.browserStore(local, globalThis.fetch, shim()); // a reload in a new tab: fresh sessionStorage
  ok(M.providerFor(again.initial, 'openrouter').apiKey === KEY, 'remember: the key survives a new tab');
}

console.log('session only');
{
  const local = shim(), session = shim();
  const s = M.browserStore(local, globalThis.fetch, session);
  await s.save({ provider: { id: 'openrouter', apiKey: KEY } });
  const cfg = await s.save({ provider: { id: 'openrouter', keyStore: 'session' } });
  const p = M.providerFor(cfg, 'openrouter');
  ok(p.keyStore === 'session' && p.keySet && p.apiKey === KEY, 'switching to session only keeps the key usable in this tab', JSON.stringify({ ks: p.keyStore, set: p.keySet }));
  ok(!local.raw().includes(KEY), 'switching to session only removes the key from localStorage at once', local.raw());
  ok(session.raw().includes(KEY), 'session only: the key is in sessionStorage');
  ok(JSON.parse(local.getItem(M.MODELS_LS_KEY)).providers.openrouter.keyStore === 'session', 'the choice itself (no secret) is remembered in localStorage');
  const reload = M.browserStore(local, globalThis.fetch, session); // same tab reload: sessionStorage survives
  ok(M.providerFor(reload.initial, 'openrouter').apiKey === KEY, 'session only: a reload in the same tab finds the key in sessionStorage');
  const closed = M.browserStore(local, globalThis.fetch, shim()); // tab closed, new tab: empty sessionStorage
  const pc = M.providerFor(closed.initial, 'openrouter');
  ok(!pc.keySet && pc.apiKey === '' && pc.keyStore === 'session', 'session only: after the tab closes the key is gone, the choice stays', JSON.stringify(pc.keySet));
  ok(!M.providerReady({ ...pc, connected: true }), 'session only: without the key the provider is not ready');
  // a new key typed while in session mode goes to sessionStorage only
  await reload.save({ provider: { id: 'openrouter', apiKey: KEY2 } });
  ok(!local.raw().includes(KEY2) && session.raw().includes(KEY2), 'a key saved in session mode never touches localStorage');
  // and back to remember
  const back = await reload.save({ provider: { id: 'openrouter', keyStore: 'remember' } });
  ok(M.providerFor(back, 'openrouter').apiKey === KEY2, 'switching back to remember keeps the key');
  ok(local.raw().includes(KEY2) && !session.raw().includes(KEY2), 'switching back to remember moves the key to localStorage and out of sessionStorage', session.raw());
  // test() saves the typed key in the chosen store too
  const t = M.browserStore(local, async () => new Response(JSON.stringify({ data: [{ id: 'm1' }] }), { status: 200 }), session);
  await t.save({ provider: { id: 'deepseek', keyStore: 'session' } });
  const h = await t.test('deepseek', { apiKey: KEY });
  ok(h.ok && M.providerFor(h.cfg, 'deepseek').connected, 'Save and test in session mode connects', JSON.stringify(h.detail));
  ok(!local.raw().includes(KEY) && session.raw().includes(KEY), 'Save and test in session mode stores the key in sessionStorage only');
}

console.log('forget key');
{
  const local = shim(), session = shim();
  const s = M.browserStore(local, globalThis.fetch, session);
  await s.save({ provider: { id: 'openrouter', apiKey: KEY, connected: true } });
  await s.save({ provider: { id: 'deepseek', apiKey: KEY2, keyStore: 'session' } });
  let cfg = await s.save({ provider: { id: 'openrouter', forget: true } });
  ok(!local.raw().includes(KEY) && !session.raw().includes(KEY), 'Forget key (remembered) removes it from both stores');
  ok(!M.providerFor(cfg, 'openrouter').keySet && !M.providerFor(cfg, 'openrouter').connected, 'forgotten: no key, not connected');
  ok(M.providerFor(cfg, 'deepseek').apiKey === KEY2, 'forgetting one provider leaves the others');
  cfg = await s.save({ provider: { id: 'deepseek', forget: true } });
  ok(!local.raw().includes(KEY2) && !session.raw().includes(KEY2), 'Forget key (session only) removes it from both stores');
  ok(M.providerFor(cfg, 'deepseek').keyStore === 'session', 'forget keeps the storage choice');
  cfg = await s.save({ provider: { id: 'deepseek', apiKey: KEY, keyStore: 'session' } });
  await s.save({ provider: { id: 'deepseek', disconnect: true } });
  ok(!local.raw().includes(KEY) && !session.raw().includes(KEY), 'Disconnect clears a session key as well');
}

console.log('reading finds the key in either store');
{
  const local = shim(), session = shim();
  local.setItem(M.MODELS_LS_KEY, JSON.stringify({ on: true, providerId: 'openrouter', providers: { openrouter: { model: 'x' }, deepseek: { apiKey: KEY2 } } }));
  session.setItem(M.SESSION_KEYS_KEY, JSON.stringify({ openrouter: KEY }));
  const cfg = M.readModelConfig(local, session);
  ok(M.providerFor(cfg, 'openrouter').apiKey === KEY, 'a key only in sessionStorage is found');
  ok(M.providerFor(cfg, 'deepseek').apiKey === KEY2, 'a key only in localStorage is found');
  ok(M.readModelConfig(local).providers.openrouter.apiKey == null, 'readModelConfig(local) alone stays as before');
  const legacy = shim();
  legacy.setItem(M.MODELS_LS_KEY, JSON.stringify({ providers: { openrouter: { apiKey: KEY } } }));
  ok(M.providerFor(M.readModelConfig(legacy, shim()), 'openrouter').keyStore === 'remember', 'a config saved before QA-07 reads as remember');
  // writeModelConfig never puts a session-only key into localStorage, even without a session store
  const w = shim();
  M.writeModelConfig(w, { on: false, providerId: 'ollama', providers: { openrouter: { apiKey: KEY, keyStore: 'session' } } });
  ok(!w.raw().includes(KEY), 'writeModelConfig without a session store still keeps a session key out of localStorage');
  // a browserStore without an explicit session store on a non-browser storage does not crash and keeps the key out
  const mem = shim();
  const s = M.browserStore(mem);
  await s.save({ provider: { id: 'openrouter', apiKey: KEY, keyStore: 'session' } });
  const held = await s.save({});
  ok(!mem.raw().includes(KEY) && M.providerFor(held, 'openrouter').apiKey === KEY, 'browserStore(storage) alone: session key held for this page, never in storage');
}

console.log('dev server and hosted stay as they were');
{
  const realFetch = globalThis.fetch;
  try {
    // dev server first run: a session-only key in this tab is moved to the server like a remembered one, then cleared here
    const local = shim(), session = shim(), puts = [];
    local.setItem(M.MODELS_LS_KEY, JSON.stringify({ on: false, providerId: 'ollama', providers: { openrouter: { keyStore: 'session' } } }));
    session.setItem(M.SESSION_KEYS_KEY, JSON.stringify({ openrouter: KEY }));
    globalThis.fetch = async (url, init = {}) => {
      if (url === '/api/ai/setup') return new Response('{}', { status: 404 });
      if (url === '/api/model-setup' && init.method === 'PUT') { puts.push(JSON.parse(init.body)); return new Response(JSON.stringify({ on: false, providerId: 'ollama', providers: { openrouter: { keySet: true, keyHint: 'sk-o…1234' } } }), { status: 200 }); }
      if (url === '/api/model-setup') return new Response(JSON.stringify({ on: false, providerId: 'ollama', providers: {} }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    const ds = await M.openModelStore(local, session);
    ok(ds.mode === 'server', 'dev server: server store as before');
    ok(puts.some(p => p.provider && p.provider.apiKey === KEY), 'dev server first run: a session-only key is moved to the server too');
    ok(!local.raw().includes(KEY) && !session.raw().includes(KEY), 'dev server first run: no key left in either browser store');
    // hosted: the server holds the keys; neither browser store is written
    const hl = shim(), hsess = shim();
    globalThis.fetch = async (url) => url === '/api/ai/setup'
      ? new Response(JSON.stringify({ on: true, providerId: 'openrouter', providers: { openrouter: { keySet: true, keyHint: '…abcd' } } }), { status: 200 })
      : new Response('{}', { status: 404 });
    const hs = await M.openModelStore(hl, hsess);
    ok(hs.mode === 'hosted' && hl.raw() === '{}' && hsess.raw() === '{}', 'hosted: server-side keys, no browser storage touched');
  } finally { globalThis.fetch = realFetch; }
}

console.log('Settings › AI Provider Accounts (was the Models tab)');
{
  const view = src('views/settings/providers.jsx'), chat = (src('state/agentChat.js') + src('state/agentChatTurns.js')), en = src('i18n/en.json'), id = src('i18n/id.json');
  for (const s of ["data-testid={'model-keystore-' + p.id}", "data-testid={'model-forget-' + p.id}", "p.storedIn === 'browser'", '<select className="s-sl"', "onSave({ keyStore:"])
    ok(view.includes(s), 'Settings › AI Provider Accounts: ' + s);
  for (const s of ['keyStore: p.keyStore', 'forget: true'])
    ok(chat.includes(s), 'agentModels card props: ' + s);
  ok(/rev: \[[^\]]*\bp\.keyStore\b[^\]]*\]\.join/.test(chat), 'agentModels card props: the card rev changes with p.keyStore');
  for (const k of ['models.key_remember', 'models.key_session', 'models.key_forget', 'models.key_forget_tip', 'models.key_stored_session', 'models.key_keep_tip'])
    ok(en.includes('"' + k + '"') && id.includes('"' + k + '"'), 'EN and ID string ' + k);
}

console.log('keepOld: a failing replacement key leaves the old key (chat shell key sheet)');
{
  const local = shim(), session = shim();
  const fake = async (url, init) => { const auth = String((init && init.headers && (init.headers.authorization || init.headers.Authorization)) || ''); return auth.includes(KEY2) ? new Response('{"error":{"message":"bad key"}}', { status: 401 }) : new Response(JSON.stringify({ data: [{ id: 'm1' }] }), { status: 200 }); };
  const s = M.browserStore(local, fake, session);
  const first = await s.test('openrouter', { apiKey: KEY });
  const h = await s.test('openrouter', { apiKey: KEY2, keepOld: true });
  const p = M.providerFor(M.browserStore(local, fake, session).initial, 'openrouter');
  ok(first.ok && !h.ok && p.apiKey === KEY && p.connected === true && !('keepOld' in p), 'keepOld: the old key stays stored and connected', JSON.stringify({ first: first.ok, h: h.ok, connected: p.connected }));
}

console.log(fail ? `\n${fail} FAILED` : '\nall key-storage checks passed');
process.exit(fail ? 1 : 0);
