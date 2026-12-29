//! Minute-level P6 work calendar with overnight shifts, dated exceptions, and
//! O(log E) week-pattern cumulative work math.
//!
//! Moments are UTC wall-clock milliseconds (`i64`). Working time is counted in
//! integer units (`unit_ms`, default `60_000` = 1 minute).

use std::collections::BTreeMap;

/// Milliseconds in one 24-hour day.
pub const DAY_MS: i64 = 86_400_000;
/// Milliseconds in one minute.
pub const MIN_MS: i64 = 60_000;
/// Default minute-level unit (1 minute).
pub const DEFAULT_UNIT_MS: i64 = MIN_MS;

/// A single shift `[start_min, end_min]` in minutes after 00:00 (`0..=1440`).
/// When `end_min <= start_min` (e.g. `(1320, 360)` for 22:00–06:00 or `(0, 0)` for 24h),
/// the shift runs from `start_min` to `1440` on its own day and carries `[0, end_min]`
/// onto the following day (if `end_min > 0`; `(0, 0)` is a full 24h day `[0, 1440]`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Shift {
    pub start: u16,
    pub end: u16,
}

impl Shift {
    pub const fn new(start: u16, end: u16) -> Self {
        Self { start, end }
    }
}

/// Merge overlapping or contiguous minute intervals `[a, b)` (`0 <= a < b <= 1440`).
fn merge_intervals(raw: &mut Vec<(u16, u16)>) {
    raw.retain(|&(a, b)| a < b && b <= 1440);
    raw.sort_unstable();
    let mut out: Vec<(u16, u16)> = Vec::with_capacity(raw.len());
    for &(a, b) in raw.iter() {
        if let Some(last) = out.last_mut()
            && a <= last.1
        {
            if b > last.1 {
                last.1 = b;
            }
            continue;
        }
        out.push((a, b));
    }
    *raw = out;
}

type Intervals = Vec<(u16, u16)>;

/// Split raw shifts into (same-day intervals, next-day carry-over intervals).
fn split_shifts(shifts: &[Shift]) -> (Intervals, Intervals) {
    let mut same = Vec::with_capacity(shifts.len());
    let mut next = Vec::new();
    for &s in shifts {
        let a = s.start.min(1440);
        let b = s.end.min(1440);
        if a == 0 && b == 0 {
            same.push((0, 1440));
        } else if b == 0 {
            if a < 1440 {
                same.push((a, 1440));
            }
        } else if b > a {
            same.push((a, b));
        } else {
            // Overnight shift: works [a, 1440) today and [0, b) tomorrow.
            if a < 1440 {
                same.push((a, 1440));
            }
            if b > 0 {
                next.push((0, b));
            }
        }
    }
    merge_intervals(&mut same);
    merge_intervals(&mut next);
    (same, next)
}

fn intervals_units(ivs: &[(u16, u16)], unit_ms: i64) -> i64 {
    let mut sum = 0i64;
    for &(a, b) in ivs {
        let dur_ms = i64::from(b - a) * MIN_MS;
        sum += dur_ms / unit_ms;
    }
    sum
}

/// UTC day index from Unix epoch (1970-01-01 = day 0, Thursday).
#[inline]
pub fn day_index(ms: i64) -> i64 {
    ms.div_euclid(DAY_MS)
}

/// Weekday index `0 = Sunday .. 6 = Saturday` for a UTC day index.
#[inline]
pub fn weekday_of_day(d: i64) -> usize {
    // 1970-01-01 (day 0) was Thursday (4).
    (d + 4).rem_euclid(7) as usize
}

/// A minute-level P6 work calendar.
///
/// Internally supports two modes:
/// - **Pattern mode** (week pattern + dated exceptions): O(log E) across arbitrary dates.
/// - **Segment mode** (pre-built sorted intervals): direct interop with JS `WorkCalendar`.
#[derive(Debug, Clone)]
pub struct WorkCalendar {
    unit_ms: i64,
    repr: CalRepr,
}

