// Plan entitlements (T-13-01, re-scoped by spec section 7 and decision D4).
// No feature is paid-only: every plan runs every screen, menu and agent action.
// Plans differ in active project slots only. Free = F46 (2 active, 2 archives a week);
// Pro = one paid plan per user with unlimited active projects. Team comes later (D4).
// The F46 rules themselves live in analysis/reports/plan.js; this module never copies them.
import { FREE_PLAN } from '../analysis/reports/plan.js';

// ponytail: price is a DRAFT placeholder until Enrico sets it (D4); the provider is a sandbox mock (D3).
export const PLANS = {
  free: { ...FREE_PLAN, price: 0, period: null },
  pro: { tier: 'pro', activeLimit: Infinity, archivesPerWeek: Infinity, price: 29, currency: 'USD', period: 'month', draft: true },
  team: { tier: 'team', activeLimit: Infinity, archivesPerWeek: Infinity, available: false },
};
export const BUYABLE = ['pro'];

// Store plan for createStore({ plan }): null (local / single-file build) means no limits at all.
export const planFor = (tier) => PLANS[tier] || PLANS.free;
export const isUnlimited = (plan) => !plan || plan.activeLimit === Infinity;
