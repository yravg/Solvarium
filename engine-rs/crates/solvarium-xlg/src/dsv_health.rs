//! The DSV book template reader and workbook health check (XLG-58..59), ported from `app/src/analysis/xlg/bookHealth.js`
//! (`readTemplate`, `bookHealth`, `fixOps`, `decide`, `reportSheet`). The JS file header is the contract; the log-day check, the
//! cut-off sheet names and the spool name variants come from [`crate::dsv_log`], [`crate::dsv_revisions`] and [`crate::dsv_registers`].
//!
//! Refused where the JS coerces or throws: a cell or name that is a list or an object where a text is read, a row that is not a
//! list, a non-number pivot `cacheRows` (JS concatenates it), a log `end` that is not a number on a non-empty log, a fractional
//! column, a non-number End row in `fixOps`, a `maxCells` that is not an integer.

use serde_json::{Map, Value, json};
use solvarium_fields::js;

use crate::dsv_log::day_check;
use crate::dsv_registers::merge_variants;
use crate::dsv_revisions::sheet_name;
use crate::dsv_time::{Out, arg, f, get, key, list, ns, obj, put, s, s0, same, trim};
use crate::js::uf;

type R<T> = Result<T, String>;

/// `val(x)`: the cached value of a formula cell (`{ v, f }`), the value itself otherwise.
fn val(x: Option<&Value>) -> Option<&Value> {
    match x {
        Some(Value::Object(o)) => o.get("v"),
        Some(Value::Array(_)) => None,
        x => x,
    }
}

/// `fx(x) || ''` as a text: the formula of a formula cell.
fn fx(x: Option<&Value>) -> R<String> {
    match x {
        Some(Value::Object(o)) if js::truthy(o.get("f")) => s(o.get("f")),
        _ => Ok(String::new()),
    }
}

/// `String(val(x) ?? '').trim()`.
fn txt(x: Option<&Value>) -> R<String> {
    Ok(trim(&s0(val(x))?).to_string())
}

/// `row || []`.
fn cells(v: Option<&Value>) -> R<&[Value]> {
    match v {
        Some(Value::Array(a)) => Ok(a),
        v if !js::truthy(v) => Ok(&[]),
        _ => Err("a row is not a list".into()),
    }
}

/// A row the JS indexes without `|| []`.
fn row_of(v: Option<&Value>) -> R<&[Value]> {
    v.and_then(Value::as_array)
        .map(Vec::as_slice)
        .ok_or_else(|| "a row is not a list".into())
}

fn rows_of(sh: &Value) -> R<&[Value]> {
    list(sh.get("rows"), "rows").map(Vec::as_slice)
}

/// `col(c)`: column letters of a 0-based column; undefined (NaN) or below 0 is blank.
fn col(c: f64) -> R<String> {
    if c.is_nan() || c + 1.0 <= 0.0 {
        return Ok(String::new());
    }
    if c.fract() != 0.0 || c > 1e15 {
        return Err("a column is not a whole number".into());
    }
    #[allow(clippy::cast_possible_truncation, reason = "whole and below 2^53")]
    Ok(crate::col_name(c as i64 + 1))
}

/// `ref(r, c)`: `A1` of 0-based row and column.
fn rf(r: f64, c: f64) -> R<String> {
    Ok(format!("{}{}", col(c)?, ns(r + 1.0)))
}

/// A column read from JSON: undefined is NaN, a number as it is.
fn cnum(v: Option<&Value>) -> R<f64> {
    match v {
        None => Ok(f64::NAN),
        v => f(v, "column"),
    }
}

fn named<'a>(sheets: &'a [Value], name: &str) -> Option<&'a Value> {
    sheets
        .iter()
        .find(|s| s.get("name").and_then(Value::as_str) == Some(name))
}

fn find_cell(rows: &[Value], test: impl Fn(&str) -> bool) -> R<Option<(usize, usize)>> {
    for (r, row) in rows.iter().enumerate() {
        for (c, x) in cells(Some(row))?.iter().enumerate() {
            if test(&txt(Some(x))?) {
                return Ok(Some((r, c)));
            }
        }
    }
    Ok(None)
}

fn digits(t: &str) -> bool {
    !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit())
}

fn has_ref(t: &str) -> bool {
    t.to_ascii_lowercase().contains("#ref")
}

fn starts_ci(t: &str, p: &str) -> bool {
    t.as_bytes()
        .get(..p.len())
        .is_some_and(|b| b.eq_ignore_ascii_case(p.as_bytes()))
}

