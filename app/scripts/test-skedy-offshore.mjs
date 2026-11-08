// P3: replay the principal planner's workflow on every offshore scenario and ratchet the passes.
// Floors live in skedy-offshore.floors.json (passes per scenario per stage); below = FAIL, above = "raise floor".
// Pending turns (rule-parser misses) are expected and listed, not failures.
// Run: node scripts/test-skedy-offshore.mjs [--write-floors]
import fs from 'node:fs';
import { runScenario } from '../src/agent/workflow/scenarioRun.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';

const FLOORS = new URL('./skedy-offshore.floors.json', import.meta.url);
const floors = fs.existsSync(FLOORS) ? JSON.parse(fs.readFileSync(FLOORS, 'utf8')) : {};
const write = process.argv.includes('--write-floors');

let fail = 0;
const next = {};
const pendingAll = [];
console.log('scenario          ' + ['build', 'review', 'event', 'impact', 'recover', 'explore'].map(s => s.padEnd(9)).join('') + 'score');
for (const sc of OFFSHORE_SCENARIOS) {
  const r = await runScenario(sc, { today: '2026-11-02' });
  next[sc.id] = {};
  const cells = [];
  for (const st of r.stages) {
    next[sc.id][st.stage] = st.passes;
    const floor = floors[sc.id]?.[st.stage] ?? 0;
    const mark = st.passes < floor ? '!' : st.passes > floor ? '+' : ' ';
    if (st.passes < floor) { fail++; console.log(`FAIL  ${sc.id} ${st.stage}: ${st.passes} below floor ${floor}`); }
    else if (st.passes > floor && !write) console.log(`raise floor: ${sc.id} ${st.stage} ${floor} -> ${st.passes}`);
    cells.push((st.value + mark).padEnd(9));
  }
  console.log(sc.id.padEnd(18) + cells.join('') + r.score);
  for (const p of r.pending) pendingAll.push(`${sc.id} [${p.stage}] "${p.q}": ${p.why}`);
  for (const st of r.stages) console.log(`    ${st.stage}: ${st.detail}`);
}
console.log(`\npending (${pendingAll.length}):\n` + pendingAll.map(p => '  ' + p).join('\n'));

if (write) {
  // floors only rise
  for (const id of Object.keys(next)) for (const k of Object.keys(next[id])) next[id][k] = Math.max(next[id][k], floors[id]?.[k] ?? 0);
  fs.writeFileSync(FLOORS, JSON.stringify(next, null, 2) + '\n');
  console.log('floors written');
}
if (fail) { console.log(`\nFAILED ${fail} stage(s) below floor`); process.exit(1); }
console.log('\nskedy offshore workflow: no stage below its floor.');
