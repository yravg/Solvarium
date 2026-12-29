// The 14-day trial (T-15-02 / T-15-03), pure: how many days are left, whether it is over, and the one state the
// header chip and the trial-expired screen read. An organisation row carries `plan` ('free' | 'plus' | 'pro' | 'team') and
// `trialEndsAt` (ISO, null for an organisation made before trials or from the account menu).
import { bestEffort } from '../../util/safe.ts';

export const TRIAL_DAYS = 14;
const DAY = 86400000;
export const PAID_PLANS = ['plus', 'pro', 'team'] as const;

export type TrialStatusKind = 'paid' | 'trial' | 'expired' | 'none';

export interface TrialOrgLike {
  plan?: string | null;
  plan_tier?: string | null;
  trialEndsAt?: string | null;
  trial_ends_at?: string | null;
  state?: TrialStatusKind | string;
}

export interface TrialState {
  state: TrialStatusKind;
  daysLeft: number | null;
  endsAt: string | null;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

const endOf = (org: TrialOrgLike | null | undefined): string | null => (org && (org.trialEndsAt || org.trial_ends_at)) || null;
const ms = (end: string | number | null | undefined): number | null => { if (end == null || end === '') return null; const t = typeof end === 'number' ? end : Date.parse(end); return Number.isFinite(t) ? t : null; };

/** whole days left (rounded up: an hour before the end is still 1 day), 0 once it is over, null without a date */
export function daysLeft(end: string | number | null | undefined, now = Date.now()): number | null {
  const t = ms(end);
  if (t == null) return null;
  return Math.max(0, Math.ceil((t - now) / DAY));
}
export const isExpired = (end: string | number | null | undefined, now = Date.now()): boolean => { const t = ms(end); return t != null && t <= now; };
export const isPaid = (org: TrialOrgLike | null | undefined): boolean => !!org && (PAID_PLANS as readonly string[]).includes((org.plan || org.plan_tier) || '');
/** the end date as the chip and the expired screen show it, '' without one */
export const fmtTrialDate = (iso: string | number | null | undefined): string => { const t = ms(iso); return t == null ? '' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };

/** -> { state: 'paid' | 'trial' | 'expired' | 'none', daysLeft, endsAt } */
export function trialState(org: TrialOrgLike | null | undefined, now = Date.now()): TrialState {
  const endsAt = endOf(org);
  if (isPaid(org)) return { state: 'paid', daysLeft: null, endsAt };
  if (!endsAt || ms(endsAt) == null) return { state: 'none', daysLeft: null, endsAt: null };
  return isExpired(endsAt, now) ? { state: 'expired', daysLeft: 0, endsAt } : { state: 'trial', daysLeft: daysLeft(endsAt, now), endsAt };
}

/** Projects home shows the Trial projects shelf only while the free trial is still running.
 *  `orgOrState` is an organisation row, or the object useTrial() already returns. */
export function showTrialShelf(orgOrState: TrialOrgLike | TrialState | null | undefined, now = Date.now()): boolean {
  const o = orgOrState as TrialOrgLike | null | undefined;
  if (o && typeof o.state === 'string' && o.plan == null && o.trialEndsAt == null && o.trial_ends_at == null) return o.state === 'trial';
  return trialState(o, now).state === 'trial';
}

export const TRIAL_BANNER_SNOOZE_MS = 5 * 60 * 1000;
export const TRIAL_BANNER_SNOOZE_KEY = 'airl.viewerBanner.snoozeUntil';
export const nextTrialBannerSnooze = (now = Date.now()): number => now + TRIAL_BANNER_SNOOZE_MS;
export const trialBannerSnoozed = (until: unknown, now = Date.now()): boolean => Number(until) > now;
export function readTrialBannerSnooze(store?: StorageLike | null): number {
  try { return Number((store || globalThis.sessionStorage)?.getItem(TRIAL_BANNER_SNOOZE_KEY) || 0) || 0; } catch { return 0; }
}
export function writeTrialBannerSnooze(until: number | null | undefined, store?: StorageLike | null): void {
  try {
    const s = store || globalThis.sessionStorage;
    if (until) s?.setItem(TRIAL_BANNER_SNOOZE_KEY, String(until));
    else s?.removeItem(TRIAL_BANNER_SNOOZE_KEY);
  } catch (e) { bestEffort('storage blocked: the banner snooze lasts this page only')(e); }
}