/// `/^Shutdown \(\d{1,2} - \d{1,2} [A-Z][a-z]{2} \d{4}\)/`
fn shutdown(t: &str) -> bool {
    let b = t.as_bytes();
    if !b.starts_with(b"Shutdown (") {
        return false;
    }
    let mut i = 10;
    let day = |i: &mut usize, then: &[u8]| {
        let n = b[*i..]
            .iter()
            .take(2)
            .take_while(|c| c.is_ascii_digit())
            .count();
        *i += n;
        let ok = n > 0 && b[*i..].starts_with(then);
        *i += then.len();
        ok
    };
    if !day(&mut i, b" - ") || !day(&mut i, b" ") {
        return false;
    }
    let at = |k: usize, p: fn(&u8) -> bool| b.get(i + k).is_some_and(p);
    at(0, u8::is_ascii_uppercase)
        && at(1, u8::is_ascii_lowercase)
        && at(2, u8::is_ascii_lowercase)
        && at(3, |c| *c == b' ')
        && (4..8).all(|k| at(k, u8::is_ascii_digit))
        && at(8, |c| *c == b')')
}

/// `/^20\d\d-\d\d charter/i`
fn charter(t: &str) -> bool {
    let b = t.as_bytes();
    let d = |k: usize| b.get(k).is_some_and(u8::is_ascii_digit);
    b.starts_with(b"20")
        && d(2)
        && d(3)
        && b.get(4) == Some(&b'-')
        && d(5)
        && d(6)
        && starts_ci(t.get(7..).unwrap_or(""), " charter")
}

/// The row numbers of `/\$?([A-Z]{1,3})\$?(\d+)/g` over `t`.
fn cell_refs(t: &str) -> Vec<&str> {
    let b = t.as_bytes();
    let mut out = Vec::new();
    let mut p = 0;
    while p < b.len() {
        let s0 = if b[p] == b'$' { p + 1 } else { p };
        let letters = b[s0.min(b.len())..]
            .iter()
            .take(3)
            .take_while(|c| c.is_ascii_uppercase())
            .count();
        let hit = (1..=letters).rev().find_map(|l| {
            let q = s0 + l;
            let q = if b.get(q) == Some(&b'$') { q + 1 } else { q };
            let n = b[q.min(b.len())..]
                .iter()
                .take_while(|c| c.is_ascii_digit())
                .count();
            (n > 0).then_some((q, q + n))
        });
        match hit {
            Some((a, e)) => {
                out.push(t.get(a..e).unwrap_or(""));
                p = e;
            }
            None => p += 1,
        }
    }
    out
}

