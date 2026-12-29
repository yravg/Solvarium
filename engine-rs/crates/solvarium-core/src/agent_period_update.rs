//! Periodic schedule update cycle helpers (`cadenceDates`, `outOfSeq`, `NEAR_WD`)
//! (port of `app/src/agent/update/periodUpdate.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{BTreeSet, HashMap};

use serde::{Deserialize, Serialize};

pub const NEAR_WD: i64 = 5;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdatePred {
    pub id: String,
    #[serde(rename = "type", default)]
    pub link_type: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateActivity {
    pub id: String,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(rename = "actStart", default)]
    pub act_start: Option<i64>,
    #[serde(rename = "actFinish", default)]
    pub act_finish: Option<i64>,
    #[serde(default)]
    pub preds: Vec<UpdatePred>,
}

fn parse_iso_ymd(s: &str) -> Result<(i32, u32, u32), String> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return Err(format!("invalid ISO date: {s}"));
    }
    let y: i32 = s[0..4]
        .parse()
        .map_err(|_| format!("invalid year in {s}"))?;
    let m: u32 = s[5..7]
        .parse()
        .map_err(|_| format!("invalid month in {s}"))?;
    let d: u32 = s[8..10]
        .parse()
        .map_err(|_| format!("invalid day in {s}"))?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return Err(format!("out-of-range ISO date: {s}"));
    }
    Ok((y, m, d))
}

fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - i64::from(m <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = u64::from(m);
    let d = u64::from(d);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe as i64 - 719_468
}

fn civil_from_days(z: i64) -> String {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

fn is_leap(y: i32) -> bool {
    (y % 4 == 0 && y % 100 != 0) || (y % 400 == 0)
}

fn days_in_month(y: i32, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap(y) {
                29
            } else {
                28
            }
        }
        _ => 30,
    }
}

/// Period end dates after `start_iso` up to `until_iso` (inclusive):
/// `'weekly'` = every 7 days, `'monthly'` = each month's last day.
pub fn cadence_dates(
    start_iso: &str,
    cadence: &str,
    until_iso: &str,
) -> Result<Vec<String>, String> {
    if cadence != "weekly" && cadence != "monthly" {
        return Err("cadence must be 'weekly' or 'monthly'".into());
    }
    let (sy, sm, sd) = parse_iso_ymd(start_iso)?;
    let (ey, em, ed) = parse_iso_ymd(until_iso)?;
    let s_day = days_from_civil(sy, sm, sd);
    let e_day = days_from_civil(ey, em, ed);
    let mut out = Vec::new();
    if cadence == "weekly" {
        let mut t = s_day + 7;
        while t <= e_day {
            out.push(civil_from_days(t));
            t += 7;
        }
        return Ok(out);
    }
    let mut y = sy;
    let mut m = sm;
    loop {
        let last_d = days_in_month(y, m);
        let last = days_from_civil(y, m, last_d);
        if last > e_day {
            return Ok(out);
        }
        if last > s_day {
            out.push(format!("{y:04}-{m:02}-{last_d:02}"));
        }
        m += 1;
        if m > 12 {
            m = 1;
            y += 1;
        }
    }
}

fn is_done(a: &UpdateActivity) -> bool {
    a.status.as_deref() == Some("Complete") || a.act_finish.is_some()
}

/// FS-linked activities that started before their predecessor finished (or while it was not done).
#[must_use]
pub fn out_of_seq(activities: &[UpdateActivity]) -> BTreeSet<String> {
    let by_id: HashMap<&str, &UpdateActivity> =
        activities.iter().map(|a| (a.id.as_str(), a)).collect();
    let mut s = BTreeSet::new();
    for a in activities {
        let Some(a_start) = a.act_start else {
            continue;
        };
        for p in &a.preds {
            if p.link_type == "FS"
                && let Some(&q) = by_id.get(p.id.as_str())
                    && (!is_done(q) || q.act_finish.is_some_and(|qf| qf > a_start)) {
                        s.insert(a.id.clone());
                    }
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_weekly_and_monthly_cadences() {
        let w = cadence_dates("2026-01-01", "weekly", "2026-01-22").unwrap();
        assert_eq!(w, vec!["2026-01-08", "2026-01-15", "2026-01-22"]);
        let m = cadence_dates("2026-01-15", "monthly", "2026-04-15").unwrap();
        assert_eq!(m, vec!["2026-01-31", "2026-02-28", "2026-03-31"]);
        assert!(cadence_dates("2026-01-01", "daily", "2026-01-10").is_err());
    }

    #[test]
    fn detects_out_of_sequence_starts() {
        let acts = vec![
            UpdateActivity {
                id: "A1".into(),
                status: Some("Active".into()),
                act_start: Some(0),
                act_finish: None,
                preds: vec![],
            },
            UpdateActivity {
                id: "A2".into(),
                status: Some("Active".into()),
                act_start: Some(3),
                act_finish: None,
                preds: vec![UpdatePred {
                    id: "A1".into(),
                    link_type: "FS".into(),
                }],
            },
        ];
        let oos = out_of_seq(&acts);
        assert!(oos.contains("A2"));
        assert!(!oos.contains("A1"));
    }
}
