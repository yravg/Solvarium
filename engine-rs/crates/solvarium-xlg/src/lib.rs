//! Excel Gantt Studio cores, ported from the JavaScript of `app/` (RS-XLG.1..24; PRD `docs/plans/excel-gantt-studio.prd.md`).
//!
//! The JavaScript modules stay the reference and the fallback; every function here takes and returns the same JSON and is
//! golden-tested against it (`golden/xlg.json`, `golden/xlg-tracks.json`, `golden/xlg-cd.json`, `golden/xlg-contract.json`,
//! `golden/xlg-hlv.json`, `golden/xlg-plv.json`):
//!
//! - [`sequence::sequence_check`] = `analysis/xlg/sequence.js` `sequenceCheck` (with [`sequence::phase_of`] and
//!   [`sequence::platform_of`]): platforms where the standard installation order is broken.
//! - [`names::remap_names`] = `io/xlsxNames.js` `remapNames`: workbook defined names that follow their bars.
//! - [`tracks::vessel_tracks`] = `analysis/xlg/tracks.js` `vesselTracks`: daily vessel positions, transits and SIMOPS.
//! - [`ntp::eval_ntp`] = `io/xlsxNtp.js` `evalNtp`: the milestone sheet's formulas worked out after a rewrite (EDATE included).
//! - [`rates`] = `analysis/xlg/rate*.js` (RS-XLG.20): rate statistics, learning, dashboard panels, feeds, forecast and tender.
//! - [`cd`] = `analysis/xlg/cdRules.js` (`edate`, `cdFromNtp`, `ntpChain`, `timeToCd`) and `io/xlsxCdBook.js` `readCdBook`:
//!   contract completion dates from NTPs and the planner's CD book.
//! - [`contract`] = `analysis/xlg/cdRegister.js`, `cdMonitor.js`, `cdRisk.js` and `excChecks.js`: the CD register, time to each
//!   open CD, risk / LDs / disputes / EoT / payments per CD, and the Exhibit C compliance checks of the Contract windows.
//! - [`dsv`] = the DSV book cores by JS name (`golden/xlg-dsv.json`): [`dsv_time`] (`dsvTime.js`), [`dsv_gantt`] (`dsvGantt.js`, the
//!   hour Gantt and hour CPM), [`dsv_revisions`] (`dsvRevisions.js`, cut-offs and the revision diff), [`dsv_log`] (`dsvLog.js`, the
//!   Logbook and the Charter summary), [`dsv_registers`] (`dsvRegisters.js`, spools, Punch List, fragnet, deliverables), [`dsv_dash`] (`dsvDash.js`, the
//!   Dashboard cells, the stale-value check and the S-curve), [`dsv_health`] (`bookHealth.js`, the template reader and the workbook health check).
//! - [`std_core`], [`std_dsv`], [`std_hlv`], [`std_plv`], [`std_mom`] = `analysis/xlg/stdCore.js`, `stdDsv.js`, `stdHlv.js`,
//!   `stdPlv.js`, `stdMomPob.js` (RS-XLG.19, `golden/xlg-std.json`): report standard v1.0, the DPR core, the vessel profiles,
//!   MOM and POB; [`std_core::call`] runs any of them by its JS name.
//! - [`std_reports`] = `analysis/xlg/stdReports.js` (RS-XLG.26): report numbers and the final, the spread on hire, the asset
//!   lookup, the MOM HSE block and carry-over, the DPR file number and the equipment on board (`golden/xlg-std.json`).
//! - [`rules`] = `analysis/xlg/rulesStd.js` (`semverCmp`, `effectiveRules`, `sectionCounts`, `ruleState`, `validate`, `kmQty`):
//!   the standards library's inheritance and rule validation (`golden/xlg-rules.json`).
//! - [`rules_apply`] = `analysis/xlg/rulesApply.js` (RS-XLG.23): engine bindings and their resolution, options, checks, the Apply
//!   preview diff, Apply / Unapply, the evidence stamp, risk and LD under a standard, the run over many sources (`golden/xlg-rules-apply.json`).
//! - [`field_time`] = `analysis/xlg/fieldTime.js` and [`field_issue`] = `analysis/xlg/fieldIssue.js`: field-book moments in minutes,
//!   rounding, issue file and sheet names, issue checks, content hashes, change log and reissue.
//! - [`hlv_gantt`], [`hlv_lifts`], [`hlv_hookup`], [`hlv_simops`], [`hlv_dash`] = `analysis/xlg/hlv*.js` (RS-XLG.21): the HLV book (cut-off,
//!   timescale, lift register, hook-up progress, SIMOPS dive shifts, barges, fuel, dashboard tiles).
//! - [`plv_kp`], [`plv_lay_log`], [`plv_tally`], [`plv_cross`], [`plv_dash`] = `analysis/xlg/plv*.js` (RS-XLG.22): the PLV book (KP Gantt and lay
//!   forecast, Lay Log close-out, pipe tally and cargo, crossings, A&R log, heads, handover, S-curve, vessel time, tiles, sign-off).
//! - [`book`] = `analysis/xlg/xlgBook.js` (RS-XLG.24, `golden/xlg-book.json`): ripple preview, write-back diff and name map, revision
//!   compare; with [`ntp::trace_ntp`] / [`ntp::ntp_dependents`] (`io/xlsxNtp.js` `traceNtp` / `ntpDependents`), the F150 formula trace.
//!
//! The workbook XML glue (reading cells, expanding shared formulas, writing cached values and `workbook.xml`) stays in JS.

pub mod book;
pub mod cd;
pub mod contract;
pub mod dsv_dash;
pub mod dsv_gantt;
pub mod dsv_health;
pub mod dsv_log;
pub mod dsv_registers;
pub mod dsv_revisions;
pub mod dsv_time;
pub mod field_issue;
pub mod field_time;
pub mod hlv_dash;
pub mod hlv_gantt;
pub mod hlv_hookup;
pub mod hlv_lifts;
pub mod hlv_simops;
mod js;
pub mod names;
pub mod ntp;
pub mod plv_cross;
pub mod plv_dash;
pub mod plv_kp;
pub mod plv_lay_log;
pub mod plv_tally;
pub mod rates;
pub mod rules;
pub mod rules_apply;
pub mod sequence;
pub mod std_core;
pub mod std_dsv;
pub mod std_hlv;
pub mod std_mom;
pub mod std_plv;
pub mod std_reports;
pub mod tracks;
pub mod vessels;
pub mod weather;

pub use names::remap_names;

/// One DSV book core (`analysis/xlg/dsv*.js`) by its JS name over its argument list as JSON; `None` for another name.
/// A `Map` is a list of `[key, value]` entries both ways, a `Set` a list, and a callback the table it reads (see each module).
pub fn dsv(name: &str, args: &serde_json::Value) -> Option<dsv_time::Out> {
    dsv_time::call(name, args)
        .or_else(|| dsv_gantt::call(name, args))
        .or_else(|| dsv_revisions::call(name, args))
        .or_else(|| dsv_log::call(name, args))
        .or_else(|| dsv_registers::call(name, args))
        .or_else(|| dsv_dash::call(name, args))
        .or_else(|| dsv_health::call(name, args))
}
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
