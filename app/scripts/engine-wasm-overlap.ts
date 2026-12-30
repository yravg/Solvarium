import assert from 'node:assert/strict';
import childProcess, { type SpawnSyncOptions } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const run = childProcess.spawnSync;
const cli = fileURLToPath(new URL('./solvarium-ext.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./plg-fixtures/acme-dice', import.meta.url));

const typeFlags = process.execArgv.filter(arg => arg === '--experimental-strip-types' || arg === '--experimental-transform-types');

function spawnWithOverlap(command: string, args: readonly string[], options?: SpawnSyncOptions) {
  if (args.includes('--out-dir') && args.includes('--no-typescript')) {
    const result = run(process.execPath, [...typeFlags, cli, 'test', fixture], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.error?.message || result.stderr || result.stdout);
    assert.match(result.stdout, /^FAIL$/m);
    console.log('Extension CLI rejected the random fixture during the isolated rebuild');
  }
  return run(command, args, options);
}
childProcess.spawnSync = spawnWithOverlap as typeof run;
syncBuiltinESMExports();
