//! The DSV hourly Gantt sheet (XLG-20..23), ported from `app/src/analysis/xlg/dsvGantt.js`: durations, the report-day timescale,
//! scrolling, the data-date check, print setup, status codes and summaries, bar colours, links read from cell formulas and the hourly
//! forward / backward pass. The JS file header is the contract. Moments and durations are integer minutes.
//!
//! Not covered (refused, the JS answers): a text where the JS coerces a number (a typed `progress`, `start`, `dur` ...).

use std::collections::HashMap;

use serde_json::{Map, Value, json};
use solvarium_fields::js;

use crate::dsv_time::{
    MIN_DAY, Out, arg, f, get, jn, key, list, norm, ns, num, obj, of, put, round, s, s0, same,
    space,
};

fn dec(b: &[u8], i: usize) -> Option<usize> {
    // \d+(?:\.\d+)? from i: the end index
    let mut j = i;
    while b.get(j).is_some_and(u8::is_ascii_digit) {
        j += 1;
    }
    if j == i {
        return None;
    }
    if b.get(j) == Some(&b'.') && b.get(j + 1).is_some_and(u8::is_ascii_digit) {
        j += 1;
        while b.get(j).is_some_and(u8::is_ascii_digit) {
            j += 1;
        }
    }
    Some(j)
}
fn digits_end(b: &[u8], i: usize) -> usize {
    let mut j = i;
    while b.get(j).is_some_and(u8::is_ascii_digit) {
        j += 1;
    }
    j
}
fn fnum(b: &[u8]) -> f64 {
    std::str::from_utf8(b)
        .ok()
        .and_then(|t| t.parse().ok())
        .unwrap_or(f64::NAN)
}

/// `parseDuration(text)` -> minutes: '19h', '3h20m', '200m', '200min', '19:00', '3.33h' (to the minute), '0.79d' (to the quarter hour).
/// Throws `not a duration: <text>`.
pub fn parse_duration(text: Option<&Value>) -> Result<f64, String> {
    let t: String = s0(text)?
        .trim_matches(space)
        .to_lowercase()
        .chars()
        .filter(|c| !space(*c))
        .collect();
    let b = t.as_bytes();
    let n = b.len();
    let bad = || -> Result<f64, String> { Err(format!("not a duration: {}", s(text)?)) };
    // ^(\d+(?:\.\d+)?)d$
    if let Some(j) = dec(b, 0)
        && j + 1 == n
        && b[j] == b'd'
    {
        return Ok(round((fnum(&b[..j]) * MIN_DAY) / 15.0) * 15.0);
    }
    // ^(\d+):([0-5]\d)$
    let j = digits_end(b, 0);
    if j > 0
        && j + 3 == n
        && b[j] == b':'
        && (b'0'..=b'5').contains(&b[j + 1])
        && b[j + 2].is_ascii_digit()
    {
        return Ok(fnum(&b[..j]) * 60.0 + fnum(&b[j + 1..]));
    }
    // ^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m(?:in)?)?$ with one group present
    let mins = |i: usize| -> Option<Option<f64>> {
        if i == n {
            return Some(None);
        }
        let k = digits_end(b, i);
        (k > i && b.get(k) == Some(&b'm') && (k + 1 == n || &b[k + 1..] == b"in"))
            .then(|| Some(fnum(&b[i..k])))
    };
    let hours = dec(b, 0).filter(|&j| b.get(j) == Some(&b'h'));
    let parsed = match hours {
        Some(j) => mins(j + 1)
            .map(|m| (Some(fnum(&b[..j])), m))
            .or_else(|| mins(0).map(|m| (None, m))),
        None => mins(0).map(|m| (None, m)),
    };
    match parsed {
        Some((h, m)) if h.is_some() || m.is_some() => {
            Ok(round(h.map_or(0.0, |h| h * 60.0) + m.unwrap_or(0.0)))
        }
        _ => bad(),
    }
}

