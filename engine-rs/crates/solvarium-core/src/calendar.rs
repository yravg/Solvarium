//! Working calendars on the engine's integer day grid (engine.js "Calendars").
//!
//! Day 0 = project start. An activity of duration d starting at s occupies the
//! first d working days at or after s; its finish is the day after the last one
//! (exclusive). Day arithmetic runs in i64 and saturates where a huge d or lag
//! could overflow, so no input panics; every result lies in [-1, horizon + 1]
//! or is an input passed through, as in JavaScript.

use std::collections::BTreeSet;

/// `makeCalendar` result. Field names follow engine.js in snake case.
#[derive(Debug, Clone, PartialEq)]
pub struct Calendar {
    pub id: String,
    pub name: String,
    /// Working weekdays, index 0 = Monday.
    pub week: [bool; 7],
    /// Weekday (0 = Monday) of project day 0.
    pub day0: usize,
    pub horizon: i32,
    /// Days 0..=horizon+1.
    pub is_work: Vec<bool>,
    /// Working days in 0..=horizon, ascending.
    pub work_list: Vec<i32>,
    /// Working days strictly before t, for t in 0..=horizon+1.
    pub idx_before: Vec<i32>,
    /// Index into `work_list` of the first working day at or after t.
    pub first_idx_at_or_after: Vec<i32>,
    /// Holidays inside 0..=horizon+1, sorted; `Some` whenever exceptions were given.
    pub exceptions: Option<Vec<i32>>,
    /// Working exceptions inside 0..=horizon+1, sorted; `Some` whenever exceptions were given.
    pub work_exceptions: Option<Vec<i32>>,
}

impl Calendar {
    /// `makeCalendar(id, name, week, day0, horizon)`: the plain weekly pattern.
    /// A negative horizon is read as 0 (JavaScript has no meaningful result for it).
    pub fn new(id: &str, name: &str, week: [bool; 7], day0: usize, horizon: i32) -> Self {
        Self::with_exceptions(id, name, week, day0, horizon, &[], &[])
    }

    /// `makeCalendarWithExceptions`: `non_work_days` removed from the weekly pattern,
    /// `work_days` added to it; a day in both is non-working.
    pub fn with_exceptions(
        id: &str,
        name: &str,
        week: [bool; 7],
        day0: usize,
        horizon: i32,
        non_work_days: &[i32],
        work_days: &[i32],
    ) -> Self {
        let horizon = horizon.max(0);
        let non_work: BTreeSet<i32> = non_work_days.iter().copied().collect();
        let work_x: BTreeSet<i32> = work_days.iter().copied().collect();
        let len = horizon as usize + 2;
        let mut is_work = vec![false; len];
        let mut idx_before = vec![0; len];
        let mut work_list = Vec::new();
        let mut c = 0;
        for t in 0..=horizon + 1 {
            let ti = t as usize;
            idx_before[ti] = c;
            let w = if non_work.contains(&t) {
                false
            } else {
                work_x.contains(&t) || week[(day0 + ti) % 7]
            };
            is_work[ti] = w;
            if w && t <= horizon {
                work_list.push(t);
                c += 1;
            }
        }
        let mut first_idx_at_or_after = vec![0; len];
        let mut j = 0;
        for (t, slot) in (0..=horizon + 1).zip(first_idx_at_or_after.iter_mut()) {
            while j < work_list.len() && work_list[j] < t {
                j += 1;
            }
            *slot = j as i32;
        }
        let in_grid = |s: &BTreeSet<i32>| {
            s.iter()
                .copied()
                .filter(|&t| (0..=horizon + 1).contains(&t))
                .collect()
        };
        let has_exceptions = !non_work.is_empty() || !work_x.is_empty();
        Self {
            id: id.to_owned(),
            name: name.to_owned(),
            week,
            day0,
            horizon,
            is_work,
            work_list,
            idx_before,
            first_idx_at_or_after,
            exceptions: has_exceptions.then(|| in_grid(&non_work)),
            work_exceptions: has_exceptions.then(|| in_grid(&work_x)),
        }
    }

    /// `calendarHasExceptions`.
    pub fn has_exceptions(&self) -> bool {
        self.exceptions.as_ref().is_some_and(|e| !e.is_empty())
            || self.work_exceptions.as_ref().is_some_and(|e| !e.is_empty())
    }

    fn h(&self) -> i64 {
        i64::from(self.horizon)
    }

    fn n_work(&self) -> i64 {
        self.work_list.len() as i64
    }

    /// `work_list[k]` for a k already checked to be in range.
    fn work(&self, k: i64) -> i64 {
        i64::from(self.work_list[k as usize])
    }

    /// `firstIdxAtOrAfter[max(0, min(t, horizon))]`.
    fn first_at(&self, t: i64) -> i64 {
        i64::from(self.first_idx_at_or_after[t.clamp(0, self.h()) as usize])
    }

    /// `addWork`: finish (exclusive) of `d` working days starting at or after `s`.
    pub fn add_work(&self, s: i64, d: i64) -> i64 {
        if d <= 0 {
            return s;
        }
        let k = self.first_at(s).saturating_add(d - 1);
        if k >= self.n_work() {
            self.h() + 1
        } else {
            self.work(k) + 1
        }
    }

    /// `snapStart`: the day the work actually begins (next working day).
    pub fn snap_start(&self, s: i64, d: i64) -> i64 {
        if d <= 0 {
            return s;
        }
        let i = self.first_at(s);
        if i < self.n_work() {
            self.work(i)
        } else {
            self.h() + 1
        }
    }

    /// `minStartForFinish`: least start whose finish is at least `x` (FF / SF implied starts).
    pub fn min_start_for_finish(&self, x: i64, d: i64) -> i64 {
        if d <= 0 {
            return x;
        }
        let j = self.work_list.partition_point(|&w| i64::from(w) + 1 < x) as i64;
        if j >= self.n_work() {
            return self.h() + 1;
        }
        self.work((j - d + 1).max(0))
    }

    /// `maxStartForFinish`: greatest start whose finish is at most `f` (backward pass); -1 when none.
    pub fn max_start_for_finish(&self, f: i64, d: i64) -> i64 {
        if d <= 0 {
            return f;
        }
        let j = self.work_list.partition_point(|&w| i64::from(w) < f) as i64 - 1;
        if j < 0 || j - d + 1 < 0 {
            return -1;
        }
        self.work(j - d + 1)
    }

    /// `advanceWork`: `t` moved by `lag` working days (lag may be 0 or negative).
    pub fn advance_work(&self, t: i64, lag: i64) -> i64 {
        if lag == 0 {
            return t;
        }
        if lag > 0 {
            let k = self.first_at(t).saturating_add(lag - 1);
            return if k >= self.n_work() {
                self.h() + 1
            } else {
                self.work(k) + 1
            };
        }
        let k = self.wd_before(t) + lag;
        if k < 0 { 0 } else { self.work(k) }
    }

    /// `wdBefore`: working days in [0, t).
    pub fn wd_before(&self, t: i64) -> i64 {
        i64::from(self.idx_before[t.clamp(0, self.h() + 1) as usize])
    }

    /// `wdBetween`: working days in [s, f).
    pub fn wd_between(&self, s: i64, f: i64) -> i64 {
        self.wd_before(f) - self.wd_before(s)
    }
}
