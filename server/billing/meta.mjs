// Currency and provider on the subscription and invoice rows (D3). Kept apart from server/billing.mjs so the
// webhook handler stays one logic for every provider; it calls these two after its own writes, inside its transaction
// (async db layer, server/db/index.mjs: pass the transaction handle).

// Invoice rows are written whatever the event order, so the provider is too.
export async function tagInvoice(db, e, provider) {
  if (e.invoice) await db.run('UPDATE invoices SET provider = ? WHERE id = ?', provider.name, e.invoice.id);
}
// Only when the subscription write was applied (a stale event leaves the row, and its currency, alone).
export async function tagSubscription(db, e) {
  if (e.subscription && e.subscription.currency) await db.run('UPDATE subscriptions SET currency = ? WHERE account_id = ?', e.subscription.currency, e.accountId);
}

// What Billing shows next to billingSummary(): the subscription's provider and currency, each invoice's provider.
export async function billingDetails(db, accountId) {
  const s = await db.get('SELECT provider, currency FROM subscriptions WHERE account_id = ?', accountId);
  const inv = await db.all('SELECT id, provider FROM invoices WHERE account_id = ?', accountId);
  return { provider: s ? s.provider : null, currency: s ? s.currency || 'USD' : null, invoiceProviders: Object.fromEntries(inv.map(r => [r.id, r.provider || 'sandbox'])) };
}
