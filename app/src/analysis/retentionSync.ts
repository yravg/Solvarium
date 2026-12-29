// The retention setting beyond one browser: a signed-in member's setting lives in the organisation's records
// (kind 'setting', id 'retention'); a signed-out visitor, the single-file build and any API failure keep the
// browser's localStorage (retention.js). The newer `updated` stamp wins, in either direction.
import { readAccount, pickOrg, savedOrg } from '../projects/account.js';
import { exportStore, importStore } from './retention.ts';

export type SyncRetentionOutcome = 'none' | 'pulled' | 'pushed' | 'same';

export interface SyncRetentionOptions {
  embed?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}

export const FORMAT = 'schedmate.retention.v1' as const;
const url = (org: string): string => `/api/orgs/${encodeURIComponent(org)}/records/setting/retention`;
const call = (fetchImpl: typeof globalThis.fetch, u: string, init: RequestInit = {}): Promise<Response> =>
  fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...((init.headers as Record<string, string>) || {}) } });

/** → 'none' (browser only or API failure) | 'pulled' (organisation copy was newer) | 'pushed' | 'same' */
export async function syncRetention(
  local: Storage | null | undefined,
  { embed = false, fetchImpl = globalThis.fetch }: SyncRetentionOptions = {},
): Promise<SyncRetentionOutcome> {
  const acct = (await readAccount({ embed, fetchImpl })) as { state: string; me?: unknown };
  const org = acct.state === 'signed-in' ? (pickOrg(acct.me, savedOrg(local)) as { id: string } | null | false) : false;
  if (!org) return 'none';
  let remote: { updated?: number | string; [k: string]: unknown } | null = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const d = ((await r.json()) as { data?: { format?: string; policy?: { updated?: number | string; [k: string]: unknown } } }).data; remote = d && d.format === FORMAT && d.policy && typeof d.policy === 'object' ? d.policy : null; }
    else if (r.status !== 404) return 'none';
  } catch { return 'none'; }
  const mine = exportStore(local as Parameters<typeof exportStore>[0]), a = +(mine.updated ?? 0) || 0, b = remote ? +(remote.updated ?? 0) || 0 : 0;
  if (b > a) { importStore(remote as Parameters<typeof importStore>[0], local as Parameters<typeof importStore>[1]); return 'pulled'; }
  if (a > b) {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: FORMAT, policy: mine } }) })).ok ? 'pushed' : 'none'; } catch { return 'none'; }
  }
  return 'same';
}
