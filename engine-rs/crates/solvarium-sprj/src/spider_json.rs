//! Spider Project Layout JSON (`ProjTabJSONExport`) parser, calendar model, source reducer,
//! fingerprints, cp1251 mojibake repair, SPSC tab-text writer, and JSON round-trip utilities
//! (`app/src/io/spider.js`).

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

pub const MS_DAY: i64 = 86_400_000;
pub const SPIDER_SOURCE_SOFT_CHARS: usize = 600_000;
pub const SPIDER_SOURCE_MAX_CHARS: usize = 1_200_000;

pub const SPIDER_REF_COLS: &[&str] = &[
    "PesCode", "PesVer", "PesPath", "ExpCode", "ExpVer", "ExpPath", "OptCode", "OptVer", "OptPath",
];

pub const SPIDER_VIRTUAL: &[&str] = &["00Str", "00Fin"];

pub const KEEP_WHOLE: &[&str] = &[
    "weeks",
    "days",
    "calendars",
    "excepts",
    "calendarsExcepts",
    "workInterruptions",
];

const DAY_KEYS: [&str; 7] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/// Typed error for malformed Spider JSON inputs (zero panics).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SpiderJsonError {
    InvalidJson(String),
    NotObject,
}

impl fmt::Display for SpiderJsonError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidJson(e) => write!(f, "invalid Spider JSON: {e}"),
            Self::NotObject => {
                write!(
                    f,
                    "not a Spider export: expected a JSON object whose tables are arrays of rows"
                )
            }
        }
    }
}

impl std::error::Error for SpiderJsonError {}

/// Parse Spider JSON text (stripping leading UTF-8 BOM if present).
pub fn parse_spider_json(text: &str) -> Result<Value, SpiderJsonError> {
    let clean = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    serde_json::from_str(clean).map_err(|e| SpiderJsonError::InvalidJson(e.to_string()))
}

// --- UTC calendar date helpers (Howard Hinnant algorithm) ---

fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - if m <= 2 { 1 } else { 0 };
    let era = y.div_euclid(400);
    let yoe = (y - era * 400) as u64;
    let m = u64::from(m);
    let d = u64::from(d);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y as i32, m as u32, d as u32)
}

fn is_leap_year(y: i32) -> bool {
    (y % 4 == 0 && y % 100 != 0) || (y % 400 == 0)
}

fn days_in_month(y: i32, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(y) {
                29
            } else {
                28
            }
        }
        _ => 30,
    }
}

fn utc_ms_from_ymdhms(y: i32, mo: u32, d: u32, hh: u32, mm: u32, ss: u32) -> i64 {
    let days = days_from_civil(y, mo, d);
    days * MS_DAY + i64::from(hh) * 3_600_000 + i64::from(mm) * 60_000 + i64::from(ss) * 1_000
}

fn ymdhms_from_utc_ms(ms: i64) -> (i32, u32, u32, u32, u32, u32) {
    let days = ms.div_euclid(MS_DAY);
    let rem = ms.rem_euclid(MS_DAY) / 1000;
    let hh = (rem / 3600) as u32;
    let mm = ((rem % 3600) / 60) as u32;
    let ss = (rem % 60) as u32;
    let (y, mo, d) = civil_from_days(days);
    (y, mo, d, hh, mm, ss)
}

/// Parse Spider date `"MM/DD/YY  HH:MM:SS"` (or 4-digit year, optional seconds) to UTC ms.
pub fn parse_spider_date(s: &str) -> Option<i64> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut parts = trimmed.split_whitespace();
    let date_part = parts.next()?;
    let time_part = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let d_segs: Vec<&str> = date_part.split('/').collect();
    if d_segs.len() != 3 {
        return None;
    }
    if !(1..=2).contains(&d_segs[0].len())
        || !(1..=2).contains(&d_segs[1].len())
        || !(2..=4).contains(&d_segs[2].len())
    {
        return None;
    }
    let mo: i32 = d_segs[0].parse().ok()?;
    let day: i32 = d_segs[1].parse().ok()?;
    let mut y: i32 = d_segs[2].parse().ok()?;
    if y < 100 {
        y += if y < 70 { 2000 } else { 1900 };
    }
    let t_segs: Vec<&str> = time_part.split(':').collect();
    if t_segs.len() != 2 && t_segs.len() != 3 {
        return None;
    }
    if !(1..=2).contains(&t_segs[0].len()) || t_segs[1].len() != 2 {
        return None;
    }
    if t_segs.len() == 3 && t_segs[2].len() != 2 {
        return None;
    }
    let hh: i64 = t_segs[0].parse().ok()?;
    let mm: i64 = t_segs[1].parse().ok()?;
    let ss: i64 = if t_segs.len() == 3 {
        t_segs[2].parse().ok()?
    } else {
        0
    };
    if !(1..=12).contains(&mo) || !(1..=31).contains(&day) {
        return None;
    }
    let days = days_from_civil(y, mo as u32, day as u32);
    Some(days * MS_DAY + hh * 3_600_000 + mm * 60_000 + ss * 1_000)
}

/// Format UTC ms as Spider date `"MM/DD/YY  HH:MM:SS"` (two spaces between date and time).
pub fn format_spider_date(ms: i64) -> String {
    let (y, mo, d, hh, mm, ss) = ymdhms_from_utc_ms(ms);
    let yy = y.rem_euclid(100);
    format!("{mo:02}/{d:02}/{yy:02}  {hh:02}:{mm:02}:{ss:02}")
}

/// Add `k * n` Spider recurrence units (`Year`, `Month`, `Week`, `Day`, `Hour`) to `ms`.
/// Clips month ends (e.g. Feb 29 -> Feb 28). Returns `None` for unknown units.
pub fn add_spider_period(ms: i64, k: i64, n: i64, unit: &str) -> Option<i64> {
    let u = unit.trim().to_ascii_lowercase();
    let delta = n.checked_mul(k)?;
    match u.as_str() {
        "week" => ms.checked_add(delta.checked_mul(7 * MS_DAY)?),
        "day" => ms.checked_add(delta.checked_mul(MS_DAY)?),
        "hour" => ms.checked_add(delta.checked_mul(3_600_000)?),
        "year" | "month" => {
            let (y, mo, d, hh, mm, ss) = ymdhms_from_utc_ms(ms);
            let mo0 = i64::from(mo - 1) + if u == "year" { 12 * delta } else { delta };
            let ny = y + mo0.div_euclid(12) as i32;
            let nmo = (mo0.rem_euclid(12) + 1) as u32;
            let nd = d.min(days_in_month(ny, nmo));
            Some(utc_ms_from_ymdhms(ny, nmo, nd, hh, mm, ss))
        }
        _ => None,
    }
}

