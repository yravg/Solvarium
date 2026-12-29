//! Pure compute port of `app/src/agent/workflow/plannerCadence.ts` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Deterministic daily field-note parser, 48h/14d lookahead window builder,
//! 14d spread resource demand calculator, monthly Earned Value / funding tranche
//! calculator, and typed cadence input validation.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParsedFieldNote {
    pub kind: String,
    #[serde(rename = "actId")]
    pub act_id: String,
    #[serde(rename = "actName")]
    pub act_name: String,
    pub delta: i64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LookaheadActivity {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub status: String,
    #[serde(rename = "remainDays")]
    pub remain_days: f64,
    #[serde(rename = "startIso")]
    pub start_iso: String,
    #[serde(rename = "finishIso")]
    pub finish_iso: String,
    #[serde(rename = "totalFloatDays")]
    pub total_float_days: f64,
    pub critical: bool,
    pub resources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SpreadDemandRow {
    pub id: String,
    pub name: String,
    pub cap: f64,
    #[serde(rename = "peak14d")]
    pub peak_14d: f64,
    pub overloaded: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FundingTranchesSummary {
    pub count: usize,
    pub unlocked: i64,
    pub total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MonthlyEvaSummary {
    pub bac: i64,
    pub pv: i64,
    pub ev: i64,
    pub ac: i64,
    pub sv: i64,
    pub cv: i64,
    pub spi: f64,
    pub cpi: f64,
    pub eac: i64,
    pub vac: i64,
    pub tcpi: f64,
    #[serde(rename = "costCentresCount")]
    pub cost_centres_count: usize,
    #[serde(rename = "materialsCount")]
    pub materials_count: usize,
    #[serde(rename = "fundingTranches")]
    pub funding_tranches: FundingTranchesSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CadenceError {
    pub ok: bool,
    pub code: String,
    pub error: String,
}

/// Round to 2 decimal places matching JS `Math.round((Number(v) || 0) * 100) / 100`.
pub fn round2(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    ((v * 100.0).round()) / 100.0
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y, m, d)
}

fn parse_iso_ymd(iso: &str) -> Option<(i64, i64, i64)> {
    let parts: Vec<&str> = iso.trim().split('-').collect();
    if parts.len() != 3 {
        return None;
    }
    let y = parts[0].parse::<i64>().ok()?;
    let m = parts[1].parse::<i64>().ok()?;
    let d = parts[2].parse::<i64>().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some((y, m, d))
}

/// Add integer calendar days to an ISO `YYYY-MM-DD` date string.
/// Defaults to `2024-01-08` when `iso` is empty or invalid, matching `plannerCadence.ts`.
pub fn iso_add(iso: Option<&str>, days: f64) -> String {
    let base = iso.filter(|s| !s.trim().is_empty()).unwrap_or("2024-01-08");
    let (y, m, d) = parse_iso_ymd(base).unwrap_or((2024, 1, 8));
    let delta = if days.is_finite() { days.round() as i64 } else { 0 };
    let (ny, nm, nd) = civil_from_days(days_from_civil(y, m, d) + delta);
    format!("{ny:04}-{nm:02}-{nd:02}")
}

fn find_activity<'a>(acts: &'a [Value], token: &str) -> Option<&'a Value> {
    let clean = token.trim().trim_start_matches('#').trim();
    if clean.is_empty() {
        return None;
    }
    let clean_lo = clean.to_lowercase();
    acts.iter()
        .find(|a| {
            a.get("id")
                .and_then(|v| v.as_str())
                .is_some_and(|id| id.to_lowercase() == clean_lo)
        })
        .or_else(|| {
            acts.iter().find(|a| {
                a.get("name")
                    .and_then(|v| v.as_str())
                    .is_some_and(|name| name.to_lowercase().contains(&clean_lo))
            })
        })
}

fn parse_days_unit(tok: &str) -> bool {
    let lo = tok.to_lowercase();
    lo == "d" || lo == "day" || lo == "days"
}

fn parse_num_and_days(tokens: &[&str], idx: usize) -> Option<(i64, usize)> {
    let t = tokens.get(idx)?;
    if let Ok(n) = t.parse::<i64>()
        && let Some(u) = tokens.get(idx + 1)
            && parse_days_unit(u) {
                return Some((n, idx + 2));
            }
    // Handle attached e.g. "4d", "3days"
    let digit_end = t.find(|c: char| !c.is_ascii_digit()).unwrap_or(t.len());
    if digit_end > 0 && digit_end < t.len() {
        let num_part = &t[..digit_end];
        let unit_part = &t[digit_end..];
        if parse_days_unit(unit_part)
            && let Ok(n) = num_part.parse::<i64>() {
                return Some((n, idx + 1));
            }
    }
    None
}

fn is_ident_token(s: &str) -> bool {
    let stripped = s.strip_prefix('#').unwrap_or(s);
    !stripped.is_empty()
        && stripped
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Deterministic parser for daily field superintendent notes & planner shorthand.
/// Mirrors `parseDailyFieldNote(project, note)` in `plannerCadence.ts`.
pub fn parse_daily_field_note(project: &Value, note: &str) -> Option<ParsedFieldNote> {
    let text = note.trim();
    if text.is_empty() {
        return None;
    }
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let tokens: Vec<&str> = text.split_whitespace().collect();
    if tokens.is_empty() {
        return None;
    }

    let make_hit = |kind: &str, act: &Value, delta: i64| -> ParsedFieldNote {
        ParsedFieldNote {
            kind: kind.to_string(),
            act_id: act
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            act_name: act
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            delta,
            note: text.to_string(),
        }
    };

    // Pattern 1: "(add|allow) <N> d(ays)? (to | wow on | for wow on)? <target> (for ...)?"
    for i in 0..tokens.len() {
        let lo = tokens[i].to_lowercase();
        if (lo == "add" || lo == "allow")
            && let Some((days, mut next)) = parse_num_and_days(&tokens, i + 1) {
                if next < tokens.len() && tokens[next].eq_ignore_ascii_case("to") {
                    next += 1;
                } else if next + 2 < tokens.len()
                    && tokens[next].eq_ignore_ascii_case("for")
                    && tokens[next + 1].eq_ignore_ascii_case("wow")
                    && tokens[next + 2].eq_ignore_ascii_case("on")
                {
                    next += 3;
                } else if next + 1 < tokens.len()
                    && tokens[next].eq_ignore_ascii_case("wow")
                    && tokens[next + 1].eq_ignore_ascii_case("on")
                {
                    next += 2;
                }
                if next < tokens.len() {
                    let mut end = tokens.len();
                    for (j, tok) in tokens.iter().enumerate().skip(next) {
                        if tok.eq_ignore_ascii_case("for") {
                            end = j;
                            break;
                        }
                    }
                    let slice = &tokens[next..end];
                    if !slice.is_empty() && slice.len() <= 4 && slice.iter().all(|s| is_ident_token(s)) {
                        let target = slice.join(" ");
                        if let Some(act) = find_activity(acts, &target) {
                            return Some(make_hit("add_duration", act, days));
                        }
                    }
                }
            }
    }

    // Pattern 2: "(crash|shorten|accelerate) <target> (by)? <N> d(ays)?"
    for i in 0..tokens.len() {
        let lo = tokens[i].to_lowercase();
        if (lo == "crash" || lo == "shorten" || lo == "accelerate")
            && let Some(&tgt) = tokens.get(i + 1)
                && is_ident_token(tgt) {
                    let mut next = i + 2;
                    if next < tokens.len() && tokens[next].eq_ignore_ascii_case("by") {
                        next += 1;
                    }
                    if let Some((days, _)) = parse_num_and_days(&tokens, next)
                        && let Some(act) = find_activity(acts, tgt) {
                            return Some(make_hit("crash_duration", act, -days));
                        }
                }
    }

    // Pattern 3: "delay <target> (by)? <N> d(ays)?" or "<target> slip(s)? <N> d(ays)?"
    for i in 0..tokens.len() {
        if tokens[i].eq_ignore_ascii_case("delay")
            && let Some(&tgt) = tokens.get(i + 1)
                && is_ident_token(tgt) {
                    let mut next = i + 2;
                    if next < tokens.len() && tokens[next].eq_ignore_ascii_case("by") {
                        next += 1;
                    }
                    if let Some((days, _)) = parse_num_and_days(&tokens, next)
                        && let Some(act) = find_activity(acts, tgt) {
                            return Some(make_hit("slip_duration", act, days));
                        }
                }
        if is_ident_token(tokens[i])
            && let Some(&verb) = tokens.get(i + 1) {
                let vlo = verb.to_lowercase();
                if (vlo == "slip" || vlo == "slips")
                    && let Some((days, _)) = parse_num_and_days(&tokens, i + 2)
                        && let Some(act) = find_activity(acts, tokens[i]) {
                            return Some(make_hit("slip_duration", act, days));
                        }
            }
    }

    // Pattern 4: "^<target> (will be | is )?<N>% slower"
    if is_ident_token(tokens[0]) {
        let mut next = 1;
        if next + 1 < tokens.len()
            && tokens[next].eq_ignore_ascii_case("will")
            && tokens[next + 1].eq_ignore_ascii_case("be")
        {
            next += 2;
        } else if next < tokens.len() && tokens[next].eq_ignore_ascii_case("is") {
            next += 1;
        }
        if next + 1 < tokens.len() && tokens[next + 1].eq_ignore_ascii_case("slower")
            && let Some(pct_str) = tokens[next].strip_suffix('%')
                && let Ok(pct) = pct_str.parse::<f64>()
                    && let Some(act) = find_activity(acts, tokens[0]) {
                        let status = act.get("status").and_then(|v| v.as_str()).unwrap_or("");
                        let dur = act.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
                        let base = if status == "Active" {
                            act.get("remain").and_then(|v| v.as_f64()).unwrap_or(dur)
                        } else {
                            dur
                        };
                        let add = (base * (pct / 100.0)).round().max(1.0) as i64;
                        return Some(make_hit("productivity_loss", act, add));
                    }
    }

    None
}

fn cpm_map<'a>(cpm: &'a Value, primary: &str, fallback: &str) -> Option<&'a serde_json::Map<String, Value>> {
    cpm.get(primary)
        .and_then(|v| v.as_object())
        .or_else(|| cpm.get(fallback).and_then(|v| v.as_object()))
}

