// RS-SVC slice 4: plans (server/plans.mjs: slot counter, import gate, archive / un-archive, plan preview, the admin tier editor) and
// billing (server/billing.mjs, server/billing/*: quote, summary, checkout, cancel / resume, the three provider webhooks). The main
// env has no provider keys: every checkout is the sandbox, every webhook answers 404, a non-sandbox cancel is 502. The `billing`
// pair sets fixed test secrets for the sandbox, Xendit and Paddle webhooks (and an instance admin); its bodies are signed here, so
// both servers verify the same bytes. No step reaches a real provider: a checkout that would call Xendit or Paddle is left out,
// except Paddle without a price ID, which refuses before any call. The `bad PADDLE_ENV` pair proves the 500 of buildProvider.
import { createHmac } from 'node:crypto';

const PW = 'Correct-Horse-9';
const O = 'owner@plan.test', E = 'editor@plan.test', V = 'viewer@plan.test', X = 'outsider@plan.test';
const ORG = '{org:Plan Org}';
const plan = (p = '') => `/api/orgs/${ORG}/plan${p}`;
const bill = (p = '') => `/api/orgs/${ORG}/billing${p}`;
const orgOf = (name) => `(SELECT id FROM accounts WHERE name = '${name}' ORDER BY id DESC LIMIT 1)`;
const imp = (name, identity, as = 'o', expect = 200) => ({ name: `plan import: ${name}`, method: 'POST', path: plan('/import'), as, body: { identity, name }, expect });
const pid = (name) => `{sql:SELECT id FROM projects WHERE name = '${name}'}`; // a string: Number(body.projectId)
const toggle = (what, name, projectId, expect) => ({ name: `plan ${what}: ${name}`, method: 'POST', path: plan('/' + what), as: 'o', body: { projectId }, expect });

