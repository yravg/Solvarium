//! S-Curve & Earned Hours time-phased series and XLSX exporters (port of `app/src/io/scurveXlsx.ts`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::xlsx_xml::{days_to_iso, write_simple_xlsx};

const DEFAULT_DAY0_DAYS: i64 = 19919; // 2024-07-15

fn r2(n: f64) -> f64 {
    if !n.is_finite() {
        return 0.0;
    }
    (n * 100.0).round() / 100.0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SCurvePeriodRow {
    pub period: String,
    #[serde(rename = "pvUnits")]
    pub pv_units: f64,
    #[serde(rename = "cumPvUnits")]
    pub cum_pv_units: f64,
    #[serde(rename = "evUnits")]
    pub ev_units: f64,
    #[serde(rename = "cumEvUnits")]
    pub cum_ev_units: f64,
    #[serde(rename = "acUnits")]
    pub ac_units: f64,
    #[serde(rename = "cumAcUnits")]
    pub cum_ac_units: f64,
    #[serde(rename = "pvCost")]
    pub pv_cost: f64,
    #[serde(rename = "cumPvCost")]
    pub cum_pv_cost: f64,
    #[serde(rename = "evCost")]
    pub ev_cost: f64,
    #[serde(rename = "cumEvCost")]
    pub cum_ev_cost: f64,
    #[serde(rename = "acCost")]
    pub ac_cost: f64,
    #[serde(rename = "cumAcCost")]
    pub cum_ac_cost: f64,
    #[serde(rename = "pctPlanned")]
    pub pct_planned: f64,
    #[serde(rename = "pctEarned")]
    pub pct_earned: f64,
    pub spi: f64,
    pub cpi: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SCurveTotals {
    #[serde(rename = "pvUnits")]
    pub pv_units: f64,
    #[serde(rename = "evUnits")]
    pub ev_units: f64,
    #[serde(rename = "acUnits")]
    pub ac_units: f64,
    #[serde(rename = "pvCost")]
    pub pv_cost: f64,
    #[serde(rename = "evCost")]
    pub ev_cost: f64,
    #[serde(rename = "acCost")]
    pub ac_cost: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SCurveWbsRow {
    pub wbs: String,
    #[serde(rename = "pvUnits")]
    pub pv_units: f64,
    #[serde(rename = "evUnits")]
    pub ev_units: f64,
    #[serde(rename = "acUnits")]
    pub ac_units: f64,
    #[serde(rename = "pvCost")]
    pub pv_cost: f64,
    #[serde(rename = "evCost")]
    pub ev_cost: f64,
    #[serde(rename = "acCost")]
    pub ac_cost: f64,
    #[serde(rename = "pctEarned")]
    pub pct_earned: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SCurveSeries {
    pub rows: Vec<SCurvePeriodRow>,
    pub totals: SCurveTotals,
    pub wbs: Vec<SCurveWbsRow>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SCurveExportResult {
    pub name: String,
    pub bytes: Vec<u8>,
    pub rows: Vec<SCurvePeriodRow>,
    pub totals: SCurveTotals,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EarnedHoursExportResult {
    pub name: String,
    pub bytes: Vec<u8>,
    pub rows: Vec<SCurvePeriodRow>,
    pub wbs: Vec<SCurveWbsRow>,
}

fn task_units_and_cost(res_rates: &BTreeMap<String, f64>, a: &Value) -> (f64, f64) {
    let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
    let mut units = 0.0f64;
    let mut cost = 0.0f64;
    if let Some(req) = a.get("req").and_then(Value::as_object) {
        for (rid, u_val) in req {
            let u = u_val.as_f64().unwrap_or(0.0);
            let qty = u * dur.max(0.0) * 8.0;
            let rate = res_rates.get(rid).copied().unwrap_or(0.0);
            units += qty;
            cost += qty * rate;
        }
    }
    if units == 0.0 && dur > 0.0 {
        units = dur * 8.0;
    }
    (units, if cost != 0.0 { cost } else { units })
}

fn task_pct_complete(a: &Value) -> f64 {
    match a.get("status").and_then(Value::as_str) {
        Some("Complete") => 1.0,
        Some("Active") => {
            if let Some(p) = a
                .get("phys")
                .and_then(Value::as_f64)
                .filter(|x| x.is_finite())
            {
                return (p / 100.0).clamp(0.0, 1.0);
            }
            let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(1.0).max(1.0);
            let rem = a
                .get("remain")
                .and_then(Value::as_f64)
                .unwrap_or(dur)
                .max(0.0);
            ((dur - rem) / dur).clamp(0.0, 1.0)
        }
        _ => 0.0,
    }
}

fn slug_name(project: &Value) -> String {
    let raw = project
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("schedule");
    let mut out = String::new();
    let mut prev_bad = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | '.' | '-') {
            out.push(ch);
            prev_bad = false;
        } else if !prev_bad {
            out.push('_');
            prev_bad = true;
        }
    }
    out
}

/// Build weekly or monthly S-Curve PV/EV/AC time-phased series, totals, and WBS roll-up.
pub fn build_scurve_series(project: &Value, cpm: &Value, opts: &Value) -> SCurveSeries {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let step_days: i64 = if opts.get("unit").and_then(Value::as_str) == Some("month") {
        30
    } else {
        7
    };
    let day0_days: i64 = opts
        .get("day0Ms")
        .and_then(Value::as_f64)
        .map(|ms| (ms / 86_400_000.0).round() as i64)
        .unwrap_or(DEFAULT_DAY0_DAYS);
    let dd = project
        .get("dataDate")
        .and_then(Value::as_f64)
        .map(|x| x as i64)
        .unwrap_or(0) as f64;

    let s_map = cpm
        .get("ES")
        .or_else(|| cpm.get("S"))
        .and_then(Value::as_object);
    let f_map = cpm
        .get("EF")
        .or_else(|| cpm.get("F"))
        .and_then(Value::as_object);

    let mut max_day = step_days.max(
        cpm.get("makespan")
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
            .ceil() as i64,
    );
    for a in &acts {
        let id = a.get("id").and_then(Value::as_str).unwrap_or("");
        let f_val = f_map
            .and_then(|m| m.get(id))
            .and_then(Value::as_f64)
            .unwrap_or_else(|| {
                s_map
                    .and_then(|m| m.get(id))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
                    + a.get("dur").and_then(Value::as_f64).unwrap_or(0.0)
            });
        if f_val > max_day as f64 {
            max_day = f_val.ceil() as i64;
        }
    }

    struct Bucket {
        from_day: f64,
        to_day: f64,
        label: String,
        pv_u: f64,
        ev_u: f64,
        ac_u: f64,
        pv_c: f64,
        ev_c: f64,
        ac_c: f64,
    }
    let mut periods = Vec::new();
    let mut t = 0i64;
    while t < max_day {
        let end = max_day.min(t + step_days);
        let label = format!(
            "{} .. {}",
            days_to_iso(day0_days + t),
            days_to_iso(day0_days + t.max(end - 1))
        );
        periods.push(Bucket {
            from_day: t as f64,
            to_day: end as f64,
            label,
            pv_u: 0.0,
            ev_u: 0.0,
            ac_u: 0.0,
            pv_c: 0.0,
            ev_c: 0.0,
            ac_c: 0.0,
        });
        t += step_days;
    }

    let mut res_rates = BTreeMap::new();
    if let Some(res_arr) = project.get("resources").and_then(Value::as_array) {
        for r in res_arr {
            if let Some(id) = r.get("id").and_then(Value::as_str) {
                res_rates.insert(
                    id.to_string(),
                    r.get("rate").and_then(Value::as_f64).unwrap_or(0.0),
                );
            }
        }
    }

    let mut total_pv_u = 0.0;
    let mut total_ev_u = 0.0;
    let mut total_ac_u = 0.0;
    let mut total_pv_c = 0.0;
    let mut total_ev_c = 0.0;
    let mut total_ac_c = 0.0;
    let mut wbs_order: Vec<String> = Vec::new();
    let mut wbs_map: BTreeMap<String, [f64; 6]> = BTreeMap::new();

    for a in &acts {
        if a.get("kind").and_then(Value::as_str) == Some("LOE") {
            continue;
        }
        let id = a.get("id").and_then(Value::as_str).unwrap_or("");
        let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
        let (units, cost) = task_units_and_cost(&res_rates, a);
        let pct = task_pct_complete(a);
        let s = a
            .get("tgtStart")
            .and_then(Value::as_f64)
            .or_else(|| s_map.and_then(|m| m.get(id)).and_then(Value::as_f64))
            .unwrap_or(0.0);
        let f = a
            .get("tgtFinish")
            .and_then(Value::as_f64)
            .or_else(|| f_map.and_then(|m| m.get(id)).and_then(Value::as_f64))
            .unwrap_or(s + dur.max(1.0))
            .max(s + 1.0);
        let span = (f - s).max(1.0);
        let ev_u = units * pct;
        let ev_c = cost * pct;
        let ac_u = match a.get("actQty").and_then(Value::as_object) {
            Some(m) => m.values().map(|v| v.as_f64().unwrap_or(0.0)).sum(),
            None => ev_u,
        };
        let ac_c = if units > 0.0 {
            cost * (ac_u / units)
        } else {
            ev_c
        };

        total_pv_u += units;
        total_ev_u += ev_u;
        total_ac_u += ac_u;
        total_pv_c += cost;
        total_ev_c += ev_c;
        total_ac_c += ac_c;

        let wbs = a
            .get("wbs")
            .and_then(Value::as_str)
            .filter(|x| !x.is_empty())
            .unwrap_or("Root")
            .to_string();
        if !wbs_map.contains_key(&wbs) {
            wbs_order.push(wbs.clone());
            wbs_map.insert(wbs.clone(), [0.0; 6]);
        }
        let w = wbs_map.entry(wbs).or_insert([0.0; 6]);
        w[0] += units;
        w[1] += ev_u;
        w[2] += ac_u;
        w[3] += cost;
        w[4] += ev_c;
        w[5] += ac_c;

        let a_start = a
            .get("actStart")
            .and_then(Value::as_f64)
            .or_else(|| s_map.and_then(|m| m.get(id)).and_then(Value::as_f64))
            .unwrap_or(s);
        let a_fin = if a.get("status").and_then(Value::as_str) == Some("Complete") {
            a.get("actFinish")
                .and_then(Value::as_f64)
                .unwrap_or(a_start + 1.0)
                .max(a_start + 1.0)
        } else {
            f.min(dd.max(a_start + 1.0)).max(a_start + 1.0)
        };
        let a_span = (a_fin - a_start).max(1.0);

        for p in &mut periods {
            let pv_ov = (f.min(p.to_day) - s.max(p.from_day)).max(0.0);
            if pv_ov > 0.0 {
                p.pv_u += units * (pv_ov / span);
                p.pv_c += cost * (pv_ov / span);
            }
            if pct > 0.0 {
                let ev_ov = (a_fin.min(p.to_day) - a_start.max(p.from_day)).max(0.0);
                if ev_ov > 0.0 {
                    p.ev_u += ev_u * (ev_ov / a_span);
                    p.ev_c += ev_c * (ev_ov / a_span);
                    p.ac_u += ac_u * (ev_ov / a_span);
                    p.ac_c += ac_c * (ev_ov / a_span);
                }
            }
        }
    }

    let mut cum_pv_u = 0.0;
    let mut cum_ev_u = 0.0;
    let mut cum_ac_u = 0.0;
    let mut cum_pv_c = 0.0;
    let mut cum_ev_c = 0.0;
    let mut cum_ac_c = 0.0;
    let rows: Vec<SCurvePeriodRow> = periods
        .into_iter()
        .map(|p| {
            cum_pv_u += p.pv_u;
            cum_ev_u += p.ev_u;
            cum_ac_u += p.ac_u;
            cum_pv_c += p.pv_c;
            cum_ev_c += p.ev_c;
            cum_ac_c += p.ac_c;
            let pct_pv = if total_pv_u > 0.0 {
                (cum_pv_u / total_pv_u) * 100.0
            } else {
                0.0
            };
            let pct_ev = if total_pv_u > 0.0 {
                (cum_ev_u / total_pv_u) * 100.0
            } else {
                0.0
            };
            let spi = if cum_pv_u > 0.0 {
                cum_ev_u / cum_pv_u
            } else {
                1.0
            };
            let cpi = if cum_ac_u > 0.0 {
                cum_ev_u / cum_ac_u
            } else {
                1.0
            };
            SCurvePeriodRow {
                period: p.label,
                pv_units: r2(p.pv_u),
                cum_pv_units: r2(cum_pv_u),
                ev_units: r2(p.ev_u),
                cum_ev_units: r2(cum_ev_u),
                ac_units: r2(p.ac_u),
                cum_ac_units: r2(cum_ac_u),
                pv_cost: r2(p.pv_c),
                cum_pv_cost: r2(cum_pv_c),
                ev_cost: r2(p.ev_c),
                cum_ev_cost: r2(cum_ev_c),
                ac_cost: r2(p.ac_c),
                cum_ac_cost: r2(cum_ac_c),
                pct_planned: r2(pct_pv),
                pct_earned: r2(pct_ev),
                spi: r2(spi),
                cpi: r2(cpi),
            }
        })
        .collect();

    let wbs: Vec<SCurveWbsRow> = wbs_order
        .into_iter()
        .map(|k| {
            let w = wbs_map[&k];
            SCurveWbsRow {
                wbs: k,
                pv_units: r2(w[0]),
                ev_units: r2(w[1]),
                ac_units: r2(w[2]),
                pv_cost: r2(w[3]),
                ev_cost: r2(w[4]),
                ac_cost: r2(w[5]),
                pct_earned: r2(if w[0] > 0.0 {
                    (w[1] / w[0]) * 100.0
                } else {
                    0.0
                }),
            }
        })
        .collect();

    SCurveSeries {
        rows,
        totals: SCurveTotals {
            pv_units: r2(total_pv_u),
            ev_units: r2(total_ev_u),
            ac_units: r2(total_ac_u),
            pv_cost: r2(total_pv_c),
            ev_cost: r2(total_ev_c),
            ac_cost: r2(total_ac_c),
        },
        wbs,
    }
}

/// Export S-Curve workbook `.xlsx` bytes + series + totals.
pub fn export_scurve_xlsx(project: &Value, cpm: &Value, opts: &Value) -> SCurveExportResult {
    let s = build_scurve_series(project, cpm, opts);
    let slug = slug_name(project);
    let mut curve_rows: Vec<Vec<Value>> = vec![vec![
        json!("Period"),
        json!("Planned Units"),
        json!("Cum Planned Units"),
        json!("Earned Units"),
        json!("Cum Earned Units"),
        json!("Actual Units"),
        json!("Cum Actual Units"),
        json!("Planned %"),
        json!("Earned %"),
    ]];
    for r in &s.rows {
        curve_rows.push(vec![
            json!(r.period),
            json!(r.pv_units),
            json!(r.cum_pv_units),
            json!(r.ev_units),
            json!(r.cum_ev_units),
            json!(r.ac_units),
            json!(r.cum_ac_units),
            json!(r.pct_planned),
            json!(r.pct_earned),
        ]);
    }
    let proj_name = project
        .get("name")
        .and_then(Value::as_str)
        .filter(|x| !x.is_empty())
        .unwrap_or("Schedule");
    let summary_rows = vec![
        vec![json!("Metric"), json!("Value")],
        vec![json!("Project"), json!(proj_name)],
        vec![json!("Total Planned Units"), json!(s.totals.pv_units)],
        vec![json!("Total Earned Units"), json!(s.totals.ev_units)],
        vec![json!("Total Actual Units"), json!(s.totals.ac_units)],
        vec![json!("Total Planned Cost"), json!(s.totals.pv_cost)],
        vec![json!("Total Earned Cost"), json!(s.totals.ev_cost)],
        vec![json!("Total Actual Cost"), json!(s.totals.ac_cost)],
        vec![json!("Periods"), json!(s.rows.len())],
    ];
    let bytes = write_simple_xlsx(&[("S-Curve", curve_rows), ("Summary", summary_rows)]);
    SCurveExportResult {
        name: format!("{slug}-scurve.xlsx"),
        bytes,
        rows: s.rows,
        totals: s.totals,
    }
}

/// Export Earned Hours & WBS roll-up workbook `.xlsx` bytes.
pub fn export_earned_hours_xlsx(
    project: &Value,
    cpm: &Value,
    opts: &Value,
) -> EarnedHoursExportResult {
    let s = build_scurve_series(project, cpm, opts);
    let slug = slug_name(project);
    let mut eh_rows: Vec<Vec<Value>> = vec![vec![
        json!("Period"),
        json!("Planned Hours"),
        json!("Cum Planned Hours"),
        json!("Earned Hours"),
        json!("Cum Earned Hours"),
        json!("Actual Hours"),
        json!("Cum Actual Hours"),
        json!("SPI"),
        json!("CPI"),
    ]];
    for r in &s.rows {
        eh_rows.push(vec![
            json!(r.period),
            json!(r.pv_units),
            json!(r.cum_pv_units),
            json!(r.ev_units),
            json!(r.cum_ev_units),
            json!(r.ac_units),
            json!(r.cum_ac_units),
            json!(r.spi),
            json!(r.cpi),
        ]);
    }
    let mut wbs_rows: Vec<Vec<Value>> = vec![vec![
        json!("WBS"),
        json!("Planned Hours"),
        json!("Earned Hours"),
        json!("Actual Hours"),
        json!("Earned %"),
    ]];
    for w in &s.wbs {
        wbs_rows.push(vec![
            json!(w.wbs),
            json!(w.pv_units),
            json!(w.ev_units),
            json!(w.ac_units),
            json!(w.pct_earned),
        ]);
    }
    let bytes = write_simple_xlsx(&[("Earned Hours", eh_rows), ("By WBS", wbs_rows)]);
    EarnedHoursExportResult {
        name: format!("{slug}-earned-hours.xlsx"),
        bytes,
        rows: s.rows,
        wbs: s.wbs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scurve_basic_export() {
        let proj = json!({
            "name": "Offshore Alpha",
            "dataDate": 7,
            "resources": [{ "id": "R1", "rate": 100 }],
            "activities": [
                { "id": "A1", "wbs": "W1", "dur": 10, "status": "Active", "phys": 50, "req": { "R1": 2 } }
            ]
        });
        let cpm = json!({ "ES": { "A1": 0 }, "EF": { "A1": 10 }, "makespan": 10 });
        let res = export_scurve_xlsx(&proj, &cpm, &json!({}));
        assert_eq!(res.name, "Offshore_Alpha-scurve.xlsx");
        assert_eq!(&res.bytes[0..2], b"PK");
        assert_eq!(res.totals.pv_units, 160.0);
        assert_eq!(res.totals.ev_units, 80.0);
        let eh = export_earned_hours_xlsx(&proj, &cpm, &json!({}));
        assert_eq!(eh.wbs.len(), 1);
        assert_eq!(eh.wbs[0].pct_earned, 50.0);
    }
}
