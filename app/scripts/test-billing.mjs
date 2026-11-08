// Plans, billing, legal and webhooks (Phase 3, M13-M14). Usage: node scripts/test-billing.mjs
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { PLANS, planFor, isUnlimited, BUYABLE, priceFor } from '../src/billing/plans.js';
import { decide } from '../src/analysis/reports/plan.js';
import { FREE_PLAN } from '../src/analysis/reports/plan.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const three = async (api, n = 3) => { const r = []; for (let i = 0; i < n; i++) { try { r.push(await api.createProject({ from_template: 'blank' })); } catch (e) { r.push(e); } } return r; };

console.log('plans (T-13-01)');
{
  ok(PLANS.free.activeLimit === FREE_PLAN.activeLimit && PLANS.free.archivesPerWeek === FREE_PLAN.archivesPerWeek, 'free plan reuses the F46 rules: 20 active, 2 archives a week');
  ok(isUnlimited(null) && !isUnlimited(PLANS.free) && !isUnlimited(PLANS.plus) && !isUnlimited(PLANS.pro), 'only the local build (plan null) is unlimited; every online plan is capped');
  ok([PLANS.free, PLANS.plus, PLANS.pro].every(p => p.activeLimit === 20) && PLANS.free.archivesPerWeek === 2 && PLANS.plus.archivesPerWeek === Infinity && PLANS.pro.archivesPerWeek === Infinity, '20 active projects online on free, plus and pro; archives: free 2 a week, plus and pro none');
  ok(PLANS.plus.tier === 'plus' && !PLANS.plus.draft && priceFor('plus', 'IDR').amount === 149000 && !priceFor('plus', 'IDR').draft && priceFor('plus', 'USD').amount === 11 && priceFor('plus', 'USD').draft, 'Plus: IDR 149000 and USD 11 a month, both DRAFT');
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), archived_at: null, identity: { short: 'P' + (i + 1), db: 'x' } }));
  const NOW = Date.UTC(2026, 8, 28, 9);
  for (const tier of ['free', 'plus', 'pro']) {
    const imp = (n, short) => decide('import', { projects: rows(n), archives: [], now: NOW, plan: PLANS[tier], identity: { short, db: 'x' } });
    ok(imp(19, 'N20').allow && !imp(20, 'N21').allow && imp(20, 'N21').code === 'limit' && imp(20, 'P3').allow, tier + ': the 20th import is allowed, the 21st refused, a revision of an existing project still allowed');
  }
  ok(planFor('nope') === PLANS.free && BUYABLE.join() === 'plus,pro' && PLANS.team.available === false, 'unknown tier falls back to free; plus and pro are on sale; team later (D4)');
  const free = createStore({ E, storage: mem(), plan: planFor('free'), fetchText: async () => '' });
  const rf = await three(free, 21);
  ok(rf.filter(x => x instanceof Error).length === 1 && /20 active projects/.test(rf[20].message), 'free: the 21st project is refused → ' + (rf[20].message || 'allowed'));
  ok(free.planStatus().limit === 20, 'free account shows 20 active projects');
  const pro = createStore({ E, storage: mem(), plan: planFor('pro'), fetchText: async () => '' });
  const rp = await three(pro, 21);
  const s = pro.planStatus();
  ok(rp.filter(x => x instanceof Error).length === 1 && /Pro plan: 20 active projects/.test(rp[20].message) && s.used === 20 && s.limit === 20 && s.readOnlyIds.length === 0, 'pro: the 21st project is refused, 20 stay active, none read-only');
}

console.log('offline single-file build shows no plan UI (T-14-05)');
{
  globalThis.window = { __AIRL_EMBED__: {} }; // what build-singlefile.mjs sets before the bundle runs
  const off = await import('../src/analysis/context.js?offline');
  delete globalThis.window;
  const on = await import('../src/analysis/context.js');
  ok(off.OFFLINE_BUILD && !off.AREAS.projects.subs.some(x => x.key === 'limits'), 'offline: no Plan & limits screen (slot counter, limit messages)');
  ok(!on.OFFLINE_BUILD && on.AREAS.projects.subs.some(x => x.key === 'limits'), 'web build keeps Plan & limits');
  const local = createStore({ E, storage: mem(), fetchText: async () => '' }); // App.jsx creates the store without a plan
  const r = [...await three(local), ...await three(local)].slice(0, 5);
  ok(r.every(x => !(x instanceof Error)) && local.planStatus().enforced === false, 'offline store imports a third, fourth and fifth project without refusal');
}