/// `fmtDuration(min)`: '19h', '3h20m', '20m'.
pub fn fmt_duration(min: f64) -> String {
    let h = (min / 60.0).floor();
    let r = min - h * 60.0;
    let truthy = |x: f64| x != 0.0 && !x.is_nan();
    if truthy(r) {
        if truthy(h) {
            format!("{}h{}m", ns(h), ns(r))
        } else {
            format!("{}m", ns(r))
        }
    } else {
        format!("{}h", ns(h))
    }
}

fn start_of_report_day(t: f64, h: f64) -> f64 {
    let off = h * 60.0;
    ((t - off) / MIN_DAY).floor() * MIN_DAY + off
}

/// A destructured option: the default when undefined, else a number (null and texts refused).
fn opt(o: Option<&Value>, k: &str, d: f64) -> Result<f64, String> {
    match get(o, k) {
        None => Ok(d),
        v => f(v, k),
    }
}

/// `openView({ dataDate, dayStartHour = 6, daysBefore = 1 })` -> the report-day start daysBefore days before the one holding dataDate.
pub fn open_view(o: Option<&Value>) -> Out {
    let dd = f(get(o, "dataDate"), "dataDate")?;
    Ok(num(start_of_report_day(dd, opt(o, "dayStartHour", 6.0)?)
        - opt(o, "daysBefore", 1.0)? * MIN_DAY))
}

/// `timescale({ start, days = 4, intervalMin = 240, dayStartHour = 6 })`; throws `interval <n> min does not divide a day`.
pub fn timescale(o: Option<&Value>) -> Out {
    let iv = get(o, "intervalMin");
    let ivn = match iv {
        None => 240.0,
        Some(v) => v.as_f64().unwrap_or(f64::NAN),
    };
    if !(ivn.fract() == 0.0 && ivn > 0.0 && MIN_DAY % ivn == 0.0) {
        return Err(format!(
            "interval {} min does not divide a day",
            if iv.is_none() { "240".into() } else { s(iv)? }
        ));
    }
    let (start, days, dsh) = (
        f(get(o, "start"), "start")?,
        opt(o, "days", 4.0)?,
        opt(o, "dayStartHour", 6.0)?,
    );
    let st = start_of_report_day(start, dsh);
    let per_day = MIN_DAY / ivn;
    let n = days * per_day;
    if n > 1e6 {
        return Err("more than 1,000,000 timescale columns".into());
    }
    let mut cols = Vec::new();
    let mut i = 0.0;
    while i < n {
        let t = st + i * ivn;
        let day_idx = ((t - dsh * 60.0) / MIN_DAY).floor();
        cols.push(json!({
            "t": num(t), "hour": num((((t % MIN_DAY) + MIN_DAY) % MIN_DAY / 60.0).floor()), "newDay": i % per_day == 0.0,
            "weekday": num((((day_idx + 4.0) % 7.0) + 7.0) % 7.0),
        }));
        i += 1.0;
    }
    Ok(json!({ "start": num(st), "intervalMin": num(ivn), "perDay": num(per_day), "cols": cols }))
}

/// `scrollView(start, days, intervalMin = 240)` -> `{ start, cols }`.
pub fn scroll_view(a: &Value) -> Out {
    let iv = match arg(a, 2) {
        None => 240.0,
        v => f(v, "intervalMin")?,
    };
    let (st, d) = (f(arg(a, 0), "start")?, f(arg(a, 1), "days")?);
    Ok(json!({ "start": num(st + d * MIN_DAY), "cols": num((d * MIN_DAY) / iv) }))
}

/// `dataDateCheck({ start, scrollDays, dataDate })` -> `{ expected, diffMin, ok }` (ok within one day).
pub fn data_date_check(o: Option<&Value>) -> Out {
    let expected = f(get(o, "start"), "start")? + f(get(o, "scrollDays"), "scrollDays")? * MIN_DAY;
    let diff = f(get(o, "dataDate"), "dataDate")? - expected;
    Ok(json!({ "expected": num(expected), "diffMin": num(diff), "ok": diff.abs() <= MIN_DAY }))
}

