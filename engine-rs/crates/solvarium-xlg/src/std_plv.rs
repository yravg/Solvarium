//! Report standard, PLV profile (RS-XLG.18): `app/src/analysis/xlg/stdPlv.js` (`production`, `lineQuantity`, `balanceDays`,
//! `specialOps`, `anchorPattern`, `bdTotals`, `plvKpis`, `heronPrints`). Lengths as integer metres or decimetres (joint length
//! 12.2 m = 122 dm), rates half up. Same JSON in and out; golden-tested against the JS (`golden/xlg-std.json`).

use serde_json::{Map, Value, json};

use crate::std_core::{
    CLASSES, DOWNTIME_CLASSES, arr, at_moment, class_minutes, code_parts, f, h2, iso_of, js_str,
    num, op_minutes, or_val, put, round, row_min, same, truthy,
};
use crate::std_hlv::rdiv;

/// decimetres to metres, half up
fn m10(dm: f64) -> f64 {
    rdiv(dm, 10.0)
}

fn joint_dm(opts: Option<&Value>) -> f64 {
    opts.and_then(|o| o.get("jointDm"))
        .map_or(122.0, |v| f(Some(v)))
}

/// `production({ line, laidBefore, shifts, log }, { jointDm = 122 })`: per shift and day joints, metres, KP from / to,
/// productive hours from the OP.LAY rows inside the shift, joints per hour
///
/// # Errors
/// `bad time ...` from a malformed OP.LAY row.
pub fn production(i: &Value, opts: Option<&Value>) -> Result<Value, String> {
    let jd = joint_dm(opts);
    let line = i.get("line");
    let log: Vec<Value> = arr(i.get("log"))
        .iter()
        .filter(|r| !truthy(r.get("line")) || same(r.get("line"), line))
        .cloned()
        .collect();
    let mut laid = f(i.get("laidBefore"));
    let keys = ["joints", "fjc", "ndt", "accepted", "repairs"];
    let mut rows: Vec<Map<String, Value>> = vec![];
    let mut sums = [0.0; 5];
    let mut min_total = 0.0;
    for s in arr(i.get("shifts")) {
        let (a, b) = match s.get("shift").and_then(Value::as_str) {
            Some("06-18") => (0.0, 720.0),
            Some("18-06") => (720.0, 1440.0),
            _ => (0.0, 1440.0),
        };
        let min = op_minutes(&log, "OP.LAY", Some(&json!({ "fromMin": a, "toMin": b })))?;
        let joints = f(s.get("joints"));
        let from = m10(laid * jd);
        laid += joints;
        let prod_h = round(min / 6.0) / 10.0;
        let mut m = Map::new();
        put(&mut m, "line", line);
        put(&mut m, "shift", s.get("shift"));
        m.insert("metres".into(), num(joints * jd / 10.0));
        m.insert("kpFrom".into(), num(from / 1000.0));
        m.insert("kpTo".into(), num(m10(laid * jd) / 1000.0));
        m.insert("prodH".into(), num(prod_h));
        m.insert(
            "jph".into(),
            num(if min != 0.0 {
                rdiv(joints * 600.0, min) / 10.0
            } else {
                0.0
            }),
        );
        for (k, acc) in keys.iter().zip(sums.iter_mut()) {
            put(&mut m, k, s.get(*k));
            *acc += f(s.get(*k));
        }
        min_total += round(prod_h * 60.0);
        rows.push(m);
    }
    let joints = sums[0];
    let edge = |r: Option<&Map<String, Value>>, k: &str| {
        r.and_then(|r| r.get(k)).cloned().unwrap_or(Value::Null)
    };
    let mut day = Map::new();
    day.insert("metres".into(), num(joints * jd / 10.0));
    day.insert("kpFrom".into(), edge(rows.first(), "kpFrom"));
    day.insert("kpTo".into(), edge(rows.last(), "kpTo"));
    day.insert("prodH".into(), num(round(min_total / 6.0) / 10.0));
    day.insert(
        "jph".into(),
        num(if min_total != 0.0 {
            rdiv(joints * 600.0, min_total) / 10.0
        } else {
            0.0
        }),
    );
    for (k, v) in keys.iter().zip(sums) {
        day.insert((*k).into(), num(v));
    }
    Ok(json!({ "rows": rows, "day": day }))
}

