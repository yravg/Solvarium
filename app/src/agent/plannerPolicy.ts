import policy from './plannerWeights.json' with { type: 'json' };
import { wasmAgentPlannerPolicy } from '../engine/agentWasmBridge.ts';

export interface PlannerPolicyActivity {
  id: string;
  status?: string;
  actFinish?: number | null;
  preds?: ReadonlyArray<unknown> | null;
  req?: Record<string, number> | null;
}

export interface PlannerPolicyProject {
  activities: ReadonlyArray<PlannerPolicyActivity>;
  dataDate: number;
  resources?: ReadonlyArray<{ id: string; cap: number }> | null;
}

export interface PlannerPolicyPlan {
  S: Record<string, number>;
  F: Record<string, number>;
}

export interface NextReviewRecommendation {
  action: string;
  reason: string;
}

export function nextReview(
  project: PlannerPolicyProject,
  plan: PlannerPolicyPlan,
  probability: number | null | undefined,
  costMissing?: boolean,
): NextReviewRecommendation {
  const w = wasmAgentPlannerPolicy<NextReviewRecommendation[]>({
    cases: [{ project, plan, probability: probability ?? null, costMissing: !!costMissing }],
  });
  if (Array.isArray(w) && w[0] && typeof w[0].action === 'string') return w[0];
  const acts = project.activities, n = Math.max(1, acts.length);
  if (acts.length && acts.every(a => a.status === 'Complete' || a.actFinish != null)) return { action: 'Review closeout', reason: 'Reconcile final actual costs, milestone acceptance and remaining handover records' };
  if (probability == null) return { action: 'Review inputs', reason: 'No finish simulation available. Check remaining durations and the risk setup' };
  const open = Math.max(0, acts.filter(a => !a.preds?.length).length - 1);
  const stale = acts.filter(a => a.status !== 'Complete' && a.status !== 'Active' && plan.S[a.id] < project.dataDate).length;
  const pressure = new Map<string, Array<[number, number]>>();
  for (const a of acts) if (a.status !== 'Complete') for (const [id, qty] of Object.entries(a.req || {})) {
    const events = pressure.get(id) || [];
    events.push([plan.S[a.id], qty], [plan.F[a.id], -qty]); pressure.set(id, events);
  }
  let excess = 0;
  for (const r of project.resources || []) {
    let sum = 0;
    for (const [, qty] of (pressure.get(r.id) || []).sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
      sum += Number(qty); excess = Math.max(excess, (sum - r.cap) / Math.max(1, r.cap));
    }
  }
  const x = [open * 10 / n, stale * 10 / n, excess, 1 - probability, costMissing ? .8 : 0].map(v => Math.min(1, v));
  x.push(1, Math.max(...x));
  const scores = policy.weights.map((w: number[]) => w.reduce((s: number, v: number, i: number) => s + v * x[i], 0));
  const i = scores.indexOf(Math.max(...scores));
  return { action: policy.actions[i], reason: [`${open} extra open starts`, `${stale} unstarted activities before cutoff`, `${Math.round(excess * 100)}% peak excess on CPM spans`, 'Check low finish confidence against the target', 'Progress recorded without archived cost', 'Summarise risks, owners and next decisions'][i] };
}