/// `printSetup({ sheet, headerRows, taskCols })` -> A3 landscape with the header rows and task columns repeated.
pub fn print_setup(o: Option<&Value>) -> Out {
    let q = format!("'{}'", s(get(o, "sheet"))?.replace('\'', "''"));
    let (hr, tc) = (
        list(get(o, "headerRows"), "headerRows")?,
        list(get(o, "taskCols"), "taskCols")?,
    );
    let titles = format!(
        "{q}!${}:${},{q}!${}:${}",
        s(tc.first())?,
        s(tc.get(1))?,
        s(hr.first())?,
        s(hr.get(1))?
    );
    Ok(json!({ "paperSize": 8, "paper": "A3", "orientation": "landscape", "titles": titles }))
}

const STATUS_CODES: [(f64, &str); 3] = [
    (1e-5, "fabrication"),
    (2e-5, "shutdown"),
    (3e-5, "operator"),
];

fn code_of(p: Option<f64>) -> Option<&'static str> {
    let p = p?;
    STATUS_CODES
        .iter()
        .find(|(v, _)| (p - v).abs() < 1e-9)
        .map(|x| x.1)
}

/// `/\bword\b/i` over ASCII word characters.
pub(crate) fn has_word(text: &str, word: &str) -> bool {
    let (t, w) = (text.as_bytes(), word.as_bytes());
    let wc = |c: Option<&u8>| c.is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_');
    (0..t.len().saturating_sub(w.len() - 1)).any(|i| {
        t.get(i..i + w.len())
            .is_some_and(|x| x.eq_ignore_ascii_case(w))
            && !wc(i.checked_sub(1).and_then(|k| t.get(k)))
            && !wc(t.get(i + w.len()))
    })
}

/// `/x/i.test(text)` for an ASCII needle.
pub(crate) fn has_ci(text: &str, needle: &str) -> bool {
    text.to_ascii_lowercase()
        .contains(&needle.to_ascii_lowercase())
}

/// A level read by `<` / `>`: undefined NaN, null 0.
fn level(v: Option<&Value>) -> Result<f64, String> {
    jn(v, "level")
}

/// `decodeRows(rows, dataDate)` -> `{ rows, counts, coded, windows }` (see the JS header).
pub fn decode_rows(rows: &[Value], data_date: f64) -> Out {
    struct R {
        m: Map<String, Value>,
        level: f64,
        kind: &'static str,
        pct: f64,
        start: f64,
        end: f64,
        code: Option<&'static str>,
    }
    let mut out: Vec<R> = Vec::with_capacity(rows.len());
    for (i, r) in rows.iter().enumerate() {
        let m = r.as_object().ok_or("a row is not an object")?.clone();
        let prog = of(m.get("progress"), "progress")?;
        let code = code_of(prog);
        let lv = level(m.get("level"))?;
        let (start, end) = (f(m.get("start"), "start")?, f(m.get("end"), "end")?);
        let mut kind = "task";
        let mut pct = prog.map_or(0.0, |p| js::max(0.0, js::min(1.0, p)));
        let next = rows.get(i + 1);
        let text = s(m.get("text"))?;
        if !matches!(m.get("level"), None | Some(Value::Null))
            && lv < 3.0
            && next.is_some()
            && level(get(next, "level"))? > lv
        {
            kind = "summary";
        } else if has_word(&text, "float") || has_word(&text, "buffer") {
            kind = "buffer";
            pct = 0.0;
        } else if code == Some("shutdown") && has_ci(&text, "window") {
            kind = "window";
            pct = 0.0;
        } else if let Some(c) = code {
            kind = c;
            pct = 0.0;
        } else if prog.is_none() {
            kind = "hold";
            pct = if end > start {
                js::max(0.0, js::min(1.0, (data_date - start) / (end - start)))
            } else {
                0.0
            };
        }
        out.push(R {
            m,
            level: lv,
            kind,
            pct,
            start,
            end,
            code,
        });
    }
    for i in 0..out.len() {
        if out[i].kind != "summary" {
            continue;
        }
        let (mut w, mut sum) = (0.0, 0.0);
        let mut j = i + 1;
        while j < out.len() && out[j].level > out[i].level {
            let c = &out[j];
            j += 1;
            if matches!(c.kind, "summary" | "buffer" | "window") {
                continue;
            }
            let dur = js::max(0.0, c.end - c.start);
            w += dur;
            sum += dur * c.pct;
        }
        out[i].pct = if w != 0.0 && !w.is_nan() {
            sum / w
        } else {
            0.0
        };
    }
    let (mut complete, mut active, mut planned) = (0, 0, 0);
    let mut coded = 0;
    let mut windows = Vec::new();
    let rows_out: Vec<Value> = out
        .into_iter()
        .map(|r| {
            let bar = if r.pct >= 1.0 {
                complete += 1;
                "complete"
            } else if r.pct > 0.0 {
                active += 1;
                "active"
            } else {
                planned += 1;
                "planned"
            };
            if r.code.is_some() {
                coded += 1;
            }
            let mut m = r.m;
            if r.kind == "window" {
                let mut w = Map::new();
                for k in ["no", "text", "start", "end"] {
                    put(&mut w, k, m.get(k));
                }
                w.insert("snet".into(), num(r.start));
                w.insert("fnlt".into(), num(r.end));
                windows.push(Value::Object(w));
            }
            m.insert("kind".into(), r.kind.into());
            m.insert("pct".into(), num(r.pct));
            m.insert("bar".into(), bar.into());
            m.insert(
                "weighted".into(),
                (!matches!(r.kind, "summary" | "buffer" | "window")).into(),
            );
            Value::Object(m)
        })
        .collect();
    Ok(
        json!({ "rows": rows_out, "counts": { "complete": complete, "active": active, "planned": planned }, "coded": coded, "windows": windows }),
    )
}

