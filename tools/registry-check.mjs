// Validates docs/registry/features.json: shape, unique ids, status values, every `code` path exists (on disk or tracked in git),
// every `tests` entry is a script of app/package.json. Run: node tools/registry-check.mjs  (npm run test:registry from app/).
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATUS = ['done', 'partial', 'missing', 'planned'];
const errors = [];
const bad = (m) => errors.push(m);

const reg = JSON.parse(readFileSync(join(root, 'docs/registry/features.json'), 'utf8'));
const scripts = JSON.parse(readFileSync(join(root, 'app/package.json'), 'utf8')).scripts || {};
let tracked = new Set();
try { tracked = new Set(execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')); } catch { /* no git: disk only */ }

if (!Array.isArray(reg.records)) bad('records must be an array');
const ids = new Set();
const strArr = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
for (const r of reg.records || []) {
  const at = `record ${r && r.id}`;
  if (!r || typeof r.id !== 'string' || !r.id) { bad('record without id'); continue; }
  if (ids.has(r.id)) bad(`${at}: duplicate id`);
  ids.add(r.id);
  for (const k of ['title', 'area', 'kind']) if (typeof r[k] !== 'string' || !r[k]) bad(`${at}: ${k} must be a non-empty string`);
  if (!STATUS.includes(r.status)) bad(`${at}: status "${r.status}" not in ${STATUS.join('|')}`);
  if (!(r.spider_ref === null || typeof r.spider_ref === 'string')) bad(`${at}: spider_ref must be string or null`);
  if (!(r.windowId === null || typeof r.windowId === 'string')) bad(`${at}: windowId must be string or null`);
  for (const k of ['prd', 'code', 'tests']) if (!strArr(r[k])) bad(`${at}: ${k} must be an array of strings`);
  for (const p of strArr(r.code) ? r.code : []) if (!existsSync(join(root, p)) && !tracked.has(p)) bad(`${at}: code path not found: ${p}`);
  for (const t of strArr(r.tests) ? r.tests : []) if (!scripts[t]) bad(`${at}: test "${t}" is not a script in app/package.json`);
}

if (errors.length) {
  console.error(errors.slice(0, 50).join('\n') + (errors.length > 50 ? `\n... and ${errors.length - 50} more` : ''));
  console.error(`registry-check: ${errors.length} problem(s)`);
  process.exit(1);
}
const by = {};
for (const r of reg.records) by[r.status] = (by[r.status] || 0) + 1;
console.log(`registry-check: ${reg.records.length} records OK`, JSON.stringify(by));
