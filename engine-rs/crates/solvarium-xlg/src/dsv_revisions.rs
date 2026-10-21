//! Cut-offs read from DSV-Sch. sheet names and the revision diff with stable activity IDs (XLG-24..31), ported from
//! `app/src/analysis/xlg/dsvRevisions.js`. The JS file header is the contract; sorts follow V8's (`solvarium_airl::timsort`).
//!
//! Refused where the JS differs from a finished answer: a cut-off sheet named for a day its month never has ('31-Feb'), which the JS
//! year search never leaves, and a match table over 25 million cells.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value, json};
use solvarium_airl::timsort;

use crate::dsv_gantt::decode_rows;
use crate::dsv_time::{
    MIN_DAY, Out, arg, f, get, iso, jn, key, list, norm, ns, num, obj, of, parts, put, round, s,
    s0, same, space, trim, utc_min,
};

const MONTHS: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

/// `parseSheetName(name)` on the trimmed name: `Some(None)` bare, `Some(Some((day, mon)))` a cut-off, `None` not a cut-off sheet.
pub(crate) fn sheet_name(t: &str) -> Option<Option<(f64, f64)>> {
    let c: Vec<char> = t.chars().collect();
    let pre: Vec<char> = "dsv-sch".chars().collect();
    if c.len() < 7
        || !c[..7]
            .iter()
            .zip(&pre)
            .all(|(a, b)| a.to_ascii_lowercase() == *b)
    {
        return None;
    }
    let mut i = 7;
    if c.get(i) == Some(&'.') {
        i += 1;
    }
    if i == c.len() {
        return Some(None);
    }
    let sp = |i: &mut usize| {
        while c.get(*i).is_some_and(|x| space(*x)) {
            *i += 1;
        }
    };
    sp(&mut i);
    if c.get(i) == Some(&'(') {
        i += 1;
    }
    sp(&mut i);
    let d0 = i;
    while i < d0 + 2 && c.get(i).is_some_and(char::is_ascii_digit) {
        i += 1;
    }
    if i == d0 {
        return None;
    }
    let day: f64 = c[d0..i].iter().collect::<String>().parse().ok()?;
    if c.get(i).is_some_and(|x| *x == '-' || space(*x)) {
        i += 1;
    }
    let l0 = i;
    while c.get(i).is_some_and(char::is_ascii_alphabetic) {
        i += 1;
    }
    if i - l0 < 3 {
        return None;
    }
    let mon3: String = c[l0..l0 + 3]
        .iter()
        .collect::<String>()
        .to_ascii_lowercase();
    sp(&mut i);
    if c.get(i) == Some(&')') {
        i += 1;
    }
    if i != c.len() {
        return None;
    }
    let mon = MONTHS.iter().position(|m| *m == mon3)?;
    #[allow(clippy::cast_precision_loss, reason = "0..11")]
    let mon = (mon + 1) as f64;
    Some((1.0..=31.0).contains(&day).then_some((day, mon))).filter(Option::is_some)
}

/// `parseSheetName(name)` -> `{ day, mon }` | `{ bare: true }` | null.
pub fn parse_sheet_name(name: Option<&Value>) -> Out {
    let t = s0(name)?;
    Ok(match sheet_name(trim(&t)) {
        Some(None) => json!({ "bare": true }),
        Some(Some((d, m))) => json!({ "day": num(d), "mon": num(m) }),
        None => Value::Null,
    })
}

/// `fileStamp(name)` -> `(y, m, d, hhmm)` from '_YYMMDD' or '_YYMMDD_HHMM' in a file name.
pub(crate) fn file_stamp(name: &str) -> Option<(i64, i64, i64, Option<i64>)> {
    let b = name.as_bytes();
    let dd = |i: usize| -> Option<i64> {
        b.get(i..i + 2)
            .filter(|x| x.iter().all(u8::is_ascii_digit))
            .map(|x| i64::from(x[0] - b'0') * 10 + i64::from(x[1] - b'0'))
    };
    let free = |i: usize| b.get(i).is_none_or(|c| !c.is_ascii_digit());
    for i in 0..b.len() {
        if b[i] != b'_' {
            continue;
        }
        let (Some(y), Some(m), Some(d)) = (dd(i + 1), dd(i + 3), dd(i + 5)) else {
            continue;
        };
        let hhmm = match (b.get(i + 7), dd(i + 8), dd(i + 10)) {
            (Some(b'_'), Some(h), Some(mi)) if free(i + 12) => Some(h * 60 + mi),
            _ if free(i + 7) => None,
            _ => continue,
        };
        return (1..=12)
            .contains(&m)
            .then_some(())
            .and((1..=31).contains(&d).then_some((2000 + y, m, d, hhmm)));
    }
    None
}

