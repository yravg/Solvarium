//! `server/usage.mjs` (T-11-05): the app reports schedule runs (POST /api/orgs/:org/usage), and the operators named in
//! `SCHEDMATE_OPERATORS` read the usage per tenant as JSON, CSV or the operations page (everyone else gets 404). The page lists
//! the backups of `SCHEDMATE_BACKUP_DIR` (`backupStatus` of `server/backup.mjs`). `usage.track` itself runs in the pipeline
//! ([`crate::auth::track_usage`]). Dates follow V8: `YYYY-MM-DD` with a day up to 31 in any month is rolled over
//! (`2026-02-30` is 2 March), a month or day out of range throws (500), like `new Date(NaN).toISOString()`.

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{SqlValue, Tx};
use crate::ojson::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use crate::routes::Port;
use crate::{auth, js, migrate};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const KINDS: [&str; 4] = ["api-call", "project-save", "schedule-run", "agent-request"];
const COLS: [&str; 5] = [
    "activeUsers",
    "api-call",
    "project-save",
    "schedule-run",
    "agent-request",
];
const LABEL: [&str; 5] = [
    "Active users",
    "API calls",
    "Projects saved",
    "Schedule runs",
    "Agent requests",
];
const DAY: i64 = 86_400_000;
/// The keys an object literal inherits from Object.prototype: `SPAN[period]` is truthy for them, then the date math throws.
const PROTO: [&str; 12] = [
    "constructor",
    "__defineGetter__",
    "__defineSetter__",
    "hasOwnProperty",
    "__lookupGetter__",
    "__lookupSetter__",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "toString",
    "valueOf",
    "__proto__",
    "toLocaleString",
];

struct Env {
    ops: Vec<String>,
    backup_dir: Option<PathBuf>,
}

/// `operators` and `backupDir` of createApp, read from the environment once.
fn env() -> &'static Env {
    static ENV: OnceLock<Env> = OnceLock::new();
    ENV.get_or_init(|| Env {
        ops: std::env::var("SCHEDMATE_OPERATORS")
            .unwrap_or_default()
            .split(',')
            .map(|e| js::trim(e).to_lowercase())
            .filter(|e| !e.is_empty())
            .collect(),
        backup_dir: std::env::var("SCHEDMATE_BACKUP_DIR")
            .ok()
            .filter(|d| !d.is_empty())
            .map(PathBuf::from),
    })
}

