//! The database layer, mirroring `server/db/index.mjs`, `server/db/sqlite.mjs`, and `server/db/postgres.mjs`:
//! one [`Db`] handle with `all` / `get` / `run` / `exec` / `tx`, SQL written once with `?` placeholders, rows that keep their
//! column order.
//!
//! Two drivers behind `Backend`:
//! - **SQLite** (`rusqlite`, bundled): opened with Node's pragmas (`journal_mode = WAL`, `busy_timeout = 5000`,
//!   `foreign_keys = ON`), FIFO mutex queue, `BEGIN IMMEDIATE` transactions.
//! - **PostgreSQL** (`postgres` sync client): quote-aware `?` -> `$1..$N` rewriting ([`to_pg`]), statement-guided parameter
//!   binding matching `pg`'s untyped text protocol, `22003` out-of-range SELECT fallback to empty rows, `SELECT 1 FROM accounts
//!   WHERE id = $1 FOR UPDATE` in `lock_account`, `COLLATE "C"` via `bin()`, `FOR UPDATE` via `for_update()`, `23505` unique
//!   error detection via [`DbError::is_unique`], and optional schema isolation (`SCHEDMATE_PG_SCHEMA` or `open_with_schema`).

use postgres::types::{ToSql as PgToSql, Type as PgType};
use rusqlite::types::{ToSqlOutput, ValueRef};
use std::cell::RefCell;
use std::fmt;
use std::sync::Arc;
use tokio::sync::Mutex;

/// A refusal or failure of the database layer.
#[derive(Debug)]
pub enum DbError {
    /// SQLite reported an error (message of rusqlite).
    Sqlite(String),
    /// PostgreSQL reported an error (message + optional SQLSTATE).
    Postgres {
        /// Human-readable error message.
        message: String,
        /// 5-char PostgreSQL SQLSTATE if present (e.g. `23505`, `22003`).
        code: Option<String>,
    },
    /// A migration file could not be read.
    Io(String),
    /// The blocking worker that ran the statement stopped.
    Worker(String),
}

impl DbError {
    /// `db.isUnique(err)`: true on SQLite `UNIQUE constraint failed` or PostgreSQL SQLSTATE `23505`.
    pub fn is_unique(&self) -> bool {
        match self {
            DbError::Sqlite(m) => m.contains("UNIQUE constraint failed"),
            DbError::Postgres { code, message } => {
                code.as_deref() == Some("23505")
                    || message.contains("23505")
                    || message.contains("duplicate key value violates unique constraint")
            }
            _ => false,
        }
    }

    fn from_pg(e: postgres::Error) -> Self {
        let code = e.code().map(|c| c.code().to_string());
        DbError::Postgres {
            message: e.to_string(),
            code,
        }
    }
}

impl fmt::Display for DbError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DbError::Sqlite(m) => write!(f, "sqlite: {m}"),
            DbError::Postgres { message, .. } => write!(f, "postgres: {message}"),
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

impl From<postgres::Error> for DbError {
    fn from(e: postgres::Error) -> Self {
        DbError::from_pg(e)
    }
}

/// `isPgUrl(s)`: `postgres://` or `postgresql://`, any case.
pub fn is_pg_url(s: &str) -> bool {
    let l = s.to_ascii_lowercase();
    l.starts_with("postgres://") || l.starts_with("postgresql://")
}

/// `databaseTarget(fileArg)` of `server/db/index.mjs`: `DATABASE_URL` when it is a postgres URL, else `file_arg` (default
/// `schedmate.db`).
pub fn database_target(
    file_arg: Option<&str>,
    database_url: Option<&str>,
) -> Result<String, DbError> {
    if let Some(url) = database_url.filter(|u| is_pg_url(u)) {
        return Ok(url.to_string());
    }
    let target = file_arg.filter(|f| !f.is_empty()).unwrap_or("schedmate.db");
    Ok(target.to_string())
}

/// `toPg(sql)` of `server/db/postgres.mjs`: `?` placeholders -> `$1, $2 ...` (quote-aware: `?` inside `'...'` or `"..."` stays).
pub fn to_pg(sql: &str) -> String {
    let mut n = 0usize;
    let mut out = String::with_capacity(sql.len() + 16);
    let mut quote: Option<char> = None;
    for c in sql.chars() {
        if let Some(q) = quote {
            out.push(c);
            if c == q {
                quote = None;
            }
            continue;
        }
        if c == '\'' || c == '"' {
            quote = Some(c);
            out.push(c);
            continue;
        }
        if c == '?' {
            n += 1;
            out.push('$');
            out.push_str(&n.to_string());
        } else {
            out.push(c);
        }
    }
    out
}

