// Currency and provider on the subscription and invoice rows (D3). Kept apart from server/billing.mjs so the
// webhook handler stays one logic for every provider; it calls these two after its own writes, inside its transaction.

// Invoice rows are written whatever the event order, so the provider is too.
export function tagInvoice(db, e, provider) {
  if (e.invoice) db.prepare('UPDATE invoices SET provider = ? WHERE id = ?').run(provider.name, e.invoice.id);
}
// Only when the subscription write was applied (a stale event leaves the row, and its currency, alone).
export function tagSubscription(db, e) {
  if (e.subscription && e.subscription.currency) db.prepare('UPDATE subscriptions SET currency = ? WHERE account_id = ?').run(e.subscription.currency, e.accountId);
}

// What Billing shows next to billingSummary(): the subscription's provider and currency, each invoice's provider.
export function billingDetails(db, accountId) {
  const s = db.prepare('SELECT provider, currency FROM subscriptions WHERE account_id = ?').get(accountId);
  const inv = db.prepare('SELECT id, provider FROM invoices WHERE account_id = ?').all(accountId);
  return { provider: s ? s.provider : null, currency: s ? s.currency || 'USD' : null, invoiceProviders: Object.fromEntries(inv.map(r => [r.id, r.provider || 'sandbox'])) };
}