fn range_error<T>() -> R<T> {
    Err(E::Other("RangeError: Invalid time value".into()))
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `Date.parse(d + 'T00:00:00Z')` of a `YYYY-MM-DD` as days since 1970, `None` for NaN.
fn parse_day(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let n = |a: usize, z: usize| {
        s.get(a..z)
            .filter(|x| x.bytes().all(|c| c.is_ascii_digit()))
            .and_then(|x| x.parse::<i64>().ok())
    };
    let (y, m, d) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then(|| days_from_civil(y, m, 1) + d - 1)
}

/// `new Date(days * 86400000).toISOString().slice(0, 10)`, years outside 0..9999 as `±YYYYYY`.
fn fmt_day(days: i64) -> String {
    let iso = migrate::iso_from_ms(days * DAY);
    let (y, rest) = iso.split_at(iso.len() - 20);
    let y: i64 = y.parse().unwrap_or(0);
    let year = if (0..=9999).contains(&y) {
        format!("{y:04}")
    } else {
        format!("{}{:06}", if y < 0 { '-' } else { '+' }, y.abs())
    };
    format!("{year}{rest}").chars().take(10).collect()
}

/// `addDays(d, n)`.
fn add_days(d: &str, n: i64) -> R<String> {
    match parse_day(d) {
        Some(x) => Ok(fmt_day(x + n)),
        None => range_error(),
    }
}

/// `Date.parse` of an ISO time (`YYYY-MM-DD` with an optional `THH:MM(:SS(.sss))Z`); other forms read as NaN here.
fn parse_iso_ms(s: &str) -> Option<i64> {
    let day = parse_day(s.get(..10)?)?;
    let t = &s[10..];
    if t.is_empty() {
        return Some(day * DAY);
    }
    let t = t.strip_prefix('T')?.strip_suffix('Z')?;
    let (hms, ms) = t.split_once('.').map_or((t, "0"), |(a, b)| (a, b));
    let p: Vec<i64> = hms
        .split(':')
        .map(|x| x.parse::<i64>().ok().filter(|_| x.len() == 2))
        .collect::<Option<_>>()?;
    let (h, mi, sec) = match p[..] {
        [h, m] => (h, m, 0),
        [h, m, s] => (h, m, s),
        _ => return None,
    };
    let frac: i64 = format!("{ms:0<3}").get(..3)?.parse().ok()?;
    (h <= 24 && mi < 60 && sec < 60)
        .then(|| day * DAY + h * 3_600_000 + mi * 60_000 + sec * 1000 + frac)
}

fn n_of(r: Option<crate::db::Row>) -> JsValue {
    r.and_then(|r| r.get("n").map(JsValue::sql))
        .unwrap_or(JsValue::Null)
}

/// `backupStatus(dir, now)`: the backups of the last 7 days and the newest restore test.
fn backup_status(dir: &Path, now: i64) -> R<JsValue> {
    let from = migrate::iso_from_ms(now - 6 * DAY)[..10].to_string();
    let log = dir.join("restore-tests.jsonl");
    let mut last = JsValue::Null;
    if log.exists() {
        let t = std::fs::read_to_string(&log).map_err(|e| E::Other(e.to_string()))?;
        for l in js::trim(&t).split('\n').filter(|l| !l.is_empty()) {
            last = ojson::parse(l).map_err(E::Other)?;
        }
    }
    let mut found: Vec<(String, String, u64)> = vec![];
    if dir.exists() {
        let rd = std::fs::read_dir(dir).map_err(|e| E::Other(e.to_string()))?;
        for f in rd.flatten() {
            let name = f.file_name().to_string_lossy().into_owned();
            let Some(rest) = name.strip_prefix("schedmate-") else {
                continue;
            };
            let (Some(day), Some(ext)) = (rest.get(..10), rest.get(10..)) else {
                continue;
            };
            let kind_ok = matches!(ext, ".db" | ".dump" | ".db.enc" | ".dump.enc");
            if parse_shape(day) && kind_ok {
                let bytes = std::fs::metadata(f.path())
                    .map_err(|e| E::Other(e.to_string()))?
                    .len();
                found.push((name.clone(), day.to_string(), bytes));
            }
        }
    }
    found.sort_by(|a, b| a.0.cmp(&b.0)); // readdir order (libuv sorts), then the stable sort by day
    found.sort_by(|a, b| a.1.cmp(&b.1));
    let backups = found
        .into_iter()
        .filter(|(_, day, _)| *day >= from)
        .map(|(_, day, bytes)| {
            JsValue::Obj(vec![
                ("day".into(), JsValue::Str(day)),
                ("bytes".into(), JsValue::Num(bytes as f64)),
            ])
        })
        .collect();
    let current = js::truthy(&last.value())
        && js::truthy(&last.get_key("pass").value())
        && last
            .get_key("at")
            .as_str()
            .and_then(parse_iso_ms)
            .is_some_and(|at| now - at <= 7 * DAY);
    Ok(JsValue::Obj(vec![
        ("backups".into(), JsValue::Arr(backups)),
        ("lastRestoreTest".into(), last),
        ("restoreTestCurrent".into(), JsValue::Bool(current)),
    ]))
}

/// `\d{4}-\d{2}-\d{2}` (the day part of the backup file name).
fn parse_shape(d: &str) -> bool {
    let b = d.as_bytes();
    b.len() == 10
        && b.iter().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                *c == b'-'
            } else {
                c.is_ascii_digit()
            }
        })
}

trait Key {
    fn get_key(&self, k: &str) -> JsValue;
    fn as_str(&self) -> Option<&str>;
}