fn file_stamp_json(name: Option<&Value>) -> Out {
    Ok(file_stamp(&s(name)?).map_or(
        Value::Null,
        |(y, m, d, h)| json!({ "y": y, "m": m, "d": d, "hhmm": h }),
    ))
}

fn day_of(y: i64, m: i64, d: i64) -> i64 {
    utc_min(y, m - 1, d)
}
fn valid_day(y: i64, m: i64, d: i64) -> bool {
    #[allow(clippy::cast_precision_loss, reason = "minutes of a calendar day")]
    let t = day_of(y, m, d) as f64;
    parts(t).is_ok_and(|p| p.2 == d)
}

/// `fnv(str)`: FNV-1a over the UTF-8 bytes, 8 hex digits.
pub fn fnv(t: &str) -> String {
    let mut h: u32 = 0x811c_9dc5;
    for b in t.bytes() {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

/// `sheetStats(rows, dataDate)` -> `{ tasks, done, finish, fingerprint }`.
pub fn sheet_stats(rows: &[Value], data_date: f64) -> Out {
    let dec = decode_rows(rows, data_date)?;
    let finish = if rows.is_empty() {
        Value::Null
    } else {
        num(rows.iter().try_fold(f64::NEG_INFINITY, |a, r| {
            jn(get(Some(r), "end"), "end").map(|e| solvarium_fields::js::max(a, e))
        })?)
    };
    let text: Vec<String> = rows
        .iter()
        .map(|r| {
            let g = |k| s(get(Some(r), k));
            Ok(format!(
                "{}|{}|{}|{}",
                g("text")?,
                g("start")?,
                g("end")?,
                g("progress")?
            ))
        })
        .collect::<Result<_, String>>()?;
    Ok(
        json!({ "tasks": rows.len(), "done": dec["counts"]["complete"], "finish": finish, "fingerprint": fnv(&text.join("\n")) }),
    )
}

/// `Array.prototype.sort` of indices with a JS comparator (`< 0` = less).
pub(crate) fn js_sort(w: &mut [usize], mut cmp: impl FnMut(usize, usize) -> f64) {
    timsort::sort_by(w, |a, b| cmp(*a, *b) < 0.0);
}

/// `readCutoffs({ files, campaignStart, dayStartHour = 6 })` (see the JS header).
pub fn read_cutoffs(o: Option<&Value>) -> Out {
    let files = list(get(o, "files"), "files")?;
    let cs = f(get(o, "campaignStart"), "campaignStart")?;
    let dsh = match get(o, "dayStartHour") {
        None => 6.0,
        v => f(v, "dayStartHour")?,
    };
    let start_day = (cs / MIN_DAY).floor() * MIN_DAY;
    struct Occ<'a> {
        file: Option<&'a Value>,
        saved: f64,
        active: bool,
        sheet: Option<&'a Value>,
        scroll: Option<f64>,
        data_date: f64,
        day: f64,
        stats: &'a Value,
    }
    let mut occ = Vec::new();
    let mut frag: Vec<(String, Map<String, Value>)> = Vec::new();
    for fl in files {
        let fname = get(Some(fl), "name");
        let stamp = file_stamp(&s(fname)?);
        for sh in list(get(Some(fl), "sheets"), "sheets")? {
            let stats = get(Some(sh), "stats");
            let Some(stats) = stats.filter(|v| solvarium_fields::js::truthy(Some(v))) else {
                continue;
            };
            let sname = get(Some(sh), "name");
            let Some(p) = sheet_name(trim(&s0(sname)?)) else {
                let k = key(sname);
                let at = match frag.iter().position(|(x, _)| *x == k) {
                    Some(i) => i,
                    None => {
                        let mut m = Map::new();
                        put(&mut m, "sheet", sname);
                        m.insert("files".into(), json!([]));
                        m.insert(
                            "hidden".into(),
                            solvarium_fields::js::truthy(get(Some(sh), "hidden")).into(),
                        );
                        frag.push((k, m));
                        frag.len() - 1
                    }
                };
                if let Some(Value::Array(a)) = frag.get_mut(at).and_then(|x| x.1.get_mut("files")) {
                    a.push(fname.cloned().unwrap_or(Value::Null));
                }
                continue;
            };
            let day = match p {
                None => {
                    let Some((y, m, d, _)) = stamp.filter(|&(y, m, d, _)| valid_day(y, m, d))
                    else {
                        continue;
                    };
                    day_of(y, m, d)
                }
                Some((d, m)) => {
                    #[allow(clippy::cast_possible_truncation, reason = "1..31 and 1..12")]
                    let (d, m) = (d as i64, m as i64);
                    if d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
                        .get(usize::try_from(m - 1).unwrap_or(0))
                        .copied()
                        .unwrap_or(31)
                    {
                        return Err(format!(
                            "sheet {}: {d}-{} is not a day of any year",
                            s(sname)?,
                            MONTHS[usize::try_from(m - 1).unwrap_or(0)]
                        ));
                    }
                    let mut y = parts(start_day)?.0;
                    #[allow(clippy::cast_precision_loss, reason = "minutes of a calendar day")]
                    while !valid_day(y, m, d) || (day_of(y, m, d) as f64) < start_day {
                        y += 1;
                    }
                    day_of(y, m, d)
                }
            };
            #[allow(clippy::cast_precision_loss, reason = "minutes of a calendar day")]
            let day = day as f64;
            #[allow(clippy::cast_precision_loss, reason = "minutes of a calendar day")]
            let same_day =
                stamp.filter(|&(y, m, d, _)| valid_day(y, m, d) && day_of(y, m, d) as f64 == day);
            #[allow(clippy::cast_precision_loss, reason = "hhmm < 6000")]
            let t = day + same_day.and_then(|x| x.3).map_or(dsh * 60.0, |h| h as f64);
            occ.push(Occ {
                file: fname,
                saved: jn(get(Some(fl), "saved"), "saved")?,
                active: same(get(Some(fl), "active"), sname),
                sheet: sname,
                scroll: of(get(Some(sh), "scroll"), "scroll")?,
                data_date: t,
                day,
                stats,
            });
        }
    }
    let mut days: Vec<f64> = Vec::new();
    let mut by_day: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, o) in occ.iter().enumerate() {
        let k = ns(o.day);
        if !by_day.contains_key(&k) {
            days.push(o.day);
        }
        by_day.entry(k).or_default().push(i);
    }
    let mut di: Vec<usize> = (0..days.len()).collect();
    js_sort(&mut di, |a, b| days[a] - days[b]);
    let txt = |v: Option<&Value>| {
        v.and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| "a file name is not a text".to_string())
    };
    let mut cutoffs = Vec::new();
    for d in di {
        let day = days[d];
        let mut l = by_day.get(&ns(day)).cloned().unwrap_or_default();
        let mut cmp_err = None;
        js_sort(&mut l, |a, b| {
            let x = occ[a].saved - occ[b].saved;
            if x != 0.0 && !x.is_nan() {
                return x;
            }
            match (txt(occ[a].file), txt(occ[b].file)) {
                (Ok(p), Ok(q)) => {
                    if lt16(&p, &q) {
                        -1.0
                    } else {
                        1.0
                    }
                }
                (Err(e), _) | (_, Err(e)) => {
                    cmp_err = Some(e);
                    1.0
                }
            }
        });
        if let Some(e) = cmp_err {
            return Err(e);
        }
        let act: Vec<usize> = l.iter().copied().filter(|&i| occ[i].active).collect();
        let kept = *(if act.is_empty() { &l } else { &act })
            .last()
            .ok_or("empty day")?;
        let k = &occ[kept];
        let data_date = l.iter().fold(f64::NEG_INFINITY, |a, &i| {
            solvarium_fields::js::max(a, occ[i].data_date)
        });
        let mut states: Vec<State> = Vec::new();
        for &i in &l {
            let o = &occ[i];
            let fp = get(Some(o.stats), "fingerprint");
            let at = match states.iter().position(|x| same(x.0.as_ref(), fp)) {
                Some(p) => p,
                None => {
                    states.push((
                        fp.cloned(),
                        get(Some(o.stats), "tasks").cloned(),
                        Vec::new(),
                        o.saved,
                    ));
                    states.len() - 1
                }
            };
            if let Some(st) = states.get_mut(at) {
                st.2.push(o.file.cloned().unwrap_or(Value::Null));
                st.3 = solvarium_fields::js::max(st.3, o.saved);
            }
        }
        let state_json = |st: &State, label: Option<String>| {
            let mut m = Map::new();
            put(&mut m, "fingerprint", st.0.as_ref());
            put(&mut m, "tasks", st.1.as_ref());
            m.insert("files".into(), Value::Array(st.2.clone()));
            m.insert("saved".into(), num(st.3));
            if let Some(lb) = label {
                m.insert("label".into(), lb.into());
            }
            Value::Object(m)
        };
        let mo = parts(day)?.1;
        let mon = MONTHS[usize::try_from(mo - 1).unwrap_or(0)];
        let label = format!(
            "{}-{}{}",
            iso(day, 10)?.chars().skip(8).collect::<String>(),
            mon[..1].to_ascii_uppercase(),
            &mon[1..]
        );
        let kfp = get(Some(k.stats), "fingerprint");
        let mut dr: Vec<usize> = (0..states.len())
            .filter(|&i| !same(states[i].0.as_ref(), kfp))
            .collect();
        js_sort(&mut dr, |a, b| states[a].3 - states[b].3);
        let drafts: Vec<Value> = dr
            .iter()
            .enumerate()
            .map(|(n, &i)| {
                let c = u32::try_from(97 + n)
                    .ok()
                    .and_then(char::from_u32)
                    .unwrap_or('?');
                state_json(&states[i], Some(format!("{label} {c}")))
            })
            .collect();
        let expected = start_day + dsh * 60.0 + k.scroll.unwrap_or(0.0) * MIN_DAY;
        let diff = k
            .scroll
            .map(|_| round((day + dsh * 60.0 - expected) / MIN_DAY));
        let mut held: Vec<Value> = Vec::new();
        let mut seen = HashSet::new();
        for &i in &l {
            if seen.insert(key(occ[i].file)) {
                held.push(occ[i].file.cloned().unwrap_or(Value::Null));
            }
        }
        let mut m = Map::new();
        m.insert("key".into(), num(data_date));
        m.insert("dataDate".into(), num(data_date));
        put(&mut m, "sheet", k.sheet);
        m.insert("scroll".into(), k.scroll.map_or(Value::Null, num));
        m.insert("check".into(), json!({ "expected": num(expected), "diffDays": diff.map_or(Value::Null, num), "mark": diff.is_some_and(|x| x.abs() > 1.0) }));
        for f2 in ["tasks", "done", "finish"] {
            put(&mut m, f2, get(Some(k.stats), f2));
        }
        m.insert(
            "files".into(),
            act.iter()
                .map(|&i| occ[i].file.cloned().unwrap_or(Value::Null))
                .collect(),
        );
        m.insert("held".into(), Value::Array(held));
        put(&mut m, "kept", k.file);
        m.insert(
            "states".into(),
            states.iter().map(|st| state_json(st, None)).collect(),
        );
        m.insert("drafts".into(), Value::Array(drafts));
        m.insert("label".into(), label.into());
        cutoffs.push(Value::Object(m));
    }
    let edge = |c: Option<&Value>| c.and_then(|c| c.get("key")).cloned().unwrap_or(Value::Null);
    Ok(json!({
        "current": edge(cutoffs.last()), "baseline": edge(cutoffs.first()),
        "cutoffs": cutoffs, "fragments": frag.into_iter().map(|x| Value::Object(x.1)).collect::<Vec<_>>(), "filesRead": files.len(),
    }))
}

