import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { WorkCalendar, solveTimeCpm, longestPath } from '../src/analysis/parity/timeCpm.js';
import { engineApi } from '../src/engine/engineApi.js';

const matrix = JSON.parse(
  readFileSync(new URL('../../engine-rs/crates/solvarium-p6-cpm/tests/matrix.json', import.meta.url)),
);
assert.equal(new Set(matrix.cases.map((c) => c.name)).size, 45);
const unit = 60000;
const cals = matrix.cals.map(
  ({ starts, ends }) =>
    new WorkCalendar(
      (day) =>
        starts.flatMap((s, i) => {
          const a = Math.max(0, (s - day) / unit),
            b = Math.min(1440, (ends[i] - day) / unit);
          return b > a ? [[a, b]] : [];
        }),
      -10 * 86400000,
      19 * 86400000,
    ),
);
const pkg = new URL('../src/engine/wasm/pkg/solvarium_wasm_bg.wasm', import.meta.url);
const errors = [];
const fallback = new Map();
const originalFlag = engineApi.flag;
for (const backend of ['js', 'wasm']) {
  engineApi.flag = backend === 'wasm';
  if (engineApi.flag) {
    if (!existsSync(pkg) && !process.argv[1].endsWith('test-parity-cpm-engine.mjs')) {
      console.warn('WASM unavailable, run node scripts/build-engine-wasm.mjs for native parity');
      break;
    }
    const mod = await import('../src/engine/wasm/pkg/solvarium_wasm.js');
    mod.initSync({ module: readFileSync(pkg) });
    await engineApi.load(mod);
  }
  for (const row of matrix.cases) {
    const o = row.options;
    const net = {
      ...row,
      unit,
      cals,
      options: { ...o, progress: o.progress_mode, override: o.progress_mode === 'Progress override' },
    };
    const r = engineApi.p6Cpm(net, {}, solveTimeCpm);
    assert.equal(engineApi.lastEngine, backend, engineApi.lastFallbackReason);
    assert.ok(r.ok);
    r.longestPath ??= longestPath(net, r);
    r.paths = r.floatPaths.map((p, i) => {
      assert.equal(p.path_no, i + 1);
      return p.tasks;
    });
    const shared = Object.fromEntries(
      ['ES', 'EF', 'LS', 'LF', 'TF', 'FF', 'RS', 'critical', 'longestPath', 'paths'].map((key) => [
        key,
        Array.from(r[key]),
      ]),
    );
    if (backend === 'js') fallback.set(row.name, shared);
    else
      for (const [field, values] of Object.entries(shared)) {
        const ref = fallback.get(row.name)[field];
        if (JSON.stringify(ref) !== JSON.stringify(values))
          errors.push(row.name + ' ' + field + ' JS ' + JSON.stringify(ref) + ' WASM ' + JSON.stringify(values));
      }
    for (const [key, want] of Object.entries(row.expect)) {
      const got = Array.from(r[key], (x) =>
        ['ES', 'EF', 'LS', 'LF', 'RS'].includes(key) && x != null
          ? x / unit
          : ['critical', 'longestPath'].includes(key)
            ? Boolean(x)
            : x,
      );
      if (JSON.stringify(got) !== JSON.stringify(want))
        errors.push(`${backend} ${row.name} ${key}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
    }
  }
  console.log(backend, matrix.cases.length, 'CPM networks checked');
}
engineApi.flag = originalFlag;
assert.ok(!errors.length, errors.join('\n'));
