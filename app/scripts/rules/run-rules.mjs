// Plain Node rule runner. No ESLint. D3.
//   node scripts/rules/run-rules.mjs          structural rules
//   node scripts/rules/run-rules.mjs --all    also the registered suite guards
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clockCalls, commentLines, measure, walk } from './metrics.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const repoDir = join(appDir, '..');
const all = process.argv.includes('--all');
const rules = JSON.parse(readFileSync(join(repoDir, 'docs', 'rules', 'rules.json'), 'utf8')).rules;
const baseline = JSON.parse(readFileSync(join(repoDir, 'docs', 'rules', 'baseline.json'), 'utf8'));

let failed = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) failed++; };

function filesUnder(rel) {
  return walk(join(appDir, rel), (n) => /\.(js|jsx|ts|tsx)$/.test(n));
}

function checkBanCall(rule) {
  let n = 0;
  for (const file of filesUnder(rule.path)) n += clockCalls(readFileSync(file, 'utf8'));
  const wanted = rule.calls.join(' or ');
  ok(n === 0, rule.id + ': ' + wanted + ' in ' + rule.path + ' (' + n + ')');
}

function checkBanImport(rule) {
  const re = new RegExp('from\\s+[\'"](' + rule.modules.join('|') + ')[\'"]');
  const hits = [];
  for (const file of filesUnder(rule.path)) {
    if (re.test(readFileSync(file, 'utf8'))) hits.push(file);
  }
  ok(hits.length === 0, rule.id + ': no ' + rule.modules.join('/') + ' import in ' + rule.path + (hits.length ? ' (' + hits.length + ')' : ''));
}

function checkRatchet(rule, measured) {
  const now = measured[rule.metric];
  const cap = baseline.metrics[rule.metric];
  ok(typeof now === 'number' && typeof cap === 'number' && now <= cap, rule.id + ': ' + rule.metric + ' ' + now + ' <= ' + cap);
}

function runScript(rule) {
  if (rule.tier === 'suite' && !all) {
    console.log('  skip ' + rule.id + ' (suite guard, run with --all; the fast gate also runs it on its own)');
    return;
  }
  if (rule.check === 'whatsnew') return checkWhatsnew();
  if (rule.check === 'evidence') return checkEvidence();
  if (rule.check === 'hook') return checkHook();
  if (rule.check === 'engine-diff') return checkEngineDiff();
  if (rule.check === 'feature-map') {
    const r = spawnSync('node', ['scripts/feature-map.mjs', '--check'], { cwd: appDir, encoding: 'utf8' });
    ok(r.status === 0, 'feature map is current');
    return;
  }
  const r = spawnSync(rule.command[0], rule.command.slice(1), { cwd: appDir, encoding: 'utf8' });
  ok(r.status === 0, rule.id + ' exit ' + r.status);
}

async function checkWhatsnew() {
  const { decide } = await import('../check-whatsnew-commit.mjs');
  const feat = decide({ message: 'feat: add a screen\n\n', staged: [] });
  const excused = decide({ message: 'feat: add a screen\n\nWhat\'s new: none (internal)\n', staged: [] });
  const fix = decide({ message: 'fix: a crash\n', staged: [] });
  ok(!feat.ok && excused.ok && fix.ok, 'whatsnew decide rejects a feat with no New tab entry');
}

async function checkEvidence() {
  const { decide } = await import('../check-evidence-commit.mjs');
  const onMain = decide({ message: 'test: add a gate\n', branch: 'main' });
  const withLine = decide({ message: 'test: add a gate\n\nEvidence: npm run test:rules\n', branch: 'main' });
  const onBranch = decide({ message: 'test: add a gate\n', branch: 'cursor/poteto-pyramid-f991' });
  ok(!onMain.ok && withLine.ok && onBranch.ok, 'Evidence is required only on main');
}

function checkHook() {
  const text = readFileSync(join(repoDir, 'tools', 'hooks', 'commit-msg'), 'utf8');
  ok(text.includes('test-no-client-codes.mjs'), 'commit-msg still runs the client-code check');
  ok(text.includes('check-whatsnew-commit.mjs'), 'commit-msg still runs the New tab check');
  ok(text.includes('check-evidence-commit.mjs') && text.includes('main'), 'commit-msg requires Evidence on main');
}

async function checkEngineDiff() {
  const { engineDiffOutsideFloatFix } = await import('../engineGuard.mjs');
  const diff = engineDiffOutsideFloatFix();
  ok(diff == null || diff === '', 'engine.js has no unsanctioned diff against HEAD');
}

function negativeControl() {
  const base = 'const a = 1;\n';
  const grown = base + '// another line\n';
  ok(commentLines(grown) > commentLines(base), 'the comment counter sees one added comment line');
  ok(clockCalls('const t = Date.now();\n') === 1, 'the clock counter sees Date.now');
  ok(clockCalls('// Date.now()\n') === 0, 'a clock call inside a comment does not count');
}

const measured = measure(join(appDir, 'src'));
console.log('rules (' + (all ? 'all' : 'structural') + ')');
negativeControl();
for (const rule of rules) {
  if (rule.kind === 'ratchet-count') checkRatchet(rule, measured);
  else if (rule.kind === 'ban-call') checkBanCall(rule);
  else if (rule.kind === 'ban-import') checkBanImport(rule);
  else if (rule.kind === 'require-file') { /* checked after the loop */ }
  else if (rule.kind === 'script') await runScript(rule);
  else ok(false, 'unknown kind ' + rule.kind);
}

// require-file is checked here so a missing path fails even if the loop above treated it loosely
for (const rule of rules) {
  if (rule.kind !== 'require-file') continue;
  let exists = true;
  try { readFileSync(join(repoDir, rule.path)); } catch { exists = false; }
  ok(exists, rule.id + ': ' + rule.path + ' exists');
}

console.log(failed ? '\n' + failed + ' rule(s) failed' : '\nrules passed (' + measured.commentLines + ' comment lines, ' + measured.analysisClocks + ' analysis clocks)');
process.exit(failed ? 1 : 0);