/// `summaryPct(rows, dataDate)` -> `{ average, weighted, minutes }` in %.
pub fn summary_pct(rows: &[Value], data_date: f64) -> Out {
    let typed: Vec<f64> = rows
        .iter()
        .filter_map(|r| get(Some(r), "progress").and_then(Value::as_f64))
        .collect();
    let average = if typed.is_empty() {
        0.0
    } else {
        (typed.iter().fold(0.0, |a, p| a + p) / typed.len() as f64) * 100.0
    };
    let lv3: Vec<Value> = rows
        .iter()
        .map(|r| {
            let mut m = r.as_object().cloned().unwrap_or_default();
            m.insert("level".into(), json!(3));
            Value::Object(m)
        })
        .collect();
    let dec = decode_rows(&lv3, data_date)?;
    let dec: Vec<&Value> = dec["rows"]
        .as_array()
        .map(|a| a.iter().filter(|r| r["weighted"] == json!(true)).collect())
        .unwrap_or_default();
    let span = |r: &Value| {
        js::max(
            0.0,
            r["end"].as_f64().unwrap_or(f64::NAN) - r["start"].as_f64().unwrap_or(f64::NAN),
        )
    };
    let w = dec.iter().fold(0.0, |a, r| a + span(r));
    let weighted = if w != 0.0 && !w.is_nan() {
        (dec.iter()
            .fold(0.0, |a, r| a + span(r) * r["pct"].as_f64().unwrap_or(0.0))
            / w)
            * 100.0
    } else {
        0.0
    };
    Ok(json!({ "average": num(average), "weighted": num(weighted), "minutes": num(w) }))
}

/// `locationColor(loc)`: the platform colour of the first 'PB-0n' in the location, else grey.
pub fn location_color(loc: Option<&Value>) -> Result<String, String> {
    let t = s(loc)?;
    let b = t.as_bytes();
    let hit = (0..b.len()).find(|&i| {
        b.get(i..i + 4) == Some(b"PB-0") && b.get(i + 4).is_some_and(u8::is_ascii_digit)
    });
    let c = match hit.and_then(|i| t.get(i..i + 5)) {
        Some("PB-01") => "#5B8DB8",
        Some("PB-02") => "#7A9E5A",
        Some("PB-03") => "#B07AA1",
        Some("PB-04") => "#D98B3A",
        Some("PB-05") => "#4E9A94",
        Some("PB-06") => "#A3763D",
        _ => "#8A8F98",
    };
    Ok(c.into())
}

