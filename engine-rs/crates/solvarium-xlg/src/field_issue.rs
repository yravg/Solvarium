//! `analysis/xlg/fieldIssue.js` (canvas rows 8-9, cards XLG-78..80): the issue rules shared by the HLV and PLV books. File names
//! `<project>-<type>_<vessel>_<kind>_<YYMMDD>_R<n>.xlsx` and sheet names `'<code>-Sch. DD-MMM'` of the report day a cut-off closes,
//! the issue check (name, sheet, cut-off cell and data date name the same day), the content hash (FNV-1a over sorted-key JSON), the
//! diff of two issues, the change log and the reissue gate. Equal to the JS on `golden/xlg-hlv.json`.

use std::collections::HashSet;
use std::fmt;

use serde_json::{Value, json};

use crate::field_time::{DAY, fmt_day};
use crate::js::{self, el, g, n, num, obj};

const MON: [&str; 12] = [
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

/// Refusals of fieldIssue
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FieldIssueError {
    /// `reissue`: the previous file name does not follow the pattern
    NotIssueName(String),
    /// Rust only: an argument is not the object or list the JS reads (JS throws a TypeError)
    BadInput(&'static str),
}

impl fmt::Display for FieldIssueError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotIssueName(s) => write!(f, "fieldIssue: {s} is not an issue file name"),
            Self::BadInput(w) => write!(f, "fieldIssue: {w}"),
        }
    }
}

impl std::error::Error for FieldIssueError {}

/// `issueDay(cutoff)`: the day number a cut-off closes (one minute before it)
#[must_use]
pub fn issue_day(cutoff: f64) -> f64 {
    ((cutoff - 1.0) / DAY).floor()
}

/// (year, month 0-11, day) of a day number as strings of `String(n)` (NaN for an invalid date)
struct Ymd {
    y: Option<i64>,
    m: Option<usize>,
    d: Option<i64>,
}
fn ymd(day: f64) -> Ymd {
    let u = js::utc(day * DAY * 60000.0);
    Ymd {
        y: u.map(|u| u.y),
        m: u.map(|u| u.mon),
        d: u.map(|u| u.d),
    }
}
fn d2(v: Option<i64>) -> String {
    v.map_or_else(|| "NaN".into(), |x| js::pad2(&x.to_string()))
}

/// `fileName({ project, type, vessel, kind, cutoff, rev = 0 })`
#[must_use]
pub fn file_name(a: &Value) -> String {
    let s = |k: &str| js::jstr(g(a, k));
    let rev = g(a, "rev").map_or_else(|| "0".into(), |v| js::jstr(Some(v)));
    let t = ymd(issue_day(num(g(a, "cutoff"))));
    let m1 = t.m.map(|m| i64::try_from(m).unwrap_or(0) + 1);
    format!(
        "{}-{}_{}_{}_{}{}{}_R{rev}.xlsx",
        s("project"),
        s("type"),
        s("vessel"),
        s("kind"),
        d2(t.y.map(|y| y % 100)),
        d2(m1),
        d2(t.d)
    )
}

fn alnum(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// `parseFileName(name)`: `{ project, type, vessel, kind, day, rev }` or null
#[must_use]
pub fn parse_file_name(name: Option<&Value>) -> Value {
    parse_name(&js::jstr(name)).unwrap_or(Value::Null)
}

fn parse_name(s: &str) -> Option<Value> {
    let (project, rest) = s.split_once('-')?;
    let (kind_t, rest) = rest.split_once('_')?;
    let (vessel, rest) = rest.split_once('_')?;
    let (kind, rest) = rest.split_once('_')?;
    let (date, rest) = rest.split_once("_R")?;
    let rev = rest.strip_suffix(".xlsx")?;
    let ok = alnum(project)
        && !kind_t.is_empty()
        && kind_t.bytes().all(|b| b.is_ascii_alphabetic())
        && alnum(vessel)
        && alnum(kind)
        && date.len() == 6
        && date.bytes().all(|b| b.is_ascii_digit())
        && !rev.is_empty()
        && rev.bytes().all(|b| b.is_ascii_digit());
    if !ok {
        return None;
    }
    let p = |i: usize| date.get(i..i + 2).and_then(|x| x.parse::<i64>().ok());
    let (yy, mm, dd) = (p(0)?, p(2)?, p(4)?);
    let day = js::make_day(2000 + yy, mm - 1, dd);
    #[allow(
        clippy::cast_precision_loss,
        reason = "years 2000-2099: small day numbers"
    )]
    let dayf = day as f64;
    if ymd(dayf).d != Some(dd) {
        return None;
    }
    Some(
        json!({ "project": project, "type": kind_t, "vessel": vessel, "kind": kind, "day": dayf, "rev": n(rev.parse::<f64>().unwrap_or(f64::NAN)) }),
    )
}

