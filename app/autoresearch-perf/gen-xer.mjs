// Writes a synthetic P6 .xer of N activities (seeded, no client data) for the perf runs.
// Usage: node autoresearch-perf/gen-xer.mjs <out.xer> [n=2000] [seed=88]
import { writeFileSync } from 'node:fs';
import { synthProject } from '../scripts/synth-fixtures.mjs';
import { projectToXER } from '../src/io/xer.js';

const [out, n = '2000', seed = '88'] = process.argv.slice(2);
if (!out) { console.error('usage: gen-xer.mjs <out.xer> [n] [seed]'); process.exit(2); }
const p = synthProject(Number(seed), Number(n));
const xer = projectToXER(p);
writeFileSync(out, typeof xer === 'string' ? xer : xer.text || String(xer));
console.log('wrote', out, p.activities.length, 'activities');
