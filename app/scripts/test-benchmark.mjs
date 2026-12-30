import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ALL_SUITE_IDS,
  ALL_SUITE_META,
  BENCH_SCHEMA_VERSION,
  SLV_SUITE_IDS,
  SUITE_IDS,
  SUITE_META,
  compareToBaseline,
  computeStats,
  formatReportMarkdown,
  runAllBenchSuites,
  runAllSuites,
  runSuite,
} from '../src/analysis/benchmark/engineBench.ts';
import { loadFixtures, loadWasmForBench } from './bench-engine.mjs';
import { TAB, TABS, tabLabelKey } from '../src/ids.ts';
import * as HN from '../src/workspace/logic/headerNav.js';
import { PAGE_TABS } from '../src/workspace/logic/focusTabs.js';
import { resolveTab } from '../src/state/viewUrl.ts';
import { CATALOG } from '../src/workspace/catalog.ts';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(appDir, 'bench', 'baseline.json');
const fidLockPath = join(appDir, 'scripts', 'fid-lock.json');

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); passed++; };

// 1. Fixtures and committed baseline JSON (all 6 suites / 17 cases)
const fixtures = loadFixtures();
const expectedFixtures = SUITE_IDS.flatMap((sid) => SUITE_META[sid].cases.map((c) => c.fixture));
eq(Object.keys(fixtures).sort(), expectedFixtures.sort(), 'all 7 committed fixtures load');
ok(existsSync(baselinePath), 'committed baseline.json exists');
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
eq(baseline.schemaVersion, BENCH_SCHEMA_VERSION, 'baseline schemaVersion matches');
const CORE_SUITE_IDS = ['cpm', 'levelling', 'xer', 'slv-scale', 'slv-codec', 'slv-formats'];
eq(ALL_SUITE_IDS.slice(0, 6), CORE_SUITE_IDS, 'ALL_SUITE_IDS starts with the 6 core suites');
assert.ok(ALL_SUITE_IDS.length >= 6, 'ALL_SUITE_IDS lists all core and analysis suites');
eq(SLV_SUITE_IDS.slice(0, 3), ['slv-scale', 'slv-codec', 'slv-formats'], 'SLV_SUITE_IDS starts with the 3 core SLV suites');
assert.ok(SLV_SUITE_IDS.length >= 3, 'SLV_SUITE_IDS lists core SLV and analysis suites');
for (const sid of ALL_SUITE_IDS) {
  ok(ALL_SUITE_META[sid] && Array.isArray(ALL_SUITE_META[sid].cases) && ALL_SUITE_META[sid].cases.length > 0, 'ALL_SUITE_META has cases for ' + sid);
}
for (const sid of CORE_SUITE_IDS) {
  for (const c of ALL_SUITE_META[sid].cases) {
    const bc = baseline.cases[c.id];
    ok(bc && typeof bc.medianMs === 'number' && bc.medianMs >= 0, 'baseline has numeric medianMs for ' + c.id);
    ok(bc && typeof bc.throughput === 'number' && bc.throughput > 0, 'baseline has positive throughput for ' + c.id);
  }
}
eq(baseline.cases['slv-scale-10k'].budgetMs, 150, 'baseline enforces 10k < 150ms budget');
eq(baseline.cases['slv-scale-35k'].budgetMs, 600, 'baseline enforces 35k < 600ms budget');

// 2. Deterministic clock execution across all 3 classic JS suites
let tick = 0;
const fakeNow = () => { tick += 2.5; return tick; };
const report = runAllSuites(fixtures, { runs: 2, warmup: 0, now: fakeNow });
eq(report.suites, ['cpm', 'levelling', 'xer'], 'all 3 classic suites ran');
eq(report.cases.length, 7, '7 classic benchmark cases ran');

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

// 4. Stats and baseline + budget + parity regression detection
const st = computeStats([10, 2, 4, 6, 8]);
eq(st, { runs: 5, minMs: 2, medianMs: 6, meanMs: 6, p95Ms: 10, maxMs: 10 }, 'computeStats computes exact quantiles');

const syntheticReport = {
  cases: [
    { id: 'pass-case', suiteId: 'cpm', stats: { medianMs: 10 } },
    { id: 'warn-case', suiteId: 'levelling', stats: { medianMs: 15 } },
    { id: 'fail-case', suiteId: 'xer', stats: { medianMs: 35 } },
    { id: 'budget-fail', suiteId: 'slv-scale', budgetMs: 150, parityOk: true, stats: { medianMs: 180 } },
    { id: 'parity-fail', suiteId: 'slv-scale', budgetMs: 600, parityOk: false, stats: { medianMs: 20 } },
    { id: 'skip-case', suiteId: 'cpm', stats: { medianMs: 1 } },
    { id: 'wasm-skip', suiteId: 'slv-codec', wasmUnavailable: true, stats: { medianMs: 0 } },
  ],
};
const syntheticBase = {
  tolerance: { warnFactor: 1.25, maxFactor: 3.0, minFloorMs: 0.5 },
  cases: {
    'pass-case': { medianMs: 10 },
    'warn-case': { medianMs: 10 },
    'fail-case': { medianMs: 10 },
    'budget-fail': { medianMs: 100, budgetMs: 150 },
    'parity-fail': { medianMs: 20, budgetMs: 600 },
  },
};
const cmp = compareToBaseline(syntheticReport, syntheticBase);
eq(cmp.ok, false, 'compareToBaseline fails on regression, budget overrun, or parity mismatch');
eq(cmp.passed, 1, '1 case passed');
eq(cmp.warned, 1, '1 case warned');
eq(cmp.failed, 3, '3 cases failed (regression + budget + parity)');
eq(cmp.skipped, 2, '2 cases skipped (unbaselined + wasmUnavailable)');

