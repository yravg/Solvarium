// IFC / BIM 3D step 1 (docs/roadmap/ifc-bim-3d.md): the CadCraft engine pin and its build output.
// Pure checks always run; the real output checks run when this machine built app/public/cadcraft (node scripts/build-cadcraft.mjs).
// Run: node scripts/test-cadcraft-pin.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as B from './build-cadcraft.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('the pin file names one upstream commit');
const pin = B.readPin();
ok(/^[0-9a-f]{40}$/.test(pin.commit), 'commit is a full sha');
eq([pin.repo, pin.tag, pin.licence], ['https://github.com/getcadcraft/bimcraft', 'bimcraft-v0.8.1', 'Apache-2.0'], 'repo, tag and licence');
eq(pin.patches, [], 'no patch on upstream');
for (const bad of [{}, { ...pin, commit: 'abc' }, { ...pin, repo: 'https://example.com/x' }, { ...pin, patches: undefined }]) {
  assert.throws(() => B.validatePin(bad)); n++;
}

console.log('only the engine, manifold-3d and the licence files may land in the output');
for (const f of ['LICENSE', 'NOTICE', 'cadcraft.build.json', 'ifc/api.js', 'ifc/schema-ifc4x3.js', 'manifold-3d/manifold.js', 'manifold-3d/manifold.wasm', 'manifold-3d/LICENSE', 'manifold-3d/SOURCE.txt'])
  ok(B.allowedFile(f), f + ' is allowed');
for (const f of ['web-ifc/web-ifc.wasm', 'web-ifc-api.js', 'ifc/sub/x.js', 'viewer3d.js', 'three/three.module.js', 'ifc/../x.js', 'manifold-3d/manifold.d.ts'])
  ok(!B.allowedFile(f), f + ' is refused');
ok(B.copyleft('/* SPDX-License-Identifier: MPL-2.0 */') && B.copyleft('Mozilla Public License, v. 2.0'), 'MPL text is found');
ok(!B.copyleft('/* SPDX-License-Identifier: Apache-2.0 */ a web-ifc-shaped API'), 'naming web-ifc is not copying it');

console.log('the output check: index, stamp, commit');
{
  const dir = mkdtempSync(join(tmpdir(), 'cc-'));
  try {
    ok(/api\.js/.test(B.checkOutput(dir, pin.commit).reason), 'an empty folder is no output');
    mkdirSync(join(dir, 'ifc')); writeFileSync(join(dir, 'ifc', 'api.js'), '');
    ok(/cadcraft\.build\.json/.test(B.checkOutput(dir, pin.commit).reason), 'no stamp is not proven');
    B.writeStamp(dir, { ...pin, commit: '0'.repeat(40) });
    ok(/pin is a538e4330319/.test(B.checkOutput(dir, pin.commit).reason), 'a stamp for another commit is stale');
    B.writeStamp(dir, pin);
    ok(/LICENSE/.test(B.checkOutput(dir, pin.commit).reason), 'no LICENSE is refused');
    writeFileSync(join(dir, 'LICENSE'), 'Apache'); writeFileSync(join(dir, 'NOTICE'), 'n');
    ok(/manifold-3d/.test(B.checkOutput(dir, pin.commit).reason), 'missing manifold runtime is refused');
    mkdirSync(join(dir, 'manifold-3d'));
    for (const file of ['LICENSE', 'SOURCE.txt', 'manifold.js', 'manifold.wasm']) writeFileSync(join(dir, 'manifold-3d', file), '');
    eq(B.checkOutput(dir, pin.commit), { ok: true, commit: pin.commit, reason: '' }, 'stamp at the pin plus licence files is current');
    mkdirSync(join(dir, 'web-ifc')); writeFileSync(join(dir, 'web-ifc', 'web-ifc.wasm'), '');
    ok(/web-ifc\/web-ifc\.wasm/.test(B.checkOutput(dir, pin.commit).reason), 'a stray upstream folder fails the check');
    rmSync(join(dir, 'web-ifc'), { recursive: true });
    writeFileSync(join(dir, 'ifc', 'x.js'), '// SPDX-License-Identifier: MPL-2.0');
    ok(/copyleft/.test(B.checkOutput(dir, pin.commit).reason), 'an MPL file fails the check');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log('the cache and the output are never tracked');
const repo = join(B.APP, '..');
const ign = spawnSync('git', ['-C', repo, 'check-ignore', 'app/.cadcraft/src/x', 'app/public/cadcraft/ifc/api.js'], { encoding: 'utf8' });
eq(ign.stdout.trim().split(/\r?\n/).length, 2, 'both paths are gitignored');
eq(spawnSync('git', ['-C', repo, 'ls-files', 'app/.cadcraft', 'app/public/cadcraft'], { encoding: 'utf8' }).stdout.trim(), '', 'nothing under them is tracked');

console.log('the real output');
if (existsSync(join(B.OUT, 'ifc', 'api.js'))) {
  const r = B.checkOutput(B.OUT, pin.commit);
  ok(r.ok, 'app/public/cadcraft is the pinned build (' + (r.reason || pin.commit.slice(0, 12)) + ')');
  ok(/Apache License/.test(readFileSync(join(B.OUT, 'LICENSE'), 'utf8')), 'LICENSE is Apache-2.0');
  ok(existsSync(join(B.OUT, 'manifold-3d', 'manifold.wasm')), 'manifold-3d wasm is there');
  ok(B.outputFiles(B.OUT).filter(f => f.startsWith('ifc/')).length >= 20, 'the whole engine folder is there');
} else console.log('SKIP  no app/public/cadcraft output (node scripts/build-cadcraft.mjs)');

console.log(`\ntest-cadcraft-pin: ${n} checks passed`);
