import { requireAgentWasm, wasmAgentPlannerPolicy } from '../engine/agentWasmBridge.ts';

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
  const w = requireAgentWasm(
    'nextReview',
    wasmAgentPlannerPolicy<NextReviewRecommendation[]>({
      cases: [{ project, plan, probability: probability ?? null, costMissing: !!costMissing }],
    }),
    () => [{ action: 'Review inputs', reason: 'Schedule engine loading' }],
  );
  return w[0] || { action: 'Review inputs', reason: 'No finish simulation available. Check remaining durations and the risk setup' };
}