/// `sheetName(code, cutoff)`: `'<code>-Sch. DD-MMM'`
#[must_use]
pub fn sheet_name(code: Option<&Value>, cutoff: f64) -> String {
    let t = ymd(issue_day(cutoff));
    let m = t.m.and_then(|m| MON.get(m).copied()).unwrap_or("undefined");
    format!("{}-Sch. {}-{m}", js::jstr(code), d2(t.d))
}

/// `parseSheetName(s)`: `{ code, d, m }` (month 0-11) or null
#[must_use]
pub fn parse_sheet_name(s: Option<&Value>) -> Value {
    let text = js::jstr(s);
    let t = js::trim(&text);
    let parsed = (|| {
        let b = t.as_bytes();
        let l = b.len();
        let mon = t.get(l.checked_sub(3)?..)?;
        if !mon.bytes().all(|c| c.is_ascii_uppercase()) || b.get(l.checked_sub(4)?) != Some(&b'-') {
            return None;
        }
        let dd = t.get(l - 6..l - 4)?;
        if !dd.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        let head = t.get(..l - 6)?.trim_end_matches(js::is_ws);
        let code = head.strip_suffix("-Sch.")?;
        if code.is_empty() || code.contains(['\n', '\r', '\u{2028}', '\u{2029}']) {
            return None;
        }
        let mi = MON.iter().position(|&x| x == mon)?;
        Some(json!({ "code": code, "d": dd.parse::<i64>().ok()?, "m": mi }))
    })();
    parsed.unwrap_or(Value::Null)
}

/// `checkIssue({ name, sheet, cutoffCell, dataDate })` -> `{ pass, flags }`
#[must_use]
pub fn check_issue(a: &Value) -> Value {
    let name = g(a, "name");
    let f = parse_file_name(name);
    let Some(fday) = g(&f, "day").map(|v| num(Some(v))) else {
        let msg = format!(
            "{} does not follow <project>-<type>_<vessel>_<kind>_<YYMMDD>_R<n>.xlsx",
            js::jstr(name)
        );
        return json!({ "pass": false, "flags": [{ "what": "name", "msg": msg }] });
    };
    let label = fmt_day(fday * DAY);
    let mut flags = Vec::new();
    let cut = g(a, "cutoffCell");
    if !js::nullish(cut) {
        let d = issue_day(num(cut));
        if d != fday {
            flags.push(json!({ "what": "cutoff", "msg": format!("cut-off cell says {}, the name {label}", fmt_day(d * DAY)) }));
        }
    }
    let dd = g(a, "dataDate");
    if !js::nullish(dd) {
        let d = issue_day(num(dd));
        if d != fday {
            flags.push(json!({ "what": "dataDate", "msg": format!("data date is {}, the name {label}", fmt_day(d * DAY)) }));
        }
    }
    let sheet = g(a, "sheet");
    if !js::nullish(sheet) {
        let s = parse_sheet_name(sheet);
        let t = ymd(fday);
        let ok = !s.is_null()
            && g(&s, "d").and_then(Value::as_i64) == t.d
            && g(&s, "m")
                .and_then(Value::as_u64)
                .and_then(|m| usize::try_from(m).ok())
                == t.m;
        if !ok {
            flags.push(json!({ "what": "sheet", "msg": format!("sheet {} does not name {label}", js::jstr(sheet)) }));
        }
    }
    json!({ "pass": flags.is_empty(), "flags": flags })
}

