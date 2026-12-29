//! Pure Rust port of `app/src/agent/costControl.ts`.
//!
//! Cost-control intent routing (`control_intent`), currency/magnitude parsing (`money_in`),
//! variation parsing (`parse_variation`), EAC methods (`eac_methods`), payment forecast
//! (`payments_of`), monthly cash-in/out netting (`cash_in_table`), and `month_label`.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent_cost_actuals::amount_of;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedVariation {
    pub days: i64,
    pub clause: String,
    pub amount: f64,
    pub target: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EacMethodRow {
    pub key: String,
    pub label: String,
    pub formula: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pf: Option<f64>,
    pub eac: f64,
    pub etc: f64,
    pub vac: f64,
    pub tcpi: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EacMethodsResult {
    pub rows: Vec<EacMethodRow>,
    pub tcpi_bac: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PaymentForecastItem {
    pub label: String,
    pub amount: f64,
    pub id: Option<String>,
    pub by: Option<String>,
    pub contract: Option<String>,
    pub forecast: Option<String>,
    pub shift: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashInRow {
    pub month: String,
    pub cash_in: f64,
    pub cash_out: f64,
    pub net: f64,
    pub cum_net: f64,
}

/// Classify a cost-control chat message into one of 7 intents (`variation`, `costload`,
/// `reconcile`, `commitments`, `cashin`, `eacmethods`, `cashflow`).
#[must_use]
pub fn control_intent(msg: &str) -> Option<&'static str> {
    let m = msg.to_ascii_lowercase();
    let is_var = m.contains("variation")
        || m.contains("change order")
        || m.contains("change request")
        || has_code_prefix(&m, "co")
        || has_code_prefix(&m, "vo")
        || has_code_prefix(&m, "cr");
    if is_var
        && (m.contains("price")
            || m.contains("cost")
            || m.contains("impact")
            || m.contains("worth")
            || m.contains("what does")
            || extract_add_days(&m).is_some())
    {
        return Some("variation");
    }
    if m.contains("cost-load")
        || m.contains("cost load")
        || m.contains("costload")
        || ((m.contains("spread") || m.contains("load") || m.contains("apply"))
            && (m.contains("budget") || m.contains("boq"))
            && (m.contains("activities") || m.contains("schedule") || m.contains("baseline")))
    {
        return Some("costload");
    }
    if m.contains("reconcil")
        || ((m.contains("control budget") || m.contains("approved budget"))
            && (m.contains("vs")
                || m.contains("versus")
                || m.contains("against")
                || m.contains("compar")))
    {
        return Some("reconcile");
    }
    if m.contains("committed")
        || m.contains("commitment")
        || m.contains("purchase order")
        || m.contains("po register")
        || m.contains("subcontract")
        || m.contains("sub-contract")
        || msg
            .split(|c: char| !c.is_ascii_alphanumeric())
            .any(|w| w == "POs")
    {
        return Some("commitments");
    }
    if m.contains("cash-in")
        || m.contains("cash in")
        || m.contains("cashin")
        || m.contains("invoic")
        || m.contains("billing")
        || m.contains("payment milestone")
        || m.contains("payment schedule")
        || m.contains("payment forecast")
    {
        return Some("cashin");
    }
    if (m.contains("eac")
        && (m.contains("method")
            || m.contains("range")
            || m.contains("option")
            || m.contains("if we keep")))
        || m.contains("tcpi")
        || m.contains("to-complete performance")
        || m.contains("etc forecast")
        || (m.contains("cpi")
            && m.contains("spi")
            && (m.contains('×') || m.contains('*') || m.contains(" x ") || m.contains("times")))
    {
        return Some("eacmethods");
    }
    let is_board = m.contains("dashboard")
        || m.contains("tile")
        || m.contains("widget")
        || m.contains("board");
    if !is_board
        && (m.contains("cash flow")
            || m.contains("cash-flow")
            || m.contains("cashflow")
            || m.contains("monthly spend")
            || m.contains("monthly cost")
            || m.contains("spend forecast")
            || m.contains("spend profile")
            || (m.contains("how much") && m.contains("spend")))
    {
        return Some("cashflow");
    }
    None
}

fn has_code_prefix(lo: &str, prefix: &str) -> bool {
    for tok in lo.split(|c: char| !c.is_ascii_alphanumeric() && c != '-') {
        if let Some(rest) = tok.strip_prefix(prefix) {
            let rest = rest.strip_prefix('-').unwrap_or(rest);
            if !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()) {
                return true;
            }
        }
    }
    false
}

fn scale_mult(s: &str) -> Option<f64> {
    match s {
        "k" | "thousand" => Some(1e3),
        "m" | "mn" | "million" => Some(1e6),
        _ => None,
    }
}

/// Extract a monetary amount (`"50k"`, `"£50,000"`, `"USD 1.2m"`, or last bare number).
#[must_use]
pub fn money_in(text: &str) -> Option<f64> {
    let s = text;
    let chars: Vec<(usize, char)> = s.char_indices().collect();
    // Pass 1: currency-marked or k/m suffixed number
    for (idx, &(byte_i, ch)) in chars.iter().enumerate() {
        let is_sym = matches!(ch, '£' | '$' | '€' | '¥');
        if is_sym {
            let rest = s[byte_i + ch.len_utf8()..].trim_start();
            if let Some((v, mult)) = parse_num_and_scale(rest) {
                return Some(v * mult);
            }
        }
        // Currency code before number
        if ch.is_ascii_alphabetic() && (idx == 0 || !chars[idx - 1].1.is_ascii_alphanumeric()) {
            let tail = &s[byte_i..];
            let end = tail
                .find(|c: char| !c.is_ascii_alphabetic())
                .unwrap_or(tail.len());
            let code = tail[..end].to_ascii_lowercase();
            if matches!(
                code.as_str(),
                "usd" | "eur" | "gbp" | "idr" | "sgd" | "aud" | "myr" | "rp"
            ) {
                let after = tail[end..].trim_start();
                if let Some((v, mult)) = parse_num_and_scale(after) {
                    return Some(v * mult);
                }
            }
        }
        // Number with explicit k/m/mn/thousand/million suffix
        if ch.is_ascii_digit()
            && (idx == 0
                || !(chars[idx - 1].1.is_ascii_alphanumeric()
                    || matches!(chars[idx - 1].1, '_' | '.' | ',' | '-')))
        {
            let tail = &s[byte_i..];
            if let Some((v, mult)) = parse_num_and_scale(tail)
                && mult > 1.0
            {
                return Some(v * mult);
            }
        }
    }
    // Pass 2: last bare number
    let mut last: Option<f64> = None;
    let mut i = 0;
    let bytes = s.as_bytes();
    while i < bytes.len() {
        if bytes[i].is_ascii_digit()
            && (i == 0
                || !(bytes[i - 1].is_ascii_alphanumeric()
                    || matches!(bytes[i - 1], b'_' | b'.' | b',' | b'-')))
        {
            let start = i;
            while i < bytes.len()
                && (bytes[i].is_ascii_digit() || bytes[i] == b',' || bytes[i] == b'.')
            {
                i += 1;
            }
            if (i == bytes.len() || !(bytes[i].is_ascii_alphanumeric() || bytes[i] == b'-'))
                && let Some(v) = amount_of(&Value::String(s[start..i].to_string()))
            {
                last = Some(v);
            }
        } else {
            i += 1;
        }
    }
    last
}

fn parse_num_and_scale(s: &str) -> Option<(f64, f64)> {
    let bytes = s.as_bytes();
    if bytes.is_empty() || !bytes[0].is_ascii_digit() {
        return None;
    }
    let mut i = 0;
    while i < bytes.len() && (bytes[i].is_ascii_digit() || bytes[i] == b',' || bytes[i] == b'.') {
        i += 1;
    }
    let num_str = &s[..i];
    let v = amount_of(&Value::String(num_str.to_string()))?;
    let rest = s[i..].trim_start();
    let unit_end = rest
        .find(|c: char| !c.is_ascii_alphabetic())
        .unwrap_or(rest.len());
    let unit = rest[..unit_end].to_ascii_lowercase();
    let mult = scale_mult(&unit).unwrap_or(1.0);
    Some((v, mult))
}

fn extract_add_days(lo: &str) -> Option<(i64, usize, usize, String)> {
    for verb in ["adding ", "add ", "extending ", "extend ", "plus "] {
        if let Some(pos) = lo.find(verb) {
            let left_ok = pos == 0 || !lo.as_bytes()[pos - 1].is_ascii_alphanumeric();
            if !left_ok {
                continue;
            }
            let after = &lo[pos + verb.len()..];
            let num_end = after
                .find(|c: char| !c.is_ascii_digit() && c != ',' && c != '.')
                .unwrap_or(after.len());
            if num_end == 0 {
                continue;
            }
            let Ok(days_f) = after[..num_end].replace(',', "").parse::<f64>() else {
                continue;
            };
            let after_num = after[num_end..].trim_start();
            let after_unit = after_num
                .strip_prefix("working days")
                .or_else(|| after_num.strip_prefix("working day"))
                .or_else(|| after_num.strip_prefix("work days"))
                .or_else(|| after_num.strip_prefix("days"))
                .or_else(|| after_num.strip_prefix("day"))
                .or_else(|| after_num.strip_prefix("wd"))
                .or_else(|| after_num.strip_prefix('d'));
            let Some(tail) = after_unit else {
                continue;
            };
            if tail
                .as_bytes()
                .first()
                .is_some_and(u8::is_ascii_alphanumeric)
            {
                continue;
            }
            let consumed_to_unit = lo.len() - tail.len();
            let mut end = consumed_to_unit;
            let mut target = String::new();
            let tail_trim = tail.trim_start();
            if let Some(t2) = tail_trim
                .strip_prefix("to ")
                .or_else(|| tail_trim.strip_prefix("on "))
            {
                let stop = [" and ", " with ", " plus ", " costing ", " at ", " for "]
                    .iter()
                    .filter_map(|sep| t2.find(sep))
                    .min()
                    .unwrap_or_else(|| t2.find([',', ';', '?', '!']).unwrap_or(t2.len()));
                target = t2[..stop].trim().to_string();
                end = lo.len() - t2.len() + stop;
            }
            return Some((days_f.round() as i64, pos, end, target));
        }
    }
    None
}

/// Parse a variation instruction (`"add 10 days to Site clearing and 50k"`).
#[must_use]
pub fn parse_variation(msg: &str) -> Option<ParsedVariation> {
    let lo = msg.to_ascii_lowercase();
    let (days, clause, rest, target) = if let Some((d, st, en, _)) = extract_add_days(&lo) {
        let orig_clause = msg[st..en].trim().to_string();
        let orig_target = orig_clause
            .find(" to ")
            .or_else(|| orig_clause.find(" on "))
            .map(|p| orig_clause[p + 4..].trim().to_string())
            .unwrap_or_default();
        let r = format!("{} {}", &msg[..st], &msg[en..]);
        (d, orig_clause, r, orig_target)
    } else {
        (0, String::new(), msg.to_string(), String::new())
    };
    let amount = money_in(&rest).unwrap_or(0.0);
    if days == 0 && (amount <= 0.0 || !amount.is_finite()) {
        return None;
    }
    let target = if target.is_empty() {
        let r_lo = rest.to_ascii_lowercase();
        r_lo.find(" on ")
            .or_else(|| r_lo.find(" to "))
            .map(|p| {
                let tail = &rest[p + 4..];
                let stop = tail.find([',', ';', '?', '!']).unwrap_or(tail.len());
                tail[..stop].trim().to_string()
            })
            .unwrap_or_default()
    } else {
        target
    };
    Some(ParsedVariation {
        days,
        clause,
        amount: if amount > 0.0 { amount } else { 0.0 },
        target,
    })
}

/// Compute the standard EAC methods (`cpi`, `cpispi`, `budget`, optional `bottomup`) and `tcpi_bac`.
#[must_use]
pub fn eac_methods(
    bac: f64,
    bcwp: f64,
    acwp: f64,
    cpi: f64,
    spi: Option<f64>,
    bottom_up_remaining: Option<f64>,
    bottom_up_time: Option<f64>,
) -> Option<EacMethodsResult> {
    if cpi <= 0.0 || !cpi.is_finite() || !acwp.is_finite() {
        return None;
    }
    let rem_work = bac - bcwp;
    let make_row = |key: &str, label: &str, formula: &str, pf: f64| -> EacMethodRow {
        let etc = rem_work * pf;
        let eac = acwp + etc;
        let vac = bac - eac;
        let tcpi = if etc.abs() > f64::EPSILON {
            Some(rem_work / etc)
        } else {
            None
        };
        EacMethodRow {
            key: key.to_string(),
            label: label.to_string(),
            formula: formula.to_string(),
            pf: Some(pf),
            eac,
            etc,
            vac,
            tcpi,
            time: None,
        }
    };
    let mut rows = vec![make_row(
        "cpi",
        "CPI method",
        "EAC = AC + (BAC − EV) / CPI",
        1.0 / cpi,
    )];
    if let Some(s) = spi.filter(|&v| v > 0.0 && v.is_finite()) {
        rows.push(make_row(
            "cpispi",
            "CPI × SPI method",
            "EAC = AC + (BAC − EV) / (CPI × SPI)",
            1.0 / (cpi * s),
        ));
    }
    rows.push(make_row(
        "budget",
        "Remaining at budget rate",
        "EAC = AC + (BAC − EV)",
        1.0,
    ));
    if let Some(rem) = bottom_up_remaining.filter(|v| v.is_finite()) {
        let e = acwp + rem;
        let etc = e - acwp;
        rows.push(EacMethodRow {
            key: "bottomup".to_string(),
            label: "Bottom-up (remaining work at plan rates)".to_string(),
            formula: "EAC = AC + remaining duration × resource rates (or the remaining share of a fixed cost) of the unfinished work".to_string(),
            pf: None,
            eac: e,
            etc,
            vac: bac - e,
            tcpi: if etc.abs() > f64::EPSILON {
                Some(rem_work / etc)
            } else {
                None
            },
            time: Some(bottom_up_time.unwrap_or(0.0)),
        });
    }
    let tcpi_bac = if bac - acwp > 0.0 {
        Some((bac - bcwp) / (bac - acwp))
    } else {
        None
    };
    Some(EacMethodsResult { rows, tcpi_bac })
}

/// Format `"YYYY-MM"` into `"Mon YYYY"` (e.g. `"2026-02"` -> `"Feb 2026"`).
#[must_use]
pub fn month_label(k: &str) -> String {
    const MON: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    if k.is_ascii()
        && k.len() >= 7
        && let Ok(m) = k[5..7].parse::<usize>()
        && (1..=12).contains(&m)
    {
        return format!("{} {}", MON[m - 1], &k[0..4]);
    }
    k.to_string()
}

/// Aggregate monthly cash-in (from payments) against monthly cash-out (early spend) with running cumulative net.
#[must_use]
pub fn cash_in_table(
    payments: &[PaymentForecastItem],
    spend_rows: &[(String, f64)],
) -> Vec<CashInRow> {
    let mut inn: BTreeMap<String, f64> = BTreeMap::new();
    let mut out: BTreeMap<String, f64> = BTreeMap::new();
    let mut months: BTreeSet<String> = BTreeSet::new();
    for (m, e) in spend_rows {
        out.insert(m.clone(), *e);
        months.insert(m.clone());
    }
    for p in payments {
        if let Some(ref f) = p.forecast
            && f.len() >= 7
        {
            let ym = f[0..7].to_string();
            *inn.entry(ym.clone()).or_insert(0.0) += p.amount;
            months.insert(ym);
        }
    }
    let mut cum = 0.0;
    months
        .into_iter()
        .map(|month| {
            let i = inn.get(&month).copied().unwrap_or(0.0);
            let o = out.get(&month).copied().unwrap_or(0.0);
            let net = i - o;
            cum += net;
            CashInRow {
                month,
                cash_in: i,
                cash_out: o,
                net,
                cum_net: cum,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_money_variations_eac_and_cashin() {
        assert_eq!(
            control_intent("Show EAC methods and TCPI"),
            Some("eacmethods")
        );
        assert_eq!(
            control_intent("Cash-flow forecast by month"),
            Some("cashflow")
        );
        assert_eq!(money_in("Add £50,000 for variation"), Some(50_000.0));
        assert_eq!(money_in("USD 1.2m"), Some(1_200_000.0));
        let v = parse_variation("add 10 days to Site clearing and 50k").unwrap();
        assert_eq!(v.days, 10);
        assert_eq!(v.amount, 50_000.0);
        assert_eq!(month_label("2026-02"), "Feb 2026");

        let eac = eac_methods(100_000.0, 40_000.0, 50_000.0, 0.8, Some(0.9), None, None).unwrap();
        assert_eq!(eac.rows.len(), 3);
        assert!((eac.rows[0].eac - 125_000.0).abs() < 1e-6);
    }
}
