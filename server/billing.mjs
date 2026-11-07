// Subscription webhooks (T-13-03): plan status, renewal dates and invoice history from the payment provider.
// The provider sits behind a small interface { name, verify(raw, signature), parse(raw) -> event }, so a
// provider only adds an object. D3 is made: server/billing/xendit.mjs (Indonesia, IDR) and paddle.mjs (international,
// USD) sit beside the sandbox provider below; the handler is the same for all three. Live keys come from the
// environment only (server/billing/providers.mjs), never from the repo (RULES 9).
// Normalised event: { id, type, occurredAt, accountId, ignored?, subscription?: { id, tier, status, renewsAt, cancelAtPeriodEnd, currency? },
//                     invoice?: { id, amountCents, currency, status, issuedAt, pdfUrl } }
// Handling is idempotent on the event ID, and an event older than the last one applied never rolls the
// subscription back (out-of-order delivery); invoices are recorded whatever the order.
import { createHmac, timingSafeEqual } from 'crypto';
import { applyPlan } from './plans.mjs';
import { tagInvoice, tagSubscription } from './billing/meta.mjs';

export function sandboxProvider(secret) {
  if (!secret) throw new Error('sandbox provider needs a signing secret');
  const sign = (raw) => createHmac('sha256', secret).update(raw).digest('hex');
  return {
    name: 'sandbox',
    sign,
    verify: (raw, signature) => {
      const a = Buffer.from(sign(raw)), b = Buffer.from(String(signature || ''));
      return a.length === b.length && timingSafeEqual(a, b);
    },
    parse: (raw) => {
      const e = JSON.parse(raw);
      const d = e.data || {};
      return {
        id: e.event_id, type: e.event_type, occurredAt: e.occurred_at, accountId: Number(d.account_id),
        subscription: d.subscription && { id: d.subscription.id, tier: d.subscription.plan, status: d.subscription.status, renewsAt: d.subscription.next_billed_at || null, cancelAtPeriodEnd: !!d.subscription.cancel_at_period_end },
        invoice: d.invoice && { id: d.invoice.id, amountCents: d.invoice.amount_cents, currency: d.invoice.currency, status: d.invoice.status, issuedAt: d.invoice.issued_at, pdfUrl: d.invoice.pdf_url || null },
      };
    },
  };
}

// -> { status: HTTP code, result: 'applied' | 'duplicate' | 'stale' | 'ignored' | 'bad signature' | 'bad payload' }
export function handleWebhook(db, provider, raw, signature, { now = Date.now() } = {}) {
  if (!provider.verify(raw, signature)) return { status: 401, result: 'bad signature' };
  let e;
  try { e = provider.parse(raw); } catch { return { status: 400, result: 'bad payload' }; }
  if (e.ignored) return { status: 200, result: 'ignored' }; // a type or account we do not act on: answered 200 so the provider stops retrying
  if (!e.id || !e.type || !e.occurredAt || !e.accountId) return { status: 400, result: 'bad payload' };
  return db.tx(async (t) => {
    await t.lockAccount(e.accountId); // first, and in the same order as the plan actions: two events for one account queue up
    // the event ID is the primary key: a repeat delivery inserts nothing (also under a race between two deliveries)
    if (!await t.get('INSERT INTO webhook_events (id, type, occurred_at, received_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id', e.id, e.type, e.occurredAt, new Date(now).toISOString())) return { status: 200, result: 'duplicate' };
    if (e.invoice) {
      const i = e.invoice;
      await t.run(`INSERT INTO invoices (id, account_id, amount_cents, currency, status, issued_at, pdf_url) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET status = excluded.status, pdf_url = coalesce(excluded.pdf_url, invoices.pdf_url)`,
      i.id, e.accountId, i.amountCents, i.currency, i.status, i.issuedAt, i.pdfUrl);
      await tagInvoice(t, e, provider);
    }
    if (!e.subscription) return { status: 200, result: 'applied' };
    const cur = await t.get('SELECT last_event_at, tier FROM subscriptions WHERE account_id = ?', e.accountId);
    if (cur && Date.parse(cur.last_event_at) > Date.parse(e.occurredAt)) return { status: 200, result: 'stale' };
    // a Xendit renewal may carry no metadata: it keeps the tier already stored, else Pro
    const s = { ...e.subscription, tier: e.subscription.tier || (cur && cur.tier) || 'pro' };
    await t.run(`INSERT INTO subscriptions (account_id, provider, provider_sub_id, tier, status, renews_at, cancel_at_period_end, last_event_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET provider_sub_id = excluded.provider_sub_id, tier = excluded.tier, status = excluded.status,
        renews_at = excluded.renews_at, cancel_at_period_end = excluded.cancel_at_period_end, last_event_at = excluded.last_event_at`,
    e.accountId, provider.name, s.id, s.tier, s.status, s.renewsAt, s.cancelAtPeriodEnd ? 1 : 0, e.occurredAt);
    await tagSubscription(t, e);
    // active or past due keeps the paid plan; canceled (at the period end) returns the account to free,
    // and the projects beyond the free limit become read-only (T-14-09)
    const tier = s.status === 'canceled' ? 'free' : s.tier;
    const had = await t.get('SELECT plan_tier FROM accounts WHERE id = ?', e.accountId);
    if (had && had.plan_tier !== tier) await applyPlan(t, { accountId: e.accountId, user: 'billing:' + provider.name, tier, now });
    return { status: 200, result: 'applied' };
  });
}

// Billing screen: plan, renewal and every past payment.
export async function billingSummary(db, accountId) {
  const acc = await db.get('SELECT plan_tier FROM accounts WHERE id = ?', accountId);
  const sub = await db.get('SELECT tier, status, renews_at, cancel_at_period_end FROM subscriptions WHERE account_id = ?', accountId) || null;
  const invoices = await db.all('SELECT id, amount_cents, currency, status, issued_at, pdf_url FROM invoices WHERE account_id = ? ORDER BY issued_at DESC', accountId);
  return { tier: acc ? acc.plan_tier : null, subscription: sub && { ...sub, cancel_at_period_end: !!sub.cancel_at_period_end }, invoices };
}