/// Intersect two lists of `[startMin, endMin]` shift intervals, sorted by start.
pub fn intersect_shifts(a: &[(i32, i32)], b: &[(i32, i32)]) -> Vec<(i32, i32)> {
    if a.is_empty() || b.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for &(s1, e1) in a {
        for &(s2, e2) in b {
            let s = s1.max(s2);
            let e = e1.min(e2);
            if e > s {
                out.push((s, e));
            }
        }
    }
    out.sort_by_key(|&(s, _)| s);
    out
}

fn merge_overlap(mut iv: Vec<(i32, i32)>) -> Vec<(i32, i32)> {
    iv.sort_by_key(|&(s, _)| s);
    let mut out: Vec<(i32, i32)> = Vec::new();
    for (s, f) in iv {
        if let Some(last) = out.last_mut()
            && s < last.1
        {
            if f > last.1 {
                last.1 = f;
            }
            continue;
        }
        out.push((s, f));
    }
    out
}

fn val_str(v: Option<&Value>, def: &str) -> String {
    match v {
        None | Some(Value::Null) => def.to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => other.to_string(),
    }
}

fn val_num(v: Option<&Value>, def: f64) -> f64 {
    match v {
        None | Some(Value::Null) => def,
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()).unwrap_or(def),
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                def
            } else {
                t.parse::<f64>()
                    .ok()
                    .filter(|x| x.is_finite())
                    .unwrap_or(def)
            }
        }
        _ => def,
    }
}

