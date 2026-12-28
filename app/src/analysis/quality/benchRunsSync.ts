// Accuracy benchmark run history beyond one browser (CHS-406), the same way the Benchmark library syncs (benchmarkSync.js): a signed-in
// member's runs live in the organisation's records (kind 'benchmark', id 'accuracy-runs'); a signed-out visitor, the single-file build and
// any API failure keep the browser's localStorage (pages.ts BENCH_RUNS_KEY). Runs merge by id, so neither side loses a run.
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { BENCH_RUNS_KEY, appendRun } from './pages.ts';
import type { BenchRunRecord } from './pages.ts';

export interface OpenOrgRunsOptions {
  embed?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}

export interface OrgRunsHandle {
  org: string;
  runs: BenchRunRecord[] | null;
  push: (next: BenchRunRecord[]) => Promise<boolean>;
}

const url = (org: string): string => `/api/orgs/${encodeURIComponent(org)}/records/benchmark/accuracy-runs`;
const call = (fetchImpl: typeof globalThis.fetch, u: string, init: RequestInit = {}): Promise<Response> =>
  fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...((init.headers as Record<string, string>) || {}) } });

export async function openOrgRuns(local: Storage | null | undefined, { embed = false, fetchImpl = globalThis.fetch }: OpenOrgRunsOptions = {}): Promise<OrgRunsHandle | null> {
  const acct = await readAccount({ embed, fetchImpl }) as { state: string; me?: unknown };
  const org = (acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(local))) as { id: string } | false | null;
  if (!org) return null;
  let runs: BenchRunRecord[] | null = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const j = (await r.json()).data as { runs?: unknown } | undefined; runs = Array.isArray(j && j.runs) ? (j!.runs as BenchRunRecord[]) : null; }
    else if (r.status !== 404) return null;
  } catch { return null; }
  const push = async (next: BenchRunRecord[]): Promise<boolean> => {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: BENCH_RUNS_KEY, runs: next } }) })).ok; } catch { return false; }
  };
  return { org: org.id, runs, push };
}

export const mergeRuns = (a: BenchRunRecord[] | null | undefined, b: BenchRunRecord[] | null | undefined): BenchRunRecord[] =>
  (b || []).reduce((acc, r) => appendRun(acc, r), (a || []).slice());
