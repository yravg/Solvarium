// Autoresearch metric: in-progress field mismatches over the fixtures whose not-started activities already pass (runParity scoreActive:true).
// Fixtures that fail on not-started activities too are counted apart (their in-progress rows follow those). Prints the metric last.
// Usage: node scripts/autoresearch-parity.mjs [-v]   (-v lists mismatches by fixture index; never prints file names)
import { existsSync, readdirSync, readFileSync } from 'fs';
import { runParity } from '../src/analysis/parity/parity.js';
import { decodeXERBytes } from '../src/io/xer.js';
import { P6_DIR } from './fixtures.mjs';

const verbose = process.argv.includes('-v');
const cls = {}; let total = 0, acts = 0, other = 0;
const files = existsSync(P6_DIR) ? readdirSync(P6_DIR).filter(f => /\.xer$/i.test(f)).sort() : [];
files.forEach((f, idx) => {
  let st; try { st = runParity(decodeXERBytes(readFileSync(P6_DIR + f)), { scoreActive: true }); } catch { return; }
  if (st.state !== 'failed') return;
  const net = st.net;
  const act = st.cmp.mismatches.filter(m => net.tasks[m.i].status === 'Active');
  if (act.length < st.cmp.mismatches.length) { other += act.length; return; }
  acts += st.cmp.activeActs;
  for (const m of act) {
    const t = net.tasks[m.i];
    const k = m.field + '|' + (t.cstr || []).map(c => c.type.replace('CS_', '')).join('+') + '|' + (t.type || '') + '|dur' + (t.dur === 0 ? '0' : '+');
    cls[k] = (cls[k] || 0) + 1; total++;
    if (verbose) console.log('#' + idx, t.code, m.field, 'p6', m.p6, 'ours', m.ours, 'd', m.deltaUnits, k);
  }
});
for (const [k, v] of Object.entries(cls).sort((a, b) => b[1] - a[1])) console.log(String(v).padStart(5), k);
console.log('in fixtures that also fail on not-started activities (not counted): ' + other);
console.log(total);