export default [
  { name: 'signup: plan owner', method: 'POST', path: '/api/auth/signup', as: 'o', body: { email: O, password: PW, orgName: 'Plan Org' }, expect: 200 },
  { name: 'signup: plan editor', method: 'POST', path: '/api/auth/signup', as: 'e', body: { email: E, password: PW, orgName: 'Plan Org E' }, expect: 200 },
  { name: 'signup: plan viewer', method: 'POST', path: '/api/auth/signup', as: 'v', body: { email: V, password: PW, orgName: 'Plan Org V' }, expect: 200 },
  { name: 'signup: plan outsider', method: 'POST', path: '/api/auth/signup', as: 'x', body: { email: X, password: PW, orgName: 'Plan Org X' }, expect: 200 },
  { name: 'invite plan editor', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o', body: { email: E, role: 'editor' }, expect: 200 },
  { name: 'plan editor accepts', method: 'POST', path: '/api/invites/accept', as: 'e', body: { token: `{mail:invite:${E}}` }, expect: 200 },
  { name: 'invite plan viewer', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o', body: { email: V, role: 'viewer' }, expect: 200 },
  { name: 'plan viewer accepts', method: 'POST', path: '/api/invites/accept', as: 'v', body: { token: `{mail:invite:${V}}` }, expect: 200 },
  { name: 'the free tier holds 2 active projects here', sql: "UPDATE plans SET active_limit = 2 WHERE tier = 'free'" },

  // plan status and the import gate
  { name: 'plan: empty', method: 'GET', path: plan(), as: 'o', expect: 200 },
  { name: 'plan: a viewer reads it', method: 'GET', path: plan(), as: 'v', expect: 200 },
  { name: 'plan: an outsider gets 404', method: 'GET', path: plan(), as: 'x', expect: 404 },
  { name: 'plan: an unknown organisation', method: 'GET', path: '/api/orgs/nope/plan', as: 'o', expect: 404 },
  { name: 'plan: signed out', method: 'GET', path: plan(), expect: 401 },
  imp('Alpha', { short: 'ALPHA', db: 'Main', schedmateId: 'sm-a' }),
  imp('Alpha again by identity', { short: ' alpha ', db: 'main ' }),
  imp('Alpha again by schedmate id', { schedmateId: 'sm-a', short: 'other' }),
  imp('Beta, an editor', { short: 'BETA' }, 'e'),
  imp('Gamma over the limit', { short: 'GAMMA' }, 'o', 402),
  imp('a viewer may not import', { short: 'DELTA' }, 'v', 403),
  imp('an outsider', { short: 'DELTA' }, 'x', 404),
  { name: 'plan import: a null body', method: 'POST', path: plan('/import'), as: 'o', raw: 'null', headers: { 'content-type': 'application/json' }, expect: 500 },
  { name: 'plan: two active', method: 'GET', path: plan(), as: 'o', expect: 200 },

  // archive / un-archive, the weekly allowance and the slot it holds
  toggle('archive', 'Alpha', pid('Alpha'), 200),
  toggle('archive', 'Alpha again', pid('Alpha'), 409),
  toggle('unarchive', 'Beta is not archived', pid('Beta, an editor'), 409),
  toggle('archive', 'an unknown project', 999999, 404),
  toggle('archive', 'a projectId that is not a number', 'x', 404),
  { name: 'plan archive: a viewer', method: 'POST', path: plan('/archive'), as: 'v', body: { projectId: 1 }, expect: 403 },
  { name: 'plan import: no identity and no name (short_name NOT NULL)', method: 'POST', path: plan('/import'), as: 'o', body: {}, expect: 500 },
  imp('Gamma takes the free slot', { short: 'GAMMA' }),
  toggle('archive', 'Beta, the second of the week', pid('Beta, an editor'), 200),
  toggle('archive', 'Gamma, past the weekly allowance (held)', pid('Gamma takes the free slot'), 200),
  imp('Delta while a slot is held', { short: 'DELTA' }),
  imp('Epsilon refused, held slots named', { short: 'EPS' }, 'o', 402),
  toggle('unarchive', 'Gamma keeps its held slot', pid('Gamma takes the free slot'), 200),
  toggle('unarchive', 'Alpha, no free slot', pid('Alpha'), 402),
  imp('Alpha is archived and read-only', { short: 'ALPHA', db: 'main' }, 'o', 402),
  { name: 'beyond the limit: read-only', sql: "UPDATE plans SET active_limit = 0 WHERE tier = 'free'" },
  toggle('archive', 'Delta refreshes read-only', pid('Delta while a slot is held'), 200),
  { name: 'read-only flags', query: "SELECT name, archived_at IS NOT NULL AS archived, read_only, revisions FROM projects ORDER BY id" },
  imp('a revision of a read-only project', { short: 'GAMMA' }, 'o', 402),
  { name: 'plan: after the moves', method: 'GET', path: plan(), as: 'o', expect: 200 },
  { name: 'account time zone Jakarta', sql: `UPDATE accounts SET time_zone = 'Asia/Jakarta' WHERE id = ${orgOf('Plan Org')}` },
  { name: 'plan: weekOf / resetsAt in Asia/Jakarta', method: 'GET', path: plan(), as: 'o', expect: 200 },
  { name: 'account time zone unknown', sql: `UPDATE accounts SET time_zone = 'Mars/Olympus' WHERE id = ${orgOf('Plan Org')}` },
  { name: 'plan: an unknown zone is UTC', method: 'GET', path: plan(), as: 'o', expect: 200 },
  { name: 'plan audit rows', query: 'SELECT "user", action, subject, result, message, plan_tier, code FROM plan_audit ORDER BY id' },

  // preview and the admin editor: not for these accounts (no instance admin in the main env)
  { name: 'plan preview: not an admin', method: 'POST', path: plan('/preview'), as: 'o', body: { mode: 'pro' }, expect: 404 },
  { name: 'admin plans: not an admin', method: 'GET', path: '/api/admin/plans', as: 'o', expect: 404 },
  { name: 'admin plan set: not an admin', method: 'PUT', path: '/api/admin/plans/free', as: 'o', body: { activeLimit: 3 }, expect: 404 },

  // billing without provider keys: the sandbox everywhere
  { name: 'billing quote: no country', method: 'GET', path: bill('/quote'), as: 'v', expect: 200 },
  { name: 'billing quote: Indonesia', method: 'GET', path: bill('/quote?country=id'), as: 'o', expect: 200 },
  { name: 'billing quote: a bad country', method: 'GET', path: bill('/quote?country=USA'), as: 'o', expect: 200 },
  { name: 'billing quote: an outsider', method: 'GET', path: bill('/quote'), as: 'x', expect: 404 },
  { name: 'billing: no subscription', method: 'GET', path: bill(), as: 'v', expect: 200 },
  { name: 'billing checkout: an editor', method: 'POST', path: bill('/checkout'), as: 'e', body: { termsVersion: 'v1' }, expect: 403 },
  { name: 'billing checkout: a bad email', method: 'POST', path: bill('/checkout'), as: 'o', body: { email: 'not an@email', termsVersion: 'v1' }, expect: 400 },
  { name: 'billing checkout: no terms', method: 'POST', path: bill('/checkout'), as: 'o', body: {}, expect: 400 },
  { name: 'billing checkout: sandbox, USD', method: 'POST', path: bill('/checkout'), as: 'o', body: { termsVersion: 'v1', email: ' buyer@plan.test ' }, expect: 200 },
  { name: 'billing checkout: sandbox, plus in IDR', method: 'POST', path: bill('/checkout'), as: 'o', body: { termsVersion: 2, tier: 'plus', country: ' id ' }, expect: 200 },
  { name: 'billing checkout: team is not on sale', method: 'POST', path: bill('/checkout'), as: 'o', body: { termsVersion: 'v1', tier: 'team' }, expect: 400 },
  { name: 'billing checkout: a null body', method: 'POST', path: bill('/checkout'), as: 'o', raw: 'null', headers: { 'content-type': 'application/json' }, expect: 500 },
  { name: 'billing cancel: no subscription', method: 'POST', path: bill('/cancel'), as: 'o', expect: 404 },
  { name: 'a Xendit subscription', sql: `INSERT INTO subscriptions (account_id, provider, provider_sub_id, tier, status, renews_at, last_event_at) VALUES (${orgOf('Plan Org')}, 'xendit', 'repl_1', 'pro', 'active', '2026-12-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')` },
  { name: 'billing cancel: Xendit has no keys here', method: 'POST', path: bill('/cancel'), as: 'o', expect: 502 },
  { name: 'billing resume: Xendit has no keys here', method: 'POST', path: bill('/resume'), as: 'o', expect: 502 },
  { name: 'billing cancel: a viewer', method: 'POST', path: bill('/cancel'), as: 'v', expect: 403 },
  { name: 'the subscription is the sandbox, with invoices', sql: `UPDATE subscriptions SET provider = 'sandbox', currency = NULL; INSERT INTO invoices (id, account_id, amount_cents, currency, status, issued_at, pdf_url, provider) VALUES ('inv_b', ${orgOf('Plan Org')}, 2900, 'USD', 'paid', '2026-10-01T00:00:00.000Z', NULL, 'paddle'), ('10', ${orgOf('Plan Org')}, 2900, 'USD', 'paid', '2026-11-01T00:00:00.000Z', 'https://x.test/10.pdf', NULL), ('2', ${orgOf('Plan Org')}, 100, 'USD', 'failed', '2026-09-01T00:00:00.000Z', NULL, 'xendit')` },
  { name: 'billing cancel: sandbox', method: 'POST', path: bill('/cancel'), as: 'o', expect: 200 },
  { name: 'billing resume: sandbox', method: 'POST', path: bill('/resume'), as: 'o', expect: 200 },
  { name: 'billing: summary with invoices', method: 'GET', path: bill(), as: 'v', expect: 200 },
  { name: 'the subscription is canceled', sql: "UPDATE subscriptions SET status = 'canceled'" },
  { name: 'billing resume: a canceled subscription', method: 'POST', path: bill('/resume'), as: 'o', expect: 404 },
  { name: 'webhook sandbox: no keys, 404', method: 'POST', path: '/api/webhooks/billing/sandbox', body: { event_id: 'e' }, expect: 404 },
  { name: 'webhook xendit: no keys, 404', method: 'POST', path: '/api/webhooks/billing/xendit', body: { id: 'i' }, expect: 404 },
  { name: 'webhook paddle: no keys, 404', method: 'POST', path: '/api/webhooks/billing/paddle', body: { event_id: 'e' }, expect: 404 },
  { name: 'webhook: an unknown provider', method: 'POST', path: '/api/webhooks/billing/stripe', body: {}, expect: 404 },
];

// ---- the billing pair: fixed test secrets, signed bodies

const SANDBOX = 'gate-sandbox-secret', XTOKEN = 'gate-xendit-token', PADDLE = 'gate-paddle-secret', ADMIN = 'admin@plan.test', PO = 'payer@plan.test';
const ACC = 1; // Pay Org: the first account of the pair's fresh database (the `pay org id` query step proves both servers agree)
const sandboxSig = (raw) => createHmac('sha256', SANDBOX).update(raw).digest('hex');
const ts = Math.floor(Date.now() / 1000) + 120; // valid while the gate runs (300 s either way)
const paddleSig = (raw, t = ts, secret = PADDLE) => `ts=${t};h1=${createHmac('sha256', secret).update(`${t}:${raw}`).digest('hex')}`;
const J = { 'content-type': 'application/json' };
const hook = (provider, name, raw, headers, expect) => ({ name: `webhook ${provider}: ${name}`, method: 'POST', path: `/api/webhooks/billing/${provider}`, raw, headers: { ...J, ...headers }, expect });
const sandbox = (name, obj, expect = 200, sig) => { const raw = typeof obj === 'string' ? obj : JSON.stringify(obj); return hook('sandbox', name, raw, { 'x-sandbox-signature': sig === undefined ? sandboxSig(raw) : sig }, expect); };
const xendit = (name, obj, expect = 200, token = XTOKEN) => hook('xendit', name, JSON.stringify(obj), token === null ? {} : { 'x-callback-token': token }, expect);
const paddle = (name, obj, expect = 200, sig) => { const raw = JSON.stringify(obj); return hook('paddle', name, raw, { 'paddle-signature': sig === undefined ? paddleSig(raw) : sig(raw) }, expect); };
const PORG = '{org:Pay Org}';
const pbill = (p = '') => `/api/orgs/${PORG}/billing${p}`;
const sub = (id, at, s) => ({ event_id: id, event_type: 'subscription.updated', occurred_at: at, data: { account_id: ACC, subscription: s } });

const payment = [
  { name: 'signup: payer', method: 'POST', path: '/api/auth/signup', as: 'p', body: { email: PO, password: PW, orgName: 'Pay Org' }, expect: 200 },
  { name: 'signup: admin', method: 'POST', path: '/api/auth/signup', as: 'a', body: { email: ADMIN, password: PW, orgName: 'Admin Org' }, expect: 200 },
  { name: 'pay org id', query: "SELECT id, name FROM accounts ORDER BY id" },
  { name: 'billing quote: Indonesia is Xendit', method: 'GET', path: pbill('/quote?country=ID'), as: 'p', expect: 200 },
  { name: 'billing quote: elsewhere is Paddle', method: 'GET', path: pbill('/quote?country=de'), as: 'p', expect: 200 },
  { name: 'billing checkout: Paddle without a price ID', method: 'POST', path: pbill('/checkout'), as: 'p', body: { termsVersion: 'v1', country: 'DE' }, expect: 502 },

  // sandbox: HMAC-SHA256 hex of the raw body
  sandbox('no signature', { event_id: 's0' }, 401, ''),
  sandbox('a wrong signature', { event_id: 's0' }, 401, 'ab'.repeat(32)),
  sandbox('the signature of other bytes', '{"event_id":"s0" }', 401, sandboxSig('{"event_id":"s0"}')),
  sandbox('a null payload', 'null', 400),
  sandbox('no event id', { event_type: 'subscription.activated', occurred_at: '2026-11-01T00:00:00.000Z', data: { account_id: ACC } }, 400),
  sandbox('activated with an invoice', { event_id: 's1', event_type: 'subscription.activated', occurred_at: '2026-11-02T00:00:00.000Z', data: { account_id: ACC,
    subscription: { id: 'sub_1', plan: 'pro', status: 'active', next_billed_at: '2026-12-02T00:00:00.000Z' },
    invoice: { id: 'inv_s1', amount_cents: 2900, currency: 'USD', status: 'paid', issued_at: '2026-11-02T00:00:00.000Z' } } }),
  sandbox('the same event again', { event_id: 's1', event_type: 'subscription.activated', occurred_at: '2026-11-02T00:00:00.000Z', data: { account_id: ACC } }),
  sandbox('an older event is stale (its invoice is kept)', { event_id: 's0b', event_type: 'subscription.updated', occurred_at: '2026-10-01T00:00:00.000Z', data: { account_id: ACC,
    subscription: { id: 'sub_1', plan: 'plus', status: 'active' }, invoice: { id: 'inv_s0', amount_cents: 1100, currency: 'USD', status: 'paid', issued_at: '2026-10-01T00:00:00.000Z', pdf_url: 'https://x.test/s0.pdf' } } }),
  sandbox('an event id that is a boolean', { event_id: true, event_type: 'x', occurred_at: '2026-11-03T00:00:00.000Z', data: { account_id: ACC } }, 200), // node:sqlite binds true as 1
  { name: 'plan: pro by the webhook', method: 'GET', path: `/api/orgs/${PORG}/plan`, as: 'p', expect: 200 },
  { name: 'billing cancel: sandbox subscription', method: 'POST', path: pbill('/cancel'), as: 'p', expect: 200 },
  sandbox('canceled returns to free', sub('s2', '2026-11-04T00:00:00.000Z', { id: 'sub_1', plan: 'pro', status: 'canceled', cancel_at_period_end: true }), 200),

  // Xendit: the callback token
  xendit('no token', { id: 'x0' }, 401, null),
  xendit('a wrong token', { id: 'x0' }, 401, 'nope'),
  xendit('a credit-pack callback (chat shell)', { id: 'x-c', external_id: 'solv-credits-9', status: 'PAID' }),
  xendit('invoice paid', { id: 'xi1', external_id: `schedmate-acct-${ACC}-1`, status: 'paid', paid_amount: 399000, currency: 'IDR', paid_at: '2026-11-05T00:00:00.000Z', metadata: { tier: 'pro' } }),
  xendit('invoice paid on the 31st (a month on rolls over)', { id: 'xi1b', external_id: `schedmate-acct-${ACC}-2`, status: 'SETTLED', amount: 149000.4, paid_at: '2026-01-31T10:00:00.000Z', metadata: { account_id: String(ACC) } }),
  xendit('invoice expired', { id: 'xi2', external_id: `schedmate-acct-${ACC}-3`, status: 'EXPIRED', amount: 399000, created: '2026-11-06T00:00:00.000Z' }),
  xendit('invoice pending is ignored', { id: 'xi3', external_id: `schedmate-acct-${ACC}-4`, status: 'PENDING' }),
  xendit('no account is ignored', { id: 'xi4', external_id: 'someone-else', status: 'PAID' }),
  xendit('paid with no date', { id: 'xi5', external_id: `schedmate-acct-${ACC}-5`, status: 'PAID' }, 400),
  xendit('a null payload', null, 400),
  xendit('cycle succeeded', { event: 'recurring.cycle.succeeded', created: '2026-11-07T00:00:00.000Z', data: { id: 'cyc_1', plan_id: 'repl_9', amount: 399000, reference_id: `schedmate-acct-${ACC}-7`, scheduled_timestamp: '2026-11-07T00:00:00.000Z', metadata: { tier: 'plus' } } }),
  xendit('cycle retrying', { event: 'recurring.cycle.retrying', created: '2026-11-08T00:00:00.000Z', data: { id: 'cyc_2', plan_id: 'repl_9', reference_id: `schedmate-acct-${ACC}-7` } }),
  { name: 'billing resume: sandbox (the row keeps its first provider)', method: 'POST', path: pbill('/resume'), as: 'p', expect: 200 },
  { name: 'the subscription is a Xendit plan', sql: "UPDATE subscriptions SET provider = 'xendit'" },
  { name: 'billing resume: Xendit cannot resume', method: 'POST', path: pbill('/resume'), as: 'p', expect: 400 },
  xendit('plan inactivated', { event: 'recurring.plan.inactivated', created: '2026-11-09T00:00:00.000Z', data: { id: 'repl_9', reference_id: `schedmate-acct-${ACC}-7` } }),
  xendit('an event type not handled', { event: 'recurring.plan.created', created: '2026-11-09T00:00:00.000Z', data: { id: 'repl_9', reference_id: `schedmate-acct-${ACC}-7` } }),

  // Paddle: ts=…;h1=… over `${ts}:${raw}`, 300 s either way
  paddle('no header', { event_id: 'p0' }, 401, () => ''),
  paddle('a stale ts', { event_id: 'p0' }, 401, (raw) => paddleSig(raw, ts - 1000)),
  paddle('another secret', { event_id: 'p0' }, 401, (raw) => paddleSig(raw, ts, 'other')),
  paddle('created, trialing plus (two h1, one good)', { event_id: 'p1', event_type: 'subscription.created', occurred_at: '2026-11-10T00:00:00.000Z',
    data: { id: 'sub_p1', status: 'trialing', currency_code: 'USD', next_billed_at: '2026-12-10T00:00:00.000Z', custom_data: { account_id: String(ACC), tier: 'plus' } } }, 200,
    (raw) => `ts=${ts}; h1=${'0'.repeat(64)} ;h1=${paddleSig(raw).split('h1=')[1]}`),
  paddle('transaction completed', { event_id: 'p2', event_type: 'transaction.completed', occurred_at: '2026-11-10T00:01:00.000Z',
    data: { id: 'txn_1', currency_code: 'USD', billed_at: '2026-11-10T00:01:00.000Z', details: { totals: { grand_total: '1100' } }, custom_data: { account_id: ACC } } }),
  paddle('a cancel scheduled', { event_id: 'p3', event_type: 'subscription.updated', occurred_at: '2026-11-11T00:00:00.000Z',
    data: { id: 'sub_p1', status: 'active', scheduled_change: { action: 'cancel', effective_at: '2026-12-10T00:00:00.000Z' }, custom_data: { account_id: ACC, tier: 'plus' } } }),
  paddle('an unknown status', { event_id: 'p4', event_type: 'subscription.updated', occurred_at: '2026-11-12T00:00:00.000Z', data: { id: 'sub_p1', status: 'weird', custom_data: { account_id: ACC } } }, 400),
  paddle('a type not handled', { event_id: 'p5', event_type: 'customer.created', occurred_at: '2026-11-12T00:00:00.000Z', data: {} }),
  paddle('no account id', { event_id: 'p6', event_type: 'subscription.updated', occurred_at: '2026-11-12T00:00:00.000Z', data: { status: 'active' } }),
  { name: 'billing: after every provider', method: 'GET', path: pbill(), as: 'p', expect: 200 },
  paddle('paused ends the paid plan', { event_id: 'p7', event_type: 'subscription.paused', occurred_at: '2026-11-13T00:00:00.000Z', data: { id: 'sub_p1', status: 'paused', custom_data: { account_id: ACC } } }),
  { name: 'webhook rows', query: 'SELECT id, type, occurred_at FROM webhook_events ORDER BY id' },
  { name: 'subscription row', query: 'SELECT account_id, provider, provider_sub_id, tier, status, renews_at, cancel_at_period_end, last_event_at, currency FROM subscriptions' },
  { name: 'invoice rows', query: 'SELECT id, account_id, amount_cents, currency, status, issued_at, pdf_url, provider FROM invoices ORDER BY id' },
  { name: 'plan audit of the webhooks', query: 'SELECT account_id, "user", action, subject, result, message, plan_tier FROM plan_audit ORDER BY id' },

  // the instance admin: the tier editor and the plan preview
  { name: 'admin plans', method: 'GET', path: '/api/admin/plans', as: 'a', expect: 200 },
  { name: 'admin plan set: free 3, archives unlimited', method: 'PUT', path: '/api/admin/plans/free', as: 'a', body: { activeLimit: '3', archivesPerWeek: '' }, expect: 200 },
  { name: 'admin plan set: an unknown tier', method: 'PUT', path: '/api/admin/plans/gold', as: 'a', body: { activeLimit: 3 }, expect: 404 },
  { name: 'admin plan set: a fraction', method: 'PUT', path: '/api/admin/plans/free', as: 'a', body: { activeLimit: 1.5 }, expect: 400 },
  { name: 'admin plan set: below zero', method: 'PUT', path: '/api/admin/plans/free', as: 'a', body: { archivesPerWeek: -1 }, expect: 400 },
  { name: 'admin plan set: a null body', method: 'PUT', path: '/api/admin/plans/free', as: 'a', raw: 'null', headers: J, expect: 500 },
  { name: 'admin plans: after the edit', method: 'GET', path: '/api/admin/plans', as: 'a', expect: 200 },
  { name: 'plan preview: trial', method: 'POST', path: '/api/orgs/{org:Admin Org}/plan/preview', as: 'a', body: { mode: 'trial' }, expect: 200 },
  { name: 'plan preview: plus', method: 'POST', path: '/api/orgs/{org:Admin Org}/plan/preview', as: 'a', body: { mode: 'plus' }, expect: 200 },
  { name: 'plan preview: an unknown mode', method: 'POST', path: '/api/orgs/{org:Admin Org}/plan/preview', as: 'a', body: { mode: 'gold' }, expect: 400 },
  { name: 'plan preview: a null body', method: 'POST', path: '/api/orgs/{org:Admin Org}/plan/preview', as: 'a', raw: 'null', headers: J, expect: 400 },
  { name: 'plan preview: not a member', method: 'POST', path: `/api/orgs/${PORG}/plan/preview`, as: 'a', body: { mode: 'pro' }, expect: 404 },
  { name: 'plan preview: a non-admin owner', method: 'POST', path: `/api/orgs/${PORG}/plan/preview`, as: 'p', body: { mode: 'pro' }, expect: 404 },
  { name: 'plan: the admin org after the preview', method: 'GET', path: '/api/orgs/{org:Admin Org}/plan', as: 'a', expect: 200 },
  { name: 'trial end of the preview', query: "SELECT name, plan_tier, trial_ends_at IS NULL AS no_trial FROM accounts ORDER BY id" },
];

export const pairs = [
  {
    label: 'billing',
    env: { BILLING_SANDBOX_SECRET: SANDBOX, XENDIT_SECRET_KEY: 'xnd_development_gate', XENDIT_WEBHOOK_TOKEN: XTOKEN, PADDLE_API_KEY: 'pdl_gate', PADDLE_WEBHOOK_SECRET: PADDLE, SCHEDMATE_ADMIN_EMAILS: ADMIN },
    steps: payment,
    // each server reads, on the other's database file, the plan and billing the other's webhooks wrote
    cross: [
      { name: 'cross: plan written by the other server', method: 'GET', path: `/api/orgs/${PORG}/plan`, as: 'p', expect: 200 },
      { name: 'cross: billing written by the other server', method: 'GET', path: pbill(), as: 'p', expect: 200 },
      { name: 'cross: admin plans edited by the other server', method: 'GET', path: '/api/admin/plans', as: 'a', expect: 200 },
      { ...paddle('replay', { event_id: 'p7', event_type: 'subscription.paused', occurred_at: '2026-11-13T00:00:00.000Z', data: { id: 'sub_p1', status: 'paused', custom_data: { account_id: ACC } } }), name: 'cross: a webhook replayed on the other file is a duplicate' },
    ],
  },
  {
    label: 'bad PADDLE_ENV',
    env: { PADDLE_API_KEY: 'pdl_gate', PADDLE_WEBHOOK_SECRET: PADDLE, PADDLE_ENV: 'staging' },
    steps: [
      { name: 'signup: paddle buyer', method: 'POST', path: '/api/auth/signup', as: 'b', body: { email: 'buyer@paddle.test', password: PW, orgName: 'Paddle Org' }, expect: 200 },
      { name: 'billing checkout: PADDLE_ENV must be sandbox or production', method: 'POST', path: '/api/orgs/{org:Paddle Org}/billing/checkout', as: 'b', body: { termsVersion: 'v1' }, expect: 500 },
      paddle('PADDLE_ENV must be sandbox or production', { event_id: 'q1' }, 500),
    ],
  },
];
