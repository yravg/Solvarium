//! The schedule the prototype shows: a JSON file written by `app/scripts/export-egui-sample.mjs` from the JS
//! engine (solveCPM + an AIRL levelled plan). Day indices are the engine's day grid, finishes are exclusive.

use serde::Deserialize;
use std::collections::BTreeMap;

pub const SAMPLES: [(&str, &str); 2] = [
    (
        "Riverside Depot (construction)",
        include_str!("../assets/construction.json"),
    ),
    ("PSPLIB j301_1", include_str!("../assets/j30.json")),
];

#[derive(Deserialize)]
pub struct Link {
    pub id: String,
    pub kind: String,
    pub lag: i32,
}

#[derive(Deserialize)]
pub struct Demand {
    pub res: String,
    pub qty: f32,
}

#[derive(Deserialize)]
pub struct Activity {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub dur: i32,
    pub preds: Vec<Link>,
    pub es: i32,
    pub ef: i32,
    pub lf: i32,
    pub tf: i32,
    pub critical: bool,
    pub lev_start: i32,
    pub lev_finish: i32,
    pub req: Vec<Demand>,
}

#[derive(Deserialize)]
pub struct Resource {
    pub id: String,
    pub name: String,
    pub cap: f32,
    pub usage_cpm: Vec<f32>,
    pub usage_lev: Vec<f32>,
}

#[derive(Deserialize)]
pub struct Calendar {
    pub id: String,
    pub work: Vec<u8>,
}

#[derive(Deserialize)]
pub struct Schedule {
    pub name: String,
    pub start: String,
    pub default_cal: String,
    pub makespan_cpm: i32,
    pub makespan_lev: i32,
    pub calendars: Vec<Calendar>,
    pub resources: Vec<Resource>,
    pub activities: Vec<Activity>,
    #[serde(skip)]
    pub index: BTreeMap<String, usize>,
    #[serde(skip)]
    pub epoch_day: i64,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Plan {
    Cpm,
    Levelled,
}

/// One line of the activity table: a WBS band or an activity (index into `activities`).
pub enum Row {
    Group {
        name: String,
        count: usize,
        collapsed: bool,
    },
    Act(usize),
}

impl Schedule {
    pub fn parse(json: &str) -> Result<Self, String> {
        let mut s: Schedule = serde_json::from_str(json).map_err(|e| e.to_string())?;
        s.index = s
            .activities
            .iter()
            .enumerate()
            .map(|(i, a)| (a.id.clone(), i))
            .collect();
        s.epoch_day = parse_iso(&s.start).ok_or_else(|| format!("bad start date {}", s.start))?;
        Ok(s)
    }

    /// Start and exclusive finish of activity `i` in `plan`.
    pub fn span(&self, i: usize, plan: Plan) -> (i32, i32) {
        let a = &self.activities[i];
        match plan {
            Plan::Cpm => (a.es, a.ef),
            Plan::Levelled => (a.lev_start, a.lev_finish),
        }
    }

    pub fn makespan(&self, plan: Plan) -> i32 {
        match plan {
            Plan::Cpm => self.makespan_cpm,
            Plan::Levelled => self.makespan_lev,
        }
    }

