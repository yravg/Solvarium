//! Seeded RNG: `mulberry32` of engine.js, bit for bit.
//!
//! JavaScript works on int32 with `Math.imul`, `|0` and `>>>`; the same bits come
//! out of `u32` with wrapping arithmetic and logical shifts.

/// The engine's one random source. Same seed, same sequence as `mulberry32(seed)`.
#[derive(Debug, Clone)]
pub struct Mulberry32 {
    a: u32,
}

impl Mulberry32 {
    /// `seed` is JavaScript's `seed >>> 0`: pass a negative i32 seed as `seed as u32`.
    pub fn new(seed: u32) -> Self {
        Self { a: seed }
    }

    /// Next raw 32-bit output (the value JavaScript divides by 2^32).
    pub fn next_u32(&mut self) -> u32 {
        self.a = self.a.wrapping_add(0x6D2B_79F5);
        let a = self.a;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        t ^ (t >> 14)
    }

    /// Next value in [0, 1), equal to one call of the JavaScript closure.
    pub fn next_f64(&mut self) -> f64 {
        f64::from(self.next_u32()) / 4_294_967_296.0
    }
}
