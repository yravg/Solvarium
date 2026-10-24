//! Weather windows and downtime, ported from `app/src/analysis/xlg/weather.js` (`weatherDowntime`; RS-XLG.25, F155). The JS file
//! header is the contract: workable days per operation limit, the vessel-row carry, the moved finish, refusals and their texts.
//! Values are read the way JS reads them (`crate::js`): `>` on the series and limits is the JS relational comparison.

use std::collections::HashMap;

use serde_json::{Value, json};

use crate::js::{g, gt, jstr, key, n, nullish, strict_eq};

const MAX_LOST: f64 = 3650.0;

/// `Number.isInteger(v)`
fn int(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
        .filter(|x| x.is_finite() && x.fract() == 0.0)
}

/// `lim(v, what)`: null / undefined is no limit, else a finite number >= 0
fn lim<'a>(v: Option<&'a Value>, what: &str) -> Result<Option<&'a Value>, String> {
    if nullish(v) {
        return Ok(None);
    }
    match v.and_then(Value::as_f64) {
        Some(x) if x.is_finite() && x >= 0.0 => Ok(v),
        _ => Err(format!("{what} must be a number >= 0")),
    }
}

struct Row<'a> {
    id: Option<&'a Value>,
    vessel: Value,
    op: Value,
    start: f64,
    end: f64,
    workable: f64,
    start2: f64,
    end2: f64,
    lost: f64,
    delay: f64,
}

/// `weatherDowntime(input)` on the JS input object: `{ acts, vessels, finish, finish2, delta, lost }`.
///
/// # Errors
/// The JS refusal text: a limit that is not a number >= 0, a series day that is not an integer, an act with non-integer days or
/// end < start, more than 3,650 lost days on one act.
pub fn weather_downtime(input: &Value) -> Result<Value, String> {
    let list = |k: &str| {
        g(input, k)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    let (acts, limits, series) = (list("acts"), list("limits"), list("series"));
    let mut lims: HashMap<String, (Option<&Value>, Option<&Value>)> = HashMap::new();
    for l in &limits {
        let op = jstr(g(l, "op"));
        let hs = lim(g(l, "hs"), &format!("limit {op} hs"))?;
        let wind = lim(g(l, "wind"), &format!("limit {op} wind"))?;
        lims.insert(key(g(l, "op")), (hs, wind));
    }
    let mut days: HashMap<i64, &Value> = HashMap::new();
    for s in &series {
        let d = int(g(s, "day")).ok_or("series day must be an integer")?;
        days.insert(d as i64, s);
    }
    let ok = |op: &Value, d: f64| -> bool {
        let (Some(l), Some(s)) = (lims.get(&key(Some(op))), days.get(&(d as i64))) else {
            return true;
        };
        let over =
            |sv: Option<&Value>, lv: Option<&Value>| !nullish(lv) && !nullish(sv) && gt(sv, lv);
        !over(g(s, "hs"), l.0) && !over(g(s, "wind"), l.1)
    };
    let mut rows = Vec::with_capacity(acts.len());
    for a in &acts {
        let (s, e) = (int(g(a, "start")), int(g(a, "end")));
        let (Some(start), Some(end)) = (s, e) else {
            return Err(format!(
                "act {}: start / end must be integer days, end >= start",
                jstr(g(a, "id"))
            ));
        };
        if end < start {
            return Err(format!(
                "act {}: start / end must be integer days, end >= start",
                jstr(g(a, "id"))
            ));
        }
        let or_null = |k: &str| {
            g(a, k)
                .filter(|v| !v.is_null())
                .cloned()
                .unwrap_or(Value::Null)
        };
        rows.push(Row {
            id: g(a, "id"),
            vessel: or_null("vessel"),
            op: or_null("op"),
            start,
            end,
            workable: 0.0,
            start2: start,
            end2: end,
            lost: 0.0,
            delay: 0.0,
        });
    }
    let mut order: Vec<usize> = (0..rows.len()).collect();
    order.sort_by(|&x, &y| rows[x].start.total_cmp(&rows[y].start).then(x.cmp(&y)));
    let mut carry: HashMap<String, f64> = HashMap::new();
    for i in order {
        let a = &mut rows[i];
        let mut d = a.start;
        while d < a.end {
            if ok(&a.op, d) {
                a.workable += 1.0;
            }
            d += 1.0;
        }
        let vk = (!a.vessel.is_null()).then(|| key(Some(&a.vessel)));
        a.start2 = a.start
            + vk.as_ref()
                .and_then(|k| carry.get(k))
                .copied()
                .unwrap_or(0.0);
        let (mut d, mut need) = (a.start2, a.end - a.start);
        while need > 0.0 {
            if ok(&a.op, d) {
                need -= 1.0;
            } else {
                a.lost += 1.0;
                if a.lost > MAX_LOST {
                    return Err(format!("act {}: more than 3,650 lost days", jstr(a.id)));
                }
            }
            d += 1.0;
        }
        a.end2 = d;
        a.delay = a.end2 - a.end;
        if let Some(k) = vk {
            let c = carry.entry(k).or_insert(0.0);
            *c = c.max(a.delay);
        }
    }
    let mut vessels: Vec<(Value, f64, f64)> = Vec::new();
    for a in rows.iter().filter(|a| !a.vessel.is_null()) {
        let at = vessels
            .iter()
            .position(|v| strict_eq(Some(&v.0), Some(&a.vessel)));
        let v = match at {
            Some(k) => &mut vessels[k],
            None => {
                vessels.push((a.vessel.clone(), 0.0, 0.0));
                let last = vessels.len() - 1;
                &mut vessels[last]
            }
        };
        v.1 += a.lost;
        v.2 = v.2.max(a.delay);
    }
    let finish = rows.iter().fold(0.0, |m: f64, a| m.max(a.end));
    let finish2 = rows.iter().fold(0.0, |m: f64, a| m.max(a.end2));
    let lost: f64 = rows.iter().map(|a| a.lost).sum();
    let out: Vec<Value> = rows
        .iter()
        .map(|a| {
            json!({ "id": a.id.cloned().unwrap_or(Value::Null), "vessel": a.vessel, "op": a.op, "start": n(a.start), "end": n(a.end),
                "workable": n(a.workable), "start2": n(a.start2), "end2": n(a.end2), "lost": n(a.lost), "delay": n(a.delay) })
        })
        .collect();
    Ok(json!({
        "acts": out,
        "vessels": vessels.into_iter().map(|(id, l, d)| json!({ "id": id, "lost": n(l), "delay": n(d) })).collect::<Vec<_>>(),
        "finish": n(finish), "finish2": n(finish2), "delta": n(finish2 - finish), "lost": n(lost),
    }))
}