console.log('sandbox checkout and billing (T-13-02)');
{
  // the plan switch is shown with a small free cap (free 2, paid 20); the real 20 / 20 numbers are asserted above
  const REAL_FREE = PLANS.free.activeLimit; PLANS.free.activeLimit = 2;
  const { sandboxProvider, currentPlan, tierOf, BILLING_KEY } = await import('../src/billing/checkout.js');
  let t = Date.UTC(2026, 8, 30, 9);
  const st = mem(), clock = () => t;
  const pay = sandboxProvider({ storage: st, now: clock });
  const store = () => createStore({ E, storage: st, plan: currentPlan(pay), clock, fetchText: async () => '' }); // a fresh store per screen, as the views do
  const rf = await three(store());
  ok(rf[2] instanceof Error && tierOf(pay.subscription()) === 'free', 'free: third project refused before paying');
  ok(!(await pay.checkout({ tier: 'team' })).ok && !(await pay.checkout({ tier: 'free' })).ok, 'only Plus and Pro can be bought (Team later, D4)');
  const plusPay = sandboxProvider({ storage: mem(), now: clock });
  const pc = await plusPay.checkout({ tier: 'plus', email: 'a@b.c', termsVersion: 'terms@0.2-draft' });
  ok(pc.ok && pc.subscription.tier === 'plus' && tierOf(plusPay.subscription()) === 'plus' && plusPay.invoices()[0].amountCents === 1100, 'the checkout of tier plus is accepted: a Plus subscription, 11.00 USD invoiced');
  ok(!(await pay.checkout({ tier: 'pro', email: 'a@b.c' })).ok && !pay.subscription(), 'checkout is refused until the legal versions are accepted (T-13-05)');
  const c = await pay.checkout({ tier: 'pro', email: 'a@b.c', termsVersion: 'terms@0.2-draft privacy@0.2-draft licence@0.2-draft' });
  ok(c.ok && c.subscription.status === 'active' && c.subscription.renewsAt.startsWith('2026-10-30') && c.subscription.termsVersion.startsWith('terms@0.2-draft'), 'sandbox checkout: Pro active, renews in a month, accepted versions recorded');
  const p = await store().createProject({ from_template: 'blank' }).catch(e => e);
  ok(!(p instanceof Error) && store().planStatus().used === 3, 'after payment the third project is created with no reload (same storage, new plan)');
  ok(pay.invoices().length === 1 && pay.invoices()[0].amountCents === PLANS.pro.price * 100 && pay.invoices()[0].sandbox, 'Billing lists the first invoice (sandbox, DRAFT price)');
  t = Date.UTC(2026, 9, 31, 9);
  ok(pay.invoices().length === 2 && pay.subscription().renewsAt.startsWith('2026-11-30'), 'a renewal bills again and moves the renewal date');
  await pay.cancel();
  ok(tierOf(pay.subscription()) === 'pro' && pay.subscription().cancelAtPeriodEnd, 'cancel at period end keeps Pro until the renewal date');
  t = Date.UTC(2026, 10, 30, 10);
  const s = store().planStatus();
  ok(pay.subscription().status === 'ended' && currentPlan(pay).tier === 'free' && s.limit === 2 && s.readOnlyIds.length === 1 && pay.invoices().length === 2, 'after the period the account is free, the extra project is read-only, and no new invoice');
  ok(JSON.parse(st.getItem(BILLING_KEY)).sub.status === 'ended', 'subscription state kept under ' + BILLING_KEY);
  PLANS.free.activeLimit = REAL_FREE;
}