fn valid_schema(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty()
        && (b[0].is_ascii_lowercase() || b[0] == b'_')
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'_')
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
    /// A JS number as node:sqlite binds it: NaN as NULL, an integral value as INTEGER, else REAL.
    pub fn number(f: f64) -> SqlValue {
        if !f.is_finite() {
            SqlValue::Null
        } else if f.fract() == 0.0 && f.abs() < 9.007_199_254_740_992e15 {
            SqlValue::Integer(f as i64)
        } else {
            SqlValue::Real(f)
        }
    }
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

/// What `run` answers (`{ changes }`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RunResult {
    /// Rows changed by the statement.
    pub changes: u64,
}

fn all_sqlite(
    c: &rusqlite::Connection,
    sql: &str,
    params: &[SqlValue],
) -> Result<Vec<Row>, DbError> {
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

fn run_sqlite(
    c: &rusqlite::Connection,
    sql: &str,
    params: &[SqlValue],
) -> Result<RunResult, DbError> {
    let mut stmt = c.prepare(sql)?;
    let changes = stmt.execute(rusqlite::params_from_iter(params.iter()))?;
    Ok(RunResult {
        changes: u64::try_from(changes).unwrap_or(u64::MAX),
    })
}

enum PgBind {
    Null,
    I16(i16),
    I32(i32),
    I64(i64),
    F32(f32),
    F64(f64),
    Bool(bool),
    Text(String),
    Bytes(Vec<u8>),
}

impl PgBind {
    fn as_param(&self) -> &(dyn PgToSql + Sync) {
        static NONE_STR: Option<&str> = None;
        match self {
            PgBind::Null => &NONE_STR,
            PgBind::I16(v) => v,
            PgBind::I32(v) => v,
            PgBind::I64(v) => v,
            PgBind::F32(v) => v,
            PgBind::F64(v) => v,
            PgBind::Bool(v) => v,
            PgBind::Text(v) => v,
            PgBind::Bytes(v) => v,
        }
    }
}

fn coerce_pg_param(val: &SqlValue, ty: &PgType) -> Result<PgBind, DbError> {
    if matches!(val, SqlValue::Null) {
        return Ok(PgBind::Null);
    }
    let out_of_range = |msg: &str| DbError::Postgres {
        message: msg.to_string(),
        code: Some("22003".into()),
    };
    match *ty {
        PgType::INT2 => {
            let n = match val {
                SqlValue::Integer(i) => *i,
                SqlValue::Real(f) => *f as i64,
                SqlValue::Text(s) => s
                    .trim()
                    .parse::<i64>()
                    .map_err(|_| out_of_range("invalid integer"))?,
                _ => return Err(out_of_range("invalid int2")),
            };
            i16::try_from(n)
                .map(PgBind::I16)
                .map_err(|_| out_of_range("int2 out of range"))
        }
        PgType::INT4 => {
            let n = match val {
                SqlValue::Integer(i) => *i,
                SqlValue::Real(f) => *f as i64,
                SqlValue::Text(s) => s
                    .trim()
                    .parse::<i64>()
                    .map_err(|_| out_of_range("invalid integer"))?,
                _ => return Err(out_of_range("invalid int4")),
            };
            i32::try_from(n)
                .map(PgBind::I32)
                .map_err(|_| out_of_range("int4 out of range"))
        }
        PgType::INT8 => {
            let n = match val {
                SqlValue::Integer(i) => *i,
                SqlValue::Real(f) => *f as i64,
                SqlValue::Text(s) => s
                    .trim()
                    .parse::<i64>()
                    .map_err(|_| out_of_range("invalid bigint"))?,
                _ => return Err(out_of_range("invalid int8")),
            };
            Ok(PgBind::I64(n))
        }
        PgType::FLOAT4 => {
            let f = match val {
                SqlValue::Real(f) => *f as f32,
                SqlValue::Integer(i) => *i as f32,
                SqlValue::Text(s) => s
                    .trim()
                    .parse::<f32>()
                    .map_err(|_| out_of_range("invalid float4"))?,
                _ => return Err(out_of_range("invalid float4")),
            };
            Ok(PgBind::F32(f))
        }
        PgType::FLOAT8 => {
            let f = match val {
                SqlValue::Real(f) => *f,
                SqlValue::Integer(i) => *i as f64,
                SqlValue::Text(s) => s
                    .trim()
                    .parse::<f64>()
                    .map_err(|_| out_of_range("invalid float8"))?,
                _ => return Err(out_of_range("invalid float8")),
            };
            Ok(PgBind::F64(f))
        }
        PgType::BOOL => {
            let b = match val {
                SqlValue::Integer(i) => *i != 0,
                SqlValue::Real(f) => *f != 0.0,
                SqlValue::Text(s) => !s.is_empty() && s != "0" && !s.eq_ignore_ascii_case("false"),
                _ => false,
            };
            Ok(PgBind::Bool(b))
        }
        PgType::BYTEA => match val {
            SqlValue::Blob(b) => Ok(PgBind::Bytes(b.clone())),
            SqlValue::Text(s) => Ok(PgBind::Bytes(s.as_bytes().to_vec())),
            _ => Ok(PgBind::Null),
        },
        _ => match val {
            SqlValue::Text(s) => Ok(PgBind::Text(s.clone())),
            SqlValue::Integer(i) => Ok(PgBind::Text(i.to_string())),
            SqlValue::Real(f) => Ok(PgBind::Text(crate::js::number_json(*f))),
            SqlValue::Blob(b) => Ok(PgBind::Bytes(b.clone())),
            SqlValue::Null => Ok(PgBind::Null),
        },
    }
}

fn pg_cell(row: &postgres::Row, i: usize, ty: &PgType) -> SqlValue {
    match *ty {
        PgType::INT2 => row
            .try_get::<_, Option<i16>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, |v| SqlValue::Integer(i64::from(v))),
        PgType::INT4 => row
            .try_get::<_, Option<i32>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, |v| SqlValue::Integer(i64::from(v))),
        PgType::INT8 => row
            .try_get::<_, Option<i64>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, SqlValue::Integer),
        PgType::FLOAT4 => row
            .try_get::<_, Option<f32>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, |v| SqlValue::Real(f64::from(v))),
        PgType::FLOAT8 => row
            .try_get::<_, Option<f64>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, SqlValue::Real),
        PgType::BOOL => row
            .try_get::<_, Option<bool>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, |b| SqlValue::Integer(i64::from(b))),
        PgType::BYTEA => row
            .try_get::<_, Option<Vec<u8>>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, SqlValue::Blob),
        _ => row
            .try_get::<_, Option<String>>(i)
            .ok()
            .flatten()
            .map_or(SqlValue::Null, SqlValue::Text),
    }
}