/// `canon(v)`: JSON with sorted keys (UTF-16 order, as `Array.prototype.sort`), numbers as JS writes them
#[must_use]
pub fn canon(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(x)) => {
            let f = x.as_f64().unwrap_or(f64::NAN);
            if f.is_finite() {
                js::num_str(f)
            } else {
                "null".into()
            }
        }
        Some(Value::String(s)) => serde_json::to_string(s).unwrap_or_default(),
        Some(Value::Array(a)) => format!(
            "[{}]",
            a.iter()
                .map(|x| canon(Some(x)))
                .collect::<Vec<_>>()
                .join(",")
        ),
        Some(Value::Object(o)) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            let parts: Vec<String> = keys
                .iter()
                .map(|k| {
                    format!(
                        "{}:{}",
                        serde_json::to_string(k).unwrap_or_default(),
                        canon(o.get(*k))
                    )
                })
                .collect();
            format!("{{{}}}", parts.join(","))
        }
    }
}

/// `contentHash(content)`: FNV-1a 32-bit over the UTF-8 bytes of `canon(content)`, 8 hex digits
#[must_use]
pub fn content_hash(content: Option<&Value>) -> String {
    let mut h: u32 = 0x811c_9dc5;
    for b in canon(content).bytes() {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

fn list<'a>(v: &'a Value, k: &str) -> Result<Vec<&'a Value>, FieldIssueError> {
    let x = g(v, k);
    if !js::truthy(x) {
        return Ok(Vec::new());
    }
    js::arr(x)
        .map(|a| a.iter().collect())
        .ok_or(FieldIssueError::BadInput("acts and items must be lists"))
}

/// `diffIssues(prev, next)` -> `{ same, toActual, added, removed, moved, itemsAdded }`
///
/// # Errors
/// [`FieldIssueError::BadInput`] when `acts` / `items` is truthy and not a list (JS throws a TypeError).
pub fn diff_issues(prev: &Value, next: &Value) -> Result<Value, FieldIssueError> {
    let mut pa: js::OMap<&Value> = js::OMap::new();
    let mut pk: Vec<Option<&Value>> = Vec::new();
    for a in list(prev, "acts")? {
        let k = js::key(g(a, "id"));
        if !pa.has(&k) {
            pk.push(g(a, "id"));
        }
        pa.set(k, a);
    }
    let mut na: js::OMap<&Value> = js::OMap::new();
    let mut nk: Vec<Option<&Value>> = Vec::new();
    for a in list(next, "acts")? {
        let k = js::key(g(a, "id"));
        if !na.has(&k) {
            nk.push(g(a, "id"));
        }
        na.set(k, a);
    }
    let added: Vec<Value> = nk
        .iter()
        .filter(|k| !pa.has(&js::key(**k)))
        .map(|k| el(*k))
        .collect();
    let removed: Vec<Value> = pk
        .iter()
        .filter(|k| !na.has(&js::key(**k)))
        .map(|k| el(*k))
        .collect();
    let (mut moved, mut to_actual) = (Vec::new(), 0_u32);
    for (i, a) in na.vals.iter().enumerate() {
        let id = nk.get(i).copied().flatten();
        let Some(p) = pa.get(&js::key(id)) else {
            continue;
        };
        if js::truthy(g(a, "actual")) && !js::truthy(g(p, "actual")) {
            to_actual += 1;
        }
        if !js::strict_eq(g(a, "finish"), g(p, "finish")) {
            moved.push(obj([
                ("id", id.cloned()),
                ("from", g(p, "finish").cloned()),
                ("to", g(a, "finish").cloned()),
            ]));
        }
    }
    let pi: HashSet<String> = list(prev, "items")?
        .iter()
        .map(|i| js::key(g(i, "no")))
        .collect();
    let items = list(next, "items")?
        .iter()
        .filter(|i| !pi.contains(&js::key(g(i, "no"))))
        .count();
    let same = content_hash(Some(prev)) == content_hash(Some(next));
    Ok(
        json!({ "same": same, "toActual": to_actual, "added": added, "removed": removed, "moved": moved, "itemsAdded": items }),
    )
}

