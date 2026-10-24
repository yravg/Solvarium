// PLG-062: WebAssembly engine rules with fuel metering. The Rust priority.rule (engine-rs/crates/solvarium-rule-priority, built to
// scripts/plg-fixtures/rule-priority.wasm) equals its JS twin RULES.workFirst on j30: the same keys, the same order, the same airl finish
// (43 or more). The host (plugins/wasmRule.js) refuses imports, a start function and unknown opcodes, adds a fuel counter on every function
// entry and loop, and stops an endless rule at the same point on every run. Through the engine-rule worker (engineRuleCore.js, the node
// stand-in lib-rule-worker.mjs) a .wasm rule of an installed extension runs like a JS one (rulesOf, scan, manifest).
// Rebuild the fixture after a change to the crate:
//   cargo build --manifest-path engine-rs/Cargo.toml -p solvarium-rule-priority --release --target wasm32-unknown-unknown
//   cp engine-rs/target/wasm32-unknown-unknown/release/solvarium_rule_priority.wasm app/scripts/plg-fixtures/rule-priority.wasm
// Usage: npm run test:plg-wasm-rule
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as P from '../src/plugins/rulePoints.js';
import { instrument, runWasmRule, wasmHash } from '../src/plugins/wasmRule.js';
import { runRuleOr } from '../src/plugins/engineHost.js';
import { rulesOf } from '../src/plugins/engineRules.js';
import { scanPackage } from '../src/plugins/scan.js';
import { validateManifest } from '../src/plugins/manifest.js';
import { RULES } from './lib-plg-rules.mjs';
import { nodeRuleWorker } from './lib-rule-worker.mjs';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' | ' + JSON.stringify(extra))); if (c) passed++; else fails++; };
const WASM = new Uint8Array(readFileSync(new URL('./plg-fixtures/rule-priority.wasm', import.meta.url)));

// ---- a tiny assembler for hand-made guest modules (the refusals and the endless loop)
const leb = (n) => { const o = []; do { let c = n & 0x7f; n >>>= 7; if (n) c |= 0x80; o.push(c); } while (n); return o; };
const str = (s) => [...leb(s.length), ...Buffer.from(s)];
const vec = (xs) => [...leb(xs.length), ...xs.flat()];
const sec = (id, body) => [id, ...leb(body.length), ...body];
const I32 = 0x7f, F64 = 0x7c;
function guest({ run = [0x41, 0x00], extra = [], imports = null, mem = null } = {}) {
  const types = [[0x60, ...vec([I32]), 0x00], [0x60, ...vec([I32, F64, F64, F64, F64]), 0x01, I32], [0x60, 0x00, 0x01, I32], [0x60, ...vec([I32]), 0x01, F64]];
  const names = ['rule_reset', 'rule_set', 'rule_run', 'rule_key'];
  const bodies = [[0x0b], [0x41, 0x00, 0x0b], [...run, 0x0b], [0x44, 0, 0, 0, 0, 0, 0, 0, 0, 0x0b]].map(b => [...leb(b.length + 1), 0x00, ...b]);
  return new Uint8Array([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, vec(types)), ...(imports ? sec(2, imports) : []), ...sec(3, vec([[0], [1], [2], [3]])), ...(mem ? sec(5, vec([mem])) : []),
    ...sec(7, vec(names.map((n, i) => [...str(n), 0x00, i]))), ...extra, ...sec(10, vec(bodies))]);
}
const LOOP = [0x03, 0x40, 0x0c, 0x00, 0x0b, 0x41, 0x00]; // loop { br 0 } ; i32.const 0

