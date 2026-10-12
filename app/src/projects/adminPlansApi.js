// Admin · Plans (server/plans.mjs adminPlanRoutes): the plans table itself — what "free" / "pro" / "team" mean,
// instance-wide. Gated server-side by SCHEDMATE_ADMIN_EMAILS; a non-admin gets 404 (same shape as openPlanApi.js).
export async function openAdminPlansApi({ fetchImpl = globalThis.fetch, base = '' } = {}) {
  const call = async (p, init = {}) => {
    const r = await fetchImpl(`${base}/api/admin/plans${p}`, { credentials: 'include', ...init, headers: { 'content-type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Admin access unavailable (HTTP ' + r.status + ')'), { status: r.status });
    return j;
  };
  return {
    list: () => call(''),
    /** blank/null in either field means unlimited (the plans table's own NULL convention). */
    setTier: (tier, { activeLimit, archivesPerWeek }) => call('/' + encodeURIComponent(tier), { method: 'PUT', body: JSON.stringify({ activeLimit, archivesPerWeek }) }),
  };
}
