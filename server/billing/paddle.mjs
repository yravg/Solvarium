// Paddle Billing provider (D3: international customers, USD, Paddle is the merchant of record).
// Interface: { name, mode, currency, verify(raw, header), parse(raw), checkout(args) } (see providers.mjs).
//
// FROM PADDLE'S PUBLIC DOCS, UNVERIFIED AGAINST A LIVE SANDBOX (no account yet; check each when one exists):
//  - API base https://api.paddle.com (production) / https://sandbox-api.paddle.com, `Authorization: Bearer <key>`,
//    `Paddle-Version: 1`.
//  - POST /transactions { items: [{ price_id, quantity }], custom_data, collection_mode: 'automatic' } answers
//    { data: { id: 'txn_...', status, checkout: { url } } }; checkout.url exists only when a default payment link is
//    set in the Paddle dashboard.
//  - Webhook header `Paddle-Signature: ts=<unix seconds>;h1=<hex>`; h1 = HMAC-SHA256(endpoint secret, `${ts}:${rawBody}`);
//    more than one h1 can appear while a secret rotates.
//  - Notification: { event_id, event_type, occurred_at, notification_id, data }. Subscription data: id, status
//    (active | trialing | past_due | paused | canceled), custom_data, next_billed_at, scheduled_change
//    { action: 'cancel' | 'pause' | 'resume', effective_at }, currency_code. Transaction data: id, status,
//    custom_data, currency_code, billed_at, created_at, details.totals.grand_total (string, lowest denomination).
//  - custom_data set on the transaction is copied to the subscription it creates, so { account_id } travels with
//    every event.
import { createHmac } from 'crypto';
import { safeEqual, callJson, ProviderError } from './common.mjs';

export const PADDLE_HOSTS = { sandbox: 'https://sandbox-api.paddle.com', production: 'https://api.paddle.com' };
export const SIGNATURE_TOLERANCE_S = 300; // a signed delivery older (or newer) than this is refused

// Paddle subscription status -> the states the subscriptions table keeps (active | past_due | canceled).
// paused stops access like a cancellation; a resume comes back as an active update.
const STATUS = { active: 'active', trialing: 'active', past_due: 'past_due', paused: 'canceled', canceled: 'canceled' };

export function parseSignatureHeader(header) {
  const out = { ts: null, h1: [] };
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 'ts') out.ts = v; else if (k === 'h1') out.h1.push(v);
  }
  return out;
}

export const paddleSign = (secret, raw, ts) => createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex');

// A ready header for tests and the sandbox: `ts=...;h1=...`.
export const paddleHeader = (secret, raw, ts) => `ts=${ts};h1=${paddleSign(secret, raw, ts)}`;

