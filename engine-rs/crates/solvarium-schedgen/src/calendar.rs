//! SchedGen regional calendar builder matching `app/src/schedgen/generate/calendar.js`.

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

use crate::rng::SchedRng;

pub struct RegionSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub week: Option<[bool; 7]>,
    pub holidays: &'static [(u32, u32)], // (month 1..=12, day 1..=31)
    pub season: &'static [u32],          // month 0..=11 (JS getUTCMonth)
}

pub const REGIONS: &[RegionSpec] = &[
    RegionSpec {
        id: "generic",
        label: "Generic (fixed-date holidays)",
        week: None,
        holidays: &[(1, 1), (12, 25), (12, 26)],
        season: &[11, 0, 1],
    },
    RegionSpec {
        id: "uk",
        label: "United Kingdom",
        week: None,
        holidays: &[(1, 1), (12, 25), (12, 26)],
        season: &[10, 11, 0, 1],
    },
    RegionSpec {
        id: "us",
        label: "United States",
        week: None,
        holidays: &[(1, 1), (6, 19), (7, 4), (11, 11), (12, 25)],
        season: &[11, 0, 1],
    },
    RegionSpec {
        id: "id",
        label: "Indonesia",
        week: None,
        holidays: &[(1, 1), (5, 1), (6, 1), (8, 17), (12, 25)],
        season: &[10, 11, 0, 1, 2],
    },
    RegionSpec {
        id: "br",
        label: "Brazil",
        week: None,
        holidays: &[
            (1, 1),
            (4, 21),
            (5, 1),
            (9, 7),
            (10, 12),
            (11, 2),
            (11, 15),
            (12, 25),
        ],
        season: &[11, 0, 1, 2],
    },
    RegionSpec {
        id: "au",
        label: "Australia",
        week: None,
        holidays: &[(1, 1), (1, 26), (4, 25), (12, 25), (12, 26)],
        season: &[5, 6, 7],
    },
    RegionSpec {
        id: "me",
        label: "Middle East (Sunday to Thursday)",
        week: Some([true, true, true, true, false, false, true]),
        holidays: &[(12, 2)],
        season: &[6, 7],
    },
    RegionSpec {
        id: "ns",
        label: "North Sea (offshore)",
        week: None,
        holidays: &[(12, 25), (1, 1)],
        season: &[10, 11, 0, 1, 2],
    },
];

pub fn region_of(id: &str) -> &'static RegionSpec {
    REGIONS.iter().find(|r| r.id == id).unwrap_or(&REGIONS[0])
}

/// Howard Hinnant's civil date to days since 1970-01-01.
#[inline]
pub fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = u64::from(m);
    let d = u64::from(d);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe as i64 - 719_468
}

/// Days since 1970-01-01 to (year, month 1..=12, day 1..=31).
#[inline]
pub fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y as i32, m as u32, d as u32)
}

#[inline]
pub fn parse_iso_days(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y = s[0..4].parse::<i32>().ok()?;
    let m = s[5..7].parse::<u32>().ok()?;
    let d = s[8..10].parse::<u32>().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some(days_from_civil(y, m, d))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltCalendar {
    pub id: String,
    pub name: String,
    pub week: [u8; 7],
    pub day0: usize,
    pub horizon: i32,
    pub exceptions: Vec<i32>,
    pub hours_per_day: u32,
    pub holidays: usize,
    pub weather_days: usize,
    pub region: String,
}

pub fn build_calendar(
    start: &str,
    week: Option<[bool; 7]>,
    hours: u32,
    region: &str,
    weather: f64,
    horizon: i32,
    rng: &mut SchedRng,
) -> (Calendar, BuiltCalendar) {
    let r = region_of(region);
    let wk = match (r.week, week) {
        (Some(rw), None) => rw,
        (_, Some(w)) => w,
        (None, None) => [true, true, true, true, true, false, false],
    };
    let start_days = parse_iso_days(start).unwrap_or_else(|| days_from_civil(2027, 1, 4));
    // Monday=0..Sunday=6
    let day0 = ((start_days + 3).rem_euclid(7)) as usize;
    let mut off: Vec<i32> = Vec::new();
    let mut holidays = 0usize;
    let mut weather_days = 0usize;
    let p_weather = (weather * 2.5).min(0.6);

    for t in 0..=(horizon + 1) {
        let (_, m, d) = civil_from_days(start_days + i64::from(t));
        let is_work_dow = wk[(day0 + t as usize) % 7];
        if r.holidays.contains(&(m, d)) {
            if is_work_dow {
                holidays += 1;
            }
            off.push(t);
            continue;
        }
        let js_month = m - 1;
        if weather > 0.0
            && r.season.contains(&js_month)
            && is_work_dow
            && rng.next_f64() < p_weather
        {
            off.push(t);
            weather_days += 1;
        }
    }

    let work_days_cnt = wk.iter().filter(|&&b| b).count();
    let mut name = format!("{work_days_cnt}-day week, {hours} h");
    if holidays > 0 {
        name.push_str(", ");
        name.push_str(r.label);
        name.push_str(" holidays");
    }
    if weather_days > 0 {
        name.push_str(", weather allowance");
    }

    let cal = Calendar::with_exceptions("SG1", &name, wk, day0, horizon, &off, &[]);
    let meta = BuiltCalendar {
        id: "SG1".to_string(),
        name,
        week: wk.map(u8::from),
        day0,
        horizon,
        exceptions: off,
        hours_per_day: hours,
        holidays,
        weather_days,
        region: region.to_string(),
    };
    (cal, meta)
}
