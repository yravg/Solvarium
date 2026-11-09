// Credit-pack top-ups (chat-contract.md POST topup, CHS-052, CHS-053, CHS-057). Xendit invoices only, 1 credit = Rp100, bonus capped
// at +10 %. Credits are granted ONLY by the verified Xendit invoice callback, once per order (the order row moves to 'paid' once,
// in the same transaction as the ledger row), never from the browser's return URL.
// The invoice callback reaches POST /api/webhooks/billing/xendit (the one callback URL of the Xendit account); billing/routes.mjs
// hands every external_id that starts with ORDER_PREFIX to creditCallback below. Xendit facts are as in billing/xendit.mjs
// (public docs, unverified against a live account): x-callback-token header, invoice body { id, external_id, status, amount, currency }.
import { randomUUID } from 'node:crypto';
import { HttpError } from '../auth.mjs';
import { callJson, safeEqual, ProviderError, fetchTransport } from '../billing/common.mjs';
import { XENDIT_HOST } from '../billing/xendit.mjs';
import { configured } from '../billing/providers.mjs';
import { refuse } from './limits.mjs';

export const PACKS = { p25: { amount: 25000, credits: 250 }, p50: { amount: 50000, credits: 525 }, p100: { amount: 100000, credits: 1100 }, p250: { amount: 250000, credits: 2750 } };
// Xendit invoice payment_methods per method of the top-up sheet; virtual accounts only from p100. GoPay is paid through QRIS.
export const METHODS = { qris: ['QRIS'], ewallet: ['OVO', 'DANA', 'SHOPEEPAY', 'LINKAJA'], card: ['CREDIT_CARD'], va: ['BCA', 'BNI', 'BRI', 'MANDIRI', 'PERMATA', 'BSI'] };
export const VA_FROM = 100000;
export const ORDER_PREFIX = 'solv-credits-';

export const isCreditCallback = (raw) => {
  try { return String((JSON.parse(raw) || {}).external_id || '').startsWith(ORDER_PREFIX); } catch { return false; }
};

/** -> { orderId, invoiceUrl, status: 'pending' }. who: { user, walletId }. */
export async function createTopup(db, { user, walletId, pack, method }, { env = process.env, transport, now = () => Date.now(), appUrl } = {}) {
  const p = PACKS[pack];
  if (!p) throw new HttpError(400, 'Pick a credit pack: p25, p50, p100 or p250.');
  if (!METHODS[method]) throw new HttpError(400, 'Pick a payment method: qris, ewallet, card or va.');
  if (method === 'va' && p.amount < VA_FROM) throw new HttpError(400, 'Virtual account payment starts from the Rp100.000 pack.');
  if (!configured(env).xendit) throw refuse('upstream_error', 'Top-up is not set up on this server.', null);
  const orderId = ORDER_PREFIX + randomUUID();
  const back = appUrl ? appUrl.replace(/\/$/, '') + '/?topup=' + encodeURIComponent(orderId) : undefined;
  let inv;
  try {
    inv = await callJson(transport || fetchTransport(), XENDIT_HOST + '/v2/invoices', {
      headers: { authorization: 'Basic ' + Buffer.from(env.XENDIT_SECRET_KEY + ':').toString('base64') },
      body: { external_id: orderId, amount: p.amount, currency: 'IDR', payer_email: user.email, description: 'Solvarium credits: ' + p.credits,
        payment_methods: METHODS[method], invoice_duration: 86400, success_redirect_url: back, failure_redirect_url: back,
        metadata: { kind: 'chat-credits', order_id: orderId } } });
  } catch (e) {
    if (e instanceof ProviderError) { console.error('chat topup:', e.message, e.status); throw refuse('upstream_error', 'The payment provider did not answer. Try again.', 'retry'); }
    throw e;
  }
  if (!inv || !inv.id || !inv.invoice_url) throw refuse('upstream_error', 'The payment provider did not answer. Try again.', 'retry');
  await db.run("INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_id, invoice_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
    orderId, walletId, user.id, pack, p.credits, p.amount, method, inv.id, inv.invoice_url, new Date(now()).toISOString());
  return { orderId, invoiceUrl: inv.invoice_url, status: 'pending' };
}

/** GET topup/:orderId for the user who started it. */
export async function topupStatus(db, user, orderId) {
  const o = await db.get('SELECT id, status, credits, user_id FROM chat_orders WHERE id = ?', String(orderId));
  if (!o || o.user_id !== user.id) throw new HttpError(404, 'Order not found.');
  return { orderId: o.id, status: o.status, credits: Number(o.credits) };
}

/** The verified callback. -> { status, result }: 401 bad token, 400 bad payload or a mismatch with the order, 200 applied | duplicate | ignored. */
export async function creditCallback(db, ledger, raw, token, { env = process.env, now = () => Date.now() } = {}) {
  if (!env.XENDIT_WEBHOOK_TOKEN || !token || !safeEqual(token, env.XENDIT_WEBHOOK_TOKEN)) return { status: 401, result: 'bad signature' };
  let e;
  try { e = JSON.parse(raw); } catch { return { status: 400, result: 'bad payload' }; }
  const id = String(e.external_id || ''), st = String(e.status || '').toUpperCase();
  const o = await db.get('SELECT * FROM chat_orders WHERE id = ?', id);
  if (!o) return { status: 200, result: 'ignored' }; // not one of ours (answered 200 so Xendit stops retrying)
  if ((o.invoice_id && e.id && String(e.id) !== o.invoice_id) || (e.currency && e.currency !== 'IDR')) return { status: 400, result: 'bad payload' };
  if (st === 'PAID' || st === 'SETTLED') {
    if (Math.round(Number(e.paid_amount || e.amount)) !== Number(o.amount)) return { status: 400, result: 'bad payload' };
    return db.tx(async (t) => {
      const won = await t.get("UPDATE chat_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid' RETURNING id", new Date(now()).toISOString(), id);
      if (!won) return { status: 200, result: 'duplicate' };
      await ledger.purchase(t, o.wallet, Number(o.credits), id, 'Top up ' + o.pack);
      return { status: 200, result: 'applied' };
    });
  }
  if (st === 'EXPIRED' || st === 'FAILED') {
    await db.run("UPDATE chat_orders SET status = ? WHERE id = ? AND status = 'pending'", st.toLowerCase(), id);
    return { status: 200, result: 'applied' };
  }
  return { status: 200, result: 'ignored' };
}
