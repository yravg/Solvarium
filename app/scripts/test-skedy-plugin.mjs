// plugins/skedy guard: generated references match the packs, the pstack checker passes (when python and the
// checker exist), every principle / playbook is named and present, and the CLI runs.
// Run: node scripts/test-skedy-plugin.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.resolve(APP, '..', 'plugins', 'skedy');
const MODE = path.join(PLUGIN, 'skills', 'skedy-mode');
const CHECKER = path.join(os.homedir(), '.claude', 'skills', 'yra-sk-likepstack', 'scripts', 'check_plugin.py');
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL ' + msg); } };
const node = (...a) => spawnSync(process.execPath, a, { cwd: APP, encoding: 'utf8' });

// 1. generated files current
const b = node('scripts/build-skedy-plugin.mjs', '--check');
ok(b.status === 0, 'build-skedy-plugin --check: ' + (b.stderr || b.stdout).trim());
console.log('build --check: ' + (b.status === 0 ? b.stdout.trim() : 'out of date'));

// 2. pstack checker
const py = spawnSync('python', ['-I', '-c', 'pass']);
if (py.status === 0 && fs.existsSync(CHECKER)) {
  const c = spawnSync('python', ['-I', CHECKER, PLUGIN], { encoding: 'utf8' });
  ok(c.status === 0, 'check_plugin.py: ' + c.stdout.trim());
  console.log('check_plugin.py: ' + c.stdout.trim().split('\n').pop());
} else console.log('SKIP check_plugin.py (python or checker missing)');

// 3. every principle and playbook is named in skedy-mode, and every named file exists
const text = fs.readFileSync(path.join(MODE, 'SKILL.md'), 'utf8');
for (const sub of ['principles', 'playbooks']) {
  const onDisk = fs.readdirSync(path.join(MODE, sub)).filter(f => f.endsWith('.md'));
  for (const f of onDisk) ok(text.includes('`' + f + '`'), `${sub}/${f} not named in skedy-mode`);
}
for (const m of text.matchAll(/File: `([\w.-]+\.md)`/g)) {
  ok(['principles', 'playbooks'].some(s => fs.existsSync(path.join(MODE, s, m[1]))), `skedy-mode names ${m[1]} but no such file`);
}

// 4. no client data markers or secrets in the plugin
const bad = /\b(sk-[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]\s*\S+)/i;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(PLUGIN)) ok(!bad.test(fs.readFileSync(f, 'utf8')), `secret-like text in ${path.relative(PLUGIN, f)}`);

// 5. CLI
const packs = node('scripts/skedy.mjs', 'packs');
ok(packs.status === 0, 'skedy.mjs packs exit ' + packs.status);
ok(/^id\s+label\s+calendar\s+cadence\s+contracts/m.test(packs.stdout) || /not available yet/.test(packs.stdout), 'skedy.mjs packs header');
const sc = node('scripts/skedy.mjs', 'scenario', 'reuse-total');
ok(sc.status === 0, 'skedy.mjs scenario exit ' + sc.status);
ok(/^scenario\s+stage\s+passes/m.test(sc.stdout) || /not available yet/.test(sc.stdout), 'skedy.mjs scenario header');
const missing = node('scripts/skedy.mjs', 'review', 'definitely-missing.xer');
ok(missing.status !== 0 && /file not found/.test(missing.stderr), 'review refuses a missing path');

console.log(fail ? `\nFAILED ${fail}` : '\nskedy plugin: all checks pass.');
process.exit(fail ? 1 : 0);
