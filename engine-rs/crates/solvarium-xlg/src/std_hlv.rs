//! Report standard, HLV profile (RS-XLG.19): `app/src/analysis/xlg/stdHlv.js` (`liftRegister`, `setStatus`, `pileRegister`,
//! `hookup`, `weightedWbs` on the default `HLV_TEMPLATE`, `limitWindows`, `goAt`, `downtimeFlags`, `hlvKpis`). Integer arithmetic
//! (tonnes, hundredths of DAF, weights in 1/10,000), half up. Same JSON in and out; golden-tested (`golden/xlg-std.json`).

use serde_json::{Map, Value, json};

use crate::std_core::{
    DOWNTIME_CLASSES, arr, at_moment, class_hours, code_parts, f, h2, num, or0, put, refuse, round,
    row_min, truthy,
};

/// a / b rounded half up, both non-negative integers
pub(crate) fn rdiv(a: f64, b: f64) -> f64 {
    ((2.0 * a + b) / (2.0 * b)).floor()
}

/// `liftRegister(lifts, { flagAt = 90, from, to })`: hook load = (dry + rigging) x DAF x (1 + contingency), utilisation at radius
/// (0.1 %), flag above flagAt, blocked without the MWS certificate; totals of the lifts set in [from, to)
pub fn lift_register(lifts: &Value, opts: Option<&Value>) -> Value {
    let o = |k: &str| opts.and_then(|x| x.get(k));
    let flag_at = o("flagAt").map_or(90.0, |v| f(Some(v)));
    let rows: Vec<Map<String, Value>> = arr(Some(lifts))
        .iter()
        .map(|l| {
            let g = |k: &str| f(l.get(k));
            let hook = rdiv(
                (g("dry") + g("rig")) * round(g("daf") * 100.0) * (100.0 + g("cont")),
                10000.0,
            );
            let util = rdiv(hook * 1000.0, g("cap")) / 10.0;
            let mut m = Map::new();
            for k in [
                "id", "item", "dry", "rig", "daf", "cont", "hook", "radius", "cap", "status",
            ] {
                put(&mut m, k, l.get(k));
            }
            m.insert("hookLoad".into(), num(hook));
            m.insert("util".into(), num(util));
            m.insert("flag".into(), json!(util > flag_at));
            for k in ["set", "coa"] {
                m.insert(
                    k.into(),
                    if truthy(l.get(k)) {
                        l.get(k).cloned().unwrap_or(Value::Null)
                    } else {
                        Value::Null
                    },
                );
            }
            let set = l.get("status").and_then(Value::as_str) == Some("set");
            m.insert("blocked".into(), json!(!set && !truthy(l.get("coa"))));
            m
        })
        .collect();
    let (from, to) = (at_moment(o("from")), at_moment(o("to")).unwrap_or(0.0));
    let day: Vec<&Map<String, Value>> = rows
        .iter()
        .filter(|r| {
            let t = at_moment(r.get("set")).unwrap_or(0.0);
            r.get("status").and_then(Value::as_str) == Some("set")
                && truthy(r.get("set"))
                && from.is_some_and(|fr| t >= fr && t < to)
        })
        .collect();
    let sum = |k: &str| day.iter().fold(0.0, |a, r| a + f(r.get(k)));
    json!({ "rows": rows, "today": { "lifts": day.len(), "dry": num(sum("dry")), "hook": num(sum("hookLoad")) } })
}

/// `setStatus(lift, status)`: 'ready' and 'set' need the MWS certificate of approval
pub fn set_status(lift: &Value, status: &Value) -> Value {
    if matches!(status.as_str(), Some("ready" | "set")) && !truthy(lift.get("coa")) {
        return refuse("MWS certificate of approval required");
    }
    let mut l = lift.as_object().cloned().unwrap_or_default();
    l.insert("status".into(), status.clone());
    json!({ "ok": true, "lift": l })
}

const PILE_STEPS: [&str; 6] = ["upend", "stab", "drive", "restrike", "grip", "grout"];

