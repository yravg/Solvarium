import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  BENCH_SCHEMA_VERSION,
  SUITE_IDS,
  SUITE_META,
  compareToBaseline,
  computeStats,
  formatReportMarkdown,
  runAllSuites,
  runSuite,
} from '../src/analysis/benchmark/engineBench.js';
import { loadFixtures } from './bench-engine.mjs';
import { TAB, TABS, tabLabelKey } from '../src/ids.js';
import * as HN from '../src/workspace/logic/headerNav.js';
import { PAGE_TABS } from '../src/workspace/logic/focusTabs.js';
import { resolveTab } from '../src/state/viewUrl.js';
import { CATALOG } from '../src/workspace/catalog.js';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(appDir, 'bench', 'baseline.json');
const fidLockPath = join(appDir, 'scripts', 'fid-lock.json');

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); passed++; };

// 1. Fixtures and committed baseline JSON
const fixtures = loadFixtures();
const expectedFixtures = SUITE_IDS.flatMap((sid) => SUITE_META[sid].cases.map((c) => c.fixture));
eq(Object.keys(fixtures).sort(), expectedFixtures.sort(), 'all 7 committed fixtures load');
ok(existsSync(baselinePath), 'committed baseline.json exists');
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
eq(baseline.schemaVersion, BENCH_SCHEMA_VERSION, 'baseline schemaVersion matches');
for (const sid of SUITE_IDS) {
  for (const c of SUITE_META[sid].cases) {
    const bc = baseline.cases[c.id];
    ok(bc && typeof bc.medianMs === 'number' && bc.medianMs >= 0, 'baseline has numeric medianMs for ' + c.id);
    ok(bc && typeof bc.throughput === 'number' && bc.throughput > 0, 'baseline has positive throughput for ' + c.id);
  }
}

// 2. Deterministic clock execution across all 3 required suites
let tick = 0;
const fakeNow = () => { tick += 2.5; return tick; };
const report = runAllSuites(fixtures, { runs: 2, warmup: 0, now: fakeNow });
eq(report.suites, ['cpm', 'levelling', 'xer'], 'all 3 required suites ran');
eq(report.cases.length, 7, '7 benchmark cases ran');

const byId = new Map(report.cases.map((c) => [c.id, c]));
for (const c of report.cases) {
  eq(c.stats.medianMs, 2.5, c.id + ' median matches injected clock');
  ok(c.throughput > 0, c.id + ' throughput > 0');
}
eq(byId.get('cpm-100').digest.activities, 100, 'cpm-100 solves 100 activities');
ok(byId.get('cpm-100').digest.makespan > 0 && byId.get('cpm-100').digest.critical > 0, 'cpm-100 produces valid makespan and critical path');
eq(byId.get('cpm-500').digest.activities, 500, 'cpm-500 solves 500 activities');
eq(byId.get('cpm-2000').digest.activities, 2000, 'cpm-2000 solves 2000 activities');

const l60 = byId.get('level-60').digest;
eq(l60.activities, 60, 'level-60 levels 60 activities');
ok(l60.makespan >= l60.cpmMakespan, 'level-60 levelled makespan >= CPM makespan');
const l200 = byId.get('level-200').digest;
eq(l200.activities, 200, 'level-200 levels 200 activities');
ok(l200.makespan >= l200.cpmMakespan, 'level-200 levelled makespan >= CPM makespan');

eq(byId.get('xer-100').digest.activities, 100, 'xer-100 parses 100 activities');
eq(byId.get('xer-500').digest.activities, 500, 'xer-500 parses 500 activities');

// 3. Single-suite execution and unknown suite rejection
const single = runSuite('cpm', fixtures, { runs: 1, warmup: 0, now: fakeNow });
eq(single.length, 3, 'runSuite(cpm) returns 3 cases');
assert.throws(() => runSuite('unknown', fixtures), /Unknown benchmark suite/);
passed++;

