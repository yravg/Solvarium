// Billing against the hosted API (server/billing/routes.mjs). Signed in to an organisation it gives the server's
// quote, status and checkout; otherwise openHostedBilling resolves null and the screens keep the local sandbox.
import { readAccount, pickOrg, savedOrg } from '../projects/account.ts';

export interface HostedBillingOptions {
  fetchImpl?: typeof globalThis.fetch;
  storage?: Pick<Storage, 'getItem'>;
  base?: string;
}

export interface HostedBillingCheckoutInput {
  tier: string;
  email: string;
  country?: string;
  termsVersion: string | null;
}

export interface HostedBillingClient {
  org: string;
  quote(country?: string): Promise<any>;
  summary(): Promise<any>;
  cancel(): Promise<{ ok: true; summary: any } | { ok: false; error: string; message?: string }>;
  resume(): Promise<{ ok: true; summary: any } | { ok: false; error: string; message?: string }>;
  checkout(input: HostedBillingCheckoutInput): Promise<{ ok: true; provider?: string; mode?: string; checkoutUrl?: string; [key: string]: any } | { ok: false; error: string; message?: string }>;
}

export async function openHostedBilling({ fetchImpl = globalThis.fetch, storage, base = '' }: HostedBillingOptions = {}): Promise<HostedBillingClient | null> {
  const acct = await readAccount({ fetchImpl });
  const org = acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(storage || (typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null })));
  if (!org) return null;
  const url = (p: string) => `${base}/api/orgs/${encodeURIComponent(org.id)}/billing${p}`;
  const call = async (p: string, init?: RequestInit) => {
    const r = await fetchImpl(url(p), { credentials: 'same-origin', ...init, headers: { 'content-type': 'application/json' } });
    return { r, j: await r.json().catch(() => ({})) as Record<string, any> };
  };
  const change = async (p: string): Promise<{ ok: true; summary: any } | { ok: false; error: string; message?: string }> => {
    const { r, j } = await call(p, { method: 'POST', body: '{}' });
    return r.ok ? { ok: true, summary: j } : { ok: false, error: j.code || 'provider_error', message: j.error };
  };
  const cc = (c?: string) => String(c || '').toUpperCase();
  return {
    org: org.id,
    async quote(country?: string) { const { r, j } = await call('/quote?country=' + encodeURIComponent(cc(country))); return r.ok ? j : null; },
    async summary() { const { r, j } = await call(''); return r.ok ? j : null; },
    /** cancel / resume at period end -> { ok: true, summary } | { ok: false, error: code } */
    async cancel() { return change('/cancel'); },
    async resume() { return change('/resume'); },
    /** -> { ok: true, provider, mode, checkoutUrl } | { ok: false, error: code } */
    async checkout({ tier, email, country, termsVersion }: HostedBillingCheckoutInput) {
      const { r, j } = await call('/checkout', { method: 'POST', body: JSON.stringify({ tier, email, country: cc(country), termsVersion }) });
      return r.ok ? { ok: true, ...j } : { ok: false, error: j.code || 'provider_error', message: j.error };
    },
  };
}
