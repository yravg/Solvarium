//! Report numbers, spread and MOM carry-over (RS-XLG.26): `app/src/analysis/xlg/stdReports.js` (`reportSet`, `reprint`,
//! `recordFinal`, `changedSince`, `spreadOn`, `assetField`, `momHse`, `momCarry`, `dprNumber`, `nextDpr`, `onBoard`);
//! RS-XLG.27 adds `momHealth`, `readForecast`, `momWeather`, `signTable`, `momCargo`, `momBullets` and `momAob`.
//! Same JSON in and out; golden-tested (`golden/xlg-std.json`). Dates are ISO texts compared as texts, as the JS does.

use serde_json::{Map, Value, json};

use crate::js::{is_ws, trim};
use crate::std_core::{
    arr, clock, day_no, day_str, f, file_name, iso_of, js_str, moment, moment_iso, num, num_str,
    or_val, or0, put, refuse, role_list, round, same, text, truthy,
};

/// `^(DPR|MOM)-(\d{4})$` -> (kind, number)
fn report_no(s: &str) -> Option<(&str, u32)> {
    let (kind, n) = s.split_once('-')?;
    (matches!(kind, "DPR" | "MOM") && n.len() == 4 && n.bytes().all(|c| c.is_ascii_digit()))
        .then(|| (kind, n.parse().unwrap_or(0)))
}

fn no4(kind: &str, n: u32) -> String {
    format!("{kind}-{n:04}")
}

/// JS `a <= b` on two texts; an undefined side is never in order
fn le(a: Option<&Value>, b: Option<&Value>) -> bool {
    matches!((a, b), (Some(x), Some(y)) if js_str(Some(x)) <= js_str(Some(y)))
}

/// JS `v || null`
fn or_null(v: Option<&Value>) -> Value {
    if truthy(v) {
        v.cloned().unwrap_or(Value::Null)
    } else {
        Value::Null
    }
}

/// `reportSet(reports)`: per vessel and campaign the first and last number, gaps and duplicates; reports with no final; bad numbers
pub fn report_set(reports: &Value) -> Value {
    struct Group<'a> {
        key: String,
        vessel: Option<&'a Value>,
        campaign: Option<&'a Value>,
        kind: String,
        nos: Vec<u32>,
    }
    let (mut groups, mut bad, mut no_final): (Vec<Group>, Vec<String>, Vec<Value>) =
        (vec![], vec![], vec![]);
    for r in arr(Some(reports)) {
        let no = text(r.get("no"));
        let Some((kind, n)) = report_no(&no) else {
            bad.push(no);
            continue;
        };
        let key = format!("{}|{}", js_str(r.get("vessel")), js_str(r.get("campaign")));
        let at = groups.iter().position(|g| g.key == key).unwrap_or_else(|| {
            groups.push(Group {
                key,
                vessel: r.get("vessel"),
                campaign: r.get("campaign"),
                kind: kind.into(),
                nos: vec![],
            });
            groups.len() - 1
        });
        if let Some(g) = groups.get_mut(at) {
            g.nos.push(n);
        }
        if !arr(r.get("revs")).iter().any(|v| truthy(v.get("final"))) {
            no_final.push(r.get("no").cloned().unwrap_or(Value::Null));
        }
    }
    groups.sort_by(|a, b| a.key.cmp(&b.key));
    let out: Vec<Value> = groups
        .iter()
        .map(|g| {
            let mut nos = g.nos.clone();
            nos.sort_unstable();
            let (mut seen, mut duplicates, mut gaps) = (vec![], vec![], vec![]);
            for &n in &nos {
                if seen.contains(&n) {
                    let d = no4(&g.kind, n);
                    if !duplicates.contains(&d) {
                        duplicates.push(d);
                    }
                } else {
                    seen.push(n);
                }
            }
            let (first, last) = (
                nos.first().copied().unwrap_or(0),
                nos.last().copied().unwrap_or(0),
            );
            for n in first..=last {
                if !seen.contains(&n) {
                    gaps.push(no4(&g.kind, n));
                }
            }
            let mut m = Map::new();
            put(&mut m, "vessel", g.vessel);
            put(&mut m, "campaign", g.campaign);
            m.insert("first".into(), json!(no4(&g.kind, first)));
            m.insert("last".into(), json!(no4(&g.kind, last)));
            m.insert("count".into(), json!(seen.len()));
            m.insert("gaps".into(), json!(gaps));
            m.insert("duplicates".into(), json!(duplicates));
            Value::Object(m)
        })
        .collect();
    json!({ "groups": out, "noFinal": no_final, "bad": bad })
}

