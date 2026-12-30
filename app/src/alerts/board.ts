// What the alert board shows beside the numbers (canvas boards S05, S19): pure reads of the stored alerts. No new data: severity comes from the days an alert adds.
export interface BoardAlert {
  id: string;
  title?: string;
  status: string;
  createdAt: number;
  acknowledgedBy?: string;
  vsBaseline?: { days?: number | null } | null;
  spec?: { kind: string } | null;
  history?: Array<{ action: string; at: number }>;
}

export interface BoardRec {
  id: string;
  name?: string;
  tier?: number;
  ranks?: { cost: number; makespan: number; timing_changes: number };
}

const median = (xs: readonly number[]): number | null => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const DAY = 86400000;

export const severity = (a?: BoardAlert | null): 'high' | 'medium' | 'low' | null => { const d = a && a.vsBaseline ? a.vsBaseline.days : null; return d == null ? null : d >= 10 ? 'high' : d >= 3 ? 'medium' : 'low'; };

export function suggestScopes(project: { activities?: Array<{ wbs?: string }> }, n = 3): string[] {
  const count = new Map<string, number>();
  for (const a of project.activities || []) if (a.wbs) count.set(a.wbs, (count.get(a.wbs) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

export function causes(alerts: readonly BoardAlert[]): Array<{ kind: string; n: number }> {
  const count = new Map<string, number>();
  for (const a of alerts) if (a.spec) count.set(a.spec.kind, (count.get(a.spec.kind) || 0) + 1);
  return [...count].map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n);
}

export function medianDecisionDays(alerts: readonly BoardAlert[]): number | null {
  const days = alerts.flatMap(a => { const h = (a.history || []).find(x => x.action === 'resolve' || x.action === 'dismiss'); return h ? [(h.at - a.createdAt) / DAY] : []; });
  const m = median(days);
  return m == null ? null : Math.round(m * 10) / 10;
}

export const ackRows = (alerts: readonly BoardAlert[], now: number) => alerts.filter(a => ['open', 'needs_input', 'acknowledged'].includes(a.status))
  .map(a => ({ id: a.id, title: a.title, by: a.acknowledgedBy || '', waiting: a.acknowledgedBy ? 0 : Math.floor((now - a.createdAt) / DAY) }));

export const strategyRows = (recs: readonly BoardRec[]) => recs.filter((r): r is BoardRec & { ranks: NonNullable<BoardRec['ranks']>; tier: number } => Boolean(r.ranks && r.tier))
  .map(r => ({ id: r.id, name: r.name, cost: r.ranks.cost, days: r.ranks.makespan, change: r.ranks.timing_changes, tier: r.tier }))
  .sort((a, b) => a.tier - b.tier || a.cost - b.cost);
