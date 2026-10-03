// SQLite driver (node:sqlite, built into Node, no dependency). See index.mjs for the contract.
import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';

const bind = (params) => params.map(p => (p === undefined ? null : p));

export function openSqlite(file = ':memory:') {
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  const als = new AsyncLocalStorage();
  let tail = Promise.resolve(); // FIFO of transactions and single statements on this one connection
  const exclusive = (fn) => { const p = tail.then(() => fn()); tail = p.then(() => {}, () => {}); return p; };

  const direct = {
    all: (sql, ...p) => raw.prepare(sql).all(...bind(p)),
    get: (sql, ...p) => raw.prepare(sql).get(...bind(p)),
    run: (sql, ...p) => ({ changes: Number(raw.prepare(sql).run(...bind(p)).changes) }),
    exec: (sql) => { raw.exec(sql); },
  };
  const info = {
    dialect: 'sqlite', forUpdate: '', bin: '',
    isUnique: (e) => /UNIQUE constraint failed/i.test(String(e && e.message)),
  };
  const helpers = (h) => ({
    ...info,
    lockAccount: async () => {}, // BEGIN IMMEDIATE already holds the write lock for the whole database
    tables: async () => (await h.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map(r => r.name),
    columns: async (t) => (await h.all(`PRAGMA table_info("${String(t).replace(/"/g, '')}")`)).map(c => c.name),
  });

  const txHandle = { tx: (fn) => fn(txHandle) };
  for (const k of Object.keys(direct)) txHandle[k] = async (...a) => direct[k](...a);
  Object.assign(txHandle, helpers(txHandle));

  const db = { raw, schema: null };
  for (const k of Object.keys(direct)) {
    db[k] = (...a) => (als.getStore() === txHandle ? Promise.resolve().then(() => direct[k](...a)) : exclusive(() => direct[k](...a)));
  }
  Object.assign(db, helpers(db));
  db.tx = (fn) => {
    if (als.getStore() === txHandle) return fn(txHandle); // already inside: one flat transaction
    return exclusive(async () => {
      raw.exec('BEGIN IMMEDIATE');
      try { const out = await als.run(txHandle, () => fn(txHandle)); raw.exec('COMMIT'); return out; }
      catch (e) { try { raw.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
    });
  };
  db.close = () => exclusive(() => { raw.close(); });
  return db;
}
