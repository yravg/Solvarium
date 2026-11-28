//! The database layer, mirroring `server/db/index.mjs` and `server/db/sqlite.mjs`: one [`Db`] handle with `all` / `get` / `run` /
//! `exec` / `tx`, SQL written once with `?` placeholders, rows that keep their column order. SQLite only in this slice (rusqlite,
//! bundled), opened with the same pragmas as Node (`journal_mode = WAL`, `busy_timeout = 5000`, `foreign_keys = ON`) on one connection
//! whose statements and transactions run one after the other, first come first served (Node's FIFO `exclusive` queue).
//! PostgreSQL (`DATABASE_URL=postgres://`, decision D1) is a later slice: [`database_target`] refuses it. A second backend is one more
//! `Backend` variant; a transaction body is synchronous code on a blocking thread, which the sync `postgres` client can run too.
//! Not ported yet: `isUnique`, `tables`, `columns`, `forUpdate` / `bin` (no caller in this slice). Inside [`Db::tx`] the body gets a
//! [`Tx`]; it must use that handle (Node also routes calls on the outer `db` into the transaction; here they would wait for it).

use rusqlite::types::{ToSqlOutput, ValueRef};
use std::fmt;
use std::sync::Arc;
use tokio::sync::Mutex;

/// A refusal or failure of the database layer.
#[derive(Debug)]
pub enum DbError {
    /// `DATABASE_URL` (or the target) is a PostgreSQL URL: not ported to Rust yet.
    PostgresNotPorted,
    /// SQLite reported an error (message of rusqlite).
    Sqlite(String),
    /// A migration file could not be read.
    Io(String),
    /// The blocking worker that ran the statement stopped.
    Worker(String),
}

impl fmt::Display for DbError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DbError::PostgresNotPorted => write!(
                f,
                "DATABASE_URL is a postgres:// URL: the Rust API runs on SQLite only for now (PostgreSQL is a later slice); run the Node API (npm run api) for PostgreSQL"
            ),
            DbError::Sqlite(m) => write!(f, "sqlite: {m}"),
            DbError::Io(m) => write!(f, "migrations: {m}"),
            DbError::Worker(m) => write!(f, "database worker: {m}"),
        }
    }
}

impl std::error::Error for DbError {}

impl From<rusqlite::Error> for DbError {
    fn from(e: rusqlite::Error) -> Self {
        DbError::Sqlite(e.to_string())
    }
}

/// `isPgUrl(s)`: `postgres://` or `postgresql://`, any case.
pub fn is_pg_url(s: &str) -> bool {
    let l = s.to_ascii_lowercase();
    l.starts_with("postgres://") || l.starts_with("postgresql://")
}

/// `databaseTarget(fileArg)`: the SQLite file to open (`schedmate.db` by default), or [`DbError::PostgresNotPorted`] where Node would
/// open PostgreSQL (a postgres `DATABASE_URL`, or a postgres URL given as the file).
pub fn database_target(
    file_arg: Option<&str>,
    database_url: Option<&str>,
) -> Result<String, DbError> {
    if database_url.is_some_and(is_pg_url) {
        return Err(DbError::PostgresNotPorted);
    }
    let target = file_arg.filter(|f| !f.is_empty()).unwrap_or("schedmate.db");
    if is_pg_url(target) {
        return Err(DbError::PostgresNotPorted);
    }
    Ok(target.to_string())
}

/// A bound parameter or a column value (node:sqlite's `null`, number, string, `Uint8Array`).
#[derive(Debug, Clone, PartialEq)]
pub enum SqlValue {
    /// NULL (also JS `undefined` as a parameter)
    Null,
    /// INTEGER
    Integer(i64),
    /// REAL
    Real(f64),
    /// TEXT
    Text(String),
    /// BLOB
    Blob(Vec<u8>),
}

impl SqlValue {
    /// The integer, when the value is one.
    pub fn as_i64(&self) -> Option<i64> {
        match self {
            SqlValue::Integer(i) => Some(*i),
            _ => None,
        }
    }
    /// The text, when the value is TEXT, else an empty string.
    pub fn to_text(&self) -> String {
        match self {
            SqlValue::Text(s) => s.clone(),
            _ => String::new(),
        }
    }
}