/// One content state of a cut-off: fingerprint, tasks, files, saved
type State = (Option<Value>, Option<Value>, Vec<Value>, f64);

/// `a < b` of two JS strings (UTF-16 code unit order).
pub(crate) fn lt16(a: &str, b: &str) -> bool {
    a.encode_utf16().lt(b.encode_utf16())
}

/// `exportSheetName(dataDate)` -> 'DSV-Sch. 2026-02-14'.
pub fn export_sheet_name(data_date: f64) -> Result<String, String> {
    Ok(format!("DSV-Sch. {}", iso(data_date, 10)?))
}

/// `finishTrend(cutoffs)` -> `{ points, peak, slipToBase }`.
pub fn finish_trend(cutoffs: &[Value]) -> Out {
    let mut points = Vec::new();
    let mut peak: Option<usize> = None;
    let mut fin = Vec::new();
    for c in cutoffs {
        let mut m = Map::new();
        for k in ["dataDate", "finish", "done"] {
            put(&mut m, k, get(Some(c), k));
        }
        let x = jn(get(Some(c), "finish"), "finish")?;
        if peak.is_none_or(|p| x > fin[p]) {
            peak = Some(fin.len());
        }
        fin.push(x);
        points.push(Value::Object(m));
    }
    let slip = match (fin.first(), fin.last()) {
        (Some(a), Some(b)) => b - a,
        _ => 0.0,
    };
    let peak = peak
        .and_then(|p| points.get(p).cloned())
        .unwrap_or(Value::Null);
    Ok(json!({ "points": points, "peak": peak, "slipToBase": num(slip) }))
}

