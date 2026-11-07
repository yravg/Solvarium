// Xendit provider (D3: customers in Indonesia, IDR). Interface as paddle.mjs: { name, mode, currency, verify, parse, checkout }.
//
// FROM XENDIT'S PUBLIC DOCS, UNVERIFIED AGAINST A LIVE ACCOUNT (none yet; check each when one exists):
//  - API base https://api.xendit.co, HTTP Basic auth with the secret key as user name and an empty password. Test
//    and live are told apart by the key (xnd_development_... / xnd_production_...), not by the host.
//  - Webhook authenticity: the `x-callback-token` header equals the account's callback verification token
//    (XENDIT_WEBHOOK_TOKEN). There is no payload signature.
//  - Recurring: POST /customers { reference_id, type: 'INDIVIDUAL', email, individual_detail: { given_names } } -> { id };
//    POST /recurring/plans { reference_id, customer_id, recurring_action: 'PAYMENT', currency: 'IDR', amount,
//    schedule: { reference_id, interval: 'MONTH', interval_count: 1 }, immediate_action_type: 'FULL_AMOUNT',
//    failed_cycle_action: 'STOP', success_return_url, failure_return_url, metadata } -> { id, status, actions: [{ action:
//    'AUTH', url }] }. The customer opens that URL to link a payment method.
//  - Recurring webhooks: { event: 'recurring.plan.activated' | 'recurring.plan.inactivated' | 'recurring.cycle.succeeded' |
//    'recurring.cycle.failed' | 'recurring.cycle.retrying' | ..., business_id, created, data: { id, reference_id, status,
//    amount, currency, ... } }. There is no event ID: we build one from event + object ID + `created`.
//  - Invoice (fallback flow XENDIT_FLOW=invoice): POST /v2/invoices { external_id, amount, currency, payer_email,
//    description, success_redirect_url, failure_redirect_url, invoice_duration } -> { id, invoice_url, status, expiry_date };
//    callback body { id, external_id, status: PAID | SETTLED | EXPIRED, amount, paid_amount, currency, paid_at, updated, created }.
//    An invoice is a single payment, so this flow does not renew by itself (renewal needs a new invoice each month).
//  - Our account ID rides in reference_id / external_id as `schedmate-acct-<id>-...` and in metadata.account_id.
import { safeEqual, callJson, ProviderError, addMonthIso } from './common.mjs';

export const XENDIT_HOST = 'https://api.xendit.co';
const ACCT = /schedmate-acct-(\d+)/;

const accountOf = (o) => {
  const m = o && o.metadata && Number(o.metadata.account_id);
  if (m) return m;
  const r = ACCT.exec(String((o && (o.reference_id || o.external_id)) || ''));
  return r ? Number(r[1]) : 0;
};
// Rupiah are whole numbers; the invoices table keeps hundredths for every currency, so IDR 399000 is 39900000.
// the plan bought rides in metadata.tier (checkout); null when a callback does not echo it
const tierOf = (o) => (o && o.metadata && o.metadata.tier) || null;
const cents = (amount) => Math.round(Number(amount) * 100);

