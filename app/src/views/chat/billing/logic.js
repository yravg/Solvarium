// Pure rules behind the chat shell billing UI (boards CH04-CH06, docs/architecture/chat-contract.md, PRD chat-shell CHS-050..084).
// No React, no fetch: the components in this folder and scripts/test-chat-billing.mjs both read it.
import { PROVIDER_PRESETS, keyHint } from '../../../agent/models.js';
import { PLANS, priceFor } from '../../../billing/plans.js';

// ---------------------------------------------------------------- credits (Decision 3, 4)
export const CREDIT_RP = 100;
export const LOW_BALANCE = 10;
/** Top-up packs (contract ids). bonus = % over Rp100 a credit, capped at +10 %. */
export const PACKS = [
  { id: 'p25', code: 'SV-CR-25K', rp: 25000, credits: 250, bonus: 0 },
  { id: 'p50', code: 'SV-CR-50K', rp: 50000, credits: 525, bonus: 5 },
  { id: 'p100', code: 'SV-CR-100K', rp: 100000, credits: 1100, bonus: 10 },
  { id: 'p250', code: 'SV-CR-250K', rp: 250000, credits: 2750, bonus: 10 },
];
export const packOf = (id) => PACKS.find(p => p.id === id) || null;
/** Xendit methods in board order (Decision 5): virtual account only from the Rp100.000 pack. */
export const METHODS = ['qris', 'va', 'ewallet', 'card'];
export const VA_FROM_RP = 100000;
export const methodsFor = (packId) => { const p = packOf(packId); return p ? METHODS.filter(m => m !== 'va' || p.rp >= VA_FROM_RP) : []; };
export const methodAllowed = (packId, method) => methodsFor(packId).includes(method);
/** Keeps a chosen method when the new pack allows it, else QRIS. */
export const fixMethod = (packId, method) => (methodAllowed(packId, method) ? method : 'qris');

const group = (n, sep) => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, sep);
/** 'Rp25.000' (Indonesian dot grouping, fixed so the text never depends on the runtime locale). */
export const formatRp = (n) => 'Rp' + group(n, '.');
/** Pack credits as the board prints them next to rupiah: '1.100'. */
export const formatPackCredits = (n) => group(n, '.');
/** Balances and ledger rows: '1,240'. */
export const formatCredits = (n) => (n < 0 ? '−' : '') + group(n, ',');

/** The wallet the composer spends from: me.wallet ('org' only when an org wallet exists), or the scope asked for. null offline. */
export function walletOf(me, scope) {
  if (!me || !me.balance) return null;
  const s = scope || me.wallet;
  return (s === 'org' && me.balance.org) || me.balance.personal || null;
}
export const balanceTone = (balance, mode) => (mode !== 'credits' || balance == null ? '' : balance <= 0 ? 'bad' : balance < LOW_BALANCE ? 'warn' : '');
export const isLow = (balance, mode) => mode === 'credits' && balance != null && balance > 0 && balance < LOW_BALANCE;
export const isOut = (balance, mode) => mode === 'credits' && balance != null && balance <= 0;
/** Starter vs paid bar widths in % (starter first, Decision 3: starter credits are used first). */
export function split(w) {
  const total = w ? w.balance : 0;
  if (!total || total <= 0) return { starter: 0, paid: 0 };
  const starter = Math.round(Math.min(w.starter || 0, total) / total * 100);
  return { starter, paid: 100 - starter };
}

// ---------------------------------------------------------------- mode switch (CHS-062, 063)
/**
 * target 'credits' | 'byok'; ctx { current, streaming, byok: { status } | null }.
 * -> { mode, locked, openKeySheet, sendDisabled }: never moves a chat to credits by itself.
 */