fn is_select(sql: &str) -> bool {
    sql.trim_start()
        .get(..6)
        .is_some_and(|s| s.eq_ignore_ascii_case("select"))
}

fn all_pg(c: &mut postgres::Client, sql: &str, params: &[SqlValue]) -> Result<Vec<Row>, DbError> {
    let pg_sql = to_pg(sql);
    let stmt = c.prepare(&pg_sql)?;
    let mut binds = Vec::with_capacity(params.len());
    for (idx, val) in params.iter().enumerate() {
        let ty = stmt.params().get(idx).unwrap_or(&PgType::TEXT);
        match coerce_pg_param(val, ty) {
            Ok(b) => binds.push(b),
            Err(DbError::Postgres { ref code, .. })
                if code.as_deref() == Some("22003") && is_select(sql) =>
            {
                return Ok(vec![]);
            }
            Err(e) => return Err(e),
        }
    }
    let refs: Vec<&(dyn PgToSql + Sync)> = binds.iter().map(PgBind::as_param).collect();
    let rows = match c.query(&stmt, &refs) {
        Ok(r) => r,
        Err(e) => {
            let err = DbError::from_pg(e);
            if matches!(&err, DbError::Postgres { code, .. } if code.as_deref() == Some("22003"))
                && is_select(sql)
            {
                return Ok(vec![]);
            }
            return Err(err);
        }
    };
    let cols: Vec<(String, PgType)> = stmt
        .columns()
        .iter()
        .map(|col| (col.name().to_string(), col.type_().clone()))
        .collect();
    let col_names: Vec<String> = cols.iter().map(|(n, _)| n.clone()).collect();
    let mut out = Vec::with_capacity(rows.len());
    for r in &rows {
        let values = cols
            .iter()
            .enumerate()
            .map(|(i, (_, ty))| pg_cell(r, i, ty))
            .collect();
        out.push(Row {
            columns: col_names.clone(),
            values,
        });
    }
    Ok(out)
}

