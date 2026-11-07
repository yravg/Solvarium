// Billing against the hosted API (server/billing/routes.mjs). Signed in to an organisation it gives the server's
// quote, status and checkout; otherwise openHostedBilling resolves null and the screens keep the local sandbox.
import { readAccount, pickOrg, savedOrg } from '../projects/account.js';

export async function openHostedBilling({ fetchImpl = globalThis.fetch, storage, base = '' } = {}) {
  const acct = await readAccount({ fetchImpl });
  const org = acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(storage || (typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null })));
  if (!org) return null;
  const url = (p) => `${base}/api/orgs/${encodeURIComponent(org.id)}/billing${p}`;
  const call = async (p, init) => {
    const r = await fetchImpl(url(p), { credentials: 'same-origin', ...init, headers: { 'content-type': 'application/json' } });
    return { r, j: await r.json().catch(() => ({})) };
  };
  const change = async (p) => { const { r, j } = await call(p, { method: 'POST', body: '{}' }); return r.ok ? { ok: true, summary: j } : { ok: false, error: j.code || 'provider_error', message: j.error }; };
  const cc = (c) => String(c || '').toUpperCase();
  return {
    org: org.id,
    async quote(country) { const { r, j } = await call('/quote?country=' + encodeURIComponent(cc(country))); return r.ok ? j : null; },
    async summary() { const { r, j } = await call(''); return r.ok ? j : null; },
    /** cancel / resume at period end -> { ok: true, summary } | { ok: false, error: code } */
    async cancel() { return change('/cancel'); },
    async resume() { return change('/resume'); },
    /** -> { ok: true, provider, mode, checkoutUrl } | { ok: false, error: code } */
    async checkout({ tier, email, country, termsVersion }) {
      const { r, j } = await call('/checkout', { method: 'POST', body: JSON.stringify({ tier, email, country: cc(country), termsVersion }) });
      return r.ok ? { ok: true, ...j } : { ok: false, error: j.code || 'provider_error', message: j.error };
    },
  };
}
