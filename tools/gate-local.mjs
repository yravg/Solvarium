#!/usr/bin/env node
// Run a GitHub Actions job here instead of on GitHub's billed runners (owner, 2026-11-15: "Avoid using github billing, do by ourself").
// It reads the job from the workflow file itself, so it cannot drift from CI: same steps, same order, same env, same working directory.
//   node tools/gate-local.mjs                         poteto gate (.github/workflows/poteto-gate.yml, job "gate")
//   node tools/gate-local.mjs --workflow test --job test
//   --port 33133      run the dev-server steps on another port (when 33033 is busy)
//   --keep-going      run every step even after a failure (CI stops at the first)
//   --input long=true a workflow_dispatch input (a pull_request run has none: `${{ inputs.x }}` is empty)
// Skipped: `uses:` steps (checkout and setup-node: this checkout and this Node are used) and `npx playwright install --with-deps`
// when a Playwright Chromium already launches here. Needs python3 with PyYAML to read the workflow (`pip3 install pyyaml` on a Mac).
// Ends with an "Evidence:" line for the merge commit or the pull request.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, hostname } from 'node:os';
import { join, resolve } from 'node:path';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const flag = (name) => process.argv.includes(`--${name}`);
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const wfName = arg('workflow', 'poteto-gate'), jobName = arg('job', 'gate'), port = arg('port', null), keepGoing = flag('keep-going');
const wfFile = join(root, '.github', 'workflows', wfName.endsWith('.yml') ? wfName : `${wfName}.yml`);

let wf;
try {
  wf = JSON.parse(execFileSync('python3', ['-c', 'import sys,json,yaml;print(json.dumps(yaml.safe_load(open(sys.argv[1]))))', wfFile], { encoding: 'utf8' }));
} catch (e) {
  console.error(`cannot read ${wfFile}: ${String(e.stderr || e.message).trim().split('\n').pop()}\n(needs python3 with PyYAML: pip3 install pyyaml)`);
  process.exit(2);
}
const job = wf.jobs?.[jobName];
if (!job) { console.error(`no job "${jobName}" in ${wfFile}`); process.exit(2); }
const cwd = resolve(root, job.defaults?.run?.['working-directory'] || '.');
// GitHub expressions, filled as a pull_request run fills them: inputs are empty unless given (--input long=true),
// env.X from the job env, a few github.* values, secrets empty. Anything else is empty and named in a warning.
const inputs = Object.fromEntries(process.argv.flatMap((a, i) => (a === '--input' ? [process.argv[i + 1].split('=')] : [])).map(([k, ...v]) => [k, v.join('=')]));
const ghVal = { 'github.event_name': 'pull_request', 'github.workspace': root, 'github.repository': '' };
const expr = (s) => String(s).replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_, e) => {
  if (e.startsWith('inputs.')) return inputs[e.slice(7)] ?? '';
  if (e.startsWith('env.')) return process.env[e.slice(4)] ?? job.env?.[e.slice(4)] ?? '';
  if (e in ghVal) return ghVal[e];
  if (!e.startsWith('secrets.')) console.warn(`(gate-local: \${{ ${e} }} has no local value; using "")`);
  return '';
});
const swapPort = (s) => expr(port ? String(s).replaceAll('33033', port) : String(s));
const env = { ...process.env, CI: 'true', ...Object.fromEntries(Object.entries(job.env || {}).map(([k, v]) => [k, swapPort(v)])) };
env.GITHUB_STEP_SUMMARY ||= join(mkdtempSync(join(tmpdir(), 'gate-local-')), 'summary.md');
env.GITHUB_OUTPUT ||= join(tmpdir(), `gate-local-out-${process.pid}`);

const chromiumHere = () => {
  for (const from of [join(cwd, 'package.json'), import.meta.url]) {
    try { return Boolean(createRequire(from)('playwright').chromium.executablePath()); } catch { /* try the next */ }
  }
  return false;
};
const steps = (job.steps || []).map((s, i) => ({ n: i + 1, name: s.name || String(s.run || s.uses).split('\n')[0], run: s.run, uses: s.uses, env: s.env || {} }));
const sha = execFileSync('git', ['rev-parse', '--short=9', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim() !== '';
console.log(`${wfName} / ${jobName} on ${sha}${dirty ? ' (with uncommitted changes)' : ''}, in ${cwd}${port ? `, port ${port}` : ''}`);

// Each step gets its own process group, so a server a step starts in the background is stopped at the end.
const groups = [];
const stopAll = () => { for (const pid of groups) { try { process.kill(-pid, 'SIGTERM'); } catch { /* already gone */ } } };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
const run = (script, stepEnv) => new Promise((done) => {
  const child = spawn('bash', ['-eo', 'pipefail', '-c', swapPort(script)], { cwd, env: { ...env, ...stepEnv }, stdio: 'inherit', detached: true });
  groups.push(child.pid);
  child.on('exit', (code, signal) => done(code ?? (signal ? 1 : 0)));
});

const results = [];
let failed = false;
for (const s of steps) {
  if (s.uses) { results.push({ ...s, state: 'skip', why: `uses ${s.uses}: this checkout and this Node` }); continue; }
  if (failed && !keepGoing) { results.push({ ...s, state: 'not run' }); continue; }
  if (/playwright install/.test(s.run) && chromiumHere()) { results.push({ ...s, state: 'skip', why: 'Playwright Chromium already here' }); continue; }
  console.log(`\n▶ ${s.n}. ${s.name}`);
  const t0 = Date.now();
  const code = await run(s.run, s.env);
  results.push({ ...s, state: code === 0 ? 'pass' : 'FAIL', secs: ((Date.now() - t0) / 1000).toFixed(1) });
  if (code !== 0) failed = true;
}
stopAll();

const mark = { pass: '✓', FAIL: '✗' };
console.log('\n' + results.map((r) => `${mark[r.state] || '·'} ${String(r.n).padStart(2)}. ${r.name}  ${r.state}${r.secs ? ` (${r.secs} s)` : ''}${r.why ? ` (${r.why})` : ''}`).join('\n'));
const ran = results.filter((r) => r.state === 'pass' || r.state === 'FAIL');
const where = process.env.CLAUDE_CODE_REMOTE ? 'a Claude cloud session' : hostname();
const evidence = `Evidence: node tools/gate-local.mjs (${wfName} / ${jobName}) on ${sha}${dirty ? '+changes' : ''}: ${ran.filter((r) => r.state === 'pass').length}/${ran.length} steps passed, ${where}, ${new Date().toISOString().slice(0, 16)}Z`;
console.log(`\n${failed ? 'FAIL' : 'PASS'} ${wfName} / ${jobName}\n${evidence}`);
writeFileSync(join(tmpdir(), `gate-local-${sha}.txt`), evidence + '\n');
process.exit(failed ? 1 : 0);
