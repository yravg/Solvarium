//! AACE 25R-03 Measured Mile productivity / disruption analysis.
//!
//! Ports `app/src/analysis/forensics/measuredMile.ts` (`measuredMile`).
//! Pure, deterministic parsing and productivity loss quantification with exact
//! JS rounding parity (`r1`, `r3`, 2-decimal cost).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Single sheet input (`{ name, rows? / grid? }`).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeasuredMileSheet {
    pub name: String,
    #[serde(default)]
    pub rows: Option<Vec<Vec<Value>>>,
    #[serde(default)]
    pub grid: Option<Vec<Vec<Value>>>,
}

/// Request payload for `measured_mile`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeasuredMileRequest {
    #[serde(default)]
    pub sheets: Vec<MeasuredMileSheet>,
    #[serde(default)]
    pub reference: Option<[String; 2]>,
    #[serde(default)]
    pub rate: Option<f64>,
}

/// Per-period output row.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeasuredMileRow {
    pub line: usize,
    pub period: String,
    pub qty: f64,
    pub hours: f64,
    pub rate: f64,
    pub impacted: bool,
    pub lost_h: f64,
}

/// Reference (unimpacted) summary.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeasuredMileRef {
    pub periods: Vec<String>,
    pub qty: f64,
    pub hours: f64,
    pub rate: f64,
}

/// Measured Mile output matching `measuredMile.ts` union type.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeasuredMileResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sheet: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub header_row: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cols: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub basis: Option<String>,
    #[serde(rename = "ref", skip_serializing_if = "Option::is_none")]
    pub reference: Option<MeasuredMileRef>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rows: Option<Vec<MeasuredMileRow>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lost_h: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cost: Option<Option<f64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub periods: Option<Vec<String>>,
}

fn cell_to_string(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => {
            if *b {
                "true".to_owned()
            } else {
                "false".to_owned()
            }
        }
        Value::Number(n) => n.to_string(),
        other => other.to_string(),
    }
}