/// `changeLog(issues)`: one entry per issue `[{ name, content }]` against the one before
///
/// # Errors
/// [`FieldIssueError::BadInput`] when `issues` is not a list or a content holds a non-list `acts` / `items`.
pub fn change_log(issues: &Value) -> Result<Value, FieldIssueError> {
    let list = issues
        .as_array()
        .ok_or(FieldIssueError::BadInput("issues must be a list"))?;
    fn content(x: Option<&Value>) -> Result<&Value, FieldIssueError> {
        x.and_then(|x| g(x, "content"))
            .filter(|c| !c.is_null())
            .ok_or(FieldIssueError::BadInput("every issue needs a content"))
    }
    let mut out = Vec::new();
    for (i, x) in list.iter().enumerate() {
        let hash = Value::String(content_hash(g(x, "content")));
        if i == 0 {
            out.push(obj([
                ("name", g(x, "name").cloned()),
                ("first", Some(Value::Bool(true))),
                ("hash", Some(hash)),
            ]));
            continue;
        }
        let d = diff_issues(content(list.get(i - 1))?, content(Some(x))?)?;
        let mut o = js::spread(Some(&d));
        js::put(&mut o, "name", g(x, "name"));
        o.insert("hash".into(), hash);
        let same = g(&d, "same").and_then(Value::as_bool).unwrap_or(false);
        o.insert(
            "flag".into(),
            if same {
                json!("identical to the issue before")
            } else {
                Value::Null
            },
        );
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `reissue({ prevName, prev, next, reason })`: refused with only `keep` when nothing changed, or without a reason
///
/// # Errors
/// [`FieldIssueError::NotIssueName`] when `prevName` is off the pattern, [`FieldIssueError::BadInput`] for a missing content.
pub fn reissue(a: &Value) -> Result<Value, FieldIssueError> {
    let prev_name = g(a, "prevName");
    let p = parse_file_name(prev_name);
    let Some(rev) = g(&p, "rev").map(|v| num(Some(v))) else {
        return Err(FieldIssueError::NotIssueName(js::jstr(prev_name)));
    };
    let (Some(prev), Some(next)) = (
        g(a, "prev").filter(|v| !v.is_null()),
        g(a, "next").filter(|v| !v.is_null()),
    ) else {
        return Err(FieldIssueError::BadInput(
            "prev and next must be issue contents",
        ));
    };
    let d = diff_issues(prev, next)?;
    let keep = prev_name.cloned();
    if g(&d, "same").and_then(Value::as_bool).unwrap_or(false) {
        return Ok(obj([
            ("refused", Some(json!(true))),
            ("why", Some(json!("no change"))),
            ("options", Some(json!(["keep"]))),
            ("keep", keep),
        ]));
    }
    let reason = g(a, "reason");
    let r = if js::truthy(reason) {
        js::trim(&js::jstr(reason)).to_string()
    } else {
        String::new()
    };
    if r.is_empty() {
        return Ok(obj([
            ("refused", Some(json!(true))),
            ("why", Some(json!("reason needed"))),
            ("options", Some(json!(["keep", "reason"]))),
            ("keep", keep),
        ]));
    }
    let pn = js::jstr(prev_name);
    let base = pn.rfind("_R").and_then(|i| pn.get(..i)).unwrap_or(&pn);
    let name = format!("{base}_R{}.xlsx", js::num_str(rev + 1.0));
    let mut entry = js::spread(Some(&d));
    entry.insert("name".into(), json!(name));
    entry.insert("reason".into(), json!(r));
    Ok(json!({ "refused": false, "name": name, "entry": entry }))
}
