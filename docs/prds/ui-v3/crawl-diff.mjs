// Did a build lose a control? Compares a raw crawl (of :33044) with the record of the live app (live-record.json).
// Run: node crawl-diff.mjs <raw live-features.json of the new build>      Exit 1 when a recorded control is gone and not listed in moved.json.
// A control is its kind plus its test id (families collapsed), or its kind plus its label when it has no test id.
import { readFileSync, existsSync } from 'node:fs';
const rec = JSON.parse(readFileSync(new URL('./live-record.json', import.meta.url), 'utf8'));
const raw = JSON.parse(readFileSync(process.argv[2] || new URL('./live-features.json', import.meta.url), 'utf8'));
const moved = existsSync(new URL('./moved.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./moved.json', import.meta.url), 'utf8')) : {};
const fam = (t) => t.replace(/-(?:[A-Z]{0,4}\d+|\d+|[0-9a-f]{6,})(?=$|-)/g, '-*');
const key = (r) => r.kind + '|' + (r.testid ? fam(r.testid) : r.label);
const SKIP = new Set(['region', 'field-label']);

const had = new Map();
for (const c of rec.shell) if (!SKIP.has(c.kind)) had.set(key(c), c);
for (const G of Object.values(rec.surfaces)) for (const c of G.controls) if (!SKIP.has(c.kind)) had.set(key(c), c);

const now = new Set();
for (const S of Object.values(raw.surfaces)) for (const r of S.items) if (!SKIP.has(r.kind)) now.add(key(r));

const lost = [...had].filter(([k, c]) => !now.has(k) && !(c.testid && moved[c.testid]) && !moved[k]);
const gained = [...now].filter(k => !had.has(k));
console.log(`recorded ${had.size}, now ${now.size}, lost ${lost.length}, intentionally moved ${[...had].filter(([k, c]) => !now.has(k) && (moved[c.testid] || moved[k])).length}, new ${gained.length}`);
for (const [k, c] of lost.slice(0, 80)) console.log('  LOST', k, c.group || '', c.via || '');
if (gained.length) console.log('  new (first 40):', gained.slice(0, 40).join(' ; '));
process.exit(lost.length ? 1 : 0);
