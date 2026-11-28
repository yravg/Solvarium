//! Port of `server/db/migrate.mjs` for SQLite: the same migration files (`server/db/migrations/NNN-name.sql`, the `.pg.sql` twins are
//! PostgreSQL's), the same bookkeeping table `schema_migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL)` holding the file names, the
//! same order (file names sorted) and one transaction for the whole run. A database migrated by Node opens here with nothing re-applied,
//! and the reverse (test-server-rs.mjs proves both). Not ported: the PostgreSQL advisory lock and `.pg.sql` choice (PostgreSQL slice),
//! the `node server/db/migrate.mjs` command line.

use crate::db::{Db, DbError, SqlValue};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// `/^\d+-.+\.sql$/` and not `*.pg.sql`.
fn is_migration(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".sql") else {
        return false;
    };
    let digits = stem.bytes().take_while(u8::is_ascii_digit).count();
    digits > 0
        && stem.as_bytes().get(digits) == Some(&b'-')
        && stem.len() > digits + 1
        && !name.ends_with(".pg.sql")
}

/// `migrationIds()`: the migration file names of `dir`, sorted.
pub fn migration_ids(dir: &Path) -> Result<Vec<String>, DbError> {
    let entries =
        std::fs::read_dir(dir).map_err(|e| DbError::Io(format!("{}: {e}", dir.display())))?;
    let mut ids = Vec::new();
    for e in entries {
        let e = e.map_err(|e| DbError::Io(e.to_string()))?;
        if let Some(name) = e.file_name().to_str().filter(|n| is_migration(n)) {
            ids.push(name.to_string());
        }
    }
    ids.sort();
    Ok(ids)
}

/// `new Date(ms).toISOString()`: `YYYY-MM-DDTHH:MM:SS.sssZ` (UTC).
pub fn iso_from_ms(ms: i64) -> String {
    let days = ms.div_euclid(86_400_000);
    let rem = ms.rem_euclid(86_400_000);
    // civil-from-days (H. Hinnant), proleptic Gregorian
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    let (h, mi, s, milli) = (
        rem / 3_600_000,
        rem / 60_000 % 60,
        rem / 1000 % 60,
        rem % 1000,
    );
    format!("{y:04}-{m:02}-{d:02}T{h:02}:{mi:02}:{s:02}.{milli:03}Z")
}

/// `Date.now()`.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
        .unwrap_or(0)
}

/// `migrate(db)`: applies, in one transaction, every migration of `dir` the database has not recorded; answers the names applied.
pub async fn migrate(db: &Db, dir: &Path) -> Result<Vec<String>, DbError> {
    let ids = migration_ids(dir)?;
    let dir: PathBuf = dir.to_path_buf();
    db.tx(move |t| {
        t.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL)")?;
        let done: Vec<String> =
            t.all("SELECT name FROM schema_migrations", &[])?.iter().filter_map(|r| r.get("name").map(SqlValue::to_text)).collect();
        let mut applied = Vec::new();
        for f in ids {
            if done.contains(&f) {
                continue;
            }
            let sql = std::fs::read_to_string(dir.join(&f)).map_err(|e| DbError::Io(format!("{f}: {e}")))?;
            t.exec(&sql)?;
            t.run(
                "INSERT INTO schema_migrations (name, at) VALUES (?, ?)",
                &[SqlValue::Text(f.clone()), SqlValue::Text(iso_from_ms(now_ms()))],
            )?;
            applied.push(f);
        }
        Ok(applied)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_filter_like_migrate_mjs() {
        assert!(is_migration("001-plans.sql"));
        assert!(!is_migration("001-plans.pg.sql"));
        assert!(!is_migration("001-.sql"));
        assert!(!is_migration("plans.sql"));
        assert!(!is_migration("001-plans.sql.bak"));
        assert!(is_migration("10-x.y.sql"));
    }

    #[test]
    fn iso_matches_to_iso_string() {
        assert_eq!(iso_from_ms(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_from_ms(1_795_874_400_123), "2026-11-28T14:00:00.123Z");
        assert_eq!(iso_from_ms(951_782_400_000), "2000-02-29T00:00:00.000Z");
        assert_eq!(iso_from_ms(-1), "1969-12-31T23:59:59.999Z");
    }
}