export function xenditProvider({ secretKey, webhookToken, flow = 'recurring', transport, now = () => Date.now() } = {}) {
  if (!webhookToken) throw new Error('xendit provider needs XENDIT_WEBHOOK_TOKEN');
  const auth = () => { if (!secretKey) throw new ProviderError('XENDIT_SECRET_KEY is not set'); return { authorization: 'Basic ' + Buffer.from(secretKey + ':').toString('base64') }; };
  const live = /^xnd_production_/.test(secretKey || '');
  const sub = (accountId, status, at, { id, ...extra } = {}) => ({ id: id || 'xendit-acct-' + accountId, tier: null, status, currency: 'IDR', cancelAtPeriodEnd: false, renewsAt: null, ...extra });

  return {
    name: 'xendit', mode: live ? 'live' : 'test', currency: 'IDR',
    verify: (raw, token) => !!token && safeEqual(token, webhookToken),
    parse(raw) {
      const e = JSON.parse(raw);
      // Invoice callback: no `event` field, the status says what happened.
      if (!e.event) {
        const accountId = accountOf(e), status = String(e.status || '').toUpperCase();
        const base = { id: `invoice:${e.id}:${status}`, type: 'invoice.' + status.toLowerCase(), occurredAt: e.updated || e.paid_at || e.created, accountId };
        if (!accountId) return { ...base, ignored: 'no account in external_id' };
        const invoice = (st) => ({ id: e.id, amountCents: cents(e.paid_amount || e.amount), currency: e.currency || 'IDR', status: st, issuedAt: e.paid_at || e.created || base.occurredAt, pdfUrl: null });
        if (status === 'PAID' || status === 'SETTLED') {
          const at = e.paid_at || base.occurredAt;
          return { ...base, invoice: invoice('paid'), subscription: sub(accountId, 'active', at, { renewsAt: addMonthIso(at), tier: tierOf(e) }) };
        }
        // expired or failed: the payment never happened, so the invoice is recorded as failed and no plan changes
        if (status === 'EXPIRED' || status === 'FAILED') return { ...base, invoice: invoice('failed') };
        return { ...base, ignored: 'invoice status ' + status };
      }
      const d = e.data || {}, type = String(e.event);
      const base = { id: `${type}:${d.id}:${e.created}`, type, occurredAt: d.updated || e.created, accountId: accountOf(d) };
      if (!base.accountId) return { ...base, ignored: 'no account in reference_id' };
      switch (type) {
        case 'recurring.cycle.succeeded': {
          const at = d.scheduled_timestamp || d.updated || e.created;
          return { ...base, invoice: { id: d.id, amountCents: cents(d.amount), currency: d.currency || 'IDR', status: 'paid', issuedAt: at, pdfUrl: null },
            subscription: sub(base.accountId, 'active', at, { id: d.plan_id, renewsAt: addMonthIso(at), tier: tierOf(d) }) };
        }
        case 'recurring.cycle.failed':
          return { ...base, invoice: { id: d.id, amountCents: cents(d.amount), currency: d.currency || 'IDR', status: 'failed', issuedAt: d.scheduled_timestamp || base.occurredAt, pdfUrl: null },
            subscription: sub(base.accountId, 'past_due', null, { id: d.plan_id }) };
        case 'recurring.cycle.retrying': return { ...base, subscription: sub(base.accountId, 'past_due', null, { id: d.plan_id }) };
        case 'recurring.plan.activated': return { ...base, subscription: sub(base.accountId, 'active', e.created, { id: d.id, renewsAt: addMonthIso(d.scheduled_timestamp || e.created) }) };
        case 'recurring.plan.inactivated': return { ...base, subscription: sub(base.accountId, 'canceled', null, { id: d.id }) };
        default: return { ...base, ignored: 'event type not handled' };
      }
    },
    // -> { checkoutUrl, providerRef, currency, amountCents }: the page where the buyer pays (invoice) or links a payment method (recurring).
    async checkout({ accountId, email, tier = 'pro', price, returnUrl, termsVersion = null }) {
      if (!price || price.currency !== 'IDR') throw new ProviderError('xendit bills in IDR');
      const ref = `schedmate-acct-${accountId}-${now()}`, meta = { account_id: String(accountId), tier, ...(termsVersion ? { terms_version: String(termsVersion) } : {}) };
      const back = { success: returnUrl ? returnUrl + (returnUrl.includes('?') ? '&' : '?') + 'checkout=ok' : undefined, failure: returnUrl ? returnUrl + (returnUrl.includes('?') ? '&' : '?') + 'checkout=failed' : undefined };
      if (flow === 'invoice') {
        const r = await callJson(transport, XENDIT_HOST + '/v2/invoices', { headers: auth(), body: {
          external_id: ref, amount: price.amount, currency: 'IDR', payer_email: email, description: 'Solvarium ' + tier + ', 1 month',
          success_redirect_url: back.success, failure_redirect_url: back.failure, invoice_duration: 86400, metadata: meta } });
        if (!r || !r.id || !r.invoice_url) throw new ProviderError('Xendit answered without an invoice URL');
        return { checkoutUrl: r.invoice_url, providerRef: r.id, currency: 'IDR', amountCents: price.cents };
      }
      const cust = await callJson(transport, XENDIT_HOST + '/customers', { headers: auth(), body: {
        reference_id: ref + '-cust', type: 'INDIVIDUAL', email, individual_detail: { given_names: String(email || 'Solvarium').split('@')[0] } } });
      if (!cust || !cust.id) throw new ProviderError('Xendit answered without a customer');
      const plan = await callJson(transport, XENDIT_HOST + '/recurring/plans', { headers: auth(), body: {
        reference_id: ref, customer_id: cust.id, recurring_action: 'PAYMENT', currency: 'IDR', amount: price.amount,
        schedule: { reference_id: ref + '-sched', interval: 'MONTH', interval_count: 1 },
        immediate_action_type: 'FULL_AMOUNT', failed_cycle_action: 'STOP', description: 'Solvarium ' + tier + ', monthly',
        success_return_url: back.success, failure_return_url: back.failure, metadata: meta } });
      const url = plan && plan.actions && (plan.actions.find(a => a.action === 'AUTH') || plan.actions[0] || {}).url;
      if (!plan || !plan.id || !url) throw new ProviderError('Xendit answered without a plan authorisation URL');
      return { checkoutUrl: url, providerRef: plan.id, currency: 'IDR', amountCents: price.cents };
    },
    // Stops the recurring plan (Xendit has no "at period end"; the inactivated webhook then ends Pro). A stopped plan cannot resume.
    async cancel({ subscriptionId }) { await callJson(transport, XENDIT_HOST + '/recurring/plans/' + encodeURIComponent(subscriptionId) + '/deactivate', { headers: auth(), body: {} }); },
    async resume() { throw new ProviderError('resume_not_supported'); },
  };
}
