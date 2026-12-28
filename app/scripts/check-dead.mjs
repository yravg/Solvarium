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
  'src/state/agentTurnsPreload.node.js': 'reached through the package.json "imports" map (#agent-turns-preload, node condition): Node tests load the agent turns up front',
  'src/state/agentTurnsPreload.web.js': 'reached through the package.json "imports" map (#agent-turns-preload, default condition): the browser loads the agent turns when idle',
  'src/i18n/ws/index.js': 'the union of ws/first.js (bundled) and ws/late.js (lazy): node tests import every shell string from it (bundle plan step 2)',
  'src/plugins/shared/core.js': 'PLG-061 shared extension runtime for Hub and Milestone (README beside it); the app keeps its own host until a second app adopts it (test-plg-shared-runtime)',
  'src/plugins/shared/adapters/solvarium.js': 'PLG-061 Solvarium adapter of the shared runtime (test-plg-shared-runtime)',
  'src/plugins/shared/adapters/milestone.js': 'PLG-061 reference adapter of the shared runtime, the shape Milestone implements (test-plg-shared-runtime)',
  'src/community/statusSync.js': 'COM-005 status from the board and the whatsNew registry; server/community.mjs runs it, test-community-status holds it',
  'src/agent/knowledge/sanitize.js': 'T-04-06 knowledge-pack deny list; Node-side, used by scripts/build-agent-knowledge.mjs and test-agent-roster (the page only reads the finished packs)',
  'src/agent/liveTrain.js': 'Node-only pack versioning (node:fs), used by scripts/train-apply.mjs',
  'src/io/xlsxCdBook.js': 'XLG-174 CD book import; pure reader landed before its Contract add-in screens (test-xlg-cd)',
  'src/i18n/fontFaces.eager.js': 'eager twin of fontFaces.lazy.js: perf.config.mjs aliases it in (single-file build, a loader not in lazyModules)',
  'src/views/analysis/areas.eager.js': 'eager twin of areas.lazy.js (perf.config.mjs alias)',
  'src/views/tabs.eager.js': 'eager twin of tabs.lazy.js (perf.config.mjs alias)',
  'src/design/ui/segmented.eager.js': 'eager twin of segmented.lazy.js (perf.config.mjs alias)',
  'src/workspace/logic/opc.js':'IMP-005 OPC connector contract + stub; partial until an OPC tenant exists (test-ws-pls)',
  'src/schedgen/eval/holdout.js': 'T-GEN-01 SchedGen holdout split and gate cases; Node-side training (scripts/schedgen-train.mjs, bridge solv.gen.train, test-schedgen)',
  'src/schedgen/learn/ingest.js': 'T-GEN-01 SchedGen corpus reader (any format -> features input); Node-side training and the bridge (scripts/lib-schedgen.mjs)',
  'src/agent/samples/builderBriefs.js': 'SKA S5 golden builder briefs (synthetic); scripts/test-builder-accuracy.mjs and lib-builder-ratchet hold it',
  'src/demos/industry/index.js': 'Node-side industry demo .sprj builder; browser uses demos/industry/browser.js (clean-room JSON), Node scripts/test-industry-demos.mjs holds index.js',
  'src/io/sprjWrite.js': 'Node-side .sprj binary encoder used by server/bridge/schedgen.mjs, scripts/test-industry-demos.mjs, and scripts/test-rsf-w2a-parsers.mjs',
  'src/views/settings/accountsPage.jsx': 'legacy sign-in accounts module replaced by F215 AI & Agents Hub; retained for scripts/test-f215-hub.mjs regression checks',
  'src/views/settings/providers.jsx': 'legacy providers module replaced by F215 AI & Agents Hub; retained for scripts/test-key-storage.mjs contract checks',
};
// Dead exports kept on purpose ('<file>:<name>').
export const KEEP_EXPORTS = new Set([
  'src/io/slvFormat.js:detectUniversalFormat',
  'src/io/slvUndoImport.js:getImportRollbackMeta',
  'src/io/slvUndoImport.js:subscribeImportRollback',
  'src/views/settings/providers.jsx:AccountsPage',
  'src/views/settings/aiPages.jsx:ReadinessBadge',
]);

const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const CODE = /\.(m?js|jsx)$/;
const ANY_CODE = /\.(m?js|jsx|ts|tsx)$/;
const srcFiles = walk(SRC).filter(f => CODE.test(f));
const allSrcCodeFiles = walk(SRC).filter(f => ANY_CODE.test(f));

function resolveSpec(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec.split('?')[0]);
  for (const c of [base, base + '.js', base + '.jsx', base + '.ts', base + '.tsx', base + '.mjs', join(base, 'index.js'), join(base, 'index.jsx'), join(base, 'index.ts'), join(base, 'index.tsx')]) {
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
    if (ANY_CODE.test(f)) stack.push(...deps(f));
  }
  return srcFiles.filter(f => !seen.has(f)).map(rel).sort();
}

export function unusedExports() {
  const corpusFiles = [
    ...allSrcCodeFiles,
    ...walk(join(APP, 'scripts')).filter(f => ANY_CODE.test(f)),
    ...(existsSync(join(APP, 'autoresearch')) ? walk(join(APP, 'autoresearch')).filter(f => ANY_CODE.test(f)) : []),
    ...(existsSync(join(APP, '..', 'server')) ? walk(join(APP, '..', 'server')).filter(f => ANY_CODE.test(f) && !f.includes('node_modules')) : []),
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