/// `wbsColor(level)`: levels 1..3 (falsy = 3); a fractional level has no colour (undefined, null here).
pub fn wbs_color(lv: Option<&Value>) -> Out {
    let x = if js::truthy(lv) { f(lv, "level")? } else { 3.0 };
    let i = js::max(1.0, js::min(3.0, x)) - 1.0;
    Ok(["#14332C", "#2C5247", "#4A6E62"]
        .iter()
        .enumerate()
        .find(|(k, _)| *k as f64 == i)
        .map_or(Value::Null, |(_, c)| Value::from(*c)))
}

// ---- formulas -> links
fn lag_of(t: &str) -> Option<f64> {
    let b = t.as_bytes();
    if let Some(j) = dec(b, 0) {
        let rest = &b[j..];
        let x = fnum(&b[..j]);
        if rest == b"/24" {
            return Some(round(x * 60.0));
        }
        if rest == b"/1440" {
            return Some(round(x));
        }
        if rest.is_empty() {
            return Some(round(x * MIN_DAY));
        }
    }
    // ^time\((\d+),(\d+),(\d+)\)$/i
    if b.len() > 5 && b[..5].eq_ignore_ascii_case(b"time(") && b.last() == Some(&b')') {
        let inner = &b[5..b.len() - 1];
        let p: Vec<&[u8]> = inner.split(|c| *c == b',').collect();
        if p.len() == 3
            && p.iter()
                .all(|x| !x.is_empty() && x.iter().all(u8::is_ascii_digit))
        {
            return Some(fnum(p[0]) * 60.0 + fnum(p[1]));
        }
    }
    None
}

// split on top-level separators: [(sign, part)]
fn split_top(s: &str, seps: &[char]) -> Vec<(char, String)> {
    let mut parts = Vec::new();
    let (mut depth, mut cur, mut sign) = (0i64, String::new(), '+');
    for ch in s.chars() {
        if ch == '(' {
            depth += 1;
        }
        if ch == ')' {
            depth -= 1;
        }
        if depth == 0 && seps.contains(&ch) && !cur.is_empty() {
            parts.push((sign, std::mem::take(&mut cur)));
            sign = ch;
            continue;
        }
        cur.push(ch);
    }
    if !cur.is_empty() {
        parts.push((sign, cur));
    }
    parts
}

/// `^\$?([A-Z]{1,3})\$?(\d+)$` -> (column, row)
fn cell_ref(h: &str) -> Option<(String, f64)> {
    let t = h.strip_prefix('$').unwrap_or(h);
    let k = t.bytes().take_while(u8::is_ascii_uppercase).count();
    if !(1..=3).contains(&k) {
        return None;
    }
    let (c, rest) = t.split_at(k);
    let rest = rest.strip_prefix('$').unwrap_or(rest);
    (!rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()))
        .then(|| (c.to_string(), fnum(rest.as_bytes())))
}

fn walk(expr: &str, outer: f64, refs: &mut Vec<(String, f64, f64)>) {
    let mut lag = 0.0;
    let mut heads = Vec::new();
    for (sign, t) in split_top(expr, &['+', '-']) {
        if let Some(l) = lag_of(&t)
            && !heads.is_empty()
        {
            lag += if sign == '-' { -l } else { l };
            continue;
        }
        heads.push(t);
    }
    for h in heads {
        let b = h.as_bytes();
        if b.len() >= 5 && b[..4].eq_ignore_ascii_case(b"max(") && b.last() == Some(&b')') {
            for (_, a) in split_top(&h[4..h.len() - 1], &[',']) {
                walk(&a, outer + lag, refs);
            }
            continue;
        }
        if let Some((c, r)) = cell_ref(&h) {
            refs.push((c, r, outer + lag));
        }
    }
}

fn formula_parts(fx: &str) -> (bool, Vec<(String, f64, f64)>) {
    let t = fx.strip_prefix('=').unwrap_or(fx);
    let t: String = t.chars().filter(|c| !space(*c)).collect();
    let low = t.to_ascii_lowercase();
    if t.contains(':')
        || ["min(", "average(", "sum("]
            .iter()
            .any(|p| low.starts_with(p))
    {
        return (true, Vec::new());
    }
    let mut refs = Vec::new();
    walk(&t, 0.0, &mut refs);
    (false, refs)
}

