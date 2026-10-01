// T-14-12: the F46 plan service on the API (server/plans.mjs planRoutes). Signed in to an organisation, the
// project store asks it before every import, archive and un-archive, so the slot counter, refusals, archive
// allowance and read-only state come from the server's one transaction per decision, not from this browser.
// `snapshot` is the last GET /api/orgs/:org/plan ({ tier, used, limit, free, archivesLeft, archivesUsed,
// archivesPerWeek, weekOf, resetsAt, timeZone, pending, pendingIds, pendingUntil, readOnlyIds, audit }); it refreshes after each action.
export async function openPlanApi({ org, fetchImpl = globalThis.fetch, base = '' }) {
  const url = (p) => `${base}/api/orgs/${encodeURIComponent(org)}/plan${p}`;
  const call = async (p, init = {}) => {
    const r = await fetchImpl(url(p), { credentials: 'include', ...init, headers: { 'content-type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    // 402 (entitlement) and 409 (archive state already as asked) are the server's refusals: { allow: false, message, code }
    if ((r.status === 402 || r.status === 409) && j && j.allow === false) return j;
    if (!r.ok) throw Object.assign(new Error(j.error || 'Plan service unavailable (HTTP ' + r.status + ')'), { status: r.status });
    return j;
  };
  const api = {
    org, snapshot: null,
    async refresh() { api.snapshot = await call(''); return api.snapshot; },
    /** action: 'import' ({ identity, name }) | 'archive' | 'unarchive' ({ projectId }) → { allow, message, code?, projectId?, revisionOf?, pending? }.
     A refusal comes back as { allow: false, message, code: 'entitlement_…' } (HTTP 402), not as a thrown error. */
    async act(action, body) {
      const d = await call('/' + action, { method: 'POST', body: JSON.stringify(body) });
      await api.refresh().catch(() => {}); // the decision stands even when the counter cannot refresh
      return d;
    },
  };
  await api.refresh();
  return api;
}
