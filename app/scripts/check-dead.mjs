// CODE-19: dead-code gate. Walks the import graph from the two HTML entries (index.html -> src/main.jsx,
// ws-harness.html -> src/workspace/dev/harness.jsx): static imports / re-exports, dynamic import('...'),
// import.meta.glob patterns and new Worker(new URL('...', import.meta.url)). Fails when a src module is
// unreachable and not on KEEP, or when an export is dead: named nowhere outside its own file (src, scripts,
// autoresearch, server) and not used inside it either. Exports used only inside their own file are counted
// (--list prints them) but do not fail yet: dropping those `export` keywords is a separate sweep.
//   node scripts/check-dead.mjs          gate (exit 1 on a new finding)
//   node scripts/check-dead.mjs --list   print every finding, KEEP entries included
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { dirname, join, resolve, relative, sep } from 'path';
import { fileURLToPath } from 'url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(APP, 'src');
const rel = (f) => relative(APP, f).split(sep).join('/');

// Unreachable from the page on purpose. Each entry says who uses it.
export const KEEP = {
  'src/agent/knowledge/sanitize.js': 'T-04-06 knowledge-pack deny list; Node-side, used by scripts/build-agent-knowledge.mjs and test-agent-roster (the page only reads the finished packs)',
  'src/agent/liveTrain.js': 'Node-only pack versioning (node:fs), used by scripts/train-apply.mjs',
  'src/agent/lookaheadChat.js': 'FEAT-25 chat lookahead; written with its hook point for agentChat.agentSend, not wired yet (test-lookahead)',
  'src/analysis/xlg/fieldActions.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldActuals.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldDowntime.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldGates.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldInbox.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldPob.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldReview.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/fieldUtil.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/io/fieldDocx.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/io/fieldPdf.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/io/fieldXlsx.js': 'XLG-100..139 field core; pure reader / model landed before its F126-F129 windows (test-xlg-field)',
  'src/analysis/xlg/dsvDash.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/analysis/xlg/dsvGantt.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/analysis/xlg/dsvLog.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/analysis/xlg/dsvRegisters.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/analysis/xlg/dsvRevisions.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/analysis/xlg/dsvTime.js': 'XLG-20..59 DSV book core; pure model landed before its F118-F121 windows (test-xlg-dsv*)',
  'src/io/xlsxCdBook.js': 'XLG-174 CD book import; pure reader landed before its Contract add-in screens (test-xlg-cd)',
  'src/agent/progressAttach.js': 'FEAT-12 progress return from the chat paperclip; hook point onAgAttach written down, not wired yet (test-progress-attach)',
  'src/i18n/fontFaces.eager.js': 'eager twin of fontFaces.lazy.js: perf.config.mjs aliases it in (single-file build, a loader not in lazyModules)',
  'src/views/analysis/areas.eager.js': 'eager twin of areas.lazy.js (perf.config.mjs alias)',
  'src/views/tabs.eager.js': 'eager twin of tabs.lazy.js (perf.config.mjs alias)',
  'src/workspace/logic/opc.js': 'IMP-005 OPC connector contract + stub; partial until an OPC tenant exists (test-ws-pls)',
};
// Dead exports kept on purpose ('<file>:<name>').
export const KEEP_EXPORTS = new Set([]);

const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const CODE = /\.(m?js|jsx)$/;
const srcFiles = walk(SRC).filter(f => CODE.test(f));

function resolveSpec(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec.split('?')[0]);
  for (const c of [base, base + '.js', base + '.jsx', base + '.mjs', join(base, 'index.js'), join(base, 'index.jsx')]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}