#[derive(Debug, Clone)]
enum CalRepr {
    Pattern(Box<PatternCal>),
    Segments(Box<SegmentCal>),
}

#[derive(Debug, Clone)]
struct PatternCal {
    /// Merged same-day intervals for each weekday (0=Sun..6=Sat), including carry-over from previous weekday.
    week_effective: [Intervals; 7],
    /// Sum of `week_units` across all 7 days.
    total_week_units: i64,
    /// Prefix sums of `week_units` starting from Sunday: `prefix[w] = sum_{0..w} week_units[i]`.
    week_prefix: [i64; 8],
    /// Affected days (exception day `d` and `d + 1` if carry-over changed), sorted.
    affected_days: Vec<i64>,
    /// Effective intervals for each affected day.
    affected_ivs: Vec<Intervals>,
    /// Cumulative delta (`effective_units - weekday_effective_units`) strictly before `affected_days[i]`.
    /// Length = `affected_days.len() + 1`.
    affected_delta_prefix: Vec<i64>,
}

#[derive(Debug, Clone)]
struct SegmentCal {
    starts: Vec<i64>,
    ends: Vec<i64>,
    cum: Vec<i64>,
    total: i64,
}

impl WorkCalendar {
    /// Build a pattern-based P6 calendar from weekday shifts (`0=Sun..6=Sat`) and dated exceptions.
    /// If the calendar has zero working time in the week and no working exceptions, falls back to 24h.
    pub fn from_pattern(
        week: [Vec<Shift>; 7],
        exceptions: BTreeMap<i64, Vec<Shift>>,
        unit_ms: i64,
    ) -> Self {
        let unit = if unit_ms > 0 {
            unit_ms
        } else {
            DEFAULT_UNIT_MS
        };
        let mut week_same: [Vec<(u16, u16)>; 7] = Default::default();
        let mut week_carry: [Vec<(u16, u16)>; 7] = Default::default();
        for d in 0..7 {
            let (s, c) = split_shifts(&week[d]);
            week_same[d] = s;
            week_carry[d] = c;
        }
        let mut week_effective: [Vec<(u16, u16)>; 7] = Default::default();
        let mut week_units = [0i64; 7];
        for d in 0..7 {
            let prev = (d + 6) % 7;
            let mut ivs = week_same[d].clone();
            ivs.extend_from_slice(&week_carry[prev]);
            merge_intervals(&mut ivs);
            week_units[d] = intervals_units(&ivs, unit);
            week_effective[d] = ivs;
        }
        let mut total_week_units: i64 = week_units.iter().sum();
        if total_week_units == 0 && exceptions.values().all(|v| v.is_empty()) {
            // Empty calendar fallback: 24h working calendar.
            for d in 0..7 {
                week_same[d] = vec![(0, 1440)];
                week_carry[d] = Vec::new();
                week_effective[d] = vec![(0, 1440)];
                week_units[d] = DAY_MS / unit;
            }
            total_week_units = week_units.iter().sum();
        }
        let mut week_prefix = [0i64; 8];
        for d in 0..7 {
            week_prefix[d + 1] = week_prefix[d] + week_units[d];
        }

        // Collect every day whose effective intervals might differ from the weekly pattern:
        // every exception day `d`, plus `d + 1` (because `d`'s carry-over may differ).
        let mut cand_days: Vec<i64> = Vec::with_capacity(exceptions.len() * 2);
        for &d in exceptions.keys() {
            cand_days.push(d);
            cand_days.push(d + 1);
        }
        cand_days.sort_unstable();
        cand_days.dedup();

        let mut affected_days = Vec::with_capacity(cand_days.len());
        let mut affected_ivs = Vec::with_capacity(cand_days.len());
        let mut affected_delta_prefix = Vec::with_capacity(cand_days.len() + 1);
        affected_delta_prefix.push(0i64);
        let mut acc_delta = 0i64;

        for d in cand_days {
            let wd = weekday_of_day(d);
            let prev_wd = (wd + 6) % 7;
            let same = if let Some(sh) = exceptions.get(&d) {
                split_shifts(sh).0
            } else {
                week_same[wd].clone()
            };
            let prev_carry = if let Some(sh) = exceptions.get(&(d - 1)) {
                split_shifts(sh).1
            } else {
                week_carry[prev_wd].clone()
            };
            let mut ivs = same;
            ivs.extend_from_slice(&prev_carry);
            merge_intervals(&mut ivs);
            let eff_units = intervals_units(&ivs, unit);
            let delta = eff_units - week_units[wd];
            if ivs != week_effective[wd] || delta != 0 {
                affected_days.push(d);
                affected_ivs.push(ivs);
                acc_delta += delta;
                affected_delta_prefix.push(acc_delta);
            }
        }

        Self {
            unit_ms: unit,
            repr: CalRepr::Pattern(Box::new(PatternCal {
                week_effective,
                total_week_units,
                week_prefix,
                affected_days,
                affected_ivs,
                affected_delta_prefix,
            })),
        }
    }