fn spread_obj(v: &Value) -> Map<String, Value> {
    v.as_object().cloned().unwrap_or_default()
}

/// `reprint(rev, now)`: the issue time kept, printedAt = now
pub fn reprint(rev: &Value, now: Option<&Value>) -> Value {
    let mut m = spread_obj(rev);
    if !truthy(rev.get("issuedAt")) {
        m.remove("issuedAt");
        put(&mut m, "issuedAt", now);
    }
    m.remove("printedAt");
    put(&mut m, "printedAt", now);
    Value::Object(m)
}

/// `recordFinal(rev, file)`: the signed PDF as the final; refused before the revision is signed
pub fn record_final(rev: &Value, file: Option<&Value>) -> Value {
    if !truthy(rev.get("signed")) {
        return refuse("not signed");
    }
    let name = if truthy(file) {
        js_str(file)
    } else {
        String::new()
    };
    if !name.to_ascii_lowercase().ends_with(".pdf") {
        return refuse("the final is the signed PDF");
    }
    let mut m = spread_obj(rev);
    put(&mut m, "final", file);
    json!({ "ok": true, "rev": m })
}

/// `changedSince(today, yesterday)`: the keys whose value differs, sorted
pub fn changed_since(today: &Value, yesterday: &Value) -> Value {
    let (t, y) = (spread_obj(today), spread_obj(yesterday));
    let mut keys: Vec<&String> = t
        .keys()
        .chain(y.keys().filter(|k| !t.contains_key(*k)))
        .collect();
    keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    let get = |m: &Map<String, Value>, k: &str| m.get(k).cloned().unwrap_or(Value::Null);
    let changed: Vec<&String> = keys
        .into_iter()
        .filter(|k| get(&t, k) != get(&y, k))
        .collect();
    json!(changed)
}

/// `spreadOn(moves, date)`: the vessels and helicopters on hire that day
pub fn spread_on(moves: &Value, date: Option<&Value>) -> Value {
    let on: Vec<Value> = arr(Some(moves))
        .iter()
        .filter(|m| {
            truthy(m.get("onHire"))
                && le(m.get("onHire"), date)
                && (!truthy(m.get("offHire")) || le(date, m.get("offHire")))
        })
        .map(|m| {
            let mut o = Map::new();
            put(&mut o, "name", m.get("name"));
            o.insert(
                "role".into(),
                if truthy(m.get("role")) {
                    m["role"].clone()
                } else {
                    json!("")
                },
            );
            put(&mut o, "onHire", m.get("onHire"));
            o.insert("offHire".into(), or_null(m.get("offHire")));
            o.insert(
                "status".into(),
                if truthy(m.get("status")) {
                    m["status"].clone()
                } else {
                    json!("")
                },
            );
            o.insert("eta".into(), or_null(m.get("eta")));
            o.insert("arriving".into(), json!(m.get("onHire") == date));
            Value::Object(o)
        })
        .collect();
    json!(on)
}

/// `assetField(tag, table)`: the field of the longest PLANT tag prefix, or null
pub fn asset_field(tag: Option<&Value>, table: &Value) -> Value {
    let t = trim(&text(tag)).to_uppercase();
    let mut best: Option<(usize, &Value)> = None;
    for row in arr(Some(table)) {
        let raw = if truthy(row.get("prefix")) {
            js_str(row.get("prefix"))
        } else {
            String::new()
        };
        let p = trim(&raw).to_uppercase();
        if !p.is_empty()
            && t.starts_with(&p)
            && best.is_none_or(|(n, _)| p.encode_utf16().count() > n)
        {
            best = Some((
                p.encode_utf16().count(),
                row.get("field").unwrap_or(&Value::Null),
            ));
        }
    }
    best.map_or(Value::Null, |(_, v)| v.clone())
}