/// `parseFormula(f)` -> `{ summary, refs: [{ col, row, lagMin }] }`.
pub fn parse_formula(fx: Option<&Value>) -> Out {
    let (summary, refs) = formula_parts(&s(fx)?);
    let refs: Vec<Value> = refs
        .into_iter()
        .map(|(c, r, l)| json!({ "col": c, "row": num(r), "lagMin": num(l) }))
        .collect();
    Ok(json!({ "summary": summary, "refs": refs }))
}

struct Link {
    from: usize,
    ty: &'static str,
    lag: f64,
    formula: Value,
    cell: String,
}

/// Per row index: (has a start formula, links), and the row number -> the last index holding it
type SheetLinks = (Vec<(bool, Vec<Link>)>, HashMap<String, usize>);

fn links_of_sheet(rows: &[Value], sc: &str, ec: &str) -> Result<SheetLinks, String> {
    let mut by_row = HashMap::new();
    for (i, r) in rows.iter().enumerate() {
        by_row.insert(ns(f(get(Some(r), "row"), "row")?), i);
    }
    let mut per = Vec::new();
    for r in rows {
        let row = f(get(Some(r), "row"), "row")?;
        let mut out = Vec::new();
        let mut has = false;
        for (fv, col, is_start) in [
            (get(Some(r), "startF"), sc, true),
            (get(Some(r), "endF"), ec, false),
        ] {
            if !js::truthy(fv) {
                continue;
            }
            if is_start {
                has = true;
            }
            let (_, refs) = formula_parts(&s(fv)?);
            for (c, rr, lag) in refs {
                let Some(&from) = by_row.get(&ns(rr)) else {
                    continue;
                };
                if rr == row || (c != sc && c != ec) {
                    continue;
                }
                let to_end = c == ec;
                let ty = match (is_start, to_end) {
                    (true, true) => "FS",
                    (true, false) => "SS",
                    (false, true) => "FF",
                    (false, false) => "SF",
                };
                out.push(Link {
                    from,
                    ty,
                    lag,
                    formula: fv.cloned().unwrap_or(Value::Null),
                    cell: format!("{col}{}", ns(row)),
                });
            }
        }
        per.push((has, out));
    }
    Ok((per, by_row))
}

fn text_key(r: &Value) -> Result<String, String> {
    Ok(format!(
        "{}|{}",
        norm(get(Some(r), "text"))?,
        norm(get(Some(r), "loc"))?
    ))
}

