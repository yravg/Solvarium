// Pricing catalogue (T-13-01): every option a buyer can choose, in one list. Pure: no React, no DOM, no fetch.
// input: none (reads PLANS from ./plans.js and PACKS from views/chat/billing/logic.js by reference, never copies their numbers).
// output: OPTIONS, one entry per option, key order fixed:
//   { id, group: 'self' | 'contract' | 'cloud', nameKey, prices: { USD?: { amount }, IDR?: { amount, approx? } } | null (major units),
//     period: 'month' | 'year' | 'one-off' | null, seats (users included, null = not seat based), perSeat, checkout: 'in-app' | 'quote' | 'none',
//     lines (i18n keys), currencies, draft, status, ...source refs (plan / pack / packs) }
//   prices null means no price exists yet: status says why ('unpriced' = to be set by the owner, 'packs' = priced by the credit packs). Never 0.
// refusals: optionOf(unknown id) -> null; optionsFor(a currency nobody sells in) -> [].
// source: self-serve = PLANS / PACKS (prices final, owner 2026-11-11); contract = docs/plans/landing-gtm-2026-11.md "Price list on the site (annual)",
//   FX USD 1 = IDR 16,500, DRAFT until the owner confirms them; cloud = docs/plans/demo-recreation.prd.md section 3 (no prices set).
// Checkout: only 'in-app' entries can be bought in the app; the server refuses every other id (priceFor has no row, 400 not_buyable).
import { PLANS } from './plans.js';
import { PACKS } from '../views/chat/billing/logic.js';

export const GROUPS = ['self', 'contract', 'cloud'];
// Where "Talk to us" goes. null: the owner has not set the sales address yet, so the action shows disabled with a note.
export const SALES_CONTACT = null;
const BOTH = ['USD', 'IDR'];
const K = 'ws.cbill.cat_';

const plan = (id, checkout) => ({ id, group: 'self', nameKey: 'ws.cbill.plan_' + id, prices: PLANS[id].prices || { USD: { amount: PLANS[id].price }, IDR: { amount: PLANS[id].price } },
  period: PLANS[id].period, seats: PLANS[id].seats, perSeat: false, checkout, lines: [], currencies: BOTH, draft: false, status: 'final', plan: PLANS[id] });
const pack = (p) => ({ id: p.id, group: 'self', nameKey: K + 'pack', prices: { IDR: { amount: p.rp } }, period: 'one-off', seats: null, perSeat: false, checkout: 'in-app',
  lines: [K + 'pack_credits'], currencies: ['IDR'], draft: false, status: 'final', pack: p });
const contract = (id, usd, idr, period, seats, perSeat, lines, extra = {}) => ({ id, group: 'contract', nameKey: K + id, prices: { USD: { amount: usd }, IDR: { amount: idr, approx: true } },
  period, seats, perSeat, checkout: 'quote', lines, currencies: BOTH, draft: true, status: 'draft', ...extra });
const cloud = (id, extra = {}) => ({ id, group: 'cloud', nameKey: K + id, prices: null, period: null, seats: null, perSeat: false, checkout: 'quote',
  lines: [K + id + '_1'], currencies: BOTH, draft: false, status: 'unpriced', ...extra });

export const OPTIONS = [
  plan('free', 'none'), plan('plus', 'in-app'), plan('pro', 'in-app'),
  ...PACKS.map(pack),
  { id: 'byok', group: 'self', nameKey: K + 'byok', prices: { USD: { amount: 0 }, IDR: { amount: 0 } }, period: null, seats: null, perSeat: false, checkout: 'none',
    lines: [K + 'byok_1'], currencies: BOTH, draft: false, status: 'final' },
  contract('planner', 1200, 19800000, 'year', 1, true, [K + 'planner_1']),
  contract('project_team', 9000, 148500000, 'year', 10, false, [K + 'project_team_1']),
  contract('enterprise', 48000, 792000000, 'year', 40, false, [K + 'enterprise_1'], { from: true }),
  contract('pilot', 6000, 99000000, 'one-off', null, false, [K + 'pilot_1', K + 'pilot_2'], { weeks: [6, 8], creditDays: 60 }),
  cloud('cloud_credits', { checkout: 'in-app', currencies: ['IDR'], status: 'packs', packs: PACKS.map(p => p.id) }),
  cloud('cloud_installers'), cloud('cloud_sync'), cloud('cloud_team'), cloud('cloud_enterprise'),
];

export const optionOf = (id) => OPTIONS.find(o => o.id === id) || null;
export const groupOf = (group) => OPTIONS.filter(o => o.group === group);
/** The options a buyer paying in `currency` can choose, catalogue order; price = { amount, currency, approx } in that currency or null. */
export const optionsFor = (currency) => OPTIONS.filter(o => o.currencies.includes(currency)).map(o => {
  const row = o.prices && o.prices[currency];
  return { ...o, price: row ? { amount: row.amount, currency, approx: !!row.approx } : null };
});
/** mailto for a "Talk to us" action, or null while no sales address is set. */
export const contactLink = (id, address = SALES_CONTACT) => (address && optionOf(id) ? 'mailto:' + address + '?subject=' + encodeURIComponent('Solvarium: ' + id) : null);
