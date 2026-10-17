//! Core of the Solvarium scheduling engine in Rust: the seeded RNG and the
//! day-grid working calendars.
//!
//! Port of `app/src/engine/engine.js`, which stays the reference: every result
//! here must equal the JavaScript one exactly (golden files in `engine-rs/golden`,
//! written by `app/scripts/gen-engine-golden.mjs`).

pub mod calendar;
pub mod rng;

pub use calendar::Calendar;
pub use rng::Mulberry32;