const md = formatReportMarkdown(report, compareToBaseline(report, baseline));
ok(md.includes('CPM 100 activities') && md.includes('Level 60 activities') && md.includes('XER 500 tasks'), 'markdown table includes classic suites');

// 5. Rust WASM SLV Scale (1k/10k/35k), SLV1 10-Domain Codec & 6-Format Round-Trip suites
const wasmMod = await loadWasmForBench();
if (wasmMod) {
  const fullReport = await runAllBenchSuites(fixtures, { runs: 1, warmup: 0, wasm: wasmMod });
  const expectedCases = ALL_SUITE_IDS.reduce((n, sid) => n + ALL_SUITE_META[sid].cases.length, 0);
  eq(fullReport.cases.length, expectedCases, `runAllBenchSuites runs all ${expectedCases} cases across ${ALL_SUITE_IDS.length} suites`);
  const fullById = new Map(fullReport.cases.map((c) => [c.id, c]));
  for (const id of ['slv-scale-1k', 'slv-scale-10k', 'slv-scale-35k']) {
    const c = fullById.get(id);
    ok(c && c.parityOk === true && c.digest.exactMatch === true && c.digest.slvDecodedOk === true, `${id} exact checksum & SLV1 decode parity`);
  }
  ok(fullById.get('slv-scale-10k').stats.medianMs < 150, `slv-scale-10k within 150ms budget (${fullById.get('slv-scale-10k').stats.medianMs} ms)`);
  ok(fullById.get('slv-scale-35k').stats.medianMs < 600, `slv-scale-35k within 600ms budget (${fullById.get('slv-scale-35k').stats.medianMs} ms)`);
  const codec = fullById.get('slv-codec-10d');
  ok(codec && codec.parityOk === true && codec.digest.sha256Verified && codec.digest.byteIdentical, 'slv-codec-10d SHA-256 & byte-identical re-encode');
  for (const id of ['fmt-slv', 'fmt-sprj', 'fmt-xer', 'fmt-p6xml', 'fmt-mspdi', 'fmt-json']) {
    const fc = fullById.get(id);
    ok(fc && fc.parityOk === true && fc.size > 0, `${id} round-trip parity ok (${fc && fc.size} bytes)`);
  }
  const fullMd = formatReportMarkdown(fullReport, compareToBaseline(fullReport, baseline));
  ok(fullMd.includes('Scale 35k (WASM vs JS)') && fullMd.includes('SLV1 10-domain') && fullMd.includes('Round-trip .sprj'), 'markdown includes SLV scale, codec, and format rows');
}

// 6. Headless CLI harness end-to-end (--runs 2 --warmup 1 --gate --json)
const tmp = mkdtempSync(join(tmpdir(), 'solv-bench-'));
try {
  const outJson = join(tmp, 'out.json');
  const cli = spawnSync(process.execPath, [join(appDir, 'scripts', 'bench-engine.mjs'), '--runs', '2', '--warmup', '1', '--gate', '--json', outJson], {
    cwd: appDir,
    encoding: 'utf8',
  });
  eq(cli.status, 0, 'bench-engine.mjs --gate exits 0 (stderr: ' + cli.stderr + '\nstdout: ' + cli.stdout.slice(-400) + ')');
  ok(cli.stdout.includes('Baseline gate: PASS'), 'CLI prints Baseline gate: PASS');
  const parsed = JSON.parse(readFileSync(outJson, 'utf8'));
  const expectedCases = ALL_SUITE_IDS.reduce((n, sid) => n + ALL_SUITE_META[sid].cases.length, 0);
  eq(parsed.report.cases.length, expectedCases, `CLI JSON report contains all ${expectedCases} cases`);
  eq(parsed.comparison.ok, true, 'CLI JSON comparison passes');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// 7. Dedicated Benchmark tab + F212 permanent screen wiring
ok(TAB.benchmark === 'benchmark' && TABS.includes('benchmark') && tabLabelKey('benchmark') === 'ws.tab.benchmark', 'ids: benchmark tab registered');
ok(HN.MAIN_TABS.includes('benchmark') && HN.groupOf('benchmark') === 'analyse', 'headerNav: benchmark tab lives in Analyse group');
eq([HN.GO_KEYS.benchmark, HN.goTab('X')], ['X', 'benchmark'], 'headerNav: G X opens benchmark tab');
ok(PAGE_TABS.includes('benchmark'), 'focusTabs: benchmark is a page tab');
eq(resolveTab('benchmark'), { tab: 'benchmark' }, 'viewUrl: #tab=benchmark resolves');
ok(CATALOG.some((c) => c.id === 'F212' && c.short === 'Engine Benchmark'), 'catalog: F212 Engine Benchmark registered');
const fidLock = JSON.parse(readFileSync(fidLockPath, 'utf8'));
eq(fidLock.fids.F212, 'Engine Benchmark', 'fid-lock: F212 locked as Engine Benchmark');
const appSrc = readFileSync(join(appDir, 'src', 'App.tsx'), 'utf8');
ok(/state\.tab === 'benchmark'/.test(appSrc) && /F212Window/.test(appSrc), 'App.jsx renders dedicated benchmark tab via F212Window');

console.log(`test-benchmark: ${passed} checks passed (wasm=${wasmMod ? 'verified' : 'skipped'})`);
