// Pure rules behind the chat shell billing UI (boards CH04-CH06, docs/architecture/chat-contract.md, PRD chat-shell CHS-050..084).
// No React, no fetch: the components in this folder and scripts/test-chat-billing.mjs both read it.
import { PROVIDER_PRESETS, keyHint } from '../../../agent/models.js';
import { PLANS, priceFor } from '../../../billing/plans.js';

export type BillingMode = 'credits' | 'byok';
export type WalletScope = 'personal' | 'org';
export type PaymentMethod = 'qris' | 'va' | 'ewallet' | 'card';
export type PlanTier = 'free' | 'plus' | 'pro';
export type GateCtaAction = 'topup' | 'byok' | 'plans' | 'fixkey' | 'retry' | 'credits-once';
export type BalanceTone = '' | 'warn' | 'bad';
export type KeyChipTone = 'off' | 'ok' | 'bad';
export type ObStepName = 'welcome' | 'role' | 'tools' | 'help' | 'team' | 'pay' | 'model';
export type ObOptionKey = 'role' | 'tools' | 'help' | 'team' | 'pay';

export interface CreditPack {
  id: string;
  code: string;
  rp: number;
  credits: number;
  bonus: number;
}

export interface WalletData {
  balance: number;
  starter?: number;
  monthly?: number;
  purchased?: number;
  starterExpiresAt?: string | null;
}

export interface ByokInfo {
  status?: 'connected' | 'invalid' | 'unset' | string | null;
  provider?: string | null;
  hint?: string | null;
}

export interface BillingMe {
  mode?: BillingMode | string;
  wallet?: WalletScope | string;
  plan?: PlanTier | string;
  byok?: ByokInfo | null;
  balance?: {
    personal?: WalletData | null;
    org?: WalletData | null;
  } | null;
}

export interface SwitchModeContext {
  current?: BillingMode | string;
  streaming?: boolean;
  byok?: ByokInfo | null;
}

export interface SwitchModeResult {
  mode: BillingMode;
  locked: boolean;
  openKeySheet: boolean;
  sendDisabled: boolean;
}

export interface GateInput {
  code?: unknown;
  message?: unknown;
  cta?: { action?: string; label?: unknown } | null;
}

export interface GateViewModel {
  code: string;
  message: string;
  titleKey: string;
  tone: 'warn' | 'bad';
  toast: boolean;
  cta: { action: GateCtaAction; label: string | null; labelKey: string } | null;
}

export interface KeyProviderMeta {
  id: string;
  name: string;
  mark: string;
  group: 'popular' | 'more';
  sub: string;
}

export interface OnboardingAnswers {
  role: string | null;
  tools: string[];
  help: string[];
  team: string | null;
  pay: string | null;
  model: string;
}

export interface OnboardingState {
  step: number;
  needKey: boolean;
  done: boolean;
  skipped: boolean;
  answers: OnboardingAnswers;
}

export type OnboardingEvent =
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'skip' }
  | { type: 'keySaved' }
  | { type: 'keyClosed' }
  | { type: 'pick'; key: ObOptionKey | 'model'; value: string };

export interface OnboardingResult {
  answers: OnboardingAnswers;
  skipped: boolean;
  wallet: WalletScope;
  mode: BillingMode;
  starts: string[];
}

export const CREDIT_RP = 100;
export const LOW_BALANCE = 10;

export const PACKS: readonly CreditPack[] = [
  { id: 'p25', code: 'SV-CR-25K', rp: 25000, credits: 250, bonus: 0 },
  { id: 'p50', code: 'SV-CR-50K', rp: 50000, credits: 525, bonus: 5 },
  { id: 'p100', code: 'SV-CR-100K', rp: 100000, credits: 1100, bonus: 10 },
  { id: 'p250', code: 'SV-CR-250K', rp: 250000, credits: 2750, bonus: 10 },
];

export const packOf = (id: string): CreditPack | null => PACKS.find(p => p.id === id) || null;
export const METHODS: readonly PaymentMethod[] = ['qris', 'va', 'ewallet', 'card'];
export const VA_FROM_RP = 100000;
export const methodsFor = (packId: string): PaymentMethod[] => {
  const p = packOf(packId);
  return p ? METHODS.filter(m => m !== 'va' || p.rp >= VA_FROM_RP) : [];
};
export const methodAllowed = (packId: string, method: PaymentMethod): boolean => methodsFor(packId).includes(method);
export const fixMethod = (packId: string, method: PaymentMethod): PaymentMethod => (methodAllowed(packId, method) ? method : 'qris');

const group = (n: number, sep: string): string => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, sep);
export const formatRp = (n: number): string => 'Rp' + group(n, '.');
export const formatPackCredits = (n: number): string => group(n, '.');
export const formatCredits = (n: number): string => (n < 0 ? '−' : '') + group(n, ',');