try {
  console.log('the Rust rule equals its JS twin on j30');
  const p = E.buildJ30(), input = JSON.parse(JSON.stringify(P.scheduleInput(p, E.solveCPM(p))));
  const js = new Function('input', 'ctx', '"use strict";\n' + RULES.workFirst)(input, {});
  const rs = runWasmRule(WASM, input);
  ok(P.checkOutput('priority.rule', rs, input) === '', 'the wasm output passes the priority.rule check');
  ok(input.activities.every(a => rs.keys[a.id] === js.keys[a.id] + 0), 'every key equals the JS rule (' + input.activities.length + ' activities)');
  const oRs = P.orderOf(input, rs), oJs = P.orderOf(input, js);
  ok(oRs.join() === oJs.join(), 'the same order');
  const ms = E.airl(p, oRs).makespan;
  ok(ms === E.airl(p, oJs).makespan && ms >= 43, 'the same airl finish, never below the j30 optimum 43: ' + ms);
  for (const [label, build] of [['construction', E.buildConstruction], ['j120', E.buildJ120]]) {
    const q = build(), inp = JSON.parse(JSON.stringify(P.scheduleInput(q, E.solveCPM(q))));
    const j = new Function('input', 'ctx', '"use strict";\n' + RULES.workFirst)(inp, {});
    ok(P.orderOf(inp, runWasmRule(WASM, inp)).join() === P.orderOf(inp, j).join(), label + ': the same order');
  }

  console.log('the host refuses what a rule may not do');
  ok(!instrument(new Uint8Array([1, 2, 3])).ok, 'not a WebAssembly module');
  const imp = guest({ imports: vec([[...str('env'), ...str('now'), 0x00, 0x02]]) });
  ok(/may not import/.test(instrument(imp).error), 'an import of any kind', instrument(imp).error);
  ok(/start function/.test(instrument(guest({ extra: sec(8, leb(0)) })).error), 'a start function');
  ok(/opcode 0xfd/.test(instrument(guest({ run: [0xfd, 0x0c, ...new Array(16).fill(0), 0x1a, 0x41, 0x00] })).error), 'an opcode outside the accepted set (SIMD)');
  const refill = guest({ run: [0x03, 0x40, 0x42, 0xc0, 0x84, 0x3d, 0x24, 0x00, 0x0c, 0x00, 0x0b, 0x41, 0x00] }); // loop { global.set 0 (no globals) ; br 0 }
  ok(!WebAssembly.validate(refill) && /not a valid WebAssembly/.test(instrument(refill).error), 'a module that writes the future __fuel global is refused before metering', instrument(refill).error);
  ok(/memory pages/.test(instrument(guest({ mem: [0x00, ...leb(65536)] })).error) && /memory pages/.test(instrument(guest({ mem: [0x01, 0x01, ...leb(1000)] })).error), 'memory above 256 pages is refused');
  const memMax = (m) => { const i = instrument(guest({ mem: m })); return i.ok && !!new WebAssembly.Instance(new WebAssembly.Module(i.bytes), {}); };
  ok(memMax([0x01, 0x01, 0x10]) && memMax([0x00, 0x01]), 'memory with a maximum of 16 pages, or with no maximum, passes');
  const g = instrument(guest({ mem: [0x00, 0x01], run: [0x41, 0x80, 0x02, 0x40, 0x00] })); // memory.grow 256 -> 1 + 256 > the cap
  const gi = new WebAssembly.Instance(new WebAssembly.Module(g.bytes), {}).exports; gi.__fuel.value = 100n;
  ok(g.ok && gi.rule_run() === -1, 'a memory without a maximum gets the 256-page cap: growing past it fails');
  ok(instrument(WASM).ok && WebAssembly.Module.exports(new WebAssembly.Module(instrument(WASM).bytes)).some(e => e.name === '__fuel' && e.kind === 'global'), 'the Rust module passes; the metered copy exports the __fuel global');
  ok(WebAssembly.Module.imports(new WebAssembly.Module(WASM)).length === 0, 'the Rust module imports nothing');

  console.log('fuel');
  const endless = guest({ run: LOOP });
  let e1 = '', e2 = '';
  try { runWasmRule(endless, input, { fuel: 10000 }); } catch (e) { e1 = e.message; }
  try { runWasmRule(endless, input, { fuel: 10000 }); } catch (e) { e2 = e.message; }
  ok(/ran out of fuel \(10000\)/.test(e1) && e1 === e2, 'an endless loop stops when its fuel is spent, the same way twice', e1);
  let tight = ''; try { runWasmRule(WASM, input, { fuel: 50 }); } catch (e) { tight = e.message; }
  ok(/ran out of fuel/.test(tight), 'the Rust rule with 50 units of fuel runs out too');
  ok(runWasmRule(WASM, input).keys[input.activities[1].id] === rs.keys[input.activities[1].id], 'with the default fuel it finishes');

  console.log('through the engine-rule worker');
  const rule = { key: 'acme.rust', id: 'work-first', version: '1.0.0', point: 'priority.rule', code: '', wasm: WASM };
  const w = await runRuleOr(rule, input, null, { spawn: nodeRuleWorker });
  ok(!w.fallback && P.orderOf(input, w.output).join() === oJs.join(), 'runRuleOr runs the .wasm rule in the worker: the JS order');
  const loop = await runRuleOr({ ...rule, wasm: endless }, input, () => ({ order: [] }), { spawn: nodeRuleWorker, fuel: 5000 });
  ok(loop.fallback && /ran out of fuel/.test(loop.error), 'an endless .wasm rule falls back with "ran out of fuel"', loop.error);
  const pending = await runRuleOr({ ...rule, wasm: endless }, input, null, { spawn: nodeRuleWorker, budgetMs: 300, fuel: 1e15 });
  ok(pending.fallback && pending.status === 'timeout', 'with fuel beyond the time budget the budget still stops it');

  console.log('as an installed extension');
  const manifest = { key: 'acme.rust', name: 'Acme Rust rules', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: [],
    engine: [{ id: 'work-first', name: 'Work content first (Rust)', point: 'priority.rule', file: 'rules/work-first.wasm' }] };
  ok(validateManifest(manifest, { files: { 'rules/work-first.wasm': WASM } }).ok, 'a manifest with a .wasm priority.rule is valid');
  ok(validateManifest({ ...manifest, engine: [{ ...manifest.engine[0], point: 'check.pack' }] }, { files: { 'rules/work-first.wasm': WASM } }).errors.some(x => /priority\.rule only/.test(x)), 'a .wasm file on another point is refused');
  const listed = rulesOf([{ enabled: true, key: 'acme.rust', version: '1.0.0', manifest, files: { 'rules/work-first.wasm': WASM } }]);
  ok(listed.length === 1 && listed[0].wasm.length === WASM.length && listed[0].hash === wasmHash(WASM) && listed[0].code === '', 'rulesOf keeps the bytes and hashes them (#' + wasmHash(WASM) + ')');
  ok(scanPackage(manifest, { 'rules/work-first.wasm': WASM }).ok, 'the static scan reads the .wasm as a module, not as text, and passes it');
  const sc = scanPackage(manifest, { 'rules/work-first.wasm': imp });
  ok(!sc.ok && /may not import/.test(sc.findings[0].rule), 'a .wasm with an import fails the scan before install');
} catch (e) { fails++; console.error(e); }

console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