fn norm_header(v: &Value) -> String {
    let raw = cell_to_string(v).to_ascii_lowercase();
    let mut out = String::with_capacity(raw.len());
    let mut prev_space = true;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || ch == '%' {
            out.push(ch);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    while out.ends_with(' ') {
        out.pop();
    }
    out
}

fn has_word(h: &str, words: &[&str]) -> bool {
    for tok in h.split(' ') {
        if words.contains(&tok) {
            return true;
        }
    }
    false
}

fn match_flag(h: &str) -> bool {
    has_word(
        h,
        &["impacted", "disrupted", "affected", "impact", "disruption"],
    )
}

fn match_hours(h: &str) -> bool {
    if has_word(
        h,
        &["hours", "hrs", "hr", "manhours", "mh", "labour", "labor"],
    ) {
        return true;
    }
    let toks: Vec<&str> = h.split(' ').collect();
    for w in toks.windows(2) {
        if (w[0] == "man" || w[0] == "work" || w[0] == "crew") && w[1] == "hours" {
            return true;
        }
    }
    false
}

fn match_period(h: &str) -> bool {
    let toks: Vec<&str> = h.split(' ').collect();
    if toks.is_empty() {
        return false;
    }
    if matches!(
        toks[0],
        "period" | "week" | "wk" | "month" | "date" | "day" | "shift"
    ) {
        return true;
    }
    if toks.len() >= 2
        && ((toks[0] == "w" && toks[1] == "e") || (toks[0] == "reporting" && toks[1] == "period"))
    {
        return true;
    }
    let last = toks[toks.len() - 1];
    if matches!(last, "period" | "week" | "month") {
        return true;
    }
    if toks.len() >= 2
        && matches!(toks[toks.len() - 2], "period" | "week" | "month")
        && matches!(last, "no" | "number" | "ending")
    {
        return true;
    }
    false
}

fn match_qty(h: &str) -> bool {
    has_word(
        h,
        &[
            "quantity",
            "qty",
            "units",
            "installed",
            "output",
            "production",
            "produced",
            "placed",
            "laid",
            "erected",
            "completed",
            "done",
            "m3",
            "m2",
            "lm",
            "tonne",
            "tonnes",
            "ton",
            "tons",
            "t",
        ],
    )
}

fn is_yes(s: &str) -> bool {
    matches!(
        s.to_ascii_lowercase().as_str(),
        "y" | "yes" | "true" | "1" | "x" | "impacted" | "disrupted" | "affected"
    )
}

fn is_no(s: &str) -> bool {
    matches!(
        s.to_ascii_lowercase().as_str(),
        "" | "n" | "no" | "false" | "0" | "-" | "unimpacted" | "normal" | "none"
    )
}

fn num_of(v: &Value) -> Option<f64> {
    if let Value::Number(n) = v {
        return n.as_f64();
    }
    let s = cell_to_string(v).replace(',', "");
    let t = s.trim();
    if t.is_empty() {
        return None;
    }
    let bytes = t.as_bytes();
    let mut i = 0usize;
    if bytes[i] == b'-' {
        i += 1;
    }
    let d_start = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == d_start {
        return None;
    }
    if i < bytes.len() && bytes[i] == b'.' {
        let dot_pos = i;
        i += 1;
        let f_start = i;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i == f_start {
            i = dot_pos;
        }
    }
    t[..i].parse::<f64>().ok()
}

/// JS `Math.round(x)` = `(x + 0.5).floor()`.
#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[inline]
fn r1(x: f64) -> f64 {
    js_round(x * 10.0) / 10.0
}

#[inline]
fn r3(x: f64) -> f64 {
    js_round(x * 1000.0) / 1000.0
}

fn extract_unit(qty_header: &str) -> String {
    if let Some(open) = qty_header.find('(')
        && let Some(rel_close) = qty_header[open + 1..].find(')')
    {
        let inner = &qty_header[open + 1..open + 1 + rel_close];
        if !inner.is_empty() {
            return inner.to_owned();
        }
    }
    "units".to_owned()
}

struct ParsedRow {
    line: usize,
    period: String,
    qty: f64,
    hours: f64,
    flag: Option<String>,
    impacted: bool,
}

fn fail_result(
    reason: &str,
    sheet: Option<String>,
    cols: Option<BTreeMap<String, String>>,
    periods: Option<Vec<String>>,
) -> MeasuredMileResult {
    MeasuredMileResult {
        ok: false,
        reason: Some(reason.to_owned()),
        sheet,
        header_row: None,
        cols,
        basis: None,
        reference: None,
        rows: None,
        lost_h: None,
        cost: None,
        unit: None,
        periods,
    }
}

/// Run Measured Mile productivity loss analysis matching `measuredMile.ts`.
#[must_use]
pub fn measured_mile(req: &MeasuredMileRequest) -> MeasuredMileResult {
    for s in &req.sheets {
        let grid = s.rows.as_deref().or(s.grid.as_deref()).unwrap_or(&[]);
        let max_scan = grid.len().min(30);
        for (i, head) in grid.iter().enumerate().take(max_scan) {
            let mut flag_idx: Option<usize> = None;
            let mut hours_idx: Option<usize> = None;
            let mut period_idx: Option<usize> = None;
            let mut qty_idx: Option<usize> = None;

            for (j, cell) in head.iter().enumerate() {
                let h = norm_header(cell);
                if h.is_empty() {
                    continue;
                }
                if flag_idx.is_none() && match_flag(&h) {
                    flag_idx = Some(j);
                } else if hours_idx.is_none() && match_hours(&h) {
                    hours_idx = Some(j);
                } else if period_idx.is_none() && match_period(&h) {
                    period_idx = Some(j);
                } else if qty_idx.is_none() && match_qty(&h) {
                    qty_idx = Some(j);
                }
            }

            let (Some(p_idx), Some(q_idx), Some(h_idx)) = (period_idx, qty_idx, hours_idx) else {
                continue;
            };

            let mut names = BTreeMap::new();
            names.insert("period".to_owned(), cell_to_string(&head[p_idx]));
            names.insert("qty".to_owned(), cell_to_string(&head[q_idx]));
            names.insert("hours".to_owned(), cell_to_string(&head[h_idx]));
            if let Some(f_idx) = flag_idx {
                names.insert("flag".to_owned(), cell_to_string(&head[f_idx]));
            }

            let mut parsed: Vec<ParsedRow> = Vec::new();
            for (k, r) in grid.iter().skip(i + 1).enumerate() {
                let p_cell = r.get(p_idx).unwrap_or(&Value::Null);
                let period = cell_to_string(p_cell).trim().to_owned();
                let qty = r.get(q_idx).and_then(num_of);
                let hours = r.get(h_idx).and_then(num_of);
                let (Some(qty_v), Some(hours_v)) = (qty, hours) else {
                    continue;
                };
                if period.is_empty() || hours_v <= 0.0 {
                    continue;
                }
                let flag = flag_idx.map(|fi| {
                    cell_to_string(r.get(fi).unwrap_or(&Value::Null))
                        .trim()
                        .to_owned()
                });
                parsed.push(ParsedRow {
                    line: i + k + 2,
                    period,
                    qty: qty_v,
                    hours: hours_v,
                    flag,
                    impacted: false,
                });
            }

            if parsed.is_empty() {
                return fail_result("no-rows", Some(s.name.clone()), Some(names), None);
            }

            let basis: &str;
            if flag_idx.is_some()
                && parsed.iter().all(|r| {
                    is_yes(r.flag.as_deref().unwrap_or(""))
                        || is_no(r.flag.as_deref().unwrap_or(""))
                })
            {
                basis = "flag";
                for r in &mut parsed {
                    r.impacted = is_yes(r.flag.as_deref().unwrap_or(""));
                }
            } else if let Some([ref_lo, ref_hi]) = &req.reference {
                let lo = parsed
                    .iter()
                    .position(|r| r.period.eq_ignore_ascii_case(ref_lo));
                let hi = parsed
                    .iter()
                    .position(|r| r.period.eq_ignore_ascii_case(ref_hi));
                match (lo, hi) {
                    (Some(l), Some(h)) if h >= l => {
                        basis = "reference";
                        for (k, r) in parsed.iter_mut().enumerate() {
                            r.impacted = k < l || k > h;
                        }
                    }
                    _ => {
                        let periods = parsed.iter().map(|r| r.period.clone()).collect();
                        return fail_result(
                            "no-reference",
                            Some(s.name.clone()),
                            Some(names),
                            Some(periods),
                        );
                    }
                }
            } else {
                let periods = parsed.iter().map(|r| r.period.clone()).collect();
                return fail_result(
                    "no-reference",
                    Some(s.name.clone()),
                    Some(names),
                    Some(periods),
                );
            }

            let ref_rows: Vec<&ParsedRow> = parsed.iter().filter(|r| !r.impacted).collect();
            let imp_rows: Vec<&ParsedRow> = parsed.iter().filter(|r| r.impacted).collect();
            if ref_rows.is_empty() {
                let periods = parsed.iter().map(|r| r.period.clone()).collect();
                return fail_result(
                    "no-reference",
                    Some(s.name.clone()),
                    Some(names),
                    Some(periods),
                );
            }
            if imp_rows.is_empty() {
                return fail_result("no-impacted", Some(s.name.clone()), Some(names), None);
            }

            let rq: f64 = ref_rows.iter().map(|r| r.qty).sum();
            let rh: f64 = ref_rows.iter().map(|r| r.hours).sum();
            let ref_rate = rq / rh;

            let out_rows: Vec<MeasuredMileRow> = parsed
                .iter()
                .map(|r| {
                    let lost_h = if r.impacted {
                        r1((r.hours - r.qty / ref_rate).max(0.0))
                    } else {
                        0.0
                    };
                    MeasuredMileRow {
                        line: r.line,
                        period: r.period.clone(),
                        qty: r.qty,
                        hours: r.hours,
                        rate: r3(r.qty / r.hours),
                        impacted: r.impacted,
                        lost_h,
                    }
                })
                .collect();

            let lost_h = r1(out_rows.iter().map(|r| r.lost_h).sum());
            let cost = req
                .rate
                .filter(|r| r.is_finite())
                .map(|rate| js_round(lost_h * rate * 100.0) / 100.0);
            let unit = extract_unit(names.get("qty").map_or("", String::as_str));

            return MeasuredMileResult {
                ok: true,
                reason: None,
                sheet: Some(s.name.clone()),
                header_row: Some(i + 1),
                cols: Some(names),
                basis: Some(basis.to_owned()),
                reference: Some(MeasuredMileRef {
                    periods: ref_rows.iter().map(|r| r.period.clone()).collect(),
                    qty: rq,
                    hours: rh,
                    rate: r3(ref_rate),
                }),
                rows: Some(out_rows),
                lost_h: Some(lost_h),
                cost: Some(cost),
                unit: Some(unit),
                periods: None,
            };
        }
    }
    fail_result("no-header", None, None, None)
}

/// Fast zero-JSON typed-slice Measured Mile core matching `measuredMile.ts` rounding (`r1`, `r3`, 2-dp cost).
///
/// Output layout (`length = 5 + 2 * n`):
/// - `[0]` = `ref_qty`
/// - `[1]` = `ref_hours`
/// - `[2]` = `ref_rate` (`r3(ref_qty / ref_hours)`)
/// - `[3]` = `total_lost_h` (`r1(sum(lost_h))`)
/// - `[4]` = `cost` (`js_round(total_lost_h * rate * 100.0) / 100.0`, or `f64::NAN` if `!rate.is_finite()`)
/// - `[5 + 2*i]` = `row_rate` (`r3(qtys[i] / hours[i])`)
/// - `[5 + 2*i + 1]` = `row_lost_h` (`impacted[i] != 0 ? r1(max(0, hours[i] - qtys[i] / raw_ref_rate)) : 0.0`)
///
/// Returns an empty `Vec` if inputs are mismatched or if reference/impacted sets are empty.
#[must_use]
pub fn measured_mile_typed(qtys: &[f64], hours: &[f64], impacted: &[u8], rate: f64) -> Vec<f64> {
    let n = qtys.len();
    if n == 0 || hours.len() != n || impacted.len() != n {
        return Vec::new();
    }
    let mut rq = 0.0_f64;
    let mut rh = 0.0_f64;
    let mut ref_cnt = 0_usize;
    let mut imp_cnt = 0_usize;
    for i in 0..n {
        if impacted[i] != 0 {
            imp_cnt += 1;
        } else {
            ref_cnt += 1;
            rq += qtys[i];
            rh += hours[i];
        }
    }
    if ref_cnt == 0 || imp_cnt == 0 || rh <= 0.0 {
        return Vec::new();
    }
    let ref_rate = rq / rh;
    let inv_ref_rate = 1.0 / ref_rate;
    let mut out = Vec::with_capacity(5 + n * 2);
    out.resize(5, 0.0);

    let mut lost_sum = 0.0_f64;
    for i in 0..n {
        let q = qtys[i];
        let h = hours[i];
        let row_rate = r3(q / h);
        let row_lost = if impacted[i] != 0 {
            r1((h - q * inv_ref_rate).max(0.0))
        } else {
            0.0
        };
        lost_sum += row_lost;
        out.push(row_rate);
        out.push(row_lost);
    }

    let lost_h = r1(lost_sum);
    let cost = if rate.is_finite() {
        js_round(lost_h * rate * 100.0) / 100.0
    } else {
        f64::NAN
    };
    out[0] = rq;
    out[1] = rh;
    out[2] = r3(ref_rate);
    out[3] = lost_h;
    out[4] = cost;
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn measured_mile_flag_and_cost() {
        let req = MeasuredMileRequest {
            sheets: vec![MeasuredMileSheet {
                name: "Concrete".to_owned(),
                rows: Some(vec![
                    vec![
                        json!("Week"),
                        json!("Quantity (m3)"),
                        json!("Man-hours"),
                        json!("Impacted"),
                    ],
                    vec![json!("W1"), json!(100), json!(50), json!("No")],
                    vec![json!("W2"), json!(120), json!(60), json!("No")],
                    vec![json!("W3"), json!(80), json!(60), json!("Yes")],
                    vec![json!("W4"), json!(100), json!(80), json!("Yes")],
                ]),
                grid: None,
            }],
            reference: None,
            rate: Some(75.0),
        };
        let res = measured_mile(&req);
        assert!(res.ok);
        assert_eq!(res.unit.as_deref(), Some("m3"));
        assert_eq!(res.basis.as_deref(), Some("flag"));
        assert_eq!(res.lost_h, Some(50.0));
        assert_eq!(res.cost, Some(Some(3750.0)));
    }
}