export function paddleProvider({ apiKey, webhookSecret, env = 'sandbox', priceIdPro, priceIdPlus, transport, now = () => Date.now(), toleranceSeconds = SIGNATURE_TOLERANCE_S } = {}) {
  if (!webhookSecret) throw new Error('paddle provider needs PADDLE_WEBHOOK_SECRET');
  const host = PADDLE_HOSTS[env];
  if (!host) throw new Error('PADDLE_ENV must be sandbox or production');
  const auth = () => { if (!apiKey) throw new ProviderError('PADDLE_API_KEY is not set'); return { authorization: 'Bearer ' + apiKey, 'paddle-version': '1' }; };
  return {
    name: 'paddle', mode: env === 'production' ? 'live' : 'test', currency: 'USD',
    // header = the Paddle-Signature value. Refused: no header, no ts / h1, a stale or future ts, a wrong h1.
    verify(raw, header) {
      const { ts, h1 } = parseSignatureHeader(header);
      if (!ts || !/^\d+$/.test(ts) || !h1.length) return false;
      if (Math.abs(now() / 1000 - Number(ts)) > toleranceSeconds) return false;
      const want = paddleSign(webhookSecret, String(raw), ts);
      let hit = false;
      for (const h of h1) if (safeEqual(want, h)) hit = true; // no early exit: every candidate is compared
      return hit;
    },
    // Normalised event (server/billing.mjs). An event type we do not act on, or one that carries none of our
    // account IDs, comes back { ignored } and is answered 200 so Paddle stops retrying it.
    parse(raw) {
      const e = JSON.parse(raw);
      const d = e.data || {};
      const base = { id: e.event_id, type: e.event_type, occurredAt: e.occurred_at };
      const accountId = Number(d.custom_data && d.custom_data.account_id);
      const type = String(e.event_type || '');
      const known = /^subscription\.(created|activated|updated|canceled|past_due)$/.test(type) || /^transaction\.(completed|payment_failed)$/.test(type);
      if (!known) return { ...base, accountId, ignored: 'event type not handled' };
      if (!accountId) return { ...base, accountId, ignored: 'no account_id in custom_data' };
      if (type.startsWith('transaction.')) {
        const total = d.details && d.details.totals && d.details.totals.grand_total;
        return { ...base, accountId, invoice: {
          id: d.id, amountCents: Number(total), currency: d.currency_code,
          status: type === 'transaction.completed' ? 'paid' : 'failed', issuedAt: d.billed_at || d.created_at || e.occurred_at, pdfUrl: null } };
      }
      const status = STATUS[d.status] || ({ 'subscription.canceled': 'canceled', 'subscription.past_due': 'past_due' })[type];
      if (!status) throw new Error('unknown subscription status ' + d.status);
      const sc = d.scheduled_change, cancelScheduled = !!(sc && sc.action === 'cancel');
      return { ...base, accountId, subscription: {
        id: d.id, tier: (d.custom_data && d.custom_data.tier) || 'pro', status, currency: d.currency_code || null,
        renewsAt: status === 'canceled' ? null : (cancelScheduled && sc.effective_at) || d.next_billed_at || null,
        cancelAtPeriodEnd: cancelScheduled } };
    },
    // Hosted checkout: a transaction for the monthly Pro price in USD. Paddle prices live in its catalogue, so the
    // price ID comes from PADDLE_PRICE_ID_PRO / PADDLE_PRICE_ID_PLUS. -> { checkoutUrl, providerRef, currency, amountCents }
    async checkout({ accountId, tier = 'pro', termsVersion = null, price }) {
      const priceId = tier === 'plus' ? priceIdPlus : priceIdPro;
      if (!priceId) throw new ProviderError(tier === 'plus' ? 'PADDLE_PRICE_ID_PLUS is not set' : 'PADDLE_PRICE_ID_PRO is not set');
      const r = await callJson(transport, host + '/transactions', { headers: auth(), body: {
        items: [{ price_id: priceId, quantity: 1 }], collection_mode: 'automatic',
        custom_data: { account_id: String(accountId), tier, ...(termsVersion ? { terms_version: String(termsVersion) } : {}) } } });
      const data = r && r.data;
      if (!data || !data.id) throw new ProviderError('Paddle answered without a transaction');
      const url = data.checkout && data.checkout.url;
      if (!url) throw new ProviderError('Paddle answered without a checkout URL: set a default payment link in the Paddle dashboard');
      return { checkoutUrl: url, providerRef: data.id, currency: 'USD', amountCents: price ? price.cents : null };
    },
    // Cancel at the end of the paid period; resume removes that scheduled cancellation. The webhook confirms both.
    async cancel({ subscriptionId }) { await callJson(transport, host + '/subscriptions/' + encodeURIComponent(subscriptionId) + '/cancel', { headers: auth(), body: { effective_from: 'next_billing_period' } }); },
    async resume({ subscriptionId }) { await callJson(transport, host + '/subscriptions/' + encodeURIComponent(subscriptionId), { method: 'PATCH', headers: auth(), body: { scheduled_change: null } }); },
  };
}
