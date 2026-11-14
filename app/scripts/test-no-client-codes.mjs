// Optional gate (owner rule 2026-10-18): no client data in a tracked file. Collects the activity / WBS / project codes, risk and
// milestone IDs, project names and file names from the owner's own files (AIRL_P6_DIR, AIRL_SPIDER_DIR + the Spider map, the Acumen
// folder; see scripts/fixtures.mjs), plus the extra words in fixtures.local.json key 'client-terms', and fails when any file of
// `git ls-files` carries one. Public sources are not collected: Oracle's P6 sample database (folders 'P6 <version>', 'SP from P6'),
// PSPLIB, the 1km road Spider demo, a synth-fixtures.mjs folder. No owner files reachable (CI) = SKIP, exit 0. Hits are printed to the console only.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { ACUMEN_DIR, P6_DIR, SPIDER_DIR, SYNTHETIC } from './fixtures.mjs';
import { readBook, readActivityUncertainty, readRiskRegister } from '../src/io/acumenRisk.js';
import { safeUnzip } from '../src/io/safeZip.js';

const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const LOCAL = new URL('./fixtures.local.json', import.meta.url);
const local = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : {};
const spiderMap = process.env.AIRL_SPIDER_MAP && existsSync(process.env.AIRL_SPIDER_MAP) ? JSON.parse(readFileSync(process.env.AIRL_SPIDER_MAP, 'utf8')) : local;

// Public names that also occur in the owner's files.
const ALLOW = new Set(['1km_road', '1km-road', '1km road']);
const PUBLIC_DIR = /[\\/](P6 \d+\.\d+|SP from P6|psplib|planlabai_dataset|__MACOSX)([\\/]|$)/i;
const PUBLIC_FILE = /^(1km[ _-](road|CS)|(Construction_Investment|Cost_Leveling|WBS_Template)\.\d+\.sprj)/i; // Spider's own demo projects (app/public/uploads/demo-files/spider)
const GENERIC = /^(A|ACT|M|MS|T|TASK|ID|WBS|R|RISK|P|PRJ|PROJECT)\d+$/i; // collides with synthetic test IDs
const SPIDER_CONVENTION = ['00Str', '00Fin']; // Spider's own project start / finish milestone codes

