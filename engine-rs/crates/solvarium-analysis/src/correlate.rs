//! Rank correlation matrix consistency, Rebonato–Jäckel PSD repair, and Spearman rank correlation.
//!
//! Ports `app/src/analysis/risk/correlate.ts` (`eigSym`, `groupMatrix`, `checkMatrix`, `spearman`).

use std::collections::{HashMap, HashSet};
use std::f64::consts::PI;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CorrGroupInput {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub acts: Vec<String>,
    #[serde(default)]
    pub rho: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GroupConflict {
    pub a: String,
    pub b: String,
    pub groups: [Option<String>; 2],
    pub values: [f64; 2],
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MatrixChange {
    pub a: String,
    pub b: String,
    pub from: f64,
    pub to: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MatrixSuggestion {
    pub rho: Vec<Vec<f64>>,
    pub changes: Vec<MatrixChange>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckMatrixResult {
    pub ok: bool,
    pub conflicts: Vec<GroupConflict>,
    pub min_eig: f64,
    pub ids: Vec<String>,
    pub rho: Vec<Vec<f64>>,
    pub suggestion: Option<MatrixSuggestion>,
}

/// Spearman ρs → Pearson r of the underlying normals: `r = 2 * sin(π * ρs / 6)`.
#[inline]
#[must_use]
pub fn pearson_for(rho_s: f64) -> f64 {
    2.0 * (PI * rho_s.clamp(-1.0, 1.0) / 6.0).sin()
}

/// Pearson r → Spearman ρs: `ρs = (6 / π) * asin(r / 2)`.
#[inline]
#[must_use]
pub fn spearman_for(r: f64) -> f64 {
    (6.0 / PI) * (r / 2.0).clamp(-1.0, 1.0).asin()
}

/// Cyclic Jacobi symmetric eigen-decomposition matching `correlate.ts` `eigSym`.
#[must_use]
pub fn eig_sym(matrix: &[Vec<f64>]) -> (Vec<f64>, Vec<Vec<f64>>) {
    let n = matrix.len();
    let mut a = matrix.to_vec();
    let mut v = vec![vec![0.0_f64; n]; n];
    for (i, row) in v.iter_mut().enumerate() {
        row[i] = 1.0;
    }

    for _sweep in 0..100 {
        let mut off = 0.0_f64;
        for (i, row) in a.iter().enumerate() {
            for &val in row.iter().skip(i + 1) {
                off += val * val;
            }
        }
        if off < 1e-20 {
            break;
        }
        for p in 0..n {
            for q in (p + 1)..n {
                let apq = a[p][q];
                if apq.abs() < 1e-15 {
                    continue;
                }
                let th = (a[q][q] - a[p][p]) / (2.0 * apq);
                let sign = if th == 0.0 { 1.0 } else { th.signum() };
                let t = sign / (th.abs() + (th * th + 1.0).sqrt());
                let c = 1.0 / (t * t + 1.0).sqrt();
                let s = t * c;

                for row in &mut a {
                    let x = row[p];
                    let y = row[q];
                    row[p] = c * x - s * y;
                    row[q] = s * x + c * y;
                }
                let (head, tail) = a.split_at_mut(q);
                let row_p = &mut head[p];
                let row_q = &mut tail[0];
                for (rp, rq) in row_p.iter_mut().zip(row_q.iter_mut()) {
                    let x = *rp;
                    let y = *rq;
                    *rp = c * x - s * y;
                    *rq = s * x + c * y;
                }
                for row in &mut v {
                    let x = row[p];
                    let y = row[q];
                    row[p] = c * x - s * y;
                    row[q] = s * x + c * y;
                }
            }
        }
    }

    let values = (0..n).map(|i| a[i][i]).collect();
    (values, v)
}

/// Check correlation-group matrix consistency and compute Rebonato–Jäckel PSD repair suggestion.
#[must_use]
pub fn check_matrix(groups: &[CorrGroupInput]) -> CheckMatrixResult {
    let mut ids: Vec<String> = Vec::new();
    let mut at: HashMap<String, usize> = HashMap::new();
    for g in groups {
        for act in &g.acts {
            if !at.contains_key(act) {
                let idx = ids.len();
                at.insert(act.clone(), idx);
                ids.push(act.clone());
            }
        }
    }

    let n = ids.len();
    let mut rho = vec![vec![0.0_f64; n]; n];
    for (i, row) in rho.iter_mut().enumerate() {
        row[i] = 1.0;
    }

    let mut from: HashMap<(usize, usize), (Option<String>, f64)> = HashMap::new();
    let mut conflicts: Vec<GroupConflict> = Vec::new();

    for g in groups {
        let mut seen = HashSet::new();
        let mut unique_acts: Vec<&str> = Vec::new();
        for a in &g.acts {
            if seen.insert(a.as_str()) {
                unique_acts.push(a.as_str());
            }
        }
        let v = if g.rho.is_finite() { g.rho } else { 0.0 };
        for x in 0..unique_acts.len() {
            for y in (x + 1)..unique_acts.len() {
                let i = at[unique_acts[x]];
                let j = at[unique_acts[y]];
                let key = if i < j { (i, j) } else { (j, i) };
                if let Some((prev_id, prev_v)) = from.get(&key) {
                    if (*prev_v - v).abs() > 0.0 {
                        conflicts.push(GroupConflict {
                            a: unique_acts[x].to_owned(),
                            b: unique_acts[y].to_owned(),
                            groups: [prev_id.clone(), g.id.clone()],
                            values: [*prev_v, v],
                        });
                    }
                } else {
                    from.insert(key, (g.id.clone(), v));
                    rho[i][j] = v;
                    rho[j][i] = v;
                }
            }
        }
    }

    let r_mat: Vec<Vec<f64>> = rho
        .iter()
        .map(|row| row.iter().map(|&x| pearson_for(x)).collect())
        .collect();
    let (values, vectors) = if n > 0 {
        eig_sym(&r_mat)
    } else {
        (Vec::new(), Vec::new())
    };
    let min_eig = if n > 0 {
        values.iter().copied().fold(f64::INFINITY, f64::min)
    } else {
        1.0
    };

    let mut suggestion = None;
    if min_eig < -1e-9 {
        let lam: Vec<f64> = values.iter().map(|&v| v.max(0.01)).collect();
        let mut b_mat = vec![vec![0.0_f64; n]; n];
        for i in 0..n {
            for j in 0..n {
                let mut sum = 0.0;
                for k in 0..n {
                    sum += vectors[i][k] * lam[k] * vectors[j][k];
                }
                b_mat[i][j] = sum;
            }
        }
        let mut s_mat = vec![vec![0.0_f64; n]; n];
        for i in 0..n {
            for j in 0..n {
                s_mat[i][j] = if i == j {
                    1.0
                } else {
                    let corr = b_mat[i][j] / (b_mat[i][i] * b_mat[j][j]).sqrt();
                    (spearman_for(corr) * 100.0).trunc() / 100.0
                };
            }
        }
        let mut changes = Vec::new();
        for i in 0..n {
            for j in (i + 1)..n {
                if (s_mat[i][j] - rho[i][j]).abs() >= 0.005 {
                    changes.push(MatrixChange {
                        a: ids[i].clone(),
                        b: ids[j].clone(),
                        from: rho[i][j],
                        to: s_mat[i][j],
                    });
                }
            }
        }
        suggestion = Some(MatrixSuggestion {
            rho: s_mat,
            changes,
        });
    }

    CheckMatrixResult {
        ok: conflicts.is_empty() && min_eig >= -1e-9,
        conflicts,
        min_eig,
        ids,
        rho,
        suggestion,
    }
}

fn compute_ranks(xs: &[f64]) -> Vec<f64> {
    let n = xs.len();
    let mut idx: Vec<(f64, usize)> = xs
        .iter()
        .copied()
        .enumerate()
        .map(|(i, v)| (v, i))
        .collect();
    idx.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut r = vec![0.0_f64; n];
    let mut i = 0;
    while i < n {
        let mut j = i;
        while j + 1 < n && idx[j + 1].0 == idx[i].0 {
            j += 1;
        }
        let mean_rank = ((i + j) as f64) * 0.5 + 1.0;
        for item in &idx[i..=j] {
            r[item.1] = mean_rank;
        }
        i = j + 1;
    }
    r
}

/// Spearman rank correlation of two equal-length float slices (tie-averaged).
#[must_use]
pub fn spearman(a: &[f64], b: &[f64]) -> f64 {
    let n = a.len().min(b.len());
    if n < 2 {
        return 0.0;
    }
    let ra = compute_ranks(&a[..n]);
    let rb = compute_ranks(&b[..n]);
    let inv_n = 1.0 / (n as f64);
    let ma: f64 = ra.iter().sum::<f64>() * inv_n;
    let mb: f64 = rb.iter().sum::<f64>() * inv_n;
    let mut num = 0.0;
    let mut da = 0.0;
    let mut db = 0.0;
    for i in 0..n {
        let x = ra[i] - ma;
        let y = rb[i] - mb;
        num += x * y;
        da += x * x;
        db += y * y;
    }
    if da > 0.0 && db > 0.0 {
        num / (da * db).sqrt()
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_spearman_exact_and_ties() {
        let a = [1.0, 2.0, 3.0, 4.0, 5.0];
        let b = [10.0, 20.0, 30.0, 40.0, 50.0];
        assert!((spearman(&a, &b) - 1.0).abs() < 1e-12);
        let c = [5.0, 4.0, 3.0, 2.0, 1.0];
        assert!((spearman(&a, &c) + 1.0).abs() < 1e-12);
        let t1 = [1.0, 2.0, 2.0, 4.0];
        let t2 = [1.0, 3.0, 2.0, 4.0];
        assert!(spearman(&t1, &t2) > 0.9);
    }

    #[test]
    fn test_check_matrix_inconsistent_triggers_repair() {
        let groups = vec![
            CorrGroupInput {
                id: Some("g1".into()),
                name: None,
                acts: vec!["A".into(), "B".into()],
                rho: 0.95,
            },
            CorrGroupInput {
                id: Some("g2".into()),
                name: None,
                acts: vec!["B".into(), "C".into()],
                rho: 0.95,
            },
            CorrGroupInput {
                id: Some("g3".into()),
                name: None,
                acts: vec!["A".into(), "C".into()],
                rho: -0.95,
            },
        ];
        let res = check_matrix(&groups);
        assert!(!res.ok);
        assert!(res.min_eig < -1e-9);
        let sug = res.suggestion.expect("expected PSD repair suggestion");
        assert!(!sug.changes.is_empty());
    }
}
