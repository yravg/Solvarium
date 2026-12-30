//! Wave 14 #10: `analysis/forensics/halfStep.ts` — MIP 3.4 half-step variance decomposition & plan-change classification.

use crate::forensics_eot::is_work_day;

#[inline]
fn wd_between_pair(a: i32, b: i32, eff_mask: u8, off: &[i32], on: &[i32]) -> i32 {
    if a == i32::MIN || b == i32::MIN {
        return i32::MIN;
    }
    let s = if a <= b { 1_i32 } else { -1_i32 };
    let (mut t, e) = if s > 0 { (a, b) } else { (b, a) };
    let mut cnt = 0_i32;
    while t < e {
        t += 1;
        if is_work_day(t, eff_mask, off, on) {
            cnt += 1;
        }
    }
    s * cnt
}

/// Batch compute half-step working-day deltas `[progress_wd, revision_wd, total_wd]` for each milestone/activity.
/// `a_days`, `s_days`, `b_days`: UTC epoch days (`i32::MIN` if null).
/// Output: `n * 3` i32s: `[wdDiff(a, s), wdDiff(s, b), wdDiff(a, b)]` per item (`i32::MIN` if null).
pub fn forensics_halfstep_delta_typed(
    a_days: &[i32],
    s_days: &[i32],
    b_days: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    let n = a_days.len().min(s_days.len()).min(b_days.len());
    let mut off = off_days.to_vec();
    let mut on = on_days.to_vec();
    off.sort_unstable();
    on.sort_unstable();
    let eff_mask = if week_mask == 0 && on.is_empty() {
        0b0011111
    } else {
        week_mask
    };

    let mut out = vec![0_i32; n * 3];
    for i in 0..n {
        let a = a_days[i];
        let s = s_days[i];
        let b = b_days[i];
        out[i * 3] = wd_between_pair(a, s, eff_mask, &off, &on);
        out[i * 3 + 1] = wd_between_pair(s, b, eff_mask, &off, &on);
        out[i * 3 + 2] = wd_between_pair(a, b, eff_mask, &off, &on);
    }
    out
}

/// Classify diff rows into `PLAN_KINDS` (`0=added, 1=deleted, 2=logic, 3=duration, 4=constraint, 5=calendar, 255=none`)
/// and return sorted indices grouped in `PLAN_KINDS` order + 6 counts at the front.
/// `cats`: 0=activities, 1=relationships, 2=lags, 3=calendars, 4=other.
/// `fields`: 0=other, 1=Added, 2=Deleted.
/// `fkeys`: 0=other, 1=cal, 2=dur, 3=cstr, 4=cstr2.
/// Output: `6 + kept_count * 2` u32s: `[count0..count5, (orig_idx, kind_code)...]`.
pub fn forensics_halfstep_plan_changes_typed(cats: &[u8], fields: &[u8], fkeys: &[u8]) -> Vec<u32> {
    let n = cats.len().min(fields.len()).min(fkeys.len());
    let mut buckets: [Vec<u32>; 6] = Default::default();
    for i in 0..n {
        let kind: Option<usize> = match cats[i] {
            0 => match fields[i] {
                1 => Some(0),                  // added
                2 => Some(1),                  // deleted
                _ if fkeys[i] == 1 => Some(5), // calendar
                _ => None,
            },
            1 | 2 => Some(2), // logic
            3 => Some(5),     // calendar
            _ => match fkeys[i] {
                2 => Some(3),     // duration
                3 | 4 => Some(4), // constraint
                _ => None,
            },
        };
        if let Some(k) = kind {
            buckets[k].push(i as u32);
        }
    }

    let total_kept: usize = buckets.iter().map(|b| b.len()).sum();
    let mut out = Vec::with_capacity(6 + total_kept * 2);
    for b in &buckets {
        out.push(b.len() as u32);
    }
    for (k, b) in buckets.iter().enumerate() {
        for &idx in b {
            out.push(idx);
            out.push(k as u32);
        }
    }
    out
}
