// The Benchmark library beyond one browser: a signed-in member's library lives in the organisation's
// records (kind 'benchmark', id 'library'); a signed-out visitor, the single-file build and any API
// failure keep the browser's localStorage (benchmark.js). Last write wins.
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { STORE_KEY } from './benchmark.js';

export interface OpenOrgLibraryOptions {
  embed?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}

export interface OrgBenchmarkLibrary<T = any> {
  org: string;
  entries: T[] | null;
  push: (next: T[]) => Promise<boolean>;
}

const url = (org: string): string => `/api/orgs/${encodeURIComponent(org)}/records/benchmark/library`;
const call = (fetchImpl: typeof globalThis.fetch, u: string, init: RequestInit = {}): Promise<Response> =>
  fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...((init.headers as Record<string, string>) || {}) } });

/** → null (browser only) or { org, entries: array | null (the organisation holds no library yet), push(entries) → Promise<boolean> } */
export async function openOrgLibrary<T = any>(
  local: Storage | null | undefined,
  { embed = false, fetchImpl = globalThis.fetch }: OpenOrgLibraryOptions = {},
): Promise<OrgBenchmarkLibrary<T> | null> {
  const acct = (await readAccount({ embed, fetchImpl })) as { state: string; me?: unknown };
  const org = acct.state === 'signed-in' ? (pickOrg(acct.me, savedOrg(local)) as { id: string } | null | false) : false;
  if (!org) return null;
  let entries: T[] | null = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const j = ((await r.json()) as { data?: { entries?: T[] } }).data; entries = j && Array.isArray(j.entries) ? j.entries : null; }
    else if (r.status !== 404) return null;
  } catch { return null; }
  const push = async (next: T[]): Promise<boolean> => {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: STORE_KEY, entries: next } }) })).ok; } catch { return false; }
  };
  return { org: org.id, entries, push };
}