function globFiles(from, pattern) {
  const abs = resolve(dirname(from), pattern);
  const dir = dirname(abs);
  if (!existsSync(dir)) return [];
  const re = new RegExp('^' + abs.slice(dir.length + 1).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');
  return readdirSync(dir).filter(n => re.test(n)).map(n => join(dir, n));
}
function deps(file) {
  const s = readFileSync(file, 'utf8');
  const out = [];
  const add = (spec) => { const r = resolveSpec(file, spec); if (r) out.push(r); };
  for (const m of s.matchAll(/(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g)) add(m[1]);
  for (const m of s.matchAll(/(?:^|[\s;])import\s*['"]([^'"]+)['"]/g)) add(m[1]);
  for (const m of s.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1]);
  for (const m of s.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) add(m[1]);
  for (const m of s.matchAll(/import\.meta\.glob\(\s*['"]([^'"]+)['"]/g)) out.push(...globFiles(file, m[1]));
  return out;
}

export function unreachable() {
  const seen = new Set();
  const stack = [join(SRC, 'main.jsx'), join(SRC, 'workspace/dev/harness.jsx')];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (CODE.test(f)) stack.push(...deps(f));
  }
  return srcFiles.filter(f => !seen.has(f)).map(rel).sort();
}

export function unusedExports() {
  const corpusFiles = [
    ...srcFiles,
    ...walk(join(APP, 'scripts')).filter(f => CODE.test(f)),
    ...(existsSync(join(APP, 'autoresearch')) ? walk(join(APP, 'autoresearch')).filter(f => CODE.test(f)) : []),
    ...(existsSync(join(APP, '..', 'server')) ? walk(join(APP, '..', 'server')).filter(f => CODE.test(f) && !f.includes('node_modules')) : []),
    ...readdirSync(APP).filter(n => /\.mjs$/.test(n)).map(n => join(APP, n)),
  ];
  const text = new Map(corpusFiles.map(f => [f, readFileSync(f, 'utf8')]));
  // word -> files that mention it
  const where = new Map();
  for (const [f, s] of text) for (const w of new Set(s.match(/[A-Za-z_$][\w$]*/g) || [])) {
    if (!where.has(w)) where.set(w, new Set());
    where.get(w).add(f);
  }
  const out = [];
  for (const f of srcFiles) {
    if (KEEP[rel(f)]) continue;
    const s = text.get(f);
    const names = new Set();
    for (const m of s.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
    for (const m of s.matchAll(/^export\s*\{([^}]*)\}\s*;?\s*$/gm)) for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop().trim(); if (n && n !== 'default') names.add(n);
    }
    for (const n of names) {
      const users = where.get(n) || new Set();
      if (![...users].every(u => u === f)) continue;
      const own = (s.match(new RegExp('(?<![\\w$])' + n.replace(/\$/g, '\\$') + '(?![\\w$])', 'g')) || []).length;
      out.push({ id: rel(f) + ':' + n, dead: own <= 1 });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = process.argv.includes('--list');
  const mods = unreachable();
  const exps = unusedExports();
  const badMods = mods.filter(m => !KEEP[m]);
  const badExps = exps.filter(e => e.dead && !KEEP_EXPORTS.has(e.id)).map(e => e.id);
  const local = exps.filter(e => !e.dead);
  if (list) {
    console.log('unreachable modules (' + mods.length + '):'); for (const m of mods) console.log('  ' + m + (KEEP[m] ? '   [keep: ' + KEEP[m] + ']' : ''));
    console.log('dead exports (' + (exps.length - local.length) + '):'); for (const e of exps) if (e.dead) console.log('  ' + e.id + (KEEP_EXPORTS.has(e.id) ? '   [keep]' : ''));
    console.log('exports used only inside their own file (' + local.length + ', not failing):'); for (const e of local) console.log('  ' + e.id);
  }
  for (const m of badMods) console.log('✗ unreachable module: ' + m + ' (delete it, or add it to KEEP with the reason)');
  for (const e of badExps) console.log('✗ export used nowhere else: ' + e + ' (delete it, drop the export, or add it to KEEP_EXPORTS)');
  for (const k of Object.keys(KEEP)) if (!mods.includes(k)) console.log('✗ KEEP entry is reachable or gone now, remove it: ' + k);
  const fail = badMods.length + badExps.length + Object.keys(KEEP).filter(k => !mods.includes(k)).length;
  console.log(fail ? '✗ check-dead: ' + fail + ' finding(s)' : '✓ check-dead: no unreachable module, no dead export (' + srcFiles.length + ' modules; ' + local.length + ' exports used only in their own file)');
  process.exit(fail ? 1 : 0);
}
