//! Deterministic seeded Monte Carlo schedule risk simulation and Acumen Risk-style
//! co-critical DAG driver ranking, matching `app/src/analysis/risk/sample.js`,
//! `app/src/analysis/risk/mc.js`, and `app/src/analysis/risk/acumen.js`.
//!
//! Zero heap allocations inside the Monte Carlo iteration loop: all duration, remaining,
//! CPM, and online correlation/criticality buffers are preallocated once.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use solvarium_core::Mulberry32;

use crate::cpm_fast::FastCpmKernel;
use crate::model::{ActivityStatus, AnalysisProject};

/// Iterations per seed block, matching `mc.js` `BLOCK = 250`.
pub const BLOCK: usize = 250;

/// Distribution type for activity duration uncertainty.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum DistKind {
    #[default]
    Tri,
    Pert,
    Uni,
    Logn,
    Normal,
}

/// Three-point (or normal) uncertainty specification for an activity.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct UncertaintySpec {
    pub o: f64,
    pub ml: f64,
    pub p: f64,
    #[serde(default)]
    pub dist: DistKind,
}

const fn default_true() -> bool {
    true
}

/// Discrete risk event mapped to one or more activities (threat > 0 or opportunity < 0).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskEvent {
    pub id: String,
    pub acts: Vec<String>,
    pub prob: f64,
    pub o: f64,
    pub ml: f64,
    pub p: f64,
    #[serde(default)]
    pub dist: DistKind,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

/// Monte Carlo simulation request.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskRequest {
    pub project: AnalysisProject,
    #[serde(default)]
    pub inputs: HashMap<String, UncertaintySpec>,
    #[serde(default)]
    pub events: Vec<RiskEvent>,
    #[serde(default = "default_iterations")]
    pub iterations: usize,
    #[serde(default = "default_seed")]
    pub seed: i32,
    #[serde(default = "default_top_drivers")]
    pub top_drivers: usize,
    #[serde(default)]
    pub include_samples: bool,
}

const fn default_iterations() -> usize {
    1000
}
const fn default_seed() -> i32 {
    42
}
const fn default_top_drivers() -> usize {
    15
}

/// Per-activity co-critical DAG driver ranking entry.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverRow {
    pub id: String,
    pub name: String,
    /// Fraction of iterations in which this activity was on the critical path (`0.0..=1.0`).
    pub criticality: f64,
    /// Pearson correlation between activity sampled duration and project finish (`-1.0..=1.0`).
    pub correlation: f64,
    /// Schedule Sensitivity Index: `criticality * (std_dur / std_finish)`.
    pub ssi: f64,
    /// Cruciality: `|correlation|`.
    pub cruciality: f64,
    /// Mean sampled duration (working days).
    pub mean_dur: f64,
    /// Co-critical DAG driver score: `criticality * |correlation|` (or `ssi` when `std_finish > 0`).
    pub driver_score: f64,
    /// Schedule sensitivity swing in days across the activity's modelled range (or `r * 2.5631 * std_finish`).
    #[serde(default)]
    pub swing_days: f64,
}

/// Summary percentiles and statistics of project finish day.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishStats {
    pub det: i32,
    pub det_percentile: f64,
    pub mean: f64,
    pub std_dev: f64,
    pub min: i32,
    pub max: i32,
    pub p10: i32,
    pub p50: i32,
    pub p80: i32,
    pub p90: i32,
    pub p95: i32,
    pub acumen_p80: f64,
    #[serde(default)]
    pub p80_contingency_days: i32,
}

/// Full Monte Carlo risk simulation output.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub iterations: usize,
    pub seed: i32,
    pub modelled: usize,
    pub finish: FinishStats,
    pub drivers: Vec<DriverRow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub samples: Option<Vec<i32>>,
}

/// Block seed matching `app/src/analysis/risk/sample.js` `blockSeed(seed, b)` bit-for-bit.
#[must_use]
pub fn block_seed(seed: i32, block: usize) -> u32 {
    let s = if seed == 0 { 1i32 } else { seed };
    if block == 0 {
        return s as u32;
    }
    let b = block as i32;
    let mut h = (s ^ 0x9E37_79B9_u32 as i32).wrapping_mul(0x85EB_CA6B_u32 as i32)
        ^ b.wrapping_add(0x7F4A_7C15_u32 as i32)
            .wrapping_mul(0xC2B2_AE35_u32 as i32);
    h ^= ((h as u32) >> 15) as i32;
    h = h.wrapping_mul(0x2C1B_3C6D_u32 as i32);
    h ^= ((h as u32) >> 12) as i32;
    h = h.wrapping_mul(0x297A_2D39_u32 as i32);
    h ^= ((h as u32) >> 15) as i32;
    if h == 0 { 1 } else { h as u32 }
}

