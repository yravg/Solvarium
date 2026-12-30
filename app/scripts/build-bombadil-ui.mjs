import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../', import.meta.url));
const patchPath = join(app, 'bombadil', 'runner-drain.patch');
const revision = '4caf7967ef641e6042f058b03158f947b83e4aba';
const archiveDigest = '751b836c3bd727a24528599a0b9b61a5497ea9c9a85c10ca05c88ec3dcaefb1f';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed with ' + (result.signal ?? result.status));
}

export async function buildBombadilUi() {
  const key = [revision, sha256(readFileSync(patchPath)), process.platform, process.arch].join('-');
  const cache = join(app, 'node_modules', '.cache', 'solvarium-bombadil');
  const name = process.platform === 'win32' ? 'bombadil.exe' : 'bombadil';
  const executable = join(cache, key, name);
  if (existsSync(executable)) return executable;
  mkdirSync(cache, { recursive: true });
  const build = mkdtempSync(join(cache, 'build-'));
  try {
    const response = await fetch('https://codeload.github.com/antithesishq/bombadil/tar.gz/' + revision);
    if (!response.ok) throw new Error('Bombadil source download failed with HTTP ' + response.status);
    const archive = Buffer.from(await response.arrayBuffer());
    if (sha256(archive) !== archiveDigest) throw new Error('Bombadil source archive digest mismatch');
    const tar = join(build, 'source.tar.gz');
    writeFileSync(tar, archive);
    run('tar', ['-xzf', tar, '--strip-components=1'], build);
    run('git', ['init', '--quiet'], build);
    run('git', ['apply', patchPath], build);
    const target = join(build, 'target');
    run('cargo', ['build', '--locked', '--release', '--no-default-features', '-p', 'bombadil-cli'], build,
      { ...process.env, CARGO_TARGET_DIR: target, BOMBADIL_UI_RUNNER_ONLY: '1' });
    mkdirSync(dirname(executable), { recursive: true });
    const staged = join(build, name);
    copyFileSync(join(target, 'release', name), staged);
    if (!existsSync(executable)) renameSync(staged, executable);
    return executable;
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(await buildBombadilUi());
}