    /// Build a segment-based calendar from sorted non-overlapping `[starts[i], ends[i])` arrays.
    pub fn from_segments(starts: Vec<i64>, ends: Vec<i64>, unit_ms: i64) -> Self {
        let unit = if unit_ms > 0 {
            unit_ms
        } else {
            DEFAULT_UNIT_MS
        };
        let len = starts.len().min(ends.len());
        let mut s = Vec::with_capacity(len);
        let mut e = Vec::with_capacity(len);
        let mut cum = Vec::with_capacity(len);
        let mut total = 0i64;
        for i in 0..len {
            if ends[i] > starts[i] {
                s.push(starts[i]);
                e.push(ends[i]);
                cum.push(total);
                total += (ends[i] - starts[i]) / unit;
            }
        }
        if s.is_empty() {
            s.push(0);
            e.push(DAY_MS);
            cum.push(0);
            total = DAY_MS / unit;
        }
        Self {
            unit_ms: unit,
            repr: CalRepr::Segments(Box::new(SegmentCal {
                starts: s,
                ends: e,
                cum,
                total,
            })),
        }
    }

    /// 24-hour round-the-clock calendar.
    pub fn cal_24h(unit_ms: i64) -> Self {
        let day = vec![Shift::new(0, 1440)];
        Self::from_pattern(
            [
                day.clone(),
                day.clone(),
                day.clone(),
                day.clone(),
                day.clone(),
                day.clone(),
                day,
            ],
            BTreeMap::new(),
            unit_ms,
        )
    }

    /// Unit size in milliseconds.
    pub const fn unit_ms(&self) -> i64 {
        self.unit_ms
    }

    /// Working units elapsed before moment `t` (measured from epoch day 0 for pattern calendars).
    pub fn idx(&self, t: i64) -> i64 {
        match &self.repr {
            CalRepr::Pattern(p) => p.idx(t, self.unit_ms),
            CalRepr::Segments(s) => s.idx(t, self.unit_ms),
        }
    }

    /// Moment where working unit `m` begins (start semantics: rolls off shift close to next shift open).
    pub fn start_at(&self, m: i64) -> i64 {
        match &self.repr {
            CalRepr::Pattern(p) => p.start_at(m, self.unit_ms),
            CalRepr::Segments(s) => s.start_at(m, self.unit_ms),
        }
    }

    /// Moment where working unit `m` ends (finish semantics: stays at shift close).
    pub fn finish_at(&self, m: i64) -> i64 {
        match &self.repr {
            CalRepr::Pattern(p) => p.finish_at(m, self.unit_ms),
            CalRepr::Segments(s) => s.finish_at(m, self.unit_ms),
        }
    }

    /// Add `n` working units to `t`, snapping with start or finish semantics.
    pub fn add(&self, t: i64, n: i64, as_start: bool) -> i64 {
        let m = self.idx(t).saturating_add(n);
        if as_start {
            self.start_at(m)
        } else {
            self.finish_at(m)
        }
    }