impl Key for JsValue {
    fn get_key(&self, k: &str) -> JsValue {
        JsValue::get(self, k).cloned().unwrap_or(JsValue::Null)
    }
    fn as_str(&self) -> Option<&str> {
        match self {
            JsValue::Str(s) => Some(s),
            _ => None,
        }
    }
}

/// `summary(period, date)`: the usage per tenant and per day, and the backups.
pub struct Summary {
    period: String,
    from: String,
    to: String,
    tenants: Vec<Vec<(String, JsValue)>>,
    series: Vec<Vec<(String, JsValue)>>,
    backups: JsValue,
}

fn summary(t: &Tx<'_>, period: &str, date: Option<&str>, now: i64) -> R<Summary> {
    let today = migrate::iso_from_ms(now)[..10].to_string();
    if PROTO.contains(&period) {
        return range_error();
    }
    let (period, span) = match period {
        "week" => ("week", 7),
        "month" => ("month", 30),
        _ => ("day", 1),
    };
    let date = date
        .filter(|d| parse_shape(d))
        .map_or(today, str::to_string);
    let from = add_days(&date, 1 - span)?;
    let mut tenants = vec![];
    for a in t.all("SELECT id, name FROM accounts ORDER BY name", &[])? {
        let id = a.get("id").cloned().unwrap_or(SqlValue::Null);
        let mut row = vec![
            ("id".into(), JsValue::sql(&id)),
            (
                "name".into(),
                a.get("name").map_or(JsValue::Null, JsValue::sql),
            ),
        ];
        let users = t.get(
            "SELECT COUNT(DISTINCT user_id) AS n FROM usage_users WHERE account_id = ? AND day BETWEEN ? AND ?",
            &[id.clone(), text(&from), text(&date)],
        )?;
        row.push(("activeUsers".into(), n_of(users)));
        for k in KINDS {
            let n = t.get(
                "SELECT COALESCE(SUM(count), 0) AS n FROM usage_daily WHERE account_id = ? AND kind = ? AND day BETWEEN ? AND ?",
                &[id.clone(), text(k), text(&from), text(&date)],
            )?;
            row.push((k.into(), n_of(n)));
        }
        tenants.push(row);
    }
    let mut series = vec![];
    let mut d = from.clone();
    while d <= date {
        let mut s = vec![("day".to_string(), JsValue::Str(d.clone()))];
        for k in KINDS {
            let n = t.get(
                "SELECT COALESCE(SUM(count), 0) AS n FROM usage_daily WHERE kind = ? AND day = ?",
                &[text(k), text(&d)],
            )?;
            s.push((k.into(), n_of(n)));
        }
        series.push(s);
        d = add_days(&d, 1)?;
    }
    let backups = match &env().backup_dir {
        Some(dir) => backup_status(dir, now)?,
        None => JsValue::Null,
    };
    Ok(Summary {
        period: period.into(),
        from,
        to: date,
        tenants,
        series,
        backups,
    })
}

fn json(s: &Summary) -> String {
    let objs = |v: &[Vec<(String, JsValue)>]| {
        JsValue::Arr(v.iter().map(|o| JsValue::Obj(o.clone())).collect())
    };
    JsValue::Obj(vec![
        ("period".into(), JsValue::Str(s.period.clone())),
        ("from".into(), JsValue::Str(s.from.clone())),
        ("to".into(), JsValue::Str(s.to.clone())),
        ("tenants".into(), objs(&s.tenants)),
        ("series".into(), objs(&s.series)),
        ("backups".into(), s.backups.clone()),
    ])
    .stringify()
}

/// `String(v)` of a summary cell.
fn cell_text(v: &JsValue) -> String {
    js::string_of(&v.value())
}

fn col(o: &[(String, JsValue)], k: &str) -> String {
    o.iter()
        .find(|(n, _)| n == k)
        .map_or_else(|| "undefined".into(), |(_, v)| cell_text(v))
}

