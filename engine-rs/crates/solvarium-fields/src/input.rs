//! Input types two field families share.

use serde::Deserialize;

use crate::js::{InputError, refuse};

/// A Spider minute calendar (`app/src/analysis/parity/timeCpm.js` `WorkCalendar`) as its arrays: merged working intervals
/// `[starts[i], ends[i])` in UTC ms, `cum[i]` the working units before interval i, `unit` ms per unit. The maths is the JS
/// one in f64, operation for operation.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct WorkCal {
    /// Interval starts, ascending.
    pub starts: Vec<f64>,
    /// Interval ends.
    pub ends: Vec<f64>,
    /// Working units before each interval.
    pub cum: Vec<f64>,
    /// Milliseconds per working unit.
    pub unit: f64,
}

fn bisect_right(a: &[f64], x: f64) -> usize {
    a.partition_point(|&v| v <= x)
}

fn bisect_left(a: &[f64], x: f64) -> usize {
    a.partition_point(|&v| v < x)
}

impl WorkCal {
    /// The calendar when its arrays have the shape the constructor makes (at least one interval, equal lengths, no units before the first).
    pub fn checked(self) -> Result<Self, InputError> {
        if self.starts.is_empty()
            || self.ends.len() != self.starts.len()
            || self.cum.len() != self.starts.len()
            || self.cum[0] != 0.0
        {
            return refuse(
                "a minute calendar that is not the WorkCalendar constructor's (no interval, lengths differ, cum[0] not 0)",
            );
        }
        Ok(self)
    }

    fn span(&self, i: usize) -> f64 {
        ((self.ends[i] - self.starts[i]) / self.unit).floor()
    }

    /// `idx(t)`: working units elapsed before moment t.
    pub fn idx(&self, t: f64) -> f64 {
        let Some(i) = bisect_right(&self.starts, t).checked_sub(1) else {
            return 0.0;
        };
        if t >= self.ends[i] {
            self.cum[i] + self.span(i)
        } else {
            self.cum[i] + ((t - self.starts[i]) / self.unit).floor()
        }
    }

    /// `startAt(m)`: the moment working unit m begins (a start skips to the next shift).
    pub fn start_at(&self, m: f64) -> f64 {
        let Some(i) = bisect_right(&self.cum, m).checked_sub(1) else {
            return self.starts[0];
        };
        let span = self.span(i);
        if m - self.cum[i] >= span {
            if i + 1 < self.starts.len() {
                self.starts[i + 1]
            } else {
                self.ends[i] + (m - self.cum[i] - span) * self.unit
            }
        } else {
            self.starts[i] + (m - self.cum[i]) * self.unit
        }
    }

    /// `finishAt(m)`: the moment working unit m ends (a finish stays at the shift end).
    pub fn finish_at(&self, m: f64) -> f64 {
        if m <= 0.0 {
            return self.starts[0];
        }
        let i = bisect_left(&self.cum, m).saturating_sub(1);
        self.starts[i] + (m - self.cum[i]) * self.unit
    }

    /// `add(t, n, false)`: n working units after t, as a finish.
    pub fn add(&self, t: f64, n: f64) -> f64 {
        self.finish_at(self.idx(t) + n)
    }

    /// `snapStart(t)`.
    pub fn snap_start(&self, t: f64) -> f64 {
        self.start_at(self.idx(t))
    }

    /// `snapFinish(t)`.
    pub fn snap_finish(&self, t: f64) -> f64 {
        self.finish_at(self.idx(t))
    }
}
