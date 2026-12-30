//! SchedGen deterministic RNG, FNV-1a hash & running statistics (`app/src/schedgen/rng.ts`).

use crate::risk_fingerprint::risk_fnv1a_str_typed;

/// FNV-1a 32-bit hash over UTF-16 code units matching `hash32(text)`.
pub fn schedgen_hash32_str_typed(s: &str) -> u32 {
    risk_fnv1a_str_typed(s)
}

#[inline]
fn mulberry32_next(state: &mut u32) -> f64 {
    *state = state.wrapping_add(0x6D2B_79F5);
    let a = *state;
    let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
    t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
    ((t ^ (t >> 14)) as f64) / 4_294_967_296.0
}

/// Generates `n` uniform `[0, 1)` draws using exact Mulberry32 seeded with `(seed == 0 ? 1 : seed)`.
pub fn schedgen_mulberry32_batch_typed(seed: u32, n: u32) -> Vec<f64> {
    let mut st = if seed == 0 { 1 } else { seed };
    let count = n as usize;
    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        out.push(mulberry32_next(&mut st));
    }
    out
}

/// Generates `n` standard normal draws using exact Box-Muller on Mulberry32 matching `rngOf(seed).normal()`.
pub fn schedgen_normal_batch_typed(seed: u32, n: u32) -> Vec<f64> {
    let mut st = if seed == 0 { 1 } else { seed };
    let count = n as usize;
    let mut out = Vec::with_capacity(count);
    let mut spare: Option<f64> = None;
    let tau = std::f64::consts::TAU;
    for _ in 0..count {
        if let Some(v) = spare.take() {
            out.push(v);
            continue;
        }
        let mut u = 0.0f64;
        while u <= 1e-12 {
            u = mulberry32_next(&mut st);
        }
        let v = mulberry32_next(&mut st);
        let m = (-2.0 * u.ln()).sqrt();
        spare = Some(m * (tau * v).sin());
        out.push(m * (tau * v).cos());
    }
    out
}

/// Generates `n` log-normal draws `median * exp(sigma * normal())`.
pub fn schedgen_logn_batch_typed(seed: u32, n: u32, median: f64, sigma: f64) -> Vec<f64> {
    let mut normals = schedgen_normal_batch_typed(seed, n);
    for z in &mut normals {
        *z = median * (sigma * *z).exp();
    }
    normals
}

/// Computes sufficient statistics `[n, s, ss, min, max, mean, sd]` over finite entries of `xs`.
/// `min`/`max`/`mean`/`sd` are `NaN` when undefined.
pub fn schedgen_stats_typed(xs: &[f64]) -> Vec<f64> {
    let mut n = 0u64;
    let mut s = 0.0f64;
    let mut ss = 0.0f64;
    let mut mn = f64::INFINITY;
    let mut mx = f64::NEG_INFINITY;
    for &x in xs {
        if !x.is_finite() {
            continue;
        }
        n += 1;
        s += x;
        ss += x * x;
        if x < mn {
            mn = x;
        }
        if x > mx {
            mx = x;
        }
    }
    if n == 0 {
        return vec![0.0, 0.0, 0.0, f64::NAN, f64::NAN, f64::NAN, f64::NAN];
    }
    let nf = n as f64;
    let mean = s / nf;
    let sd = if n > 1 {
        ((ss - (s * s) / nf) / ((n - 1) as f64)).max(0.0).sqrt()
    } else {
        f64::NAN
    };
    vec![nf, s, ss, mn, mx, mean, sd]
}