/// .NET Framework `System.Random(seed).NextDouble()` matching `acumen.js` `dotnetRandom`.
#[derive(Debug, Clone)]
pub struct DotnetRandom {
    a: [i32; 56],
    inext: usize,
    inextp: usize,
}

impl DotnetRandom {
    const MBIG: i32 = 2_147_483_647;

    #[must_use]
    pub fn new(seed: i32) -> Self {
        let mut a = [0i32; 56];
        let abs_seed = if seed == i32::MIN {
            Self::MBIG
        } else {
            seed.abs()
        };
        let mut mj = 161_803_398 - abs_seed;
        let mut mk = 1i32;
        a[55] = mj;
        for i in 1..55 {
            let ii = (21 * i) % 55;
            a[ii] = mk;
            mk = mj - mk;
            if mk < 0 {
                mk += Self::MBIG;
            }
            mj = a[ii];
        }
        for _ in 1..5 {
            for i in 1..56 {
                a[i] -= a[1 + (i + 30) % 55];
                if a[i] < 0 {
                    a[i] += Self::MBIG;
                }
            }
        }
        Self {
            a,
            inext: 0,
            inextp: 21,
        }
    }

    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        self.inext += 1;
        if self.inext >= 56 {
            self.inext = 1;
        }
        self.inextp += 1;
        if self.inextp >= 56 {
            self.inextp = 1;
        }
        let mut r = self.a[self.inext] - self.a[self.inextp];
        if r == Self::MBIG {
            r -= 1;
        }
        if r < 0 {
            r += Self::MBIG;
        }
        self.a[self.inext] = r;
        f64::from(r) * (1.0 / f64::from(Self::MBIG))
    }
}