/// `momHse(prev, { target })`: the HSE block of a MOM from the previous day's DPR hse
pub fn mom_hse(prev: &Value, opts: Option<&Value>) -> Value {
    let (s, mh) = (prev.get("sorc"), prev.get("manhours"));
    let at = |o: Option<&Value>, k: &str| or0(o.and_then(|o| o.get(k)));
    let sorc = at(s, "act") + at(s, "condition") + at(s, "safe");
    let manhours = at(mh, "in500") + at(mh, "out500");
    let target = opts
        .and_then(|o| o.get("target"))
        .cloned()
        .unwrap_or_else(|| json!(300));
    let per = (sorc != 0.0 && !sorc.is_nan()).then(|| round(manhours / sorc));
    let mut ptw = Map::new();
    for p in arr(prev.get("ptw")) {
        let k = js_str(p.get("state"));
        let n = ptw.get(&k).and_then(Value::as_f64).unwrap_or(0.0);
        ptw.insert(k, num(n + 1.0));
    }
    json!({ "sorc": num(sorc), "manhours": num(manhours), "perSorc": per.map_or(Value::Null, num),
        "ratio": per.map_or(Value::Null, |p| json!(format!("1:{}", num_str(p)))), "target": target,
        "meets": per.is_some_and(|p| p <= f(Some(&target))), "ptw": ptw })
}

fn r1(x: f64) -> f64 {
    round(x * 10.0) / 10.0
}

/// `momCarry({ permits, spread, stock })`: permits remaining (negative refused), endurance days, stock rows
pub fn mom_carry(i: &Value) -> Value {
    let p = i.get("permits");
    let g = |k: &str| or0(p.and_then(|p| p.get(k)));
    let (open, new, closed, handback) = (g("open"), g("new"), g("closed"), g("handback"));
    let remaining = open + new - closed - handback;
    if remaining < 0.0 {
        return refuse("more permits closed than open");
    }
    let days = |c: Option<&Value>| match c {
        Some(c) if truthy(Some(c)) && f(c.get("perDay")) > 0.0 => {
            num(r1(f(c.get("rob")) / f(c.get("perDay"))))
        }
        _ => Value::Null,
    };
    let spread: Vec<Value> = arr(i.get("spread"))
        .iter()
        .map(|v| {
            let mut m = Map::new();
            put(&mut m, "vessel", v.get("vessel"));
            m.insert("mgo".into(), days(v.get("mgo")));
            m.insert("fw".into(), days(v.get("fw")));
            m.insert("food".into(), days(v.get("food")));
            Value::Object(m)
        })
        .collect();
    let stock: Vec<Value> = arr(i.get("stock"))
        .iter()
        .map(|s| {
            let used = arr(s.get("used"));
            let cum = used.iter().fold(0.0, |a, b| a + f(Some(b)));
            let today = used.last().map_or(0.0, |x| f(Some(x)));
            let st = or0(s.get("stock"));
            let mut m = Map::new();
            put(&mut m, "item", s.get("item"));
            m.insert("stock".into(), num(st));
            m.insert("today".into(), num(today));
            m.insert("prev".into(), num(cum - today));
            m.insert("cum".into(), num(cum));
            m.insert("remaining".into(), num(st - cum));
            Value::Object(m)
        })
        .collect();
    json!({ "ok": true, "permits": { "open": num(open), "new": num(new), "closed": num(closed), "handback": num(handback), "remaining": num(remaining) },
        "spread": spread, "stock": stock })
}

fn pad(v: Option<&Value>, w: usize) -> String {
    let s = js_str(v);
    format!(
        "{}{s}",
        "0".repeat(w.saturating_sub(s.encode_utf16().count()))
    )
}

