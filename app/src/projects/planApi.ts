// T-14-12: the F46 plan service on the API (server/plans.mjs planRoutes). Signed in to an organisation, the
// project store asks it before every import, archive and un-archive, so the slot counter, refusals, archive
// allowance and read-only state come from the server's one transaction per decision, not from this browser.
// `snapshot` is the last GET /api/orgs/:org/plan ({ tier, used, limit, free, archivesLeft, archivesUsed,
// archivesPerWeek, weekOf, resetsAt, timeZone, pending, pendingIds, pendingUntil, readOnlyIds, audit }); it refreshes after each action.

export interface PlanSnapshot {
  tier?: string;
  used?: number;
  limit?: number;
  free?: number;
  archivesLeft?: number;
  archivesUsed?: number;
  archivesPerWeek?: number;
  weekOf?: string;
  resetsAt?: string;
  timeZone?: string;
  pending?: number;
  pendingIds?: string[];
  pendingUntil?: Record<string, string>;
  readOnlyIds?: string[];
  audit?: unknown[];
  [key: string]: unknown;
}

export interface PlanDecision {
  allow: boolean;
  message?: string;
  code?: string;
  projectId?: string;
  revisionOf?: string;
  pending?: boolean;
  [key: string]: unknown;
}

export type PlanAction = 'import' | 'archive' | 'unarchive' | (string & {});

export interface OpenPlanApiOpts {
  org: string;
  fetchImpl?: typeof globalThis.fetch;
  base?: string;
}

export interface PlanApi {
  org: string;
  snapshot: PlanSnapshot | null;
  refresh: () => Promise<PlanSnapshot>;
  act: (action: PlanAction, body: Record<string, unknown>) => Promise<PlanDecision>;
}

export async function openPlanApi({ org, fetchImpl = globalThis.fetch, base = '' }: OpenPlanApiOpts): Promise<PlanApi> {
  const url = (p: string): string => `${base}/api/orgs/${encodeURIComponent(org)}/plan${p}`;
  const call = async (p: string, init: RequestInit = {}): Promise<any> => {
    const r = await fetchImpl(url(p), { credentials: 'include', ...init, headers: { 'content-type': 'application/json' } });
    const j: Record<string, any> = await r.json().catch(() => ({}));
    // 402 (entitlement) and 409 (archive state already as asked) are the server's refusals: { allow: false, message, code }
    if ((r.status === 402 || r.status === 409) && j && j.allow === false) return j;
    if (!r.ok) throw Object.assign(new Error(j.error || 'Plan service unavailable (HTTP ' + r.status + ')'), { status: r.status });
    return j;
  };
  const api: PlanApi = {
    org, snapshot: null,
    async refresh() { api.snapshot = await call(''); return api.snapshot as PlanSnapshot; },
    /** action: 'import' ({ identity, name }) | 'archive' | 'unarchive' ({ projectId }) → { allow, message, code?, projectId?, revisionOf?, pending? }.
     A refusal comes back as { allow: false, message, code: 'entitlement_…' } (HTTP 402), not as a thrown error. */
    async act(action: PlanAction, body: Record<string, unknown>) {
      const d = await call('/' + action, { method: 'POST', body: JSON.stringify(body) });
      await api.refresh().catch(() => {}); // the decision stands even when the counter cannot refresh
      return d as PlanDecision;
    },
  };
  await api.refresh();
  return api;
}