impl SqlValue {
    /// A JS number as node:sqlite binds it: NaN as NULL, an integral value as INTEGER, else REAL.
    pub fn number(f: f64) -> SqlValue {
        if f.is_nan() {
            SqlValue::Null
        } else if f.fract() == 0.0 && f.abs() < 9.007_199_254_740_992e15 {
            SqlValue::Integer(f as i64)
        } else {
            SqlValue::Real(f)
        }
    }
}

impl rusqlite::ToSql for SqlValue {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(ToSqlOutput::Borrowed(match self {
            SqlValue::Null => ValueRef::Null,
            SqlValue::Integer(i) => ValueRef::Integer(*i),
            SqlValue::Real(f) => ValueRef::Real(*f),
            SqlValue::Text(s) => ValueRef::Text(s.as_bytes()),
            SqlValue::Blob(b) => ValueRef::Blob(b),
        }))
    }
}

impl From<ValueRef<'_>> for SqlValue {
    fn from(v: ValueRef<'_>) -> Self {
        match v {
            ValueRef::Null => SqlValue::Null,
            ValueRef::Integer(i) => SqlValue::Integer(i),
            ValueRef::Real(f) => SqlValue::Real(f),
            ValueRef::Text(t) => SqlValue::Text(String::from_utf8_lossy(t).into_owned()),
            ValueRef::Blob(b) => SqlValue::Blob(b.to_vec()),
        }
    }
}

/// One result row; columns keep the order of the SELECT (the key order of node:sqlite's row object).
#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    /// Column names, in order.
    pub columns: Vec<String>,
    /// Values, one per column.
    pub values: Vec<SqlValue>,
}

impl Row {
    /// The value of a column by name (`row[name]`).
    pub fn get(&self, name: &str) -> Option<&SqlValue> {
        self.columns
            .iter()
            .position(|c| c == name)
            .and_then(|i| self.values.get(i))
    }
}

impl Row {
    /// A column as text (`String(row[name])` for TEXT and INTEGER; empty for NULL, REAL and BLOB).
    pub fn text(&self, name: &str) -> String {
        match self.get(name) {
            Some(SqlValue::Text(s)) => s.clone(),
            Some(SqlValue::Integer(i)) => i.to_string(),
            _ => String::new(),
        }
    }
    /// JS truthiness of a column (NULL, `0` and `''` are falsy).
    pub fn truthy(&self, name: &str) -> bool {
        match self.get(name) {
            Some(SqlValue::Text(s)) => !s.is_empty(),
            Some(SqlValue::Integer(i)) => *i != 0,
            Some(SqlValue::Real(f)) => *f != 0.0 && !f.is_nan(),
            Some(SqlValue::Blob(_)) => true,
            Some(SqlValue::Null) | None => false,
        }
    }
    /// The row as `JSON.stringify(row)` writes node:sqlite's row object (column order; a BLOB, which Node writes as an object of
    /// byte indexes, is written as `null` here: no ported route returns one).
    pub fn json(&self) -> String {
        let pairs = self
            .columns
            .iter()
            .zip(&self.values)
            .map(|(c, v)| (c.clone(), v.json()))
            .collect();
        crate::js::object_raw(pairs)
    }
}

impl SqlValue {
    /// The value as JSON text (`JSON.stringify` of node:sqlite's value).
    pub fn json(&self) -> String {
        match self {
            SqlValue::Null | SqlValue::Blob(_) => "null".to_string(),
            SqlValue::Integer(i) => i.to_string(),
            SqlValue::Real(f) => crate::js::number_json(*f),
            SqlValue::Text(t) => serde_json::Value::String(t.clone()).to_string(),
        }
    }
}

/// What `run` answers (`{ changes }`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RunResult {
    /// Rows changed by the statement.
    pub changes: u64,
}

