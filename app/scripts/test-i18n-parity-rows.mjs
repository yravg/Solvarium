// i18n guard: every row added for Spider parity (scripts/i18n-parity-keys.json) exists in all 12 locales, keeps its {slots} and its glossary terms,
// so no parity row falls back to English or to the bare key. Add a key to the list when a new parity row is added.
import fs from 'fs';
import { TABLES, LOADERS, LOCALES, loadTable } from '../src/i18n/index.js';
import '../src/i18n/ws/register.js';
import { lockedTokens } from '../src/i18n/glossary.js';

const keys = JSON.parse(fs.readFileSync(new URL('./i18n-parity-keys.json', import.meta.url), 'utf8'));
const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };

const en = TABLES.en;
ok(LOCALES.length === 12, '12 locales registered');
for (const { code } of LOCALES) {
  const tb = TABLES[code] || (LOADERS[code] ? await loadTable(code, LOADERS[code]) : null);
  ok(!!tb, code + ' table loads');
  if (!tb) continue;
  const bad = [];
  for (const k of keys) {
    const v = tb[k], e = en[k];
    if (typeof e !== 'string' || !e) { bad.push(k + ' (no en row)'); continue; }
    if (typeof v !== 'string' || !v.trim()) { bad.push(k + ' (missing)'); continue; }
    if (slots(v) !== slots(e)) bad.push(k + ' (slots)');
    const a = lockedTokens(e), b = lockedTokens(v);
    if (Object.keys(a).some(g => (b[g] || 0) < a[g])) bad.push(k + ' (glossary term changed)');
  }
  ok(!bad.length, code + ': all ' + keys.length + ' parity rows present, slots and glossary kept' + (bad.length ? ' | ' + bad.slice(0, 8).join(', ') + (bad.length > 8 ? ' +' + (bad.length - 8) : '') : ''));
  if (!bad.length) console.log('PASS  ' + code + ': ' + keys.length + ' parity rows');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
