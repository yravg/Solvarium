// Step 0 of the engine-options track: freeze what AIRL levelling returns TODAY (plain E.airl, four priority rules) on the PSPLIB j30 / j120
// instances and the repo fixtures. Run it on a checkout WITHOUT the option code; test-engine-options-clash.mjs then compares against the file.
//   node scripts/capture-airl-baseline.mjs            writes docs/references/airl-engine-baseline.json
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { corpus, RULES, resultHash } from './engine-options-corpus.mjs';

const out = { note: 'AIRL levelled makespan + hash(id:S:F) per instance and rule, captured from E.airl(project, E.makeOrder(project, rule)) before the F18 / F57 option code. Do not edit by hand.', rules: RULES, n: 0, items: {} };
const t0 = Date.now();
for (const { key, project } of corpus()) {
  const row = {};
  for (const rule of RULES) {
    const res = E.airl(project, E.makeOrder(project, rule));
    row[rule] = res.ok ? [res.makespan, resultHash(project, res)] : null;
  }
  out.items[key] = row; out.n++;
}
const path = fileURLToPath(new URL('../../docs/references/airl-engine-baseline.json', import.meta.url));
writeFileSync(path, JSON.stringify(out) + '\n');
console.log('captured', out.n, 'instances x', RULES.length, 'rules in', Date.now() - t0, 'ms ->', path);
