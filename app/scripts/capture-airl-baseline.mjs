// Step 0 of the engine-options track: freeze what AIRL levelling returns TODAY (plain E.airl, four priority rules) on the PSPLIB j30 / j60 / j120
// instances and the repo fixtures. test-engine-options-clash.mjs then compares against the file.
//   node scripts/capture-airl-baseline.mjs             writes docs/references/airl-engine-baseline.json
// The instances are the ones in docs/references/psplib-manifest.json (the standard), each hash-checked, so a capture online (after
// `npm run psplib:sync -- --pull`) or offline (AIRL_PSPLIB_DIR or the repo copy) gives the same file. --resample draws a new seeded
// sample from AIRL_PSPLIB_DIR instead and records it in the manifest (Drive ids of new instances are added by hand, then psplib:sync --online).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { corpus, RULES, resultHash, MANIFEST, MANIFEST_PATH, readSm, smHash } from './engine-options-corpus.mjs';

const resample = process.argv.includes('--resample');
const keys = Object.keys(MANIFEST.items);
if (!resample && !keys.length) { console.error('no manifest instances: run with --resample on a machine with AIRL_PSPLIB_DIR'); process.exit(1); }
const items = resample ? corpus() : corpus({ keys });
const missing = resample ? [] : keys.filter(k => !items.some(i => i.key === k));
if (missing.length) { console.error('missing from every source: ' + missing.join(', ') + ' (npm run psplib:sync -- --pull)'); process.exit(1); }
const out = { note: 'AIRL levelled makespan + hash(id:S:F) per instance and rule, captured from E.airl(project, E.makeOrder(project, rule)) before the F18 / F57 option code. Do not edit by hand.', rules: RULES, n: 0, items: {} };
const t0 = Date.now();
for (const { key, project } of items) {
  const row = {};
  for (const rule of RULES) {
    const res = E.airl(project, E.makeOrder(project, rule));
    row[rule] = res.ok ? [res.makespan, resultHash(project, res)] : null;
  }
  out.items[key] = row; out.n++;
}
const path = fileURLToPath(new URL('../../docs/references/airl-engine-baseline.json', import.meta.url));
writeFileSync(path, JSON.stringify(out) + '\n');
if (resample) {
  const psp = items.filter(i => i.group !== 'fixture').map(i => i.key);
  const was = MANIFEST.items; MANIFEST.items = {}; // the new sample sets the standard, so it is not checked against the old one
  MANIFEST.items = Object.fromEntries(psp.map(k => [k, { sha256: smHash(readSm(k).text), drive: was[k]?.drive || null }]));
  writeFileSync(MANIFEST_PATH, JSON.stringify(MANIFEST, null, 1) + '\n');
}
const from = {}; for (const i of items) from[i.source || 'fixture'] = (from[i.source || 'fixture'] || 0) + 1;
console.log('captured', out.n, 'instances x', RULES.length, 'rules in', Date.now() - t0, 'ms ->', path, JSON.stringify(from));
