// The retention setting beyond one browser: a signed-in member's setting lives in the organisation's records
// (kind 'setting', id 'retention'); a signed-out visitor, the single-file build and any API failure keep the
// browser's localStorage (retention.js). The newer `updated` stamp wins, in either direction.
import { readAccount, pickOrg, savedOrg } from '../projects/account.js';
import { exportStore, importStore } from './retention.js';

export const FORMAT = 'schedmate.retention.v1';
const url = org => `/api/orgs/${encodeURIComponent(org)}/records/setting/retention`;
const call = (fetchImpl, u, init = {}) => fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });

/** → 'none' (browser only or API failure) | 'pulled' (organisation copy was newer) | 'pushed' | 'same' */
export async function syncRetention(local, { embed = false, fetchImpl = globalThis.fetch } = {}) {
  const acct = await readAccount({ embed, fetchImpl });
  const org = acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(local));
  if (!org) return 'none';
  let remote = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const d = (await r.json()).data; remote = d && d.format === FORMAT && d.policy && typeof d.policy === 'object' ? d.policy : null; }
    else if (r.status !== 404) return 'none';
  } catch { return 'none'; }
  const mine = exportStore(local), a = +mine.updated || 0, b = remote ? +remote.updated || 0 : 0;
  if (b > a) { importStore(remote, local); return 'pulled'; }
  if (a > b) {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: FORMAT, policy: mine } }) })).ok ? 'pushed' : 'none'; } catch { return 'none'; }
  }
  return 'same';
}