fn map_f64(map: Option<&serde_json::Map<String, Value>>, key: &str, default: f64) -> f64 {
    map.and_then(|m| m.get(key))
        .and_then(|v| v.as_f64())
        .filter(|v| v.is_finite())
        .unwrap_or(default)
}

/// Compute lookahead window activities matching `inWindow(horizonDays)` in `plannerCadence.ts`.
pub fn compute_lookahead_window(
    project: &Value,
    cpm: &Value,
    start_date: Option<&str>,
    horizon_days: f64,
) -> Result<Vec<LookaheadActivity>, String> {
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "project.activities must be an array".to_string())?;
    let day0 = start_date
        .filter(|s| !s.trim().is_empty())
        .or_else(|| project.get("startDate").and_then(|v| v.as_str()))
        .unwrap_or("2024-01-08");
    let dd = project
        .get("dataDate")
        .and_then(|v| v.as_f64())
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);
    let s_map = cpm_map(cpm, "S", "ES");
    let f_map = cpm_map(cpm, "F", "EF");
    let tf_map = cpm.get("TF").and_then(|v| v.as_object());

    let mut filtered: Vec<(&Value, f64, f64, f64)> = Vec::new();
    for a in acts {
        if a.get("status").and_then(|v| v.as_str()) == Some("Complete") {
            continue;
        }
        let dur = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
        if dur <= 0.0 {
            continue;
        }
        let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let s = map_f64(s_map, id, 0.0);
        let f = map_f64(f_map, id, 0.0);
        if s < dd + horizon_days && f > dd {
            let tf = map_f64(tf_map, id, 0.0);
            filtered.push((a, s, f, tf));
        }
    }
    filtered.sort_by(|a, b| {
        a.1.partial_cmp(&b.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.3.partial_cmp(&b.3).unwrap_or(std::cmp::Ordering::Equal))
    });

    Ok(filtered
        .into_iter()
        .map(|(a, s, f, tf)| {
            let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let wbs = a
                .get("wbs")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("General")
                .to_string();
            let status = a
                .get("status")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("NotStart")
                .to_string();
            let dur = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let remain_days = if status == "Active" {
                a.get("remain").and_then(|v| v.as_f64()).unwrap_or(dur)
            } else {
                dur
            };
            let tf_crit = tf_map
                .and_then(|m| m.get(&id))
                .and_then(|v| v.as_f64())
                .unwrap_or(1.0);
            let mut resources = Vec::new();
            if let Some(req) = a.get("req").and_then(|v| v.as_object()) {
                for (r, u) in req {
                    let qty = u.as_f64().unwrap_or(0.0);
                    if qty > 0.0 {
                        let q_str = if qty.fract() == 0.0 {
                            format!("{}", qty as i64)
                        } else {
                            format!("{qty}")
                        };
                        resources.push(format!("{r}:{q_str}"));
                    }
                }
            }
            LookaheadActivity {
                id,
                name,
                wbs,
                status,
                remain_days,
                start_iso: iso_add(Some(day0), s),
                finish_iso: iso_add(Some(day0), (f - 1.0).max(0.0)),
                total_float_days: tf,
                critical: tf_crit <= 0.0,
                resources,
            }
        })
        .collect())
}

