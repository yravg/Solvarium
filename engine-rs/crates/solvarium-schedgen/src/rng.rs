//! Deterministic RNG and running statistics matching `app/src/schedgen/rng.js`.

use serde::{Deserialize, Serialize};
use solvarium_core::Mulberry32;

/// FNV-1a 32-bit hash over UTF-16 code units (matches JS `charCodeAt` + `Math.imul`).
#[inline]
pub fn hash32(text: &str) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for unit in text.encode_utf16() {
        h ^= u32::from(unit);
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

/// Seeded RNG matching `rngOf(seed)` in `app/src/schedgen/rng.js`.
#[derive(Debug, Clone)]
pub struct SchedRng {
    seed: u32,
    rng: Mulberry32,
    spare: Option<f64>,
}

impl SchedRng {
    #[inline]
    pub fn new(seed: u32) -> Self {
        let init = if seed == 0 { 1 } else { seed };
        Self {
            seed,
            rng: Mulberry32::new(init),
            spare: None,
        }
    }

    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        self.rng.next_f64()
    }

    #[inline]
    pub fn int(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next_f64() * ((hi - lo + 1) as f64)).floor() as i64
    }

    #[inline]
    pub fn normal(&mut self) -> f64 {
        if let Some(v) = self.spare.take() {
            return v;
        }
        let mut u = 0.0_f64;
        while u <= 1e-12 {
            u = self.next_f64();
        }
        let v = self.next_f64();
        let m = (-2.0 * u.ln()).sqrt();
        let angle = 2.0 * std::f64::consts::PI * v;
        self.spare = Some(m * angle.sin());
        m * angle.cos()
    }

    #[inline]
    pub fn logn(&mut self, median: f64, sigma: f64) -> f64 {
        median * (sigma * self.normal()).exp()
    }

    #[inline]
    pub fn fork(&self, tag: &str) -> Self {
        let mut buf = String::with_capacity(16 + tag.len());
        use std::fmt::Write as _;
        let _ = write!(buf, "{}:{tag}", self.seed);
        Self::new(hash32(&buf))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Stat {
    pub n: usize,
    pub s: f64,
    pub ss: f64,
    pub min: Option<f64>,
    pub max: Option<f64>,
}

impl Stat {
    pub fn add(&mut self, x: f64) {
        if !x.is_finite() {
            return;
        }
        self.n += 1;
        self.s += x;
        self.ss += x * x;
        self.min = Some(match self.min {
            Some(m) => m.min(x),
            None => x,
        });
        self.max = Some(match self.max {
            Some(m) => m.max(x),
            None => x,
        });
    }

    pub fn mean(&self) -> Option<f64> {
        if self.n > 0 {
            Some(self.s / self.n as f64)
        } else {
            None
        }
    }

    pub fn sd(&self) -> Option<f64> {
        if self.n > 1 {
            let var =
                ((self.ss - (self.s * self.s) / self.n as f64) / (self.n - 1) as f64).max(0.0);
            Some(var.sqrt())
        } else {
            None
        }
    }
}

/// JS-compatible `Math.round(x)`: half towards +infinity (`(x + 0.5).floor()`).
#[inline]
pub fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}
