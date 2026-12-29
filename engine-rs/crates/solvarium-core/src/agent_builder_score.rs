//! Schedule builder accuracy scorer (0..100 across 6 parts)
//! (port of `app/src/agent/builderScore.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

pub const WEIGHT_PHASES: f64 = 20.0;
pub const WEIGHT_COUNT: f64 = 15.0;
pub const WEIGHT_OPEN_ENDS: f64 = 15.0;
pub const WEIGHT_CPM: f64 = 20.0;
pub const WEIGHT_SEQUENCES: f64 = 15.0;
pub const WEIGHT_DCMA: f64 = 15.0;
const BAND: f64 = 0.25;
const CPM_TOL: f64 = 0.15;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum BuilderPredRef {
    Id(String),
    Obj { id: String },
}

impl BuilderPredRef {
    #[must_use]
    pub fn id(&self) -> &str {
        match self {
            Self::Id(s) => s.as_str(),
            Self::Obj { id } => id.as_str(),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BuilderActivityLike {
    pub id: String,
    #[serde(default)]
    pub preds: Vec<BuilderPredRef>,
    #[serde(default)]
    pub wbs: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BuilderSpecLike {
    #[serde(default)]
    pub wbs: Vec<String>,
    #[serde(default)]
    pub activities: Vec<BuilderActivityLike>,
    #[serde(default)]
    pub sequences: Vec<(String, String)>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct CpmEval {
    pub ok: bool,
    pub makespan: Option<f64>,
    #[serde(rename = "S", default)]
    pub starts: HashMap<String, f64>,
    #[serde(rename = "dcmaFails", default)]
    pub dcma_fails: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuilderScoreParts {
    pub phases: f64,
    pub count: f64,
    #[serde(rename = "openEnds")]
    pub open_ends: f64,
    pub cpm: f64,
    pub sequences: f64,
    pub dcma: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuilderScoreStats {
    pub phases: usize,
    pub count: usize,
    pub makespan: Option<f64>,
    #[serde(rename = "dcmaFails")]
    pub dcma_fails: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuilderScoreResult {
    pub score: i64,
    pub parts: BuilderScoreParts,
    #[serde(rename = "ref")]
    pub reference: BuilderScoreStats,
    pub got: BuilderScoreStats,
}

fn round3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

fn clamp01(x: f64) -> f64 {
    x.clamp(0.0, 1.0)
}

/// Activities with no predecessor excluding the single start, plus those with no successor excluding the single finish.
#[must_use]
pub fn open_end_count(activities: &[BuilderActivityLike]) -> usize {
    let mut has_succ: HashSet<&str> = HashSet::new();
    for a in activities {
        for p in &a.preds {
            has_succ.insert(p.id());
        }
    }
    let starts = activities.iter().filter(|a| a.preds.is_empty()).count();
    let ends = activities
        .iter()
        .filter(|a| !has_succ.contains(a.id.as_str()))
        .count();
    starts.saturating_sub(1) + ends.saturating_sub(1)
}

fn spec_phases(spec: &BuilderSpecLike) -> Vec<String> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for w in &spec.wbs {
        if seen.insert(w.clone()) {
            out.push(w.clone());
        }
    }
    for a in &spec.activities {
        if let Some(ref w) = a.wbs
            && !w.is_empty()
            && seen.insert(w.clone())
        {
            out.push(w.clone());
        }
    }
    out
}

/// Score a built schedule against a reference schedule across all 6 weighted dimensions.
#[must_use]
pub fn score_build(
    ref_spec: &BuilderSpecLike,
    ref_cpm: &CpmEval,
    got_spec: &BuilderSpecLike,
    got_activities: &[BuilderActivityLike],
    got_cpm: &CpmEval,
) -> BuilderScoreResult {
    let req_phases: Vec<String> = if !ref_spec.wbs.is_empty() {
        ref_spec.wbs.clone()
    } else {
        spec_phases(ref_spec)
    };
    let g_phases: HashSet<String> = spec_phases(got_spec).into_iter().collect();
    let phases = if req_phases.is_empty() {
        1.0
    } else {
        let hit = req_phases.iter().filter(|p| g_phases.contains(*p)).count();
        round3(hit as f64 / req_phases.len() as f64)
    };

    let rc = ref_spec.activities.len();
    let gc = got_spec.activities.len();
    let ratio = if rc > 0 {
        (gc as f64 - rc as f64).abs() / rc as f64
    } else {
        0.0
    };
    let count = round3(if ratio <= BAND {
        1.0
    } else {
        clamp01(1.0 - (ratio - BAND) / 0.5)
    });

    let open_ends = if open_end_count(got_activities) == 0 {
        1.0
    } else {
        0.0
    };

    let cpm = match (ref_cpm.ok, got_cpm.ok, ref_cpm.makespan, got_cpm.makespan) {
        (true, true, Some(rm), Some(gm)) if rm > 0.0 => {
            let cr = (gm - rm).abs() / rm;
            round3(if cr <= CPM_TOL {
                1.0
            } else {
                clamp01(1.0 - (cr - CPM_TOL) / CPM_TOL)
            })
        }
        _ => 0.0,
    };

    let sequences = if ref_spec.sequences.is_empty() {
        1.0
    } else {
        let in_order = ref_spec
            .sequences
            .iter()
            .filter(|(a, b)| {
                matches!(
                    (got_cpm.starts.get(a), got_cpm.starts.get(b)),
                    (Some(&sa), Some(&sb)) if sa.is_finite() && sb.is_finite() && sa < sb
                )
            })
            .count();
        round3(in_order as f64 / ref_spec.sequences.len() as f64)
    };

    let rfails = if ref_cpm.ok { ref_cpm.dcma_fails } else { 0 };
    let gfails = if got_cpm.ok {
        got_cpm.dcma_fails
    } else {
        usize::MAX
    };
    let dcma = if gfails <= rfails { 1.0 } else { 0.0 };

    let raw_score = WEIGHT_PHASES * phases
        + WEIGHT_COUNT * count
        + WEIGHT_OPEN_ENDS * open_ends
        + WEIGHT_CPM * cpm
        + WEIGHT_SEQUENCES * sequences
        + WEIGHT_DCMA * dcma;

    BuilderScoreResult {
        score: raw_score.round() as i64,
        parts: BuilderScoreParts {
            phases,
            count,
            open_ends,
            cpm,
            sequences,
            dcma,
        },
        reference: BuilderScoreStats {
            phases: req_phases.len(),
            count: rc,
            makespan: ref_cpm.makespan,
            dcma_fails: rfails,
        },
        got: BuilderScoreStats {
            phases: g_phases.len(),
            count: gc,
            makespan: got_cpm.makespan,
            dcma_fails: gfails,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_ends_and_perfect_score() {
        let acts = vec![
            BuilderActivityLike {
                id: "A1".into(),
                preds: vec![],
                wbs: Some("Eng".into()),
            },
            BuilderActivityLike {
                id: "A2".into(),
                preds: vec![BuilderPredRef::Id("A1".into())],
                wbs: Some("Build".into()),
            },
        ];
        assert_eq!(open_end_count(&acts), 0);
        let spec = BuilderSpecLike {
            wbs: vec!["Eng".into(), "Build".into()],
            activities: acts.clone(),
            sequences: vec![("A1".into(), "A2".into())],
        };
        let cpm = CpmEval {
            ok: true,
            makespan: Some(20.0),
            starts: HashMap::from([("A1".into(), 0.0), ("A2".into(), 10.0)]),
            dcma_fails: 0,
        };
        let r = score_build(&spec, &cpm, &spec, &acts, &cpm);
        assert_eq!(r.score, 100);
    }
}