/// `pairKey(a, b)` = norm(a) + ' => ' + norm(b).
pub fn pair_key(a: Option<&Value>, b: Option<&Value>) -> Result<String, String> {
    Ok(format!("{} => {}", norm(a)?, norm(b)?))
}

fn bigrams(t: Option<&Value>) -> Result<Vec<(String, f64)>, String> {
    let n = norm(t)?;
    // replace(/[^a-z0-9]+/g, ' ')
    let mut x = String::new();
    let mut gap = false;
    for c in n.chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            if gap {
                x.push(' ');
            }
            gap = false;
            x.push(c);
        } else {
            gap = true;
        }
    }
    if gap {
        x.push(' ');
    }
    let b = x.as_bytes();
    let mut out: Vec<(String, f64)> = Vec::new();
    let mut at: HashMap<&[u8], usize> = HashMap::new();
    for i in 0..b.len().saturating_sub(1) {
        let g = &b[i..i + 2];
        match at.get(g) {
            Some(&k) => out[k].1 += 1.0,
            None => {
                at.insert(g, out.len());
                out.push((String::from_utf8_lossy(g).into_owned(), 1.0));
            }
        }
    }
    Ok(out)
}

/// `similarity(a, b)`: the Dice coefficient of character bigrams of the lowered alphanumeric text (0..1).
pub fn similarity(a: Option<&Value>, b: Option<&Value>) -> Result<f64, String> {
    let (x, y) = (bigrams(a)?, bigrams(b)?);
    let xm: HashMap<&str, f64> = x.iter().map(|(g, v)| (g.as_str(), *v)).collect();
    let nx = x.iter().fold(0.0, |a, (_, v)| a + v);
    let (mut ny, mut both) = (0.0, 0.0);
    for (g, v) in &y {
        ny += v;
        both += solvarium_fields::js::min(*v, xm.get(g.as_str()).copied().unwrap_or(0.0));
    }
    Ok(if nx + ny != 0.0 {
        (2.0 * both) / (nx + ny)
    } else {
        1.0
    })
}

