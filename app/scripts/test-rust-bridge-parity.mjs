// Item #140 (Wave 2C + bridge 1.8.0 sync): Parity & Warm Steady-State Speed Gate for `solvarium-bridge` (Rust Native vs JS `server/bridge/`).
// Clean-room synthetic fixtures only (0 client schedules, 0 external demo files).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { performance } from 'node:perf_hooks';

import * as E from '../src/engine/engine.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { rankScenarios } from '../src/workspace/logic/scenarioRank.js';
import { solvBridge } from '../../server/bridge/index.mjs';
import { validate, BridgeError } from '../../server/bridge/core.mjs';
import { createConfirmStore, argsHash } from '../../server/bridge/confirm.mjs';
import { P6_CRUD_OPERATIONS, p6CrudTools } from '../../server/bridge/p6CrudTools.mjs';
import { applyChangesetBatch } from '../../server/bridge/changesApply.mjs';
import { encodeSlvContainer, decodeSlvContainer } from '../../server/bridge/slvEnvelope.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const engineRs = join(repoRoot, 'engine-rs');
const cargoExe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const homeCargo = join(homedir(), '.cargo', 'bin', cargoExe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(homeCargo) ? homeCargo : null;
const targetDir = resolve(process.env.CARGO_TARGET_DIR || join(engineRs, 'target'));
const bridgeBin = join(
  targetDir,
  'release',
  process.platform === 'win32' ? 'solvarium-bridge-cli.exe' : 'solvarium-bridge-cli',
);

if (!cargo) {
  console.log('SKIP  test-rust-bridge-parity: no cargo on PATH or in ~/.cargo/bin (install Rust with rustup)');
  process.exit(0);
}
{
  const b = spawnSync(cargo, ['build', '--release', '--quiet', '-p', 'solvarium-bridge'], {
    cwd: engineRs,
    encoding: 'utf8',
  });
  if (b.status !== 0) {
    console.error(b.stdout, b.stderr);
    process.exit(1);
  }
}

let checks = 0;
let fails = 0;
const assert = (cond, msg) => {
  checks++;
  if (!cond) {
    fails++;
    console.error('FAIL  ' + msg);
  }
};

// Persistent JSON stdio client for `solvarium-bridge`
class RustBridgeClient {
  constructor(binPath) {
    this.proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.rl = createInterface({ input: this.proc.stdout });
    this.queue = [];
    this.rl.on('line', line => {
      const next = this.queue.shift();
      if (next) {
        try {
          next.resolve(JSON.parse(line));
        } catch (err) {
          next.reject(err);
        }
      }
    });
    this.proc.on('exit', code => {
      while (this.queue.length) {
        this.queue.shift().reject(new Error('solvarium-bridge exited early: ' + code));
      }
    });
  }

  send(obj) {
    return new Promise((resolve, reject) => {
      this.queue.push({ resolve, reject });
      this.proc.stdin.write(JSON.stringify(obj) + '\n');
    });
  }

  async close() {
    try {
      await this.send({ cmd: 'quit' });
    } catch { /* ignore */ }
    this.rl.close();
    this.proc.kill();
  }
}

function makeCleanRoomProject(nActs) {
  const cal = E.makeCalendar('wd5', 'Standard 5d', [1, 1, 1, 1, 1, 0, 0], 0, 2000);
  const resources = [];
  for (let r = 1; r <= 8; r++) {
    resources.push({ id: `R${r}`, name: `Crew ${r}`, cap: 6 + r, rate: 400 + r * 50 });
  }
  const activities = [];
  for (let i = 0; i < nActs; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const preds = i > 0 ? [{ id: `A${String(Math.max(1, i - (i % 5))).padStart(4, '0')}`, type: 'FS', lag: 0 }] : [];
    const rKey = `R${(i % 8) + 1}`;
    activities.push({
      id,
      name: `Work Package ${i + 1}`,
      dur: 2 + (i % 10),
      preds,
      req: { [rKey]: 1 + (i % 3) },
      crash: null,
      cal: 'wd5',
      wbs: `WBS-${(i % 6) + 1}`,
    });
  }
  return {
    name: 'Synthetic Bridge Benchmark',
    defaultCal: 'wd5',
    horizon: 2000,
    calendars: { wd5: cal },
    resources,
    activities,
    envelope: { source: 'synthetic-clean-room', rev: 1 },
    risk: { seed: 2026, iterations: 100 },
  };
}

function makePlainProjectForRust(p) {
  return {
    name: p.name,
    defaultCal: p.defaultCal,
    horizon: p.horizon,
    calendars: {
      wd5: {
        id: 'wd5',
        name: 'Standard 5d',
        week: [1, 1, 1, 1, 1, 0, 0],
        exceptions: [],
        workExceptions: [],
      },
    },
    resources: structuredClone(p.resources),
    activities: structuredClone(p.activities),
    envelope: structuredClone(p.envelope),
    risk: structuredClone(p.risk),
  };
}

function buildMixedOperations(nActs) {
  const ops = [];
  // 700 activity.set ops
  for (let i = 0; i < 700; i++) {
    const aid = `A${String((i % nActs) + 1).padStart(4, '0')}`;
    ops.push({
      op: 'activity.set',
      params: { activity: aid, dur: 3 + (i % 9), notes: `rev-${i}` },
      meta: `m-${i}`,
    });
  }
  // 150 udf.set + code.set + notebook.set ops
  for (let i = 0; i < 50; i++) {
    const aid = `A${String(i + 1).padStart(4, '0')}`;
    ops.push({ op: 'udf.set', params: { scope: 'activity', targetId: aid, field: 'zone', value: `Z${i % 4}` } });
    ops.push({ op: 'code.set', params: { scope: 'activity', targetId: aid, codeType: 'DISC', value: `D${i % 3}` } });
    ops.push({ op: 'notebook.set', params: { activity: aid, topic: 'scope', text: `note-${i}` } });
  }
  // 100 activity.add ops
  for (let i = 0; i < 100; i++) {
    const newId = `N${String(i + 1).padStart(4, '0')}`;
    const predId = `A${String(i + 1).padStart(4, '0')}`;
    ops.push({
      op: 'activity.add',
      params: { id: newId, name: `Added Task ${i + 1}`, dur: 4, preds: [{ id: predId, type: 'FS', lag: 0 }], req: { R1: 1 }, wbs: 'WBS-1' },
    });
  }
  // 60 dictionary & register ops (wbs, resource, expense, risk, account, calendar)
  for (let i = 0; i < 15; i++) {
    ops.push({ op: 'wbs.add', params: { id: `WN-${i}`, name: `New WBS ${i}` } });
    ops.push({ op: 'resource.add', params: { id: `RN-${i}`, name: `Extra Crew ${i}`, cap: 4, costPerUnit: 550 } });
    ops.push({ op: 'expense.add', params: { id: `EXP-${i}`, activity: `A${String(i + 1).padStart(4, '0')}`, name: `Mat ${i}`, budgetCost: 1200 + i * 100 } });
    ops.push({ op: 'account.add', params: { id: `ACC-${i}`, name: `Account ${i}` } });
  }
  // Total: 700 + 150 + 100 + 60 = 1,010 ops
  return ops;
}

const rust = new RustBridgeClient(bridgeBin);
const rows = [];

try {
  const pong = await rust.send({ cmd: 'ping' });
  assert(pong.ok === true && pong.version === '1.8.0', 'ping handshake');

  // =========================================================================
  // 1. Catalog & Schema Validation (all registered solv.* tools + registry.json)
  // =========================================================================
  const bridge = solvBridge({ ws: { root: '/tmp/solv-parity-ws' } });
  const jsManifest = bridge.manifest();
  const toolDefs = bridge.list({ write: true }).map(d => {
    const t = bridge.tool(d.name);
    return {
      name: t.name,
      since: t.since,
      title: t.title,
      description: t.description,
      annotations: t.annotations || {},
      input: t.input,
      output: t.output,
    };
  });
  const registryDoc = JSON.parse(readFileSync(join(repoRoot, 'server', 'bridge', 'registry.json'), 'utf8'));

  const embedded = await rust.send({ cmd: 'catalog_manifest' });
  assert(
    embedded.ok === true &&
      embedded.toolCount === 160 &&
      embedded.manifest.bridgeVersion === '1.8.0' &&
      embedded.manifest.tools.some(t => t.name === 'solv.schedule.solve_auto' && t.since === '1.8.0'),
    'rust catalog_manifest embeds bridge.manifest.json 1.8.0 (160 tools incl. solv.schedule.solve_auto)',
  );

  const loaded = await rust.send({ cmd: 'catalog_load', tools: toolDefs, registry: registryDoc });
  assert(loaded.ok === true, 'rust catalog_load ok');
  assert(
    jsManifest.bridgeVersion === '1.8.0' && loaded.toolCount === 160 && loaded.toolCount === jsManifest.tools.length,
    `tool count matches 1.8.0 160-tool catalog (${loaded.toolCount} vs ${jsManifest.tools.length})`,
  );
  assert(
    loaded.committedMatch === true && Array.isArray(loaded.committedDrift) && loaded.committedDrift.length === 0,
    'loaded live JS catalog has zero drift against embedded bridge.manifest.json 1.8.0',
  );
  assert(loaded.registry && loaded.registry.ok === true, 'registry.json validates cleanly in Rust');

  let hashMismatches = 0;
  for (let i = 0; i < jsManifest.tools.length; i++) {
    const jm = jsManifest.tools[i];
    const rm = loaded.manifest.tools[i];
    if (!rm || rm.name !== jm.name || rm.since !== jm.since || rm.hash !== jm.hash) {
      hashMismatches++;
    }
  }
  assert(hashMismatches === 0, `all ${jsManifest.tools.length} tool schema hashes match bit-for-bit (mismatches=${hashMismatches})`);

  // Build validation calls covering every registered tool (valid + invalid)
  const sampleCalls = toolDefs.map(t => {
    const req = (t.input && t.input.required) || [];
    const props = (t.input && t.input.properties) || {};
    const args = {};
    for (const k of req) {
      const ps = props[k] || {};
      if (k === 'project') args[k] = 'p-12345678';
      else if (k === 'set') args[k] = 's-12345678';
      else if (ps.enum) args[k] = ps.enum[0];
      else if (ps.format === 'date') args[k] = '2026-01-15';
      else if (ps.type === 'integer' || ps.type === 'number') args[k] = ps.minimum ?? 1;
      else if (ps.type === 'boolean') args[k] = true;
      else if (ps.type === 'array') args[k] = [];
      else if (ps.type === 'object') args[k] = {};
      else args[k] = 'A001';
    }
    return { tool: t.name, args };
  });
  // Add explicit 1.8.0 solve_auto / plan.solve + invalid-input edge cases
  sampleCalls.push(
    { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678', engine: 'rcpsp-rl', schedules: 600, seed: 12, limit: 5 } },
    { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678', engine: 'invalid-engine' } },
    { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678', schedules: 0 } },
    { tool: 'solv.plan.solve', args: { plan: { tasks: [{ id: 'A', duration: 2 }] }, options: { engine: 'auto', schedules: 400, seed: 12 } } },
    { tool: 'solv.plan.solve', args: { plan: { tasks: [{ id: 'A', duration: 2 }] }, options: { engine: 'unknown' } } },
    { tool: 'solv.activity.set', args: { project: 'bad-id', activity: 'A001' } },
    { tool: 'solv.activity.add', args: { project: 'p-12345678', id: 'A1', name: 'X', extraField: 99 } },
    { tool: 'solv.catalog.search', args: { status: 'invalid_status' } },
  );

  const runJsCatalogBatch = () => {
    const out = [];
    for (const c of sampleCalls) {
      const t = bridge.tool(c.tool);
      try {
        const v = validate(t.input, c.args);
        out.push({ ok: true, value: v });
      } catch (e) {
        out.push({ ok: false, code: e instanceof BridgeError ? e.code : 'invalid_input' });
      }
    }
    return out;
  };

  // Warmup
  runJsCatalogBatch();
  await rust.send({ cmd: 'catalog_validate_batch', calls: sampleCalls, bench_iters: 5 });

  const CAT_ITERS = 30;
  const tJsCat0 = performance.now();
  let jsCatOut = null;
  for (let i = 0; i < CAT_ITERS; i++) jsCatOut = runJsCatalogBatch();
  const jsCatMs = (performance.now() - tJsCat0) / CAT_ITERS;

  const rustCatRes = await rust.send({ cmd: 'catalog_validate_batch', calls: sampleCalls, bench_iters: CAT_ITERS });
  const rustCatMs = rustCatRes.benchMs / CAT_ITERS;
  assert(rustCatRes.ok === true && rustCatRes.results.length === jsCatOut.length, 'catalog batch count matches');

  let catParityFails = 0;
  for (let i = 0; i < jsCatOut.length; i++) {
    const j = jsCatOut[i];
    const r = rustCatRes.results[i];
    if (j.ok !== r.ok) catParityFails++;
    else if (!j.ok && j.code !== r.code) catParityFails++;
  }
  assert(catParityFails === 0, `catalog schema validation parity across ${sampleCalls.length} calls (fails=${catParityFails})`);
  assert(rustCatMs <= jsCatMs, `catalog validation Rust (${rustCatMs.toFixed(3)}ms) <= JS (${jsCatMs.toFixed(3)}ms)`);
  rows.push({
    op: 'Catalog & schema validation',
    workload: `${toolDefs.length} tools (${sampleCalls.length} calls)`,
    jsMs: jsCatMs,
    rustMs: rustCatMs,
    parity: catParityFails === 0 && hashMismatches === 0 ? '100% PASS' : 'FAIL',
  });

  // =========================================================================
  // 2. 1,000+ Activity Batch Entity & Dictionary CRUD (crud_entities / crud_dicts)
  // =========================================================================
  const baseProj = makeCleanRoomProject(1000);
  const baseRec = { name: baseProj.name, format: 'slv', startDate: '2026-01-05' };
  const rustBaseProj = makePlainProjectForRust(baseProj);
  const ops = buildMixedOperations(1000);

  const runJsCrudDirect = () => {
    const p = reviveProject(E, serializeProject(baseProj));
    const rec = structuredClone(baseRec);
    const diffs = [];
    for (let i = 0; i < ops.length; i++) {
      const entry = ops[i];
      const res = P6_CRUD_OPERATIONS[entry.op](p, rec, entry.params);
      diffs.push({ index: i, op: entry.op, target: res.target, summary: res.summary });
    }
    return { diffs, activities: p.activities.length, resources: p.resources.length, expenses: p.ext.expenses.length };
  };

  // Warmup
  const jsCrudWarm = runJsCrudDirect();
  await rust.send({
    cmd: 'crud_batch',
    project: rustBaseProj,
    rec: baseRec,
    request: { project: 'p-12345678', format: 'auto', operations: ops, dryRun: false, recalculate: false },
    validate_schema: false,
    bench_iters: 2,
  });

  const CRUD_ITERS = 5;
  const tJsCrud0 = performance.now();
  let jsCrudOut = null;
  for (let i = 0; i < CRUD_ITERS; i++) jsCrudOut = runJsCrudDirect();
  const jsCrudMs = (performance.now() - tJsCrud0) / CRUD_ITERS;

  const rustCrudRes = await rust.send({
    cmd: 'crud_batch',
    project: rustBaseProj,
    rec: baseRec,
    request: { project: 'p-12345678', format: 'auto', operations: ops, dryRun: false, recalculate: false },
    validate_schema: false,
    return_project: true,
    bench_iters: CRUD_ITERS,
  });
  const rustCrudMs = rustCrudRes.benchMs / CRUD_ITERS;

  let crudMismatches = 0;
  if (!rustCrudRes.ok || rustCrudRes.response.diffs.length !== jsCrudOut.diffs.length) {
    crudMismatches++;
  } else {
    for (let i = 0; i < jsCrudOut.diffs.length; i++) {
      const jd = jsCrudOut.diffs[i];
      const rd = rustCrudRes.response.diffs[i];
      if (jd.op !== rd.op || jd.target !== rd.target || jd.summary !== rd.summary) {
        crudMismatches++;
        if (crudMismatches <= 3) console.error('CRUD diff mismatch at', i, jd, rd);
      }
    }
    if (rustCrudRes.project.activities.length !== jsCrudOut.activities) crudMismatches++;
    if (rustCrudRes.project.resources.length !== jsCrudOut.resources) crudMismatches++;
    if (rustCrudRes.project.ext.expenses.length !== jsCrudOut.expenses) crudMismatches++;
  }
  assert(crudMismatches === 0, `CRUD batch 1,010 ops exact parity (mismatches=${crudMismatches})`);
  assert(rustCrudMs <= jsCrudMs, `CRUD batch Rust (${rustCrudMs.toFixed(3)}ms) <= JS (${jsCrudMs.toFixed(3)}ms)`);
  rows.push({
    op: 'Entity & dict CRUD batch',
    workload: `1,000 acts / ${ops.length} ops`,
    jsMs: jsCrudMs,
    rustMs: rustCrudMs,
    parity: crudMismatches === 0 ? '100% PASS' : 'FAIL',
  });

  // =========================================================================
  // 3. changesApply Transaction Plan + Apply (1,010 ops with schema validation + rollback)
  // =========================================================================
  const serializedBase = serializeProject(baseProj);
  const memStore = new Map();
  const fakeWs = {
    load: id => memStore.get(id),
    save: (id, rec) => { memStore.set(id, rec); return id; },
  };
  const resetFakeWs = () => {
    memStore.set('p-12345678', { ...structuredClone(baseRec), project: serializedBase });
  };

  // Warmup
  resetFakeWs();
  applyChangesetBatch(fakeWs, { project: 'p-12345678', format: 'auto', operations: ops, dryRun: false, recalculate: false, note: 'bench' });

  const TX_ITERS = 5;
  const tJsTx0 = performance.now();
  let jsTxOut = null;
  for (let i = 0; i < TX_ITERS; i++) {
    resetFakeWs();
    jsTxOut = applyChangesetBatch(fakeWs, { project: 'p-12345678', format: 'auto', operations: ops, dryRun: false, recalculate: false, note: 'bench' });
  }
  const jsTxMs = (performance.now() - tJsTx0) / TX_ITERS;

  const rustTxRes = await rust.send({
    cmd: 'crud_batch',
    project: rustBaseProj,
    rec: baseRec,
    request: { project: 'p-12345678', format: 'auto', operations: ops, dryRun: false, recalculate: false, note: 'bench' },
    validate_schema: true,
    bench_iters: TX_ITERS,
  });
  const rustTxMs = rustTxRes.benchMs / TX_ITERS;

  let txMismatches = 0;
  if (!rustTxRes.ok) txMismatches++;
  else {
    const r = rustTxRes.response;
    if (r.schema !== jsTxOut.schema || r.format !== jsTxOut.format) txMismatches++;
    if (r.operationCount !== jsTxOut.operationCount) txMismatches++;
    if (r.envelopePreserved !== jsTxOut.envelopePreserved) txMismatches++;
    if (r.committed !== jsTxOut.committed || r.dryRun !== jsTxOut.dryRun) txMismatches++;
    for (let i = 0; i < jsTxOut.diffs.length; i++) {
      if (jsTxOut.diffs[i].target !== r.diffs[i].target || jsTxOut.diffs[i].summary !== r.diffs[i].summary) {
        txMismatches++;
      }
    }
  }
  // Rollback parity test
  const badOps = [...ops.slice(0, 5), { op: 'activity.set', params: { activity: 'MISSING_ACT', dur: 3 } }];
  let jsRollbackCode = null;
  resetFakeWs();
  try {
    applyChangesetBatch(fakeWs, { project: 'p-12345678', operations: badOps, recalculate: false });
  } catch (e) {
    jsRollbackCode = e.code;
  }
  const rustRollback = await rust.send({
    cmd: 'crud_batch',
    project: rustBaseProj,
    rec: baseRec,
    request: { project: 'p-12345678', operations: badOps, recalculate: false },
    validate_schema: true,
  });
  assert(rustRollback.ok === false && rustRollback.code === jsRollbackCode, `rollback parity (${rustRollback.code} vs ${jsRollbackCode})`);
  assert(txMismatches === 0, `changesApply 1,010 ops exact parity (mismatches=${txMismatches})`);
  assert(rustTxMs <= jsTxMs, `changesApply Rust (${rustTxMs.toFixed(3)}ms) <= JS (${jsTxMs.toFixed(3)}ms)`);
  rows.push({
    op: 'changesApply tx plan + apply',
    workload: `1,000 acts / ${ops.length} ops`,
    jsMs: jsTxMs,
    rustMs: rustTxMs,
    parity: txMismatches === 0 && rustRollback.code === jsRollbackCode ? '100% PASS' : 'FAIL',
  });

  // =========================================================================
  // 4. Scenario Diff & Comparison (1,000 activities x 8 scenarios)
  // =========================================================================
  const scenList = [];
  for (let s = 0; s < 8; s++) {
    const sp = structuredClone(rustBaseProj);
    for (let i = 0; i < sp.activities.length; i++) {
      if ((i + s) % 10 === 0) sp.activities[i].dur += (s % 4) + 1;
      if ((i + s) % 25 === 0) sp.activities[i].wbs = `WBS-ALT-${s}`;
    }
    if (s % 2 === 1) {
      sp.activities.push({ id: `SCEN_ADD_${s}`, name: `Added ${s}`, dur: 5, preds: [], req: { R1: 2 }, cal: 'wd5', wbs: 'WBS-1' });
    }
    if (s >= 4) {
      sp.activities.splice(10 + s, 1);
    }
    scenList.push({
      name: `Scenario ${s + 1}`,
      makespan: 320 + (s % 5) * 7 - (s >= 4 ? 12 : 0),
      ld_exposure: s * 1500,
      project: sp,
    });
  }

  const jsCostOf = p => {
    const rate = new Map((p.resources || []).map(r => [r.id, +r.rate || 0]));
    let c = 0;
    for (const x of p.activities) {
      for (const [r, q] of Object.entries(x.req || {})) c += (x.dur || 0) * q * (rate.get(r) || 0);
    }
    return Math.round(c);
  };

  const runJsScenarioCompare = () => {
    const baseMap = new Map(rustBaseProj.activities.map(a => [a.id, a]));
    const refMs = scenList[0].makespan;
    let refCost = 0;
    const diffRows = scenList.map((sc, idx) => {
      const spread = jsCostOf(sc.project);
      const total = spread + sc.ld_exposure;
      if (idx === 0) refCost = total;
      const seen = new Set();
      let added = 0, modified = 0, removed = 0;
      for (const a of sc.project.activities) {
        seen.add(a.id);
        const b = baseMap.get(a.id);
        if (!b) added++;
        else if (
          b.dur !== a.dur ||
          b.name !== a.name ||
          b.wbs !== a.wbs ||
          b.cal !== a.cal ||
          JSON.stringify(b.req) !== JSON.stringify(a.req) ||
          JSON.stringify(b.preds) !== JSON.stringify(a.preds)
        ) modified++;
      }
      for (const b of rustBaseProj.activities) if (!seen.has(b.id)) removed++;
      return {
        name: sc.name,
        makespan: sc.makespan,
        delta_days: sc.makespan - refMs,
        spread_cost: spread,
        total_cost: total,
        cost_delta: total - refCost,
        added_count: added,
        removed_count: removed,
        modified_count: modified,
      };
    });
    const byP = new Map(scenList.map((s, i) => [s.project, diffRows[i]]));
    const ranking = rankScenarios(
      scenList.map(s => ({ name: s.name, project: s.project })),
      p => ({ makespan: byP.get(p).makespan }),
      p => byP.get(p).total_cost,
      { finish: 1, cost: 1 },
    ).map(x => ({
      rank: x.rank,
      name: x.name,
      makespan: x.finish,
      deltaDays: x.delta,
      totalCost: x.cost,
      costDelta: x.costDelta,
      score: Math.round(x.score * 1000) / 1000,
      best: x.best,
    }));
    return { rows: diffRows, ranking };
  };

  // Warmup
  runJsScenarioCompare();
  await rust.send({ cmd: 'scenario_compare', base: rustBaseProj, scenarios: scenList, weights: { finish: 1, cost: 1 }, bench_iters: 2 });

  const SCEN_ITERS = 10;
  const tJsScen0 = performance.now();
  let jsScenOut = null;
  for (let i = 0; i < SCEN_ITERS; i++) jsScenOut = runJsScenarioCompare();
  const jsScenMs = (performance.now() - tJsScen0) / SCEN_ITERS;

  const rustScenRes = await rust.send({
    cmd: 'scenario_compare',
    base: rustBaseProj,
    scenarios: scenList,
    weights: { finish: 1, cost: 1 },
    bench_iters: SCEN_ITERS,
  });
  const rustScenMs = rustScenRes.benchMs / SCEN_ITERS;

  let scenMismatches = 0;
  if (!rustScenRes.ok) scenMismatches++;
  else {
    const rr = rustScenRes.result;
    for (let i = 0; i < jsScenOut.rows.length; i++) {
      const j = jsScenOut.rows[i];
      const r = rr.rows[i];
      if (
        j.spread_cost !== r.spread_cost ||
        j.total_cost !== r.total_cost ||
        j.delta_days !== r.delta_days ||
        j.added_count !== r.added_count ||
        j.removed_count !== r.removed_count ||
        j.modified_count !== r.modified_count
      ) scenMismatches++;
    }
    for (let i = 0; i < jsScenOut.ranking.length; i++) {
      const j = jsScenOut.ranking[i];
      const r = rr.ranking[i];
      if (j.rank !== r.rank || j.name !== r.name || j.score !== r.score || j.best !== r.best) {
        scenMismatches++;
      }
    }
  }
  assert(scenMismatches === 0, `scenario diff & ranking parity on 1,000 acts x 8 scenarios (mismatches=${scenMismatches})`);
  assert(rustScenMs <= jsScenMs, `scenario compare Rust (${rustScenMs.toFixed(3)}ms) <= JS (${jsScenMs.toFixed(3)}ms)`);
  rows.push({
    op: 'Scenario diff & ranking',
    workload: '1,000 acts x 8 scenarios',
    jsMs: jsScenMs,
    rustMs: rustScenMs,
    parity: scenMismatches === 0 ? '100% PASS' : 'FAIL',
  });

  // =========================================================================
  // 5. ConfirmStore & SLV1 Envelope Container Parity
  // =========================================================================
  const jsStore = createConfirmStore({ now: () => 500000, random: () => 'tok-parity-01' });
  const jsPlan = jsStore.issue('solv.activity.delete', { project: 'p-12345678', activity: 'A0001' });
  const rIssue = await rust.send({
    cmd: 'confirm_issue',
    tool: 'solv.activity.delete',
    args: { project: 'p-12345678', activity: 'A0001' },
    nowMs: 500000,
    token: 'tok-parity-01',
  });
  assert(rIssue.ok && rIssue.plan.confirm_token === jsPlan.confirm_token && rIssue.plan.note === jsPlan.note, 'confirm_issue exact parity');
  const rConsumeOk = await rust.send({
    cmd: 'confirm_consume',
    token: 'tok-parity-01',
    tool: 'solv.activity.delete',
    args: { activity: 'A0001', project: 'p-12345678' },
    nowMs: 501000,
  });
  assert(rConsumeOk.ok && rConsumeOk.refusal === null, 'confirm_consume valid token succeeds');
  const rConsumeReplay = await rust.send({
    cmd: 'confirm_consume',
    token: 'tok-parity-01',
    tool: 'solvarium',
    args: {},
    nowMs: 501000,
  });
  assert(rConsumeReplay.ok && typeof rConsumeReplay.refusal === 'string', 'confirm_consume replay refused');

  const jsEnv = encodeSlvContainer(baseProj, baseRec);
  const jsDec = decodeSlvContainer(E, jsEnv.bytes);
  const rEnv = await rust.send({ cmd: 'envelope_roundtrip', project: rustBaseProj, rec: baseRec });
  assert(
    rEnv.ok &&
    rEnv.manifest.format === jsEnv.manifest.format &&
    rEnv.manifest.has_source_envelope === jsEnv.manifest.has_source_envelope &&
    jsDec.envelope !== null &&
    rEnv.hasEnvelope === true,
    'SLV1 envelope container round-trip parity',
  );

  // Print comparison table
  console.log('\n=== Solvarium Bridge: JS vs Rust Native Parity & Speed Gate ===');
  console.log('| Operation | Workload | JS (ms) | Rust Native (ms) | Speedup | Parity |');
  console.log('| --- | --- | ---: | ---: | ---: | --- |');
  for (const r of rows) {
    const speedup = r.rustMs > 0 ? (r.jsMs / r.rustMs).toFixed(2) + 'x' : 'inf';
    console.log(
      `| ${r.op} | ${r.workload} | ${r.jsMs.toFixed(3)} | ${r.rustMs.toFixed(3)} | ${speedup} | ${r.parity} |`,
    );
  }
  console.log(`\nChecks: ${checks - fails}/${checks} passed`);
} finally {
  await rust.close();
}

if (fails > 0) {
  process.exit(1);
}
