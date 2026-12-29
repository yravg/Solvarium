//! SchedGen Calendar holiday & weather-season scanner (Wave 9).
//!
//! Mirrors `app/src/schedgen/generate/calendar.ts` (`buildCalendar`) without allocating
//! per-day `Date` objects or ISO strings, using Howard Hinnant's exact civil-from-days
//! algorithm for 100% UTC calendar parity.

/// Convert days since 1970-01-01 to `(month_0_based, day_1_based)` in proleptic Gregorian UTC.
#[inline]
fn civil_month_day(z_in: i64) -> (u8, u8) {
    let z = z_in + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u8;
    let m1 = if mp < 10 { mp + 3 } else { mp - 9 }; // 1..=12
    ((m1 - 1) as u8, d)
}

/// Scan `t in 0..=horizon + 1` for regional fixed-date holidays and seasonal weather candidates.
///
/// Inputs:
/// - `start_epoch_day`: `Date.parse(start + 'T00:00:00Z') / 86_400_000`
/// - `week`: 7-element slice (`0` non-work, non-zero work), Monday = 0 .. Sunday = 6
/// - `day0`: weekday of `t = 0` (`0..=6`, Monday = 0)
/// - `holiday_md`: packed `(month_1_based * 100 + day_1_based)` values
/// - `season_mask`: 12-bit mask where bit `m` (`0..=11`) means month `m` is in weather season
/// - `weather`: weather intensity (`> 0.0` collects weather candidate days)
/// - `horizon`: calendar horizon (scans `0..=horizon + 1`)
///
/// Output layout (`Vec<u32>`):
/// - `out[0] = holidays_on_workdays_count`
/// - `out[1] = n_holiday_off_days`
/// - `out[2] = n_weather_candidate_days`
/// - `out[3 .. 3 + n_holiday_off_days]`: sorted day indices `t` matching a holiday
/// - `out[3 + n_holiday_off_days ..]`: sorted working day indices `t` in weather season (not holidays)
pub fn schedgen_calendar_scan_typed(
    start_epoch_day: i32,
    week: &[u8],
    day0: u32,
    holiday_md: &[u16],
    season_mask: u16,
    weather: f64,
    horizon: u32,
) -> Vec<u32> {
    let mut wk = [0u8; 7];
    for (i, slot) in wk.iter_mut().enumerate() {
        *slot = if i < week.len() && week[i] != 0 { 1 } else { 0 };
    }
    let d0 = (day0 % 7) as usize;
    let check_weather = weather > 0.0 && season_mask != 0;

    let mut holidays_count: u32 = 0;
    let mut holiday_days: Vec<u32> = Vec::new();
    let mut weather_cands: Vec<u32> = Vec::new();

    let total = horizon as usize + 2;
    let start_i64 = start_epoch_day as i64;

    for t in 0..total {
        let (m0, day) = civil_month_day(start_i64 + t as i64);
        let md = ((m0 as u16) + 1) * 100 + (day as u16);
        let is_wk = wk[(d0 + t) % 7] != 0;

        if holiday_md.contains(&md) {
            if is_wk {
                holidays_count += 1;
            }
            holiday_days.push(t as u32);
            continue;
        }

        if check_weather && is_wk && ((season_mask >> m0) & 1) != 0 {
            weather_cands.push(t as u32);
        }
    }

    let mut out = Vec::with_capacity(3 + holiday_days.len() + weather_cands.len());
    out.push(holidays_count);
    out.push(holiday_days.len() as u32);
    out.push(weather_cands.len() as u32);
    out.extend_from_slice(&holiday_days);
    out.extend_from_slice(&weather_cands);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn civil_month_day_matches_epoch_and_leap_years() {
        assert_eq!(civil_month_day(0), (0, 1)); // 1970-01-01
        // 2024-02-29: 19782 days since 1970-01-01
        assert_eq!(civil_month_day(19_782), (1, 29));
        // 2024-03-01
        assert_eq!(civil_month_day(19_783), (2, 1));
    }

    #[test]
    fn calendar_scan_finds_holidays_and_weather_candidates() {
        // 2025-01-01 is Wednesday -> day0 = 2 (Mon=0), epoch day = 20089
        let wk = [1u8, 1, 1, 1, 1, 0, 0];
        let hols = [101u16, 1225, 1226];
        let season_mask = (1u16 << 11) | (1u16 << 0) | (1u16 << 1); // Dec, Jan, Feb
        let out = schedgen_calendar_scan_typed(20_089, &wk, 2, &hols, season_mask, 0.1, 364);
        // horizon=364 scans t=0..=365: 2025-01-01 (Wed), 2025-12-25 (Thu), 2025-12-26 (Fri), 2026-01-01 (Thu)
        assert_eq!(out[0], 4);
        assert_eq!(out[1], 4);
        assert!(out[2] > 50); // Jan+Feb+Dec working days minus holidays
    }
}
