// SolvariumMCP package build: zip + out folder, install-session sees catalog tools.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = join(REPO, 'app');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

const out = mkdtempSync(join(tmpdir(), 'solv-mcp-out-'));
const zip = join(out, 'SolvariumMCP.zip');
const dest = join(out, 'pkg');
const build = spawnSync(process.execPath, [join(APP, 'scripts', 'build-solvarium-mcp.mjs'), '--out', dest, '--zip', zip], { encoding: 'utf8', cwd: APP });
ok(build.status === 0, 'build-solvarium-mcp exits 0');
ok(existsSync(join(dest, '.claude-plugin', 'plugin.json')), 'out has plugin.json');
ok(existsSync(join(dest, 'skills', 'solvarium', 'SKILL.md')), 'out has solvarium skill');
ok(existsSync(join(dest, 'ONE_SHOT.md')) && existsSync(join(dest, 'INSTALL.md')), 'out has ONE_SHOT and INSTALL');
ok(existsSync(join(dest, 'PARITY-QUICKSTART.md')), 'out has PARITY-QUICKSTART for clone agents');
ok(existsSync(join(dest, 'LEFT-NAV.md')), 'out has LEFT-NAV for Clausarium navigator');
ok(existsSync(join(dest, 'RIGHT-PANE.md')), 'out has RIGHT-PANE for inspector model');
ok(existsSync(join(dest, 'scripts', 'install-session.mjs')), 'out has install-session.mjs');
ok(existsSync(zip) && readFileSync(zip).length > 1000, 'zip is non-empty');

const unzipped = unzipSync(readFileSync(zip));
ok(unzipped['.claude-plugin/plugin.json'] && unzipped['skills/solvarium/SKILL.md'], 'zip root has plugin + skill');
ok(unzipped['ONE_SHOT.md'] && unzipped['package.json'], 'zip root has ONE_SHOT and package.json');
ok(unzipped['PARITY-QUICKSTART.md'], 'zip root has PARITY-QUICKSTART');
ok(unzipped['LEFT-NAV.md'], 'zip root has LEFT-NAV');
ok(unzipped['RIGHT-PANE.md'], 'zip root has RIGHT-PANE');

const install = spawnSync(process.execPath, [join(dest, 'scripts', 'install-session.mjs')], {
  encoding: 'utf8', env: { ...process.env, SOLVARIUM_ROOT: REPO },
});
ok(install.status === 0 && /solv\.catalog\.summary/.test(install.stdout), 'install-session lists catalog tools');
ok(/claude --plugin-dir/.test(install.stdout), 'install-session prints claude --plugin-dir');

rmSync(out, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