/// `formulaLinks({ rows, startCol = 'N', endCol = 'O', older })` -> `{ links, tasks, counts }`.
pub fn formula_links(o: Option<&Value>) -> Out {
    let rows = list(get(o, "rows"), "rows")?;
    let col = |v: Option<&Value>, d: &str| -> Result<String, String> {
        match v {
            None => Ok(d.into()),
            v => s(v),
        }
    };
    let sc = col(get(o, "startCol"), "N")?;
    let ec = col(get(o, "endCol"), "O")?;
    let (cur, cur_row) = links_of_sheet(rows, &sc, &ec)?;
    let older = get(o, "older").filter(|v| !v.is_null());
    let old = match older {
        Some(ol) => {
            let orows = list(get(Some(ol), "rows"), "older.rows")?;
            let pick = |k: &str, d: &str| -> Result<String, String> {
                let v = get(Some(ol), k);
                if js::truthy(v) { s(v) } else { Ok(d.into()) }
            };
            let (per, by_row) =
                links_of_sheet(orows, &pick("startCol", &sc)?, &pick("endCol", &ec)?)?;
            Some((orows, per, by_row))
        }
        None => None,
    };
    let mut cur_by_text: HashMap<String, usize> = HashMap::new();
    for (i, r) in rows.iter().enumerate() {
        cur_by_text.entry(text_key(r)?).or_insert(i);
    }
    let mut old_by_text: HashMap<String, usize> = HashMap::new();
    if let Some((orows, _, _)) = &old {
        for (i, r) in orows.iter().enumerate() {
            old_by_text.entry(text_key(r)?).or_insert(i);
        }
    }
    let no = |r: &Value| get(Some(r), "no").cloned();
    let (mut links, mut tasks) = (Vec::new(), Vec::new());
    let mut counts: Map<String, Value> = Map::new();
    let mut bump = |k: &str| {
        let n = counts.get(k).and_then(Value::as_i64).unwrap_or(0);
        counts.insert(k.into(), json!(n + 1));
    };
    let mk = |from: Option<Value>, to: Option<Value>, l: &Link, src: &str| {
        let mut m = Map::new();
        put(&mut m, "from", from.as_ref());
        put(&mut m, "to", to.as_ref());
        m.insert("type".into(), l.ty.into());
        m.insert("lagMin".into(), num(l.lag));
        m.insert("formula".into(), l.formula.clone());
        m.insert("cell".into(), l.cell.clone().into());
        m.insert("source".into(), src.into());
        Value::Object(m)
    };
    let task = |r: &Value, src: &str| {
        let mut m = Map::new();
        put(&mut m, "no", get(Some(r), "no"));
        m.insert("source".into(), src.into());
        Value::Object(m)
    };
    for r in rows {
        let row = ns(f(get(Some(r), "row"), "row")?);
        let c = cur_row.get(&row).and_then(|&i| cur.get(i)).ok_or("row")?;
        if c.0 {
            tasks.push(task(r, "formula"));
            bump("formula");
            for l in &c.1 {
                links.push(mk(rows.get(l.from).and_then(no), no(r), l, "formula"));
                bump(l.ty);
            }
            continue;
        }
        let mut mapped = Vec::new();
        if let Some((orows, per, by_row)) = &old
            && let Some(&oi) = old_by_text.get(&text_key(r)?)
        {
            let orow = ns(f(get(orows.get(oi), "row"), "row")?);
            if let Some(entry) = by_row.get(&orow).and_then(|&k| per.get(k)) {
                for l in &entry.1 {
                    let Some(from) = orows.get(l.from) else {
                        continue;
                    };
                    if let Some(&ti) = cur_by_text.get(&text_key(from)?)
                        && let Some(to) = rows.get(ti)
                        && !same(get(Some(to), "no"), get(Some(r), "no"))
                    {
                        mapped.push((no(to), l));
                    }
                }
            }
        }
        if mapped.is_empty() {
            tasks.push(task(r, "open"));
            bump("open");
        } else {
            tasks.push(task(r, "older"));
            bump("older");
            for (from, l) in mapped {
                links.push(mk(from, no(r), l, "older"));
                bump(l.ty);
            }
        }
    }
    let mut cnt = Map::new();
    for k in ["formula", "older", "open", "FS", "SS", "FF", "SF"] {
        cnt.insert(k.into(), counts.get(k).cloned().unwrap_or(json!(0)));
    }
    cnt.insert("links".into(), json!(links.len()));
    Ok(json!({ "links": links, "tasks": tasks, "counts": cnt }))
}