/// Compute 14-day spread resource demand vs capacity matching `plannerCadence.ts`.
pub fn compute_spread_demand_14d(project: &Value, cpm: &Value) -> Result<Vec<SpreadDemandRow>, String> {
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "project.activities must be an array".to_string())?;
    let resources = project
        .get("resources")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let dd = project
        .get("dataDate")
        .and_then(|v| v.as_f64())
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);
    let makespan = cpm
        .get("makespan")
        .and_then(|v| v.as_f64())
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(dd + 14.0);
    let end_day = makespan.min(dd + 14.0);
    let s_map = cpm_map(cpm, "S", "ES");
    let f_map = cpm_map(cpm, "F", "EF");
    let open_acts: Vec<&Value> = acts
        .iter()
        .filter(|a| a.get("status").and_then(|v| v.as_str()) != Some("Complete"))
        .collect();

    let mut out = Vec::new();
    for r in resources {
        let rid = r.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let rname = r.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let cap = r
            .get("cap")
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite() && *v > 0.0)
            .unwrap_or(1.0);
        let mut peak = 0.0_f64;
        let mut t = dd;
        while t < end_day {
            let mut load = 0.0_f64;
            for a in &open_acts {
                let u = a
                    .get("req")
                    .and_then(|req| req.get(rid))
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);
                if u > 0.0 {
                    let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
                    let s = map_f64(s_map, aid, 0.0);
                    let f = map_f64(f_map, aid, 0.0);
                    if s <= t && f > t {
                        load += u;
                    }
                }
            }
            if load > peak {
                peak = load;
            }
            t += 1.0;
        }
        if peak > 0.0 {
            out.push(SpreadDemandRow {
                id: rid.to_string(),
                name: rname.to_string(),
                cap,
                peak_14d: peak,
                overloaded: peak > cap,
            });
        }
    }
    Ok(out)
}