/// `readTemplate(book, { sheet })`: every table found by its anchor text; a missing anchor is listed in `missing`. The activity table
/// is read from the sheet named by `sheet` (any name, hidden or not) when given, else from the latest visible cut-off sheet.
pub fn read_template(book: Option<&Value>, opts: Option<&Value>) -> Out {
    let sheets = list(get(book, "sheets"), "sheets")?;
    let mut missing: Vec<Value> = Vec::new();
    let mut out = Map::new();
    let mut cur: Option<(&Value, f64, f64)> = None;
    let pick = get(opts, "sheet").filter(|v| !v.is_null());
    for sh in sheets {
        if let Some(name) = pick {
            if cur.is_none() && sh.get("name") == Some(name) {
                cur = Some((sh, 0.0, 0.0));
            }
            continue;
        }
        let Some(Some((day, mon))) = sheet_name(trim(&s0(sh.get("name"))?)) else {
            continue;
        };
        if js::truthy(sh.get("hidden")) {
            continue;
        }
        if cur.is_none_or(|(_, m, d)| mon > m || (mon == m && day > d)) {
            cur = Some((sh, mon, day));
        }
    }
    let mut head = None;
    if let Some((sh, ..)) = cur {
        for (i, row) in rows_of(sh)?.iter().enumerate() {
            let c = cells(Some(row))?;
            let t: Vec<String> = c.iter().map(|x| txt(Some(x))).collect::<R<_>>()?;
            if t.iter().any(|x| x == "Task") && t.iter().any(|x| x == "Progress") {
                head = Some((sh, i));
                break;
            }
        }
    }
    match head {
        None => missing.push("activities: no sheet with a Task + Progress header".into()),
        Some((sh, head)) => {
            let rows = rows_of(sh)?;
            let h: Vec<String> = row_of(rows.get(head))?
                .iter()
                .map(|x| txt(Some(x)))
                .collect::<R<_>>()?;
            let mut acts = Vec::new();
            for (r, row) in rows.iter().enumerate().skip(head + 1) {
                let row = row_of(Some(row))?;
                let text = txt(at(&h, row, "Task"))?;
                if text.is_empty() {
                    break;
                }
                let p = crate::js::num(val(at(&h, row, "Progress")));
                let mut o = Map::new();
                o.insert("row".into(), r.into());
                put(&mut o, "no", at(&h, row, "No"));
                o.insert("text".into(), text.into());
                o.insert(
                    "progress".into(),
                    crate::dsv_time::num(if p == 0.0 || p.is_nan() { 0.0 } else { p }),
                );
                o.insert(
                    "aStart".into(),
                    val(at(&h, row, "Actual start"))
                        .cloned()
                        .unwrap_or(Value::Null),
                );
                acts.push(Value::Object(o));
            }
            let cols: Map<String, Value> = h
                .iter()
                .enumerate()
                .filter(|(_, n)| !n.is_empty())
                .map(|(i, n)| (n.clone(), i.into()))
                .collect();
            let mut a = Map::new();
            put(&mut a, "sheet", sh.get("name"));
            a.insert("headerRow".into(), head.into());
            a.insert("rows".into(), acts.into());
            a.insert("cols".into(), cols.into());
            out.insert("activities".into(), a.into());
        }
    }
    let lg = named(sheets, "Logbook");
    let (mut lh, mut last) = (None, None);
    if let Some(lg) = lg {
        for (i, row) in rows_of(lg)?.iter().enumerate() {
            let c = cells(Some(row))?;
            if lh.is_none() && txt(c.first())? == "Date" {
                lh = Some(i);
            }
            if last.is_none()
                && c.iter()
                    .map(|x| txt(Some(x)))
                    .collect::<R<Vec<_>>>()?
                    .iter()
                    .any(|x| x == "Last Row")
            {
                last = Some(i);
            }
        }
    }
    match (lg, lh, last) {
        (Some(lg), Some(lh), Some(last)) => {
            let rows = rows_of(lg)?;
            let h: Vec<String> = row_of(rows.get(lh))?
                .iter()
                .map(|x| txt(Some(x)))
                .collect::<R<_>>()?;
            let ci = |n: &str| h.iter().position(|x| x == n);
            let mut out_rows = Vec::new();
            for r in lh + 1..last {
                let row = row_of(rows.get(r))?;
                let end = fx(at(&h, row, "End"))?;
                let end_ref = match end.strip_prefix("=B").filter(|d| digits(d)) {
                    // the row the End formula reads; 0 when it is its own row or one above
                    Some(d) => {
                        let t = d.parse::<f64>().unwrap_or(f64::NAN) - 1.0;
                        if t > uf(r) { t - uf(r) } else { 0.0 }
                    }
                    None => 1.0,
                };
                let mut o = Map::new();
                o.insert("row".into(), r.into());
                put(&mut o, "start", val(at(&h, row, "Start")));
                for (k, n) in [
                    ("type", "Activity type"),
                    ("desc", "Work description"),
                    ("sealine", "Sealine"),
                    ("platform", "Platform"),
                    ("spool", "Spool No."),
                    ("note", "Note"),
                ] {
                    o.insert(k.into(), txt(at(&h, row, n))?.into());
                }
                o.insert("endRef".into(), crate::dsv_time::num(end_ref));
                out_rows.push(Value::Object(o));
            }
            let mut l = Map::new();
            l.insert("sheet".into(), "Logbook".into());
            l.insert("headerRow".into(), lh.into());
            l.insert("rows".into(), out_rows.into());
            put(&mut l, "end", val(at(&h, row_of(rows.get(last))?, "Start")));
            l.insert(
                "typeCol".into(),
                ci("Activity type").map_or(json!(-1), Value::from),
            );
            out.insert("log".into(), l.into());
        }
        _ => missing.push("log: Logbook header or Last Row not found".into()),
    }
    let mut t_at = None;
    for sh in sheets {
        if let Some(at) = find_cell(rows_of(sh)?, |t| t == "Category Drop Down List.")? {
            t_at = Some((sh, at));
            break;
        }
    }
    match t_at {
        None => missing.push("types: 'Category Drop Down List.' not found".into()),
        Some((sh, (ar, ac))) => {
            let rows = rows_of(sh)?;
            let mut types = Vec::new();
            for (r, row) in rows.iter().enumerate().skip(ar + 1) {
                let c = cells(Some(row))?;
                let t = txt(c.get(ac))?;
                if t.is_empty() {
                    break;
                }
                types.push(json!({ "type": t, "category": txt(c.get(ac + 1))?, "row": r }));
            }
            let (c0, c1, r0, r1) = (uf(ac), uf(ac + 1), uf(ar + 1), uf(ar + types.len()));
            let abs = |r: f64, c: f64| -> R<String> { Ok(format!("${}${}", col(c)?, ns(r + 1.0))) };
            let mut o = Map::new();
            put(&mut o, "sheet", sh.get("name"));
            o.insert(
                "range".into(),
                format!("{}:{}", rf(r0, c0)?, rf(r1, c1)?).into(),
            );
            o.insert(
                "list".into(),
                format!(
                    "='{}'!{}:{}",
                    s(sh.get("name"))?,
                    abs(r0, c0)?,
                    abs(r1, c0)?
                )
                .into(),
            );
            o.insert("rows".into(), types.into());
            out.insert("types".into(), o.into());
        }
    }
    let sp = named(sheets, "Spools");
    let tot = match sp {
        Some(sp) => find_cell(rows_of(sp)?, |t| t.starts_with("Total Tie-in Points ="))?,
        None => None,
    };
    match (sp, tot) {
        (Some(sp), Some((tr, _))) => {
            let mut rows = Vec::new();
            for row in rows_of(sp)?.iter().take(tr).skip(3) {
                if !txt(cells(Some(row))?.first())?.is_empty() {
                    rows.push(vals(row_of(Some(row))?));
                }
            }
            out.insert("spools".into(), json!({ "sheet": "Spools", "rows": rows }));
        }
        _ => missing.push("spools: Spools sheet or 'Total Tie-in Points =' not found".into()),
    }
    match named(sheets, "Punch List") {
        None => missing.push("punch: Punch List sheet not found".into()),
        Some(pl) => {
            let mut rows = Vec::new();
            for row in rows_of(pl)?.iter().skip(1) {
                if txt(cells(Some(row))?.first())?.is_empty() {
                    break;
                }
                rows.push(vals(row_of(Some(row))?));
            }
            out.insert(
                "punch".into(),
                json!({ "sheet": "Punch List", "rows": rows }),
            );
        }
    }
    let mut shut = Vec::new();
    for sh in sheets {
        for t in cells(sh.get("shapes"))? {
            if shutdown(&s(Some(t))?) {
                let mut o = Map::new();
                put(&mut o, "sheet", sh.get("name"));
                o.insert("text".into(), t.clone());
                shut.push(Value::Object(o));
            }
        }
    }
    out.insert("shutdowns".into(), shut.into());
    let db = named(sheets, "Dashboard");
    let mut blocks = Vec::new();
    if let Some(db) = db {
        for (r, row) in rows_of(db)?.iter().enumerate() {
            let t = txt(cells(Some(row))?.get(7))?;
            if t.strip_prefix("SL-").is_some_and(digits) {
                blocks.push(json!({ "sealine": t, "row": r }));
            }
        }
    }
    out.insert("dashBlocks".into(), blocks.into());
    if db.is_none() {
        missing.push("dashBlocks: Dashboard sheet not found".into());
    }
    out.insert("missing".into(), missing.into());
    Ok(out.into())
}