/// Acklam's rational approximation to `Φ⁻¹(p)`, matching `sample.js` `normInv`.
#[must_use]
pub fn norm_inv(p_in: f64) -> f64 {
    const A: [f64; 6] = [
        -39.696_830_286_653_76,
        220.946_098_424_520_5,
        -275.928_510_446_968_7,
        138.357_751_867_269,
        -30.664_798_066_147_16,
        2.506_628_277_459_239,
    ];
    const B: [f64; 5] = [
        -54.476_098_798_224_06,
        161.585_836_858_040_9,
        -155.698_979_859_886_6,
        66.801_311_887_719_72,
        -13.280_681_552_885_72,
    ];
    const C: [f64; 6] = [
        -0.007_784_894_002_430_293,
        -0.322_396_458_041_136_5,
        -2.400_758_277_161_838,
        -2.549_732_539_343_734,
        4.374_664_141_464_968,
        2.938_163_982_698_783,
    ];
    const D: [f64; 4] = [
        0.007_784_695_709_041_462,
        0.322_467_129_070_039_8,
        2.445_134_137_142_996,
        3.754_408_661_907_416,
    ];
    const PL: f64 = 0.02425;

    let p = p_in.clamp(1e-12, 1.0 - 1e-12);
    if p < PL {
        let q = (-2.0 * p.ln()).sqrt();
        return (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0);
    }
    if p > 1.0 - PL {
        let q = (-2.0 * (1.0 - p).ln()).sqrt();
        return -(((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0);
    }
    let q = p - 0.5;
    let r = q * q;
    (((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q
        / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1.0)
}

/// TriGen -> Triangle conversion matching `acumen.js` `trigenToTri`.
#[must_use]
pub fn trigen_to_tri(o: f64, ml: f64, p: f64, l: f64, u: f64) -> (f64, f64, f64) {
    if !p.is_finite() || !o.is_finite() || p <= o {
        return (ml, ml, ml);
    }
    let mut ta = ml - o;
    let mut tb = p - ml;
    for _ in 0..200 {
        let w = ta + tb;
        let na = (ml - o) + (l * w * ta).sqrt();
        let nb = (p - ml) + ((1.0 - u) * w * tb).sqrt();
        if (na - ta).abs() + (nb - tb).abs() < 1e-12 {
            ta = na;
            tb = nb;
            break;
        }
        ta = na;
        tb = nb;
    }
    (ml - ta, ml, ml + tb)
}

/// Acumen 1% centered window P-value matching `acumen.js` `acumenPValue`.
#[must_use]
pub fn acumen_p_value(sorted: &[i32], p: f64) -> f64 {
    let n = sorted.len();
    if n == 0 {
        return f64::NAN;
    }
    if p <= 0.0 {
        return f64::from(sorted[0]);
    }
    if p >= 100.0 {
        return f64::from(sorted[n - 1]);
    }
    let w = ((n as f64 / 100.0).round() as usize).max(1);
    let k = (p / 100.0) * (n - 1) as f64;
    let a_raw = (k - (w - 1) as f64 / 2.0).round() as isize;
    let a = a_raw.clamp(0, (n - w) as isize) as usize;
    let sum: i64 = sorted[a..a + w].iter().map(|&v| i64::from(v)).sum();
    sum as f64 / w as f64
}

/// Nearest-rank percentile of a sorted `i32` slice, matching `sample.js` `pct`.
#[inline]
#[must_use]
pub fn pct_sorted(sorted: &[i32], q: f64) -> i32 {
    if sorted.is_empty() {
        return 0;
    }
    let idx = ((q * sorted.len() as f64).ceil() as isize - 1).clamp(0, (sorted.len() - 1) as isize)
        as usize;
    sorted[idx]
}

fn build_pert_table(al: f64, be: f64) -> [f64; 257] {
    const N: usize = 256;
    let mut cdf = [0.0f64; 257];
    let pdf = |x: f64| x.max(1e-9).powf(al - 1.0) * (1.0 - x).max(1e-9).powf(be - 1.0);
    for i in 1..=N {
        let x0 = (i - 1) as f64 / N as f64;
        let x1 = i as f64 / N as f64;
        cdf[i] = cdf[i - 1] + (pdf(x0) + pdf(x1)) * 0.5;
    }
    let total = cdf[N];
    if total > 0.0 {
        for v in cdf.iter_mut().skip(1) {
            *v /= total;
        }
    }
    cdf
}

#[inline]
fn pert_inv_with_table(u: f64, o: f64, p: f64, cdf: &[f64; 257]) -> f64 {
    let r = p - o;
    if r <= 0.0 {
        return o;
    }
    let mut lo = 0usize;
    let mut hi = 256usize;
    while hi - lo > 1 {
        let m = (lo + hi) >> 1;
        if cdf[m] < u {
            lo = m;
        } else {
            hi = m;
        }
    }
    let span = cdf[hi] - cdf[lo];
    let f = if span > 0.0 {
        (u - cdf[lo]) / span
    } else {
        0.0
    };
    o + r * (lo as f64 + f) / 256.0
}

#[inline]
fn sample_inverse(spec: &UncertaintySpec, u: f64, pert_cdf: Option<&[f64; 257]>) -> f64 {
    let (o, ml, p) = (spec.o, spec.ml, spec.p);
    match spec.dist {
        DistKind::Uni => o + (p - o) * u,
        DistKind::Pert => {
            if let Some(cdf) = pert_cdf {
                pert_inv_with_table(u, o, p, cdf)
            } else {
                let r = p - o;
                if r <= 0.0 {
                    ml
                } else {
                    let al = 1.0 + 4.0 * (ml - o) / r;
                    let be = 1.0 + 4.0 * (p - ml) / r;
                    let cdf = build_pert_table(al, be);
                    pert_inv_with_table(u, o, p, &cdf)
                }
            }
        }
        DistKind::Logn => {
            if ml <= 0.0 || p <= ml {
                o.max(ml)
            } else {
                let s = (p / ml).ln() / 1.281_551_565_5;
                (ml * (s * norm_inv(u)).exp()).max(o)
            }
        }
        DistKind::Normal => {
            let sd = ((p - o) / 3.29).max(0.0);
            (ml + sd * norm_inv(u)).max(0.0)
        }
        DistKind::Tri => {
            let r = p - o;
            if r <= 0.0 {
                return ml;
            }
            let fc = (ml - o) / r;
            if u < fc {
                o + (u * r * (ml - o)).sqrt()
            } else {
                p - ((1.0 - u) * r * (p - ml)).sqrt()
            }
        }
    }
}

/// Run deterministic seeded Monte Carlo schedule simulation + co-critical DAG driver ranking.
#[must_use]
pub fn simulate_mc(req: &RiskRequest) -> RiskResult {
    let iters = req.iterations.max(1);
    let wider_h = req.project.horizon.max(365) * 3 + 120;
    let mut kernel = match FastCpmKernel::build(&req.project, Some(wider_h)) {
        Ok(k) => k,
        Err(e) => {
            return RiskResult {
                ok: false,
                error: Some(e),
                iterations: iters,
                seed: req.seed,
                modelled: 0,
                finish: FinishStats {
                    det: 0,
                    det_percentile: 0.0,
                    mean: 0.0,
                    std_dev: 0.0,
                    min: 0,
                    max: 0,
                    p10: 0,
                    p50: 0,
                    p80: 0,
                    p90: 0,
                    p95: 0,
                    acumen_p80: 0.0,
                    p80_contingency_days: 0,
                },
                drivers: Vec::new(),
                samples: None,
            };
        }
    };

    kernel.solve_base();
    let det_finish = kernel.makespan;
    let n = kernel.n;

    // Precompile modelled activities (in project activity order for deterministic RNG stream)
    struct CompiledAct {
        idx: usize,
        is_active: bool,
        spec: UncertaintySpec,
        pert_cdf: Option<[f64; 257]>,
    }

    let mut compiled: Vec<CompiledAct> = Vec::new();
    let mut id_to_idx: HashMap<&str, usize> = HashMap::with_capacity(n);
    for (i, a) in req.project.activities.iter().enumerate() {
        id_to_idx.insert(a.id.as_str(), i);
        if a.is_complete() || a.is_loe() {
            continue;
        }
        if let Some(&spec) = req.inputs.get(&a.id)
            && spec.o >= 0.0
            && spec.o <= spec.ml
            && spec.ml <= spec.p
        {
            let pert_cdf = if spec.dist == DistKind::Pert && spec.p > spec.o {
                let r = spec.p - spec.o;
                let al = 1.0 + 4.0 * (spec.ml - spec.o) / r;
                let be = 1.0 + 4.0 * (spec.p - spec.ml) / r;
                Some(build_pert_table(al, be))
            } else {
                None
            };
            compiled.push(CompiledAct {
                idx: i,
                is_active: a.status == ActivityStatus::Active,
                spec,
                pert_cdf,
            });
        }
    }

    // Precompile risk events
    struct CompiledEvent {
        prob: f64,
        spec: UncertaintySpec,
        pert_cdf: Option<[f64; 257]>,
        act_indices: Vec<(usize, bool)>,
    }
    let mut compiled_events: Vec<CompiledEvent> = Vec::with_capacity(req.events.len());
    for ev in &req.events {
        if !ev.enabled || !ev.prob.is_finite() || ev.prob <= 0.0 {
            continue;
        }
        let mut act_indices = Vec::new();
        for aid in &ev.acts {
            if let Some(&idx) = id_to_idx.get(aid.as_str()) {
                let a = &req.project.activities[idx];
                if !a.is_complete() && !a.is_loe() {
                    act_indices.push((idx, a.status == ActivityStatus::Active));
                }
            }
        }
        if act_indices.is_empty() {
            continue;
        }
        let spec = UncertaintySpec {
            o: ev.o,
            ml: ev.ml,
            p: ev.p,
            dist: ev.dist,
        };
        let pert_cdf = if spec.dist == DistKind::Pert && spec.p > spec.o {
            let r = spec.p - spec.o;
            let al = 1.0 + 4.0 * (spec.ml - spec.o) / r;
            let be = 1.0 + 4.0 * (spec.p - spec.ml) / r;
            Some(build_pert_table(al, be))
        } else {
            None
        };
        compiled_events.push(CompiledEvent {
            prob: ev.prob.clamp(0.0, 1.0),
            spec,
            pert_cdf,
            act_indices,
        });
    }

    let base_dur = kernel.base_dur.clone();
    let base_rem = kernel.base_rem.clone();
    let mut d_buf = base_dur.clone();
    let mut rem_buf = base_rem.clone();

    let mut finishes: Vec<i32> = Vec::with_capacity(iters);
    let mut crit_count = vec![0u32; n];
    // Online sums for Pearson correlation between each activity's effective duration and project finish
    let mut sum_x = vec![0.0f64; n];
    let mut sum_x2 = vec![0.0f64; n];
    let mut sum_xy = vec![0.0f64; n];
    let mut sum_y = 0.0f64;
    let mut sum_y2 = 0.0f64;

    let mut cur_block = usize::MAX;
    let mut rng = Mulberry32::new(block_seed(req.seed, 0));

    for iter in 0..iters {
        let blk = iter / BLOCK;
        if blk != cur_block {
            cur_block = blk;
            rng = Mulberry32::new(block_seed(req.seed, blk));
        }

        // Reset durations to base
        d_buf.copy_from_slice(&base_dur);
        rem_buf.copy_from_slice(&base_rem);

        // Sample activity duration uncertainty
        for ca in &compiled {
            let u = rng.next_f64();
            let sampled = sample_inverse(&ca.spec, u, ca.pert_cdf.as_ref())
                .round()
                .max(0.0) as i32;
            if ca.is_active {
                rem_buf[ca.idx] = sampled;
            } else {
                d_buf[ca.idx] = sampled;
            }
        }

        // Sample discrete risk events (threats > 0, opportunities < 0; clamp resulting duration >= 0)
        for ev in &compiled_events {
            if rng.next_f64() < ev.prob {
                let u = rng.next_f64();
                let impact = sample_inverse(&ev.spec, u, ev.pert_cdf.as_ref()).round() as i32;
                for &(idx, is_active) in &ev.act_indices {
                    if is_active {
                        let base_r = if rem_buf[idx] >= 0 {
                            rem_buf[idx]
                        } else {
                            d_buf[idx]
                        };
                        rem_buf[idx] = (base_r + impact).max(0);
                    } else {
                        d_buf[idx] = (d_buf[idx] + impact).max(0);
                    }
                }
            }
        }

        // Solve CPM in-place (zero allocations)
        kernel.solve(&d_buf, &rem_buf);

        let y = f64::from(kernel.makespan);
        finishes.push(kernel.makespan);
        sum_y += y;
        sum_y2 += y * y;

        // Accumulate criticality & online duration-finish covariance for modelled/critical activities
        for i in 0..n {
            if kernel.crit[i] != 0 {
                crit_count[i] += 1;
            }
            let x = f64::from(if kernel.status[i] == 1 && rem_buf[i] >= 0 {
                rem_buf[i]
            } else {
                d_buf[i]
            });
            sum_x[i] += x;
            sum_x2[i] += x * x;
            sum_xy[i] += x * y;
        }
    }

    let nf = iters as f64;
    let mean_y = sum_y / nf;
    let var_y = (sum_y2 / nf - mean_y * mean_y).max(0.0);
    let std_y = var_y.sqrt();

    let mut sorted = finishes.clone();
    sorted.sort_unstable();
    let le_det = sorted.partition_point(|&v| v <= det_finish);
    let det_percentile = (le_det as f64 / nf) * 100.0;

    let p80 = pct_sorted(&sorted, 0.80);
    let finish_stats = FinishStats {
        det: det_finish,
        det_percentile,
        mean: mean_y,
        std_dev: std_y,
        min: sorted[0],
        max: sorted[iters - 1],
        p10: pct_sorted(&sorted, 0.10),
        p50: pct_sorted(&sorted, 0.50),
        p80,
        p90: pct_sorted(&sorted, 0.90),
        p95: pct_sorted(&sorted, 0.95),
        acumen_p80: acumen_p_value(&sorted, 80.0),
        p80_contingency_days: p80 - det_finish,
    };

    // Build co-critical DAG driver ranking
    let mut drivers: Vec<DriverRow> = Vec::with_capacity(n);
    for (i, a) in req.project.activities.iter().enumerate() {
        if a.is_complete() || a.is_loe() {
            continue;
        }
        let criticality = f64::from(crit_count[i]) / nf;
        let mean_x = sum_x[i] / nf;
        let var_x = (sum_x2[i] / nf - mean_x * mean_x).max(0.0);
        let std_x = var_x.sqrt();
        let cov = sum_xy[i] / nf - mean_x * mean_y;
        let correlation = if std_x > 1e-12 && std_y > 1e-12 {
            (cov / (std_x * std_y)).clamp(-1.0, 1.0)
        } else {
            0.0
        };
        let ssi = if std_y > 1e-12 {
            criticality * (std_x / std_y)
        } else {
            0.0
        };
        let cruciality = correlation.abs();
        let driver_score = if ssi > 0.0 {
            ssi
        } else {
            criticality * cruciality
        };
        let swing_days = if let Some(spec) = req.inputs.get(a.id.as_str()) {
            let span = (spec.p - spec.o).max(0.0);
            if var_x > 1e-12 && span > 0.0 {
                (cov / var_x) * span
            } else {
                correlation * std_y * 2.5631
            }
        } else {
            correlation * std_y * 2.5631
        };
        if criticality > 0.0 || cruciality > 0.0 {
            drivers.push(DriverRow {
                id: a.id.clone(),
                name: a.name.clone(),
                criticality,
                correlation,
                ssi,
                cruciality,
                mean_dur: mean_x,
                driver_score,
                swing_days,
            });
        }
    }

    drivers.sort_by(|a, b| {
        b.driver_score
            .total_cmp(&a.driver_score)
            .then_with(|| b.criticality.total_cmp(&a.criticality))
            .then_with(|| a.id.cmp(&b.id))
    });
    if req.top_drivers > 0 && drivers.len() > req.top_drivers {
        drivers.truncate(req.top_drivers);
    }

    RiskResult {
        ok: true,
        error: None,
        iterations: iters,
        seed: req.seed,
        modelled: compiled.len(),
        finish: finish_stats,
        drivers,
        samples: if req.include_samples {
            Some(finishes)
        } else {
            None
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_project() -> AnalysisProject {
        serde_json::from_value(serde_json::json!({
            "horizon": 120,
            "defaultCal": "wd5",
            "dataDate": 0,
            "startDate": "2025-01-06",
            "calendars": [{
                "id": "wd5",
                "name": "5d",
                "week": [1, 1, 1, 1, 1, 0, 0],
                "day0": 0,
                "horizon": 120,
                "hoursPerDay": 8.0,
                "exceptions": [],
                "workExceptions": []
            }],
            "resources": [],
            "activities": [
                { "id": "A1", "name": "Design", "dur": 10, "status": "NotStart", "cal": "wd5", "preds": [] },
                { "id": "A2", "name": "Build", "dur": 15, "status": "NotStart", "cal": "wd5", "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] }
            ]
        }))
        .expect("parse sample project")
    }

    #[test]
    fn opportunity_reduces_finish_and_disabled_event_is_ignored() {
        let proj = sample_project();
        let mut inputs = HashMap::new();
        inputs.insert(
            "A2".to_string(),
            UncertaintySpec {
                o: 12.0,
                ml: 15.0,
                p: 24.0,
                dist: DistKind::Pert,
            },
        );
        let base_req = RiskRequest {
            project: proj.clone(),
            inputs: inputs.clone(),
            events: vec![],
            iterations: 600,
            seed: 42,
            top_drivers: 10,
            include_samples: false,
        };
        let base = simulate_mc(&base_req);
        assert!(base.ok);
        assert!(base.finish.p80 >= base.finish.det);
        assert_eq!(
            base.finish.p80_contingency_days,
            base.finish.p80 - base.finish.det
        );
        let a2_driver = base
            .drivers
            .iter()
            .find(|d| d.id == "A2")
            .expect("A2 driver");
        assert!(a2_driver.swing_days > 1.0, "expected positive swing_days");

        let opp_req = RiskRequest {
            events: vec![RiskEvent {
                id: "OPP-1".to_string(),
                acts: vec!["A2".to_string()],
                prob: 0.9,
                o: -8.0,
                ml: -5.0,
                p: -3.0,
                dist: DistKind::Tri,
                enabled: true,
            }],
            ..base_req.clone()
        };
        let opp = simulate_mc(&opp_req);
        assert!(opp.ok);
        assert!(
            opp.finish.p50 < base.finish.p50,
            "opportunity should reduce P50 finish ({} < {})",
            opp.finish.p50,
            base.finish.p50
        );

        let disabled_req = RiskRequest {
            events: vec![RiskEvent {
                id: "THR-OFF".to_string(),
                acts: vec!["A2".to_string()],
                prob: 1.0,
                o: 10.0,
                ml: 15.0,
                p: 20.0,
                dist: DistKind::Tri,
                enabled: false,
            }],
            ..base_req
        };
        let disabled = simulate_mc(&disabled_req);
        assert_eq!(disabled.finish.p50, base.finish.p50);
        assert_eq!(disabled.finish.p80, base.finish.p80);
    }
}
