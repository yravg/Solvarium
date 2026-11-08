// Live benchmark of the Jev (TypeSafe System One) activity-scope route on the offshore turns (src/agent/samples/offshoreScenarios.js).
// For every turn the rule parser misses: rule result, Jev result, expected edit; scored right (the expected edit), wrong (a confident
// edit that is not the expected one: the number to keep at 0), abstain (null: the chat model answers next). Exit 1 on any wrong.
// Live and paid (one Jev call per turn, at most 20): NOT_IN_CI. Needs TYPESAFE_API_KEY or the key saved on the Models tab; SKIPs without.
//   node scripts/bench-jev-offshore.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { resolveEditIntent } from '../src/agent/agent.js';
import { providerFor } from '../src/agent/models.js';
import { askSystemOne } from '../src/agent/systemOne.js';
import { jevEdit } from '../src/agent/jevEdit.js';
import { OFFSHORE_SCENARIOS, TODAY } from '../src/agent/samples/offshoreScenarios.js';
import { loadSetup } from '../modelsetup.mjs';

const MAX_CALLS = 20;
const key = process.env.TYPESAFE_API_KEY || loadSetup().providers.typesafe?.apiKey;
if (!key) { console.log('SKIP  bench-jev-offshore: no TypeSafe key (TYPESAFE_API_KEY or the Models tab)'); process.exit(0); }
const prov = providerFor({ providers: { typesafe: { apiKey: key } }, providerId: 'ollama' }, 'typesafe');
let last = null; // the answers of the latest call, printed so a wrong or abstained turn can be read
const ask = async (state, questions) => { const r = await askSystemOne(prov, state, questions, fetch); last = r.answers; return r; };
const brief = () => Object.entries(last || {}).map(([k, a]) => k + '=' + (a.choice ? a.choice + '@' + (+a.confidence).toFixed(2) : (+a.noul).toFixed(2))).join(' ');
const schedule = scheduleApi({ E });

let right = 0, wrong = 0, abstain = 0, ruled = 0, calls = 0;
for (const s of OFFSHORE_SCENARIOS) {
  const project = checkSpec(schedule, s.reference, { ...s.answers, lang: 'en' }, TODAY).project;
  for (const t of s.turns || []) {
    const rule = resolveEditIntent(project, t.q, null, null, {});
    if (rule.kind !== 'unknown') { ruled++; console.log('rules   ' + t.q + '  → ' + rule.kind + ' [' + [...(rule.targets || [])].sort() + ']'); continue; }
    if (calls >= MAX_CALLS) { console.log('STOP    call limit ' + MAX_CALLS); break; }
    calls++;
    const want = t.kind + ' ' + t.value + ' [' + t.ids.slice().sort() + ']';
    const j = await jevEdit({ project, message: t.q, ask });
    if (!j) { abstain++; console.log('abstain ' + t.q + '  (want ' + want + ')  ' + brief()); continue; }
    const ids = [...j.r.targets].sort().join();
    const got = j.r.kind + ' ' + j.r.value + ' [' + ids + ']';
    const ok = j.r.kind === t.kind && Math.abs(j.r.value - t.value) < 1e-6 && ids === t.ids.slice().sort().join();
    if (ok) right++; else wrong++;
    console.log((ok ? 'right   ' : 'WRONG   ') + t.q + '  → ' + got + ' conf ' + j.confidence.toFixed(2) + (ok ? '' : '  (want ' + want + ')') + '  ' + brief());
  }
}
console.log(`\n${right} right, ${wrong} wrong edit, ${abstain} abstain (${ruled} turns the rules already parse; ${calls} Jev calls)`);
process.exit(wrong ? 1 : 0);
