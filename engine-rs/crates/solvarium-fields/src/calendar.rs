//! The working-day counts of `spiderFloats.js` (`workDays`, `segmentsIn`) on the minute calendar of the Spider CPM
//! (`input::WorkCal`, `WorkCalendar` in `app/src/analysis/parity/timeCpm.js`). Every operation keeps the JavaScript order
//! of f64 operations.

use std::cell::OnceCell;
use std::ops::Deref;

use crate::input::WorkCal;

/// One wall-clock day in ms.
pub const DAY: f64 = 86_400_000.0;

/// A `WorkCalendar` rebuilt from its segments (`starts` / `ends`, as the JS constructor leaves them), with the working-day
/// prefix the float set counts with.
#[derive(Debug, Clone)]
pub struct FloatCal {
    cal: WorkCal,
    /// Distinct working days up to and including each segment (`cal._wdD`), built on first use.
    days: OnceCell<Vec<i64>>,
}

/// Why segments do not form a calendar.
#[derive(Debug, Clone, PartialEq)]
pub enum CalError {
    /// No segment, or starts and ends of different lengths.
    Shape,
    /// A unit that is not a positive number.
    Unit,
}

impl std::fmt::Display for CalError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CalError::Shape => {
                f.write_str("calendar: no segments, or starts and ends differ in length")
            }
            CalError::Unit => f.write_str("calendar: the unit is not a positive number"),
        }
    }
}

impl std::error::Error for CalError {}

impl Deref for FloatCal {
    type Target = WorkCal;
    fn deref(&self) -> &WorkCal {
        &self.cal
    }
}

impl FloatCal {
    /// The calendar of the given segments; `cum` is summed as the JS constructor does (whole units per segment).
    pub fn new(starts: Vec<f64>, ends: Vec<f64>, unit: f64) -> Result<Self, CalError> {
        if starts.is_empty() || starts.len() != ends.len() {
            return Err(CalError::Shape);
        }
        if unit.is_nan() || unit <= 0.0 {
            return Err(CalError::Unit);
        }
        let mut cum = Vec::with_capacity(starts.len());
        let mut total = 0.0;
        for (s, e) in starts.iter().zip(&ends) {
            cum.push(total);
            total += ((e - s) / unit).floor();
        }
        Ok(Self {
            cal: WorkCal {
                starts,
                ends,
                cum,
                unit,
            },
            days: OnceCell::new(),
        })
    }

    /// Working segments inside `[a, b)`, clipped (`segmentsIn`).
    pub fn segments_in(&self, a: f64, b: f64, out: &mut Vec<(f64, f64)>) {
        let lo = self.ends.partition_point(|&e| e <= a);
        for k in lo..self.starts.len() {
            if self.starts[k] >= b {
                break;
            }
            let s = a.max(self.starts[k]);
            let e = b.min(self.ends[k]);
            if e > s {
                out.push((s, e));
            }
        }
    }

    fn day_prefix(&self) -> &[i64] {
        self.days.get_or_init(|| {
            let mut d = Vec::with_capacity(self.starts.len());
            let (mut c, mut ld) = (0i64, None);
            for (s, e) in self.starts.iter().zip(&self.ends) {
                let d1 = (s / DAY).floor();
                let d2 = ((e - 1.0) / DAY).floor();
                if d2 >= d1 {
                    c += (d2 - d1) as i64 + 1 - i64::from(ld == Some(d1));
                    ld = Some(d2);
                }
                d.push(c);
            }
            d
        })
    }

    /// Distinct wall-clock days that hold working time inside `[a, b)` (`workDays`, same segment walk and prefix).
    pub fn work_days(&self, a: f64, b: f64) -> i64 {
        if b <= a {
            return 0;
        }
        let (s, e) = (&self.starts, &self.ends);
        let lo = e.partition_point(|&x| x <= a);
        let kk = s.partition_point(|&x| x < b);
        let mut n = 0i64;
        let mut last: Option<f64> = None;
        let seg = |k: usize, n: &mut i64, last: &mut Option<f64>| {
            let hi = b.min(e[k]);
            let lo_t = a.max(s[k]);
            let d1 = (lo_t / DAY).floor();
            let d2 = ((hi - 1.0) / DAY).floor();
            if d2 < d1 || hi <= lo_t {
                return;
            }
            *n += (d2 - d1) as i64 + 1 - i64::from(*last == Some(d1));
            *last = Some(d2);
        };
        if kk <= lo + 2 {
            for k in lo..kk {
                seg(k, &mut n, &mut last);
            }
            return n;
        }
        let d = self.day_prefix();
        seg(lo, &mut n, &mut last);
        let (m1, m2) = (lo + 1, kk - 2);
        let f1 = (s[m1] / DAY).floor();
        let l1 = ((e[m1 - 1] - 1.0) / DAY).floor();
        let shared = i64::from(f1 == l1);
        n += d[m2] - d[m1 - 1] + shared - i64::from(last == Some(f1));
        last = Some(((e[m2] - 1.0) / DAY).floor());
        seg(kk - 1, &mut n, &mut last);
        n
    }
}
