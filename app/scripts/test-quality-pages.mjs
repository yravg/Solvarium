// Settings › Quality pages logic (chat shell CH22-CH24, CHS-400..452): eval sets and the four numbers from ratchet.json, the autoresearch
// trend, families, misses, the estimate before Run, stored benchmark runs (local and organisation records), per-model rows; the solver list,
// tools, settings, benchmark rows from bench/*.json, a solver run with its checks; readiness checks, score, tiles, providers and the first
// failing check. Hand-computed on small inputs, plus the real files. Run: node scripts/test-quality-pages.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as Q from '../src/analysis/quality/pages.js';
import { openOrgRuns, mergeRuns } from '../src/analysis/quality/benchRunsSync.js';

let fail = 0, pass = 0;
const ok = (c, m, got) => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && got !== undefined ? '  → ' + JSON.stringify(got) : ''}`); };
const json = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

console.log('— CH22 eval sets and numbers (CHS-403) —');
{
  const R = { EVAL_CASES: { pass: 37, total: 37, pending: 0 }, BROAD_CASES: { pass: 75, total: 116, pending: 41 }, DASH_CASES: { pass: 55, total: 55, pending: 0 }, REALWORLD_CASES: { pass: 47, total: 76, pending: 29 }, BUILDER: { pass: 64, total: 300, pending: 0 } };
  const rows = Q.evalSetRows(R);
  ok(rows.map(r => r.id).join() === 'core,broad,realworld,dash,builder' && rows[1].pct === 65 && rows[2].pct === 62 && rows[4].pct === 21 && rows[1].pending === 41, 'five sets in page order; 75/116 = 65 %, 47/76 = 62 %, 64/300 = 21 %', rows);
  const k = Q.rulesKpis(R);
  ok(k.pass === 214 && k.scored === 214 && k.gaps === 70 && k.broadGaps === 41 && k.realGaps === 29 && k.builder.pass === 64, 'rules 214 of 214 scored, 70 known gaps (41 + 29), builder 64 / 300', k);
  ok(Q.evalSetRows({ EVAL_CASES: { pass: 1, total: 2 } }).length === 1, 'a set missing from ratchet.json is left out');
  const real = json('../src/agent/versions/ratchet.json');
  ok(Q.evalSetRows(real).length === 5, 'the real ratchet.json has five sets');
}

console.log('— trend (CHS-404) —');
{
  const tsv = 'timestamp\ttrain_sha\tmode\tscore\trules\tbroad\tgenerative\tmodel\tfp\tstatus\tdescription\n'
    + '2026-10-05T03:53:34Z\ta\trules\t135\t37/37\t25/71\t0\t-\t3\tkeep\tbaseline\n'
    + '2026-10-05T03:54:00Z\tb\trules\t130\t37/37\t20/71\t0\t-\t3\tdiscard\ttry\n'
    + '2026-10-05T04:00:00Z\tc\tmodel\t300\t37/37\t71/71\t0\topus\t3\tkeep\tmodel run\n';
  const runs = Q.parseAutoresearch(tsv);
  ok(runs.length === 3 && runs[0].score === 135 && runs[0].model === null && runs[2].model === 'opus', 'three runs parsed, "-" model is none', runs);
  ok(Q.trendPoints(runs).map(p => p.kind).join() === 'kept,discarded,model', 'kept, discarded and model points');
  const real = Q.parseAutoresearch(fs.readFileSync(new URL('../autoresearch/results.tsv', import.meta.url), 'utf8'));
  ok(real.length >= 14 && real[0].score === 135, 'the real log has its runs, the first scores 135', real.length);
  ok(Q.parseAutoresearch('') .length === 0, 'an empty log has no runs');
}

console.log('— families, misses, expected lines (CHS-402, 407, 412) —');
{
  const broad = { families: { typos: { pass: 5, total: 10, pending: 0 }, generative: { pass: 0, total: 0, pending: 41 } } };
  const f = Q.familyRows(broad);
  ok(f[0].pct === 50 && f[1].pct === null && f[1].pending === 41, 'typos 5/10 = 50 %; all-pending family has no rate', f);
  const rows = [{ q: 'a', pass: true }, { q: 'b', pass: false, family: 'typos', pending: false }, { q: 'c', pass: false, family: 'generative', pending: true }];
  ok(Q.missRows(rows).length === 2 && Q.missRows(rows, { family: 'typos' }).length === 1 && Q.missRows(rows, { pending: 'pending' })[0].q === 'c' && Q.missRows(rows, { pending: 'failing' })[0].q === 'b', 'misses by family and pending');
  ok(Q.editLines({ kind: 'add_duration_days', ids: ['A7'], value: 3 }) === 'add_duration_days\nids: A7\nvalue: 3' && Q.editLines(null) === null, 'expected as lines; nothing proposed is null');
  ok(Q.editLines({ kind: 'add_resource', intent: { name: 'Piling rig 2', cap: 1 } }) === 'add_resource\nname: Piling rig 2\ncap: 1', 'what-if intent fields');
}

console.log('— estimate before Run (CHS-408) —');
{
  const sizes = { core: 37, broad: 116, realworld: 76 };
  const r = Q.estimateRun({ sets: ['core'], sizes, model: null });
  ok(r.calls === 0 && r.credits === 0 && r.billing === 'free' && r.cases === 37, 'Rules only: 37 cases, no call, free');
  const k = Q.estimateRun({ sets: ['core', 'broad'], sizes, model: 'claude', mode: 'byok' });
  ok(k.calls === 153 && k.credits === 0 && k.billing === 'own-key', 'own key: 37 + 116 = 153 calls, billed by the provider');
  ok(Q.estimateRun({ sets: ['all'], sizes, model: 'x', mode: 'credits', cost: 2 }).credits === 458, 'credits mode: 229 calls × 2 = 458 credits');
  ok(Q.estimateRun({ sets: ['core'], sizes, model: 'x', mode: 'credits' }).credits === null, 'credits mode with no known cost: no number');
}

console.log('— stored runs and model rows (CHS-405, 406, 409) —');
{
  const core = { pass: 37, total: 37 }, broad = { pass: 75, total: 75, pendingCount: 41 };
  const r1 = Q.benchRunRecord({ at: 1000, core, broad, ms: 50 });
  ok(r1.model === 'rules' && r1.cases === 37 + 116 && r1.broad.pending === 41 && r1.alone === null, 'rules run: 153 cases, broad pending kept', r1);
  const r2 = Q.benchRunRecord({ at: 2000, model: 'claude', modelName: 'Claude', core, alone: { pass: 35, total: 37 }, pipeline: { pass: 37, total: 37 }, ms: 37000 });
  const r3 = Q.benchRunRecord({ at: 3000, model: 'claude', modelName: 'Claude', core, alone: { pass: 36, total: 37 }, pipeline: { pass: 36, total: 37 }, ms: 74000 });
  let list = Q.appendRun([], r2); list = Q.appendRun(list, r1); list = Q.appendRun(list, r3); list = Q.appendRun(list, r3);
  ok(list.map(r => r.at).join() === '1000,2000,3000', 'runs kept oldest first, once each');
  const m = Q.modelRows(list);
  ok(m[0].model === 'rules' && m[1].model === 'claude' && m[1].runs === 2 && m[1].alone.pass === 36 && m[1].trend.join() === '100,97' && Math.abs(m[1].sPerCase - 2) < 1e-9, 'rules first; Claude: 2 runs, latest alone 36, trend 100 → 97, 74 s / 37 cases = 2 s', m);
  ok(m[0].pipeline.pass === 37 && Math.abs(m[0].sPerCase - 50 / 1000 / 153) < 1e-12, 'rules row uses the core result');
  let big = []; for (let i = 0; i < 70; i++) big = Q.appendRun(big, { id: 'r' + i, at: i });
  ok(big.length === 60 && big[0].id === 'r10', 'history keeps the last 60 runs');
  const s = mem();
  ok(Q.readRuns(s).length === 0 && Q.writeRuns(s, list) && Q.readRuns(s).length === 3, 'local store round trip');
  s.setItem(Q.BENCH_RUNS_KEY, '{"x":1}');
  ok(Q.readRuns(s).length === 0, 'a stored value that is not a list reads empty');
  ok(mergeRuns([r1], [r1, r2]).map(r => r.id).join() === [r1.id, r2.id].join(), 'merge by id keeps both sides once');
}

console.log('— organisation records sync (CHS-406) —');
{
  const calls = [];
  const fake = (state, stored) => async (u, init = {}) => {
    calls.push([u, init.method || 'GET']);
    if (u === '/api/auth/me') return state === 'in' ? { ok: true, status: 200, json: async () => ({ user: { id: 1 }, orgs: [{ id: 'o7' }] }) } : { ok: false, status: 401, json: async () => ({}) };
    if (init.method === 'PUT') return { ok: true, status: 200, json: async () => ({}) };
    return stored ? { ok: true, status: 200, json: async () => ({ data: { runs: stored } }) } : { ok: false, status: 404, json: async () => ({}) };
  };
  ok(await openOrgRuns(mem(), { fetchImpl: fake('out') }) === null, 'signed out: browser only');
  ok(await openOrgRuns(mem(), { embed: true, fetchImpl: fake('in') }) === null, 'single-file build: browser only');
  const o = await openOrgRuns(mem(), { fetchImpl: fake('in', null) });
  ok(o && o.org === 'o7' && o.runs === null, 'signed in, nothing stored yet');
  const o2 = await openOrgRuns(mem(), { fetchImpl: fake('in', [{ id: 'b1', at: 1 }]) });
  ok(o2.runs.length === 1 && (await o2.push([{ id: 'b1', at: 1 }])) === true && calls.some(c => c[0] === '/api/orgs/o7/records/benchmark/accuracy-runs' && c[1] === 'PUT'), 'stored runs read; push writes the benchmark record "accuracy-runs"');
}

console.log('— CH23 solvers (CHS-420..431) —');
{
  ok(Q.SOLVERS.map(s => s.id).join() === 'cpm,level,opt,spider,gen', 'five solvers');
  ok(Q.ALGORITHMS.map(a => a.id).join() === 'sa,gadj', 'algorithms: SA and GA·DJ only');
  const src = fs.readFileSync(new URL('../src/analysis/quality/pages.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/i18n/ws/quality.json', import.meta.url), 'utf8');
  ok(!/NSGA|DFPA/i.test(src), 'no NSGA-II or DFPA anywhere in the page logic or its strings');
  ok(Q.solverTools('opt').map(t => t.id + ':' + t.tier).join() === 'q:optimize:T2,q:optimize_n:T2' && Q.solverTools('cpm').map(t => t.tier).join() === 'T0,T1', 'tools with their tier from tiers.js');
  ok(Q.autoIters(30) === 20000 && Q.autoIters(61) === 88000 && Q.autoIters(61, 'deep') === 200000 && Q.autoIters(30, 'quick') === 5000, 'auto iterations: 20,000 / 88,000, effort, clamp 200,000');
  const rows = Q.solverBenchRows(json('../bench/engines-summary.json'), json('../bench/spider-parity.json'));
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  ok(by.j30.instances === 480 && by.j30.atBest === 436 && by.j30.optimal && Math.abs(by.j30.devPct - 0.2556) < 1e-3 && by.j30.seed === 12 && by.j30.iters === 1500, 'j30: 480 instances, 436 at optimum, +0.256 %', by.j30);
  ok(by.j120.instances === 598 && !by.j120.optimal, 'j120: best known, not optimal');
  ok(by.spider_cpm.checks === 145 && by.spider_cpm.failed === 0 && by.spider_cpm.exports === 6, 'Spider CPM parity: 145 checks, 0 failed, 6 exports');
  ok(by.spider_rsc.exports > 0 && by.spider_rsc.matched <= by.spider_rsc.exports && by.spider_opt.runs > 0, 'Spider RSC and optimiser rows come from the file');
  ok(Q.solverBenchRows(null, null).length === 0, 'no files, no rows');
  let t = 0;
  const run = Q.runSolvers(E, E.buildConstruction(), { iters: 200, clock: () => (t += 1) });
  ok(run.ok && run.n === 30 && run.cpm === 129 && run.level >= run.cpm && run.opt >= run.cpm && run.replay === run.opt, 'demo: CPM 129, level and search never below it, the best replays', run);
  ok(run.checks.map(c => c.id + ':' + c.ok).join() === 'replay:true,lower:true,same:true' && run.timings.map(x => x.id).join() === 'cpm,level,opt,replay', 'checks after the run and timings in step order');
  const bad = Q.runSolvers({ solveCPM: () => { throw new Error('boom'); } }, { activities: [] });
  ok(!bad.ok && bad.error === 'boom', 'an engine error is reported, not thrown');
}

console.log('— CH24 readiness (CHS-440..452) —');
{
  const prov = (id, ready, kind = 'llm') => ({ id, name: id.toUpperCase(), kind, ready, model: id + '-m', needsKey: true, keySet: ready, keyHint: ready ? '…a1' : '' });
  const base = { modelMode: 'server', aiUsage: { used: 12, limit: 60, resetsAt: 0 }, providers: [prov('claude', true), prov('ds', false), prov('jev', false, 'systemone')], chatOn: true, activeId: 'claude', skills: { ok: 14, total: 14 }, solvers: { j30: 43, replay: 227 }, integrations: [] };
  const c1 = Q.buildChecks(base);
  ok(c1.map(c => c.id).join() === 'rule,keys,usage,models,default,compare,skills,solvers,jev,integrations', 'ten checks in page order');
  const s1 = Q.readyScore(c1);
  ok(s1.pass === 7 && s1.applicable === 8 && s1.pct === 88, '7 of 8 apply and pass (Compare needs a second model; Jev and integrations do not apply) = 88 %', s1);
  ok(Q.firstFailing(c1).id === 'compare', 'the first check to open is Compare');
  const full = Q.buildChecks({ ...base, aiUsage: { used: 60, limit: 60, resetsAt: 5 } });
  const s2 = Q.readyScore(full);
  ok(full.find(c => c.id === 'usage').status === 'fail' && s2.pass === 6 && s2.pct === 75 && Q.firstFailing(full).id === 'usage', 'limit used up: usage fails, 6 of 8 = 75 %, opens on usage', s2);
  const all = Q.buildChecks({ ...base, providers: [prov('claude', true), prov('ds', true), prov('jev', true, 'systemone')] });
  const s3 = Q.readyScore(all);
  ok(s3.pass === 9 && s3.applicable === 9 && s3.pct === 100 && Q.firstFailing(all) === null, 'all ready: 9 of 9 (Jev counts once connected)', s3);
  const pend = Q.buildChecks({ ...base, skills: null, solvers: null });
  ok(Q.readyScore(pend).pending === 2 && Q.readyScore(pend).applicable === 6, 'checks not run yet do not count');
  ok(Q.buildChecks({ ...base, solvers: { j30: 43, replay: 226 } }).find(c => c.id === 'solvers').status === 'fail', 'a replay other than 227 d fails the solver check');
  ok(Q.buildChecks({ ...base, chatOn: true, activeId: 'ds' }).find(c => c.id === 'default').status === 'warn', 'default on a provider that is not ready: needs you');
  ok(Q.buildChecks({ ...base, aiUsage: null }).find(c => c.id === 'usage').status === 'na', 'no usage figure (no server): does not apply');
  const tiles = Object.fromEntries(Q.featureTiles(c1).map(x => [x.id, x.state]));
  ok(tiles.chat === 'ready' && tiles.compare === 'needs-model' && tiles.skills === 'ready' && tiles.solvers === 'ready' && tiles.integrations === 'not-set-up', 'tiles: chat ready, compare needs a model, integrations not set up', tiles);
  ok(Q.featureTiles(full).find(x => x.id === 'chat').state === 'rules-only' && Q.featureTiles(pend).find(x => x.id === 'solvers').state === 'checking', 'chat falls to rules only at the limit; a running check shows checking');
  const pr = Q.providerRows([{ ...prov('claude', true), test: { ok: true } }, prov('ds', false), { id: 'ollama', name: 'Ollama', needsKey: false, ready: false, test: { ok: false, detail: 'refused' } }]);
  ok(pr[0].key === 'set' && pr[0].hint === '…a1' && pr[0].status === 'ready' && pr[1].key === 'missing' && pr[1].status === 'not-set-up' && pr[2].key === 'none-needed' && pr[2].status === 'failed', 'providers: key state and hint only, status', pr);
  ok(!JSON.stringify(pr).includes('apiKey'), 'no key field leaves the rows');
  const st = Q.stampChecks({ rule: 1 }, c1, ['usage', 'skills'], 9);
  ok(st.rule === 1 && st.usage === 9 && st.skills === 9 && !('compare' in st), 'last checked: only the checks that ran get the new time');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
