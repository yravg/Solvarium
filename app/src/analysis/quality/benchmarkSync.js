// The Benchmark library beyond one browser: a signed-in member's library lives in the organisation's
// records (kind 'benchmark', id 'library'); a signed-out visitor, the single-file build and any API
// failure keep the browser's localStorage (benchmark.js). Last write wins.
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { STORE_KEY } from './benchmark.js';

const url = org => `/api/orgs/${encodeURIComponent(org)}/records/benchmark/library`;
const call = (fetchImpl, u, init = {}) => fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });

/** → null (browser only) or { org, entries: array | null (the organisation holds no library yet), push(entries) → Promise<boolean> } */
export async function openOrgLibrary(local, { embed = false, fetchImpl = globalThis.fetch } = {}) {
  const acct = await readAccount({ embed, fetchImpl });
  const org = acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(local));
  if (!org) return null;
  let entries = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const j = (await r.json()).data; entries = Array.isArray(j && j.entries) ? j.entries : null; }
    else if (r.status !== 404) return null;
  } catch { return null; }
  const push = async next => {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: STORE_KEY, entries: next } }) })).ok; } catch { return false; }
  };
  return { org: org.id, entries, push };
}
