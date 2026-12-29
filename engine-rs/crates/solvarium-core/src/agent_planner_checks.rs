//! Principal-planner schedule review checks (`plannerReview`, 9 checks, 0..100 score)
//! (port of `app/src/agent/plannerChecks.ts`).
//!
//! Pure, zero-panic, zero external deps. Uses [`crate::agent_builder_score::open_end_count`].

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::agent_builder_score::{BuilderActivityLike, BuilderPredRef, open_end_count};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerActivity {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub dur: i64,
    #[serde(default)]
    pub preds: Vec<BuilderPredRef>,
    #[serde(default)]
    pub req: HashMap<String, i64>,
    #[serde(default)]
    pub concepts: Vec<String>,
    #[serde(default)]
    pub group_tag: Option<String>,
    #[serde(default)]
    pub vessel_keys: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerResource {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub vessel_keys: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerProblem {
    pub kind: String,
    #[serde(default)]
    pub id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerDateRange {
    pub start: i64,
    pub finish: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerExpectation {
    #[serde(default)]
    pub sequences: Vec<(String, String)>,
    #[serde(default)]
    pub milestones: Vec<String>,
    #[serde(default)]
    pub critical: Vec<String>,
    #[serde(default)]
    pub vessels: Vec<String>,
    #[serde(default)]
    pub exclusive: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlannerReviewInput {
    pub expectations: PlannerExpectation,
    #[serde(default)]
    pub activities: Vec<PlannerActivity>,
    #[serde(default)]
    pub resources: Vec<PlannerResource>,
    #[serde(default)]
    pub problems: Vec<PlannerProblem>,
    #[serde(default)]
    pub dates_kind: Option<String>,
    #[serde(default)]
    pub dates: HashMap<String, PlannerDateRange>,
    #[serde(default)]
    pub cpm_tf: Option<HashMap<String, i64>>,
    #[serde(default)]
    pub spec_workdays: Option<i64>,
    #[serde(default)]
    pub expected_workdays: Option<i64>,
    #[serde(default)]
    pub idle_days: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlannerCheckItem {
    pub id: String,
    pub pass: bool,
    pub value: Option<f64>,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlannerReviewResult {
    pub score: i64,
    pub checks: Vec<PlannerCheckItem>,
}

fn frac(ok: usize, n: usize) -> f64 {
    if n == 0 {
        1.0
    } else {
        ((ok as f64 / n as f64) * 1000.0).round() / 1000.0
    }
}

fn is_mob(name: &str) -> bool {
    let lo = name.to_ascii_lowercase();
    let b = lo.as_bytes();
    for needle in ["mobilis", "mobiliz"] {
        let nb = needle.as_bytes();
        if b.len() < nb.len() {
            continue;
        }
        for i in 0..=b.len() - nb.len() {
            if &b[i..i + nb.len()] == nb && (i == 0 || !b[i - 1].is_ascii_lowercase()) {
                return true;
            }
        }
    }
    false
}

fn is_demob(name: &str) -> bool {
    let lo = name.to_ascii_lowercase();
    lo.contains("demobilis") || lo.contains("demobiliz")
}

/// Run all 9 principal-planner checks and return 0..100 score + check details.
#[must_use]
pub fn planner_review(input: &PlannerReviewInput) -> PlannerReviewResult {
    let p = &input.expectations;
    let acts = &input.activities;
    let res_list = &input.resources;
    let expected_wd = input.expected_workdays.unwrap_or(7);
    let idle_days = input.idle_days.unwrap_or(10);
    let has_dates = !input.dates.is_empty();
    let dates_kind = input.dates_kind.as_deref().unwrap_or("cpm");

    let match_concept = |key: &str| -> Vec<&PlannerActivity> {
        acts.iter()
            .filter(|a| a.concepts.iter().any(|c| c == key))
            .collect()
    };

    let mut checks: Vec<PlannerCheckItem> = Vec::with_capacity(9);

    // 1. concepts
    let mut used_seen: HashSet<&str> = HashSet::new();
    let mut used: Vec<&str> = Vec::new();
    for (a, b) in &p.sequences {
        if used_seen.insert(a.as_str()) {
            used.push(a.as_str());
        }
        if used_seen.insert(b.as_str()) {
            used.push(b.as_str());
        }
    }
    for m in &p.milestones {
        if used_seen.insert(m.as_str()) {
            used.push(m.as_str());
        }
    }
    for c in &p.critical {
        if used_seen.insert(c.as_str()) {
            used.push(c.as_str());
        }
    }
    let missing: Vec<&str> = used
        .iter()
        .copied()
        .filter(|k| match_concept(k).is_empty())
        .collect();
    checks.push(PlannerCheckItem {
        id: "concepts".into(),
        pass: missing.is_empty(),
        value: Some(frac(used.len() - missing.len(), used.len())),
        detail: if missing.is_empty() {
            format!("all {} named concepts are on the schedule", used.len())
        } else {
            format!("no activity matches {}", missing.join(", "))
        },
    });

    // 2. sequences
    let mut groups: Vec<String> = Vec::new();
    let mut seen_g: HashSet<String> = HashSet::new();
    for a in acts {
        if let Some(ref g) = a.group_tag
            && seen_g.insert(g.clone())
        {
            groups.push(g.clone());
        }
    }
    let tags: Vec<Option<&str>> = if groups.is_empty() {
        vec![None]
    } else {
        groups.iter().map(|s| Some(s.as_str())).collect()
    };
    let mut bad_pairs: Vec<String> = Vec::new();
    for (before, after) in &p.sequences {
        for &tag in &tags {
            let scope = |a: &&PlannerActivity| -> bool {
                tag.is_none() || a.group_tag.is_none() || a.group_tag.as_deref() == tag
            };
            let bs: Vec<&PlannerActivity> =
                match_concept(before).into_iter().filter(scope).collect();
            let as_: Vec<&PlannerActivity> =
                match_concept(after).into_iter().filter(scope).collect();
            let at = tag.map(|t| format!(" ({t})")).unwrap_or_default();
            if bs.is_empty() || as_.is_empty() {
                let which = if bs.is_empty() { before } else { after };
                bad_pairs.push(format!("{before} → {after}{at}: {which} is missing"));
                continue;
            }
            if !has_dates {
                bad_pairs.push(format!("{before} → {after}{at}: no dates to compare"));
                continue;
            }
            let lf = bs
                .iter()
                .filter_map(|a| input.dates.get(&a.id).map(|d| d.finish))
                .max();
            let es = as_
                .iter()
                .filter_map(|a| input.dates.get(&a.id).map(|d| d.start))
                .min();
            if !matches!((lf, es), (Some(l), Some(e)) if l <= e) {
                let late = bs
                    .iter()
                    .filter(|a| input.dates.get(&a.id).map(|d| d.finish) == lf)
                    .map(|a| {
                        format!(
                            "{} finishes {}",
                            a.name,
                            input
                                .dates
                                .get(&a.id)
                                .map(|d| d.finish.to_string())
                                .unwrap_or_else(|| "?".into())
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                let early = as_
                    .iter()
                    .filter(|a| input.dates.get(&a.id).map(|d| d.start) == es)
                    .map(|a| {
                        format!(
                            "{} starts {}",
                            a.name,
                            input
                                .dates
                                .get(&a.id)
                                .map(|d| d.start.to_string())
                                .unwrap_or_else(|| "?".into())
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                bad_pairs.push(format!(
                    "{before} → {after}{at} out of order: {late}; {early}"
                ));
            }
        }
    }
    let pair_checks = p.sequences.len() * tags.len();
    checks.push(PlannerCheckItem {
        id: "sequences".into(),
        pass: bad_pairs.is_empty(),
        value: Some(frac(
            pair_checks.saturating_sub(bad_pairs.len()),
            pair_checks,
        )),
        detail: if bad_pairs.is_empty() {
            format!(
                "all {pair_checks} concept pair{} are in order ({} dates)",
                if pair_checks == 1 { "" } else { "s" },
                if has_dates { dates_kind } else { "n/a" }
            )
        } else {
            bad_pairs.join(" | ")
        },
    });

    // 3. milestones
    let bad_ms: Vec<&String> = p
        .milestones
        .iter()
        .filter(|k| {
            let ms = match_concept(k);
            ms.is_empty() || !ms.iter().any(|a| a.dur == 0)
        })
        .collect();
    checks.push(PlannerCheckItem {
        id: "milestones".into(),
        pass: bad_ms.is_empty(),
        value: Some(frac(p.milestones.len() - bad_ms.len(), p.milestones.len())),
        detail: if bad_ms.is_empty() {
            format!("all {} milestones are zero-duration", p.milestones.len())
        } else {
            bad_ms
                .iter()
                .map(|k| {
                    let ms = match_concept(k);
                    if ms.is_empty() {
                        format!("{k} is missing")
                    } else {
                        let desc = ms
                            .iter()
                            .map(|a| format!("{} {} d", a.name, a.dur))
                            .collect::<Vec<_>>()
                            .join(", ");
                        format!("{k} has no zero-duration activity ({desc})")
                    }
                })
                .collect::<Vec<_>>()
                .join(" | ")
        },
    });

    // 4. vessels
    let mut bad_vessels: Vec<String> = Vec::new();
    for vk in &p.vessels {
        let present = acts.iter().any(|a| a.vessel_keys.iter().any(|k| k == vk))
            || res_list
                .iter()
                .any(|r| r.vessel_keys.iter().any(|k| k == vk));
        if !present {
            bad_vessels.push(format!("{vk} is not in any activity or resource name"));
            continue;
        }
        let mob = acts
            .iter()
            .any(|a| is_mob(&a.name) && a.vessel_keys.iter().any(|k| k == vk));
        let demob = acts
            .iter()
            .any(|a| is_demob(&a.name) && a.vessel_keys.iter().any(|k| k == vk));
        if !mob {
            bad_vessels.push(format!("{vk} has no mobilise activity"));
        }
        if !demob {
            bad_vessels.push(format!("{vk} has no demobilise activity"));
        }
    }
    checks.push(PlannerCheckItem {
        id: "vessels".into(),
        pass: bad_vessels.is_empty(),
        value: Some(frac(
            p.vessels.len().saturating_sub(bad_vessels.len()),
            p.vessels.len(),
        )),
        detail: if bad_vessels.is_empty() {
            format!(
                "all {} vessels are mobilised and demobilised",
                p.vessels.len()
            )
        } else {
            bad_vessels.join(" | ")
        },
    });

    // 5. exclusive
    let mut bad_excl: Vec<String> = Vec::new();
    for rname in &p.exclusive {
        if !has_dates {
            bad_excl.push(format!("{rname}: no dates to compare"));
            continue;
        }
        let res = res_list.iter().find(|r| &r.name == rname);
        let mut timed: Vec<(&PlannerActivity, i64, i64)> = match res {
            Some(r) => acts
                .iter()
                .filter(|a| a.req.get(&r.id).copied().unwrap_or(0) > 0)
                .filter_map(|a| input.dates.get(&a.id).map(|d| (a, d.start, d.finish)))
                .collect(),
            None => Vec::new(),
        };
        timed.sort_by_key(|&(_, s, _)| s);
        let mut prev: Option<(&PlannerActivity, i64, i64)> = None;
        for item in timed {
            if let Some((pa, ps, pf)) = prev
                && item.1 <= pf
            {
                bad_excl.push(format!(
                    "{rname} double-booked: {} ({ps} → {pf}) and {} ({} → {})",
                    pa.name, item.0.name, item.1, item.2
                ));
                break;
            }
            if prev.is_none_or(|(_, _, pf)| item.2 > pf) {
                prev = Some(item);
            }
        }
    }
    checks.push(PlannerCheckItem {
        id: "exclusive".into(),
        pass: bad_excl.is_empty(),
        value: Some(frac(
            p.exclusive.len().saturating_sub(bad_excl.len()),
            p.exclusive.len(),
        )),
        detail: if bad_excl.is_empty() {
            let names = if p.exclusive.is_empty() {
                "no exclusive resource".to_string()
            } else {
                p.exclusive.join(", ")
            };
            format!("no overlap on {names}")
        } else {
            bad_excl.join(" | ")
        },
    });

    // 6. critical
    let bad_crit: Vec<&String> = p
        .critical
        .iter()
        .filter(|k| {
            let ms = match_concept(k);
            let Some(ref tf) = input.cpm_tf else {
                return true;
            };
            ms.is_empty() || !ms.iter().any(|a| tf.get(&a.id).copied() == Some(0))
        })
        .collect();
    checks.push(PlannerCheckItem {
        id: "critical".into(),
        pass: bad_crit.is_empty(),
        value: Some(frac(p.critical.len() - bad_crit.len(), p.critical.len())),
        detail: if bad_crit.is_empty() {
            format!(
                "all {} critical concepts are on the CPM critical path",
                p.critical.len()
            )
        } else {
            bad_crit
                .iter()
                .map(|k| {
                    let ms = match_concept(k);
                    if ms.is_empty() {
                        format!("{k} is missing")
                    } else {
                        let desc = ms
                            .iter()
                            .map(|a| {
                                let tfs = input
                                    .cpm_tf
                                    .as_ref()
                                    .and_then(|m| m.get(&a.id))
                                    .map(|v| v.to_string())
                                    .unwrap_or_else(|| "?".into());
                                format!("{} TF {tfs}", a.name)
                            })
                            .collect::<Vec<_>>()
                            .join(", ");
                        format!("{k} has no total-float-0 activity ({desc})")
                    }
                })
                .collect::<Vec<_>>()
                .join(" | ")
        },
    });

    // 7. logic
    let b_acts: Vec<BuilderActivityLike> = acts
        .iter()
        .map(|a| BuilderActivityLike {
            id: a.id.clone(),
            preds: a.preds.clone(),
            wbs: None,
        })
        .collect();
    let oe = open_end_count(&b_acts);
    let starts = acts.iter().filter(|a| a.preds.is_empty()).count();
    let mut has_succ: HashSet<&str> = HashSet::new();
    for a in acts {
        for pr in &a.preds {
            has_succ.insert(pr.id());
        }
    }
    let ends = acts
        .iter()
        .filter(|a| !has_succ.contains(a.id.as_str()))
        .count();
    let logic_bad = acts.is_empty() || oe > 0 || !input.problems.is_empty();
    checks.push(PlannerCheckItem {
        id: "logic".into(),
        pass: !logic_bad,
        value: Some((input.problems.len() + oe) as f64),
        detail: if logic_bad {
            let prob_list = if input.problems.is_empty() {
                String::new()
            } else {
                let s = input
                    .problems
                    .iter()
                    .map(|x| format!("{} {}", x.kind, x.id).trim().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                format!(": {s}")
            };
            format!(
                "{} builder problem(s){prob_list}; {oe} open end(s); {starts} start(s), {ends} finish(es)",
                input.problems.len()
            )
        } else {
            "one start, one finish, no open end, no builder problem".into()
        },
    });

    // 8. calendar
    let cal_ok = input.spec_workdays == Some(expected_wd);
    checks.push(PlannerCheckItem {
        id: "calendar".into(),
        pass: cal_ok,
        value: input.spec_workdays.map(|v| v as f64),
        detail: if cal_ok {
            format!("{expected_wd}-day week")
        } else {
            let got_s = input
                .spec_workdays
                .map(|v| v.to_string())
                .unwrap_or_else(|| "not set".into());
            format!("workdays {got_s}, expected {expected_wd}")
        },
    });

    // 9. justInTime
    let mobs: Vec<&PlannerActivity> = acts
        .iter()
        .filter(|a| is_mob(&a.name) && p.vessels.iter().any(|vk| a.vessel_keys.contains(vk)))
        .collect();
    let (jit_pass, max_tf, jit_detail) = match input.cpm_tf {
        None => (false, None, "no CPM to read total float".to_string()),
        Some(ref tf) => {
            let late: Vec<&PlannerActivity> = mobs
                .iter()
                .copied()
                .filter(|a| !(tf.get(&a.id).copied().unwrap_or(i64::MAX) <= idle_days))
                .collect();
            let mt = mobs
                .iter()
                .filter_map(|a| tf.get(&a.id).copied())
                .max()
                .map(|v| v as f64);
            let detail = if !late.is_empty() {
                late.iter()
                    .map(|a| {
                        format!(
                            "{} waits {} d (limit {idle_days})",
                            a.name,
                            tf.get(&a.id).copied().unwrap_or(0)
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(" | ")
            } else if !mobs.is_empty() {
                format!(
                    "all {} vessel mobilisations are within {idle_days} d float",
                    mobs.len()
                )
            } else {
                "no vessel mobilisation activity".to_string()
            };
            (late.is_empty(), mt, detail)
        }
    };
    checks.push(PlannerCheckItem {
        id: "justInTime".into(),
        pass: jit_pass,
        value: max_tf,
        detail: jit_detail,
    });

    let passed = checks.iter().filter(|c| c.pass).count();
    let score = ((100.0 * passed as f64) / checks.len() as f64).round() as i64;
    PlannerReviewResult { score, checks }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scores_clean_offshore_schedule_100() {
        let input = PlannerReviewInput {
            expectations: PlannerExpectation {
                sequences: vec![("mob".into(), "lift".into())],
                milestones: vec!["rfs".into()],
                critical: vec!["lift".into()],
                vessels: vec!["hlv".into()],
                exclusive: vec!["HLV".into()],
            },
            activities: vec![
                PlannerActivity {
                    id: "A1".into(),
                    name: "Mobilise HLV".into(),
                    dur: 3,
                    preds: vec![],
                    req: HashMap::from([("R1".into(), 1)]),
                    concepts: vec!["mob".into()],
                    group_tag: None,
                    vessel_keys: vec!["hlv".into()],
                },
                PlannerActivity {
                    id: "A2".into(),
                    name: "Topsides Lift".into(),
                    dur: 4,
                    preds: vec![BuilderPredRef::Id("A1".into())],
                    req: HashMap::from([("R1".into(), 1)]),
                    concepts: vec!["lift".into()],
                    group_tag: None,
                    vessel_keys: vec!["hlv".into()],
                },
                PlannerActivity {
                    id: "A3".into(),
                    name: "Demobilise HLV".into(),
                    dur: 2,
                    preds: vec![BuilderPredRef::Id("A2".into())],
                    req: HashMap::new(),
                    concepts: vec![],
                    group_tag: None,
                    vessel_keys: vec!["hlv".into()],
                },
                PlannerActivity {
                    id: "A4".into(),
                    name: "Ready for Start-Up".into(),
                    dur: 0,
                    preds: vec![BuilderPredRef::Id("A3".into())],
                    req: HashMap::new(),
                    concepts: vec!["rfs".into()],
                    group_tag: None,
                    vessel_keys: vec![],
                },
            ],
            resources: vec![PlannerResource {
                id: "R1".into(),
                name: "HLV".into(),
                vessel_keys: vec!["hlv".into()],
            }],
            problems: vec![],
            dates_kind: Some("cpm".into()),
            dates: HashMap::from([
                (
                    "A1".into(),
                    PlannerDateRange {
                        start: 0,
                        finish: 3,
                    },
                ),
                (
                    "A2".into(),
                    PlannerDateRange {
                        start: 4,
                        finish: 8,
                    },
                ),
                (
                    "A3".into(),
                    PlannerDateRange {
                        start: 8,
                        finish: 10,
                    },
                ),
                (
                    "A4".into(),
                    PlannerDateRange {
                        start: 10,
                        finish: 10,
                    },
                ),
            ]),
            cpm_tf: Some(HashMap::from([
                ("A1".into(), 0),
                ("A2".into(), 0),
                ("A3".into(), 0),
                ("A4".into(), 0),
            ])),
            spec_workdays: Some(7),
            expected_workdays: Some(7),
            idle_days: Some(10),
        };
        let r = planner_review(&input);
        assert_eq!(r.score, 100, "checks: {:?}", r.checks);
    }
}