/// `dprNumber({ prj, vessel, day, cutoff, rev = 0, ext = 'xlsx' })`: the file number and the file name
pub fn dpr_number(i: &Value) -> Value {
    let vessel = trim(&js_str(i.get("vessel")))
        .split(is_ws)
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join("_");
    let file_no = format!(
        "{}-{vessel}-DPR-{}",
        js_str(i.get("prj")),
        pad(i.get("day"), 3)
    );
    let mut p = Map::new();
    put(&mut p, "prj", i.get("prj"));
    put(&mut p, "vessel", i.get("vessel"));
    p.insert("doc".into(), json!(format!("DPR-{}", pad(i.get("day"), 4))));
    put(&mut p, "cutoff", i.get("cutoff"));
    p.insert(
        "rev".into(),
        i.get("rev").cloned().unwrap_or_else(|| json!(0)),
    );
    p.insert(
        "ext".into(),
        i.get("ext").cloned().unwrap_or_else(|| json!("xlsx")),
    );
    json!({ "fileNo": file_no, "file": file_name(&Value::Object(p)) })
}

/// `nextDpr(existing, no)`: ok, or refused as a duplicate, a gap (with the missing numbers) or a bad number
pub fn next_dpr(existing: &Value, no: Option<&Value>) -> Value {
    let reason =
        |r: &str, missing: Vec<String>| json!({ "ok": false, "reason": r, "missing": missing });
    let Some(("DPR", n)) = report_no(&text(no)) else {
        return reason("bad number", vec![]);
    };
    let have: Vec<u32> = arr(Some(existing))
        .iter()
        .filter_map(|x| report_no(&js_str(Some(x))).map(|(_, k)| k))
        .collect();
    if have.contains(&n) {
        return reason("duplicate", vec![]);
    }
    let from = have.iter().copied().min().unwrap_or(n);
    let missing: Vec<String> = (from..n)
        .filter(|k| !have.contains(k))
        .map(|k| no4("DPR", k))
        .collect();
    if missing.is_empty() {
        json!({ "ok": true, "missing": [] })
    } else {
        reason("gap", missing)
    }
}

/// `onBoard(register, date)`: the equipment on board that day (depart is the first day off)
pub fn on_board(register: &Value, date: Option<&Value>) -> Value {
    let on: Vec<Value> = arr(Some(register))
        .iter()
        .filter(|e| {
            truthy(e.get("arrive"))
                && le(e.get("arrive"), date)
                && (!truthy(e.get("depart")) || !le(e.get("depart"), date) && date.is_some())
        })
        .map(|e| {
            let mut o = Map::new();
            put(&mut o, "tag", e.get("tag"));
            put(&mut o, "name", e.get("name"));
            put(&mut o, "arrive", e.get("arrive"));
            o.insert("depart".into(), or_null(e.get("depart")));
            Value::Object(o)
        })
        .collect();
    json!(on)
}

// ---- RS-XLG.27: health matters, the weather forecast, the sign table, cargo, subcontractor bullets and AOB (XLG-160, 162, 163)

const HEALTH: [(&str, &str, &str); 4] = [
    ("drugAlcohol", "tests", "positive"),
    ("medical", "cases", "medevac"),
    ("hygiene", "inspections", "findings"),
    ("water", "samples", "failed"),
];

/// `momHealth(prev)`: done / issues / ok per health matter of the previous day's `health`; the matters with an issue
pub fn mom_health(prev: &Value) -> Value {
    let h = prev.get("health").filter(|v| truthy(Some(v)));
    let mut attention = vec![];
    let rows: Vec<Value> = HEALTH
        .iter()
        .map(|&(key, d, i)| {
            let x = h.and_then(|h| h.get(key));
            if !truthy(x) {
                return json!({ "key": key, "done": null, "issues": null, "ok": null });
            }
            let issues = or_val(x.and_then(|x| x.get(i)), json!(0));
            let ok = same(Some(&issues), Some(&json!(0)));
            if !ok {
                attention.push(key);
            }
            json!({ "key": key, "done": or_val(x.and_then(|x| x.get(d)), json!(0)), "issues": issues, "ok": ok })
        })
        .collect();
    json!({ "rows": rows, "attention": attention })
}

/// `^\d+(\.\d+)?$` as a number
fn plain_num(s: Option<&&str>) -> Option<f64> {
    let s = *s?;
    let (a, b) = s.split_once('.').unwrap_or((s, "1"));
    let dig = |t: &str| !t.is_empty() && t.bytes().all(|c| c.is_ascii_digit());
    (dig(a) && dig(b)).then(|| s.parse().ok()).flatten()
}

