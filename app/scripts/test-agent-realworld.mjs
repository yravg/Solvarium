// SKA S1 / SKA-001..003: the real-world corpus (src/agent/evalset.realworld.js)
// through the rule parser (rulesAnswer, no model). Every non-pending case must
// pass; a pending case counted but never failed; a pending case whose rule now
// lands a real edit is printed as "promote" (not a failure). One table per
// family: pass, pending, total. Run: node scripts/test-agent-realworld.mjs
import * as E from '../src/engine/engine.js';
import { rulesAnswer } from '../src/agent/evalset.js';
import { REALWORLD_CASES, FAMILIES, caseQuestion, scoreCase } from '../src/agent/evalset.realworld.js';

const p = E.buildConstruction();
const solve = (c) => rulesAnswer(p, caseQuestion(c));
// A pending case promotes only when the rules now produce a real edit (non-empty
// scope) that matches the expectation; an empty-scope no-op never counts.
const isRealPass = (c, got) => !!got && !!got.ids && got.ids.length > 0 && scoreCase(c, got).pass;

const rows = REALWORLD_CASES.map((c) => {
  const got = solve(c);
  const pending = !!c.pending;
  let pass = false, promote = false, why = '';
  if (pending) {
    if (isRealPass(c, got)) promote = true;
  } else {
    const s = scoreCase(c, got);
    pass = s.pass; why = s.why;
    if (!pass) console.log(`FAIL  [${c.family}] ${caseQuestion(c)}\n        ${why}  want ${c.kind} ${c.value} [${(c.ids || []).join(',')}]`);
  }
  return { q: caseQuestion(c), family: c.family, pass, pending, promote, why };
});

const failed = rows.filter(r => !r.pass && !r.pending && !r.promote);

// table per family
console.log('\nfamily           pass  pending  total');
for (const f of FAMILIES) {
  const inF = rows.filter(r => r.family === f);
  const pass = inF.filter(r => r.pass).length;
  const pending = inF.filter(r => r.pending && !r.promote).length;
  console.log(`${f.padEnd(15)}  ${String(pass).padStart(4)}  ${String(pending).padStart(7)}  ${String(inF.length).padStart(5)}`);
}
const promoted = rows.filter(r => r.promote);
if (promoted.length) {
  console.log(`\npromote (pending cases the rules answer now — move them out of pending):`);
  promoted.forEach(r => console.log(`  PROMOTE  [${r.family}] ${r.q}`));
}

const pass = rows.filter(r => r.pass).length;
const pending = rows.filter(r => r.pending && !r.promote).length;
const total = rows.length;
console.log(`\nrealworld: ${pass} pass, ${pending} pending, ${total} total  (${FAMILIES.join(', ')})`);

if (failed.length) {
  console.log(`\nFAILED ${failed.length} non-pending case(s)`);
  process.exit(1);
}
console.log('All non-pending real-world cases pass.');
