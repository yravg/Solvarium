// HTTP face of billing (D3), in index.mjs's [method, pattern, handler, signedIn] shape.
//   GET  /api/orgs/:org/billing/quote?country=ID   provider, currency and price for that buyer (any member)
//   POST /api/orgs/:org/billing/checkout           start a checkout (owner); { email, country, termsVersion }
//   GET  /api/orgs/:org/billing                    plan, subscription (provider, currency) and invoices (any member)
//   POST /api/webhooks/billing/:provider           the provider's webhook; the raw body is what was signed
// A webhook answers 401 for a bad signature, 400 for a bad payload and 200 otherwise (applied, duplicate, stale, ignored).
import { HttpError } from '../auth.mjs';
import { handleWebhook, billingSummary } from '../billing.mjs';
import { configured, providerNameFor, buildProvider, startCheckout, SIGNATURE_HEADER, PROVIDERS } from './providers.mjs';
import { billingDetails } from './meta.mjs';
import { ProviderError } from './common.mjs';
import { normCountry, currencyForCountry, priceFor } from '../../app/src/billing/plans.js';
import { isCreditCallback, creditCallback } from '../chat/topup.mjs';

export function billingRoutes(db, auth, { env = process.env, transport, now, appUrl, ledger, sandboxPay = null } = {}) {
  const member = async (user, org, owner) => {
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (owner && role !== 'owner') throw new HttpError(403, 'Only an owner can change billing.');
    return Number(org);
  };
  const quote = (country) => {
    const provider = providerNameFor(country, env);
    const currency = provider === 'xendit' ? 'IDR' : provider === 'paddle' ? 'USD' : currencyForCountry(country);
    const p = priceFor('pro', currency);
    return { country: normCountry(country) || null, provider, currency, amountCents: p.cents, draft: p.draft };
  };
  // cancel / resume: the provider is told first (a failure stores nothing), then the flag the Billing screen reads
  const setCancel = (cancel) => async ({ user, m }) => {
    const accountId = await member(user, m[1], true);
    const sub = await db.get('SELECT provider, provider_sub_id, status FROM subscriptions WHERE account_id = ?', accountId);
    if (!sub || sub.status === 'canceled') throw new HttpError(404, 'No subscription to change.');
    if (sub.provider !== 'sandbox') {
      try {
        if (!configured(env)[sub.provider]) throw new ProviderError('provider_unconfigured');
        await buildProvider(sub.provider, env, { transport, now })[cancel ? 'cancel' : 'resume']({ subscriptionId: sub.provider_sub_id });
      } catch (e) {
        if (e instanceof ProviderError && e.message === 'resume_not_supported') throw new HttpError(400, 'This plan cannot be resumed. Start a new checkout.', { code: 'resume_not_supported' });
        if (e instanceof ProviderError) { console.error('billing ' + (cancel ? 'cancel' : 'resume') + ':', e.message, e.status); throw new HttpError(502, 'The payment provider did not answer. Try again.', { code: 'provider_error' }); }
        throw e;
      }
    }
    await db.run('UPDATE subscriptions SET cancel_at_period_end = ? WHERE account_id = ?', cancel ? 1 : 0, accountId);
    return { ...(await billingSummary(db, accountId)), ...(await billingDetails(db, accountId)) };
  };
  const url = (req) => new URL(req.url, 'http://x');
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/billing\/quote$/, async ({ req, user, m }) => { await member(user, m[1]); return quote(url(req).searchParams.get('country')); }, true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/billing$/, async ({ user, m }) => { const a = await member(user, m[1]); return { ...(await billingSummary(db, a)), ...(await billingDetails(db, a)) }; }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/billing\/checkout$/, async ({ user, m, body }) => {
      const accountId = await member(user, m[1], true);
      const email = String(body.email || user.email || '').trim();
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpError(400, 'A billing email is required.');
      try {
        const out = await startCheckout(env, { accountId, email, country: body.country, tier: body.tier || undefined, termsVersion: body.termsVersion, returnUrl: appUrl ? appUrl.replace(/\/$/, '') + '/' : undefined }, { transport, now });
        // dev only (SOLV_PAY_SANDBOX=1, chat/sandboxPay.mjs): no provider keys, so the checkout is paid on the sandbox test page
        if (out.provider === 'sandbox' && sandboxPay) return { ...out, checkoutUrl: await sandboxPay.planOrder({ user, accountId, tier: body.tier || 'pro', amountCents: out.amountCents, currency: out.currency }) };
        return out;
      } catch (e) {
        if (e instanceof ProviderError && e.message === 'terms_not_accepted') throw new HttpError(400, 'Accept the current terms first.', { code: 'terms_not_accepted' });
        if (e instanceof ProviderError && e.message === 'not_buyable') throw new HttpError(400, 'That plan is not on sale.', { code: 'not_buyable' });
        if (e instanceof ProviderError) { console.error('billing checkout:', e.message, e.status, JSON.stringify(e.body)); throw new HttpError(502, 'The payment provider did not answer. Try again.', { code: 'provider_error' }); }
        throw e;
      }
    }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/billing\/cancel$/, setCancel(true), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/billing\/resume$/, setCancel(false), true],
    ['POST', /^\/api\/webhooks\/billing\/(sandbox|xendit|paddle)$/, async ({ req, m }) => {
      const name = m[1];
      if (!PROVIDERS.includes(name) || !configured(env)[name]) throw new HttpError(404, 'Not found.');
      const raw = req.rawBody || '';
      // chat shell credit packs ride the same Xendit callback URL: their own handler grants credits once per order (chat/topup.mjs)
      const credit = name === 'xendit' && ledger && isCreditCallback(raw) ? await creditCallback(db, ledger, raw, req.headers[SIGNATURE_HEADER.xendit], { env, ...(now ? { now } : {}) }) : null;
      if (credit) { if (credit.status !== 200) throw new HttpError(credit.status, credit.result, { result: credit.result }); return { result: credit.result }; }
      const out = await handleWebhook(db, buildProvider(name, env, { transport, now }), raw, req.headers[SIGNATURE_HEADER[name]], now ? { now: now() } : undefined);
      if (out.status !== 200) throw new HttpError(out.status, out.result, { result: out.result });
      return { result: out.result };
    }, false],
  ];
}
