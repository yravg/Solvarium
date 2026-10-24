// PLG-062 golden: the JS sample priority.rule RULES.workFirst (lib-plg-rules.mjs) on j30, j120 and the construction demo, as the scalar
// rows the WebAssembly guest ABI hands over (wasmRule.js runWasmRule) and the keys the JS rule returns, in activity order.
// engine-rs/crates/solvarium-rule-priority/tests/rule_priority.rs must give the same keys.
import * as E from '../src/engine/engine.js';
import { scheduleInput } from '../src/plugins/rulePoints.js';
import { RULES } from './lib-plg-rules.mjs';

export function rulePriorityGolden() {
  const rule = new Function('input', 'ctx', '"use strict";\n' + RULES.workFirst);
  const cases = [];
  for (const [label, build] of [['j30', E.buildJ30], ['j120', E.buildJ120], ['construction', E.buildConstruction]]) {
    const p = build(), input = JSON.parse(JSON.stringify(scheduleInput(p, E.solveCPM(p))));
    const out = rule(input, {});
    const rows = input.activities.map(a => { let u = 0; for (const k in a.req) u += a.req[k]; return { dur: a.dur, es: a.ES ?? 0, ls: a.LS ?? 0, units: u }; });
    cases.push({ label, input: { rows }, output: { keys: input.activities.map(a => out.keys[a.id]) } });
  }
  return { cases };
}