    pub fn usage<'a>(&self, r: &'a Resource, plan: Plan) -> &'a [f32] {
        match plan {
            Plan::Cpm => &r.usage_cpm,
            Plan::Levelled => &r.usage_lev,
        }
    }

    /// Working-day flags of the project's default calendar (true = work).
    pub fn is_work(&self, day: i32) -> bool {
        let cal = self.calendars.iter().find(|c| c.id == self.default_cal);
        match (cal, usize::try_from(day)) {
            (Some(c), Ok(d)) => c.work.get(d).is_none_or(|&w| w == 1),
            _ => true,
        }
    }

    pub fn working_days(&self, until: i32) -> i32 {
        (0..until).filter(|&d| self.is_work(d)).count() as i32
    }

    /// Rows in file order, grouped by WBS (first appearance order) when any activity has one.
    pub fn rows(&self, collapsed: &std::collections::BTreeSet<String>) -> Vec<Row> {
        if self.activities.iter().all(|a| a.wbs.is_empty()) {
            return (0..self.activities.len()).map(Row::Act).collect();
        }
        let mut groups: Vec<(&str, Vec<usize>)> = Vec::new();
        for (i, a) in self.activities.iter().enumerate() {
            match groups.iter_mut().find(|(w, _)| *w == a.wbs) {
                Some((_, v)) => v.push(i),
                None => groups.push((&a.wbs, vec![i])),
            }
        }
        let mut rows = Vec::new();
        for (name, acts) in groups {
            let shut = collapsed.contains(name);
            rows.push(Row::Group {
                name: name.to_owned(),
                count: acts.len(),
                collapsed: shut,
            });
            if !shut {
                rows.extend(acts.into_iter().map(Row::Act));
            }
        }
        rows
    }

    /// Largest usage above capacity: (resource index, excess, day).
    pub fn max_over(&self, plan: Plan) -> Option<(usize, f32, i32)> {
        let mut best: Option<(usize, f32, i32)> = None;
        for (ri, r) in self.resources.iter().enumerate() {
            for (d, &u) in self.usage(r, plan).iter().enumerate() {
                let over = u - r.cap;
                if over > 0.0 && best.is_none_or(|b| over > b.1) {
                    best = Some((ri, over, d as i32));
                }
            }
        }
        best
    }

    pub fn date(&self, day: i32) -> String {
        let (y, m, d) = civil(self.epoch_day + i64::from(day));
        format!("{d:02} {} {:02}", MONTHS[m as usize - 1], y % 100)
    }

    pub fn civil(&self, day: i32) -> (i64, u32, u32) {
        civil(self.epoch_day + i64::from(day))
    }

    /// Monday = 0.
    pub fn weekday(&self, day: i32) -> i64 {
        (self.epoch_day + i64::from(day) + 3).rem_euclid(7)
    }
}

/// The finish a table prints for an exclusive finish index (engine `finishDayOf`).
pub fn finish_day(f: i32) -> i32 {
    if f > 0 { f - 1 } else { 0 }
}

pub const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// Total-float bands of the React app's float heat map (`FLOAT_GRADIENT`, colors.js), upper bound inclusive.
pub const FLOAT_BANDS: [(&str, i32, [u8; 3]); 6] = [
    ("TF = 0", 0, [0xD9, 0x48, 0x2B]),
    ("1-5 d", 5, [0xE8, 0x83, 0x2B]),
    ("6-10 d", 10, [0xE0, 0xB2, 0x2D]),
    ("11-20 d", 20, [0x8D, 0xB0, 0x4A]),
    ("21-44 d", 44, [0x3E, 0x9B, 0x6B]),
    ("> 44 d", i32::MAX, [0x3E, 0x7C, 0xB1]),
];

pub fn float_histogram(s: &Schedule) -> [usize; 6] {
    let mut bins = [0; 6];
    for a in s.activities.iter().filter(|a| a.dur > 0) {
        let b = FLOAT_BANDS
            .iter()
            .position(|&(_, max, _)| a.tf.max(0) <= max)
            .unwrap_or(5);
        bins[b] += 1;
    }
    bins
}

fn parse_iso(s: &str) -> Option<i64> {
    let mut it = s.split('-').map(|p| p.parse::<i64>().ok());
    let (y, m, d) = (it.next()??, it.next()??, it.next()??);
    // days_from_civil (H. Hinnant)
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    Some(era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468)
}

fn civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn samples_parse_and_dates() {
        for (_, json) in SAMPLES {
            let s = Schedule::parse(json).expect("sample parses");
            assert_eq!(s.date(0), "15 Jul 24");
            assert_eq!(s.weekday(0), 0, "2024-07-15 is a Monday");
            assert!(
                s.activities
                    .iter()
                    .all(|a| a.preds.iter().all(|l| s.index.contains_key(&l.id)))
            );
        }
        let s = Schedule::parse(SAMPLES[0].1).expect("construction parses");
        assert_eq!(s.makespan_cpm, 129);
        assert_eq!(s.date(finish_day(129)), "20 Nov 24");
        assert_eq!(civil(parse_iso("2000-02-29").unwrap_or(0)), (2000, 2, 29));
        assert!(
            s.max_over(Plan::Cpm).is_some(),
            "the CPM plan overloads the excavators"
        );
        assert!(s.max_over(Plan::Levelled).is_none(), "AIRL levels them");
        assert_eq!(float_histogram(&s).iter().sum::<usize>(), 28);
    }
}
