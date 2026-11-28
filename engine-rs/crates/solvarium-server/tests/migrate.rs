//! The migration bookkeeping of `server/db/migrate.mjs` on the repo's own migration files: every file once, in name order, one
//! transaction, the file name and an ISO time in `schema_migrations`, nothing re-applied on a second run or on names already recorded.
//! The Node <-> Rust exchange of one database file is proven by `app/scripts/test-server-rs.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "test helpers fail the test"
)]

use solvarium_server::db::{Db, SqlValue};
use solvarium_server::{config, migrate};
use std::path::{Path, PathBuf};

fn dir() -> PathBuf {
    config::migrations_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.."))
}

fn is_iso(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 24
        && b.iter().enumerate().all(|(i, c)| match i {
            4 | 7 => *c == b'-',
            10 => *c == b'T',
            13 | 16 => *c == b':',
            19 => *c == b'.',
            23 => *c == b'Z',
            _ => c.is_ascii_digit(),
        })
}

#[tokio::test]
async fn applies_every_file_once_in_order() {
    let ids = migrate::migration_ids(&dir()).expect("ids");
    assert_eq!(
        ids.first().map(String::as_str),
        Some("001-plans.sql"),
        "the repo's own migrations ({})",
        ids.len()
    );
    assert!(ids.windows(2).all(|w| w[0] < w[1]), "sorted");
    assert!(ids.iter().all(|f| !f.ends_with(".pg.sql")));
    let db = Db::open(":memory:").expect("open");
    assert_eq!(migrate::migrate(&db, &dir()).await.expect("first"), ids);
    assert!(
        migrate::migrate(&db, &dir())
            .await
            .expect("second")
            .is_empty(),
        "nothing re-applied"
    );
    let rows = db
        .all(
            "SELECT name, at FROM schema_migrations ORDER BY name",
            vec![],
        )
        .await
        .expect("rows");
    let names: Vec<String> = rows
        .iter()
        .map(|r| r.get("name").map(SqlValue::to_text).unwrap_or_default())
        .collect();
    assert_eq!(names, ids);
    assert!(
        rows.iter()
            .all(|r| is_iso(&r.get("at").map(SqlValue::to_text).unwrap_or_default()))
    );
}

#[tokio::test]
async fn trusts_the_names_already_recorded() {
    let ids = migrate::migration_ids(&dir()).expect("ids");
    let db = Db::open(":memory:").expect("open");
    db.exec("CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL)")
        .await
        .expect("table");
    for id in &ids {
        db.run(
            "INSERT INTO schema_migrations (name, at) VALUES (?, 'x')",
            vec![SqlValue::Text(id.clone())],
        )
        .await
        .expect("mark");
    }
    assert!(
        migrate::migrate(&db, &dir())
            .await
            .expect("migrate")
            .is_empty(),
        "every recorded file is skipped"
    );
    let tables = db
        .all(
            "SELECT name FROM sqlite_master WHERE type = 'table'",
            vec![],
        )
        .await
        .expect("tables");
    assert_eq!(
        tables.len(),
        1,
        "no migration SQL ran, only the bookkeeping table exists"
    );
    let at = db
        .all("SELECT DISTINCT at FROM schema_migrations", vec![])
        .await
        .expect("at");
    assert_eq!(at.len(), 1, "the recorded rows are untouched");
}

#[tokio::test]
async fn a_failing_file_rolls_back_the_whole_run() {
    let tmp = std::env::temp_dir().join(format!("solvarium-server-migrate-{}", std::process::id()));
    std::fs::create_dir_all(&tmp).expect("tmp");
    std::fs::write(tmp.join("001-ok.sql"), "CREATE TABLE a (x INTEGER);").expect("write");
    std::fs::write(tmp.join("002-bad.sql"), "CREATE TABLE b (;").expect("write");
    std::fs::write(tmp.join("002-bad.pg.sql"), "not for sqlite").expect("write");
    let db = Db::open(":memory:").expect("open");
    assert!(migrate::migrate(&db, &tmp).await.is_err());
    let tables = db
        .all(
            "SELECT name FROM sqlite_master WHERE type = 'table'",
            vec![],
        )
        .await
        .expect("tables");
    assert!(
        tables.is_empty(),
        "no table and no bookkeeping row survive: {tables:?}"
    );
    std::fs::remove_dir_all(&tmp).expect("cleanup");
}
