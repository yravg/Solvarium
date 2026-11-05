// SKA S2 / SKA-005: the eval ratchet. versions/ratchet.json stores, per set,
// { pass, total, pending } — the highest the rule path has reached. This suite
// recomputes every set and FAILS when a set's pass count drops below the stored
// one, or when its total drops (a deleted case). `--update` writes only higher
// numbers (never lower), so a real gain raises the floor and a regression cannot
// be silently committed. A self-check proves a constructed drop fails and a
// restored number passes. Run: node scripts/test-agent-ratchet.mjs [--update]
import fs from 'node:fs';
import { computeSets, RATCHET_FILE as FILE } from './lib-ska-sets.mjs';

const UPDATE = process.argv.includes('--update');

// A drop = stored pass not reached, or stored total (case count) shrunk.
function isDrop(stored, now) {
  const reasons = [];
  if (now.pass < stored.pass) reasons.push(`pass ${now.pass} < stored ${stored.pass}`);
  if (now.total < stored.total) reasons.push(`total ${now.total} < stored ${stored.total}`);
  return { drop: reasons.length > 0, reasons };
}

// self-check: a constructed drop of one case fails; the restored number passes.
function selfCheck() {
  const base = { pass: 10, total: 12, pending: 2 };
  const lower = { ...base, pass: 9 };
  const shrunk = { ...base, total: 11 };
  const ok = !isDrop(base, base).drop && isDrop(base, lower).drop && isDrop(base, shrunk).drop;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ratchet self-check: equal passes, a lost pass and a lost case both drop`);
  return ok;
}

const selfOk = selfCheck();
const now = await computeSets();
let stored = null;
try { stored = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* none yet */ }

if (UPDATE) {
  const out = { note: 'ratchet floor per eval set; --update writes only higher pass / higher total, never lower' };
  for (const k of Object.keys(now)) {
    const prev = stored && stored[k];
    out[k] = prev ? { pass: Math.max(prev.pass, now[k].pass), total: Math.max(prev.total, now[k].total), pending: prev.pending } : now[k];
  }
  fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
  console.log(`\nratchet: wrote ${FILE}`);
  for (const k of Object.keys(now)) console.log(`  ${k.padEnd(16)} pass ${out[k].pass}/${out[k].total}  pending ${out[k].pending}`);
  process.exit(selfOk ? 0 : 1);
}

console.log('\nset              now         stored      verdict');
let fail = !selfOk;
if (!stored) {
  console.log('NO ratchet.json — run: node scripts/test-agent-ratchet.mjs --update');
  process.exit(1);
}
for (const k of Object.keys(now)) {
  const s = stored[k];
  if (!s) { console.log(`${k.padEnd(15)}  ${now[k].pass}/${now[k].total}  (unseeded)  seed it`); continue; }
  const { drop, reasons } = isDrop(s, now[k]);
  if (drop) fail = true;
  console.log(`${k.padEnd(15)}  ${String(now[k].pass).padStart(2)}/${String(now[k].total).padEnd(3)} now  ${String(s.pass).padStart(2)}/${String(s.total).padEnd(3)} stored  ${drop ? 'FAIL ' + reasons.join('; ') : 'ok'}`);
}
for (const k of Object.keys(stored)) if (!now[k] && k !== 'note') { console.log(`${k.padEnd(15)}  set vanished from the runner  FAIL`); fail = true; }
if (fail) { console.log('\nRATCHET DROPPED (a set lost passes or a case)'); process.exit(1); }
console.log('\nratchet: no set dropped below its floor.');