    /// Next working moment at or after `t` (start semantics).
    pub fn snap_start(&self, t: i64) -> i64 {
        self.start_at(self.idx(t))
    }

    /// Finish moment at or before `t` (finish semantics).
    pub fn snap_finish(&self, t: i64) -> i64 {
        self.finish_at(self.idx(t))
    }

    /// `t` itself when inside a shift or at a shift start, else the previous shift close.
    pub fn snap_back(&self, t: i64) -> i64 {
        match &self.repr {
            CalRepr::Pattern(p) => p.snap_back(t, self.unit_ms),
            CalRepr::Segments(s) => s.snap_back(t),
        }
    }

    /// Effective intervals on UTC day `d` (for pattern calendars, or empty for segment calendars).
    pub fn day_intervals(&self, d: i64) -> Vec<(u16, u16)> {
        match &self.repr {
            CalRepr::Pattern(p) => p.day_ivs(d).to_vec(),
            CalRepr::Segments(_) => Vec::new(),
        }
    }
}

impl PatternCal {
    fn day_ivs(&self, d: i64) -> &[(u16, u16)] {
        if let Ok(pos) = self.affected_days.binary_search(&d) {
            &self.affected_ivs[pos]
        } else {
            &self.week_effective[weekday_of_day(d)]
        }
    }

    /// Cumulative working units strictly before UTC day `d` (relative to Sunday day -4).
    /// Using Sunday day -4 (1969-12-28) as week-aligned origin makes week math exact for all `d`.
    fn units_before_day(&self, d: i64) -> i64 {
        let shifted = d.saturating_add(4);
        let weeks = shifted.div_euclid(7);
        let wd = shifted.rem_euclid(7) as usize;
        let base = weeks
            .saturating_mul(self.total_week_units)
            .saturating_add(self.week_prefix[wd]);
        let pos = self.affected_days.partition_point(|&ad| ad < d);
        base.saturating_add(self.affected_delta_prefix[pos])
    }

    fn idx(&self, t: i64, unit_ms: i64) -> i64 {
        let d = day_index(t);
        let day_start = d.saturating_mul(DAY_MS);
        let mut total = self.units_before_day(d);
        for &(a, b) in self.day_ivs(d) {
            let s = day_start.saturating_add(i64::from(a) * MIN_MS);
            let e = day_start.saturating_add(i64::from(b) * MIN_MS);
            if t <= s {
                break;
            }
            if t >= e {
                total = total.saturating_add((e - s) / unit_ms);
            } else {
                total = total.saturating_add((t - s) / unit_ms);
                break;
            }
        }
        total
    }