fn run_pg(c: &mut postgres::Client, sql: &str, params: &[SqlValue]) -> Result<RunResult, DbError> {
    let pg_sql = to_pg(sql);
    let stmt = c.prepare(&pg_sql)?;
    let mut binds = Vec::with_capacity(params.len());
    for (idx, val) in params.iter().enumerate() {
        let ty = stmt.params().get(idx).unwrap_or(&PgType::TEXT);
        binds.push(coerce_pg_param(val, ty)?);
    }
    let refs: Vec<&(dyn PgToSql + Sync)> = binds.iter().map(PgBind::as_param).collect();
    let changes = c.execute(&stmt, &refs)?;
    Ok(RunResult { changes })
}

enum TxConn<'a> {
    Sqlite(&'a rusqlite::Connection),
    Postgres(RefCell<&'a mut postgres::Client>),
}

/// The handle a transaction body gets (`t` in `db.tx(async (t) => ...)`).
pub struct Tx<'a> {
    conn: TxConn<'a>,
}

impl Tx<'_> {
    /// Every row of a query.
    pub fn all(&self, sql: &str, params: &[SqlValue]) -> Result<Vec<Row>, DbError> {
        match &self.conn {
            TxConn::Sqlite(c) => all_sqlite(c, sql, params),
            TxConn::Postgres(c) => all_pg(&mut c.borrow_mut(), sql, params),
        }
    }
    /// The first row of a query, or `None`.
    pub fn get(&self, sql: &str, params: &[SqlValue]) -> Result<Option<Row>, DbError> {
        Ok(self.all(sql, params)?.into_iter().next())
    }
    /// One statement with parameters.
    pub fn run(&self, sql: &str, params: &[SqlValue]) -> Result<RunResult, DbError> {
        match &self.conn {
            TxConn::Sqlite(c) => run_sqlite(c, sql, params),
            TxConn::Postgres(c) => run_pg(&mut c.borrow_mut(), sql, params),
        }
    }
    /// Several statements, no parameters.
    pub fn exec(&self, sql: &str) -> Result<(), DbError> {
        match &self.conn {
            TxConn::Sqlite(c) => Ok(c.execute_batch(sql)?),
            TxConn::Postgres(c) => Ok(c.borrow_mut().batch_execute(sql)?),
        }
    }
    /// `lockAccount(id)`: no-op on SQLite (`BEGIN IMMEDIATE` serialises writers); `SELECT 1 FROM accounts WHERE id = ? FOR UPDATE` on PostgreSQL.
    pub fn lock_account(&self, account_id: i64) -> Result<(), DbError> {
        if self.dialect() == "postgres" {
            let _ = self.get(
                "SELECT 1 FROM accounts WHERE id = ? FOR UPDATE",
                &[SqlValue::Integer(account_id)],
            )?;
        }
        Ok(())
    }
    /// `"sqlite"` or `"postgres"`.
    pub fn dialect(&self) -> &'static str {
        match &self.conn {
            TxConn::Sqlite(_) => "sqlite",
            TxConn::Postgres(_) => "postgres",
        }
    }
    /// `""` on SQLite, `" FOR UPDATE"` on PostgreSQL.
    pub fn for_update(&self) -> &'static str {
        if self.dialect() == "postgres" {
            " FOR UPDATE"
        } else {
            ""
        }
    }
    /// `""` on SQLite, `" COLLATE \"C\""` on PostgreSQL (byte-order text sorting like SQLite).
    pub fn bin(&self) -> &'static str {
        if self.dialect() == "postgres" {
            " COLLATE \"C\""
        } else {
            ""
        }
    }
    /// Table names in this database/schema, sorted.
    pub fn tables(&self) -> Result<Vec<String>, DbError> {
        let rows = if self.dialect() == "postgres" {
            self.all(
                "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name",
                &[],
            )?
        } else {
            self.all(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
                &[],
            )?
        };
        Ok(rows.into_iter().map(|r| r.text("name")).collect())
    }
    /// Column names of `table`, in ordinal order.
    pub fn columns(&self, table: &str) -> Result<Vec<String>, DbError> {
        if self.dialect() == "postgres" {
            let rows = self.all(
                "SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position",
                &[SqlValue::Text(table.to_string())],
            )?;
            Ok(rows.into_iter().map(|r| r.text("name")).collect())
        } else {
            let safe: String = table
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect();
            let rows = self.all(&format!("PRAGMA table_info({safe})"), &[])?;
            Ok(rows.into_iter().map(|r| r.text("name")).collect())
        }
    }
}

