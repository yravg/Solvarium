// Report review, approval and distribution (RPT-004) and the decision tracker (RPT-006). Pure: no sending happens here. A channel is a function the host
// passes in (mail exists in server/mail.mjs; Slack, Teams and SharePoint are not built), so a channel without a sender is refused, never faked as sent.

export type ReportReviewState = 'draft' | 'in_review' | 'approved' | 'distributed';
export type DistributionChannel = 'email' | 'slack' | 'teams' | 'discord' | 'sharepoint';

export interface ReportHistoryEntry {
  at: number | string;
  by: string;
  to: ReportReviewState;
  note: string;
}

export interface ReportDistributionItem {
  id: string;
  title: string;
  author: string;
  state: ReportReviewState;
  approver?: string;
  history: ReportHistoryEntry[];
}

export interface TransitionResult {
  ok: boolean;
  item?: ReportDistributionItem;
  error?: string;
}

export interface DistributionTarget {
  channel: string;
  to: string;
}

export type DistributionSender = (item: ReportDistributionItem, to: string) => Promise<void> | void;

export interface DistributionResult {
  ok: boolean;
  error?: string;
  item?: ReportDistributionItem;
  sent: string[];
  failed: Array<{ channel: string; error: string }>;
}

export interface CadenceSpec {
  every?: 'day' | 'week' | 'month' | string;
  weekday?: number;
  day?: number;
  hour?: number;
  [key: string]: unknown;
}

export interface CadenceSchedule {
  id: string;
  cadence: CadenceSpec;
  lastAt?: number | null;
  created?: number | null;
}

export interface DueScheduleEntry {
  id: string;
  due: number | null;
}

export interface DecisionInput {
  id: string;
  title: string;
  firstVisible?: string | null;
  informed?: string | null;
  approved?: string | null;
  costPerDay?: number | null;
}

export interface TrackedDecisionRow {
  id: string;
  title: string;
  firstVisible: string | null;
  informed: string | null;
  approved: string | null;
  pending: boolean;
  ageDays: number | null;
  informedAfterDays: number | null;
  waitCost: number | null;
  costIsEstimate: boolean;
}

export interface DecisionTrackerSummary {
  rows: TrackedDecisionRow[];
  pending: number;
  oldest: string | null;
  totalWaitCost: number | null;
}

const NEXT: Record<ReportReviewState, ReportReviewState[]> = {
  draft: ['in_review'],
  in_review: ['draft', 'approved'],
  approved: ['draft', 'distributed'],
  distributed: [],
};
export const CHANNELS: DistributionChannel[] = ['email', 'slack', 'teams', 'discord', 'sharepoint'];
export const newItem = (id: string, title: string, author: string): ReportDistributionItem => ({ id, title, author, state: 'draft', history: [] });

export function transition(item: ReportDistributionItem, to: ReportReviewState, by: string, at: number | string, note = ''): TransitionResult {
  if (!(NEXT[item.state] || []).includes(to)) return { ok: false, error: `cannot go from ${item.state} to ${to}` };
  if (!by) return { ok: false, error: 'say who is making the change' };
  if (to === 'approved' && by === item.author) return { ok: false, error: 'the author cannot approve their own report' };
  const next: ReportDistributionItem = { ...item, state: to, history: [...item.history, { at, by, to, note }] };
  if (to === 'approved') next.approver = by; else if (to === 'draft') delete next.approver;
  return { ok: true, item: next };
}

export async function distribute(
  item: ReportDistributionItem,
  targets: DistributionTarget[],
  senders: Record<string, DistributionSender> | null | undefined,
  by: string,
  at: number | string,
): Promise<DistributionResult> {
  if (item.state !== 'approved') return { ok: false, error: 'only an approved report can be distributed', sent: [], failed: [] };
  const sent: string[] = [], failed: Array<{ channel: string; error: string }> = [];
  for (const t of targets) {
    const send = senders && senders[t.channel];
    if (!CHANNELS.includes(t.channel as DistributionChannel) || typeof send !== 'function') { failed.push({ channel: t.channel, error: 'no sender is set up for this channel' }); continue; }
    try { await send(item, t.to); sent.push(t.channel); } catch (e) { failed.push({ channel: t.channel, error: (e as Error).message }); }
  }
  if (!sent.length) return { ok: false, error: 'nothing was sent', sent, failed, item };
  return { ok: true, item: transition(item, 'distributed', by, at, 'sent: ' + sent.join(', ')).item, sent, failed };
}

const startOfDay = (ms: number): number => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
export function nextDue(c: CadenceSpec | null | undefined, from: number): number | null {
  if (!c || !c.every || !['day', 'week', 'month'].includes(c.every)) return null;
  const hour = Number.isInteger(c.hour) && c.hour! >= 0 && c.hour! < 24 ? c.hour! : 8, H = hour * 3600000, D = 86400000, day0 = startOfDay(from);
  for (let i = 0; i < 400; i++) {
    const t = day0 + i * D, d = new Date(t);
    const hit = c.every === 'day' || (c.every === 'week' && d.getUTCDay() === (c.weekday ?? 1)) || (c.every === 'month' && d.getUTCDate() === Math.min(28, Math.max(1, c.day || 1)));
    if (hit && t + H > from) return t + H;
  }
  return null;
}
export const dueNow = (schedules: CadenceSchedule[], now: number): DueScheduleEntry[] =>
  schedules.map((s) => ({ id: s.id, due: nextDue(s.cadence, s.lastAt ?? s.created ?? 0) })).filter((x) => x.due != null && x.due <= now);

const DAY = 86400000;
const ms = (iso: string | null | undefined): number | null => (iso ? Date.parse(iso.length === 10 ? iso + 'T00:00:00Z' : iso) : null);
export function trackDecisions(decisions: DecisionInput[], now: number): DecisionTrackerSummary {
  const rows: TrackedDecisionRow[] = decisions.map((d) => {
    const a = ms(d.firstVisible), end = ms(d.approved), inf = ms(d.informed);
    const age = a == null ? null : Math.max(0, Math.floor(((end ?? now) - a) / DAY));
    return {
      id: d.id, title: d.title, firstVisible: d.firstVisible || null, informed: d.informed || null, approved: d.approved || null, pending: !d.approved, ageDays: age,
      informedAfterDays: a != null && inf != null ? Math.max(0, Math.floor((inf - a) / DAY)) : null,
      waitCost: d.costPerDay != null && age != null ? Math.round(d.costPerDay * age) : null, costIsEstimate: d.costPerDay != null,
    };
  });
  const pend = rows.filter((r) => r.pending).sort((x, y) => (y.ageDays ?? -1) - (x.ageDays ?? -1) || String(x.id).localeCompare(String(y.id)));
  return { rows: [...pend, ...rows.filter((r) => !r.pending)], pending: pend.length, oldest: pend[0] ? pend[0].id : null, totalWaitCost: pend.some((r) => r.waitCost != null) ? pend.reduce((s, r) => s + (r.waitCost || 0), 0) : null };
}
