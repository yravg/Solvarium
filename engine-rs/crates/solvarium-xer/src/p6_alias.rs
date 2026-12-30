//! P6BP-220 alias reader: single-pass topological Expected Finish remaining-duration derivation
//! (port of `app/src/io/p6Alias.ts`).

use std::collections::{HashMap, VecDeque};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6AliasPredecessor {
    pub id: String,
    #[serde(default)]
    pub r#type: Option<String>,
    #[serde(default)]
    pub lag: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6AliasConstraint {
    pub r#type: String,
    pub day: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6AliasActivity {
    pub id: String,
    pub dur: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remain: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(default, rename = "msKind", skip_serializing_if = "Option::is_none")]
    pub ms_kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cal: Option<String>,
    #[serde(default)]
    pub preds: Vec<P6AliasPredecessor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cstr: Option<P6AliasConstraint>,
    #[serde(default, rename = "actStart", skip_serializing_if = "Option::is_none")]
    pub act_start: Option<i64>,
    #[serde(default, rename = "actFinish", skip_serializing_if = "Option::is_none")]
    pub act_finish: Option<i64>,
    #[serde(default, rename = "expFinish", skip_serializing_if = "Option::is_none")]
    pub exp_finish: Option<i64>,
    #[serde(default, rename = "resumeDay", skip_serializing_if = "Option::is_none")]
    pub resume_day: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6AliasSchedOptions {
    #[serde(default, rename = "useExpectEnd")]
    pub use_expect_end: bool,
    #[serde(default)]
    pub progress: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6AliasProject {
    #[serde(default)]
    pub activities: Vec<P6AliasActivity>,
    #[serde(rename = "defaultCal")]
    pub default_cal: String,
    #[serde(default, rename = "dataDate")]
    pub data_date: i64,
    #[serde(default, rename = "schedOptions")]
    pub sched_options: Option<P6AliasSchedOptions>,
}

fn is_due(a: &P6AliasActivity) -> bool {
    if a.exp_finish.is_none()
        || a.kind.as_deref() == Some("LOE")
        || a.ms_kind.as_deref().is_some_and(|s| !s.is_empty())
    {
        return false;
    }
    let st = a.status.as_deref().unwrap_or("NotStart");
    st == "Active" || (st == "NotStart" && a.dur > 0)
}

/// Apply Expected Finish (`useExpectEnd`) remaining-duration derivation in a single topological pass.
pub fn apply_p6_aliases(
    project: &P6AliasProject,
    calendars: &HashMap<String, Calendar>,
) -> P6AliasProject {
    let Some(so) = project.sched_options.as_ref() else {
        return project.clone();
    };
    if !so.use_expect_end {
        return project.clone();
    }
    let acts = &project.activities;
    let n = acts.len();
    if !acts.iter().any(is_due) {
        return project.clone();
    }

    let by_id: HashMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let mut indeg = vec![0usize; n];
    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    for (i, a) in acts.iter().enumerate() {
        for l in &a.preds {
            if let Some(&p) = by_id.get(l.id.as_str()) {
                succ[p].push(i);
                indeg[i] += 1;
            }
        }
    }

    let mut q = VecDeque::new();
    let mut order = Vec::with_capacity(n);
    for (i, &deg) in indeg.iter().enumerate() {
        if deg == 0 {
            q.push_back(i);
        }
    }
    while let Some(u) = q.pop_front() {
        order.push(u);
        for &v in &succ[u] {
            indeg[v] -= 1;
            if indeg[v] == 0 {
                q.push_back(v);
            }
        }
    }
    if order.len() != n {
        return project.clone();
    }

    let dd = project.data_date;
    let oos = so.progress.as_deref() == Some("Progress override");
    let mut s_arr = vec![0i64; n];
    let mut f_arr = vec![0i64; n];
    let mut out = acts.clone();
    let mut moved = false;

    for i in order {
        let a = &acts[i];
        let cal_key = a.cal.as_deref().unwrap_or(project.default_cal.as_str());
        let Some(cal) = calendars.get(cal_key) else {
            continue;
        };
        let st = a.status.as_deref().unwrap_or("NotStart");
        if st == "Complete" {
            s_arr[i] = a.act_start.unwrap_or(0);
            f_arr[i] = a.act_finish.unwrap_or(s_arr[i]);
            continue;
        }
        let d0 = if st == "Active" {
            a.remain.unwrap_or(a.dur)
        } else {
            a.dur
        };
        let mut es = cal.snap_start(if st == "Active" { dd } else { dd.max(0) }, d0);
        let due_flag = is_due(a);

        if !(st == "Active" && oos) {
            for l in &a.preds {
                let Some(&p) = by_id.get(l.id.as_str()) else {
                    continue;
                };
                let ltype = l.r#type.as_deref().unwrap_or("FS");
                let lag = l.lag.unwrap_or(0);
                if due_flag && matches!(ltype, "FF" | "SF") {
                    continue;
                }
                let p_cal_key = acts[p]
                    .cal
                    .as_deref()
                    .unwrap_or(project.default_cal.as_str());
                let p_cal = calendars.get(p_cal_key).unwrap_or(cal);
                let base = if matches!(ltype, "SS" | "SF") {
                    s_arr[p]
                } else {
                    f_arr[p]
                };
                let raw = if lag != 0 {
                    p_cal.advance_work(base, lag)
                } else {
                    base
                };
                if matches!(ltype, "FS" | "SS") {
                    es = es.max(cal.snap_start(raw, d0));
                }
            }
        }

        if let Some(c) = a.cstr.as_ref()
            && matches!(c.r#type.as_str(), "SNET" | "SO" | "MSO")
        {
            es = es.max(cal.snap_start(c.day, d0));
        }
        if st == "Active"
            && let Some(rd) = a.resume_day
        {
            es = es.max(cal.snap_start(rd, d0));
        }

        let rem = if due_flag {
            let ef = a.exp_finish.unwrap_or(0);
            cal.wd_between(es, ef + 1).max(0)
        } else {
            d0
        };
        if due_flag && rem != d0 {
            moved = true;
            if st == "Active" {
                out[i].remain = Some(rem);
            } else {
                out[i].dur = rem;
            }
        }
        if st == "Active" {
            s_arr[i] = a.act_start.unwrap_or(es);
            f_arr[i] = cal.add_work(es, rem);
        } else {
            s_arr[i] = es;
            f_arr[i] = cal.add_work(es, rem);
        }
    }

    if moved {
        let mut next = project.clone();
        next.activities = out;
        next
    } else {
        project.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn derives_expected_finish_remaining_duration() {
        let cal = Calendar::new(
            "STD",
            "Standard",
            [true, true, true, true, true, false, false],
            0,
            200,
        );
        let mut cals = HashMap::new();
        cals.insert("STD".into(), cal);
        let proj = P6AliasProject {
            activities: vec![
                P6AliasActivity {
                    id: "A1".into(),
                    dur: 5,
                    ..Default::default()
                },
                P6AliasActivity {
                    id: "A2".into(),
                    dur: 5,
                    preds: vec![P6AliasPredecessor {
                        id: "A1".into(),
                        r#type: Some("FS".into()),
                        lag: Some(0),
                    }],
                    exp_finish: Some(9),
                    ..Default::default()
                },
            ],
            default_cal: "STD".into(),
            data_date: 0,
            sched_options: Some(P6AliasSchedOptions {
                use_expect_end: true,
                progress: None,
            }),
        };
        let res = apply_p6_aliases(&proj, &cals);
        assert_eq!(res.activities[1].dur, 3);
    }
}