// 4. Stats and baseline comparison regression detection
const st = computeStats([10, 2, 4, 6, 8]);
eq(st, { runs: 5, minMs: 2, medianMs: 6, meanMs: 6, p95Ms: 10, maxMs: 10 }, 'computeStats computes exact quantiles');

const syntheticReport = {
  cases: [
    { id: 'pass-case', suiteId: 'cpm', stats: { medianMs: 10 } },
    { id: 'warn-case', suiteId: 'levelling', stats: { medianMs: 15 } },
    { id: 'fail-case', suiteId: 'xer', stats: { medianMs: 35 } },
    { id: 'skip-case', suiteId: 'cpm', stats: { medianMs: 1 } },
  ],
};
const syntheticBase = {
  tolerance: { warnFactor: 1.25, maxFactor: 3.0, minFloorMs: 0.5 },
  cases: {
    'pass-case': { medianMs: 10 },
    'warn-case': { medianMs: 10 },
    'fail-case': { medianMs: 10 },
  },
};
const cmp = compareToBaseline(syntheticReport, syntheticBase);
eq(cmp.ok, false, 'compareToBaseline fails when any case exceeds maxFactor');
eq(cmp.passed, 1, '1 case passed');
eq(cmp.warned, 1, '1 case warned');
eq(cmp.failed, 1, '1 case failed');
eq(cmp.skipped, 1, '1 case skipped');

const md = formatReportMarkdown(report, compareToBaseline(report, baseline));
ok(md.includes('CPM 100 activities') && md.includes('Level 60 activities') && md.includes('XER 500 tasks'), 'markdown table includes all 3 suites');

// 5. Headless CLI harness end-to-end (--runs 1 --warmup 0 --gate --json)
const tmp = mkdtempSync(join(tmpdir(), 'solv-bench-'));
try {
  const outJson = join(tmp, 'out.json');
  const cli = spawnSync(process.execPath, [join(appDir, 'scripts', 'bench-engine.mjs'), '--runs', '2', '--warmup', '1', '--gate', '--json', outJson], {
    cwd: appDir,
    encoding: 'utf8',
  });
  eq(cli.status, 0, 'bench-engine.mjs --gate exits 0 (stderr: ' + cli.stderr + ')');
  ok(cli.stdout.includes('Baseline gate: PASS'), 'CLI prints Baseline gate: PASS');
  const parsed = JSON.parse(readFileSync(outJson, 'utf8'));
  eq(parsed.report.cases.length, 7, 'CLI JSON report contains all 7 cases');
  eq(parsed.comparison.ok, true, 'CLI JSON comparison passes');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// 6. Dedicated Benchmark tab + F212 permanent screen wiring
ok(TAB.benchmark === 'benchmark' && TABS.includes('benchmark') && tabLabelKey('benchmark') === 'ws.tab.benchmark', 'ids: benchmark tab registered');
ok(HN.MAIN_TABS.includes('benchmark') && HN.groupOf('benchmark') === 'analyse', 'headerNav: benchmark tab lives in Analyse group');
eq([HN.GO_KEYS.benchmark, HN.goTab('X')], ['X', 'benchmark'], 'headerNav: G X opens benchmark tab');
ok(PAGE_TABS.includes('benchmark'), 'focusTabs: benchmark is a page tab');
eq(resolveTab('benchmark'), { tab: 'benchmark' }, 'viewUrl: #tab=benchmark resolves');
ok(CATALOG.some((c) => c.id === 'F212' && c.short === 'Engine Benchmark'), 'catalog: F212 Engine Benchmark registered');
const fidLock = JSON.parse(readFileSync(fidLockPath, 'utf8'));
eq(fidLock.fids.F212, 'Engine Benchmark', 'fid-lock: F212 locked as Engine Benchmark');
const appSrc = readFileSync(join(appDir, 'src', 'App.jsx'), 'utf8');
ok(/state\.tab === 'benchmark'/.test(appSrc) && /F212Window/.test(appSrc), 'App.jsx renders dedicated benchmark tab via F212Window');

console.log('test-benchmark: ' + passed + ' checks passed');