/// One pair of `matchSheets`.
pub(crate) struct Pair {
    pub a: usize,
    pub b: usize,
    pub how: &'static str,
    pub score: f64,
    pub neighbours: u8,
}

/// Pairs sorted by b, added b indices, removed a indices
type Matched = (Vec<Pair>, Vec<usize>, Vec<usize>);

/// `matchSheets(a, b, { decisions, threshold = 0.85, floor = 0.5 })` -> (pairs sorted by b, added, removed).
pub(crate) fn match_sheets(a: &[Value], b: &[Value], o: Option<&Value>) -> Result<Matched, String> {
    let dec = match get(o, "decisions") {
        None => None,
        d => Some(obj(d, "decisions")?),
    };
    let opt = |k: &str, d: f64| match get(o, k) {
        None => Ok(d),
        v => f(v, k),
    };
    let (threshold, floor) = (opt("threshold", 0.85)?, opt("floor", 0.5)?);
    fn text(r: &Value) -> Option<&Value> {
        get(Some(r), "text")
    }
    let aa: Vec<String> = a.iter().map(|r| norm(text(r))).collect::<Result<_, _>>()?;
    let bb: Vec<String> = b.iter().map(|r| norm(text(r))).collect::<Result<_, _>>()?;
    let (n, m) = (aa.len(), bb.len());
    if (n + 1) * (m + 1) > 25_000_000 {
        return Err("more than 25,000,000 match cells".into());
    }
    let w = m + 1;
    let mut l = vec![0i32; (n + 1) * w];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            l[i * w + j] = if aa[i] == bb[j] {
                l[(i + 1) * w + j + 1] + 1
            } else {
                l[(i + 1) * w + j].max(l[i * w + j + 1])
            };
        }
    }
    let mut pairs = Vec::new();
    let (mut ma, mut mb) = (vec![-1i64; n], vec![-1i64; m]);
    let mut gaps = Vec::new();
    let (mut i, mut j, mut gi, mut gj) = (0, 0, 0, 0);
    while i < n && j < m {
        if aa[i] == bb[j] {
            if i > gi || j > gj {
                gaps.push((gi, i, gj, j));
            }
            pairs.push(Pair {
                a: i,
                b: j,
                how: "text",
                score: 1.0,
                neighbours: 0,
            });
            ma[i] = j as i64;
            mb[j] = i as i64;
            i += 1;
            j += 1;
            gi = i;
            gj = j;
        } else if l[(i + 1) * w + j] >= l[i * w + j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    if n > gi || m > gj {
        gaps.push((gi, n, gj, m));
    }
    for (i0, i1, j0, j1) in gaps {
        let mut cand: Vec<(usize, usize, f64, Option<&str>)> = Vec::new();
        for (x, ax) in a.iter().enumerate().take(i1).skip(i0) {
            for (y, by) in b.iter().enumerate().take(j1).skip(j0) {
                let k = pair_key(text(ax), text(by))?;
                let dv = dec.and_then(|d| d.get(&k));
                let ds = dv.and_then(Value::as_str);
                if ds == Some("different") {
                    continue;
                }
                let sc = similarity(text(ax), text(by))?;
                if sc >= threshold || ds == Some("same") || sc >= floor {
                    cand.push((x, y, sc, ds));
                }
            }
        }
        let mut ci: Vec<usize> = (0..cand.len()).collect();
        #[allow(clippy::cast_precision_loss, reason = "indices")]
        js_sort(&mut ci, |p, q| {
            let (p, q) = (&cand[p], &cand[q]);
            let d = q.2 - p.2;
            if d != 0.0 && !d.is_nan() {
                return d;
            }
            let d = p.0 as f64 - q.0 as f64;
            if d != 0.0 { d } else { p.1 as f64 - q.1 as f64 }
        });
        for c in ci.into_iter().map(|k| cand[k]) {
            if ma[c.0] >= 0 || mb[c.1] >= 0 {
                continue;
            }
            ma[c.0] = c.1 as i64;
            mb[c.1] = c.0 as i64;
            let how = if c.2 >= threshold {
                "renamed"
            } else if c.3 == Some("same") {
                "confirmed"
            } else {
                "waiting"
            };
            pairs.push(Pair {
                a: c.0,
                b: c.1,
                how,
                score: round(c.2 * 100.0) / 100.0,
                neighbours: 0,
            });
        }
    }
    for p in &mut pairs {
        let mut nb = 0;
        if p.a > 0 && p.b > 0 && ma[p.a - 1] == (p.b - 1) as i64 {
            nb += 1;
        }
        if p.a + 1 < n && p.b + 1 < m && ma[p.a + 1] == (p.b + 1) as i64 {
            nb += 1;
        }
        p.neighbours = nb;
    }
    pairs.sort_by_key(|p| p.b);
    let added = (0..m).filter(|&y| mb[y] < 0).collect();
    let removed = (0..n).filter(|&x| ma[x] < 0).collect();
    Ok((pairs, added, removed))
}

fn match_sheets_json(a: &[Value], b: &[Value], o: Option<&Value>) -> Out {
    let (pairs, added, removed) = match_sheets(a, b, o)?;
    let pairs: Vec<Value> = pairs
        .iter()
        .map(|p| json!({ "a": p.a, "b": p.b, "how": p.how, "score": num(p.score), "neighbours": p.neighbours }))
        .collect();
    Ok(json!({ "pairs": pairs, "added": added, "removed": removed }))
}

fn id_of(k: u64) -> String {
    format!("DP-{k:04}")
}

/// `chainIds(sheets, decisions = {})` -> `{ ids, how, next }`.
pub fn chain_ids(sheets: &[Value], decisions: Option<&Value>) -> Out {
    let mut next = 1u64;
    let (mut ids, mut how): (Vec<Vec<String>>, Vec<Vec<&str>>) = (Vec::new(), Vec::new());
    let opts = json!({ "decisions": decisions.cloned().unwrap_or_else(|| json!({})) });
    for (si, rows) in sheets.iter().enumerate() {
        let rows = list(Some(rows), "sheet")?;
        if si == 0 {
            ids.push(
                rows.iter()
                    .map(|_| {
                        next += 1;
                        id_of(next - 1)
                    })
                    .collect(),
            );
            how.push(rows.iter().map(|_| "new").collect());
            continue;
        }
        let prev = list(sheets.get(si - 1), "sheet")?;
        let (pairs, _, _) = match_sheets(prev, rows, Some(&opts))?;
        let mut id: Vec<Option<String>> = vec![None; rows.len()];
        let mut hw = vec!["new"; rows.len()];
        for p in pairs {
            id[p.b] = ids.get(si - 1).and_then(|v| v.get(p.a)).cloned();
            hw[p.b] = p.how;
        }
        ids.push(
            id.into_iter()
                .map(|x| {
                    x.unwrap_or_else(|| {
                        next += 1;
                        id_of(next - 1)
                    })
                })
                .collect(),
        );
        how.push(hw);
    }
    Ok(json!({ "ids": ids, "how": how, "next": next }))
}

fn slip_of(h: Option<f64>) -> &'static str {
    match h {
        None => "none",
        Some(h) if h <= 0.0 => "none",
        Some(h) if h <= 24.0 => "amber",
        Some(_) => "red",
    }
}

