// T-DEMO-02 (DEMO-R-002/004): npm run demos:build -> demos/out/p6/<slot>.xer + demos/out/expected/<slot>.dates.json (demos/out/ is gitignored).
// --pin rewrites the tracked summary demos/expected/p6-sha256.json (SHA-256, activity count and Solvarium finish per project).
// Spider slots wait for owner step O1 (demos/lib/spidergen.mjs).
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadSpecs, specContext } from '../../demos/lib/p6gen.mjs';
import { buildSlot } from '../../demos/lib/solvcheck.mjs';
import { spiderStatus } from '../../demos/lib/spidergen.mjs';

const OUT = new URL('../../demos/out/', import.meta.url), PIN = new URL('../../demos/expected/p6-sha256.json', import.meta.url);
const specs = loadSpecs(), ctx = specContext(specs), pin = { card: 'T-DEMO-02', seed: 1, slots: {} };
mkdirSync(new URL('p6/', OUT), { recursive: true }); mkdirSync(new URL('expected/', OUT), { recursive: true });
for (const slot of Object.keys(specs.p6).sort()) {
  const b = buildSlot(specs.p6[slot], ctx);
  writeFileSync(new URL('p6/' + slot + '.xer', OUT), b.text);
  writeFileSync(new URL('expected/' + slot + '.dates.json', OUT), JSON.stringify(b.dates, null, 1) + '\n');
  pin.slots[slot] = b.summary;
  console.log(slot, b.summary.bytes + ' B', b.summary.activities + ' activities', b.summary.projects.length + ' project(s)', b.chk.errors.length ? 'IMPORT ERRORS ' + b.chk.errors.length : 'imports clean');
}
const sp = spiderStatus();
console.log('spider:', sp.ready ? 'template present' : 'SKIP ' + sp.reason);
if (process.argv.includes('--pin')) { mkdirSync(new URL('../../demos/expected/', import.meta.url), { recursive: true }); writeFileSync(PIN, JSON.stringify(pin, null, 1) + '\n'); console.log('pinned', PIN.pathname); }