export function walletOf(me: BillingMe | null | undefined, scope?: WalletScope | string): WalletData | null {
  if (!me || !me.balance) return null;
  const s = scope || me.wallet;
  return (s === 'org' && me.balance.org) || me.balance.personal || null;
}

export const balanceTone = (balance: number | null | undefined, mode: string): BalanceTone =>
  (mode !== 'credits' || balance == null ? '' : balance <= 0 ? 'bad' : balance < LOW_BALANCE ? 'warn' : '');
export const isLow = (balance: number | null | undefined, mode: string): boolean =>
  mode === 'credits' && balance != null && balance > 0 && balance < LOW_BALANCE;
export const isOut = (balance: number | null | undefined, mode: string): boolean =>
  mode === 'credits' && balance != null && balance <= 0;

export function split(w: Pick<WalletData, 'balance' | 'starter'> | null | undefined): { starter: number; paid: number } {
  const total = w ? w.balance : 0;
  if (!total || total <= 0) return { starter: 0, paid: 0 };
  const starter = Math.round(Math.min(w?.starter || 0, total) / total * 100);
  return { starter, paid: 100 - starter };
}

export function switchMode(
  target: string,
  { current = 'credits', streaming = false, byok = null }: SwitchModeContext = {},
): SwitchModeResult {
  const cur: BillingMode = current === 'byok' ? 'byok' : 'credits';
  if (streaming) return { mode: cur, locked: true, openKeySheet: false, sendDisabled: false };
  if (target !== 'byok') return { mode: 'credits', locked: false, openKeySheet: false, sendDisabled: false };
  const st = byok && byok.status;
  if (st === 'connected') return { mode: 'byok', locked: false, openKeySheet: false, sendDisabled: false };
  if (st === 'invalid') return { mode: 'byok', locked: false, openKeySheet: false, sendDisabled: true };
  return { mode: cur, locked: false, openKeySheet: true, sendDisabled: false };
}

export const canSend = ({ mode, balance = null, byok = null }: { mode: string; balance?: number | null; byok?: ByokInfo | null }): boolean =>
  (mode === 'byok' ? !!byok && byok.status === 'connected' : !isOut(balance, 'credits'));

interface GateSpec {
  status: number;
  tone?: 'warn' | 'bad';
  toast?: boolean;
}

export const GATES: Record<string, GateSpec> = {
  insufficient_credits: { status: 402 },
  daily_limit_reached: { status: 429 },
  compare_limit: { status: 429 },
  rate_limited: { status: 429 },
  feature_locked: { status: 403 },
  attachment_limit: { status: 413 },
  concurrent_turn: { status: 409 },
  byok_key_invalid: { status: 401, tone: 'bad' },
  model_not_in_provider: { status: 409, toast: true },
  upstream_error: { status: 502 },
};

export const CTA_ACTIONS: readonly GateCtaAction[] = ['topup', 'byok', 'plans', 'fixkey', 'retry', 'credits-once'];

export function gateView(gate: GateInput | null | undefined): GateViewModel | null {
  if (!gate || typeof gate.code !== 'string' || typeof gate.message !== 'string') return null;
  const g = GATES[gate.code];
  const c = gate.cta;
  const action = c && c.action && CTA_ACTIONS.includes(c.action as GateCtaAction) ? (c.action as GateCtaAction) : null;
  return {
    code: gate.code,
    message: gate.message,
    titleKey: g ? 'ws.cbill.g_' + gate.code : 'ws.cbill.g_unknown',
    tone: (g && g.tone) || 'warn',
    toast: !!(g && g.toast),
    cta: action ? { action, label: typeof c?.label === 'string' && c.label.trim() ? c.label : null, labelKey: 'ws.cbill.cta_' + action } : null,
  };
}

export const KEY_PROVIDERS: readonly KeyProviderMeta[] = [
  { id: 'claude', name: 'Anthropic', mark: 'A', group: 'popular', sub: 'claude' },
  { id: 'openai', name: 'OpenAI', mark: 'O', group: 'popular', sub: 'gpt' },
  { id: 'gemini', name: 'Google Gemini', mark: 'G', group: 'popular', sub: 'gemini' },
  { id: 'openrouter', name: 'OpenRouter', mark: 'O', group: 'popular', sub: 'router' },
  { id: 'deepseek', name: 'DeepSeek', mark: 'D', group: 'more', sub: 'deepseek' },
  { id: '9router', name: '9router', mark: '9', group: 'more', sub: '9router' },
  { id: 'typesafe', name: 'TypeSafe Jev', mark: 'T', group: 'more', sub: 'jev' },
  { id: 'custom', name: 'Custom OpenAI-compatible', mark: 'C', group: 'more', sub: 'custom' },
];

export const presetOf = (id: string): { id: string; name?: string; [key: string]: unknown } | null =>
  (PROVIDER_PRESETS as Array<{ id: string; name?: string }>).find(p => p.id === id) || null;