fn hm_min(v: Option<&Value>) -> Option<i32> {
    let s = val_str(v, "");
    let t = s.trim();
    let mut parts = t.split(':');
    let h_str = parts.next()?;
    let m_str = parts.next()?;
    if !(1..=2).contains(&h_str.len()) || m_str.len() < 2 {
        return None;
    }
    let h: i32 = h_str.parse().ok()?;
    let m: i32 = m_str.get(0..2)?.parse().ok()?;
    Some(h * 60 + m)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderWeek {
    pub code: String,
    pub name: String,
    pub hours: [f64; 7],
    pub days: [Vec<[i32; 2]>; 7],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderRepeat {
    pub n: i64,
    pub unit: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderCalendarException {
    pub code: String,
    pub name: String,
    pub start: i64,
    pub fin: i64,
    #[serde(rename = "weekCode")]
    pub week_code: String,
    pub repeat: Option<SpiderRepeat>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderCalendar {
    pub code: String,
    pub name: String,
    #[serde(rename = "weekCode")]
    pub week_code: String,
    #[serde(rename = "meanWorkDay")]
    pub mean_work_day: f64,
    pub hours: [f64; 7],
    pub main: bool,
    pub exceptions: Vec<SpiderCalendarException>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderCalendarModel {
    pub weeks: BTreeMap<String, SpiderWeek>,
    pub calendars: BTreeMap<String, SpiderCalendar>,
    pub resources: BTreeMap<String, String>,
    pub assigns: BTreeMap<String, Vec<String>>,
    #[serde(rename = "defaultCal")]
    pub default_cal: Option<String>,
}

/// Read the full Spider minute-CPM calendar model (`readSpiderCalendarModel`).
pub fn read_spider_calendar_model(
    sp: &Value,
) -> Result<(SpiderCalendarModel, Vec<String>), SpiderJsonError> {
    if !sp.is_object() {
        return Err(SpiderJsonError::NotObject);
    }
    let mut warnings = Vec::new();
    let empty: Vec<Value> = Vec::new();
    let week_list = sp["weeks"].as_array().unwrap_or(&empty);
    let week_rows: HashMap<String, &Value> = week_list
        .iter()
        .map(|w| (val_str(w.get("Code"), ""), w))
        .collect();

    let mut ivals: HashMap<String, HashMap<usize, Vec<(i32, i32)>>> = HashMap::new();
    for d in sp["days"].as_array().unwrap_or(&empty) {
        let n = val_num(d.get("DayNumber"), 0.0) as i32;
        let s = hm_min(d.get("Start"));
        let mut f = hm_min(d.get("Fin"));
        if !(1..=7).contains(&n) {
            continue;
        }
        let (Some(s), Some(mut f_val)) = (s, f.take()) else {
            continue;
        };
        if f_val == 0 {
            f_val = 1440;
        }
        if f_val <= s {
            continue;
        }
        let wc = val_str(d.get("WeekCode"), "");
        let wd = ((n + 5) % 7) as usize;
        ivals
            .entry(wc)
            .or_default()
            .entry(wd)
            .or_default()
            .push((s, f_val));
    }

    let mut weeks: BTreeMap<String, SpiderWeek> = BTreeMap::new();
    weeks.insert(
        "0".to_string(),
        SpiderWeek {
            code: "0".to_string(),
            name: "Blank week".to_string(),
            hours: [0.0; 7],
            days: Default::default(),
        },
    );

    let add_week =
        |weeks: &mut BTreeMap<String, SpiderWeek>, code: &str, name: &str, hours_row: &Value| {
            if weeks.contains_key(code) {
                return;
            }
            let mut hours = [0.0_f64; 7];
            for (i, k) in DAY_KEYS.iter().enumerate() {
                hours[i] = val_num(hours_row.get(*k), 0.0);
            }
            let mut days: [Vec<[i32; 2]>; 7] = Default::default();
            for (wd, &h) in hours.iter().enumerate() {
                if let Some(list) = ivals.get(code).and_then(|m| m.get(&wd)) {
                    days[wd] = merge_overlap(list.clone())
                        .into_iter()
                        .map(|(s, e)| [s, e])
                        .collect();
                } else if h > 0.0 {
                    let mins = (h * 60.0).round() as i32;
                    let start = 480.min(1440 - mins);
                    days[wd] = vec![[start, start + mins]];
                }
            }
            weeks.insert(
                code.to_string(),
                SpiderWeek {
                    code: code.to_string(),
                    name: name.to_string(),
                    hours,
                    days,
                },
            );
        };

    for w in week_list {
        let code = val_str(w.get("Code"), "");
        let name = val_str(w.get("Name"), &code);
        add_week(&mut weeks, &code, &name, w);
    }

    let exc_rows: HashMap<String, &Value> = sp["excepts"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .filter(|e| !val_str(e.get("f_IsRisk"), "No").eq_ignore_ascii_case("yes"))
        .map(|e| (val_str(e.get("Code"), ""), e))
        .collect();

    let mut exc_by_cal: HashMap<String, Vec<String>> = HashMap::new();
    for ce in sp["calendarsExcepts"].as_array().unwrap_or(&empty) {
        exc_by_cal
            .entry(val_str(ce.get("Calen"), ""))
            .or_default()
            .push(val_str(ce.get("Except"), ""));
    }

    let mut calendars: BTreeMap<String, SpiderCalendar> = BTreeMap::new();
    let mut cal_order: Vec<String> = Vec::new();
    for c in sp["calendars"].as_array().unwrap_or(&empty) {
        let code = val_str(c.get("Code"), "");
        let mut wc = val_str(c.get("WeekCode"), "");
        if wc.is_empty() || (!weeks.contains_key(&wc) && !ivals.contains_key(&wc)) {
            wc = format!("~{code}");
            let nm = val_str(c.get("Name"), &code);
            add_week(&mut weeks, &wc, &nm, c);
        } else {
            let nm = val_str(c.get("WeekName"), &wc);
            add_week(&mut weeks, &wc, &nm, c);
        }
        let wk_hours = weeks[&wc].hours;
        let worked: Vec<f64> = wk_hours.iter().copied().filter(|&h| h > 0.0).collect();
        let mwd_c = val_num(c.get("MeanWorkDay"), 0.0);
        let mwd_w = week_rows
            .get(&wc)
            .map(|r| val_num(r.get("MeanWorkDay"), 0.0))
            .unwrap_or(0.0);
        let mean_work_day = if mwd_c != 0.0 {
            mwd_c
        } else if mwd_w != 0.0 {
            mwd_w
        } else if !worked.is_empty() {
            worked.iter().sum::<f64>() / (worked.len() as f64)
        } else {
            8.0
        };

        let mut codes: Vec<String> = exc_by_cal.get(&code).cloned().unwrap_or_default();
        for part in val_str(c.get("ContentCodes"), "").split('|') {
            let t = part.trim();
            if !t.is_empty() {
                codes.push(t.to_string());
            }
        }
        let mut seen_ec: HashSet<String> = HashSet::new();
        let mut exceptions = Vec::new();
        for ec in codes {
            if !seen_ec.insert(ec.clone()) {
                continue;
            }
            let Some(&e) = exc_rows.get(&ec) else {
                continue;
            };
            let a = parse_spider_date(&val_str(e.get("Start"), ""));
            let b = parse_spider_date(&val_str(e.get("Fin"), ""));
            let (Some(a_ms), Some(b_ms)) = (a, b) else {
                warnings.push(format!(
                    "calendar {code}: exception {ec} has an unreadable Start/Fin, ignored"
                ));
                continue;
            };
            let mut week_code = val_str(e.get("WeekCode"), "0");
            if week_code.is_empty() {
                week_code = "0".to_string();
            }
            if !weeks.contains_key(&week_code) {
                let empty_obj = json!({});
                let wr = week_rows.get(&week_code).copied().unwrap_or(&empty_obj);
                let nm = val_str(e.get("WeekName"), &week_code);
                add_week(&mut weeks, &week_code, &nm, wr);
                if !week_rows.contains_key(&week_code) && !ivals.contains_key(&week_code) {
                    warnings.push(format!(
                        "calendar {code}: exception {ec} uses unknown week {week_code}, treated as non-working"
                    ));
                    week_code = "0".to_string();
                }
            }
            let n = val_num(e.get("f_ExPeriod"), 0.0) as i64;
            let unit = val_str(e.get("f_ExPeriodUnit"), "Year");
            let (_, _, _, ah, am, _) = ymdhms_from_utc_ms(a_ms);
            let (_, _, _, bh, bm, _) = ymdhms_from_utc_ms(b_ms);
            if ah + am + bh + bm > 0 {
                warnings.push(format!(
                    "calendar {code}: exception {ec} has a part-day boundary, applied to whole days"
                ));
            }
            exceptions.push(SpiderCalendarException {
                code: ec.clone(),
                name: val_str(e.get("Name"), &ec),
                start: a_ms,
                fin: b_ms,
                week_code,
                repeat: if n > 0 {
                    Some(SpiderRepeat { n, unit })
                } else {
                    None
                },
            });
        }
        cal_order.push(code.clone());
        calendars.insert(
            code.clone(),
            SpiderCalendar {
                code: code.clone(),
                name: val_str(c.get("Name"), &code),
                week_code: wc,
                mean_work_day,
                hours: wk_hours,
                main: val_str(c.get("Main"), "") == "Main",
                exceptions,
            },
        );
    }

    let mut resources: BTreeMap<String, String> = BTreeMap::new();
    for r in sp["resources"].as_array().unwrap_or(&empty) {
        let cal = val_str(r.get("Calen"), "");
        if !cal.is_empty() {
            resources.insert(val_str(r.get("Code"), ""), cal);
        }
    }

    let mut assigns: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for asg in sp["assigns"].as_array().unwrap_or(&empty) {
        let op = val_str(asg.get("OperCode"), "");
        let rc = val_str(asg.get("ResCode"), "");
        if op.is_empty() || rc.is_empty() {
            continue;
        }
        let list = assigns.entry(op).or_default();
        if !list.contains(&rc) {
            list.push(rc);
        }
    }

    let obs_cal = sp["obsCont"]
        .as_array()
        .and_then(|a| a.first())
        .map(|o| val_str(o.get("Calen"), ""))
        .unwrap_or_default();
    let default_cal = if !obs_cal.is_empty() && calendars.contains_key(&obs_cal) {
        Some(obs_cal)
    } else {
        cal_order
            .iter()
            .find(|c| calendars[*c].main)
            .cloned()
            .or_else(|| cal_order.first().cloned())
    };

    Ok((
        SpiderCalendarModel {
            weeks,
            calendars,
            resources,
            assigns,
            default_cal,
        },
        warnings,
    ))
}

fn fnv1a_32_utf16(text: &str) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for unit in text.encode_utf16() {
        h ^= u32::from(unit);
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

/// Exact FNV-1a fingerprint of a day-grid project matching `spiderFingerprint(project)`.
pub fn spider_fingerprint(project: &Value) -> String {
    let empty: Vec<Value> = Vec::new();
    let acts = project["activities"].as_array().unwrap_or(&empty);
    let mut items = Vec::with_capacity(acts.len());
    for a in acts {
        let preds: Vec<Value> = a["preds"]
            .as_array()
            .unwrap_or(&empty)
            .iter()
            .map(|p| {
                let ty = p["type"].as_str().filter(|s| !s.is_empty()).unwrap_or("FS");
                let lag = if p["lag"].is_null() || p["lag"].as_f64() == Some(0.0) {
                    json!(0)
                } else {
                    p["lag"].clone()
                };
                json!([p["id"], ty, lag])
            })
            .collect();
        let mut entry = vec![
            a["id"].clone(),
            a["dur"].clone(),
            a["cal"].clone(),
            if a["cstr"].is_null() {
                Value::Null
            } else {
                a["cstr"].clone()
            },
            Value::Array(preds),
        ];
        if !a["cstr2"].is_null() && a.get("cstr2").is_some() {
            entry.push(a["cstr2"].clone());
        }
        items.push(Value::Array(entry));
    }
    let text = serde_json::to_string(&items).unwrap_or_default();
    let h = fnv1a_32_utf16(&text);
    format!("{h:08x}:{}", acts.len())
}

/// Exact FNV-1a resource fingerprint matching `spiderResourceFingerprint(project)`.
pub fn spider_resource_fingerprint(project: &Value) -> String {
    let empty: Vec<Value> = Vec::new();
    let rsrcs: Vec<Value> = project["resources"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .map(|r| json!([r["id"], r["cap"]]))
        .collect();
    let acts: Vec<Value> = project["activities"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .map(|a| {
            let mut req_pairs: Vec<(String, Value)> = a["req"]
                .as_object()
                .map(|m| {
                    m.iter()
                        .filter(|(_, v)| v.as_f64().unwrap_or(0.0) > 0.0)
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect()
                })
                .unwrap_or_default();
            req_pairs.sort_by(|a, b| a.0.cmp(&b.0));
            let pairs_json: Vec<Value> =
                req_pairs.into_iter().map(|(k, v)| json!([k, v])).collect();
            json!([a["id"], pairs_json])
        })
        .collect();
    let text = serde_json::to_string(&json!([rsrcs, acts])).unwrap_or_default();
    let h = fnv1a_32_utf16(&text);
    format!("{h:08x}")
}

/// Load (%) of one Spider `assigns` row matching `spiderLoad(r)`.
pub fn spider_load(row: &Value) -> f64 {
    if let Some(v) = row.get("Load") {
        let s = val_str(Some(v), "");
        if let Ok(l) = s.trim().parse::<f64>()
            && l.is_finite()
        {
            return l;
        }
        if s.is_empty() {
            return 0.0;
        }
    }
    if let Some(lp) = row.get("LoadPlan")
        && let Ok(v) = val_str(Some(lp), "").trim().parse::<f64>()
        && v == 0.0
    {
        return 0.0;
    }
    100.0
}

fn has_non_empty(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::String(s)) => !s.trim().is_empty(),
        Some(_) => true,
    }
}

fn is_var_activity(act: &Value) -> bool {
    if act.is_null() || !act.is_object() {
        return false;
    }
    let dph = val_str(act.get("DPH"), "");
    let split = val_str(act.get("Split"), "");
    !dph.eq_ignore_ascii_case("productivity") && split != "Yes"
}

/// Variable-load floor matching `spiderVarMin(r, act)`.
pub fn spider_var_min(row: &Value, act: &Value) -> Option<f64> {
    if !row.is_object()
        || !val_str(row.get("Variable"), "").eq_ignore_ascii_case("yes")
        || !is_var_activity(act)
    {
        return None;
    }
    if !has_non_empty(row.get("NumberMin")) {
        return None;
    }
    let nr =
        |v: Option<&Value>, d: f64| -> f64 { if has_non_empty(v) { val_num(v, d) } else { d } };
    let n = nr(row.get("Number"), 1.0);
    let l = nr(row.get("Load"), 100.0);
    let lo = nr(row.get("NumberMin"), n) * nr(row.get("LoadMin"), l) / 100.0;
    if lo > 1e-9 && lo < n * l / 100.0 - 1e-9 {
        Some(lo)
    } else {
        None
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderVariableLoadItem {
    pub activity: String,
    pub resource: String,
    pub covered: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderVariableLoadResult {
    pub n: usize,
    pub items: Vec<SpiderVariableLoadItem>,
}

/// Variable-load audit matching `spiderVariableLoad(input, mode)`.
pub fn spider_variable_load(
    sp: &Value,
    mode: &str,
) -> Result<SpiderVariableLoadResult, SpiderJsonError> {
    if !sp.is_object() {
        return Err(SpiderJsonError::NotObject);
    }
    let empty: Vec<Value> = Vec::new();
    let acts: HashMap<String, &Value> = sp["activities"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .map(|a| (val_str(a.get("Code"), ""), a))
        .collect();
    let mut items = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for (tbl, key) in [("assigns", "ResCode"), ("assignsResourcesMults", "Code")] {
        for r in sp[tbl].as_array().unwrap_or(&empty) {
            if !val_str(r.get("Variable"), "").eq_ignore_ascii_case("yes") {
                continue;
            }
            let op = val_str(r.get("OperCode"), "");
            let Some(&a) = acts.get(&op) else {
                continue;
            };
            let res_code = val_str(r.get(key), "");
            let k = format!("{tbl}|{op}|{res_code}");
            if seen.insert(k) {
                let covered = if tbl == "assigns" {
                    is_var_activity(a) && has_non_empty(r.get("NumberMin"))
                } else {
                    let l = if has_non_empty(r.get("Load")) {
                        val_num(r.get("Load"), 100.0)
                    } else {
                        100.0
                    };
                    let lo = if has_non_empty(r.get("LoadMin")) {
                        val_num(r.get("LoadMin"), f64::NAN)
                    } else {
                        f64::NAN
                    };
                    (mode == "spider" || mode == "extend")
                        && is_var_activity(a)
                        && lo > 0.0
                        && l > 0.0
                        && lo < l
                };
                items.push(SpiderVariableLoadItem {
                    activity: op,
                    resource: res_code,
                    covered,
                });
            }
        }
    }
    Ok(SpiderVariableLoadResult {
        n: items.len(),
        items,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderStaleExport {
    #[serde(rename = "dataDate")]
    pub data_date: i64,
    #[serde(rename = "exportedStart")]
    pub exported_start: i64,
    pub n: usize,
    pub of: usize,
}

/// Detect stale Spider exports whose not-started activities start before `CurTime`.
pub fn spider_stale_export(sp: &Value) -> Result<Option<SpiderStaleExport>, SpiderJsonError> {
    if !sp.is_object() {
        return Err(SpiderJsonError::NotObject);
    }
    let cur = sp
        .get("project")
        .and_then(|p| p.get("CurTime"))
        .map(|v| val_num(Some(v), 0.0))
        .unwrap_or(0.0);
    if !cur.is_finite() || cur == 0.0 {
        return Ok(None);
    }
    let dd = (cur * 1000.0) as i64;
    let empty: Vec<Value> = Vec::new();
    let mut n = 0usize;
    let mut of = 0usize;
    let mut first = i64::MAX;
    for a in sp["activities"].as_array().unwrap_or(&empty) {
        let code = val_str(a.get("Code"), "");
        if SPIDER_VIRTUAL.contains(&code.as_str())
            || has_non_empty(a.get("FactStart"))
            || has_non_empty(a.get("FactFin"))
        {
            continue;
        }
        let date_str = if has_non_empty(a.get("AsapStart")) {
            val_str(a.get("AsapStart"), "")
        } else {
            val_str(a.get("Start"), "")
        };
        let Some(ms) = parse_spider_date(&date_str) else {
            continue;
        };
        of += 1;
        if ms < first {
            first = ms;
        }
        if ms < dd - MS_DAY {
            n += 1;
        }
    }
    if of > 0 && 2 * n >= of {
        Ok(Some(SpiderStaleExport {
            data_date: dd,
            exported_start: first,
            n,
            of,
        }))
    } else {
        Ok(None)
    }
}

fn is_mojibake_char(c: char) -> bool {
    let cp = c as u32;
    cp == 0x00A8 || cp == 0x00B8 || (0x00C0..=0x00FF).contains(&cp)
}

fn decode_cp1251_byte(b: u8) -> char {
    match b {
        0xA8 => '\u{0401}',
        0xB8 => '\u{0451}',
        0xC0..=0xFF => char::from_u32(0x0410 + u32::from(b - 0xC0)).unwrap_or('\u{FFFD}'),
        _ => char::from(b),
    }
}

/// Repair cp1251-read-as-cp1252 Cyrillic mojibake runs (`/[¨¸À-ÿ]{2,}/g`).
pub fn fix_cyrillic_str(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < chars.len() {
        if is_mojibake_char(chars[i]) {
            let start = i;
            while i < chars.len() && is_mojibake_char(chars[i]) {
                i += 1;
            }
            if i - start >= 2 {
                for &c in &chars[start..i] {
                    out.push(decode_cp1251_byte(c as u8));
                }
            } else {
                out.push(chars[start]);
            }
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }
    out
}

fn fix_cyrillic_obj(map: &Map<String, Value>) -> Value {
    let mut out = Map::with_capacity(map.len());
    for (k, v) in map {
        let nv = match v {
            Value::String(s) => Value::String(fix_cyrillic_str(s)),
            other => other.clone(),
        };
        out.insert(k.clone(), nv);
    }
    Value::Object(out)
}

/// Repair cp1251 mojibake and normalize top-level table shapes matching `repairSpiderText(sp)`.
pub fn repair_spider_text(sp: &Value) -> Result<Value, SpiderJsonError> {
    let Some(obj) = sp.as_object() else {
        return Err(SpiderJsonError::NotObject);
    };
    const OBJECT_KEYS: &[&str] = &["project", "schedmate"];
    const ROW_TABLES: &[&str] = &[
        "weeks",
        "days",
        "calendars",
        "excepts",
        "calendarsExcepts",
        "activities",
        "links",
        "assigns",
        "assignsResourcesMults",
        "resources",
        "resourcesCosts",
        "obsCont",
        "wbsCont",
        "wbsObjects",
        "workInterruptions",
    ];
    let mut out = Map::with_capacity(obj.len());
    for (k, v) in obj {
        if k.starts_with('_') {
            out.insert(k.clone(), v.clone());
            continue;
        }
        if OBJECT_KEYS.contains(&k.as_str()) {
            if !v.is_object() && !(v.is_array() && k != "schedmate") {
                out.insert(k.clone(), json!({}));
                continue;
            }
            if let Some(m) = v.as_object() {
                out.insert(k.clone(), fix_cyrillic_obj(m));
            } else if let Some(arr) = v.as_array() {
                let rows: Vec<Value> = arr
                    .iter()
                    .filter_map(|r| r.as_object().map(fix_cyrillic_obj))
                    .collect();
                out.insert(k.clone(), Value::Array(rows));
            }
            continue;
        }
        if ROW_TABLES.contains(&k.as_str()) {
            let Some(arr) = v.as_array() else {
                continue;
            };
            let rows: Vec<Value> = arr
                .iter()
                .filter_map(|r| r.as_object().map(fix_cyrillic_obj))
                .collect();
            out.insert(k.clone(), Value::Array(rows));
            continue;
        }
        if let Some(arr) = v.as_array() {
            let rows: Vec<Value> = arr
                .iter()
                .filter_map(|r| r.as_object().map(fix_cyrillic_obj))
                .collect();
            out.insert(k.clone(), Value::Array(rows));
        } else if let Some(m) = v.as_object() {
            out.insert(k.clone(), fix_cyrillic_obj(m));
        } else {
            out.insert(k.clone(), v.clone());
        }
    }
    Ok(Value::Object(out))
}

fn pick_row(row: &Value, cols: &[&str]) -> Value {
    let mut o = Map::new();
    if let Some(m) = row.as_object() {
        for &c in cols {
            if let Some(v) = m.get(c)
                && !v.is_null()
                && v.as_str() != Some("")
            {
                o.insert(c.to_string(), v.clone());
            }
        }
    }
    Value::Object(o)
}

fn keep_cols_list() -> Vec<(&'static str, &'static [&'static str])> {
    vec![
        (
            "project",
            &["Code", "Name", "Version", "CurTime", "DirTime"],
        ),
        (
            "obsCont",
            &[
                "Code",
                "Name",
                "Calen",
                "Start",
                "Fin",
                "AsapStart",
                "AsapFin",
                "AlapStart",
                "AlapFin",
                "DurPlan",
                "DurPlanD",
                "NumDays",
                "Reserv",
                "ReservD",
            ],
        ),
        (
            "activities",
            &[
                "Code",
                "Name",
                "Calen",
                "DPH",
                "Type",
                "Prior",
                "f_PriorRelative",
                "Alap",
                "f_Adjusted",
                "f_DRAGH",
                "f_DRAGD",
                "DurPlan",
                "DurPlanD",
                "VolPlan",
                "VolFact",
                "VolDone",
                "Unit",
                "MultSpend",
                "f_SwitchState",
                "f_SwitchCondition",
                "f_TriggerProb",
                "f_DoMC",
                "Split",
                "f_ContinuousWork",
                "f_InterruptNotLong",
                "f_InterruptNotLongUnit",
                "f_IsSatellite",
                "StartDir",
                "FinDir",
                "FactStart",
                "FactFin",
                "DurFact",
                "Start",
                "Fin",
                "AsapStart",
                "AsapFin",
                "AlapStart",
                "AlapFin",
                "FinSuperAlap",
                "Reserv",
                "ReservD",
                "f_ReservNumDays",
                "ReservFinH",
                "ReservFinD",
                "f_ReservFinNumDays",
                "ReservSuperH",
                "ReservSuperD",
                "f_ReservSuperNegH",
                "f_ReservSuperNegD",
                "f_ReservNegFinH",
                "f_ReservNegStartH",
                "f_FreeReservH",
                "f_FreeReservD",
                "f_FlexFinH",
                "f_FlexFinD",
                "f_FlexStartH",
                "f_FlexStartD",
                "f_Critical",
                "f_CritType",
                "NumDays",
                "f_UniId",
                "ObjCode",
                "f_CodeIdent",
                "Folder",
                "f_FontColor",
                "f_RowColor",
                "f_Error",
                "f_SpecType",
                "f_PercProdAssign",
                "f_InterruptCode",
                "f_InterruptNotLongDur",
                "LocStart",
                "LocFin",
                "f_PortBoundBeg",
                "f_PortBoundEnd",
                "f_NotedStart",
                "f_CompStatus",
                "f_CompStatusCompared",
            ],
        ),
        (
            "links",
            &[
                "PredCode",
                "SuccCode",
                "TypeSF",
                "LagType",
                "Lag",
                "LagUnit",
                "Calen",
                "f_UseInSched",
                "f_ResourLink",
                "f_LinkCondition",
                "f_Double",
                "f_LagType2",
                "f_Lag2",
                "f_LagUnit2",
                "f_Calen2",
                "f_LinkKind",
                "f_Strict",
                "f_BrokenLink",
                "Severity",
            ],
        ),
        (
            "resources",
            &[
                "Code",
                "Name",
                "Calen",
                "Number",
                "NumPlan",
                "NumFact",
                "f_UseInSched",
            ],
        ),
        (
            "assigns",
            &[
                "OperCode",
                "ResCode",
                "Number",
                "NumberMin",
                "NumPlan",
                "Load",
                "LoadPlan",
                "LoadMin",
                "WorkLoadPlan",
                "Variable",
                "Prod",
                "Start",
                "Fin",
                "CostTotal",
            ],
        ),
        ("resourcesSkills", &["Code", "Name", "ContentCodes"]),
        ("resourcesMults", &["Code", "Name", "ContentCodes"]),
        (
            "assignsResourcesMults",
            &[
                "OperCode",
                "Code",
                "Number",
                "NumPlan",
                "NumberMin",
                "Load",
                "LoadMin",
                "Variable",
                "CostTotal",
            ],
        ),
        (
            "assignsResourcesSkills",
            &[
                "OperCode",
                "Code",
                "Number",
                "Load",
                "DPH",
                "ResMultCode",
                "Variable",
                "NumberMin",
                "LoadMin",
                "CostTotal",
            ],
        ),
        ("resourcesCosts", &["ResCode", "CostCode", "Hour"]),
        ("wbs", &["Code", "RespStruct"]),
        (
            "wbsCont",
            &[
                "StructCode",
                "Code",
                "Name",
                "Level",
                "BSC",
                "Start",
                "Fin",
                "DurPlan",
                "DurPlanD",
                "NumDays",
                "Reserv",
            ],
        ),
        ("wbsObjects", &["StructCode", "ObjCode", "ParentCode"]),
    ]
}

fn keep_if_present_list() -> Vec<(&'static str, &'static [&'static str])> {
    vec![
        ("materials", &["Code", "Name"]),
        (
            "activitiesMaterials",
            &["OperCode", "MatCode", "Fix", "Hour", "Plan", "PerVolume"],
        ),
        ("costs", &["Code", "Name", "Cost", "ByFormula", "Formula"]),
        (
            "activitiesCosts",
            &["OperCode", "CostCode", "Fix", "Hour", "PerVolume"],
        ),
        ("resourcesMaterials", &["ResCode", "MatCode", "Hour"]),
        ("materialsCosts", &["MatCode", "CostCode", "Fix"]),
        (
            "assignsCosts",
            &[
                "OperCode",
                "ResCode",
                "CostCode",
                "Fix",
                "Hour",
                "PerVolume",
            ],
        ),
        (
            "assignsMaterials",
            &["OperCode", "ResCode", "MatCode", "Fix", "Hour", "PerVolume"],
        ),
        (
            "trendsProbability",
            &[
                "ObjCode",
                "SpentObjType",
                "SpentObjCode",
                "Directive",
                "Date",
                "ProbTerm",
                "f_Method",
            ],
        ),
        (
            "performance",
            &[
                "OperCode", "ResCode", "Type", "Start", "Fin", "Vol", "CostFact",
            ],
        ),
        ("costCenters", &["Code", "Name"]),
        ("activitiesCenters", &["OperCode", "CentCode", "Total"]),
        (
            "performanceCenters",
            &["OperCode", "CentCode", "ResCode", "Start", "Fin", "Total"],
        ),
    ]
}

fn reduce_tables(sp: &Value, logic_only: bool) -> Value {
    let mut out = Map::new();
    out.insert("v".into(), json!(1));
    for (table, mut cols) in keep_cols_list() {
        if logic_only {
            cols = match table {
                "obsCont" => &["Code", "Name", "Calen", "AsapStart"],
                "activities" => &[
                    "Code",
                    "Name",
                    "Calen",
                    "DPH",
                    "Prior",
                    "f_PriorRelative",
                    "Alap",
                    "f_Adjusted",
                    "DurPlan",
                    "DurPlanD",
                    "VolPlan",
                    "VolFact",
                    "f_SwitchState",
                    "f_TriggerProb",
                    "Split",
                    "f_ContinuousWork",
                    "f_InterruptNotLong",
                    "f_InterruptNotLongDur",
                    "f_InterruptNotLongUnit",
                    "f_IsSatellite",
                    "StartDir",
                    "FinDir",
                    "FactStart",
                    "FactFin",
                    "DurFact",
                    "AsapStart",
                ],
                "wbsCont" => &["StructCode", "Code", "Name", "Level", "BSC"],
                _ => cols,
            };
        }
        if table == "project"
            && let Some(p) = sp.get("project")
            && p.is_object()
        {
            out.insert("project".into(), pick_row(p, cols));
            continue;
        }
        let rows = sp.get(table).and_then(Value::as_array);
        let picked: Vec<Value> = match rows {
            Some(arr) => {
                let slice = if table == "project" || table == "obsCont" {
                    &arr[..arr.len().min(1)]
                } else {
                    arr.as_slice()
                };
                slice.iter().map(|r| pick_row(r, cols)).collect()
            }
            None => Vec::new(),
        };
        out.insert(table.into(), Value::Array(picked));
    }
    if !logic_only {
        let mut file_rows = Map::new();
        for (table, cols) in keep_if_present_list() {
            if let Some(arr) = sp.get(table).and_then(Value::as_array)
                && !arr.is_empty()
            {
                let picked: Vec<Value> = arr.iter().map(|r| pick_row(r, cols)).collect();
                file_rows.insert(table.into(), Value::Array(picked));
            }
        }
        if !file_rows.is_empty() {
            out.insert("fileRows".into(), Value::Object(file_rows));
        }
    }
    for &table in KEEP_WHOLE {
        let rows = sp
            .get(table)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        out.insert(table.into(), Value::Array(rows));
    }
    if let Some(sm) = sp.get("schedmate")
        && sm.is_object()
    {
        out.insert("schedmate".into(), sm.clone());
    }
    out.insert(
        "kept".into(),
        json!(if logic_only { "logic" } else { "full" }),
    );
    Value::Object(out)
}

/// Reduce a Spider export to the whitelisted tables kept on a project (`reduceSpiderSource`).
pub fn reduce_spider_source(
    sp: &Value,
    soft: usize,
    max: usize,
) -> Result<Option<Value>, SpiderJsonError> {
    if !sp.is_object() {
        return Err(SpiderJsonError::NotObject);
    }
    let mut out = reduce_tables(sp, false);
    if serde_json::to_string(&out).map_or(usize::MAX, |s| s.len()) > soft {
        out = reduce_tables(sp, true);
    }
    if serde_json::to_string(&out).map_or(usize::MAX, |s| s.len()) > max {
        Ok(None)
    } else {
        Ok(Some(out))
    }
}

fn type_to_spider(ty: &str) -> &'static str {
    match ty {
        "SS" => "Start-Start",
        "FF" => "Finish-Finish",
        "SF" => "Start-Finish",
        _ => "Finish-Start",
    }
}

fn fmt_num_js(v: f64) -> String {
    if v.fract() == 0.0 && v.is_finite() {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

fn esc_tab(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_ws = false;
    for ch in s.chars() {
        if ch == '\t' || ch == '\r' || ch == '\n' {
            if !in_ws {
                out.push(' ');
                in_ws = true;
            }
        } else {
            out.push(ch);
            in_ws = false;
        }
    }
    out
}

/// Serialize a day-grid project to Spider SPSC tab-text (`OPER` + `LINK` blocks),
/// matching `projectToSpiderTabText`.
pub fn project_to_spider_tab_text(project: &Value, hours_per_day: f64) -> String {
    let hpd = if hours_per_day > 0.0 {
        hours_per_day
    } else {
        8.0
    };
    let empty: Vec<Value> = Vec::new();
    let default_cal = val_str(project.get("defaultCal"), "");
    let acts = project["activities"].as_array().unwrap_or(&empty);
    let mut lines = vec![
        "OPER".to_string(),
        "Code\tName\tDurPlan\tDurPlanD\tCalen\tDPH".to_string(),
    ];
    for a in acts {
        let id = esc_tab(&val_str(a.get("id"), ""));
        let name = esc_tab(&val_str(a.get("name"), ""));
        let dur = val_num(a.get("dur"), 0.0);
        let cal = {
            let c = val_str(a.get("cal"), "");
            if c.is_empty() { default_cal.clone() } else { c }
        };
        let dph = if dur > 0.0 { "Duration" } else { "Milestone" };
        lines.push(format!(
            "{id}\t{name}\t{}\t{}\t{cal}\t{dph}",
            fmt_num_js(dur * hpd),
            fmt_num_js(dur)
        ));
    }
    lines.push(String::new());
    lines.push("LINK".to_string());
    lines.push("PredCode\tSuccCode\tTypeSF\tLagType\tLag\tLagUnit".to_string());
    for a in acts {
        let succ = esc_tab(&val_str(a.get("id"), ""));
        for p in a["preds"].as_array().unwrap_or(&empty) {
            let pred = esc_tab(&val_str(p.get("id"), ""));
            let ty = type_to_spider(&val_str(p.get("type"), "FS"));
            let lag = val_num(p.get("lag"), 0.0);
            lines.push(format!(
                "{pred}\t{succ}\t{ty}\tTime\t{}\tHour",
                fmt_num_js(lag * hpd)
            ));
        }
    }
    format!("{}\r\n", lines.join("\r\n"))
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderProjectDiff {
    pub ok: bool,
    pub mismatches: usize,
    pub activities: Vec<Value>,
    pub links: Vec<Value>,
    pub durations: Vec<Value>,
    pub lags: Vec<Value>,
    pub wbs: Vec<Value>,
}

/// Diff two day-grid projects matching `diffProjects(p1, p2)` in `spider.js`.
pub fn diff_projects(p1: &Value, p2: &Value) -> SpiderProjectDiff {
    let snap = |p: &Value| -> (BTreeMap<String, (f64, String)>, BTreeMap<String, f64>) {
        let empty: Vec<Value> = Vec::new();
        let mut acts = BTreeMap::new();
        let mut links = BTreeMap::new();
        for a in p["activities"].as_array().unwrap_or(&empty) {
            let id = val_str(a.get("id"), "");
            let dur = val_num(a.get("dur"), 0.0);
            let wbs = val_str(a.get("wbs"), "");
            acts.insert(id.clone(), (dur, wbs));
            for pr in a["preds"].as_array().unwrap_or(&empty) {
                let pid = val_str(pr.get("id"), "");
                let ty = {
                    let t = val_str(pr.get("type"), "FS");
                    if t.is_empty() { "FS".to_string() } else { t }
                };
                let lag = val_num(pr.get("lag"), 0.0);
                links.insert(format!("{pid}>{id}:{ty}"), lag);
            }
        }
        (acts, links)
    };
    let (a_acts, a_links) = snap(p1);
    let (b_acts, b_links) = snap(p2);
    let mut activities = Vec::new();
    let mut links = Vec::new();
    let mut durations = Vec::new();
    let mut lags = Vec::new();
    let mut wbs = Vec::new();

    for (id, (ad, aw)) in &a_acts {
        let Some((bd, bw)) = b_acts.get(id) else {
            activities.push(json!({ "id": id, "missingIn": "second" }));
            continue;
        };
        if (ad - bd).abs() > 0.0 {
            durations.push(json!({ "id": id, "first": ad, "second": bd }));
        }
        if aw != bw {
            wbs.push(json!({ "id": id, "first": aw, "second": bw }));
        }
    }
    for id in b_acts.keys() {
        if !a_acts.contains_key(id) {
            activities.push(json!({ "id": id, "missingIn": "first" }));
        }
    }
    for (k, al) in &a_links {
        let Some(bl) = b_links.get(k) else {
            links.push(json!({ "link": k, "missingIn": "second" }));
            continue;
        };
        if (al - bl).abs() > 0.0 {
            lags.push(json!({ "link": k, "first": al, "second": bl }));
        }
    }
    for k in b_links.keys() {
        if !a_links.contains_key(k) {
            links.push(json!({ "link": k, "missingIn": "first" }));
        }
    }
    let mismatches = activities.len() + links.len() + durations.len() + lags.len() + wbs.len();
    SpiderProjectDiff {
        ok: mismatches == 0,
        mismatches,
        activities,
        links,
        durations,
        lags,
        wbs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spider_dates_periods_and_shifts() {
        let ms = parse_spider_date("01/06/20  15:37:09").expect("parse");
        assert_eq!(format_spider_date(ms), "01/06/20  15:37:09");

        // Feb 29 2024 + 1 year -> Feb 28 2025
        let leap = parse_spider_date("02/29/24  08:00:00").expect("leap");
        let next_yr = add_spider_period(leap, 1, 1, "Year").expect("add year");
        assert_eq!(format_spider_date(next_yr), "02/28/25  08:00:00");
        assert_eq!(add_spider_period(leap, 1, 1, "Unknown"), None);

        let inter = intersect_shifts(&[(480, 720), (780, 1020)], &[(600, 900)]);
        assert_eq!(inter, vec![(600, 720), (780, 900)]);
    }

    #[test]
    fn mojibake_repair_and_fingerprints() {
        assert_eq!(fix_cyrillic_str("Êðàí"), "Кран");
        assert_eq!(fix_cyrillic_str("Caf\u{00e9}"), "Caf\u{00e9}");

        let proj = json!({
            "defaultCal": "std",
            "resources": [{ "id": "R1", "cap": 2 }],
            "activities": [
                { "id": "A10", "name": "Task 1", "dur": 5, "cal": "std", "preds": [], "req": { "R1": 1 } },
                { "id": "A20", "name": "Task 2", "dur": 3, "cal": "std", "preds": [{ "id": "A10", "type": "FS", "lag": 1 }], "req": { "R1": 2 } }
            ]
        });
        let fp = spider_fingerprint(&proj);
        assert!(fp.ends_with(":2"));
        assert_eq!(spider_resource_fingerprint(&proj).len(), 8);

        let tab = project_to_spider_tab_text(&proj, 8.0);
        assert!(tab.contains("OPER\r\nCode\tName\tDurPlan\tDurPlanD\tCalen\tDPH\r\n"));
        assert!(tab.contains("A10\tTask 1\t40\t5\tstd\tDuration\r\n"));
        assert!(tab.contains("A10\tA20\tFinish-Start\tTime\t8\tHour\r\n"));
    }

    #[test]
    fn malformed_inputs_return_err_without_panic() {
        assert!(parse_spider_json("{").is_err());
        assert!(repair_spider_text(&json!([1, 2, 3])).is_err());
        assert!(read_spider_calendar_model(&json!("bad")).is_err());
        assert!(reduce_spider_source(&json!(null), 100, 200).is_err());
        assert_eq!(parse_spider_date("not-a-date"), None);
    }
}