export function switchMode(target, { current = 'credits', streaming = false, byok = null } = {}) {
  if (streaming) return { mode: current, locked: true, openKeySheet: false, sendDisabled: false };
  if (target !== 'byok') return { mode: 'credits', locked: false, openKeySheet: false, sendDisabled: false };
  const st = byok && byok.status;
  if (st === 'connected') return { mode: 'byok', locked: false, openKeySheet: false, sendDisabled: false };
  if (st === 'invalid') return { mode: 'byok', locked: false, openKeySheet: false, sendDisabled: true };
  return { mode: current, locked: false, openKeySheet: true, sendDisabled: false };
}
/** Send is off with a rejected key or at 0 credits; an unknown balance (offline) keeps the local path. */
export const canSend = ({ mode, balance = null, byok = null }) => (mode === 'byok' ? !!byok && byok.status === 'connected' : !isOut(balance, 'credits'));

// ---------------------------------------------------------------- gate cards (CHS-063..067)
export const GATES = {
  insufficient_credits: { status: 402 }, daily_limit_reached: { status: 429 }, compare_limit: { status: 429 }, rate_limited: { status: 429 },
  feature_locked: { status: 403 }, attachment_limit: { status: 413 }, concurrent_turn: { status: 409 }, byok_key_invalid: { status: 401, tone: 'bad' },
  model_not_in_provider: { status: 409, toast: true }, upstream_error: { status: 502 },
};
export const CTA_ACTIONS = ['topup', 'byok', 'plans', 'fixkey', 'retry', 'credits-once'];
/** Gate JSON -> what the card shows. message is the server text, verbatim; one button from cta, never an invented one. */
export function gateView(gate) {
  if (!gate || typeof gate.code !== 'string' || typeof gate.message !== 'string') return null;
  const g = GATES[gate.code];
  const c = gate.cta, action = c && CTA_ACTIONS.includes(c.action) ? c.action : null;
  return {
    code: gate.code, message: gate.message, titleKey: g ? 'ws.cbill.g_' + gate.code : 'ws.cbill.g_unknown',
    tone: (g && g.tone) || 'warn', toast: !!(g && g.toast),
    cta: action ? { action, label: typeof c.label === 'string' && c.label.trim() ? c.label : null, labelKey: 'ws.cbill.cta_' + action } : null,
  };
}

// ---------------------------------------------------------------- key sheet providers (Decision 9)
/** The key-based providers of the Models tab presets, grouped as the board; name = the short vendor name of CH05. */
export const KEY_PROVIDERS = [
  { id: 'claude', name: 'Anthropic', mark: 'A', group: 'popular', sub: 'claude' },
  { id: 'openai', name: 'OpenAI', mark: 'O', group: 'popular', sub: 'gpt' },
  { id: 'gemini', name: 'Google Gemini', mark: 'G', group: 'popular', sub: 'gemini' },
  { id: 'openrouter', name: 'OpenRouter', mark: 'O', group: 'popular', sub: 'router' },
  { id: 'deepseek', name: 'DeepSeek', mark: 'D', group: 'more', sub: 'deepseek' },
  { id: '9router', name: '9router', mark: '9', group: 'more', sub: '9router' },
  { id: 'typesafe', name: 'TypeSafe Jev', mark: 'T', group: 'more', sub: 'jev' },
  { id: 'custom', name: 'Custom OpenAI-compatible', mark: 'C', group: 'more', sub: 'custom' },
];
export const presetOf = (id) => PROVIDER_PRESETS.find(p => p.id === id) || null;
export const providerName = (id) => { const p = KEY_PROVIDERS.find(x => x.id === id); return p ? p.name : (presetOf(id) || {}).name || String(id || ''); };
export const maskHint = (k) => keyHint(k);
/** Key chip parts: [provider, hint, state] (state is a word the component turns into a string). */
export function keyChipText(byok) {
  if (!byok || byok.status === 'unset' || !byok.provider) return ['unset'];
  return [providerName(byok.provider), byok.hint || '', byok.status === 'invalid' ? 'invalid' : 'connected'].filter(Boolean);
}
export const keyChipTone = (byok) => (!byok ? 'off' : byok.status === 'invalid' ? 'bad' : byok.status === 'connected' ? 'ok' : 'off');

