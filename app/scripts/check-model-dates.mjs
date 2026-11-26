// D5 rule: schedule dates and float are computed in code (the CPM engine), never by a model.
// 1. The model tools (propose_edits, propose_what_if) carry edit operations only: no field for an early / late /
//    start / finish date or a float. The one `date` field is set_constraint's planner-named calendar date.
// 2. A model summary that names a number the rule answers do not hold is dropped (first look keeps the rule text).
//
//   node scripts/check-model-dates.mjs
import { TOOL, WHATIF_TOOL } from '../src/agent/models.js';
import { syncFirstLook } from '../src/agent/firstLook.js';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++; };
const COMPUTED = /^(es|ef|ls|lf|tf|ff|early_?(start|finish)|late_?(start|finish)|(start|finish|end)_?(date|day)?|(total|free)_?float|float|critical|makespan|duration_?days)$/i;

for (const t of [TOOL, WHATIF_TOOL]) {
  const props = t.function.parameters.properties;
  const bad = Object.keys(props).filter(k => COMPUTED.test(k));
  ok(bad.length === 0, t.function.name + ': no computed date / float field (' + (bad.join(', ') || 'none') + ')');
}
const date = TOOL.function.parameters.properties.date;
ok(!date || /set_constraint only/.test(date.description || ''), 'propose_edits.date is the set_constraint input only');

const offline = { markdown: '**Critical path**: A1, A2. Project finish 14-Mar-27. Total float of A3: 4 days.' };
const fake = (text) => async () => ({ text });
const held = await syncFirstLook({ offline, chat: fake('Critical path A1, A2; finish 14-Mar-27; A3 has 4 days of float.'), timeoutMs: 2000 });
ok(held.source === 'model', 'a summary that repeats the rule numbers is kept');
const newDate = await syncFirstLook({ offline, chat: fake('The project should finish on 21-Mar-27.'), timeoutMs: 2000 });
ok(newDate.source === 'rules', 'a model-made finish date is dropped (' + newDate.reason + ')');
const newFloat = await syncFirstLook({ offline, chat: fake('A3 has 6 days of float.'), timeoutMs: 2000 });
ok(newFloat.source === 'rules', 'a model-made float is dropped (' + newFloat.reason + ')');

console.log(fail ? fail + ' failed' : 'model-dates rule holds');
process.exit(fail ? 1 : 0);
