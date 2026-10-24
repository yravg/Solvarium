//! Vessel utilisation and SIMOPS windows, ported from `app/src/analysis/xlg/vesselUse.js` (`vesselUtilisation`, `simopsWindows`;
//! RS-XLG.25, F156 / F157). The JS file header is the contract: the day states over the `vesselTracks` output, the periods, the
//! rounding and the window joining. Refused where the JS would count into a key of its own: a day state other than work / transit / idle.

use serde_json::{Value, json};

use crate::js::{g, jstr, math_round, n};

const STATES: [&str; 4] = ["work", "transit", "standby", "idle"];

fn r1(x: f64) -> f64 {
    math_round(x * 10.0) / 10.0
}

fn int(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
        .filter(|x| x.is_finite() && x.fract() == 0.0)
}

/// `use(n, days)`: the four counts, days and the shares in %
fn use_of(c: [f64; 4], days: f64) -> serde_json::Map<String, Value> {
    let mut o = serde_json::Map::new();
    for (s, x) in STATES.iter().zip(c) {
        o.insert((*s).into(), n(x));
    }
    o.insert("days".into(), n(days));
    let pct: serde_json::Map<String, Value> = STATES
        .iter()
        .zip(c)
        .map(|(s, x)| {
            (
                (*s).to_string(),
                n(if days != 0.0 {
                    r1((100.0 * x) / days)
                } else {
                    0.0
                }),
            )
        })
        .collect();
    o.insert("pct".into(), Value::Object(pct));
    o
}

/// `vesselUtilisation(input)` on the JS input object `{ tracks, period, rates }`.
///
/// # Errors
/// The JS refusal text (period not an integer >= 1, a rate that is not a number), or a day state the port does not know.
pub fn vessel_utilisation(input: &Value) -> Result<Value, String> {
    let period = match g(input, "period") {
        None => 7.0,
        v => int(v)
            .filter(|p| *p >= 1.0)
            .ok_or("period must be an integer >= 1")?,
    };
    let vs = g(input, "tracks")
        .and_then(|t| g(t, "vessels"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let days_of = |v: &Value| {
        g(v, "days")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    let n_days = vs.iter().map(|v| days_of(v).len()).max().unwrap_or(0);
    let d0 = vs
        .iter()
        .map(days_of)
        .find(|d| !d.is_empty())
        .and_then(|d| d.first().and_then(|x| g(x, "day")).and_then(Value::as_f64))
        .unwrap_or(0.0);
    let nd = n_days as f64;
    let mut periods: Vec<(f64, f64)> = Vec::new();
    let mut k = 0.0;
    while k < nd {
        periods.push((d0 + k, d0 + nd.min(k + period) - 1.0));
        k += period;
    }
    let mut vessels = Vec::with_capacity(vs.len());
    for v in &vs {
        let rate = match g(input, "rates").and_then(|r| g(r, &jstr(g(v, "id")))) {
            None | Some(Value::Null) => 0.0,
            Some(x) => x
                .as_f64()
                .filter(|f| f.is_finite())
                .ok_or_else(|| format!("rate of {} must be a number", jstr(g(v, "id"))))?,
        };
        let days = days_of(v);
        let st = |x: &Value| {
            g(x, "state")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        };
        let first = days.iter().position(|x| st(x) == "work");
        let last = days.iter().rposition(|x| st(x) == "work");
        let mut states = Vec::with_capacity(days.len());
        for (i, x) in days.iter().enumerate() {
            let s = st(x);
            let k = match s.as_str() {
                "work" => 0,
                "transit" => 1,
                "idle" => match (first, last) {
                    (Some(f), Some(l)) if i > f && i < l => 2,
                    _ => 3,
                },
                other => return Err(format!("day state {other} is not work / transit / idle")),
            };
            states.push(k);
        }
        let count = |lo: usize, hi: usize| {
            let mut c = [0.0; 4];
            for &k in states.iter().take(hi).skip(lo) {
                c[k] += 1.0;
            }
            c
        };
        let ps: Vec<Value> = periods
            .iter()
            .map(|(from, to)| {
                let (lo, hi) = ((from - d0) as usize, (to - d0 + 1.0) as usize);
                let c = count(lo, hi);
                Value::Object(use_of(c, c.iter().sum()))
            })
            .collect();
        let c = count(0, days.len());
        let mut t = use_of(c, days.len() as f64);
        let on_hire = c[0] + c[1] + c[2];
        t.insert("onHire".into(), n(on_hire));
        t.insert(
            "workPct".into(),
            n(if on_hire != 0.0 {
                r1((100.0 * c[0]) / on_hire)
            } else {
                0.0
            }),
        );
        t.insert("cost".into(), n(on_hire * rate));
        vessels.push(json!({ "id": g(v, "id").cloned().unwrap_or(Value::Null), "periods": ps, "total": Value::Object(t) }));
    }
    Ok(json!({
        "periods": periods.iter().map(|(f, t)| json!({ "from": n(*f), "to": n(*t) })).collect::<Vec<_>>(),
        "vessels": vessels,
    }))
}

/// `simopsWindows(simops)` on the JS list of `tracks.simops` platform-days.
///
/// # Errors
/// The JS refusal text: a day that is not an integer.
pub fn simops_windows(simops: &Value) -> Result<Value, String> {
    struct Win {
        platform: Value,
        from: f64,
        to: f64,
        days: f64,
        kind: Value,
        vessels: Value,
        standby: Value,
    }
    let join = |v: Option<&Value>| {
        v.and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .map(|x| jstr(Some(x)))
                    .collect::<Vec<_>>()
                    .join("+")
            })
            .unwrap_or_default()
    };
    let mut wins: Vec<Win> = Vec::new();
    let mut open: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for s in simops.as_array().map_or(&[][..], Vec::as_slice) {
        let day = int(g(s, "day")).ok_or("simops day must be an integer")?;
        let key = [
            jstr(g(s, "platform")),
            jstr(g(s, "kind")),
            join(g(s, "vessels")),
            join(g(s, "standby")),
        ]
        .join("|");
        if let Some(w) = open
            .get(&key)
            .and_then(|&i| wins.get_mut(i))
            .filter(|w| w.to == day - 1.0)
        {
            w.to = day;
            w.days += 1.0;
            continue;
        }
        let cp = |k: &str| g(s, k).cloned().unwrap_or(Value::Null);
        open.insert(key, wins.len());
        wins.push(Win {
            platform: cp("platform"),
            from: day,
            to: day,
            days: 1.0,
            kind: cp("kind"),
            vessels: cp("vessels"),
            standby: cp("standby"),
        });
    }
    let mut idx: Vec<usize> = (0..wins.len()).collect();
    idx.sort_by(|&a, &b| wins[a].from.total_cmp(&wins[b].from).then(a.cmp(&b)));
    Ok(Value::Array(
        idx.iter()
            .enumerate()
            .map(|(i, &k)| {
                let w = &wins[k];
                json!({ "id": format!("S{:02}", i + 1), "platform": w.platform, "from": n(w.from), "to": n(w.to), "days": n(w.days),
                    "kind": w.kind, "vessels": w.vessels, "standby": w.standby })
            })
            .collect(),
    ))
}