/// `revDiff({ left, right, leftIds, rightIds, base, baseIds, waiting })` -> `{ rows, counts, traps }`; `waiting` is a list (the JS Set).
pub fn rev_diff(o: Option<&Value>) -> Out {
    let left = list(get(o, "left"), "left")?;
    let right = list(get(o, "right"), "right")?;
    let left_ids = list(get(o, "leftIds"), "leftIds")?;
    let right_ids = list(get(o, "rightIds"), "rightIds")?;
    let base = get(o, "base").and_then(Value::as_array);
    let base_ids = get(o, "baseIds").filter(|v| !v.is_null());
    let waiting: HashSet<String> = match get(o, "waiting") {
        None => HashSet::new(),
        v => list(v, "waiting")?.iter().map(|x| key(Some(x))).collect(),
    };
    let mut li = HashMap::new();
    for (i, id) in left_ids.iter().enumerate() {
        li.insert(key(Some(id)), i);
    }
    let mut bi = HashMap::new();
    if let Some(b) = base_ids {
        for (i, id) in list(Some(b), "baseIds")?.iter().enumerate() {
            bi.insert(key(Some(id)), i);
        }
    }
    let fin = |r: &Value| jn(get(Some(r), "finish"), "finish");
    let mut rows: Vec<(Value, Option<usize>)> = Vec::new();
    let (mut same_n, mut renamed_n, mut waiting_n, mut added, mut removed, mut moved, mut progress) =
        (0, 0, 0, 0, 0, 0, 0);
    let mut seen = HashSet::new();
    for (y, id) in right_ids.iter().enumerate() {
        let k = key(Some(id));
        let r = right.get(y);
        let x = li.get(&k).copied();
        let l = x.and_then(|x| left.get(x));
        let b = bi
            .get(&k)
            .and_then(|&i| base.and_then(|b| b.get(i)))
            .filter(|v| solvarium_fields::js::truthy(Some(v)));
        let rf = match r {
            Some(r) => fin(r)?,
            None => return Err("a right id has no row".into()),
        };
        let d_base = match b {
            Some(b) => Some((rf - fin(b)?) / 60.0),
            None => None,
        };
        let mut m = Map::new();
        m.insert("id".into(), id.clone());
        let Some(l) = l.filter(|v| solvarium_fields::js::truthy(Some(v))) else {
            added += 1;
            m.insert("group".into(), "added".into());
            m.insert("left".into(), Value::Null);
            put(&mut m, "right", r);
            m.insert("dPrevH".into(), Value::Null);
            m.insert("dBaseH".into(), d_base.map_or(Value::Null, num));
            m.insert("slip".into(), "none".into());
            rows.push((Value::Object(m), None));
            continue;
        };
        seen.insert(k.clone());
        let d_prev = (rf - fin(l)?) / 60.0;
        let renamed = norm(get(Some(l), "text"))? != norm(get(r, "text"))?;
        let wt = waiting.contains(&k);
        if renamed {
            renamed_n += 1;
            if wt {
                waiting_n += 1;
            }
        } else {
            same_n += 1;
        }
        if d_prev != 0.0 {
            moved += 1;
        }
        if !same(get(Some(l), "progress"), get(r, "progress")) {
            progress += 1;
        }
        m.insert(
            "group".into(),
            (if renamed {
                "renamed"
            } else if d_prev != 0.0 {
                "moved"
            } else {
                "same"
            })
            .into(),
        );
        m.insert("waiting".into(), wt.into());
        m.insert("left".into(), l.clone());
        put(&mut m, "right", r);
        m.insert("dPrevH".into(), num(d_prev));
        m.insert("dBaseH".into(), d_base.map_or(Value::Null, num));
        m.insert("slip".into(), slip_of(Some(d_prev)).into());
        rows.push((Value::Object(m), x));
    }
    for (x, id) in left_ids.iter().enumerate() {
        if seen.contains(&key(Some(id))) {
            continue;
        }
        removed += 1;
        let mut m = Map::new();
        m.insert("id".into(), id.clone());
        m.insert("group".into(), "removed".into());
        put(&mut m, "left", left.get(x));
        m.insert("right".into(), Value::Null);
        for k in ["dPrevH", "dBaseH"] {
            m.insert(k.into(), Value::Null);
        }
        m.insert("slip".into(), "none".into());
        rows.push((Value::Object(m), Some(x)));
    }
    let mut last_left = HashMap::new();
    for (i, r) in left.iter().enumerate() {
        last_left.insert(norm(get(Some(r), "text"))?, i);
    }
    let mut traps = Vec::new();
    for (row, x) in &rows {
        let truthy = |k| row.get(k).filter(|v| solvarium_fields::js::truthy(Some(v)));
        let (Some(_), Some(r)) = (truthy("left"), truthy("right")) else {
            continue;
        };
        let Some(&t) = last_left.get(&norm(get(Some(r), "text"))?) else {
            continue;
        };
        if Some(t) == *x {
            continue;
        }
        let tv = &left[t];
        traps.push(json!({ "id": row["id"], "right": r, "textOnly": tv, "falseH": num((fin(r)? - fin(tv)?) / 60.0), "idH": row["dPrevH"] }));
    }
    let counts = json!({ "same": same_n, "renamed": renamed_n, "waiting": waiting_n, "added": added, "removed": removed, "moved": moved, "progress": progress });
    Ok(
        json!({ "rows": rows.into_iter().map(|x| x.0).collect::<Vec<_>>(), "counts": counts, "traps": traps }),
    )
}