fn csv(s: &Summary) -> (String, Vec<u8>) {
    let cell = |v: String| {
        if v.contains(['"', ',', '\n']) {
            format!("\"{}\"", v.replace('"', "\"\""))
        } else {
            v
        }
    };
    let mut rows: Vec<Vec<String>> = vec![
        ["from", "to", "tenant_id", "tenant"]
            .iter()
            .chain(COLS.iter())
            .map(|x| (*x).to_string())
            .collect(),
    ];
    for t in &s.tenants {
        let mut r = vec![s.from.clone(), s.to.clone(), col(t, "id"), col(t, "name")];
        r.extend(COLS.iter().map(|c| col(t, c)));
        rows.push(r);
    }
    let body: String = rows
        .into_iter()
        .map(|r| r.into_iter().map(cell).collect::<Vec<_>>().join(","))
        .collect::<Vec<_>>()
        .join("\r\n")
        + "\r\n";
    (
        format!("schedmate-usage-{}-{}.csv", s.period, s.to),
        body.into_bytes(),
    )
}

/// `esc(s)`: `& < > " '` as numeric character references.
fn esc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' | '<' | '>' | '"' | '\'' => o.push_str(&format!("&#{};", u32::from(c))),
            _ => o.push(c),
        }
    }
    o
}

/// `x.toFixed(1)` of a non-negative finite number (a tie rounds up, as the spec's "the larger n").
fn fixed1(x: f64) -> String {
    let exact = format!("{x:.60}");
    let (_, frac) = exact.split_once('.').unwrap_or((&exact, ""));
    let tie = frac.len() > 1 && frac.as_bytes()[1] == b'5' && frac[2..].bytes().all(|b| b == b'0');
    if tie {
        format!("{:.1}", x + 0.05 / 2.0)
    } else {
        format!("{x:.1}")
    }
}

fn num(v: &JsValue) -> f64 {
    match v {
        JsValue::Num(n) => *n,
        _ => f64::NAN,
    }
}

/// `page(s)`: the operations page of GET /ops (the route sends `page_html` through `ops::html_reply`).
pub fn page(s: &Summary, now: i64) -> Result<String, String> {
    page_html(s, now).map_err(|e| match e {
        E::Http(_, m) | E::Other(m) => m,
    })
}