/// `pileRegister(piles)`: C (done) / P (in progress) / L (later) counts per step, driven, refusals
pub fn pile_register(piles: &Value) -> Value {
    let piles = arr(Some(piles));
    let mut steps = Map::new();
    let mut driven = 0.0;
    for s in PILE_STEPS {
        let mut c: Vec<(String, f64)> = ["C", "P", "L"]
            .iter()
            .map(|k| ((*k).to_owned(), 0.0))
            .collect();
        for p in piles {
            let v = p.get("steps").and_then(|x| x.get(s));
            let k = if truthy(v) {
                crate::std_core::js_str(v)
            } else {
                "L".into()
            };
            match c.iter_mut().find(|(x, _)| *x == k) {
                Some(e) => e.1 += 1.0,
                None => c.push((k, f64::NAN)),
            }
        }
        if s == "drive" {
            driven = c.first().map_or(0.0, |e| e.1);
        }
        steps.insert(
            s.into(),
            Value::Object(c.into_iter().map(|(k, v)| (k, num(v))).collect()),
        );
    }
    let refusals: Vec<Value> = piles
        .iter()
        .filter(|p| truthy(p.get("refusal")))
        .map(|p| p.get("id").cloned().unwrap_or(Value::Null))
        .collect();
    json!({ "piles": piles.len(), "steps": steps, "driven": num(driven), "refusals": refusals })
}

/// one `hookup` row: steps done of applicable (0.1 %), open items = items not through every per-item step
fn hookup_row(r: &Value) -> Map<String, Value> {
    let per = ["fitup", "weld", "visual", "ndt", "paint"].map(|k| f(r.get(k)));
    let other = arr(r.get("other"));
    let items = f(r.get("items"));
    let done = per.iter().fold(0.0, |a, b| a + b) + f(other.first());
    let appl = items * 5.0 + f(other.get(1));
    let min = per.iter().fold(f64::INFINITY, |a, b| {
        if a.is_nan() || b.is_nan() {
            f64::NAN
        } else {
            a.min(*b)
        }
    });
    let mut m = Map::new();
    put(&mut m, "platform", r.get("platform"));
    put(&mut m, "items", r.get("items"));
    m.insert("done".into(), num(done));
    m.insert("applicable".into(), num(appl));
    m.insert("pct".into(), num(rdiv(done * 1000.0, appl) / 10.0));
    m.insert("openItems".into(), num(items - min));
    put(&mut m, "target", r.get("target"));
    m
}

/// `hookup(rows)`: per platform done, applicable, % and open items
pub fn hookup(rows: &Value) -> Value {
    json!(arr(Some(rows)).iter().map(hookup_row).collect::<Vec<_>>())
}

/// `HLV_TEMPLATE` jacket steps in 1/10,000 of the project (4 platforms = 1.0)
const JACKET: [(&str, f64); 10] = [
    ("positioning", 90.0),
    ("presurvey", 70.0),
    ("seafastening", 70.0),
    ("launch", 90.0),
    ("upend", 70.0),
    ("pile", 110.0),
    ("piles", 8.0),
    ("levelling", 140.0),
    ("grouting", 380.0),
    ("other", 150.0),
];
const PLATFORM: f64 = 2500.0;

/// `weightedWbs(platforms)` on the default template: per platform and project earned weight and %
pub fn weighted_wbs(platforms: &Value) -> Value {
    let j = |s: &str| JACKET.iter().find(|(k, _)| *k == s).map_or(0.0, |e| e.1);
    let rows: Vec<(Map<String, Value>, f64, f64, f64)> = arr(Some(platforms))
        .iter()
        .map(|p| {
            let steps = arr(p.get("jacket"))
                .iter()
                .fold(0.0, |a, s| a + j(s.as_str().unwrap_or("")));
            let jacket = steps + f64::min(or0(p.get("piles")), j("piles")) * j("pile");
            let topside = round(or0(p.get("topside")) * 10000.0);
            let mut m = Map::new();
            put(&mut m, "id", p.get("id"));
            m.insert("jacket".into(), num(jacket / 10000.0));
            m.insert("topside".into(), num(topside / 10000.0));
            m.insert(
                "pct".into(),
                num(rdiv((jacket + topside) * 1000.0, PLATFORM) / 10.0),
            );
            (m, jacket / 10000.0, topside / 10000.0, jacket + topside)
        })
        .collect();
    let earned = rows.iter().fold(0.0, |a, r| a + r.3);
    #[allow(clippy::cast_precision_loss, reason = "a few platforms")]
    let whole = PLATFORM * rows.len() as f64;
    json!({ "rows": rows.iter().map(|r| Value::Object(r.0.clone())).collect::<Vec<_>>(),
        "jacket": num(rows.iter().fold(0.0, |a, r| a + round(r.1 * 10000.0)) / 10000.0),
        "topside": num(rows.iter().fold(0.0, |a, r| a + round(r.2 * 10000.0)) / 10000.0),
        "pct": num(if whole != 0.0 { rdiv(earned * 1000.0, whole) / 10.0 } else { 0.0 }) })
}

