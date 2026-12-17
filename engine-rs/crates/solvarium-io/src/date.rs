//! Fast civil-date integer arithmetic (Howard Hinnant's algorithm) with zero heap allocations.

/// Convert (year, month 1..=12, day 1..=31) to days since Unix epoch (1970-01-01).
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

/// Convert days since Unix epoch (1970-01-01) to (year, month 1..=12, day 1..=31).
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
pub fn is_valid_iso(s: &str) -> bool {
    parse_iso_days(s).is_some()
}

/// Parse `YYYY-MM-DD` (strict 10 bytes) into days since 1970-01-01.
#[inline]
pub fn parse_iso_days(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y = parse_u32_4(&b[0..4])? as i32;
    let m = parse_u32_2(&b[5..7])?;
    let d = parse_u32_2(&b[8..10])?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let days = days_from_civil(y, m, d);
    let (cy, cm, cd) = civil_from_days(days);
    if cy == y && cm == m && cd == d {
        Some(days)
    } else {
        None
    }
}

/// Parse leading `YYYY-MM-DD` prefix from a datetime string into days since 1970-01-01.
#[inline]
pub fn parse_iso_prefix_days(s: &str) -> Option<i64> {
    if s.len() < 10 {
        return None;
    }
    parse_iso_days(s.get(0..10)?)
}

/// Format days since 1970-01-01 as `YYYY-MM-DD`.
#[inline]
pub fn days_to_iso(days: i64) -> String {
    let (y, m, d) = civil_from_days(days);
    let mut out = String::with_capacity(10);
    push_iso(&mut out, y, m, d);
    out
}

/// Append `YYYY-MM-DD` directly into a buffer without extra allocation.
#[inline]
pub fn push_iso(out: &mut String, y: i32, m: u32, d: u32) {
    let y = y.max(0) as u32;
    let buf = [
        b'0' + ((y / 1000) % 10) as u8,
        b'0' + ((y / 100) % 10) as u8,
        b'0' + ((y / 10) % 10) as u8,
        b'0' + (y % 10) as u8,
        b'-',
        b'0' + ((m / 10) % 10) as u8,
        b'0' + (m % 10) as u8,
        b'-',
        b'0' + ((d / 10) % 10) as u8,
        b'0' + (d % 10) as u8,
    ];
    if let Ok(s) = std::str::from_utf8(&buf) {
        out.push_str(s);
    }
}

#[inline]
pub fn add_civil_days(iso: &str, delta: i64) -> String {
    match parse_iso_days(iso) {
        Some(base) => days_to_iso(base + delta),
        None => iso.to_string(),
    }
}

#[inline]
pub fn civil_diff(from_iso: &str, to_iso: &str) -> i64 {
    match (parse_iso_days(from_iso), parse_iso_days(to_iso)) {
        (Some(a), Some(b)) => b - a,
        _ => 0,
    }
}

/// Monday = 0 .. Sunday = 6 (matches `(new Date(...).getUTCDay() + 6) % 7`).
#[inline]
pub fn weekday_mon0(days_since_epoch: i64) -> usize {
    // 1970-01-01 was Thursday (mon0 = 3)
    ((days_since_epoch + 3).rem_euclid(7)) as usize
}

/// Excel / P6 serial date (days since 1899-12-30).
const EPOCH_1899_12_30: i64 = -25_569;

#[inline]
pub fn iso_to_serial(iso: &str) -> i64 {
    match parse_iso_prefix_days(iso) {
        Some(d) => d - EPOCH_1899_12_30,
        None => 0,
    }
}

#[inline]
pub fn serial_to_iso(serial: f64) -> String {
    let d = serial.floor() as i64;
    days_to_iso(EPOCH_1899_12_30 + d)
}

/// `2027-01-04T08:00:00` or `2027-01-04 08:00` -> `2027-01-04 08:00`; `2027-01-04` -> `2027-01-04 00:00`.
pub fn xer_date(v: &str) -> String {
    let b = v.as_bytes();
    if b.len() >= 16
        && b[4] == b'-'
        && b[7] == b'-'
        && (b[10] == b'T' || b[10] == b' ')
        && b[13] == b':'
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[8..10].iter().all(u8::is_ascii_digit)
        && b[11..13].iter().all(u8::is_ascii_digit)
        && b[14..16].iter().all(u8::is_ascii_digit)
    {
        let mut s = String::with_capacity(16);
        if let Some(d) = v.get(0..10) {
            s.push_str(d);
        }
        s.push(' ');
        if let Some(t) = v.get(11..16) {
            s.push_str(t);
        }
        return s;
    }
    if b.len() == 10 && parse_iso_days(v).is_some() {
        let mut s = String::with_capacity(16);
        s.push_str(v);
        s.push_str(" 00:00");
        return s;
    }
    String::new()
}

/// `2027-01-04 08:00` -> `2027-01-04T08:00:00`; `2027-01-04` -> `2027-01-04T00:00:00`.
pub fn push_msp_date(out: &mut String, v: &str) -> bool {
    let b = v.as_bytes();
    if b.len() >= 16
        && b[4] == b'-'
        && b[7] == b'-'
        && (b[10] == b'T' || b[10] == b' ')
        && b[13] == b':'
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[8..10].iter().all(u8::is_ascii_digit)
        && b[11..13].iter().all(u8::is_ascii_digit)
        && b[14..16].iter().all(u8::is_ascii_digit)
        && let (Some(d), Some(t)) = (v.get(0..10), v.get(11..16))
    {
        out.push_str(d);
        out.push('T');
        out.push_str(t);
        out.push_str(":00");
        return true;
    }
    if b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[8..10].iter().all(u8::is_ascii_digit)
    {
        out.push_str(v);
        out.push_str("T00:00:00");
        return true;
    }
    false
}

#[inline]
fn parse_u32_2(b: &[u8]) -> Option<u32> {
    if b.len() == 2 && b[0].is_ascii_digit() && b[1].is_ascii_digit() {
        Some(u32::from(b[0] - b'0') * 10 + u32::from(b[1] - b'0'))
    } else {
        None
    }
}

#[inline]
fn parse_u32_4(b: &[u8]) -> Option<u32> {
    if b.len() == 4 && b.iter().all(u8::is_ascii_digit) {
        Some(
            u32::from(b[0] - b'0') * 1000
                + u32::from(b[1] - b'0') * 100
                + u32::from(b[2] - b'0') * 10
                + u32::from(b[3] - b'0'),
        )
    } else {
        None
    }
}