/// `readForecast(text)`: one slot per 'YYYY-MM-DD hh:mm hs wind' line in time order; a line with no digit is a header, the rest bad
pub fn read_forecast(text_in: &Value) -> Value {
    let (mut slots, mut bad): (Vec<(String, f64, f64)>, Vec<Value>) = (vec![], vec![]);
    for (i, raw) in text(Some(text_in)).split('\n').enumerate() {
        let line = trim(raw);
        if !line.bytes().any(|c| c.is_ascii_digit()) {
            continue;
        }
        let sep = |c: char| is_ws(c) || c == ',' || c == ';';
        // JS split(/[\s,;]+/) on a trimmed line: runs collapse, a leading ',' or ';' leaves an empty first token
        let mut tok: Vec<&str> = line.split(sep).filter(|t| !t.is_empty()).collect();
        if line.starts_with(sep) {
            tok.insert(0, "");
        }
        let day = tok.first().and_then(|d| day_str(d).ok());
        let min = tok.get(1).and_then(|c| clock(Some(&json!(c))));
        match (day, min, plain_num(tok.get(2)), plain_num(tok.get(3))) {
            (Some(d), Some(m), Some(hs), Some(wind)) => {
                slots.push((moment_iso(moment(d, m)), hs, wind));
            }
            _ => bad.push(json!({ "line": i + 1, "text": line })),
        }
    }
    slots.sort_by(|a, b| a.0.cmp(&b.0));
    let slots: Vec<Value> = slots
        .into_iter()
        .map(|(at, hs, wind)| json!({ "at": at, "hs": num(hs), "wind": num(wind) }))
        .collect();
    json!({ "slots": slots, "bad": bad })
}

/// `momWeather(slots, limits)`: forecast span and maxima; per operation the workable slots (Hs and wind within its limits) and the first breach
pub fn mom_weather(slots: &Value, limits: &Value) -> Value {
    let s = arr(Some(slots));
    let within = |x: &Value, l: &Value| {
        let lim = |k: &str| l.get(k).filter(|v| !v.is_null());
        lim("hs").is_none_or(|h| f(x.get("hs")) <= f(Some(h)))
            && lim("wind").is_none_or(|w| f(x.get("wind")) <= f(Some(w)))
    };
    let max = |k: &str| {
        if s.is_empty() {
            Value::Null
        } else {
            num(s
                .iter()
                .map(|x| f(x.get(k)))
                .fold(f64::NEG_INFINITY, f64::max))
        }
    };
    let ops: Vec<Value> = arr(Some(limits))
        .iter()
        .map(|l| {
            let mut o = Map::new();
            put(&mut o, "op", l.get("op"));
            o.insert(
                "workable".into(),
                json!(s.iter().filter(|x| within(x, l)).count()),
            );
            o.insert("of".into(), json!(s.len()));
            match s.iter().find(|x| !within(x, l)) {
                Some(x) => put(&mut o, "firstBreach", x.get("at")),
                None => {
                    o.insert("firstBreach".into(), Value::Null);
                }
            }
            Value::Object(o)
        })
        .collect();
    let end = |x: Option<&Value>| x.and_then(|x| x.get("at")).cloned().unwrap_or(Value::Null);
    json!({ "from": end(s.first()), "to": end(s.last()), "maxHs": max("hs"), "maxWind": max("wind"), "ops": ops })
}

/// `signTable(rev, roles = ROLES)`: per role signed, method and time; complete when every role signed
pub fn sign_table(rev: &Value, roles: Option<&Value>) -> Value {
    let signoff = arr(rev.get("signoff"));
    let rows: Vec<Value> = role_list(roles)
        .iter()
        .map(|role| {
            let s = signoff.iter().find(|x| same(x.get("role"), Some(role)));
            let mut o = Map::new();
            o.insert("role".into(), role.clone());
            o.insert("signed".into(), json!(s.is_some()));
            if let Some(s) = s {
                o.insert(
                    "method".into(),
                    s.get("method").cloned().unwrap_or(Value::Null),
                );
                o.insert("at".into(), or_null(s.get("at")));
            } else {
                o.insert("method".into(), Value::Null);
                o.insert("at".into(), Value::Null);
            }
            Value::Object(o)
        })
        .collect();
    let complete = rows.iter().all(|r| r["signed"] == json!(true));
    json!({ "rows": rows, "complete": complete })
}