/// `pickBaseline(cutoffs, stored = null)` -> `{ baseline, stored, name }`.
pub fn pick_baseline(cutoffs: &[Value], stored: Option<&Value>) -> Out {
    let stored = stored.cloned().unwrap_or(Value::Null);
    let is_obj = matches!(stored, Value::Object(_) | Value::Array(_));
    let k = if is_obj {
        stored.get("key").cloned()
    } else {
        Some(stored.clone())
    };
    let hit = if k.as_ref().is_some_and(|v| !v.is_null()) {
        cutoffs
            .iter()
            .find(|c| same(get(Some(c), "key"), k.as_ref()))
    } else {
        None
    };
    if let Some(h) = hit {
        let mut m = Map::new();
        m.insert("baseline".into(), h.clone());
        m.insert("stored".into(), stored.clone());
        if is_obj {
            put(&mut m, "name", stored.get("name"));
        } else {
            m.insert("name".into(), Value::Null);
        }
        return Ok(Value::Object(m));
    }
    let mut oldest: Option<&Value> = None;
    for c in cutoffs {
        let ck = jn(get(Some(c), "key"), "key")?;
        if oldest.is_none_or(|a| ck < jn(get(Some(a), "key"), "key").unwrap_or(f64::NAN)) {
            oldest = Some(c);
        }
    }
    let mut m = Map::new();
    m.insert("baseline".into(), oldest.cloned().unwrap_or(Value::Null));
    match oldest {
        Some(o) => put(&mut m, "stored", get(Some(o), "key")),
        None => {
            m.insert("stored".into(), Value::Null);
        }
    }
    m.insert("name".into(), Value::Null);
    Ok(Value::Object(m))
}