/// `limitWindows(forecast, limit)`: the windows [from, to] where every forecast step is inside the operation's limits
pub fn limit_windows(forecast: &Value, limit: &Value) -> Value {
    let fc = arr(Some(forecast));
    let lc = limit.get("curr").filter(|v| !v.is_null());
    let inside = |x: &Value| {
        f(x.get("hs")) <= f(limit.get("hs"))
            && f(x.get("wind")) <= f(limit.get("wind"))
            && (lc.is_none()
                || x.get("curr").is_none_or(Value::is_null)
                || f(x.get("curr")) <= f(lc))
    };
    let (mut out, mut open): (Vec<Value>, Option<Value>) = (vec![], None);
    for (i, x) in fc.iter().enumerate() {
        let at = x.get("at").cloned().unwrap_or(Value::Null);
        if inside(x) {
            if open.is_none() {
                open = Some(at.clone());
            }
        } else if let Some(o) = open.take() {
            out.push(json!([o, at]));
        }
        if i + 1 == fc.len()
            && let Some(o) = &open
        {
            out.push(json!([o, at]));
        }
    }
    json!(out)
}

/// `goAt(windows, at)`: is `at` inside one of the windows
pub fn go_at(windows: &Value, at: Option<&Value>) -> bool {
    let t = at_moment(at).unwrap_or(0.0);
    arr(Some(windows)).iter().any(|w| {
        let w = arr(Some(w));
        t >= at_moment(w.first()).unwrap_or(0.0) && t < at_moment(w.get(1)).unwrap_or(0.0)
    })
}

/// `downtimeFlags(log)`: downtime h (WX, SBO, SBC, BD), weather h and %, critical / non-critical, weather agreed / not agreed
///
/// # Errors
/// `bad time ...` from a malformed downtime row.
pub fn downtime_flags(log: &Value) -> Result<Value, String> {
    let (mut total, mut weather, mut critical, mut non, mut agreed, mut not) =
        (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for r in arr(Some(log)) {
        let Some((cls, _, _)) = code_parts(r.get("code")) else {
            continue;
        };
        if !DOWNTIME_CLASSES.contains(&cls.as_str()) {
            continue;
        }
        let m = row_min(r)?;
        total += m;
        if truthy(r.get("critical")) {
            critical += m;
        } else {
            non += m;
        }
        if cls == "WX" {
            weather += m;
            match r.get("weather").and_then(Value::as_str) {
                Some("agreed") => agreed += m,
                Some("not agreed") => not += m,
                _ => {}
            }
        }
    }
    Ok(
        json!({ "total": num(h2(total)), "weather": num(h2(weather)),
        "weatherPct": num(if total != 0.0 { rdiv(weather * 1000.0, total) / 10.0 } else { 0.0 }),
        "critical": num(h2(critical)), "nonCritical": num(h2(non)), "agreed": num(h2(agreed)), "notAgreed": num(h2(not)) }),
    )
}

/// `hlvKpis({ lifts, piles, hookupRows, platforms, log, day, campaign })`: the KPI card of the DPR
///
/// # Errors
/// `bad time ...` from a malformed log row.
pub fn hlv_kpis(i: &Value) -> Result<Value, String> {
    let nul = Value::Null;
    let g = |k: &str| i.get(k).unwrap_or(&nul);
    let lr = lift_register(g("lifts"), i.get("day"));
    let pr = pile_register(g("piles"));
    let mut next: Vec<&Value> = arr(lr.get("rows"))
        .iter()
        .filter(|r| r.get("status").and_then(Value::as_str) != Some("set"))
        .collect();
    next.sort_by(|a, b| {
        f(b.get("util"))
            .partial_cmp(&f(a.get("util")))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let next = next.first().map_or(Value::Null, |r| {
        let mut m = Map::new();
        put(&mut m, "id", r.get("id"));
        put(&mut m, "util", r.get("util"));
        Value::Object(m)
    });
    let c = g("campaign");
    let open: Vec<Value> = arr(i.get("hookupRows"))
        .iter()
        .map(|r| hookup_row(r).remove("openItems").unwrap_or(Value::Null))
        .collect();
    let op = class_hours(arr(i.get("log")), "OP")?;
    Ok(
        json!({ "lifts": lr["today"]["lifts"], "dry": lr["today"]["dry"], "driven": pr["driven"], "piles": pr["piles"],
        "campaignDriven": c.get("driven").cloned().unwrap_or(nul.clone()), "campaignPiles": c.get("piles").cloned().unwrap_or(nul.clone()),
        "hPerPile": num(round(f(c.get("pileHours")) / f(c.get("driven")) * 10.0) / 10.0), "hookupOpen": open,
        "utilisation": num(round(op / 24.0 * 100.0)), "pct": weighted_wbs(g("platforms"))["pct"], "next": next }),
    )
}