/// Compute Earned Value, Cost Centres, Materials & Milestone Financing KPIs.
/// Exact port of `computeMonthlyCostAndEva(project, cpm)` in `plannerCadence.ts`.
pub fn compute_monthly_cost_and_eva(project: &Value, cpm: &Value) -> Result<MonthlyEvaSummary, String> {
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "project.activities must be an array".to_string())?;
    let dd = project
        .get("dataDate")
        .and_then(|v| v.as_f64())
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);
    let s_map = cpm_map(cpm, "S", "ES");
    let f_map = cpm_map(cpm, "F", "EF");
    let hpd = 10.0_f64;

    let mut rate_by_res: HashMap<&str, f64> = HashMap::new();
    if let Some(resources) = project.get("resources").and_then(|v| v.as_array()) {
        for r in resources {
            if let Some(id) = r.get("id").and_then(|v| v.as_str()) {
                let rate = r
                    .get("rate")
                    .and_then(|v| v.as_f64())
                    .filter(|v| v.is_finite() && *v != 0.0)
                    .unwrap_or(95.0);
                rate_by_res.insert(id, rate);
            }
        }
    }

    let mut bac = 0.0_f64;
    let mut pv = 0.0_f64;
    let mut ev = 0.0_f64;
    let mut ac = 0.0_f64;

    for a in acts {
        let dur = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
        if dur <= 0.0 {
            continue;
        }
        let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let mut res_daily = 0.0_f64;
        if let Some(req) = a.get("req").and_then(|v| v.as_object()) {
            for (rid, u) in req {
                let qty = u.as_f64().unwrap_or(0.0);
                let rate = rate_by_res.get(rid.as_str()).copied().unwrap_or(95.0);
                res_daily += qty * hpd * rate;
            }
        }
        let spider_cost = a
            .get("spider")
            .and_then(|s| s.get("costTotal"))
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite() && *v > 0.0);
        let direct_cost = a
            .get("cost")
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite() && *v > 0.0);
        let fixed_cost = a
            .get("fixedCost")
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite())
            .unwrap_or(0.0);
        let planned_act_cost = spider_cost
            .or(direct_cost)
            .unwrap_or_else(|| (res_daily * dur + fixed_cost).max(2500.0));
        bac += planned_act_cost;

        let s = map_f64(s_map, aid, 0.0);
        let f = map_f64(f_map, aid, s + dur).max(s + 1.0);
        let plan_share = if dd <= s {
            0.0
        } else if dd >= f {
            1.0
        } else {
            (dd - s) / (f - s)
        };
        pv += planned_act_cost * plan_share;

        let status = a.get("status").and_then(|v| v.as_str()).unwrap_or("");
        let phys_share = if status == "Complete" {
            1.0
        } else if status == "Active" {
            let remain = a.get("remain").and_then(|v| v.as_f64()).unwrap_or(dur);
            (1.0 - remain / dur.max(1.0)).clamp(0.05, 0.95)
        } else {
            0.0
        };
        ev += planned_act_cost * phys_share;

        let act_fact = a
            .get("spider")
            .and_then(|s| s.get("costFact"))
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite() && *v > 0.0)
            .or_else(|| {
                a.get("actualCost")
                    .and_then(|v| v.as_f64())
                    .filter(|v| v.is_finite() && *v > 0.0)
            })
            .unwrap_or(0.0);
        ac += if act_fact > 0.0 {
            act_fact
        } else {
            planned_act_cost * phys_share * 1.035
        };
    }

    let spi = if pv > 0.0 { round2(ev / pv) } else { 1.0 };
    let cpi = if ac > 0.0 { round2(ev / ac) } else { 1.0 };
    let eac = if cpi > 0.0 {
        (bac / cpi).round() as i64
    } else {
        bac.round() as i64
    };
    let vac = (bac - eac as f64).round() as i64;
    let tcpi = if (bac - ac) > 0.0 {
        round2((bac - ev) / (bac - ac))
    } else {
        1.0
    };

    let tranches = project
        .get("ext")
        .and_then(|e| e.get("F64"))
        .and_then(|f| f.get("tranches"))
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let mut total_funding = 0.0_f64;
    let mut unlocked_funding = 0.0_f64;
    for tr in tranches {
        let amt = tr
            .get("amount")
            .and_then(|v| v.as_f64())
            .filter(|v| v.is_finite())
            .unwrap_or(0.0);
        total_funding += amt;
        let act_ref = tr.get("act").and_then(|v| v.as_str()).unwrap_or("");
        if let Some(a) = acts
            .iter()
            .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(act_ref))
        {
            let complete = a.get("status").and_then(|v| v.as_str()) == Some("Complete");
            let f_val = f_map
                .and_then(|m| m.get(act_ref))
                .and_then(|v| v.as_f64())
                .unwrap_or(f64::INFINITY);
            if complete || f_val <= dd {
                unlocked_funding += amt;
            }
        }
    }

    let cost_centres_count = project
        .get("ext")
        .and_then(|e| e.get("F58"))
        .and_then(|f| f.get("centres"))
        .and_then(|v| v.as_array())
        .map_or(0, Vec::len);
    let materials_count = project
        .get("ext")
        .and_then(|e| e.get("F59"))
        .and_then(|f| f.get("materials"))
        .and_then(|v| v.as_array())
        .map_or(0, Vec::len);

    Ok(MonthlyEvaSummary {
        bac: bac.round() as i64,
        pv: pv.round() as i64,
        ev: ev.round() as i64,
        ac: ac.round() as i64,
        sv: (ev - pv).round() as i64,
        cv: (ev - ac).round() as i64,
        spi,
        cpi,
        eac,
        vac,
        tcpi,
        cost_centres_count,
        materials_count,
        funding_tranches: FundingTranchesSummary {
            count: tranches.len(),
            unlocked: unlocked_funding.round() as i64,
            total: total_funding.round() as i64,
        },
    })
}

