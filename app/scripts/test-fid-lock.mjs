// F-number lock (global rule, owner 18-Nov-2026: a screen number is permanent, never changed or reused; modelled on Clausarium's
// docs/registry/fid-lock.json check). app/scripts/fid-lock.json maps every F number in use to its screen (the catalog short name).
// Fails when: a locked number is gone from the catalog (retire it on purpose as "removed: <name>", the number stays taken), a locked
// number now names a different screen (a real rename of the same screen: edit that one lock line by hand in the same commit), or a
// screen number in the catalog, the descriptors or docs/registry/features.json is not in the lock (a new screen: run with --lock), or a
// new number sits below the highest locked one (a new screen takes the next free number; gaps are never filled).
//   node scripts/test-fid-lock.mjs          check
//   node scripts/test-fid-lock.mjs --lock   append the new numbers (never rewrites or drops a line)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../src/workspace/catalog.ts';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const LOCK = here('./fid-lock.json');
const FID = /^F\d{2,4}$/;
const num = (f) => Number(f.slice(1));
const lockDoc = JSON.parse(readFileSync(LOCK, 'utf8'));
const lock = lockDoc.fids;

// the screens in use today: catalog (name), descriptors (file name), registry records (title when the catalog lacks the number)
const now = new Map(CATALOG.filter(c => FID.test(c.id)).map(c => [c.id, c.short || c.name]));
const descriptors = readdirSync(here('../src/workspace/features/')).map(f => f.replace(/\.(js|ts)$/, '')).filter(f => FID.test(f));
const records = JSON.parse(readFileSync(here('../../docs/registry/features.json'), 'utf8')).records.filter(r => FID.test(r.id));
for (const r of records) if (!now.has(r.id)) now.set(r.id, r.title);

const top = Math.max(0, ...Object.keys(lock).filter(f => FID.test(f)).map(num));
const unlocked = () => [...new Set([...now.keys(), ...descriptors])].filter(id => !(id in lock));
const below = unlocked().filter(id => top && num(id) < top);

if (process.argv.includes('--lock')) {
  if (below.length) { console.log('FAIL  not locked, below F' + top + ': ' + below.join(', ') + ' (a new screen takes the next free number)'); process.exit(1); }
  const next = { ...lock };
  for (const id of [...now.keys(), ...descriptors]) if (!(id in next)) next[id] = now.get(id) || id;
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => num(a) - num(b)));
  writeFileSync(LOCK, JSON.stringify({ note: lockDoc.note, fids: sorted }, null, 1) + '\n');
  console.log('lock has ' + Object.keys(sorted).length + ' F numbers');
  process.exit(0);
}

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const gone = [], renamed = [];
for (const [id, name] of Object.entries(lock)) {
  if (!FID.test(id)) { renamed.push(id + ' is not an F number'); continue; }
  if (String(name).startsWith('removed: ')) { if (now.has(id)) renamed.push(id + ' is retired in the lock but used again by "' + now.get(id) + '"'); continue; }
  if (!now.has(id)) gone.push(id + ' (' + name + ')');
  else if (now.get(id) !== name) renamed.push(id + ' was "' + name + '", now "' + now.get(id) + '"');
}
ok(!gone.length, 'no locked F number disappeared' + (gone.length ? ': ' + gone.join(', ') + ' (retire it as "removed: <name>", never reuse it)' : ''));
ok(!renamed.length, 'no locked F number names a different screen' + (renamed.length ? ': ' + renamed.join('; ') : ''));
const missing = unlocked();
ok(!below.length, 'no new F number fills a gap below F' + top + (below.length ? ': ' + below.join(', ') + ' (use the next free number)' : ''));
ok(!missing.length, 'every F number in use is locked' + (missing.length ? ': ' + missing.join(', ') + ' (new screen: node scripts/test-fid-lock.mjs --lock)' : ''));
ok(lock.F204 === 'Feedback', 'F204 is the Feedback inbox');
console.log(`${Object.keys(lock).length} F numbers locked, highest ${Object.keys(lock).sort((a, b) => num(b) - num(a))[0]}`);
console.log(failed ? `${failed} FAILED` : 'fid lock: all passed');
process.exit(failed ? 1 : 0);
