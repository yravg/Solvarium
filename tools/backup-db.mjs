#!/usr/bin/env node
// Timestamped backup of the server database (accounts, projects, versions and every other record live in it).
//   node tools/backup-db.mjs <backup-dir> [<db file>] [--keep N]
// No db file: DATABASE_URL (postgres://...) from the environment. Writes schedmate-YYYY-MM-DD.db|.dump (one per UTC day,
// SCHEDMATE_BACKUP_KEY set = .enc) via server/backup.mjs, then keeps the newest N (default 30) files.
// The backup dir must be OUTSIDE this repository (a backup in git is a leak); ALLOW_IN_REPO=1 overrides, for tests only.
// Off-box copy (another machine, a bucket) is the owner's job: this tool only makes the files.
import { resolve, relative, isAbsolute } from 'node:path';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { backup, listBackups } from '../server/backup.mjs';
import { isPgUrl } from '../server/db/index.mjs';

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const inRepo = (dir) => { const r = relative(REPO, resolve(dir)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

export async function backupDb(dir, target, keep = 30) {
  if (!dir) throw new Error('usage: node tools/backup-db.mjs <backup-dir> [<db file>] [--keep N]');
  if (inRepo(dir) && process.env.ALLOW_IN_REPO !== '1') throw new Error(`refusing to write backups inside the repository (${resolve(dir)}); give a folder outside it`);
  if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep must be a whole number of 1 or more');
  const res = await backup(target || process.env.DATABASE_URL, resolve(dir));
  const old = listBackups(resolve(dir)).slice(0, -keep); // sorted oldest first
  for (const b of old) rmSync(b.file);
  return { ...res, removedOld: old.map(b => b.day) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const a = process.argv.slice(2); let keep = 30;
  const k = a.indexOf('--keep'); if (k >= 0) { keep = Number(a[k + 1]); a.splice(k, 2); }
  const [dir, file] = a;
  if (!file && !isPgUrl(process.env.DATABASE_URL)) { console.error('give a SQLite db file, or set DATABASE_URL to a postgres:// URL'); process.exit(2); }
  try { console.log(JSON.stringify(await backupDb(dir, file, keep), null, 2)); }
  catch (e) { console.error(e.message); process.exit(1); }
}