/// `dsvRevisions.js` by name.
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let a0 = arg(a, 0);
    Some(match name {
        "parseSheetName" => parse_sheet_name(a0),
        "fileStamp" => file_stamp_json(a0),
        "fnv" => s(a0).map(|t| fnv(&t).into()),
        "sheetStats" => list(a0, "rows").and_then(|r| sheet_stats(r, f(arg(a, 1), "dataDate")?)),
        "readCutoffs" => read_cutoffs(a0),
        "exportSheetName" => f(a0, "dataDate")
            .and_then(export_sheet_name)
            .map(Value::from),
        "finishTrend" => list(a0, "cutoffs").and_then(|c| finish_trend(c)),
        "pairKey" => pair_key(a0, arg(a, 1)).map(Value::from),
        "similarity" => similarity(a0, arg(a, 1)).map(num),
        "matchSheets" => {
            list(a0, "a").and_then(|x| match_sheets_json(x, list(arg(a, 1), "b")?, arg(a, 2)))
        }
        "chainIds" => list(a0, "sheets").and_then(|x| chain_ids(x, arg(a, 1))),
        "revDiff" => rev_diff(a0),
        "pickBaseline" => list(a0, "cutoffs").and_then(|c| pick_baseline(c, arg(a, 1))),
        _ => return None,
    })
}
