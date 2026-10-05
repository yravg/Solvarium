// Plan entitlements (T-13-01, re-scoped by spec section 7 and decision D4).
// No feature is paid-only: every plan runs every screen, menu and agent action.
// Plans differ in active project slots only. Free = F46 (2 active, 2 archives a week);
// Pro = one paid plan per user with unlimited active projects. Team comes later (D4).
// The F46 rules themselves live in analysis/reports/plan.js; this module never copies them.
import { FREE_PLAN } from '../analysis/reports/plan.js';

// ponytail: prices are DRAFT recommendations until Enrico sets them (D4, audit later). D3 is made: Xendit bills
// customers in Indonesia in IDR, Paddle (merchant of record) bills everyone else in USD. `price` / `currency`
// stay the USD default for callers that read one price; `prices` is the table by currency (major units).
// `seats`: members (plus pending invites) an organisation may hold on the plan (T-13-04, workspace/logic/team.js); Team's 5 is the
// DRAFT starting pack until seats are sold.
export const PLANS = {
  free: { ...FREE_PLAN, price: 0, period: null, seats: 1 },
  pro: { tier: 'pro', activeLimit: Infinity, archivesPerWeek: Infinity, price: 29, currency: 'USD', period: 'month', draft: true, seats: 1,
    prices: { USD: { amount: 29, draft: true }, IDR: { amount: 399000, draft: true } } },
  team: { tier: 'team', activeLimit: Infinity, archivesPerWeek: Infinity, available: false, seats: 5 },
};
export const BUYABLE = ['pro'];

// Store plan for createStore({ plan }): null (local / single-file build) means no limits at all.
export const planFor = (tier) => PLANS[tier] || PLANS.free;
export const isUnlimited = (plan) => !plan || plan.activeLimit === Infinity;

// Currency by the buyer's billing country: Indonesia pays in IDR (Xendit), everyone else in USD (Paddle).
export const DEFAULT_CURRENCY = 'USD';
export const normCountry = (c) => { const s = String(c || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(s) ? s : ''; };
export const currencyForCountry = (country) => (normCountry(country) === 'ID' ? 'IDR' : DEFAULT_CURRENCY);
// { amount (major units), currency, draft, cents } for a tier in a currency; null when the tier has no such price.
export function priceFor(tier, currency = DEFAULT_CURRENCY) {
  const row = PLANS[tier] && PLANS[tier].prices && PLANS[tier].prices[currency];
  return row ? { amount: row.amount, currency, draft: !!row.draft, cents: row.amount * 100 } : null;
}
// "29 USD", "399,000 IDR": fixed en grouping so the text never depends on the runtime locale.
export function formatMoney(amount, currency) {
  const [i, f] = Math.abs(amount).toFixed(currency === 'IDR' ? 0 : 2).replace(/\.00$/, '').split('.');
  return (amount < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, ',') + (f ? '.' + f : '') + ' ' + currency;
}