/// `repairRate(repairs, welded)`: % to 0.1
fn repair_rate(repairs: f64, welded: f64) -> f64 {
    if welded != 0.0 && !welded.is_nan() {
        rdiv(repairs * 1000.0, welded) / 10.0
    } else {
        0.0
    }
}

/// `lineQuantity(versions, laid)`: per line the latest version (with its change note), km, laid, balance, repair rate, lay days
/// and joints per lay day; totals
pub fn line_quantity(versions: &Value, laid: Option<&Value>) -> Value {
    let jd = 122.0;
    let mut latest: Vec<(Option<Value>, &Value, Vec<Value>)> = vec![];
    for v in arr(Some(versions)) {
        let joints = v.get("joints").cloned().unwrap_or(Value::Null);
        match latest
            .iter_mut()
            .find(|e| same(e.0.as_ref(), v.get("line")))
        {
            Some(e) => {
                e.1 = v;
                e.2.push(joints);
            }
            None => latest.push((v.get("line").cloned(), v, vec![joints])),
        }
    }
    let zero = json!({ "joints": 0, "repairs": 0, "layMin": 0 });
    let mut t = [0.0; 4]; // joints, laid, balance, repairs
    let rows: Vec<Value> = latest
        .iter()
        .map(|(line, v, history)| {
            let l = laid
                .and_then(|x| x.get(js_str(line.as_ref())))
                .filter(|x| truthy(Some(x)))
                .unwrap_or(&zero);
            let (joints, lj, lr, lm) = (
                f(v.get("joints")),
                f(l.get("joints")),
                f(l.get("repairs")),
                f(l.get("layMin")),
            );
            for (acc, x) in t.iter_mut().zip([joints, lj, joints - lj, lr]) {
                *acc += x;
            }
            let mut m = Map::new();
            put(&mut m, "line", line.as_ref());
            put(&mut m, "size", v.get("size"));
            put(&mut m, "joints", v.get("joints"));
            m.insert("versions".into(), json!(history));
            m.insert("note".into(), or_val(v.get("note"), json!("")));
            m.insert("km".into(), num(m10(joints * jd) / 1000.0));
            put(&mut m, "laid", l.get("joints"));
            m.insert("laidKm".into(), num(m10(lj * jd) / 1000.0));
            m.insert("balance".into(), num(joints - lj));
            put(&mut m, "repairs", l.get("repairs"));
            m.insert(
                "rate".into(),
                if truthy(l.get("joints")) {
                    num(repair_rate(lr, lj))
                } else {
                    Value::Null
                },
            );
            m.insert("layDays".into(), num(round(lm / 144.0) / 10.0));
            m.insert(
                "perDay".into(),
                if truthy(l.get("layMin")) {
                    num(rdiv(lj * 1440.0, lm))
                } else {
                    Value::Null
                },
            );
            Value::Object(m)
        })
        .collect();
    let [joints, laid_j, balance, repairs] = t;
    json!({ "rows": rows, "total": { "joints": num(joints), "km": num(m10(joints * jd) / 1000.0), "laid": num(laid_j),
        "laidKm": num(m10(laid_j * jd) / 1000.0), "balance": num(balance), "repairs": num(repairs), "rate": num(repair_rate(repairs, laid_j)),
        "laidPct": num(if joints != 0.0 { rdiv(laid_j * 100.0, joints) } else { 0.0 }) } })
}

/// `balanceDays(balance, avg7, cutoff)`: days to go at the 7-day average and the forecast day
pub fn balance_days(balance: f64, avg7: f64, cutoff: Option<&Value>) -> Value {
    if avg7.is_nan() || avg7 <= 0.0 {
        return json!({ "days": null, "forecast": null });
    }
    let t = at_moment(cutoff).unwrap_or(0.0) + round(balance / avg7 * 1440.0);
    #[allow(clippy::cast_possible_truncation, reason = "whole days")]
    let day = (t / 1440.0).floor() as i64;
    json!({ "days": num(round(balance / avg7 * 10.0) / 10.0), "forecast": iso_of(day) })
}

