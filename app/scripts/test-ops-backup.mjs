// Self-test of tools/backup-db.mjs and tools/restore-test.mjs on a throwaway SQLite database (never a real one).
// Usage: node scripts/test-ops-backup.mjs   (npm run test:ops-backup)
import { mkdtempSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../../server/db/index.mjs';
import { backupDb, inRepo } from '../../tools/backup-db.mjs';
import { restoreCheck } from '../../tools/restore-test.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tmp = mkdtempSync(join(tmpdir(), 'solv-ops-backup-'));
try {
  const dbFile = join(tmp, 'live.db'), dir = join(tmp, 'off-box');
  const db = await openDb(dbFile);
  await db.run("INSERT INTO accounts (name, created_at) VALUES ('Org A', '2026-09-01')");
  await db.run("INSERT INTO accounts (name, created_at) VALUES ('Org B', '2026-09-01')");
  await db.close();

  const repo = fileURLToPath(new URL('../..', import.meta.url));
  ok(inRepo(join(repo, 'x')) && !inRepo(tmp), 'the repo folder counts as inside the repo, a temp folder does not');
  ok(await backupDb(join(repo, 'backups-x'), dbFile).then(() => false, () => true), 'a backup folder inside the repo is refused');

  const r = await backupDb(dir, dbFile, 2);
  ok(r.bytes > 0 && readdirSync(dir).some(f => /^schedmate-\d{4}-\d{2}-\d{2}\.db$/.test(f)), 'backup writes a timestamped file outside the repo');

  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  for (const n of [1, 2, 3]) copyFileSync(r.file, join(dir, `schedmate-${day(n)}.db`));
  const k = await backupDb(dir, dbFile, 2);
  ok(readdirSync(dir).filter(f => f.endsWith('.db')).length === 2 && k.removedOld.length === 2 && readdirSync(dir).some(f => f.includes(day(0))), '--keep 2 leaves the newest 2 files, today included');

  const good = await restoreCheck(dir, dbFile);
  ok(good.pass && good.mismatch.length === 0 && good.checks.rows.accounts === 2, 'restore into a scratch copy passes and row counts match the live database');

  const live = await openDb(dbFile);
  await live.run("INSERT INTO accounts (name, created_at) VALUES ('Org C', '2026-09-02')");
  await live.close();
  const drift = await restoreCheck(dir, dbFile);
  ok(!drift.pass && drift.mismatch.some(m => m.table === 'accounts' && m.live === 3 && m.restored === 2), 'a row missing from the backup is reported as a count mismatch');

  const bad = await backupDb(join(tmp, 'x'), dbFile, 0).then(() => false, () => true);
  ok(bad, '--keep below 1 is refused');
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