// ---------------------------------------------------------------- plans (CHS-080..084)
export const PLAN_ORDER = ['free', 'plus', 'pro'];
export const planPrice = (tier) => { const p = priceFor(tier, 'IDR'); return formatRp(p ? p.amount : (PLANS[tier] || {}).price || 0); };
export const PLAN_LINES = {
  free: ['ws.cbill.pl_free_1', 'ws.cbill.pl_free_2', 'ws.cbill.pl_free_3', 'ws.cbill.pl_free_4'],
  plus: ['ws.cbill.pl_plus_1', 'ws.cbill.pl_plus_2', 'ws.cbill.pl_paid_cap', 'ws.cbill.pl_plus_4'],
  pro: ['ws.cbill.pl_pro_1', 'ws.cbill.pl_pro_2', 'ws.cbill.pl_paid_cap', 'ws.cbill.pl_pro_4'],
};

// ---------------------------------------------------------------- onboarding flow (CHS-070..079)
export const OB_STEPS = ['welcome', 'role', 'tools', 'help', 'team', 'pay', 'model'];
export const OB_OPTIONS = {
  role: ['planner', 'pm', 'engineer', 'cost', 'doc', 'owner'],
  tools: ['p6', 'msp', 'excel', 'spider', 'asta', 'powerbi', 'none'],
  help: ['health', 'delays', 'lookahead', 'level', 'import', 'report'],
  team: ['me', 'team', 'company'],
  pay: ['credits', 'key'],
};
const MULTI = new Set(['tools', 'help']);
export const obStart = (answers = {}) => ({ step: 0, needKey: false, done: false, skipped: false, answers: { role: null, tools: [], help: [], team: null, pay: null, model: 'auto', ...answers } });
export const obStepId = (s) => OB_STEPS[s.step];
const at = (s, step) => ({ ...s, step: Math.max(0, Math.min(step, OB_STEPS.length - 1)), needKey: false });
/** Events: next | back | skip | pick { key, value } | keySaved | keyClosed. Single choice advances, multi-select toggles ('none' is exclusive). */
export function obReduce(s, ev) {
  if (s.done) return s;
  const last = OB_STEPS.length - 1;
  switch (ev.type) {
    case 'next': return s.step >= last ? { ...s, done: true } : at(s, s.step + 1);
    case 'back': return at(s, s.step - 1);
    case 'skip': return { ...s, done: true, skipped: true, needKey: false };
    case 'keySaved': return at({ ...s, answers: { ...s.answers, pay: 'key' } }, s.step + 1);
    case 'keyClosed': return { ...s, needKey: false, answers: { ...s.answers, pay: null } }; // no key saved: nothing chosen yet
    case 'pick': {
      const { key, value } = ev;
      if (key === 'model') return typeof value === 'string' && value ? { ...s, answers: { ...s.answers, model: value } } : s;
      if (!OB_OPTIONS[key] || !OB_OPTIONS[key].includes(value)) return s;
      if (MULTI.has(key)) {
        const cur = s.answers[key];
        const next = cur.includes(value) ? cur.filter(x => x !== value) : value === 'none' ? ['none'] : [...cur.filter(x => x !== 'none'), value];
        return { ...s, answers: { ...s.answers, [key]: next } };
      }
      const a = { ...s, answers: { ...s.answers, [key]: value } };
      if (key === 'pay' && value === 'key') return { ...a, needKey: true };
      return at(a, s.step + 1);
    }
    default: return s;
  }
}
export const walletFor = (team) => (team === 'team' || team === 'company' ? 'org' : 'personal');
/** What the host applies after the flow: wallet scope, billing mode, Home starts (ticked help, in tick order). */
export const obResult = (s) => ({ answers: s.answers, skipped: !!s.skipped, wallet: walletFor(s.answers.team), mode: s.answers.pay === 'key' ? 'byok' : 'credits', starts: s.answers.help.slice() });
