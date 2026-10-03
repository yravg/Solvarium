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
import { tx } from './db/migrate.mjs';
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
  return tx(db, () => {
    if (db.prepare('SELECT 1 FROM webhook_events WHERE id = ?').get(e.id)) return { status: 200, result: 'duplicate' };
    db.prepare('INSERT INTO webhook_events (id, type, occurred_at, received_at) VALUES (?, ?, ?, ?)').run(e.id, e.type, e.occurredAt, new Date(now).toISOString());
    if (e.invoice) {
      const i = e.invoice;
      db.prepare(`INSERT INTO invoices (id, account_id, amount_cents, currency, status, issued_at, pdf_url) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET status = excluded.status, pdf_url = coalesce(excluded.pdf_url, invoices.pdf_url)`)
        .run(i.id, e.accountId, i.amountCents, i.currency, i.status, i.issuedAt, i.pdfUrl);
      tagInvoice(db, e, provider);
    }
    if (!e.subscription) return { status: 200, result: 'applied' };
    const cur = db.prepare('SELECT last_event_at FROM subscriptions WHERE account_id = ?').get(e.accountId);
    if (cur && Date.parse(cur.last_event_at) > Date.parse(e.occurredAt)) return { status: 200, result: 'stale' };
    const s = e.subscription;
    db.prepare(`INSERT INTO subscriptions (account_id, provider, provider_sub_id, tier, status, renews_at, cancel_at_period_end, last_event_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET provider_sub_id = excluded.provider_sub_id, tier = excluded.tier, status = excluded.status,
        renews_at = excluded.renews_at, cancel_at_period_end = excluded.cancel_at_period_end, last_event_at = excluded.last_event_at`)
      .run(e.accountId, provider.name, s.id, s.tier, s.status, s.renewsAt, s.cancelAtPeriodEnd ? 1 : 0, e.occurredAt);
    tagSubscription(db, e);
    // active or past due keeps the paid plan; canceled (at the period end) returns the account to free,
    // and the projects beyond the free limit become read-only (T-14-09)
    const tier = s.status === 'canceled' ? 'free' : s.tier;
    const had = db.prepare('SELECT plan_tier FROM accounts WHERE id = ?').get(e.accountId);
    if (had && had.plan_tier !== tier) applyPlan(db, { accountId: e.accountId, user: 'billing:' + provider.name, tier, now });
    return { status: 200, result: 'applied' };
  });
}

// Billing screen: plan, renewal and every past payment.
export function billingSummary(db, accountId) {
  const acc = db.prepare('SELECT plan_tier FROM accounts WHERE id = ?').get(accountId);
  const sub = db.prepare('SELECT tier, status, renews_at, cancel_at_period_end FROM subscriptions WHERE account_id = ?').get(accountId) || null;
  const invoices = db.prepare('SELECT id, amount_cents, currency, status, issued_at, pdf_url FROM invoices WHERE account_id = ? ORDER BY issued_at DESC').all(accountId);
  return { tier: acc ? acc.plan_tier : null, subscription: sub && { ...sub, cancel_at_period_end: !!sub.cancel_at_period_end }, invoices };
}
