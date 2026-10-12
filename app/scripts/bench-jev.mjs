// Live benchmark of the Jev (TypeSafe System One) edit route on the construction demo. Needs the TypeSafe key: TYPESAFE_API_KEY, or the
// one saved on the Models tab (app/model-setup.local.json); SKIPs without one. Each case is a paraphrase the rules do NOT parse (checked
// here), with the one edit it must become or null. Scores: right (the expected edit), wrong (a confident edit that is not the expected one:
// the number to keep at 0), abstain (null: the chat model / rules answer next). Exits 1 on any wrong edit.
import * as E from '../src/engine/engine.js';
import { resolveEditIntent } from '../src/agent/agent.js';
import { providerFor } from '../src/agent/models.js';
import { askSystemOne } from '../src/agent/systemOne.js';
import { jevEdit } from '../src/agent/jevEdit.js';
import { loadSetup } from '../modelsetup.mjs';

const SUPER = ['A14', 'A15', 'A16', 'A17'], ENV = ['A18', 'A19', 'A20'], MEP = ['A21', 'A22', 'A23', 'A24', 'A25', 'A26', 'A27'];
const CASES = [
  { q: 'squeeze the steel and roof work by 20 percent', kind: 'multiply_duration', value: 0.8, ids: SUPER },
  { q: 'the cladding crews will be 30 percent slower than planned', kind: 'multiply_duration', value: 1.3, ids: ENV },
  { q: 'the fit-out trades can finish 10 percent quicker', kind: 'multiply_duration', value: 0.9, ids: MEP },
  { q: 'let the steel and roof work overrun by 2 weeks', kind: 'add_duration_days', value: 14, ids: SUPER },
  { q: 'the facade and glazing work needs another 4 days', kind: 'add_duration_days', value: 4, ids: ENV },
  { q: 'cut 3 days out of the fit-out trades', kind: 'add_duration_days', value: -3, ids: MEP },
  { q: 'the envelope people cannot begin for another 5 days', kind: 'delay_start', value: 5, ids: ENV },
  { q: 'steel and roof erection will start a week late', kind: 'delay_start', value: 7, ids: SUPER },
  { q: 'how long does the steel and roof work take', kind: null },
  { q: 'what is the weather like on site', kind: null },
  { q: 'make the trades faster', kind: null },
];

const key = process.env.TYPESAFE_API_KEY || loadSetup().providers.typesafe?.apiKey;
if (!key) { console.log('SKIP  bench-jev: no TypeSafe key (TYPESAFE_API_KEY or the Models tab)'); process.exit(0); }
const project = E.buildConstruction();
const prov = { ...providerFor({ providers: { typesafe: { apiKey: key } }, providerId: 'ollama' }, 'typesafe') };
const ask = (state, questions) => askSystemOne(prov, state, questions, fetch);

let right = 0, wrong = 0, abstain = 0, skipped = 0, conf = [];
for (const c of CASES) {
  if (resolveEditIntent(project, c.q, null, null, {}).kind !== 'unknown') { skipped++; console.log('skip   (rules know it)  ' + c.q); continue; }
  const j = await jevEdit({ project, message: c.q, ask });
  const ids = j ? [...j.r.targets].sort().join() : '';
  const ok = j && c.kind && j.r.kind === c.kind && Math.abs(j.r.value - c.value) < 1e-6 && ids === c.ids.slice().sort().join();
  if (!j) { abstain++; console.log((c.kind ? 'abstain ' : 'right   ') + c.q); if (!c.kind) right++; }
  else if (ok) { right++; conf.push(j.confidence); console.log('right   ' + c.q + '  conf ' + j.confidence.toFixed(2)); }
  else { wrong++; console.log('WRONG   ' + c.q + '  → ' + j.r.kind + ' ' + j.r.value + ' [' + ids + '] conf ' + j.confidence.toFixed(2)); }
}
const n = CASES.length - skipped;
console.log(`\n${right}/${n} right, ${wrong} wrong edit, ${abstain} abstain` + (conf.length ? `, mean confidence of right edits ${(conf.reduce((a, b) => a + b, 0) / conf.length).toFixed(2)}` : ''));
process.exit(wrong ? 1 : 0);
