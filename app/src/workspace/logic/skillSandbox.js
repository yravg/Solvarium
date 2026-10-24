// Host side of the skill sandbox (AST-008, SKL-002): runs skill code in a Web Worker with a wall-clock budget. The skill is anytime: every
// improvement it reports is kept, so a run that is cut at the budget, cancelled, or crashes late still returns its best result so far.
//
//   const run = runSkill({ code, project, config, budgetMs }, { onBest(r), onProposal(cs), onLog(t) });
//   run.cancel();                    // terminates the worker at once, returns the best so far
//   const out = await run.promise;   // { ok, status: 'done'|'budget'|'cancelled'|'error', result, error, elapsedMs, logs, proposals, commitRequests }
//   PLG-021: runSkill({ code, sol: init, budgetMs }, { onSol(msg) -> Promise<answer> }) runs an extension JS command: the worker hands the code a
//   sol SDK, and every sol call comes back here as onSol(msg) (plugins/guard.js), whose answer goes back to the worker.
//
// No worker (a file:// page cannot load one) means no run: an inline fallback would not be a sandbox, so the answer is a visible error.
export const DEFAULT_BUDGET_MS = 10000, MAX_BUDGET_MS = 600000, GRACE_MS = 1000;

function browserWorker() {
  try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./skillSandbox.worker.js', import.meta.url), { type: 'module' }); } catch { return null; }
}
export const clampBudget = (ms) => Math.max(100, Math.min(MAX_BUDGET_MS, Math.round(+ms) || DEFAULT_BUDGET_MS));

export function runSkill({ code, project, config = {}, budgetMs = DEFAULT_BUDGET_MS, sol = null }, hooks = {}, o = {}) {
  const budget = clampBudget(budgetMs), grace = o.graceMs ?? GRACE_MS, t0 = Date.now();
  const out = { logs: [], proposals: [], commitRequests: [] };
  let best = null, finished = false, w = null, timer = null, resolve;
  const promise = new Promise(r => { resolve = r; });
  const finish = (status, extra = {}) => {
    if (finished) return; finished = true;
    clearTimeout(timer); try { w && w.terminate(); } catch { /* gone */ }
    const result = extra.result !== undefined && extra.result !== null ? extra.result : best;
    const noResult = status === 'budget' && !result;
    resolve({ ok: status === 'cancelled' || status === 'done' || (status === 'budget' && !noResult), status, result, error: extra.error || (noResult ? 'the skill reported no result before its budget ended' : null), elapsedMs: Date.now() - t0, ...out });
  };
  try { w = (o.spawn || browserWorker)(); } catch { w = null; }
  if (!w) { finish('error', { error: 'no Web Worker is available here, so the skill cannot run in the sandbox' }); return { promise, cancel() {}, budgetMs: budget }; }
  w.onmessage = (e) => {
    const m = e.data || {};
    if (m.type === 'best') { best = m.result; if (hooks.onBest) hooks.onBest(m.result); }
    else if (m.type === 'proposal') { out.proposals.push(m.changeSet); if (hooks.onProposal) hooks.onProposal(m.changeSet); }
    else if (m.type === 'commit-request') out.commitRequests.push(m.changeSet);
    else if (m.type === 'sol' && hooks.onSol) Promise.resolve(hooks.onSol(m.msg)).then((a) => { if (!finished) w.postMessage({ type: 'sol-reply', msg: a }); }, () => {});
    else if (m.type === 'log') { out.logs.push(m.text); if (hooks.onLog) hooks.onLog(m.text); }
    else if (m.type === 'done') finish('done', { result: m.result });
    else if (m.type === 'error') finish('error', { error: m.error });
  };
  w.onerror = (e) => finish('error', { error: String((e && e.message) || 'worker error') });
  timer = setTimeout(() => finish('budget'), budget + grace);
  w.postMessage(sol ? { type: 'run', code, sol, budgetMs: budget } : { type: 'run', code, project, config, budgetMs: budget });
  return { promise, cancel() { finish('cancelled'); }, budgetMs: budget };
}
