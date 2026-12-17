import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ALL_SUITE_IDS,
  BENCH_SCHEMA_VERSION,
  SUITE_IDS,
  SUITE_META,
  buildFixtureSpec,
  buildXerFixtureText,
  compareToBaseline,
  formatReportMarkdown,
  runAllBenchSuites,
} from '../src/analysis/benchmark/engineBench.js';
import { engineApi } from '../src/engine/engineApi.js';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = join(appDir, 'bench', 'fixtures');
const baselinePath = join(appDir, 'bench', 'baseline.json');

const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
const getOpt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

export async function loadWasmForBench() {
  const pkg = join(appDir, 'src', 'engine', 'wasm', 'pkg');
  const wasmPath = join(pkg, 'solvarium_wasm_bg.wasm');
  const jsPath = join(pkg, 'solvarium_wasm.js');
  if (!existsSync(wasmPath) || !existsSync(jsPath)) return null;
  const mod = await import(pathToFileURL(jsPath).href);
  mod.initSync({ module: readFileSync(wasmPath) });
  engineApi.flag = true;
  await engineApi.load(mod);
  return mod;
}

export function generateFixtures(dir = fixturesDir) {
  mkdirSync(dir, { recursive: true });
  const written = [];
  for (const sid of SUITE_IDS) {
    for (const c of SUITE_META[sid].cases) {
      const outPath = join(dir, c.fixture);
      if (sid === 'xer') {
        const text = buildXerFixtureText(c.n, c.seed);
        writeFileSync(outPath, text, 'utf8');
      } else {
        const spec = buildFixtureSpec({ key: c.id, name: c.label, n: c.n, seed: c.seed, mode: c.mode || 'cpm' });
        writeFileSync(outPath, JSON.stringify(spec, null, 2) + '\n', 'utf8');
      }
      written.push(c.fixture);
    }
  }
  return written;
}

export function loadFixtures(dir = fixturesDir) {
  const out = {};
  for (const sid of SUITE_IDS) {
    for (const c of SUITE_META[sid].cases) {
      const p = join(dir, c.fixture);
      if (!existsSync(p)) throw new Error('Missing fixture file: ' + p + ' (run with --gen-fixtures)');
      const raw = readFileSync(p, 'utf8');
      out[c.fixture] = c.fixture.endsWith('.json') ? JSON.parse(raw) : raw;
    }
  }
  return out;
}

function buildBaselineDoc(report) {
  const cases = {};
  for (const c of report.cases) {
    if (c.wasmUnavailable) continue;
    const entry = {
      suiteId: c.suiteId,
      label: c.label,
      fixture: c.fixture,
      size: c.size,
      sizeUnit: c.sizeUnit,
      medianMs: c.stats.medianMs,
      p95Ms: c.stats.p95Ms,
      throughput: c.throughput,
      throughputUnit: c.throughputUnit,
      digest: c.digest,
    };
    if (c.budgetMs != null) entry.budgetMs = c.budgetMs;
    cases[c.id] = entry;
  }
  return {
    schemaVersion: BENCH_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      platform: platform(),
      arch: arch(),
      cpu: (cpus()[0] && cpus()[0].model) || 'unknown',
    },
    runs: report.runs,
    warmup: report.warmup,
    tolerance: { warnFactor: 1.25, maxFactor: 3.0, minFloorMs: 0.5 },
    cases,
  };
}

async function main() {
  if (hasFlag('--gen-fixtures')) {
    const files = generateFixtures();
    console.log('Generated ' + files.length + ' fixtures in app/bench/fixtures/: ' + files.join(', '));
    if (!hasFlag('--write-baseline') && !hasFlag('--gate') && !hasFlag('--run')) return;
  }

  const runs = Math.max(1, Number(getOpt('--runs', '5')) || 5);
  const warmup = Math.max(0, Number(getOpt('--warmup', '1')));
  const suiteArg = getOpt('--suite', '');
  const suites = suiteArg
    ? suiteArg.split(',').map((s) => s.trim()).filter(Boolean)
    : [...ALL_SUITE_IDS];

  const fixtures = loadFixtures();
  const wasmMod = await loadWasmForBench();
  const report = await runAllBenchSuites(fixtures, { runs, warmup, suites, wasm: wasmMod });

  if (hasFlag('--write-baseline')) {
    const doc = buildBaselineDoc(report);
    writeFileSync(baselinePath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    console.log('Wrote baseline: ' + baselinePath);
  }

  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;
  const maxFactor = getOpt('--max-factor', '');
  const comparison = baseline
    ? compareToBaseline(report, baseline, maxFactor ? { maxFactor: Number(maxFactor) } : {})
    : null;

  const jsonOut = getOpt('--json', '');
  if (jsonOut) {
    mkdirSync(dirname(jsonOut), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify({ report, comparison, wasmLoaded: !!wasmMod }, null, 2) + '\n', 'utf8');
  }

  console.log(`\nEngine Benchmark Harness (node ${process.version}, wasm=${wasmMod ? 'ready' : 'unavailable'}, runs=${report.runs}, warmup=${report.warmup}, total=${report.totalMs} ms)\n`);
  console.log(formatReportMarkdown(report, comparison));
  if (comparison) {
    console.log(`\nBaseline gate: ${comparison.ok ? 'PASS' : 'FAIL'} (pass=${comparison.passed}, warn=${comparison.warned}, fail=${comparison.failed}, skip=${comparison.skipped}, maxFactor=${comparison.maxFactor}x)`);
  }

  if (hasFlag('--gate') && comparison && !comparison.ok) {
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
