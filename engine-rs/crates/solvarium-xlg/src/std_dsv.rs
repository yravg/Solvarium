//! Report standard, DSV profile (RS-XLG.18): `app/src/analysis/xlg/stdDsv.js` (`diveLog`, `satStatus`, `spoolProgress`,
//! `simopsConflicts`, `dsvKpis`). Clock times 'hh:mm' on the report day that starts at the cut-off, minutes as integers,
//! weights in work days to 0.1. Same JSON in and out; golden-tested against the JS (`golden/xlg-std.json`).

use serde_json::{Map, Value, json};

use crate::std_core::{
    arr, class_hours, clock, day_no, f, js_str, num, or_val, or0, put, round, same, truthy,
};

/// `diveLog(dives, { dayStart = '06:00', surdMin = 62, minIntervalMin = 600 })`: dive rows, per diver totals and surface
/// intervals, day totals; a dive whose times do not run L/S <= R/B <= L/B <= R/S is listed in `errors`
pub fn dive_log(dives: &Value, opts: Option<&Value>) -> Value {
    let o = |k: &str| opts.and_then(|x| x.get(k));
    let d0 = match o("dayStart") {
        None => 360.0,
        v => clock(v).unwrap_or(0.0),
    };
    let surd_min = o("surdMin").map_or(62.0, |v| f(Some(v)));
    let min_interval = o("minIntervalMin").map_or(600.0, |v| f(Some(v)));
    let off = |t: Option<&Value>| clock(t).map_or(f64::NAN, |c| (c - d0 + 1440.0) % 1440.0);
    let (mut errors, mut rows) = (vec![], vec![]);
    for d in arr(Some(dives)) {
        let [ls, rb, lb, rs] = ["ls", "rb", "lb", "rs"].map(|k| off(d.get(k)));
        if [ls, rb, lb, rs].iter().any(|x| x.is_nan()) || !(ls <= rb && rb <= lb && lb <= rs) {
            errors.push(d.get("no").cloned().unwrap_or(Value::Null));
            continue;
        }
        let surd = if d.get("table").and_then(Value::as_str) == Some("SurD-O2") {
            surd_min
        } else {
            0.0
        };
        rows.push((d, ls, rs, lb - rb, rs - ls, surd));
    }
    // per diver: key, dives, in water, SurD, standby, interval, last R/S
    type Diver = (Option<Value>, f64, f64, f64, f64, Option<f64>, Option<f64>);
    let mut per: Vec<Diver> = vec![];
    fn slot(per: &mut Vec<Diver>, k: Option<&Value>) -> usize {
        per.iter()
            .position(|p| same(p.0.as_ref(), k))
            .unwrap_or_else(|| {
                per.push((k.cloned(), 0.0, 0.0, 0.0, 0.0, None, None));
                per.len() - 1
            })
    }
    let mut order: Vec<usize> = (0..rows.len()).collect();
    order.sort_by(|a, b| {
        rows[*a]
            .1
            .partial_cmp(&rows[*b].1)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    for i in order {
        let (d, ls, rs, _, in_water, surd) = rows[i];
        let k = slot(&mut per, d.get("diver"));
        let p = &mut per[k];
        if let Some(last) = p.6 {
            p.5 = Some(p.5.map_or(ls - last, |x| x.min(ls - last)));
        }
        p.1 += 1.0;
        p.2 += in_water;
        p.3 += surd;
        p.6 = Some(rs);
        let s = slot(&mut per, d.get("standby"));
        per[s].4 += 1.0;
    }
    per.sort_by_key(|p| js_str(p.0.as_ref()));
    let per_diver: Vec<Value> = per
        .iter()
        .map(|(k, dv, iw, sd, sb, iv, _)| {
            let mut m = Map::new();
            put(&mut m, "diver", k.as_ref());
            for (key, v) in [
                ("dives", dv),
                ("inWater", iw),
                ("surd", sd),
                ("standby", sb),
            ] {
                m.insert(key.into(), num(*v));
            }
            m.insert("interval".into(), iv.map_or(Value::Null, num));
            m.insert(
                "intervalOk".into(),
                json!(iv.is_none_or(|x| x >= min_interval)),
            );
            Value::Object(m)
        })
        .collect();
    let sum = |i: usize| {
        rows.iter().fold(0.0, |a, r| {
            a + [r.3, r.4, r.5].get(i).copied().unwrap_or(0.0)
        })
    };
    let max_depth = rows.iter().fold(0.0, |a: f64, r| {
        let d = f(r.0.get("depth"));
        if d.is_nan() || a.is_nan() {
            f64::NAN
        } else {
            a.max(d)
        }
    });
    let out_rows: Vec<Value> = rows
        .iter()
        .map(|(d, ls, rs, bottom, in_water, surd)| {
            let mut m = Map::new();
            for k in ["no", "diver", "standby", "depth", "table"] {
                put(&mut m, k, d.get(k));
            }
            m.insert("task".into(), or_val(d.get("task"), json!("")));
            for (k, v) in [
                ("ls", ls),
                ("rs", rs),
                ("bottom", bottom),
                ("inWater", in_water),
                ("surd", surd),
            ] {
                m.insert(k.into(), num(*v));
            }
            Value::Object(m)
        })
        .collect();
    json!({ "dives": out_rows, "perDiver": per_diver, "errors": errors, "totals": { "dives": rows.len(), "maxDepth": num(max_depth),
        "bottom": num(sum(0)), "inWater": num(sum(1)), "inWaterH": num(round(sum(1) / 6.0) / 10.0),
        "surdRuns": rows.iter().filter(|r| r.5 != 0.0).count(), "surd": num(sum(2)) } })
}

/// `satStatus({ date, bellRuns, teams, rov = 0, maxDays = 28 })`: bell runs today / to date, days in saturation, decompression day
///
/// # Errors
/// `not a date: ...` from a team's storage or decompression day.
pub fn sat_status(i: &Value) -> Result<Value, String> {
    let date = i.get("date");
    let ds = date.and_then(Value::as_str);
    let days = |a: Option<&Value>, b: Option<&Value>| -> Result<f64, String> {
        #[allow(clippy::cast_precision_loss, reason = "day counts")]
        Ok((day_no(b)? - day_no(a)?) as f64)
    };
    let runs = arr(i.get("bellRuns"));
    let on = |b: &&Value| same(b.get("date"), date);
    let le = |b: &&Value| matches!((b.get("date").and_then(Value::as_str), ds), (Some(x), Some(y)) if x <= y);
    let run_min = |b: &Value| {
        (clock(b.get("lockOn")).unwrap_or(0.0) - clock(b.get("lockOff")).unwrap_or(0.0) + 1440.0)
            % 1440.0
    };
    let max_days = i.get("maxDays").map_or(28.0, |v| f(Some(v)));
    let mut teams = vec![];
    for t in arr(i.get("teams")) {
        let decomp = truthy(t.get("decompFrom"));
        let in_sat = if decomp {
            days(t.get("storedOn"), t.get("decompFrom"))?
        } else {
            days(t.get("storedOn"), date)?
        };
        let mut m = Map::new();
        put(&mut m, "team", t.get("team"));
        put(&mut m, "size", t.get("size"));
        m.insert("days".into(), num(in_sat));
        m.insert("warn".into(), json!(in_sat >= max_days));
        let dc = if decomp {
            let mut d = Map::new();
            d.insert("day".into(), num(days(t.get("decompFrom"), date)? + 1.0));
            put(&mut d, "of", t.get("decompDays"));
            Value::Object(d)
        } else {
            Value::Null
        };
        m.insert("decomp".into(), dc);
        teams.push(Value::Object(m));
    }
    Ok(
        json!({ "bellToday": runs.iter().filter(on).count(), "bellToDate": runs.iter().filter(le).count(),
        "bellMinToday": num(runs.iter().filter(on).fold(0.0, |a, b| a + run_min(b))), "rov": i.get("rov").cloned().unwrap_or(json!(0)),
        "maxDays": num(max_days), "teams": teams }),
    )
}

/// `GASKET[cls] === gasket`
fn gasket_ok(cls: Option<&Value>, gasket: Option<&Value>) -> bool {
    let want = match cls.and_then(Value::as_str) {
        Some("900#") => Some("R70"),
        Some("1500#") => Some("R71"),
        _ => None,
    };
    match (want, gasket) {
        (Some(w), Some(Value::String(g))) => w == g,
        (None, None) => true,
        _ => false,
    }
}

/// `spoolProgress(lines)`: per sealine and total spools, weight (work days), earned and %; the gasket checked against the class
pub fn spool_progress(lines: &Value) -> Value {
    let keys = ["new", "installed", "removal", "removed"];
    type Spool = (Map<String, Value>, [f64; 4], f64, f64, f64);
    let rows: Vec<Spool> = arr(Some(lines))
        .iter()
        .map(|l| {
            let w = round(f(l.get("weight")) * 10.0);
            let earned = ((w * f(l.get("pct")) + 50.0) / 100.0).floor();
            let punch = or0(l.get("punch"));
            let mut m = Map::new();
            for k in [
                "sl",
                "new",
                "installed",
                "removal",
                "removed",
                "cls",
                "gasket",
                "pct",
            ] {
                put(&mut m, k, l.get(k));
            }
            m.insert(
                "gasketOk".into(),
                json!(gasket_ok(l.get("cls"), l.get("gasket"))),
            );
            m.insert("weight".into(), num(w / 10.0));
            m.insert("earned".into(), num(earned / 10.0));
            m.insert("punch".into(), num(punch));
            m.insert("today".into(), or_val(l.get("today"), json!("")));
            (m, keys.map(|k| f(l.get(k))), w / 10.0, earned / 10.0, punch)
        })
        .collect();
    let s = |i: usize| {
        rows.iter()
            .fold(0.0, |a, r| a + r.1.get(i).copied().unwrap_or(0.0))
    };
    let w = round(rows.iter().fold(0.0, |a, r| a + r.2) * 10.0);
    let e = round(rows.iter().fold(0.0, |a, r| a + r.3) * 10.0);
    let pct = if w != 0.0 && !w.is_nan() {
        ((e * 1000.0 * 2.0 + w) / (2.0 * w)).floor() / 10.0
    } else {
        0.0
    };
    json!({ "rows": rows.iter().map(|r| Value::Object(r.0.clone())).collect::<Vec<_>>(), "total": { "new": num(s(0)),
        "installed": num(s(1)), "removal": num(s(2)), "removed": num(s(3)), "weight": num(w / 10.0), "earned": num(e / 10.0),
        "pct": num(pct), "punch": num(rows.iter().fold(0.0, |a, r| a + r.4)) } })
}

/// `simopsConflicts(dives, others, rules)`: dives in a zone while a unit the zone's rule excludes works there
pub fn simops_conflicts(dives: &Value, others: &Value, rules: &Value) -> Value {
    let mut out = vec![];
    for d in arr(Some(dives)) {
        let Some(rule) = arr(Some(rules))
            .iter()
            .find(|r| same(r.get("zone"), d.get("zone")))
        else {
            continue;
        };
        for o in arr(Some(others)) {
            if same(o.get("zone"), d.get("zone"))
                && arr(rule.get("excludes"))
                    .iter()
                    .any(|u| same(Some(u), o.get("unit")))
                && f(o.get("from")) < f(d.get("to"))
                && f(d.get("from")) < f(o.get("to"))
            {
                let mut m = Map::new();
                put(&mut m, "dive", d.get("no"));
                put(&mut m, "unit", o.get("unit"));
                put(&mut m, "zone", d.get("zone"));
                put(&mut m, "rule", rule.get("rule"));
                out.push(Value::Object(m));
            }
        }
    }
    json!(out)
}

/// `dsvKpis({ log, dives, divesBefore = 0, spools, forecast = null })`: the KPI card, from the functions the blocks use
///
/// # Errors
/// `bad time ...` from a malformed log row.
pub fn dsv_kpis(i: &Value) -> Result<Value, String> {
    let dl = dive_log(i.get("dives").unwrap_or(&Value::Null), None);
    let sp = spool_progress(i.get("spools").unwrap_or(&Value::Null));
    let log = arr(i.get("log"));
    let (t, s) = (&dl["totals"], &sp["total"]);
    let before = i.get("divesBefore").map_or(0.0, |v| f(Some(v)));
    Ok(
        json!({ "divesToday": t["dives"], "divesToDate": num(before + f(t.get("dives"))), "inWaterH": t["inWaterH"],
        "maxDepth": t["maxDepth"], "installed": s["installed"], "new": s["new"], "removed": s["removed"], "removal": s["removal"],
        "pct": s["pct"], "forecast": i.get("forecast").cloned().unwrap_or(Value::Null), "op": num(class_hours(log, "OP")?),
        "wx": num(class_hours(log, "WX")?), "punch": s["punch"] }),
    )
}