fn vals(row: &[Value]) -> Vec<Value> {
    row.iter()
        .map(|x| val(Some(x)).cloned().unwrap_or(Value::Null))
        .collect()
}

fn rank(sev: &str) -> u8 {
    match sev {
        "error" => 0,
        "warning" => 1,
        _ => 2,
    }
}

/// One finding with the defaults of `add` (`cells: []`, `detail: null`).
struct Finding<'a> {
    id: &'a str,
    severity: &'a str,
    title: &'a str,
    place: String,
    count: Value,
    cells: Vec<Value>,
    action: &'a str,
    writes: String,
    detail: Value,
}

/// The `ref(r.row, c)` of a log or activity row read from JSON.
fn row_ref(r: &Value, c: f64) -> R<String> {
    rf(f(r.get("row"), "row")?, c)
}

/// `bookHealth(book, read, { dashStale, mentions, spools })`: the findings worst first.
pub fn book_health(book: Option<&Value>, read: Option<&Value>, opts: Option<&Value>) -> Out {
    let opts = match opts {
        None => None,
        o => Some(obj(o, "options")?),
    };
    let opt = |k: &str| opts.and_then(|o| o.get(k));
    let empty = Vec::new();
    let mentions = opt("mentions").map_or(Ok(&empty), |v| list(Some(v), "mentions"))?;
    let spools = opt("spools").map_or(Ok(&empty), |v| list(Some(v), "spools"))?;
    let dash_stale = opt("dashStale");
    let sheets = list(get(book, "sheets"), "sheets")?;
    let mut fs: Vec<Finding> = Vec::new();
    let names = list(get(book, "names"), "names")?;
    let mut bad = Vec::new();
    for n in names {
        if has_ref(&s(n.get("ref"))?) {
            bad.push(n.get("name").cloned().unwrap_or(Value::Null));
        }
    }
    if !bad.is_empty() {
        fs.push(Finding {
            id: "names",
            severity: "error",
            title: "Broken defined names (#REF)",
            place: "Name Manager".into(),
            count: bad.len().into(),
            cells: bad,
            action: "fix",
            writes: "Deletes them; the list stays on Solvarium Report".into(),
            detail: Value::Null,
        });
    }
    let links = list(get(book, "links"), "links")?;
    let target = |l: &&Value| l.get("target").cloned().unwrap_or(Value::Null);
    let dead: Vec<Value> = links
        .iter()
        .filter(|l| l.get("found") == Some(&Value::Bool(false)))
        .map(|l| target(&l))
        .collect();
    let unchecked: Vec<Value> = links
        .iter()
        .filter(|l| js::nullish(l.get("found")))
        .map(|l| target(&l))
        .collect();
    let writes = "Breaks the links; cached values stay";
    if !dead.is_empty() {
        fs.push(Finding {
            id: "links",
            severity: "error",
            title: "Dead external links",
            place: "External links".into(),
            count: dead.len().into(),
            cells: dead,
            action: "fix",
            writes: writes.into(),
            detail: Value::Null,
        });
    } else if !unchecked.is_empty() {
        fs.push(Finding {
            id: "links",
            severity: "warning",
            title: "External links (not checked)",
            place: "External links".into(),
            count: unchecked.len().into(),
            cells: unchecked,
            action: "fix",
            writes: writes.into(),
            detail: Value::Null,
        });
    }
    let log = get(read, "log");
    let lg = named(sheets, "Logbook");
    if let (Some(lg), true) = (lg, js::truthy(log)) {
        let rows = list(get(log, "rows"), "log rows")?;
        let type_col = cnum(get(log, "typeCol"))?;
        let mut v = Vec::new();
        for x in cells(lg.get("validations"))? {
            if has_ref(&s(x.get("list"))?) {
                v.push(x);
            }
        }
        let mut na = Vec::new();
        for (i, r) in rows.iter().enumerate() {
            if s(r.get("type"))?.eq_ignore_ascii_case("#n/a") {
                na.push(i);
            }
        }
        if !v.is_empty() || !na.is_empty() {
            let trows = get(get(read, "types"), "rows");
            let trows = if js::truthy(trows) {
                list(trows, "types")?.as_slice()
            } else {
                &[]
            };
            let mut types: Vec<String> = Vec::new();
            for t in trows {
                let k = key(t.get("type"));
                if !types.contains(&k) {
                    types.push(k);
                }
            }
            let mut cells_ = Vec::new();
            let mut suggest = Vec::new();
            for &i in &na {
                let r = &rows[i];
                let at = row_ref(r, type_col)?;
                cells_.push(Value::from(at.clone()));
                let near = (0..i).rev().map(|k| &rows[k]).find(|x| {
                    same(x.get("platform"), r.get("platform"))
                        && types.contains(&key(x.get("type")))
                });
                let mut o = Map::new();
                o.insert("ref".into(), at.into());
                match near {
                    Some(x) => put(&mut o, "type", x.get("type")),
                    None => {
                        o.insert("type".into(), Value::Null);
                    }
                }
                suggest.push(Value::Object(o));
            }
            let ranges: Vec<String> = v.iter().map(|x| s0(x.get("range"))).collect::<R<_>>()?;
            fs.push(Finding {
                id: "dropdown",
                severity: "error",
                title: "Broken drop-down",
                place: format!("Logbook {}", ranges.join(", ")),
                count: format!("{} + {}", v.len(), na.len()).into(),
                cells: cells_,
                action: "fix",
                writes: format!(
                    "Re-points the list to Types ({}); {} cells get the nearest type to confirm",
                    types.len(),
                    na.len()
                ),
                detail: json!({ "lists": v, "suggest": suggest }),
            });
        }
        let end = if rows.is_empty() {
            0.0
        } else {
            f(get(log, "end"), "end")?
        };
        let dc = day_check(rows, end)?;
        let flagged = dc
            .get("flagged")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if !flagged.is_empty() {
            let gap = flagged.iter().fold(0.0, |a, d| {
                a + d
                    .get("typedMin")
                    .and_then(Value::as_f64)
                    .unwrap_or(f64::NAN)
                    - 1440.0
            });
            fs.push(Finding {
                id: "days",
                severity: "warning",
                title: "Log days not 24 h",
                place: "Logbook, by Date".into(),
                count: flagged.len().into(),
                cells: Vec::new(),
                action: "open",
                writes: "A flag column only; each day is fixed in Logbook".into(),
                detail: json!({ "days": flagged, "gapMin": crate::dsv_time::num(gap) }),
            });
        }
        let two: Vec<&Value> = rows
            .iter()
            .filter(|r| r.get("endRef").and_then(Value::as_f64) != Some(1.0))
            .collect();
        if !two.is_empty() {
            let cells_ = two
                .iter()
                .map(|r| row_ref(r, 2.0).map(Value::from))
                .collect::<R<Vec<_>>>()?;
            let rws: Vec<Value> = two
                .iter()
                .map(|r| r.get("row").cloned().unwrap_or(Value::Null))
                .collect();
            fs.push(Finding {
                id: "end",
                severity: "warning",
                title: "End formula not on the next Start",
                place: "Logbook C".into(),
                count: two.len().into(),
                cells: cells_,
                action: "fix",
                writes: "End computed from the next Start, never stored".into(),
                detail: json!({ "rows": rws }),
            });
        }
    }
    let mv = merge_variants(mentions, spools)?;
    let variants: usize = mv.get("bySpool").and_then(Value::as_array).map_or(0, |b| {
        b.iter()
            .filter_map(|e| e.get(1)?.get("spellings")?.as_array().map(Vec::len))
            .filter(|&n| n > 1)
            .sum()
    });
    if variants > 0 {
        fs.push(Finding {
            id: "variants",
            severity: "warning",
            title: "Spool name variants",
            place: "Logbook, Gantt, Dashboard, Punch List".into(),
            count: variants.into(),
            cells: Vec::new(),
            action: "open",
            writes: "Opens Registers > Spools to merge".into(),
            detail: Value::Null,
        });
    }
    let log_n = if js::truthy(log) {
        list(get(log, "rows"), "log rows")?.len()
    } else {
        0
    };
    let (mut n_stale, mut held) = (0usize, 0.0);
    for p in list(get(book, "pivots"), "pivots")? {
        let c = f(p.get("cacheRows"), "cacheRows")?;
        if c != uf(log_n) {
            n_stale += 1;
            held += c;
        }
    }
    if n_stale > 0 {
        fs.push(Finding {
            id: "pivots",
            severity: "warning",
            title: "Stale pivot caches",
            place: format!("Pivot: {n_stale} caches hold {} of {log_n} rows", ns(held)),
            count: n_stale.into(),
            cells: Vec::new(),
            action: "refresh",
            writes: "Live tables replace them; caches refreshed or left".into(),
            detail: Value::Null,
        });
    }
    let mut cf: Vec<Value> = Vec::new();
    for sh in sheets {
        let rows = rows_of(sh)?;
        for rule in cells(sh.get("cf"))? {
            let r = obj(Some(rule), "conditional format")?;
            let formula = s(r.get("formula"))?;
            let mut broken = has_ref(&(formula.clone() + &s(r.get("range"))?));
            for d in cell_refs(&formula) {
                if broken {
                    break;
                }
                let row = d
                    .parse::<usize>()
                    .ok()
                    .and_then(|n| n.checked_sub(1))
                    .and_then(|i| rows.get(i));
                let mut any = false;
                for x in cells(row)? {
                    if !txt(Some(x))?.is_empty() {
                        any = true;
                        break;
                    }
                }
                broken = !any;
            }
            if broken {
                let mut o = Map::new();
                put(&mut o, "sheet", sh.get("name"));
                o.extend(r.clone());
                cf.push(Value::Object(o));
            }
        }
    }
    if !cf.is_empty() {
        let mut places: Vec<String> = Vec::new();
        let mut cells_ = Vec::new();
        for r in &cf {
            let (sh, rg) = (s(r.get("sheet"))?, s(r.get("range"))?);
            let p = format!("{sh} {rg}");
            if !places.contains(&p) {
                places.push(p);
            }
            cells_.push(Value::from(format!("{sh}!{rg}")));
        }
        let n = cf.len();
        fs.push(Finding {
            id: "cf",
            severity: "warning",
            title: "Broken conditional formats",
            place: places.join(", "),
            count: n.into(),
            cells: cells_,
            action: "fix",
            writes: format!("Deletes the {n} rules"),
            detail: json!({ "rules": cf }),
        });
    }
    if js::truthy(dash_stale) {
        let found = list(get(dash_stale, "findings"), "dashStale findings")?;
        if let Some(d) = found
            .iter()
            .find(|x| x.get("topic").and_then(Value::as_str) == Some("dates"))
        {
            let c = list(d.get("cells"), "cells")?;
            let refs: Vec<Value> = c
                .iter()
                .map(|x| x.get("ref").cloned().unwrap_or(Value::Null))
                .collect();
            fs.push(Finding {
                id: "dates",
                severity: "warning",
                title: "Typed Dashboard dates",
                place: "Dashboard M / N vs the Gantt, over 1 h".into(),
                count: c.len().into(),
                cells: refs,
                action: "open",
                writes: "Opens Progress > Dashboard".into(),
                detail: Value::Null,
            });
        }
    }
    let acts = get(read, "activities");
    if js::truthy(acts) {
        let rows = list(get(acts, "rows"), "activity rows")?;
        let pc = cnum(get(get(acts, "cols"), "Progress"))?;
        let (mut no_act, mut zero) = (Vec::new(), Vec::new());
        for r in rows {
            let p = f(r.get("progress"), "progress")?;
            let a = js::nullish(r.get("aStart"));
            if p > 0.0 && a {
                no_act.push(r);
            }
            if p == 0.0 && !a {
                zero.push(r);
            }
        }
        if !no_act.is_empty() || !zero.is_empty() {
            let cells_ = no_act
                .iter()
                .chain(&zero)
                .map(|r| row_ref(r, pc).map(Value::from))
                .collect::<R<Vec<_>>>()?;
            fs.push(Finding {
                id: "progress",
                severity: "warning",
                title: "Progress and actual dates disagree",
                place: format!(
                    "{}: % without actual start, or actual at 0 %",
                    s(get(acts, "sheet"))?
                ),
                count: format!("{} + {}", no_act.len(), zero.len()).into(),
                cells: cells_,
                action: "open",
                writes: "Flags the rows; the planner decides".into(),
                detail: Value::Null,
            });
        }
        let mut offs = Vec::new();
        for r in rows {
            if let Some(d) = fx(r.get("no"))?
                .strip_prefix("=ROW()-")
                .filter(|d| digits(d))
            {
                offs.push(d.to_string());
            }
        }
        let mut uniq: Vec<String> = Vec::new();
        for d in &offs {
            let t = format!("ROW()-{d}");
            if !uniq.contains(&t) {
                uniq.push(t);
            }
        }
        if uniq.len() > 1 {
            fs.push(Finding {
                id: "rownums",
                severity: "info",
                title: "Row number formulas differ",
                place: format!("{} B: {}", s(get(acts, "sheet"))?, uniq.join(", ")),
                count: offs.len().into(),
                cells: Vec::new(),
                action: "none",
                writes: "Nothing; Solvarium keeps its own IDs".into(),
                detail: Value::Null,
            });
        }
    }
    let mut left: Vec<String> = Vec::new();
    for sh in sheets
        .iter()
        .filter(|x| x.get("name").and_then(Value::as_str) == Some("Final Deliverables"))
    {
        left.push(format!(
            "Final Deliverables{}",
            if js::truthy(sh.get("hidden")) {
                " (hidden)"
            } else {
                ""
            }
        ));
    }
    for sh in sheets {
        let rows = rows_of(sh)?;
        if let Some((r, c)) = find_cell(rows, charter)? {
            let cell = cells(rows.get(r))?.get(c);
            left.push(format!(
                "{}!{} {}",
                s(sh.get("name"))?,
                rf(uf(r), uf(c))?,
                txt(cell)?
            ));
        }
    }
    let mut insp = Vec::new();
    for c in list(get(book, "charts"), "charts")? {
        let title = s(c.get("title"))?;
        if starts_ci(&title, "Inspection chart") {
            insp.push(format!("{}: {title}", s(c.get("sheet"))?));
        }
    }
    if !insp.is_empty() {
        left.push(insp.join(", "));
    }
    if !left.is_empty() {
        fs.push(Finding {
            id: "leftovers",
            severity: "info",
            title: "Template leftovers",
            place: left.join("; "),
            count: left.len().into(),
            cells: left.into_iter().map(Value::from).collect(),
            action: "archive",
            writes: "Archive: hidden and listed, nothing deleted".into(),
            detail: Value::Null,
        });
    }
    fs.sort_by_key(|x| rank(x.severity));
    Ok(fs
        .into_iter()
        .map(|x| {
            json!({ "id": x.id, "severity": x.severity, "title": x.title, "where": x.place, "count": x.count, "cells": x.cells,
                "action": x.action, "writes": x.writes, "detail": x.detail })
        })
        .collect::<Vec<_>>()
        .into())
}