    /// Find the UTC day `d` such that `units_before_day(d) <= m < units_before_day(d + 1)`
    /// (for `start_at`) or `units_before_day(d) < m <= units_before_day(d + 1)` (for `finish_at`).
    fn find_day_for_units(&self, m: i64, is_finish: bool) -> i64 {
        // Estimate day from week pattern, then binary-search a bracket that covers any exceptions.
        let approx_weeks = if self.total_week_units > 0 {
            m.div_euclid(self.total_week_units)
        } else {
            0
        };
        let center = approx_weeks * 7 - 4;
        // Expand bracket exponentially until it encloses `m`.
        let mut lo = center - 14;
        let mut hi = center + 14;
        let pred_lo = |d: i64| {
            if is_finish {
                self.units_before_day(d) < m
            } else {
                self.units_before_day(d) <= m
            }
        };
        let pred_hi = |d: i64| {
            if is_finish {
                self.units_before_day(d) >= m
            } else {
                self.units_before_day(d) > m
            }
        };
        let mut step = 28i64;
        while !pred_lo(lo) && step < 4_000_000 {
            lo -= step;
            step *= 2;
        }
        step = 28;
        while !pred_hi(hi) && step < 4_000_000 {
            hi += step;
            step *= 2;
        }
        // Binary search for largest `d` with `pred_lo(d)` true.
        while lo + 1 < hi {
            let mid = lo + (hi - lo) / 2;
            if pred_lo(mid) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        lo
    }

    fn start_at(&self, m: i64, unit_ms: i64) -> i64 {
        let d = self.find_day_for_units(m, false);
        let mut rem = m.saturating_sub(self.units_before_day(d));
        let day_start = d.saturating_mul(DAY_MS);
        for &(a, b) in self.day_ivs(d) {
            let span = (i64::from(b - a) * MIN_MS) / unit_ms;
            if rem < span {
                return day_start
                    .saturating_add(i64::from(a) * MIN_MS)
                    .saturating_add(rem.saturating_mul(unit_ms));
            }
            rem -= span;
        }
        let next_d = self.find_day_for_units(m, false);
        next_d.saturating_mul(DAY_MS)
    }

    fn finish_at(&self, m: i64, unit_ms: i64) -> i64 {
        let d = self.find_day_for_units(m, true);
        let mut rem = m.saturating_sub(self.units_before_day(d));
        let day_start = d.saturating_mul(DAY_MS);
        for &(a, b) in self.day_ivs(d) {
            let span = (i64::from(b - a) * MIN_MS) / unit_ms;
            if rem <= span {
                return day_start
                    .saturating_add(i64::from(a) * MIN_MS)
                    .saturating_add(rem.saturating_mul(unit_ms));
            }
            rem -= span;
        }
        day_start
    }

    fn snap_back(&self, t: i64, unit_ms: i64) -> i64 {
        let d = day_index(t);
        let day_start = d * DAY_MS;
        let ivs = self.day_ivs(d);
        // If t is inside a shift [s, e) (including s), keep t.
        for &(a, b) in ivs {
            let s = day_start + i64::from(a) * MIN_MS;
            let e = day_start + i64::from(b) * MIN_MS;
            if t >= s && t < e {
                return t;
            }
        }
        // Otherwise find latest shift close <= t on this day or earlier days.
        for &(_a, b) in ivs.iter().rev() {
            let e = day_start + i64::from(b) * MIN_MS;
            if e <= t {
                return e;
            }
        }
        // Look back across earlier days using units_before_day(d).
        let u = self.units_before_day(d);
        self.finish_at(u, unit_ms)
    }
}

impl SegmentCal {
    fn idx(&self, t: i64, unit_ms: i64) -> i64 {
        let pos = self.starts.partition_point(|&s| s <= t);
        if pos == 0 {
            return 0;
        }
        let i = pos - 1;
        if t >= self.ends[i] {
            self.cum[i] + (self.ends[i] - self.starts[i]) / unit_ms
        } else {
            self.cum[i] + (t - self.starts[i]) / unit_ms
        }
    }

    fn start_at(&self, m: i64, unit_ms: i64) -> i64 {
        let pos = self.cum.partition_point(|&c| c <= m);
        if pos == 0 {
            return self.starts[0];
        }
        let i = pos - 1;
        let span = (self.ends[i] - self.starts[i]) / unit_ms;
        if m - self.cum[i] >= span {
            if i + 1 < self.starts.len() {
                self.starts[i + 1]
            } else {
                self.ends[i] + (m - self.cum[i] - span) * unit_ms
            }
        } else {
            self.starts[i] + (m - self.cum[i]) * unit_ms
        }
    }

    fn finish_at(&self, m: i64, unit_ms: i64) -> i64 {
        if m <= 0 {
            return self.starts[0];
        }
        let pos = self.cum.partition_point(|&c| c < m);
        let i = pos.saturating_sub(1);
        let _ = self.total;
        self.starts[i] + (m - self.cum[i]) * unit_ms
    }

    fn snap_back(&self, t: i64) -> i64 {
        let pos = self.starts.partition_point(|&s| s <= t);
        if pos == 0 {
            return t;
        }
        let i = pos - 1;
        if t < self.ends[i] { t } else { self.ends[i] }
    }
}
