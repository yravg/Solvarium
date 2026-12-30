import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const run = childProcess.spawnSync;
const cli = fileURLToPath(new URL('./solvarium-ext.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./plg-fixtures/acme-dice', import.meta.url));

childProcess.spawnSync = (command, args, options) => {
  if (args.includes('--out-dir') && args.includes('--no-typescript')) {
    const result = run(process.execPath, [cli, 'test', fixture], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.error?.message || result.stderr || result.stdout);
    assert.match(result.stdout, /^FAIL$/m);
    console.log('Extension CLI rejected the random fixture during the isolated rebuild');
  }
  return run(command, args, options);
};
syncBuiltinESMExports();