fn all_on(c: &rusqlite::Connection, sql: &str, params: &[SqlValue]) -> Result<Vec<Row>, DbError> {
    let mut stmt = c.prepare(sql)?;
    let columns: Vec<String> = stmt.column_names().map(str::to_string).collect();
    let n = columns.len();
    let mut rows = stmt.query(rusqlite::params_from_iter(params.iter()))?;
    let mut out = Vec::new();
    while let Some(r) = rows.next()? {
        let values = (0..n)
            .map(|i| r.get_ref(i).map(SqlValue::from))
            .collect::<Result<Vec<_>, _>>()?;
        out.push(Row {
            columns: columns.clone(),
            values,
        });
    }
    Ok(out)
}

fn run_on(c: &rusqlite::Connection, sql: &str, params: &[SqlValue]) -> Result<RunResult, DbError> {
    let mut stmt = c.prepare(sql)?;
    let changes = stmt.execute(rusqlite::params_from_iter(params.iter()))?;
    Ok(RunResult {
        changes: u64::try_from(changes).unwrap_or(u64::MAX),
    })
}

/// The handle a transaction body gets (`t` in `db.tx(async (t) => ...)`).
pub struct Tx<'a> {
    conn: &'a rusqlite::Connection,
}

impl Tx<'_> {
    /// Every row of a query.
    pub fn all(&self, sql: &str, params: &[SqlValue]) -> Result<Vec<Row>, DbError> {
        all_on(self.conn, sql, params)
    }
    /// The first row of a query, or `None`.
    pub fn get(&self, sql: &str, params: &[SqlValue]) -> Result<Option<Row>, DbError> {
        Ok(all_on(self.conn, sql, params)?.into_iter().next())
    }
    /// One statement with parameters.
    pub fn run(&self, sql: &str, params: &[SqlValue]) -> Result<RunResult, DbError> {
        run_on(self.conn, sql, params)
    }
    /// Several statements, no parameters.
    pub fn exec(&self, sql: &str) -> Result<(), DbError> {
        Ok(self.conn.execute_batch(sql)?)
    }
    /// `lockAccount(id)`: a no-op on SQLite, where `BEGIN IMMEDIATE` already serialises every writer.
    pub fn lock_account(&self, _account_id: i64) -> Result<(), DbError> {
        Ok(())
    }
    /// `"sqlite"`
    pub fn dialect(&self) -> &'static str {
        "sqlite"
    }
}

/// The database driver behind a [`Db`].
#[derive(Clone)]
enum Backend {
    Sqlite(Arc<Mutex<rusqlite::Connection>>),
}

/// An opened database (the object `openDb` answers).
#[derive(Clone)]
pub struct Db {
    backend: Backend,
}

impl fmt::Debug for Db {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Db(sqlite)")
    }
}

impl Db {
    /// Opens a SQLite file (or `:memory:`) with Node's pragmas, without migrating (`openDb(target, { migrate: false })`).
    /// Refuses a PostgreSQL URL.
    pub fn open(target: &str) -> Result<Db, DbError> {
        if is_pg_url(target) {
            return Err(DbError::PostgresNotPorted);
        }
        let conn = rusqlite::Connection::open(target)?;
        conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
        conn.execute_batch("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;")?;
        Ok(Db {
            backend: Backend::Sqlite(Arc::new(Mutex::new(conn))),
        })
    }