fn op(pairs: &[(&str, Option<&Value>)]) -> Value {
    let mut o = Map::new();
    for (k, v) in pairs {
        put(&mut o, k, *v);
    }
    Value::Object(o)
}

/// `fixOps(findings, selected, read)`: the workbook operations of the selected findings whose action is `fix`.
pub fn fix_ops(findings: &[Value], selected: &[Value], read: Option<&Value>) -> Out {
    let sel: Vec<String> = selected.iter().map(|x| key(Some(x))).collect();
    let mut ops = Vec::new();
    let (logbook, confirm) = (json!("Logbook"), json!("Solvarium: nearest type, confirm"));
    for fd in findings {
        if !sel.contains(&key(fd.get("id")))
            || fd.get("action").and_then(Value::as_str) != Some("fix")
        {
            continue;
        }
        let id = fd.get("id").and_then(Value::as_str).unwrap_or("");
        let detail = || obj(fd.get("detail"), "detail");
        match id {
            "names" => ops.extend(
                list(fd.get("cells"), "cells")?
                    .iter()
                    .map(|n| op(&[("op", Some(&json!("deleteName"))), ("name", Some(n))])),
            ),
            "links" => ops.extend(
                list(fd.get("cells"), "cells")?
                    .iter()
                    .map(|t| op(&[("op", Some(&json!("breakLink"))), ("target", Some(t))])),
            ),
            "dropdown" => {
                let d = detail()?;
                for l in list(d.get("lists"), "lists")? {
                    let lst = obj(get(read, "types"), "types")?.get("list");
                    ops.push(op(&[
                        ("op", Some(&json!("validation"))),
                        ("sheet", Some(&logbook)),
                        ("range", l.get("range")),
                        ("list", lst),
                    ]));
                }
                for x in list(d.get("suggest"), "suggest")? {
                    ops.push(op(&[
                        ("op", Some(&json!("set"))),
                        ("sheet", Some(&logbook)),
                        ("ref", x.get("ref")),
                        ("v", x.get("type")),
                        ("note", Some(&confirm)),
                    ]));
                }
            }
            "end" => {
                for r in list(detail()?.get("rows"), "rows")? {
                    let r = f(Some(r), "row")?;
                    ops.push(json!({ "op": "formula", "sheet": "Logbook", "ref": rf(r, 2.0)?, "f": format!("=B{}", ns(r + 2.0)) }));
                }
            }
            "cf" => {
                for r in list(detail()?.get("rules"), "rules")? {
                    ops.push(op(&[
                        ("op", Some(&json!("deleteCf"))),
                        ("sheet", r.get("sheet")),
                        ("range", r.get("range")),
                        ("formula", r.get("formula")),
                    ]));
                }
            }
            _ => {}
        }
    }
    Ok(ops.into())
}

