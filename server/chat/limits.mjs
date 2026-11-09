// Plan limits and gate refusals of the chat shell (chat-contract.md "Plans", CHS-044, CHS-081, CHS-083, CHS-084).
// Key mode and a null plan (desktop) have no Solvarium limits: up to 4 compare columns, no caps, all models.
import { HttpError } from '../auth.mjs';

export const STARTER = { credits: 50, days: 14 }; // CHS-056: 14 days is still an assumption
export const MONTHLY = { plus: 1000, pro: 3000 };
export const FAIR_USE = { messages: 60, minutes: 10 };
export const ATTACH = { count: 5, bytes: 20 * 1024 * 1024 };
export const CONTEXT = { bytes: 24 * 1024, refs: 5 }; // chat-contract.md v1.1: the turn context, UTF-8 JSON (server/chat/context.mjs)

const PLAN = {
  free: { dailyCreditMessages: 20, compareMax: 2, compareRunsPerDay: 3, models: 'standard', fairUse: null },
  plus: { dailyCreditMessages: null, compareMax: 3, compareRunsPerDay: null, models: 'all', fairUse: FAIR_USE },
  pro: { dailyCreditMessages: null, compareMax: 4, compareRunsPerDay: null, models: 'all', fairUse: FAIR_USE },
};
const NONE = { dailyCreditMessages: null, compareMax: 4, compareRunsPerDay: null, models: 'all', fairUse: null };

/** The plan the chat bills by: an organisation's tier, team counts as pro, anything unknown as free; null stays null. */
export const chatPlan = (tier) => (tier == null ? null : tier === 'team' ? 'pro' : PLAN[tier] ? tier : 'free');
export const limitsOf = (plan, mode) => (mode === 'byok' || plan == null ? NONE : PLAN[plan]);

const CTA = {
  topup: { label: 'Top up', action: 'topup' },
  byok: { label: 'Use my API key', action: 'byok' },
  plans: { label: 'See plans', action: 'plans' },
  fixkey: { label: 'Fix key', action: 'fixkey' },
  retry: { label: 'Retry', action: 'retry' },
  credits: { label: 'Use credits for this message', action: 'credits-once' },
};
const STATUS = { insufficient_credits: 402, daily_limit_reached: 429, compare_limit: 429, rate_limited: 429, feature_locked: 403,
  attachment_limit: 413, context_too_large: 413, concurrent_turn: 409, byok_key_invalid: 401, model_not_in_provider: 409, upstream_error: 502 };

/** Gate = { code, message, cta }. */
export const gate = (code, message, cta = null) => ({ code, message, cta: cta ? CTA[cta] : null });
export const gateStatus = (code) => STATUS[code] || 400;
/** Thrown before any stream: index.mjs answers { error, code, message, cta } with the contract status. */
export const refuse = (code, message, cta) => { const g = gate(code, message, cta); return new HttpError(gateStatus(code), message, g); };

export const MSG = {
  insufficient: 'Not enough credits for this message. Top up or use your own API key.',
  daily: (n) => `You have used today's ${n} credit messages on the Free plan. Use your own API key or see plans.`,
  compareCols: (n) => `Your plan compares up to ${n} models at once.`,
  compareRuns: (n) => `The Free plan includes ${n} compare runs a day. Use your own API key or see plans.`,
  fairUse: (f) => `Fair use is ${f.messages} messages in ${f.minutes} minutes. Wait a moment and try again.`,
  premium: (name) => `${name} is a Premium model. Free includes Standard models; see plans for all models.`,
  contextTooLarge: `The schedule facts sent with this message are larger than ${CONTEXT.bytes / 1024} KB. Remove a reference and send again.`,
  attachments: `Attach at most ${ATTACH.count} files and ${ATTACH.bytes / 1048576} MB in one message.`,
  concurrent: 'Another message is still being answered. Wait for it or stop it first.',
  keyInvalid: (provider) => `Your API key was rejected by ${provider}. Update key or use credits.`,
  keyUnset: 'No API key is set up yet. Add your key or use credits.',
  notInProvider: (model) => `${model} isn't available with this key.`,
  rateLimited: (provider) => `${provider} is rate limiting your key. Try again shortly, or use credits for this message.`,
  noUpstream: 'Credits mode is not set up on this server',
  upstream: 'The model did not answer. Try again.',
};