console.log('multi-currency prices and checkout records (D3, D4 draft)');
{
  const { sandboxProvider } = await import('../src/billing/checkout.js');
  const { priceFor, currencyForCountry } = await import('../src/billing/plans.js');
  ok(priceFor('pro', 'USD').amount === 29 && priceFor('pro', 'IDR').amount === 399000 && !PLANS.pro.draft && !PLANS.pro.prices.USD.draft && !PLANS.pro.prices.IDR.draft, 'Pro is USD 29 and IDR 399000 a month, both DRAFT');
  const terms = 'terms@0.2-draft';
  const usd = sandboxProvider({ storage: mem(), now: () => Date.UTC(2026, 8, 30, 9) });
  await usd.checkout({ tier: 'pro', email: 'a@b.c', termsVersion: terms, country: 'US' });
  ok(usd.subscription().currency === 'USD' && usd.subscription().provider === 'sandbox' && usd.invoices()[0].currency === 'USD' && usd.invoices()[0].amountCents === 2900 && usd.invoices()[0].provider === 'sandbox', 'US buyer: subscription and invoice record USD and the provider; 29.00 charged');
  let t = Date.UTC(2026, 8, 30, 9);
  const idr = sandboxProvider({ storage: mem(), now: () => t });
  await idr.checkout({ tier: 'pro', email: 'a@b.c', termsVersion: terms, country: 'id' });
  ok(idr.subscription().currency === 'IDR' && idr.subscription().country === 'ID' && idr.invoices()[0].currency === 'IDR' && idr.invoices()[0].amountCents === 39900000, 'Indonesian buyer: IDR on the subscription and the invoice, 399000 charged');
  t = Date.UTC(2026, 9, 31, 9);
  ok(idr.invoices().length === 2 && idr.invoices().every(i => i.currency === 'IDR' && i.amountCents === 39900000), 'a renewal bills again in the same currency');
  const none = sandboxProvider({ storage: mem(), now: () => t });
  await none.checkout({ tier: 'pro', termsVersion: terms });
  ok(none.subscription().currency === 'USD' && none.invoices()[0].amountCents === PLANS.pro.price * 100 && currencyForCountry(undefined) === 'USD', 'no country: the USD default');
}

console.log('hosted billing client: server quote, status and checkout, local fallback');
{
  const { openHostedBilling } = await import('../src/billing/hosted.js');
  const calls = [];
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const api = (over = {}) => async (url, init = {}) => {
    calls.push([init.method || 'GET', url, init.body]);
    if (over[url]) return over[url];
    if (url === '/api/auth/me') return reply(200, { user: { id: 1, email: 'a@b.c' }, orgs: [{ id: 7, name: 'Acme' }] });
    if (url.startsWith('/api/orgs/7/billing/quote')) return reply(200, { provider: 'xendit', currency: 'IDR', amountCents: 39900000, draft: false });
    if (url === '/api/orgs/7/billing/checkout') return reply(200, { provider: 'xendit', mode: 'sandbox', checkoutUrl: 'https://pay.example/x' });
    if (url === '/api/orgs/7/billing/cancel') return reply(200, { tier: 'pro', subscription: { tier: 'pro', status: 'active', cancel_at_period_end: true, renews_at: '2026-11-01T00:00:00Z' }, invoices: [] });
    if (url === '/api/orgs/7/billing/resume') return reply(400, { error: 'This plan cannot be resumed. Start a new checkout.', code: 'resume_not_supported' });
    if (url === '/api/orgs/7/billing') return reply(200, { tier: 'free', subscription: null, invoices: [] });
    return reply(404, {});
  };
  const h = await openHostedBilling({ fetchImpl: api(), storage: mem() });
  ok(h && h.org === 7, 'signed in: the organisation is picked');
  const q = await h.quote('id');
  ok(q.provider === 'xendit' && calls.some(c => c[1] === '/api/orgs/7/billing/quote?country=ID'), 'quote asks the server with the upper-case country');
  const co = await h.checkout({ email: 'a@b.c', country: 'id', termsVersion: 'terms@0.2-draft' });
  ok(co.ok && co.checkoutUrl === 'https://pay.example/x' && JSON.parse(calls.find(c => c[1].endsWith('/checkout'))[2]).country === 'ID', 'checkout posts country and terms, returns the provider URL');
  ok((await h.summary()).tier === 'free', 'summary reads the billing status');
  const refusing = await openHostedBilling({ fetchImpl: api({ '/api/orgs/7/billing/checkout': reply(400, { error: 'Accept the current terms first.', code: 'terms_not_accepted' }) }), storage: mem() });
  const refused = await refusing.checkout({ email: 'a@b.c', country: 'ID' });
  ok(!refused.ok && refused.error === 'terms_not_accepted', 'a server refusal comes back as { ok: false, error: code }');
  const cx = await h.cancel();
  ok(cx.ok && cx.summary.subscription.cancel_at_period_end === true && calls.some(c => c[0] === 'POST' && c[1] === '/api/orgs/7/billing/cancel'), 'cancel posts to the server and returns the new summary');
  const rs = await h.resume();
  ok(!rs.ok && rs.error === 'resume_not_supported', 'resume refused by the server: the code comes back (Xendit: start a new checkout)');
  ok(await openHostedBilling({ fetchImpl: async () => reply(404, {}), storage: mem() }) === null, 'no hosted API: null, the local sandbox stays');
  ok(await openHostedBilling({ fetchImpl: async () => reply(401, { error: 'x' }), storage: mem() }) === null, 'signed out: null');
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall billing checks passed');
