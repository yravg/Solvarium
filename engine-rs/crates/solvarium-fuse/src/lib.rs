//! Acumen Fuse metric engine, ported from `app/src/analysis/quality/fuse.js` (RS-FUSE.1).
//!
//! The JavaScript module stays the reference: Fuse's formula language over a population or one activity
//! ([`formula::eval_formula`]), metric filters ([`metric::passes`]), one metric over the activity rows of a ribbon
//! ([`metric::eval_metric`]) and its threshold band ([`metric::band_of`]). Every function is golden-tested against the
//! JS output (`app/scripts/golden-fuse.mjs`, `golden/fuse.json`) and must equal it exactly.
//!
//! Not ported yet (stay in JavaScript): the rows read from a P6 XER (`fuseRowsFromXer`), field ribbons (`fuseRibbons`,
//! ICU `localeCompare`) and the .NET display formats (`fuseFormat`).

pub mod dcma14;
pub mod formula;
pub mod metric;
pub mod value;

pub use dcma14::{DcmaInput, DcmaReport, check_schedule};
pub use formula::{Env, eval_formula};
pub use metric::{Filter, MetricResult, band_of, eval_metric, passes};
pub use value::{Row, V, field_key, map_row, rows_from_json};
