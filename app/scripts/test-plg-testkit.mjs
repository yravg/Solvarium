// PLG-024: the extension test kit (scripts/solvarium-ext.mjs test). A deterministic sample passes on both fixture projects (construction demo,
// 1km road #5), a sample that uses Math.random or the clock fails as not deterministic, a command that throws fails, windows are listed as not
// run, a .solx reads the same as its folder, and the CLI exit codes hold. Every first-party pack under app/extensions/ must pass (none yet: skip).
//   node scripts/test-plg-testkit.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadExtension, fixtureProjects, testExtension } from './solvarium-ext.mjs';
import { writeSolx } from '../src/plugins/solx.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const HERE = path.dirname(fileURLToPath(import.meta.url)), FIX = path.join(HERE, 'plg-fixtures');
const enc = (s) => new TextEncoder().encode(s);

const projects = fixtureProjects();
ok(projects[0].name === 'construction demo', 'the construction demo is a fixture project');
if (projects.length < 2) console.log('note: 1km road #5 demo not found, the kit runs on the construction demo only');
const one = projects.slice(0, 1);

// ---------- the deterministic sample passes ----------
const tags = loadExtension(path.join(FIX, 'acme-tags'));
ok(tags.ok && tags.manifest.key === 'acme.tags', 'the sample folder loads | ' + (tags.errors || []).join('; '));
{
  const r = await testExtension(tags, { projects });
  const cmds = r.rows.filter(x => x.kind.startsWith('command'));
  ok(r.ok && cmds.length === 2 * projects.length && cmds.every(x => x.status === 'pass' && /^[0-9a-f]{16}$/.test(x.hash)), 'every command passes on every fixture project | ' + JSON.stringify(r.rows));
  ok(r.rows.some(x => x.kind === 'window' && x.id === 'board' && x.status === 'not run'), 'a window is listed as not run');
  ok(new Set(cmds.filter(x => x.id === 'tag').map(x => x.hash)).size === cmds.filter(x => x.id === 'tag').length || projects.length === 1, 'different projects give different hashes');
  const again = await testExtension(tags, { projects: one });
  ok(again.rows[0].hash === r.rows[0].hash, 'the hash is the same across kit runs');
  const winOnly = { manifest: { ...tags.manifest, commands: [] }, files: tags.files };
  ok((await testExtension(winOnly, { projects: one })).ok && !(await testExtension(winOnly, { projects: one, strict: true })).ok, 'a windows-only pack passes, and fails with --strict (nothing exercised)');
}

// ---------- nondeterministic samples fail ----------
{
  const dice = loadExtension(path.join(FIX, 'acme-dice'));
  const r = await testExtension(dice, { projects: one });
  ok(dice.ok && !r.ok && r.rows.every(x => x.status === 'fail' && /not deterministic/.test(x.note)), 'Math.random fails as not deterministic | ' + JSON.stringify(r.rows));
  const clock = { manifest: { ...dice.manifest, key: 'acme.clock' }, files: { 'roll.js': enc('await sol.activities.list(); return { at: Date.now() + Math.floor(performance.now() * 1000) };') } };
  const c = await testExtension(clock, { projects: one });
  ok(!c.ok && /not deterministic/.test(c.rows[0].note), 'a result from the clock fails | ' + c.rows[0].note);
  const bad = { manifest: dice.manifest, files: { 'roll.js': enc('await sol.activities.get("NOPE"); return 1;') } };
  const b = await testExtension(bad, { projects: one });
  ok(!b.ok && /^failed: NOT_FOUND/.test(b.rows[0].note), 'a command that fails, fails the kit even when it fails the same way twice | ' + b.rows[0].note);
  const denied = { manifest: { ...dice.manifest, scopes: ['schedule:read'] }, files: dice.files };
  ok(!(await testExtension(denied, { projects: one })).ok, 'a call outside the scopes fails the kit (the real guard is in front)');
}

// ---------- .solx and the CLI ----------
const tmp = path.join(os.tmpdir(), 'plg-testkit-' + process.pid + '.solx');
try {
  fs.writeFileSync(tmp, writeSolx(tags.manifest, tags.files));
  const s = loadExtension(tmp);
  ok(s.ok && (await testExtension(s, { projects: one })).rows[0].hash === (await testExtension(tags, { projects: one })).rows[0].hash, 'a .solx gives the same hash as its folder');
} finally { fs.rmSync(tmp, { force: true }); }
ok(!loadExtension(HERE).ok && /has no solvarium-extension.json/.test(loadExtension(HERE).errors[0]), 'a folder without a manifest is an error');
const cli = (...a) => spawnSync(process.execPath, [path.join(HERE, 'solvarium-ext.mjs'), ...a], { encoding: 'utf8' });
ok(cli().status === 2 && cli('test', HERE).status === 2, 'usage and an unreadable package exit 2');
const cd = cli('test', path.join(FIX, 'acme-dice'));
ok(cd.status === 1 && /FAIL/.test(cd.stdout), 'the CLI exits 1 on a nondeterministic sample');
const ct = cli('test', path.join(FIX, 'acme-tags'), '--json');
ok(ct.status === 0 && JSON.parse(ct.stdout).ok === true, 'the CLI exits 0 on the deterministic sample, --json is JSON');

// ---------- first-party packs (app/extensions/<pack>/) ----------
const FIRST = path.join(HERE, '..', 'extensions');
const packs = fs.existsSync(FIRST) ? fs.readdirSync(FIRST).filter(n => fs.existsSync(path.join(FIRST, n, 'solvarium-extension.json'))) : [];
if (!packs.length) console.log('skip: no first-party packs under app/extensions/');
for (const n of packs) {
  const x = loadExtension(path.join(FIRST, n)), r = x.ok ? await testExtension(x, { projects }) : { ok: false, rows: [] };
  ok(x.ok && r.ok, 'first-party pack ' + n + ' passes the kit | ' + ((x.errors || []).join('; ') || JSON.stringify(r.rows.filter(y => y.status === 'fail'))));
}

console.log(`plg-testkit: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