export const providerName = (id: string | null | undefined): string => {
  const p = KEY_PROVIDERS.find(x => x.id === id);
  return p ? p.name : (id ? presetOf(id)?.name : undefined) || String(id || '');
};
export const maskHint = (k: string): string => keyHint(k) as string;

export function keyChipText(byok: ByokInfo | null | undefined): string[] {
  if (!byok || byok.status === 'unset' || !byok.provider) return ['unset'];
  return [providerName(byok.provider), byok.hint || '', byok.status === 'invalid' ? 'invalid' : 'connected'].filter(Boolean);
}

export const keyChipTone = (byok: ByokInfo | null | undefined): KeyChipTone =>
  (!byok ? 'off' : byok.status === 'invalid' ? 'bad' : byok.status === 'connected' ? 'ok' : 'off');

export const PLAN_ORDER: readonly PlanTier[] = ['free', 'plus', 'pro'];
export const planPrice = (tier: PlanTier | string): string => {
  const p = priceFor(tier, 'IDR') as { amount?: number } | null;
  const fallback = (PLANS as Record<string, { price?: number }>)[tier];
  return formatRp(p && p.amount != null ? p.amount : (fallback && fallback.price) || 0);
};
export const PLAN_LINES: Record<PlanTier, readonly string[]> = {
  free: ['ws.cbill.pl_free_1', 'ws.cbill.pl_free_2', 'ws.cbill.pl_free_3', 'ws.cbill.pl_free_4'],
  plus: ['ws.cbill.pl_plus_1', 'ws.cbill.pl_plus_2', 'ws.cbill.pl_paid_cap', 'ws.cbill.pl_plus_4'],
  pro: ['ws.cbill.pl_pro_1', 'ws.cbill.pl_pro_2', 'ws.cbill.pl_paid_cap', 'ws.cbill.pl_pro_4'],
};

export const OB_STEPS: readonly ObStepName[] = ['welcome', 'role', 'tools', 'help', 'team', 'pay', 'model'];
export const OB_OPTIONS: Record<ObOptionKey, readonly string[]> = {
  role: ['planner', 'pm', 'engineer', 'cost', 'doc', 'owner'],
  tools: ['p6', 'msp', 'excel', 'spider', 'asta', 'powerbi', 'none'],
  help: ['health', 'delays', 'lookahead', 'level', 'import', 'report'],
  team: ['me', 'team', 'company'],
  pay: ['credits', 'key'],
};

export const obStart = (answers: Partial<OnboardingAnswers> = {}): OnboardingState => ({
  step: 0,
  needKey: false,
  done: false,
  skipped: false,
  answers: { role: null, tools: [], help: [], team: null, pay: null, model: 'auto', ...answers },
});

export const obStepId = (s: OnboardingState): ObStepName => OB_STEPS[s.step];
const at = (s: OnboardingState, step: number): OnboardingState => ({ ...s, step: Math.max(0, Math.min(step, OB_STEPS.length - 1)), needKey: false });

export function obReduce(s: OnboardingState, ev: OnboardingEvent): OnboardingState {
  if (s.done) return s;
  const last = OB_STEPS.length - 1;
  switch (ev.type) {
    case 'next': return s.step >= last ? { ...s, done: true } : at(s, s.step + 1);
    case 'back': return at(s, s.step - 1);
    case 'skip': return { ...s, done: true, skipped: true, needKey: false };
    case 'keySaved': return at({ ...s, answers: { ...s.answers, pay: 'key' } }, s.step + 1);
    case 'keyClosed': return { ...s, needKey: false, answers: { ...s.answers, pay: null } };
    case 'pick': {
      const { key, value } = ev;
      if (key === 'model') return typeof value === 'string' && value ? { ...s, answers: { ...s.answers, model: value } } : s;
      if (!OB_OPTIONS[key] || !OB_OPTIONS[key].includes(value)) return s;
      if (key === 'tools' || key === 'help') {
        const cur = s.answers[key];
        const next = cur.includes(value) ? cur.filter(x => x !== value) : value === 'none' ? ['none'] : [...cur.filter(x => x !== 'none'), value];
        return { ...s, answers: { ...s.answers, [key]: next } };
      }
      const a: OnboardingState = { ...s, answers: { ...s.answers, [key]: value } };
      if (key === 'pay' && value === 'key') return { ...a, needKey: true };
      return at(a, s.step + 1);
    }
    default: return s;
  }
}

export const walletFor = (team: string | null | undefined): WalletScope => (team === 'team' || team === 'company' ? 'org' : 'personal');
export const obResult = (s: OnboardingState): OnboardingResult => ({
  answers: s.answers,
  skipped: !!s.skipped,
  wallet: walletFor(s.answers.team),
  mode: s.answers.pay === 'key' ? 'byok' : 'credits',
  starts: s.answers.help.slice(),
});