const roots = new Set([!SYNTHETIC && P6_DIR, ACUMEN_DIR !== '/' && ACUMEN_DIR, SPIDER_DIR !== '/' && SPIDER_DIR,
  ...Object.values(spiderMap).filter(v => typeof v === 'string' && /\.json$/i.test(v) && /^([a-z]:)?\//i.test(v)).map(v => dirname(v))].filter(Boolean));
const walk = d => { const out = []; let names; try { names = readdirSync(d); } catch { return out; }
  for (const n of names) { const p = join(d, n); let s; try { s = statSync(p); } catch { continue; }
    if (s.isDirectory()) { if (!PUBLIC_DIR.test(p)) out.push(...walk(p)); } else if (!PUBLIC_DIR.test(p) && !PUBLIC_FILE.test(n)) out.push(p); }
  return out; };

const codes = new Map(), phrases = new Map(); // value -> kind
const norm = s => String(s ?? '').toLowerCase().replace(/[\s_]+/g, ' ').trim();
// a code needs a digit (A1010) or an upper-case word joined by '_' / '-' (ABC_DEF); plain words would match prose
const code = (c, kind) => { c = String(c ?? '').trim(); if (c.length >= 4 && (/\d/.test(c) || /^[A-Z]{2,}[_-][A-Z0-9_-]{2,}$/.test(c)) && /[A-Za-z]/.test(c) && !/\s/.test(c) && !GENERIC.test(c)) codes.set(c, kind); else if (/\s/.test(c)) phrase(c, kind); };
// a name counts only when it carries a code-like word ('Risk Register', 'Project 1' are generic)
const phrase = (p, kind) => { p = norm(p); if (p.length >= 8 && /(?<!\S)(?=\S*\d)(?=\S*[a-z])\S{4,}/.test(p)) phrases.set(p, kind); };
const term = t => { t = norm(t); if (t) phrases.set(t, 'term'); };

// `--commit <message file>` (the commit-msg hook, tools/hooks/commit-msg): checks the message and the staged added lines only, and reads
// the collected names from the cache the last full run wrote (gitignored, it holds client data) so a commit stays fast.
const COMMIT = process.argv.includes('--commit') ? process.argv[process.argv.indexOf('--commit') + 1] : null;
const CACHE = new URL('./client-terms.cache.local.json', import.meta.url);
const cache = COMMIT && existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : null;
if (cache) { for (const [c, k] of cache.codes) codes.set(c, k); for (const [p, k] of cache.phrases) phrases.set(p, k); }
let sources = cache?.sources || 0;
for (const f of cache ? [] : [...roots].flatMap(walk)) {
  const ext = (f.match(/\.([^.\\/]+)$/) || [])[1]?.toLowerCase();
  try {
    if (ext === 'xer') {
      let tbl = '', cols = [];
      for (const l of readFileSync(f, 'latin1').split(/\r?\n/)) {
        if (l.startsWith('%T')) tbl = l.slice(3).trim(); else if (l.startsWith('%F')) cols = l.split('\t').slice(1);
        else if (l.startsWith('%R')) { const v = l.split('\t').slice(1), g = n => v[cols.indexOf(n)];
          if (tbl === 'TASK') code(g('task_code'), 'activity');
          else if (tbl === 'PROJECT') code(g('proj_short_name'), 'project');
          else if (tbl === 'PROJWBS') { code(g('wbs_short_name'), 'wbs'); if (g('proj_node_flag') === 'Y') phrase(g('wbs_name'), 'project name'); } } }
    } else if (ext === 'json' && statSync(f).size < 80e6) {
      const j = JSON.parse(readFileSync(f, 'utf8'));
      if (!Array.isArray(j.activities)) continue;
      for (const a of j.activities) code(a.Code ?? a.code, 'activity');
      for (const w of j.wbsCont || []) code(w.Code, 'wbs');
      if (j.project) { code(j.project.Code, 'project'); phrase(j.project.Name, 'project name'); }
    } else if (ext === 'xlsx') {
      const book = readBook(readFileSync(f));
      if (book.Events && book.Links) { const r = readRiskRegister(book); for (const e of r.events) code(e.id, 'risk'); for (const l of r.links) { code(l.act, 'activity'); code(l.risk, 'risk'); } }
      else { try { for (const u of readActivityUncertainty(book)) code(u.id, 'activity'); } catch { continue; } }
    } else if (!['xer', 'json', 'xlsx', 'xlsm', 'xlsb', 'docx', 'pdf', 'afw', 'riskoutputs', 'sprj', 'ini', 'zip', 'tgz'].includes(ext)) continue;
    sources++;
    const stem = basename(f).replace(/\.[^.]+$/, '');
    // Spider exports are named by their project (code / name above)
    if (ext !== 'json') { if (/[\s_]/.test(stem)) phrase(stem, 'file name'); else code(stem, 'file name'); }
  } catch { /* unreadable owner file: skip it */ }
}
for (const t of local['client-terms'] || []) term(t);
for (const a of SPIDER_CONVENTION) codes.delete(a);
for (const a of ALLOW) { codes.delete(a); phrases.delete(norm(a)); }

if (!sources) { console.log('SKIP test-no-client-codes: no owner files reachable (AIRL_P6_DIR / AIRL_SPIDER_DIR / Acumen folder)'); process.exit(0); }
console.log(`collected ${codes.size} codes and ${phrases.size} names from ${sources} owner files`);
if (!cache) writeFileSync(CACHE, JSON.stringify({ sources, codes: [...codes], phrases: [...phrases] }));

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bounded = [...phrases.keys()].map(p => [p, new RegExp('(?<![a-z0-9])' + esc(p) + '(?![a-z0-9])')]);
const hitsOf = parts => {
  const hits = new Map();
  parts.forEach((t, i) => {
    for (const m of t.matchAll(/[A-Za-z0-9_.-]{4,}/g)) for (const c of [m[0], m[0].replace(/[._-]+$/, '')]) if (codes.has(c)) hits.set(c, codes.get(c));
    const n = norm(t);
    for (const [p, re] of bounded) if ((i === 0 || p.length >= 4) && n.includes(p) && re.test(n)) hits.set(p, phrases.get(p));
  });
  return hits;
};
if (COMMIT) {
  const staged = execFileSync('git', ['diff', '--cached', '-U0', '--no-color', '--diff-filter=d'], { encoding: 'utf8', maxBuffer: 1e9 })
    .split('\n').filter(l => (l.startsWith('+') && !l.startsWith('+++')) || l.startsWith('+++ b/')).join('\n');
  const hits = hitsOf([readFileSync(COMMIT, 'utf8').split('\n').filter(l => !l.startsWith('#')).join('\n'), staged]);
  if (hits.size) console.error(`commit-msg: client data in the message or staged lines, commit refused: ${[...hits].map(([c, k]) => `${k} ${c}`).join(', ')}`);
  process.exit(hits.size ? 1 : 0);
}
// `--history`: every commit message and every changed file path on all refs, before a repo or a copy of it is shared. File contents
// of old commits are not read. Hits name the commit (console only).
if (process.argv.includes('--history')) {
  const log = execFileSync('git', ['-C', repo, 'log', '--all', '--name-only', '--format=%x00%h%x01%B'], { encoding: 'utf8', maxBuffer: 4e9 });
  let bad = 0, n = 0;
  for (const entry of log.split('\0').slice(1)) {
    n++;
    const [sha, text] = entry.split('\x01');
    const hits = hitsOf([text]);
    if (hits.size) { bad++; console.log(`FAIL ${sha}: ${[...hits].map(([c, k]) => `${k} ${c}`).join(', ')}`); }
  }
  console.log(bad ? `FAIL test-no-client-codes --history: client data in ${bad} of ${n} commits` : `PASS test-no-client-codes --history: ${n} commits clean`);
  process.exit(bad ? 1 : 0);
}
const files = execFileSync('git', ['-C', repo, 'ls-files'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean);
const SKIP_EXT = /\.(jpg|jpeg|png|gif|webp|woff2?|ttf|otf|ico|pdf|wasm|gz|zip|tgz|sm)$/i; // images and archives: only the path is read
// the text of a tracked file: its path, its content (Office files: the XML parts), JSON / JS escapes ('\n') read as spaces
const textOf = (f) => {
  if (SKIP_EXT.test(f)) return [f, ''];
  const bytes = readFileSync(join(repo, f));
  if (/\.sprj$/i.test(f)) return [f, bytes.toString('latin1')]; // binary: stored numbers collide with short names, so as below names under 4 letters skip it (test:demo-files reads these for the short ones)
  const body = /\.(xlsx|xlsm|docx|pptx)$/i.test(f) ? Object.values(safeUnzip(bytes)).map(u => new TextDecoder().decode(u).replace(/<[^>]+>/g, ' ')).join('\n') : bytes.toString('utf8');
  // long base64 runs (the single-file build): read the gzip ones inflated, never the base64 itself (random letters match short names).
  // The inflated app script embeds font base64 in turn, so the same rule runs on it. Inflated text comes back as a second part:
  // its minified identifiers (such as a1b) collide with short names, so names under 4 letters are matched in the first part only.
  const inner = [];
  const unpack = t => t.replace(/[A-Za-z0-9+/]{200,}={0,2}/g, b => { try { inner.push(unpack(gunzipSync(Buffer.from(b, 'base64')).toString('utf8'))); } catch { /* not gzip */ } return ' '; });
  const text = unpack(body);
  return [f + '\n' + text, inner.join('\n')].map(x => x.replace(/\\[ntr]/g, ' '));
};
let bad = 0;
for (const f of files) {
  let parts; try { parts = textOf(f); } catch { continue; }
  const hits = hitsOf(parts);
  if (!hits.size) continue;
  bad++;
  console.log(`FAIL ${f}: ${[...hits].map(([c, k]) => `${k} ${c}`).join(', ')}`);
}
console.log(bad ? `FAIL test-no-client-codes: client data in ${bad} tracked file(s)` : `PASS test-no-client-codes: ${files.length} tracked files clean`);
process.exit(bad ? 1 : 0);