fn page_html(s: &Summary, now: i64) -> R<String> {
    let calls: Vec<f64> = s
        .series
        .iter()
        .map(|d| {
            d.iter()
                .find(|(k, _)| k == "api-call")
                .map_or(f64::NAN, |(_, v)| num(v))
        })
        .collect();
    let max = calls.iter().fold(1.0_f64, |m, x| m.max(*x));
    let (w, h) = (640.0_f64, 120.0_f64);
    let bw = w / s.series.len() as f64;
    let mut bars = String::new();
    for (i, d) in s.series.iter().enumerate() {
        let bh = (calls[i] / max * (h - 20.0) + 0.5).floor();
        bars.push_str(&format!(
            r##"<rect x="{}" y="{}" width="{}" height="{}" fill="#3aa57a"><title>{}: {} API calls</title></rect>"##,
            fixed1(i as f64 * bw + 1.0),
            js::number_json(h - 14.0 - bh),
            fixed1((bw - 2.0).max(1.0)),
            js::number_json(bh),
            col(d, "day"),
            col(d, "api-call"),
        ));
    }
    let axis = format!(
        r#"<text x="0" y="{}" font-size="10">{}</text><text x="{w}" y="{}" font-size="10" text-anchor="end">{}</text>"#,
        h - 2.0,
        s.from,
        h - 2.0,
        s.to
    );
    let link = |p: &str| {
        format!(
            r#"<a href="?period={p}&date={}"{}>{p}</a>"#,
            s.to,
            if p == s.period {
                r#" aria-current="page""#
            } else {
                ""
            }
        )
    };
    let b = &s.backups;
    let backups = if !js::truthy(&b.value()) {
        "<p>No backup folder is configured (SCHEDMATE_BACKUP_DIR).</p>".to_string()
    } else {
        let today = migrate::iso_from_ms(now)[..10].to_string();
        let list = match b.get_key("backups") {
            JsValue::Arr(a) => a,
            _ => {
                return Err(E::Other(
                    "TypeError: b.backups.find is not a function".into(),
                ));
            }
        };
        let mut items = String::new();
        for i in 0..7 {
            let d = add_days(&today, i - 6)?;
            let x = list
                .iter()
                .find(|y| y.get_key("day").as_str() == Some(d.as_str()));
            let what = match x {
                Some(x) => format!(
                    "backup {} KB",
                    js::number_json((num(&x.get_key("bytes")) / 1024.0 + 0.5).floor())
                ),
                None => "<strong>missing</strong>".into(),
            };
            items.push_str(&format!("<li>{d}: {what}</li>"));
        }
        let t = b.get_key("lastRestoreTest");
        let restore = if js::truthy(&t.value()) {
            format!(
                "{} {} (backup {})",
                esc(&cell_text(&t.get_key_or_undefined("at"))),
                if js::truthy(&t.get_key("pass").value()) {
                    "passed"
                } else {
                    "<strong>failed</strong>"
                },
                esc(&cell_text(&t.get_key_or_undefined("backup")))
            )
        } else {
            "<strong>none yet</strong>".into()
        };
        let current = if js::truthy(&b.get_key("restoreTestCurrent").value()) {
            "A passed test is within the last 7 days."
        } else {
            "<strong>No passed test in the last 7 days.</strong>"
        };
        format!(
            "<ul data-testid=\"ops-backups\">{items}</ul>\n<p data-testid=\"ops-restore\">Restore test: {restore}. {current}</p>"
        )
    };
    let head: String = LABEL.iter().map(|l| format!("<th>{l}</th>")).collect();
    let mut body: String = s
        .tenants
        .iter()
        .map(|t| {
            let cells: String = COLS
                .iter()
                .map(|c| format!("<td>{}</td>", col(t, c)))
                .collect();
            format!(
                "<tr><td>{} <small>#{}</small></td>{cells}</tr>",
                esc(&col(t, "name")),
                col(t, "id")
            )
        })
        .collect();
    if body.is_empty() {
        body = format!(
            r#"<tr><td colspan="{}">No tenants yet.</td></tr>"#,
            COLS.len() + 1
        );
    }
    let nav = ["day", "week", "month"].map(link).join(" · ");
    let (from, to, period) = (&s.from, &s.to, &s.period);
    Ok(format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Solvarium operations</title>
<style>body{{font:14px system-ui,sans-serif;margin:24px;max-width:960px;color:#1d2b25;background:#fff}}table{{border-collapse:collapse;width:100%}}th,td{{border-bottom:1px solid #d6e2dc;padding:6px 8px;text-align:right}}th:first-child,td:first-child{{text-align:left}}a[aria-current]{{font-weight:700}}svg{{max-width:100%;height:auto}}</style></head><body>
<h1>Solvarium operations</h1>
<form method="get"><nav>Period: {nav}</nav> <label>Ending <input type="date" name="date" value="{to}"></label><input type="hidden" name="period" value="{period}"> <button>Show</button> <a href="/api/ops/usage.csv?period={period}&date={to}" download>Download CSV</a></form>
<h2>Usage per tenant, {from} to {to}</h2>
<table data-testid="ops-usage"><thead><tr><th>Tenant</th>{head}</tr></thead><tbody>{body}</tbody></table>
<h2>API calls per day</h2>
<svg viewBox="0 0 {w} {h}" role="img" aria-label="API calls per day, {from} to {to}">{bars}{axis}</svg>
<h2>Backups, last 7 days</h2>
{backups}
</body></html>"#
    ))
}

trait Undefined {
    fn get_key_or_undefined(&self, k: &str) -> JsValue;
}

impl Undefined for JsValue {
    /// `o[k]` where a missing key prints as `undefined` in a template.
    fn get_key_or_undefined(&self, k: &str) -> JsValue {
        JsValue::get(self, k)
            .cloned()
            .unwrap_or_else(|| JsValue::Str("undefined".into()))
    }
}

fn operator(user: &User) -> Result<(), Fail> {
    if env().ops.contains(&user.email.to_lowercase()) {
        Ok(())
    } else {
        Err(Fail::Http {
            status: 404,
            message: "Not found.".into(),
        })
    }
}

fn report(
    t: &Tx<'_>,
    user: &User,
    org: &SqlValue,
    kind: Option<&serde_json::Value>,
    day: &str,
) -> R<String> {
    if Auth::role_in(t, &user.id, org)?.is_none() {
        return refuse(404, "Not found.");
    }
    if kind.and_then(serde_json::Value::as_str) != Some("schedule-run") {
        return refuse(400, "Only schedule-run can be reported.");
    }
    t.run(
        "INSERT INTO usage_daily (day, account_id, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT (day, account_id, kind) DO UPDATE SET count = usage_daily.count + 1",
        &[text(day), org.clone(), text("schedule-run")],
    )?;
    t.run("INSERT INTO usage_users (day, account_id, user_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", &[text(day), org.clone(), text(&user.id)])?;
    Ok(r#"{"recorded":"schedule-run"}"#.into())
}

/// The usage routes: POST /api/orgs/:org/usage, GET /ops, GET /api/ops/usage, GET /api/ops/usage.csv.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let now = (app.clock)();
    if port == Port::UsageReport {
        let kind = match &ctx.body {
            serde_json::Value::Null => {
                return Err(Fail::Internal(
                    "TypeError: Cannot read properties of null (reading 'kind')".into(),
                ));
            }
            serde_json::Value::Object(o) => o.get("kind").cloned(),
            _ => None,
        };
        let org = auth::num(m.get(1).map_or("", String::as_str));
        let day = migrate::iso_from_ms(now)[..10].to_string();
        let body = app
            .db
            .call(move |t| report(t, &user, &org, kind.as_ref(), &day))
            .await?;
        return Ok(Reply {
            status: 200,
            body: Some(body),
            headers: vec![],
        });
    }
    operator(&user)?;
    let q = |k: &str| {
        ctx.query
            .iter()
            .find(|(n, _)| n == k)
            .map(|(_, v)| v.clone())
            .filter(|v| !v.is_empty())
    };
    let (period, date) = (q("period").unwrap_or_else(|| "day".into()), q("date"));
    let s = app
        .db
        .call(move |t| summary(t, &period, date.as_deref(), now))
        .await?;
    Ok(match port {
        Port::OpsPage => crate::ops::html_reply(app.config.production, page_html(&s, now)?),
        Port::OpsUsage => Reply {
            status: 200,
            body: Some(json(&s)),
            headers: vec![],
        },
        _ => {
            let (name, bytes) = csv(&s);
            file_reply(&name, "text/csv; charset=utf-8", &bytes)
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_like_v8() {
        assert_eq!(add_days("2026-02-30", 0).unwrap(), "2026-03-02");
        assert_eq!(add_days("2026-01-01", -1).unwrap(), "2025-12-31");
        assert_eq!(add_days("0000-01-01", -1).unwrap(), "-000001-12");
        assert!(add_days("2026-13-01", 0).is_err());
        assert!(add_days("2026-02-32", 0).is_err());
        assert_eq!(parse_iso_ms("1970-01-02T00:00:01.5Z"), Some(DAY + 1500));
        assert_eq!(parse_iso_ms("nope"), None);
    }

    #[test]
    fn to_fixed_and_escape() {
        assert_eq!(fixed1(0.25), "0.3");
        assert_eq!(fixed1(92.42857142857143), "92.4");
        assert_eq!(fixed1(640.0), "640.0");
        assert_eq!(esc("<a & 'b'>"), "&#60;a &#38; &#39;b&#39;&#62;");
    }
}
