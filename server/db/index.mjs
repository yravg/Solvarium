// One small database layer for the API (decision D1: PostgreSQL on the VPS, SQLite for local use, the single-file
// build and CI). The driver is chosen by the target:
//   openDb('postgres://user:pw@host/db')  -> PostgreSQL through the `pg` package
//   openDb('schedmate.db' | ':memory:')   -> node:sqlite, exactly as before
//   databaseTarget(fileArg)               -> DATABASE_URL when it is a postgres URL, else the SQLite file
// Every call is async and has the same shape on both drivers; SQL is written once with `?` placeholders.
//   await db.all(sql, ...params)   -> rows            await db.get(sql, ...params) -> row | undefined
//   await db.run(sql, ...params)   -> { changes }     await db.exec(sql)           (several statements, no params)
//   await db.tx(async (t) => ...)  -> the result; commits when fn returns, rolls back when it throws
//   await db.close()
// Insert + id: `INSERT ... RETURNING id` through get() (both dialects). Upsert / skip duplicates: ON CONFLICT.
// The reserved word `user` is always written "user" in SQL.
// Dialect helpers on every handle: dialect, forUpdate (' FOR UPDATE' on PostgreSQL, '' on SQLite: append it to a
// SELECT inside tx to lock the rows it reads), bin (' COLLATE "C"' on PostgreSQL so text ORDER BY is byte order like
// SQLite), lockAccount(id) (the per-account write lock, see below), isUnique(err), tables(), columns(table).
//
// Transactions and locking. SQLite: BEGIN IMMEDIATE takes the one write lock for the whole database at BEGIN, and an
// in-process queue stops other statements of this connection from running inside an open transaction. PostgreSQL:
// a pooled connection per transaction (READ COMMITTED) and ROW locks: `await t.lockAccount(accountId)` locks the
// accounts row (SELECT ... FOR UPDATE), so two imports for one account queue behind each other while other accounts
// carry on. On SQLite lockAccount is a no-op because BEGIN IMMEDIATE already serialises every writer.
// Inside tx(fn), calls on the outer `db` also run on the transaction (AsyncLocalStorage), so a helper that closes
// over `db` cannot step outside it; pass `t` where it is easy anyway.
import { migrate } from './migrate.mjs';
import { openSqlite } from './sqlite.mjs';
import { openPostgres } from './postgres.mjs';

export const isPgUrl = (s) => /^postgres(ql)?:\/\//i.test(String(s || ''));

/** What the API process opens: DATABASE_URL when it is a postgres URL, else the given SQLite file (default schedmate.db). */
export function databaseTarget(fileArg, env = process.env) {
  return isPgUrl(env.DATABASE_URL) ? env.DATABASE_URL : (fileArg || 'schedmate.db');
}

/** Open (and migrate) a database. opts (PostgreSQL only): { schema } use that schema; { scratch: true } a private
 *  throwaway schema, dropped by close() (tests); { max } pool size.
 *  opts.migrate === false skips the migrations (the migrate CLI runs them itself). */
export async function openDb(target = ':memory:', opts = {}) {
  const db = isPgUrl(target) ? await openPostgres(target, opts) : openSqlite(target);
  if (opts.migrate === false) return db;
  try { await migrate(db); } catch (e) { await db.close().catch(() => {}); throw e; }
  return db;
}

/** The throwaway database the server test suites use: in-memory SQLite, or a private schema when DATABASE_URL is a postgres URL. */
export const openTestDb = (opts = {}) => isPgUrl(process.env.DATABASE_URL) ? openDb(process.env.DATABASE_URL, { scratch: true, ...opts }) : openDb(':memory:');
