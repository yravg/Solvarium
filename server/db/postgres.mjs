// PostgreSQL driver (the `pg` package). See index.mjs for the contract. `pg` is a dependency of app/package.json (the
// only package.json); server/ sits beside app/, so it is resolved from there. It never enters the browser bundle:
// nothing under app/src imports server/.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

const { Pool, types } = createRequire(new URL('../../app/package.json', import.meta.url))('pg');
const SCHEMA = /^[a-z_][a-z0-9_]*$/;
// COUNT / SUM come back as bigint (text) by default; the app's numbers are far below 2^53, so hand back numbers like SQLite does.
const typeParsers = { getTypeParser: (oid, fmt) => (oid === 20 ? (v) => Number(v) : types.getTypeParser(oid, fmt)) };

/** `?` placeholders -> $1, $2 ... (quote-aware: a ? inside '...' or "..." stays). */
export function toPg(sql) {
  let n = 0, out = '', q = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (q) { out += c; if (c === q) q = null; continue; }
    if (c === "'" || c === '"') { q = c; out += c; continue; }
    out += c === '?' ? '$' + (++n) : c;
  }
  return out;
}
// NaN (Number('abc') on a bad id in a URL) is NULL, so a lookup finds nothing, as on SQLite
const bind = (params) => params.map(p => (p === undefined || (typeof p === 'number' && !Number.isFinite(p)) ? null : p));
// an id beyond the integer range cannot exist: a SELECT for it finds nothing (SQLite compares and finds nothing too)
const OUT_OF_RANGE = '22003';

export async function openPostgres(url, { schema, scratch = false, max = 10 } = {}) {
  if (scratch) schema = 'sm_' + randomBytes(6).toString('hex');
  if (schema && !SCHEMA.test(schema)) throw new Error('Invalid schema name: ' + schema);
  if (schema) { // the schema must exist before a pooled connection puts it on its search_path
    const boot = new Pool({ connectionString: url, max: 1 });
    try { await boot.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`); }
    catch (e) { if (!e || (e.code !== '23505' && e.code !== '42P06')) throw e; } // IF NOT EXISTS is not race-proof: two creators, same schema
    finally { await boot.end(); }
  }
  const pool = new Pool({ connectionString: url, max, types: typeParsers, ...(schema ? { options: `-c search_path=${schema}` } : {}) });
  pool.on('error', (e) => console.error('postgres idle client error:', e.message));
  const als = new AsyncLocalStorage();

  const info = {
    dialect: 'postgres', forUpdate: ' FOR UPDATE', bin: ' COLLATE "C"',
    isUnique: (e) => !!e && e.code === '23505',
  };
  // one set of verbs over a "runner": the pool (one statement, any connection) or one transaction's client
  const verbs = (runner) => {
    const q = async (sql, params) => runner.query(toPg(sql), bind(params));
    const read = async (sql, params) => {
      try { return (await q(sql, params)).rows; } catch (e) { if (e && e.code === OUT_OF_RANGE && /^\s*select/i.test(sql)) return []; throw e; }
    };
    const h = {
      ...info,
      all: (sql, ...p) => read(sql, p),
      get: async (sql, ...p) => (await read(sql, p))[0],
      run: async (sql, ...p) => ({ changes: (await q(sql, p)).rowCount }),
      exec: async (sql) => { await runner.query(sql); },
      lockAccount: (id) => h.get('SELECT 1 FROM accounts WHERE id = ?' + info.forUpdate, id).then(() => {}),
      tables: async () => (await h.all("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name")).map(r => r.name),
      columns: async (t) => (await h.all('SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position', String(t))).map(c => c.name),
    };
    return h;
  };

  const db = { ...verbs(pool), schema: schema || null, pool };
  for (const k of ['all', 'get', 'run', 'exec']) { const own = db[k]; db[k] = (...a) => (als.getStore() || { [k]: own })[k](...a); }
  db.tx = async (fn) => {
    const cur = als.getStore();
    if (cur) return fn(cur); // already inside: one flat transaction
    const client = await pool.connect();
    const t = { ...verbs(client), tx: (f) => f(t) };
    try {
      await client.query('BEGIN');
      const out = await als.run(t, () => fn(t));
      await client.query('COMMIT');
      return out;
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
      throw e;
    } finally { client.release(); }
  };
  db.close = async () => {
    try { if (scratch) await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } finally { await pool.end(); }
  };
  return db;
}
