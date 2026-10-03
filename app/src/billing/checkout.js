// Checkout and billing (T-13-02). The payment provider sits behind one small interface:
//   { name, checkout({ tier, email, termsVersion, country }), cancel(), resume(), subscription(), invoices() }
// The browser only has the sandbox provider: it keeps the subscription in local storage, takes no card and
// moves no money (RULES 9). The real providers live on the server (D3: Xendit for Indonesia in IDR, Paddle
// elsewhere in USD; server/billing/providers.mjs picks one per checkout from the billing country and
// server/billing.mjs takes their webhooks). The currency and provider are recorded on the subscription and
// on every invoice, so Billing shows what was charged and by whom.
import { BUYABLE, planFor, priceFor, currencyForCountry, normCountry } from './plans.js';

export const BILLING_KEY = 'schedmate.billing';
export const PLAN_EVENT = 'schedmate:plan';

const addMonth = (ms) => { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() + 1); return d.getTime(); };
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

export function sandboxProvider({ storage, now = () => Date.now(), rand = Math.random } = {}) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : memory());
  const read = () => { try { return JSON.parse(st.getItem(BILLING_KEY) || 'null') || { sub: null, invoices: [] }; } catch { return { sub: null, invoices: [] }; } };
  const write = (s) => { st.setItem(BILLING_KEY, JSON.stringify(s)); announce(tierOf(s.sub)); };
  const id = (p) => p + '_' + Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0');
  const invoice = (s, tier, currency, at) => { const p = priceFor(tier, currency) || priceFor(tier); s.invoices.unshift({ id: id('inv'), amountCents: p.cents, currency: p.currency, provider: 'sandbox', status: 'paid', issuedAt: new Date(at).toISOString(), sandbox: true }); };
  return {
    name: 'sandbox',
    async checkout({ tier, email, termsVersion, country }) {
      if (!BUYABLE.includes(tier)) return { ok: false, error: 'not_buyable' };
      if (!termsVersion) return { ok: false, error: 'terms_not_accepted' }; // T-13-05: versioned acceptance
      const s = read(), at = now(), currency = currencyForCountry(country);
      s.sub = { id: id('sub'), tier, status: 'active', email: email || '', startedAt: new Date(at).toISOString(), renewsAt: new Date(addMonth(at)).toISOString(), cancelAtPeriodEnd: false, termsVersion: termsVersion || null, provider: 'sandbox', currency, country: normCountry(country) || null };
      invoice(s, tier, currency, at);
      write(s);
      return { ok: true, subscription: s.sub };
    },
    // Cancel at period end: the plan stays until renewsAt, then the account is free again.
    async cancel() { const s = read(); if (s.sub) { s.sub.cancelAtPeriodEnd = true; write(s); } return s.sub; },
    async resume() { const s = read(); if (s.sub) { s.sub.cancelAtPeriodEnd = false; write(s); } return s.sub; },
    // Renewals happen lazily on read: each passed period either bills again or ends a cancelled plan.
    subscription() {
      const s = read(); let changed = false;
      while (s.sub && s.sub.status === 'active' && Date.parse(s.sub.renewsAt) <= now()) {
        const due = Date.parse(s.sub.renewsAt);
        if (s.sub.cancelAtPeriodEnd) s.sub.status = 'ended';
        else { invoice(s, s.sub.tier, s.sub.currency, due); s.sub.renewsAt = new Date(addMonth(due)).toISOString(); }
        changed = true;
      }
      if (changed) write(s);
      return s.sub;
    },
    invoices() { this.subscription(); return read().invoices; },
  };
}

// The plan the account is on right now: an active subscription's tier, otherwise free.
export const tierOf = (sub) => (sub && sub.status === 'active' ? sub.tier : 'free'); // subscription() ends a lapsed plan first
export const currentPlan = (provider) => planFor(tierOf(provider.subscription()));

// Tell open screens the plan changed, so a new createStore({ plan }) takes it without a reload.
function announce(tier) {
  if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent(PLAN_EVENT, { detail: { tier } }));
}

let shared = null;
export const billing = () => shared || (shared = sandboxProvider());