/// `momCargo(manifest, today)`: cargo in / out the day before and on the day; rows of those days without a direction are bad
///
/// # Errors
/// `not a date: ...` when `today` is not an ISO day.
pub fn mom_cargo(manifest: &Value, today: Option<&Value>) -> Result<Value, String> {
    let prev = json!(iso_of(day_no(today)? - 1));
    let mut sums = [[(0.0, 0.0); 2]; 2]; // [yesterday, today][in, out] -> (qty, t)
    let (mut rows, mut bad) = (vec![], vec![]);
    for m in arr(Some(manifest)) {
        let when = if same(m.get("date"), today) {
            1
        } else if same(m.get("date"), Some(&prev)) {
            0
        } else {
            continue;
        };
        let dir = match m.get("dir").and_then(Value::as_str) {
            Some("in") => 0,
            Some("out") => 1,
            _ => {
                bad.push(m.get("item").cloned().unwrap_or(Value::Null));
                continue;
            }
        };
        let b = &mut sums[when][dir];
        b.0 += or0(m.get("qty"));
        b.1 = r1(b.1 + or0(m.get("t")));
        let mut o = Map::new();
        o.insert("when".into(), json!(["yesterday", "today"][when]));
        o.insert("dir".into(), json!(["in", "out"][dir]));
        put(&mut o, "item", m.get("item"));
        o.insert("qty".into(), or_val(m.get("qty"), json!(0)));
        o.insert("t".into(), or_val(m.get("t"), json!(0)));
        rows.push(Value::Object(o));
    }
    let day = |d: [(f64, f64); 2]| json!({ "in": { "qty": num(d[0].0), "t": num(d[0].1) }, "out": { "qty": num(d[1].0), "t": num(d[1].1) } });
    Ok(json!({ "yesterday": day(sums[0]), "today": day(sums[1]), "rows": rows, "bad": bad }))
}

/// `momBullets(entries)`: subcontractor lines by party in first-seen order; blank and repeated lines dropped
pub fn mom_bullets(entries: &Value) -> Value {
    let mut by: Vec<(String, Vec<String>)> = vec![];
    for e in arr(Some(entries)) {
        let (party, line) = (text(e.get("party")), text(e.get("text")));
        let (party, line) = (trim(&party), trim(&line));
        if party.is_empty() || line.is_empty() {
            continue;
        }
        let at = by.iter().position(|(p, _)| p == party).unwrap_or_else(|| {
            by.push((party.into(), vec![]));
            by.len() - 1
        });
        if !by[at].1.iter().any(|x| x == line) {
            by[at].1.push(line.into());
        }
    }
    json!(
        by.into_iter()
            .map(|(party, bullets)| json!({ "party": party, "bullets": bullets }))
            .collect::<Vec<_>>()
    )
}

/// `momAob(concerns, carried)`: the open AOB of the last MOM, then the DPR concerns flagged for the MOM not already listed, numbered
pub fn mom_aob(concerns: &Value, carried: &Value) -> Value {
    let mut items: Vec<(Option<&Value>, &str)> = arr(Some(carried))
        .iter()
        .filter(|c| !truthy(c.get("closed")))
        .map(|c| (c.get("text"), "carried"))
        .collect();
    for c in arr(Some(concerns)) {
        if truthy(c.get("mom")) && !items.iter().any(|(t, _)| same(*t, c.get("text"))) {
            items.push((c.get("text"), "DPR"));
        }
    }
    json!(
        items
            .into_iter()
            .enumerate()
            .map(|(i, (t, from))| {
                let mut o = Map::new();
                o.insert("no".into(), json!(i + 1));
                put(&mut o, "text", t);
                o.insert("from".into(), json!(from));
                Value::Object(o)
            })
            .collect::<Vec<_>>()
    )
}