const SPECIAL_TYPES: [&str; 5] = ["start-up", "A&R", "crossing", "lay-down", "riser"];

/// `specialOps(ops)`: each op with its type checked and the A&R hours (abandon to recover)
pub fn special_ops(ops: &Value) -> Value {
    json!(
        arr(Some(ops))
            .iter()
            .map(|o| {
                let mut m = o.as_object().cloned().unwrap_or_default();
                let ty = o.get("type").and_then(Value::as_str);
                m.insert(
                    "known".into(),
                    json!(ty.is_some_and(|t| SPECIAL_TYPES.contains(&t))),
                );
                let (a, r) = (at_moment(o.get("abandon")), at_moment(o.get("recover")));
                let hours = match (ty, a, r) {
                    (Some("A&R"), Some(a), Some(r)) => num(round((r - a) / 6.0) / 10.0),
                    _ => Value::Null,
                };
                m.insert("hours".into(), hours);
                Value::Object(m)
            })
            .collect::<Vec<_>>()
    )
}

/// `anchorPattern(anchors, log)`: the anchors with their runs read from the `OP.ANCH.<anchor>` rows (party = the AHT)
///
/// # Errors
/// `bad time ...` from a malformed OP.ANCH row.
pub fn anchor_pattern(anchors: &Value, log: &Value) -> Result<Value, String> {
    let mut runs: Vec<(String, Value)> = vec![];
    for r in arr(Some(log)) {
        let Some((cls, op, sub)) = code_parts(r.get("code")) else {
            continue;
        };
        if cls != "OP" || op != "ANCH" {
            continue;
        }
        let mut m = Map::new();
        m.insert("anchor".into(), json!(sub));
        m.insert("by".into(), or_val(r.get("party"), json!("")));
        put(&mut m, "at", r.get("from"));
        m.insert("min".into(), num(row_min(r)?));
        runs.push((sub, Value::Object(m)));
    }
    Ok(json!(
        arr(Some(anchors))
            .iter()
            .map(|a| {
                let mine: Vec<Value> = runs
                    .iter()
                    .filter(|(s, _)| a.get("id").and_then(Value::as_str) == Some(s))
                    .map(|x| x.1.clone())
                    .collect();
                let mut m = a.as_object().cloned().unwrap_or_default();
                m.insert(
                    "status".into(),
                    json!(if mine.is_empty() {
                        "deployed"
                    } else {
                        "re-run"
                    }),
                );
                m.insert("runs".into(), json!(mine));
                Value::Object(m)
            })
            .collect::<Vec<_>>()
    ))
}

const BD_SUBCODES: [&str; 8] = ["ANCH", "TENS", "AR", "CONV", "WELD", "NDT", "FJC", "REP"];

/// `bdTotals(log)`: breakdown hours per PLB sub-code under the class BD, total, unknown sub-codes
///
/// # Errors
/// `bad time ...` from a malformed BD row.
pub fn bd_totals(log: &Value) -> Result<Value, String> {
    let (mut min, mut total, mut unknown): (Vec<(String, f64)>, f64, Vec<Value>) =
        (vec![], 0.0, vec![]);
    for r in arr(Some(log)) {
        let Some((cls, op, _)) = code_parts(r.get("code")) else {
            continue;
        };
        if cls != "BD" {
            continue;
        }
        let m = row_min(r)?;
        total += m;
        if !BD_SUBCODES.contains(&op.as_str()) {
            unknown.push(r.get("code").cloned().unwrap_or(Value::Null));
        }
        match min.iter_mut().find(|e| e.0 == op) {
            Some(e) => e.1 += m,
            None => min.push((op, m)),
        }
    }
    let by: Map<String, Value> = min.into_iter().map(|(k, v)| (k, num(h2(v)))).collect();
    Ok(json!({ "bySub": by, "total": num(h2(total)), "unknown": unknown }))
}

