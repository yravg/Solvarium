// Real payment providers (decision D3): Xendit (Indonesia, IDR) and Paddle (international, USD).
// No network and no real keys: synthetic payloads in the documented shapes, a recording transport, throwaway
// in-memory databases. The payload and request shapes come from the providers' public docs and are NOT verified
// against a live sandbox (see the header of server/billing/xendit.mjs and paddle.mjs and the PR body).
// Usage: npm run test:billing-providers
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import { openDb, openTestDb, isPgUrl } from '../../server/db/index.mjs';
import { importProject, auditLog, isReadOnly } from '../../server/plans.mjs';
import { handleWebhook, billingSummary } from '../../server/billing.mjs';
import { billingDetails } from '../../server/billing/meta.mjs';
import { paddleProvider, paddleHeader, parseSignatureHeader } from '../../server/billing/paddle.mjs';
import { xenditProvider } from '../../server/billing/xendit.mjs';
import { providerNameFor, configured, startCheckout, buildProvider } from '../../server/billing/providers.mjs';
import { safeEqual, ProviderError } from '../../server/billing/common.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { PLANS, priceFor, currencyForCountry, formatMoney } from '../../app/src/billing/plans.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const MON = Date.UTC(2026, 8, 28, 9);            // the clock of every handler call
const PG = isPgUrl(process.env.DATABASE_URL);
const dbs = [];
const fresh = async () => { const db = await openTestDb(); await db.run("UPDATE plans SET active_limit = 2 WHERE tier = 'free'"); dbs.push(db); return db; }; // free pinned to 2: the downgrade cases below need a small cap (the seeded 20 is asserted in test-server)
// :memory: SQLite, or a private PostgreSQL schema when DATABASE_URL is a postgres:// URL
const account = async (db) => Number((await db.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', 'Org', new Date(MON).toISOString())).id);
console.log(PG ? 'database: PostgreSQL (private schema per suite)' : 'database: SQLite');
const threeProjects = async (db, acc) => { for (const s of ['A', 'B', 'C']) await importProject(db, { accountId: acc, user: 'ana', identity: { short: s }, now: MON }); };
const tmpKeys = { XENDIT_SECRET_KEY: 'test-xendit-secret', XENDIT_WEBHOOK_TOKEN: 'test-xendit-token', PADDLE_API_KEY: 'test-paddle-key', PADDLE_WEBHOOK_SECRET: 'test-paddle-secret', PADDLE_PRICE_ID_PRO: 'pri_test_pro' };
// A transport that records every call and answers from a table keyed by "METHOD /path".
const recorder = (answers) => { const calls = []; const t = async (url, o) => { const u = new URL(url); calls.push({ method: o.method, host: u.origin, path: u.pathname, headers: o.headers, body: o.body ? JSON.parse(o.body) : null }); const a = answers[o.method + ' ' + u.pathname]; return typeof a === 'function' ? a(o) : a || { status: 404, json: { error: 'unexpected' } }; }; t.calls = calls; return t; };

console.log('plans: one price per currency, both final (D4 closed 2026-11-08)');
{
  ok(priceFor('pro', 'USD').amount === 29 && priceFor('pro', 'IDR').amount === 399000, 'Pro: USD 29 and IDR 399,000 a month');
  ok(!priceFor('pro', 'USD').draft && !priceFor('pro', 'IDR').draft && !PLANS.pro.draft, 'neither price is flagged draft');
  ok(PLANS.pro.price === 29 && PLANS.pro.currency === 'USD', 'the single-price fields keep the USD default for older callers');
  ok(priceFor('pro', 'EUR') === null && priceFor('team', 'USD') === null, 'no price for an unlisted currency or a tier that is not on sale');
  ok(currencyForCountry('ID') === 'IDR' && currencyForCountry('id') === 'IDR' && ['US', 'SG', 'DE', '', null, 'XX'].every(c => currencyForCountry(c) === 'USD'), 'country ID bills in IDR, every other country (or none) in USD');
  ok(formatMoney(399000, 'IDR') === '399,000 IDR' && formatMoney(29, 'USD') === '29 USD' && formatMoney(29.5, 'USD') === '29.50 USD', 'money text is fixed-format, independent of the runtime locale');
}

console.log('country routing');
{
  const none = {}, both = { ...tmpKeys }, onlyPaddle = { PADDLE_API_KEY: 'k', PADDLE_WEBHOOK_SECRET: 's' }, onlyXendit = { XENDIT_SECRET_KEY: 'k', XENDIT_WEBHOOK_TOKEN: 't' };
  ok(['ID', 'US', undefined].every(c => providerNameFor(c, none) === 'sandbox'), 'no keys: sandbox for every country');
  ok(providerNameFor('ID', both) === 'xendit' && providerNameFor('id', both) === 'xendit', 'ID goes to Xendit when its keys are set');
  ok(['US', 'SG', 'GB', 'DE', 'AU', '', undefined].every(c => providerNameFor(c, both) === 'paddle'), 'every other country goes to Paddle');
  ok(providerNameFor('ID', onlyPaddle) === 'sandbox' && providerNameFor('US', onlyXendit) === 'sandbox', 'a provider without keys never takes the other one\'s customers: sandbox');
  ok(!configured({ XENDIT_SECRET_KEY: 'k' }).xendit && !configured({ PADDLE_API_KEY: 'k' }).paddle && configured(both).xendit && configured(both).paddle, 'a provider is live only with every variable it needs');
  ok(configured({ XENDIT_SECRET_KEY: '  ', XENDIT_WEBHOOK_TOKEN: '' }).xendit === false, 'blank variables count as unset');
  let threw = false; try { buildProvider('paddle', { ...both, PADDLE_ENV: 'staging' }); } catch { threw = true; }
  ok(threw && buildProvider('paddle', both).mode === 'test' && buildProvider('paddle', { ...both, PADDLE_ENV: 'production' }).mode === 'live', 'PADDLE_ENV is sandbox (default, test mode) or production (live); anything else is refused');
  ok(buildProvider('xendit', { ...both, XENDIT_SECRET_KEY: 'xnd_development_synthetic' }).mode === 'test' && buildProvider('xendit', { ...both, XENDIT_SECRET_KEY: 'xnd_production_synthetic' }).mode === 'live', 'Xendit mode follows the key kind (development / production)');
}

console.log('constant-time compare');
{
  ok(safeEqual('abc', 'abc') && !safeEqual('abc', 'abd') && !safeEqual('abc', 'abcd') && !safeEqual('abc', '') && !safeEqual('abc', undefined) && safeEqual('', ''), 'equal strings match; a different value, length, empty or missing one does not');
}

console.log('Paddle: webhook signature (Paddle-Signature: ts + h1 over "ts:rawBody")');
{
  const S = 'pdl_ntfset_synthetic';
  const ts = Math.floor(MON / 1000), now = () => MON;
  const p = paddleProvider({ webhookSecret: S, now });
  const raw = JSON.stringify({ event_id: 'evt_1', event_type: 'subscription.updated', occurred_at: '2026-09-28T09:00:00Z', data: {} });
  ok(p.verify(raw, paddleHeader(S, raw, ts)), 'a valid signature is accepted');
  ok(paddleHeader(S, raw, ts) === `ts=${ts};h1=${createHmac('sha256', S).update(`${ts}:${raw}`).digest('hex')}`, 'h1 is HMAC-SHA256 of "ts:rawBody" in hex (the formula the docs give)');
  ok(!p.verify(raw, paddleHeader('another-secret', raw, ts)), 'wrong secret: refused');
  ok(!p.verify(raw.replace('evt_1', 'evt_2'), paddleHeader(S, raw, ts)), 'tampered body: refused');
  ok(!p.verify(raw, paddleHeader(S, raw, ts - 301)) && !p.verify(raw, paddleHeader(S, raw, ts + 301)), 'stale or future timestamp (beyond 300 s): refused');
  ok(p.verify(raw, paddleHeader(S, raw, ts - 299)), 'a timestamp inside the tolerance is accepted');
  ok(!p.verify(raw, `ts=${ts - 1};h1=${paddleHeader(S, raw, ts).split('h1=')[1]}`), 'a valid h1 with a different ts (ts swapped to dodge the window) is refused');
  ok(!p.verify(raw, '') && !p.verify(raw, undefined) && !p.verify(raw, 'garbage') && !p.verify(raw, `ts=${ts}`) && !p.verify(raw, 'h1=abc') && !p.verify(raw, `ts=abc;h1=00`), 'missing, malformed or incomplete header: refused');
  const good = paddleHeader(S, raw, ts).split('h1=')[1];
  ok(p.verify(raw, `ts=${ts};h1=${'0'.repeat(64)};h1=${good}`) && !p.verify(raw, `ts=${ts};h1=${'0'.repeat(64)};h1=${'1'.repeat(64)}`), 'two h1 values (secret rotation): either may match, neither matching is refused');
  ok(!p.verify(raw, `ts=${ts};h1=${good.slice(0, 10)}`) && !p.verify(raw, `ts=${ts};h1=${good}00`), 'a truncated or extended h1 is refused');
  ok(JSON.stringify(parseSignatureHeader(' ts=1 ; h1=aa ;h1=bb ')) === '{"ts":"1","h1":["aa","bb"]}', 'the header parser tolerates spaces and repeated h1');
  // replay: the same signed delivery sent again
  const db = await fresh(), acc = (await account(db));
  const prov = paddleProvider({ webhookSecret: S, now });
  const body = JSON.stringify({ event_id: 'evt_r', event_type: 'subscription.activated', occurred_at: '2026-09-28T09:00:00Z', data: { id: 'sub_r', status: 'active', currency_code: 'USD', next_billed_at: '2026-10-28T09:00:00Z', custom_data: { account_id: String(acc) } } });
  const h = paddleHeader(S, body, ts);
  ok((await handleWebhook(db, prov, body, h, { now: MON })).result === 'applied', 'replay setup: the first delivery is applied');
  ok((await handleWebhook(db, prov, body, h, { now: MON })).result === 'duplicate', 'replay inside the window: same event ID, answered duplicate, nothing applied twice');
  const later = paddleProvider({ webhookSecret: S, now: () => MON + 10 * 60 * 1000 });
  const r = (await handleWebhook(db, later, body, h, { now: MON }));
  ok(r.status === 401 && r.result === 'bad signature', 'replay after the window: the old signature is refused (401)');
  ok((await db.get('SELECT COUNT(*) AS n FROM webhook_events')).n === 1, 'only one event row was ever written');
}

console.log('Paddle: events, ordering, idempotency');
{
  const S = 'pdl_ntfset_synthetic', ts = Math.floor(MON / 1000);
  const db = await fresh(), acc = (await account(db));
  const prov = paddleProvider({ webhookSecret: S, now: () => MON });
  const sub = (status, o = {}) => ({ id: 'sub_01', status, currency_code: 'USD', next_billed_at: '2026-10-28T09:00:00Z', scheduled_change: null, custom_data: { account_id: String(acc) }, ...o });
  const txn = (id, o = {}) => ({ id, status: 'completed', currency_code: 'USD', billed_at: '2026-09-28T09:00:00Z', created_at: '2026-09-28T08:59:00Z', subscription_id: 'sub_01', custom_data: { account_id: String(acc) }, details: { totals: { grand_total: '2900' } }, ...o });
  const ev = (id, type, at, data) => JSON.stringify({ event_id: id, event_type: type, occurred_at: at, notification_id: 'ntf_' + id, data });
  const send = async (raw, header) => (await handleWebhook(db, prov, raw, header === undefined ? paddleHeader(S, raw, ts) : header, { now: MON }));
  (await threeProjects(db, acc));
  ok((await send(ev('e1', 'subscription.created', '2026-09-28T09:00:00Z', sub('trialing')))).result === 'applied' && (await billingSummary(db, acc)).tier === 'pro', 'subscription.created (trialing) starts Pro as active');
  ok((await send(ev('e2', 'subscription.activated', '2026-09-28T09:00:05Z', sub('active')))).result === 'applied' && (await billingSummary(db, acc)).subscription.status === 'active', 'subscription.activated: active');
  const done = ev('e3', 'transaction.completed', '2026-09-28T09:00:06Z', txn('txn_01'));
  ok((await send(done)).result === 'applied' && (await send(done)).result === 'duplicate', 'transaction.completed is applied once; a repeat delivery is a duplicate');
  const sum = (await billingSummary(db, acc));
  ok(sum.invoices.length === 1 && sum.invoices[0].amount_cents === 2900 && sum.invoices[0].currency === 'USD' && sum.invoices[0].status === 'paid', 'the invoice: 2900 cents (29.00) USD, paid');
  ok((await billingDetails(db, acc)).invoiceProviders.txn_01 === 'paddle' && (await billingDetails(db, acc)).provider === 'paddle' && (await billingDetails(db, acc)).currency === 'USD', 'provider and currency are recorded on the subscription and the invoice');
  (await send(ev('e4', 'subscription.updated', '2026-10-01T09:00:00Z', sub('active', { scheduled_change: { action: 'cancel', effective_at: '2026-10-28T09:00:00Z' } }))));
  const s4 = (await billingSummary(db, acc)).subscription;
  ok(s4.cancel_at_period_end === 1 || s4.cancel_at_period_end === true, 'a scheduled cancellation sets cancel at period end');
  ok((await billingSummary(db, acc)).tier === 'pro' && s4.renews_at === '2026-10-28T09:00:00Z', 'and Pro stays until that date');
  ok((await send(ev('e5', 'subscription.past_due', '2026-10-05T09:00:00Z', sub('past_due')))).result === 'applied' && (await billingSummary(db, acc)).subscription.status === 'past_due' && (await billingSummary(db, acc)).tier === 'pro', 'subscription.past_due keeps the paid plan, state past_due');
  ok((await send(ev('e6', 'subscription.canceled', '2026-10-28T09:00:00Z', sub('canceled', { next_billed_at: null })))).result === 'applied', 'subscription.canceled is applied');
  ok((await billingSummary(db, acc)).tier === 'free' && (await isReadOnly(db, 3)) && !(await isReadOnly(db, 1)) && (await billingSummary(db, acc)).subscription.renews_at === null, 'canceled: back to free, projects beyond 2 read-only, no renewal date');
  const late = (await send(ev('e7', 'subscription.updated', '2026-10-15T09:00:00Z', sub('active'))));
  ok(late.result === 'stale' && (await billingSummary(db, acc)).tier === 'free', 'an older update delivered after the cancellation is stale and does not bring Pro back');
  ok((await send(ev('e8', 'transaction.completed', '2026-10-02T09:00:00Z', txn('txn_00', { billed_at: '2026-10-02T09:00:00Z' })))).result === 'applied' && (await billingSummary(db, acc)).invoices.length === 2, 'an out-of-order transaction still records its invoice');
  ok((await send(ev('e9', 'transaction.payment_failed', '2026-10-28T09:01:00Z', txn('txn_02', { status: 'past_due' })))).result === 'applied' && (await billingSummary(db, acc)).invoices.find(i => i.id === 'txn_02').status === 'failed', 'transaction.payment_failed records a failed invoice');
  ok((await send(ev('e10', 'address.created', '2026-10-28T09:02:00Z', { id: 'add_1' }))).result === 'ignored' && (await send(ev('e11', 'subscription.updated', '2026-10-28T09:03:00Z', sub('active', { custom_data: {} })))).result === 'ignored', 'an event type we do not handle, or one without our account ID, is answered 200 ignored (no retry storm) and changes nothing');
  ok((await send(ev('e12', 'subscription.updated', '2026-10-29T09:00:00Z', sub('mystery')))).status === 400, 'an unknown subscription status is a bad payload (400)');
  ok((await send(ev('e13', 'subscription.updated', '2026-10-29T09:00:00Z', sub('active')), 'ts=1;h1=00')).status === 401, 'a bad signature is refused (401) before anything is parsed');
  ok((await send('{not json', 'ts=1;h1=00')).status === 401 && (await send('{not json')).status === 400, 'signed garbage is a bad payload (400)');
  ok((await auditLog(db, acc)).filter(r => r.action === 'plan').every(r => r.user === 'billing:paddle'), 'plan changes from Paddle are audited as billing:paddle');
  // pause and trialing mapping, via parse
  const parse = (type, data) => prov.parse(ev('p', type, '2026-10-30T09:00:00Z', data));
  ok(parse('subscription.updated', sub('paused')).subscription.status === 'canceled' && parse('subscription.updated', sub('trialing')).subscription.status === 'active', 'paused maps to canceled, trialing to active');
  ok(parse('subscription.activated', sub('active')).subscription.currency === 'USD' && parse('subscription.created', sub('active', { custom_data: { account_id: String(acc), tier: 'pro' } })).subscription.tier === 'pro', 'the subscription carries its currency and tier');
}

console.log('Paddle: checkout request');
{
  const t = recorder({ 'POST /transactions': { status: 201, json: { data: { id: 'txn_new', status: 'draft', checkout: { url: 'https://pay.paddle.test/checkout?_ptxn=txn_new' } } } } });
  const p = paddleProvider({ apiKey: 'test-paddle-key', webhookSecret: 's', env: 'sandbox', priceIdPro: 'pri_test_pro', transport: t });
  const out = await p.checkout({ accountId: 7, tier: 'pro', termsVersion: 'terms@1', price: priceFor('pro', 'USD') });
  const c = t.calls[0];
  ok(c.host === 'https://sandbox-api.paddle.com' && c.path === '/transactions' && c.method === 'POST', 'sandbox PADDLE_ENV calls sandbox-api.paddle.com POST /transactions');
  ok(c.headers.authorization === 'Bearer test-paddle-key' && c.headers['paddle-version'] === '1', 'bearer key and Paddle-Version header');
  ok(c.body.items[0].price_id === 'pri_test_pro' && c.body.items[0].quantity === 1 && c.body.custom_data.account_id === '7' && c.body.custom_data.terms_version === 'terms@1', 'one item of the Pro price ID; the account ID and the accepted terms ride in custom_data');
  ok(out.checkoutUrl.startsWith('https://pay.paddle.test/') && out.providerRef === 'txn_new' && out.currency === 'USD' && out.amountCents === 2900, 'returns the hosted checkout URL, the transaction ID, USD and the draft price');
  const tp = recorder({ 'POST /transactions': { status: 201, json: { data: { id: 'txn_x', checkout: { url: 'u' } } } } });
  await paddleProvider({ apiKey: 'k', webhookSecret: 's', env: 'production', priceIdPro: 'p', transport: tp }).checkout({ accountId: 1, price: priceFor('pro', 'USD') });
  ok(tp.calls[0].host === 'https://api.paddle.com', 'production calls api.paddle.com');
  const bad = recorder({ 'POST /transactions': { status: 403, json: { error: { code: 'forbidden', detail: 'no' } } } });
  let err = null; try { await paddleProvider({ apiKey: 'SECRET-KEY-VALUE', webhookSecret: 's', priceIdPro: 'p', transport: bad }).checkout({ accountId: 1 }); } catch (e) { err = e; }
  ok(err instanceof ProviderError && err.status === 403 && !String(err.message + JSON.stringify(err.body)).includes('SECRET-KEY-VALUE'), 'a provider error becomes a ProviderError (status kept) that never contains the key');
  let e2 = null; try { await paddleProvider({ webhookSecret: 's', priceIdPro: 'p', transport: t }).checkout({ accountId: 1 }); } catch (e) { e2 = e; }
  let e3 = null; try { await paddleProvider({ apiKey: 'k', webhookSecret: 's', transport: t }).checkout({ accountId: 1 }); } catch (e) { e3 = e; }
  ok(e2 instanceof ProviderError && e3 instanceof ProviderError, 'no API key or no price ID: refused before any request');
  const nourl = recorder({ 'POST /transactions': { status: 201, json: { data: { id: 'txn_y', checkout: null } } } });
  let e4 = null; try { await paddleProvider({ apiKey: 'k', webhookSecret: 's', priceIdPro: 'p', transport: nourl }).checkout({ accountId: 1 }); } catch (e) { e4 = e; }
  ok(e4 instanceof ProviderError && /payment link/.test(e4.message), 'no checkout URL (no default payment link in Paddle): a clear error');
}

console.log('Xendit: callback token');
{
  const p = xenditProvider({ secretKey: 'test-xendit-secret', webhookToken: 'test-xendit-token' });
  ok(p.verify('{}', 'test-xendit-token'), 'the right callback token is accepted');
  ok(!p.verify('{}', 'wrong-token') && !p.verify('{}', 'test-xendit-toke') && !p.verify('{}', 'test-xendit-token-x') && !p.verify('{}', '') && !p.verify('{}', undefined), 'wrong, shorter, longer, empty or missing token: refused');
  let threw = false; try { xenditProvider({ secretKey: 'k' }); } catch { threw = true; }
  ok(threw, 'a Xendit provider without a webhook token cannot be built (no open endpoint by mistake)');
}

console.log('Xendit: events, ordering, idempotency');
{
  const T = 'test-xendit-token';
  const db = await fresh(), acc = (await account(db));
  const prov = xenditProvider({ secretKey: 'test-xendit-secret', webhookToken: T });
  const send = async (o) => { const raw = JSON.stringify(o); return (await handleWebhook(db, prov, raw, T, { now: MON })); };
  const rec = (event, created, d) => ({ event, business_id: 'biz_1', created, data: { reference_id: `schedmate-acct-${acc}-1`, currency: 'IDR', ...d } });
  (await threeProjects(db, acc));
  const act = rec('recurring.plan.activated', '2026-09-28T09:00:00Z', { id: 'repl_1', status: 'ACTIVE' });
  ok((await send(act)).result === 'applied' && (await send(act)).result === 'duplicate', 'recurring.plan.activated is applied once, a repeat is a duplicate');
  ok((await billingSummary(db, acc)).tier === 'pro' && (await billingSummary(db, acc)).subscription.status === 'active', 'activation: Pro, active');
  const paid = rec('recurring.cycle.succeeded', '2026-09-28T09:00:10Z', { id: 'cycle_1', plan_id: 'repl_1', status: 'SUCCEEDED', amount: 399000, scheduled_timestamp: '2026-09-28T09:00:00Z' });
  ok((await send(paid)).result === 'applied', 'recurring.cycle.succeeded (paid) is applied');
  const sum = (await billingSummary(db, acc));
  ok(sum.invoices.length === 1 && sum.invoices[0].amount_cents === 39900000 && sum.invoices[0].currency === 'IDR' && sum.invoices[0].status === 'paid', 'the invoice: IDR 399,000 (stored as 39,900,000 hundredths), paid');
  ok(sum.subscription.renews_at === '2026-10-28T09:00:00.000Z', 'the renewal date is one month after the cycle');
  ok((await billingDetails(db, acc)).provider === 'xendit' && (await billingDetails(db, acc)).currency === 'IDR' && (await billingDetails(db, acc)).invoiceProviders.cycle_1 === 'xendit', 'provider and currency are recorded on the subscription and the invoice');
  ok((await db.get('SELECT provider_sub_id FROM subscriptions WHERE account_id = ?', acc)).provider_sub_id === 'repl_1', 'the plan ID is kept as the subscription ID');
  const failed = rec('recurring.cycle.failed', '2026-10-28T09:00:00Z', { id: 'cycle_2', plan_id: 'repl_1', status: 'FAILED', amount: 399000, scheduled_timestamp: '2026-10-28T09:00:00Z' });
  ok((await send(failed)).result === 'applied' && (await billingSummary(db, acc)).subscription.status === 'past_due' && (await billingSummary(db, acc)).tier === 'pro', 'recurring.cycle.failed: past_due, plan kept while Xendit retries');
  ok((await billingSummary(db, acc)).invoices.find(i => i.id === 'cycle_2').status === 'failed', 'and the failed charge is on the invoice list as failed');
  const cancel = rec('recurring.plan.inactivated', '2026-11-05T09:00:00Z', { id: 'repl_1', status: 'INACTIVE' });
  ok((await send(cancel)).result === 'applied' && (await billingSummary(db, acc)).tier === 'free' && (await isReadOnly(db, 3)) && !(await isReadOnly(db, 1)), 'recurring.plan.inactivated (cancelled): free, projects beyond 2 read-only');
  ok((await send(rec('recurring.cycle.succeeded', '2026-10-29T09:00:00Z', { id: 'cycle_late', plan_id: 'repl_1', amount: 399000 }))).result === 'stale' && (await billingSummary(db, acc)).tier === 'free', 'a payment event older than the cancellation is stale: Pro does not come back');
  ok((await billingSummary(db, acc)).invoices.some(i => i.id === 'cycle_late'), 'but its invoice is still recorded');
  // invoice callbacks (fallback flow)
  const inv = (status, o = {}) => ({ id: 'inv_x', external_id: `schedmate-acct-${acc}-99`, status, amount: 399000, currency: 'IDR', updated: '2026-11-10T09:00:00Z', created: '2026-11-10T08:00:00Z', ...o });
  const exp = (await send(inv('EXPIRED')));
  ok(exp.result === 'applied' && (await billingSummary(db, acc)).tier === 'free' && (await billingSummary(db, acc)).invoices.find(i => i.id === 'inv_x').status === 'failed', 'invoice EXPIRED: a failed invoice, no plan change');
  ok((await send(inv('PAID', { paid_at: '2026-11-10T09:30:00Z', paid_amount: 399000, updated: '2026-11-10T09:30:00Z' }))).result === 'applied' && (await billingSummary(db, acc)).tier === 'pro', 'invoice PAID (a later event): Pro, the same invoice becomes paid');
  ok((await billingSummary(db, acc)).invoices.find(i => i.id === 'inv_x').status === 'paid' && (await billingSummary(db, acc)).subscription.renews_at === '2026-12-10T09:30:00.000Z', 'the invoice row is updated in place; renewal one month after payment');
  ok((await send(inv('SETTLED', { paid_at: '2026-11-10T09:30:00Z', updated: '2026-11-10T09:31:00Z' }))).result === 'applied', 'SETTLED counts as paid too');
  ok((await send(rec('recurring.cycle.created', '2026-11-11T09:00:00Z', { id: 'c9', plan_id: 'repl_1' }))).result === 'ignored', 'an event type we do not handle is ignored (200)');
  ok((await send({ event: 'recurring.plan.activated', created: '2026-11-12T09:00:00Z', data: { id: 'repl_z', reference_id: 'someone-else' } })).result === 'ignored', 'no account in the reference: ignored');
  ok((await handleWebhook(db, prov, '{}', 'bad', { now: MON })).status === 401 && (await handleWebhook(db, prov, '{nope', T, { now: MON })).status === 400, 'bad token 401; malformed body 400');
  ok((await auditLog(db, acc)).filter(r => r.action === 'plan').every(r => r.user === 'billing:xendit'), 'plan changes from Xendit are audited as billing:xendit');
}

console.log('Xendit: checkout request');
{
  const price = priceFor('pro', 'IDR');
  const t = recorder({
    'POST /customers': { status: 201, json: { id: 'cust-1' } },
    'POST /recurring/plans': { status: 201, json: { id: 'repl_new', status: 'REQUIRES_ACTION', actions: [{ action: 'AUTH', url: 'https://checkout.xendit.test/auth/1' }] } },
  });
  const p = xenditProvider({ secretKey: 'test-xendit-secret', webhookToken: 't', transport: t, now: () => MON });
  const out = await p.checkout({ accountId: 7, email: 'ana@example.com', price, returnUrl: 'https://app.example/', termsVersion: 'terms@1' });
  const [cust, plan] = t.calls;
  ok(cust.host === 'https://api.xendit.co' && cust.headers.authorization === 'Basic ' + Buffer.from('test-xendit-secret:').toString('base64'), 'HTTP Basic auth with the secret key as user name');
  ok(cust.body.email === 'ana@example.com' && cust.body.type === 'INDIVIDUAL', 'a customer is created for the buyer');
  ok(plan.body.customer_id === 'cust-1' && plan.body.currency === 'IDR' && plan.body.amount === 399000 && plan.body.schedule.interval === 'MONTH' && plan.body.schedule.interval_count === 1 && plan.body.recurring_action === 'PAYMENT', 'a monthly recurring plan of IDR 399000');
  ok(/^schedmate-acct-7-/.test(plan.body.reference_id) && plan.body.metadata.account_id === '7' && plan.body.metadata.terms_version === 'terms@1', 'the account ID is in the plan reference and metadata, with the accepted terms');
  ok(plan.body.success_return_url === 'https://app.example/?checkout=ok' && plan.body.failure_return_url === 'https://app.example/?checkout=failed', 'return URLs');
  ok(out.checkoutUrl === 'https://checkout.xendit.test/auth/1' && out.providerRef === 'repl_new' && out.currency === 'IDR' && out.amountCents === 39900000, 'returns the authorisation URL, the plan ID, IDR and the draft price');
  const ti = recorder({ 'POST /v2/invoices': { status: 200, json: { id: 'inv_new', invoice_url: 'https://checkout.xendit.test/web/inv_new', status: 'PENDING' } } });
  const oi = await xenditProvider({ secretKey: 'k', webhookToken: 't', flow: 'invoice', transport: ti, now: () => MON }).checkout({ accountId: 7, email: 'a@b.co', price });
  ok(ti.calls.length === 1 && ti.calls[0].body.amount === 399000 && ti.calls[0].body.currency === 'IDR' && /^schedmate-acct-7-/.test(ti.calls[0].body.external_id) && oi.checkoutUrl.endsWith('inv_new'), 'invoice flow: one /v2/invoices call of IDR 399000, returns the invoice URL');
  let e1 = null; try { await p.checkout({ accountId: 1, email: 'a@b.co', price: priceFor('pro', 'USD') }); } catch (e) { e1 = e; }
  ok(e1 instanceof ProviderError, 'a non-IDR price is refused');
  const bad = recorder({ 'POST /customers': { status: 401, json: { error_code: 'INVALID_API_KEY' } } });
  let e2 = null; try { await xenditProvider({ secretKey: 'SECRET-KEY-VALUE', webhookToken: 't', transport: bad }).checkout({ accountId: 1, email: 'a@b.co', price }); } catch (e) { e2 = e; }
  ok(e2 instanceof ProviderError && e2.status === 401 && !String(e2.message + JSON.stringify(e2.body)).includes('SECRET-KEY-VALUE'), 'a Xendit error becomes a ProviderError without the key');
}

console.log('startCheckout: provider chosen per checkout');
{
  const t = recorder({
    'POST /customers': { status: 201, json: { id: 'cust-1' } },
    'POST /recurring/plans': { status: 201, json: { id: 'repl_1', actions: [{ action: 'AUTH', url: 'https://x.test/a' }] } },
    'POST /transactions': { status: 201, json: { data: { id: 'txn_1', checkout: { url: 'https://p.test/c' } } } },
  });
  const args = { accountId: 1, email: 'a@b.co', termsVersion: 'terms@1' };
  const id = await startCheckout(tmpKeys, { ...args, country: 'ID' }, { transport: t });
  const us = await startCheckout(tmpKeys, { ...args, country: 'US' }, { transport: t });
  ok(id.provider === 'xendit' && id.currency === 'IDR' && id.amountCents === 39900000 && !id.draft && id.mode === 'test', 'Indonesia: Xendit, IDR 399,000, draft');
  ok(us.provider === 'paddle' && us.currency === 'USD' && us.amountCents === 2900 && !us.draft && us.mode === 'test', 'elsewhere: Paddle, USD 29, draft, test mode (PADDLE_ENV unset = sandbox)');
  const sb = await startCheckout({}, { ...args, country: 'ID' }, { transport: t });
  const sbUs = await startCheckout({}, { ...args, country: 'US' }, { transport: t });
  ok(sb.provider === 'sandbox' && sb.currency === 'IDR' && sb.checkoutUrl === null && sbUs.provider === 'sandbox' && sbUs.currency === 'USD' && t.calls.length === 3, 'no keys: sandbox, the price still in the buyer\'s currency, and no request leaves the server');
  let e1 = null; try { await startCheckout(tmpKeys, { accountId: 1, email: 'a@b.co', country: 'US' }, { transport: t }); } catch (e) { e1 = e; }
  ok(e1 && e1.message === 'terms_not_accepted', 'checkout needs the accepted legal versions, as the browser sandbox does');
  let e2 = null; try { await startCheckout(tmpKeys, { ...args, tier: 'team', country: 'US' }, { transport: t }); } catch (e) { e2 = e; }
  ok(e2 && e2.message === 'not_buyable', 'only Pro is on sale');
}

console.log('HTTP: quote, checkout and webhook routes');
{
  const mailer = memoryMailer();
  const db = await fresh();
  const t = recorder({
    'POST /customers': { status: 201, json: { id: 'cust-1' } },
    'POST /recurring/plans': { status: 201, json: { id: 'repl_http', actions: [{ action: 'AUTH', url: 'https://x.test/a' }] } },
    'POST /transactions': { status: 201, json: { data: { id: 'txn_http', checkout: { url: 'https://p.test/c' } } } },
    'POST /subscriptions/sub_h/cancel': { status: 200, json: { data: { id: 'sub_h' } } },
    'PATCH /subscriptions/sub_h': { status: 200, json: { data: { id: 'sub_h' } } },
  });
  const clock = { t: MON };
  const srv = createServer(createApp({ db, mailer, now: () => clock.t, appUrl: 'https://app.example', billing: { env: tmpKeys, transport: t } }));
  const srvOff = createServer(createApp({ db: await fresh(), mailer: memoryMailer(), now: () => clock.t }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); await new Promise(r => srvOff.listen(0, '127.0.0.1', r));
  const call = async (port, method, path, body, session, headers = {}, raw) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: raw !== undefined ? raw : body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, cookie: res.headers.get('set-cookie') || '' };
  };
  try {
    const P = srv.address().port;
    const linkFrom = (to) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); return /signin=([\w-]+)/.exec(m.text)[1]; };
    const signIn = async (email) => { await call(P, 'POST', '/api/auth/link', { email }); const r = await call(P, 'POST', '/api/auth/signin', { token: linkFrom(email), name: 'x' }); return /sm_session=([^;]+)/.exec(r.cookie)[1]; };
    const ana = await signIn('ana@example.com');
    const org = (await call(P, 'POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
    const vi = await signIn('vi@example.com');
    const inv = await call(P, 'POST', `/api/orgs/${org}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
    await call(P, 'POST', '/api/invites/accept', { token: inv.body.token }, vi);
    const stranger = await signIn('eve@example.com');

    const q = await call(P, 'GET', `/api/orgs/${org}/billing/quote?country=ID`, null, ana);
    ok(q.status === 200 && q.body.provider === 'xendit' && q.body.currency === 'IDR' && q.body.amountCents === 39900000 && !q.body.draft, 'quote for ID: Xendit, IDR, draft');
    const q2 = await call(P, 'GET', `/api/orgs/${org}/billing/quote?country=GB`, null, vi);
    ok(q2.body.provider === 'paddle' && q2.body.currency === 'USD' && q2.body.amountCents === 2900, 'quote for GB (any member): Paddle, USD');
    ok((await call(P, 'GET', `/api/orgs/${org}/billing/quote`, null, stranger)).status === 404 && (await call(P, 'GET', `/api/orgs/${org}/billing`, null)).status === 401, 'a stranger gets 404, no session 401');

    const co = await call(P, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'ana@example.com', country: 'ID', termsVersion: 'terms@1' }, ana);
    ok(co.status === 200 && co.body.provider === 'xendit' && co.body.checkoutUrl === 'https://x.test/a' && co.body.currency === 'IDR', 'owner checkout for ID answers the Xendit URL');
    ok(t.calls.find(c => c.path === '/recurring/plans').body.success_return_url === 'https://app.example/?checkout=ok' && t.calls.find(c => c.path === '/recurring/plans').body.metadata.account_id === String(org), 'the return URL comes from the server APP_URL, the account from the path (not from the request body)');
    const co2 = await call(P, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'ana@example.com', country: 'SG', termsVersion: 'terms@1' }, ana);
    ok(co2.body.provider === 'paddle' && co2.body.checkoutUrl === 'https://p.test/c' && co2.body.currency === 'USD', 'owner checkout for SG answers the Paddle URL');
    ok((await call(P, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'ana@example.com', country: 'SG' }, ana)).status === 400, 'no accepted terms: 400');
    ok((await call(P, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'nope', country: 'SG', termsVersion: 'x' }, ana)).status === 400, 'no usable email: 400');
    ok((await call(P, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'v@example.com', country: 'SG', termsVersion: 'x' }, vi)).status === 403, 'a viewer cannot start a checkout (403)');
    const tBad = recorder({ 'POST /transactions': { status: 500, json: { error: 'boom' } } });
    const srvBad = createServer(createApp({ db, mailer, now: () => clock.t, billing: { env: tmpKeys, transport: tBad } }));
    await new Promise(r => srvBad.listen(0, '127.0.0.1', r));
    const errLog = console.error; console.error = () => {};
    const bad = await call(srvBad.address().port, 'POST', `/api/orgs/${org}/billing/checkout`, { email: 'ana@example.com', country: 'SG', termsVersion: 'x' }, ana);
    console.error = errLog; srvBad.close();
    ok(bad.status === 502 && !JSON.stringify(bad.body).includes('boom'), 'a provider failure is a 502 that does not leak the provider body');
    const off = await call(srvOff.address().port, 'POST', '/api/webhooks/billing/paddle', { a: 1 });
    ok(off.status === 404, 'a provider with no keys has no webhook endpoint (404)');

    // webhooks over HTTP: the raw body is what is verified
    const wh = (name, raw, headers) => call(P, 'POST', '/api/webhooks/billing/' + name, null, null, headers, raw);
    const act = JSON.stringify({ event_id: 'evt_h1', event_type: 'subscription.activated', occurred_at: '2026-09-28T09:00:00Z', data: { id: 'sub_h', status: 'active', currency_code: 'USD', next_billed_at: '2026-10-28T09:00:00Z', custom_data: { account_id: String(org) } } });
    const hdr = paddleHeader('test-paddle-secret', act, Math.floor(MON / 1000));
    ok((await wh('paddle', act, { 'paddle-signature': 'ts=1;h1=00' })).status === 401, 'paddle webhook with a bad signature: 401');
    const spaced = act.replace('{', '{ ');
    ok((await wh('paddle', spaced, { 'paddle-signature': hdr })).status === 401, 'a re-serialised body (whitespace changed) fails: the signature covers the exact bytes');
    const okR = await wh('paddle', act, { 'paddle-signature': hdr });
    ok(okR.status === 200 && okR.body.result === 'applied', 'paddle webhook, raw body as signed: applied');
    ok((await wh('paddle', act, { 'paddle-signature': hdr })).body.result === 'duplicate', 'delivered again: duplicate');
    const s = await call(P, 'GET', `/api/orgs/${org}/billing`, null, vi);
    ok(s.body.tier === 'pro' && s.body.provider === 'paddle' && s.body.currency === 'USD' && s.body.subscription.status === 'active', 'the billing summary (any member) shows Pro, provider and currency');
    // cancel / resume go through the provider client, then the stored flag follows
    const cc = await call(P, 'POST', `/api/orgs/${org}/billing/cancel`, {}, ana);
    const cancelCall = t.calls.find(c => c.path === '/subscriptions/sub_h/cancel');
    ok(cc.status === 200 && cc.body.subscription.cancel_at_period_end === true && cancelCall && cancelCall.body.effective_from === 'next_billing_period', 'cancel (owner): Paddle is told next billing period, the summary shows cancel at period end');
    const rc = await call(P, 'POST', `/api/orgs/${org}/billing/resume`, {}, ana);
    const resumeCall = t.calls.find(c => c.method === 'PATCH' && c.path === '/subscriptions/sub_h');
    ok(rc.status === 200 && rc.body.subscription.cancel_at_period_end === false && resumeCall && resumeCall.body.scheduled_change === null, 'resume (owner): the scheduled cancellation is removed at Paddle and in the summary');
    ok((await call(P, 'POST', `/api/orgs/${org}/billing/cancel`, {}, vi)).status === 403 && (await call(P, 'POST', `/api/orgs/${org}/billing/cancel`, {})).status === 401 && (await call(P, 'POST', `/api/orgs/${org}/billing/cancel`, {}, stranger)).status === 404, 'cancel: a viewer 403, no session 401, a stranger 404');
    const none = (await call(P, 'POST', '/api/orgs', { name: 'Org B' }, ana)).body.id;
    ok((await call(P, 'POST', `/api/orgs/${none}/billing/cancel`, {}, ana)).status === 404, 'cancel with no subscription: 404');
    const failT = recorder({ 'POST /subscriptions/sub_h/cancel': { status: 500, json: { error: 'boom' } } });
    const srvF = createServer(createApp({ db, mailer, now: () => clock.t, billing: { env: tmpKeys, transport: failT } })); await new Promise(r => srvF.listen(0, '127.0.0.1', r));
    const el = console.error; console.error = () => {};
    const cf = await call(srvF.address().port, 'POST', `/api/orgs/${org}/billing/cancel`, {}, ana); console.error = el; srvF.close();
    ok(cf.status === 502 && !JSON.stringify(cf.body).includes('boom') && (await call(P, 'GET', `/api/orgs/${org}/billing`, null, ana)).body.subscription.cancel_at_period_end === false, 'a provider failure on cancel: 502, nothing stored');
    const xc = JSON.stringify({ event: 'recurring.plan.inactivated', created: '2026-10-01T09:00:00Z', data: { id: 'repl_h', reference_id: `schedmate-acct-${org}-1`, status: 'INACTIVE' } });
    ok((await wh('xendit', xc, { 'x-callback-token': 'nope' })).status === 401 && (await wh('xendit', xc, {})).status === 401, 'xendit webhook without the right token: 401');
    ok((await wh('xendit', xc, { 'x-callback-token': 'test-xendit-token' })).body.result === 'applied' && (await call(P, 'GET', `/api/orgs/${org}/billing`, null, ana)).body.tier === 'free', 'xendit webhook with the token: applied (the later Xendit cancellation wins)');
    ok((await wh('xendit', '{not json', { 'x-callback-token': 'test-xendit-token' })).status === 400, 'xendit webhook with a malformed body: 400');
    ok((await call(P, 'POST', '/api/webhooks/billing/sandbox', { a: 1 })).status === 404, 'sandbox webhook is off without BILLING_SANDBOX_SECRET');
  } finally { srv.close(); srvOff.close(); }
}

console.log('cancel and resume through the provider clients');
{
  const t = recorder({ 'POST /subscriptions/sub_1/cancel': { status: 200, json: { data: {} } }, 'PATCH /subscriptions/sub_1': { status: 200, json: { data: {} } }, 'POST /recurring/plans/repl_1/deactivate': { status: 200, json: { id: 'repl_1', status: 'INACTIVE' } } });
  const pad = paddleProvider({ apiKey: 'k', webhookSecret: 's', env: 'sandbox', transport: t });
  await pad.cancel({ subscriptionId: 'sub_1' }); await pad.resume({ subscriptionId: 'sub_1' });
  ok(t.calls[0].host === 'https://sandbox-api.paddle.com' && t.calls[0].body.effective_from === 'next_billing_period' && t.calls[1].method === 'PATCH' && t.calls[1].body.scheduled_change === null && t.calls[0].headers.authorization === 'Bearer k', 'paddle: cancel at the next billing period, resume clears the scheduled change, sandbox host');
  const x = xenditProvider({ secretKey: 'k', webhookToken: 't', transport: t });
  await x.cancel({ subscriptionId: 'repl_1' });
  ok(t.calls[2].path === '/recurring/plans/repl_1/deactivate' && t.calls[2].headers.authorization.startsWith('Basic '), 'xendit: cancel deactivates the recurring plan');
  let e = null; try { await x.resume({ subscriptionId: 'repl_1' }); } catch (err) { e = err; }
  ok(e instanceof ProviderError && e.message === 'resume_not_supported', 'xendit: a deactivated plan cannot resume (a new checkout is needed)');
}

console.log('parallel deliveries (one database, many connections on PostgreSQL)');
{
  const ts = Math.floor(MON / 1000);
  const db = await fresh(), acc = await account(db);
  await threeProjects(db, acc);
  const pad = paddleProvider({ webhookSecret: 'pdl-par', now: () => MON }), xen = xenditProvider({ secretKey: 'k', webhookToken: 'tok' });
  const padRaw = (id, type, at, data) => JSON.stringify({ event_id: id, event_type: type, occurred_at: at, data: { id: 'sub_par', status: 'active', currency_code: 'USD', next_billed_at: '2026-10-28T09:00:00Z', custom_data: { account_id: String(acc) }, ...data } });
  const padSend = (raw) => handleWebhook(db, pad, raw, paddleHeader('pdl-par', raw, ts), { now: MON });
  const act = padRaw('par_1', 'subscription.activated', '2026-09-28T09:00:00Z', {});
  const r1 = await Promise.all(Array.from({ length: 8 }, () => padSend(act)));
  const n = (x) => r1.filter(r => r.result === x).length;
  ok(n('applied') === 1 && n('duplicate') === 7 && r1.every(r => r.status === 200), 'Paddle: 8 parallel deliveries of one event: applied once, 7 duplicates');
  ok((await db.get('SELECT COUNT(*) AS n FROM webhook_events')).n === 1 && (await db.get("SELECT COUNT(*) AS n FROM plan_audit WHERE action = 'plan'")).n === 1 && (await billingSummary(db, acc)).tier === 'pro', 'one event row, one plan change, Pro');
  const txn = padRaw('par_t', 'transaction.completed', '2026-09-28T09:00:06Z', { id: 'txn_par', status: 'completed', billed_at: '2026-09-28T09:00:00Z', details: { totals: { grand_total: '2900' } } });
  const r2 = await Promise.all(Array.from({ length: 8 }, () => padSend(txn)));
  ok(r2.filter(r => r.result === 'applied').length === 1 && (await billingSummary(db, acc)).invoices.length === 1 && (await billingDetails(db, acc)).invoiceProviders.txn_par === 'paddle', '8 parallel deliveries of a transaction: one invoice, tagged paddle');
  // newest and older events racing: the newest always wins, whatever the arrival order
  const cancel = padRaw('par_c', 'subscription.canceled', '2026-10-28T09:00:00Z', { status: 'canceled', next_billed_at: null });
  const olds = ['par_o1', 'par_o2', 'par_o3', 'par_o4', 'par_o5', 'par_o6', 'par_o7'].map((id, i) => padRaw(id, 'subscription.updated', `2026-10-0${i + 1}T09:00:00Z`, {}));
  const mixed = [...olds.slice(0, 3), cancel, ...olds.slice(3)];
  const r3 = await Promise.all(mixed.map(padSend));
  ok(r3.every(r => r.status === 200) && (await billingSummary(db, acc)).tier === 'free' && (await billingSummary(db, acc)).subscription.status === 'canceled', 'a cancellation raced by 7 older updates: the account ends on free / canceled');
  ok((await db.get("SELECT COUNT(*) AS n FROM webhook_events WHERE id LIKE 'par_o%'")).n === 7, 'every racing event was recorded once');
  // Xendit, same event 8 times in parallel on another account
  const acc2 = await account(db);
  const xsend = (raw) => handleWebhook(db, xen, raw, 'tok', { now: MON });
  const xraw = JSON.stringify({ event: 'recurring.cycle.succeeded', created: '2026-09-28T09:00:10Z', data: { id: 'cycle_par', plan_id: 'repl_par', reference_id: `schedmate-acct-${acc2}-1`, currency: 'IDR', amount: 399000, scheduled_timestamp: '2026-09-28T09:00:00Z' } });
  const r4 = await Promise.all(Array.from({ length: 8 }, () => xsend(xraw)));
  ok(r4.filter(r => r.result === 'applied').length === 1 && r4.filter(r => r.result === 'duplicate').length === 7, 'Xendit: 8 parallel deliveries of one event: applied once, 7 duplicates');
  const b2 = await billingSummary(db, acc2);
  ok(b2.invoices.length === 1 && b2.invoices[0].amount_cents === 39900000 && b2.tier === 'pro' && (await billingDetails(db, acc2)).currency === 'IDR', 'one IDR invoice and Pro on the second account');
}

console.log('no keys in the repository');
{
  const here = fileURLToPath(new URL('.', import.meta.url));
  const files = [...readdirSync(here + '../../server/billing').map(f => '../../server/billing/' + f), '../../server/billing.mjs', '../../docs/ops/DEPLOY.md', '../../deploy/.env.example'];
  const bad = files.filter(f => /xnd_(development|production)_\w{12,}|pdl_(live|sdbx)_\w{12,}|pdl_ntfset_\w{12,}|apikey_[0-9a-f]{20,}/.test(readFileSync(here + f, 'utf8')));
  ok(bad.length === 0, 'provider code and docs hold no key-shaped strings (' + files.length + ' files scanned)');
}

for (const d of dbs) await d.close();
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall provider checks passed');