    /// `"sqlite"` (`db.dialect`).
    pub fn dialect(&self) -> &'static str {
        match self.backend {
            Backend::Sqlite(_) => "sqlite",
        }
    }

    async fn with<T: Send + 'static>(
        &self,
        f: impl FnOnce(&rusqlite::Connection) -> Result<T, DbError> + Send + 'static,
    ) -> Result<T, DbError> {
        let Backend::Sqlite(conn) = &self.backend;
        let guard = conn.clone().lock_owned().await;
        tokio::task::spawn_blocking(move || f(&guard))
            .await
            .map_err(|e| DbError::Worker(e.to_string()))?
    }

    /// Every row of a query.
    pub async fn all(&self, sql: &str, params: Vec<SqlValue>) -> Result<Vec<Row>, DbError> {
        let sql = sql.to_string();
        self.with(move |c| all_on(c, &sql, &params)).await
    }

    /// The first row of a query, or `None` (JS `undefined`).
    pub async fn get(&self, sql: &str, params: Vec<SqlValue>) -> Result<Option<Row>, DbError> {
        Ok(self.all(sql, params).await?.into_iter().next())
    }

    /// One statement with parameters; answers the rows changed.
    pub async fn run(&self, sql: &str, params: Vec<SqlValue>) -> Result<RunResult, DbError> {
        let sql = sql.to_string();
        self.with(move |c| run_on(c, &sql, &params)).await
    }

    /// Several statements, no parameters.
    pub async fn exec(&self, sql: &str) -> Result<(), DbError> {
        let sql = sql.to_string();
        self.with(move |c| Ok(c.execute_batch(&sql)?)).await
    }

    /// Statements on the connection without a transaction (each one commits on its own, as calls on Node's `db`).
    pub async fn call<T: Send + 'static, E: From<DbError> + Send + 'static>(
        &self,
        body: impl FnOnce(&Tx<'_>) -> Result<T, E> + Send + 'static,
    ) -> Result<T, E> {
        self.with(move |c| Ok(body(&Tx { conn: c })))
            .await
            .unwrap_or_else(|e| Err(E::from(e)))
    }

    /// `db.tx(fn)`: `BEGIN IMMEDIATE`, the body, `COMMIT`; `ROLLBACK` and the body's error when it fails. The body's error type
    /// only has to take a [`DbError`], so a refusal (an HTTP error of the caller) rolls back like a failing statement.
    pub async fn tx<T: Send + 'static, E: From<DbError> + Send + 'static>(
        &self,
        body: impl FnOnce(&Tx<'_>) -> Result<T, E> + Send + 'static,
    ) -> Result<T, E> {
        let r = self
            .with(move |c| {
                c.execute_batch("BEGIN IMMEDIATE")?;
                Ok(match body(&Tx { conn: c }) {
                    Ok(v) => {
                        c.execute_batch("COMMIT")?;
                        Ok(v)
                    }
                    Err(e) => {
                        let _rolled_back = c.execute_batch("ROLLBACK");
                        Err(e)
                    }
                })
            })
            .await;
        r.unwrap_or_else(|e| Err(E::from(e)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn target_refuses_postgres() {
        assert!(matches!(
            database_target(None, Some("PostgreSQL://u@h/d")),
            Err(DbError::PostgresNotPorted)
        ));
        assert!(matches!(
            database_target(Some("postgres://h/d"), None),
            Err(DbError::PostgresNotPorted)
        ));
        assert_eq!(
            database_target(None, Some("sqlite.db")).ok().as_deref(),
            Some("schedmate.db")
        );
        assert_eq!(
            database_target(Some("a.db"), None).ok().as_deref(),
            Some("a.db")
        );
    }

    #[tokio::test]
    async fn all_get_run_exec_tx() {
        let db = Db::open(":memory:").unwrap();
        db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, score REAL, raw BLOB)")
            .await
            .unwrap();
        let r = db
            .run(
                "INSERT INTO t (name, score, raw) VALUES (?, ?, ?)",
                vec![
                    SqlValue::Text("a".into()),
                    SqlValue::Real(1.5),
                    SqlValue::Blob(vec![1, 2]),
                ],
            )
            .await
            .unwrap();
        assert_eq!(r.changes, 1);
        let row = db
            .get("SELECT name, id FROM t", vec![])
            .await
            .unwrap()
            .unwrap();
        assert_eq!(row.columns, vec!["name", "id"]);
        assert_eq!(row.get("id"), Some(&SqlValue::Integer(1)));
        let failed = db
            .tx(|t| {
                t.run(
                    "INSERT INTO t (name) VALUES (?)",
                    &[SqlValue::Text("b".into())],
                )?;
                Err::<(), _>(DbError::Sqlite("stop".into()))
            })
            .await;
        assert!(failed.is_err());
        let n = db
            .tx(|t| Ok::<_, DbError>(t.all("SELECT * FROM t", &[])?.len()))
            .await
            .unwrap();
        assert_eq!(n, 1, "the failed transaction rolled back");
        assert!(
            db.get("SELECT * FROM t WHERE id = ?", vec![SqlValue::Integer(9)])
                .await
                .unwrap()
                .is_none()
        );
    }
}
