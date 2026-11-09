// Accuracy benchmark run history beyond one browser (CHS-406), the same way the Benchmark library syncs (benchmarkSync.js): a signed-in
// member's runs live in the organisation's records (kind 'benchmark', id 'accuracy-runs'); a signed-out visitor, the single-file build and
// any API failure keep the browser's localStorage (pages.js BENCH_RUNS_KEY). Runs merge by id, so neither side loses a run.
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { BENCH_RUNS_KEY, appendRun } from './pages.js';

const url = org => `/api/orgs/${encodeURIComponent(org)}/records/benchmark/accuracy-runs`;
const call = (fetchImpl, u, init = {}) => fetchImpl(u, { credentials: 'include', ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });

/** → null (browser only) or { org, runs: array | null (none stored yet), push(runs) → Promise<boolean> } */
export async function openOrgRuns(local, { embed = false, fetchImpl = globalThis.fetch } = {}) {
  const acct = await readAccount({ embed, fetchImpl });
  const org = acct.state === 'signed-in' && pickOrg(acct.me, savedOrg(local));
  if (!org) return null;
  let runs = null;
  try {
    const r = await call(fetchImpl, url(org.id));
    if (r.ok) { const j = (await r.json()).data; runs = Array.isArray(j && j.runs) ? j.runs : null; }
    else if (r.status !== 404) return null;
  } catch { return null; }
  const push = async next => {
    try { return (await call(fetchImpl, url(org.id), { method: 'PUT', body: JSON.stringify({ data: { format: BENCH_RUNS_KEY, runs: next } }) })).ok; } catch { return false; }
  };
  return { org: org.id, runs, push };
}

/** Both lists in one, by id, oldest first, capped as appendRun caps. */
export const mergeRuns = (a, b) => (b || []).reduce((acc, r) => appendRun(acc, r), (a || []).slice());
