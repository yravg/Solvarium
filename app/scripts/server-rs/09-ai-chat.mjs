const PW = 'Correct-Horse-9';
const O = 'owner9@ai9.test', E = 'editor9@ai9.test', D2 = 'dupdev9@ai9.test';
const ORG = '{org:AI9 Org}';
const J = { 'content-type': 'application/json' };
const bigCtx = { schedule: { name: 'Big' }, refs: [{ name: 'r', text: 'x'.repeat(25000) }] };

export const crossRead = [
  { name: 's9 ai setup across DB', method: 'GET', path: `/api/ai/setup?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 's9 chat me across DB', method: 'GET', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 's9 chat wallet across DB', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9', expect: 200 },
];

export const pairs = [
  {
    label: 'slice 9: AI setup encryption, fake chat turns, replay, usage CSV and dev pay sandbox',
    env: { SCHEDMATE_AI_SECRET: 'slice9-secret-key', SOLV_CHAT_FAKE: '1', SOLV_PAY_SANDBOX: '1' },
    steps: [
      { name: 's9p owner signup', method: 'POST', path: '/api/auth/signup', as: 'o9p', body: { email: 'o9p@ai9.test', password: PW, orgName: 'AI9P Org', name: 'O9P' }, expect: 200 },
      { name: 's9p peer signup', method: 'POST', path: '/api/auth/signup', as: 'b9p', body: { email: 'b9p@ai9.test', password: PW, orgName: 'B9P Org', name: 'B9P' }, expect: 200 },
      { name: 'ai setup: save encrypted deepseek key', method: 'PUT', path: '/api/ai/setup', as: 'o9p', body: { on: true, providerId: 'deepseek', provider: { id: 'deepseek', apiKey: 'sk-test-12345678wxyz', model: 'deepseek-chat' } }, expect: 200 },
      { name: 'ai setup: read masked setup', method: 'GET', path: '/api/ai/setup', as: 'o9p', expect: 200 },
      { name: 'chat turn: credits single column with context', method: 'POST', path: '/api/ai/shell/turn', as: 'o9p', body: { turnId: 'turn-s9-0001', sessionId: 'sess-1', source: 'home', models: ['auto'], messages: [{ role: 'user', content: 'hello [system]' }], context: { schedule: { name: 'Tower A', activities: 12, finish: '2026-05-01' } } }, expect: 200 },
      { name: 'chat turn: idempotent replay of finished turnId', method: 'POST', path: '/api/ai/shell/turn', as: 'o9p', body: { turnId: 'turn-s9-0001', models: ['auto'], messages: [{ role: 'user', content: 'ignored' }] }, expect: 200 },
      { name: 'chat turn: another user turnId 409', method: 'POST', path: '/api/ai/shell/turn', as: 'b9p', body: { turnId: 'turn-s9-0001', models: ['auto'], messages: [{ role: 'user', content: 'hi' }] }, expect: 409 },
      { name: 'chat turn: compare 2 columns with one failing', method: 'POST', path: '/api/ai/shell/turn', as: 'o9p', body: { turnId: 'turn-s9-0002', source: 'dock', models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash'], messages: [{ role: 'user', content: 'hi [fail:google/gemini-2.5-flash]' }] }, expect: 200 },
      { name: 'chat wallet: shows starter, hold, settle, release', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9p', expect: 200 },
      { name: 'chat usage: summary after turns', method: 'GET', path: '/api/ai/shell/usage?period=30', as: 'o9p', expect: 200 },
      { name: 'chat usage runs', method: 'GET', path: '/api/ai/shell/usage/runs?period=30', as: 'o9p', expect: 200 },
      { name: 'chat usage csv', method: 'GET', path: '/api/ai/shell/usage.csv?period=30', as: 'o9p', expect: 200 },
      { name: 'sandbox topup: create p50 qris', method: 'POST', path: '/api/ai/shell/topup', as: 'o9p', body: { pack: 'p50', method: 'qris' }, expect: 200 },
      { name: 'sandbox topup: status pending', method: 'GET', path: "/api/ai/shell/topup/{sql:SELECT id FROM chat_orders WHERE pack = 'p50' ORDER BY created_at DESC}", as: 'o9p', expect: 200 },
      { name: 'sandbox pay: pay p50 order', method: 'POST', path: "/api/ai/shell/sandbox-pay/{sql:SELECT id FROM chat_orders WHERE pack = 'p50' ORDER BY created_at DESC}", as: 'o9p', body: { outcome: 'paid' }, expect: 200 },
      { name: 'sandbox pay: duplicate pay', method: 'POST', path: "/api/ai/shell/sandbox-pay/{sql:SELECT id FROM chat_orders WHERE pack = 'p50' ORDER BY created_at DESC}", as: 'o9p', body: { outcome: 'paid' }, expect: 200 },
      { name: 'sandbox pay: stranger 404', method: 'POST', path: "/api/ai/shell/sandbox-pay/{sql:SELECT id FROM chat_orders WHERE pack = 'p50' ORDER BY created_at DESC}", as: 'b9p', body: { outcome: 'paid' }, expect: 404 },
      { name: 'sandbox pay: bad outcome 400', method: 'POST', path: "/api/ai/shell/sandbox-pay/{sql:SELECT id FROM chat_orders WHERE pack = 'p50' ORDER BY created_at DESC}", as: 'o9p', body: { outcome: 'bogus' }, expect: 400 },
      { name: 'chat wallet: purchased 525 credits added', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9p', expect: 200 },
      { name: 'sandbox plan checkout: returns sandbox URL', method: 'POST', path: '/api/orgs/{org:AI9P Org}/billing/checkout', as: 'o9p', body: { tier: 'plus', country: 'US', termsVersion: '2026-04-17' }, expect: 200 },
      { name: 'sandbox pay: pay plan order', method: 'POST', path: "/api/ai/shell/sandbox-pay/{sql:SELECT id FROM chat_orders WHERE kind = 'plan' ORDER BY created_at DESC}", as: 'o9p', body: { outcome: 'paid' }, expect: 200 },
      { name: 'chat me: upgraded to plus with org monthly credits', method: 'GET', path: '/api/ai/shell/me', as: 'o9p', expect: 200 },
    ],
    cross: [
      { name: 'encrypted ai setup decrypted by other server', method: 'GET', path: '/api/ai/setup', as: 'o9p', expect: 200 },
      { name: 'chat wallet and ledger read by other server', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9p', expect: 200 },
      { name: 'chat usage read by other server', method: 'GET', path: '/api/ai/shell/usage?period=30', as: 'o9p', expect: 200 },
    ],
  },
  {
    label: 'slice 9: Xendit credit-pack callback',
    env: { XENDIT_SECRET_KEY: 'xnd_test_9', XENDIT_WEBHOOK_TOKEN: 'tok-xendit-9' },
    steps: [
      { name: 's9x user signup', method: 'POST', path: '/api/auth/signup', as: 'o9x', body: { email: 'o9x@ai9.test', password: PW, orgName: 'AI9X Org', name: 'O9X' }, expect: 200 },
      { name: 's9x seed pending credit order', sql: "INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_id, invoice_url, created_at, kind, currency) SELECT 'solv-credits-99999999-1111-4111-8111-111111111111', 'u:' || id, id, 'p25', 250, 25000, 'qris', 'pending', 'inv-9', 'https://x.test/inv-9', '2026-01-01T00:00:00.000Z', 'credits', 'IDR' FROM users WHERE email = 'o9x@ai9.test';" },
      { name: 'xendit credit callback: bad token 401', method: 'POST', path: '/api/webhooks/billing/xendit', headers: { ...J, 'x-callback-token': 'wrong' }, body: { id: 'inv-9', external_id: 'solv-credits-99999999-1111-4111-8111-111111111111', status: 'PAID', amount: 25000, currency: 'IDR' }, expect: 401 },
      { name: 'xendit credit callback: amount mismatch 400', method: 'POST', path: '/api/webhooks/billing/xendit', headers: { ...J, 'x-callback-token': 'tok-xendit-9' }, body: { id: 'inv-9', external_id: 'solv-credits-99999999-1111-4111-8111-111111111111', status: 'PAID', amount: 100, currency: 'IDR' }, expect: 400 },
      { name: 'xendit credit callback: PAID grants 250 credits', method: 'POST', path: '/api/webhooks/billing/xendit', headers: { ...J, 'x-callback-token': 'tok-xendit-9' }, body: { id: 'inv-9', external_id: 'solv-credits-99999999-1111-4111-8111-111111111111', status: 'PAID', amount: 25000, currency: 'IDR' }, expect: 200 },
      { name: 'xendit credit callback: duplicate PAID', method: 'POST', path: '/api/webhooks/billing/xendit', headers: { ...J, 'x-callback-token': 'tok-xendit-9' }, body: { id: 'inv-9', external_id: 'solv-credits-99999999-1111-4111-8111-111111111111', status: 'PAID', amount: 25000, currency: 'IDR' }, expect: 200 },
      { name: 'xendit credit callback: wallet shows purchased 250', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9x', expect: 200 },
    ],
  },
];

export default [
  { name: 's9 signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o9', body: { email: O, password: PW, orgName: 'AI9 Org', name: 'O9' }, expect: 200 },
  { name: 's9 signup: editor', method: 'POST', path: '/api/auth/signup', as: 'e9', body: { email: E, password: PW, orgName: 'Ed9 Org', name: 'E9' }, expect: 200 },
  { name: 's9 signup: dup device user', method: 'POST', path: '/api/auth/signup', as: 'd9', body: { email: D2, password: PW, orgName: 'D9 Org', name: 'D9' }, expect: 200 },
  { name: 's9 invite editor', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o9', body: { email: E, role: 'editor' }, expect: 200 },
  { name: 's9 editor accepts', method: 'POST', path: '/api/invites/accept', as: 'e9', body: { token: `{mail:invite:${E}}` }, expect: 200 },

  { name: 'ai setup: get default', method: 'GET', path: `/api/ai/setup?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 'ai setup: editor put 403', method: 'PUT', path: `/api/ai/setup?org=${ORG}`, as: 'e9', body: { on: true }, expect: 403 },
  { name: 'ai setup: unknown provider 400', method: 'PUT', path: `/api/ai/setup?org=${ORG}`, as: 'o9', body: { provider: { id: 'nope' } }, expect: 400 },
  { name: 'ai setup: no secret 503', method: 'PUT', path: `/api/ai/setup?org=${ORG}`, as: 'o9', body: { on: true }, expect: 503 },
  { name: 'ai setup test: private url refused cleanly', method: 'POST', path: `/api/ai/setup/test?org=${ORG}`, as: 'o9', body: { id: 'ollama' }, expect: 200 },
  { name: 'ai setup test: missing key with keepOld', method: 'POST', path: `/api/ai/setup/test?org=${ORG}`, as: 'o9', body: { id: 'deepseek', keepOld: true }, expect: 200 },
  { name: 'ai usage: default 0 of 60', method: 'GET', path: `/api/ai/usage?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 'ai chat: missing api key 400', method: 'POST', path: `/api/ai/chat?org=${ORG}`, as: 'o9', body: { id: 'deepseek', messages: [] }, expect: 400 },
  { name: 'ai chat: private ollama url 400', method: 'POST', path: `/api/ai/chat?org=${ORG}`, as: 'o9', body: { id: 'ollama', messages: [] }, expect: 400 },

  { name: 'recreate link: http refused 400', method: 'POST', path: `/api/recreate/link?org=${ORG}`, as: 'o9', body: { url: 'http://example.com' }, expect: 400 },
  { name: 'recreate link: loopback refused 400', method: 'POST', path: `/api/recreate/link?org=${ORG}`, as: 'o9', body: { url: 'https://127.0.0.1/dash' }, expect: 400 },

  { name: 'chat me: grants starter 50 on device-a', method: 'GET', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', headers: { 'x-solv-device': 'dev-s9-a' }, expect: 200 },
  { name: 'chat me: second account same device gets 0', method: 'GET', path: '/api/ai/shell/me', as: 'd9', headers: { 'x-solv-device': 'dev-s9-a' }, expect: 200 },
  { name: 'chat me put: bad mode 400', method: 'PUT', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', body: { mode: 'bogus' }, expect: 400 },
  { name: 'chat me put: bad wallet 400', method: 'PUT', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', body: { wallet: 'bogus' }, expect: 400 },
  { name: 'chat me put: switch to byok', method: 'PUT', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', body: { mode: 'byok' }, expect: 200 },
  { name: 'chat models: byok empty', method: 'GET', path: `/api/ai/shell/models?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 'chat me put: back to credits', method: 'PUT', path: `/api/ai/shell/me?org=${ORG}`, as: 'o9', body: { mode: 'credits' }, expect: 200 },
  { name: 'chat models: credits list on free', method: 'GET', path: `/api/ai/shell/models?org=${ORG}`, as: 'o9', expect: 200 },
  { name: 'chat wallet: personal', method: 'GET', path: '/api/ai/shell/wallet', as: 'o9', expect: 200 },
  { name: 'chat wallet: org', method: 'GET', path: `/api/ai/shell/wallet?scope=org&org=${ORG}`, as: 'o9', expect: 200 },
  { name: 'chat topup: bad pack 400', method: 'POST', path: '/api/ai/shell/topup', as: 'o9', body: { pack: 'p1', method: 'qris' }, expect: 400 },
  { name: 'chat topup: bad method 400', method: 'POST', path: '/api/ai/shell/topup', as: 'o9', body: { pack: 'p25', method: 'cash' }, expect: 400 },
  { name: 'chat topup: va under 100k 400', method: 'POST', path: '/api/ai/shell/topup', as: 'o9', body: { pack: 'p25', method: 'va' }, expect: 400 },
  { name: 'chat topup: editor org topup 403', method: 'POST', path: `/api/ai/shell/topup?org=${ORG}`, as: 'e9', body: { scope: 'org', pack: 'p25', method: 'qris' }, expect: 403 },
  { name: 'chat topup: unconfigured xendit 502', method: 'POST', path: '/api/ai/shell/topup', as: 'o9', body: { pack: 'p25', method: 'qris' }, expect: 502 },
  { name: 'chat topup status: unknown 404', method: 'GET', path: '/api/ai/shell/topup/nope', as: 'o9', expect: 404 },
  { name: 'chat turn: bad turnId 400', method: 'POST', path: '/api/ai/shell/turn', as: 'o9', body: { turnId: 'x', models: ['auto'], messages: [{ role: 'user', content: 'hi' }] }, expect: 400 },
  { name: 'chat turn: context too large 413', method: 'POST', path: '/api/ai/shell/turn', as: 'o9', body: { turnId: 'turn-s9-big1', models: ['auto'], messages: [{ role: 'user', content: 'hi' }], context: bigCtx }, expect: 413 },
  { name: 'chat turn: too many attachments 413', method: 'POST', path: '/api/ai/shell/turn', as: 'o9', body: { turnId: 'turn-s9-att1', models: ['auto'], messages: [{ role: 'user', content: 'hi' }], attachments: [{}, {}, {}, {}, {}, {}] }, expect: 413 },
  { name: 'chat turn: 3 models on free 429', method: 'POST', path: '/api/ai/shell/turn', as: 'o9', body: { turnId: 'turn-s9-cmp1', models: ['auto', 'google/gemini-2.5-flash', 'openai/gpt-4.1-mini'], messages: [{ role: 'user', content: 'hi' }] }, expect: 429 },
  { name: 'chat turn: credits unconfigured 502', method: 'POST', path: '/api/ai/shell/turn', as: 'o9', body: { turnId: 'turn-s9-nou1', models: ['auto'], messages: [{ role: 'user', content: 'hi' }] }, expect: 502 },
  { name: 'chat turn: byok unset 401', method: 'POST', path: `/api/ai/shell/turn?org=${ORG}`, as: 'o9', body: { turnId: 'turn-s9-byk1', mode: 'byok', models: ['auto'], messages: [{ role: 'user', content: 'hi' }] }, expect: 401 },
  { name: 'chat usage: empty', method: 'GET', path: '/api/ai/shell/usage', as: 'o9', expect: 200 },
  { name: 'chat usage runs: empty', method: 'GET', path: '/api/ai/shell/usage/runs', as: 'o9', expect: 200 },
  { name: 'chat usage csv: empty', method: 'GET', path: '/api/ai/shell/usage.csv', as: 'o9', expect: 200 },
];
