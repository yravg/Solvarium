// Provider registry (D3): sandbox | xendit | paddle, chosen per checkout by the buyer's billing country.
//   ID  -> xendit (IDR)      anything else -> paddle (USD, merchant of record)
//   a provider with no keys is not available: its customers get the sandbox (no card, no money moves).
// Live mode exists only when the keys are in the environment (never in the repo). Variables:
//   XENDIT_SECRET_KEY, XENDIT_WEBHOOK_TOKEN [, XENDIT_FLOW=recurring|invoice]
//   PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_ID_PRO [, PADDLE_PRICE_ID_PLUS, PADDLE_ENV=sandbox|production]
//   BILLING_SANDBOX_SECRET   (turns on the sandbox webhook endpoint; unset = that endpoint answers 404)
// Documented in docs/ops/DEPLOY.md.
import { normCountry, priceFor, currencyForCountry } from '../../app/src/billing/plans.js';
import { sandboxProvider } from '../billing.mjs';
import { fetchTransport, ProviderError } from './common.mjs';
import { xenditProvider } from './xendit.mjs';
import { paddleProvider } from './paddle.mjs';

export const PROVIDERS = ['sandbox', 'xendit', 'paddle'];
// Header that carries each provider's webhook proof (lower case, as node lists them).
export const SIGNATURE_HEADER = { sandbox: 'x-sandbox-signature', xendit: 'x-callback-token', paddle: 'paddle-signature' };

const has = (env, ...keys) => keys.every(k => !!(env[k] && String(env[k]).trim()));
// Which real providers have all the keys they need.
export const configured = (env = process.env) => ({
  xendit: has(env, 'XENDIT_SECRET_KEY', 'XENDIT_WEBHOOK_TOKEN'),
  paddle: has(env, 'PADDLE_API_KEY', 'PADDLE_WEBHOOK_SECRET'),
  sandbox: has(env, 'BILLING_SANDBOX_SECRET'),
});

// The provider for a checkout: by country, falling back to the sandbox when that provider has no keys.
export function providerNameFor(country, env = process.env) {
  const want = normCountry(country) === 'ID' ? 'xendit' : 'paddle';
  return configured(env)[want] ? want : 'sandbox';
}

// Build a provider from the environment. transport / now are injectable so tests never touch the network.
export function buildProvider(name, env = process.env, { transport, now } = {}) {
  const t = transport || fetchTransport();
  if (name === 'xendit') return xenditProvider({ secretKey: env.XENDIT_SECRET_KEY, webhookToken: env.XENDIT_WEBHOOK_TOKEN, flow: env.XENDIT_FLOW === 'invoice' ? 'invoice' : 'recurring', transport: t, now });
  if (name === 'paddle') {
    const penv = String(env.PADDLE_ENV || 'sandbox').toLowerCase();
    if (penv !== 'sandbox' && penv !== 'production') throw new Error('PADDLE_ENV must be sandbox or production');
    return paddleProvider({ apiKey: env.PADDLE_API_KEY, webhookSecret: env.PADDLE_WEBHOOK_SECRET, env: penv, priceIdPro: env.PADDLE_PRICE_ID_PRO, priceIdPlus: env.PADDLE_PRICE_ID_PLUS, transport: t, now });
  }
  if (name === 'sandbox') {
    if (!has(env, 'BILLING_SANDBOX_SECRET')) throw new Error('sandbox webhooks need BILLING_SANDBOX_SECRET');
    return sandboxProvider(env.BILLING_SANDBOX_SECRET);
  }
  throw new Error('unknown billing provider ' + name);
}

// Start a checkout. -> { provider, mode, currency, amountCents, draft, checkoutUrl, providerRef }
// checkoutUrl is null for the sandbox: the browser sandbox completes the purchase locally.
export async function startCheckout(env, { accountId, email, country, tier = 'pro', termsVersion, returnUrl }, opts = {}) {
  if (!termsVersion) throw new ProviderError('terms_not_accepted'); // T-13-05: versioned acceptance, same rule as the browser sandbox
  const name = providerNameFor(country, env);
  const currency = name === 'xendit' ? 'IDR' : name === 'paddle' ? 'USD' : currencyForCountry(country);
  const price = priceFor(tier, currency);
  if (!price) throw new ProviderError('not_buyable');
  if (name === 'sandbox') return { provider: 'sandbox', mode: 'sandbox', currency, amountCents: price.cents, draft: price.draft, checkoutUrl: null, providerRef: null };
  const p = buildProvider(name, env, opts);
  const out = await p.checkout({ accountId, email, tier, price, returnUrl, termsVersion });
  return { provider: name, mode: p.mode, currency, amountCents: price.cents, draft: price.draft, checkoutUrl: out.checkoutUrl, providerRef: out.providerRef };
}