/// The database driver behind a [`Db`].
#[derive(Clone)]
enum Backend {
    Sqlite(Arc<Mutex<rusqlite::Connection>>),
    Postgres(Arc<Mutex<postgres::Client>>),
}

/// An opened database (the object `openDb` answers).
#[derive(Clone)]
pub struct Db {
    backend: Backend,
    schema: Option<String>,
}

impl fmt::Debug for Db {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Db({})", self.dialect())
    }
}

impl Db {
    /// Opens a SQLite file (`:memory:` or path) or PostgreSQL URL (`postgres://...` / `postgresql://...`), without migrating.
    /// Reads optional `SCHEDMATE_PG_SCHEMA` when opening PostgreSQL.
    pub fn open(target: &str) -> Result<Db, DbError> {
        let schema = std::env::var("SCHEDMATE_PG_SCHEMA")
            .ok()
            .filter(|s| !s.is_empty());
        Self::open_with_schema(target, schema.as_deref())
    }

    /// Opens a SQLite file or PostgreSQL URL with an optional private schema (created if missing, placed on `search_path`).
    pub fn open_with_schema(target: &str, schema: Option<&str>) -> Result<Db, DbError> {
        if is_pg_url(target) {
            if let Some(sc) = schema
                && !valid_schema(sc)
            {
                return Err(DbError::Postgres {
                    message: format!("Invalid schema name: {sc}"),
                    code: None,
                });
            }
            let mut client = postgres::Client::connect(target, postgres::NoTls)?;
            if let Some(sc) = schema {
                if let Err(e) = client.batch_execute(&format!("CREATE SCHEMA IF NOT EXISTS {sc}")) {
                    let code = e.code().map(|c| c.code());
                    if code != Some("23505") && code != Some("42P06") {
                        return Err(DbError::from_pg(e));
                    }
                }
                client.batch_execute(&format!("SET search_path TO {sc}"))?;
            }
            return Ok(Db {
                backend: Backend::Postgres(Arc::new(Mutex::new(client))),
                schema: schema.map(String::from),
            });
        }
        let conn = rusqlite::Connection::open(target)?;
        conn.execute_batch("PRAGMA busy_timeout = 15000; PRAGMA foreign_keys = ON;")?;
        conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
        conn.execute_batch("PRAGMA synchronous = NORMAL;")?;
        Ok(Db {
            backend: Backend::Sqlite(Arc::new(Mutex::new(conn))),
            schema: None,
        })
    }