/// Validate daily cadence input (typed refusal matching `plannerCadence.ts`).
pub fn validate_daily_input(project: Option<&Value>) -> Result<(), CadenceError> {
    let valid = project
        .and_then(|p| p.get("activities"))
        .and_then(|a| a.as_array())
        .is_some_and(|a| !a.is_empty());
    if !valid {
        return Err(CadenceError {
            ok: false,
            code: "NO_PROJECT".to_string(),
            error: "Daily planner cadence requires a valid project with activities.".to_string(),
        });
    }
    Ok(())
}

/// Validate weekly/monthly cadence versions input (typed refusal matching `plannerCadence.ts`).
pub fn validate_versions_input(versions: Option<&[Value]>, label: &str) -> Result<(), CadenceError> {
    let valid = versions.is_some_and(|vs| {
        vs.len() >= 2 && vs.iter().all(|v| v.get("project").is_some_and(|p| p.is_object()))
    });
    if !valid {
        return Err(CadenceError {
            ok: false,
            code: "NEED_VERSIONS".to_string(),
            error: format!("{label} requires at least 2 schedule versions."),
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn field_note_parsing_all_four_patterns() {
        let proj = json!({
            "activities": [
                {"id": "B", "name": "Riser Pull-In", "dur": 10, "status": "NotStart"},
                {"id": "INT-CAB", "name": "Cable Pull", "dur": 12, "status": "Active", "remain": 8}
            ]
        });
        let p1 = parse_daily_field_note(&proj, "Add 4 days to #B for waiting on weather").unwrap();
        assert_eq!(p1.kind, "add_duration");
        assert_eq!(p1.act_id, "B");
        assert_eq!(p1.delta, 4);

        let p2 = parse_daily_field_note(&proj, "Crash #INT-CAB by 3 days").unwrap();
        assert_eq!(p2.kind, "crash_duration");
        assert_eq!(p2.delta, -3);

        let p3 = parse_daily_field_note(&proj, "#B slips 5 days").unwrap();
        assert_eq!(p3.kind, "slip_duration");
        assert_eq!(p3.delta, 5);

        let p4 = parse_daily_field_note(&proj, "#INT-CAB 25% slower").unwrap();
        assert_eq!(p4.kind, "productivity_loss");
        assert_eq!(p4.delta, 2);

        assert!(parse_daily_field_note(&proj, "   ").is_none());
        assert!(parse_daily_field_note(&proj, "Unrecognized chatter").is_none());
    }

    #[test]
    fn monthly_eva_and_lookahead_and_malformed_inputs() {
        let proj = json!({
            "startDate": "2024-01-08",
            "dataDate": 10,
            "resources": [{"id": "HLV", "name": "Heavy Lift Vessel", "cap": 1, "rate": 200}],
            "activities": [
                {"id": "A1", "name": "Mob", "wbs": "W1", "dur": 10, "status": "Complete", "req": {"HLV": 1}},
                {"id": "A2", "name": "Lift", "wbs": "W2", "dur": 10, "status": "Active", "remain": 5, "req": {"HLV": 2}}
            ],
            "ext": {
                "F58": {"centres": [{"id": "C1"}]},
                "F59": {"materials": [{"id": "M1"}, {"id": "M2"}]},
                "F64": {"tranches": [{"act": "A1", "amount": 50000}, {"act": "A2", "amount": 100000}]}
            }
        });
        let cpm = json!({
            "makespan": 20,
            "S": {"A1": 0, "A2": 10},
            "F": {"A1": 10, "A2": 20},
            "TF": {"A1": 0, "A2": 0}
        });
        let win = compute_lookahead_window(&proj, &cpm, None, 14.0).unwrap();
        assert_eq!(win.len(), 1);
        assert_eq!(win[0].id, "A2");
        assert_eq!(win[0].start_iso, "2024-01-18");
        assert!(win[0].critical);

        let demand = compute_spread_demand_14d(&proj, &cpm).unwrap();
        assert_eq!(demand.len(), 1);
        assert!(demand[0].overloaded);
        assert_eq!(demand[0].peak_14d, 2.0);

        let eva = compute_monthly_cost_and_eva(&proj, &cpm).unwrap();
        assert_eq!(eva.bac, 60000);
        assert_eq!(eva.pv, 20000);
        assert_eq!(eva.ev, 40000);
        assert_eq!(eva.funding_tranches.unlocked, 50000);
        assert_eq!(eva.funding_tranches.total, 150000);

        assert!(validate_daily_input(None).is_err());
        assert!(validate_versions_input(Some(&[json!({})]), "Weekly").is_err());
        assert!(compute_monthly_cost_and_eva(&json!({}), &cpm).is_err());
    }
}