/// `plvKpis({ versions, laid, log, calendarH, dayJoints })`: joints per lay day per line, peak, km per lay day, repair rate,
/// downtime and weather %
///
/// # Errors
/// `bad time ...` from a malformed log row.
pub fn plv_kpis(i: &Value) -> Result<Value, String> {
    let q = line_quantity(i.get("versions").unwrap_or(&Value::Null), i.get("laid"));
    let (min, _, _) = class_minutes(arr(i.get("log")))?;
    let hours = |c: &str| {
        CLASSES
            .iter()
            .position(|(k, _)| *k == c)
            .and_then(|x| min.get(x))
            .map_or(0.0, |m| h2(*m))
    };
    let down = DOWNTIME_CLASSES
        .iter()
        .fold(0.0, |a, c| a + round(hours(c) * 60.0));
    let lay_min = i
        .get("laid")
        .and_then(Value::as_object)
        .map_or(0.0, |o| o.values().fold(0.0, |a, l| a + f(l.get("layMin"))));
    let cal = f(i.get("calendarH")) * 60.0;
    let dj = arr(i.get("dayJoints"));
    let peak = if dj.is_empty() {
        Value::Null
    } else {
        num(dj.iter().fold(f64::NEG_INFINITY, |a, x| {
            if a.is_nan() { a } else { a.max(f(Some(x))) }
        }))
    };
    let t = &q["total"];
    let laid_km = f(t.get("laidKm"));
    Ok(
        json!({ "perDay": arr(q.get("rows")).iter().map(|r| r.get("perDay").cloned().unwrap_or(Value::Null)).collect::<Vec<_>>(),
        "peak": peak, "kmPerLayDay": if lay_min != 0.0 { num(round(laid_km * 1440.0 / lay_min * 1000.0) / 1000.0) } else { Value::Null },
        "rate": t["rate"], "downtimePct": num(rdiv(down * 1000.0, cal) / 10.0),
        "weatherPct": num(rdiv(round(hours("WX") * 60.0) * 1000.0, cal) / 10.0), "joints": t["laid"], "km": t["laidKm"] }),
    )
}

/// `heronPrints(log)`: one record, two prints: the Operator layout (class name, hours) and the coded table (Code > WPK > SubCode)
///
/// # Errors
/// `bad time ...` from a malformed coded row.
pub fn heron_prints(log: &Value) -> Result<Value, String> {
    let mut coded: Vec<(Value, String, String, String, f64)> = vec![];
    let mut op = [0.0; 6];
    let mut seen = [false; 6];
    for r in arr(Some(log)) {
        let Some((cls, wpk, sub)) = code_parts(r.get("code")) else {
            continue;
        };
        let k = r.get("code").cloned().unwrap_or(Value::Null);
        let m = row_min(r)?;
        match coded.iter_mut().find(|e| same(Some(&e.0), Some(&k))) {
            Some(e) => {
                e.4 += m;
                (e.1, e.2, e.3) = (cls.clone(), wpk, sub);
            }
            None => coded.push((k, cls.clone(), wpk, sub, m)),
        }
        if let Some(x) = CLASSES.iter().position(|(c, _)| *c == cls) {
            op[x] += m;
            seen[x] = true;
        }
    }
    let operator: Vec<Value> = CLASSES
        .iter()
        .zip(op)
        .zip(seen)
        .filter(|(_, s)| *s)
        .map(|(((_, name), m), _)| json!({ "cls": name, "hours": num(h2(m)) }))
        .collect();
    coded.sort_by(|a, b| format!("{}{}{}", a.1, a.2, a.3).cmp(&format!("{}{}{}", b.1, b.2, b.3)));
    let sum_op = op.iter().fold(0.0, |a, b| a + b);
    let sum_coded = coded.iter().fold(0.0, |a, c| a + c.4);
    Ok(json!({ "operator": operator,
        "coded": coded.iter().map(|(_, c, w, s, m)| json!({ "code": c, "wpk": w, "sub": s, "hours": num(h2(*m)) })).collect::<Vec<_>>(),
        "same": sum_op == sum_coded, "total": num(h2(sum_op)) }))
}