    /// `"sqlite"` or `"postgres"` (`db.dialect`).
    pub fn dialect(&self) -> &'static str {
        match self.backend {
            Backend::Sqlite(_) => "sqlite",
            Backend::Postgres(_) => "postgres",
        }
    }

    /// `""` on SQLite, `" COLLATE \"C\""` on PostgreSQL.
    pub fn bin(&self) -> &'static str {
        if self.dialect() == "postgres" {
            " COLLATE \"C\""
        } else {
            ""
        }
    }

    /// The schema name if opened with a private PostgreSQL schema.
    pub fn schema(&self) -> Option<&str> {
        self.schema.as_deref()
    }

    /// Drops the private PostgreSQL schema (used by scratch tests on cleanup).
    pub async fn drop_schema(&self) -> Result<(), DbError> {
        if let Some(sc) = &self.schema
            && self.dialect() == "postgres"
        {
            self.exec(&format!("DROP SCHEMA IF EXISTS {sc} CASCADE"))
                .await?;
        }
        Ok(())
    }

    /// Every row of a query.
    pub async fn all(&self, sql: &str, params: Vec<SqlValue>) -> Result<Vec<Row>, DbError> {
        let sql = sql.to_string();
        self.call(move |t| t.all(&sql, &params)).await
    }

    /// The first row of a query, or `None` (JS `undefined`).
    pub async fn get(&self, sql: &str, params: Vec<SqlValue>) -> Result<Option<Row>, DbError> {
        Ok(self.all(sql, params).await?.into_iter().next())
    }

    /// One statement with parameters; answers the rows changed.
    pub async fn run(&self, sql: &str, params: Vec<SqlValue>) -> Result<RunResult, DbError> {
        let sql = sql.to_string();
        self.call(move |t| t.run(&sql, &params)).await
    }

    /// Several statements, no parameters.
    pub async fn exec(&self, sql: &str) -> Result<(), DbError> {
        let sql = sql.to_string();
        self.call(move |t| t.exec(&sql)).await
    }

    /// Statements on the connection without a transaction (each one commits on its own, as calls on Node's `db`).
    pub async fn call<T: Send + 'static, E: From<DbError> + Send + 'static>(
        &self,
        body: impl FnOnce(&Tx<'_>) -> Result<T, E> + Send + 'static,
    ) -> Result<T, E> {
        match &self.backend {
            Backend::Sqlite(conn) => {
                let guard = conn.clone().lock_owned().await;
                tokio::task::spawn_blocking(move || {
                    body(&Tx {
                        conn: TxConn::Sqlite(&guard),
                    })
                })
                .await
                .unwrap_or_else(|e| Err(E::from(DbError::Worker(e.to_string()))))
            }
            Backend::Postgres(client) => {
                let mut guard = client.clone().lock_owned().await;
                tokio::task::spawn_blocking(move || {
                    body(&Tx {
                        conn: TxConn::Postgres(RefCell::new(&mut guard)),
                    })
                })
                .await
                .unwrap_or_else(|e| Err(E::from(DbError::Worker(e.to_string()))))
            }
        }
    }

    /// `db.tx(fn)`: `BEGIN IMMEDIATE` (SQLite) or `BEGIN` (PostgreSQL), the body, `COMMIT`; `ROLLBACK` on error.
    pub async fn tx<T: Send + 'static, E: From<DbError> + Send + 'static>(
        &self,
        body: impl FnOnce(&Tx<'_>) -> Result<T, E> + Send + 'static,
    ) -> Result<T, E> {
        self.call(move |t| {
            let begin = if t.dialect() == "postgres" {
                "BEGIN"
            } else {
                "BEGIN IMMEDIATE"
            };
            t.exec(begin).map_err(E::from)?;
            match body(t) {
                Ok(v) => {
                    t.exec("COMMIT").map_err(E::from)?;
                    Ok(v)
                }
                Err(e) => {
                    let _rolled_back = t.exec("ROLLBACK");
                    Err(e)
                }
            }
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn target_and_to_pg_match_js() {
        assert_eq!(
            database_target(None, Some("PostgreSQL://u@h/d"))
                .ok()
                .as_deref(),
            Some("PostgreSQL://u@h/d")
        );
        assert_eq!(
            database_target(Some("postgres://h/d"), None)
                .ok()
                .as_deref(),
            Some("postgres://h/d")
        );
        assert_eq!(
            database_target(None, Some("sqlite.db")).ok().as_deref(),
            Some("schedmate.db")
        );
        assert_eq!(
            database_target(Some("a.db"), None).ok().as_deref(),
            Some("a.db")
        );
        assert_eq!(
            to_pg("SELECT * FROM t WHERE a = ? AND b = '?' AND \"c?\" = ?"),
            "SELECT * FROM t WHERE a = $1 AND b = '?' AND \"c?\" = $2"
        );
        assert!(DbError::Sqlite("UNIQUE constraint failed: accounts.subdomain".into()).is_unique());
        assert!(
            DbError::Postgres {
                message: "duplicate key".into(),
                code: Some("23505".into())
            }
            .is_unique()
        );
        assert!(valid_schema("sm_test_1"));
        assert!(!valid_schema("Bad-Name"));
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

    #[tokio::test]
    async fn postgres_round_trip_when_database_url_set() {
        let Ok(url) = std::env::var("DATABASE_URL") else {
            return;
        };
        if !is_pg_url(&url) {
            return;
        }
        let schema = format!(
            "sm_rs_{}",
            crate::crypto::hex(&crate::crypto::random_bytes(4).unwrap())
        );
        let db = Db::open_with_schema(&url, Some(&schema)).unwrap();
        assert_eq!(db.dialect(), "postgres");
        let root = crate::config::find_root(&crate::config::env_now()).unwrap();
        let applied = crate::migrate::migrate(&db, &crate::config::migrations_dir(&root))
            .await
            .unwrap();
        assert!(!applied.is_empty());
        let again = crate::migrate::migrate(&db, &crate::config::migrations_dir(&root))
            .await
            .unwrap();
        assert!(again.is_empty());
        db.drop_schema().await.unwrap();
    }
}
