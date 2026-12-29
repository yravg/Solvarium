import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILTIN_BROWSER_PLUGINS,
  SOLVER_PROTOCOL,
  buildCleanRoomBenchSchedule,
  runSolverPluginHeadToHead,
  verifyScheduleClient,
} from '../src/plugins/solverPluginClient.js';
import {
  buildSolverRequestPreview,
  formatSolverRequestJson,
  isExternalSolverPlugin,
  noExternalPluginMessage,
  solverContractInfo,
  validateSolverRequest,
} from '../src/plugins/solverPluginContract.ts';
import { paretoOptimal } from '../src/analysis/optimize/solutionSet.ts';
import { optimizeAcrossPlans } from '../src/analysis/optimize/solutionMetrics.ts';
import { formatCaseParityStatus, formatParityKpi } from '../src/analysis/benchmark/engineBench.ts';
import * as E from '../src/engine/engine.js';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
void appDir;

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; };

const preview = buildSolverRequestPreview('riverside-rcpsp', 42, 'LFT');
ok(preview.protocol === SOLVER_PROTOCOL, 'preview protocol is solvarium.solver.v1');
ok(preview.project.activities.length === 10, 'riverside preview has 10 activities');
const json = formatSolverRequestJson(preview);
ok(json.includes('"protocol": "solvarium.solver.v1"') && json.includes('"A1"'), 'JSON preview includes protocol and activity ids');
const valid = validateSolverRequest(preview);
ok(valid.ok && valid.errors.length === 0, 'clean-room request validates');
const bad = validateSolverRequest({ protocol: 'nope', seed: Number.NaN, objective: 'makespan', options: { priorityRule: 'LFT' }, project: { activities: [] } });
ok(!bad.ok && bad.errors.length >= 2, 'invalid request reports protocol, seed and empty project');

const info = solverContractInfo(BUILTIN_BROWSER_PLUGINS);
ok(info.hasExternal === false && info.protocol === SOLVER_PROTOCOL, 'builtin list has no external plugin');
ok(!isExternalSolverPlugin(BUILTIN_BROWSER_PLUGINS[0]), 'browser-js-ssgs is not external');
ok(/No external solver plugin/.test(noExternalPluginMessage()), 'graceful no-external message');

const project = buildCleanRoomBenchSchedule('riverside-rcpsp');
const h2h = await runSolverPluginHeadToHead({ plugin: BUILTIN_BROWSER_PLUGINS[0], project, seed: 42 });
ok(h2h.feasible === true, 'browser solver returns a feasible schedule');
ok(Number.isFinite(h2h.kpis.makespan) && h2h.kpis.makespan > 0, 'makespan is a finite positive number');
ok(Number.isFinite(h2h.solverDurationMs) && h2h.solverDurationMs >= 0, 'solver duration is finite');
ok(h2h.baseline && h2h.baseline.feasible === true && Number.isFinite(h2h.baseline.makespan), 'baseline makespan is finite');
const check = verifyScheduleClient(project, h2h.schedule);
ok(check.feasible === true, 'client verifier agrees the schedule is feasible');

const demo = E.buildConstruction();
const cpm = E.solveCPM(demo);
ok(cpm && cpm.ok, 'construction demo CPM solves');
const out = optimizeAcrossPlans(
  [{ id: 'open', label: 'open', project: demo, startDate: '2024-07-15' }],
  [{ id: 'base', name: 'Current', levers: {} }],
  { seed: 1, n: 8, budget: 40 },
);
ok(out.records.length >= 2, `optimizer returns multiple solutions (got ${out.records.length})`);
ok(out.records.every((r) => Number.isFinite(r.calendarDays) && Number.isFinite(r.cost) && Number.isFinite(r.finish)), 'every solution has finite finish and cost');
ok(out.records.some((r) => r.calendarDays !== out.records[0].calendarDays || r.cost !== out.records[0].cost), 'solutions are not a single frozen point');
const front = paretoOptimal(out.records, 'calendarDays', 'cost');
ok(front.length >= 1, `Pareto front has ${front.length} keys`);

ok(formatParityKpi(null) === 'Ready', 'parity KPI idle before a run');
ok(formatParityKpi({ cases: [{ wasmUnavailable: true, parityOk: null }, { wasmUnavailable: true, parityOk: null }] }) === 'SKIP (WASM unavailable)', 'parity KPI skip when WASM missing');
ok(formatParityKpi({ cases: [{ parityOk: true }, { parityOk: true }] }).startsWith('PASS'), 'parity KPI PASS when all checked cases match');
ok(formatCaseParityStatus({ wasmUnavailable: true, parityOk: null }) === 'SKIP', 'scale-row SKIP when WASM missing');
ok(formatCaseParityStatus({ parityOk: true }) === 'PASS', 'scale-row PASS on exact match');

console.log(`test-parity-opt-bench: ${passed} checks passed`);
