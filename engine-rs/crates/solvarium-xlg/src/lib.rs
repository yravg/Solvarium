//! Excel Gantt Studio cores, ported from the JavaScript of `app/` (RS-XLG.1..9; PRD `docs/plans/excel-gantt-studio.prd.md`).
//!
//! The JavaScript modules stay the reference and the fallback; every function here takes and returns the same JSON and is
//! golden-tested against it (`golden/xlg.json`, `golden/xlg-tracks.json`, `golden/xlg-cd.json`,
//! `golden/xlg-contract.json`):
//!
//! - [`sequence::sequence_check`] = `analysis/xlg/sequence.js` `sequenceCheck` (with [`sequence::phase_of`] and
//!   [`sequence::platform_of`]): platforms where the standard installation order is broken.
//! - [`names::remap_names`] = `io/xlsxNames.js` `remapNames`: workbook defined names that follow their bars.
//! - [`tracks::vessel_tracks`] = `analysis/xlg/tracks.js` `vesselTracks`: daily vessel positions, transits and SIMOPS.
//! - [`ntp::eval_ntp`] = `io/xlsxNtp.js` `evalNtp`: the milestone sheet's formulas worked out after a rewrite (EDATE included).
//! - [`cd`] = `analysis/xlg/cdRules.js` (`edate`, `cdFromNtp`, `ntpChain`, `timeToCd`) and `io/xlsxCdBook.js` `readCdBook`:
//!   contract completion dates from NTPs and the planner's CD book.
//! - [`contract`] = `analysis/xlg/cdRegister.js`, `cdMonitor.js`, `cdRisk.js` and `excChecks.js`: the CD register, time to each
//!   open CD, risk / LDs / disputes / EoT / payments per CD, and the Exhibit C compliance checks of the Contract windows.
//!
//! The workbook XML glue (reading cells, expanding shared formulas, writing cached values and `workbook.xml`) stays in JS.

pub mod cd;
pub mod contract;
pub mod names;
pub mod ntp;
pub mod sequence;
pub mod tracks;

pub use names::remap_names;
pub use ntp::eval_ntp;
pub use sequence::{phase_of, platform_of, sequence_check};

/// `s` with A-Z lowered and every other character kept (the JS cores lower ASCII only, so both sides agree)
pub(crate) fn low(s: &str) -> String {
    s.to_ascii_lowercase()
}

/// Column letters (`A`, `AB`) to a 1-based column number
pub(crate) fn col_idx(s: &str) -> u64 {
    s.bytes()
        .fold(0, |n, c| n * 26 + u64::from(c).saturating_sub(64))
}

/// 1-based column number to letters; 0 or less gives an empty string (as the JS loop does)
pub(crate) fn col_name(n: i64) -> String {
    let mut out = Vec::new();
    let mut n = n;
    while n > 0 {
        let d = u8::try_from((n - 1) % 26).unwrap_or(0);
        out.push(b'A' + d);
        n = (n - 1) / 26;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_default()
}