/// The decision of a finding: `decisions[f.id]` (undefined when there is none).
fn decision<'a>(decisions: &'a Map<String, Value>, fd: &Value) -> R<Option<&'a Value>> {
    Ok(decisions.get(&s(fd.get("id"))?))
}

/// `decide(findings, decisions)`: the decisions unchanged; throws `<title>: Ignore needs a reason` for a blank Ignore.
pub fn decide(findings: &[Value], decisions: Option<&Value>) -> Out {
    for fd in findings {
        let d = decision(obj(decisions, "decisions")?, fd)?;
        let ig = get(d, "ignore");
        if js::truthy(d) && !js::nullish(ig) && trim(&s(ig)?).is_empty() {
            return Err(format!("{}: Ignore needs a reason", s(fd.get("title"))?));
        }
    }
    Ok(decisions.cloned().unwrap_or(Value::Null))
}

/// `reportSheet(findings, decisions, { maxCells = 20 })`: the 2D values of the Solvarium Report sheet.
pub fn report_sheet(findings: &[Value], decisions: Option<&Value>, opts: Option<&Value>) -> Out {
    let none = Map::new();
    let decisions = match decisions {
        None => &none,
        d => obj(d, "decisions")?,
    };
    let max = match opts {
        None => 20.0,
        o => match obj(o, "options")?.get("maxCells") {
            None => 20.0,
            m => f(m, "maxCells")?,
        },
    };
    if max.fract() != 0.0 || max.abs() > 1e15 {
        return Err("maxCells is not a whole number".into());
    }
    let mut rows = vec![json!([
        "Severity",
        "Finding",
        "Where",
        "Count",
        "Cells",
        "What the add-in writes",
        "Decision"
    ])];
    for fd in findings {
        let d = decision(decisions, fd)?;
        let c = list(fd.get("cells"), "cells")?;
        let n = uf(c.len());
        let join = |c: &[Value]| -> R<String> {
            Ok(c.iter()
                .map(|x| s0(Some(x)))
                .collect::<R<Vec<_>>>()?
                .join(", "))
        };
        let text = if n > max {
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "whole, clamped to 0..=len"
            )]
            let end = (if max < 0.0 {
                (n + max).max(0.0)
            } else {
                max.min(n)
            }) as usize;
            format!(
                "{} ... {} more",
                join(c.get(..end).unwrap_or(c))?,
                ns(n - max)
            )
        } else {
            join(c)?
        };
        let ig = get(d, "ignore");
        let dec = if js::truthy(d) {
            if !js::nullish(ig) {
                format!("Ignored: {}", s(ig)?)
            } else if js::truthy(get(d, "fixed")) {
                "Fixed".into()
            } else {
                "Open".into()
            }
        } else if fd.get("action").and_then(Value::as_str) == Some("none") {
            "Ignored".into()
        } else {
            "Open".into()
        };
        let g = |k: &str| fd.get(k).cloned().unwrap_or(Value::Null);
        rows.push(json!([
            g("severity"),
            g("title"),
            g("where"),
            s(fd.get("count"))?,
            text,
            g("writes"),
            dec
        ]));
    }
    Ok(rows.into())
}

pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let l = |i: usize, w: &str| list(arg(a, i), w).map(Vec::as_slice);
    Some(match name {
        "readTemplate" => read_template(arg(a, 0), arg(a, 1)),
        "bookHealth" => book_health(arg(a, 0), arg(a, 1), arg(a, 2)),
        "fixOps" => l(0, "findings").and_then(|fd| fix_ops(fd, l(1, "selected")?, arg(a, 2))),
        "decide" => l(0, "findings").and_then(|fd| decide(fd, arg(a, 1))),
        "reportSheet" => l(0, "findings").and_then(|fd| report_sheet(fd, arg(a, 1), arg(a, 2))),
        _ => return None,
    })
}

/// `row[h.indexOf(n)]`: the cell under header `n` (undefined when there is no such header).
fn at<'a>(h: &[String], row: &'a [Value], n: &str) -> Option<&'a Value> {
    h.iter().position(|x| x == n).and_then(|i| row.get(i))
}
