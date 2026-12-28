// Admin · Plans (server/plans.mjs adminPlanRoutes): the plans table itself — what "free" / "pro" / "team" mean,
// instance-wide. Gated server-side by SCHEDMATE_ADMIN_EMAILS; a non-admin gets 404 (same shape as openPlanApi.js).
export interface AdminPlansApiOptions {
  fetchImpl?: typeof fetch;
  base?: string;
}

export interface TierLimitsInput {
  activeLimit: number | string | null | undefined;
  archivesPerWeek: number | string | null | undefined;
}

export interface AdminPlansApi {
  list: () => Promise<any>;
  setTier: (tier: string, limits: TierLimitsInput) => Promise<any>;
}

export function openAdminPlansApi({ fetchImpl = globalThis.fetch, base = '' }: AdminPlansApiOptions = {}): AdminPlansApi {
  const call = async (p: string, init: RequestInit = {}): Promise<any> => {
    const r = await fetchImpl(`${base}/api/admin/plans${p}`, { credentials: 'include', ...init, headers: { 'content-type': 'application/json' } });
    const j = (await r.json().catch(() => ({}))) as { error?: string; [k: string]: unknown };
    if (!r.ok) throw Object.assign(new Error(j.error || 'Admin access unavailable (HTTP ' + r.status + ')'), { status: r.status });
    return j;
  };
  return {
    list: () => call(''),
    /** blank/null in either field means unlimited (the plans table's own NULL convention). */
    setTier: (tier, { activeLimit, archivesPerWeek }) => call('/' + encodeURIComponent(tier), { method: 'PUT', body: JSON.stringify({ activeLimit, archivesPerWeek }) }),
  };
}
