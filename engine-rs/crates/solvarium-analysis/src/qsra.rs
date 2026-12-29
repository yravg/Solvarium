//! QSRA distribution shape detection and tail risk-combination analysis.
//!
//! Ports `app/src/analysis/risk/qsra.ts` (`detectShape`, `tailAnalysis`) using flat
//! typed-array inputs for zero-copy WASM execution.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShapeOutcome {
    pub chance: f64,
    pub median_wd: f64,
    pub from_wd: f64,
    pub to_wd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShapeResult {
    pub shape: String,
    pub n: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p10: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p50: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p90: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p99: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sd: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outcomes: Option<Vec<ShapeOutcome>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub excess_kurtosis: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TailGroupRow {
    pub key: String,
    pub ids: Vec<String>,
    pub n: usize,
    pub share: f64,
    pub base_share: f64,
    pub median_late_wd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TailAnalysisResult {
    pub percentile: f64,
    pub threshold: Option<f64>,
    pub tail_runs: usize,
    pub groups: Vec<TailGroupRow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub more: Option<usize>,
}

#[inline]
fn wd_at(wd_idx: &[i32], t: f64) -> f64 {
    if wd_idx.is_empty() {
        return t;
    }
    let idx = (t as isize).clamp(0, (wd_idx.len() as isize) - 1) as usize;
    f64::from(wd_idx[idx])
}

#[inline]
fn pct_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let idx = ((q * (sorted.len() as f64)).ceil() as isize - 1)
        .clamp(0, (sorted.len() as isize) - 1) as usize;
    sorted[idx]
}

#[inline]
fn median_unsorted(xs: &[f64]) -> f64 {
    if xs.is_empty() {
        return f64::NAN;
    }
    let mut s = xs.to_vec();
    s.sort_by(f64::total_cmp);
    median_sorted(&s)
}

#[inline]
fn median_sorted(s: &[f64]) -> f64 {
    let n = s.len();
    if n == 0 {
        return f64::NAN;
    }
    if n % 2 == 1 {
        s[(n - 1) / 2]
    } else {
        0.5 * (s[n / 2 - 1] + s[n / 2])
    }
}

/// Detect distribution shape (`unknown` | `bimodal` | `tight` | `fat-tailed` | `moderate`).
#[must_use]
pub fn detect_shape_typed(finishes: &[f64], wd_idx: &[i32]) -> ShapeResult {
    let n = finishes.len();
    if n < 20 {
        return ShapeResult {
            shape: "unknown".to_owned(),
            n,
            why: Some("fewer than 20 iterations".to_owned()),
            p10: None,
            p50: None,
            p90: None,
            p99: None,
            sd: None,
            outcomes: None,
            excess_kurtosis: None,
        };
    }

    let mut x: Vec<f64> = finishes.iter().map(|&t| wd_at(wd_idx, t)).collect();
    x.sort_by(f64::total_cmp);

    let p1 = pct_sorted(&x, 0.01);
    let p10 = pct_sorted(&x, 0.1);
    let p50 = pct_sorted(&x, 0.5);
    let p90 = pct_sorted(&x, 0.9);
    let p99 = pct_sorted(&x, 0.99);

    let inv_n = 1.0 / (n as f64);
    let mean = x.iter().sum::<f64>() * inv_n;
    let var = x.iter().map(|&v| (v - mean).powi(2)).sum::<f64>() * inv_n;
    let sd = var.sqrt();

    let lo = x[0];
    let hi = x[n - 1];
    let nb = ((n as f64).sqrt().round() as usize).clamp(8, 40);
    let w = ((hi - lo + 1.0) / (nb as f64)).max(1.0);
    let mut h = vec![0.0_f64; nb];
    for &v in &x {
        let bin = (((v - lo) / w).floor() as usize).min(nb - 1);
        h[bin] += 1.0;
    }

    let mut sm = vec![0.0_f64; nb];
    for i in 0..nb {
        let left = h[i.saturating_sub(1)];
        let right = h[(i + 1).min(nb - 1)];
        sm[i] = (left + h[i] + right) / 3.0;
    }

    let mut peaks: Vec<usize> = Vec::new();
    for i in 0..nb {
        let prev = if i > 0 { sm[i - 1] } else { 0.0 };
        let next = if i + 1 < nb { sm[i + 1] } else { 0.0 };
        if sm[i] > 0.0
            && sm[i] >= prev
            && sm[i] >= next
            && (peaks.is_empty() || i - peaks[peaks.len() - 1] > 1)
        {
            peaks.push(i);
        }
    }
    peaks.sort_by(|&a, &b| sm[b].total_cmp(&sm[a]));

    let min_side = 0.1 * (n as f64);
    for a in 0..peaks.len() {
        for b in (a + 1)..peaks.len() {
            let i = peaks[a].min(peaks[b]);
            let j = peaks[a].max(peaks[b]);
            let mut v = i + 1;
            for t in (i + 1)..j {
                if sm[t] < sm[v] {
                    v = t;
                }
            }
            let cut = lo + ((v as f64) + 0.5) * w;
            // `x` is already sorted ascending! Partition point gives exact split.
            let split = x.partition_point(|&t| t < cut);
            let left = &x[..split];
            let right = &x[split..];
            if sm[v] < 0.5 * sm[i].min(sm[j]) && (left.len().min(right.len()) as f64) >= min_side {
                return ShapeResult {
                    shape: "bimodal".to_owned(),
                    n,
                    why: None,
                    p10: Some(p10),
                    p50: Some(p50),
                    p90: Some(p90),
                    p99: Some(p99),
                    sd: Some(sd),
                    outcomes: Some(vec![
                        ShapeOutcome {
                            chance: (left.len() as f64) * inv_n,
                            median_wd: median_sorted(left),
                            from_wd: left[0],
                            to_wd: left[left.len() - 1],
                        },
                        ShapeOutcome {
                            chance: (right.len() as f64) * inv_n,
                            median_wd: median_sorted(right),
                            from_wd: right[0],
                            to_wd: right[right.len() - 1],
                        },
                    ]),
                    excess_kurtosis: None,
                };
            }
        }
    }

    if p90 - p10 <= (0.03 * p50.max(1.0)).max(2.0) {
        return ShapeResult {
            shape: "tight".to_owned(),
            n,
            why: None,
            p10: Some(p10),
            p50: Some(p50),
            p90: Some(p90),
            p99: Some(p99),
            sd: Some(sd),
            outcomes: None,
            excess_kurtosis: None,
        };
    }

    let kurt = if sd > 0.0 {
        let m4 = x.iter().map(|&v| (v - mean).powi(4)).sum::<f64>() * inv_n;
        m4 / sd.powi(4) - 3.0
    } else {
        0.0
    };

    let shape = if p99 - p50 > 1.5 * (p50 - p1).max(1.0) || kurt > 1.0 {
        "fat-tailed"
    } else {
        "moderate"
    };

    ShapeResult {
        shape: shape.to_owned(),
        n,
        why: None,
        p10: Some(p10),
        p50: Some(p50),
        p90: Some(p90),
        p99: Some(p99),
        sd: Some(sd),
        outcomes: None,
        excess_kurtosis: Some(kurt),
    }
}

/// Group Monte Carlo tail runs (>= percentile) by fired risk-event combination.
#[must_use]
pub fn tail_analysis_typed(
    finishes: &[f64],
    wd_idx: &[i32],
    fired_bits: &[u8],
    event_ids: &[String],
    det_wd: f64,
    percentile: f64,
    top: usize,
) -> TailAnalysisResult {
    let n = finishes.len();
    if n == 0 {
        return TailAnalysisResult {
            percentile,
            threshold: None,
            tail_runs: 0,
            groups: Vec::new(),
            more: None,
        };
    }

    let mut sorted = finishes.to_vec();
    sorted.sort_by(f64::total_cmp);
    let thr = pct_sorted(&sorted, percentile / 100.0);
    let n_events = event_ids.len();
    let mut tail_runs = 0_usize;

    let mut groups: Vec<TailGroupRow> = if n_events <= 64 {
        let mut all_counts: HashMap<u64, usize> = HashMap::new();
        let mut tail_lates: HashMap<u64, Vec<f64>> = HashMap::new();

        for (i, &f) in finishes.iter().enumerate() {
            let mut mask = 0_u64;
            let row_off = i * n_events;
            for e in 0..n_events {
                if row_off + e < fired_bits.len() && fired_bits[row_off + e] != 0 {
                    mask |= 1_u64 << e;
                }
            }
            *all_counts.entry(mask).or_insert(0) += 1;
            if f >= thr {
                tail_runs += 1;
                tail_lates
                    .entry(mask)
                    .or_default()
                    .push(wd_at(wd_idx, f) - det_wd);
            }
        }

        tail_lates
            .into_iter()
            .map(|(mask, lates)| {
                let mut ids = Vec::new();
                for (e, eid) in event_ids.iter().enumerate() {
                    if (mask & (1_u64 << e)) != 0 {
                        ids.push(eid.clone());
                    }
                }
                let key = if ids.is_empty() {
                    "(none)".to_owned()
                } else {
                    ids.join("+")
                };
                let count = lates.len();
                let all_n = all_counts.get(&mask).copied().unwrap_or(0);
                TailGroupRow {
                    key,
                    ids,
                    n: count,
                    share: (count as f64) / (tail_runs as f64),
                    base_share: (all_n as f64) / (n as f64),
                    median_late_wd: median_unsorted(&lates),
                }
            })
            .collect()
    } else {
        let mut all_counts: HashMap<Vec<u8>, usize> = HashMap::new();
        let mut tail_lates: HashMap<Vec<u8>, Vec<f64>> = HashMap::new();

        for (i, &f) in finishes.iter().enumerate() {
            let row_off = i * n_events;
            let end = (row_off + n_events).min(fired_bits.len());
            let sig: Vec<u8> = fired_bits[row_off..end]
                .iter()
                .map(|&b| u8::from(b != 0))
                .collect();
            *all_counts.entry(sig.clone()).or_insert(0) += 1;
            if f >= thr {
                tail_runs += 1;
                tail_lates
                    .entry(sig)
                    .or_default()
                    .push(wd_at(wd_idx, f) - det_wd);
            }
        }

        tail_lates
            .into_iter()
            .map(|(sig, lates)| {
                let mut ids = Vec::new();
                for (e, &bit) in sig.iter().enumerate() {
                    if bit != 0 && e < event_ids.len() {
                        ids.push(event_ids[e].clone());
                    }
                }
                let key = if ids.is_empty() {
                    "(none)".to_owned()
                } else {
                    ids.join("+")
                };
                let count = lates.len();
                let all_n = all_counts.get(&sig).copied().unwrap_or(0);
                TailGroupRow {
                    key,
                    ids,
                    n: count,
                    share: (count as f64) / (tail_runs as f64),
                    base_share: (all_n as f64) / (n as f64),
                    median_late_wd: median_unsorted(&lates),
                }
            })
            .collect()
    };

    groups.sort_by(|a, b| b.n.cmp(&a.n).then_with(|| a.key.cmp(&b.key)));
    let total_groups = groups.len();
    let more = total_groups.saturating_sub(top);
    groups.truncate(top);

    TailAnalysisResult {
        percentile,
        threshold: Some(wd_at(wd_idx, thr)),
        tail_runs,
        groups,
        more: Some(more),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detect_shape_bimodal_and_tight() {
        let wd_idx: Vec<i32> = (0..300).collect();
        let tight: Vec<f64> = (0..200).map(|i| 100.0 + f64::from(i % 2)).collect();
        assert_eq!(detect_shape_typed(&tight, &wd_idx).shape, "tight");

        let mut bimodal = Vec::new();
        for i in 0..500 {
            bimodal.push(if i < 250 {
                50.0 + f64::from(i % 5)
            } else {
                150.0 + f64::from(i % 5)
            });
        }
        let res = detect_shape_typed(&bimodal, &wd_idx);
        assert_eq!(res.shape, "bimodal");
        assert_eq!(res.outcomes.as_ref().map(Vec::len), Some(2));
    }
}