/// `placeHours({ tasks: [{ id, dur, start?, snet?, aStart?, aFinish? }], links: [{ from, to, type, lagMin }] })` -> `[{ id, start, finish,
/// float }]`. Throws `link <from> -> <to>: unknown task`, `the links form a cycle`, `task <id> has no link and no start`.
pub fn place_hours(o: Option<&Value>) -> Out {
    let tasks = list(get(o, "tasks"), "tasks")?;
    let links = list(get(o, "links"), "links")?;
    let mut idx = HashMap::new();
    for (i, t) in tasks.iter().enumerate() {
        idx.insert(key(get(Some(t), "id")), i);
    }
    let n = tasks.len();
    let (mut preds, mut succs, mut indeg) =
        (vec![Vec::new(); n], vec![Vec::new(); n], vec![0usize; n]);
    for l in links {
        let (fr, to) = (get(Some(l), "from"), get(Some(l), "to"));
        let (Some(&a), Some(&b)) = (idx.get(&key(fr)), idx.get(&key(to))) else {
            return Err(format!("link {} -> {}: unknown task", s(fr)?, s(to)?));
        };
        let lag = jn(get(Some(l), "lagMin"), "lagMin")?;
        let lag = if lag.is_nan() { 0.0 } else { lag };
        let ty = match get(Some(l), "type").and_then(Value::as_str) {
            Some("SS") => 1,
            Some("FF") => 2,
            Some("SF") => 3,
            _ => 0,
        };
        preds[b].push((a, ty, lag));
        succs[a].push((b, ty, lag));
        indeg[b] += 1;
    }
    let mut order = Vec::with_capacity(n);
    let mut q: std::collections::VecDeque<usize> = (0..n).filter(|&i| indeg[i] == 0).collect();
    while let Some(i) = q.pop_front() {
        order.push(i);
        for &(s2, _, _) in &succs[i] {
            indeg[s2] -= 1;
            if indeg[s2] == 0 {
                q.push_back(s2);
            }
        }
    }
    if order.len() != n {
        return Err("the links form a cycle".into());
    }
    let (mut es, mut ef) = (vec![f64::NAN; n], vec![f64::NAN; n]);
    let mut actual = vec![false; n];
    for &i in &order {
        let t = tasks.get(i);
        let dur = jn(get(t, "dur"), "dur")?;
        if let Some(a) = of(get(t, "aStart"), "aStart")? {
            actual[i] = true;
            es[i] = a;
            ef[i] = of(get(t, "aFinish"), "aFinish")?.unwrap_or(a + dur);
            continue;
        }
        let mut st = of(get(t, "snet"), "snet")?.unwrap_or(f64::NEG_INFINITY);
        for &(p, ty, lag) in &preds[i] {
            st = js::max(
                st,
                match ty {
                    1 => es[p] + lag,
                    2 => ef[p] + lag - dur,
                    3 => es[p] + lag - dur,
                    _ => ef[p] + lag,
                },
            );
        }
        if st == f64::NEG_INFINITY {
            st = of(get(t, "start"), "start")?.ok_or_else(|| {
                format!(
                    "task {} has no link and no start",
                    s(get(t, "id")).unwrap_or_default()
                )
            })?;
        }
        es[i] = st;
        ef[i] = st + dur;
    }
    let end = ef.iter().fold(f64::NEG_INFINITY, |a, b| js::max(a, *b));
    let (mut lf, mut ls) = (vec![end; n], vec![f64::NAN; n]);
    for &i in order.iter().rev() {
        let dur = if actual[i] {
            ef[i] - es[i]
        } else {
            jn(get(tasks.get(i), "dur"), "dur")?
        };
        let mut fin = end;
        for &(sx, ty, lag) in &succs[i] {
            fin = js::min(
                fin,
                match ty {
                    1 => ls[sx] - lag + dur,
                    2 => lf[sx] - lag,
                    3 => lf[sx] - lag + dur,
                    _ => ls[sx] - lag,
                },
            );
        }
        lf[i] = fin;
        ls[i] = fin - dur;
    }
    Ok(Value::Array(
        tasks
            .iter()
            .enumerate()
            .map(|(i, t)| {
                let mut m = Map::new();
                put(&mut m, "id", get(Some(t), "id"));
                m.insert("start".into(), num(es[i]));
                m.insert("finish".into(), num(ef[i]));
                m.insert("float".into(), num(ls[i] - es[i]));
                Value::Object(m)
            })
            .collect(),
    ))
}

/// `dsvGantt.js` by name.
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let a0 = arg(a, 0);
    Some(match name {
        "parseDuration" => parse_duration(a0).map(num),
        "fmtDuration" => f(a0, "min").map(|m| fmt_duration(m).into()),
        "openView" => open_view(a0),
        "timescale" => timescale(a0),
        "scrollView" => scroll_view(a),
        "dataDateCheck" => data_date_check(a0),
        "printSetup" => print_setup(a0),
        "decodeRows" => list(a0, "rows").and_then(|r| decode_rows(r, f(arg(a, 1), "dataDate")?)),
        "summaryPct" => list(a0, "rows").and_then(|r| summary_pct(r, f(arg(a, 1), "dataDate")?)),
        "locationColor" => location_color(a0).map(Value::from),
        "wbsColor" => wbs_color(a0),
        "parseFormula" => parse_formula(a0),
        "formulaLinks" => obj(a0, "formulaLinks input").and_then(|_| formula_links(a0)),
        "placeHours" => place_hours(a0),
        _ => return None,
    })
}
